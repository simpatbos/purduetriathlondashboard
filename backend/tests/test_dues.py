from __future__ import annotations

import io
from tests.conftest import auth_headers


def _png_file(name: str = "proof.png"):
    return (io.BytesIO(b"\x89PNG\r\n\x1a\nfake-image"), name, "image/png")


def test_dues_submit_deny_resubmit_and_approve_records_membership_history(client, fake_service):
    # Member submits General ($15) dues
    res = client.post(
        "/api/v1/dues",
        data={"tier": "general", "proof": _png_file("venmo.png")},
        content_type="multipart/form-data",
        headers=auth_headers("user-m1"),
    )
    assert res.status_code == 201
    dues = res.get_json()["item"]
    dues_id = dues["id"]
    assert dues["tier"] == "general"
    assert dues["amount_cents"] == 1500
    assert dues["status"] == "pending_approval"

    # Duplicate submission while pending is rejected
    dup = client.post(
        "/api/v1/dues",
        data={"tier": "competitive", "proof": _png_file("venmo2.png")},
        content_type="multipart/form-data",
        headers=auth_headers("user-m1"),
    )
    assert dup.status_code == 409

    # Another regular member cannot inspect user-m1's dues
    assert client.get(f"/api/v1/dues/{dues_id}", headers=auth_headers("user-m2")).status_code == 403

    # Treasurer can inspect signed proof URL
    treas_view = client.get(f"/api/v1/dues/{dues_id}", headers=auth_headers("user-treas"))
    assert treas_view.status_code == 200
    assert "signed.local/dues-proofs/" in treas_view.get_json()["item"]["proof_url"]

    # Webmaster can view but cannot approve/deny
    assert client.get(f"/api/v1/dues/{dues_id}", headers=auth_headers("user-web")).status_code == 200
    assert (
        client.patch(
            f"/api/v1/dues/{dues_id}",
            json={"status": "complete"},
            headers=auth_headers("user-web"),
        ).status_code
        == 403
    )

    # Treasurer denies with a note
    deny = client.patch(
        f"/api/v1/dues/{dues_id}",
        json={"status": "denied", "treasurer_notes": "Screenshot cropped, please re-upload."},
        headers=auth_headers("user-treas"),
    )
    assert deny.status_code == 200
    assert deny.get_json()["item"]["status"] == "denied"

    # Member resubmits on the same record with Competitive ($30)
    resubmit = client.post(
        "/api/v1/dues",
        data={"tier": "competitive", "proof": _png_file("clear_proof.png")},
        content_type="multipart/form-data",
        headers=auth_headers("user-m1"),
    )
    assert resubmit.status_code == 200
    assert resubmit.get_json()["item"]["id"] == dues_id
    assert resubmit.get_json()["item"]["tier"] == "competitive"
    assert resubmit.get_json()["item"]["amount_cents"] == 3000
    assert resubmit.get_json()["item"]["status"] == "pending_approval"

    # Treasurer approves AND upgrades tier to Elite ($150)
    approve = client.patch(
        f"/api/v1/dues/{dues_id}",
        json={"status": "complete", "tier": "elite", "treasurer_notes": "Upgraded to Elite"},
        headers=auth_headers("user-treas"),
    )
    assert approve.status_code == 200
    approved = approve.get_json()["item"]
    assert approved["status"] == "complete"
    assert approved["tier"] == "elite"
    assert approved["amount_cents"] == 15000

    # Verify membership_history automatically recorded 2026-2027 as dues_approved
    me = client.get("/api/v1/me", headers=auth_headers("user-m1")).get_json()
    assert any(
        h["academic_year_label"] == "2026-2027" and h["source"] == "dues_approved"
        for h in me["membership_history"]
    )


def test_dues_rejects_unsupported_file_type(client):
    bad_file = (io.BytesIO(b"hello"), "proof.txt", "text/plain")
    res = client.post(
        "/api/v1/dues",
        data={"tier": "general", "proof": bad_file},
        content_type="multipart/form-data",
        headers=auth_headers("user-m1"),
    )
    assert res.status_code == 400
    assert res.get_json()["code"] == "invalid_file_type"


def test_dues_status_roster_summary_and_rbac(client):
    # Regular member and Volunteer coordinator are forbidden
    assert client.get("/api/v1/dues/status", headers=auth_headers("user-m1")).status_code == 403
    assert client.get("/api/v1/dues/status", headers=auth_headers("user-vol")).status_code == 403

    # Submit and approve dues for user-m1, submit pending for user-m2
    r1 = client.post(
        "/api/v1/dues",
        data={"tier": "competitive", "proof": _png_file("m1.png")},
        content_type="multipart/form-data",
        headers=auth_headers("user-m1"),
    )
    client.patch(
        f"/api/v1/dues/{r1.get_json()['item']['id']}",
        json={"status": "complete"},
        headers=auth_headers("user-treas"),
    )
    client.post(
        "/api/v1/dues",
        data={"tier": "general", "proof": _png_file("m2.png")},
        content_type="multipart/form-data",
        headers=auth_headers("user-m2"),
    )

    # Treasurer and Webmaster can read full roster status
    for uid in ("user-treas", "user-web", "user-pres"):
        res = client.get("/api/v1/dues/status", headers=auth_headers(uid))
        assert res.status_code == 200
        body = res.get_json()
        assert body["summary"]["paid_count"] == 1
        assert body["summary"]["pending_count"] == 1
        assert body["summary"]["unpaid_count"] == body["summary"]["total_members"] - 2
        assert body["summary"]["total_collected_cents"] == 3000
        by_user = {row["user_id"]: row for row in body["items"]}
        assert by_user["user-m1"]["dues_status"] == "complete"
        assert by_user["user-m2"]["dues_status"] == "pending_approval"
        assert by_user["user-cap"]["dues_status"] == "unpaid"


def test_alumni_are_exempt_from_dues(client):
    # Mark user-m2 as alumni
    client.patch("/api/v1/me", json={"is_alumni": True}, headers=auth_headers("user-m2"))

    # Alumni cannot submit dues
    res = client.post(
        "/api/v1/dues",
        data={"tier": "general", "proof": _png_file("alum.png")},
        content_type="multipart/form-data",
        headers=auth_headers("user-m2"),
    )
    assert res.status_code == 400
    assert res.get_json()["code"] == "alumni_dues_exempt"

    # Alumni are excluded from unpaid dues status roster
    roster = client.get("/api/v1/dues/status", headers=auth_headers("user-treas")).get_json()
    user_ids = {row["user_id"] for row in roster["items"]}
    assert "user-m2" not in user_ids
