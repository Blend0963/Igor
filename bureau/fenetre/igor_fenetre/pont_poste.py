"""Le lien de la fenêtre « Homelab » avec igor-poste, le service des terminaux (sans Qt : tout ici s'essaie seul).

La page demande, par une liste FERMÉE de commandes, chacune avec ses seuls arguments (`FORMES`). igor-poste vérifie
tout de nouveau (les noms, les chemins, l'invite). Deux commandes ne sont QU'à l'hôte et n'ont pas de forme ici :
  - `suivre` : l'état des terminaux, rendu à la page à chaque changement (`Suivi`) ;
  - `attacher` : le vrai terminal, branché par son descripteur (`Attache`). La page ne peut ni l'avoir, ni le remplacer.

LES GESTES : ce qui change quelque chose, ou change où tombe ce que vous tapez, demande un vrai clic ou une vraie touche
de moins de `GESTES[commande]` secondes, vu par Qt et non dit par la page. Un clic peut entraîner une suite (enregistrer une
machine, puis poser sa clé ; ouvrir une machine, attendre son invite, y écrire) : de là les délais plus longs. Un même geste ne pose que `PAR_GESTE` lignes (ou empreintes). Ce que cela
vaut : une page prise n'agit pas seule quand personne n'est là. Ce que cela NE vaut PAS : elle peut profiter d'un clic donné
pour autre chose, et mentir sur ce qu'il fait ; il lui reste une ou deux lignes, posées à l'invite sans être envoyées.

ENTRÉE : la touche qui envoie est la vôtre, tapée dans le terminal. L'hôte (terminal_natif.py) la retient `ENTREE_S` après que
la page a écrit une ligne ou pris le clavier pour le terminal, sauf si vous y cliquez ; et le terminal n'a ni place ni clavier
sous `LARGEUR_MIN` x `HAUTEUR_MIN`. Une ligne ne part donc pas d'une touche déjà en route, et elle est à l'écran avant. La vraie
limite : qui tape Entrée sans relire envoie ce que la page a écrit.

Et qui prendrait TOUT ce programme (pas seulement la page) taperait dans vos terminaux : rien ici ne
l'empêcherait. C'est pourquoi cette fenêtre est à part, sans réseau, et n'affiche que des données échappées.
"""
import json
import os
import re
import socket
import threading

DEMANDE_MAX = 16 * 1024 - 64
REPONSE_MAX = 4 * 1024 * 1024
RETENTE_S = 2
DELAI_S = 40
ESSAI_S = 45                    # 20 s au plus côté igor-poste ; le reste est une marge
MUET_S = 120                    # un transfert parle à chaque morceau, le choix d'un fichier toutes les 20 s
SUIVI_MUET_S = 30               # igor-poste redit l'état toutes les 10 s
LARGEUR_MIN, HAUTEUR_MIN = 400, 120      # en dessous, on ne lit pas ce qu'on enverrait
ENTREE_S = 0.7
RETROUVE_S = 5.0        # l'hôte lit la session toutes les 2 secondes
PAR_GESTE = 2
COMPTEES = ("ecrire", "supprimer", "cle_accepter")
A_L_INVITE = ("ecrire", "supprimer", "editer", "cle_installer")      # posent une ligne qu'Entrée enverrait
ABSENT = '{"ok":false,"erreur":"poste_absent"}'
REFUS = '{"ok":false,"erreur":"requete_invalide"}'
SANS_GESTE = '{"ok":false,"erreur":"geste"}'
ANNULE = '{"ok":false,"erreur":"annule"}'

