"""La fenêtre « Explorer » vue du service (explorer.py) : sa prise n'a que ses commandes, réponses réduites."""
import pytest

from igor_bureau.client import SiteErreur
from igor_bureau.explorer import COMMANDES
from pages_banc import HOSTILE, Banc as BancPages

R = "/site/app/bureau/explorer/"
JETON = "pk." + "a" * 30
ICI = {"lat": 43.6, "lon": 1.44}
LIEU = {"id": "n12", "nom": "Musée " + HOSTILE, "sorte": "museum", "lat": 43.6, "lon": 1.45, "distance": 270.6, "horaires": "24/7", "secret": "x"}
BONS = {"explorer_carte": {}, "explorer_chercher": {"q": "rue", **ICI}, "explorer_autour": {"famille": "voir", **ICI, "rayon": 1500}, "explorer_fiche": {"id": "n12"},
        "explorer_position": {}, "explorer_reperes": {}, "explorer_trajet": {**ICI, "nom": "Musée"}, "explorer_telephone": {**ICI, "nom": "Musée", "mode": "pedestrian"}}


class Banc(BancPages):
    def e(self, commande, **a):
        return self.bureau.commander_explorer({"commande": commande, **a}, lambda o: None)


def test_seulement_ses_commandes(tmp_path):
    b = Banc(tmp_path)
    assert b.e("session") == {"ok": True, "presence": "actif"}
    for c in ("parler", "etat", "telephone", "sonner", "fils", "memoire", "maison_vue", "voix", "ouvrir_page", None, 3):
        assert b.e(c) == {"ok": False, "erreur": "commande_inconnue"}
    assert b.e("explorer_carte", page="fils") == {"ok": False, "erreur": "commande_inconnue"}
    assert b.bureau.commander_explorer([], None) == {"ok": False, "erreur": "commande_inconnue"}
    assert b.parti() == []
    for c in COMMANDES:       # et aucune autre prise ne les sert
        assert b.c("fils", c)["erreur"] == b.bureau.commander_fenetre({"commande": c}, None)["erreur"] == "commande_inconnue"


@pytest.mark.parametrize("commande", sorted(BONS))
def test_gardes_communes(tmp_path, commande):
    assert set(BONS) == set(COMMANDES)
    b = Banc(tmp_path / "v", session="verrouille")
    assert b.e(commande, **BONS[commande]) == {"ok": False, "erreur": "verrouille"} and b.parti() == [] and not b.bureau.porte_permise()
    b = Banc(tmp_path / "a", admin=False)
    assert b.e(commande, **BONS[commande]) == {"ok": False, "erreur": "pas_le_droit"} and b.parti() == [] and not b.bureau.porte_permise()
    b = Banc(tmp_path / "x")
    assert b.bureau.porte_permise()
    assert b.e(commande, **BONS[commande], autre=1) == {"ok": False, "erreur": "requete_invalide"}
    for cle in BONS[commande]:
        assert b.e(commande, **{k: v for k, v in BONS[commande].items() if k != cle})["erreur"] == "requete_invalide"
        assert b.e(commande, **{**BONS[commande], cle: ["x"]})["erreur"] == "requete_invalide"
    assert b.parti() == []


def test_un_site_muet_n_est_pas_un_droit_retire(tmp_path):
    assert Banc(tmp_path / "a", admin=False).bureau.porte_retiree() is True
    assert Banc(tmp_path / "b").bureau.porte_retiree() is False
    assert Banc(tmp_path / "c", session="verrouille").bureau.porte_retiree() is False


