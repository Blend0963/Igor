"""La porte de la fenêtre « Explorer » (porte.py) : deux adresses de Mapbox, et rien d'autre."""
import ipaddress
import os
import socket
import ssl
import stat
import threading
import time

import pytest

from igor_bureau import porte
from igor_bureau.porte import Porte, nom_tls, resoudre


def bonjour(nom):
    """Un vrai premier message TLS, fait par le module ssl."""
    entree, sortie = ssl.MemoryBIO(), ssl.MemoryBIO()
    contexte = ssl.create_default_context()
    if nom is None:
        contexte.check_hostname = False
    o = contexte.wrap_bio(entree, sortie, server_hostname=nom)
    with pytest.raises(ssl.SSLWantReadError):
        o.do_handshake()
    return sortie.read()


API = b"CONNECT api.mapbox.com:443 HTTP/1.1\r\nHost: api.mapbox.com:443\r\n\r\n"


class Banc:
    def __init__(self, tmp_path, permis=True, verrouille=False):
        self.retire = False
        self.permis, self.ecran, self.vers, self.dehors = permis, verrouille, [], []
        self.porte = Porte(str(tmp_path / "x" / "porte"), lambda: self.permis, lambda: self.ecran, lambda: self.retire, relier=self.relier)
        self.porte.ouvrir()

    def relier(self, hote):
        self.vers.append(hote)
        ici, la = socket.socketpair()
        la.settimeout(3)
        self.dehors.append(la)
        return ici

    def sortie(self):
        """La connexion vers le dehors : elle ne s'ouvre qu'une fois le premier message vérifié."""
        fin = time.monotonic() + 3
        while not self.dehors and time.monotonic() < fin:
            time.sleep(0.01)
        return self.dehors[0]

    def client(self, demande=API):
        c = socket.socket(socket.AF_UNIX)
        c.settimeout(3)
        for _ in range(50):             # la file d'attente de la prise est courte : on attend son tour, comme un vrai client
            try:
                c.connect(self.porte.chemin)
                break
            except BlockingIOError:
                time.sleep(0.02)
        if demande:                     # au complet, la porte répond et raccroche sans rien lire
            c.sendall(demande)
        return c


@pytest.fixture
def banc(tmp_path):
    b = Banc(tmp_path)
    yield b
    b.porte.fermer()


def test_un_tunnel_vers_mapbox_passe_sans_etre_lu(banc):
    c = banc.client()
    assert c.recv(200).startswith(b"HTTP/1.1 200 ")
    b = bonjour("api.mapbox.com")
    c.sendall(b[:40]); time.sleep(0.05); c.sendall(b[40:])        # en deux morceaux, comme un vrai réseau
    assert banc.sortie().recv(9000) == b
    banc.sortie().sendall(b"\x00reponse")
    assert c.recv(100) == b"\x00reponse"
    banc.sortie().close()
    assert c.recv(100) == b""
    assert banc.vers == ["api.mapbox.com"]


@pytest.mark.parametrize("demande", [
    b"CONNECT docs.mapbox.com:443 HTTP/1.1\r\n\r\n", b"CONNECT api.mapbox.com:80 HTTP/1.1\r\n\r\n", b"CONNECT api.mapbox.com.exemple.org:443 HTTP/1.1\r\n\r\n",
    b"CONNECT apixmapbox.com:443 HTTP/1.1\r\n\r\n", b"CONNECT 192.168.1.1:443 HTTP/1.1\r\n\r\n", b"CONNECT API.mapbox.com:443 HTTP/1.1\r\n\r\n",
    b"GET http://api.mapbox.com/ HTTP/1.1\r\n\r\n", b"CONNECT api.mapbox.com:443 HTTP/1.1\r\n\r\nSUITE", b"CONNECT user@api.mapbox.com:443 HTTP/1.1\r\n\r\n",
    b"\r\n\r\n",
])
def test_toute_autre_demande_est_refusee_et_rien_ne_part(banc, demande):
    assert banc.client(demande).recv(200).startswith(b"HTTP/1.1 403 ")
    assert banc.vers == []


@pytest.mark.parametrize("premier", [bonjour("docs.mapbox.com"), bonjour("events.mapbox.com"), bonjour(None), b"GET / HTTP/1.1\r\n\r\n"])
def test_un_autre_nom_dans_le_message_tls_ne_part_pas(banc, premier):
    c = banc.client()
    c.recv(200)
    c.sendall(premier)
    assert c.recv(100) == b""
    assert banc.vers == []           # la connexion vers le dehors n'est même pas ouverte


