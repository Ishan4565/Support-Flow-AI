"""Image uploads, access to them, and their analysis."""
import base64
import io
import os
import subprocess
import sys

import anthropic
import pytest
from PIL import Image

from backend.app import config
from fakes import FakeClaude, api_error, images, picture

TICKET = {"subject": "Broken", "message": "My box arrived torn, I want a refund."}


@pytest.fixture
def claude(monkeypatch):
    return FakeClaude(monkeypatch)


def submit(customer, files=None):
    response = customer.post("/api/customer/tickets", data=TICKET, files=files or images("box.png"))
    assert response.status_code == 201, response.text
    return response.json()


def stored():
    return sorted(p.name for p in config.UPLOAD_DIR.glob("*")) if config.UPLOAD_DIR.exists() else []


def test_customer_sends_several_images_with_a_ticket(client, register):
    customer = register()
    files = [("images", ("a.jpg", picture("JPEG"), "image/jpeg")),
             ("images", ("b.png", picture("PNG"), "image/png")),
             ("images", ("c.webp", picture("WEBP"), "image/webp"))]
    sent = submit(customer, files)["messages"][0]["attachments"]
    assert [(a["original_name"], a["mime_type"]) for a in sent] == [
        ("a.jpg", "image/jpeg"), ("b.png", "image/png"), ("c.webp", "image/webp")]
    assert (sent[0]["width"], sent[0]["height"], sent[0]["uploader_role"]) == (40, 30, "customer")

    for attachment, (_, (_, data, mime)) in zip(sent, files):
        image = customer.get(f"/api/customer/attachments/{attachment['id']}")
        assert image.content == data and image.headers["content-type"] == mime
        assert image.headers["x-content-type-options"] == "nosniff" and "private" in image.headers["cache-control"]


def test_both_sides_reply_with_images_and_text_is_optional(client, register):
    customer = register()
    ticket = submit(customer)
    reply = customer.post(f"/api/customer/tickets/{ticket['id']}/messages", files=images("more.png"))
    assert reply.status_code == 201 and reply.json()["body"] == ""
    reply = client.post(f"/api/admin/tickets/{ticket['id']}/messages",
                        data={"body": "Like this?"}, files=images("one.png", "two.png"))
    assert reply.status_code == 201, reply.text

    messages = customer.get(f"/api/customer/tickets/{ticket['id']}").json()["messages"]
    assert [len(m["attachments"]) for m in messages] == [1, 1, 2]
    from_admin = messages[2]["attachments"][0]
    assert from_admin["uploader_role"] == "admin"
    assert customer.get(f"/api/customer/attachments/{from_admin['id']}").status_code == 200
    # A form without images still needs text.
    assert customer.post(f"/api/customer/tickets/{ticket['id']}/messages", data={"body": " "},
                         files=[("other", ("x.png", picture(), "image/png"))]).status_code == 422


@pytest.mark.parametrize("name,data,mime,status", [
    ("run.exe", b"MZ\x90\x00" * 50, "application/octet-stream", 415),
    ("run.png", b"MZ\x90\x00" * 50, "image/png", 415),
    ("page.jpg", b"<html><script>alert(1)</script></html>", "image/jpeg", 415),
    ("logo.svg", b"<svg xmlns='http://www.w3.org/2000/svg'/>", "image/svg+xml", 415),
    ("photo.gif", picture("GIF"), "image/gif", 415),
    ("hidden.png", picture("GIF"), "image/png", 415),
    ("real.png", picture(), "text/html", 415),
    ("cut.png", picture("PNG", (300, 300))[:120], "image/png", 415),
    ("empty.png", b"", "image/png", 415),
])
def test_other_files_are_refused_and_nothing_is_saved(client, register, name, data, mime, status):
    customer, before = register(), stored()
    files = images("good.png") + [("images", (name, data, mime))]
    response = customer.post("/api/customer/tickets", data=TICKET, files=files)
    assert response.status_code == status and name in response.json()["detail"]
    assert customer.get("/api/customer/tickets").json() == [] and stored() == before


def test_size_count_and_pixel_limits(client, register, monkeypatch):
    customer = register()
    limits = customer.get("/api/customer/upload-limits").json()
    assert limits == {"max_images": 5, "max_bytes": 8 * 1024 * 1024, "types": ["image/jpeg", "image/png", "image/webp"]}
    post = lambda files: customer.post("/api/customer/tickets", data=TICKET, files=files)
    assert post(images(*"abcdef")).status_code == 413
    monkeypatch.setattr("backend.app.services.attachments.MAX_PIXELS", 100)
    assert "pixels" in post(images("a.png")).json()["detail"]
    monkeypatch.setattr(config, "MAX_IMAGE_BYTES", 50)
    assert "larger than" in post(images("a.png")).json()["detail"]
    assert post([("images", ("a.png", b"x" * 2_000_000, "image/png"))]).status_code == 413


