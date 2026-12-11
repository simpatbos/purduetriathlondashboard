"""Bootstrap the initial President account (and optional demo roles) in local/hosted Supabase.

Usage:
  python -m scripts.bootstrap --email pres@purdue.edu --password Password123! --first-name Pete --last-name Boilermaker
  python -m scripts.bootstrap --demo
"""

from __future__ import annotations

import argparse
from app.config import Config
from app.supabase_client import SupabaseService


DEMO_USERS = [
    ("president@purdue.edu", "Password123!", "Pete", "President", "L", "123456", "president"),
    ("treasurer@purdue.edu", "Password123!", "Taylor", "Treasurer", "M", "234567", "treasurer"),
    ("volunteer@purdue.edu", "Password123!", "Val", "Volunteer", "S", None, "volunteer_fundraising"),
    ("webmaster@purdue.edu", "Password123!", "Wes", "Webmaster", "M", None, "webmaster"),
    ("member@purdue.edu", "Password123!", "Morgan", "Member", "M", "345678", None),
]


def ensure_user_and_role(
    service: SupabaseService,
    email: str,
    password: str,
    first_name: str,
    last_name: str,
    tshirt_size: str,
    usat_number: str | None,
    role_slug: str | None,
    current_year_id: str,
    roles_by_slug: dict[str, dict],
) -> str:
    # Look up existing profile by email first
    existing = next((p for p in service.list_profiles(include_deleted=True) if p["email"] == email), None)
    if existing:
        user_id = existing["id"]
        print(f"[skip] User already exists: {email} ({user_id})")
    else:
        res = service.client.auth.admin.create_user(
            {
                "email": email,
                "password": password,
                "email_confirm": True,
                "user_metadata": {
                    "first_name": first_name,
                    "last_name": last_name,
                    "tshirt_size": tshirt_size,
                    "usat_number": usat_number or "",
                },
            }
        )
        user_id = res.user.id
        print(f"[created] User: {email} ({user_id})")

    if role_slug:
        role = roles_by_slug.get(role_slug)
        if not role:
            raise ValueError(f"Unknown officer role slug: {role_slug}")
        existing_assignments = service.list_officer_assignments(
            academic_year_id=current_year_id, user_id=user_id
        )
        already_assigned = any(a["role_id"] == role["id"] for a in existing_assignments)
        if already_assigned:
            print(f"  [skip] Role '{role['name']}' already assigned to {email}")
        else:
            service.create_officer_assignment(
                user_id=user_id,
                role_id=role["id"],
                academic_year_id=current_year_id,
                assigned_by=user_id,
            )
            print(f"  [assigned] Role '{role['name']}' -> {email}")

    return user_id


def main() -> None:
    parser = argparse.ArgumentParser(description="Bootstrap Purdue Triathlon Portal accounts.")
    parser.add_argument("--email", default="president@purdue.edu")
    parser.add_argument("--password", default="Password123!")
    parser.add_argument("--first-name", default="Pete")
    parser.add_argument("--last-name", default="President")
    parser.add_argument("--tshirt-size", default="L")
    parser.add_argument("--demo", action="store_true", help="Also seed Treasurer, Volunteer, Webmaster, and Member demo accounts")
    args = parser.parse_args()

    service = SupabaseService(Config.SUPABASE_URL, Config.SUPABASE_SECRET_KEY)

    current_year = service.get_current_academic_year()
    if not current_year:
        current_year = service.create_academic_year(
            {
                "label": "2026-2027",
                "start_date": "2026-08-17",
                "end_date": "2027-05-14",
                "dues_due_date": "2026-10-01",
                "is_current": True,
            }
        )
        print(f"[created] Current academic year: {current_year['label']}")

    roles_by_slug = {r["slug"]: r for r in service.list_officer_roles()}

    if args.demo:
        for email, password, first, last, size, usat, role_slug in DEMO_USERS:
            ensure_user_and_role(
                service, email, password, first, last, size, usat, role_slug, current_year["id"], roles_by_slug
            )
    else:
        ensure_user_and_role(
            service,
            args.email,
            args.password,
            args.first_name,
            args.last_name,
            args.tshirt_size,
            None,
            "president",
            current_year["id"],
            roles_by_slug,
        )

    print("Bootstrap complete.")


if __name__ == "__main__":
    main()
