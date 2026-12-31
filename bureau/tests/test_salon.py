"""Les onglets « Sécurité » et « Son » : la réduction de ce que rend le site, les gestes, les images, la photo. Faux site."""
import base64
import json
import os
import stat
import time

import pytest

from igor_bureau.client import SiteErreur
from test_client import FauxOuvrir, Reponse
from igor_bureau import salon
from igor_bureau.client import Site
from igor_bureau.photos import EN_ATTENTE_MAX, PAR_MINUTE, PhotoImpossible, Photos
from igor_bureau.signature import Cle
from test_maison_fenetre import Banc, ID

JPEG = b"\xff\xd8\xff\xe0" + b"x" * 50
PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 50
SECURITE = {"alarme": {"etat": "armee", "mode": None, "modes": ["absence"], "desarmable": True}, "depuis": 1_700_000_000_000,
            "camera": {"nom": "Caméra", "positions": ["Portail", "Allée"], "position": "Allée", "masquee": False},
            "detecteurs": [{"genre": "mouvement", "nom": "Passage", "etat": "calme", "depuis": 1_700_000_000_000}],
            "journal": [{"quoi": "detecte", "a": 1_700_000_000_000, "genre": "mouvement", "nom": "Passage"}, {"quoi": "armee", "a": 1_699_999_000_000}]}
ETAT = {"lecteur": "media_player.essai", "nom": "Salon", "etat": "lecture", "titre": "Un titre", "artiste": "Une voix", "album": "Un album", "duree": 200, "position": 12, "volume": 40, "pochette": "abc_-1", "groupe": []}
REQUETES = [{"commande": "maison_securite"}, {"commande": "maison_camera"}, {"commande": "maison_camera_regler", "masquee": True}, {"commande": "maison_photo"}, {"commande": "maison_musique"},
            {"commande": "maison_musique_image", "image": "a" * 16}, {"commande": "maison_musique_liste", "type": "album"}, {"commande": "maison_musique_liste", "q": "jazz"},
            {"commande": "maison_musique_agir", "geste": "pause", "lecteur": "media_player.essai"}, {"commande": "maison_son"}, {"commande": "maison_son_agir", "geste": "muet", "muet": True}]


def banc(tmp_path, **k):
    b = Banc(tmp_path, **k)
    b.site.reponses.update({"maison_camera": JPEG, "musique_image": PNG, "maison_securite": SECURITE})
    b.photos = tmp_path / "photos"
    b.bureau._photos = Photos(b.photos)
    return b


def test_la_securite_passe_telle_quelle_et_rien_de_plus():
    assert salon.securite_propre(json.loads(json.dumps(SECURITE))) == SECURITE
    sale = {**SECURITE, "secret": 1, "camera": {**SECURITE["camera"], "entite": "camera.x", "position": "Ailleurs", "positions": ["Portail", "a\nb", 3, ""]},
            "detecteurs": [{**SECURITE["detecteurs"][0], "id": "binary_sensor.x"}, {"genre": "inconnu", "nom": "x"}, "x"] * 20, "journal": [{"quoi": "ouvrir", "a": 1}, {"quoi": "detecte", "a": 1}, {"quoi": "armee", "a": "x"}, None]}
    r = salon.securite_propre(sale)
    assert set(r) == set(SECURITE) and r["camera"] == {"nom": "Caméra", "positions": ["Portail"], "position": None, "masquee": False}
    assert len(r["detecteurs"]) == 12 and "id" not in r["detecteurs"][0] and r["journal"] == []


@pytest.mark.parametrize("faux", [None, [], "x", 3, {}, {"alarme": 3, "camera": [], "detecteurs": {}, "journal": "x"}])
def test_une_securite_abimee_est_vide(faux):
    assert salon.securite_propre(faux) == {"alarme": None, "depuis": None, "camera": None, "detecteurs": [], "journal": []}


