"""Seed rich realistic test data into Supabase for browsing all portal dashboards.

Idempotent: safe to run multiple times without creating duplicate users or broken rows.

Usage:
  cd backend && .venv/bin/python -m scripts.seed_test_data
"""

from __future__ import annotations

import struct
import zlib
from typing import Any

from app.config import Config
from app.supabase_client import SupabaseService, utc_now_iso
from scripts.bootstrap import DEMO_USERS, ensure_user_and_role


def make_png_bytes(width: int, height: int, bg_rgb: tuple[int, int, int], bar_rgb: tuple[int, int, int]) -> bytes:
    """Generate a valid minimal PNG image (no Pillow dependency) for sample receipt/proof previews."""
    rows = bytearray()
    for y in range(height):
        rows.append(0)  # filter type 0
        is_bar = y < 56 or (y > height - 24)
        is_stripe = 90 <= y <= 104 or 130 <= y <= 138 or 160 <= y <= 168 or 190 <= y <= 198
        for x in range(width):
            if is_bar:
                r, g, b = bar_rgb
            elif is_stripe and 36 <= x <= width - 36:
                r, g, b = (210, 200, 175)
            elif x < 12 or x >= width - 12:
                r, g, b = (235, 235, 235)
            else:
                r, g, b = bg_rgb
            rows.extend((r, g, b))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(rows), level=6)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


EXTRA_MEMBERS = [
    ("alex.chen@purdue.edu", "Password123!", "Alex", "Chen", "M", "441209", "vice_president"),
    ("maya.patel@purdue.edu", "Password123!", "Maya", "Patel", "S", "558310", "run_captain"),
    ("liam.oconnor@purdue.edu", "Password123!", "Liam", "O'Connor", "L", "669104", "bike_captain"),
    ("chloe.kim@purdue.edu", "Password123!", "Chloe", "Kim", "S", "772018", "swim_captain"),
    ("jordan.brooks@purdue.edu", "Password123!", "Jordan", "Brooks", "XL", None, "social_chair"),
    ("hannah.miller@purdue.edu", "Password123!", "Hannah", "Miller", "M", "883412", "womens_captain"),
    ("ethan.davis@purdue.edu", "Password123!", "Ethan", "Davis", "L", "990211", None),
    ("sofia.ramirez@purdue.edu", "Password123!", "Sofia", "Ramirez", "XS", "331044", None),
    ("noah.wright@purdue.edu", "Password123!", "Noah", "Wright", "M", None, None),
    ("grace.taylor@gmail.com", "Password123!", "Grace", "Taylor", "S", "224501", None),
    ("sam.former@purdue.edu", "Password123!", "Sam", "Former", "L", None, None),
]


