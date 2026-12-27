"""Les pages « Agenda », « Notes » et « Rappels » vues du service."""
import pytest

from igor_bureau.client import SiteErreur
from pages_banc import HOSTILE, Banc

OCC = {"id": "e1_1700000000000", "evenement": "e1", "calendrier": "c1", "titre": "Dentiste " + HOSTILE, "debut": 1700000000000, "fin": 1700003600000,
       "journee": False, "lieu": "Cabinet", "notes": "Prendre\nla carte", "alerteMin": 30, "recurrent": True, "enAttente": False, "lectureSeule": False, "chemin": "/dav/x"}


# --- Agenda -------------------------------------------------------------------------------------------------

def test_agenda_calendriers_sans_chemin_ni_jeton(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/agenda/calendriers", {"fuseau": "Europe/Paris", "alertes": True, "synchro": {"jeton": "x"},
                                                   "calendriers": [{"id": "c1", "nom": "Personnel", "couleur": "#e5323b", "sorte": "local", "ecriture": True, "montre": True, "defaut": True, "chemin": "/dav/secret"},
                                                                   {"id": "c2", "nom": "Travail", "couleur": "url(http://x)", "ecriture": "oui"}, {"id": "a/b", "nom": "x"}]})
    r = b.c("agenda", "agenda_calendriers")
    assert r == {"ok": True, "fuseau": "Europe/Paris", "calendriers": [
        {"id": "c1", "nom": "Personnel", "couleur": "#e5323b", "ecriture": True, "montre": True, "defaut": True},
        {"id": "c2", "nom": "Travail", "couleur": None, "ecriture": False, "montre": False, "defaut": False}]}


