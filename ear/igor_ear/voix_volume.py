"""Le volume de la voix d'Igor seule (0.94.1, la barre « Igor » du mur) : un petit fichier écrit par l'API du son,
relu par chaque phrase. Sans dépendance : l'API du son et la voix directe l'importent toutes les deux."""
from __future__ import annotations

import os

# 0.94.1 : le volume de la voix d'Igor seule (la barre « Igor » du mur), gardé dans un petit fichier que l'API du
# son écrit et que chaque phrase relit. Absent ou illisible : 100 (la voix telle qu'avant).
VOLUME_IGOR = os.path.expanduser("~/.config/igor-ear/volume-igor")


def lire_volume_igor(chemin: str = VOLUME_IGOR) -> int:
    try:
        with open(chemin, encoding="ascii") as f:
            n = int(f.read().strip())
    except (OSError, ValueError):
        return 100
    return max(0, min(100, n))


def ecrire_volume_igor(n: int, chemin: str = VOLUME_IGOR) -> None:
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    tmp = chemin + ".tmp"
    with open(tmp, "w", encoding="ascii") as f:
        f.write(str(max(0, min(100, int(n)))))
    os.replace(tmp, chemin)


def avec_volume(command: list[str], volume: int) -> list[str]:
    """ffplay seulement (`-volume` 0..100) ; un autre lecteur réglé à la main reste tel quel."""
    if volume >= 100 or not command or os.path.basename(command[0]) != "ffplay" or "-volume" in command:
        return command
    return [command[0], "-volume", str(volume), *command[1:]]
