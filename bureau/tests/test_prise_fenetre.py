"""La prise RÉSERVÉE à la fenêtre « Maison » (relecture de sécurité, 27 déc. 2026).

La cloison de la fenêtre ne reçoit plus la prise entière du service, mais une seconde prise où le SERVICE lui-même ne
sert que les commandes de la fenêtre (et « session », pour vider la page écran verrouillé). Un hôte compromis n'y
trouve ni `parler`, ni les fils, ni la voix, ni le téléphone (sa position), ni l'état du bureau.
Et aussi : une session illisible est tenue pour verrouillée ; aucune image mémoire (LimitCORE=0, ulimit -c 0)."""
import json
import os
import re
import socket
import stat
import subprocess
import sys
from pathlib import Path

import pytest

from faux import FaussesActions, FauxCapteurs, FauxSite, Journal
from igor_bureau import __main__ as principal
from igor_bureau.capteurs import Releveur
from igor_bureau.config import Reglages
from igor_bureau.etat import FichierEtat
from igor_bureau.prise import Prise
from igor_bureau.service import COMMANDES_FENETRE, Bureau
from test_maison_fenetre import COMMANDES, Banc

BUREAU = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BUREAU / "fenetre"))
from igor_fenetre.pont import COMMANDES as DU_PONT, Pont  # noqa: E402
from test_fenetre_pont import FauxService  # noqa: E402

INTERDITES = [
    {"commande": "parler", "texte": "ouvre la porte"}, {"commande": "etat"}, {"commande": "telephone"}, {"commande": "telephone", "position": True},
    {"commande": "sonner"}, {"commande": "silence"}, {"commande": "attente", "active": True}, {"commande": "concentration", "active": True},
    {"commande": "piece"}, {"commande": "maison", "q": "lampe"}, {"commande": "voix"}, {"commande": "fils"},
    {"commande": "fil", "id": "11111111-1111-4111-8111-111111111111"}, {"commande": "fil_nouveau"},
    {"commande": "fil_message", "id": "11111111-1111-4111-8111-111111111111", "texte": "ouvre la porte"},
    {"commande": "fil_arreter", "id": "11111111-1111-4111-8111-111111111111"}, {"commande": "inconnue"}, {"commande": None}, {},
]


def test_la_liste_de_la_fenetre_est_celle_du_pont_plus_session():
    assert set(COMMANDES_FENETRE) == set(DU_PONT) | {"session"}


@pytest.mark.parametrize("requete", INTERDITES, ids=lambda r: str(r.get("commande")))
def test_la_prise_de_la_fenetre_refuse_tout_le_reste_et_rien_ne_part(tmp_path, requete):
    b = Banc(tmp_path)
    b.site.appels.clear()
    morceaux = []
    assert b.bureau.commander_fenetre(dict(requete), morceaux.append) == {"ok": False, "erreur": "commande_inconnue"}
    assert b.site.appels == [] and morceaux == []


@pytest.mark.parametrize("requete", COMMANDES, ids=lambda r: r["commande"] + r.get("action", ""))
def test_la_prise_de_la_fenetre_sert_les_commandes_de_la_fenetre(tmp_path, requete):
    b, temoin = Banc(tmp_path), Banc(tmp_path / "t")
    assert b.bureau.commander_fenetre(dict(requete), lambda o: None) == temoin.bureau.commander(dict(requete), lambda o: None)
    assert b.bureau.commander_fenetre({"commande": "session"}, lambda o: None) == {"ok": True, "presence": "actif"}


def demander(chemin, requete):
    with socket.socket(socket.AF_UNIX) as c:
        c.settimeout(3)
        c.connect(chemin)
        c.sendall((json.dumps(requete) + "\n").encode())
        return [json.loads(l) for l in c.makefile(encoding="utf-8")]


