"""Language detection and replies in the customer's language and script."""
import sqlite3
import subprocess
import sys
import os

import pytest

from backend.app.services.replies import TEXT, nepali_reply, order_id
from ml.language import Writing, detect, detect_latest, english_hints, matches, requested_resolution
from fakes import FakeClaude

ENGLISH = "My product is damaged. I want a refund, not an exchange."
ROMAN = "Mero product ma kharabi xa, malai exchange haina refund nai chaiyo."
DEVANAGARI = "मेरो प्रोडक्टमा खराबी छ, मलाई एक्सचेन्ज होइन रिफन्ड नै चाहियो।"
MIXED = "Mero product damaged xa, refund chaiyo."

REPLIES = {
    ENGLISH: "Hi Ana, I am sorry to hear about the damage. Could you please share your order ID?",
    ROMAN: "Namaste Ana ji, tapaiko product ma kharabi bhaeko ma maaf garnuhola. Kripaya order ID pathaidinuhos.",
    DEVANAGARI: "नमस्ते Ana जी, तपाईंको सामानमा खराबी भएकोमा माफ गर्नुहोला। कृपया अर्डर आईडी पठाइदिनुहोस्।",
}


@pytest.mark.parametrize("text,mode", [
    (ENGLISH, "en"), (ROMAN, "ne-latin"), (DEVANAGARI, "ne-devanagari"), (MIXED, "ne-latin"),
    ("Mero product ma kharabi xa, malai refund chaiyo", "ne-latin"),
    ("मेरो प्रोडक्टमा खराबी छ, मलाई रिफन्ड चाहियो।", "ne-devanagari"),
    ("मेरो order अझै आएन, please help", "ne-devanagari"),
    ("Mero order aaena, kahile aaucha?", "ne-latin"),
    ("Where is my order?", "en"), ("Hi, the box is torn", "en"),
    ("ok", None), ("Thanks!", None), ("Hola, mi pedido no ha llegado", None),
    ("mera order nahi aaya mujhe refund chahiye", None),  # Hindi
])
def test_detection(text, mode):
    found = detect(text)
    assert (found and found.mode) == mode


@pytest.mark.parametrize("text,mode,mixed", [
    ("Mero product ma kharabi xa, malai exchange haina refund nai chaiyo.", "ne-latin", True),
    ("Mero order ajhai aayeko xaina, delivery kahile hunxa?", "ne-latin", True),
    ("Refund kaile aauncha?", "ne-latin", True),
    ("Malai paisa firta garnu paryo.", "ne-latin", False),
    ("Order ajhai aayeko xaina.", "ne-latin", True),
    ("Please mero refund process gardinu.", "ne-latin", True),
    ("My product arrived damaged and I want a refund.", "en", False),
    ("मेरो प्रोडक्टमा खराबी छ, मलाई रिफन्ड चाहियो।", "ne-devanagari", False),
    ("मेरो refund कहिले आउँछ?", "ne-devanagari", True),
])
def test_everyday_messages(text, mode, mixed):
    found = detect(text)
    assert (found.mode, found.mixed, found.certain) == (mode, mixed, True)


@pytest.mark.parametrize("word", """xa chha xaina chhaina aaudaina aayena aauncha aauchha kaile kahile malai mero maile hamro
    chaiyo chahiyo chahinchha garnu garna gareko paryo firta farkaidinu bhayo bhayena hudaina gardinu""".split())
def test_a_clear_nepali_word_outweighs_a_borrowed_one(word):
    found = detect(f"Refund {word}")
    assert found.mode == "ne-latin" and found.certain


@pytest.mark.parametrize("word", ["cha", "chaina", "kati", "kina", "paisa"])
def test_an_ambiguous_word_needs_company(word):
    assert detect(word) is None
    assert detect(f"{word} refund") == Writing("en", "latin", certain=False)
    assert detect(f"My {word} order is late and I want a refund").mode == "en"
    assert detect(f"Mero {word} order").mode == "ne-latin"


@pytest.mark.parametrize("text", ["Screen broken cha", "Delivery charge kati?", "Order late kina?", "Delivery kati paisa"])
def test_ambiguous_words_used_the_nepali_way_are_a_guess(text):
    assert detect(text) == Writing("ne", "latin", mixed=True, certain=False)


@pytest.mark.parametrize("text", [
    "Kati ordered a phone and it arrived broken", "Refund for Kati", "I ordered cha tea", "Shipping from Chaina",
    "My friend Hami has a broken phone", 'The seller wrote "paisa" on the invoice', "There is a mere scratch on the box",
])
def test_english_with_one_ambiguous_word_stays_english(text):
    assert detect(text).mode == "en"


