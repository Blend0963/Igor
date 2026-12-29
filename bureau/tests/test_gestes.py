"""Les gestes que la surcouche fait pour la fenêtre « Conversations » : joindre un fichier, dicter (gestes.py, joints.py)."""
import json
import os
import threading
import time
from types import SimpleNamespace

import pytest

from igor_bureau import joints
from igor_bureau.joints import Joints, OCTETS_MAX, Refuse, choisir
from igor_bureau.voix import Enregistrement
from pages_banc import FIL, Banc

PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 20
J = "a" * 32


def en_fond(faire):
    boite = {}
    t = threading.Thread(target=lambda: boite.update(r=faire()), daemon=True)
    t.start()
    return t, boite


def geste(tmp_path):
    """Le geste que lirait la surcouche dans le fichier d'état."""
    for _ in range(200):
        try:
            g = json.loads((tmp_path / "etat.json").read_text()).get("geste")
        except (OSError, ValueError):
            g = None
        if g:
            return g
        time.sleep(0.01)
    raise AssertionError("aucun geste demandé")


def deposer(tmp_path, jeton, **fichiers):
    d = tmp_path / "joints" / jeton
    d.mkdir(parents=True)
    for i, (nom, octets) in enumerate(fichiers.items()):
        (d / f"{i}-{nom}").write_bytes(octets)
    return d


def joindre(b, tmp_path, **fichiers):
    b.bureau.gestes._pas_avant = None        # l'écart entre deux gestes a son propre essai
    t, boite = en_fond(lambda: b.c("fils", "fil_joindre"))
    g = geste(tmp_path)
    assert set(g) == {"genre", "jeton", "a"} and g["genre"] == "joindre"
    d = deposer(tmp_path, g["jeton"], **fichiers)
    assert b.bureau.commander({"commande": "geste_rendu", "genre": "joindre", "jeton": g["jeton"]}, None) == {"ok": True}
    t.join(5)
    assert not d.exists()
    return boite["r"]


def test_joindre_puis_envoyer_ni_chemin_ni_contenu_ne_vont_a_la_page(tmp_path):
    b = Banc(tmp_path)
    r = joindre(b, tmp_path, **{"photo.jpg": PNG, "facture.pdf": b"%PDF-1.4"})
    assert r["ok"] and [(p["nom"], p["taille"], p["image"]) for p in r["joints"]] == [("photo.jpg", 28, True), ("facture.pdf", 8, False)]
    assert set(r["joints"][0]) == {"jeton", "nom", "taille", "image"} and str(tmp_path) not in json.dumps(r)
    recu = {}
    b.site.fil_message = lambda i, t, au_fil, pieces=(): recu.update(id=i, texte=t, pieces=pieces) or {"texte": "Vu.", "interrompu": False}
    jetons = [p["jeton"] for p in r["joints"]]
    assert b.c("fils", "fil_message", id=FIL, texte="Regarde", joints=jetons)["ok"] is True
    assert [(p["nom"], p["type"], p["octets"]) for p in recu["pieces"]] == [("photo.jpg", "image/png", PNG), ("facture.pdf", None, b"%PDF-1.4")]
    # Envoyées, elles sont oubliées ; un jeton inconnu arrête l'envoi.
    recu.clear()
    assert b.c("fils", "fil_message", id=FIL, texte="Encore", joints=jetons) == {"ok": False, "erreur": "piece_oubliee"} and recu == {}


def test_une_piece_retiree_ou_l_ecran_verrouille_l_oublie(tmp_path):
    b = Banc(tmp_path)
    j = joindre(b, tmp_path, a=b"x")["joints"][0]["jeton"]
    assert b.c("fils", "fil_oter", jeton=j) == {"ok": True}
    assert b.c("fils", "fil_message", id=FIL, texte="x", joints=[j])["erreur"] == "piece_oubliee"
    j = joindre(b, tmp_path, a=b"x")["joints"][0]["jeton"]
    b.bureau._releveur.relever = lambda: b.bureau._releve.__class__(**{**b.bureau._releve.__dict__, "presence": "verrouille"})
    b.bureau.tic()
    with pytest.raises(Refuse):
        b.bureau.joints.pour([j])