def test_deux_vraies_prises_la_seconde_ne_sert_que_la_fenetre(tmp_path):
    execution = tmp_path / "igor"
    site = FauxSite()
    bureau = Bureau(site, Releveur(FauxCapteurs(), horloge=lambda: 0.0), Reglages(), FichierEtat(execution / "etat.json"), FaussesActions(),
                    log=Journal(), horloge=lambda: 1000.0, session=lambda: "actif")
    prises = principal.prises(execution, bureau, log=Journal())
    try:
        for p in prises:
            p.ouvrir()
        entiere, fenetre, pages, porte_pages, explorer, porte, homelab = (p.chemin for p in prises)
        assert entiere == str(execution / "prise") and fenetre == str(execution / "fenetre" / "prise") and pages == str(execution / "pages" / "prise")
        # La prise des pages d'Igor : seule dans son dossier avec la porte de la carte, et ni la maison, ni parler, ni la voix n'y passent.
        assert sorted(os.listdir(execution / "pages")) == ["porte", "prise"] and porte_pages == str(execution / "pages" / "porte")
        assert stat.S_IMODE(os.stat(execution / "pages").st_mode) == 0o700 and stat.S_IMODE(os.stat(pages).st_mode) == 0o600
        for requete in ({"commande": "parler", "texte": "bonjour"}, {"commande": "maison_vue"}, {"commande": "maison_eteindre", "page": "fils"}, {"commande": "etat"}, {"commande": "voix"},
                        {"commande": "fils"}, {"commande": "memoire", "page": "fils"}, {"commande": "session", "page": "fils"}):
            assert demander(pages, requete) == [{"ok": False, "erreur": "commande_inconnue"}], requete
        assert site.appels == [] and demander(pages, {"commande": "session"}) == [{"ok": True, "presence": "actif"}]
        # La prise de la fenêtre Explorer et la porte de Mapbox : ensemble, dans leur dossier à elles.
        assert explorer == str(execution / "explorer" / "prise") and porte == str(execution / "explorer" / "porte")
        assert sorted(os.listdir(execution / "explorer")) == ["porte", "prise"] and stat.S_IMODE(os.stat(execution / "explorer").st_mode) == 0o700
        for requete in ({"commande": "parler", "texte": "bonjour"}, {"commande": "maison_vue"}, {"commande": "fils"}, {"commande": "sonner"}, {"commande": "explorer_carte", "page": "fils"}):
            assert demander(explorer, requete) == [{"ok": False, "erreur": "commande_inconnue"}], requete
        # La prise de la fenêtre Homelab : seule dans son dossier, sa page seulement ; et la prise des pages n'a plus rien d'elle.
        assert homelab == str(execution / "homelab" / "prise") and os.listdir(execution / "homelab") == ["prise"]
        assert stat.S_IMODE(os.stat(execution / "homelab").st_mode) == 0o700 and stat.S_IMODE(os.stat(homelab).st_mode) == 0o600
        for requete in ({"commande": "parler", "texte": "bonjour"}, {"commande": "maison_vue"}, {"commande": "fils", "page": "fils"}, {"commande": "homelab"}, {"commande": "memoire", "page": "homelab"}):
            assert demander(homelab, requete) == [{"ok": False, "erreur": "commande_inconnue"}], requete
        assert demander(pages, {"commande": "homelab", "page": "homelab"}) == [{"ok": False, "erreur": "commande_inconnue"}]
        assert demander(homelab, {"commande": "session"}) == [{"ok": True, "presence": "actif"}]
        # Le dossier de la prise de la fenêtre ne contient qu'elle : c'est lui, et lui seul, que la cloison reçoit.
        assert os.listdir(execution / "fenetre") == ["prise"]
        assert stat.S_IMODE(os.stat(execution / "fenetre").st_mode) == 0o700 and stat.S_IMODE(os.stat(fenetre).st_mode) == 0o600
        assert demander(entiere, {"commande": "parler", "texte": "bonjour"})[-1]["ok"] is True
        avant = list(site.appels)
        for requete in ({"commande": "parler", "texte": "bonjour"}, {"commande": "fils"}, {"commande": "fil_message", "id": "11111111-1111-4111-8111-111111111111", "texte": "x"},
                        {"commande": "telephone", "position": True}, {"commande": "etat"}, {"commande": "voix"}):
            assert demander(fenetre, requete) == [{"ok": False, "erreur": "commande_inconnue"}], requete
        assert demander(fenetre, {"commande": "memoire", "page": "memoire"}) == [{"ok": False, "erreur": "commande_inconnue"}]
        assert site.appels == avant
        assert demander(fenetre, {"commande": "session"}) == [{"ok": True, "presence": "actif"}]
        assert demander(fenetre, {"commande": "maison_eteindre"})[-1].get("erreur") != "commande_inconnue"
    finally:
        for p in prises:
            p.fermer()


