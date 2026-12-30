"""Le lecteur du PC, enceinte de la maison : mpv, piloté par sa prise JSON, et les fils qui l'entourent.

Un morceau passe du site à mpv par un tuyau nommé de `$XDG_RUNTIME_DIR/igor` (600) : le service lit le son (signé, repris à
l'octet), mpv le garde en réserve et en voit la vraie fin, ce qu'un fichier en cours d'écriture ne permettrait pas (mpv
prendrait deux secondes sans octets pour la fin). mpv ne parle à aucun réseau, n'exécute aucun script de l'utilisateur, et ne
reçoit ni clé ni adresse. Il n'est lancé qu'au premier morceau, et s'arrête après cinq minutes sans musique.

Les fils : les ordres (le flux du site), le cerveau (tout y passe, un à la fois), la parole vers le site, la lecture de la prise de
mpv, et un par morceau. Au repos, ils attendent tous sans rien faire.
"""
import errno
import json
import os
import queue
import select
import shutil
import socket
import stat
import subprocess
import threading
import time
from pathlib import Path

from .client import Refuse, Silence, SiteErreur
from .enceinte import Arrete, Enceinte, SonPerdu, SonRepris, lire_ordre

RESERVE = "48MiB"
TIC_S = 5.0                 # « où en est la musique », pendant qu'elle joue
REPOS_S = 300.0             # sans musique : mpv s'arrête
ATTENTES_S = (1, 2, 5, 10, 30)
APRES_ANCIEN_S = 900        # un Igor plus ancien ne connaît pas les enceintes
APRES_OCCUPE_S = 90         # un autre PC tient l'enceinte : on ne la prend que sur un geste (« prendre »)
APRES_REFUS_S = 3600        # ce PC n'est pas administrateur : on n'insiste pas
TITRE_MAX = 200
MPRIS = "IGOR_MPV_MPRIS"    # le chemin du module MPRIS de mpv, posé par le paquet Nix


def commande_mpv(prise, mpris=None, ao=None) -> list:
    return ["mpv", "--idle=yes", "--no-config", "--no-video", "--no-terminal", "--input-default-bindings=no", "--no-ytdl",
            "--load-scripts=no", "--osc=no", f"--input-ipc-server={prise}", "--audio-client-name=Igor", "--title=Igor", "--force-media-title=Igor",
            "--gapless-audio=yes", "--prefetch-playlist=yes", "--cache=yes", f"--demuxer-max-bytes={RESERVE}", "--demuxer-max-back-bytes=4MiB", "--demuxer-readahead-secs=36000", "--cache-secs=36000",
            # Le site n'envoie que du MP3. Sans cela, mpv devine : une liste (m3u, pls, edl, hls) lui ferait ouvrir une adresse ou un fichier.
            "--demuxer=lavf", "--demuxer-lavf-format=mp3", "--cache-pause-initial=no", "--audio-display=no", "--resume-playback=no", "--save-position-on-quit=no",
            *([f"--script={mpris}"] if mpris else []), *([f"--ao={ao}"] if ao else [])]