def test_carte_jeton_public_seulement(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", R + "carte", {"token": JETON, "style": "https://ailleurs", "x": 1})
    assert b.e("explorer_carte") == {"ok": True, "token": JETON, "style": "mapbox://styles/mapbox/standard", "adresse": f"https://{b.site.hote}/"}
    for t in ("sk." + "a" * 30, None, JETON + "\n"):
        b.pose("GET", R + "carte", {"token": t})
        assert b.e("explorer_carte") == {"ok": False, "erreur": "sans_carte"}
    b.pose("GET", R + "carte", SiteErreur(404))
    assert b.e("explorer_carte") == {"ok": False, "erreur": "sans_carte"}
    assert JETON not in str(b.journal.lignes if hasattr(b.journal, "lignes") else b.journal)


def test_lieux_reduits(tmp_path):
    b = Banc(tmp_path)
    b.pose("POST", R + "chercher", {"lieux": [LIEU, {"nom": "sans place"}, 3] + [LIEU] * 100})
    r = b.e("explorer_chercher", **BONS["explorer_chercher"])
    assert len(r["lieux"]) == 40 and set(r["lieux"][0]) == {"id", "nom", "sorte", "adresse", "lat", "lon", "distance", "horaires"}
    assert "\x1b" not in r["lieux"][0]["nom"] and "\u202e" not in r["lieux"][0]["nom"] and r["lieux"][0]["distance"] == 270
    assert b.parti() == [("POST", R + "chercher", {"q": "rue", **ICI})]
    assert b.e("explorer_autour", **{**BONS["explorer_autour"], "famille": "secret"})["erreur"] == "requete_invalide"
    assert b.e("explorer_chercher", q="rue", lat=float("nan"), lon=1)["erreur"] == "requete_invalide"


def test_reperes_reduits(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", R + "reperes", {"maison": {"lat": 43.6, "lon": 1.44, "x": 1}, "travail": {"lat": "43", "lon": 1}, "voiture": {"lat": 43.5, "lon": 1.4, "depuis": 1700000000000, "tracker": "x"},
                                  "lieux": [{"nom": "Club " + HOSTILE, "lat": 43.4, "lon": 1.3, "adresse": "3 rue X", "id": "a"}, {"nom": "", "lat": 1, "lon": 1}, {"nom": "x"}, 3], "autre": 1})
    r = b.e("explorer_reperes")
    assert set(r) == {"ok", "maison", "travail", "voiture", "lieux"} and r["maison"] == ICI and r["travail"] is None and r["voiture"] == {"lat": 43.5, "lon": 1.4, "depuis": 1700000000000}
    assert len(r["lieux"]) == 1 and set(r["lieux"][0]) == {"nom", "lat", "lon", "adresse"} and "\n" not in r["lieux"][0]["nom"]
    b.pose("GET", R + "reperes", {})
    assert b.e("explorer_reperes") == {"ok": True, "maison": None, "travail": None, "voiture": None, "lieux": []}


def test_la_carte_de_la_page_telephone(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", R + "carte", {"token": JETON, "style": "mapbox://styles/mapbox/standard"})
    b.pose("GET", R + "reperes", {"maison": ICI})
    r = b.c("telephone", "telephone_carte")
    assert r["token"] == JETON and r["reperes"]["maison"] == ICI
    assert b.c("fils", "telephone_carte")["erreur"] == "commande_inconnue"
    b.pose("GET", R + "reperes", SiteErreur(503))
    assert b.c("telephone", "telephone_carte")["reperes"] is None        # la carte vaut sans eux


def test_trajet_le_pc_n_envoie_pas_de_depart(tmp_path):
    b = Banc(tmp_path)
    trace = [[1.44, 43.6], [1.45, 43.6], ["x", 1], [200, 1]]
    b.pose("POST", R + "trajet", {"depart": {"lat": 43.6, "lon": 1.44, "a": 1700000000000, "nom": "x"}, "modes": [
        {"mode": "pied", "minutes": 5, "distance_m": 370, "tracé": trace}, {"mode": "fusee", "minutes": 1, "tracé": trace}, {"mode": "velo", "minutes": 3, "tracé": []},
        {"mode": "transports", "minutes": 9, "options": [{"dep": "10:00", "arr": "10:09", "transfers": 1, "legs": [{"mode": "metro", "line": "4", "color": "red", "text_color": "#ffffff", "from": "A", "to": "B", "duration": 300, "distance": 900, "coords": trace}]}]}]})
    r = b.e("explorer_trajet", **BONS["explorer_trajet"])
    assert r["depart"] == {"lat": 43.6, "lon": 1.44, "accuracy": None, "at": 1700000000000}
    assert r["modes"][0] == {"mode": "pied", "minutes": 5, "distance": 370, "retard": 0, "trace": [[1.44, 43.6], [1.45, 43.6]]}
    assert [m["mode"] for m in r["modes"]] == ["pied", "transports"]
    e = r["modes"][1]["etapes"][0]
    assert (e["ligne"], e["couleur"], e["encre"], e["pied"], len(e["trace"])) == ("4", None, "#ffffff", False, 2)
    b.pose("POST", R + "trajet", SiteErreur(409))
    assert b.e("explorer_trajet", **BONS["explorer_trajet"])["erreur"] == "sans_position"


def test_telephone_et_position(tmp_path):
    b = Banc(tmp_path)
    b.pose("POST", R + "telephone", {"telephones": 1, "x": 2})
    assert b.e("explorer_telephone", **BONS["explorer_telephone"]) == {"ok": True, "telephones": 1}
    b.pose("POST", R + "telephone", SiteErreur(404))
    assert b.e("explorer_telephone", **BONS["explorer_telephone"])["erreur"] == "aucun_telephone"
    r = b.e("explorer_position")
    assert r["ok"] and set(r) == {"ok", "etat", "position"}
