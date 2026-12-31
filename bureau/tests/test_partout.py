"""La musique partout, vue du service : la vue réduite, les gestes, la file, les touches, l'écran verrouillé. Faux site."""
import json
import stat
import sys
import threading
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "fenetre"))
from igor_fenetre.pont import DELAI_S  # noqa: E402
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
    ("musique_contenu", {"uri": "library://radio/1", "type": "radio"}), ("musique_station", {"uri": "library://track/1", "nom": "x"}), ("musique_station", {"uri": "library://radio/1"}), ("musique_podcast", {"uri": "library://radio/1", "nom": "x"}), ("musique_podcast", {"uri": "library://podcast/1", "nom": "x", "retirer": True}), ("musique_podcasts", {"x": 1}),
    ("musique_liste", {}), ("musique_liste", {"type": "exe"}), ("musique_chercher", {"q": ""}), ("musique_ranger", {"lecteur": SALON, "courant": "library://track/1", "uri": "library://track/1", "de": -1}),
])
def test_hors_contrat(b, commande, args):
    assert b.c("musique", commande, **args) == {"ok": False, "erreur": "requete_invalide"}
    assert b.parti() == [] and b.agis == []


def test_bibliotheque_recherche_et_stations(b):
    r = "/site/app/musique/lecteur"
    b.pose("GET", r + "/bibliotheque", {"elements": titres(240), "recents": True})
    x = b.c("musique", "musique_liste", type="album", recents=True)
    assert len(x["elements"]) == 200 and x["recents"] is True and b.parti()[-1][1] == r + "/bibliotheque?type=album&recents=1"
    b.pose("GET", r + "/chercher", {"titres": titres(2), "podcasts": [{"uri": "library://podcast/1", "type": "podcast", "nom": "Le grand large"}]})
    x = b.c("musique", "musique_chercher", q="mer & vent")["trouve"]
    assert len(x["titres"]) == 2 and x["podcasts"][0]["type"] == "podcast" and x["radios"] == [] and b.parti()[-1][1] == r + "/chercher?q=mer+%26+vent"
    b.pose("GET", r + "/stations", {"stations": [{"uri": "radiobrowser://radio/1", "type": "radio", "nom": "Onde claire"}]})
    assert b.c("musique", "musique_stations")["stations"][0]["nom"] == "Onde claire"
    b.pose("POST", r + "/stations", {"ok": True})
    assert b.c("musique", "musique_station", uri="radiobrowser://radio/1", retirer=True)["ok"] and b.c("musique", "musique_station", uri="radiobrowser://radio/1", nom="Onde claire")["ok"]


PLAYLIST, SITE = "igor://playlist/0123456789ab", "/site/app/musique/lecteur"
PISTE = {"uri": "library://track/3", "nom": "Marée basse", "artiste": "Les Phares Lointains", "duree": 178, "image": "a" * 16}


def test_les_podcasts_suivis_et_proposes(b):
    b.pose("GET", SITE + "/bibliotheque", {"elements": [{"uri": "deezer://podcast/1", "type": "podcast", "nom": "Le grand large", "favori": True}, {"uri": "deezer://podcast/2", "type": "podcast", "nom": "La lande", "propose": True}, {**TITRE, "propose": True}]})
    x = b.c("musique", "musique_liste", type="podcast")["elements"]
    assert [(e["favori"], e["propose"]) for e in x[:2]] == [(True, False), (False, True)] and "propose" not in x[2]
    b.pose("GET", SITE + "/podcasts", {"podcasts": [{"uri": "deezer://podcast/1", "type": "podcast", "nom": "Le grand large " + HOSTILE}]})
    assert len(b.c("musique", "musique_podcasts")["podcasts"]) == 1
    b.pose("POST", SITE + "/podcasts", {"ok": True})
    for corps in ({"uri": "deezer://podcast/1", "nom": "Le grand large", "image": "a" * 16}, {"uri": "deezer://podcast/1", "retirer": True}):
        assert b.c("musique", "musique_podcast", **corps) == {"ok": True} and b.parti()[-1] == ("POST", SITE + "/podcasts", corps)
    for liste, commande, genre in (("podcasts", "musique_podcast", "podcast"), ("stations", "musique_station", "radio")):
        b.pose("POST", f"{SITE}/{liste}", SiteErreur(409, {"error": "pleine"}))
        assert b.c("musique", commande, uri=f"x1://{genre}/1", nom="x") == {"ok": False, "erreur": "pleine"}