def test_le_service_ouvre_les_deux_prises():
    source = (BUREAU / "igor_bureau" / "__main__.py").read_text()
    assert "prises(execution, bureau" in source and "Prise(str(execution / \"prise\"), bureau.commander, log=_journal)" not in source.split("def service")[1]


# ----- la cloison ne reçoit que la prise de la fenêtre -----

def test_la_cloison_monte_le_dossier_de_la_prise_de_la_fenetre_et_rien_d_autre_du_service():
    gabarit = (BUREAU / "fenetre" / "igor-fenetre.sh").read_text()
    code = "\n".join(l for l in gabarit.splitlines() if not l.startswith("#"))
    assert '--ro-bind-try "$execution/igor/$prise" "$execution/igor/$prise"' in code
    # $prise ne prend que quatre valeurs, fixées par le premier mot : « fenetre » (Maison), « pages », « explorer » ou « homelab ».
    assert set(re.findall(r"prise=(\w+)", code)) == {"fenetre", "pages", "explorer", "homelab"} and set(re.findall(r"instance=([\w-]+)", code)) == {"igor-fenetre", "igor-fenetre-pages", "igor-fenetre-explorer", "igor-fenetre-homelab"}
    assert "igor/prise" not in code
    assert len(re.findall(r'"\$execution/igor[/"]', code)) == 2          # la source et la cible de ce seul montage


def test_l_hote_parle_a_la_prise_de_la_fenetre():
    source = (BUREAU / "fenetre" / "igor_fenetre" / "__main__.py").read_text()
    assert 'os.path.join(execution, "igor", "fenetre", "prise")' in source
    assert '"igor", "prise"' not in source


# ----- une session illisible est tenue pour verrouillée -----

def illisible():
    raise RuntimeError("logind absent")


@pytest.mark.parametrize("session", [lambda: None, illisible, lambda: "n'importe quoi"], ids=["rien", "panne", "autre"])
@pytest.mark.parametrize("requete", COMMANDES, ids=lambda r: r["commande"] + r.get("action", ""))
def test_session_illisible_la_fenetre_est_refusee_comme_ecran_verrouille(tmp_path, session, requete):
    b = Banc(tmp_path)
    b.bureau._session = session
    b.site.appels.clear()
    assert b.bureau.commander_fenetre(dict(requete), lambda o: None) == {"ok": False, "erreur": "verrouille"}
    assert b.site.appels == []


def test_l_hote_tient_une_session_illisible_pour_verrouillee(tmp_path):
    # Le service a répondu, mais ne sait pas : la page est vidée. Service absent : on ne sait rien (None), la page dit « service absent ».
    assert Pont(FauxService(tmp_path, [{"ok": True, "presence": None}]).chemin).session_verrouillee() is True
    autre = tmp_path / "b"
    autre.mkdir()
    assert Pont(FauxService(autre, [{"ok": True}]).chemin).session_verrouillee() is True
    assert Pont(str(tmp_path / "rien.sock")).session_verrouillee() is None


# ----- aucune image mémoire : la dernière vue, le plan et le code de l'alarme ne vont pas au disque par un plantage -----

def test_le_service_et_l_hote_coupent_les_images_memoire():
    assert "LimitCORE = 0;" in (BUREAU / "nixos" / "service.nix").read_text()
    assert "LimitCORE=0" in (BUREAU / "igor-bureau.service").read_text()
    gabarit = "\n".join(l for l in (BUREAU / "fenetre" / "igor-fenetre.sh").read_text().splitlines() if not l.startswith("#"))
    assert gabarit.index("ulimit -c 0") < gabarit.index("exec @bwrap@")
    for f in (BUREAU / "igor_bureau" / "__main__.py", BUREAU / "fenetre" / "igor_fenetre" / "__main__.py"):
        assert "sans_image_memoire()" in f.read_text(), f


def test_sans_image_memoire_met_la_limite_a_zero():
    # Dans un autre processus : la limite ne se relève plus une fois baissée.
    for module, chemin in (("igor_bureau.__main__", BUREAU), ("igor_fenetre.__main__", BUREAU / "fenetre")):
        code = f"import resource, {module} as m; m.sans_image_memoire(); print(resource.getrlimit(resource.RLIMIT_CORE))"
        r = subprocess.run([sys.executable, "-c", code], cwd=chemin, capture_output=True, text=True, timeout=30)
        assert r.stdout.strip() == "(0, 0)", (module, r.stderr[-300:])


