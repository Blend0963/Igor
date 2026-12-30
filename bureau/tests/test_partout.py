"""La musique partout, vue du service : la vue réduite, les gestes, la file, les touches, l'écran verrouillé. Faux site."""
import json
import stat
import threading
import time

import pytest

from igor_bureau.client import SiteErreur
from igor_bureau.pages import musique
from igor_bureau.partout import ANCIEN_S, partout_propre
from pages_banc import HOSTILE, Banc

RACINE = "/site/app/musique/partout"
PC, SALON = "media_player.enceinte_pc", "media_player.enceinte_salon"
VUE = {"enceintes": [{"genre": "telephone", "nom": "Téléphone", "etat": "indisponible", "ici": False, "present": False},
                     {"genre": "inconnu", "nom": "x"},
                     {"genre": "pc", "nom": "PC", "lecteur": PC, "etat": "arret", "ici": True, "present": True},
                     {"genre": "maison", "nom": "Salon", "lecteur": SALON, "etat": "lecture", "ici": False, "present": True, "titre": "Les heures bleues", "artiste": "Nord Lumière",
                      "album": "Marées", "duree": 200, "position": 40, "pochette": "abcd1234", "volume": 30, "jeton": "x"}],
       "joue": 3, "suite": "auto", "arret": {"a": 1_800_000_000_000}, "paroles": True, "secret": 1}
TITRE = {"uri": "library://track/1", "type": "track", "nom": "Un", "artiste": "Une voix", "duree": 200, "image": "a" * 16}
JPEG = b"\xff\xd8\xff\xe0" + b"x" * 50


@pytest.fixture
def b(tmp_path):
    x = Banc(tmp_path)
    x.pose("GET", RACINE, VUE)
    x.agis, x.images = [], []
    x.site.musique = lambda lecteur=None: {}
    x.site.musique_agir = lambda route, corps: x.agis.append((route, corps)) or {"ok": True}
    x.site.partout_pochette = lambda lecteur, v: x.images.append((lecteur, v)) or JPEG
    x.dossier = tmp_path / "musique"
    return x


class Enceinte:
    joue = False

    def __init__(self):
        self.titres, self.prises = [], 0

    def titre(self, t):
        self.titres.append(t)

    def prendre(self):
        self.prises += 1


def titres(n):
    return [{**TITRE, "uri": f"library://track/{i}", "nom": f"T{i}"} for i in range(n)]


def test_la_vue_est_reduite_et_ses_rangs_suivent():
    r = partout_propre(json.loads(json.dumps(VUE)))
    assert [e["genre"] for e in r["enceintes"]] == ["telephone", "pc", "maison"]
    assert r["joue"] == 2 and r["proposer"] is None and r["suite"] == "auto" and r["arret"] == {"a": 1_800_000_000_000} and r["paroles"] is True
    assert r["enceintes"][0]["lecteur"] is None and "jeton" not in r["enceintes"][2] and r["enceintes"][2]["titre"] == "Les heures bleues"
    for faux in (None, [], {"enceintes": 3, "joue": True, "suite": [], "arret": {"a": "x"}}):
        assert partout_propre(faux) == {"enceintes": [], "joue": None, "proposer": None, "suite": "proposer", "arret": None, "paroles": False}


def test_une_lecture_sert_la_barre_et_la_fenetre_et_la_position_avance(b):
    assert b.c("musique", "musique")["musique"]["enceintes"][2]["position"] == 40
    b.temps = 2
    r = b.bureau.commander({"commande": "musique"}, None)
    assert r["musique"]["enceintes"][2]["position"] == 42 and r["son_ici"] is False
    assert len(b.parti()) == 1
    b.temps = 4
    b.c("musique", "musique")
    assert len(b.parti()) == 2


def test_un_igor_plus_ancien_est_dit_sans_insister(b):
    b.pose("GET", RACINE, SiteErreur(404))
    for t in (0, 100, ANCIEN_S - 1):
        b.temps = t
        assert b.c("musique", "musique")["musique"]["ancien"] is True
    assert len(b.parti()) == 1
    b.temps = ANCIEN_S + 5
    b.pose("GET", RACINE, VUE)
    assert b.c("musique", "musique")["musique"]["ancien"] is False


