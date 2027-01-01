"""Detects the language and script of a message: English, Nepali in Devanagari, or Romanized Nepali.

Rule-based on purpose. It runs offline, gives the same answer every time, and is also used
to check that a drafted reply matches the way the customer writes.
"""
import re
from dataclasses import dataclass

_LATIN = re.compile(r"[a-z]+(?:'[a-z]+)?")
_DEVANAGARI = re.compile(r"[\u0900-\u0963\u0970-\u097f]+")
_NOISE = re.compile(r"https?://\S+|www\.\S+|\S+@\S+\.\S+|\S*\d\S*")

# Romanized Nepali words. Spelling varies a lot, so common variants are listed.
_NEPALI = set("""
mero malai mlai hamro hamilai hami tapai tapaai tapaiko tapailai hajur timi timro usko unko
xa xaina xan xu chha chhaina chhan chhu chaina cha chu thiyo thyo thiena thiyena
hoina haina hoena haena hunchha huncha hunxa hudaina hudeina
chaiyo chahiyo chaiyeko chahiyeko chaieko chahieko chahinchha chahincha chahinxa chainchha chaincha chainxa chahanchu chahanxu chaahiyo
bhayo vayo bhayena vayena bhaena vaena bhako vako bhaeko vaeko bhayeko vayeko bhanera vanera bhane vane bhannu vannu
garnu garna garnus garnuhos gardinus garidinus gardinu garidinu gareko garyo gare gareu garchu garxu garera gardai garne garchha
aayo aayena ayena aaena aaeko aako ayeko aune aaune aaunchha aipugyo aaipugena aipugena puge pugyo pugena
paisa firta phirta saman samaan bigreko bigriyo bigryo bigrieko kharabi futeko phuteko futyo phutyo tuteko tutyo chyatiyeko chyatieko chyateko
kasto kasari kina kahile kahila kahaa kati kun kunai kasle katyo kaatiyo katiyo
pathaunu pathaunus pathaidinus pathaidinu pathayo pathaeko pathako dinus dinuhos dinu diyo dieko pauna paunu payena paina paena paeko pako
dhanyabad dhanyabaad dhanyawad namaste namaskar maaf kripaya ahile aile hijo bholi aaja samma lagi sanga bata dekhi dekhiyo dekhincha dekhinchha
matra pani tara ani hernu hernus herdinus bujhna bujhena milena milcha milchha milxa milaidinus sakincha sakinchha sakina sakdina sakyo parcha parchha parxa paryo parne
turuntai chito dherai ramro naramro pheri feri arko naya purano radda thegana chadai chaadai maddat sahayog
ajhai ajhae kaile kailey kahiley maile hamrai
aauncha aaunchha auncha aunchha aaucha aauchha aucha auchha aaunxa aunxa aauxa auxa aaudaina audaina aaudena aaudeina aaundaina aauna
chaiyena chahiyena chaidaina chahidaina garna gardina gardaina garidina
farkaidinu farkaidinus farkaidinuhos farkaunu farkaunus farkauna farkaunuhos pharkaidinu pharkaidinus pharkaunu
""".split())

# The words above that are also Hindi or Urdu. Together they still do not show that a text is Nepali.
_SHARED_WITH_HINDI = set("""
paisa saman samaan kharabi pani naya dekhi lagi bata aaja usko kaha maaf kripaya namaste namaskar dhanyabad dhanyabaad dhanyawad
maddat sahayog radda matra
""".split())

# The words above that are also names, brands or words of other languages. One of them needs company.
_AMBIGUOUS = _SHARED_WITH_HINDI | set("""
cha chu chaina xu xan kati kina kun hami timi tara ani samma sanga bholi hijo aile pako paina puge pauna sakina dinu
""".split())

# Nepali puts these last: "screen broken cha", "delivery charge kati?". English rarely ends with them.
_ENDS_NEPALI = re.compile(r"\w+\W+\w+\s+(?:cha|chaina|kati|kina)\s*(?:[.,!?;\u0964\n]|$)")

# Nepali, but also English words, names or Hindi. They only add weight.
_WEAK_NEPALI = set("ko ma ra le lai nai yo tyo ta ke ho hai ni kaha haru aba".split())

