from __future__ import annotations

from tests.conftest import auth_headers


def test_unauthenticated_requests_rejected(client):
    assert client.get("/api/v1/me").status_code == 401
    assert client.get("/api/v1/dues").status_code == 401
    assert client.get("/api/v1/members").status_code == 401


def test_role_permissions_matrix_in_me(client):
    # President: RW everything
    res = client.get("/api/v1/me", headers=auth_headers("user-pres"))
    assert res.status_code == 200
    perms = res.get_json()["permissions"]
    assert perms["treasury"] == {"read": True, "write": True}
    assert perms["volunteer"] == {"read": True, "write": True}
    assert perms["members"] == {"read": True, "write": True}
    assert perms["academic_years"] == {"read": True, "write": True}

    # VP: RW everything
    perms = client.get("/api/v1/me", headers=auth_headers("user-vp")).get_json()["permissions"]
    assert perms["treasury"]["write"] is True
    assert perms["volunteer"]["write"] is True
    assert perms["members"]["write"] is True
    assert perms["academic_years"]["write"] is True

    # Webmaster: Read everything, Write nothing
    perms = client.get("/api/v1/me", headers=auth_headers("user-web")).get_json()["permissions"]
    assert perms["treasury"] == {"read": True, "write": False}
    assert perms["volunteer"] == {"read": True, "write": False}
    assert perms["members"] == {"read": True, "write": False}
    assert perms["academic_years"] == {"read": True, "write": False}

    # Treasurer: RW Treasury only
    perms = client.get("/api/v1/me", headers=auth_headers("user-treas")).get_json()["permissions"]
    assert perms["treasury"] == {"read": True, "write": True}
    assert perms["volunteer"] == {"read": False, "write": False}
    assert perms["members"] == {"read": False, "write": False}

    # Volunteer Coordinator: RW Volunteer only
    perms = client.get("/api/v1/me", headers=auth_headers("user-vol")).get_json()["permissions"]
    assert perms["volunteer"] == {"read": True, "write": True}
    assert perms["treasury"] == {"read": False, "write": False}
    assert perms["members"] == {"read": False, "write": False}

    # Run Captain & regular member: no admin permissions
    for uid in ("user-cap", "user-m1"):
        perms = client.get("/api/v1/me", headers=auth_headers(uid)).get_json()["permissions"]
        assert perms["treasury"] == {"read": False, "write": False}
        assert perms["volunteer"] == {"read": False, "write": False}
        assert perms["members"] == {"read": False, "write": False}
        assert perms["academic_years"] == {"read": True, "write": False}


def test_webmaster_cannot_mutate_any_admin_resource(client, fake_service):
    headers = auth_headers("user-web")

    # Can read admin endpoints
    assert client.get("/api/v1/members", headers=headers).status_code == 200
    assert client.get("/api/v1/volunteer/eligibility", headers=headers).status_code == 200
    assert client.get("/api/v1/officer-assignments", headers=headers).status_code == 200

    # Blocked from writing academic years
    assert (
        client.patch(
            f"/api/v1/academic-years/{fake_service.year_2026_id}",
            json={"dues_due_date": "2026-11-01"},
            headers=headers,
        ).status_code
        == 403
    )

    # Blocked from assigning officer roles
    assert (
        client.post(
            "/api/v1/officer-assignments",
            json={"user_id": "user-m1", "role_id": 12},
            headers=headers,
        ).status_code
        == 403
    )

    # Blocked from creating volunteer opportunities
    assert (
        client.post(
            "/api/v1/volunteer/opportunities",
            json={"name": "BoilerMan Aid Station", "event_date": "2026-09-20"},
            headers=headers,
        ).status_code
        == 403
    )


def test_regular_member_blocked_from_admin_endpoints(client):
    headers = auth_headers("user-m1")
    assert client.get("/api/v1/members", headers=headers).status_code == 403
    assert client.get("/api/v1/volunteer/eligibility", headers=headers).status_code == 403
    assert client.post("/api/v1/academic-years", json={}, headers=headers).status_code == 403
    assert client.post("/api/v1/volunteer/opportunities", json={}, headers=headers).status_code == 403
