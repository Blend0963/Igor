"""La musique partout, vue du service : ce que rend le site (`GET /site/app/musique/partout`), réduit à une forme fermée et gardé
quelques secondes (la barre, la fenêtre et les touches regardent la même lecture), et ce que montre l'écran verrouillé.

L'écran verrouillé lit deux petits fichiers de `$XDG_RUNTIME_DIR/igor/musique` (600, effacés dès que la musique s'arrête) :
le titre, et la pochette. Rien d'autre n'y est écrit ; hyprlock n'interroge donc ni le service ni le site. Ils sont tenus à jour
écran ouvert aussi, d'après ce que la barre vient de lire : au verrouillage, tout est déjà là.
"""
import os
import shutil
import threading
import time
from pathlib import Path

from .client import Silence, SiteErreur
from .maison import DEPUIS_MAX, _nombre, une_ligne
from .salon import LECTEUR, LECTEURS_MAX, TITRE_MAX, _etat, _forme, _objets, genre_image, musique_propre

ROUTE = "/site/app/musique/partout"
GENRES = ("telephone", "voiture", "pc", "maison")
SUITES = ("proposer", "auto", "jamais")
FRAIS_S = 2.5
ANCIEN_S = 600              # un Igor sans « partout » : redemandé toutes les dix minutes
VERROU_JOUE_S, VERROU_CALME_S = 8, 40
REDEMANDER_S = 20           # une pochette que le site n'a pas rendue : redemandée, sans insister
OUVERT_S = 90               # écran ouvert : une lecture de la barre vaut ce temps-là ; passé ce délai, les fichiers s'effacent
TOUCHES = ("basculer", "suivant", "precedent")
EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}


def enceinte_propre(x):
    if not isinstance(x, dict) or x.get("genre") not in GENRES:
        return None
    lecteur = _forme(LECTEUR, x.get("lecteur"))
    e = _etat({**x, "lecteur": lecteur or "media_player.absent"})
    return {**e, "lecteur": lecteur, "genre": x["genre"], "ici": x.get("ici") is True, "present": x.get("present") is True}


def partout_propre(r) -> dict:
    r = r if isinstance(r, dict) else {}
    brutes = r.get("enceintes") if isinstance(r.get("enceintes"), list) else []
    enceintes, rangs = [], {}
    for i, x in enumerate(brutes[:LECTEURS_MAX]):
        e = enceinte_propre(x)
        if e:
            rangs[i] = len(enceintes)
            enceintes.append(e)
    rang = lambda v: rangs.get(v) if isinstance(v, int) and not isinstance(v, bool) else None      # noqa: E731
    a = r.get("arret") if isinstance(r.get("arret"), dict) else {}
    arret = {"fin": True} if a.get("fin") is True else {"a": _nombre(a.get("a"), 0, DEPUIS_MAX)} if _nombre(a.get("a"), 0, DEPUIS_MAX) else None
    suite = r.get("suite")
    return {"enceintes": enceintes, "joue": rang(r.get("joue")), "proposer": rang(r.get("proposer")), "suite": suite if isinstance(suite, str) and suite in SUITES else "proposer",
            "arret": arret, "paroles": r.get("paroles") is True}


VIDE = {**partout_propre({}), "ancien": False}