# English words that Romanized Nepali rarely borrows.
_ENGLISH = set("""
the is are was were am my your our their his her its this that these those there here i i'm i've i'd it it's he she we they you me us them
have has had do does did don't doesn't didn't can't cannot can could would should will won't may might must
not no and or but if because so than then when where what which who why how while after before since until
of to for from with without by at into on in about again still already yet also just only even any some all
been being be get got getting give gave given want wanted need needed would like receive received arrive arrived arrives came come
a an as
""".split())

# English words that say little, because Nepali speakers use them too.
_LOANWORDS = set("""
order orders product products item items refund refunds return exchange replacement replace repair delivery deliver delivered payment pay paid price money bank card
damaged damage defective broken broke cracked crack scratch scratched screen box package packaging parcel seal phone mobile laptop charger
account password login email address invoice bill receipt photo photos image picture customer support service team problem issue help urgent
cancel cancelled status tracking late size color colour warranty shipping subscription app website online
""".split())

# Say nothing about which language a customer prefers.
_NEUTRAL = set("ok okay thanks thank please plz pls hi hello hey sir madam yes hmm sorry welcome".split())

# Hindi shares its script and many words with Nepali. Claiming "Nepali" there would be wrong.
_HINDI = set("""mera meri mujhe nahi nahin kya chahiye karo karna kar raha rahi gaya gayi hua hui abhi kab kaise mere aap hain tha thi
hai mein hum tum humko mujhko aapka aapki hamara hamari kyun kyu kyon kahan tak wapas karen karein kijiye dijiye diya gaye paise
chahie milega milegi aayega aayegi ayega hoga hogi""".split())
_HINDI_DEV = set("""है हैं नहीं मेरा मेरी मेरे मुझे क्या चाहिए था थी गया गई हुआ और में का की के करें कब कैसे आप अभी
नही हूँ हूं हम मैं मैंने मुझको हमें हमारा हमारी आपका आपकी आपको उसको इसको यह वह ये कुछ क्यों कहाँ कहां तक पर से भी वापस दो दीजिए दीजिये
कीजिए कीजिये करो करना करने कर किया दिया लिया मिला मिली मिले मिलेगा आया आई आएगा आयेगा होगा हुई हुए रहा रही रहे निकला निकले टूटा टूटी
पहले वाले वाला अपना अपने चाहिये""".split())
_NEPALI_DEV = set("""छ छैन छन् छु मेरो मलाई हाम्रो हामी हजुर तपाईं तपाईँ हो होइन भयो भएन भएको गर्नु गर्न गर्नुहोस् गरिदिनुहोस् चाहियो चाहिएको
चाहिन्छ आयो आएन आएको पनि र मा ले लाई नै कहिले किन कसरी कति फिर्ता तर अहिले""".split())
_NEPALI_DEV_ENDING = re.compile(r".(लाई|मा|को|ले|बाट|सँग|एको|ियो|्यो|न्छ|नुहोस्|नुस्|दैन|छ|छैन)$")


@dataclass(frozen=True)
class Writing:
    language: str          # "en" or "ne"
    script: str            # "latin" or "devanagari"
    mixed: bool = False    # Nepali with English words, or both scripts
    certain: bool = True   # False when the words found do not settle it, such as only "refund"

    @property
    def mode(self) -> str:
        return "en" if self.language == "en" else f"ne-{self.script}"


def _is_nepali(word: str) -> bool:
    return word in _NEPALI or bool(re.search(r"(?:xaina|chhaina|nchha|nxa|rxa|yeko|nuhos|dinus)$", word))


