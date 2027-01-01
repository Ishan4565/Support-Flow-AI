"""Text normalisation shared by training and inference (keeps the two in sync)."""
import re

_ID_PLACEHOLDER = re.compile(r"\{\{\s*(?:order|invoice)[^}]*\}\}", re.I)
_PLACEHOLDER = re.compile(r"\{\{[^}]*\}\}")
_URL = re.compile(r"https?://\S+|www\.\S+", re.I)
_EMAIL = re.compile(r"\S+@\S+\.\S+")
_ID = re.compile(r"#?\b(?=[\w-]*\d)[\w-]+\b")
_NON_WORD = re.compile(r"[^a-z' ]+")


def normalize(text: str) -> str:
    """Lowercase, and map every concrete ID to one neutral token.

    The dataset writes IDs both as ``{{Order Number}}`` and as ``#12588``. The
    placeholder *name* would leak the label ("Invoice Number" -> INVOICE), so both
    forms collapse to ``idtoken``. All other placeholders are dropped.
    """
    text = _ID_PLACEHOLDER.sub(" idtoken ", text)
    text = _PLACEHOLDER.sub(" ", text)
    text = _URL.sub(" ", text)
    text = _EMAIL.sub(" ", text)
    text = _ID.sub(" idtoken ", text)
    text = _NON_WORD.sub(" ", text.lower().replace("\u2019", "'"))
    return " ".join(text.split())