def test_les_playlists_d_igor(b):
    b.pose("POST", SITE + "/playlists", {"ok": True, "uri": PLAYLIST})
    for corps in ({"nom": "Route"}, {"nom": "Route", "titre": PISTE}):
        assert b.c("musique", "musique_playlist", **corps) == {"ok": True, "uri": PLAYLIST} and b.parti()[-1] == ("POST", SITE + "/playlists", corps)
    for corps in ({"uri": PLAYLIST, "titre": {"uri": PISTE["uri"], "nom": "x"}}, {"uri": PLAYLIST, "retirer": PISTE["uri"]}, {"uri": PLAYLIST, "supprimer": True}):
        assert b.c("musique", "musique_playlist", **corps) == {"ok": True} and b.parti()[-1] == ("POST", SITE + "/playlists", corps)
    for statut, mot, dit in ((409, "deja", "deja"), (409, "pleine", "pleine"), (409, "autre", "conflit"), (404, "introuvable", "introuvable")):
        b.pose("POST", SITE + "/playlists", SiteErreur(statut, {"error": mot}))
        assert b.c("musique", "musique_playlist", uri=PLAYLIST, titre=PISTE) == {"ok": False, "erreur": dit}
    b.pose("GET", SITE + "/contenu", {"titre": "Route", "elements": titres(2), "total": 2})
    assert len(b.c("musique", "musique_contenu", uri=PLAYLIST, type="playlist")["elements"]) == 2


@pytest.mark.parametrize("args", [
    {}, {"nom": ""}, {"nom": "x" * 101}, {"nom": "<b>"}, {"nom": "x", "uri": PLAYLIST}, {"uri": PLAYLIST}, {"uri": "library://playlist/1", "supprimer": True}, {"uri": PLAYLIST + "0", "supprimer": True},
    {"uri": PLAYLIST, "supprimer": False}, {"uri": PLAYLIST, "retirer": "library://album/1"}, {"uri": PLAYLIST, "retirer": "http://x/track/1"}, {"uri": PLAYLIST, "titre": PISTE, "supprimer": True},
    {"uri": PLAYLIST, "titre": {**PISTE, "uri": "library://radio/1"}}, {"uri": PLAYLIST, "titre": {**PISTE, "duree": 1.5}}, {"uri": PLAYLIST, "titre": {**PISTE, "image": "https://x"}}, {"uri": PLAYLIST, "titre": {**PISTE, "x": 1}}, {"uri": PLAYLIST, "titre": {"uri": PISTE["uri"]}}, {"uri": PLAYLIST, "titre": "x"},
])
def test_playlist_hors_contrat(b, args):
    assert b.c("musique", "musique_playlist", **args) == {"ok": False, "erreur": "requete_invalide"} and b.parti() == []


def test_le_morceau_en_cours_dit_s_il_est_dans_les_favoris(b):
    for file, dit in (({"courant": {**TITRE, "favori": True}}, True), ({"courant": TITRE}, False), ({"courant": {"favori": 1}}, False), (None, False)):
        b.pose("GET", SITE, {"etat": {}, "file": file})
        assert b.c("musique", "musique_etat", lecteur=SALON)["favori"] is dit


