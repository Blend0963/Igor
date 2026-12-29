"""Ouvrir la porte de l'interphone, ou lister ses platines, pour le cœur d'Igor.

Le cœur lance ``python3 -m igor_interphone <ouvrir|platines>`` et écrit sur l'entrée standard un
objet JSON : ``{"identite": {...}, "terminal": 4321, "sortie": 1}`` (``terminal`` et ``sortie``
pour ``ouvrir`` seulement). L'identité est celle que l'appairage a rendue (bibliothèque
``aiphone-jo``, non officielle) ; elle contient une clé privée : elle n'est jamais écrite sur la
sortie, dans un journal ni dans les arguments.

Réponse : une seule ligne JSON sur la sortie standard, ``{"ok": true, ...}`` (code 0) ou
``{"ok": false, "erreur": "<mot>"}`` (code 1). Les mots : ``demande`` (entrée illisible),
``identite`` (identité illisible), ``expiree`` (certificat expiré : refaire l'appairage),
``refusee`` (le service ne reconnaît plus cette identité), ``injoignable`` (pas de réseau ou service
en panne), ``occupee`` (la platine est déjà en communication), ``rejetee`` (l'interphone a refusé),
``delai`` (pas de réponse à temps, ou liaison perdue : l'ordre est peut-être passé), ``interne`` (autre).
"""

from __future__ import annotations

import asyncio
import json
import sys
from typing import Any

# Le cœur coupe à 45 s. À l'échéance, la bibliothèque prend encore une dizaine de secondes pour refermer la session ;
# coupée avant, la platine resterait « occupée » environ une minute.
DELAI = 32.0
ENTREE_MAX = 64 * 1024
MODES = ("ouvrir", "platines")


class Demande(Exception):
    """L'entrée n'est pas celle attendue."""


def lire_demande(texte: str, mode: str) -> dict[str, Any]:
    """L'entrée validée : ``identite`` (objet), et pour ``ouvrir`` ``terminal`` et ``sortie``."""
    if len(texte) > ENTREE_MAX:
        raise Demande("trop long")
    try:
        d = json.loads(texte)
    except ValueError as err:
        raise Demande("json") from err
    if not isinstance(d, dict) or not isinstance(d.get("identite"), dict):
        raise Demande("identite")
    out: dict[str, Any] = {"identite": d["identite"]}
    if mode == "ouvrir":
        terminal, sortie = d.get("terminal"), d.get("sortie")
        if not isinstance(terminal, int) or isinstance(terminal, bool) or not 1 <= terminal <= 65535:
            raise Demande("terminal")
        if sortie not in (1, 2) or isinstance(sortie, bool):
            raise Demande("sortie")
        out.update(terminal=terminal, sortie=sortie)
    return out


async def ouvrir(identite: dict[str, Any], terminal: int, sortie: int) -> dict[str, Any]:
    """Une courte session sur la platine, puis l'impulsion sur la sortie."""
    from aiphone_jo import AiphoneJoClient, CloudCredentials, Output

    client = AiphoneJoClient(CloudCredentials.from_storage(identite), auto_reconnect=False)
    await client.connect()
    try:
        await client.open_door(Output.from_number(sortie), terminal)
    finally:
        await client.disconnect()
    return {}


async def platines(identite: dict[str, Any]) -> dict[str, Any]:
    """Les platines de rue (avec caméra), dans l'ordre du service."""
    import aiohttp
    from aiphone_jo import CloudCredentials, get_room_info

    identifiants = CloudCredentials.from_storage(identite)
    async with aiohttp.ClientSession() as session:
        info = await get_room_info(session, identifiants)
    return {
        "platines": [
            {"id": int(t.id), "nom": str(t.name or "")[:40]}
            for t in info.terminals
            if t.is_camera_station
        ],
        "expire": identifiants.expires.isoformat() if identifiants.expires else None,
    }


def mot_erreur(err: BaseException) -> str:
    """Le mot rendu au cœur pour cette erreur ; jamais le texte de l'erreur.

    Les erreurs de la bibliothèque sont reconnues à leur nom de classe (et à ceux de leurs
    parentes), pour que ce module s'essaie sans elle.
    """
    noms = {c.__name__ for c in type(err).__mro__}
    if "Demande" in noms:
        return "demande"
    if "CredentialsExpiredError" in noms:
        return "expiree"
    if noms & {"InvalidCredentialsError", "InvalidInputError"}:
        return "identite"
    if "CloudAuthError" in noms:
        return "refusee"
    if "StationBusyError" in noms:
        return "occupee"
    if "CommandRejectedError" in noms:
        return "rejetee"
    # La liaison tombée en route (NotConnectedError) : l'ordre est peut-être passé, ce n'est pas un échec certain.
    if noms & {"TimeoutError", "NotConnectedError"}:
        return "delai"
    if noms & {"CloudConnectionError", "CloudApiError", "OSError"}:
        return "injoignable"
    return "interne"


async def executer(mode: str, texte: str) -> dict[str, Any]:
    """La réponse complète, erreurs comprises."""
    try:
        d = lire_demande(texte, mode)
        if mode == "ouvrir":
            fait = await asyncio.wait_for(ouvrir(d["identite"], d["terminal"], d["sortie"]), DELAI)
        else:
            fait = await asyncio.wait_for(platines(d["identite"]), DELAI)
    except Exception as err:  # noqa: BLE001 - tout devient un mot, jamais une trace
        return {"ok": False, "erreur": mot_erreur(err)}
    return {"ok": True, **fait}


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 1 or args[0] not in MODES:
        sys.stdout.write(json.dumps({"ok": False, "erreur": "demande"}) + "\n")
        return 1
    reponse = asyncio.run(executer(args[0], sys.stdin.read(ENTREE_MAX + 1)))
    sys.stdout.write(json.dumps(reponse, ensure_ascii=False) + "\n")
    return 0 if reponse["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
