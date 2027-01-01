"""Stand-ins for the Anthropic API, so no test ever makes a paid call."""
import io
import json
from types import SimpleNamespace as N

import anthropic
import httpx2
from PIL import Image

from backend.app import config


def picture(kind="PNG", size=(40, 30), color="red", **options) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", size, color).save(out, kind, **options)
    return out.getvalue()


def images(*names, field="images"):
    return [(field, (name, picture(), "image/png")) for name in names]


def api_error(cls, status):
    request = httpx2.Request("POST", "https://api.anthropic.com/v1/messages")
    return cls("refused", response=httpx2.Response(status, request=request), body=None)


class FakeClaude:
    """Answers image requests with `vision` and draft requests with `replies`, in order."""

    def __init__(self, monkeypatch):
        self.replies: list[str] = []
        self.vision = None        # An exception, or a function from image ids to entries.
        self.reads_images = True
        self.drafts: list[dict] = []
        self.inspections: list[dict] = []
        monkeypatch.setattr(config, "llm_enabled", lambda: True)
        monkeypatch.setattr(anthropic, "Anthropic", lambda **_: N(
            beta=N(messages=N(create=self.create)),
            models=N(retrieve=lambda _: N(capabilities=N(image_input=N(supported=self.reads_images))))))

    def create(self, **request):
        content = request["messages"][0]["content"]
        if isinstance(content, list):
            self.inspections.append(request)
            if isinstance(self.vision, Exception):
                raise self.vision
            ids = [int(b["text"].split()[1].strip(":")) for b in content
                   if b["type"] == "text" and b["text"].startswith("image_id")]
            answer = {"images": (self.vision or torn_box)(ids)}
        else:
            self.drafts.append(request)
            answer = {"reply": self.replies.pop(0), "evidence_sufficient": False, "source_ids": []}
        return N(stop_reason="end_turn", model="test-model",
                 content=[N(type="thinking", thinking=""), N(type="text", text=json.dumps(answer))])

    @property
    def prompt(self) -> str:
        return self.drafts[-1]["messages"][0]["content"]


def torn_box(ids):
    return [{
        "image_id": i, "description": "A cardboard box with a torn corner.",
        "findings": [{"kind": "damaged_packaging", "detail": "The top left corner is torn.", "certainty": "visible"},
                     {"kind": "dent", "detail": "The side may be dented.", "certainty": "possible"}],
        "relevance": "supports", "relevance_reason": "The complaint mentions a torn box.",
        "limits": "The product inside is not visible."} for i in ids]
