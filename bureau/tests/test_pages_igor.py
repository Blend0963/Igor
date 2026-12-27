"""Les pages « Fils » et « Mémoire » vues du service : formes fermées, réponses réduites, confirmations hors de la page."""
import pytest

from igor_bureau.client import SiteErreur
from pages_banc import FIL, HOSTILE, Banc

AUTRE = "22222222-2222-4222-8222-222222222222"


def messages(n):
    return [{"role": "user" if i % 2 == 0 else "assistant", "texte": f"message {i}", "a": 1000 + i, "inconnu": "x"} for i in range(n)]


# --- Fils ---------------------------------------------------------------------------------------------------

def test_fil_par_tranches_de_50_et_200_au_plus(tmp_path):
    b = Banc(tmp_path)
    b.site.reponse_fil = {"id": FIL, "titre": "Un long fil", "mode": "code", "messages": messages(260), "secret": "x"}
    r = b.c("fils", "fil", id=FIL)
    assert r["ok"] and [m["texte"] for m in r["fil"]["messages"]] == [f"message {i}" for i in range(210, 260)]
    assert r["fil"]["avant"] == 150 and r["fil"]["coupe"] is True and r["fil"]["code"] is True
    assert set(r["fil"]) == {"id", "titre", "code", "enCours", "partiel", "messages", "avant", "coupe"}
    r = b.c("fils", "fil", id=FIL, avant=50)
    assert [m["texte"] for m in r["fil"]["messages"]] == [f"message {i}" for i in range(160, 210)] and r["fil"]["avant"] == 100
    r = b.c("fils", "fil", id=FIL, avant=150)
    assert [m["texte"] for m in r["fil"]["messages"]][0] == "message 60" and r["fil"]["avant"] == 0
    for mauvais in (151, 200, -1, 25, "50", True, 1.5):
        assert b.c("fils", "fil", id=FIL, avant=mauvais) == {"ok": False, "erreur": "requete_invalide"}


def test_un_fil_court_n_a_rien_avant(tmp_path):
    b = Banc(tmp_path)
    b.site.reponse_fil = {"id": FIL, "titre": HOSTILE, "messages": messages(3)}
    r = b.c("fils", "fil", id=FIL)["fil"]
    assert len(r["messages"]) == 3 and r["avant"] == 0 and r["coupe"] is False and "\x1b" not in r["titre"] and "\u202e" not in r["titre"]


@pytest.mark.parametrize("requete", [{"id": "pas-un-uuid"}, {"id": FIL, "chemin": "/x"}, {"id": "../" + FIL}, {}])
def test_fil_refuse_les_formes_hostiles(tmp_path, requete):
    b = Banc(tmp_path)
    for commande in ("fil", "fil_arreter", "fil_regler", "fil_supprimer"):
        assert b.c("fils", commande, **requete) == {"ok": False, "erreur": "requete_invalide"}
    assert b.parti() == [] and [a[0] for a in b.site.appels if a[0] != "moi"] == []


def test_fil_nouveau_ordinaire_ou_de_code_et_rien_d_autre(tmp_path):
    b = Banc(tmp_path)
    b.pose("POST", "/site/app/fils", {"id": FIL, "mode": "code"})
    assert b.c("fils", "fil_nouveau") == {"ok": True, "id": FIL, "code": False}
    assert b.c("fils", "fil_nouveau", mode="code") == {"ok": True, "id": FIL, "code": True}
    assert b.parti() == [("POST", "/site/app/fils", {}), ("POST", "/site/app/fils", {"mode": "code"})]
    for mauvais in ("fil", "shell", "", None, True):
        assert b.c("fils", "fil_nouveau", mode=mauvais) == {"ok": False, "erreur": "requete_invalide"}
    assert b.c("fils", "fil_nouveau", projet="x") == {"ok": False, "erreur": "requete_invalide"}
    b.pose("POST", "/site/app/fils", {"id": "../x"})
    assert b.c("fils", "fil_nouveau") == {"ok": False, "erreur": "igor_indisponible"}


