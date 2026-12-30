"""Le client du site d'Igor pour le PC : appairage, demandes signées, connexion permanente (SSE).

Repris de `ear/igor_mur/client.py` (copie minimale), avec les routes du rôle `bureau` (plan du lot 1, « Le contrat »)
et le tour écrit du téléphone (`POST /site/app/igor/ask`). Tout passe en HTTPS, sans exception.

Le site n'est pas cru sur parole : aucune redirection n'est suivie (une réponse 3xx est une erreur : les en-têtes
signés ne partent jamais vers une autre adresse), un corps ne dépasse pas 64 Kio, une ligne de flux et une réponse
« parler » sont bornées en taille et en durée. Au-delà : `SiteErreur`, et rien n'est gardé.
"""
import base64
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Iterator

from .blocs import ENTETE as PIECES_DU_PC, JETON as JETON_PIECE
from .fils import FILS_MAX, id_fil_valide, recherche_propre
from .maison import SERRURE, action_propre, code_alarme_propre, confirme_propre, id_valide, mode_propre, question_propre
from .salon import IMAGE, IMAGE_MAX, TYPES_MUSIQUE, genre_image, lecteur_valide, question_musique
from .signature import Cle, entetes
from .sse import Lecteur

SILENCE_S = 45  # le site écrit un commentaire toutes les 25 s
HOTE = re.compile(r"^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$")
SON_ID = re.compile(r"\A[a-z0-9]{1,12}-[0-9]{1,9}\Z")
DEVICE_ID = re.compile(r"^[0-9a-f]{24}$")
PAQUET_RECU = 100
DELAI_S = 20
DELAI_TOUR_S = 100      # un tour d'Igor peut durer 90 s côté cœur
DELAI_POSITION_S = 35   # le site attend le téléphone 25 s
TEXTE_MAX = 2000        # la borne du site pour un tour écrit
DUREES = (60, 120)      # la concentration, en minutes
CORPS_MAX = 64 * 1024           # le corps d'une réponse ordinaire (ou d'une erreur)
LIGNE_FLUX_MAX = 16 * 1024      # une ligne de la connexion permanente (une notification fait 1 000 caractères au plus)
LIGNE_TOUR_MAX = 256 * 1024     # une ligne d'un tour « parler » (la dernière porte la réponse entière)
TOUR_MAX = 512 * 1024           # un tour « parler » en entier
TOUR_DUREE_S = 180              # et sa durée (le cœur s'arrête à 90 s)
MORCEAU = 4096
VOIX_MAX = 2 * 1024 * 1024      # un enregistrement de la voix (≈ 60 s en 16 kHz mono 16 bits)
DELAI_VOIX_S = 45               # l'envoi du son et sa transcription
SON_MAX = 4 * 1024 * 1024       # une phrase dite, en MP3 (600 caractères au plus : moins d'une minute)
DELAI_SON_S = 65                # le site laisse 60 s à la synthèse
DELAI_LISTE_S = 35              # une longue liste, que Music Assistant lit avant de répondre ; sous les 40 s du pont de la fenêtre
DELAI_CASQUE_S = 36         # connecter un casque ; sous les 40 s du pont de la fenêtre
VUE_MAX = 512 * 1024            # toute la maison en une vue (30 pièces de 40 tuiles au plus)
PLAN_MAX = 320 * 1024           # le plan (256 Kio au plus côté site) et son enveloppe
PLAN_ECRITURE_MAX = 64 * 1024   # la borne du site pour une écriture du plan
FIL_MAX = 2 * 1024 * 1024       # un fil relu en entier (le service n'en garde que les derniers messages)
FIL_LIGNE_MAX = 512 * 1024      # une ligne du flux d'un fil (la dernière porte la réponse entière)
FIL_TOUR_MAX = 2 * 1024 * 1024  # le flux d'une réponse en entier
CHEMIN_PAGE = re.compile(r"\A/site/app/[a-z]+(/[A-Za-z0-9_-]+)*(\?[A-Za-z0-9_=&%+.~-]*)?\Z")   # une route d'une page en fenêtre
NOTES_MAX = 8 * 1024 * 1024     # la liste des notes porte leurs corps (le service n'en garde qu'un extrait)
FIL_TOUR_DUREE_S = 600          # et sa durée : au-delà le PC cesse d'écouter, Igor finit et range sa réponse dans le fil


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


class Interrompu(Exception):
    """La question a été arrêtée à la demande de l'utilisateur : ce n'est pas une erreur."""


