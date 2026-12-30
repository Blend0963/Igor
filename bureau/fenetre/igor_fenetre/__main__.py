"""`igor-fenetre maison [--piece N]` : la fenêtre « Maison » ; `igor-fenetre pages [--page NOM] [--fil UUID]` : la
fenêtre « Igor » (les pages) ; `igor-fenetre explorer` : la carte ; `igor-fenetre homelab [--terminal]` : le
homelab et ses terminaux. Chacune s'ouvre, ou ramène celle qui est déjà
ouverte. Quatre fenêtres, quatre processus, quatre cloisons."""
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
    # Le dossier de la page : fixé à l'installation (magasin Nix) ; dans le dépôt, celui d'à côté. Jamais un argument.
    page = os.environ.get("IGOR_FENETRE_PAGE") or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "page")
    dossier_pages = os.path.join(page, "pages")
    try:
        from . import table
        try:
            noms = tuple(table.lire(dossier_pages).documents.values())
        except (OSError, ValueError):
            noms = ()           # sans table lisible, aucune page n'est admise (Maison reste possible)
        demande = arguments.lire_tout(sys.argv[1:] if argv is None else argv, noms)
        arguments.verifier_environnement(os.environ, os.getuid())
    except arguments.Refus as e:
        print(str(e), file=sys.stderr)
        return 2
    execution = os.environ.get("XDG_RUNTIME_DIR") or ""
    if not execution.startswith("/"):
        print("igor-fenetre : pas de dossier d'exécution (XDG_RUNTIME_DIR)", file=sys.stderr)
        return 2
    if demande[0] == "pages":
        from . import hote_pages        # Qt n'est chargé qu'ici, une fois les refus passés
        if hote_pages.deja_ouverte(demande[1], demande[2]):
            return 0
        return hote_pages.lancer(demande[1], demande[2], dossier_pages, os.path.join(execution, "igor", "pages", "prise"), os.environ.get("IGOR_FENETRE_MAPBOX") or "")
    if demande[0] == "explorer":
        from . import hote_explorer
        if hote_explorer.deja_ouverte():
            return 0
        return hote_explorer.lancer(os.path.join(page, "explorer"), os.environ.get("IGOR_FENETRE_MAPBOX") or "", os.path.join(execution, "igor", "explorer"))
    if demande[0] == "homelab":
        from . import hote_homelab
        if hote_homelab.deja_ouverte(demande[1]):
            return 0
        return hote_homelab.lancer(demande[1], dossier_pages, os.path.join(execution, "igor", "homelab", "prise"), os.path.join(execution, "igor-poste", "fenetre", "prise"),
                                   os.environ.get("IGOR_FENETRE_TERMINAL") or "")
    piece = demande[1]
    from . import hote      # Qt n'est chargé qu'ici, une fois les refus passés
    if hote.deja_ouverte(piece):
        return 0
    return hote.lancer(piece, page, os.path.join(execution, "igor", "fenetre", "prise"))


if __name__ == "__main__":
    sys.exit(main())
