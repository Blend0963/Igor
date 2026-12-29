"""L'espace « Terminal » de la surcouche : les règles pures (node), la place du vrai terminal, et ce que le code promet.

L'essai avec la vraie surcouche, foot, tmux et sshd est à part : surcouche/banc/essai-terminal.py."""
import json
import re
import shutil
import subprocess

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


# ----- les vraies fonctions de Poste.qml, jouées par node : le poste et Igor répondent quand l'essai le veut -----

SCENE = r"""
const fs = require("fs"), vm = require("vm");
const q = fs.readFileSync(process.argv[1] + "/Poste.qml", "utf8"), Regles = {};
vm.createContext(Regles); vm.runInContext(fs.readFileSync(process.argv[1] + "/poste.js", "utf8"), Regles);
const bloc = i => { let d = 0; for (let k = q.indexOf("{", i); ; k++) { if (q[k] === "{") d++; if (q[k] === "}" && --d === 0) return q.slice(i, k + 1); } };
const fonction = n => { const i = q.indexOf("function " + n + "("); if (i < 0) throw Error(n); return bloc(i); };
const corps = n => { const i = q.indexOf(n + ": {"); return i < 0 ? /: (.*)/.exec(q.slice(q.indexOf(n + ": ")))[1] : bloc(i).slice(n.length + 2); };
const machines = ["A", "B"].map(n => ({ nom: n, titre: n, lien: "ouverte", etat: "invite", derniere: null }));
var etat = { actif: "A", deux: null, ensemble: false, onglets: machines }, nom = "A", cible = Regles.cible(etat), vue = true, la = true, actif = machines[0], ouverte = true;
var _vu = "A", _precedent = "", droite = "machine", aConfirmer = null, _jeton = 0, instantaneEnCours = false, ecrites = {}, empreinte = null, sortie = null, fichiers = null, choisi = null, apercu = null;
var _lecture = null, erreurFichiers = "", transfert = null, _transport = null, proposition = "", attend = false, tours = [], conversations = {};
const Theme = { demo: false }, oubliProposition = { restart() {} }, poste = { set _lecture(v) { _lecture = v; } };
const envois = [], dits = [], igor = [];
Object.defineProperty(globalThis, "choisiIci", { get: () => eval(/choisiIci: (.*)/.exec(q)[1]) });
const _onglet = n => machines.find(o => o.nom === n) || null, versTerminal = () => {}, dire = t => dits.push(t), montrer = () => dits.push("montrer");
const appel = (c, champs, fin) => { const e = { c, champs, fin, abandonner() { this.fin = () => {}; } }; envois.push(e); return e; };
const Igor = { demande: (r, a, fin) => igor.push({ r, fin }), phrase: x => x };
eval(["ecrire", "_ecrire", "confirmer", "renoncer", "instantaneEtEcrire", "lireFichiers", "aller", "choisir", "editer", "supprimer", "_transferer", "telecharger", "envoyer", "joindre", "accorderSortie", "demanderAIgor", "_ajouter", "geste", "demander", "ouvrir", "accepterProposition"].map(fonction).join("\n"));
const changer = () => { const c = Regles.cible(etat); if (c !== cible) { cible = c; eval(corps("onCibleChanged")); } };
const aller_a = n => { etat = Object.assign({}, etat, { actif: n }); nom = n; actif = _onglet(n); eval(corps("onNomChanged")); changer(); };
const ensemble = oui => { etat = Object.assign({}, etat, { deux: "B", ensemble: oui }); changer(); };
const ecrits = () => envois.filter(e => e.champs.confirme === true).map(e => [e.c, e.champs.nom, e.champs.texte || e.champs.chemin]);
const refuse = texte => envois.at(-1).fin({ ok: false, erreur: "a_confirmer", texte });
"""


def scene(jeu):
    r = subprocess.run(["node", "-e", SCENE + jeu, str(SERVICES)], capture_output=True, text=True, timeout=30)
    assert r.returncode == 0, r.stderr[-2000:]
    return json.loads(r.stdout)


