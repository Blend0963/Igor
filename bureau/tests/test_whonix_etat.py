"""Le témoin de Whonix dans la barre (« igor-whonix-etat ») : ce que le portable voit, de dehors, de la passerelle.

Essayé avec un faux « systemctl » et de faux fichiers du noyau : aucune machine Whonix ici. Le relevé ne fait que lire."""
import json
import os
import re
import shutil
import subprocess
import time
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[1]
SCRIPT = RACINE / "nixos" / "igor-whonix-etat.sh"
ENTETE = "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode\n"
avec_bash = pytest.mark.skipif(shutil.which("bash") is None, reason="bash absent")
avec_node = pytest.mark.skipif(shutil.which("node") is None, reason="node absent")


def prise(distant, etat="01", uid=791):
    return f"   0: 0200000A:C350 {distant} {etat} 00000000:00000000 00:00000000 00000000   {uid}        0 1234 1\n"


class Banc:
    def __init__(self, t):
        self.t = t
        (t / "bin").mkdir()
        faux = t / "bin" / "systemctl"
        faux.write_text('#!/usr/bin/env bash\necho "$*" >> "$FAUX/journal"\ncat "$FAUX/unite-${!#}" 2>/dev/null || echo inactive\n')
        faux.chmod(0o755)
        (t / "image").write_text("")
        (t / "net" / "wx-gw" / "brport").mkdir(parents=True)
        (t / "net" / "wx-gw" / "carrier").write_text("1\n")
        (t / "tcp").write_text(ENTETE)

    def unite(self, nom, etat):
        (self.t / f"unite-{nom}").write_text(etat + "\n")

    def lire(self):
        env = {"PATH": f"{self.t / 'bin'}:{os.environ['PATH']}", "FAUX": str(self.t), "IGOR_WHONIX_IMAGE": str(self.t / "image"),
               "IGOR_WHONIX_RESEAU": str(self.t / "net"), "IGOR_WHONIX_TCP": str(self.t / "tcp"), "IGOR_WHONIX_UID": "791",
               "IGOR_WHONIX_POSTES": "p1.service p2.service", "IGOR_WHONIX_VEILLE": str(self.t / "veille"), "IGOR_WHONIX_MAJ": str(self.t / "etat")}
        r = subprocess.run(["bash", str(SCRIPT)], env=env, capture_output=True, text=True, timeout=20)
        assert r.returncode == 0 and r.stderr == "", r.stderr
        lu = dict(l.split("=") for l in r.stdout.splitlines())
        self.age, self.veille = lu.pop("age", None), lu.pop("veille", None)
        self.heure = lu.pop("posteheure", None)
        self.maj = (lu.pop("majpasserelle", None), lu.pop("majposte", None))
        return lu


@pytest.fixture
def banc(tmp_path):
    return Banc(tmp_path)


@avec_bash
def test_sans_image_le_temoin_n_existe_pas(banc):
    (banc.t / "image").unlink()
    assert banc.lire() == {"passerelle": "absente"}


@avec_bash
def test_passerelle_eteinte(banc):
    assert banc.lire() == {"passerelle": "arret", "pont": "non", "liaisons": "0", "postes": "0"}


@avec_bash
def test_passerelle_reliee_et_un_poste(banc):
    banc.unite("igor-whonix-passerelle.service", "active")
    banc.unite("p2.service", "active")
    (banc.t / "tcp").write_text(ENTETE + prise("08080808:01BB") + prise("01010101:2329"))
    assert banc.lire() == {"passerelle": "marche", "pont": "oui", "liaisons": "2", "postes": "1"}


@avec_bash
def test_ne_compte_que_les_liaisons_etablies_de_la_passerelle_vers_le_dehors(banc):
    banc.unite("igor-whonix-passerelle.service", "active")
    (banc.t / "tcp").write_text(ENTETE + prise("08080808:01BB", uid=1000) + prise("08080808:01BB", etat="02") + prise("0100007F:01BB"))
    assert banc.lire()["liaisons"] == "0"


