"""Le client du site d'Igor : appairage, demandes signées, connexion permanente (SSE).

Tout passe en HTTPS, sans exception. Les demandes signées portent l'adresse complète (chemin et
paramètres) et l'hôte en minuscules, comme `signingString()` côté site.
"""
import json
import re
import time
import urllib.error
import urllib.request
from typing import Iterator

from .signature import Cle, entetes
from .sse import Lecteur

SILENCE_S = 45  # le site écrit un commentaire toutes les 25 s
HOTE = re.compile(r"^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$")
DEVICE_ID = re.compile(r"^[0-9a-f]{24}$")
PAQUET_RECU = 100
DELAI_S = 20
DELAI_TOUR_S = 100  # un tour d'Igor peut durer 90 s côté cœur
DELAI_VOIX_S = 30
ATTENDRE_MAX_S = 25  # l'attente longue du canal cœur → oreille


class SiteErreur(Exception):
    def __init__(self, statut=0, corps=None, message=""):
        super().__init__(message or f"réponse {statut}")
        self.statut = statut
        self.corps = corps or {}


class Refuse(SiteErreur):
    """401 « refused » : appareil inconnu, retiré, ou pas encore confirmé par le propriétaire."""


class CodeFaux(SiteErreur):
    """403 à l'appairage : le code est faux ou périmé."""


class TropDEssais(SiteErreur):
    """429 : trop d'essais ; il faut attendre."""


class Silence(Exception):
    """Rien reçu du site pendant 45 s : la connexion est à refaire."""


def hote_valide(hote: str) -> str:
    hote = (hote or "").strip().lower()
    if not HOTE.match(hote) or ".." in hote:
        raise ValueError("l'hôte ne doit contenir que des lettres, des chiffres, des points et des tirets")
    return hote


def _entier(entetes, nom: str):
    try:
        v = int((entetes.get(nom) if entetes is not None else None) or "")
    except (TypeError, ValueError, AttributeError):
        return None
    return v if 0 < v < 100_000 else None


def _json(octets: bytes) -> dict:
    try:
        v = json.loads(octets.decode() or "{}")
    except ValueError:
        return {}
    return v if isinstance(v, dict) else {}