@node
def test_une_question_ne_vaut_que_pour_sa_machine():
    r = scene("""
      const sorties = [];
      const jeu = f => { envois.length = dits.length = igor.length = 0; aConfirmer = null; instantaneEnCours = false; aller_a("A"); f(); sorties.push({ ecrits: ecrits(), dits: dits.slice(), question: aConfirmer && [aConfirmer.nom, aConfirmer.texte] }); };
      const demande = t => { ecrire(t, false); refuse(t); };
      jeu(() => { demande("rm -r a"); instantaneEtEcrire(); igor[0].fin({ ok: true }); });
      jeu(() => { demande("rm -r a"); instantaneEtEcrire(); aller_a("B"); igor[0].fin({ ok: true }); });
      jeu(() => { demande("rm -r a"); instantaneEtEcrire(); aller_a("B"); demande("rm -r b"); igor[0].fin({ ok: true }); });
      jeu(() => { demande("rm -r a"); instantaneEtEcrire(); aller_a("B"); aller_a("A"); demande("rm -r a"); igor[0].fin({ ok: true }); });
      jeu(() => { demande("rm -r a"); instantaneEtEcrire(); renoncer(); igor[0].fin({ ok: true }); });
      jeu(() => { ecrire("rm -r a", false); aller_a("B"); refuse("rm -r a"); });
      jeu(() => { demande("rm -r a"); ensemble(true); confirmer(); ensemble(false); });
      jeu(() => { demande("rm -r a"); instantaneEtEcrire(); igor[0].fin({ ok: false, erreur: "sans_instantane" }); });
      console.log(JSON.stringify(sorties));""")
    assert r[0]["ecrits"] == [["ecrire", "A", "rm -r a"]] and r[0]["dits"] == []
    for i in (1, 2, 3, 4):
        assert r[i]["ecrits"] == [] and r[i]["dits"] == ["Instantané créé, commande non écrite"], i
    assert r[2]["question"] == ["B", "rm -r b"] and r[3]["question"] == ["A", "rm -r a"]
    assert r[5]["question"] is None and r[5]["dits"] == ["Commande non écrite : autre onglet en vue"]
    assert r[6]["ecrits"] == [] and r[7]["ecrits"] == [] and r[7]["question"] == ["A", "rm -r a"]


@node
def test_les_fichiers_d_une_machine_ne_servent_pas_a_une_autre():
    r = scene("""
      const F = { ok: true, chemin: "/srv", entrees: [], gestes: [] };
      lireFichiers(""); envois.at(-1).fin(F);
      choisir({ nom: "a.txt", utilisable: true, dossier: false });
      const avant = [fichiers.nom, choisi.machine], ancienne = choisi, liste = fichiers;
      lireFichiers("/lent"); const lente = envois.at(-1);
      aller_a("B");
      const apres = [fichiers, choisi];
      lente.fin(F);                                    // la réponse de A arrive sur l'onglet de B
      const tard = fichiers;
      fichiers = liste; choisi = ancienne; envois.length = 0;      // même si l'écran montrait encore ceux de A
      editer(); supprimer(); telecharger(); envoyer(); aller("/srv/x"); choisir({ nom: "b", utilisable: true, dossier: true });
      const partis = envois.length;
      aller_a("A"); fichiers = liste; choisi = ancienne; envois.length = 0;
      supprimer(); refuse("rm a.txt"); const question = aConfirmer.texte; confirmer();
      const suppr = ecrits();
      envoyer(); aller_a("B"); envois.at(-1).fin({ ok: true, nom: "x" });
      joindre(); const j = envois.at(-1); aller_a("A"); j.fin({ ok: true, texte: "de B" });
      console.log(JSON.stringify({ avant, apres, tard, partis, question, suppr, sortie }));""")
    assert r == {"avant": ["A", "A"], "apres": [None, None], "tard": None, "partis": 0, "question": "rm a.txt", "suppr": [["supprimer", "A", "/srv/a.txt"]], "sortie": None}


@node
def test_une_sortie_sans_commande_connue_attend_un_accord():
    r = scene("""
      const S = { ok: true, commande: null, texte: "x", inconnue: true, confidentielle: false };
      sortie = S; demanderAIgor("quoi ?"); const sans = [igor[0].r.sorties, sortie !== null, dits.slice()];
      igor[0].fin({ ok: true }); attend = false;
      accorderSortie(); demanderAIgor("quoi ?"); const avec = [igor[1].r.sorties, sortie];
      console.log(JSON.stringify([sans, avec]));""")
    assert r == [[[], True, ["Question envoyée sans la sortie"]], [[{"commande": "", "texte": "x"}], None]]
    assert js("poste.js", "joignable", {"commande": "ls", "texte": "x"}) is True and js("poste.js", "joignable", {"inconnue": True, "accord": True, "confidentielle": True}) is False


@node
def test_une_page_ne_prend_pas_la_main_sur_un_terminal_en_vue():
    r = scene("""
      demander("B"); const vu = [proposition, envois.length, dits.slice()];
      accepterProposition(); const ouvert = [proposition, envois.map(e => [e.c, e.champs.nom])];
      envois.length = 0; demander("A"); const deja = [proposition, envois.length];
      vue = false; demander("B"); const ailleurs = [proposition, envois.map(e => e.champs.nom), dits.slice()];
      console.log(JSON.stringify([vu, ouvert, deja, ailleurs]));""")
    assert r == [["B", 0, []], ["", [["ouvrir", "B"]]], ["", 0], ["", ["B"], ["montrer"]]]