@avec_bash
def test_pont_debranche_ou_illisible(banc):
    banc.unite("igor-whonix-passerelle.service", "active")
    (banc.t / "net" / "wx-gw" / "carrier").write_text("0\n")
    assert banc.lire()["pont"] == "non"
    shutil.rmtree(banc.t / "net" / "wx-gw")
    assert banc.lire()["pont"] == "non"


@avec_bash
def test_une_passerelle_en_panne_est_a_l_arret_et_le_releve_ne_fait_que_demander(banc):
    banc.unite("igor-whonix-passerelle.service", "failed")
    assert banc.lire()["passerelle"] == "arret"
    assert all(l.startswith(("show -P Active", "show --timestamp=unix -P Active")) for l in (banc.t / "journal").read_text().splitlines())
    code = "\n".join(l.split("#", 1)[0] for l in SCRIPT.read_text().splitlines())
    assert not re.search(r"systemctl (start|stop|restart)|pkexec|sudo", code)


@avec_bash
def test_passerelle_eteinte_un_navigateur_reste_ouvert_et_se_voit(banc):
    banc.unite("p1.service", "active")
    assert banc.lire()["postes"] == "1"


@avec_bash
def test_l_age_et_le_mot_de_la_veille(banc):
    faux = banc.t / "bin" / "systemctl"
    depuis = int(time.time() - 40)
    faux.write_text(f'#!/usr/bin/env bash\n[ "$4" = ActiveEnterTimestamp ] && echo @{depuis} || echo active\n')
    (banc.t / "veille").write_text("horloge\n")
    banc.lire()
    assert 38 <= int(banc.age) <= 50 and banc.veille == "horloge"
    (banc.t / "veille").write_text("$(id)\n")
    banc.lire()
    assert banc.veille == "rien"


@avec_bash
def test_les_jours_depuis_la_derniere_mise_a_jour_dite_faite(banc):
    banc.lire()
    assert banc.maj == ("999", "999")
    (banc.t / "etat").mkdir()
    for quoi, jours in (("passerelle", 9), ("poste", 0)):
        f = banc.t / "etat" / f"whonix-maj-{quoi}"
        f.touch()
        os.utime(f, (time.time() - jours * 86400 - 60,) * 2)
    banc.lire()
    assert banc.maj == ("9", "0")


@avec_bash
def test_l_heure_fausse_d_un_navigateur_ouvert(banc):
    (banc.t / "postes").write_text("heure\n")
    banc.lire()
    assert banc.heure == "non"                    # aucun navigateur ouvert : rien à dire
    banc.unite("p1.service", "active")
    banc.lire()
    assert banc.heure == "oui"


@avec_bash
def test_une_passerelle_qui_s_eteint_tourne_encore(banc):
    banc.unite("igor-whonix-passerelle.service", "deactivating")
    (banc.t / "tcp").write_text(ENTETE + prise("08080808:01BB"))
    assert banc.lire() == {"passerelle": "fin", "pont": "oui", "liaisons": "1", "postes": "0"}


def test_la_mise_a_jour_est_annoncee_apres_une_semaine_ou_si_jamais_notee():
    from test_surcouche_js import js
    base = "passerelle=marche\npont=oui\nliaisons=1\npostes=0\n"
    lu = js("whonix.js", "lire", base + "majpasserelle=6\nmajposte=0\n")
    assert js("whonix.js", "rappel", lu) == "" and js("whonix.js", "vueMaj", "reliee", lu)["mot"] == ""
    lu = js("whonix.js", "lire", base + "majpasserelle=7\nmajposte=999\n")
    assert js("whonix.js", "enRetard", lu) == ["passerelle", "poste"]
    assert "Tapez updatecheck dans la passerelle, puis" in js("whonix.js", "rappel", lu)
    assert js("whonix.js", "vueMaj", "reliee", lu)["mot"] == "Whonix à vérifier"
    # Une panne passe avant ; sans Whonix, aucun rappel.
    assert js("whonix.js", "vueMaj", "bloquee", lu)["mot"] == "Tor bloqué"
    assert js("whonix.js", "rappel", js("whonix.js", "lire", "passerelle=absente\nmajpasserelle=999\nmajposte=999\n")) == ""