@pytest.mark.parametrize("text", [
    "paisa wapas chahiye", "mera paisa wapas karo", "order nahi aaya", "refund kab milega", "Saman kharab hai",
    "mera saman nahi aaya abhi tak", "मेरा ऑर्डर अभी तक नहीं आया", "मुझे रिफंड चाहिए", "पैसा वापस दो",
    "सामान टूटा हुआ मिला", "ऑर्डर रद्द करो", "ग्राहक सेवा को कॉल किया", "मैंने ऑर्डर किया पर सामान खराब निकला",
])
def test_hindi_is_not_called_nepali(text):
    assert detect(text) is None


@pytest.mark.parametrize("text", ["refund", "paisa refund", "पैसा", "रिफन्ड"])
def test_borrowed_or_shared_words_alone_are_uncertain(text):
    assert not detect(text).certain
    assert detect_latest([ROMAN, text]).mode == "ne-latin"


def test_the_latest_meaningful_message_decides():
    assert detect_latest([ENGLISH, ROMAN, "ok"]).mode == "ne-latin"
    assert detect_latest([ROMAN, DEVANAGARI]).mode == "ne-devanagari"
    assert detect_latest(["ok"]) is None


@pytest.mark.parametrize("text", [ENGLISH, ROMAN, DEVANAGARI, MIXED])
def test_requested_resolution_respects_not(text):
    assert requested_resolution(text) == "refund"


def test_hints_only_change_nepali():
    assert english_hints(ENGLISH) == ENGLISH
    assert "not" in english_hints(ROMAN) and "defective" in english_hints(DEVANAGARI)


@pytest.mark.parametrize("script", ["latin", "devanagari"])
@pytest.mark.parametrize("category", ["REFUND", "DELIVERY", "PAYMENT", "ACCOUNT"])
def test_nepali_templates_match_their_script(script, category):
    for wish in (None, "refund", "exchange", "repair"):
        text = nepali_reply(script, "Ana", category, "", wish, True, None)
        assert matches(text, Writing("ne", script)), text
    assert TEXT[script].keys() == TEXT["latin"].keys()


@pytest.mark.parametrize("text", [
    "How long does a refund take?", "Refund aauna kati din lagcha?", "रिफन्ड आउन कति दिन लाग्छ?", "Mero refund kahile aauncha?", "Refund kaile aauncha?"])
def test_asking_about_a_refund_is_not_requesting_one(text):
    assert requested_resolution(text) is None


@pytest.mark.parametrize("text", ["Mero paisa dui choti katiyo", "मेरो पैसा दुई पटक काटियो।"])
def test_double_charges_in_nepali_get_the_same_priority(client, text):
    found = client.post("/api/predict", json={"text": text}).json()
    assert found["priority"] == client.post("/api/predict", json={"text": "I was charged twice"}).json()["priority"] == "high"
    for category in ("REFUND", "PAYMENT"):
        script = detect(text).script
        assert TEXT[script]["payment"] in nepali_reply(script, "Ana", category, text, None, False, None)


@pytest.mark.parametrize("text,known", [
    ("My order ID is 55213.", "55213"), ("order #A-1234 is late", "A-1234"), ("Mero order ID 55213 ho", "55213"),
    ("मेरो अर्डर आईडी 55213 हो", "55213"), ("It is #9981", "9981"),
    ("Serial number 998877", None), ("I ordered 2 items", None), ("My order is late. Call 9841000000", None)])
def test_order_numbers_are_recognised(text, known):
    assert order_id(text) == known


@pytest.fixture
def ask(client, register):
    """Submit a ticket, optionally with later messages, and draft a reply."""
    def run(message, *later):
        customer = register("Ana Diaz")
        ticket = customer.post("/api/customer/tickets", json={"subject": "Problem", "message": message}).json()
        for body in later:
            assert customer.post(f"/api/customer/tickets/{ticket['id']}/messages", json={"body": body}).status_code == 201
        draft = client.post(f"/api/tickets/{ticket['id']}/suggestion").json()
        return client.get(f"/api/tickets/{ticket['id']}").json(), draft
    return run


@pytest.mark.parametrize("message,like,language,script", [
    (ENGLISH, ENGLISH, "en", "latin"), (ROMAN, ROMAN, "ne", "latin"),
    (DEVANAGARI, DEVANAGARI, "ne", "devanagari"), (MIXED, ROMAN, "ne", "latin"),
])
@pytest.mark.parametrize("with_claude", [True, False])
def test_reply_matches_the_customer(ask, monkeypatch, message, like, language, script, with_claude):
    if with_claude:
        claude = FakeClaude(monkeypatch)
        claude.replies = [REPLIES[like]]
    ticket, draft = ask(message)
    assert ticket["category"] == "REFUND"
    assert (ticket["writing"]["language"], ticket["writing"]["script"]) == (language, script)
    assert (ticket["messages"][0]["language"], ticket["messages"][0]["script"]) == (language, script)
    assert draft["generator"] == ("llm" if with_claude else "template")
    assert (draft["language"], draft["script"]) == (language, script)
    assert matches(draft["text"], Writing(language, script)), draft["text"]