def test_une_longue_liste_se_lit_par_morceaux(b):
    route = "/site/app/musique/lecteur/contenu"
    d = {"uri": "library://playlist/1", "type": "playlist"}
    b.pose("GET", route, {"titre": "Route", "elements": titres(199) + [{**TITRE, "uri": "http://x"}], "total": 450})
    r = b.c("musique", "musique_contenu", **d)
    assert len(r["elements"]) == 199 and r["total"] == 450 and r["suite"] == 200 and "encours" not in r      # le rang du site, pas le compte gardé
    b.pose("GET", route, {"titre": "Route", "elements": titres(50), "total": 450})
    assert b.c("musique", "musique_contenu", **d, depuis=400)["suite"] is None and b.parti()[-1][1].endswith("&depuis=400")
    b.pose("GET", route, {"titre": "", "elements": [], "total": 0, "encours": True})
    r = b.c("musique", "musique_contenu", **d)
    assert r["ok"] and r["encours"] is True and r["elements"] == [] and r["suite"] is None
    for faux in (-1, 1.5, "200", 200_000):
        assert b.c("musique", "musique_contenu", **d, depuis=faux) == {"ok": False, "erreur": "requete_invalide"}


def test_le_site_a_le_temps_de_lire_une_longue_liste(b):
    """20 secondes ne suffisaient pas : le service tenait le site pour absent (« Igor est hors ligne », partout sur le bureau)."""
    assert 30 <= musique.DELAI_LISTE_S < DELAI_S
    delais = []
    page = b.site.page
    b.site.page = lambda m, chemin, corps=None, maxi=0, delai=None: delais.append((chemin.split("?")[0].rsplit("/", 1)[1], delai)) or page(m, chemin, corps, maxi)
    b.pose("GET", "/site/app/musique/lecteur/contenu", {})
    b.c("musique", "musique_contenu", uri="library://album/1", type="album")
    assert ("contenu", musique.DELAI_LISTE_S) in delais


def test_un_podcast_et_ses_episodes(b):
    route = "/site/app/musique/lecteur/contenu"
    e = {"uri": "deezer--a://podcast_episode/7", "type": "podcast_episode", "nom": "Le phare", "duree": 1800}
    b.pose("GET", route, {"titre": "Le grand large", "total": 3, "elements": [{**e, "date": "2026-12-28"}, {**e, "date": "hier"}, {**e, "date": "2026-13-99"}]})
    r = b.c("musique", "musique_contenu", uri="library://podcast/1", type="podcast")
    assert [x["date"] for x in r["elements"]] == ["2026-12-28", None, None] and r["elements"][0]["duree"] == 1800
    b.pose("GET", route, SiteErreur(404, {"error": "sans_episodes"}))
    assert b.c("musique", "musique_contenu", uri="library://podcast/1", type="podcast") == {"ok": False, "erreur": "sans_episodes"}
    b.pose("GET", route, SiteErreur(404, {"error": "introuvable"}))
    assert b.c("musique", "musique_contenu", uri="library://podcast/1", type="podcast")["erreur"] == "introuvable"
    assert b.c("musique", "musique_agir", lecteur=SALON, geste="jouer", uri=e["uri"], type="podcast_episode") == {"ok": True}
    assert b.agis[-1] == ("jouer", {"lecteur": SALON, "uri": e["uri"], "type": "podcast_episode"})


def test_jouer_une_liste_qui_se_prepare(b):
    d = {"lecteur": SALON, "geste": "jouer", "uri": "library://playlist/1", "type": "playlist"}
    b.site.musique_agir = lambda route, corps: {"ok": True, "encours": True}
    assert b.c("musique", "musique_agir", **d) == {"ok": True, "encours": True}

    def refuse(mot):
        def f(route, corps):
            raise SiteErreur(409, {"error": mot})
        return f
    b.site.musique_agir = refuse("encours")
    assert b.c("musique", "musique_agir", **d) == {"ok": False, "erreur": "encours"}
    b.site.musique_agir = refuse("bizarre")
    assert b.c("musique", "musique_agir", **d) == {"ok": False, "erreur": "conflit"}


