from __future__ import annotations

from flask import Blueprint, g, jsonify, request

from app.auth import get_service, require_auth, require_permission
from app.errors import APIError
from app.permissions import has_permission
from app.supabase_client import utc_now_iso
from app.validators import validate_tshirt_size

bp = Blueprint("members", __name__, url_prefix="/api/v1")


@bp.get("/members")
@require_permission("roster_lookup", "read")
def list_members():
    service = get_service()
    can_view_full = has_permission(g.role_slugs, "members", "read")
    include_deleted = (
        request.args.get("include_deleted", "false").lower() == "true" and can_view_full
    )
    academic_year_id = request.args.get("academic_year_id") or (
        g.current_academic_year["id"] if g.current_academic_year else None
    )

    profiles = service.list_profiles(include_deleted=include_deleted)

    if not can_view_full:
        # Slim active roster for Volunteer Coordinator / Treasurer lookup
        slim = [
            {
                "id": p["id"],
                "first_name": p["first_name"],
                "last_name": p["last_name"],
                "email": p["email"],
                "is_alumni": p.get("is_alumni", False),
            }
            for p in profiles
        ]
        return jsonify({"items": slim})

    assignments_by_user: dict[str, list[dict]] = {}
    dues_by_user: dict[str, dict] = {}
    attended_by_user: dict[str, int] = {}

    if academic_year_id:
        for assign in service.list_officer_assignments(academic_year_id=academic_year_id):
            assignments_by_user.setdefault(assign["user_id"], []).append(assign)

        for dues in service.list_dues(academic_year_id=academic_year_id):
            dues_by_user[dues["user_id"]] = {
                "id": dues["id"],
                "tier": dues["tier"],
                "status": dues["status"],
                "amount_cents": dues["amount_cents"],
            }

        opps = service.list_volunteer_opportunities(academic_year_id=academic_year_id)
        opp_ids = [opp["id"] for opp in opps]
        if opp_ids:
            for rec in service.list_volunteer_records(opportunity_ids=opp_ids):
                if rec.get("status") == "attended":
                    attended_by_user[rec["user_id"]] = attended_by_user.get(rec["user_id"], 0) + 1

    enriched = []
    for p in profiles:
        uid = p["id"]
        attended_count = attended_by_user.get(uid, 0)
        enriched.append(
            {
                **p,
                "officer_assignments": assignments_by_user.get(uid, []),
                "dues": dues_by_user.get(uid),
                "volunteer_attended_count": attended_count,
                "nationals_eligible": attended_count >= 1,
            }
        )

    return jsonify({"items": enriched})


@bp.get("/members/<user_id>")
@require_permission("members", "read")
def get_member(user_id: str):
    service = get_service()
    profile = service.get_profile(user_id)
    if not profile:
        raise APIError("Member not found.", 404, "not_found")

    return jsonify(
        {
            "profile": profile,
            "officer_history": service.list_officer_assignments(user_id=user_id),
            "membership_history": service.list_membership_history(user_id=user_id),
            "dues_history": service.list_dues(user_id=user_id),
        }
    )


@bp.patch("/members/<user_id>")
@require_permission("members", "write")
def update_member(user_id: str):
    service = get_service()
    profile = service.get_profile(user_id)
    if not profile:
        raise APIError("Member not found.", 404, "not_found")

    data = request.get_json(silent=True) or {}
    updates: dict[str, object] = {}

    if "first_name" in data:
        val = str(data["first_name"]).strip()
        if not val:
            raise APIError("First name cannot be empty.", 400, "invalid_first_name")
        updates["first_name"] = val
    if "last_name" in data:
        val = str(data["last_name"]).strip()
        if not val:
            raise APIError("Last name cannot be empty.", 400, "invalid_last_name")
        updates["last_name"] = val
    if "tshirt_size" in data:
        updates["tshirt_size"] = validate_tshirt_size(data["tshirt_size"])
    if "usat_number" in data:
        raw = data["usat_number"]
        updates["usat_number"] = str(raw).strip() or None if raw is not None else None
    if "is_alumni" in data:
        updates["is_alumni"] = bool(data["is_alumni"])
    if "reactivate" in data and data["reactivate"] is True:
        updates["deleted_at"] = None
        service.enable_auth_user(user_id)

    if not updates:
        raise APIError("No valid fields provided.", 400, "no_fields_provided")

    updated = service.update_profile(user_id, updates)
    return jsonify({"profile": updated})


@bp.delete("/members/<user_id>")
@require_permission("members", "write")
def delete_member(user_id: str):
    if user_id == g.user_id:
        raise APIError(
            "Use DELETE /api/v1/me to deactivate your own account.",
            400,
            "use_self_delete",
        )
    service = get_service()
    profile = service.get_profile(user_id)
    if not profile:
        raise APIError("Member not found.", 404, "not_found")

    service.update_profile(user_id, {"deleted_at": utc_now_iso()})
    service.disable_auth_user(user_id)
    return jsonify({"deleted": True})


@bp.get("/officer-roles")
@require_auth
def list_officer_roles():
    service = get_service()
    return jsonify({"items": service.list_officer_roles()})


@bp.get("/officer-assignments")
@require_permission("members", "read")
def list_officer_assignments():
    service = get_service()
    academic_year_id = request.args.get("academic_year_id")
    user_id = request.args.get("user_id")
    items = service.list_officer_assignments(
        academic_year_id=academic_year_id,
        user_id=user_id,
    )
    return jsonify({"items": items})


@bp.post("/officer-assignments")
@require_permission("members", "write")
def create_officer_assignment():
    data = request.get_json(silent=True) or {}
    user_id = data.get("user_id")
    role_id = data.get("role_id")
    academic_year_id = data.get("academic_year_id") or (
        g.current_academic_year["id"] if g.current_academic_year else None
    )

    if not user_id or role_id is None or not academic_year_id:
        raise APIError(
            "user_id, role_id, and academic_year_id are required.",
            400,
            "missing_fields",
        )

    try:
        role_id_int = int(role_id)
    except (TypeError, ValueError) as exc:
        raise APIError("role_id must be an integer.", 400, "invalid_role_id") from exc

    service = get_service()
    member = service.get_profile(str(user_id))
    if not member or member.get("deleted_at") is not None:
        raise APIError("Active member not found.", 404, "member_not_found")

    role = service.get_officer_role(role_id_int)
    if not role:
        raise APIError("Officer role not found.", 404, "role_not_found")

    year = service.get_academic_year(str(academic_year_id))
    if not year:
        raise APIError("Academic year not found.", 404, "academic_year_not_found")

    created = service.create_officer_assignment(
        user_id=str(user_id),
        role_id=role_id_int,
        academic_year_id=str(academic_year_id),
        assigned_by=g.user_id,
    )
    return jsonify({"item": created}), 201


@bp.delete("/officer-assignments/<assignment_id>")
@require_permission("members", "write")
def delete_officer_assignment(assignment_id: str):
    service = get_service()
    existing = service.get_officer_assignment(assignment_id)
    if not existing:
        raise APIError("Officer assignment not found.", 404, "not_found")

    service.delete_officer_assignment(assignment_id)
    return jsonify({"deleted": True})
