
import os
import subprocess
import sys

import pytest

from backend.app import config
from backend.app.services import responder, search
from database.models import Ticket


def test_health(client):
    body = client.get("/api/health").json()
    assert body["status"] == "ok" and body["llm"] is None


def test_ticket_creation_stores_prediction(client, make_ticket):
    t = make_ticket()
    assert t["category"] == t["prediction"]["category"] == "REFUND"
    assert t["priority"] == t["prediction"]["priority"]
    assert t["status"] == "open" and not t["is_demo"]
    assert client.get(f"/api/tickets/{t['id']}").json()["message"] == t["message"]


@pytest.mark.parametrize(
    "patch",
    [
        {"message": "   "},
        {"subject": ""},
        {"customer_email": "nope"},
        {"channel": "fax"},
    ],
)
def test_ticket_validation(client, patch):
    body = {
        "subject": "Hi",
        "message": "Where is my order?",
        "customer_name": "A",
        **patch,
    }
    assert client.post("/api/tickets", json=body).status_code == 422


def test_unknown_ids_return_404(client):
    assert client.get("/api/tickets/999999").status_code == 404
    assert client.post("/api/tickets/999999/suggestion").status_code == 404
    assert client.delete("/api/kb/999999").status_code == 404
    assert client.get("/api/nope").status_code == 404


def test_filters_search_sort_and_pagination(client, make_ticket):
    low = make_ticket(
        "How can I unsubscribe from the newsletter?",
        "Newsletter",
        "Zed",
    )
    urgent = make_ticket(
        "My account was hacked, I can't log in",
        "Hacked 100%",
        "Ann",
    )

    ids = lambda **p: [
        t["id"]
        for t in client.get("/api/tickets", params=p).json()["items"]
    ]

    assert ids() == [urgent["id"], low["id"]]
    assert ids(sort="oldest") == [low["id"], urgent["id"]]
    assert ids(sort="priority")[0] == urgent["id"]
    assert ids(priority="urgent") == [urgent["id"]]
    assert ids(category="SUBSCRIPTION") == [low["id"]]
    assert ids(q="zed") == [low["id"]]
    assert ids(q="100%") == [urgent["id"]]
    assert ids(status="resolved") == []

    page = client.get("/api/tickets?page=2&page_size=1").json()
    assert page["total"] == 2
    assert page["items"][0]["id"] == low["id"]


def test_similar_tickets_excludes_self_and_ranks(client, make_ticket):
    first = make_ticket(
        "I forgot my password and can't sign in",
        "Login",
    )
    make_ticket(
        "The reset password email never arrived so I can't log in",
        "Password reset",
    )
    make_ticket(
        "How can I unsubscribe from the newsletter?",
        "Newsletter",
    )

    hits = client.get(f"/api/tickets/{first['id']}/similar").json()

    assert hits[0]["subject"] == "Password reset"
    assert first["id"] not in [h["id"] for h in hits]

    client.delete(f"/api/tickets/{hits[0]['id']}")

    assert "Password reset" not in [
        h["subject"]
        for h in client.get(
            f"/api/tickets/{first['id']}/similar"
        ).json()
    ]


def test_kb_lifecycle(client, refund_faq):
    q = lambda: client.get(
        "/api/kb/search",
        params={"q": "when will I get my money back"},
    ).json()

    assert q()[0]["entry_id"] == refund_faq["id"]

    assert client.post(
        f"/api/kb/{refund_faq['id']}/reindex"
    ).json()["chunk_count"] == 1

    assert client.post("/api/kb/reindex").json() == {
        "entries": 1,
        "passages": 1,
    }

    assert len(q()) == 1
    assert client.delete(
        f"/api/kb/{refund_faq['id']}"
    ).status_code == 204

    assert q() == []
    assert client.get("/api/kb").json() == []


def test_template_draft_quotes_evidence(client, make_ticket, refund_faq):
    t = make_ticket("How long until my refund arrives?")

    d = client.post(
        f"/api/tickets/{t['id']}/suggestion"
    ).json()

    assert d["generator"] == "template"
    assert d["evidence_sufficient"]
    assert refund_faq["content"] in d["text"]
    assert [s["entry_id"] for s in d["sources"]] == [
        refund_faq["id"]
    ]


