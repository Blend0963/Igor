"""Signature des demandes, identique à celle du téléphone, du mur et du site (site/devices.ts, signingString).

Copie minimale de `ear/igor_mur/signature.py` (le service du PC ne dépend pas de l'oreille) ; un essai vérifie
les mêmes vecteurs que le mur et le site (`ear/tests/fixtures/mur-signature.json`).

Chaîne signée : "igor-app-v1", l'appareil, la méthode (majuscules), l'hôte (minuscules), l'adresse
(chemin et paramètres), l'heure en millisecondes, le nonce et l'empreinte SHA-256 du corps, séparés
par des retours à la ligne. Signature ECDSA P-256 SHA-256 (DER) en base64 standard.
"""
import base64
import hashlib
import os
from pathlib import Path

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec


def chaine(device_id: str, methode: str, hote: str, url: str, temps_ms: int, nonce: str, corps: bytes) -> str:
    return "\n".join([
        "igor-app-v1",
        device_id,
        methode.upper(),
        hote.lower(),
        url,
        str(temps_ms),
        nonce,
        hashlib.sha256(corps).hexdigest(),
    ])


class Cle:
    """La clé privée de l'appareil (courbe P-256)."""

    def __init__(self, privee: ec.EllipticCurvePrivateKey):
        self._privee = privee

    @classmethod
    def creer(cls) -> "Cle":
        return cls(ec.generate_private_key(ec.SECP256R1()))

    @classmethod
    def lire(cls, chemin) -> "Cle":
        privee = serialization.load_pem_private_key(Path(chemin).read_bytes(), password=None)
        if not isinstance(privee, ec.EllipticCurvePrivateKey) or not isinstance(privee.curve, ec.SECP256R1):
            raise ValueError("la clé n'est pas une clé P-256")
        return cls(privee)

    def ecrire(self, chemin) -> None:
        """Écrit la clé en 0600, sans jamais la laisser lisible par d'autres, même un instant."""
        chemin = Path(chemin)
        pem = self._privee.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
        temporaire = chemin.with_name(chemin.name + ".tmp")
        fd = os.open(temporaire, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
        try:
            os.fchmod(fd, 0o600)
            with os.fdopen(fd, "wb") as f:
                f.write(pem)
        except BaseException:
            try:
                os.unlink(temporaire)
            finally:
                raise
        os.replace(temporaire, chemin)

    def _spki(self) -> bytes:
        return self._privee.public_key().public_bytes(
            serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
        )

    def publique_b64(self) -> str:
        return base64.b64encode(self._spki()).decode()

    def empreinte(self) -> str:
        """L'empreinte que le site affiche au propriétaire (même calcul que fingerprintOf)."""
        brut = base64.b32encode(hashlib.sha256(self._spki()).digest()[:8]).decode()[:12]
        return f"{brut[:4]}-{brut[4:8]}-{brut[8:12]}"

    def signer(self, texte: str) -> str:
        return base64.b64encode(self._privee.sign(texte.encode(), ec.ECDSA(hashes.SHA256()))).decode()


def entetes(cle: Cle, device_id: str, methode: str, hote: str, url: str, temps_ms: int, corps: bytes) -> dict:
    nonce = base64.urlsafe_b64encode(os.urandom(16)).decode().rstrip("=")
    return {
        "X-Igor-Device": device_id,
        "X-Igor-Time": str(temps_ms),
        "X-Igor-Nonce": nonce,
        "X-Igor-Signature": cle.signer(chaine(device_id, methode, hote, url, temps_ms, nonce, corps)),
    }
