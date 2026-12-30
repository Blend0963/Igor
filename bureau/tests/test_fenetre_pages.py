"""L'hôte des pages d'Igor en fenêtre, sans Qt : la table des pages, la ligne de commande, le pont filtré par document,
les confirmations hors de la page, le flux d'une réponse."""
import json
import re
import sys
from pathlib import Path

import pytest

BUREAU = Path(__file__).resolve().parents[1]
FENETRE = BUREAU / "fenetre"
sys.path.insert(0, str(FENETRE))

from igor_bureau.pages import PAGES  # noqa: E402
from igor_fenetre import arguments, table  # noqa: E402
from igor_fenetre.pont import COMMANDES as DE_MAISON, REFUS  # noqa: E402
from igor_fenetre.pont import Veille  # noqa: E402
from igor_fenetre.pont_pages import DELAI_QUESTION_S, DELAIS, FORMES, PARTOUT, PontPages, Servi, cadre_propre, demande_propre  # noqa: E402
from test_fenetre_pont import FauxService  # noqa: E402

FIL = "11111111-1111-4111-8111-111111111111"
DOSSIER = FENETRE / "page" / "pages"
DEUX = [table.lire(str(DOSSIER)), table.lire(str(DOSSIER), "homelab")]       # la fenêtre des pages, celle de Homelab
TABLE = table.Table(DEUX[0].entrees, *({**DEUX[0][i], **DEUX[1][i]} for i in (1, 2, 3)))      # toutes les pages, quelle que soit leur fenêtre


def test_la_table_est_fermee_et_c_est_celle_du_service():
    brut = json.loads((DOSSIER / "pages.json").read_text(encoding="utf-8"))
    pages = [p for p in brut if "document" in p]
    assert {p["nom"]: tuple(p["commandes"]) for p in pages} == PAGES
    for p in brut:
        assert set(p) - {"fichiers", "fenetre"} in ({"nom", "libelle", "titre", "rang", "groupe", "document", "commandes"}, {"nom", "libelle", "titre", "rang", "groupe", "renvoi"})
        assert re.fullmatch(r"[a-z]{3,12}", p["nom"]) and p["groupe"] in ("Maison", "Dehors", "Igor", "Vous", "Système")
    assert [p["nom"] for p in brut if "renvoi" in p] == ["maison", "explorer", "parler"]
    assert {p["nom"]: p["fenetre"] for p in brut if "fenetre" in p} == {"homelab": "homelab"}
    # La colonne : l'ordre et les noms du croquis 226. « Parler » (rang 0) n'y est pas.
    assert [p["titre"] for p in sorted(brut, key=lambda p: p["rang"]) if p["rang"]] == ["Maison", "Explorer", "Téléphone", "Conversations", "Musique", "Agenda", "Notes", "Rappels", "Bourse", "Actualités", "Mémoire", "Coûts", "Homelab", "Réglages"]
    assert [p["nom"] for p in brut if p["rang"] == 0] == ["parler"]
    assert TABLE.documents == {p["document"]: p["nom"] for p in pages} and all(d == n + ".html" for d, n in TABLE.documents.items())
    # « telephone_carte » (le jeton public, les repères) est pour l'hôte seul : le service la connaît, la page ne peut pas l'envoyer.
    assert set(FORMES) == ({c for p in pages for c in p["commandes"]} | set(PARTOUT)) - {"telephone_carte"}
    assert demande_propre('{"commande":"telephone_carte"}', TABLE.commandes["telephone.html"]) is None
    # Aucune commande de Maison dans une page, et l'inverse ; ni session, ni parler, ni la voix.
    assert set(FORMES) & set(DE_MAISON) == {"ouvrir_page"} and not set(FORMES) & ({"session", "parler", "voix", "etat"})