def detect(text: str) -> Writing | None:
    """None means there was not enough to judge, for example "ok" or only an order number."""
    text = text.lower().replace("\u2019", "'")
    text = _NOISE.sub(" ", text)
    dev = _DEVANAGARI.findall(text)
    latin = [w for w in _LATIN.findall(text) if w not in _NEUTRAL]
    nepali = {w for w in latin if _is_nepali(w)}
    clear = nepali - _AMBIGUOUS
    weak = {w for w in latin if w in _WEAK_NEPALI}
    english = {w for w in latin if w in _ENGLISH}
    borrowed = {w for w in latin if w in _LOANWORDS}

    if dev and (len(dev) >= 0.3 * (len(dev) + len(latin)) or not english):
        hindi = sum(w in _HINDI_DEV for w in dev)
        found = sum(w not in _HINDI_DEV and (w in _NEPALI_DEV or bool(_NEPALI_DEV_ENDING.search(w))) for w in dev)
        if hindi > found:
            return None
        return Writing("ne", "devanagari", mixed=bool(latin), certain=found > hindi)

    hindi = sum(w in _HINDI for w in set(latin))
    if hindi > len(clear) and (hindi >= 2 or not english):
        return None
    mixed = bool(dev or english or borrowed)
    if clear:
        if 2 * len(nepali) + len(weak) > len(english):
            return Writing("ne", "latin", mixed=mixed)
    elif not english:
        # Only ambiguous words. Several together, or one where Nepali puts its verb, suggest Nepali.
        hints = (nepali | weak) - _SHARED_WITH_HINDI
        if len(nepali | weak) >= 3 and hints or len(nepali | weak) == 2 and hints & nepali or _ENDS_NEPALI.search(text):
            return Writing("ne", "latin", mixed=mixed, certain=False)
    if english and len(english | borrowed) >= 0.25 * len(set(latin)):
        # One short word can appear in any language, so it needs company.
        return Writing("en", "latin", certain=len(english) > 1 or bool(borrowed) or len(latin) <= 3)
    if borrowed and not english:
        return Writing("en", "latin", certain=False)
    return None


def detect_latest(texts: list[str]) -> Writing | None:
    """How the customer writes now: the newest message that shows it. `texts` is oldest first."""
    found = [w for t in reversed(texts) if (w := detect(t))]
    return next((w for w in found if w.certain), found[0] if found else None)


# ---- English hints -------------------------------------------------------------------
# The classifier, the priority rules and the embedding model only know English. These hints
# give them something to work with. They are never shown to anyone or used in a reply.
_HINTS = {
    "firta": "refund", "phirta": "refund", "paisa": "money", "kharab": "defective", "bigre": "broken", "bigri": "broken", "bigry": "broken",
    "fute": "broken", "futy": "broken", "phute": "broken", "phuty": "broken", "tute": "broken", "tuty": "broken", "chyat": "torn damaged",
    "saman": "item", "samaan": "item", "galat": "wrong item", "harayo": "lost", "haraeko": "lost", "thegana": "address", "radda": "cancel",
    "maddat": "help", "sahayog": "help", "kahile": "when", "kaile": "when", "kaha": "where", "kina": "why", "kasari": "how", "kati": "how much",
    "mero": "my", "malai": "i", "maile": "i", "xaina": "not", "chaina": "not", "chhaina": "not", "haina": "not", "hoina": "not",
    "chaiyo": "want", "chahiyo": "want", "chaiye": "want", "chahiye": "want", "chahin": "want", "chainx": "want", "chaincha": "want",
    "aayena": "has not arrived", "ayena": "has not arrived", "aaena": "has not arrived", "aipugena": "has not arrived", "pugena": "has not arrived",
    "turuntai": "immediately", "chito": "as soon as possible", "katyo": "charged", "katiyo": "charged", "kaatiyo": "charged",
    "pathau": "send", "pathai": "send", "satnu": "exchange", "saatnu": "exchange",
    "फिर्ता": "refund", "रिफन्ड": "refund", "रिफण्ड": "refund", "पैसा": "money", "खराब": "defective", "बिग्र": "broken", "फुट": "broken",
    "टुट": "broken", "च्यात": "torn damaged", "ड्यामेज": "damaged", "क्षति": "damaged", "चर्क": "cracked", "कोरि": "scratched",
    "सामान": "item", "प्रोडक्ट": "product", "एक्सचेन्ज": "exchange", "साट": "exchange", "अर्डर": "order", "डेलिभरी": "delivery",
    "पेमेन्ट": "payment", "भुक्तानी": "payment", "पासवर्ड": "password", "अकाउन्ट": "account", "एकाउन्ट": "account", "खाता": "account",
    "लगइन": "log in", "पार्सल": "parcel", "बक्स": "box", "बाकस": "box", "स्क्रिन": "screen", "फोन": "phone", "बिल": "invoice", "इनभ्वाइस": "invoice",
    "ठेगाना": "address", "रद्द": "cancel", "गलत": "wrong item", "हरा": "lost", "सहयोग": "help", "मद्दत": "help", "कहिले": "when", "कहाँ": "where",
    "किन": "why", "किने": "bought", "किन्": "buy", "कसरी": "how", "कति": "how much", "मेरो": "my", "मलाई": "i", "होइन": "not", "छैन": "not", "चाहि": "want",
    "आएन": "has not arrived", "आइपुगेन": "has not arrived", "पुगेन": "has not arrived", "तुरुन्त": "immediately", "छिटो": "as soon as possible",
    "काटियो": "charged", "पठाउ": "send", "ढिला": "late",
}
_BY_LENGTH = sorted(_HINTS, key=len, reverse=True)
_CHARGED_TWICE = re.compile(
    r"(?:\bpaisa\s+)?\b(?:dui|duie|2)\s*(?:choti|chhoti|patak|palta)\b.{0,20}?\bka+ti?yo\b|(?:पैसा\s+)?(?:दुई|२)\s*(?:पटक|चोटि|पल्ट).{0,20}?काटियो", re.I)
