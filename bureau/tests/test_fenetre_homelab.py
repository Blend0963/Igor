"""La fenêtre « Homelab », sans Qt : ses commandes, le lien avec igor-poste (pont_poste.py), la ligne de commande, la cloison."""
import json
import os
import pty
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

import pytest

BUREAU = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BUREAU / "fenetre"))
from igor_fenetre import arguments, table  # noqa: E402
from igor_fenetre.pont import REFUS  # noqa: E402
from igor_fenetre.pont_pages import FORMES as DU_SERVICE, PontPages  # noqa: E402
from igor_fenetre.pont_poste import (ABSENT, ANNULE, FORMES, GESTES, DELAI_S, ENTREE_S, HAUTEUR_MIN, LARGEUR_MIN, SANS_GESTE, SUIVI_MUET_S, Attache, Ligne, PontPoste, Suivi, absence, cadre_terminal, demande_propre, geste_exige,  # noqa: E402
                                     sens_propre)
from igor_poste import machines  # noqa: E402
from igor_poste import poste as poste_du_service  # noqa: E402
from igor_poste.poste import Poste  # noqa: E402

DOSSIER = str(BUREAU / "fenetre/page/pages")
EMPREINTE = "SHA256:" + "a" * 43
MACHINE = {"titre": "Serveur 1", "adresse": "192.0.2.7", "utilisateur": "admin", "port": 22, "genre": "linux", "web": {"port": 8006, "https": True}, "igor": "opn"}
BONNES = [
    {"commande": "ouvrir", "nom": "serveur-1"}, {"commande": "reconnecter", "nom": "local"}, {"commande": "fermer", "nom": "serveur-1", "confirme": True}, {"commande": "diviser", "nom": None},
    {"commande": "diviser", "nom": "serveur-1"}, {"commande": "ensemble", "actif": True}, {"commande": "ecrire", "nom": "local", "texte": "ls -l", "confirme": False}, {"commande": "cd", "nom": "local", "chemin": "/tmp/a b"},
    {"commande": "editer", "nom": "local", "chemin": "/etc/hosts"}, {"commande": "supprimer", "nom": "local", "chemin": "/tmp/x", "confirme": True}, {"commande": "fichiers", "nom": "local"},
    {"commande": "fichiers", "nom": "local", "chemin": "/"}, {"commande": "apercu", "nom": "local", "chemin": "/x"}, {"commande": "recevoir", "nom": "local", "chemin": "/x"}, {"commande": "envoyer", "nom": "local", "chemin": "/x"},
    {"commande": "sortie", "nom": "local"}, {"commande": "cle", "nom": "serveur-1"}, {"commande": "cle_accepter", "nom": "serveur-1", "empreinte": EMPREINTE}, {"commande": "cle_accepter", "machine": MACHINE, "empreinte": EMPREINTE},
    {"commande": "cle_installer", "nom": "serveur-1"}, {"commande": "machine_ecrire", "machine": MACHINE, "ancien": "serveur-1"}, {"commande": "machine_retirer", "nom": "serveur-1"}, {"commande": "cles_ici"},
    {"commande": "essayer", "nom": "serveur-1"}, {"commande": "essayer", "machine": MACHINE}, {"commande": "web", "nom": "serveur-1"}, {"commande": "web", "nom": "serveur-1", "port": 8443}]