class Partout:
    def __init__(self, site, dossier: Path, horloge=time.monotonic, log=None):
        self._site, self._dossier, self._horloge, self._log = site, Path(dossier) / "musique", horloge, log or (lambda ligne: None)
        self._verrou = threading.Lock()
        self._vu, self._a = None, None
        self._ancien_a = None
        self._verrou_a = None
        self._derniere = None                   # (vue, quand) : la dernière lecture réussie, même périmée par un geste
        self._ferme = False
        self._copies = Path(dossier).parent / "igor-verrou"
        self._image = self._demandee = None     # la pochette écrite ; celle demandée en dernier, et quand la redemander
        self._montre = False                    # ce que l'écran verrouillé montre ; False : inconnu, à effacer au premier tic
        self._pose, self._tour, self._en_route = threading.Lock(), 0, False
        self.a_part = lambda f: threading.Thread(target=f, daemon=True, name="igor-verrou").start()
        self.enceinte = None                    # EnceintePC, si ce PC sait jouer

    # --- lire ---

    def lire(self, frais: float = FRAIS_S) -> dict:
        """La vue, de moins de `frais` secondes. Lève `SiteErreur` ou `Silence`."""
        with self._verrou:
            t = self._horloge()
            if self._vu is None or not 0 <= t - self._a < frais:
                self._vu = self._demander(t)
                self._a = t
                self._derniere = (self._vu, t)
                self._mpris(self._vu)
            age = t - self._a
            enceintes = [{**e, "position": min(e["position"] + age, e["duree"] or 360_000)} if e["etat"] == "lecture" and e["position"] is not None else e for e in self._vu["enceintes"]]
            return {**self._vu, "enceintes": enceintes}

    def _demander(self, t) -> dict:
        if self._ancien_a is None or not 0 <= t - self._ancien_a < ANCIEN_S:
            try:
                vue = partout_propre(self._site.page("GET", ROUTE))
                self._ancien_a = None
                return {**vue, "ancien": False}
            except SiteErreur as e:
                if e.statut != 404:
                    self._vu = None
                    raise
                self._ancien_a = t
        # Un Igor plus ancien : les enceintes de la maison, comme avant ; ni déplacement, ni file, ni paroles.
        try:
            r = musique_propre(self._site.musique(None))
        except SiteErreur:
            return {**VIDE, "ancien": True}
        e = r["etat"]
        enceintes = [{**(e if e and e["lecteur"] == x["lecteur"] else _etat({"lecteur": x["lecteur"], "nom": x["nom"], "etat": x["etat"], "groupe": x["groupe"]})), "genre": "maison", "ici": False, "present": True}
                     for x in r["lecteurs"]]
        joue = next((i for i, x in enumerate(enceintes) if e and x["lecteur"] == e["lecteur"] and e["etat"] in ("lecture", "pause") and e["titre"]), None)
        return {**VIDE, "enceintes": enceintes, "joue": joue, "ancien": True}

    def perimer(self) -> None:
        """Après un geste : la prochaine lecture redemande au site."""
        with self._verrou:
            self._a = None if self._vu is None else float("-inf")

    def pochette(self, lecteur: str, version: str) -> bytes:
        """Sur un Igor plus ancien, la pochette d'un lecteur de la maison est à sa place d'avant."""
        ancien = self._ancien_a is not None
        return self._site.musique_pochette(lecteur, version) if ancien else self._site.partout_pochette(lecteur, version)

    @staticmethod
    def qui_joue(vue):
        return vue["enceintes"][vue["joue"]] if vue["joue"] is not None else None

    def _mpris(self, vue) -> None:
        """Le titre que le bureau montre pour le lecteur de ce PC (mpv ne reçoit que du son, sans titre)."""
        ici = next((e for e in vue["enceintes"] if e["ici"]), None)
        if self.enceinte is not None and ici and ici["titre"]:
            self.enceinte.titre(" · ".join(x for x in (ici["titre"], ici["artiste"]) if x))

    # --- commander ---

    def toucher(self, geste) -> bool:
        """Une touche multimédia, ou un bouton de l'écran verrouillé : l'enceinte qui joue (ou s'est tue la dernière), où qu'elle soit.
        False : aucune musique d'Igor, la touche vaut pour les autres lecteurs de ce PC."""
        if geste not in TOUCHES:
            raise ValueError("touche")
        joue = self.qui_joue(self.lire(20 if geste != "basculer" else FRAIS_S))
        if not joue or not joue["lecteur"]:
            return False
        self._site.musique_agir("commande", {"lecteur": joue["lecteur"], "commande": geste})
        self.perimer()
        self._verrou_a = None
        return True

    # --- l'écran verrouillé ---

    def tic(self, verrouille: bool) -> None:
        """Appelé par le tic du service, qui n'attend jamais le site : ce qui le demande se fait à part. Écran ouvert, seule une
        pochette nouvelle est demandée. Une lecture partie avant un verrouillage, ou une ouverture, n'écrit plus rien."""
        t = self._horloge()
        with self._pose:
            if verrouille != self._ferme:
                self._ferme, self._verrou_a = verrouille, None
                self._tour += 1
            if not verrouille:
                vue, quand = self._derniere or (None, None)
                e = self.qui_joue(vue) if vue and 0 <= t - quand < OUVERT_S else None
                e = e if e and e["titre"] else None
                if e is None or not self._image_neuve(e, t):
                    self._poser(e, None)
                    return
        if self._en_route or (verrouille and self._verrou_a is not None and 0 <= self._verrou_a - t):
            return
        if verrouille:
            self._verrou_a = t + VERROU_CALME_S
        self._en_route, tour = True, self._tour
        self.a_part(lambda: self._montrer(t, tour, self.lire if verrouille else lambda: vue))

    def _image_neuve(self, e, t) -> bool:
        """Une pochette à demander : pas encore écrite, et pas demandée à l'instant."""
        voulue = (e["lecteur"], e["pochette"])
        return all(voulue) and self._image != voulue and not (self._demandee and self._demandee[0] == voulue and t < self._demandee[1])

    def _montrer(self, t, tour, lire) -> None:
        try:
            try:
                e = self.qui_joue(lire())
            except (SiteErreur, Silence):
                e = None
            e = e if e and e["titre"] else None
            image = None
            if tour == self._tour and e and self._image_neuve(e, t):
                self._demandee = ((e["lecteur"], e["pochette"]), t + REDEMANDER_S)
                try:
                    image = self.pochette(e["lecteur"], e["pochette"])
                except (SiteErreur, Silence, ValueError):
                    pass
            with self._pose:
                if tour != self._tour:
                    return
                if e and self._verrou_a is not None:
                    self._verrou_a = t + VERROU_JOUE_S
                self._poser(e, image)
        except Exception as x:  # noqa: BLE001 - un fil à part ne doit jamais tomber sans le dire
            self._log(f"musique : écran verrouillé non mis à jour ({type(x).__name__})")
        finally:
            self._en_route = False

    def _poser(self, e, image) -> None:
        voulu = (e["titre"], e["artiste"], e["etat"], e["lecteur"], e["pochette"]) if e else None
        if voulu == self._montre and not image:
            return
        try:
            if e is None:
                self.effacer()
                return
            self._dossier.mkdir(mode=0o700, exist_ok=True)
            if not self._montre or self._montre[3:] != voulu[3:]:
                for f in self._dossier.glob("pochette*"):
                    f.unlink(missing_ok=True)
                self._image = None
            if image:
                self._ecrire(f"pochette-{e['pochette'][:16]}.{EXTENSIONS[genre_image(image)]}", image)
                self._image = voulu[3:]
            self._ecrire("titre", "\n".join((une_ligne(e["titre"], TITRE_MAX), une_ligne(e["artiste"], TITRE_MAX), e["etat"])).encode())
            self._montre = voulu
        except OSError as x:
            self._log(f"musique : écran verrouillé non mis à jour ({type(x).__name__})")

    def _ecrire(self, nom: str, octets: bytes) -> None:
        neuf = self._dossier / f".{nom}"
        neuf.unlink(missing_ok=True)
        with os.fdopen(os.open(neuf, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), "wb") as f:
            f.write(octets)
        os.replace(neuf, self._dossier / nom)

    def effacer(self) -> None:
        """Les fichiers de l'écran verrouillé, et les copies de pochette que ses images en avaient tirées (nixos/musique/igor-musique-verrou.sh)."""
        self._montre = self._image = self._demandee = None
        for d in (self._dossier, self._copies):
            if d.is_dir() and not d.is_symlink():
                shutil.rmtree(d, ignore_errors=True)
