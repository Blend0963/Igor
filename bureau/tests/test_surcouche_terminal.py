"""L'espace « Terminal » de la surcouche : les règles pures (node), la place du vrai terminal, et ce que le code promet.

L'essai avec la vraie surcouche, foot, tmux et sshd est à part : surcouche/banc/essai-terminal.py."""
import re
import shutil

import pytest

from test_surcouche_js import SERVICES, js
from igor_poste import machines
from igor_poste.poste import COMMANDES

SURCOUCHE = SERVICES.parent
BUREAU = SURCOUCHE.parent
TERMINAL = SURCOUCHE / "terminal"
node = pytest.mark.skipif(shutil.which("node") is None, reason="node absent")
ICONES = set(re.findall(r"^    ([a-z]+): \"<", (SURCOUCHE / "composants" / "Icones.js").read_text(), re.M))


@node
def test_hyprland_laisse_le_trou_ou_la_surcouche_l_attend():
    marges = {k: int(v) for k, v in re.findall(r"(\w+) = (\d+)", re.search(r"gaps_out = \{ (top[^}]*)\}", (BUREAU / "nixos/hyprland.nix").read_text()).group(1))}
    theme = (SURCOUCHE / "Theme.qml").read_text()
    haut, hauteur = (int(re.search(rf"property int {n}: (\d+)", theme).group(1)) for n in ("barreHaut", "barreHauteur"))
    assert "exclusiveZone: Theme.barreHaut + Theme.barreHauteur - 4" in (SURCOUCHE / "barre" / "Barre.qml").read_text()
    for l, h in ((1280, 720), (1440, 960), (2560, 1440)):
        t = js("poste.js", "trou", l, h)
        assert (marges["left"], haut + hauteur - 4 + marges["top"]) == (t["x"], t["y"])
        assert (l - marges["left"] - marges["right"], h - t["y"] - marges["bottom"]) == (t["largeur"], t["hauteur"])
        assert t["largeur"] >= 700 and t["hauteur"] >= 300


@node
@pytest.mark.parametrize("ouvrir, attendu", [
    ({"page": "terminal", "nom": "serveur-1", "a": 1000}, "serveur-1"), ({"page": "terminal", "nom": "-oProxyCommand=x", "a": 1000}, ""), ({"page": "terminal", "nom": "a;b", "a": 1000}, ""),
    ({"page": "terminal", "nom": "Serveur", "a": 1000}, ""), ({"page": "terminal", "a": 1000}, ""), ({"page": "notes", "nom": "serveur-1", "a": 1000}, ""), ({"page": "terminal", "nom": "serveur-1", "a": 99999}, ""),
    (None, ""), ({"page": "terminal", "nom": ["serveur-1"], "a": 1000}, "")])
def test_une_page_ne_demande_qu_un_nom(ouvrir, attendu):
    assert js("fenetre.js", "terminalDemande", ouvrir, 0, 2000) == attendu
    if attendu:
        assert js("fenetre.js", "terminalDemande", ouvrir, ouvrir["a"], 2000) == ""      # une seule fois


@node
def test_le_formulaire_refuse_ce_que_le_poste_refuserait():
    bon = {"nom": "VM d'été", "adresse": " vm.exemple ", "utilisateur": "admin", "port": "", "genre": "linux"}
    m = js("poste.js", "saisie", bon)["machine"]
    assert m == {"nom": "vm-d-ete", "adresse": "vm.exemple", "utilisateur": "admin", "port": 22, "genre": "linux"}
    assert machines.une(m).nom == "vm-d-ete"
    for champ, valeurs in {"nom": ["", "--", "Local"], "adresse": ["", "-oProxyCommand=x", "a b", "a;b", "u@h", "a-"], "utilisateur": ["", "-l", "a b", "a@b"], "port": ["0", "70000", "x", "-1", "2 2"]}.items():
        for v in valeurs:
            assert js("poste.js", "saisie", {**bon, champ: v}).get("champ") == champ, (champ, v)
            if champ != "nom":
                with pytest.raises(machines.ListeFausse):
                    machines.une({**m, champ: int(v) if champ == "port" and v.lstrip("-").isdigit() else v})


@node
def test_onglets_chemin_tailles_tri():
    o = [{"nom": n, "lien": "ouverte"} for n in ("local", "a", "b", "c", "d", "e", "f")]
    vus = js("poste.js", "onglets", o, "f", 420, 92)
    assert vus["vus"][-1]["nom"] == "f" and vus["reste"] == 7 - len(vus["vus"]) and vus["large"] * len(vus["vus"]) <= 420
    trois = js("poste.js", "onglets", o[:3], "a", 420, 92)
    assert trois["reste"] == 0 and trois["large"] * 2 + 64 <= 420
    assert js("poste.js", "acote", o[:3], "a", "b") == "b" and js("poste.js", "acote", o[:1], "local", "") == ""
    long = js("poste.js", "chemin", "/opt/un-dossier-au-nom-long/encore/plus/profond/ici", 300)
    assert [m["nom"] for m in long][:2] == ["/", "…"] and long[-1] == {"nom": "ici", "chemin": "/opt/un-dossier-au-nom-long/encore/plus/profond/ici"}
    assert js("poste.js", "miettes", "/a/b", 5) == [{"nom": "/", "chemin": "/"}, {"nom": "a", "chemin": "/a"}, {"nom": "b", "chemin": "/a/b"}]
    assert [js("poste.js", "parent", c) for c in ("/a/b", "/a", "/", None)] == ["/a", "/", "", ""]
    assert [js("poste.js", "taille", t) for t in (0, 212, 1840, 1240000000, None, -1)] == ["0 o", "212 o", "1,8 Ko", "1,2 Go", "", ""]
    e = [{"nom": "d", "dossier": True}, {"nom": "a", "dossier": False, "taille": 1, "date": 9}, {"nom": "b", "dossier": False, "taille": 5, "date": 2}]
    assert [[x["nom"] for x in js("poste.js", "trier", e, t)] for t in ("Nom", "Date", "Taille")] == [["d", "a", "b"], ["d", "a", "b"], ["d", "b", "a"]]