class FauxPoste:
    """Une vraie prise : pour chaque connexion, `repondre(demande, dire, connexion, fds)`."""

    def __init__(self, chemin, repondre):
        self.recues, self._repondre = [], repondre
        Path(chemin).parent.mkdir(parents=True, exist_ok=True)
        self._s = socket.socket(socket.AF_UNIX)
        self._s.bind(str(chemin))
        self._s.listen(8)
        threading.Thread(target=self._servir, daemon=True).start()

    def _servir(self):
        while True:
            try:
                c, _ = self._s.accept()
            except OSError:
                return
            threading.Thread(target=self._une, args=(c,), daemon=True).start()

    def _une(self, c):
        brut, fds = b"", []
        while b"\n" not in brut:
            bloc, recus, _, _ = socket.recv_fds(c, 4096, 1)
            fds += recus
            if not bloc:
                return c.close()
            brut += bloc
        d = json.loads(brut)
        self.recues.append(d)
        try:
            self._repondre(d, lambda o: c.sendall((json.dumps(o) + "\n").encode()), c, fds)
        except OSError:
            pass
        c.close()

    def fermer(self):
        self._s.shutdown(socket.SHUT_RDWR)
        self._s.close()


def attendre(vrai, delai=5):
    fin = time.monotonic() + delai
    while time.monotonic() < fin:
        if vrai():
            return True
        time.sleep(0.01)
    return False


# ----- la table : chacune sa fenêtre -----

def test_homelab_n_est_servie_que_par_sa_fenetre():
    pages, homelab = table.lire(DOSSIER), table.lire(DOSSIER, "homelab")
    assert "homelab.html" not in pages.documents and not any("homelab" in f for f in pages.fichiers) and "homelab.html" not in pages.commandes
    assert homelab.documents == {"homelab.html": "homelab"} and set(homelab.commandes) == {"homelab.html"}
    assert {f for f in homelab.fichiers if f.endswith(".html")} == {"/homelab.html", "/vide.html"} and "/fils.js" not in homelab.fichiers
    # La colonne est la même des deux côtés ; seul change ce qui s'ouvre sur place.
    cle = lambda t: [(e["nom"], e["titre"], e["rang"]) for e in t.entrees]  # noqa: E731
    assert cle(pages) == cle(homelab)
    assert [e["nom"] for e in homelab.entrees if "document" in e] == ["homelab"] and all(("document" in e) != ("renvoi" in e) for t in (pages, homelab) for e in t.entrees)
    assert '"document":"homelab.html"' in table.script(DOSSIER, "homelab") and '"document":"homelab.html"' not in table.script(DOSSIER)


def test_une_fenetre_inconnue_arrete_le_demarrage(tmp_path):
    brut = json.loads(Path(DOSSIER, "pages.json").read_text())
    next(p for p in brut if p["nom"] == "homelab")["fenetre"] = "ailleurs"
    (tmp_path / "pages.json").write_text(json.dumps(brut))
    with pytest.raises(ValueError):
        table.lire(str(tmp_path))


def test_la_ligne_de_commande():
    noms = table.lire(DOSSIER).documents.values()
    assert arguments.lire_tout(["homelab"], noms) == ("homelab", False) and arguments.lire_tout(["homelab", "--terminal"], noms) == ("homelab", True)
    for mauvais in (["homelab", "serveur-1"], ["homelab", "--terminal", "serveur-1"], ["homelab", "--page", "fils"], ["homelab", "--terminal", "--terminal"], ["pages", "--page", "homelab"], ["homelab", "--no-sandbox"]):
        with pytest.raises(arguments.Refus):
            arguments.lire_tout(mauvais, noms)


def test_une_question_avec_trois_sorties_passe_et_rien_de_plus(tmp_path):
    recu = []
    FauxPoste(tmp_path / "s", lambda d, dire, c, fds: (recu.append(d), dire({"ok": True, "texte": "x"})))
    p = PontPages(str(tmp_path / "s"), table.lire(DOSSIER, "homelab").commandes)
    p.age = lambda: 0
    grande = {"commande": "homelab_aide", "quoi": "aide", "question": "é" * 1000, "machine": "Serveur 1", "systeme": "Debian", "sorties": [{"commande": "x", "texte": "é" * 8000}] * 3, "fil": [{"de": "moi", "texte": "é" * 2000}] * 12}
    assert json.loads(p.demander(json.dumps(grande, ensure_ascii=False), "homelab.html"))["ok"] is True and recu == [{**grande, "page": "homelab"}]
    for mauvais in ({**grande, "sorties": [{"commande": "x", "texte": "a" * 8001}]}, {**grande, "adresse": "x"}, {**grande, "quoi": "executer"}, {"commande": "homelab_corriger", "id": "x" * 20000}):
        assert p.demander(json.dumps(mauvais), "homelab.html") == REFUS
    assert p.demander('{"commande":"homelab"}', "fils.html") == REFUS and len(recu) == 1
    assert json.loads(p.demander('{"commande":"ouvrir_page","vers":"fils"}', "homelab.html"))["ok"] and recu[-1] == {"commande": "ouvrir_page", "vers": "fils", "page": "homelab"}