def test_fil_regler_titre_et_epingle(tmp_path):
    b = Banc(tmp_path)
    assert b.c("fils", "fil_regler", id=FIL, titre="  Courses \x1b[2J ", epingle=True) == {"ok": True}
    assert b.parti() == [("PATCH", f"/site/app/fils/{FIL}", {"titre": "Courses [2J", "epingle": True})]
    for mauvais in ({"titre": "x" * 121}, {"titre": ""}, {"epingle": "oui"}, {"mode": "code"}, {"modele": "x"}, {}):
        assert b.c("fils", "fil_regler", id=FIL, **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    assert len(b.parti()) == 1


def test_fil_supprimer_ne_part_qu_avec_l_accord_pose_par_l_hote(tmp_path):
    b = Banc(tmp_path)
    for sans in ({}, {"accord": False}, {"accord": "oui"}, {"accord": 1}):
        assert b.c("fils", "fil_supprimer", id=FIL, **sans) == {"ok": False, "erreur": "requete_invalide"}
    assert b.parti() == []
    assert b.c("fils", "fil_supprimer", id=FIL, accord=True) == {"ok": True}
    assert b.parti() == [("DELETE", f"/site/app/fils/{FIL}", None)]
    b.pose("DELETE", f"/site/app/fils/{FIL}", SiteErreur(404, {"error": "x"}))
    assert b.c("fils", "fil_supprimer", id=FIL, accord=True) == {"ok": False, "erreur": "introuvable"}


def test_les_commandes_du_volet_passent_aussi_par_la_page_avec_des_formes_fermees(tmp_path):
    b = Banc(tmp_path)
    b.site.reponse_fils = {"fils": [{"id": FIL, "titre": "Un fil", "mode": "code", "epingle": True, "jeton": "x"}]}
    r = b.c("fils", "fils", q="thé")
    assert r["ok"] and r["fils"][0]["code"] is True and "jeton" not in r["fils"][0]
    b.site.flux_fil = [{"type": "texte", "morceau": "Bon"}, {"type": "outil", "commande": "rm -rf"}, {"type": "etape", "outil": "lire", "resume": "une page"}]
    r = b.c("fils", "fil_message", id=FIL, texte="Bonjour")
    assert r == {"ok": True, "reponse": "Bien reçu.", "interrompu": False} and b.morceaux == [{"texte": "Bon"}, {"etape": {"outil": "lire", "resume": "une page"}}]
    assert b.c("fils", "fil_arreter", id=FIL) == {"ok": True}
    for commande, plus in (("fils", {"n": 500}), ("fil_message", {"id": FIL, "texte": "x", "images": ["x"]}), ("fil_message", {"id": FIL, "texte": "x", "appareil": "pc"}), ("fil_arreter", {"id": FIL, "tous": True})):
        assert b.c("fils", commande, **plus) == {"ok": False, "erreur": "requete_invalide"}


# --- Mémoire ------------------------------------------------------------------------------------------------

FAIT = {"id": "f1", "texte": "Camille préfère le thé " + HOSTILE, "categorie": "preference", "confiance": 0.9, "cree": 1000, "vu": 2000, "utilise": 3,
        "origine": {"porte": "telephone", "filId": FIL, "a": 1000, "phrase": "une phrase privée", "messageId": "m1"}}


def test_memoire_reduit_les_faits_a_leurs_champs_connus(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/memoire", {"faits": [FAIT, {"id": "../x", "texte": "x"}, "pas un fait", {"id": "f2", "texte": "y" * 900, "categorie": "inconnue"}] ,
                                        "oublies": [{"id": "o1", "texte": "un oubli", "oublieA": 5000, "raison": "vous", "x": 1}], "apprentissage": "auto", "filsSeuls": 4, "jeton": "s3cret"})
    r = b.c("memoire", "memoire", q="thé", categorie="preference")
    assert b.parti() == [("GET", "/site/app/memoire?q=th%C3%A9&categorie=preference", None)]
    assert set(r) == {"ok", "faits", "oublies", "apprentissage", "filsSeuls"} and r["apprentissage"] == "auto" and r["filsSeuls"] == 4
    assert r["faits"][0] == {"id": "f1", "texte": "Camille préfère le thé ]52;c;x<script>alert(1)</script>", "categorie": "preference", "a": 1000, "porte": "telephone"}
    assert r["faits"][1] == {"id": "f2", "texte": "y" * 500, "categorie": "preference", "a": None, "porte": ""}
    assert r["oublies"] == [{"id": "o1", "texte": "un oubli", "a": 5000}]
    for mauvais in ({"q": "x" * 201}, {"categorie": "secrets"}, {"q": 3}, {"depuis": 0}):
        assert b.c("memoire", "memoire", **mauvais) == {"ok": False, "erreur": "requete_invalide"}


def test_memoire_bornee_a_500_faits_et_100_oublis(tmp_path):
    b = Banc(tmp_path)
    b.pose("GET", "/site/app/memoire", {"faits": [{"id": f"f{i}", "texte": "x", "categorie": "identity"} for i in range(900)],
                                        "oublies": [{"id": f"o{i}", "texte": "x", "oublieA": 1} for i in range(300)]})
    r = b.c("memoire", "memoire")
    assert len(r["faits"]) == 500 and len(r["oublies"]) == 100 and r["apprentissage"] == "explicit"