@pytest.mark.parametrize("mauvais", ["x", [1], ["../x"], [J] * 5, {"a": 1}])
def test_les_jetons_hors_forme_sont_refuses(tmp_path, mauvais):
    b = Banc(tmp_path)
    assert b.c("fils", "fil_message", id=FIL, texte="x", joints=mauvais)["ok"] is False
    assert b.parti() == []


def test_la_surcouche_rend_un_refus_et_un_jeton_faux_ne_rend_rien(tmp_path):
    b = Banc(tmp_path)
    t, boite = en_fond(lambda: b.c("fils", "fil_joindre"))
    g = geste(tmp_path)
    assert b.c("fils", "fil_joindre") == {"ok": False, "erreur": "occupe"}
    for faux in (J, None, 3, "é"):
        assert b.bureau.commander({"commande": "geste_rendu", "genre": "joindre", "jeton": faux}, None)["ok"] is False
    assert b.bureau.commander({"commande": "geste_rendu", "genre": "dicter", "jeton": g["jeton"]}, None)["ok"] is False
    b.bureau.commander({"commande": "geste_rendu", "genre": "joindre", "jeton": g["jeton"], "erreur": "<script>"}, None)
    t.join(5)
    assert boite["r"] == {"ok": False, "erreur": "annule"}
    assert json.loads((tmp_path / "etat.json").read_text())["geste"] is None


def test_la_fenetre_ne_peut_pas_rendre_un_geste_ni_lire_la_voix(tmp_path):
    b = Banc(tmp_path)
    for commande in ("geste_rendu", "voix", "fil_joint"):
        assert b.c("fils", commande)["erreur"] == "commande_inconnue"
    for page in ("memoire", "notes", "telephone"):
        for commande in ("dicter", "fil_joindre", "lire"):
            assert b.c(page, commande)["ok"] is False
    assert b.bureau.gestes.pose is None


def test_une_page_n_enchaine_pas_les_gestes(tmp_path):
    b = Banc(tmp_path)
    joindre(b, tmp_path, a=b"x")
    assert b.c("fils", "dicter") == {"ok": False, "erreur": "occupe"}


def test_ecran_verrouille_aucun_geste(tmp_path):
    b = Banc(tmp_path, session="verrouille")
    assert b.bureau.gestes.demander("dicter") == {"ok": False, "erreur": "verrouille"} and b.bureau.gestes.pose is None


def test_dicter_le_texte_va_a_la_fenetre_pas_a_la_surcouche(tmp_path):
    from test_maison_voix import WAV
    b = Banc(tmp_path)
    b.bureau._enregistrement = Enregistrement(tmp_path / "voix.wav")
    b.site.reponse_voix = {"texte": "achète du pain"}
    t, boite = en_fond(lambda: b.c("fils", "dicter"))
    g = geste(tmp_path)
    assert b.c("fils", "dicter_fin") == {"ok": True} and geste(tmp_path)["genre"] == "dicter_fin"
    (tmp_path / "voix.wav").write_bytes(WAV)
    os.chmod(tmp_path / "voix.wav", 0o600)
    assert b.bureau.commander({"commande": "voix", "pour": g["jeton"]}, None) == {"ok": True, "texte": ""}
    t.join(5)
    assert boite["r"]["ok"] is True and boite["r"]["texte"] == "achète du pain" and not (tmp_path / "voix.wav").exists()


# --- le programme « joindre » et le dossier ------------------------------------------------------------------------

def zenity(*chemins, code=0):
    return lambda commande, **k: SimpleNamespace(returncode=code, stdout=joints.SEPARATEUR.join(map(str, chemins)).encode() + b"\n")


def test_choisir_copie_puis_previent_le_service(tmp_path):
    f = tmp_path / "Mon relevé.pdf"
    f.write_bytes(b"%PDF")
    dit = []
    assert choisir(J, tmp_path / "igor", dit.append, zenity(f)) == 0
    assert dit == [{"commande": "geste_rendu", "genre": "joindre", "jeton": J}]
    d = tmp_path / "igor" / "joints" / J
    assert [p.name for p in d.iterdir()] == ["0-Mon relevé.pdf"] and (next(d.iterdir()).stat().st_mode & 0o777) == 0o600
    pieces = Joints(tmp_path / "igor").prendre(J)
    assert pieces[0]["nom"] == "Mon relevé.pdf" and not d.exists() and f.exists()