# ----- les commandes d'igor-poste -----

def test_la_liste_est_celle_du_poste_moins_ce_qui_est_a_l_hote():
    du_poste = {n[2:] for n in dir(Poste) if n.startswith("c_")}
    assert set(FORMES) == du_poste - {"attacher", "suivre"} and {d["commande"] for d in BONNES} == set(FORMES)
    assert not set(FORMES) & set(DU_SERVICE)         # un nom ne peut pas se tromper de service
    assert demande_propre('{"commande":"attacher"}') is None and demande_propre('{"commande":"suivre"}') is None


@pytest.mark.parametrize("d", BONNES, ids=lambda d: d["commande"])
def test_les_bonnes_formes_passent_telles_quelles(d):
    assert demande_propre(json.dumps(d)) == d


@pytest.mark.parametrize("d", [
    {"commande": "ouvrir"}, {"commande": "ouvrir", "nom": "-oProxyCommand=x"}, {"commande": "ouvrir", "nom": "a b"}, {"commande": "ouvrir", "nom": "a\n"}, {"commande": "ouvrir", "nom": ["a"]}, {"commande": "ouvrir", "nom": "a", "adresse": "x"},
    {"commande": "attacher"}, {"commande": "attacher", "fd": 3}, {"commande": "suivre"}, {"commande": "executer", "nom": "local", "texte": "ls"}, {"commande": ["ouvrir"], "nom": "a"}, {"commande": "ecrire", "nom": "local"},
    {"commande": "ecrire", "nom": "local", "texte": "ls", "envoyer": True}, {"commande": "ecrire", "nom": "local", "texte": "x" * 5000}, {"commande": "ecrire", "nom": "local", "texte": "x", "confirme": "oui"}, {"commande": "cd", "nom": "local"},
    {"commande": "cd", "nom": "local", "chemin": "/a\0b"}, {"commande": "essayer"}, {"commande": "essayer", "nom": "a", "machine": MACHINE}, {"commande": "essayer", "machine": {**MACHINE, "options": "x"}}, {"commande": "essayer", "machine": {**MACHINE, "adresse": ["x"]}},
    {"commande": "essayer", "machine": {**MACHINE, "web": {"port": 70000}}}, {"commande": "essayer", "machine": {**MACHINE, "web": {"port": 80, "chemin": "/x"}}}, {"commande": "cle_accepter", "empreinte": EMPREINTE}, {"commande": "cle_accepter", "nom": "a", "empreinte": "x"},
    {"commande": "web", "nom": "a", "port": 0}, {"commande": "web", "nom": "a", "port": True}, {"commande": "web", "nom": "a", "url": "x"}, {"commande": "ensemble", "actif": 1}, [], "x", None])
def test_les_autres_sont_refusees_sans_toucher_la_prise(tmp_path, d):
    poste = FauxPoste(tmp_path / "p", lambda d, dire, c, fds: dire({"ok": True}))
    assert PontPoste(str(tmp_path / "p"), lambda: 0).demander(1, json.dumps(d)) == REFUS and poste.recues == []