def test_la_musique_est_reduite():
    r = salon.musique_propre({"lecteur": "x", "etat": {**ETAT, "source": "http://a", "deezer": "1"}, "lecteurs": [{**ETAT, "token": "x"}, {"lecteur": "light.a", "nom": "x"}], "file": {"x": 1}})
    assert r == {"etat": ETAT, "lecteurs": [{"lecteur": "media_player.essai", "nom": "Salon", "etat": "lecture", "groupe": []}], "favori": False}
    assert salon.musique_propre(None) == {"etat": None, "lecteurs": [], "favori": False}
    assert [salon.musique_propre({"file": f})["favori"] for f in ({"courant": {"favori": True}}, {"courant": {"favori": "oui"}}, {"courant": 1}, 3)] == [True, False, False, False]
    bon = {"uri": "library://playlist/1", "type": "playlist", "nom": "Une liste", "artiste": "", "image": "a" * 16}
    assert salon.elements_propres([bon, {**bon, "uri": "http://x/y"}, {**bon, "image": "https://x"}, {**bon, "type": "exe"}, {**bon, "nom": ""}]) == [bon, {**bon, "image": None}]


@pytest.mark.parametrize("requete,attendu", [
    ({"geste": "pause"}, ("commande", {"commande": "pause"})), ({"geste": "volume", "valeur": 40.4}, ("commande", {"commande": "volume", "valeur": 40})),
    ({"geste": "position", "valeur": 90}, ("commande", {"commande": "position", "valeur": 90})), ({"geste": "favori"}, ("favori", {})),
    ({"geste": "jouer", "uri": "deezer://track/5", "type": "track"}, ("jouer", {"uri": "deezer://track/5", "type": "track"})),
    ({"geste": "joindre", "avec": "media_player.b"}, ("groupe", {"avec": ["media_player.b"], "action": "joindre"})),
])
def test_un_geste_de_musique(requete, attendu):
    assert salon.geste_musique({"commande": "maison_musique_agir", "lecteur": "media_player.a", **requete}) == (attendu[0], {"lecteur": "media_player.a", **attendu[1]})


@pytest.mark.parametrize("requete", [
    {}, {"geste": "pause"}, {"geste": "pause", "lecteur": "light.a"}, {"geste": "exploser", "lecteur": "media_player.a"}, {"geste": "volume", "lecteur": "media_player.a"},
    {"geste": "volume", "lecteur": "media_player.a", "valeur": 101}, {"geste": "volume", "lecteur": "media_player.a", "valeur": True}, {"geste": "joindre", "lecteur": "media_player.a", "avec": "switch.x"},
    *({"geste": "jouer", "lecteur": "media_player.a", "type": "track", "uri": u} for u in ("https://x/y.mp3", "http://10.0.0.1/", "file:///etc/passwd", "HTTP://x/", "x", "deezer://a b", 3, None, "builtin://radio/http://10.0.0.1/x", "builtin://track/http%3A%2F%2Fx", "library://track//etc/passwd", "filesystem://track/../../x", "deezer://autre/1")),
    {"geste": "jouer", "lecteur": "media_player.a", "uri": "deezer://track/5", "type": ["track"]}, {"geste": ["pause"], "lecteur": "media_player.a"},
])
def test_un_geste_de_musique_hors_contrat(requete):
    with pytest.raises(ValueError):
        salon.geste_musique(requete)