def test_agenda_jours_bornes_et_occurrences_reduites(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/agenda/evenements", {"fuseau": "Europe/Paris", "occurrences": [OCC] * 700 + [{"id": "../x"}]})
    r = b.c("agenda", "agenda", de="2026-12-01", a="2027-01-10")
    assert b.parti() == [("GET", "/site/app/agenda/evenements?de=2026-12-01&a=2027-01-10", None)]
    assert r["fuseau"] == "Europe/Paris" and len(r["occurrences"]) == 500
    o = r["occurrences"][0]
    assert set(o) == {"id", "evenement", "calendrier", "titre", "debut", "fin", "journee", "lieu", "notes", "alerteMin", "recurrent", "enAttente", "lectureSeule"}
    assert o["titre"].startswith("Dentiste ") and "\x1b" not in o["titre"] and o["notes"] == "Prendre\nla carte" and o["alerteMin"] == 30
    for de, a in (("2026-12-01", "2027-03-15"), ("2026-12-10", "2026-12-01"), ("2026-13-01", "2026-13-02"), ("demain", "2026-12-01"), ("2026-12-01", None), ("2026-12-01&tous=1", "2026-12-02")):
        assert b.c("agenda", "agenda", de=de, a=a) == {"ok": False, "erreur": "requete_invalide"}
    assert b.c("agenda", "agenda", de="2026-12-01", a="2026-12-02", tous=True) == {"ok": False, "erreur": "requete_invalide"}
    assert len(b.parti()) == 1
    b.pose("GET", "/site/app/agenda/evenements", {"fuseau": "../../etc", "occurrences": "x"})
    assert b.c("agenda", "agenda", de="2026-12-01", a="2026-12-02") == {"ok": True, "fuseau": "", "occurrences": []}


def test_agenda_ajouter_modifier_supprimer(tmp_path):
    b = Banc(tmp_path)
    b.pose("POST", "/site/app/agenda/evenements", {"occurrence": OCC})
    b.pose("PATCH", "/site/app/agenda/evenements/e1_1700000000000", {"occurrence": OCC})
    r = b.c("agenda", "agenda_ajouter", titre="Dentiste", debut="2026-12-28T09:30", fin="2026-12-28T10:00", lieu="Cabinet", calendrier="c1", alerteMin=30)
    assert r["ok"] and r["occurrence"]["id"] == "e1_1700000000000" and "chemin" not in r["occurrence"]
    assert b.c("agenda", "agenda_modifier", id="e1_1700000000000", titre="Dentiste (reporté)", alerteMin=None, portee="celle_ci")["ok"]
    assert b.c("agenda", "agenda_supprimer", id="e1_1700000000000", portee="suivantes") == {"ok": True}
    assert b.c("agenda", "agenda_supprimer", id="e1") == {"ok": True}
    assert b.parti() == [
        ("POST", "/site/app/agenda/evenements", {"titre": "Dentiste", "debut": "2026-12-28T09:30", "fin": "2026-12-28T10:00", "lieu": "Cabinet", "calendrier": "c1", "alerteMin": 30}),
        ("PATCH", "/site/app/agenda/evenements/e1_1700000000000", {"titre": "Dentiste (reporté)", "alerteMin": None, "portee": "celle_ci"}),
        ("DELETE", "/site/app/agenda/evenements/e1_1700000000000?portee=suivantes", None), ("DELETE", "/site/app/agenda/evenements/e1", None)]
    for commande, mauvais in (("agenda_ajouter", {"titre": "x", "debut": "demain"}), ("agenda_ajouter", {"debut": "2026-12-28"}), ("agenda_ajouter", {"titre": "x" * 401, "debut": "2026-12-28"}),
                              ("agenda_ajouter", {"titre": "x", "debut": "2026-12-28", "calendrier": "a/b"}), ("agenda_ajouter", {"titre": "x", "debut": "2026-12-28", "repetition": {"frequence": "jour"}}),
                              ("agenda_modifier", {"id": "e1"}), ("agenda_modifier", {"id": "e1", "portee": "toutes", "titre": "x"}), ("agenda_modifier", {"id": "e1", "alerteMin": 99999}),
                              ("agenda_supprimer", {"id": "e1", "portee": "serie&x=1"}), ("agenda_supprimer", {"id": "e/1"})):
        assert b.c("agenda", commande, **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    assert len(b.parti()) == 4


# --- Notes --------------------------------------------------------------------------------------------------

def note(**plus):
    return {"id": "n-12345678", "proprietaire": "camille", "commune": False, "sorte": "liste", "titre": "Courses", "corps": "# Courses\n- [ ] thé\n- [x] pain\n" + HOSTILE,
            "etiquettes": ["maison", 3, "x" * 300], "epinglee": True, "igor": "lecture", "local": False, "version": 4, "cree": 1, "modifiee": 2000, "par": "telephone", "conflit": False, **plus}


def test_notes_la_liste_ne_porte_qu_un_extrait(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/notes", {"notes": [note(), note(id="n-supprimee", supprimee=3000), {"id": "../x"}], "maintenant": 5})
    r = b.c("notes", "notes")
    assert b.parti() == [("GET", "/site/app/notes?depuis=0", None)]
    assert len(r["notes"]) == 2 and "corps" not in r["notes"][0] and "proprietaire" not in r["notes"][0]
    assert r["notes"][0] == {"id": "n-12345678", "titre": "Courses", "extrait": r["notes"][0]["extrait"], "sorte": "liste", "etiquettes": ["maison", "x" * 40], "epinglee": True,
                             "commune": False, "modifiee": 2000, "corbeille": False}
    assert len(r["notes"][0]["extrait"]) <= 140 and "\n" not in r["notes"][0]["extrait"] and "thé" in r["notes"][0]["extrait"]
    assert r["notes"][1]["corbeille"] is True
    b.pose("GET", "/site/app/notes", {"notes": [note(id=f"n-{i:08d}") for i in range(2500)]})
    assert len(b.c("notes", "notes")["notes"]) == 2000


def test_note_longue_se_lit_mais_ne_se_modifie_pas_d_ici(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/notes/n-12345678", {"note": note()})
    r = b.c("notes", "note", id="n-12345678")["note"]
    assert r["modifiable"] is True and r["version"] == 4 and r["corps"].startswith("# Courses\n- [ ] thé") and "\x1b" not in r["corps"] and "igor" not in r and "par" not in r
    b.pose("GET", "/site/app/notes/n-12345678", {"note": note(corps="é" * 7000)})          # 14 000 octets
    assert b.c("notes", "note", id="n-12345678")["note"]["modifiable"] is False
    b.pose("GET", "/site/app/notes/n-12345678", {"note": note(supprimee=5)})
    r = b.c("notes", "note", id="n-12345678")["note"]
    assert r["modifiable"] is False and r["corbeille"] is True
    b.pose("GET", "/site/app/notes/n-12345678", {"note": note(id="n-une-autre")})
    assert b.c("notes", "note", id="n-12345678") == {"ok": False, "erreur": "igor_indisponible"}
    b.pose("GET", "/site/app/notes/n-12345678", SiteErreur(404, {}))
    assert b.c("notes", "note", id="n-12345678") == {"ok": False, "erreur": "introuvable"}


def test_note_ecrire_relaie_la_base_et_dit_la_fusion_ou_la_copie(tmp_path):
    b = Banc(tmp_path)
    b.pose("PUT", "/site/app/notes/n-12345678", {"note": note(version=6), "fusion": "copie", "copie": "n-copie-0001", "x": 1})
    r = b.c("notes", "note_ecrire", id="n-12345678", corps="# Courses\n- [x] thé\n", base=4)
    assert b.parti() == [("PUT", "/site/app/notes/n-12345678", {"corps": "# Courses\n- [x] thé\n", "base": 4})]
    assert r["fusion"] == "copie" and r["copie"] == "n-copie-0001" and r["note"]["version"] == 6 and set(r) == {"ok", "note", "fusion", "copie"}
    b.pose("PUT", "/site/app/notes/n-12345678", {"note": note(), "fusion": "n'importe quoi", "copie": "../x"})
    r = b.c("notes", "note_ecrire", id="n-12345678", corps="x", base=4)
    assert r["fusion"] == "aucune" and r["copie"] is None
    for mauvais in ({"corps": "é" * 6200, "base": 4}, {"corps": "x"}, {"corps": "x", "base": 0}, {"corps": "x", "base": "4"}, {"corps": 3, "base": 4}, {"corps": "x", "base": 4, "igor": "ajout"}):
        assert b.c("notes", "note_ecrire", id="n-12345678", **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    assert len(b.parti()) == 2


def test_note_creer_regler_jeter_restaurer(tmp_path):
    b = Banc(tmp_path)
    for chemin, methode in (("/site/app/notes", "POST"), ("/site/app/notes/n-12345678", "PATCH"), ("/site/app/notes/n-12345678/restaurer", "POST")):
        b.pose(methode, chemin, {"note": note(), "deja": False})
    assert b.c("notes", "note_creer", corps="# Idées\n", sorte="note")["note"]["id"] == "n-12345678"
    assert b.c("notes", "note_regler", id="n-12345678", epinglee=False, etiquettes=["maison", "courses"])["ok"]
    assert b.c("notes", "note_jeter", id="n-12345678") == {"ok": True}
    assert b.c("notes", "note_restaurer", id="n-12345678")["note"]["titre"] == "Courses"
    assert b.parti() == [("POST", "/site/app/notes", {"corps": "# Idées\n", "sorte": "note"}), ("PATCH", "/site/app/notes/n-12345678", {"epinglee": False, "etiquettes": ["maison", "courses"]}),
                         ("DELETE", "/site/app/notes/n-12345678", None), ("POST", "/site/app/notes/n-12345678/restaurer", {})]
    for commande, mauvais in (("note_creer", {"corps": "é" * 6200}), ("note_creer", {"corps": "x", "sorte": "tableau"}), ("note_creer", {"corps": "x", "commune": True}), ("note_creer", {"corps": "x", "id": "n-choisi-ici"}),
                              ("note_regler", {"id": "n-12345678"}), ("note_regler", {"id": "n-12345678", "igor": "ajout"}), ("note_regler", {"id": "n-12345678", "commune": True}),
                              ("note_regler", {"id": "n-12345678", "etiquettes": ["x"] * 21}), ("note_jeter", {"id": "a/b"})):
        assert b.c("notes", commande, **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    assert len(b.parti()) == 4


# --- Rappels ------------------------------------------------------------------------------------------------

RAPPEL = {"id": "r1", "texte": "Sortir les poubelles " + HOSTILE, "quand": 1800000000000, "repete": {"tous": "semaine", "jours": [1, 4, 9, "x"]}, "ou": ["telephone", "maison", "ailleurs"],
          "etat": "actif", "commun": False, "sorte": "rappel", "aMoi": True, "note": "n-12345678", "condition": {"entite": "binary_sensor.porte", "op": "=", "valeur": "on"}, "derniereErreur": "une erreur <b>"}


def test_rappels_reduits(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/rappels", {"rappels": [RAPPEL, {"id": "r2", "texte": "Résumé", "quand": 0, "resume": True, "etat": "bizarre"}, {"id": "x/y"}] + [dict(RAPPEL, id=f"r{i}") for i in range(3, 200)]})
    r = b.c("rappels", "rappels")
    assert len(r["rappels"]) == 100
    un = r["rappels"][0]
    assert set(un) == {"id", "texte", "quand", "repete", "ou", "etat", "commun", "sorte", "resume", "suspenduJusqua", "derniereFois", "erreur", "aMoi", "condition"}
    assert un["repete"] == {"tous": "semaine", "jours": [1, 4]} and un["ou"] == ["telephone", "maison"] and "\x1b" not in un["texte"] and un["condition"] is True and un["erreur"] is True
    assert r["rappels"][1]["etat"] == "actif" and r["rappels"][1]["resume"] is True and r["rappels"][1]["repete"] is None


def test_rappel_creer_modifier_supprimer_essayer(tmp_path):
    b = Banc(tmp_path)
    b.pose("POST", "/site/app/rappels", {"id": "r9"})
    b.pose("PATCH", "/site/app/rappels/r1", {"rappel": RAPPEL})
    b.pose("POST", "/site/app/rappels/r1/essai", {"ok": True, "telephone": True, "autoradio": False, "maison": "oui"})
    assert b.c("rappels", "rappel_creer", texte="Appeler le garage", quand=1800000000000, repete={"tous": "jour"}, ou=["telephone"]) == {"ok": True, "id": "r9"}
    assert b.c("rappels", "rappel_modifier", id="r1", etat="suspendu", suspenduJusqua=1800000600000, repete=None)["rappel"]["id"] == "r1"
    assert b.c("rappels", "rappel_essayer", id="r1") == {"ok": True, "telephone": True, "autoradio": False, "maison": False}
    assert b.c("rappels", "rappel_supprimer", id="r1") == {"ok": True}
    assert b.parti() == [("POST", "/site/app/rappels", {"texte": "Appeler le garage", "quand": 1800000000000, "repete": {"tous": "jour"}, "ou": ["telephone"]}),
                         ("PATCH", "/site/app/rappels/r1", {"etat": "suspendu", "suspenduJusqua": 1800000600000, "repete": None}),
                         ("POST", "/site/app/rappels/r1/essai", {}), ("DELETE", "/site/app/rappels/r1", None)]
    for commande, mauvais in (("rappel_creer", {"texte": "x"}), ("rappel_creer", {"texte": "x", "quand": "demain"}), ("rappel_creer", {"texte": "x", "quand": 1.5}), ("rappel_creer", {"texte": "x", "quand": 1, "sorte": "tache"}),
                              ("rappel_creer", {"texte": "x", "quand": 1, "commun": True}), ("rappel_creer", {"texte": "x", "quand": 1, "ou": ["serrure"]}), ("rappel_creer", {"texte": "x", "quand": 1, "repete": {"tous": "heure"}}),
                              ("rappel_creer", {"texte": "x", "quand": 1, "repete": {"tous": "semaine", "jours": [8]}}), ("rappel_creer", {"texte": "x", "quand": 1, "repete": {"tous": "jour", "x": 1}}),
                              ("rappel_modifier", {"id": "r1"}), ("rappel_modifier", {"id": "r1", "etat": "passe"}), ("rappel_modifier", {"id": "r1", "note": "n-1"}), ("rappel_essayer", {"id": "r/1"})):
        assert b.c("rappels", commande, **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    assert len(b.parti()) == 4
    b.pose("POST", "/site/app/rappels/r1/essai", SiteErreur(429, {"error": "too soon"}))
    assert b.c("rappels", "rappel_essayer", id="r1") == {"ok": False, "erreur": "trop_de_demandes"}
