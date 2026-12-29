"""La porte de la fenêtre « Explorer » : le SEUL chemin de cette fenêtre vers Internet, et vers deux adresses de Mapbox.

La fenêtre est enfermée sans réseau (fenetre/igor-fenetre.sh). Sa cloison reçoit cette prise Unix (`…/igor/explorer/porte`,
600, même utilisateur), où le service parle un tout petit morceau de HTTP : `CONNECT hôte:443`, et rien d'autre.

    api.mapbox.com:443 (la carte)    events.mapbox.com:443 (le comptage, que la licence de Mapbox demande de laisser passer)

Avant d'ouvrir : écran ouvert, PC administrateur (`permis`), le premier message TLS au même nom (SNI), une adresse
résolue ICI et publique (jamais une adresse privée de la maison ni ce portable). Puis les
octets passent sans être lus : TLS reste entre la page et Mapbox, et c'est le moteur web qui vérifie le certificat.
Connexions bornées, coupées sans activité, et TOUTES coupées quand l'écran se verrouille (en deux secondes) ou quand
Igor retire son rôle à ce PC (en une à deux minutes).

Ce que la porte ne fait PAS : elle ne voit ni les adresses demandées à Mapbox ni le jeton employé. Une page prise pourrait
encore parler à Mapbox. « À lui seul » repose sur le nom TLS : ce que la page demande ensuite est chiffré, et la porte
compte sur le serveur de Mapbox pour ne pas servir le site d'un autre.
La fenêtre des pages (fils, notes…) a la même porte pour la carte du téléphone, fermée tant que cette carte n'est pas montrée
(service.py, `porte_pages_permise`). Limite : un hôte entièrement pris pourrait la redemander. Rien n'est journalisé : ni hôte, ni volume, ni heure.
"""
import ipaddress
import re
import select
import socket
import threading
import time

from .prise import Prise

HOTES = ("api.mapbox.com", "events.mapbox.com")
DEMANDE = re.compile(rb"\ACONNECT (" + b"|".join(h.encode().replace(b".", rb"\.") for h in HOTES) + rb"):443 HTTP/1\.1\r\n")
IPV6_PUBLIQUE = ipaddress.ip_network("2000::/3")
ENTETE_MAX = 4 * 1024
TUNNELS_MAX = 16            # le moteur web en ouvre six au plus par hôte
DELAI_DEMANDE_S = 5
DELAI_BONJOUR_S = 10        # en tout, comme le délai précédent : un client qui goutte à goutte tient sa place ne la garde pas
DELAI_CONNEXION_S = 10
DELAI_ENVOI_S = 30
SANS_ACTIVITE_S = 120
DROIT_S = 60                # le rôle du PC relu aussi souvent, à part : le site peut tarder, l'écran n'attend pas
VEILLE_S = 2                # l'écran relu aussi souvent, tant qu'un tunnel est ouvert
BONJOUR_MAX = 16 * 1024 + 5  # un enregistrement TLS


def resoudre(hote: str) -> list:
    """Les adresses PUBLIQUES de l'hôte, celles-là seulement : un DNS menteur ne mène pas au réseau de la maison."""
    adresses = []
    for famille, _, _, _, ou in socket.getaddrinfo(hote, 443, type=socket.SOCK_STREAM):
        ip = ipaddress.ip_address(ou[0].split("%")[0])
        ip = getattr(ip, "ipv4_mapped", None) or ip
        if ip.version == 6 and (ip not in IPV6_PUBLIQUE or ip.sixtofour or ip.teredo):
            continue                # NAT64, 6to4, anciennes formes : elles peuvent cacher une adresse de la maison
        if ip.is_global and not ip.is_multicast and (famille, ou[0]) not in adresses:
            adresses.append((famille, ou[0]))
    return adresses[:4]


def relier(hote: str) -> socket.socket:
    """Une connexion vers l'une de ces adresses. `OSError` si aucune ne répond."""
    for famille, ip in resoudre(hote):
        s = socket.socket(famille, socket.SOCK_STREAM)
        s.settimeout(DELAI_CONNEXION_S)
        try:
            s.connect((ip, 443))
            return s
        except OSError:
            s.close()
    raise OSError("aucune adresse")


def nom_tls(b: bytes):
    """Le nom (SNI) écrit dans un premier message TLS. None : il en manque encore ; "" : ce n'en est pas un, ou sans nom."""
    if b[:1] not in (b"", b"\x16"):
        return ""
    if len(b) < 5:
        return None
    longueur = int.from_bytes(b[3:5], "big")
    if longueur > BONJOUR_MAX - 5:
        return ""
    if len(b) < 5 + longueur:
        return None
    m = b[5:5 + longueur]
    try:
        if m[0] != 1 or int.from_bytes(m[1:4], "big") != len(m) - 4:
            return ""
        i = 4 + 2 + 32
        i += 1 + m[i]                                       # la session
        i += 2 + int.from_bytes(m[i:i + 2], "big")          # les chiffrements
        i += 1 + m[i]                                       # les compressions
        fin = i + 2 + int.from_bytes(m[i:i + 2], "big")
        i += 2
        if fin != len(m):
            return ""
        noms = []
        while i + 4 <= fin:
            sorte, n = int.from_bytes(m[i:i + 2], "big"), int.from_bytes(m[i + 2:i + 4], "big")
            corps = m[i + 4:i + 4 + n]
            if sorte == 0:
                if len(corps) < 5 or corps[2] != 0 or int.from_bytes(corps[3:5], "big") != len(corps) - 5 or int.from_bytes(corps[:2], "big") != len(corps) - 2:
                    return ""
                noms.append(corps[5:].decode("ascii"))
            i += 4 + n
        return noms[0] if len(noms) == 1 and i == fin else ""
    except (IndexError, UnicodeDecodeError):
        return ""