def test_le_son_et_ses_gestes():
    brut = {"v": 1, "general": {"volume": 55, "muet": False, "sortie": "enceintes"}, "tele": {"volume": 30}, "igor": {"volume": None},
            "bluetooth": {"actif": True, "appareil": "x", "appareils": [{"mac": "AA:BB:CC:DD:EE:FF", "nom": "Casque", "connecte": True, "batterie": 80}, {"mac": "x", "nom": "y"}]}}
    assert salon.son_propre(brut) == {"muet": False, "tele": 30, "igor": None, "bluetooth": {"actif": True, "appareils": [{"mac": "AA:BB:CC:DD:EE:FF", "nom": "Casque", "connecte": True, "batterie": 80}]}}
    assert salon.son_propre("x") == {"muet": False, "tele": None, "igor": None, "bluetooth": {"actif": False, "appareils": []}}
    assert salon.geste_son({"geste": "volume", "cible": "tele", "valeur": 12}) == ("volume", {"cible": "tele", "volume": 12})
    assert salon.geste_son({"geste": "bluetooth", "action": "connecter", "appareil": "AA:BB:CC:DD:EE:FF"}) == ("bluetooth", {"action": "connecter", "appareil": "AA:BB:CC:DD:EE:FF"})
    for faux in ({"geste": "volume", "cible": "general", "valeur": 100}, {"geste": "volume", "cible": "tele"}, {"geste": "muet"}, {"geste": "muet", "muet": 1}, {"geste": "bluetooth", "action": "oublier", "appareil": "AA:BB:CC:DD:EE:FF"},
                 {"geste": "bluetooth", "action": "connecter"}, {"geste": "bluetooth", "action": "connecter", "appareil": "x"}, {"geste": "bluetooth", "action": "allumer", "appareil": "AA:BB:CC:DD:EE:FF"}, {}):
        with pytest.raises(ValueError):
            salon.geste_son(faux)


def test_la_camera_tourner_ou_masquer_jamais_les_deux():
    assert salon.geste_camera({"position": "Portail"}) == {"position": "Portail"}
    assert salon.geste_camera({"masquee": True, "confirme": "j1"}) == {"masquee": True, "confirme": "j1"}
    for faux in ({}, {"position": ""}, {"position": 3}, {"position": "a\nb"}, {"masquee": "oui"}, {"position": "Portail", "masquee": True}, {"masquee": True, "confirme": "a b"}):
        with pytest.raises(ValueError):
            salon.geste_camera(faux)


def test_une_image_se_reconnait_a_ses_octets():
    assert [salon.genre_image(x) for x in (JPEG, PNG, b"RIFF0000WEBPVP8 ", b"<svg onload=1>", b"GIF89a", b"", "x", None, JPEG + b"x" * salon.IMAGE_MAX)] == ["image/jpeg", "image/png", "image/webp"] + [None] * 6


@pytest.mark.parametrize("appel,methode,chemin,corps", [
    (lambda s: s.maison_securite(), "GET", "/bureau/maison/securite", None), (lambda s: s.maison_camera_regler({"masquee": True}), "POST", "/bureau/maison/camera", {"masquee": True}),
    (lambda s: s.musique(), "GET", "/musique/lecteur", None), (lambda s: s.musique("media_player.a"), "GET", "/musique/lecteur?lecteur=media_player.a", None),
    (lambda s: s.musique_liste("radio"), "GET", "/musique/lecteur/bibliotheque?type=radio", None), (lambda s: s.musique_chercher("été & co"), "GET", "/musique/lecteur/chercher?q=%C3%A9t%C3%A9%20%26%20co", None),
    (lambda s: s.musique_agir("commande", {"commande": "pause"}), "POST", "/musique/lecteur/commande", {"commande": "pause"}), (lambda s: s.son(), "GET", "/son", None),
    (lambda s: s.son_agir("muet", {"muet": True}), "POST", "/son/muet", {"muet": True}),
])
def test_chaque_route_est_signee(appel, methode, chemin, corps):
    o = FauxOuvrir(Reponse(200, {"ok": True}))
    s = Site("igor.exemple.fr", ouvrir=o, now=lambda: 1_700_000_000.0, cle=Cle.creer(), device_id=ID)
    appel(s)
    d = o.demandes[0]
    assert (d["methode"], d["url"]) == (methode, "https://igor.exemple.fr/site/app" + chemin) and d["entetes"]["X-Igor-Signature"]
    assert (json.loads(d["corps"]) if d["corps"] else None) == corps


@pytest.mark.parametrize("appel", [lambda s: s.musique("a&b"), lambda s: s.musique_image("../../x"), lambda s: s.musique_liste("track"), lambda s: s.musique_chercher("  "), lambda s: s.musique_agir("../son", {}), lambda s: s.son_agir("general", {}), lambda s: s.musique_pochette("x", "v")])
def test_ce_qui_sort_du_contrat_ne_part_pas(appel):
    o = FauxOuvrir()
    with pytest.raises(ValueError):
        appel(Site("igor.exemple.fr", ouvrir=o, now=lambda: 1.0, cle=Cle.creer(), device_id=ID))
    assert o.demandes == []


