"""Le nettoyage de tout texte venu du réseau avant qu'il n'atteigne le terminal, la prise ou une notification.

Un site compromis (ou une page lue par Igor) peut glisser dans une réponse des séquences d'échappement (effacer
l'écran, écrire dans le presse-papiers par OSC 52, changer le titre du terminal) ou des marques de direction qui
font lire un texte à l'envers. On retire : tous les caractères de contrôle (C0 et C1, retour chariot compris), sauf
le saut de ligne et la tabulation ; les marques de direction (bidi) ; les séparateurs de ligne et de paragraphe
d'Unicode. Sans l'octet d'échappement, ce qui reste d'une séquence n'est plus que du texte.
"""
import unicodedata

BIDI = frozenset("\u061c\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069")
SEPARATEURS = frozenset("\u2028\u2029")


def texte_net(valeur, maxi: int | None = None) -> str:
    """Du texte seul. Autre chose qu'un texte : la chaîne vide."""
    if not isinstance(valeur, str):
        return ""
    net = "".join(c for c in valeur if c in "\n\t" or not (unicodedata.category(c) == "Cc" or c in BIDI or c in SEPARATEURS))
    return net if maxi is None else net[:maxi]
