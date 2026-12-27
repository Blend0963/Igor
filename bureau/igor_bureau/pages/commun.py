"""Le socle des pages d'Igor en fenêtre (`igor-fenetre pages`) : ce que toutes les commandes de page partagent.

Règles, pour chaque commande : ses arguments ont une forme FERMÉE (un argument inconnu est un refus), un identifiant a
une forme stricte (il entre dans une adresse), un texte est borné et nettoyé ; elle appelle UNE route fixe du site ;
sa réponse est réduite à ses champs connus, textes nettoyés (texte.py), comptes bornés. Rien n'est gardé : ni dernière
vue, ni cache, ni fichier, ni ligne de journal. Aucune commande ne prend une adresse, un chemin ni un nom de route.
"""
import math
import re

from ..maison import une_ligne
from ..texte import texte_net

ID = re.compile(r"\A[A-Za-z0-9_-]{1,80}\Z")        # la forme du site pour un identifiant pris dans une adresse
JOUR = re.compile(r"\A\d{4}-\d{2}-\d{2}\Z")
MOMENT = re.compile(r"\A\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?\Z")
MOIS = re.compile(r"\A\d{4}-(0[1-9]|1[0-2])\Z")
ENTETE = ("commande", "page")                       # ce que la prise porte en plus des arguments


class Refus(Exception):
    """Une erreur déjà traduite en code court pour la prise (jamais le texte d'une erreur du site)."""

    def __init__(self, code: str, statut: int = 0, corps=None):
        super().__init__(code)
        self.code = code
        self.statut = statut
        self.corps = corps if isinstance(corps, dict) else {}


def arguments(requete: dict, **formes) -> dict:
    """Les arguments d'une commande : seulement ceux de `formes` (nom -> fonction qui rend la valeur propre ou lève
    `ValueError`). Un argument en plus, ou de mauvaise forme : `ValueError` (la prise répond « requete_invalide »)."""
    propres = {}
    for cle, valeur in requete.items():
        if cle in ENTETE:
            continue
        if cle not in formes:
            raise ValueError("argument inconnu")
        propres[cle] = formes[cle](valeur)
    return propres


def ident(v) -> str:
    if not isinstance(v, str) or ID.match(v) is None:
        raise ValueError("identifiant")
    return v


def texte(maxi: int, mini: int = 1, lignes: bool = False):
    """Un texte de `mini` à `maxi` caractères ; sur une ligne sauf `lignes`. Nettoyé avant de partir."""
    def forme(v) -> str:
        if not isinstance(v, str) or len(v) > maxi:
            raise ValueError("texte")
        net = texte_net(v).strip() if lignes else une_ligne(v, maxi)
        if len(net) < mini:
            raise ValueError("texte")
        return net
    return forme


def octets(maxi: int):
    """Un texte de plusieurs lignes, borné en OCTETS (le corps d'une note)."""
    def forme(v) -> str:
        if not isinstance(v, str) or len(v.encode("utf-8", "replace")) > maxi:
            raise ValueError("texte")
        return texte_net(v)
    return forme


def booleen(v) -> bool:
    if not isinstance(v, bool):
        raise ValueError("booléen")
    return v


def entier(mini: int, maxi: int):
    def forme(v) -> int:
        if isinstance(v, bool) or not isinstance(v, int) or not mini <= v <= maxi:
            raise ValueError("entier")
        return v
    return forme


def parmi(*valeurs):
    def forme(v):
        if not isinstance(v, str) or v not in valeurs:
            raise ValueError("hors liste")
        return v
    return forme


def motif(expression):
    def forme(v) -> str:
        if not isinstance(v, str) or expression.match(v) is None:
            raise ValueError("forme")
        return v
    return forme


def nul_ou(forme):
    return lambda v: None if v is None else forme(v)


def liste(forme, maxi: int, mini: int = 0):
    def f(v) -> list:
        if not isinstance(v, list) or not mini <= len(v) <= maxi:
            raise ValueError("liste")
        return [forme(x) for x in v]
    return f


# --- ce qui revient du site : réduit, jamais cru sur parole -------------------------------------------------

def nombre(v, mini: float = -1e15, maxi: float = 1e15):
    """Un nombre fini dans les bornes, ou None."""
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and mini <= v <= maxi else None


def naturel(v, maxi: int = 10 ** 9) -> int:
    n = nombre(v, 0, maxi)
    return int(n) if n is not None else 0


def moment(v):
    """Un instant en millisecondes, ou None."""
    n = nombre(v, 0, 1e14)
    return int(n) if n is not None else None


def ligne(v, maxi: int) -> str:
    return une_ligne(v, maxi)


def bloc(v, maxi: int) -> str:
    return texte_net(v, maxi)


def id_ou_rien(v):
    return v if isinstance(v, str) and ID.match(v) is not None else None


def dans(v, valeurs, defaut=None):
    return v if isinstance(v, str) and v in valeurs else defaut


def elements(v, reduire, maxi: int) -> list:
    """Une liste du site : chaque élément réduit par `reduire` (None : jeté), `maxi` éléments au plus."""
    propres = []
    if isinstance(v, list):
        for x in v[:4 * maxi]:
            x = reduire(x)
            if x is not None:
                propres.append(x)
                if len(propres) >= maxi:
                    break
    return propres


def objet(v) -> dict:
    return v if isinstance(v, dict) else {}