def test_la_commande_de_mise_a_jour_ne_note_que_ce_que_l_on_dit_fait():
    n = (RACINE / "nixos" / "whonix.nix").read_text()
    maj = n[n.index("      maj)\n"):n.index("      etat)\n")]
    assert maj.index('= fait ] || exit 0') < maj.index("whonix-maj-$2")
    assert "sudo" not in maj and "pkexec" not in maj


def test_le_repli_du_tunnel_ne_prend_pas_les_cartes_de_whonix_pour_le_tunnel():
    # nmcli range les cartes « wx-… » parmi les tunnels : seule l'interface « maison » compte.
    texte = (RACINE / "surcouche" / "services" / "reel" / "ReseauReel.qml").read_text()
    assert '"TYPE,STATE,DEVICE"' in texte and 'champs[2] === "maison"' in texte


def etat(texte, tunnel):
    from test_surcouche_js import js
    return js("whonix.js", "etat", js("whonix.js", "lire", texte), tunnel)


@avec_node
@pytest.mark.parametrize("texte,tunnel,voulu", [
    ("", True, "absent"),
    ("passerelle=absente\n", True, "absent"),
    ("passerelle=arret\npont=non\nliaisons=0\npostes=0\n", True, "arret"),
    ("passerelle=marche\npont=oui\nliaisons=0\npostes=0\n", True, "attente"),
    ("passerelle=marche\npont=oui\nliaisons=2\npostes=0\n", True, "reliee"),
    ("passerelle=fin\npont=oui\nliaisons=2\npostes=0\n", True, "fin"),
    ("passerelle=marche\npont=oui\nliaisons=0\npostes=0\nage=20\nveille=rien\n", True, "demarre"),
    ("passerelle=marche\npont=oui\nliaisons=0\npostes=0\nage=20\nveille=horloge\n", True, "recale"),
    ("passerelle=fin\npont=oui\nliaisons=1\npostes=0\nage=9999\nveille=reconnexion\n", True, "recale"),
    ("passerelle=marche\npont=oui\nliaisons=1\npostes=0\nage=20\nveille=horloge\n", True, "reliee"),
    ("passerelle=marche\npont=oui\nliaisons=2\npostes=0\nage=9999\nveille=remis\n", True, "heure"),
    ("passerelle=marche\npont=oui\nliaisons=0\npostes=0\nage=900\nveille=abandon\n", True, "bloquee"),
    ("passerelle=marche\npont=oui\nliaisons=0\npostes=0\nage=20\nveille=horloge\n", False, "coupee"),
    # Tunnel descendu : une liaison encore inscrite dans le noyau est morte ; rien ne sort.
    ("passerelle=marche\npont=oui\nliaisons=2\npostes=0\n", False, "coupee"),
    # Débranchée du pont : les navigateurs ne la joignent pas, le témoin n'est pas vert.
    ("passerelle=marche\npont=non\nliaisons=2\npostes=0\n", True, "attente"),
])
def test_l_etat_montre(texte, tunnel, voulu):
    assert etat(texte, tunnel) == voulu


@avec_node
def test_un_releve_abime_ne_dit_rien():
    from test_surcouche_js import js
    assert js("whonix.js", "lire", "passerelle=<b>\nliaisons=-4\npostes=999999\n") == {"passerelle": "", "pont": False, "liaisons": 0, "postes": 0, "age": 9999, "veille": "rien", "majpasserelle": 0, "majposte": 0, "posteheure": False}


def test_la_surcouche_ne_lance_que_le_releve():
    texte = (RACINE / "surcouche" / "services" / "Whonix.qml").read_text()
    assert re.findall(r"command:\s*(\[.*?\])", texte) == ["[whonix.bin]"]
    for f in (RACINE / "surcouche").rglob("*.qml"):
        assert not re.search(r"igor-whonix[\"' ,]+(demarrer|arreter)", f.read_text()), f


def test_le_module_donne_le_releve_a_la_surcouche():
    assert "export IGOR_WHONIX=" in (RACINE / "nixos" / "outils.nix").read_text()
    assert "igor-whonix-etat.sh" in (RACINE / "nixos" / "whonix.nix").read_text()
