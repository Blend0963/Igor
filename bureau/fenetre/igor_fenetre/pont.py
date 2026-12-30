"""Le pont entre la page embarquée et la prise locale du service d'Igor. Sans Qt : tout ici s'essaie seul.

La page n'est pas crue sur parole (une faille du moteur web pourrait la prendre) : le pont ne relaie qu'une LISTE
FERMÉE de commandes, celles de la fenêtre « Maison », et pour chacune une liste fermée d'arguments de forme simple.
Ni `parler`, ni les fils, ni la voix, ni le téléphone, ni l'état du bureau ne passent par ici. Une demande fait 16 Kio
au plus (la borne de la prise). La réponse du service est relayée sans y toucher : c'est lui qui borne et nettoie.

Le pont ne décide rien, ne garde rien, n'écrit rien : ni fichier, ni journal. Le code de l'alarme le traverse et
n'y reste pas.
"""
import json
import re
import socket

DEMANDE_MAX = 16 * 1024
REPONSE_MAX = 2 * 1024 * 1024       # un plan (256 Kio au plus) ou une vue (30 pièces) tiennent largement
DELAI_QUESTION_S = 110               # le service y pose sa question : une minute au plus
A_CONFIRMER = ("maison_serrure",)
DELAI_S = 40                        # le service attend le site 20 s au plus, et le relit une fois si l'horloge est fausse

_TEXTE = lambda v: isinstance(v, str) and len(v) <= 256           # noqa: E731
_NOMBRE = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)   # noqa: E731
_OUI_NON = lambda v: isinstance(v, bool)     # noqa: E731
_MOT = lambda v: isinstance(v, str) and re.fullmatch(r"[a-z]{3,12}", v) is not None      # noqa: E731
_ADRESSE = lambda v: isinstance(v, str) and len(v) <= 320         # noqa: E731
_OBJET = lambda v: isinstance(v, dict)       # noqa: E731
_LISTE = lambda v: isinstance(v, list)       # noqa: E731

# commande -> {argument: forme}. Rien d'autre ne passe ; la validation fine (bornes, identifiants) est celle du service.
COMMANDES = {
    "maison_vue": {},
    "maison_plan": {},
    "maison_action": {"id": _TEXTE, "action": lambda v: v in ("basculer", "regler"), "quoi": lambda v: v in ("niveau", "blanc", "couleur"),
                      "valeur": _NOMBRE, "confirme": _TEXTE},
    "maison_ambiance": {"id": _TEXTE, "confirme": _TEXTE},
    "maison_eteindre": {},
    "maison_alarme": {"action": lambda v: v in ("armer", "desarmer"), "mode": _TEXTE, "confirme": _TEXTE,
                      "code": lambda v: isinstance(v, str) and 4 <= len(v) <= 12 and v.isascii() and v.isdigit()},
    "maison_serrure": {"id": _TEXTE, "action": lambda v: v in ("verrouiller", "deverrouiller")},
    "maison_appareils": {},
    "ouvrir_page": {"vers": lambda v: isinstance(v, str) and re.fullmatch(r"[a-z]{3,12}", v) is not None, "garder": lambda v: isinstance(v, bool)},
    # Les onglets « Sécurité » et « Son ».
    "maison_securite": {},
    "maison_camera": {},
    "maison_camera_regler": {"position": _TEXTE, "masquee": _OUI_NON, "confirme": _TEXTE},
    "maison_photo": {},
    "maison_musique": {"lecteur": _TEXTE},
    "maison_musique_image": {"image": _TEXTE, "lecteur": _TEXTE, "v": _TEXTE},
    "maison_musique_liste": {"type": lambda v: v in ("playlist", "album", "radio"), "q": _TEXTE},
    "maison_musique_agir": {"geste": _MOT, "lecteur": _TEXTE, "avec": _TEXTE, "uri": _ADRESSE, "type": _MOT, "valeur": _NOMBRE},
    "maison_son": {},
    "maison_son_agir": {"geste": lambda v: v in ("volume", "muet", "bluetooth"), "cible": lambda v: v in ("tele", "igor"), "valeur": _NOMBRE, "muet": _OUI_NON,
                        "action": _MOT, "appareil": _TEXTE},
    "maison_placer": {"rev": _TEXTE, "emplacements": _OBJET, "meubles": _LISTE},
}

REFUS = '{"ok":false,"erreur":"requete_invalide"}'
ABSENT = '{"ok":false,"erreur":"service_absent"}'