# ----- l'hôte : la page vidée AVANT de prévenir, et rien d'interne offert à la page -----

def test_l_hote_vide_la_page_avant_d_emettre_et_n_offre_rien_d_interne():
    source = (BUREAU / "fenetre" / "igor_fenetre" / "hote.py").read_text()
    appliquer = source[source.index("def _appliquer_session"):source.index("def montrer")]
    assert appliquer.index("self.page.load(") < appliquer.index("session.emit(")
    passerelle = source[source.index("class Passerelle"):source.index("class Fenetre")]
    # Tout ce que la page peut appeler : `demander` et `pret`. Aucun autre @Slot, aucun signal interne.
    assert re.findall(r"@Slot\([^)]*\)\s+def (\w+)", passerelle) == ["demander", "pret"]
    assert re.findall(r"^    (\w+) = Signal", passerelle, re.M) == ["repondu", "session", "montrer"]
    assert "destroyed.connect" in source          # un pont détruit par la page : la fenêtre se ferme


def test_l_enfermement_rend_au_service_le_dossier_de_la_session():
    # « ProtectHome = tmpfs » vide aussi /run/user : sans « %t », le service ne démarre pas (essai-service.nix le montre).
    n = (BUREAU / "nixos" / "service.nix").read_text()
    assert 'BindPaths = [ "%h/.config/igor" "%t" ];' in n
    caches = re.search(r"InaccessiblePaths = \[([^\]]*)\];", n).group(1)
    assert re.findall(r'"([^"]+)"', caches) == ["%t/igor-cloisons", "%t/libvirt", "-/run/igor-whonix", "%t/igor-poste", "%h/.config/igor/poste",
                                                "-%t/ssh-agent", "%t/gcr", "%t/keyring", "%t/gnupg"]
    # Sans tiret, le dossier doit exister avant le service ; un agent SSH relancé pose une prise neuve : le service repart avec lui.
    assert all(f'"$session/{d}"' in n for d in ("gcr", "keyring", "gnupg"))
    assert 'partOf = [ "ssh-agent.service" ];' in n and '"ssh-agent.service"' in re.search(r"after = \[([^\]]*)\];", n).group(1)


# ----- une fenêtre d'Igor en demande une autre (la colonne, croquis 226) -----

def test_la_fenetre_maison_demande_une_page_et_le_service_n_ecrit_qu_un_nom(tmp_path):
    b = Banc(tmp_path)
    assert b.bureau.commander_fenetre({"commande": "ouvrir_page", "vers": "notes"}, lambda o: None) == {"ok": True}
    assert b.bureau._contenu()["ouvrir"]["page"] == "notes" and set(b.bureau._contenu()["ouvrir"]) == {"page", "a"}
    # Une demande par seconde au plus.
    assert b.bureau.commander_fenetre({"commande": "ouvrir_page", "vers": "fils"}, lambda o: None) == {"ok": False, "erreur": "occupe"}
    assert b.bureau._contenu()["ouvrir"]["page"] == "notes"


@pytest.mark.parametrize("vers", ["maison", "parler", "../notes", "", None, 3, ["notes"]])
def test_un_nom_hors_liste_n_est_pas_ecrit(tmp_path, vers):
    b = Banc(tmp_path)
    assert b.bureau.commander_fenetre({"commande": "ouvrir_page", "vers": vers}, lambda o: None) == {"ok": False, "erreur": "requete_invalide"}
    assert b.bureau._contenu()["ouvrir"] is None


def test_les_pages_ne_demandent_que_maison(tmp_path):
    b = Banc(tmp_path)
    pages = b.bureau.commander_pages
    assert pages({"commande": "ouvrir_page", "vers": "notes", "page": "fils"}, lambda o: None)["erreur"] == "requete_invalide"
    assert pages({"commande": "ouvrir_page", "vers": "maison", "page": "inconnue"}, lambda o: None)["erreur"] == "requete_invalide"
    assert pages({"commande": "ouvrir_page", "vers": "maison"}, lambda o: None)["erreur"] == "requete_invalide"
    assert pages({"commande": "ouvrir_page", "vers": "maison", "page": "fils"}, lambda o: None) == {"ok": True}
    assert b.bureau._contenu()["ouvrir"]["page"] == "maison"