def test_ce_qui_change_quelque_chose_demande_un_vrai_geste(tmp_path):
    poste, age, geste = FauxPoste(tmp_path / "p", lambda d, dire, c, fds: dire({"ok": True})), [None], iter(range(1000))
    p = PontPoste(str(tmp_path / "p"), lambda: age[0], lambda: next(geste))
    libres = [d for d in BONNES if geste_exige(d) is None]
    assert {d["commande"] for d in libres} == {"fichiers", "cle", "cles_ici", "essayer"} and all("machine" not in d for d in libres)
    for d in BONNES:
        age[0] = None
        assert p.demander(1, json.dumps(d)) == ('{"ok":true}' if d in libres else SANS_GESTE)
        if d not in libres:
            age[0] = geste_exige(d) + 1
            assert p.demander(1, json.dumps(d)) == SANS_GESTE
            age[0] = 0.5
            assert p.demander(1, json.dumps(d)) == '{"ok":true}'
    assert poste.recues == [x for d in BONNES for x in [d]]
    assert set(GESTES) < set(FORMES) and max(GESTES.values()) <= 180


def test_un_geste_n_ecrit_pas_sans_fin(tmp_path):
    """« Écrire », puis « Écrire quand même » : deux gestes. Un instantané, puis la commande : un seul, et une seule écriture."""
    poste, geste, retenues = FauxPoste(tmp_path / "p", lambda d, dire, c, fds: dire({"ok": True})), [1], []
    p = PontPoste(str(tmp_path / "p"), lambda: 1, lambda: geste[0], retenues.append)
    ecrire, supprimer = {"commande": "ecrire", "nom": "local", "texte": "ls"}, {"commande": "supprimer", "nom": "local", "chemin": "/x"}
    accepter = {"commande": "cle_accepter", "nom": "serveur-1", "empreinte": EMPREINTE}
    dire = lambda d: p.demander(1, json.dumps(d))  # noqa: E731
    assert dire(ecrire) == dire(supprimer) == '{"ok":true}' and dire(accepter) == dire(ecrire) == SANS_GESTE
    assert dire({"commande": "sortie", "nom": "local"}) == '{"ok":true}'        # le reste n'est pas compté
    geste[0] = 2
    assert dire(accepter) == dire(ecrire) == '{"ok":true}' and dire(ecrire) == SANS_GESTE and len(poste.recues) == 5
    # Entrée est retenue dès la demande, puis un instant après que la ligne est posée ; jamais pour une lecture.
    assert len(retenues) == 6 and all(a >= DELAI_S and b == ENTREE_S for a, b in zip(retenues[::2], retenues[1::2])) and 0.5 <= ENTREE_S <= 1


def test_un_refus_dit_avant_la_demande_se_lit(tmp_path):
    """igor-poste refuse sans lire : il a pu raccrocher avant que la demande ne parte."""
    class L(Ligne):
        def _envoyer(self, *a): raise BrokenPipeError
    a, b = socket.socketpair()
    l = L.__new__(L)
    l._s, l._reste, l.raccroche = a, b"", False
    b.sendall(b'{"ok":false,"erreur":"refuse"}\n')
    b.close()
    l.dire({"commande": "suivre"})
    assert list(l.lignes()) == [{"ok": False, "erreur": "refuse"}]
    a.close()


def test_un_suivi_muet_se_refait(tmp_path, monkeypatch):
    monkeypatch.setattr("igor_fenetre.pont_poste.RETENTE_S", 0.05)
    monkeypatch.setattr("igor_fenetre.pont_poste.SUIVI_MUET_S", 0.3)
    assert 2 * poste_du_service.BATTEMENT_S < SUIVI_MUET_S <= 60
    dits = []

    def repondre(d, dire, c, fds):
        dire({"etat": {"verrouille": False, "n": 1}})
        c.recv(1)                               # puis plus rien, sans fermer
    poste = FauxPoste(tmp_path / "p", repondre)
    s = Suivi(str(tmp_path / "p"), dits.append)
    assert s.ouvert() is None
    s.lancer()
    assert attendre(lambda: s.ouvert() is True) and attendre(lambda: '{"absent":"arrete"}' in dits) and attendre(lambda: len(poste.recues) >= 2)
    s.arreter()


