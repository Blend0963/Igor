"""`igor-poste service` : le service de session (nixos/poste.nix). Sa fenêtre est `igor-fenetre homelab`."""
import os
import signal
import sys
import threading

from .annuaire import Annuaire
from .poste import Poste
from .prise import Prise, dossier_prive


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
    fenetre = os.path.join(d, "fenetre")          # la cloison ne reçoit que ce dossier-là : la prise y est seule
    dossier_prive(fenetre)
    poste = Poste(annuaire, d)
    poste.demarrer()
    prise = Prise(os.path.join(fenetre, "prise"), poste.commander, os.environ.get("IGOR_POSTE_FENETRE"))
    prise.ouvrir()
    fin = threading.Event()
    for s in (signal.SIGTERM, signal.SIGINT):
        signal.signal(s, lambda *_: fin.set())
    fin.wait()
    prise.fermer()
    poste.arreter()
    return 0


def main() -> int:
    if sys.argv[1:] != ["service"]:
        print("igor-poste service", file=sys.stderr)
        return 2
    return service()


if __name__ == "__main__":
    sys.exit(main())
