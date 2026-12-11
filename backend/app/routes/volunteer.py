from __future__ import annotations

from flask import Blueprint, g, jsonify, request

from app.auth import get_service, require_auth, require_permission
from app.errors import APIError
from app.permissions import has_permission
from app.supabase_client import utc_now_iso
from app.validators import validate_iso_date, validate_volunteer_status

bp = Blueprint("volunteer", __name__, url_prefix="/api/v1/volunteer")


@bp.get("/opportunities")
@require_auth
def list_opportunities():
    service = get_service()
    academic_year_id = request.args.get("academic_year_id") or (
        g.current_academic_year["id"] if g.current_academic_year else None
    )
    opps = service.list_volunteer_opportunities(academic_year_id=academic_year_id)
    opp_ids = [o["id"] for o in opps]
    all_records = service.list_volunteer_records(opportunity_ids=opp_ids) if opp_ids else []

    can_view_roster = has_permission(g.role_slugs, "volunteer", "read")
    records_by_opp: dict[str, list[dict]] = {}
    for rec in all_records:
        records_by_opp.setdefault(rec["opportunity_id"], []).append(rec)

    items = []
    for opp in opps:
        recs = records_by_opp.get(opp["id"], [])
        my_record = next((r for r in recs if r["user_id"] == g.user_id), None)
        rsvp_count = sum(1 for r in recs if r["status"] == "rsvp")
        attended_count = sum(1 for r in recs if r["status"] == "attended")
        entry = {
            **opp,
            "my_status": my_record["status"] if my_record else None,
            "rsvp_count": rsvp_count,
            "attended_count": attended_count,
            "total_signups": rsvp_count + attended_count,
        }
        if can_view_roster:
            entry["records"] = recs
        items.append(entry)

    return jsonify({"items": items})


@bp.post("/opportunities")
@require_permission("volunteer", "write")
def create_opportunity():
    service = get_service()
    data = request.get_json(silent=True) or {}

    name = str(data.get("name", "")).strip()
    if not name:
        raise APIError("Opportunity name is required.", 400, "missing_name")

    event_date = validate_iso_date(data.get("event_date", ""), "event_date")
    academic_year_id = data.get("academic_year_id") or (
        g.current_academic_year["id"] if g.current_academic_year else None
    )
    if not academic_year_id:
        raise APIError("academic_year_id is required.", 400, "no_academic_year")

    if not service.get_academic_year(str(academic_year_id)):
        raise APIError("Academic year not found.", 404, "academic_year_not_found")

    description = str(data.get("description") or "").strip() or None
    location = str(data.get("location") or "").strip() or None

    created = service.create_volunteer_opportunity(
        {
            "academic_year_id": str(academic_year_id),
            "name": name,
            "event_date": event_date,
            "description": description,
            "location": location,
            "created_by": g.user_id,
        }
    )
    return jsonify({"item": created}), 201


@bp.get("/opportunities/<opp_id>")
@require_auth
def get_opportunity(opp_id: str):
    service = get_service()
    opp = service.get_volunteer_opportunity(opp_id)
    if not opp:
        raise APIError("Volunteer opportunity not found.", 404, "not_found")

    recs = service.list_volunteer_records(opportunity_id=opp_id)
    my_record = next((r for r in recs if r["user_id"] == g.user_id), None)
    can_view_roster = has_permission(g.role_slugs, "volunteer", "read")

    result = {
        **opp,
        "my_status": my_record["status"] if my_record else None,
        "rsvp_count": sum(1 for r in recs if r["status"] == "rsvp"),
        "attended_count": sum(1 for r in recs if r["status"] == "attended"),
    }
    if can_view_roster:
        result["records"] = recs
    return jsonify({"item": result})


@bp.patch("/opportunities/<opp_id>")
@require_permission("volunteer", "write")
def update_opportunity(opp_id: str):
    service = get_service()
    existing = service.get_volunteer_opportunity(opp_id)
    if not existing:
        raise APIError("Volunteer opportunity not found.", 404, "not_found")

    data = request.get_json(silent=True) or {}
    updates: dict[str, object] = {}

    if "name" in data:
        name = str(data["name"]).strip()
        if not name:
            raise APIError("Opportunity name cannot be empty.", 400, "invalid_name")
        updates["name"] = name
    if "event_date" in data:
        updates["event_date"] = validate_iso_date(data["event_date"], "event_date")
    if "description" in data:
        updates["description"] = str(data["description"] or "").strip() or None
    if "location" in data:
        updates["location"] = str(data["location"] or "").strip() or None

    if not updates:
        raise APIError("No valid fields provided.", 400, "no_fields_provided")

    updated = service.update_volunteer_opportunity(opp_id, updates)
    return jsonify({"item": updated})


