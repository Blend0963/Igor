"""La phrase d'Igor, côté Home Assistant (sans Home Assistant : testable seul).

La carte Igor Explorer envoie à Igor des données venues du web (OSM,
Foursquare, Tavily) pour qu'il en dise quelques mots. Ces données ne passent
jamais par un tour d'Igor (/api/chat, avec ses outils et sa conversation) :
/api/nives/phrase les envoie au /api/phrase du serveur d'Igor, un appel au
modèle sans outil, sans conversation ni mémoire.

Contrat (le même que /site/api/igor/phrase et /site/app/igor/phrase) :
  corps    {"question"?: str ≤ 500, "contexte": str ≤ 4000, "format": "texte"|"json"}
  réponse  {"ok": true, "text": str} | {"ok": false, "error": str}
"""

from __future__ import annotations

from typing import Any

QUESTION_MAX = 500
CONTEXT_MAX = 4000
FORMATS = ("texte", "json")


def phrase_body(body: Any) -> dict | None:
    """Le corps lu à la lettre du contrat ; None s'il n'y est pas."""
    if not isinstance(body, dict):
        return None
    question = body.get("question")
    if question is not None and not isinstance(question, str):
        return None
    contexte = body.get("contexte")
    fmt = body.get("format")
    if not isinstance(contexte, str) or fmt not in FORMATS:
        return None
    # Les bornes du serveur comptent en unités UTF-16 (JavaScript) : un caractère hors du plan de base en vaut deux.
    if len(contexte.encode("utf-16-le")) // 2 > CONTEXT_MAX:
        return None
    if question is not None and len(question.encode("utf-16-le")) // 2 > QUESTION_MAX:
        return None
    if not contexte.strip() and not (question or "").strip():
        return None
    out: dict = {"contexte": contexte, "format": fmt}
    if question and question.strip():
        out["question"] = question
    return out


def phrase_answer(status: int, answer: Any) -> tuple[dict, int]:
    """La réponse du serveur, ramenée au contrat (jamais autre chose que ok/text ou ok/error)."""
    if isinstance(answer, dict) and answer.get("ok") is True and isinstance(answer.get("text"), str):
        return {"ok": True, "text": answer["text"]}, 200
    error = answer.get("error") if isinstance(answer, dict) and isinstance(answer.get("error"), str) else f"Igor a répondu {status}"
    return {"ok": False, "error": error[:200]}, (status if 400 <= status < 600 else 502)