def test_ce_que_le_poste_dit_de_l_ecran_et_du_collage(tmp_path):
    s = Suivi(str(tmp_path / "p"), lambda t: None)
    o = lambda nom, sur: {"nom": nom, "collageEncadre": sur}  # noqa: E731
    for etat, ouvert, sur in (({"verrouille": True, "actif": "a", "deux": None, "ensemble": False, "onglets": [o("a", True)]}, False, True), ({"verrouille": False, "actif": "a", "deux": "b", "ensemble": False, "onglets": [o("a", True), o("b", False)]}, True, True),
                              ({"verrouille": False, "actif": "a", "deux": "b", "ensemble": True, "onglets": [o("a", True), o("b", False)]}, True, False), ({"actif": "a", "onglets": [o("a", False)]}, None, False), ({"actif": "z", "onglets": []}, None, False)):
        s._poser({"etat": etat})
        assert (s.ouvert(), s.collage_sur()) == (ouvert, sur), etat
    s._poser({"absent": "arrete"})
    assert s.ouvert() is None and s.collage_sur() is False


def test_une_question_a_igor_demande_un_geste(tmp_path):
    poste, age = FauxPoste(tmp_path / "s", lambda d, dire, c, fds: dire({"ok": True})), [None]
    p = PontPages(str(tmp_path / "s"), table.lire(DOSSIER, "homelab").commandes)
    aide = json.dumps({"commande": "homelab_aide", "quoi": "aide", "question": "x", "machine": "m"})
    assert json.loads(p.demander(aide, "homelab.html")) == {"ok": False, "erreur": "geste"}
    p.age = lambda: age[0]
    for a, passe in ((None, False), (61, False), (50, True), (50, True)):       # ouvrir une machine, attendre son invite, puis la question
        age[0] = a
        assert json.loads(p.demander(aide, "homelab.html"))["ok"] is passe
    age[0] = None
    assert json.loads(p.demander('{"commande":"homelab_aide","quoi":"procedures"}', "homelab.html"))["ok"] and len(poste.recues) == 3


def test_l_hote_branche_les_gardes():
    h, n = (BUREAU / "fenetre/igor_fenetre/hote_homelab.py").read_text(), (BUREAU / "fenetre/igor_fenetre/terminal_natif.py").read_text()
    assert "PontPoste(self._prise_poste, self.gestes.age, self.gestes.numero, self._retenir_entree)" in h
    assert "self._pont.age = self.gestes.age" in (BUREAU / "fenetre/igor_fenetre/hote_pages.py").read_text()
    assert "r.width() < LARGEUR_MIN or r.height() < HAUTEUR_MIN" in n and '"pasteClipboard"}' not in n


def test_les_lignes_d_un_essai_puis_la_reponse_et_raccrocher(tmp_path):
    parti = threading.Event()

    def repondre(d, dire, c, fds):
        dire({"etape": "adresse", "etat": "ok"})
        if d["nom"] == "lent":
            assert c.recv(1) == b""             # la fenêtre a raccroché
            return parti.set()
        dire({"ok": True, "reussi": True})
    FauxPoste(tmp_path / "p", repondre)
    p, lignes = PontPoste(str(tmp_path / "p")), []
    assert p.demander(1, '{"commande":"essayer","nom":"serveur-1"}', lignes.append) == '{"ok":true,"reussi":true}' and lignes == ['{"etape":"adresse","etat":"ok"}']
    fini = []
    t = threading.Thread(target=lambda: fini.append(p.demander(2, '{"commande":"essayer","nom":"lent"}', lignes.append)))
    t.start()
    assert attendre(lambda: len(lignes) == 2)
    p.arreter(3)
    assert t.is_alive()
    p.arreter(2)
    t.join(3)
    assert fini == [ANNULE] and parti.wait(3)