def test_memoire_ajouter_corriger_oublier_rendre(tmp_path):
    b = Banc(tmp_path)
    b.pose("POST", "/site/app/memoire", {"id": "f9"})
    b.pose("PATCH", "/site/app/memoire/f1", {"id": "f10"})
    b.pose("POST", "/site/app/memoire/oublies/o1/rendre", {"id": "f11"})
    assert b.c("memoire", "memoire_ajouter", texte=" Camille est gauchère ", categorie="identity") == {"ok": True, "id": "f9"}
    assert b.c("memoire", "memoire_corriger", id="f1", texte="Camille est droitière") == {"ok": True, "id": "f10"}
    assert b.c("memoire", "memoire_oublier", id="f1") == {"ok": True}
    assert b.c("memoire", "memoire_rendre", id="o1") == {"ok": True, "id": "f11"}
    assert b.parti() == [("POST", "/site/app/memoire", {"texte": "Camille est gauchère", "categorie": "identity"}),
                         ("PATCH", "/site/app/memoire/f1", {"texte": "Camille est droitière"}), ("DELETE", "/site/app/memoire/f1", None),
                         ("POST", "/site/app/memoire/oublies/o1/rendre", {})]
    for commande, mauvais in (("memoire_ajouter", {"texte": "x", "categorie": "identity"}), ("memoire_ajouter", {"texte": "x" * 501, "categorie": "identity"}),
                              ("memoire_ajouter", {"texte": "bien", "categorie": "x"}), ("memoire_ajouter", {"texte": "bien"}), ("memoire_corriger", {"id": "f1"}),
                              ("memoire_corriger", {"id": "a/b", "texte": "bien"}), ("memoire_oublier", {"id": "f1", "message": True}), ("memoire_rendre", {})):
        assert b.c("memoire", commande, **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    assert len(b.parti()) == 4
    b.pose("POST", "/site/app/memoire", SiteErreur(409, {"error": "Igor le sait déjà"}))
    assert b.c("memoire", "memoire_ajouter", texte="bien", categorie="identity") == {"ok": False, "erreur": "conflit"}


def test_tout_effacer_le_jeton_ne_sort_jamais_du_service(tmp_path):
    b = Banc(tmp_path)
    b.site.maintenant = 1_000_000
    b.pose("POST", "/site/app/memoire/effacement", {"jeton": "JETON-SECRET-1", "nombre": 42, "expire": 1_000_000 + 60_000})
    b.pose("POST", "/site/app/memoire/effacement/confirmer", {"efface": 42})
    assert b.c("memoire", "memoire_effacer") == {"ok": True, "nombre": 42}
    assert "JETON" not in repr(b.morceaux) and "JETON" not in b.journal.tout()
    # Sans le mot (posé par l'hôte, tapé dans sa fenêtre native), ou avec un autre : rien ne part, et la demande reste valable.
    for mauvais in ({}, {"mot": "effacer"}, {"mot": "EFFACER "}, {"mot": True}, {"mot": "EFFACER", "jeton": "JETON-SECRET-1"}):
        assert b.c("memoire", "memoire_effacer_confirmer", **mauvais) == {"ok": False, "erreur": "requete_invalide"}
    assert [d[1] for d in b.parti()] == ["/site/app/memoire/effacement"]
    assert b.c("memoire", "memoire_effacer_confirmer", mot="EFFACER") == {"ok": True, "efface": 42}
    assert b.parti()[-1] == ("POST", "/site/app/memoire/effacement/confirmer", {"jeton": "JETON-SECRET-1", "mot": "EFFACER"})
    # Le jeton ne sert qu'une fois.
    assert b.c("memoire", "memoire_effacer_confirmer", mot="EFFACER") == {"ok": False, "erreur": "expire"}
    assert len(b.parti()) == 2


def test_tout_effacer_le_jeton_expire_et_sans_demande_rien_ne_part(tmp_path):
    b = Banc(tmp_path)
    assert b.c("memoire", "memoire_effacer_confirmer", mot="EFFACER") == {"ok": False, "erreur": "expire"}
    b.site.maintenant = 1_000_000
    b.pose("POST", "/site/app/memoire/effacement", {"jeton": "J" * 20, "nombre": 3, "expire": 1_000_000 + 3_600_000})
    b.c("memoire", "memoire_effacer")
    b.site.maintenant += 61_000        # le service ne garde jamais un jeton plus d'une minute, quoi que dise le site
    assert b.c("memoire", "memoire_effacer_confirmer", mot="EFFACER") == {"ok": False, "erreur": "expire"}
    assert [d[1] for d in b.parti()] == ["/site/app/memoire/effacement"]
    # Un jeton de mauvaise forme n'est pas gardé ; un échec du site consomme le jeton.
    b.pose("POST", "/site/app/memoire/effacement", {"jeton": {"x": 1}, "nombre": 3})
    assert b.c("memoire", "memoire_effacer") == {"ok": False, "erreur": "igor_indisponible"}
    b.pose("POST", "/site/app/memoire/effacement", {"jeton": "J" * 20, "nombre": 3, "expire": b.site.maintenant + 60_000})
    b.pose("POST", "/site/app/memoire/effacement/confirmer", SiteErreur(400, {"error": "demande expirée"}))
    b.c("memoire", "memoire_effacer")
    assert b.c("memoire", "memoire_effacer_confirmer", mot="EFFACER") == {"ok": False, "erreur": "requete_invalide"}
    assert b.c("memoire", "memoire_effacer_confirmer", mot="EFFACER") == {"ok": False, "erreur": "expire"}