_NOM = lambda v: isinstance(v, str) and re.fullmatch(r"[a-z0-9][a-z0-9-]{0,39}", v) is not None      # noqa: E731
_NON = lambda v: v is None or _NOM(v)                                                                # noqa: E731
_B = lambda v: isinstance(v, bool)                                                                   # noqa: E731
_CHEMIN = lambda v: isinstance(v, str) and 0 < len(v) <= 4096 and "\0" not in v                      # noqa: E731
_TEXTE = lambda v: isinstance(v, str) and 0 < len(v) <= 4096                                         # noqa: E731
_PORT = lambda v: type(v) is int and 1 <= v <= 65535                                                 # noqa: E731
_EMPREINTE = lambda v: isinstance(v, str) and re.fullmatch(r"SHA256:[A-Za-z0-9+/=]{20,60}", v) is not None   # noqa: E731
CHAMPS_MACHINE = {"nom", "titre", "adresse", "utilisateur", "port", "genre", "cle", "web", "igor"}


def _machine(v) -> bool:
    """Un formulaire : ses seuls champs, simples et courts. Les vraies règles sont celles d'igor-poste."""
    if not isinstance(v, dict) or not set(v) <= CHAMPS_MACHINE:
        return False
    web = v.get("web")
    if web is not None and not (isinstance(web, dict) and set(web) <= {"port", "https"} and _PORT(web.get("port")) and isinstance(web.get("https", True), bool)):
        return False
    return all(x is None or type(x) is int or (isinstance(x, str) and len(x) <= 256) for c, x in v.items() if c != "web")


# commande -> (arguments exigés, arguments permis)
_CIBLE = ({"nom": _NOM}, {})
_FICHIER = ({"nom": _NOM, "chemin": _CHEMIN}, {})
FORMES = {
    "ouvrir": _CIBLE, "reconnecter": _CIBLE, "fermer": ({"nom": _NOM}, {"confirme": _B}), "diviser": ({"nom": _NON}, {}), "ensemble": ({"actif": _B}, {}),
    "ecrire": ({"nom": _NOM, "texte": _TEXTE}, {"confirme": _B}), "cd": _FICHIER, "editer": _FICHIER, "supprimer": ({"nom": _NOM, "chemin": _CHEMIN}, {"confirme": _B}),
    "fichiers": ({"nom": _NOM}, {"chemin": _CHEMIN}), "apercu": _FICHIER, "recevoir": _FICHIER, "envoyer": _FICHIER, "sortie": _CIBLE,
    "cle": _CIBLE, "cle_accepter": ({"empreinte": _EMPREINTE}, {"nom": _NOM, "machine": _machine}), "cle_installer": _CIBLE, "cles_ici": ({}, {}),
    "machine_ecrire": ({"machine": _machine}, {"ancien": _NOM}), "machine_retirer": _CIBLE,
    "essayer": ({}, {"nom": _NOM, "machine": _machine}), "web": ({"nom": _NOM}, {"port": _PORT}),
}
UN_SEUL = ("essayer", "cle_accepter")           # `nom` ou `machine`, l'un des deux
EN_FLUX = ("essayer", "recevoir", "envoyer")
# Les secondes que vaut un geste. Absente d'ici : la commande ne fait que lire une machine de la liste.
GESTES = {"ouvrir": 60, "reconnecter": 10, "fermer": 10, "diviser": 10, "ensemble": 10, "ecrire": 180, "supprimer": 180, "cd": 10, "editer": 10, "apercu": 10, "recevoir": 10,
          "envoyer": 10, "sortie": 10, "cle_accepter": 10, "cle_installer": 60, "machine_ecrire": 60, "machine_retirer": 10, "web": 10}
# Essayer une adresse ÉCRITE PAR LA PAGE fait partir une question de nom (DNS) hors de l'ordinateur : une page prise pourrait y
# glisser ce qu'elle sait. Il faut donc un geste ; essayer une machine de la liste n'en demande pas.
GESTE_MACHINE_S = 60


