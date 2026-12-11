from __future__ import annotations

import uuid
from copy import deepcopy
from typing import Any
import pytest

from app import create_app
from app.errors import APIError
from app.supabase_client import utc_now_iso

CANONICAL_ROLES = [
    {"id": 1, "slug": "president", "name": "President", "sort_order": 1},
    {"id": 2, "slug": "vice_president", "name": "Vice President", "sort_order": 2},
    {"id": 3, "slug": "treasurer", "name": "Treasurer", "sort_order": 3},
    {"id": 4, "slug": "webmaster", "name": "Webmaster", "sort_order": 4},
    {"id": 5, "slug": "volunteer_fundraising", "name": "Volunteer & Fundraising", "sort_order": 5},
    {"id": 6, "slug": "travel_coordinator", "name": "Travel Coordinator", "sort_order": 6},
    {"id": 7, "slug": "race_director", "name": "Race Director", "sort_order": 7},
    {"id": 8, "slug": "assistant_race_director", "name": "Assistant Race Director", "sort_order": 8},
    {"id": 9, "slug": "social_media", "name": "Social Media", "sort_order": 9},
    {"id": 10, "slug": "social_chair", "name": "Social Chair", "sort_order": 10},
    {"id": 11, "slug": "womens_captain", "name": "Women's Captain", "sort_order": 11},
    {"id": 12, "slug": "run_captain", "name": "Run Captain", "sort_order": 12},
    {"id": 13, "slug": "bike_captain", "name": "Bike Captain", "sort_order": 13},
    {"id": 14, "slug": "swim_captain", "name": "Swim Captain", "sort_order": 14},
]