@bp.delete("/opportunities/<opp_id>")
@require_permission("volunteer", "write")
def delete_opportunity(opp_id: str):
    service = get_service()
    existing = service.get_volunteer_opportunity(opp_id)
    if not existing:
        raise APIError("Volunteer opportunity not found.", 404, "not_found")

    service.delete_volunteer_opportunity(opp_id)
    return jsonify({"deleted": True})


@bp.post("/opportunities/<opp_id>/rsvp")
@require_auth
def rsvp_opportunity(opp_id: str):
    service = get_service()
    opp = service.get_volunteer_opportunity(opp_id)
    if not opp:
        raise APIError("Volunteer opportunity not found.", 404, "not_found")

    existing = service.get_volunteer_record(opp_id, g.user_id)
    if existing and existing["status"] == "attended":
        raise APIError(
            "Your attendance for this event has already been confirmed.",
            409,
            "already_attended",
        )

    record = service.upsert_volunteer_record(
        {
            "opportunity_id": opp_id,
            "user_id": g.user_id,
            "status": "rsvp",
            "rsvped_at": utc_now_iso(),
        }
    )
    return jsonify({"record": record}), 201


@bp.delete("/opportunities/<opp_id>/rsvp")
@require_auth
def cancel_rsvp(opp_id: str):
    service = get_service()
    existing = service.get_volunteer_record(opp_id, g.user_id)
    if not existing:
        raise APIError("RSVP not found.", 404, "not_found")
    if existing["status"] == "attended":
        raise APIError(
            "Confirmed attendance cannot be cancelled by a member.",
            409,
            "already_attended",
        )

    service.delete_volunteer_record(opp_id, g.user_id)
    return jsonify({"deleted": True})


@bp.post("/opportunities/<opp_id>/attendance")
@require_permission("volunteer", "write")
def record_attendance(opp_id: str):
    service = get_service()
    opp = service.get_volunteer_opportunity(opp_id)
    if not opp:
        raise APIError("Volunteer opportunity not found.", 404, "not_found")

    data = request.get_json(silent=True) or {}
    user_id = data.get("user_id")
    if not user_id:
        raise APIError("user_id is required.", 400, "missing_user_id")

    status = validate_volunteer_status(data.get("status", "attended"))
    member = service.get_profile(str(user_id))
    if not member:
        raise APIError("Member not found.", 404, "member_not_found")

    existing = service.get_volunteer_record(opp_id, str(user_id))
    payload: dict[str, object] = {
        "opportunity_id": opp_id,
        "user_id": str(user_id),
        "status": status,
        "rsvped_at": existing.get("rsvped_at") if existing else None,
        "confirmed_by": g.user_id if status in ("attended", "no_show") else None,
        "confirmed_at": utc_now_iso() if status in ("attended", "no_show") else None,
    }
    record = service.upsert_volunteer_record(payload)
    return jsonify({"record": record})


@bp.delete("/opportunities/<opp_id>/attendance/<user_id>")
@require_permission("volunteer", "write")
def delete_attendance(opp_id: str, user_id: str):
    service = get_service()
    existing = service.get_volunteer_record(opp_id, user_id)
    if not existing:
        raise APIError("Volunteer record not found.", 404, "not_found")

    service.delete_volunteer_record(opp_id, user_id)
    return jsonify({"deleted": True})


@bp.get("/eligibility")
@require_permission("volunteer", "read")
def nationals_eligibility():
    service = get_service()
    academic_year_id = request.args.get("academic_year_id") or (
        g.current_academic_year["id"] if g.current_academic_year else None
    )
    if not academic_year_id:
        raise APIError("No academic year available.", 400, "no_academic_year")

    opps = service.list_volunteer_opportunities(academic_year_id=academic_year_id)
    opp_map = {opp["id"]: opp for opp in opps}
    records = service.list_volunteer_records(opportunity_ids=list(opp_map.keys())) if opp_map else []

    attended_by_user: dict[str, list[dict]] = {}
    for rec in records:
        if rec.get("status") == "attended" and rec["opportunity_id"] in opp_map:
            opp = opp_map[rec["opportunity_id"]]
            attended_by_user.setdefault(rec["user_id"], []).append(
                {
                    "opportunity_id": opp["id"],
                    "name": opp["name"],
                    "event_date": opp["event_date"],
                    "confirmed_at": rec.get("confirmed_at"),
                }
            )

    members = service.list_profiles(include_deleted=False)
    items = []
    for member in members:
        events = attended_by_user.get(member["id"], [])
        items.append(
            {
                "user_id": member["id"],
                "first_name": member["first_name"],
                "last_name": member["last_name"],
                "email": member["email"],
                "attended_count": len(events),
                "nationals_eligible": len(events) >= 1,
                "attended_events": events,
            }
        )

    met_count = sum(1 for row in items if row["nationals_eligible"])
    return jsonify(
        {
            "academic_year_id": academic_year_id,
            "summary": {
                "total_members": len(items),
                "met_count": met_count,
                "not_met_count": len(items) - met_count,
            },
            "items": items,
        }
    )