def test_pourquoi_il_manque(tmp_path):
    prise = str(tmp_path / "igor-poste/fenetre/prise")
    assert absence(prise) == "desactive" and PontPoste(prise).demander(1, '{"commande":"cles_ici"}') == ABSENT
    os.makedirs(os.path.dirname(prise))
    assert absence(prise) == "arrete"


def test_l_etat_se_suit_tombe_et_revient(tmp_path, monkeypatch):
    monkeypatch.setattr("igor_fenetre.pont_poste.RETENTE_S", 0.05)
    prise, dits, vivants = tmp_path / "igor-poste/fenetre/prise", [], []

    def repondre(d, dire, c, fds):
        assert d == {"commande": "suivre"}
        dire({"etat": {"machines": [], "n": len(vivants)}})
        dire({"etat": {"machines": [], "n": len(vivants)}})
        vivants.append(c)
        c.recv(1)
    s = Suivi(str(prise), dits.append)
    s.lancer()
    assert attendre(lambda: dits == ['{"absent":"desactive"}'])
    prise.parent.mkdir(parents=True)
    assert attendre(lambda: dits[-1] == '{"absent":"arrete"}')
    poste = FauxPoste(prise, repondre)
    assert attendre(lambda: dits[-1] == '{"etat":{"machines":[],"n":0}}') and len(dits) == 3       # le même état n'est pas redit
    poste.fermer()
    vivants[0].shutdown(socket.SHUT_RDWR)
    assert attendre(lambda: dits[-1] == '{"absent":"arrete"}')
    prise.unlink()
    FauxPoste(prise, lambda d, dire, c, fds: dire({"ok": False, "erreur": "refuse"}))
    assert attendre(lambda: dits[-1] == '{"absent":"refuse"}')
    s.arreter()
    time.sleep(0.1)
    n = len(dits)
    time.sleep(0.2)
    assert len(dits) == n


def test_le_terminal_part_avec_son_descripteur_et_se_rebranche(tmp_path, monkeypatch):
    monkeypatch.setattr("igor_fenetre.pont_poste.RETENTE_S", 0.05)
    maitre, esclave = pty.openpty()
    lachez, branches = threading.Event(), []

    def repondre(d, dire, c, fds):
        assert d == {"commande": "attacher"} and len(fds) == 1 and os.isatty(fds[0])
        os.write(fds[0], b"bonjour")
        os.close(fds[0])
        dire({"attache": True})
        lachez.wait(5)
        lachez.clear()
        dire({"ok": True})
    poste = FauxPoste(tmp_path / "p", repondre)
    a = Attache(str(tmp_path / "p"), esclave, branches.append)
    a.lancer()
    assert attendre(lambda: branches == [True]) and os.read(maitre, 100) == b"bonjour"
    lachez.set()                                    # tmux s'est arrêté : on recommence, avec le même terminal
    assert attendre(lambda: branches == [True, False, True]) and len(poste.recues) == 2
    a.arreter()                                     # écran verrouillé
    assert attendre(lambda: branches[-1] is False)
    a.lancer()
    assert attendre(lambda: branches[-1] is True)
    a.arreter()
    os.close(maitre)
    os.close(esclave)


def test_le_cadre_et_la_taille():
    assert cadre_terminal('{"x":10.4,"y":-3,"l":800,"h":400}') == (10, -3, 800, 400)
    assert (LARGEUR_MIN, HAUTEUR_MIN) == (400, 120) and cadre_terminal('{"x":0,"y":0,"l":400,"h":120}')
    for mauvais in ("null", None, "", "[]", '{"x":1}', '{"x":0,"y":0,"l":399,"h":400}', '{"x":0,"y":0,"l":400,"h":119}', '{"x":0,"y":0,"l":60,"h":24}', '{"x":0,"y":0,"l":10,"h":400}', '{"x":0,"y":0,"l":1e9,"h":400}', '{"x":0,"y":0,"l":NaN,"h":400}', '{"x":true,"y":0,"l":100,"h":400}', '{"x":0,"y":0,"l":100,"h":400,"z":1}'):
        assert cadre_terminal(mauvais) is None
    assert [sens_propre('{"sens":%s}' % s) for s in ("1", "-1", "0", "2", "true", '"1"')] == [1, -1, 0, None, None, None]