class Porteur:
    """Porte un morceau du site au tuyau que mpv lit, dans son propre fil."""

    def __init__(self, i, dossier: Path, ouvre, dire):
        self.id, self._dire = i, dire
        self.chemin = dossier / f"son-{i}"
        self.arret = threading.Event()
        self.chemin.unlink(missing_ok=True)
        os.mkfifo(self.chemin, 0o600)
        self._son = SonRepris(lambda octet: ouvre(i, octet), self.arret)
        threading.Thread(target=self._porter, daemon=True, name="igor-son").start()

    def _ouvrir(self) -> int:
        while not self.arret.is_set():
            try:
                fd = os.open(self.chemin, os.O_WRONLY | os.O_NONBLOCK | os.O_NOFOLLOW)
            except OSError as e:
                if e.errno != errno.ENXIO:          # ENXIO : mpv ne lit pas encore
                    raise Arrete() from e
                self.arret.wait(0.05)
                continue
            if stat.S_ISFIFO(os.fstat(fd).st_mode):
                return fd
            os.close(fd)
            break
        raise Arrete()

    def _porter(self) -> None:
        fd = None
        try:
            fd = self._ouvrir()
            while True:
                d = self._son.lire()
                if not d:
                    self._dire("charge", self.id)
                    return
                reste = memoryview(d)
                while reste:
                    if self.arret.is_set():
                        return
                    if not select.select([], [fd], [], 0.5)[1]:
                        continue
                    try:
                        reste = reste[os.write(fd, reste):]
                    except BlockingIOError:
                        continue
        except SonPerdu:
            self._dire("perdu", self.id)
        except (Arrete, OSError):
            pass                                    # morceau remplacé, ou mpv l'a fermé
        finally:
            self._son.fermer()
            if fd is not None:
                os.close(fd)

    def fermer(self) -> None:
        self.arret.set()
        self.chemin.unlink(missing_ok=True)