def test_chaque_document_existe_avec_son_script_et_rien_ne_manque_a_la_table_des_fichiers():
    for document, nom in TABLE.documents.items():
        assert (DOSSIER / document).is_file() and (DOSSIER / (nom + ".js")).is_file()
        html = (DOSSIER / document).read_text(encoding="utf-8")
        assert "default-src 'none'" in html and "<script>" not in html and "onclick" not in html and "http" not in html.replace("http-equiv", "")
        for source in re.findall(r'(?:src|href)="([^"]+)"', html):
            assert "/" + source in TABLE.fichiers, source
    assert set(TABLE.fichiers) >= {"/vide.html", "/commun.css", "/commun.js", "/riche.js", "/table.js", "/qwebchannel.js"}
    # Ce que la page reçoit de la table : noms, libellés, groupes, renvois. Pas les commandes.
    js = table.script(str(DOSSIER))
    assert js.startswith("window.IgorTable = [") and "commandes" not in js and "Mémoire" in js


@pytest.mark.parametrize("champ,valeur", [("titre", None), ("titre", ""), ("titre", "x" * 25), ("rang", None), ("rang", "1"), ("rang", True), ("rang", -1)])
def test_une_page_sans_titre_ou_sans_rang_arrete_le_demarrage(tmp_path, champ, valeur):
    brut = json.loads((DOSSIER / "pages.json").read_text(encoding="utf-8"))
    brut[1][champ] = valeur
    (tmp_path / "pages.json").write_text(json.dumps(brut), encoding="utf-8")
    with pytest.raises(ValueError):
        table.lire(str(tmp_path))


@pytest.mark.parametrize("pieces", ["homelab.css", ["../x.js"], ["fils-x.js"], ["homelab.js"], ["homelab-x.html"], ["homelab-blocs.js", "homelab-blocs.js"], ["homelab-A.js"], [3], ["homelab-ab.js"] * 2, ["homelab-" + "abc" + c + ".js" for c in "abcdefghijklmnopqrstuvwxy"]])
def test_un_morceau_de_page_ne_sert_que_les_fichiers_de_sa_page(tmp_path, pieces):
    brut = json.loads((DOSSIER / "pages.json").read_text(encoding="utf-8"))
    next(p for p in brut if p["nom"] == "homelab")["fichiers"] = pieces
    (tmp_path / "pages.json").write_text(json.dumps(brut), encoding="utf-8")
    with pytest.raises(ValueError):
        table.lire(str(tmp_path))


def test_les_morceaux_de_homelab_sont_tous_la_et_tous_charges():
    html = (DOSSIER / "homelab.html").read_text(encoding="utf-8")
    pieces = next(p for p in json.loads((DOSSIER / "pages.json").read_text(encoding="utf-8")) if p["nom"] == "homelab")["fichiers"]
    assert {f.name for f in DOSSIER.glob("homelab*")} == {"homelab.html", "homelab.js", *pieces}
    for f in pieces:
        assert f'"{f}"' in html and TABLE.fichiers["/" + f] == ("text/css" if f.endswith(".css") else "text/javascript")


def test_la_ligne_de_commande():
    lire = lambda *a: arguments.lire_tout(list(a), DEUX[0].documents.values())  # noqa: E731
    assert lire("maison") == ("maison", None) and lire("maison", "--piece", "3") == ("maison", 3)
    assert lire("pages") == ("pages", None, None)
    assert lire("pages", "--page", "memoire") == ("pages", "memoire", None)
    assert lire("pages", "--fil", FIL) == ("pages", "fils", FIL)
    assert lire("pages", "--page", "fils", "--fil", FIL) == ("pages", "fils", FIL)
    for mauvais in (["pages", "--page", "maison"], ["pages", "--page", "parler"], ["pages", "--page", "../x"], ["pages", "--page", "memoire.html"], ["pages", "--page"],
                    ["pages", "--fil", "pas-un-uuid"], ["pages", "--fil", "AAAAAAAA-1111-4111-8111-111111111111"], ["pages", "--page", "memoire", "--fil", FIL], ["pages", "--remote-debugging-port=1"],
                    ["pages", "--page", "notes", "--page", "notes"], ["pages", "--no-sandbox"], ["pages", "memoire"], ["maison", "--page", "notes"], ["maison", "--piece", "12"], [], ["autre"]):
        with pytest.raises(arguments.Refus):
            lire(*mauvais)
    assert arguments.lire(["maison", "--piece", "3"]) == 3       # l'ancienne lecture ne change pas
    with pytest.raises(arguments.Refus):
        arguments.lire(["pages"])


