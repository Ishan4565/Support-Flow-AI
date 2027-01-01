"""Transparent, rule-based priority estimation.

The training dataset has no priority labels, so this is deliberately NOT a trained
model. Every point is attributable to a named rule, and the API returns those rules.
"""
import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Rule:
    name: str
    points: int
    pattern: re.Pattern


def _rule(name: str, points: int, pattern: str) -> Rule:
    return Rule(name, points, re.compile(pattern, re.I))


RULES = [
    _rule("Possible fraud or account compromise", 6,
          r"\b(fraud\w*|hacked|stolen|unauthori[sz]ed|did ?n[o']t authori[sz]e|phishing|"
          r"compromised|someone (else )?(is |has )?(logged|accessed|using))"),
    _rule("Legal or regulatory threat", 4,
          r"\b(lawyer|attorney|legal action|sue|lawsuit|trading standards|consumer protection|ombudsman|gdpr)\b"),
    _rule("Charged incorrectly", 3,
          r"\b(double[- ]?charged|charged (me )?(twice|two times|again|double)|overcharged|wrong amount|"
          r"duplicate (charge|payment)|twice for)"),
    _rule("Explicit urgency", 3,
          r"\b(urgent(ly)?|asap|immediately|emergency|right away|right now|as soon as possible|by (today|tomorrow)|"
          r"time[- ]sensitive)\b"),
    _rule("Blocked from using the service", 2,
          r"\b(locked out|can(no|')?t (log ?in|sign ?in|access|check ?out|pay)|unable to (log ?in|sign ?in|access|pay)|"
          r"payment (failed|declined|keeps failing)|not working|does ?n[o']t work|error)\b"),
    _rule("Damaged, missing or wrong item", 2,
          r"\b(damaged|broken|defective|missing|never (arrived|received|came)|has ?n[o']t arrived|lost|wrong (item|size|product))\b"),
    _rule("Repeat contact", 2,
          r"\b(still (waiting|no|not|have ?n[o']t)|again and again|(second|third|fourth|2nd|3rd|4th) (time|email|message)|"
          r"no (reply|response|answer)|already (contacted|emailed|called|asked)|weeks?\b.{0,25}\bwaiting|waiting\b.{0,25}\bweeks?)"),
    _rule("Strong dissatisfaction", 2,
          r"\b(unacceptable|terrible|awful|worst|ridiculous|furious|disgusted|appalling|frustrat\w+|angry|scam)\b"),
    _rule("General question", -1,
          r"\b(just wondering|just curious|no rush|whenever you|quick question|when you get a chance)\b"),
]

THRESHOLDS = [(6, "urgent"), (4, "high"), (1, "medium")]
CATEGORY_BASE = {"PAYMENT": 1, "REFUND": 1, "ORDER": 1, "DELIVERY": 1, "ACCOUNT": 1, "CANCEL": 1}


def estimate_priority(text: str, category: str | None = None) -> dict:
    text = text.replace("\u2019", "'")
    reasons = []
    if base := CATEGORY_BASE.get(category or "", 0):
        reasons.append({"rule": f"{category.title()} issues start above low", "points": base})
    reasons += [{"rule": r.name, "points": r.points} for r in RULES if r.pattern.search(text)]
    points = sum(r["points"] for r in reasons)
    priority = next((name for minimum, name in THRESHOLDS if points >= minimum), "low")
    return {"priority": priority, "points": points, "reasons": reasons, "method": "rules"}
