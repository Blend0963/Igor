"""Le service de l'agent du mur (compte système `igor-mur-agent`).

Il tient la connexion permanente avec le site (SSE), relaye à l'écran les ordres frais, et donne au
navigateur du kiosque un lien à usage unique. Les autres comptes lui parlent par une prise Unix en
0660 (groupe `mur`, fixé par systemd) :

    lien\\n     -> l'adresse complète d'ouverture de la session du kiosque
    ecouter\\n  -> un flux de lignes JSON, une par ordre d'écran frais
"""
import json
import os
import queue
import socket
import stat
import sys
import threading
import time

from .client import Refuse, Silence, SiteErreur

FRAIS_PASSE_MS = 120_000   # un ordre plus vieux est ignoré
FRAIS_FUTUR_MS = 300_000   # un ordre trop loin dans le futur aussi
ATTENTES_S = (5, 10, 30, 60)
KINDS = ("ecran", "luminosite", "lien")
LIEN_MAX = 2000


def lien_valide(valeur) -> bool:
    """« Ouvrir une page » (B2) : https seulement, sans identifiant, sans espace ni caractère de contrôle."""
    if not isinstance(valeur, str) or not valeur.startswith("https://") or len(valeur) > LIEN_MAX:
        return False
    if any(c.isspace() or ord(c) < 32 or ord(c) == 127 for c in valeur):
        return False
    hote = valeur[len("https://"):].split("/", 1)[0].split("?", 1)[0].split("#", 1)[0]
    return bool(hote) and "@" not in hote
PRISE = "/run/igor-mur/agent.sock"


class Agent:
    def __init__(self, site, prise: str = PRISE, log=None):
        self.site = site
        self.prise = prise
        self._log = log or (lambda m: print(m, file=sys.stderr, flush=True))
        self._ecouteurs = []
        self._verrou = threading.Condition()
        self._serveur = None
        self._ferme = False

    # --- ordres -------------------------------------------------------------

    def frais(self, at) -> bool:
        if isinstance(at, bool) or not isinstance(at, (int, float)):
            return False
        ecart = self.site.maintenant_ms() - at
        return -FRAIS_FUTUR_MS <= ecart <= FRAIS_PASSE_MS

    def traiter(self, nom: str, data: dict) -> None:
        if nom != "ordre":
            return
        identifiant = data.get("id")
        kind, valeur = data.get("kind"), data.get("value")
        pret = (
            kind in KINDS
            and self.frais(data.get("at"))
            and (
                valeur in ("on", "off", "veille") if kind == "ecran"
                else lien_valide(valeur) if kind == "lien"
                else isinstance(valeur, (str, int, float)) and not isinstance(valeur, bool)
            )
        )
        if pret:
            if kind == "ecran":
                self._log(f"agent : ordre écran « {valeur} » reçu, relayé au service d'écran")
            self.diffuser({"kind": kind, "value": valeur})
        else:
            self._log(f"agent : ordre ignoré ({str(kind)[:20]})")
        # Accusé de tout ordre reçu, frais ou non : le site n'a pas à le rendre une seconde fois. Pour l'ordre d'écran
        # (le bouton ⏻), c'est cet accusé que le cœur attend (5 s) avant de répondre au mur : sans lui, le mur dit
        # « L'écran n'a pas répondu ».
        if isinstance(identifiant, str) and identifiant:
            try:
                self.site.recu([identifiant])
                if kind == "ecran":
                    self._log("agent : accusé de réception de l'ordre écran envoyé au site")
            except (SiteErreur, Silence) as e:
                self._log(f"agent : accusé non envoyé ({e})")

    def diffuser(self, ordre: dict) -> None:
        ligne = json.dumps(ordre, separators=(",", ":"))
        with self._verrou:
            for q in list(self._ecouteurs):
                q.put(ligne)

    # --- la connexion permanente -------------------------------------------

    def boucle(self, arret: threading.Event, dormir=None) -> None:
        """Se connecte au site et le reste ; reprend après 5 s, puis 10, 30 et 60 s au plus."""
        dormir = dormir or arret.wait
        rang = 0
        while not arret.is_set():
            vu = False
            try:
                for nom, data in self.site.evenements():
                    vu = True
                    self.traiter(nom, data)
                    if arret.is_set():
                        return
            except Refuse:
                self._log("agent : le site refuse l'appareil (retiré, ou pas encore confirmé)")
            except Silence:
                self._log("agent : silence du site, nouvelle connexion")
            except SiteErreur as e:
                self._log(f"agent : site indisponible ({e})")
            except Exception as e:  # noqa: BLE001 - le service ne doit jamais tomber
                self._log(f"agent : erreur inattendue ({type(e).__name__}: {e})")
            if vu:
                rang = 0
            if dormir(ATTENTES_S[rang]):
                return
            rang = min(rang + 1, len(ATTENTES_S) - 1)

    # --- la prise Unix ------------------------------------------------------

    def ouvrir_prise(self) -> None:
        dossier = os.path.dirname(self.prise)
        if dossier:
            os.makedirs(dossier, exist_ok=True)
        try:
            if stat.S_ISSOCK(os.lstat(self.prise).st_mode):
                os.unlink(self.prise)
        except FileNotFoundError:
            pass
        ancien = os.umask(0o117)
        try:
            s = socket.socket(socket.AF_UNIX)
            s.bind(self.prise)
        finally:
            os.umask(ancien)
        os.chmod(self.prise, 0o660)
        s.listen(8)
        self._serveur = s
        threading.Thread(target=self._accepter, daemon=True).start()

    def _accepter(self) -> None:
        while not self._ferme:
            try:
                c, _ = self._serveur.accept()
            except OSError:
                return
            threading.Thread(target=self._servir, args=(c,), daemon=True).start()

    def _servir(self, c: socket.socket) -> None:
        try:
            c.settimeout(5)
            commande = c.makefile("rb").readline(64).decode("utf-8", "replace").strip()
            if commande == "lien":
                c.sendall(self._repondre_lien())
            elif commande == "ecouter":
                self._ecouter(c)
            else:
                c.sendall(b"erreur\n")
        except OSError:
            pass
        finally:
            c.close()

    def _repondre_lien(self) -> bytes:
        try:
            url = self.site.jeton()
        except (SiteErreur, Silence) as e:
            self._log(f"agent : lien impossible ({e})")
            return b"erreur\n"
        if not url.startswith("/") or url.startswith("//"):
            self._log("agent : le site a rendu un lien qui n'est pas de lui")
            return b"erreur\n"
        return f"https://{self.site.hote}{url}\n".encode()

    def _ecouter(self, c: socket.socket) -> None:
        q: queue.Queue = queue.Queue()
        with self._verrou:
            self._ecouteurs.append(q)
            self._verrou.notify_all()
        c.settimeout(None)
        try:
            while not self._ferme:
                try:
                    ligne = q.get(timeout=30)
                except queue.Empty:
                    ligne = ""  # une ligne vide : détecte le client parti
                c.sendall((ligne + "\n").encode())
        except OSError:
            pass
        finally:
            with self._verrou:
                self._ecouteurs.remove(q)

    def attendre_ecouteurs(self, n: int, delai: float = 3.0) -> None:
        """Pour les essais : attend que `n` abonnés soient là."""
        fin = time.monotonic() + delai
        with self._verrou:
            while len(self._ecouteurs) < n and time.monotonic() < fin:
                self._verrou.wait(0.1)

    def fermer(self) -> None:
        self._ferme = True
        if self._serveur:
            self._serveur.close()
        try:
            os.unlink(self.prise)
        except OSError:
            pass
