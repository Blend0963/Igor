"""`igor-fenetre maison [--piece N]` : ouvre la fenêtre « Maison » d'Igor, ou ramène celle qui est déjà ouverte."""
import os
import sys

from . import arguments


def sans_image_memoire() -> None:
    """Aucune image mémoire en cas de plantage (la vue, le plan, un reste du code de l'alarme n'iraient pas au disque)."""
    try:
        import resource
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    except (ImportError, OSError, ValueError):
        pass


def main(argv=None) -> int:
    sans_image_memoire()
    try:
        piece = arguments.lire(sys.argv[1:] if argv is None else argv)
        arguments.verifier_environnement(os.environ, os.getuid())
    except arguments.Refus as e:
        print(str(e), file=sys.stderr)
        return 2
    execution = os.environ.get("XDG_RUNTIME_DIR") or ""
    if not execution.startswith("/"):
        print("igor-fenetre : pas de dossier d'exécution (XDG_RUNTIME_DIR)", file=sys.stderr)
        return 2
    from . import hote      # Qt n'est chargé qu'ici, une fois les refus passés
    if hote.deja_ouverte(piece):
        return 0
    # Le dossier de la page : fixé à l'installation (magasin Nix) ; dans le dépôt, celui d'à côté. Jamais un argument.
    page = os.environ.get("IGOR_FENETRE_PAGE") or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "page")
    return hote.lancer(piece, page, os.path.join(execution, "igor", "fenetre", "prise"))


if __name__ == "__main__":
    sys.exit(main())