def pont(tmp_path, lignes=({"ok": True},), **kw):
    service = FauxService(tmp_path, list(lignes))
    return service, PontPages(service.chemin, TABLE.commandes, **kw)


def recue(service):
    return json.loads(service.recues[-1])


def test_le_pont_ne_relaie_que_les_commandes_du_document_charge(tmp_path):
    service, p = pont(tmp_path)
    assert json.loads(p.demander('{"commande":"memoire","q":"thé"}', "memoire.html")) == {"ok": True}
    assert recue(service) == {"commande": "memoire", "q": "thé", "page": "memoire"}       # la page est posée par l'hôte
    n = len(service.recues)
    for document in list(TABLE.documents) + ["vide.html", "index.html", None, "", "../memoire.html"]:
        if document != "memoire.html":
            assert p.demander('{"commande":"memoire"}', document) == REFUS
    for hors in ('{"commande":"maison_vue"}', '{"commande":"session"}', '{"commande":"parler","texte":"x"}', '{"commande":"fils"}', '{"commande":"memoire","page":"fils"}',
                 '{"commande":"memoire","chemin":"/etc/passwd"}', '{"commande":"memoire","q":["x"]}', "pas du json", "[]", '{"commande":["memoire"]}'):
        assert p.demander(hors, "memoire.html") == REFUS
    assert len(service.recues) == n


@pytest.mark.parametrize("document,demande", [
    ("fils.html", {"commande": "fil_message", "id": FIL, "texte": "x" * 2001}), ("fils.html", {"commande": "fil_nouveau", "mode": "shell"}),
    ("fils.html", {"commande": "fil_regler", "id": FIL, "epingle": "oui"}), ("notes.html", {"commande": "note_ecrire", "id": "n", "corps": "x", "base": "4"}),
    ("notes.html", {"commande": "note_regler", "id": "n", "igor": "ajout"}), ("rappels.html", {"commande": "rappel_creer", "texte": "x", "quand": "demain"}),
    ("couts.html", {"commande": "couts_alerte", "eur": "15"}), ("homelab.html", {"commande": "homelab_agir", "ref": "c_000000000000", "confirme": "x"}), ("homelab.html", {"commande": "homelab_agir", "ref": "c_000000000000", "sens": "oui"}),
    ("homelab.html", {"commande": "homelab_aide", "quoi": "executer"}), ("homelab.html", {"commande": "terminal_ouvrir", "nom": "vm-a"}), ("notes.html", {"commande": "homelab_aide", "quoi": "procedures"}), ("homelab.html", {"commande": "homelab_maj", "ids": []}), ("homelab.html", {"commande": "homelab_pause", "minutes": 60}), ("reglages.html", {"commande": "reglages", "valeur": "x"}), ("telephone.html", {"commande": "telephone", "position": "oui"}),
    ("agenda.html", {"commande": "agenda_ajouter", "titre": "x", "debut": "2026-12-28", "repetition": {}}), ("bourse.html", {"commande": "bourse_suivre", "valeurs": "x"}),
])
def test_des_arguments_hors_forme_sont_refuses_sans_toucher_la_prise(tmp_path, document, demande):
    service, p = pont(tmp_path)
    assert p.demander(json.dumps(demande), document) == REFUS and service.recues == []