def test_les_reponses_du_service(tmp_path):
    b = banc(tmp_path)
    assert b.c(commande="maison_securite") == {"ok": True, "securite": SECURITE}
    assert b.c(commande="maison_camera") == {"ok": True, "type": "image/jpeg", "image": base64.b64encode(JPEG).decode()}
    assert b.c(commande="maison_musique_image", image="a" * 16)["type"] == "image/png"
    b.site.reponses["musique_pochette"] = b"<svg>"
    assert b.c(commande="maison_musique_image", lecteur="media_player.a", v="abc") == {"ok": False, "erreur": "requete_invalide"}
    b.site.reponses["musique"] = {"etat": ETAT, "lecteurs": []}
    assert b.c(commande="maison_musique", lecteur="media_player.essai") == {"ok": True, "musique": {"etat": ETAT, "lecteurs": [], "favori": False}} and b.site.appels[-1] == ("musique", "media_player.essai")
    b.site.reponses["musique_liste"] = {"elements": [{"uri": "library://album/1", "type": "album", "nom": "Un album"}]}
    assert b.c(commande="maison_musique_liste", type="album")["elements"][0]["nom"] == "Un album"
    assert set(b.c(commande="maison_musique_liste", q="jazz")["trouve"]) == {"titres", "albums", "artistes", "playlists", "radios"}
    assert b.c(commande="maison_son_agir", geste="volume", cible="igor", valeur=20)["ok"] is True and b.site.appels[-1] == ("son_agir", "volume", {"cible": "igor", "volume": 20})
    for faux in ({"commande": "maison_musique_image"}, {"commande": "maison_musique_image", "image": "x"}, {"commande": "maison_musique_liste"}, {"commande": "maison_musique_liste", "type": "track"}, {"commande": "maison_musique_agir", "geste": "pause"}):
        assert b.c(**faux) == {"ok": False, "erreur": "requete_invalide"}


@pytest.mark.parametrize("session", ["verrouille", "veille"])
@pytest.mark.parametrize("requete", REQUETES)
def test_ecran_verrouille_rien_ne_part(tmp_path, session, requete):
    b = banc(tmp_path, session=session)
    assert b.c(**requete) == {"ok": False, "erreur": "verrouille"} and b.site.appels == [] and not b.photos.exists()


@pytest.mark.parametrize("requete", REQUETES)
def test_hors_ligne_c_est_dit(tmp_path, requete):
    b = banc(tmp_path)
    b.site.erreur = SiteErreur(0, None, "x")
    assert b.c(**requete) == {"ok": False, "erreur": "hors_ligne"}


def test_une_image_arrivee_apres_le_verrou_n_est_pas_rendue(tmp_path):
    b = banc(tmp_path)
    def camera():
        b.session = "verrouille"
        return JPEG
    b.site.maison_camera = camera
    assert b.c(commande="maison_camera") == {"ok": False, "erreur": "verrouille"}


@pytest.mark.parametrize("statut,corps,code", [(503, {"error": "non_reglee"}, "non_regle"), (409, {"error": "masquee"}, "masquee"), (404, {"error": "aucune_camera"}, "aucune_camera"), (403, {"error": "not allowed"}, "pas_le_droit"), (503, {"error": ["x"]}, "igor_indisponible")])
def test_les_refus_du_site_ont_leur_mot(tmp_path, statut, corps, code):
    b = banc(tmp_path)
    b.site.reponses["maison_camera"] = SiteErreur(statut, corps)
    assert b.c(commande="maison_camera") == {"ok": False, "erreur": code}


def test_masquer_une_alarme_armee_demande_confirmation(tmp_path):
    b = banc(tmp_path)
    b.site.reponses["maison_camera_regler"] = SiteErreur(409, {"question": "L'alarme est armée. Masquer la caméra ?", "confirme": "j1"})
    assert b.c(commande="maison_camera_regler", masquee=True) == {"ok": False, "erreur": "a_confirmer", "question": "L'alarme est armée. Masquer la caméra ?", "confirme": "j1"}


