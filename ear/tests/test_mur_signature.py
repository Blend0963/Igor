"""Signature des demandes de l'agent du mur : identique à celle du site (site/devices.ts)."""
import base64
import hashlib
import json
import os
import re
import stat
from pathlib import Path

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

from igor_mur import signature
from igor_mur.signature import Cle, chaine, entetes

FIXTURE = Path(__file__).parent / "fixtures" / "mur-signature.json"
ID = "a" * 24


def test_chaine_exacte():
    attendu = "\n".join([
        "igor-app-v1",
        "a" * 24,
        "GET",
        "site.exemple.fr",
        "/site/app/me",
        "1700000000000",
        "bm9uY2U",
        hashlib.sha256(b"").hexdigest(),
    ])
    assert chaine("a" * 24, "get", "Site.Exemple.FR", "/site/app/me", 1700000000000, "bm9uY2U", b"") == attendu
    assert attendu.endswith("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855")


def test_signature_verifiable():
    cle = Cle.creer()
    texte = chaine(ID, "POST", "site.exemple.fr", "/site/app/recu", 1700000000000, "bm9uY2U", b'{"ids":[]}')
    sig = base64.b64decode(cle.signer(texte), validate=True)
    pub = serialization.load_der_public_key(base64.b64decode(cle.publique_b64(), validate=True))
    assert isinstance(pub.curve, ec.SECP256R1)
    pub.verify(sig, texte.encode(), ec.ECDSA(hashes.SHA256()))  # lève si faux
    with pytest.raises(Exception):
        pub.verify(sig, (texte + "x").encode(), ec.ECDSA(hashes.SHA256()))


def test_fichier_0600(tmp_path):
    chemin = tmp_path / "cle.pem"
    Cle.creer().ecrire(chemin)
    assert stat.S_IMODE(os.stat(chemin).st_mode) == 0o600


def test_ecrire_ne_laisse_jamais_la_cle_lisible(tmp_path):
    chemin = tmp_path / "cle.pem"
    chemin.write_text("vieux")
    os.chmod(chemin, 0o644)
    Cle.creer().ecrire(chemin)
    assert stat.S_IMODE(os.stat(chemin).st_mode) == 0o600


def test_relecture_donne_la_meme_cle(tmp_path):
    chemin = tmp_path / "cle.pem"
    a = Cle.creer()
    a.ecrire(chemin)
    assert Cle.lire(chemin).publique_b64() == a.publique_b64()


def test_entetes():
    cle = Cle.creer()
    h = entetes(cle, ID, "get", "Site.Exemple.FR", "/site/app/me", 1700000000123, b"")
    assert set(h) == {"X-Igor-Device", "X-Igor-Time", "X-Igor-Nonce", "X-Igor-Signature"}
    assert h["X-Igor-Device"] == ID
    assert h["X-Igor-Time"] == "1700000000123"
    assert re.fullmatch(r"[A-Za-z0-9_-]{22}", h["X-Igor-Nonce"])  # 16 octets, sans "="
    assert len(base64.urlsafe_b64decode(h["X-Igor-Nonce"] + "==")) == 16
    texte = chaine(ID, "get", "site.exemple.fr", "/site/app/me", 1700000000123, h["X-Igor-Nonce"], b"")
    pub = serialization.load_der_public_key(base64.b64decode(cle.publique_b64()))
    pub.verify(base64.b64decode(h["X-Igor-Signature"]), texte.encode(), ec.ECDSA(hashes.SHA256()))


def test_nonces_differents():
    cle = Cle.creer()
    a = entetes(cle, ID, "GET", "h.fr", "/x", 1, b"")["X-Igor-Nonce"]
    b = entetes(cle, ID, "GET", "h.fr", "/x", 1, b"")["X-Igor-Nonce"]
    assert a != b


def test_empreinte_comme_le_site():
    """L'empreinte affichée à l'appairage suit fingerprintOf (devices.ts) : 3 groupes de 4, base 32."""
    cle = Cle.creer()
    spki = base64.b64decode(cle.publique_b64())
    h = hashlib.sha256(spki).digest()[:8]
    brut = base64.b32encode(h).decode()[:12]
    assert cle.empreinte() == f"{brut[:4]}-{brut[4:8]}-{brut[8:12]}"
    assert re.fullmatch(r"[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}", cle.empreinte())


def test_regenerer_fixture():
    """Régénère la fixture lue par l'essai croisé du serveur, seulement si REGENERER=1."""
    if os.environ.get("REGENERER") != "1":
        pytest.skip("REGENERER=1 pour régénérer la fixture")
    cle = Cle.creer()
    corps = b'{"ids":["m1","m2"]}'
    donnees = {
        "publicKey": cle.publique_b64(),
        "deviceId": "0123456789abcdef01234567",
        "method": "POST",
        "host": "igor.example",
        "url": "/site/app/recu?x=1",
        "time": 1700000000000,
        "nonce": "bm9uY2Vfbm9uY2Vfbm9uY2U",
        "body": corps.decode(),
    }
    donnees["signature"] = cle.signer(chaine(donnees["deviceId"], donnees["method"], donnees["host"], donnees["url"], donnees["time"], donnees["nonce"], corps))
    FIXTURE.write_text(json.dumps(donnees, indent=2) + "\n")


def test_fixture_presente_et_verifiable_en_python():
    d = json.loads(FIXTURE.read_text())
    texte = chaine(d["deviceId"], d["method"], d["host"], d["url"], d["time"], d["nonce"], d["body"].encode())
    pub = serialization.load_der_public_key(base64.b64decode(d["publicKey"]))
    pub.verify(base64.b64decode(d["signature"]), texte.encode(), ec.ECDSA(hashes.SHA256()))
