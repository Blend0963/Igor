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
from igor_fenetre.pont_pages import ANNULE, CONFIRMEES, FORMES, OCCUPE, PontPages  # noqa: E402
from test_fenetre_pont import FauxService  # noqa: E402

FIL = "11111111-1111-4111-8111-111111111111"
DOSSIER = FENETRE / "page" / "pages"
TABLE = table.lire(str(DOSSIER))


def test_la_table_est_fermee_et_c_est_celle_du_service():
    brut = json.loads((DOSSIER / "pages.json").read_text(encoding="utf-8"))
    pages = [p for p in brut if "document" in p]
    assert {p["nom"]: tuple(p["commandes"]) for p in pages} == PAGES
    for p in brut:
        assert set(p) in ({"nom", "libelle", "groupe", "document", "commandes"}, {"nom", "libelle", "groupe", "renvoi"})
        assert re.fullmatch(r"[a-z]{3,12}", p["nom"]) and p["groupe"] in ("Maison", "Dehors", "Igor", "Vous", "Système")
    assert [p["nom"] for p in brut if "renvoi" in p] == ["maison", "parler"]
    assert TABLE.documents == {p["document"]: p["nom"] for p in pages} and all(d == n + ".html" for d, n in TABLE.documents.items())
    assert set(FORMES) == {c for p in pages for c in p["commandes"]}
    # Aucune commande de Maison dans une page, et l'inverse ; ni session, ni parler, ni la voix.
    assert not set(FORMES) & (set(DE_MAISON) | {"session", "parler", "voix", "etat"})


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


def test_la_ligne_de_commande():
    lire = lambda *a: arguments.lire_tout(list(a), TABLE.documents.values())  # noqa: E731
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


def pont(tmp_path, lignes=({"ok": True},), confirmer=None):
    service = FauxService(tmp_path, list(lignes))
    return service, PontPages(service.chemin, TABLE.commandes, confirmer=confirmer)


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
    ("couts.html", {"commande": "couts_alerte", "eur": "15"}), ("reglages.html", {"commande": "reglages", "valeur": "x"}), ("telephone.html", {"commande": "telephone", "position": "oui"}),
    ("agenda.html", {"commande": "agenda_ajouter", "titre": "x", "debut": "2026-12-28", "repetition": {}}), ("bourse.html", {"commande": "bourse_suivre", "valeurs": "x"}),
])
def test_des_arguments_hors_forme_sont_refuses_sans_toucher_la_prise(tmp_path, document, demande):
    service, p = pont(tmp_path)
    assert p.demander(json.dumps(demande), document) == REFUS and service.recues == []


def test_supprimer_un_fil_ne_part_qu_apres_l_accord_donne_hors_de_la_page(tmp_path):
    assert CONFIRMEES == {"fil_supprimer", "memoire_effacer_confirmer"}
    demande = json.dumps({"commande": "fil_supprimer", "id": FIL})
    vus = []
    for reponse in (False, None, "oui", 1, "EFFACER"):
        service, p = pont(tmp_path / str(len(vus)), confirmer=lambda c, r=reponse: vus.append(c) or r) if (tmp_path / str(len(vus))).mkdir() is None else None
        assert p.demander(demande, "fils.html") == ANNULE and service.recues == []
    assert vus == ["fil_supprimer"] * 5
    service, p = pont(tmp_path)                       # sans fenêtre de confirmation du tout : rien ne part
    assert p.demander(demande, "fils.html") == ANNULE and service.recues == []
    service, p = pont(tmp_path / "oui", confirmer=lambda c: True) if (tmp_path / "oui").mkdir() is None else None
    assert json.loads(p.demander(demande, "fils.html")) == {"ok": True}
    assert recue(service) == {"commande": "fil_supprimer", "id": FIL, "accord": True, "page": "fils"}
    # L'accord ne peut pas venir de la page.
    n = len(service.recues)
    assert p.demander(json.dumps({"commande": "fil_supprimer", "id": FIL, "accord": True}), "fils.html") == REFUS and len(service.recues) == n


def test_tout_effacer_le_mot_est_tape_dans_la_fenetre_de_l_hote_jamais_fourni_par_la_page(tmp_path):
    for i, tape in enumerate((None, False, True, "", "effacer", "EFFACER ", "OUI")):
        (tmp_path / str(i)).mkdir()
        service, p = pont(tmp_path / str(i), confirmer=lambda c, t=tape: t)
        assert p.demander('{"commande":"memoire_effacer_confirmer"}', "memoire.html") == ANNULE and service.recues == []
    service, p = pont(tmp_path, confirmer=lambda c: "EFFACER")
    assert p.demander('{"commande":"memoire_effacer_confirmer","mot":"EFFACER"}', "memoire.html") == REFUS and service.recues == []
    assert json.loads(p.demander('{"commande":"memoire_effacer_confirmer"}', "memoire.html")) == {"ok": True}
    assert recue(service) == {"commande": "memoire_effacer_confirmer", "mot": "EFFACER", "page": "memoire"}
    # La première demande (le compte des souvenirs) ne demande rien à personne et ne porte aucun mot.
    service.recues.clear()
    p.demander('{"commande":"memoire_effacer"}', "memoire.html")
    assert recue(service) == {"commande": "memoire_effacer", "page": "memoire"}


def test_une_seule_confirmation_a_la_fois(tmp_path):
    import threading
    entree, sortie = threading.Event(), threading.Event()

    def confirmer(commande):
        entree.set()
        sortie.wait(5)
        return True

    service, p = pont(tmp_path, confirmer=confirmer)
    demande = json.dumps({"commande": "fil_supprimer", "id": FIL})
    fil = threading.Thread(target=lambda: p.demander(demande, "fils.html"))
    fil.start()
    assert entree.wait(5)
    assert p.demander(demande, "fils.html") == OCCUPE
    sortie.set()
    fil.join(5)
    assert len(service.recues) == 1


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