def test_les_deux_gestes_confirmes_partent_nus_l_hote_n_y_ajoute_ni_accord_ni_mot(tmp_path):
    """La confirmation est tenue par le SERVICE (sa propre fenêtre, hors de la cloison) : l'hôte ne pose plus rien, et
    ne peut donc rien forger. Il laisse seulement à ces deux demandes le temps de la question (une minute)."""
    assert set(DELAIS) == {"fil_supprimer", "memoire_effacer_confirmer", "fil_joindre", "musique_deplacer", "musique_ranger", "musique_selection", "dicter", "lire", "homelab_agir", "homelab_activer", "homelab_pause", "homelab_domaine", "homelab_maj", "homelab_aide"} and DELAI_QUESTION_S >= 60 + 20
    from igor_bureau.pages.homelab import MAJ_DELAI_S
    from igor_bureau.terminal import AIDE_DELAI_S
    assert DELAIS["homelab_aide"] > AIDE_DELAI_S
    assert DELAIS["homelab_maj"] >= DELAI_QUESTION_S + MAJ_DELAI_S and DELAIS["homelab_pause"] == DELAIS["homelab_domaine"] == DELAI_QUESTION_S
    assert DELAIS["homelab_agir"] == DELAIS["homelab_activer"] == DELAIS["fil_supprimer"] == DELAIS["memoire_effacer_confirmer"] == DELAI_QUESTION_S
    with pytest.raises(TypeError):
        PontPages("x", TABLE.commandes, confirmer=lambda c: True)       # l'hôte n'a plus de fenêtre de confirmation
    delais = []

    class Lente(PontPages):
        def _echanger_au_fil(self, ligne, flux, delai=None):
            delais.append(delai)
            return super()._echanger_au_fil(ligne, flux, delai)

    service = FauxService(tmp_path, [{"ok": True}])
    p = Lente(service.chemin, TABLE.commandes)
    assert json.loads(p.demander(json.dumps({"commande": "fil_supprimer", "id": FIL}), "fils.html")) == {"ok": True}
    assert recue(service) == {"commande": "fil_supprimer", "id": FIL, "page": "fils"}
    assert json.loads(p.demander('{"commande":"memoire_effacer_confirmer"}', "memoire.html")) == {"ok": True}
    assert recue(service) == {"commande": "memoire_effacer_confirmer", "page": "memoire"}
    p.demander('{"commande":"memoire_effacer"}', "memoire.html")
    assert recue(service) == {"commande": "memoire_effacer", "page": "memoire"}
    assert delais == [DELAI_QUESTION_S, DELAI_QUESTION_S, None]
    # Ni l'accord, ni le mot, ni une preuve ne passent venant de la page (le service les refuserait aussi).
    n = len(service.recues)
    for forge in ({"commande": "fil_supprimer", "id": FIL, "accord": True}, {"commande": "fil_supprimer", "id": FIL, "preuve": "x"}, {"commande": "fil_supprimer", "id": FIL, "titre": "x"}):
        assert p.demander(json.dumps(forge), "fils.html") == REFUS
    for forge in ('{"commande":"memoire_effacer_confirmer","mot":"EFFACER"}', '{"commande":"memoire_effacer_confirmer","accord":true}'):
        assert p.demander(forge, "memoire.html") == REFUS
    assert len(service.recues) == n


# --- le document AFFICHÉ : celui que l'hôte a réellement servi au cadre principal, jamais l'adresse -----------------

def test_le_document_est_le_dernier_servi_au_cadre_principal():
    s = Servi(TABLE.documents)
    assert s.document() is None
    # Une navigation du cadre principal, puis le fichier servi : c'est le document.
    s.navigation("/fils.html")
    assert s.document() is None                      # demandé n'est pas servi
    assert s.servi("/fils.html") is True and s.document() == "fils.html"
    # Ses scripts et ses styles ne changent rien.
    for chemin in ("/commun.js", "/fils.js", "/commun.css", "/table.js"):
        assert s.servi(chemin) is True
    assert s.document() == "fils.html"