def test_names_from_users_never_reach_the_disk(client, register):
    files = [("images", ("../../../evil.php\\..\\x.png", picture(), "image/png"))]
    before = set(stored())
    attachment = submit(register(), files)["messages"][0]["attachments"][0]
    assert attachment["original_name"] == "x.png" and "stored_name" not in attachment
    (new,) = set(stored()) - before
    assert len(new) == 36 and new.endswith(".png")


def test_only_participants_can_open_an_image(client, register, anonymous):
    owner, other = register(), register()
    ticket = submit(owner)
    image_id = ticket["messages"][0]["attachments"][0]["id"]
    url = f"/api/customer/attachments/{image_id}"
    assert owner.get(url).status_code == 200
    assert other.get(url).status_code == 404
    assert anonymous.get(url).status_code == 401
    assert client.get(url).status_code == 403
    assert client.get(f"/api/admin/attachments/{image_id}").status_code == 200
    assert owner.get(f"/api/admin/attachments/{image_id}").status_code == 403
    assert client.get("/api/admin/attachments/999999").status_code == 404
    assert other.post(f"/api/customer/tickets/{ticket['id']}/messages", files=images("a.png")).status_code == 404
    assert anonymous.post("/api/customer/tickets", data=TICKET, files=images("a.png")).status_code == 401
    # Naming the admin app in a link only selects the cookie.
    assert owner.get(f"/api/admin/attachments/{image_id}?app=admin").status_code == 401
    for path in (f"/uploads/{stored()[0]}", f"/database/uploads/{stored()[0]}"):
        assert not client.get(path).headers["content-type"].startswith("image/")


def test_image_links_use_the_admin_session(client, register, anonymous):
    image_id = submit(register())["messages"][0]["attachments"][0]["id"]
    login = {"email": os.environ["SUPPORTFLOW_ADMIN_EMAIL"], "password": os.environ["SUPPORTFLOW_ADMIN_PASSWORD"]}
    assert anonymous.post("/api/auth/login", json=login, headers={"X-SupportFlow-App": "admin"}).status_code == 200
    assert anonymous.get(f"/api/admin/attachments/{image_id}").status_code == 401
    assert anonymous.get(f"/api/admin/attachments/{image_id}?app=admin").status_code == 200


def test_staff_images_on_the_record_stay_internal(client, register, make_ticket):
    customer = register()
    ticket = submit(customer)
    url = f"/api/tickets/{ticket['id']}/attachments"
    detail = client.post(url, files=images("from-email.png")).json()
    (internal,) = detail["record_images"]
    assert "from-email.png" not in customer.get(f"/api/customer/tickets/{ticket['id']}").text
    assert customer.get(f"/api/customer/attachments/{internal['id']}").status_code == 404
    assert customer.post(url, files=images("a.png")).status_code == 403
    assert client.post(url, files=images("a.png", field="other")).status_code == 422
    # Also for tickets without a portal customer.
    assert client.post(f"/api/tickets/{make_ticket()['id']}/attachments", files=images("a.png")).status_code == 201


def test_deleting_a_ticket_removes_its_files(client, register):
    before = stored()
    ticket = submit(register(), images("a.png", "b.png"))
    assert len(stored()) == len(before) + 2
    assert client.delete(f"/api/tickets/{ticket['id']}").status_code == 204
    assert stored() == before


def test_images_survive_a_restart(tmp_path):
    code = """
import sys
from fastapi.testclient import TestClient
from backend.app.main import app
sys.path.insert(0, "tests")
from fakes import images, picture
login = {"email": "ana@test.local", "password": "customer-password"}
with TestClient(app) as c:
    if sys.argv[1] == "write":
        assert c.post("/api/auth/register", json={**login, "full_name": "Ana"}).status_code == 201
        assert c.post("/api/customer/tickets", data={"subject": "S", "message": "Torn box"}, files=images("a.png")).status_code == 201
    else:
        assert c.post("/api/auth/login", json=login).status_code == 200
        ticket = c.get("/api/customer/tickets/1").json()
        image = c.get(f"/api/customer/attachments/{ticket['messages'][0]['attachments'][0]['id']}")
        assert image.status_code == 200 and image.content == picture()
"""
    env = {**os.environ, "SUPPORTFLOW_DB": str(tmp_path / "p.db"), "SUPPORTFLOW_DISABLE_EMBEDDINGS": "1"}
    for step in ("write", "read"):
        result = subprocess.run([sys.executable, "-c", code, step], env=env, capture_output=True, text=True)
        assert result.returncode == 0, result.stderr
    assert len(list((tmp_path / "uploads").iterdir())) == 1