# ----- la cloison, et ce que l'hôte offre à la page -----

def test_la_cloison_ne_donne_la_prise_des_terminaux_qu_a_homelab():
    code = "\n".join(l for l in (BUREAU / "fenetre/igor-fenetre.sh").read_text().splitlines() if not l.startswith("#"))
    assert 'poste=/var/empty/igor; [ "$prise" != homelab ] || poste="$execution/igor-poste/fenetre"' in code
    assert code.count("igor-poste") == 1 and code.count('--ro-bind-try "$poste" "$poste"') == 1
    assert code.rstrip().endswith('-- @python@ -P -m igor_fenetre "$@"')     # la ligne qu'igor-poste reconnaît (igor_poste/prise.py)


def test_l_hote_ne_publie_ni_attacher_ni_suivre():
    source = (BUREAU / "fenetre/igor_fenetre/hote_homelab.py").read_text()
    classe = source.split("class PasserelleHomelab")[1].split("class FenetreHomelab")[0]
    assert re.findall(r"def ([a-zA-Z]\w*)\(self", classe) == ["poste", "posteArreter", "placerTerminal", "terminalFocus", "terminalTaille", "pret"]
    assert set(re.findall(r"^    (\w+) = Signal", classe, re.M)) == {"posteRepondu", "posteFlux", "posteEtat", "terminalRaccourci"}


# ----- la page et le reste du bureau, face à ce que le poste admet -----
PAGE = BUREAU / "fenetre/page/pages"


@pytest.mark.skipif(shutil.which("node") is None, reason="node absent")
def test_le_formulaire_refuse_ce_que_le_poste_refuserait():
    config, poste = (PAGE / "homelab-config.js").read_text(), (PAGE / "homelab-poste.js").read_text()
    lire = config[config.index("  function lire(f, ancien) {"):config.index("  // o : { depart")]
    nom = re.search(r"P\.nomDe = function .*", poste).group(0)
    bon = {"titre": "VM d'été", "adresse": " vm.exemple ", "utilisateur": "admin", "port": "", "genre": "linux", "web": "", "https": True}
    cas = [bon, {**bon, "adresse": "2001:db8::7", "port": "2222", "web": "8006", "igor": "opn"}]
    faux = {"titre": ["", "--", "Local", "a" * 41], "adresse": ["", "-oProxyCommand=x", "a b", "a;b", "u@h", "a-"], "utilisateur": ["", "-l", "a b", "a@b"], "port": ["0", "70000", "x", "-1", "2 2"], "web": ["0", "70000", "x"]}
    essais = [(champ, v) for champ, valeurs in faux.items() for v in valeurs]
    r = subprocess.run(["node", "-e", "var P = {};" + nom + lire + "console.log(JSON.stringify(JSON.parse(process.argv[1]).map(function (f) { return lire(f, ''); })))",
                        json.dumps(cas + [{**bon, c: v} for c, v in essais])], capture_output=True, text=True, timeout=30)
    assert r.returncode == 0, r.stderr
    rendus = json.loads(r.stdout)
    for m in (x["machine"] for x in rendus[:2]):
        assert demande_propre(json.dumps({"commande": "machine_ecrire", "machine": m}))
        assert machines.une({"nom": "essai", **m}).adresse in ("vm.exemple", "2001:db8::7")
    base = rendus[0]["machine"]
    for (champ, v), rendu in zip(essais, rendus[2:]):
        assert rendu.get("champ") == champ, (champ, v)
        if champ != "titre":
            x = int(v) if champ in ("port", "web") and v.lstrip("-").isdigit() else v
            with pytest.raises(machines.ListeFausse):
                machines.une({"nom": "essai", **base, champ: {"port": x} if champ == "web" else x})