def demande_propre(texte, commandes=None) -> dict | None:
    """La demande de la page, relue : un objet JSON, une commande de la liste (`COMMANDES`, ou celle de la fenêtre
    Explorer), ses seuls arguments. Sinon None."""
    if not isinstance(texte, str) or len(texte.encode("utf-8", "replace")) > DEMANDE_MAX - 64:
        return None
    try:
        d = json.loads(texte)
    except (ValueError, RecursionError):
        return None
    if not isinstance(d, dict):
        return None
    commande = d.get("commande")
    formes = (COMMANDES if commandes is None else commandes).get(commande) if isinstance(commande, str) else None
    if formes is None:
        return None
    propre = {"commande": commande}
    for cle, valeur in d.items():
        if cle == "commande":
            continue
        forme = formes.get(cle) if isinstance(cle, str) else None
        if forme is None or not forme(valeur):
            return None
        propre[cle] = valeur
    return propre


def piece_propre(valeur) -> int | None:
    """Le rang d'une pièce (1 à 9), ou None : jamais un nom."""
    return valeur if isinstance(valeur, int) and not isinstance(valeur, bool) and 1 <= valeur <= 9 else None


class Veille:
    """Ce que l'hôte tient de l'écran, lecture après lecture (toutes les 2 secondes). Le service dit « verrouillé » ou
    « actif » : c'est lui qui fait foi. Il se TAIT (arrêté, en redémarrage, bloqué) : après `MUET_MAX` silences de
    suite, l'écran est tenu pour verrouillé et la page est vidée, jusqu'à ce que le service réponde « actif »."""
    MUET_MAX = 3

    def __init__(self):
        self._silences = 0

    @property
    def muet(self) -> bool:
        """L'écran n'est tenu pour verrouillé que parce que le service se tait."""
        return self._silences >= self.MUET_MAX

    def lue(self, verrouillee) -> bool | None:
        """`verrouillee` : True, False, ou None (pas de réponse). Rend l'état à appliquer, ou None : ne rien changer."""
        if isinstance(verrouillee, bool):
            self._silences = 0
            return verrouillee
        self._silences += 1
        return True if self._silences >= self.MUET_MAX else None


class Pont:
    commandes = None        # la liste fermée d'une autre fenêtre (pont_explorer.py) ; None : celle de Maison

    def __init__(self, prise: str, connecter=None, delai: float = DELAI_S):
        self._prise = prise
        self._connecter = connecter or self._ouvrir
        self._delai = delai

    def _ouvrir(self):
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        s.settimeout(self._delai)
        s.connect(self._prise)
        return s

    def _echanger(self, ligne: bytes, delai: float | None = None) -> str:
        """Une ligne à la prise ; rend la DERNIÈRE ligne de la réponse (celle qui porte `ok`), telle quelle."""
        try:
            s = self._connecter()
            if delai:
                s.settimeout(delai)
        except OSError:
            return ABSENT
        try:
            s.sendall(ligne)
            recu = b""
            while len(recu) <= REPONSE_MAX:
                morceau = s.recv(65536)
                if not morceau:
                    break
                recu += morceau
        except OSError:
            return ABSENT
        finally:
            try:
                s.close()
            except OSError:
                pass
        lignes = [l for l in recu.split(b"\n") if l.strip()]
        if len(recu) > REPONSE_MAX or not lignes:
            return ABSENT
        try:
            derniere = lignes[-1].decode("utf-8")
            if not isinstance(json.loads(derniere), dict):
                return ABSENT
        except (ValueError, RecursionError):
            return ABSENT
        return derniere

    def demander(self, texte) -> str:
        """De la page vers le service : refusée ici si elle sort de la liste, sinon relayée ; la réponse revient telle quelle."""
        demande = demande_propre(texte, self.commandes)
        if demande is None:
            return REFUS
        demande.pop("garder", None)         # pour l'hôte seul (passage.py)
        ligne = (json.dumps(demande, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
        delai = DELAI_QUESTION_S if demande["commande"] in A_CONFIRMER else None
        del demande
        if len(ligne) > DEMANDE_MAX:
            return REFUS
        return self._echanger(ligne, delai)

    def session_verrouillee(self) -> bool | None:
        """Pour l'hôte seul (jamais offert à la page) : l'écran est-il verrouillé ou en veille ?
        Le service a répondu mais ne sait pas (session illisible) : tenu pour VERROUILLÉ, la page est vidée.
        None : le service n'a pas répondu du tout ; après trois silences de suite, l'hôte vide la page (`Veille`)."""
        try:
            r = json.loads(self._echanger(b'{"commande":"session"}\n'))
        except ValueError:
            return None
        if r.get("ok") is not True:
            return None
        return r.get("presence") != "actif"