def test_draft_admits_missing_evidence(client, make_ticket):
    t = make_ticket()

    d = client.post(
        f"/api/tickets/{t['id']}/suggestion"
    ).json()

    assert not d["evidence_sufficient"]
    assert d["sources"] == []


def test_approve_edit_flow(client, make_ticket, refund_faq):
    t = make_ticket()

    client.post(f"/api/tickets/{t['id']}/suggestion")
    d = client.post(
        f"/api/tickets/{t['id']}/suggestion"
    ).json()

    assert len(
        client.get(f"/api/tickets/{t['id']}").json()["responses"]
    ) == 1

    assert client.patch(
        f"/api/responses/{d['id']}",
        json={"text": "Edited"},
    ).json()["text"] == "Edited"

    done = client.post(
        f"/api/responses/{d['id']}/approve",
        json={"text": "Edited again"},
    ).json()

    assert done["status"] == "approved"
    assert done["original_text"] == d["text"]

    assert client.post(
        f"/api/responses/{d['id']}/reject",
        json={},
    ).status_code == 409

    after = client.get(f"/api/tickets/{t['id']}").json()

    assert after["status"] == "pending"
    assert after["feedback"][0]["edited"] is True


def test_corrections_keep_original_prediction_and_feed_analytics(
    client,
    make_ticket,
):
    t = make_ticket()

    r = client.post(
        f"/api/tickets/{t['id']}/corrections",
        json={"category": "PAYMENT", "priority": "urgent"},
    ).json()

    assert (r["category"], r["priority"]) == ("PAYMENT", "urgent")
    assert r["prediction"]["category"] == "REFUND"

    assert client.post(
        f"/api/tickets/{t['id']}/corrections",
        json={},
    ).status_code == 422

    d = client.post(
        f"/api/tickets/{t['id']}/suggestion"
    ).json()

    client.post(
        f"/api/responses/{d['id']}/reject",
        json={"reason": "Too vague"},
    )

    client.post(
        f"/api/tickets/{t['id']}/feedback",
        json={"helpful": False},
    )

    a = client.get("/api/analytics?days=7").json()

    assert (
        a["totals"]["tickets"]
        == a["totals"]["in_range"]
        == a["volume"][-1]["tickets"]
        == 1
    )

    assert a["totals"]["ai_reviewed"] == 1
    assert a["totals"]["high_priority"] == 1

    assert a["categories"] == [
        {"category": "PAYMENT", "tickets": 1}
    ]

    f = a["feedback"]

    assert (
        f["rejected"],
        f["not_helpful"],
        f["category_corrected_tickets"],
    ) == (1, 1, 1)

    assert {
        "kind": "category",
        "from": "REFUND",
        "to": "PAYMENT",
        "count": 1,
    } in f["corrections"]


def test_empty_analytics_has_no_invented_numbers(client):
    a = client.get("/api/analytics").json()

    assert not any(a["totals"].values())
    assert a["categories"] == []
    assert a["issues"] == []
    assert sum(d["tickets"] for d in a["volume"]) == 0


def test_clearing_demo_keeps_user_data(client, make_ticket):
    mine = make_ticket()

    client.post("/api/demo")

    assert client.get("/api/tickets").json()["total"] > 20

    client.delete("/api/demo")

    assert [
        t["id"]
        for t in client.get("/api/tickets").json()["items"]
    ] == [mine["id"]]

    assert client.get("/api/health").json()["indexed_passages"] == 0


def test_llm_failure_falls_back_to_template(
    client,
    make_ticket,
    refund_faq,
    monkeypatch,
):
    monkeypatch.setattr(config, "llm_enabled", lambda: True)

    def boom(*_):
        raise TimeoutError

    monkeypatch.setattr(responder, "llm_draft", boom)

    t = make_ticket()

    d = client.post(
        f"/api/tickets/{t['id']}/suggestion"
    ).json()

    assert d["generator"] == "template"
    assert "TimeoutError" in d["generator_detail"]