def test_la_photo_est_posee_par_le_service_privee_et_datee(tmp_path):
    b = banc(tmp_path)
    assert b.c(commande="maison_photo", nom="../../x") == {"ok": True}
    [f] = list(b.photos.iterdir())
    assert f.read_bytes() == JPEG and f.suffix == ".jpg" and time.strptime(f.stem, "%Y-%m-%d-%H%M%S")
    assert stat.S_IMODE(os.stat(f).st_mode) == 0o600 and stat.S_IMODE(os.stat(b.photos).st_mode) == 0o700
    assert not (tmp_path / "photo-en-cours").exists()


def test_la_photo_refuse_un_faux_dossier_une_fausse_image_et_l_encombrement(tmp_path):
    p = Photos(tmp_path / "p")
    for faux in (b"<svg>", b"", b"RIFF0000WEBP"):
        with pytest.raises(PhotoImpossible):
            p.poser(faux)
    p.poser(PNG)
    for i in range(EN_ATTENTE_MAX - 1):
        (tmp_path / "p" / f"x{i}").touch()
    with pytest.raises(PhotoImpossible):
        p.poser(JPEG)
    (tmp_path / "ailleurs").mkdir()
    (tmp_path / "lien").symlink_to(tmp_path / "ailleurs")
    with pytest.raises(PhotoImpossible):
        Photos(tmp_path / "lien").poser(JPEG)
    b = banc(tmp_path / "b" if (tmp_path / "b").mkdir() is None else tmp_path)
    b.bureau._photos = None
    assert b.c(commande="maison_photo") == {"ok": False, "erreur": "photo_impossible"}


def test_l_ecran_verrouille_pendant_la_lecture_aucune_photo_n_est_ecrite(tmp_path):
    b = banc(tmp_path)
    def camera():
        b.session = "verrouille"
        return JPEG
    b.site.maison_camera = camera
    assert b.c(commande="maison_photo") == {"ok": False, "erreur": "verrouille"} and not b.photos.exists()


def test_dix_photos_par_minute_au_plus_la_camera_n_est_pas_lue_ensuite(tmp_path):
    b, t = banc(tmp_path), [0.0]
    b.bureau._photos = Photos(b.photos, horloge=lambda: t[0])
    for _ in range(PAR_MINUTE):
        assert b.c(commande="maison_photo") == {"ok": True}
    b.site.appels.clear()
    assert b.c(commande="maison_photo") == {"ok": False, "erreur": "photo_impossible"} and b.site.appels == []
    t[0] = 61.0
    assert b.c(commande="maison_photo") == {"ok": True}


def test_une_ambiance_qui_toucherait_l_alarme_armee_a_son_mot(tmp_path):
    b = banc(tmp_path)
    b.site.reponses["maison_ambiance"] = SiteErreur(409, {"error": "alarme_armee"})
    assert b.c(commande="maison_ambiance", id="scene.depart") == {"ok": False, "erreur": "alarme_armee"}


def test_un_casque_long_n_est_pas_hors_ligne(tmp_path, monkeypatch):
    site, t = Site.__new__(Site), iter([0.0, 36.0, 0.0, 1.0])
    monkeypatch.setattr("igor_bureau.client.time.monotonic", lambda: next(t))
    def tombe(*_a):
        raise SiteErreur(0, None, "x")
    site._appel = tombe
    with pytest.raises(SiteErreur) as long:
        site.son_agir("bluetooth", {"action": "allumer"})
    assert (long.value.statut, long.value.corps) == (504, {"error": "trop_long"})
    with pytest.raises(SiteErreur) as coupe:
        site.son_agir("bluetooth", {"action": "allumer"})
    assert coupe.value.statut == 0
    b = banc(tmp_path)
    b.site.reponses["son_agir"] = SiteErreur(504, {"error": "trop_long"})
    assert b.c(commande="maison_son_agir", geste="bluetooth", action="allumer") == {"ok": False, "erreur": "trop_long"}