class Site:
    def __init__(self, hote: str, ouvrir=urllib.request.urlopen, now=time.time, cle: Cle = None, device_id: str = None):
        self.hote = hote_valide(hote)
        self._ouvrir = ouvrir
        self._now = now
        self.cle = cle
        self.device_id = device_id
        self.session = True   # dernière réponse de `vivant` : la session de la page est-elle connue du site ?
        self.decalage_ms = 0  # heure du site moins heure d'ici
        self.phrase_max = None  # 0.96.0 : la borne de la voix donnée par le dernier tour en flux (X-Igor-Phrase-Max)
        self.couper_parole = False  # 0.96.0 : peut-on couper la parole à Igor (X-Igor-Couper-Parole, réglage du cœur)

    def maintenant_ms(self) -> int:
        """L'heure du site, en millisecondes."""
        return int(self._now() * 1000) + self.decalage_ms

    # --- demandes ---------------------------------------------------------

    def _requete(self, methode: str, chemin: str, corps: bytes, signe: bool):
        h = {"Accept": "application/json", "User-Agent": "igor-mur-agent"}
        if corps:
            h["Content-Type"] = "application/json"
        if signe:
            if not self.cle or not self.device_id:
                raise SiteErreur(0, None, "appareil non appairé")
            h.update(entetes(self.cle, self.device_id, methode, self.hote, chemin, self.maintenant_ms(), corps))
        return urllib.request.Request(f"https://{self.hote}{chemin}", data=corps if methode != "GET" else None, headers=h, method=methode)

    def _ouvrir_signe(self, methode: str, chemin: str, corps: bytes, timeout: float):
        """Ouvre la demande ; une seule nouvelle tentative si l'horloge est fausse. Rend la réponse ouverte."""
        for essai in (0, 1):
            try:
                return self._ouvrir(self._requete(methode, chemin, corps, True), timeout=timeout)
            except urllib.error.HTTPError as e:
                contenu = _json(e.read())
                if e.code == 401 and contenu.get("error") == "clock" and essai == 0 and isinstance(contenu.get("serverTime"), (int, float)):
                    self.decalage_ms = int(contenu["serverTime"]) - int(self._now() * 1000)
                    continue
                raise self._erreur(e.code, contenu)
            except (TimeoutError, urllib.error.URLError, OSError) as e:
                if isinstance(e, TimeoutError) or isinstance(getattr(e, "reason", None), TimeoutError):
                    raise Silence() from e
                raise SiteErreur(0, None, f"site injoignable : {e}") from e

    @staticmethod
    def _erreur(statut: int, contenu: dict) -> SiteErreur:
        if statut == 401 and contenu.get("error") == "refused":
            return Refuse(statut, contenu)
        return SiteErreur(statut, contenu)

    def _appel(self, methode: str, chemin: str, corps: bytes = b"", delai: float = DELAI_S) -> dict:
        try:
            with self._ouvrir_signe(methode, chemin, corps, delai) as r:
                return _json(r.read())
        except Silence as e:
            raise SiteErreur(0, None, "le site ne répond pas") from e

    # --- l'API ------------------------------------------------------------

    def appairer(self, code: str, cle: Cle) -> str:
        """Appairage non signé : le code est la preuve. Rend l'identifiant de l'appareil."""
        code = re.sub(r"[^A-Z0-9]", "", (code or "").upper())
        if len(code) != 9:
            raise ValueError("le code a 9 caractères (lettres et chiffres)")
        corps = json.dumps({"code": code, "publicKey": cle.publique_b64()}, separators=(",", ":")).encode()
        try:
            with self._ouvrir(self._requete("POST", "/site/app/pair", corps, False), timeout=DELAI_S) as r:
                contenu = _json(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 403:
                raise CodeFaux(403, _json(e.read()), "code faux ou périmé")
            if e.code == 429:
                raise TropDEssais(429, _json(e.read()), "trop d'essais")
            raise SiteErreur(e.code, _json(e.read()))
        except (OSError, urllib.error.URLError) as e:
            raise SiteErreur(0, None, f"site injoignable : {e}") from e
        identifiant = contenu.get("deviceId")
        if not isinstance(identifiant, str) or not DEVICE_ID.match(identifiant):
            raise SiteErreur(200, contenu, "identifiant d'appareil invalide")
        self.cle, self.device_id = cle, identifiant
        return identifiant

    # --- l'oreille d'Igor (rôle `oreille` côté cœur) : le texte déjà transcrit, jamais le son ---

    def ecoute(self) -> None:
        """« Igor » vient d'être entendu : le mur passe en écoute."""
        self._appel("POST", "/site/app/igor/ecoute", b"{}")

    def signaler_voix(self, signaux: dict) -> None:
        """Pour l'œil du mur : `entend` (une voix pendant l'attente d'un ordre), `dit` (la réponse sort). Des booléens."""
        corps = {nom: bool(signaux[nom]) for nom in ("entend", "dit") if nom in signaux}
        self._appel("POST", "/site/app/igor/voix", json.dumps(corps, separators=(",", ":")).encode())

    def discussion(self, actif: bool, reste_s: float, fin, vu: int):
        """Le mode discussion de l'oreille (croquis 160) : son état au cœur ; rend l'ordre en attente, ou None."""
        return self.ordres_oreille(actif, reste_s, fin, vu)[0]

    def ordres_oreille(self, actif: bool, reste_s: float, fin, vu: int, attendre: int = 0):
        """Le canal cœur → oreille (même route que la discussion). `attendre` (0 à 25 s) : le cœur garde la demande
        jusqu'à ce qu'un ordre soit en file (attente longue) ; un cœur d'avant l'ignore et répond aussitôt.
        Rend (l'ordre de discussion ou None, la liste des ordres neufs : `arreter`, `sourdine`, `invite`)."""
        corps = {"actif": bool(actif), "reste_s": max(0.0, min(300.0, float(reste_s)))}
        if fin in ("voix", "silence", "mur"):
            corps["fin"] = fin
        corps["vu"] = max(0, int(vu))
        attendre = max(0, min(ATTENDRE_MAX_S, int(attendre)))
        chemin = "/site/app/igor/discussion" + (f"?attendre={attendre}" if attendre else "")
        reponse = self._appel("POST", chemin, json.dumps(corps, separators=(",", ":")).encode(), DELAI_S + attendre)
        ordre = reponse.get("ordre")
        ordre = ordre if isinstance(ordre, dict) else None
        ordres = [o for o in reponse.get("ordres") or [] if isinstance(o, dict)] if isinstance(reponse.get("ordres"), list) else []
        if ordre is not None and "type" in ordre:  # un ordre neuf posé dans le champ d'avant
            ordres, ordre = [ordre, *ordres], None
        return ordre, ordres

    def arreter(self) -> None:
        """Un mot d'arrêt entendu ici (« stop », « merci » pendant qu'Igor parle) : le cœur abandonne le tour en cours."""
        self._appel("POST", "/site/app/igor/arreter", b"{}")

    @staticmethod
    def _corps_demande(texte: str, extra, **plus) -> bytes:
        """`extra` : ce que l'oreille ajoute (`locuteur`, `sans_nom`) ; jamais à la place du texte."""
        corps = {"text": texte, "voix": True, **plus}
        for cle, valeur in (extra or {}).items():
            if cle in ("locuteur", "sans_nom"):
                corps[cle] = valeur
        return json.dumps(corps, separators=(",", ":"), ensure_ascii=False).encode()

    def demander(self, texte: str, extra: dict | None = None) -> str:
        """La phrase entendue, au cœur d'Igor (style de la voix de la maison) ; rend sa réponse."""
        corps = self._corps_demande(texte, extra)
        reponse = self._appel("POST", "/site/app/igor/ask", corps, DELAI_TOUR_S).get("answer")
        if not isinstance(reponse, str):
            raise SiteErreur(200, None, "pas de réponse dans la réponse du site")
        return reponse

    def demander_flux(self, texte: str, au_fil, extra: dict | None = None) -> str:
        """0.96.0 : la réponse d'Igor au fil de l'écriture. `au_fil(morceau)` pour chaque morceau de texte ; rend
        la réponse entière. Un site d'avant répond d'un bloc : sa réponse est rendue telle."""
        corps = self._corps_demande(texte, extra, flux=True)
        try:
            with self._ouvrir_signe("POST", "/site/app/igor/ask", corps, DELAI_TOUR_S) as r:
                entetes = getattr(r, "headers", None)
                self.phrase_max = _entier(entetes, "X-Igor-Phrase-Max")
                try:
                    self.couper_parole = (entetes.get("X-Igor-Couper-Parole") if entetes is not None else None) == "1"
                except AttributeError:
                    self.couper_parole = False
                for brute in r:
                    ligne = _json(brute.strip()) if brute.strip() else {}
                    if isinstance(ligne.get("texte"), str):
                        au_fil(ligne["texte"])
                    elif isinstance(ligne.get("fin"), dict) and isinstance(ligne["fin"].get("answer"), str):
                        return ligne["fin"]["answer"]
                    elif isinstance(ligne.get("answer"), str):
                        return ligne["answer"]
                    elif "erreur" in ligne:
                        raise SiteErreur(502, ligne, "Igor n'a pas pu répondre")
        except Silence as e:
            raise SiteErreur(0, None, "le site ne répond pas") from e
        raise SiteErreur(200, None, "réponse coupée avant la fin")

    def voix(self, texte: str) -> bytes:
        """La voix d'Igor : le texte dit par la synthèse du cœur, en MP3."""
        corps = json.dumps({"text": texte}, separators=(",", ":"), ensure_ascii=False).encode()
        try:
            with self._ouvrir_signe("POST", "/site/app/igor/tts", corps, DELAI_VOIX_S) as r:
                audio = r.read()
        except Silence as e:
            raise SiteErreur(0, None, "le site ne répond pas") from e
        if not audio:
            raise SiteErreur(200, None, "voix vide")
        return audio

    def moi(self) -> dict:
        return self._appel("GET", "/site/app/me")

    def jeton(self) -> str:
        url = self._appel("POST", "/site/app/mur/jeton", b"{}").get("url")
        if not isinstance(url, str) or not url:
            raise SiteErreur(200, None, "pas de lien dans la réponse")
        return url

    def vivant(self):
        """Depuis combien de ms la page du kiosque n'a rien demandé au site (None : jamais vue depuis son démarrage)."""
        reponse = self._appel("POST", "/site/app/mur/api/vivant", b"{}")
        # `session` : le site reconnaît-il la session de la page ? Absent (site plus ancien) : on suppose que oui.
        self.session = reponse.get("session") is not False
        v = reponse.get("muette_ms")
        if v is None or (isinstance(v, int) and not isinstance(v, bool) and v >= 0):
            return v
        raise SiteErreur(200, None, "réponse illisible")

    def page(self, ouverte: bool) -> None:
        """La fenêtre web du mur s'est ouverte ou fermée (geste, croix, plantage) : le site l'oublie."""
        corps = json.dumps({"ouverte": bool(ouverte)}, separators=(",", ":")).encode()
        self._appel("POST", "/site/app/mur/api/page", corps)

    def recu(self, ids: list) -> None:
        for i in range(0, len(ids), PAQUET_RECU):
            corps = json.dumps({"ids": list(ids[i:i + PAQUET_RECU])}, separators=(",", ":")).encode()
            self._appel("POST", "/site/app/recu", corps)

    def evenements(self) -> Iterator[tuple]:
        """La connexion permanente. Lève `Silence` après 45 s sans rien recevoir (maintien en vie compris)."""
        lecteur = Lecteur()
        with self._ouvrir_signe("GET", "/site/app/evenements", b"", SILENCE_S) as r:
            try:
                for brut in r:
                    yield from lecteur.lignes(brut.decode("utf-8", "replace"))
            except (TimeoutError, OSError) as e:
                if isinstance(e, TimeoutError) or "timed out" in str(e):
                    raise Silence() from e
                raise SiteErreur(0, None, f"connexion coupée : {e}") from e