class PlatineMpv:
    """La platine d'`Enceinte`. Ses méthodes s'appellent du seul cerveau ; `dire(genre, valeur)` y renvoie les événements."""

    def __init__(self, dossier: Path, ouvre, dire, ao=None, env=os.environ):
        self._dossier, self._ouvre, self._dire, self._ao, self._env = dossier, ouvre, dire, ao, env
        self.ids, self.finie = [], False
        self.lance = False
        self._dite_en_pause = False                 # ce que le site sait du morceau qui joue
        self._porteurs, self._entrees = {}, {}      # id -> Porteur ; entrée de la liste de mpv -> id
        self._proc = self._prise = None
        self._n, self._attentes, self._verrou = 0, {}, threading.Lock()
        self._gain, self._titre = 1.0, "Igor"
        self._debutes, self._prets, self.perdus = set(), set(), set()
        self.ecoute = None                          # l'Enceinte, qui reçoit pret, debute…

    # --- la prise de mpv ---

    @property
    def vivante(self) -> bool:
        return self._proc is not None and self._proc.poll() is None and self._prise is not None

    def _demarrer(self) -> bool:
        if self.vivante:
            return True
        self.eteindre()
        chemin = self._dossier / "mpv"
        chemin.unlink(missing_ok=True)
        try:
            self._proc = subprocess.Popen(commande_mpv(chemin, self._env.get(MPRIS) or None, self._ao), stdin=subprocess.DEVNULL,
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, umask=0o077)
        except OSError:
            self._proc = None
            return False
        fin = time.monotonic() + 8
        while time.monotonic() < fin and self._proc.poll() is None:
            s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            try:
                s.connect(str(chemin))
            except OSError:
                s.close()
                time.sleep(0.03)
                continue
            self._prise = s
            threading.Thread(target=self._lire, args=(s,), daemon=True, name="igor-mpv").start()
            self._demander("observe_property", 1, "pause")
            self._demander("observe_property", 2, "idle-active")
            self._demander("set_property", "volume", self._volume_mpv())
            self._demander("set_property", "force-media-title", self._titre)
            return True
        self.eteindre()
        return False

    def _lire(self, prise) -> None:
        tampon = b""
        try:
            while True:
                d = prise.recv(65536)
                if not d:
                    break
                *lignes, tampon = (tampon + d).split(b"\n")
                for ligne in lignes:
                    try:
                        m = json.loads(ligne)
                    except ValueError:
                        continue
                    if "event" in m:
                        self._dire("mpv", m)
                        continue
                    with self._verrou:
                        a = self._attentes.pop(m.get("request_id"), None)
                    if a:
                        a.put(m)
        except OSError:
            pass
        if prise is self._prise:
            self._dire("mpv", {"event": "mort"})

    def _demander(self, *commande):
        """La réponse de mpv, ou None (muet, erreur, arrêté)."""
        if self._prise is None:
            return None
        a = queue.Queue(1)
        with self._verrou:
            self._n += 1
            n = self._n
            self._attentes[n] = a
        try:
            self._prise.sendall(json.dumps({"command": list(commande), "request_id": n}).encode() + b"\n")
            m = a.get(timeout=2)
        except (OSError, queue.Empty):
            m = {}
        finally:
            with self._verrou:
                self._attentes.pop(n, None)
        return m.get("data", True) if m.get("error") == "success" else None

    # --- les gestes ---

    def _volume_mpv(self) -> float:
        return round(100 * self._gain ** (1 / 3), 2)        # le volume de mpv est au cube

    def position(self) -> int:
        v = self._demander("get_property", "time-pos") if self.ids else None
        return round(v * 1000) if isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v < 86400 else 0

    def _charger(self, i, mode) -> bool:
        self._lacher(i)
        self._porteurs[i] = Porteur(i, self._dossier, self._ouvre, self._dire)
        r = self._demander("loadfile", str(self._porteurs[i].chemin), mode)
        if not isinstance(r, dict) or "playlist_entry_id" not in r:
            return False
        self._entrees[r["playlist_entry_id"]] = i
        return True

    def _lacher(self, i) -> None:
        p = self._porteurs.pop(i, None)
        if p:
            p.fermer()
        for jeu in (self._debutes, self._prets, self.perdus):
            jeu.discard(i)
        self._entrees = {k: v for k, v in self._entrees.items() if v != i}

    def remplace(self, i, lance) -> None:
        for x in list(self._porteurs):
            self._lacher(x)
        self.ids, self.finie, self.lance = [i], False, lance
        if not self._demarrer() or self._demander("set_property", "pause", not lance) is None or not self._charger(i, "replace"):
            self._dire("rate", i)

    def enfile(self, i) -> None:
        if not self.vivante:
            self.remplace(i, True)
            return
        for x in self.ids[1:]:
            self._lacher(x)
        self._demander("playlist-clear")            # tout sauf celui qui joue
        self.ids = self.ids[:1] + [i]
        if not self._charger(i, "append-play"):
            self._dire("rate", i)

    def lancer(self) -> None:
        self.lance = True
        self._demander("set_property", "pause", False)
        if self.ids and self.ids[0] in self._prets:
            self._debuter(self.ids[0])

    def pause(self) -> None:
        self.lance = False
        self._demander("set_property", "pause", True)

    def vide(self) -> None:
        for x in list(self._porteurs):
            self._lacher(x)
        self.ids, self.finie, self.lance = [], False, False
        self._demander("stop")

    def volume(self, v) -> None:
        self._gain = v
        self._demander("set_property", "volume", self._volume_mpv())

    def rate(self, i) -> None:
        """mpv n'a pas pris ce morceau. Celui qui attendait s'en va sans bruit : celui qui joue n'y est pour rien."""
        if i in self.ids[1:]:
            self._lacher(i)
            self.ids.remove(i)
        elif i in self.ids and not self.finie:
            self.finie, self.lance = True, False
            self.ecoute.erreur(i)

    def titre(self, t: str) -> None:
        """Ce que montrent les commandes multimédia du bureau (MPRIS)."""
        t = (t or "Igor")[:TITRE_MAX]
        if t != self._titre:
            self._titre = t
            self._demander("set_property", "force-media-title", t)

    def eteindre(self) -> None:
        prise, self._prise = self._prise, None
        proc, self._proc = self._proc, None
        self._entrees = {}
        if prise is not None:
            try:
                prise.close()
            except OSError:
                pass
        if proc is not None and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(3)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()

    # --- ce que dit mpv ---

    def _debuter(self, i) -> None:
        if i not in self._debutes:
            self._debutes.add(i)
            self._dite_en_pause = False
            self.ecoute.debute(i)

    def recoit(self, m) -> None:
        e = m.get("event")
        if e == "start-file":
            i = self._entrees.get(m.get("playlist_entry_id"))
            if i in self.ids:
                for x in self.ids[:self.ids.index(i)]:
                    self._lacher(x)
                self.ids, self.finie = self.ids[self.ids.index(i):], False
        elif e == "file-loaded" and self.ids:
            i = self.ids[0]
            self._prets.add(i)
            if self.lance:
                self._debuter(i)
            else:
                self.ecoute.pret(i)
        elif e == "end-file":
            i = self._entrees.get(m.get("playlist_entry_id"))
            if i is None or i not in self.ids:
                return
            if m.get("reason") == "error" or i in self.perdus:
                self.ecoute.erreur(i)
                if self.ids == [i]:
                    self.finie = True
            elif m.get("reason") == "eof" and self.ids[-1] == i:
                self.finie = True
                self.ecoute.fini()
        elif e == "property-change" and m.get("name") == "pause" and isinstance(m.get("data"), bool):
            joue = not m["data"]
            commence = bool(self.ids) and self.ids[0] in self._debutes and not self.finie
            if joue != self.lance:                  # une touche multimédia, par MPRIS
                self.lance = joue
                if joue and self.ids and self.ids[0] in self._prets:
                    self._debuter(self.ids[0])
            if commence and joue == self._dite_en_pause:     # avant le premier son, une pause ne dit rien
                self._dite_en_pause = not joue
                (self.ecoute.repart if joue else self.ecoute.en_pause)()
        elif e == "property-change" and m.get("name") == "idle-active":
            # mpv n'a plus rien, sans avoir dit de fin (relu : l'événement a pu attendre pendant qu'un morceau se chargeait).
            if m.get("data") is True and self.ids and not self.finie and self._demander("get_property", "idle-active") is True:
                self.rate(self.ids[0])
        elif e == "mort":
            self.eteindre()
            if self.ids and not self.finie:
                i, self.finie, self.lance = self.ids[0], True, False
                self.ecoute.erreur(i)