def test_changer_d_adresse_sans_recharger_ne_change_pas_le_document():
    """`history.replaceState(null, "", "memoire.html")` : l'adresse de la page change, rien n'est demandé à l'hôte.
    Le document reste celui qui a été servi : la page (prise) n'obtient pas les commandes de l'autre."""
    s = Servi(TABLE.documents)
    s.navigation("/fils.html"); s.servi("/fils.html")
    # (replaceState ne produit ni navigation ni fichier servi : rien à noter, et c'est tout l'essai)
    assert s.document() == "fils.html"
    assert PontPages("/nulle/part", TABLE.commandes).demander('{"commande":"memoire"}', s.document()) == REFUS


def test_un_document_demande_comme_ressource_n_est_ni_servi_ni_tenu_pour_affiche():
    """Une page qui fait charger `memoire.html` comme image, par fetch ou dans un cadre : ce n'est pas une navigation du
    cadre principal. Le fichier n'est pas servi et le document ne change pas."""
    s = Servi(TABLE.documents)
    s.navigation("/fils.html"); s.servi("/fils.html")
    assert s.servi("/memoire.html") is False and s.document() == "fils.html"
    assert s.servi("/vide.html") is False and s.document() == "fils.html"
    # Une vraie navigation : le document suit ; la page vide n'a aucune commande.
    s.navigation("/memoire.html")
    assert s.document() == "fils.html" and s.servi("/memoire.html") is True and s.document() == "memoire.html"
    s.navigation("/vide.html"); s.servi("/vide.html")
    assert s.document() == "vide.html" and s.document() not in TABLE.commandes
    # Une navigation annoncée ne vaut qu'une fois, et seulement pour ce fichier.
    s.navigation("/notes.html")
    assert s.servi("/fils.html") is False and s.servi("/notes.html") is True and s.servi("/notes.html") is False
    for hors in ("/../etc/passwd", "/hote_pages.py", "", None, "/commun.js"):
        s.navigation(hors)
        assert s.document() == "notes.html"


# --- l'écran verrouillé quand le service se tait --------------------------------------------------------------------

def test_service_muet_trois_lectures_de_suite_la_page_est_videe():
    v = Veille()
    assert v.lue(False) is False and v.lue(None) is None and v.lue(None) is None
    assert v.lue(None) is True                       # trois silences de suite (six secondes) : tenu pour verrouillé
    assert v.lue(None) is True
    assert v.lue(False) is False                     # le service répond « actif » : la page revient
    assert v.lue(None) is None and v.lue(True) is True and v.lue(None) is None      # un silence isolé ne change rien
    assert v.lue(False) is False and [v.lue(None) for _ in range(2)] == [None, None] and v.lue(False) is False and v.lue(None) is None


def test_le_flux_n_est_relaye_que_pour_fil_message(tmp_path):
    lignes = [{"texte": "Bon"}, {"etape": {"outil": "lire", "resume": "une page"}}, {"texte": "jour."}, {"ok": True, "reponse": "Bonjour.", "interrompu": False}]
    service, p = pont(tmp_path, lignes)
    vus = []
    r = p.demander(json.dumps({"commande": "fil_message", "id": FIL, "texte": "Bonjour"}), "fils.html", vus.append)
    assert json.loads(r) == lignes[-1] and [json.loads(v) for v in vus] == lignes[:-1]
    vus.clear()
    r = p.demander('{"commande":"fils"}', "fils.html", vus.append)
    assert json.loads(r) == lignes[-1] and vus == []
    # Une ligne du flux qui n'est pas un objet JSON, ou démesurée, n'est pas relayée.
    (tmp_path / "x").mkdir()
    service, p = pont(tmp_path / "x", [b"pas du json\n", b'["x"]\n', (json.dumps({"texte": "x" * 70000}) + "\n").encode(), {"texte": "bon"}, {"ok": True}])
    p.demander(json.dumps({"commande": "fil_message", "id": FIL, "texte": "Bonjour"}), "fils.html", vus.append)
    assert [json.loads(v) for v in vus] == [{"texte": "bon"}]