@pytest.mark.parametrize(
    "payload,ok",
    [
        (
            {
                "reply": "Within 7 days.",
                "evidence_sufficient": True,
                "source_ids": [5],
            },
            True,
        ),
        (
            {
                "reply": "Within 7 days.",
                "evidence_sufficient": True,
                "source_ids": [99],
            },
            False,
        ),
        (
            {
                "reply": "Within 7 days.",
                "evidence_sufficient": True,
                "source_ids": [],
            },
            False,
        ),
    ],
)
def test_llm_output_is_checked_against_evidence(
    monkeypatch,
    payload,
    ok,
):
    import json
    from types import SimpleNamespace as N

    import anthropic

    sent = {}

    def create(**kwargs):
        sent.update(kwargs)
        return N(
            stop_reason="end_turn",
            model="test-model",
            content=[
                N(type="text", text=json.dumps(payload))
            ],
        )

    monkeypatch.setattr(
        anthropic,
        "Anthropic",
        lambda **_: N(beta=N(messages=N(create=create))),
    )

    monkeypatch.setattr(config, "llm_enabled", lambda: True)

    ticket = Ticket(
        customer_name="Ana Diaz",
        customer_email="ana@x.com",
        subject="Refund",
        message="When?",
        category="REFUND",
    )

    hit = {
        "entry_id": 5,
        "title": "Refunds",
        "passage": "Within 7 days.",
        "score": 0.9,
        "is_evidence": True,
    }

    d = responder.draft_reply(ticket, [hit])

    assert d["generator"] == ("llm" if ok else "template")
    assert "ana@x.com" not in str(sent)
    assert "Diaz" not in str(sent)


def test_ticket_intake_survives_missing_embedding_model(
    client,
    make_ticket,
    monkeypatch,
):
    monkeypatch.setenv("SUPPORTFLOW_DISABLE_EMBEDDINGS", "1")

    t = make_ticket()

    assert client.get(
        f"/api/tickets/{t['id']}/similar"
    ).status_code == 503

    assert client.post(
        f"/api/tickets/{t['id']}/suggestion"
    ).status_code == 201

    monkeypatch.delenv("SUPPORTFLOW_DISABLE_EMBEDDINGS")

    client.post("/api/kb/reindex")

    assert client.get("/api/health").json()["indexed_tickets"] == 1


def test_data_survives_restart(tmp_path):
    """Two separate processes share one database file and authenticate."""

    code = """
import os
import sys

from fastapi.testclient import TestClient
from backend.app.main import app

email = os.environ["SUPPORTFLOW_ADMIN_EMAIL"]
password = os.environ["SUPPORTFLOW_ADMIN_PASSWORD"]

with TestClient(app) as c:

    login = c.post(
        "/api/auth/login",
        json={
            "email": email,
            "password": password,
        },
    )

    assert login.status_code == 200, login.text

    if sys.argv[1] == "write":

        response = c.post(
            "/api/tickets",
            json={
                "subject": "Persist",
                "message": "Where is my order?",
                "customer_name": "P",
            },
        )

        assert response.status_code == 201, response.text

    else:

        response = c.get("/api/tickets")

        assert response.status_code == 200, response.text
        assert response.json()["items"][0]["subject"] == "Persist"

        health = c.get("/api/health")

        assert health.status_code == 200, health.text
        assert health.json()["indexed_tickets"] == 1
"""

    env = {
        **os.environ,
        "SUPPORTFLOW_DB": str(tmp_path / "p.db"),
        "SUPPORTFLOW_SEED_DEMO": "false",
    }

    for step in ("write", "read"):
        result = subprocess.run(
            [sys.executable, "-c", code, step],
            env=env,
            capture_output=True,
            text=True,
        )

        assert result.returncode == 0, (
            f"Subprocess '{step}' failed.\n"
            f"STDOUT:\n{result.stdout}\n"
            f"STDERR:\n{result.stderr}"
        )
