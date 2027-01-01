
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env", encoding="utf-8-sig")

SEED_DEMO = os.getenv("SUPPORTFLOW_SEED_DEMO", "true").lower() == "true"
LLM_MODEL = os.getenv("SUPPORTFLOW_LLM_MODEL", "claude-opus-5-6")
VISION_MODEL = os.getenv("SUPPORTFLOW_VISION_MODEL", "").strip() or LLM_MODEL
IMAGE_ANALYSIS = os.getenv("SUPPORTFLOW_IMAGE_ANALYSIS", "true").lower() == "true"

# Uploaded images live next to the database, never in a folder that is served directly.
_upload_dir = os.getenv("SUPPORTFLOW_UPLOAD_DIR", "").strip()
_db = os.getenv("SUPPORTFLOW_DB", "")
UPLOAD_DIR = Path(_upload_dir) if _upload_dir else (Path(_db).parent if _db else ROOT / "database") / "uploads"
MAX_IMAGE_BYTES = int(float(os.getenv("SUPPORTFLOW_MAX_IMAGE_MB") or "8") * 1024 * 1024)
MAX_IMAGES = int(os.getenv("SUPPORTFLOW_MAX_IMAGES") or "5")  # Per message.
CUSTOMER_DIST = ROOT / "customer-portal" / "dist"
ADMIN_DIST = ROOT / "admin-portal" / "dist"
METRICS_PATH = ROOT / "ml" / "artifacts" / "metrics.json"


def llm_enabled() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY", "").strip())
