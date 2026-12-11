from __future__ import annotations

from flask import Blueprint, jsonify, request

from app.auth import get_service, require_auth, require_permission
from app.errors import APIError
from app.validators import validate_academic_year_label, validate_iso_date

bp = Blueprint("academic_years", __name__, url_prefix="/api/v1/academic-years")


@bp.get("")
@require_auth
def list_academic_years():
    service = get_service()
    return jsonify({"items": service.list_academic_years()})


@bp.post("")
@require_permission("academic_years", "write")
def create_academic_year():
    data = request.get_json(silent=True) or {}
    label = validate_academic_year_label(data.get("label", ""))
    start_date = validate_iso_date(data.get("start_date", ""), "start_date")
    end_date = validate_iso_date(data.get("end_date", ""), "end_date")
    dues_due_date = validate_iso_date(data.get("dues_due_date", ""), "dues_due_date")
    is_current = bool(data.get("is_current", False))

    if end_date <= start_date:
        raise APIError("end_date must be after start_date.", 400, "invalid_date_range")

    service = get_service()
    if any(yr["label"] == label for yr in service.list_academic_years()):
        raise APIError(f"Academic year {label} already exists.", 409, "duplicate_academic_year")

    created = service.create_academic_year(
        {
            "label": label,
            "start_date": start_date,
            "end_date": end_date,
            "dues_due_date": dues_due_date,
            "is_current": is_current,
        }
    )
    return jsonify({"item": created}), 201


@bp.patch("/<year_id>")
@require_permission("academic_years", "write")
def update_academic_year(year_id: str):
    service = get_service()
    existing = service.get_academic_year(year_id)
    if not existing:
        raise APIError("Academic year not found.", 404, "not_found")

    data = request.get_json(silent=True) or {}
    updates: dict[str, object] = {}

    if "label" in data:
        updates["label"] = validate_academic_year_label(data["label"])
    if "start_date" in data:
        updates["start_date"] = validate_iso_date(data["start_date"], "start_date")
    if "end_date" in data:
        updates["end_date"] = validate_iso_date(data["end_date"], "end_date")
    if "dues_due_date" in data:
        updates["dues_due_date"] = validate_iso_date(data["dues_due_date"], "dues_due_date")
    if "is_current" in data:
        updates["is_current"] = bool(data["is_current"])

    if not updates:
        raise APIError("No valid fields provided.", 400, "no_fields_provided")

    effective_start = str(updates.get("start_date", existing["start_date"]))
    effective_end = str(updates.get("end_date", existing["end_date"]))
    if effective_end <= effective_start:
        raise APIError("end_date must be after start_date.", 400, "invalid_date_range")

    updated = service.update_academic_year(year_id, updates)
    return jsonify({"item": updated})


@bp.delete("/<year_id>")
@require_permission("academic_years", "write")
def delete_academic_year(year_id: str):
    service = get_service()
    existing = service.get_academic_year(year_id)
    if not existing:
        raise APIError("Academic year not found.", 404, "not_found")
    if existing.get("is_current"):
        raise APIError(
            "Cannot delete the active academic year. Set another academic year as current first.",
            409,
            "cannot_delete_current_year",
        )
    service.delete_academic_year(year_id)
    return jsonify({"deleted": True})