def test_chaque_erreur_a_sa_phrase():
    """Celles d'igor-poste et celles que l'hôte ajoute ; hors ce qui serait une faute du code, et la question d'une confirmation."""
    source = "\n".join(f.read_text() for f in [*(BUREAU / "igor_poste").glob("*.py"), BUREAU / "fenetre/igor_fenetre/pont_poste.py"])
    codes = set(re.findall(r'(?:"erreur": ?|\\?"erreur\\?":|Refus\(|SftpErreur\()\\?"([a-z_]+)', source)) - {"commande_inconnue", "requete_invalide", "a_confirmer", "erreur"}
    phrases = (PAGE / "homelab-poste.js").read_text().split("var PHRASES = {")[1].split("};")[0]
    assert len(codes) > 25 and {c for c in codes if not re.search(rf"\b{c}:", phrases)} == set()


def test_la_page_n_appelle_que_des_commandes_admises():
    appelees = {c for f in PAGE.glob("homelab-*.js") for c in re.findall(r'(?:P\.appel|\bgeste)\("([a-z_]+)"', f.read_text())}
    assert "ouvrir" in appelees and appelees <= set(FORMES)


def test_le_raccourci_la_surcouche_et_hyprland_ouvrent_la_meme_fenetre():
    assert '["Machines du réseau", ["Super", "Maj", "Entrée"]]' in (BUREAU / "surcouche/panneaux/Raccourcis.js").read_text()
    n = (BUREAU / "nixos/hyprland.nix").read_text()
    assert '/bin/igor-fenetre homelab --terminal"}' in n and 'match = { class = "^igor-homelab$" }, maximize = true' in n
    assert "Quickshell.execDetached(Regles.commandeHomelab(true))" in (BUREAU / "surcouche/services/Fenetre.qml").read_text()
    for f in [*(BUREAU / "surcouche").rglob("*.qml"), *(BUREAU / "nixos").glob("*.nix")]:
        assert not re.search(r"IGOR_POSTE_(LA|SURCOUCHE)|igor-poste terminal|\bPoste\.|surcouche \"terminal\"", f.read_text()), f.name


def test_le_service_des_terminaux_est_a_part_de_celui_d_igor():
    n = (BUREAU / "nixos/poste.nix").read_text()
    assert 'KillMode = "process"' in n and '"IGOR_POSTE_FENETRE=${pkgs.python3.interpreter}"' in n and "default = config.igor.bureau.enable;" in n
    assert "igor-poste" in re.search(r"InaccessiblePaths = .*?;", (BUREAU / "nixos/service.nix").read_text(), re.S).group(0)
    for f in (BUREAU / "igor_bureau").rglob("*.py"):
        assert not re.search(r"^\s*(from|import) igor_poste", f.read_text(), re.M), f.name
    for f in (BUREAU / "igor_poste").glob("*.py"):
        t = f.read_text()
        assert not re.search(r"^\s*(import|from) (http|urllib(?!\.parse)|ssl|igor_bureau(?!\.texte))", t, re.M), f.name


def test_deverrouille_on_retrouve_le_terminal_meme_si_la_page_l_a_retire_la_premiere():
    from igor_fenetre.pont_poste import terminal_a_retrouver
    assert terminal_a_retrouver(True, None, 100.0)
    assert terminal_a_retrouver(False, 98.7, 100.0)          # la page a su le verrouillage avant l'hôte
    assert not terminal_a_retrouver(False, 60.0, 100.0)      # la personne était passée à un autre onglet
    assert not terminal_a_retrouver(False, None, 100.0)