def test_un_igor_plus_ancien_garde_les_enceintes_de_la_maison(b):
    b.pose("GET", RACINE, SiteErreur(404))
    b.site.musique = lambda lecteur=None: {"etat": {**VUE["enceintes"][3], "groupe": []}, "lecteurs": [{"lecteur": "media_player.cuisine", "nom": "Cuisine", "etat": "arret", "groupe": []}, {"lecteur": SALON, "nom": "Salon", "etat": "lecture", "groupe": []}]}
    b.site.musique_pochette = lambda lecteur, v: b.images.append(("avant", lecteur, v)) or JPEG
    m = b.c("musique", "musique")["musique"]
    assert m["ancien"] is True and m["joue"] == 1 and [(e["genre"], e["nom"]) for e in m["enceintes"]] == [("maison", "Cuisine"), ("maison", "Salon")]
    assert b.c("musique", "musique_image", lecteur=SALON, v="abcd1234")["type"] == "image/jpeg" and b.images == [("avant", SALON, "abcd1234")]
    assert b.bureau.partout.toucher("suivant") is True and b.agis == [("commande", {"lecteur": SALON, "commande": "suivant"})]


def test_le_titre_va_aux_commandes_multimedia_seulement_quand_il_joue_ici(b):
    e = b.bureau.partout.enceinte = Enceinte()
    b.c("musique", "musique")
    assert e.titres == []
    v = json.loads(json.dumps(VUE))
    v["enceintes"][2].update(etat="lecture", titre="Marée haute", artiste="Nord Lumière")
    b.pose("GET", RACINE, v)
    b.temps = 5
    b.c("musique", "musique")
    assert e.titres == ["Marée haute · Nord Lumière"]


def test_deplacer(b):
    e = b.bureau.partout.enceinte = Enceinte()
    b.pose("POST", RACINE + "/deplacer", {"ok": True, "lecteur": SALON})
    assert b.c("musique", "musique_deplacer", vers=SALON) == {"ok": True} and e.prises == 0
    assert b.c("musique", "musique_deplacer", vers="pc", lecture=True) == {"ok": True} and e.prises == 1
    assert b.c("musique", "musique_deplacer", vers=PC)["ok"] and e.prises == 2
    for mot in ("absente", "vide"):
        b.pose("POST", RACINE + "/deplacer", SiteErreur(409, {"error": mot}))
        assert b.c("musique", "musique_deplacer", vers="voiture") == {"ok": False, "erreur": mot}
    for faux in ({}, {"vers": "ailleurs"}, {"vers": "light.salon"}, {"vers": "pc", "x": 1}, {"vers": "pc", "lecture": 1}):
        assert b.c("musique", "musique_deplacer", **faux) == {"ok": False, "erreur": "requete_invalide"}


def test_la_file_se_range_sur_ce_que_le_site_dit_maintenant(b):
    f = {"courant": {**TITRE, "uri": "library://track/99"}, "elements": titres(4) + [{**TITRE, "uri": "http://x"}], "total": 4, "modifiable": True}
    b.pose("GET", RACINE + "/file", f)
    b.pose("POST", RACINE + "/file", {"ok": True})
    r = b.c("musique", "musique_file", lecteur=SALON)["file"]
    assert len(r["elements"]) == 4 and r["modifiable"] and r["elements"][0]["image"] == "a" * 16
    base = {"lecteur": SALON, "courant": "library://track/99"}
    assert b.c("musique", "musique_ranger", **base, uri="library://track/3", de=3, vers=0) == {"ok": True}
    assert b.parti()[-1][2]["ordre"] == [f"library://track/{i}" for i in (3, 0, 1, 2)]
    assert b.c("musique", "musique_ranger", **base, uri="library://track/1", de=1)["ok"]
    assert b.parti()[-1][2] == {**base, "ordre": [f"library://track/{i}" for i in (0, 2, 3)]}
    n = len(b.parti())
    assert b.c("musique", "musique_ranger", **base, uri="library://track/1", de=2, vers=0)["erreur"] == "change"
    assert b.c("musique", "musique_ranger", **{**base, "courant": "library://track/5"}, uri="library://track/1", de=1, vers=0)["erreur"] == "change"
    b.pose("GET", RACINE + "/file", {**f, "modifiable": False})
    assert b.c("musique", "musique_ranger", **base, uri="library://track/1", de=1, vers=0)["erreur"] == "change"
    assert all(m == "GET" for m, _, _ in b.parti()[n:])


