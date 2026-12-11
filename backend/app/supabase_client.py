from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from supabase import Client, create_client

from app.errors import APIError


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class SupabaseService:
    """Thin data & storage gateway over Supabase using the server secret key."""

    def __init__(self, url: str, secret_key: str) -> None:
        if not url or not secret_key:
            raise ValueError("SUPABASE_URL and SUPABASE_SECRET_KEY must be configured.")
        self.client: Client = create_client(url, secret_key)

    # --- Auth Admin ---

    def disable_auth_user(self, user_id: str) -> None:
        self.client.auth.admin.update_user_by_id(
            user_id,
            {"ban_duration": "876000h"},  # ~100 years
        )

    def enable_auth_user(self, user_id: str) -> None:
        self.client.auth.admin.update_user_by_id(
            user_id,
            {"ban_duration": "none"},
        )

    # --- Profiles ---

    def get_profile(self, user_id: str) -> dict[str, Any] | None:
        res = (
            self.client.table("profiles")
            .select("*")
            .eq("id", user_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res and res.data else None

    def list_profiles(self, include_deleted: bool = False) -> list[dict[str, Any]]:
        query = self.client.table("profiles").select("*").order("last_name").order("first_name")
        if not include_deleted:
            query = query.is_("deleted_at", "null")
        return query.execute().data or []

    def update_profile(self, user_id: str, fields: dict[str, Any]) -> dict[str, Any] | None:
        res = (
            self.client.table("profiles")
            .update(fields)
            .eq("id", user_id)
            .execute()
        )
        return res.data[0] if res.data else None

    # --- Academic Years ---

    def list_academic_years(self) -> list[dict[str, Any]]:
        return (
            self.client.table("academic_years")
            .select("*")
            .order("start_date", desc=True)
            .execute()
            .data
            or []
        )

    def get_academic_year(self, year_id: str) -> dict[str, Any] | None:
        res = (
            self.client.table("academic_years")
            .select("*")
            .eq("id", year_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res and res.data else None

    def get_current_academic_year(self) -> dict[str, Any] | None:
        res = (
            self.client.table("academic_years")
            .select("*")
            .eq("is_current", True)
            .limit(1)
            .execute()
        )
        return res.data[0] if res and res.data else None

    def create_academic_year(self, payload: dict[str, Any]) -> dict[str, Any]:
        if payload.get("is_current"):
            self.client.table("academic_years").update({"is_current": False}).eq("is_current", True).execute()
        res = self.client.table("academic_years").insert(payload).execute()
        return res.data[0]

    def update_academic_year(self, year_id: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        if payload.get("is_current") is True:
            (
                self.client.table("academic_years")
                .update({"is_current": False})
                .eq("is_current", True)
                .neq("id", year_id)
                .execute()
            )
        res = self.client.table("academic_years").update(payload).eq("id", year_id).execute()
        return res.data[0] if res.data else None

    def delete_academic_year(self, year_id: str) -> bool:
        try:
            res = self.client.table("academic_years").delete().eq("id", year_id).execute()
            return bool(res.data)
        except Exception as exc:
            raise APIError(
                "Cannot delete an academic year that is referenced by club records.",
                409,
                "academic_year_in_use",
            ) from exc

    # --- Officer Roles & Assignments ---

    def list_officer_roles(self) -> list[dict[str, Any]]:
        return (
            self.client.table("officer_roles")
            .select("*")
            .order("sort_order")
            .execute()
            .data
            or []
        )

    def get_officer_role(self, role_id: int) -> dict[str, Any] | None:
        res = (
            self.client.table("officer_roles")
            .select("*")
            .eq("id", role_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res and res.data else None

    def list_officer_assignments(
        self,
        academic_year_id: str | None = None,
        user_id: str | None = None,
    ) -> list[dict[str, Any]]:
        query = (
            self.client.table("officer_assignments")
            .select(
                "id, user_id, role_id, academic_year_id, assigned_by, created_at, "
                "officer_roles(id, slug, name, sort_order), "
                "academic_years(id, label, is_current)"
            )
            .order("created_at")
        )
        if academic_year_id:
            query = query.eq("academic_year_id", academic_year_id)
        if user_id:
            query = query.eq("user_id", user_id)
        return query.execute().data or []

    def get_officer_assignment(self, assignment_id: str) -> dict[str, Any] | None:
        res = (
            self.client.table("officer_assignments")
            .select("*")
            .eq("id", assignment_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res and res.data else None

    def create_officer_assignment(
        self,
        user_id: str,
        role_id: int,
        academic_year_id: str,
        assigned_by: str,
    ) -> dict[str, Any]:
        try:
            res = (
                self.client.table("officer_assignments")
                .insert(
                    {
                        "user_id": user_id,
                        "role_id": role_id,
                        "academic_year_id": academic_year_id,
                        "assigned_by": assigned_by,
                    }
                )
                .execute()
            )
            created = res.data[0]
            rows = self.list_officer_assignments(academic_year_id=academic_year_id, user_id=user_id)
            for row in rows:
                if row["id"] == created["id"]:
                    return row
            return created
        except Exception as exc:
            if "duplicate" in str(exc).lower() or "23505" in str(exc):
                raise APIError(
                    "Member already holds this officer role for the selected academic year.",
                    409,
                    "duplicate_officer_assignment",
                ) from exc
            raise

    def delete_officer_assignment(self, assignment_id: str) -> bool:
        res = (
            self.client.table("officer_assignments")
            .delete()
            .eq("id", assignment_id)
            .execute()
        )
        return bool(res.data)

    # --- Membership History ---

    def list_membership_history(self, user_id: str) -> list[dict[str, Any]]:
        return (
            self.client.table("membership_history")
            .select("*")
            .eq("user_id", user_id)
            .order("academic_year_label", desc=True)
            .execute()
            .data
            or []
        )

    def get_membership_history_entry(self, entry_id: str) -> dict[str, Any] | None:
        res = (
            self.client.table("membership_history")
            .select("*")
            .eq("id", entry_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res and res.data else None

    def upsert_membership_history(
        self,
        user_id: str,
        academic_year_label: str,
        academic_year_id: str | None,
        source: str,
    ) -> dict[str, Any]:
        res = (
            self.client.table("membership_history")
            .upsert(
                {
                    "user_id": user_id,
                    "academic_year_label": academic_year_label,
                    "academic_year_id": academic_year_id,
                    "source": source,
                },
                on_conflict="user_id,academic_year_label",
            )
            .execute()
        )
        return res.data[0]

    def delete_membership_history_entry(self, entry_id: str) -> bool:
        res = (
            self.client.table("membership_history")
            .delete()
            .eq("id", entry_id)
            .execute()
        )
        return bool(res.data)

    # --- Dues Submissions ---

    def list_dues(
        self,
        user_id: str | None = None,
        academic_year_id: str | None = None,
        status: str | None = None,
        tier: str | None = None,
    ) -> list[dict[str, Any]]:
        query = (
            self.client.table("dues_submissions")
            .select(
                "*, "
                "member:profiles!dues_submissions_user_id_fkey(id, email, first_name, last_name, deleted_at), "
                "academic_years(id, label, dues_due_date, is_current)"
            )
            .order("updated_at", desc=True)
        )
        if user_id:
            query = query.eq("user_id", user_id)
        if academic_year_id:
            query = query.eq("academic_year_id", academic_year_id)
        if status:
            query = query.eq("status", status)
        if tier:
            query = query.eq("tier", tier)
        return query.execute().data or []

    def get_dues_by_id(self, dues_id: str) -> dict[str, Any] | None:
        res = (
            self.client.table("dues_submissions")
            .select(
                "*, "
                "member:profiles!dues_submissions_user_id_fkey(id, email, first_name, last_name, deleted_at), "
                "academic_years(id, label, dues_due_date, is_current)"
            )
            .eq("id", dues_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res and res.data else None

    def get_dues_by_user_year(self, user_id: str, academic_year_id: str) -> dict[str, Any] | None:
        res = (
            self.client.table("dues_submissions")
            .select("*")
            .eq("user_id", user_id)
            .eq("academic_year_id", academic_year_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res and res.data else None

    def create_dues(self, payload: dict[str, Any]) -> dict[str, Any]:
        res = self.client.table("dues_submissions").insert(payload).execute()
        return self.get_dues_by_id(res.data[0]["id"]) or res.data[0]

    def update_dues(self, dues_id: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        res = self.client.table("dues_submissions").update(payload).eq("id", dues_id).execute()
        if not res.data:
            return None
        return self.get_dues_by_id(dues_id)

    def delete_dues(self, dues_id: str) -> bool:
        res = self.client.table("dues_submissions").delete().eq("id", dues_id).execute()
        return bool(res.data)

    # --- Reimbursement Requests ---

    def list_reimbursements(
        self,
        user_id: str | None = None,
        academic_year_id: str | None = None,
        status: str | None = None,
    ) -> list[dict[str, Any]]:
        query = (
            self.client.table("reimbursement_requests")
            .select(
                "*, "
                "member:profiles!reimbursement_requests_user_id_fkey(id, email, first_name, last_name, deleted_at), "
                "academic_years(id, label, is_current)"
            )
            .order("created_at", desc=True)
        )
        if user_id:
            query = query.eq("user_id", user_id)
        if academic_year_id:
            query = query.eq("academic_year_id", academic_year_id)
        if status:
            query = query.eq("status", status)
        return query.execute().data or []

    def get_reimbursement(self, req_id: str) -> dict[str, Any] | None:
        res = (
            self.client.table("reimbursement_requests")
            .select(
                "*, "
                "member:profiles!reimbursement_requests_user_id_fkey(id, email, first_name, last_name, deleted_at), "
                "academic_years(id, label, is_current)"
            )
            .eq("id", req_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res and res.data else None

    def create_reimbursement(self, payload: dict[str, Any]) -> dict[str, Any]:
        res = self.client.table("reimbursement_requests").insert(payload).execute()
        return self.get_reimbursement(res.data[0]["id"]) or res.data[0]

    def update_reimbursement(self, req_id: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        res = self.client.table("reimbursement_requests").update(payload).eq("id", req_id).execute()
        if not res.data:
            return None
        return self.get_reimbursement(req_id)

    def delete_reimbursement(self, req_id: str) -> bool:
        res = self.client.table("reimbursement_requests").delete().eq("id", req_id).execute()
        return bool(res.data)

    # --- Volunteer Opportunities & Records ---

    def list_volunteer_opportunities(
        self,
        academic_year_id: str | None = None,
    ) -> list[dict[str, Any]]:
        query = (
            self.client.table("volunteer_opportunities")
            .select("*, academic_years(id, label, is_current)")
            .order("event_date", desc=False)
        )
        if academic_year_id:
            query = query.eq("academic_year_id", academic_year_id)
        return query.execute().data or []

    def get_volunteer_opportunity(self, opp_id: str) -> dict[str, Any] | None:
        res = (
            self.client.table("volunteer_opportunities")
            .select("*, academic_years(id, label, is_current)")
            .eq("id", opp_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res and res.data else None

    def create_volunteer_opportunity(self, payload: dict[str, Any]) -> dict[str, Any]:
        res = self.client.table("volunteer_opportunities").insert(payload).execute()
        return self.get_volunteer_opportunity(res.data[0]["id"]) or res.data[0]

    def update_volunteer_opportunity(
        self,
        opp_id: str,
        payload: dict[str, Any],
    ) -> dict[str, Any] | None:
        res = (
            self.client.table("volunteer_opportunities")
            .update(payload)
            .eq("id", opp_id)
            .execute()
        )
        if not res.data:
            return None
        return self.get_volunteer_opportunity(opp_id)

    def delete_volunteer_opportunity(self, opp_id: str) -> bool:
        res = (
            self.client.table("volunteer_opportunities")
            .delete()
            .eq("id", opp_id)
            .execute()
        )
        return bool(res.data)

    def list_volunteer_records(
        self,
        opportunity_id: str | None = None,
        user_id: str | None = None,
        opportunity_ids: list[str] | None = None,
    ) -> list[dict[str, Any]]:
        query = (
            self.client.table("volunteer_records")
            .select(
                "*, "
                "member:profiles!volunteer_records_user_id_fkey(id, email, first_name, last_name, deleted_at)"
            )
            .order("created_at")
        )
        if opportunity_id:
            query = query.eq("opportunity_id", opportunity_id)
        if user_id:
            query = query.eq("user_id", user_id)
        if opportunity_ids is not None:
            if not opportunity_ids:
                return []
            query = query.in_("opportunity_id", opportunity_ids)
        return query.execute().data or []

    def get_volunteer_record(
        self,
        opportunity_id: str,
        user_id: str,
    ) -> dict[str, Any] | None:
        res = (
            self.client.table("volunteer_records")
            .select("*")
            .eq("opportunity_id", opportunity_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        return res.data[0] if res and res.data else None

    def upsert_volunteer_record(self, payload: dict[str, Any]) -> dict[str, Any]:
        res = (
            self.client.table("volunteer_records")
            .upsert(payload, on_conflict="opportunity_id,user_id")
            .execute()
        )
        record = res.data[0]
        records = self.list_volunteer_records(
            opportunity_id=record["opportunity_id"],
            user_id=record["user_id"],
        )
        return records[0] if records else record

    def delete_volunteer_record(self, opportunity_id: str, user_id: str) -> bool:
        res = (
            self.client.table("volunteer_records")
            .delete()
            .eq("opportunity_id", opportunity_id)
            .eq("user_id", user_id)
            .execute()
        )
        return bool(res.data)

    # --- Private Storage ---

    def upload_file(
        self,
        bucket: str,
        path: str,
        content_bytes: bytes,
        content_type: str,
    ) -> str:
        self.client.storage.from_(bucket).upload(
            path,
            content_bytes,
            {"content-type": content_type, "upsert": "true"},
        )
        return path

    def create_signed_url(self, bucket: str, path: str, expires_in: int = 300) -> str:
        res = self.client.storage.from_(bucket).create_signed_url(path, expires_in)
        if isinstance(res, dict):
            return res.get("signedURL") or res.get("signedUrl") or res.get("signed_url") or ""
        return ""

    def delete_file(self, bucket: str, path: str) -> None:
        try:
            self.client.storage.from_(bucket).remove([path])
        except Exception:
            # Best-effort cleanup so DB mutations don't fail if object is already gone
            pass
