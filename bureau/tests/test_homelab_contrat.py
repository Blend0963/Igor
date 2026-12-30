"""Ce que le cœur d'Igor rend (homelab-contrat.json : la forme des routes de server/…/site/app-bureau-homelab.ts, données inventées)
traverse le service sans RIEN perdre ; et les données inventées des essais de la page ont la forme que le service rend vraiment."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from pages_banc import Banc

ICI = Path(__file__).resolve().parent
CONTRAT = json.loads((ICI / "homelab-contrat.json").read_text())
FICTIVES = ICI.parent / "fenetre/test/donnees-fictives.mjs"
ROUTES = {"homelab": "", "homelab_courbes": "/courbes", "homelab_trafic": "/trafic", "homelab_regles": "/regles", "homelab_reseau": "/reseau", "homelab_dns": "/dns"}
# Le serveur du résumé est déjà dans `serveurs`.
IGNORES = {"homelab.resume.serveur"}


def servi(tmp_path, commande, corps):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/bureau/homelab" + ROUTES[commande], corps)
    r = b.c("homelab", commande)
    assert r.pop("ok") is True, r
    return r


def pertes(coeur, page, chemin):
    """Les chemins de ce que le cœur dit et que la page ne reçoit pas tel quel. Un null peut manquer."""
    if coeur is None or chemin in IGNORES:
        return []
    if isinstance(coeur, dict):
        if not isinstance(page, dict):
            return [chemin]
        return [p for k, v in coeur.items() for p in pertes(v, page.get(k), f"{chemin}.{k}")]
    if isinstance(coeur, list):
        if not isinstance(page, list) or len(page) != len(coeur):
            return [f"{chemin}[{len(coeur)}]"]
        return [p for i, (x, y) in enumerate(zip(coeur, page)) for p in pertes(x, y, f"{chemin}[{i}]")]
    return [] if type(coeur) is type(page) and coeur == page or isinstance(coeur, (int, float)) and coeur == page else [chemin]


@pytest.mark.parametrize("commande", ROUTES)
def test_rien_du_contrat_ne_se_perd(tmp_path, commande):
    corps, r = CONTRAT["GET /bureau/homelab" + ROUTES[commande]], servi(tmp_path, commande, CONTRAT["GET /bureau/homelab" + ROUTES[commande]])
    if commande == "homelab":      # deux champs changent de place ou de nom
        r["resume"] = {"bloques": r["bloques"]}
        for e in r["elements"]:
            if e["vpn"]:
                e["vpn"] = {"enLigne": e["vpn"]["enligne"]}
    assert pertes(corps, r, commande) == []


def test_un_stockage_garde_son_nom_et_le_surplus_est_compte(tmp_path):
    parts = [{"genre": "autre", "nom": f"disque-{i}", "octets": 100 - i} for i in range(60)]
    p = servi(tmp_path, "homelab", {"stockage": {"utilise": sum(x["octets"] for x in parts), "total": 10 ** 4, "parts": parts}})["stockage"]["parts"]
    assert p[:39] == parts[:39] and len(p) == 40
    assert p[39] == {"genre": "autre", "nom": "Autres", "octets": sum(x["octets"] for x in parts[39:])}


def test_les_courbes_des_sorties_sont_tenues(tmp_path):
    bons = [{"t": 1, "v": 8}, {"t": 2, "v": 250.5}]
    r = servi(tmp_path, "homelab_courbes", {"passerelles": {"g_0123456789ab": {"delai": [*bons[::-1], {"t": 3, "v": -1}, "x"], "debit": bons[:1], "autre": bons}, "sensor.wan": {"delai": bons}, "g_0123456789ac": "x"}})
    assert r == {"courbes": {}, "passerelles": {"g_0123456789ab": {"delai": bons}}}


@pytest.mark.skipif(shutil.which("node") is None, reason="node absent")
@pytest.mark.parametrize("cas", ["", "secondServeur", "charge", "coeur0128", "vide"])
def test_les_donnees_des_essais_de_la_page_sont_celles_du_service(tmp_path, cas):
    code = "import(process.argv[1]).then((m) => { const D = m.donnees(); if (process.argv[2]) m[process.argv[2]](D); console.log(JSON.stringify(D)); })"
    s = subprocess.run(["node", "-e", code, FICTIVES.as_uri(), cas], capture_output=True, text=True, timeout=30)
    assert s.returncode == 0, s.stderr
    D = json.loads(s.stdout)
    for commande, cle in {"homelab": "homelab", "homelab_courbes": "homelabCourbes", "homelab_trafic": "homelabTrafic", "homelab_regles": "homelabRegles", "homelab_reseau": "homelabReseau", "homelab_dns": "homelabDns"}.items():
        page = D[cle]
        coeur = {**page, "resume": {"bloques": page["bloques"]}} if commande == "homelab" else page
        r = servi(tmp_path, commande, coeur)
        assert set(page) <= set(r), (commande, set(page) - set(r))
        assert pertes(page, r, commande) == []