@node
def test_igor_ne_recoit_que_le_texte_et_une_etape_n_est_faite_que_par_elle_meme():
    tours = [{"moi": True, "texte": "x" * 3000, "sortie": {"texte": "secret"}}] + [{"moi": False, "texte": "y"}] * 20
    fil = js("poste.js", "fil", tours)
    assert len(fil) == 12 and all(set(t) == {"de", "texte"} and len(t["texte"]) <= 2000 for t in fil)
    e = {"commande": "ls"}
    assert js("poste.js", "faite", e, 3, {"rang": 4, "commande": "ls"}) is True
    assert js("poste.js", "faite", e, -1, {"rang": 4, "commande": "ls"}) is False and js("poste.js", "faite", e, 4, {"rang": 4, "commande": "ls"}) is False
    assert js("poste.js", "faite", e, 3, {"rang": 4, "commande": "ls -la"}) is False


@node
def test_chaque_erreur_du_poste_a_sa_phrase():
    codes = set(re.findall(r'(?:"erreur": |Refus\(|SftpErreur\()"([a-z_]+)"', "\n".join(f.read_text() for f in (BUREAU / "igor_poste").glob("*.py"))))
    # Sans phrase à elles : ce qui serait une faute du code, et la demande de confirmation (une question, pas une erreur).
    codes -= {"commande_inconnue", "requete_invalide", "a_confirmer", "erreur"}
    muets = {c for c in codes | {"machine_fixe", "nom_pris", "saisie_refusee", "liste_illisible", "trop_de_machines", "ecriture_impossible", "expire", "cle_changee", "connus_illisible", "invite_inconnue", "acces_refuse"}
             if js("poste.js", "phrase", c) == "Échec de l'action"}
    assert muets == set()
    assert js("poste.js", "phrase", "jamais_vu") == "Échec de l'action"


def test_la_surcouche_n_appelle_que_des_commandes_connues():
    source = (SERVICES / "Poste.qml").read_text()
    appelees = set(re.findall(r'(?:appel|geste|_transferer)\("([a-z_]+)"', source))
    assert appelees and appelees <= set(COMMANDES)
    # Une seule ligne de commande part d'ici, constante ; ni nom, ni commande, ni chemin n'y entre.
    assert re.findall(r"execDetached\(([^)]*)\)", source) == ['["igor-poste", "terminal"]']
    # Le poste et Igor : deux prises, et la sortie ne part que dans la demande posée par la personne.
    assert source.count("sorties:") == 1 and "sorties: s ?" in source
    for f in TERMINAL.glob("*.qml"):
        t = f.read_text()
        assert "execDetached" not in t and "Process" not in t.replace("Processeur", "") and "Socket" not in t, f.name


def test_tout_texte_venu_d_ailleurs_est_brut_et_chaque_icone_existe():
    for f in TERMINAL.glob("*.qml"):
        t = f.read_text()
        assert not re.search(r"(?<![A-Za-z.])Text \{", t) and "RichText" not in t and "StyledText" not in t, f.name
        assert set(re.findall(r'icone: "([a-z]+)"', t)) <= ICONES, f.name
    assert "Text.PlainText" in (SURCOUCHE / "composants" / "Texte.qml").read_text()
    assert {"dossier", "archive", "code", "fichier"} <= ICONES


def test_le_raccourci_est_dans_l_aide_et_dans_hyprland():
    assert '["Machines du réseau", ["Super", "Maj", "Entrée"]]' in (SURCOUCHE / "panneaux" / "Raccourcis.js").read_text()
    assert 'hl.bind("SUPER + SHIFT + Return", lancer(${surcouche "terminal"}))' in (BUREAU / "nixos/hyprland.nix").read_text()
    assert "function terminal(): void { Poste.montrer(); }" in (SURCOUCHE / "Commandes.qml").read_text()


def test_le_poste_est_a_part_du_service_d_igor():
    n = (BUREAU / "nixos/poste.nix").read_text()
    assert 'KillMode = "process"' in n and '"IGOR_POSTE_SURCOUCHE=${pkgs.quickshell}"' in n
    for f in (BUREAU / "igor_bureau").rglob("*.py"):
        assert not re.search(r"^\s*(from|import) igor_poste", f.read_text(), re.M), f.name
    for f in (BUREAU / "igor_poste").glob("*.py"):
        t = f.read_text()
        assert not re.search(r"^\s*(import|from) (http|urllib(?!\.parse)|ssl|igor_bureau(?!\.texte))", t, re.M) and "AF_INET" not in t, f.name
