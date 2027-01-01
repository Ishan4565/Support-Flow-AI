"""Customer portal, conversations, customer feedback and article editing."""
import os
import subprocess
import sys

import pytest

TICKET = {"subject": "Refund", "message": "I want a refund for my order, please."}


def submit(customer, **patch):
    response = customer.post("/api/customer/tickets", json={**TICKET, **patch})
    assert response.status_code == 201, response.text
    return response.json()


def test_conversation_between_customer_and_admin(client, register):
    customer = register("Ana Diaz")
    ticket = submit(customer)
    url = f"/api/customer/tickets/{ticket['id']}"
    assert ticket["category"] == "REFUND" and ticket["created_at"].endswith("Z")
    assert [m["body"] for m in ticket["messages"]] == [TICKET["message"]]

    seen = client.get(f"/api/tickets/{ticket['id']}").json()
    assert seen["customer_id"] == customer.user["id"] and seen["customer_name"] == "Ana Diaz"

    reply = client.post(f"/api/admin/tickets/{ticket['id']}/messages", json={"body": " Looking into it. "})
    assert reply.status_code == 201 and reply.json()["body"] == "Looking into it."
    detail = customer.get(url).json()
    assert detail["status"] == "pending"
    assert [m["sender_role"] for m in detail["messages"]] == ["customer", "admin"]

    assert customer.post(f"{url}/messages", json={"body": "Thanks"}).status_code == 201
    seen = client.get(f"/api/tickets/{ticket['id']}").json()
    assert seen["status"] == "open"  # waiting for an agent again
    assert [m["body"] for m in seen["messages"]] == [TICKET["message"], "Looking into it.", "Thanks"]

    assert customer.post(f"{url}/close").json()["status"] == "resolved"
    assert customer.post(f"{url}/messages", json={"body": "One more"}).status_code == 409


def test_customers_only_reach_their_own_tickets(client, register, make_ticket):
    owner, other = register(), register()
    ticket = submit(owner)
    unowned = make_ticket()
    assert [t["id"] for t in owner.get("/api/customer/tickets").json()] == [ticket["id"]]
    assert other.get("/api/customer/tickets").json() == []
    for ticket_id in (ticket["id"], unowned["id"]):
        url = f"/api/customer/tickets/{ticket_id}"
        assert other.get(url).status_code == 404
        assert other.post(f"{url}/messages", json={"body": "Hi"}).status_code == 404
        assert other.post(f"{url}/close").status_code == 404
        assert other.post(f"{url}/feedback", json={"helpful": True}).status_code == 404
    assert client.get("/api/customer/tickets").status_code == 403


@pytest.mark.parametrize("patch", [{"subject": "  "}, {"message": "       "}, {"channel": "fax"}])
def test_blank_tickets_are_refused(client, register, patch):
    assert register().post("/api/customer/tickets", json={**TICKET, **patch}).status_code == 422


def test_blank_replies_are_refused(client, register):
    customer = register()
    ticket = submit(customer)
    for browser, url in ((customer, "/api/customer"), (client, "/api/admin")):
        assert browser.post(f"{url}/tickets/{ticket['id']}/messages", json={"body": "  \n "}).status_code == 422


def test_admin_cannot_reply_where_nobody_would_see_it(client, make_ticket):
    url = f"/api/admin/tickets/{make_ticket()['id']}/messages"
    assert client.post(url, json={"body": "Hello"}).status_code == 409


def test_customer_feedback_is_reported(client, register):
    customer = register()
    ticket = submit(customer)
    url = f"/api/customer/tickets/{ticket['id']}"
    assert customer.post(f"{url}/feedback", json={"helpful": True}).status_code == 409
    customer.post(f"{url}/close")
    customer.post(f"{url}/feedback", json={"helpful": True})
    rated = customer.post(f"{url}/feedback", json={"helpful": False, "comment": "Too slow"}).json()
    assert rated["customer_rating"] is False

    stats = client.get("/api/analytics").json()
    assert stats["customer_feedback"] == {
        "satisfied": 0, "not_satisfied": 1,
        "comments": [{"ticket_id": ticket["id"], "helpful": False, "comment": "Too slow"}]}
    assert stats["feedback"]["not_helpful"] == 0  # agent ratings stay separate


def test_editing_an_article_updates_search(client, refund_faq):
    body = {"title": "Where is my parcel?", "content": "Parcels arrive within 3 working days.", "kind": "faq"}
    edited = client.put(f"/api/kb/{refund_faq['id']}", json=body).json()
    assert edited["title"] == body["title"] and edited["chunk_count"] == 1
    hits = client.get("/api/kb/search", params={"q": "when does my parcel arrive"}).json()
    assert [h["passage"] for h in hits] == [body["content"]]
    assert client.put(f"/api/kb/{refund_faq['id']}", json={**body, "content": " "}).status_code == 422
    assert client.put("/api/kb/999999", json=body).status_code == 404


def test_article_is_unchanged_when_indexing_fails(client, refund_faq, monkeypatch):
    monkeypatch.setenv("SUPPORTFLOW_DISABLE_EMBEDDINGS", "1")
    body = {"title": "New", "content": "Completely new content.", "kind": "faq"}
    assert client.put(f"/api/kb/{refund_faq['id']}", json=body).status_code == 503
    assert client.get("/api/kb").json()[0]["title"] == refund_faq["title"]


def test_search_accepts_unusual_digits(client):
    assert client.get("/api/tickets", params={"q": "²"}).status_code == 200


def test_customer_session_and_tickets_survive_restart(tmp_path):
    code = """
import sys
from pathlib import Path
from fastapi.testclient import TestClient
from backend.app.main import app
saved = Path(sys.argv[2])
login = {"email": "ana@test.local", "password": "customer-password"}
with TestClient(app) as c:
    if sys.argv[1] == "write":
        assert c.post("/api/auth/register", json={**login, "full_name": "Ana"}).status_code == 201
        assert c.post("/api/customer/tickets", json={"subject": "Persist", "message": "Where is it?"}).status_code == 201
        saved.write_text(c.cookies["supportflow_session"])
    else:
        c.cookies.set("supportflow_session", saved.read_text())
        assert c.get("/api/auth/me").json()["email"] == login["email"]
        c.cookies.clear()
        assert c.post("/api/auth/login", json=login).status_code == 200
        ticket = c.get("/api/customer/tickets").json()[0]
        assert ticket["subject"] == "Persist"
        assert c.get(f"/api/customer/tickets/{ticket['id']}").json()["messages"][0]["body"] == "Where is it?"
"""
    env = {**os.environ, "SUPPORTFLOW_DB": str(tmp_path / "p.db"), "SUPPORTFLOW_DISABLE_EMBEDDINGS": "1"}
    for step in ("write", "read"):
        result = subprocess.run([sys.executable, "-c", code, step, str(tmp_path / "cookie")],
                                env=env, capture_output=True, text=True)
        assert result.returncode == 0, result.stderr
