from __future__ import annotations

from tests.conftest import auth_headers


def test_volunteer_rsvp_confirmation_walkin_and_nationals_eligibility(client):
    # Volunteer coordinator creates an opportunity
    create = client.post(
        "/api/v1/volunteer/opportunities",
        json={
            "name": "BoilerMan Tri Setup",
            "event_date": "2026-09-19",
            "location": "West Lafayette",
            "description": "Transition area setup",
        },
        headers=auth_headers("user-vol"),
    )
    assert create.status_code == 201
    opp_id = create.get_json()["item"]["id"]

    # Member 1 RSVPs
    rsvp = client.post(
        f"/api/v1/volunteer/opportunities/{opp_id}/rsvp",
        headers=auth_headers("user-m1"),
    )
    assert rsvp.status_code == 201
    assert rsvp.get_json()["record"]["status"] == "rsvp"

    # Before attendance is confirmed, Nationals requirement is NOT met
    me_before = client.get("/api/v1/me", headers=auth_headers("user-m1")).get_json()
    assert me_before["nationals_volunteer"]["met"] is False

    # Member 1 can cancel RSVP before attendance is confirmed, then RSVP again
    assert (
        client.delete(
            f"/api/v1/volunteer/opportunities/{opp_id}/rsvp",
            headers=auth_headers("user-m1"),
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/volunteer/opportunities/{opp_id}/rsvp",
            headers=auth_headers("user-m1"),
        ).status_code
        == 201
    )

    # Coordinator confirms Member 1 attended AND assigns Member 2 as a walk-in
    c1 = client.post(
        f"/api/v1/volunteer/opportunities/{opp_id}/attendance",
        json={"user_id": "user-m1", "status": "attended"},
        headers=auth_headers("user-vol"),
    )
    assert c1.status_code == 200
    assert c1.get_json()["record"]["status"] == "attended"

    c2 = client.post(
        f"/api/v1/volunteer/opportunities/{opp_id}/attendance",
        json={"user_id": "user-m2", "status": "attended"},
        headers=auth_headers("user-vol"),
    )
    assert c2.status_code == 200

    # Member 1 cannot cancel once attendance is confirmed
    assert (
        client.delete(
            f"/api/v1/volunteer/opportunities/{opp_id}/rsvp",
            headers=auth_headers("user-m1"),
        ).status_code
        == 409
    )

    # Member 1 Nationals requirement is now Met
    me_after = client.get("/api/v1/me", headers=auth_headers("user-m1")).get_json()
    assert me_after["nationals_volunteer"]["met"] is True
    assert me_after["nationals_volunteer"]["attended_count"] == 1

    # Eligibility endpoint reports both Member 1 and Member 2 as eligible
    elig = client.get("/api/v1/volunteer/eligibility", headers=auth_headers("user-vol")).get_json()
    by_user = {row["user_id"]: row for row in elig["items"]}
    assert by_user["user-m1"]["nationals_eligible"] is True
    assert by_user["user-m2"]["nationals_eligible"] is True
    assert by_user["user-cap"]["nationals_eligible"] is False
