"""Le poste : le terminal, les fichiers et les moniteurs des machines de la maison, sur ce portable.

Un service de session À PART de celui d'Igor (igor_bureau), sans aucun lien réseau avec le site : il ne connaît ni son
adresse, ni sa clé. Il tient un vrai `tmux` et de vraies connexions `ssh`, et ne parle qu'à la fenêtre Homelab, par une
prise Unix (prise.py). Le service d'Igor, lui, n'a ni clé SSH, ni accès à cette prise (nixos/service.nix la lui cache) :
Igor propose des commandes, il n'a aucun chemin vers une machine.

Bibliothèque standard seulement. Aucun interpréteur de commandes sur ce portable : partout des listes d'arguments.
"""