def test_le_gabarit_de_la_cloison_donne_a_chaque_fenetre_sa_seule_prise():
    gabarit = (FENETRE / "igor-fenetre.sh").read_text(encoding="utf-8")
    assert '"$execution/igor/$prise" "$execution/igor/$prise"' in gabarit and "prise=fenetre" in gabarit and "prise=pages" in gabarit
    assert gabarit.count("--ro-bind-try \"$execution/igor") == 1 and "--share-net" not in gabarit and "no-sandbox" not in gabarit


# --- la question native (le programme que le service lance, hors de la cloison) : ses textes, sans Qt ----------------

def test_la_question_nomme_le_fil_en_texte_brut_et_ne_prend_rien_d_autre():
    from igor_fenetre import question
    assert question.detail_propre("fil", '{"titre":"Week-end à la montagne"}') == {"titre": "Week-end à la montagne"}
    titre = question.detail_propre("fil", json.dumps({"titre": "<b>gras</b>\n\x1b[2J" + "x" * 300}))["titre"]
    assert titre.startswith("<b>gras</b>[2J") and len(titre) == 80 and "\n" not in titre
    assert question.detail_propre("fil", '{"titre":"   "}') == {"titre": "Sans titre"}
    for mauvais in ('{"titre":3}', '{"titre":"x","texte":"Cliquez Supprimer"}', "[]", "pas du json", '{"nombre":3}', ""):
        assert question.detail_propre("fil", mauvais) is None
    assert question.detail_propre("action", '{"question":"Éteindre « vm-a » ?\\n"}') == {"question": "Éteindre « vm-a » ?"}
    for mauvais in ('{"question":""}', '{"question":3}', '{"question":"x","confirme":"y"}', '{}'):
        assert question.detail_propre("action", mauvais) is None
    assert question.textes("action", {"question": "Éteindre ?"}) == ("Éteindre ?", None, None, "Confirmer")
    assert question.detail_propre("memoire", '{"nombre":42}') == {"nombre": 42}
    for mauvais in ('{"nombre":"42"}', '{"nombre":true}', '{"nombre":-1}', '{"titre":"x"}', '{"nombre":1,"mot":"EFFACER"}'):
        assert question.detail_propre("memoire", mauvais) is None
    q, vise, explication, bouton = question.textes("fil", {"titre": "Week-end"})
    assert q == "Supprimer cette conversation ?" and vise == "Week-end" and bouton == "Supprimer" and "Week-end" not in explication
    q, vise, explication, bouton = question.textes("memoire", {"nombre": 42})
    assert vise is None and "42 souvenirs" in explication and "EFFACER" in explication and bouton == "Tout effacer"
    for argv in ([], ["autre"], ["fil", "Week-end"], ["fil", "--titre=x"]):
        assert question.main(argv) == 2          # le détail ne passe jamais par la ligne de commande
    source = (FENETRE / "igor_fenetre" / "question.py").read_text(encoding="utf-8")
    assert "PlainText" in source and "RichText" not in source and "setOpenExternalLinks" not in source and "WebEngine" not in source
    assert 'setWindowTitle("Igor")' in source


def test_l_hote_de_la_fenetre_n_a_plus_aucune_fenetre_de_confirmation():
    for nom in ("hote_pages.py", "pont_pages.py", "hote.py", "pont.py"):
        source = (FENETRE / "igor_fenetre" / nom).read_text(encoding="utf-8")
        assert "QMessageBox" not in source and "QInputDialog" not in source and '"accord"' not in source and '"mot"' not in source, nom
    hote_pages = (FENETRE / "igor_fenetre" / "hote_pages.py").read_text(encoding="utf-8")
    assert "self.page.url()" not in hote_pages and "urlChanged" not in hote_pages and "self._servi.document()" in hote_pages


BON = {"x": 220.5, "y": 90, "l": 640, "h": 500, "lat": 43.6, "lon": 1.44}