class EnceintePC:
    """Le PC, enceinte : le flux des ordres, le cerveau, et ce qu'on dit au site."""

    def __init__(self, site, dossier, log=None, ao=None, tic=TIC_S, repos=REPOS_S, env=os.environ, attendre=None):
        self._site, self._log = site, log or (lambda ligne: None)
        self._tic, self._repos = tic, repos
        self._file = queue.SimpleQueue()
        self._paroles = queue.SimpleQueue()
        self.platine = PlatineMpv(Path(dossier), site.enceinte_flux, self._poser, ao, env)
        self.enceinte = Enceinte(self.platine, self._dire)
        self.platine.ecoute = self.enceinte
        self._arret = threading.Event()
        self._reveil, self._prendre = threading.Event(), False
        self._attendre = attendre or self._reveil.wait
        self.relie = False                          # le flux des ordres est ouvert
        self.joue = False                           # le son sort d'ici

    def lancer(self) -> bool:
        if shutil.which("mpv") is None:
            self._log("enceinte : mpv n'est pas installé, la musique ne sortira pas de ce PC")
            return False
        for nom, f in (("igor-enceinte", self.boucle_ordres), ("igor-platine", self.boucle), ("igor-enceinte-dit", self.boucle_dire)):
            threading.Thread(target=f, daemon=True, name=nom).start()
        return True

    def fermer(self) -> None:
        self._arret.set()
        self._reveil.set()
        self._file.put(("arret", None))
        self._paroles.put(None)
        self.platine.eteindre()

    def titre(self, t: str) -> None:
        self._poser("titre", t)

    def prendre(self) -> None:
        """La personne envoie la musique sur ce PC : il devient l'enceinte, même si un autre la tenait."""
        if not self.relie:
            self._prendre = True
            self._reveil.set()

    def _poser(self, genre, valeur) -> None:
        self._file.put((genre, valeur))

    # --- le cerveau ---

    def boucle(self) -> None:
        repos = None
        while not self._arret.is_set():
            p = self.platine
            actif = p.lance and p.ids and not p.finie
            if actif:
                repos, attente = None, self._tic
            elif p.vivante:
                repos = repos or time.monotonic() + self._repos
                attente = max(0.01, repos - time.monotonic())
            else:
                repos, attente = None, None
            try:
                genre, valeur = self._file.get(timeout=attente)
            except queue.Empty:
                genre, valeur = "tic", None
            if genre == "arret":
                return
            try:
                if genre == "tic" and not actif:
                    p.vide()
                    p.eteindre()
                else:
                    self._traiter(genre, valeur)
            except Exception as e:  # noqa: BLE001 - le service ne doit jamais tomber
                self._log(f"enceinte : erreur inattendue ({type(e).__name__})")
            self.joue = bool(p.lance and p.ids and not p.finie)

    def _traiter(self, genre, v) -> None:
        p, e = self.platine, self.enceinte
        if genre == "ordre":
            e.ordre(v)
        elif genre == "mpv":
            p.recoit(v)
        elif genre == "charge":
            e.charge(v)
        elif genre == "perdu":
            p.perdus.add(v)                         # dit quand la réserve est finie
        elif genre == "rate":
            p.rate(v)
        elif genre == "titre":
            p.titre(v)
        elif genre == "tic":
            e.ou_en_est()

    # --- vers le site ---

    def _dire(self, i, quoi, ms) -> None:
        self._paroles.put((i, quoi, ms))

    def boucle_dire(self) -> None:
        while not self._arret.is_set():
            x = self._paroles.get()
            if x is None:
                return
            if x[1] == "position" and not self._paroles.empty():
                continue                            # une nouvelle plus fraîche attend
            try:
                self._site.enceinte_etat(*x)
            except (SiteErreur, Silence):
                pass                                # redit à la réouverture du flux, ou morceau déjà remplacé
            except Exception as e:  # noqa: BLE001
                self._log(f"enceinte : état non dit ({type(e).__name__})")

    # --- les ordres ---

    def boucle_ordres(self) -> None:
        rang, derniere = 0, None
        while not self._arret.is_set():
            attente, panne = None, None
            self._reveil.clear()
            prendre, self._prendre = self._prendre, False
            debut = time.monotonic()
            try:
                for ordre in self._site.enceinte_ordres(prendre):
                    if not self.relie:
                        self.relie, derniere, self._prendre = True, None, False     # la place est prise : le geste est servi
                        self._log("enceinte : ce PC est une enceinte de la maison")
                    o = lire_ordre(ordre)
                    if o:
                        self._poser("ordre", o)
                    if self._arret.is_set():
                        return
            except SiteErreur as e:                 # Refuse en est une
                if e.statut in (401, 403) or isinstance(e, Refuse):
                    attente, panne = APRES_REFUS_S, "ce PC n'a pas le droit d'être une enceinte"
                elif e.statut == 404:
                    attente, panne = APRES_ANCIEN_S, "cet Igor est trop ancien pour les enceintes"
                elif e.statut == 409:
                    attente, panne = APRES_OCCUPE_S, "un autre PC est déjà l'enceinte"
                else:
                    panne = "site indisponible"
            except Silence:
                panne = "silence du site"
            except Exception as e:  # noqa: BLE001
                panne = f"erreur inattendue ({type(e).__name__})"
            self.relie = False
            if attente in (APRES_REFUS_S, APRES_OCCUPE_S):
                self._poser("ordre", ("stop",))     # ce PC n'est plus l'enceinte : il se tait
            if panne and panne != derniere:
                self._log(f"enceinte : {panne}")
            derniere = panne or derniere
            if time.monotonic() - debut > 60:
                rang = 0                            # la connexion avait tenu
            if self._prendre or self._arret.is_set():
                continue
            self._attendre(attente or ATTENTES_S[rang])
            rang = min(rang + 1, len(ATTENTES_S) - 1)
