from __future__ import annotations

from flask import Blueprint, current_app, g, jsonify, request

from app.auth import get_service, require_auth, require_permission
from app.errors import APIError
from app.permissions import has_permission
from app.supabase_client import utc_now_iso
from app.validators import (
    build_storage_path,
    parse_amount_to_cents,
    validate_proof_upload,
    validate_reimbursement_status,
)

bp = Blueprint("reimbursements", __name__, url_prefix="/api/v1/reimbursements")

REIMBURSEMENTS_BUCKET = "reimbursements"


@bp.get("")
@require_auth
def list_reimbursements():
    service = get_service()
    can_view_all = has_permission(g.role_slugs, "treasury", "read")
    scope = request.args.get("scope", "all" if can_view_all else "mine")

    academic_year_id = request.args.get("academic_year_id") or None
    status = request.args.get("status") or None
    if status:
        status = validate_reimbursement_status(status)

    target_user_id = None if (can_view_all and scope != "mine") else g.user_id
    items = service.list_reimbursements(
        user_id=target_user_id,
        academic_year_id=academic_year_id,
        status=status,
    )
    return jsonify({"items": items})


@bp.post("")
@require_auth
def create_reimbursement():
    service = get_service()
    amount_raw = request.form.get("amount", "")
    amount_cents = parse_amount_to_cents(amount_raw)

    description = str(request.form.get("description", "")).strip()
    if not description:
        raise APIError("Description is required.", 400, "missing_description")
    if len(description) > 500:
        raise APIError("Description must be 500 characters or fewer.", 400, "description_too_long")

    academic_year_id = request.form.get("academic_year_id") or (
        g.current_academic_year["id"] if g.current_academic_year else None
    )
    if not academic_year_id:
        raise APIError("No active academic year found.", 400, "no_academic_year")

    year = service.get_academic_year(academic_year_id)
    if not year:
        raise APIError("Academic year not found.", 404, "academic_year_not_found")

    cc_bytes, cc_mime, cc_ext = validate_proof_upload(
        request.files.get("cc_statement"), "cc_statement"
    )
    rcpt_bytes, rcpt_mime, rcpt_ext = validate_proof_upload(
        request.files.get("receipt"), "receipt"
    )

    cc_path = build_storage_path(g.user_id, "cc_statement", cc_ext)
    rcpt_path = build_storage_path(g.user_id, "receipt", rcpt_ext)

    service.upload_file(REIMBURSEMENTS_BUCKET, cc_path, cc_bytes, cc_mime)
    try:
        service.upload_file(REIMBURSEMENTS_BUCKET, rcpt_path, rcpt_bytes, rcpt_mime)
    except Exception:
        service.delete_file(REIMBURSEMENTS_BUCKET, cc_path)
        raise

    created = service.create_reimbursement(
        {
            "user_id": g.user_id,
            "academic_year_id": academic_year_id,
            "amount_cents": amount_cents,
            "description": description,
            "cc_statement_path": cc_path,
            "receipt_path": rcpt_path,
            "status": "pending_treasury_approval",
        }
    )
    return jsonify({"item": created}), 201


@bp.get("/<req_id>")
@require_auth
def get_reimbursement(req_id: str):
    service = get_service()
    item = service.get_reimbursement(req_id)
    if not item:
        raise APIError("Reimbursement request not found.", 404, "not_found")

    can_view_all = has_permission(g.role_slugs, "treasury", "read")
    if item["user_id"] != g.user_id and not can_view_all:
        raise APIError(
            "You do not have permission to view this reimbursement request.",
            403,
            "forbidden",
        )

    ttl = current_app.config.get("SIGNED_URL_EXPIRES_IN", 300)
    cc_url = service.create_signed_url(
        REIMBURSEMENTS_BUCKET, item["cc_statement_path"], expires_in=ttl
    )
    receipt_url = service.create_signed_url(
        REIMBURSEMENTS_BUCKET, item["receipt_path"], expires_in=ttl
    )
    return jsonify(
        {
            "item": {
                **item,
                "cc_statement_url": cc_url,
                "receipt_url": receipt_url,
            }
        }
    )


@bp.patch("/<req_id>")
@require_permission("treasury", "write")
def update_reimbursement(req_id: str):
    service = get_service()
    existing = service.get_reimbursement(req_id)
    if not existing:
        raise APIError("Reimbursement request not found.", 404, "not_found")

    data = request.get_json(silent=True) or {}
    updates: dict[str, object] = {}

    if "status" in data:
        updates["status"] = validate_reimbursement_status(data["status"])

    if "treasurer_notes" in data:
        raw_notes = data["treasurer_notes"]
        updates["treasurer_notes"] = (
            str(raw_notes).strip() or None if raw_notes is not None else None
        )

    if not updates:
        raise APIError("No valid fields provided.", 400, "no_fields_provided")

    updates["reviewed_by"] = g.user_id
    updates["reviewed_at"] = utc_now_iso()

    updated = service.update_reimbursement(req_id, updates)
    return jsonify({"item": updated})


@bp.delete("/<req_id>")
@require_auth
def delete_reimbursement(req_id: str):
    service = get_service()
    existing = service.get_reimbursement(req_id)
    if not existing:
        raise APIError("Reimbursement request not found.", 404, "not_found")

    is_admin = has_permission(g.role_slugs, "members", "write")
    is_owner = existing["user_id"] == g.user_id

    if is_owner and not is_admin:
        if existing["status"] != "pending_treasury_approval":
            raise APIError(
                "Requests can only be withdrawn while pending treasury approval.",
                403,
                "request_locked",
            )
    elif not is_admin:
        raise APIError("You do not have permission to delete this request.", 403, "forbidden")

    cc_path = existing.get("cc_statement_path")
    receipt_path = existing.get("receipt_path")
    service.delete_reimbursement(req_id)
    if cc_path:
        service.delete_file(REIMBURSEMENTS_BUCKET, cc_path)
    if receipt_path:
        service.delete_file(REIMBURSEMENTS_BUCKET, receipt_path)
    return jsonify({"deleted": True})