class Porte(Prise):
    """`permis()` : vrai si la fenêtre peut sortir (écran ouvert, PC administrateur). `verrouille()` : relu tant qu'un
    tunnel est ouvert. `retire()` : vrai si Igor a retiré son droit à ce PC (pas seulement si le site ne répond pas)."""

    def __init__(self, chemin: str, permis, verrouille, retire=lambda: False, log=None, relier=relier, horloge=time.monotonic):
        super().__init__(chemin, None, log=log)
        self._places = threading.BoundedSemaphore(TUNNELS_MAX)
        self._permis, self._verrouille, self._retire, self._relier, self._horloge = permis, verrouille, retire, relier, horloge
        self._tunnels = set()
        self._verrou = threading.Lock()
        self._veilleurs = set()

    @staticmethod
    def _repondre(c: socket.socket, objet) -> bool:
        """Un refus (ou « occupé ») : une réponse HTTP vide ; la raison n'est pas dite à la page."""
        try:
            c.sendall(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            return True
        except OSError:
            return False

    def _lire(self, c, voulu, maxi: int, delai: float):
        """Lit jusqu'à ce que `voulu(octets)` ne soit plus None ; `delai` vaut pour le tout. Rend (octets, ce qu'il a dit)."""
        fin, recu = self._horloge() + delai, b""
        while (dit := voulu(recu)) is None:
            reste = fin - self._horloge()
            if reste <= 0 or len(recu) > maxi:
                raise OSError("trop long")
            c.settimeout(reste)
            morceau = c.recv(ENTETE_MAX)
            if not morceau:
                raise OSError("fermée")
            recu += morceau
        c.settimeout(DELAI_DEMANDE_S)
        return recu, dit

    def _servir(self, c: socket.socket) -> None:
        dehors = None
        try:
            if not self._meme_utilisateur(c):
                return
            demande = self._lire(c, lambda b: True if b"\r\n\r\n" in b else None, ENTETE_MAX, DELAI_DEMANDE_S)[0]
            lu = DEMANDE.match(demande)
            if not lu or not demande.endswith(b"\r\n\r\n") or self._permis() is not True:
                self._repondre(c, None)
                return
            hote = lu.group(1).decode()
            c.sendall(b"HTTP/1.1 200 Connection established\r\n\r\n")
            bonjour, nom = self._lire(c, nom_tls, 2 * BONJOUR_MAX, DELAI_BONJOUR_S)
            if nom is None or nom.lower() != hote:
                return                              # rien n'est encore ouvert vers le dehors
            dehors = self._relier(hote)
            for s in (c, dehors):
                s.settimeout(DELAI_ENVOI_S)
            if self._tenir(c, dehors):
                dehors.sendall(bonjour)
                self._passer(c, dehors)
        except Exception:  # noqa: BLE001 - une connexion ratée ne dit rien, et ne tue pas la porte
            pass
        finally:
            with self._verrou:
                self._tunnels.discard((c, dehors))
            for s in (c, dehors):
                if s is not None:
                    try:
                        s.close()
                    except OSError:
                        pass
            self._places.release()

    def _tenir(self, c, dehors) -> bool:
        """Le tunnel est compté, puis l'écran relu UNE fois de plus : un verrouillage survenu entre-temps le ferme."""
        with self._verrou:
            if self._ferme:
                return False
            self._tunnels.add((c, dehors))
            for quoi, toutes, defaut in ((self._verrouille, VEILLE_S, True), (self._retire, DROIT_S, False)):
                if quoi not in self._veilleurs:
                    self._veilleurs.add(quoi)
                    threading.Thread(target=self._veiller, args=(quoi, toutes, defaut), daemon=True, name="igor-porte").start()
        return self._verrouille() is False

    def _veiller(self, quoi, toutes: float, defaut: bool) -> None:
        """Un fil par question, tant qu'un tunnel est ouvert. Illisible : `defaut` (l'écran est tenu pour verrouillé)."""
        while True:
            time.sleep(toutes)
            try:
                ferme = quoi() is not False
            except Exception:  # noqa: BLE001
                ferme = defaut
            if ferme:
                self.couper()
            with self._verrou:
                if not self._tunnels or self._ferme:
                    self._veilleurs.discard(quoi)
                    return

    def couper(self) -> None:
        with self._verrou:
            ouverts = [s for paire in self._tunnels for s in paire]
        for s in ouverts:
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

    def _passer(self, c, dehors) -> None:
        autre = {c: dehors, dehors: c}
        ouverts = {c, dehors}
        while ouverts:
            prets, _, _ = select.select(list(ouverts), [], [], SANS_ACTIVITE_S)
            if not prets:
                return
            for s in prets:
                morceau = s.recv(65536)
                if morceau:
                    autre[s].sendall(morceau)
                    continue
                ouverts.discard(s)
                autre[s].shutdown(socket.SHUT_WR)

    def fermer(self) -> None:
        super().fermer()
        self.couper()
