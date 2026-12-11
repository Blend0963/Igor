"""The house's presence key as a proof of presence (demande 17).

The key entity is the one set in Igor's options (`key_entity`, the FIDO key's
station). « on »: checked in, the owner is at home for certain, above the
phone's Wi-Fi or position. « off »: taken out, back to the other clues.
Anything else (unavailable, unknown, missing): nothing is concluded.
Pure, so it is tested without Home Assistant."""

from __future__ import annotations


def key_presence(state: str | None) -> str:
    if state == "on":
        return "verifiee"
    if state == "off":
        return "absente"
    return "inconnue"


def home_for_certain(state: str | None) -> bool:
    return key_presence(state) == "verifiee"
