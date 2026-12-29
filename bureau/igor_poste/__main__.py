"""`igor-poste service` : le service de session (nixos/poste.nix). `igor-poste terminal` : la fenêtre (foot), attachée à la
session tmux ; c'est la surcouche qui la demande, sans argument."""
import os
import signal
import sys
import threading

from .annuaire import Annuaire
from .poste import Poste
from .prise import Prise, dossier_prive
from .tmux import Tmux

APPLICATION = "igor-terminal"


def dossier() -> str:
    execution = os.environ.get("XDG_RUNTIME_DIR") or ""
    if not execution.startswith("/"):
        raise SystemExit("igor-poste : pas de session (XDG_RUNTIME_DIR)")
    return os.path.join(execution, "igor-poste")


def service() -> int:
    os.umask(0o077)
    annuaire = Annuaire(os.environ.get("IGOR_POSTE_MACHINES"), os.path.expanduser("~/.config/igor/poste/machines.json"))
    for e in annuaire.erreurs:
        print(f"igor-poste : la liste des machines ({e}) est illisible ; aucune de ses machines n'est proposée", file=sys.stderr)
    d = dossier()
    dossier_prive(d)
    dossier_prive(os.path.join(d, "ssh"))
    poste = Poste(annuaire, d)
    poste.demarrer()
    prise = Prise(os.path.join(d, "prise"), poste.commander, os.environ.get("IGOR_POSTE_SURCOUCHE"))
    prise.ouvrir()
    fin = threading.Event()
    for s in (signal.SIGTERM, signal.SIGINT):
        signal.signal(s, lambda *_: fin.set())
    fin.wait()
    prise.fermer()
    poste.arreter()
    return 0


def terminal() -> int:
    tmux = Tmux(dossier())
    if tmux.fenetres():
        return 0                                  # déjà ouverte : une seule fenêtre
    os.execvp("foot", ["foot", "--app-id=" + APPLICATION, "--title=Terminal", "--", *tmux.attacher()])


def main() -> int:
    ordres = {"service": service, "terminal": terminal}
    if len(sys.argv) != 2 or sys.argv[1] not in ordres:
        print("igor-poste service | terminal", file=sys.stderr)
        return 2
    return ordres[sys.argv[1]]()


if __name__ == "__main__":
    sys.exit(main())
