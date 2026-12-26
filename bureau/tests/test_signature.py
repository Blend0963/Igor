"""La signature du service du PC : identique à celle du mur, du téléphone et du site (site/devices.ts)."""
import base64
import hashlib
import importlib
import json
import os
import re
import stat
import sys
from pathlib import Path

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

from igor_bureau.signature import Cle, chaine, entetes

# Les MÊMES vecteurs que le mur et que l'essai croisé du site (devices.compat.test.ts) : un seul fichier, lu sur place.
FIXTURE = Path(__file__).resolve().parents[2] / "ear" / "tests" / "fixtures" / "mur-signature.json"
ID = "a" * 24


def test_chaine_exacte():
    attendu = "\n".join(["igor-app-v1", ID, "GET", "site.exemple.fr", "/site/app/me", "1700000000000", "bm9uY2U", hashlib.sha256(b"").hexdigest()])
    assert chaine(ID, "get", "Site.Exemple.FR", "/site/app/me", 1700000000000, "bm9uY2U", b"") == attendu


def test_compatible_avec_les_vecteurs_du_mur_et_du_site():
    d = json.loads(FIXTURE.read_text())
    texte = chaine(d["deviceId"], d["method"], d["host"], d["url"], d["time"], d["nonce"], d["body"].encode())
    pub = serialization.load_der_public_key(base64.b64decode(d["publicKey"]))
    pub.verify(base64.b64decode(d["signature"]), texte.encode(), ec.ECDSA(hashes.SHA256()))  # lève si la chaîne diffère


def test_meme_chaine_et_meme_signature_que_le_mur():
    oreille = FIXTURE.parents[2]
    if not (oreille / "igor_mur" / "signature.py").exists():
        pytest.skip("le paquet du mur n'est pas dans ce dépôt")
    sys.path.append(str(oreille))          # lecture seule : le service du PC ne dépend pas de l'oreille
    try:
        mur = importlib.import_module("igor_mur.signature")
    finally:
        sys.path.remove(str(oreille))
    args = ("0123456789abcdef01234567", "post", "Igor.Exemple.FR", "/site/app/bureau/etat?x=1", 1700000000123, "bm9uY2U", b'{"a":1}')
    assert chaine(*args) == mur.chaine(*args)
    # Une signature faite par le PC est vérifiée avec la chaîne du mur.
    cle = Cle.creer()
    pub = serialization.load_der_public_key(base64.b64decode(cle.publique_b64()))
    pub.verify(base64.b64decode(cle.signer(chaine(*args))), mur.chaine(*args).encode(), ec.ECDSA(hashes.SHA256()))


def test_signature_verifiable_et_entetes():
    cle = Cle.creer()
    h = entetes(cle, ID, "post", "Site.Exemple.FR", "/site/app/bureau/etat", 1700000000123, b"{}")
    assert set(h) == {"X-Igor-Device", "X-Igor-Time", "X-Igor-Nonce", "X-Igor-Signature"}
    assert re.fullmatch(r"[A-Za-z0-9_-]{22}", h["X-Igor-Nonce"])
    texte = chaine(ID, "POST", "site.exemple.fr", "/site/app/bureau/etat", 1700000000123, h["X-Igor-Nonce"], b"{}")
    pub = serialization.load_der_public_key(base64.b64decode(cle.publique_b64()))
    pub.verify(base64.b64decode(h["X-Igor-Signature"]), texte.encode(), ec.ECDSA(hashes.SHA256()))
    with pytest.raises(Exception):
        pub.verify(base64.b64decode(h["X-Igor-Signature"]), (texte + "x").encode(), ec.ECDSA(hashes.SHA256()))


def test_cle_en_0600_meme_par_dessus_un_fichier_lisible(tmp_path):
    chemin = tmp_path / "cle.pem"
    chemin.write_text("vieux")
    os.chmod(chemin, 0o644)
    a = Cle.creer()
    a.ecrire(chemin)
    assert stat.S_IMODE(os.stat(chemin).st_mode) == 0o600
    assert Cle.lire(chemin).publique_b64() == a.publique_b64()


def test_empreinte_comme_le_site():
    cle = Cle.creer()
    brut = base64.b32encode(hashlib.sha256(base64.b64decode(cle.publique_b64())).digest()[:8]).decode()[:12]
    assert cle.empreinte() == f"{brut[:4]}-{brut[4:8]}-{brut[8:12]}"
