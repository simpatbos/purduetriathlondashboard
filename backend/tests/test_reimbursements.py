from __future__ import annotations

import io
from tests.conftest import auth_headers


def _pdf_file(name: str):
    return (io.BytesIO(b"%PDF-1.4 fake-pdf-bytes"), name, "application/pdf")


def test_reimbursement_isolation_workflow_and_locking(client):
    # Member 1 submits a reimbursement with PDF CC statement and receipt
    res = client.post(
        "/api/v1/reimbursements",
        data={
            "amount": "85.50",
            "description": "BoilerMan race entry fee",
            "cc_statement": _pdf_file("statement.pdf"),
            "receipt": _pdf_file("receipt.pdf"),
        },
        content_type="multipart/form-data",
        headers=auth_headers("user-m1"),
    )
    assert res.status_code == 201
    req = res.get_json()["item"]
    req_id = req["id"]
    assert req["amount_cents"] == 8550
    assert req["status"] == "pending_treasury_approval"

    # Member 2 cannot see Member 1's request in list or detail
    m2_list = client.get("/api/v1/reimbursements", headers=auth_headers("user-m2")).get_json()["items"]
    assert m2_list == []
    assert client.get(f"/api/v1/reimbursements/{req_id}", headers=auth_headers("user-m2")).status_code == 403

    # Member 1 can view signed URLs for their own request
    m1_detail = client.get(f"/api/v1/reimbursements/{req_id}", headers=auth_headers("user-m1"))
    assert m1_detail.status_code == 200
    assert "signed.local/reimbursements/" in m1_detail.get_json()["item"]["cc_statement_url"]
    assert "signed.local/reimbursements/" in m1_detail.get_json()["item"]["receipt_url"]

    # Member 1 cannot edit status
    assert (
        client.patch(
            f"/api/v1/reimbursements/{req_id}",
            json={"status": "complete"},
            headers=auth_headers("user-m1"),
        ).status_code
        == 403
    )

    # Treasurer advances to pending_boso_approval
    boso = client.patch(
        f"/api/v1/reimbursements/{req_id}",
        json={"status": "pending_boso_approval", "treasurer_notes": "Submitted to BOSO #441"},
        headers=auth_headers("user-treas"),
    )
    assert boso.status_code == 200
    assert boso.get_json()["item"]["status"] == "pending_boso_approval"

    # Once past pending_treasury_approval, Member 1 can no longer withdraw/delete it
    assert (
        client.delete(f"/api/v1/reimbursements/{req_id}", headers=auth_headers("user-m1")).status_code
        == 403
    )

    # Treasurer marks complete
    done = client.patch(
        f"/api/v1/reimbursements/{req_id}",
        json={"status": "complete"},
        headers=auth_headers("user-treas"),
    )
    assert done.status_code == 200
    assert done.get_json()["item"]["status"] == "complete"


def test_owner_can_withdraw_while_pending_treasury_approval(client):
    res = client.post(
        "/api/v1/reimbursements",
        data={
            "amount": "24.00",
            "description": "Gatorade for aid station",
            "cc_statement": _pdf_file("cc.pdf"),
            "receipt": _pdf_file("rcpt.pdf"),
        },
        content_type="multipart/form-data",
        headers=auth_headers("user-m1"),
    )
    req_id = res.get_json()["item"]["id"]

    delete_res = client.delete(f"/api/v1/reimbursements/{req_id}", headers=auth_headers("user-m1"))
    assert delete_res.status_code == 200
    assert client.get(f"/api/v1/reimbursements/{req_id}", headers=auth_headers("user-m1")).status_code == 404
