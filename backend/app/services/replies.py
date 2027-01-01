"""Template replies, used when Claude is not available: Nepali texts, and checks shared with English.

They acknowledge the request and ask for what is missing. They promise nothing.
"""
import re

from ml.language import english_hints

_DAMAGE = re.compile(
    r"\b(?:damag|defect|broke|crack|scratch|torn|dent|khara[bv]|bigr|ph?ut[eoy]|fut[eoy]|tut[eoy]|chyat)\w*|खराब|बिग्र|फुट|टुट|च्यात|ड्यामेज|क्षति|चर्क|कोरि", re.I)
_ORDER_ID = re.compile(r"(?:\border\b|अर्डर)[^\d\n.?!।]{0,25}?#?\b([A-Z]{0,4}-?\d{3,})\b|(?<!\w)#([A-Z]{0,4}-?\d{3,})\b", re.I)


def mentions_damage(said: str) -> bool:
    return bool(_DAMAGE.search(said))


def order_id(said: str) -> str | None:
    """An order number the customer already gave, so the reply does not ask for it again."""
    found = _ORDER_ID.search(said)
    return (found.group(1) or found.group(2)) if found else None


TEXT = {
    "latin": {
        "hello": "Namaste {name} ji,",
        "hello_no_name": "Namaste,",
        "thanks": "Hamilai samparka garnubhaekoma dhanyabad.",
        "photos": "Tapaile pathaunubhaeko photo hamile prapta garyaun.",
        "sorry": "Tapaile bhognu bhaeko asubidha ko lagi hami kshama chahanchhau.",
        "refund": "Tapaile refund chahanubhaeko kura hamile bujhyaun.",
        "exchange": "Tapaile exchange chahanubhaeko kura hamile bujhyaun.",
        "repair": "Tapaile repair chahanubhaeko kura hamile bujhyaun.",
        "product": "Tapaiko request herna, kripaya order ID ra kun product ma ke samasya chha bhanera pathaidinuhos.",
        "has_id": "Tapaiko order ID ({id}) hamile prapta garyaun.",
        "details": "Tapaiko request herna, kripaya samasya ko barema ali thap jankari pathaidinuhos.",
        "order": "Tapaiko order herna, kripaya order ID ra ke samasya chha bhanera pathaidinuhos.",
        "refund_status": "Refund ko barema herna, kripaya tapaiko order ID pathaidinuhos.",
        "delivery": "Delivery ko barema bujhna, kripaya tapaiko order ID pathaidinuhos.",
        "payment": "Payment ko barema bujhna, kripaya tapaiko order ID ra ke samasya aayo bhanera chhoto ma lekhnuhos.",
        "other": "Tapaiko samasya ramrari bujhna, kripaya ali thap jankari dinuhos.",
        "more": "Aru kehi sodhnu chha bhane, yahi message ma reply garnuhos.",
        "bye": "Dhanyabad,\nCustomer Support",
    },
    "devanagari": {
        "hello": "नमस्ते {name} जी,",
        "hello_no_name": "नमस्ते,",
        "thanks": "हामीलाई सम्पर्क गर्नुभएकोमा धन्यवाद।",
        "photos": "तपाईंले पठाउनुभएको फोटो हामीले प्राप्त गर्‍यौं।",
        "sorry": "तपाईंले भोग्नुभएको असुविधाको लागि हामी क्षमा चाहन्छौं।",
        "refund": "तपाईंले रिफन्ड चाहनुभएको कुरा हामीले बुझ्यौं।",
        "exchange": "तपाईंले एक्सचेन्ज चाहनुभएको कुरा हामीले बुझ्यौं।",
        "repair": "तपाईंले मर्मत चाहनुभएको कुरा हामीले बुझ्यौं।",
        "product": "तपाईंको अनुरोध हेर्न, कृपया अर्डर आईडी र कुन सामानमा के समस्या छ भनेर पठाइदिनुहोस्।",
        "has_id": "तपाईंको अर्डर आईडी ({id}) हामीले प्राप्त गर्‍यौं।",
        "details": "तपाईंको अनुरोध हेर्न, कृपया समस्याको बारेमा अलि थप जानकारी पठाइदिनुहोस्।",
        "order": "तपाईंको अर्डर हेर्न, कृपया अर्डर आईडी र के समस्या छ भनेर पठाइदिनुहोस्।",
        "refund_status": "रिफन्डको बारेमा हेर्न, कृपया तपाईंको अर्डर आईडी पठाइदिनुहोस्।",
        "delivery": "डेलिभरीको बारेमा बुझ्न, कृपया तपाईंको अर्डर आईडी पठाइदिनुहोस्।",
        "payment": "भुक्तानीको बारेमा बुझ्न, कृपया तपाईंको अर्डर आईडी र के समस्या आयो भनेर छोटकरीमा लेख्नुहोस्।",
        "other": "तपाईंको समस्या राम्ररी बुझ्न, कृपया अलि थप जानकारी दिनुहोस्।",
        "more": "अरू केही सोध्नु छ भने, यही सन्देशमा जवाफ दिनुहोस्।",
        "bye": "धन्यवाद,\nग्राहक सहायता",
    },
}
_TOPIC = {"REFUND": "refund_status", "ORDER": "order", "CANCEL": "order", "DELIVERY": "delivery", "SHIPPING": "delivery", "PAYMENT": "payment", "INVOICE": "payment"}


def nepali_reply(script: str, name: str, category: str, said: str, wish: str | None,
                 photos: bool, passage: str | None) -> str:
    t = TEXT[script]
    damaged = mentions_damage(said)
    opening = [t["thanks"]]
    if photos:
        opening.append(t["photos"])
    if damaged:
        opening.append(t["sorry"])
    if wish:
        opening.append(t[wish])
    topic = "product" if damaged or wish else _TOPIC.get(category, "other")
    if not damaged and "charged" in english_hints(said):
        topic = "payment"  # "Paisa katiyo" is about a payment, even if the category model says otherwise.
    if (known := order_id(said)) and topic != "other":
        opening.append(t["has_id"].format(id=known))
        topic = "details"
    hello = t["hello_no_name"] if name == "there" else t["hello"].format(name=name)
    return "\n\n".join([hello, " ".join(opening), *([passage, t["more"]] if passage else [t[topic]]), t["bye"]])