_WORD = re.compile(r"[a-z']+|[\u0900-\u0963\u0970-\u097f]+", re.I)


def english_hints(text: str) -> str:
    """Known Nepali words replaced by English ones. Text in other languages is returned as it is."""
    writing = detect(text)
    if writing is None or writing.language != "ne":
        return text

    def swap(match: re.Match) -> str:
        word = match.group().lower()
        key = next((k for k in _BY_LENGTH if word.startswith(k)), None)
        return _HINTS[key] if key else match.group()

    return _WORD.sub(swap, _CHARGED_TWICE.sub("charged twice", text))


# ---- Requested resolution --------------------------------------------------------------
_WISHES = {
    "refund": r"\brefund|\bmoney back|\b(?:firta|phirta)|फिर्ता|रिफन्ड|रिफण्ड",
    "exchange": r"\bexchange|\breplac\w+|\bswap|\bsaa?t(?:nu|idinu)\w*|एक्सचेन्ज|साट[\u0900-\u097f]*|रिप्लेस[\u0900-\u097f]*",
    "repair": r"\brepair|\bfix(?:ed)?\b|\bmarmat|\bbanaidinu\w*|मर्मत",
}
_NOT_BEFORE = r"(?:\bnot|\bno|\bdon't want|\bdo not want|\bwithout|\binstead of|\brather than)\s+(?:an?\s+|the\s+|to\s+)?(?:\w+\s+)?"
_NOT_AFTER = r"\s+(?:\S+\s+)?(?:haina|hoina|hoena|haena|chaina|chaiyena|chahiyena|chahidaina|chaidaina|होइन|चाहिएन|चाहिँदैन|हैन)"


_TIMING = re.compile(r"\bhow long|\bwhen (?:will|do|does|can|is|should)\b|\bkah?ile\b(?! pani)|\bkati (?:din|samaya|time)|कहिले(?! पनि)|कति (?:दिन|समय)")


def requested_resolution(text: str) -> str | None:
    """The one outcome the customer asks for, or None when it is absent or ambiguous."""
    # "How long does a refund take?" asks about a refund without requesting one.
    text = " . ".join(part for part in re.split(r"[.?!।\n]+", text.lower().replace("\u2019", "'")) if not _TIMING.search(part))
    wanted = []
    for name, pattern in _WISHES.items():
        rejected = re.compile(f"{_NOT_BEFORE}(?:{pattern})|(?:{pattern}){_NOT_AFTER}")
        if re.search(pattern, rejected.sub(" ", text)):
            wanted.append(name)
    return wanted[0] if len(wanted) == 1 else None


# ---- Checking a drafted reply ----------------------------------------------------------
def matches(reply: str, writing: Writing) -> bool:
    """Whether a reply is in the customer's language and script."""
    text = reply.lower()
    devanagari = len(_DEVANAGARI.findall(text))
    if writing.mode == "ne-latin" and devanagari:
        return False
    if writing.mode == "ne-devanagari" and devanagari < 0.6 * (devanagari + len(_LATIN.findall(_NOISE.sub(" ", text)))):
        return False
    if writing.mode == "en" and devanagari:
        return False
    found = detect(reply)
    return writing.mode == "en" if found is None else found.mode == writing.mode
