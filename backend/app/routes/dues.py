from __future__ import annotations

from flask import Blueprint, current_app, g, jsonify, request

from app.auth import get_service, require_auth, require_permission
from app.errors import APIError
from app.permissions import has_permission
from app.supabase_client import utc_now_iso
from app.validators import (
    build_storage_path,
    validate_dues_status,
    validate_dues_tier,
    validate_proof_upload,
)

bp = Blueprint("dues", __name__, url_prefix="/api/v1/dues")

DUES_BUCKET = "dues-proofs"


@bp.get("")
@require_auth
def list_dues():
    service = get_service()
    can_view_all = has_permission(g.role_slugs, "treasury", "read")
    scope = request.args.get("scope", "all" if can_view_all else "mine")

    academic_year_id = request.args.get("academic_year_id") or None
    status = request.args.get("status") or None
    tier = request.args.get("tier") or None

    if status:
        status = validate_dues_status(status)
    if tier:
        tier, _ = validate_dues_tier(tier)

    target_user_id = None if (can_view_all and scope != "mine") else g.user_id
    items = service.list_dues(
        user_id=target_user_id,
        academic_year_id=academic_year_id,
        status=status,
        tier=tier,
    )
    return jsonify({"items": items})


@bp.get("/status")
@require_permission("treasury", "read")
def dues_status_roster():
    service = get_service()
    academic_year_id = request.args.get("academic_year_id") or (
        g.current_academic_year["id"] if g.current_academic_year else None
    )
    if not academic_year_id:
        raise APIError("No academic year available.", 400, "no_academic_year")

    year = service.get_academic_year(academic_year_id)
    if not year:
        raise APIError("Academic year not found.", 404, "academic_year_not_found")

    members = service.list_profiles(include_deleted=False)
    submissions = service.list_dues(academic_year_id=academic_year_id)
    dues_by_user = {d["user_id"]: d for d in submissions}

    items = []
    paid_count = 0
    pending_count = 0
    denied_count = 0
    unpaid_count = 0
    total_collected_cents = 0

    for member in members:
        sub = dues_by_user.get(member["id"])
        if member.get("is_alumni") and not sub:
            continue
        dues_status = sub["status"] if sub else "unpaid"
        if dues_status == "complete":
            paid_count += 1
            total_collected_cents += sub["amount_cents"]
        elif dues_status == "pending_approval":
            pending_count += 1
        elif dues_status == "denied":
            denied_count += 1
        else:
            unpaid_count += 1

        items.append(
            {
                "user_id": member["id"],
                "first_name": member["first_name"],
                "last_name": member["last_name"],
                "email": member["email"],
                "tshirt_size": member["tshirt_size"],
                "is_alumni": member.get("is_alumni", False),
                "dues_status": dues_status,
                "dues": (
                    {
                        "id": sub["id"],
                        "tier": sub["tier"],
                        "amount_cents": sub["amount_cents"],
                        "status": sub["status"],
                        "treasurer_notes": sub.get("treasurer_notes"),
                        "updated_at": sub.get("updated_at"),
                        "reviewed_at": sub.get("reviewed_at"),
                    }
                    if sub
                    else None
                ),
            }
        )

    return jsonify(
        {
            "academic_year": year,
            "summary": {
                "total_members": len(items),
                "paid_count": paid_count,
                "pending_count": pending_count,
                "denied_count": denied_count,
                "unpaid_count": unpaid_count,
                "total_collected_cents": total_collected_cents,
            },
            "items": items,
        }
    )


