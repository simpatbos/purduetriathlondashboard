from __future__ import annotations

from tests.conftest import auth_headers


def test_profile_alumni_and_self_reported_membership_history(client):
    # Update profile + alumni info
    upd = client.patch(
        "/api/v1/me",
        json={
            "tshirt_size": "L",
            "usat_number": "998877",
            "is_alumni": True,
            "alumni_email": "morgan@gmail.com",
            "hide_alumni_email": True,
            "graduation_year": 2026,
        },
        headers=auth_headers("user-m1"),
    )
    assert upd.status_code == 200
    profile = upd.get_json()["profile"]
    assert profile["tshirt_size"] == "L"
    assert profile["is_alumni"] is True
    assert profile["hide_alumni_email"] is True

    # Self-report a past academic year
    add_past = client.post(
        "/api/v1/me/membership-history",
        json={"academic_year_label": "2023-2024"},
        headers=auth_headers("user-m1"),
    )
    assert add_past.status_code == 201
    entry_id = add_past.get_json()["item"]["id"]

    # Cannot self-report the current academic year (2026-2027)
    bad_current = client.post(
        "/api/v1/me/membership-history",
        json={"academic_year_label": "2026-2027"},
        headers=auth_headers("user-m1"),
    )
    assert bad_current.status_code == 400

    # Delete self-reported entry
    assert (
        client.delete(
            f"/api/v1/me/membership-history/{entry_id}",
            headers=auth_headers("user-m1"),
        ).status_code
        == 200
    )


def test_account_soft_delete_blocks_login_but_preserves_audit_records(client, fake_service):
    # Member 1 deletes their own account
    res = client.delete("/api/v1/me", headers=auth_headers("user-m1"))
    assert res.status_code == 200
    assert "user-m1" in fake_service.disabled_users

    # Subsequent authenticated requests are rejected
    assert client.get("/api/v1/me", headers=auth_headers("user-m1")).status_code == 403

    # Active roster hides deleted account by default
    active_ids = [
        m["id"] for m in client.get("/api/v1/members", headers=auth_headers("user-pres")).get_json()["items"]
    ]
    assert "user-m1" not in active_ids

    # Audit view (include_deleted=true) still preserves full record for President/VP/Webmaster
    all_ids = [
        m["id"]
        for m in client.get(
            "/api/v1/members?include_deleted=true", headers=auth_headers("user-pres")
        ).get_json()["items"]
    ]
    assert "user-m1" in all_ids


def test_president_can_edit_due_date_and_assign_multiple_roles(client, fake_service):
    # President edits dues due date for active year
    upd = client.patch(
        f"/api/v1/academic-years/{fake_service.year_2026_id}",
        json={"dues_due_date": "2026-10-15"},
        headers=auth_headers("user-pres"),
    )
    assert upd.status_code == 200
    assert upd.get_json()["item"]["dues_due_date"] == "2026-10-15"

    # Assign two roles to user-m1 in the same academic year (many-to-many)
    r1 = client.post(
        "/api/v1/officer-assignments",
        json={"user_id": "user-m1", "role_id": 3},  # Treasurer
        headers=auth_headers("user-pres"),
    )
    assert r1.status_code == 201
    r2 = client.post(
        "/api/v1/officer-assignments",
        json={"user_id": "user-m1", "role_id": 12},  # Run Captain
        headers=auth_headers("user-pres"),
    )
    assert r2.status_code == 201

    # Duplicate role in same year returns 409
    dup = client.post(
        "/api/v1/officer-assignments",
        json={"user_id": "user-m1", "role_id": 3},
        headers=auth_headers("user-pres"),
    )
    assert dup.status_code == 409

    # Member 1 immediately gets Treasurer write permissions
    me = client.get("/api/v1/me", headers=auth_headers("user-m1")).get_json()
    assert me["permissions"]["treasury"]["write"] is True
    assert len(me["active_roles"]) == 2