class FakeSupabaseService:
    """In-memory test double matching SupabaseService's exact interface."""

    def __init__(self) -> None:
        self.profiles: dict[str, dict[str, Any]] = {}
        self.disabled_users: set[str] = set()
        self.academic_years: dict[str, dict[str, Any]] = {}
        self.officer_roles: dict[int, dict[str, Any]] = {r["id"]: dict(r) for r in CANONICAL_ROLES}
        self.officer_assignments: dict[str, dict[str, Any]] = {}
        self.membership_history: dict[str, dict[str, Any]] = {}
        self.dues: dict[str, dict[str, Any]] = {}
        self.reimbursements: dict[str, dict[str, Any]] = {}
        self.volunteer_opportunities: dict[str, dict[str, Any]] = {}
        self.volunteer_records: dict[tuple[str, str], dict[str, Any]] = {}
        self.storage: dict[tuple[str, str], tuple[bytes, str]] = {}

        # Seed default academic year + users covering every key role
        self.year_2026_id = "year-2026-2027"
        self.academic_years[self.year_2026_id] = {
            "id": self.year_2026_id,
            "label": "2026-2027",
            "start_date": "2026-08-17",
            "end_date": "2027-05-14",
            "dues_due_date": "2026-10-01",
            "is_current": True,
        }
        self.year_2025_id = "year-2025-2026"
        self.academic_years[self.year_2025_id] = {
            "id": self.year_2025_id,
            "label": "2025-2026",
            "start_date": "2025-08-18",
            "end_date": "2026-05-15",
            "dues_due_date": "2025-10-01",
            "is_current": False,
        }

        self._seed_user("user-pres", "pres@purdue.edu", "Pete", "President", role_id=1)
        self._seed_user("user-vp", "vp@purdue.edu", "Vicki", "VicePres", role_id=2)
        self._seed_user("user-treas", "treas@purdue.edu", "Taylor", "Treasurer", role_id=3)
        self._seed_user("user-web", "web@purdue.edu", "Wes", "Webmaster", role_id=4)
        self._seed_user("user-vol", "vol@purdue.edu", "Val", "Volunteer", role_id=5)
        self._seed_user("user-cap", "cap@purdue.edu", "Casey", "Captain", role_id=12)
        self._seed_user("user-m1", "m1@purdue.edu", "Morgan", "One", role_id=None)
        self._seed_user("user-m2", "m2@purdue.edu", "Riley", "Two", role_id=None)

    def _seed_user(
        self,
        user_id: str,
        email: str,
        first_name: str,
        last_name: str,
        role_id: int | None,
    ) -> None:
        now = utc_now_iso()
        self.profiles[user_id] = {
            "id": user_id,
            "email": email,
            "first_name": first_name,
            "last_name": last_name,
            "tshirt_size": "M",
            "usat_number": None,
            "is_alumni": False,
            "alumni_email": None,
            "hide_alumni_email": False,
            "graduation_year": None,
            "deleted_at": None,
            "created_at": now,
            "updated_at": now,
        }
        if role_id is not None:
            self.create_officer_assignment(user_id, role_id, self.year_2026_id, "user-pres")

    # --- Auth Admin ---
    def disable_auth_user(self, user_id: str) -> None:
        self.disabled_users.add(user_id)

    def enable_auth_user(self, user_id: str) -> None:
        self.disabled_users.discard(user_id)

    # --- Profiles ---
    def get_profile(self, user_id: str) -> dict[str, Any] | None:
        p = self.profiles.get(user_id)
        return deepcopy(p) if p else None

    def list_profiles(self, include_deleted: bool = False) -> list[dict[str, Any]]:
        rows = [
            deepcopy(p)
            for p in self.profiles.values()
            if include_deleted or p.get("deleted_at") is None
        ]
        return sorted(rows, key=lambda r: (r["last_name"], r["first_name"]))

    def update_profile(self, user_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
        if user_id not in self.profiles:
            return None
        self.profiles[user_id].update(fields)
        self.profiles[user_id]["updated_at"] = utc_now_iso()
        return deepcopy(self.profiles[user_id])

    # --- Academic Years ---
    def list_academic_years(self) -> list[dict[str, Any]]:
        return sorted(
            [deepcopy(y) for y in self.academic_years.values()],
            key=lambda y: y["start_date"],
            reverse=True,
        )

    def get_academic_year(self, year_id: str) -> dict[str, Any] | None:
        y = self.academic_years.get(year_id)
        return deepcopy(y) if y else None

    def get_current_academic_year(self) -> dict[str, Any] | None:
        for y in self.academic_years.values():
            if y.get("is_current"):
                return deepcopy(y)
        return None

    def create_academic_year(self, payload: dict[str, Any]) -> dict[str, Any]:
        if payload.get("is_current"):
            for y in self.academic_years.values():
                y["is_current"] = False
        new_id = str(uuid.uuid4())
        row = {"id": new_id, **payload}
        self.academic_years[new_id] = row
        return deepcopy(row)

    def update_academic_year(self, year_id: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        if year_id not in self.academic_years:
            return None
        if payload.get("is_current") is True:
            for k, y in self.academic_years.items():
                if k != year_id:
                    y["is_current"] = False
        self.academic_years[year_id].update(payload)
        return deepcopy(self.academic_years[year_id])

    def delete_academic_year(self, year_id: str) -> bool:
        in_use = (
            any(a["academic_year_id"] == year_id for a in self.officer_assignments.values())
            or any(d["academic_year_id"] == year_id for d in self.dues.values())
            or any(r["academic_year_id"] == year_id for r in self.reimbursements.values())
            or any(o["academic_year_id"] == year_id for o in self.volunteer_opportunities.values())
        )
        if in_use:
            raise APIError(
                "Cannot delete an academic year that is referenced by club records.",
                409,
                "academic_year_in_use",
            )
        return self.academic_years.pop(year_id, None) is not None

    # --- Officer Roles & Assignments ---
    def list_officer_roles(self) -> list[dict[str, Any]]:
        return sorted([deepcopy(r) for r in self.officer_roles.values()], key=lambda r: r["sort_order"])

    def get_officer_role(self, role_id: int) -> dict[str, Any] | None:
        r = self.officer_roles.get(role_id)
        return deepcopy(r) if r else None

    def _hydrate_assignment(self, a: dict[str, Any]) -> dict[str, Any]:
        year = self.academic_years.get(a["academic_year_id"])
        return {
            **deepcopy(a),
            "officer_roles": deepcopy(self.officer_roles.get(a["role_id"])),
            "academic_years": (
                {"id": year["id"], "label": year["label"], "is_current": year["is_current"]}
                if year
                else None
            ),
        }

    def list_officer_assignments(
        self,
        academic_year_id: str | None = None,
        user_id: str | None = None,
    ) -> list[dict[str, Any]]:
        rows = []
        for a in self.officer_assignments.values():
            if academic_year_id and a["academic_year_id"] != academic_year_id:
                continue
            if user_id and a["user_id"] != user_id:
                continue
            rows.append(self._hydrate_assignment(a))
        return rows

    def get_officer_assignment(self, assignment_id: str) -> dict[str, Any] | None:
        a = self.officer_assignments.get(assignment_id)
        return deepcopy(a) if a else None

    def create_officer_assignment(
        self,
        user_id: str,
        role_id: int,
        academic_year_id: str,
        assigned_by: str,
    ) -> dict[str, Any]:
        for existing in self.officer_assignments.values():
            if (
                existing["user_id"] == user_id
                and existing["role_id"] == role_id
                and existing["academic_year_id"] == academic_year_id
            ):
                raise APIError(
                    "Member already holds this officer role for the selected academic year.",
                    409,
                    "duplicate_officer_assignment",
                )
        aid = str(uuid.uuid4())
        row = {
            "id": aid,
            "user_id": user_id,
            "role_id": role_id,
            "academic_year_id": academic_year_id,
            "assigned_by": assigned_by,
            "created_at": utc_now_iso(),
        }
        self.officer_assignments[aid] = row
        return self._hydrate_assignment(row)

    def delete_officer_assignment(self, assignment_id: str) -> bool:
        return self.officer_assignments.pop(assignment_id, None) is not None

    # --- Membership History ---
    def list_membership_history(self, user_id: str) -> list[dict[str, Any]]:
        rows = [
            deepcopy(e)
            for e in self.membership_history.values()
            if e["user_id"] == user_id
        ]
        return sorted(rows, key=lambda e: e["academic_year_label"], reverse=True)

    def get_membership_history_entry(self, entry_id: str) -> dict[str, Any] | None:
        e = self.membership_history.get(entry_id)
        return deepcopy(e) if e else None

    def upsert_membership_history(
        self,
        user_id: str,
        academic_year_label: str,
        academic_year_id: str | None,
        source: str,
    ) -> dict[str, Any]:
        for existing in self.membership_history.values():
            if (
                existing["user_id"] == user_id
                and existing["academic_year_label"] == academic_year_label
            ):
                existing["academic_year_id"] = academic_year_id
                existing["source"] = source
                return deepcopy(existing)
        eid = str(uuid.uuid4())
        row = {
            "id": eid,
            "user_id": user_id,
            "academic_year_label": academic_year_label,
            "academic_year_id": academic_year_id,
            "source": source,
            "created_at": utc_now_iso(),
        }
        self.membership_history[eid] = row
        return deepcopy(row)

    def delete_membership_history_entry(self, entry_id: str) -> bool:
        return self.membership_history.pop(entry_id, None) is not None

    # --- Dues ---
    def _hydrate_member_stub(self, user_id: str) -> dict[str, Any] | None:
        p = self.profiles.get(user_id)
        if not p:
            return None
        return {
            "id": p["id"],
            "email": p["email"],
            "first_name": p["first_name"],
            "last_name": p["last_name"],
            "deleted_at": p["deleted_at"],
        }

    def _hydrate_dues(self, d: dict[str, Any]) -> dict[str, Any]:
        yr = self.academic_years.get(d["academic_year_id"])
        return {
            **deepcopy(d),
            "member": self._hydrate_member_stub(d["user_id"]),
            "academic_years": (
                {
                    "id": yr["id"],
                    "label": yr["label"],
                    "dues_due_date": yr["dues_due_date"],
                    "is_current": yr["is_current"],
                }
                if yr
                else None
            ),
        }

    def list_dues(
        self,
        user_id: str | None = None,
        academic_year_id: str | None = None,
        status: str | None = None,
        tier: str | None = None,
    ) -> list[dict[str, Any]]:
        rows = []
        for d in self.dues.values():
            if user_id and d["user_id"] != user_id:
                continue
            if academic_year_id and d["academic_year_id"] != academic_year_id:
                continue
            if status and d["status"] != status:
                continue
            if tier and d["tier"] != tier:
                continue
            rows.append(self._hydrate_dues(d))
        return rows

    def get_dues_by_id(self, dues_id: str) -> dict[str, Any] | None:
        d = self.dues.get(dues_id)
        return self._hydrate_dues(d) if d else None

    def get_dues_by_user_year(self, user_id: str, academic_year_id: str) -> dict[str, Any] | None:
        for d in self.dues.values():
            if d["user_id"] == user_id and d["academic_year_id"] == academic_year_id:
                return deepcopy(d)
        return None

    def create_dues(self, payload: dict[str, Any]) -> dict[str, Any]:
        did = str(uuid.uuid4())
        now = utc_now_iso()
        row = {
            "id": did,
            "treasurer_notes": None,
            "reviewed_by": None,
            "reviewed_at": None,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.dues[did] = row
        return self._hydrate_dues(row)

    def update_dues(self, dues_id: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        if dues_id not in self.dues:
            return None
        self.dues[dues_id].update(payload)
        self.dues[dues_id]["updated_at"] = utc_now_iso()
        return self._hydrate_dues(self.dues[dues_id])

    def delete_dues(self, dues_id: str) -> bool:
        return self.dues.pop(dues_id, None) is not None

    # --- Reimbursements ---
    def _hydrate_reimbursement(self, r: dict[str, Any]) -> dict[str, Any]:
        yr = self.academic_years.get(r["academic_year_id"])
        return {
            **deepcopy(r),
            "member": self._hydrate_member_stub(r["user_id"]),
            "academic_years": (
                {"id": yr["id"], "label": yr["label"], "is_current": yr["is_current"]}
                if yr
                else None
            ),
        }

    def list_reimbursements(
        self,
        user_id: str | None = None,
        academic_year_id: str | None = None,
        status: str | None = None,
    ) -> list[dict[str, Any]]:
        rows = []
        for r in self.reimbursements.values():
            if user_id and r["user_id"] != user_id:
                continue
            if academic_year_id and r["academic_year_id"] != academic_year_id:
                continue
            if status and r["status"] != status:
                continue
            rows.append(self._hydrate_reimbursement(r))
        return rows

    def get_reimbursement(self, req_id: str) -> dict[str, Any] | None:
        r = self.reimbursements.get(req_id)
        return self._hydrate_reimbursement(r) if r else None

    def create_reimbursement(self, payload: dict[str, Any]) -> dict[str, Any]:
        rid = str(uuid.uuid4())
        now = utc_now_iso()
        row = {
            "id": rid,
            "treasurer_notes": None,
            "reviewed_by": None,
            "reviewed_at": None,
            "created_at": now,
            "updated_at": now,
            **payload,
        }
        self.reimbursements[rid] = row
        return self._hydrate_reimbursement(row)

    def update_reimbursement(self, req_id: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        if req_id not in self.reimbursements:
            return None
        self.reimbursements[req_id].update(payload)
        self.reimbursements[req_id]["updated_at"] = utc_now_iso()
        return self._hydrate_reimbursement(self.reimbursements[req_id])

    def delete_reimbursement(self, req_id: str) -> bool:
        return self.reimbursements.pop(req_id, None) is not None

    # --- Volunteer ---
    def _hydrate_opp(self, o: dict[str, Any]) -> dict[str, Any]:
        yr = self.academic_years.get(o["academic_year_id"])
        return {
            **deepcopy(o),
            "academic_years": (
                {"id": yr["id"], "label": yr["label"], "is_current": yr["is_current"]}
                if yr
                else None
            ),
        }

    def list_volunteer_opportunities(
        self,
        academic_year_id: str | None = None,
    ) -> list[dict[str, Any]]:
        rows = [
            self._hydrate_opp(o)
            for o in self.volunteer_opportunities.values()
            if not academic_year_id or o["academic_year_id"] == academic_year_id
        ]
        return sorted(rows, key=lambda o: o["event_date"])

    def get_volunteer_opportunity(self, opp_id: str) -> dict[str, Any] | None:
        o = self.volunteer_opportunities.get(opp_id)
        return self._hydrate_opp(o) if o else None

    def create_volunteer_opportunity(self, payload: dict[str, Any]) -> dict[str, Any]:
        oid = str(uuid.uuid4())
        now = utc_now_iso()
        row = {"id": oid, "created_at": now, "updated_at": now, **payload}
        self.volunteer_opportunities[oid] = row
        return self._hydrate_opp(row)

    def update_volunteer_opportunity(
        self,
        opp_id: str,
        payload: dict[str, Any],
    ) -> dict[str, Any] | None:
        if opp_id not in self.volunteer_opportunities:
            return None
        self.volunteer_opportunities[opp_id].update(payload)
        self.volunteer_opportunities[opp_id]["updated_at"] = utc_now_iso()
        return self._hydrate_opp(self.volunteer_opportunities[opp_id])

    def delete_volunteer_opportunity(self, opp_id: str) -> bool:
        removed = self.volunteer_opportunities.pop(opp_id, None) is not None
        if removed:
            for key in [k for k in self.volunteer_records if k[0] == opp_id]:
                self.volunteer_records.pop(key, None)
        return removed

    def list_volunteer_records(
        self,
        opportunity_id: str | None = None,
        user_id: str | None = None,
        opportunity_ids: list[str] | None = None,
    ) -> list[dict[str, Any]]:
        rows = []
        for rec in self.volunteer_records.values():
            if opportunity_id and rec["opportunity_id"] != opportunity_id:
                continue
            if user_id and rec["user_id"] != user_id:
                continue
            if opportunity_ids is not None and rec["opportunity_id"] not in opportunity_ids:
                continue
            rows.append({**deepcopy(rec), "member": self._hydrate_member_stub(rec["user_id"])})
        return rows

    def get_volunteer_record(
        self,
        opportunity_id: str,
        user_id: str,
    ) -> dict[str, Any] | None:
        rec = self.volunteer_records.get((opportunity_id, user_id))
        return deepcopy(rec) if rec else None

    def upsert_volunteer_record(self, payload: dict[str, Any]) -> dict[str, Any]:
        key = (payload["opportunity_id"], payload["user_id"])
        existing = self.volunteer_records.get(key)
        now = utc_now_iso()
        if existing:
            existing.update(payload)
            existing["updated_at"] = now
            row = existing
        else:
            row = {
                "id": str(uuid.uuid4()),
                "rsvped_at": None,
                "confirmed_by": None,
                "confirmed_at": None,
                "created_at": now,
                "updated_at": now,
                **payload,
            }
            self.volunteer_records[key] = row
        return {**deepcopy(row), "member": self._hydrate_member_stub(row["user_id"])}

    def delete_volunteer_record(self, opportunity_id: str, user_id: str) -> bool:
        return self.volunteer_records.pop((opportunity_id, user_id), None) is not None

    # --- Storage ---
    def upload_file(
        self,
        bucket: str,
        path: str,
        content_bytes: bytes,
        content_type: str,
    ) -> str:
        self.storage[(bucket, path)] = (content_bytes, content_type)
        return path

    def create_signed_url(self, bucket: str, path: str, expires_in: int = 300) -> str:
        return f"https://signed.local/{bucket}/{path}?expires={expires_in}"

    def delete_file(self, bucket: str, path: str) -> None:
        self.storage.pop((bucket, path), None)


def auth_headers(user_id: str) -> dict[str, str]:
    return {"Authorization": f"Bearer token-for-{user_id}"}


@pytest.fixture()
def fake_service() -> FakeSupabaseService:
    return FakeSupabaseService()


@pytest.fixture()
def client(fake_service: FakeSupabaseService):
    def fake_jwt_verifier(token: str) -> dict[str, Any]:
        if token.startswith("token-for-"):
            return {"sub": token[len("token-for-") :]}
        raise ValueError("bad token")

    app = create_app(
        config_overrides={"TESTING": True, "JWT_VERIFIER": fake_jwt_verifier},
        supabase_service=fake_service,
    )
    return app.test_client()