def test_paroles(b):
    b.pose("GET", RACINE + "/paroles", {"titre": "Un", "synchro": True, "lignes": [{"ms": 10, "texte": "La mer " + HOSTILE}, {"ms": 20, "texte": ""}, {"ms": 3}]})
    r = b.c("musique", "musique_paroles", lecteur=SALON)["paroles"]
    assert r["synchro"] and len(r["lignes"]) == 2 and r["lignes"][1] == {"ms": 20, "texte": ""} and "\x1b" not in r["lignes"][0]["texte"]
    b.pose("GET", RACINE + "/paroles", SiteErreur(404, {"error": "sans_paroles"}))
    assert b.c("musique", "musique_paroles", lecteur=SALON) == {"ok": True, "paroles": None}


@pytest.mark.parametrize("commande,args,part", [
    ("musique_arret", {"minutes": 30}, ("/arret", {"minutes": 30})), ("musique_arret", {"fin": True}, ("/arret", {"fin": True})), ("musique_arret", {"annuler": True}, ("/arret", {"annuler": True})),
    ("musique_suite", {"suite": "jamais"}, ("/suite", {"suite": "jamais"})), ("musique_selection", {"cle": "mois", "vers": "pc"}, ("/selection", {"cle": "mois", "vers": "pc"})),
])
def test_gestes(b, commande, args, part):
    b.pose("POST", RACINE + part[0], {"ok": True})
    assert b.c("musique", commande, **args) == {"ok": True}
    assert b.parti()[-1] == ("POST", RACINE + part[0], part[1])


@pytest.mark.parametrize("commande,args", [
    ("musique_arret", {}), ("musique_arret", {"minutes": 0}), ("musique_arret", {"minutes": 5, "fin": True}), ("musique_arret", {"fin": False}), ("musique_suite", {"suite": "x"}),
    ("musique_selection", {"cle": "../x"}), ("musique_file", {}), ("musique_file", {"lecteur": "media_player.a&b=1"}), ("musique_image", {"image": "x"}), ("musique_image", {"lecteur": SALON}),
    ("musique_agir", {"lecteur": SALON, "geste": "exploser"}), ("musique_agir", {"lecteur": SALON, "geste": "jouer", "uri": "http://x/a", "type": "track"}),
    ("musique_agir", {"lecteur": SALON, "geste": "jouer", "uri": "library://track/1", "type": "track", "mode": "x"}), ("musique_agir", {"lecteur": SALON, "geste": "pause", "x": 1}),
    ("musique_contenu", {"uri": "library://radio/1", "type": "radio"}), ("musique_station", {"uri": "library://track/1", "nom": "x"}), ("musique_station", {"uri": "library://radio/1"}),
    ("musique_liste", {}), ("musique_liste", {"type": "exe"}), ("musique_chercher", {"q": ""}), ("musique_ranger", {"lecteur": SALON, "courant": "library://track/1", "uri": "library://track/1", "de": -1}),
])
def test_hors_contrat(b, commande, args):
    assert b.c("musique", commande, **args) == {"ok": False, "erreur": "requete_invalide"}
    assert b.parti() == [] and b.agis == []


def test_bibliotheque_recherche_et_stations(b):
    r = "/site/app/musique/lecteur"
    b.pose("GET", r + "/bibliotheque", {"elements": titres(40), "recents": True})
    x = b.c("musique", "musique_liste", type="album", recents=True)
    assert len(x["elements"]) == 30 and x["recents"] is True and b.parti()[-1][1] == r + "/bibliotheque?type=album&recents=1"
    b.pose("GET", r + "/chercher", {"titres": titres(2), "podcasts": [{"uri": "library://podcast/1", "type": "podcast", "nom": "Le grand large"}]})
    x = b.c("musique", "musique_chercher", q="mer & vent")["trouve"]
    assert len(x["titres"]) == 2 and x["podcasts"][0]["type"] == "podcast" and x["radios"] == [] and b.parti()[-1][1] == r + "/chercher?q=mer+%26+vent"
    b.pose("GET", r + "/stations", {"stations": [{"uri": "radiobrowser://radio/1", "type": "radio", "nom": "Onde claire"}]})
    assert b.c("musique", "musique_stations")["stations"][0]["nom"] == "Onde claire"
    b.pose("POST", r + "/stations", {"ok": True})
    assert b.c("musique", "musique_station", uri="radiobrowser://radio/1", retirer=True)["ok"] and b.c("musique", "musique_station", uri="radiobrowser://radio/1", nom="Onde claire")["ok"]


