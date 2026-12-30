"""Le journal du service : où, et quelle sorte d'erreur. Jamais son texte (il peut porter ce qu'une machine a dit), et une
fois chacune : une machine hostile ne remplit pas le journal."""
import sys

_dites = set()


def journal(ou: str, e: BaseException) -> None:
    cle = (ou, type(e).__name__)
    if cle not in _dites and len(_dites) < 200:
        _dites.add(cle)
        print(f"igor-poste : {ou} : {cle[1]}", file=sys.stderr, flush=True)