# ---- Analysis ----------------------------------------------------------------------------
def admin_images(client, ticket):
    detail = client.get(f"/api/tickets/{ticket['id']}").json()
    return [a for m in detail["messages"] for a in m["attachments"]]


def test_analysis_is_stored_for_staff_only(client, register, claude):
    customer = register("Ana Diaz")
    ticket = submit(customer, images("a.png", "b.png"))
    first, second = admin_images(client, ticket)
    assert first["analysis_status"] == second["analysis_status"] == "complete"
    assert first["analysis_detail"] == "test-model"
    assert [f["certainty"] for f in first["analysis"]["findings"]] == ["visible", "possible"]
    assert "torn" not in customer.get(f"/api/customer/tickets/{ticket['id']}").text.replace(TICKET["message"], "")

    (request,) = claude.inspections  # One call for both images.
    assert TICKET["message"] in str(request) and customer.user["email"] not in str(request) and "Diaz" not in str(request)
    client.post(f"/api/tickets/{ticket['id']}/image-analysis")
    assert len(claude.inspections) == 1  # Finished images are not paid for again.


def test_copies_sent_for_analysis_have_no_location_data(client, register, claude):
    exif = Image.Exif()
    exif[0x010E] = "secret place"
    exif[0x0112] = 6  # Rotated
    submit(register(), [("images", ("a.jpg", picture("JPEG", exif=exif), "image/jpeg"))])
    sent = next(b for b in claude.inspections[0]["messages"][0]["content"] if b["type"] == "image")
    copy = Image.open(io.BytesIO(base64.b64decode(sent["source"]["data"])))
    assert not copy.getexif() and copy.size == (30, 40)


def test_findings_reach_the_draft(client, register, claude):
    ticket = submit(register())
    claude.replies = ["Hi Ana, I am sorry about the box. Could you share your order ID?"]
    draft = client.post(f"/api/tickets/{ticket['id']}/suggestion").json()
    assert draft["generator"] == "llm" and draft["image_count"] == 1
    assert "The top left corner is torn." in claude.prompt and '"possible"' in claude.prompt
    assert "<requested_resolution>refund<" in claude.prompt
    assert "Priority:" in claude.prompt and "Category:" in claude.prompt


def test_without_a_key_analysis_is_reported_as_not_done(client, register):
    ticket = submit(register())
    (image,) = admin_images(client, ticket)
    assert image["analysis_status"] == "unavailable" and image["analysis"] is None
    assert "API key" in image["analysis_detail"]
    draft = client.post(f"/api/tickets/{ticket['id']}/suggestion").json()
    assert draft["generator"] == "template" and draft["image_count"] == 0
    assert client.get("/api/health").json()["vision"] is None


@pytest.mark.parametrize("error,reads_images,status,reason", [
    (TimeoutError(), True, "failed", "TimeoutError"),
    (api_error(anthropic.RateLimitError, 429), True, "failed", "RateLimitError"),
    (api_error(anthropic.BadRequestError, 400), True, "failed", "BadRequestError"),
    (api_error(anthropic.BadRequestError, 400), False, "unavailable", "cannot read images"),
    (api_error(anthropic.AuthenticationError, 401), True, "unavailable", "rejected"),
    (api_error(anthropic.NotFoundError, 404), True, "unavailable", "not available"),
])
def test_failed_analysis_keeps_the_ticket_and_can_be_repeated(
        client, register, claude, error, reads_images, status, reason):
    claude.vision, claude.reads_images = error, reads_images
    customer = register()
    ticket = submit(customer)
    (image,) = admin_images(client, ticket)
    assert image["analysis_status"] == status and reason in image["analysis_detail"]
    assert customer.get(f"/api/customer/attachments/{image['id']}").status_code == 200

    claude.replies = ["Hi, thank you for the photo. Could you share your order ID?"]
    draft = client.post(f"/api/tickets/{ticket['id']}/suggestion").json()
    assert draft["generator"] == "llm" and draft["image_count"] == 0
    assert "could not be analysed" in claude.prompt

    claude.vision = None
    client.post(f"/api/tickets/{ticket['id']}/image-analysis")
    assert admin_images(client, ticket)[0]["analysis_status"] == "complete"


def test_an_image_the_model_skipped_is_not_called_analysed(client, register, claude):
    from fakes import torn_box
    claude.vision = lambda ids: torn_box(ids[:1])
    first, second = admin_images(client, submit(register(), images("a.png", "b.png")))
    assert (first["analysis_status"], second["analysis_status"]) == ("complete", "failed")