def test_les_touches_suivent_la_musique_meme_ecran_verrouille(b):
    b.session = "verrouille"
    assert b.bureau.commander({"commande": "musique_touche", "geste": "suivant"}, None) == {"ok": True}
    assert b.agis == [("commande", {"lecteur": SALON, "commande": "suivant"})]
    assert b.bureau.commander({"commande": "musique"}, None) == {"ok": False, "erreur": "verrouille"}
    assert b.bureau.commander({"commande": "musique_touche", "geste": "volume"}, None)["erreur"] == "requete_invalide"
    b.pose("GET", RACINE, {**VUE, "joue": None})
    b.temps = 60
    assert b.bureau.commander({"commande": "musique_touche", "geste": "basculer"}, None) == {"ok": False, "erreur": "sans_musique"}


def test_la_barre_n_a_pas_la_bibliotheque(b):
    assert b.bureau.commander({"commande": "musique_liste", "type": "album"}, None)["erreur"] == "commande_inconnue"
    assert set(musique.DE_LA_BARRE) <= set(musique.COMMANDES)


def test_l_ecran_verrouille_montre_le_titre_puis_s_efface(b):
    p = b.bureau.partout
    p.a_part = lambda f: f()
    copies = b.dossier.parent.parent / "igor-verrou"
    copies.mkdir(exist_ok=True)
    (copies / "pochette-vieille.png").write_bytes(b"x")
    p.tic(False)
    assert not b.dossier.exists() and b.parti() == []
    assert not copies.exists()                      # ce que l'écran verrouillé avait préparé part aussi
    p.tic(True)
    assert (b.dossier / "titre").read_text() == "Les heures bleues\nNord Lumière\nlecture"
    assert (b.dossier / "pochette-abcd1234.jpg").read_bytes() == JPEG
    assert stat.S_IMODE((b.dossier / "titre").stat().st_mode) == 0o600
    n = len(b.parti())
    b.temps = 5
    p.tic(True)
    assert len(b.parti()) == n
    b.temps = 9
    p.tic(True)
    assert len(b.images) == 1                       # la même pochette n'est lue qu'une fois
    p.tic(False)
    assert not b.dossier.exists()
    b.temps = 100
    b.pose("GET", RACINE, SiteErreur(0))
    p.tic(True)
    assert not b.dossier.exists()


def test_un_site_muet_ne_retarde_pas_le_service_et_ne_montre_rien_apres_coup(b):
    p, lache = b.bureau.partout, threading.Event()
    vraie = p.lire
    p.lire = lambda *a: lache.wait(5) and vraie()
    depart = time.monotonic()
    p.tic(True)
    p.tic(True)
    assert time.monotonic() - depart < 0.5
    p.tic(False)                                    # l'écran s'ouvre pendant que le site se tait
    lache.set()
    time.sleep(0.3)
    assert not b.dossier.exists() and len(b.images) == 0


@pytest.mark.parametrize("commande,route,arguments", [("musique_deplacer", "/deplacer", {"vers": "maison"}), ("musique_selection", "/selection", {"cle": "route-du-soir"})])
def test_un_geste_que_music_assistant_finit_seul_ou_qu_un_plus_recent_remplace(b, commande, route, arguments):
    b.pose("POST", RACINE + route, {"ok": True, "encours": True, "jeton": "x"})
    assert b.c("musique", commande, **arguments) == {"ok": True, "encours": True}
    for mot in ("remplace", "encours", "absente"):
        b.pose("POST", RACINE + route, SiteErreur(409, {"error": mot}))
        assert b.c("musique", commande, **arguments) == {"ok": False, "erreur": mot}
    b.pose("POST", RACINE + route, SiteErreur(409, {"error": HOSTILE}))
    assert HOSTILE not in json.dumps(b.c("musique", commande, **arguments))
