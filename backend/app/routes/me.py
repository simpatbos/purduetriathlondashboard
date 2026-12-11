from __future__ import annotations

from flask import Blueprint, g, jsonify, request

from app.auth import get_service, require_auth
from app.errors import APIError
from app.supabase_client import utc_now_iso
from app.validators import validate_academic_year_label, validate_tshirt_size

bp = Blueprint("me", __name__, url_prefix="/api/v1")


@bp.get("/me")
@require_auth
def get_me():
    service = get_service()
    user_id = g.user_id
    current_year = g.current_academic_year

    current_dues = None
    nationals_volunteer = {
        "academic_year_id": current_year["id"] if current_year else None,
        "academic_year_label": current_year["label"] if current_year else None,
        "attended_count": 0,
        "required_count": 1,
        "met": False,
        "attended_events": [],
    }

    if current_year:
        current_dues = service.get_dues_by_user_year(user_id, current_year["id"])
        opps = service.list_volunteer_opportunities(academic_year_id=current_year["id"])
        opp_map = {opp["id"]: opp for opp in opps}
        if opp_map:
            records = service.list_volunteer_records(
                user_id=user_id,
                opportunity_ids=list(opp_map.keys()),
            )
            attended_events = [
                {
                    "opportunity_id": rec["opportunity_id"],
                    "name": opp_map[rec["opportunity_id"]]["name"],
                    "event_date": opp_map[rec["opportunity_id"]]["event_date"],
                    "confirmed_at": rec.get("confirmed_at"),
                }
                for rec in records
                if rec.get("status") == "attended" and rec["opportunity_id"] in opp_map
            ]
            nationals_volunteer["attended_count"] = len(attended_events)
            nationals_volunteer["met"] = len(attended_events) >= 1
            nationals_volunteer["attended_events"] = attended_events

    officer_history = service.list_officer_assignments(user_id=user_id)
    membership_history = service.list_membership_history(user_id=user_id)

    return jsonify(
        {
            "profile": g.profile,
            "current_academic_year": current_year,
            "active_roles": g.active_roles,
            "permissions": g.permissions,
            "current_dues": current_dues,
            "nationals_volunteer": nationals_volunteer,
            "officer_history": officer_history,
            "membership_history": membership_history,
        }
    )


@bp.patch("/me")
@require_auth
def update_me():
    data = request.get_json(silent=True) or {}
    updates: dict[str, object] = {}

    if "first_name" in data:
        first_name = str(data["first_name"]).strip()
        if not first_name:
            raise APIError("First name cannot be empty.", 400, "invalid_first_name")
        updates["first_name"] = first_name

    if "last_name" in data:
        last_name = str(data["last_name"]).strip()
        if not last_name:
            raise APIError("Last name cannot be empty.", 400, "invalid_last_name")
        updates["last_name"] = last_name

    if "tshirt_size" in data:
        updates["tshirt_size"] = validate_tshirt_size(data["tshirt_size"])

    if "usat_number" in data:
        raw_usat = data["usat_number"]
        updates["usat_number"] = str(raw_usat).strip() or None if raw_usat is not None else None

    if "is_alumni" in data:
        updates["is_alumni"] = bool(data["is_alumni"])

    if "alumni_email" in data:
        raw_email = data["alumni_email"]
        cleaned = str(raw_email).strip() if raw_email is not None else ""
        if cleaned and "@" not in cleaned:
            raise APIError("Alumni email must be a valid email address.", 400, "invalid_email")
        updates["alumni_email"] = cleaned or None

    if "hide_alumni_email" in data:
        updates["hide_alumni_email"] = bool(data["hide_alumni_email"])

    if "graduation_year" in data:
        raw_grad = data["graduation_year"]
        if raw_grad in (None, ""):
            updates["graduation_year"] = None
        else:
            try:
                grad_year = int(raw_grad)
            except (TypeError, ValueError) as exc:
                raise APIError("Graduation year must be a valid year.", 400, "invalid_year") from exc
            if grad_year < 1950 or grad_year > 2100:
                raise APIError("Graduation year must be between 1950 and 2100.", 400, "invalid_year")
            updates["graduation_year"] = grad_year

    if not updates:
        raise APIError("No valid profile fields provided.", 400, "no_fields_provided")

    service = get_service()
    updated = service.update_profile(g.user_id, updates)
    return jsonify({"profile": updated})


@bp.delete("/me")
@require_auth
def delete_me():
    service = get_service()
    service.update_profile(g.user_id, {"deleted_at": utc_now_iso()})
    service.disable_auth_user(g.user_id)
    return jsonify({"deleted": True, "message": "Account deactivated."})


@bp.get("/me/membership-history")
@require_auth
def list_my_membership_history():
    service = get_service()
    return jsonify({"items": service.list_membership_history(g.user_id)})


@bp.post("/me/membership-history")
@require_auth
def add_my_membership_history():
    data = request.get_json(silent=True) or {}
    label = validate_academic_year_label(data.get("academic_year_label", ""))

    service = get_service()
    # Prevent self-reporting the currently active academic year (which comes from approved dues)
    current_year = g.current_academic_year
    if current_year and label >= current_year["label"]:
        raise APIError(
            "Only past academic years can be self-reported. Current/future years are recorded automatically when dues are approved.",
            400,
            "cannot_self_report_current_year",
        )

    existing_entries = service.list_membership_history(g.user_id)
    for entry in existing_entries:
        if entry["academic_year_label"] == label:
            raise APIError(
                f"Membership history already includes {label}.",
                409,
                "duplicate_membership_history",
            )

    matched_year = next(
        (yr for yr in service.list_academic_years() if yr["label"] == label),
        None,
    )
    created = service.upsert_membership_history(
        user_id=g.user_id,
        academic_year_label=label,
        academic_year_id=matched_year["id"] if matched_year else None,
        source="self_reported",
    )
    return jsonify({"item": created}), 201


@bp.delete("/me/membership-history/<entry_id>")
@require_auth
def delete_my_membership_history(entry_id: str):
    service = get_service()
    entry = service.get_membership_history_entry(entry_id)
    if not entry or entry["user_id"] != g.user_id:
        raise APIError("Membership history entry not found.", 404, "not_found")
    if entry.get("source") != "self_reported":
        raise APIError(
            "Verified membership history entries cannot be removed.",
            403,
            "cannot_delete_verified_history",
        )
    service.delete_membership_history_entry(entry_id)
    return jsonify({"deleted": True})