def demande_propre(texte) -> dict | None:
    """La demande de la page, relue. Sinon None."""
    if not isinstance(texte, str) or len(texte.encode("utf-8", "replace")) > DEMANDE_MAX:
        return None
    try:
        d = json.loads(texte)
    except (ValueError, RecursionError):
        return None
    commande = d.pop("commande", None) if isinstance(d, dict) else None
    if not isinstance(commande, str) or commande not in FORMES:
        return None
    exiges, permis = FORMES[commande]
    if not set(exiges) <= set(d) <= set(exiges) | set(permis) or not all({**exiges, **permis}[c](v) for c, v in d.items()):
        return None
    if commande in UN_SEUL and ("nom" in d) == ("machine" in d):
        return None
    return {"commande": commande, **d}


def geste_exige(demande: dict) -> int | None:
    """Les secondes d'âge au plus du geste que demande cette commande, ou None."""
    return GESTE_MACHINE_S if demande["commande"] == "essayer" and "machine" in demande else GESTES.get(demande["commande"])


def cadre_terminal(texte):
    """Où la page veut le terminal : `(x, y, l, h)`, des entiers dans leurs bornes ; None : caché (et toute mauvaise forme)."""
    try:
        d = json.loads(texte) if isinstance(texte, str) and len(texte) <= 200 else None
    except (ValueError, RecursionError):
        return None
    if not isinstance(d, dict) or set(d) != {"x", "y", "l", "h"}:
        return None
    if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not -8000 <= v <= 8000 for v in d.values()):
        return None
    x, y, l, h = (round(d[c]) for c in "xylh")
    return (x, y, l, h) if l >= LARGEUR_MIN and h >= HAUTEUR_MIN else None


def sens_propre(texte) -> int | None:
    try:
        d = json.loads(texte) if isinstance(texte, str) and len(texte) <= 40 else None
    except (ValueError, RecursionError):
        return None
    sens = d.get("sens") if isinstance(d, dict) and set(d) == {"sens"} else None
    return sens if type(sens) is int and sens in (-1, 0, 1) else None