class Silence(Exception):
    """Rien reçu du site pendant 45 s : la connexion est à refaire."""


class _SansRedirection(urllib.request.HTTPRedirectHandler):
    """Aucune redirection n'est suivie : `urllib` lève alors l'erreur HTTP de la réponse 3xx elle-même."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_OUVREUR = urllib.request.build_opener(_SansRedirection)


def ouvrir_sans_redirection(requete, timeout=None):
    """Le seul ouvreur du service : un site compromis ne fait faire au PC aucune demande vers une autre adresse."""
    return _OUVREUR.open(requete, timeout=timeout)


def hote_valide(hote: str) -> str:
    hote = (hote or "").strip().lower()
    if not HOTE.match(hote) or ".." in hote:
        raise ValueError("l'adresse du site ne doit contenir que des lettres, des chiffres, des points et des tirets")
    return hote


def _json(octets: bytes) -> dict:
    try:
        v = json.loads(octets.decode() or "{}")
    except ValueError:
        return {}
    return v if isinstance(v, dict) else {}


def _lire_corps(r, maxi: int = CORPS_MAX) -> bytes | None:
    """Le corps d'une réponse, 64 Kio au plus (sauf borne donnée) ; None s'il est plus gros (le reste n'est pas lu)."""
    octets = r.read(maxi + 1)
    return None if len(octets) > maxi else octets


def _json_borne(r) -> dict:
    """Le corps d'une réponse d'erreur : trop gros ou illisible, il vaut `{}`."""
    try:
        octets = _lire_corps(r)
    except (OSError, ValueError):
        return {}
    return _json(octets) if octets is not None else {}


def _lignes(r, ligne_max: int, total_max: int | None = None, echeance: float | None = None, horloge=time.monotonic) -> Iterator[bytes]:
    """Les lignes d'une réponse en flux, lues par petits morceaux : une ligne plus longue que `ligne_max`, un total
    au-delà de `total_max` ou une lecture qui dépasse `echeance` lèvent `SiteErreur` au lieu d'emplir la mémoire."""
    tampon, total = b"", 0
    while True:
        if echeance is not None and horloge() > echeance:
            raise SiteErreur(0, None, "réponse trop longue à venir")
        morceau = r.read1(MORCEAU)
        if not morceau:
            if tampon:
                yield tampon
            return
        total += len(morceau)
        if total_max is not None and total > total_max:
            raise SiteErreur(0, None, "réponse trop grosse")
        tampon += morceau
        while True:
            fin = tampon.find(b"\n")
            if fin < 0:
                break
            if fin >= ligne_max:
                raise SiteErreur(0, None, "ligne trop longue")
            yield tampon[:fin + 1]
            tampon = tampon[fin + 1:]
        if len(tampon) > ligne_max:
            raise SiteErreur(0, None, "ligne trop longue")


def _corps(objet: dict) -> bytes:
    return json.dumps(objet, separators=(",", ":"), ensure_ascii=False).encode()


class Site:
    def __init__(self, hote: str, ouvrir=ouvrir_sans_redirection, now=time.time, cle: Cle = None, device_id: str = None, horloge=time.monotonic):
        self.hote = hote_valide(hote)
        self._ouvrir = ouvrir
        self._now = now
        self._horloge = horloge
        self.cle = cle
        self.device_id = device_id
        self.decalage_ms = 0  # heure du site moins heure d'ici

    def maintenant_ms(self) -> int:
        """L'heure du site, en millisecondes."""
        return int(self._now() * 1000) + self.decalage_ms

    # --- demandes ---------------------------------------------------------

    def _requete(self, methode: str, chemin: str, corps: bytes, signe: bool, genre: str = "application/json", pieces: bool = False):
        h = {"Accept": "application/json", "User-Agent": "igor-bureau"}
        if corps:
            h["Content-Type"] = genre
        if signe:
            if not self.cle or not self.device_id:
                raise SiteErreur(0, None, "appareil non appairé")
            h.update(entetes(self.cle, self.device_id, methode, self.hote, chemin, self.maintenant_ms(), corps))
        if pieces:
            h = {**h, "X-Igor-Pieces": PIECES_DU_PC}      # ce que ce PC sait dessiner (blocs.py) : Igor peut composer sa réponse
        return urllib.request.Request(f"https://{self.hote}{chemin}", data=corps if methode != "GET" else None, headers=h, method=methode)

    def _ouvrir_signe(self, methode: str, chemin: str, corps: bytes, timeout: float, genre: str = "application/json", pieces: bool = False):
        """Ouvre la demande ; une seule nouvelle tentative si l'horloge est fausse. Rend la réponse ouverte."""
        for essai in (0, 1):
            try:
                return self._bonne(self._ouvrir(self._requete(methode, chemin, corps, True, genre, pieces), timeout=timeout))
            except urllib.error.HTTPError as e:
                contenu = _json_borne(e)
                if e.code == 401 and contenu.get("error") == "clock" and essai == 0 and isinstance(contenu.get("serverTime"), (int, float)):
                    self.decalage_ms = int(contenu["serverTime"]) - int(self._now() * 1000)
                    continue
                if e.code == 401 and contenu.get("error") == "refused":
                    raise Refuse(e.code, contenu)
                raise SiteErreur(e.code, contenu)
            except (TimeoutError, urllib.error.URLError, OSError) as e:
                if isinstance(e, TimeoutError) or isinstance(getattr(e, "reason", None), TimeoutError):
                    raise Silence() from e
                # Le type de l'erreur seulement : son texte peut porter une adresse.
                raise SiteErreur(0, None, f"site injoignable ({type(e).__name__})") from e

    @staticmethod
    def _bonne(r):
        """Seule une réponse 2xx est lue : une redirection (ou tout autre statut) est une erreur, jamais suivie."""
        statut = getattr(r, "status", 200)
        if not isinstance(statut, int) or not 200 <= statut < 300:
            try:
                r.close()
            except (OSError, AttributeError):
                pass
            raise SiteErreur(statut if isinstance(statut, int) else 0, None, "réponse inattendue du site")
        return r

    def _appel(self, methode: str, chemin: str, corps: bytes = b"", delai: float = DELAI_S, genre: str = "application/json", maxi: int = CORPS_MAX) -> dict:
        try:
            with self._ouvrir_signe(methode, chemin, corps, delai, genre) as r:
                octets = _lire_corps(r, maxi)
        except Silence as e:
            raise SiteErreur(0, None, "le site ne répond pas") from e
        except (TimeoutError, OSError) as e:
            raise SiteErreur(0, None, f"connexion coupée ({type(e).__name__})") from e
        if octets is None:
            raise SiteErreur(0, None, "réponse trop grosse")
        return _json(octets)

    # --- l'appareil -------------------------------------------------------

    def appairer(self, code: str, cle: Cle) -> str:
        """Appairage non signé : le code est la preuve. Rend l'identifiant de l'appareil."""
        code = re.sub(r"[^A-Z0-9]", "", (code or "").upper())
        if len(code) != 9:
            raise ValueError("le code a 9 caractères (lettres et chiffres)")
        corps = _corps({"code": code, "publicKey": cle.publique_b64()})
        try:
            with self._bonne(self._ouvrir(self._requete("POST", "/site/app/pair", corps, False), timeout=DELAI_S)) as r:
                contenu = _json_borne(r)
        except urllib.error.HTTPError as e:
            if e.code == 403:
                raise CodeFaux(403, _json_borne(e), "code faux ou périmé")
            if e.code == 429:
                raise TropDEssais(429, _json_borne(e), "trop d'essais")
            raise SiteErreur(e.code, _json_borne(e))
        except (OSError, urllib.error.URLError) as e:
            raise SiteErreur(0, None, f"site injoignable ({type(e).__name__})") from e
        identifiant = contenu.get("deviceId")
        if not isinstance(identifiant, str) or not DEVICE_ID.match(identifiant):
            raise SiteErreur(200, contenu, "identifiant d'appareil invalide")
        self.cle, self.device_id = cle, identifiant
        return identifiant

    def moi(self) -> dict:
        return self._appel("GET", "/site/app/me")

    def recu(self, ids: list) -> None:
        for i in range(0, len(ids), PAQUET_RECU):
            self._appel("POST", "/site/app/recu", _corps({"ids": list(ids[i:i + PAQUET_RECU])}))

    def evenements(self) -> Iterator[tuple]:
        """La connexion permanente. Lève `Silence` après 45 s sans rien recevoir (maintien en vie compris)."""
        lecteur = Lecteur()
        with self._ouvrir_signe("GET", "/site/app/evenements", b"", SILENCE_S) as r:
            try:
                for brut in _lignes(r, LIGNE_FLUX_MAX):
                    yield from lecteur.lignes(brut.decode("utf-8", "replace"))
            except (TimeoutError, OSError) as e:
                if isinstance(e, TimeoutError) or "timed out" in str(e):
                    raise Silence() from e
                raise SiteErreur(0, None, f"connexion coupée ({type(e).__name__})") from e

    # --- le rôle `bureau` (le contrat du lot 1) ---------------------------

    # Le PC, enceinte de la maison (enceinte.py, enceinte_mpv.py).

    def enceinte_ordres(self, prendre: bool = False) -> Iterator[dict]:
        """Les ordres du cœur à l'enceinte. Lève `Silence` après 45 s sans rien recevoir (le site bat toutes les 25 s).
        `prendre` : même si un autre PC la tient ; seulement sur un geste de la personne."""
        lecteur = Lecteur()
        with self._ouvrir_signe("GET", "/site/app/musique/enceinte/ordres" + ("?prendre=1" if prendre else ""), b"", SILENCE_S) as r:
            try:
                for brut in _lignes(r, LIGNE_FLUX_MAX):
                    for _, donnees in lecteur.lignes(brut.decode("utf-8", "replace")):
                        yield donnees
            except (TimeoutError, OSError) as e:
                if isinstance(e, TimeoutError) or "timed out" in str(e):
                    raise Silence() from e
                raise SiteErreur(0, None, f"connexion coupée ({type(e).__name__})") from e

    def enceinte_flux(self, identifiant: str, octet: int):
        """Le son d'un morceau à partir d'un octet : la réponse ouverte, à lire et à fermer (SonRepris)."""
        if not SON_ID.match(identifiant) or not isinstance(octet, int) or octet < 0:
            raise ValueError("morceau inconnu")
        return self._ouvrir_signe("GET", f"/site/app/musique/enceinte/flux/{identifiant}/{octet}", b"", DELAI_S)

    def enceinte_etat(self, identifiant: str, quoi: str, ms=None) -> None:
        self._appel("POST", "/site/app/musique/enceinte/etat", _corps({"id": identifiant, "quoi": quoi, **({} if ms is None else {"ms": min(86_400_000, max(0, int(ms)))})}))

    def envoyer_etat(self, etat: dict) -> None:
        """L'état du bureau, tel que `etat.corps_etat` l'a construit."""
        self._appel("POST", "/site/app/bureau/etat", _corps(etat))

    def telephone(self) -> dict:
        """Le téléphone du même propriétaire : joignable, position, batterie, sonnerie… (404 `aucun_telephone` sinon)."""
        return self._appel("GET", "/site/app/bureau/telephone")

    def position(self) -> dict:
        """Demande une position fraîche : `{etat: fraiche|ancienne|hors_ligne, position|null}`."""
        return self._appel("POST", "/site/app/bureau/telephone/position", b"{}", DELAI_POSITION_S)

    def sonner(self) -> dict:
        """`{etat: sonne|injoignable}`."""
        return self._appel("POST", "/site/app/bureau/telephone/sonner", b"{}")

    def silence(self) -> dict:
        return self._appel("POST", "/site/app/bureau/telephone/silence", b"{}")

    def attente(self, active: bool) -> dict:
        """« Sonner dès qu'il revient » (24 h) : `{attente}`."""
        return self._appel("POST", "/site/app/bureau/telephone/attente", _corps({"active": bool(active)}))

    def concentration(self) -> dict:
        """`{active, jusqua}`."""
        return self._appel("GET", "/site/app/bureau/concentration")

    def regler_concentration(self, active: bool, duree=None) -> dict:
        """`duree` : 60 ou 120 minutes ; absente, jusqu'à l'arrêt (le site la finit au bout de 12 h)."""
        corps = {"active": bool(active)}
        if duree is not None:
            if isinstance(duree, bool) or duree not in DUREES or not isinstance(duree, int):
                raise ValueError("la durée est de 60 ou de 120 minutes")
            corps["duree"] = duree
        return self._appel("POST", "/site/app/bureau/concentration", _corps(corps))

    # --- la maison et la voix (contrat « fichiers, maison, voix ») ----------
    # Ce que ces routes rendent est encore brut : c'est le service qui le réduit (maison.py) avant la prise.

    def piece(self) -> dict:
        """Les appareils de la pièce déclarée par ce PC : `{piece, tuiles}` (6 tuiles au plus)."""
        return self._appel("GET", "/site/app/bureau/piece")

    def maison_chercher(self, q: str) -> dict:
        """Une recherche dans la maison, parmi ce que le rôle peut lire : `{resultats}` (8 au plus)."""
        return self._appel("GET", "/site/app/bureau/maison/chercher?q=" + urllib.parse.quote(question_propre(q), safe=""))

    def maison_action(self, identifiant: str, action: str, valeur=None) -> dict:
        """`basculer`, ou `regler` avec une valeur de 0 à 100 (lampes et volets) : `{ok, tuile}`."""
        return self._appel("POST", "/site/app/bureau/maison/action", _corps(action_propre(identifiant, action, valeur)))

    # --- la fenêtre « Maison » (PC administrateur) -----------------------------
    # Mêmes règles : ce que ces routes rendent est brut, le service le réduit (maison.py, plan.py) avant la prise.
    # Un 409 du site (« à confirmer », « le plan a changé ») arrive comme `SiteErreur(409, corps)` : rendu tel quel.

    def maison_vue(self) -> dict:
        """Toute la maison en une réponse : pièces, tuiles, sécurité (lecture), ambiances, dehors, jour."""
        return self._appel("GET", "/site/app/bureau/maison/vue", maxi=VUE_MAX)

    def maison_action_vue(self, corps: dict) -> dict:
        """`POST …/maison/action` étendu (`quoi`, `confirme`) ; le corps vient de `maison.action_vue_propre`."""
        return self._appel("POST", "/site/app/bureau/maison/action", _corps(corps))

    def maison_ambiance(self, identifiant: str, confirme=None) -> dict:
        if not id_valide(identifiant):
            raise ValueError("ambiance inconnue")
        jeton = confirme_propre(confirme)
        return self._appel("POST", "/site/app/bureau/maison/ambiance", _corps({"id": identifiant, **({"confirme": jeton} if jeton else {})}))

    def maison_eteindre(self) -> dict:
        """« Tout éteindre » : le site choisit les lampes ; aucune liste ne part du PC."""
        return self._appel("POST", "/site/app/bureau/maison/eteindre", b"{}")

    def maison_alarme(self, mode: str, confirme=None) -> dict:
        """Armer, dans un mode que la vue a rendu. Jamais désarmer par ici."""
        jeton = confirme_propre(confirme)
        return self._appel("POST", "/site/app/bureau/maison/alarme", _corps({"mode": mode_propre(mode), **({"confirme": jeton} if jeton else {})}))

    def maison_serrure(self, serrure: str, action: str, confirme=None) -> dict:
        """Verrouiller ou déverrouiller, par la référence que la vue a rendue."""
        if not isinstance(serrure, str) or SERRURE.match(serrure) is None or action not in ("verrouiller", "deverrouiller"):
            raise ValueError("serrure")
        jeton = confirme_propre(confirme)
        return self._appel("POST", "/site/app/bureau/maison/serrure", _corps({"id": serrure, "action": action, **({"confirme": jeton} if jeton else {})}))

    # Les onglets « Sécurité » et « Son » (salon.py) : la caméra, la musique et le son de la maison.

    def _image(self, chemin: str) -> bytes:
        """Une image du site, 1 Mio au plus ; ce qui n'en est pas une (premiers octets) n'est pas rendu."""
        try:
            with self._ouvrir_signe("GET", chemin, b"", DELAI_S) as r:
                octets = _lire_corps(r, IMAGE_MAX)
        except Silence as e:
            raise SiteErreur(0, None, "le site ne répond pas") from e
        except (TimeoutError, OSError) as e:
            raise SiteErreur(0, None, f"connexion coupée ({type(e).__name__})") from e
        if octets is None or genre_image(octets) is None:
            raise SiteErreur(502, None, "ce n'est pas une image")
        return octets

    def maison_securite(self) -> dict:
        return self._appel("GET", "/site/app/bureau/maison/securite")

    def maison_camera(self) -> bytes:
        return self._image("/site/app/bureau/maison/camera")

    def maison_camera_regler(self, corps: dict) -> dict:
        """Tourner ou masquer la caméra ; le corps vient de `salon.geste_camera`."""
        return self._appel("POST", "/site/app/bureau/maison/camera", _corps(corps))

    def musique(self, lecteur=None) -> dict:
        return self._appel("GET", "/site/app/musique/lecteur" + (f"?lecteur={lecteur_valide(lecteur)}" if lecteur is not None else ""))

    def musique_pochette(self, lecteur: str, version: str) -> bytes:
        return self._image(f"/site/app/musique/lecteur/pochette?lecteur={lecteur_valide(lecteur)}&v={urllib.parse.quote(version, safe='')}")

    def partout_pochette(self, lecteur: str, version: str) -> bytes:
        return self._image(f"/site/app/musique/partout/pochette?de={lecteur_valide(lecteur)}&v={urllib.parse.quote(version, safe='')}")

    def musique_image(self, identifiant: str) -> bytes:
        if not IMAGE.fullmatch(identifiant):
            raise ValueError("image inconnue")
        return self._image(f"/site/app/musique/lecteur/image/{identifiant}")

    def musique_liste(self, genre: str) -> dict:
        if genre not in TYPES_MUSIQUE:
            raise ValueError("genre inconnu")
        return self._appel("GET", f"/site/app/musique/lecteur/bibliotheque?type={genre}")

    def musique_chercher(self, q: str) -> dict:
        return self._appel("GET", "/site/app/musique/lecteur/chercher?q=" + urllib.parse.quote(question_musique(q), safe=""))

    def musique_agir(self, route: str, corps: dict) -> dict:
        """`(route, corps)` viennent de `salon.geste_musique`."""
        if route not in ("commande", "jouer", "groupe", "favori"):
            raise ValueError("geste inconnu")
        return self._appel("POST", f"/site/app/musique/lecteur/{route}", _corps(corps), DELAI_LISTE_S if route == "jouer" else DELAI_S)

    def son(self) -> dict:
        return self._appel("GET", "/site/app/son")

    def son_agir(self, route: str, corps: dict) -> dict:
        """`(route, corps)` viennent de `salon.geste_son`. Un casque met du temps à répondre."""
        if route not in ("volume", "muet", "bluetooth"):
            raise ValueError("geste inconnu")
        if route != "bluetooth":
            return self._appel("POST", f"/site/app/son/{route}", _corps(corps), DELAI_S)
        debut = time.monotonic()
        try:
            return self._appel("POST", f"/site/app/son/{route}", _corps(corps), DELAI_CASQUE_S)
        except (SiteErreur, Silence) as e:
            # Le site laisse 50 s à un casque, la fenêtre moins : ce n'est pas « hors ligne », l'appareil finit de se connecter.
            if getattr(e, "statut", 0) == 0 and time.monotonic() - debut >= DELAI_CASQUE_S - 1:
                raise SiteErreur(504, {"error": "trop_long"}) from None
            raise

    def alarme_desarmer(self, code: str) -> dict:
        """La route comptée du téléphone. Le code est tapé à chaque fois ; il n'est ni gardé ni écrit ici."""
        return self._appel("POST", "/site/app/alarme/desarmer", _corps({"code": code_alarme_propre(code)}))

    def plan(self) -> dict:
        """`{plan, rev, modifiable}` ; 256 Kio de plan au plus."""
        return self._appel("GET", "/site/app/toile/plan", maxi=PLAN_MAX)

    def plan_appareils(self) -> dict:
        return self._appel("GET", "/site/app/toile/plan/appareils")

    def plan_ecrire(self, corps: dict) -> dict:
        """`PUT /site/app/toile/plan {rev, emplacements, meubles}` (64 Kio au plus côté site) : `{ok, rev}`."""
        octets = _corps(corps)
        if len(octets) > PLAN_ECRITURE_MAX:
            raise ValueError("le plan à écrire est trop gros")
        return self._appel("PUT", "/site/app/toile/plan", octets)

    def voix(self, son: bytes) -> dict:
        """Un enregistrement WAV (16 kHz, mono, 16 bits), 2 Mo au plus, à transcrire : `{texte}`."""
        if not isinstance(son, (bytes, bytearray)) or not son or len(son) > VOIX_MAX:
            raise ValueError("l'enregistrement est vide ou trop gros")
        # La route de la voix du téléphone : la porte devant le site (Nginx) n'y laisse passer 8 Mo que là ; ailleurs elle
        # refuse tout corps de plus de 16 Ko, soit une demi-seconde de parole (« enregistrement refusé », jusqu'à la 0.123).
        return {"texte": self._appel("POST", "/site/app/igor/stt", bytes(son), DELAI_VOIX_S, "audio/wav").get("text")}

    def parler_arreter(self) -> bool:
        """Arrête la question en cours de ce PC dans la conversation générale ; faux si le site n'en avait aucune."""
        n = self._appel("POST", "/site/app/bureau/igor/arreter", b"{}").get("arretes")
        return isinstance(n, int) and n > 0

    def dire(self, texte: str) -> bytes:
        """La voix d'Igor : `texte` (600 caractères au plus côté site) devient un son MP3. Route du téléphone."""
        if not isinstance(texte, str) or not texte.strip():
            raise ValueError("rien à dire")
        try:
            with self._ouvrir_signe("POST", "/site/app/igor/tts", _corps({"text": texte.strip()}), DELAI_SON_S) as r:
                son = _lire_corps(r, SON_MAX)
        except Silence as e:
            raise SiteErreur(0, None, "le site ne répond pas") from e
        except (TimeoutError, OSError) as e:
            raise SiteErreur(0, None, f"connexion coupée ({type(e).__name__})") from e
        # Un MP3, et rien d'autre, n'atteint le lecteur : une étiquette « ID3 », ou le début d'une trame.
        if son is None or not (son[:3] == b"ID3" or (len(son) > 2 and son[0] == 0xFF and son[1] & 0xE0 == 0xE0)):
            raise SiteErreur(502, None, "ce n'est pas un son")
        return son

    # --- les fils de discussion : les routes du téléphone, ouvertes au PC ---------
    # Ce que ces routes rendent est encore brut : c'est le service qui le réduit (fils.py) avant la prise.
    # Le PC envoie du texte et les pièces choisies par vous (joints.py) ; ni réglage de modèle. Il ne renomme ni ne supprime un fil.

    @staticmethod
    def _chemin_fil(identifiant, suite: str = "") -> str:
        if not id_fil_valide(identifiant):
            raise ValueError("identifiant de fil invalide")
        return f"/site/app/fils/{identifiant}{suite}"

    def fils(self, q: str = "", n: int = FILS_MAX) -> dict:
        """Vos fils, les plus récents d'abord (ou ceux qui répondent à la recherche) : `{fils}`."""
        q = recherche_propre(q)
        if isinstance(n, bool) or not isinstance(n, int) or not 1 <= n <= FILS_MAX:
            raise ValueError("de 1 à 50 fils")
        return self._appel("GET", "/site/app/fils?q=" + urllib.parse.quote(q, safe="") + f"&n={n}", maxi=4 * CORPS_MAX)

    def fil(self, identifiant: str) -> dict:
        """Un fil et ses messages. Un fil de plus de 2 Mio n'est pas lu (il se lit sur le site)."""
        return self._appel("GET", self._chemin_fil(identifiant), maxi=FIL_MAX)

    def fil_nouveau(self) -> str:
        """Crée un fil (sans titre : Igor le nomme) et rend son identifiant."""
        identifiant = self._appel("POST", "/site/app/fils", b"{}").get("id")
        if not id_fil_valide(identifiant):
            raise SiteErreur(200, None, "identifiant de fil invalide")
        return identifiant

    def fil_arreter(self, identifiant: str) -> None:
        self._appel("POST", self._chemin_fil(identifiant, "/arreter"), b"{}")

    def fil_message(self, identifiant: str, texte: str, au_fil, pieces=()) -> dict:
        """Un message dans un fil, réponse en flux (`data: {type…}`) : `au_fil(evenement)` pour chaque événement
        avant la fin (s'il rend False, on cesse d'écouter). Rend `{texte, interrompu}` à la fin, ou `{erreur}` si
        Igor dit qu'il n'a pas pu répondre. Le flux est borné : 2 Mio et 10 minutes ; au-delà le PC cesse
        d'écouter (Igor, lui, finit sa réponse et la range dans le fil). `pieces` : photos et documents (joints.py)."""
        chemin = self._chemin_fil(identifiant, "/message")
        if not isinstance(texte, str) or not texte.strip() or len(texte) > TEXTE_MAX:
            raise ValueError("le texte est vide ou trop long")
        corps = {"texte": texte.strip()}
        for p in pieces:
            donnees = base64.b64encode(p["octets"]).decode("ascii")
            corps.setdefault("images" if p["type"] else "documents", []).append({**({"type": p["type"]} if p["type"] else {}), "nom": p["nom"], "donnees": donnees})
        try:
            with self._ouvrir_signe("POST", chemin, _corps(corps), DELAI_TOUR_S if pieces else SILENCE_S, pieces=True) as r:
                echeance = self._horloge() + FIL_TOUR_DUREE_S
                for brute in _lignes(r, FIL_LIGNE_MAX, FIL_TOUR_MAX, echeance, self._horloge):
                    ligne = brute.strip()
                    if not ligne.startswith(b"data:"):
                        continue                    # un commentaire de maintien en vie, une ligne vide
                    e = _json(ligne[5:].strip())
                    genre = e.get("type")
                    if genre == "fin":
                        return {"texte": e["texte"] if isinstance(e.get("texte"), str) else "", "interrompu": e.get("interrompu") is True, **({"composition": e["composition"]} if e.get("composition") is not None else {})}
                    if genre == "erreur":
                        return {"erreur": e["message"] if isinstance(e.get("message"), str) else ""}
                    if isinstance(genre, str) and au_fil(e) is False:
                        raise SiteErreur(0, None, "écoute abandonnée")
        except Silence as e:
            raise SiteErreur(0, None, "le site ne répond pas") from e
        except (TimeoutError, OSError) as e:
            raise SiteErreur(0, None, f"connexion coupée ({type(e).__name__})") from e
        raise SiteErreur(502, None, "réponse coupée avant la fin")

    def piece_agir(self, jeton: str) -> dict:
        """Le toucher d'un bouton ⚡ d'une réponse composée : le site revérifie le jeton (fait pour CE PC), le droit, puis agit.
        Aucune confirmation ne part d'ici : une action que le site veut faire confirmer revient `{ok: false, confirmer}`."""
        if not isinstance(jeton, str) or JETON_PIECE.match(jeton) is None:
            raise ValueError("jeton invalide")
        return self._appel("POST", "/site/app/pieces/agir", _corps({"jeton": jeton}))

    # --- les pages d'Igor en fenêtre (igor_bureau/pages/) ----------------------
    # Chaque commande de page appelle UNE route fixe, écrite dans son module. Ici : la forme de l'adresse (rien qui
    # sorte de `/site/app/`), la signature, la borne de la réponse. Ce qui revient est brut : le module le réduit.

    def page(self, methode: str, chemin: str, corps=None, maxi: int = CORPS_MAX, delai: float = DELAI_S) -> dict:
        if methode not in ("GET", "POST", "PUT", "PATCH", "DELETE") or not isinstance(chemin, str) or CHEMIN_PAGE.match(chemin) is None:
            raise ValueError("adresse de page refusée")
        return self._appel(methode, chemin, b"" if corps is None else _corps(corps), delai, maxi=maxi)

    # --- parler à Igor au clavier : la route du téléphone -----------------

    def parler(self, texte: str, au_fil, voix: bool = False, compose=None) -> str:
        """Un tour de la conversation générale (celle de l'assistant du téléphone, pour un PC administrateur), écrit ou dit
        (`voix` : Igor répond alors comme on parle, sans mise en forme), en flux : `au_fil(morceau)` au fil de l'écriture ; rend la réponse entière.
        `compose(composition)` reçoit, juste avant, la réponse composée brute du site s'il y en a une (le service la réduit : blocs.py).
        Un site qui répond d'un bloc est lu aussi. La réponse est bornée : 512 Kio et 3 minutes en tout."""
        if not isinstance(texte, str) or not texte.strip() or len(texte) > TEXTE_MAX:
            raise ValueError("le texte est vide ou trop long")
        try:
            with self._ouvrir_signe("POST", "/site/app/igor/ask", _corps({"text": texte.strip(), "flux": True, **({"voix": True} if voix is True else {})}), DELAI_TOUR_S, pieces=compose is not None) as r:
                echeance = self._horloge() + TOUR_DUREE_S
                for brute in _lignes(r, LIGNE_TOUR_MAX, TOUR_MAX, echeance, self._horloge):
                    ligne = _json(brute.strip()) if brute.strip() else {}
                    if isinstance(ligne.get("texte"), str):
                        au_fil(ligne["texte"])
                    elif ligne.get("arrete") is True or (isinstance(ligne.get("fin"), dict) and ligne["fin"].get("arrete") is True):
                        raise Interrompu()
                    elif isinstance(ligne.get("fin"), dict) and isinstance(ligne["fin"].get("answer"), str):
                        if compose is not None and ligne["fin"].get("composition") is not None:
                            compose(ligne["fin"]["composition"])
                        return ligne["fin"]["answer"]
                    elif isinstance(ligne.get("answer"), str):
                        return ligne["answer"]
                    elif "erreur" in ligne:
                        raise SiteErreur(502, None, "Igor n'a pas pu répondre")
        except Silence as e:
            raise SiteErreur(0, None, "le site ne répond pas") from e
        except (TimeoutError, OSError) as e:
            raise SiteErreur(0, None, f"connexion coupée ({type(e).__name__})") from e
        raise SiteErreur(502, None, "réponse coupée avant la fin")