@bp.post("")
@require_auth
def submit_dues():
    if g.profile.get("is_alumni"):
        raise APIError(
            "Alumni members are exempt from annual club dues.",
            400,
            "alumni_dues_exempt",
        )
    service = get_service()
    tier_raw = request.form.get("tier", "")
    tier, amount_cents = validate_dues_tier(tier_raw)

    academic_year_id = request.form.get("academic_year_id") or (
        g.current_academic_year["id"] if g.current_academic_year else None
    )
    if not academic_year_id:
        raise APIError("No active academic year found.", 400, "no_academic_year")

    year = service.get_academic_year(academic_year_id)
    if not year:
        raise APIError("Academic year not found.", 404, "academic_year_not_found")

    existing = service.get_dues_by_user_year(g.user_id, academic_year_id)
    if existing and existing["status"] != "denied":
        raise APIError(
            "You already have an active or approved dues submission for this academic year.",
            409,
            "dues_already_submitted",
        )

    file_bytes, content_type, ext = validate_proof_upload(request.files.get("proof"), "proof")
    storage_path = build_storage_path(g.user_id, f"dues_{year['label']}", ext)
    service.upload_file(DUES_BUCKET, storage_path, file_bytes, content_type)

    if existing:
        old_path = existing.get("proof_file_path")
        updated = service.update_dues(
            existing["id"],
            {
                "tier": tier,
                "amount_cents": amount_cents,
                "proof_file_path": storage_path,
                "status": "pending_approval",
                "treasurer_notes": None,
                "reviewed_by": None,
                "reviewed_at": None,
            },
        )
        if old_path and old_path != storage_path:
            service.delete_file(DUES_BUCKET, old_path)
        return jsonify({"item": updated}), 200

    created = service.create_dues(
        {
            "user_id": g.user_id,
            "academic_year_id": academic_year_id,
            "tier": tier,
            "amount_cents": amount_cents,
            "proof_file_path": storage_path,
            "status": "pending_approval",
        }
    )
    return jsonify({"item": created}), 201


@bp.get("/<dues_id>")
@require_auth
def get_dues(dues_id: str):
    service = get_service()
    item = service.get_dues_by_id(dues_id)
    if not item:
        raise APIError("Dues submission not found.", 404, "not_found")

    can_view_all = has_permission(g.role_slugs, "treasury", "read")
    if item["user_id"] != g.user_id and not can_view_all:
        raise APIError("You do not have permission to view this dues submission.", 403, "forbidden")

    ttl = current_app.config.get("SIGNED_URL_EXPIRES_IN", 300)
    proof_url = service.create_signed_url(DUES_BUCKET, item["proof_file_path"], expires_in=ttl)
    return jsonify({"item": {**item, "proof_url": proof_url}})


@bp.patch("/<dues_id>")
@require_permission("treasury", "write")
def update_dues(dues_id: str):
    service = get_service()
    existing = service.get_dues_by_id(dues_id)
    if not existing:
        raise APIError("Dues submission not found.", 404, "not_found")

    data = request.get_json(silent=True) or {}
    updates: dict[str, object] = {}

    if "status" in data:
        updates["status"] = validate_dues_status(data["status"])

    if "tier" in data:
        tier, amount_cents = validate_dues_tier(data["tier"])
        updates["tier"] = tier
        updates["amount_cents"] = amount_cents

    if "treasurer_notes" in data:
        raw_notes = data["treasurer_notes"]
        updates["treasurer_notes"] = (
            str(raw_notes).strip() or None if raw_notes is not None else None
        )

    if not updates:
        raise APIError("No valid fields provided.", 400, "no_fields_provided")

    updates["reviewed_by"] = g.user_id
    updates["reviewed_at"] = utc_now_iso()

    updated = service.update_dues(dues_id, updates)

    # Automatically record verified membership history when dues are approved
    if updates.get("status") == "complete":
        year = service.get_academic_year(existing["academic_year_id"])
        if year:
            service.upsert_membership_history(
                user_id=existing["user_id"],
                academic_year_label=year["label"],
                academic_year_id=year["id"],
                source="dues_approved",
            )

    return jsonify({"item": updated})


@bp.delete("/<dues_id>")
@require_auth
def delete_dues(dues_id: str):
    service = get_service()
    existing = service.get_dues_by_id(dues_id)
    if not existing:
        raise APIError("Dues submission not found.", 404, "not_found")

    is_admin = has_permission(g.role_slugs, "members", "write")
    is_owner_pending = (
        existing["user_id"] == g.user_id and existing["status"] == "pending_approval"
    )
    if not (is_admin or is_owner_pending):
        raise APIError(
            "Only pending submissions can be withdrawn by the owner.",
            403,
            "forbidden",
        )

    proof_path = existing.get("proof_file_path")
    service.delete_dues(dues_id)
    if proof_path:
        service.delete_file(DUES_BUCKET, proof_path)
    return jsonify({"deleted": True})