def test_un_mix_part_d_un_titre_et_de_lui_seul(b):
    d = {"lecteur": SALON, "geste": "jouer", "uri": "library://track/1", "type": "track", "mix": True}
    assert b.c("musique", "musique_agir", **d) == {"ok": True}
    assert b.agis[-1] == ("jouer", {"lecteur": SALON, "uri": "library://track/1", "type": "track", "mix": True})
    n = len(b.agis)
    for faux in ({"mode": "next"}, {"mode": "replace"}, {"mix": False}, {"mix": 1}, {"mix": "true"}, {"uri": "library://album/1", "type": "album"}, {"uri": None}):
        assert b.c("musique", "musique_agir", **{**d, **faux}) == {"ok": False, "erreur": "requete_invalide"}
    assert len(b.agis) == n


def test_la_recherche_groupee(b):
    route = "/site/app/musique/lecteur/chercher"
    artiste = {"uri": "deezer--a://artist/4", "type": "artist", "nom": "Camille Untel"}
    b.pose("GET", route, {"titres": titres(8), "artistes": [artiste], "premier": artiste, "meilleurs": titres(9)})
    r = b.c("musique", "musique_chercher", q="camille")["trouve"]
    assert r["premier"]["nom"] == "Camille Untel" and len(r["meilleurs"]) == 5 and len(r["titres"]) == 8
    b.pose("GET", route, {"titres": titres(1), "premier": {**artiste, "uri": "http://x"}, "meilleurs": 3})
    r = b.c("musique", "musique_chercher", q="camille")["trouve"]
    assert r["premier"] is None and r["meilleurs"] == []


def test_la_page_d_un_artiste(b):
    route, d = "/site/app/musique/lecteur/artiste", {"uri": "deezer--a://artist/4", "nom": "Camille Untel"}
    album = {"uri": "deezer--a://album/1", "type": "album", "nom": "Nationale 12"}
    b.pose("GET", route, {**d, "image": "a" * 16, "meilleurs": titres(60), "albums": [{**album, "annee": "2026"}, {**album, "annee": "vers 2020"}], "apparitions": "x", "adresse": "http://x"})
    r = b.c("musique", "musique_artiste", **d)["artiste"]
    assert r["nom"] == "Camille Untel" and r["image"] == "a" * 16 and len(r["meilleurs"]) == 50
    assert [x["annee"] for x in r["albums"]] == ["2026", None] and r["singles"] == r["apparitions"] == r["proches"] == [] and "adresse" not in r
    assert b.parti()[-1][1] == route + "?uri=deezer--a%3A%2F%2Fartist%2F4&nom=Camille+Untel"
    b.pose("GET", route, SiteErreur(404, {"error": "introuvable"}))
    assert b.c("musique", "musique_artiste", **d) == {"ok": False, "erreur": "introuvable"}
    n = len(b.parti())
    for faux in ({"uri": d["uri"]}, {**d, "uri": "library://album/1"}, {**d, "nom": ""}, {**d, "x": 1}):
        assert b.c("musique", "musique_artiste", **faux) == {"ok": False, "erreur": "requete_invalide"}
    assert len(b.parti()) == n


def test_un_artiste_encore_en_lecture(b):
    b.pose("GET", "/site/app/musique/lecteur/artiste", {"nom": "Camille Untel", "albums": [{"uri": "library://album/1", "type": "album", "nom": "Nationale 12"}], "encours": True})
    r = b.c("musique", "musique_artiste", uri="library://artist/4", nom="Camille Untel")
    assert r["encours"] is True and len(r["artiste"]["albums"]) == 1


def test_a_propos_d_un_artiste(b):
    route, d = "/site/app/musique/lecteur/apropos", {"uri": "deezer--a://artist/4", "nom": "Camille Untel"}
    b.pose("GET", route, {"texte": "Une artiste.\nUn album.\x1b[2J" + "x" * 5000, "source": "Wikipédia"})
    r = b.c("musique", "musique_apropos", **d)
    assert r["texte"].startswith("Une artiste.\nUn album.") and len(r["texte"]) <= 4000 and "\x1b" not in r["texte"] and r["source"] == "Wikipédia"
    b.pose("GET", route, {})
    assert b.c("musique", "musique_apropos", **d) == {"ok": True, "texte": "", "source": ""}


