"""Un faux `urlopen` pour les essais du service du PC : enregistre les demandes, rend des réponses prévues."""
import io
import json
import urllib.error


class Reponse:
    def __init__(self, statut=200, corps=None, lignes=None, erreur_apres=None, entetes=None):
        self.status = statut
        self.headers = dict(entetes or {})
        self._corps = json.dumps(corps).encode() if corps is not None else b""
        self._lignes = lignes
        self._erreur_apres = erreur_apres
        self._reste, self._tampon = None, b""

    def read(self, *a):
        return self._corps[:a[0]] if a and a[0] is not None and a[0] >= 0 else self._corps

    def read1(self, n=-1):
        """Comme une vraie réponse lue en flux : le morceau suivant, `n` octets au plus."""
        if not self._tampon:
            if self._reste is None:
                self._reste = [l if isinstance(l, bytes) else l.encode() for l in (self._lignes or [])]
            if not self._reste:
                if self._erreur_apres is not None:
                    raise self._erreur_apres
                return b""
            self._tampon = self._reste.pop(0)
        morceau, self._tampon = (self._tampon, b"") if n is None or n < 0 else (self._tampon[:n], self._tampon[n:])
        return morceau

    def close(self):
        pass

    def __iter__(self):
        for i, ligne in enumerate(self._lignes or []):
            yield ligne if isinstance(ligne, bytes) else ligne.encode()
        if self._erreur_apres is not None:
            raise self._erreur_apres

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class FauxOuvrir:
    """Chaque appel prend la réponse suivante de la file (une exception est levée)."""

    def __init__(self, *reponses):
        self.reponses = list(reponses)
        self.demandes = []

    def __call__(self, requete, timeout=None, **kw):
        self.demandes.append({
            "url": requete.full_url,
            "methode": requete.get_method(),
            "entetes": {k.title(): v for k, v in requete.header_items()},
            "corps": requete.data or b"",
            "timeout": timeout,
        })
        r = self.reponses.pop(0)
        if isinstance(r, Exception):
            raise r
        if r.status >= 400:
            raise urllib.error.HTTPError(requete.full_url, r.status, "x", {}, io.BytesIO(r.read()))
        return r