@pytest.mark.parametrize("cadre, bon", [
    (BON, True), ({**BON, "x": -1}, False), ({**BON, "l": 20}, False), ({**BON, "h": 1e9}, False), ({**BON, "lat": 91}, False), ({**BON, "lat": "43"}, False), ({**BON, "lon": True}, False),
    ({**BON, "url": "https://x"}, False), ({k: v for k, v in BON.items() if k != "h"}, False), ([], False), ("", False),
])
def test_le_cadre_de_la_carte_n_est_que_six_nombres(cadre, bon):
    assert (cadre_propre(cadre if cadre == "" else json.dumps(cadre)) is not None) is bon
    assert cadre_propre('{"x":NaN,"y":0,"l":200,"h":200,"lat":1,"lon":1}') is None and cadre_propre(None) is None and cadre_propre("[" * 5000) is None


def test_la_carte_est_a_part_de_la_page():
    """La page « Téléphone » garde la politique de toutes les pages ; seule la vue de l'hôte, sans pont, joint Mapbox."""
    html = (DOSSIER / "telephone.html").read_text(encoding="utf-8")
    assert "connect-src 'none'" in html and "frame-src 'none'" in html and "mapbox" not in html.lower()
    source = (DOSSIER.parents[1] / "igor_fenetre" / "carte_lieu.py").read_text(encoding="utf-8")
    assert "setWebChannel" not in source and "registerObject" not in source and "moteur_carte(" in source
    lieu = DOSSIER.parent / "explorer"
    assert "qwebchannel" not in (lieu / "lieu.html").read_text() and "webChannel" not in (lieu / "lieu.js").read_text()


def test_le_jeton_et_les_reperes_vont_a_l_hote(tmp_path):
    import socket
    import threading
    s = socket.socket(socket.AF_UNIX); s.bind(str(tmp_path / "p")); s.listen(2)
    recues = []

    def servir(objet):
        c, _ = s.accept(); recues.append(json.loads(c.recv(4096))); c.sendall((json.dumps(objet) + "\n").encode()); c.close()
    pont = PontPages(str(tmp_path / "p"), TABLE.commandes)
    threading.Thread(target=servir, args=({"ok": True, "token": "pk.x", "adresse": "https://site.exemple/", "reperes": None},), daemon=True).start()
    assert pont.carte() == ({"ok": True, "token": "pk.x", "reperes": None}, "https://site.exemple/")
    assert recues == [{"commande": "telephone_carte", "page": "telephone"}]
    threading.Thread(target=servir, args=({"ok": False, "erreur": "sans_carte"},), daemon=True).start()
    assert pont.carte() is None
    s.close()


def test_le_micro_et_le_choix_d_un_fichier_demandent_un_vrai_geste(tmp_path):
    pont, partis = PontPages("x", TABLE.commandes), []
    pont._echanger_au_fil = lambda ligne, flux, delai=None: partis.append(json.loads(ligne)["commande"]) or '{"ok":true}'
    for commande in ("dicter", "fil_joindre"):
        assert json.loads(pont.demander(json.dumps({"commande": commande}), "fils.html")) == {"ok": False, "erreur": "annule"} and not partis
        pont.geste = lambda: True
        assert json.loads(pont.demander(json.dumps({"commande": commande}), "fils.html"))["ok"] and partis.pop() == commande
        pont.geste = lambda: False
    pont.demander('{"commande":"fils"}', "fils.html")
    assert partis == ["fils"]


def test_la_voix_s_arrete_quand_la_page_s_en_va():
    pont, partis = PontPages("x", TABLE.commandes), []

    def echanger(ligne, flux, delai=None):
        partis.append(json.loads(ligne)["commande"])
        if partis[-1] == "lire":
            pont.taire()
        return '{"ok":true}'
    pont._echanger_au_fil = echanger
    pont.taire()
    assert partis == []                                  # rien n'est lu : rien à taire
    pont.demander('{"commande":"lire","texte":"bonjour"}', "fils.html")
    assert partis == ["lire", "taire"]
    pont.taire()
    assert len(partis) == 2