def test_refus_sans_droit(tmp_path):
    b = Banc(tmp_path, permis=False)
    assert b.client().recv(200).startswith(b"HTTP/1.1 403 ") and b.vers == []
    b.porte.fermer()


def test_le_verrouillage_coupe_les_tunnels_ouverts(banc, monkeypatch):
    monkeypatch.setattr(porte, "VEILLE_S", 0.05)
    c = banc.client()
    c.recv(200)
    c.sendall(bonjour("api.mapbox.com"))
    banc.sortie().recv(9000)
    banc.ecran = True
    assert c.recv(100) == b"" and banc.sortie().recv(100) == b""


def test_le_role_retire_coupe_les_tunnels_et_une_panne_non(banc, monkeypatch):
    monkeypatch.setattr(porte, "DROIT_S", 0.05)
    c = banc.client()
    c.recv(200)
    c.sendall(bonjour("api.mapbox.com"))
    banc.sortie().recv(9000)
    banc.permis = False                     # le site ne répond plus : plus de nouvelle connexion, celle-ci reste
    time.sleep(0.3)
    c.sendall(b"suite")
    assert banc.sortie().recv(100) == b"suite"
    banc.retire = True
    assert c.recv(100) == b"" and banc.sortie().recv(100) == b""


def test_un_client_au_compte_gouttes_perd_sa_place(banc, monkeypatch):
    monkeypatch.setattr(porte, "DELAI_BONJOUR_S", 0.3)
    c = banc.client()
    c.recv(200)
    debut, b = time.monotonic(), bonjour("api.mapbox.com")
    with pytest.raises(OSError):
        for o in b:
            c.sendall(bytes([o])); time.sleep(0.02)
    assert time.monotonic() - debut < 2 and banc.vers == []


def test_verrouille_pendant_l_ouverture_rien_ne_part(banc):
    c = banc.client()
    c.recv(200)
    banc.ecran = True
    c.sendall(bonjour("api.mapbox.com"))
    assert c.recv(100) == b"" and banc.sortie().recv(100) == b""


def test_la_prise_est_a_l_utilisateur_seul_et_bornee(banc):
    assert stat.S_IMODE(os.stat(banc.porte.chemin).st_mode) == 0o600
    tenus = [banc.client(b"CONNECT") for _ in range(porte.TUNNELS_MAX)]
    time.sleep(0.2)
    assert banc.client(b"").recv(200).startswith(b"HTTP/1.1 403 ")
    for c in tenus:
        c.close()
    time.sleep(0.2)
    assert banc.client().recv(200).startswith(b"HTTP/1.1 200 ")


PUBLIQUE = str(ipaddress.ip_address(0x97650001))      # une adresse publique quelconque, jamais jointe ici


def test_seules_les_adresses_publiques_sont_gardees(monkeypatch):
    def dns(hote, port, type=0):
        return [(socket.AF_INET, type, 6, "", (ip, port)) for ip in ("192.168.1.1", "127.0.0.1", "10.0.0.1", "169.254.1.1", "100.64.0.1", "0.0.0.0", PUBLIQUE)] + \
               [(socket.AF_INET6, type, 6, "", (ip, port, 0, 0)) for ip in ("::1", "fe80::1", "fd00::1", "::ffff:192.168.1.1", "64:ff9b::c0a8:101", "::c0a8:101", "fec0::1", "2002:c0a8:101::1", "2606:4700::1")]
    monkeypatch.setattr(socket, "getaddrinfo", dns)
    assert [ip for _, ip in resoudre("api.mapbox.com")] == [PUBLIQUE, "2606:4700::1"]


def test_nom_tls():
    b = bonjour("api.mapbox.com")
    assert nom_tls(b) == "api.mapbox.com"
    assert all(nom_tls(b[:n]) is None for n in range(len(b)))
    assert nom_tls(bonjour(None)) == "" and nom_tls(b"\x17" + b[1:]) == ""
    for i in range(5, len(b)):          # un message abîmé ne fait jamais lever
        nom_tls(b[:i] + b"\xff" + b[i + 1:])


def test_aucun_journal_ne_nomme_un_hote():
    source = open(porte.__file__, encoding="utf-8").read()
    assert "_log(" not in source and "print(" not in source