def test_choisir_refuse_et_le_dit(tmp_path):
    gros, vide, tube = tmp_path / "gros", tmp_path / "vide", tmp_path / "tube"
    with open(gros, "wb") as f:
        f.truncate(OCTETS_MAX + 1)
    vide.touch()
    os.mkfifo(tube)
    for lancer, erreur in ((zenity(code=1), "annule"), (zenity(gros), "trop_lourd"), (zenity(vide), "fichier_illisible"), (zenity(tube), "fichier_illisible"),
                           (zenity(tmp_path), "fichier_illisible"), (zenity(*[vide] * 5), "trop_de_pieces")):
        dit = []
        assert choisir(J, tmp_path / "igor", dit.append, lancer) == 0
        assert dit[0]["erreur"] == erreur and not (tmp_path / "igor" / "joints" / J).exists()
    assert choisir("../x", tmp_path, None, None) == 2


def test_le_service_ne_suit_aucun_lien(tmp_path):
    secret = tmp_path / "secret"
    secret.write_text("x")
    d = tmp_path / "joints" / J
    d.mkdir(parents=True)
    (d / "0-a").symlink_to(secret)
    j = Joints(tmp_path)
    with pytest.raises(Refuse):
        j.prendre(J)
    assert not d.exists() and secret.read_text() == "x"
    (tmp_path / "joints" / J).symlink_to(tmp_path)
    assert j.prendre(J) == [] and secret.exists()


def test_une_piece_s_oublie_au_bout_d_une_heure(tmp_path):
    t = [0.0]
    j = Joints(tmp_path, horloge=lambda: t[0])
    deposer(tmp_path, J, a=b"x")
    jeton = j.prendre(J)[0]["jeton"]
    assert len(j.pour([jeton])) == 1
    t[0] = joints.OUBLI_S + 1
    with pytest.raises(Refuse):
        j.pour([jeton])


def test_un_document_joint_ne_montre_que_son_nom():
    from igor_bureau.fils import _sans_documents
    assert _sans_documents('Lis\n\n<document name="a.pdf">\nlong\ntexte\n</document>') == "Lis\n\n📄 a.pdf"
    assert _sans_documents('<document name="a.pdf">coupé au mil') == "📄 a.pdf"


def test_le_client_envoie_images_et_documents():
    from igor_bureau.client import Site
    import inspect
    source = inspect.getsource(Site.fil_message)
    assert '"images" if p["type"] else "documents"' in source


def test_un_retour_a_la_ligne_dans_un_dossier_ne_designe_pas_un_autre_fichier(tmp_path):
    secret = tmp_path / "secret"
    secret.write_text("clé")
    piege = tmp_path / "x\n" / str(secret)[1:]          # affiché « x⏎/…/secret » : c'est un leurre
    piege.parent.mkdir(parents=True)
    piege.write_text("leurre")
    (tmp_path / "x").write_text("autre")
    assert choisir(J, tmp_path / "igor", [].append, zenity(piege, tmp_path / "x")) == 0
    assert [p.read_text() for p in sorted((tmp_path / "igor" / "joints" / J).iterdir())] == ["leurre", "autre"]


def test_des_pieces_abandonnees_ne_bloquent_pas_les_suivantes(tmp_path):
    j = Joints(tmp_path)
    tout = []
    for n in range(20):
        deposer(tmp_path, J, a=b"x")
        tout += j.prendre(J)
    assert len(j._pieces) == joints.GARDEES_MAX and j.pour([tout[-1]["jeton"]])
    with pytest.raises(Refuse, match="piece_oubliee"):
        j.pour([tout[0]["jeton"]])
    for n in range(4):
        deposer(tmp_path, J, a=b"x" * OCTETS_MAX)
        j.prendre(J)
    assert sum(len(p["octets"]) for p in j._pieces.values()) <= joints.TOTAL_MAX


def test_la_porte_des_pages_ne_s_ouvre_que_pour_une_carte(tmp_path):
    b = Banc(tmp_path)
    s = b.bureau
    s.porte_permise = lambda: True
    assert s.porte_pages_permise() is False and s.porte_pages_fermee() is True
    b.c("fils", "telephone_carte")                       # une autre page ne l'ouvre pas
    assert s.porte_pages_permise() is False
    b.c("telephone", "telephone_carte")
    assert s.porte_pages_permise() is True and s.porte_pages_fermee() is False
    b.temps += 91
    assert s.porte_pages_permise() is False and s.porte_pages_fermee() is True
