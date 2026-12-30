"""Mettre à jour le SERVEUR d'Igor depuis le volet (groupe « Système »). Rien à voir avec « igor-maj », qui met à jour ce PC.

    {"commande":"igor_maj","quoi":"etat"}      -> {"ok":true,"installee","disponible","aJour":bool,"service":"pret|ancien|absent",
                                                   "enCours":bool,"id","code","phase","vers"}      (null : inconnu)
    {"commande":"igor_maj","quoi":"installer"} -> {"ok":true,"id":"…","vers":"0.131.0"} : demandée ; la suite se lit par « etat »

Le même chemin et le même droit que le téléphone (site/app-maj.ts : appareil administrateur confirmé) : le site prépare et
rend un jeton à usage unique, le SERVICE pose la question dans sa propre fenêtre, puis lance. Le jeton ne sort pas d'ici, et la
surcouche ne choisit aucune version : c'est la machine d'Igor qui relit la dernière publiée. Seule la prise de la surcouche a
cette commande : aucune fenêtre (Maison, Igor, Homelab) ne la trouve. Refusé écran verrouillé et pour un PC borné."""
import re

from .pages.commun import Refus

BASE = "/site/app/maj/igor"
VERSION = re.compile(r"\A[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,4}\Z")
ID = re.compile(r"\A[0-9a-f]{16}\Z")
JETON = re.compile(r"\A[0-9a-f]{32}\Z")
EN_COURS = ("demandee", "telechargement", "redemarrage", "verification", "retour")
PHASES = ("repos", *EN_COURS, "fait", "echec", "panne")
CODES = ("ok", "deja-a-jour", "plus-ancienne", "version-changee", "version-illisible", "image-absente", "trop-tot", "disque", "intervention", "sante", "retour-fait",
         "retour-echoue", "interrompue")
# Le mot du site (liste fermée), en code court ; un autre mot garde le code ordinaire de son statut.
MOTS = {"à jour": "maj_a_jour", "en cours": "maj_en_cours", "intervention": "maj_intervention", "service absent": "maj_intervention",
        "version illisible": "maj_illisible", "jeton refusé": "maj_expiree"}


def _forme(v, forme):
    return v if isinstance(v, str) and forme.match(v) else None


def _parmi(v, mots):
    return v if isinstance(v, str) and v in mots else None


def _site(p, methode, chemin, corps=None):
    try:
        return p.site(methode, BASE + chemin, corps)
    except Refus as e:
        mot = e.corps.get("error")
        raise Refus(MOTS.get(mot, e.code) if isinstance(mot, str) else e.code) from None


def _etat(p, requete, ecrire):
    igor = _site(p, "GET", "/etat").get("igor")
    igor = igor if isinstance(igor, dict) else {}
    e = igor.get("etat") if isinstance(igor.get("etat"), dict) else {}
    phase = _parmi(e.get("phase"), PHASES)
    return {"ok": True, "installee": _forme(igor.get("installee"), VERSION), "disponible": _forme(igor.get("disponible"), VERSION), "aJour": igor.get("a_jour") is True,
            "service": _parmi(igor.get("service"), ("pret", "ancien")) or "absent", "enCours": phase in EN_COURS,
            "id": _forme(e.get("id"), ID), "code": _parmi(e.get("code"), CODES), "phase": phase, "vers": _forme(e.get("vers"), VERSION)}


def _installer(p, requete, ecrire):
    p.avec_question()
    pret = _site(p, "POST", "/preparer", {})
    jeton, de, vers = _forme(pret.get("jeton"), JETON), _forme(pret.get("de"), VERSION), _forme(pret.get("vers"), VERSION)
    if not (jeton and de and vers):
        raise Refus("igor_indisponible")
    p.confirmer("action", {"question": f"Mettre à jour le serveur d'Igor de {de} à {vers} ? Igor redémarre et sera hors ligne quelques minutes."}, True)
    try:
        fait = _site(p, "POST", "/lancer", {"jeton": jeton})
    except Refus as e:      # la réponse perdue ne dit pas que rien n'est parti
        raise Refus("maj_incertaine") if e.code == "hors_ligne" else e
    return {"ok": True, "id": _forme(fait.get("id"), ID), "vers": vers}


PARTIES = {"etat": _etat, "installer": _installer}


def commander(pages, requete: dict, ecrire) -> dict:
    quoi = requete.get("quoi")
    partie = PARTIES.get(quoi) if isinstance(quoi, str) else None
    if partie is None or set(requete) != {"commande", "quoi"}:
        return {"ok": False, "erreur": "requete_invalide"}
    return pages.garder(partie, requete, ecrire)