def test_lire_un_artiste_remplace_la_suite(b):
    d = {"lecteur": SALON, "geste": "jouer", "uri": "deezer--a://artist/4", "type": "artist", "mode": "replace"}
    assert b.c("musique", "musique_agir", **d)["ok"] and b.agis[-1][1]["mode"] == "replace"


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
    b.pose("GET", RACINE, SiteErreur(0))
    b.temps = 100
    p.tic(True)
    assert not b.dossier.exists()


def test_au_verrouillage_tout_est_deja_la(b):
    """Écran ouvert, d'après la lecture de la barre : le titre et la pochette sont prêts avant hyprlock ; aucune demande de plus au site."""
    p = b.bureau.partout
    p.a_part = lambda f: f()
    p.tic(False)
    assert b.parti() == [] and not b.dossier.exists()
    b.c("musique", "musique")
    n = len(b.parti())
    p.tic(False)
    p.tic(False)
    assert (b.dossier / "titre").read_text().startswith("Les heures bleues") and (b.dossier / "pochette-abcd1234.jpg").read_bytes() == JPEG
    assert stat.S_IMODE((b.dossier / "titre").stat().st_mode) == 0o600 and len(b.parti()) == n and len(b.images) == 1
    p.perimer()                                     # un geste : ce qui est montré reste, jusqu'à la lecture suivante
    p.tic(False)
    assert (b.dossier / "titre").exists()
    b.temps = 10
    p.tic(True)
    p.tic(False)
    assert (b.dossier / "titre").exists() and len(b.images) == 1
    b.pose("GET", RACINE, {**VUE, "joue": None})
    b.temps = 20
    b.c("musique", "musique")
    p.tic(False)
    assert not b.dossier.exists()                   # la musique s'arrête : plus aucun fichier


@pytest.mark.parametrize("verrouille", [True, False])
def test_une_pochette_manquee_est_redemandee_sans_insister(b, verrouille):
    p, demandes, prete = b.bureau.partout, [], []
    p.a_part = lambda f: f()

    def pochette(*a):
        demandes.append(b.temps)
        if not prete:
            raise SiteErreur(502, {"error": "injoignable"})
        return JPEG
    p.pochette = pochette
    for b.temps in range(0, 60, 5):
        if b.temps == 30:
            prete.append(1)
        b.c("musique", "musique")
        p.tic(verrouille)
        assert (b.dossier / "titre").exists()
    assert 2 <= len(demandes) <= 4 and all(10 <= y - x <= 30 for x, y in zip(demandes, demandes[1:]))
    assert (b.dossier / "pochette-abcd1234.jpg").read_bytes() == JPEG


def test_sans_lecture_recente_les_fichiers_s_effacent(b):
    p = b.bureau.partout
    p.a_part = lambda f: f()
    b.c("musique", "musique")
    p.tic(False)
    assert b.dossier.exists()
    b.temps = 200
    p.tic(False)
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


def test_music_assistant_en_panne_n_est_pas_igor_hors_ligne(b):
    """Une longue liste faisait échouer Music Assistant : le site le dit (502 « injoignable »), et le PC annonçait « Igor est hors ligne »."""
    route = "/site/app/musique/lecteur/contenu"
    d = {"uri": "library://playlist/1", "type": "playlist"}
    for reponse, dit in ((SiteErreur(502, {"error": "injoignable"}), "ma_hors_ligne"), (SiteErreur(503, {"error": "non_reglee"}), "non_regle"),
                         (SiteErreur(502, {}), "igor_indisponible"), (SiteErreur(0), "hors_ligne")):
        b.pose("GET", route, reponse)
        assert b.c("musique", "musique_contenu", **d) == {"ok": False, "erreur": dit}