def test_a_reply_in_the_wrong_script_is_never_shown(ask, monkeypatch):
    claude = FakeClaude(monkeypatch)
    claude.replies = [REPLIES[DEVANAGARI], REPLIES[ROMAN]]
    _, draft = ask(ROMAN)
    assert draft["text"] == REPLIES[ROMAN] and "discarded" in claude.prompt
    claude.replies = [REPLIES[ENGLISH], REPLIES[DEVANAGARI]]
    _, draft = ask(ROMAN)
    assert draft["generator"] == "template" and "WrongLanguage" in draft["generator_detail"]
    assert matches(draft["text"], Writing("ne", "latin"))


def test_reply_follows_a_change_of_language_and_sees_the_conversation(ask, monkeypatch):
    claude = FakeClaude(monkeypatch)
    claude.replies = [REPLIES[DEVANAGARI]]
    ticket, draft = ask(ENGLISH, "Order ID 5521", DEVANAGARI, "ok")
    assert draft["script"] == ticket["writing"]["script"] == "devanagari"
    assert "Customer: Order ID 5521" in claude.prompt and "Nepali in Devanagari" in claude.prompt


def test_nepali_template_does_not_quote_an_english_article(ask, refund_faq):
    _, draft = ask("Malai mero refund kahile aauncha, paisa kahile pauncha?")
    assert refund_faq["content"] not in draft["text"] and draft["sources"] == []
    assert not draft["evidence_sufficient"]


@pytest.mark.parametrize("message", [
    "The phone screen is cracked. Please exchange it. My order ID is 55213.",
    "Phone ko screen futeko xa, exchange garidinus. Mero order ID 55213 ho.",
    "फोनको स्क्रिन फुटेको छ, एक्सचेन्ज गरिदिनुहोस्। मेरो अर्डर आईडी 55213 हो।"])
def test_templates_use_what_the_customer_already_said(ask, monkeypatch, message):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    ticket, draft = ask(message)
    text = draft["text"]
    assert draft["generator"] == "template" and "(55213)" in text
    assert any(w in text for w in ("exchange", "एक्सचेन्ज")) and any(w in text for w in ("sorry", "kshama", "क्षमा"))
    assert not any(w in text for w in ("your order ID and", "order ID ra", "अर्डर आईडी र"))
    assert matches(text, Writing(ticket["writing"]["language"], ticket["writing"]["script"]))


def test_old_databases_are_upgraded_without_losing_anything(tmp_path):
    path = tmp_path / "old.db"
    db = sqlite3.connect(path)
    db.executescript("""
        CREATE TABLE tickets (id INTEGER PRIMARY KEY, customer_id INTEGER, subject VARCHAR);
        CREATE TABLE messages (id INTEGER PRIMARY KEY, ticket_id INTEGER, sender_id INTEGER,
            sender_role VARCHAR, body TEXT, created_at DATETIME);
        CREATE TABLE suggested_responses (id INTEGER PRIMARY KEY, text TEXT);
        INSERT INTO tickets VALUES (1, NULL, 'Keep me');
        INSERT INTO suggested_responses VALUES (1, 'Draft');
    """)
    db.executemany("INSERT INTO messages VALUES (?, 1, NULL, ?, ?, '2026-01-01')",
                   [(1, "customer", ROMAN), (2, "admin", ENGLISH), (3, "customer", "ok")])
    db.commit()
    db.close()
    for _ in range(2):  # Running it again changes nothing.
        done = subprocess.run([sys.executable, "-m", "database.migrate"], capture_output=True, text=True,
                              env={**os.environ, "SUPPORTFLOW_DB": str(path)})
        assert done.returncode == 0, done.stderr
    db = sqlite3.connect(path)
    assert db.execute("SELECT id, language, script FROM messages").fetchall() == [
        (1, "ne", "latin"), (2, None, None), (3, None, None)]
    assert db.execute("SELECT subject FROM tickets").fetchall() == [("Keep me",)]
    assert db.execute("SELECT count(*) FROM attachments").fetchone() == (0,)
    db.close()
    assert len(list(tmp_path.glob("*pre-migration*.db"))) == 1