def main() -> None:
    service = SupabaseService(Config.SUPABASE_URL, Config.SUPABASE_SECRET_KEY)

    # Ensure academic years exist
    years = {y["label"]: y for y in service.list_academic_years()}
    if "2026-2027" not in years:
        years["2026-2027"] = service.create_academic_year(
            {
                "label": "2026-2027",
                "start_date": "2026-08-17",
                "end_date": "2027-05-14",
                "dues_due_date": "2026-10-01",
                "is_current": True,
            }
        )
    if "2025-2026" not in years:
        years["2025-2026"] = service.create_academic_year(
            {
                "label": "2025-2026",
                "start_date": "2025-08-18",
                "end_date": "2026-05-15",
                "dues_due_date": "2025-10-01",
                "is_current": False,
            }
        )

    yr_curr = years["2026-2027"]
    yr_prev = years["2025-2026"]
    roles_by_slug = {r["slug"]: r for r in service.list_officer_roles()}

    # 1. Ensure base demo accounts + extra realistic members
    users_by_email: dict[str, str] = {}
    for entry in [*DEMO_USERS, *EXTRA_MEMBERS]:
        email, pwd, first, last, size, usat, role_slug = entry
        uid = ensure_user_and_role(
            service, email, pwd, first, last, size, usat, role_slug, yr_curr["id"], roles_by_slug
        )
        users_by_email[email] = uid

    # Mark Grace Taylor as an alumni & Sam Former as a deactivated account (for audit view testing)
    service.update_profile(
        users_by_email["grace.taylor@gmail.com"],
        {
            "is_alumni": True,
            "alumni_email": "grace.taylor@gmail.com",
            "hide_alumni_email": False,
            "graduation_year": 2025,
        },
    )
    service.update_profile(
        users_by_email["sam.former@purdue.edu"],
        {"deleted_at": utc_now_iso()},
    )
    service.disable_auth_user(users_by_email["sam.former@purdue.edu"])

    # Add some past membership history & prior-year officer history
    for email, past_labels in [
        ("president@purdue.edu", ["2024-2025", "2025-2026"]),
        ("alex.chen@purdue.edu", ["2024-2025", "2025-2026"]),
        ("maya.patel@purdue.edu", ["2025-2026"]),
        ("grace.taylor@gmail.com", ["2022-2023", "2023-2024", "2024-2025"]),
        ("member@purdue.edu", ["2025-2026"]),
    ]:
        for lbl in past_labels:
            service.upsert_membership_history(
                user_id=users_by_email[email],
                academic_year_label=lbl,
                academic_year_id=yr_prev["id"] if lbl == "2025-2026" else None,
                source="dues_approved" if lbl == "2025-2026" else "self_reported",
            )

    # Sample PNG buffers for private storage previews
    dues_png = make_png_bytes(420, 280, (253, 251, 245), (10, 10, 10))
    cc_png = make_png_bytes(460, 300, (250, 250, 250), (30, 30, 30))
    receipt_png = make_png_bytes(380, 320, (255, 255, 255), (206, 184, 136))

    treasurer_id = users_by_email["treasurer@purdue.edu"]
    vol_id = users_by_email["volunteer@purdue.edu"]

    # 2. Seed Dues Submissions (mix of To Do pending + Archive complete/denied)
    dues_specs: list[tuple[str, str, int, str, str | None]] = [
        # Pending Approval (shows in Treasury -> Dues -> To Do)
        ("member@purdue.edu", "competitive", 3000, "pending_approval", None),
        ("ethan.davis@purdue.edu", "elite", 15000, "pending_approval", None),
        ("sofia.ramirez@purdue.edu", "general", 1500, "pending_approval", None),
        ("noah.wright@purdue.edu", "competitive", 3000, "pending_approval", None),
        # Completed (shows in Archive + records verified 2026-2027 membership history)
        ("president@purdue.edu", "elite", 15000, "complete", "Verified via TooCool receipt #8821"),
        ("alex.chen@purdue.edu", "elite", 15000, "complete", "Verified"),
        ("maya.patel@purdue.edu", "competitive", 3000, "complete", "Verified"),
        ("liam.oconnor@purdue.edu", "elite", 15000, "complete", "Upgraded from Competitive on 9/14"),
        ("chloe.kim@purdue.edu", "competitive", 3000, "complete", "Verified"),
        ("hannah.miller@purdue.edu", "general", 1500, "complete", "Verified"),
        # Denied (shows in Archive)
        (
            "jordan.brooks@purdue.edu",
            "competitive",
            3000,
            "denied",
            "Screenshot did not show payment confirmation number. Please re-upload full receipt.",
        ),
        (
            "sam.former@purdue.edu",
            "general",
            1500,
            "complete",
            "Verified prior to account deactivation",
        ),
    ]

    for email, tier, amount_cents, status, notes in dues_specs:
        uid = users_by_email[email]
        existing = service.get_dues_by_user_year(uid, yr_curr["id"])
        if existing:
            continue
        path = f"{uid}/seed_dues_2026_2027.png"
        service.upload_file("dues-proofs", path, dues_png, "image/png")
        service.create_dues(
            {
                "user_id": uid,
                "academic_year_id": yr_curr["id"],
                "tier": tier,
                "amount_cents": amount_cents,
                "proof_file_path": path,
                "status": status,
                "treasurer_notes": notes,
                "reviewed_by": treasurer_id if status != "pending_approval" else None,
                "reviewed_at": utc_now_iso() if status != "pending_approval" else None,
            }
        )
        if status == "complete":
            service.upsert_membership_history(uid, yr_curr["label"], yr_curr["id"], "dues_approved")
    print("[seeded] Dues submissions (To Do + Archive)")

    # 3. Seed Reimbursement Requests (mix of Pending Treasury, Pending BOSO, Complete, Denied)
    existing_reimbs = service.list_reimbursements(academic_year_id=yr_curr["id"])
    existing_descs = {r["description"] for r in existing_reimbs}

    reimb_specs: list[tuple[str, int, str, str, str | None]] = [
        # To Do: Pending Treasury Approval
        (
            "maya.patel@purdue.edu",
            14250,
            "Midwest Collegiate Conference Race Entry (3 athletes)",
            "pending_treasury_approval",
            None,
        ),
        (
            "liam.oconnor@purdue.edu",
            6840,
            "Bike pump, spare tubes, and CO2 cartridges for team van",
            "pending_treasury_approval",
            None,
        ),
        (
            "member@purdue.edu",
            4500,
            "BoilerMan Sprint Triathlon registration reimbursement",
            "pending_treasury_approval",
            None,
        ),
        (
            "ethan.davis@purdue.edu",
            8925,
            "Fuel receipt for Champaign regional race carpool",
            "pending_treasury_approval",
            None,
        ),
        # To Do: Pending BOSO Approval
        (
            "chloe.kim@purdue.edu",
            21500,
            "Team hotel deposit for Great Lakes Regionals (2 rooms)",
            "pending_boso_approval",
            "Submitted to BOSO voucher #2026-412, awaiting university disbursement.",
        ),
        (
            "hannah.miller@purdue.edu",
            5480,
            "Post-race recovery snacks and Gatorade for aid tent",
            "pending_boso_approval",
            "Approved by Treasury; queued for BOSO sign-off.",
        ),
        # Archive: Complete
        (
            "president@purdue.edu",
            32000,
            "Purdue Triathlon club banner and race-day canopy weights",
            "complete",
            "BOSO check issued #99104.",
        ),
        (
            "alex.chen@purdue.edu",
            11875,
            "Callout pizza and flyers for Fall Involvement Fair",
            "complete",
            "Reimbursed via BOSO direct deposit.",
        ),
        (
            "sofia.ramirez@purdue.edu",
            3995,
            "Swim lane rental timer batteries and clipboards",
            "complete",
            "Complete.",
        ),
        # Archive: Denied
        (
            "noah.wright@purdue.edu",
            12500,
            "Personal running shoes purchase",
            "denied",
            "Individual gear/shoes are not eligible for club BOSO reimbursement.",
        ),
        (
            "sam.former@purdue.edu",
            3200,
            "Parking pass for fall race weekend",
            "complete",
            "Settled prior to deactivation.",
        ),
    ]

    for idx, (email, amount_cents, desc, status, notes) in enumerate(reimb_specs):
        if desc in existing_descs:
            continue
        uid = users_by_email[email]
        cc_path = f"{uid}/seed_cc_{idx}.png"
        rcpt_path = f"{uid}/seed_receipt_{idx}.png"
        service.upload_file("reimbursements", cc_path, cc_png, "image/png")
        service.upload_file("reimbursements", rcpt_path, receipt_png, "image/png")
        service.create_reimbursement(
            {
                "user_id": uid,
                "academic_year_id": yr_curr["id"],
                "amount_cents": amount_cents,
                "description": desc,
                "cc_statement_path": cc_path,
                "receipt_path": rcpt_path,
                "status": status,
                "treasurer_notes": notes,
                "reviewed_by": treasurer_id if status != "pending_treasury_approval" else None,
                "reviewed_at": utc_now_iso() if status != "pending_treasury_approval" else None,
            }
        )
    print("[seeded] Reimbursement requests (To Do + Archive)")

    # 4. Seed Volunteer Opportunities + Attendance / RSVPs
    existing_opps = {
        o["name"]: o for o in service.list_volunteer_opportunities(academic_year_id=yr_curr["id"])
    }
    opp_specs: list[dict[str, Any]] = [
        {
            "name": "BoilerMan Triathlon Transition Setup",
            "event_date": "2026-09-19",
            "location": "West Lafayette Rec Fields",
            "description": "Set up bike racks, cones, and transition fencing before race start.",
            "records": [
                ("president@purdue.edu", "attended"),
                ("alex.chen@purdue.edu", "attended"),
                ("maya.patel@purdue.edu", "attended"),
                ("liam.oconnor@purdue.edu", "attended"),
                ("chloe.kim@purdue.edu", "attended"),
                ("jordan.brooks@purdue.edu", "no_show"),
            ],
        },
        {
            "name": "Purdue Half-Marathon Water Station #4",
            "event_date": "2026-10-17",
            "location": "Northwestern Ave & Stadium",
            "description": "Hand out water/electrolyte cups and cheer on runners.",
            "records": [
                ("treasurer@purdue.edu", "attended"),
                ("hannah.miller@purdue.edu", "attended"),
                ("ethan.davis@purdue.edu", "attended"),
                ("sofia.ramirez@purdue.edu", "attended"),
            ],
        },
        {
            "name": "Spring Indoor Tri Timing & Check-In",
            "event_date": "2027-02-20",
            "location": "Purdue CoRec Aquatics Center",
            "description": "Assist with athlete packet pickup, swim lap counting, and transition timing.",
            "records": [
                ("member@purdue.edu", "rsvp"),
                ("noah.wright@purdue.edu", "rsvp"),
                ("jordan.brooks@purdue.edu", "rsvp"),
                ("webmaster@purdue.edu", "rsvp"),
            ],
        },
        {
            "name": "Wabash Riverfront Bike Course Marshals",
            "event_date": "2027-03-28",
            "location": "Tapawingo Park",
            "description": "Direct cyclists at key turns along the spring time-trial course.",
            "records": [
                ("maya.patel@purdue.edu", "rsvp"),
                ("ethan.davis@purdue.edu", "rsvp"),
            ],
        },
    ]

    for spec in opp_specs:
        opp = existing_opps.get(spec["name"])
        if not opp:
            opp = service.create_volunteer_opportunity(
                {
                    "academic_year_id": yr_curr["id"],
                    "name": spec["name"],
                    "event_date": spec["event_date"],
                    "location": spec["location"],
                    "description": spec["description"],
                    "created_by": vol_id,
                }
            )
        for email, status in spec["records"]:
            uid = users_by_email[email]
            if service.get_volunteer_record(opp["id"], uid):
                continue
            service.upsert_volunteer_record(
                {
                    "opportunity_id": opp["id"],
                    "user_id": uid,
                    "status": status,
                    "rsvped_at": utc_now_iso(),
                    "confirmed_by": vol_id if status in ("attended", "no_show") else None,
                    "confirmed_at": utc_now_iso() if status in ("attended", "no_show") else None,
                }
            )
    print("[seeded] Volunteer opportunities, RSVPs, and confirmed attendance")
    print("Done! Refresh your browser to browse all test data.")


if __name__ == "__main__":
    main()