class Ligne:
    """Une connexion : une demande (et son descripteur), puis les lignes de la réponse. `raccrocher` d'un autre fil la réveille."""

    def __init__(self, prise: str, delai: float | None = None):
        self._s, self._reste, self.raccroche = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM), b"", False
        self._s.settimeout(delai)
        try:
            self._s.connect(prise)
        except OSError:
            self._s.close()
            raise

    def dire(self, objet: dict, fd: int | None = None) -> None:
        brut = (json.dumps(objet, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8", "replace")
        try:
            self._envoyer(brut, fd)
        except (BrokenPipeError, ConnectionResetError):
            pass                                # refusés avant d'être lus : la raison est peut-être déjà là, `lignes` la rend

    def _envoyer(self, brut: bytes, fd) -> None:
        if fd is not None:                      # le descripteur voyage avec le premier octet
            socket.send_fds(self._s, [brut[:1]], [fd])
            brut = brut[1:]
        self._s.sendall(brut)

    def lignes(self):
        """Chaque objet reçu, jusqu'à ce que l'autre bout ferme. `OSError` : coupé, muet, ou réponse démesurée."""
        while True:
            while b"\n" not in self._reste:
                bloc = self._s.recv(65536)
                if not bloc:
                    return
                self._reste += bloc
                if len(self._reste) > REPONSE_MAX:
                    raise OSError("réponse trop longue")
            ligne, _, self._reste = self._reste.partition(b"\n")
            try:
                objet = json.loads(ligne)
            except (ValueError, RecursionError):
                raise OSError("réponse illisible") from None
            if isinstance(objet, dict):
                yield objet

    def raccrocher(self) -> None:
        self.raccroche = True
        try:
            self._s.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass

    def fermer(self) -> None:
        self._s.close()


def absence(prise: str) -> str:
    """Pourquoi la prise ne répond pas : le terminal n'est pas activé (aucun dossier), ou son service est arrêté."""
    return "arrete" if os.path.isdir(os.path.dirname(prise)) else "desactive"


class PontPoste:
    def __init__(self, prise: str, age_geste=lambda: None, numero_geste=lambda: 0, retenir_entree=lambda secondes: None):
        """`age_geste()` : les secondes depuis le dernier vrai clic ou la dernière vraie touche dans la page, ou None ;
        `numero_geste()` : lequel. `retenir_entree(s)` : qu'Entrée n'envoie rien pendant ces secondes."""
        self._prise, self._age, self._numero, self._retenir = prise, age_geste, numero_geste, retenir_entree
        self._geste, self._servi = None, 0
        self._verrou, self._ouvertes = threading.Lock(), {}

    def demander(self, n: int, texte, flux=None) -> str:
        """La dernière ligne de la réponse. `flux(texte)` reçoit celles d'avant (un essai, un transfert)."""
        demande = demande_propre(texte)
        if demande is None:
            return REFUS
        exige = geste_exige(demande)
        if exige is not None:
            age = self._age()
            if age is None or not 0 <= age <= exige:
                return SANS_GESTE
        commande = demande["commande"]
        if commande in COMPTEES and not self._compter():
            return SANS_GESTE
        if commande not in A_L_INVITE:
            return self._relayer(n, demande, flux)
        self._retenir(DELAI_S)
        try:
            return self._relayer(n, demande, flux)
        finally:
            self._retenir(ENTREE_S)

    def _compter(self) -> bool:
        with self._verrou:
            n = self._numero()
            self._geste, self._servi = n, self._servi + 1 if n == self._geste else 1
            return self._servi <= PAR_GESTE

    def _relayer(self, n: int, demande: dict, flux) -> str:
        commande = demande["commande"]
        try:
            ligne = Ligne(self._prise, MUET_S if commande in ("recevoir", "envoyer") else ESSAI_S if commande in ("essayer", "cle", "cle_accepter") else DELAI_S)
        except OSError:
            return ABSENT
        with self._verrou:
            if n in self._ouvertes:
                ligne.fermer()
                return REFUS
            self._ouvertes[n] = ligne
        try:
            ligne.dire(demande)
            for objet in ligne.lignes():
                if "ok" in objet:
                    return ANNULE if ligne.raccroche else json.dumps(objet, ensure_ascii=False, separators=(",", ":"))
                if flux is not None and commande in EN_FLUX:
                    flux(json.dumps(objet, ensure_ascii=False, separators=(",", ":")))
            return ANNULE if ligne.raccroche else ABSENT
        except OSError:
            return ANNULE if ligne.raccroche else ABSENT
        finally:
            with self._verrou:
                self._ouvertes.pop(n, None)
            ligne.fermer()

    def arreter(self, n=None) -> None:
        """Raccroche la demande `n` (toutes, sans `n` : la page s'en va, ou l'écran se verrouille)."""
        with self._verrou:
            for m, ligne in self._ouvertes.items():
                if n is None or m == n:
                    ligne.raccrocher()


def terminal_a_retrouver(en_place: bool, retire_a: float | None, maintenant: float) -> bool:
    """L'écran se verrouille : au retour, faut-il rouvrir sur le terminal ? Oui s'il était montré, ou l'était à l'instant : une
    page dont une demande reçoit « verrouillé » le retire AVANT que l'hôte ne lise la session."""
    return en_place or (retire_a is not None and 0 <= maintenant - retire_a <= RETROUVE_S)


class _Tenue:
    """Une connexion qui dure, refaite toutes les 2 secondes tant qu'on ne l'arrête pas. `_tenir(ligne)` la lit."""
    DEMANDE = ""

    def _delai(self) -> float | None:
        """Au bout de combien de silence l'autre bout est tenu pour bloqué. None : jamais."""
        return None

    def __init__(self, prise: str):
        self._prise, self._verrou, self._ligne, self._fin, self._essai = prise, threading.Lock(), None, None, None

    def _joindre(self, ligne) -> None:
        ligne.dire({"commande": self.DEMANDE})

    def _tenir(self, ligne) -> None:
        raise NotImplementedError

    def _absent(self, pourquoi: str) -> None:
        pass

    def lancer(self) -> None:
        with self._verrou:
            if self._fin is not None:
                return
            self._fin, self._essai = threading.Event(), threading.Event()
            threading.Thread(target=self._boucle, args=(self._fin, self._essai), daemon=True).start()

    def arreter(self) -> None:
        with self._verrou:
            fin, self._fin, ligne = self._fin, None, self._ligne
            if fin is not None:
                fin.set()
                self._essai.set()
            if ligne is not None:
                ligne.raccrocher()

    def retenter(self) -> None:
        """Tout de suite, sans attendre les 2 secondes."""
        with self._verrou:
            if self._essai is not None:
                self._essai.set()

    def _boucle(self, fin, essai) -> None:
        while not fin.is_set():
            ligne = None
            try:
                ligne = Ligne(self._prise, self._delai())
                with self._verrou:
                    if fin.is_set():
                        return
                    self._ligne = ligne
                self._joindre(ligne)
                pourquoi = self._tenir(ligne) or "arrete"
            except OSError:
                pourquoi = absence(self._prise)
            finally:
                if ligne is not None:
                    with self._verrou:
                        if self._ligne is ligne:
                            self._ligne = None
                    ligne.fermer()
            if fin.is_set():
                return
            self._absent(pourquoi)
            essai.wait(RETENTE_S)
            essai.clear()


class Suivi(_Tenue):
    """L'état des terminaux, ou pourquoi il manque : `dire(json)` à chaque changement, le même jamais deux fois de suite."""
    DEMANDE = "suivre"

    def __init__(self, prise: str, dire):
        super().__init__(prise)
        self._dire, self.dernier, self._etat = dire, None, None

    def _delai(self) -> float:
        return SUIVI_MUET_S

    def ouvert(self) -> bool | None:
        """L'écran n'est pas verrouillé, d'après igor-poste ; None : il ne le dit pas."""
        v = (self._etat or {}).get("verrouille")
        return not v if isinstance(v, bool) else None

    def collage_sur(self) -> bool:
        """Le programme en vue reçoit-il un collage comme un bloc (« collage encadré »), sans en lancer les lignes ?"""
        e = self._etat or {}
        vises = {e.get("actif")} | ({e.get("deux")} if e.get("ensemble") is True else set())
        surs = {o.get("nom") for o in e.get("onglets") or [] if isinstance(o, dict) and o.get("collageEncadre") is True}
        return vises <= surs

    def arreter(self) -> None:
        super().arreter()
        self.dernier = self._etat = None

    def _poser(self, objet: dict) -> None:
        self._etat = objet.get("etat")
        texte = json.dumps(objet, ensure_ascii=False, separators=(",", ":"))
        if texte != self.dernier:
            self.dernier = texte
            self._dire(texte)

    def _tenir(self, ligne):
        for objet in ligne.lignes():
            if isinstance(objet.get("etat"), dict):
                self._poser({"etat": objet["etat"]})
            elif objet.get("ok") is False:
                return "refuse" if objet.get("erreur") == "refuse" else "arrete"
        return None

    def _absent(self, pourquoi: str) -> None:
        self._poser({"absent": pourquoi})


class Attache(_Tenue):
    """Le vrai terminal, tenu branché : son bout « programme » (`fd`) part à igor-poste, qui y met tmux. Si tmux ou igor-poste
    s'arrête, on recommence. `branche(bool)` dit quand il y a quelqu'un au bout."""
    DEMANDE = "attacher"

    def __init__(self, prise: str, fd: int, branche=lambda oui: None):
        super().__init__(prise)
        self._fd, self._branche = fd, branche

    def _joindre(self, ligne) -> None:
        ligne.dire({"commande": self.DEMANDE}, self._fd)

    def _tenir(self, ligne):
        try:
            for objet in ligne.lignes():
                if objet.get("attache") is True:
                    self._branche(True)
                elif "ok" in objet:
                    return None
        finally:
            self._branche(False)
        return None
