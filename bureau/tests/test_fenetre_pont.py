"""Le pont de la fenêtre « Maison » (sans Qt) : une liste fermée de commandes, à arguments simples, 16 Kio au plus ;
la réponse du service est relayée sans y toucher ; l'hôte n'accepte que `maison` et `--piece 1..9`."""
import json
import os
import socket
import sys
import threading
from pathlib import Path

import pytest

FENETRE = Path(__file__).resolve().parents[1] / "fenetre"
sys.path.insert(0, str(FENETRE))

from igor_fenetre import arguments  # noqa: E402
from igor_fenetre.pont import ABSENT, COMMANDES, DEMANDE_MAX, REFUS, Pont, demande_propre, piece_propre  # noqa: E402


class FauxService:
    """Une vraie prise Unix d'un instant : note la ligne reçue, répond ce qui est prévu."""

    def __init__(self, tmp_path, lignes):
        self.chemin = str(tmp_path / "igor.sock")
        self.recues = []
        self._lignes = lignes
        self._s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self._s.bind(self.chemin)
        self._s.listen(4)
        threading.Thread(target=self._servir, daemon=True).start()

    def _servir(self):
        while True:
            try:
                c, _ = self._s.accept()
            except OSError:
                return
            self.recues.append(c.makefile("rb").readline())
            for l in self._lignes:
                c.sendall(l if isinstance(l, bytes) else (json.dumps(l, ensure_ascii=False) + "\n").encode())
            c.close()


def test_la_liste_des_commandes_est_fermee_et_ce_sont_celles_de_la_maison():
    assert set(COMMANDES) == {"maison_vue", "maison_plan", "maison_action", "maison_ambiance", "maison_eteindre", "maison_alarme", "maison_serrure", "maison_appareils", "maison_placer", "ouvrir_page",
                              "maison_securite", "maison_camera", "maison_camera_regler", "maison_photo", "maison_musique", "maison_musique_image", "maison_musique_liste",
                              "maison_musique_agir", "maison_son", "maison_son_agir"}


@pytest.mark.parametrize("commande", ["parler", "etat", "telephone", "sonner", "voix", "fils", "fil_message", "concentration", "session", "piece", "maison", "", None, 3, ["maison_vue"]])
def test_une_commande_hors_liste_est_refusee_sans_toucher_la_prise(tmp_path, commande):
    service = FauxService(tmp_path, [{"ok": True}])
    assert Pont(service.chemin).demander(json.dumps({"commande": commande, "texte": "x"})) == REFUS
    assert service.recues == []


@pytest.mark.parametrize("demande", [
    {"commande": "maison_vue", "chemin": "/etc/passwd"},                       # un argument inconnu
    {"commande": "maison_action", "id": "light.a", "action": "exec"},
    {"commande": "maison_action", "id": ["light.a"], "action": "basculer"},
    {"commande": "maison_action", "id": "x" * 300, "action": "basculer"},
    {"commande": "maison_action", "id": "light.a", "action": "regler", "quoi": "teinte", "valeur": 3},
    {"commande": "maison_action", "id": "light.a", "action": "regler", "valeur": "40"},
    {"commande": "maison_action", "id": "light.a", "action": "regler", "valeur": True},
    {"commande": "maison_alarme", "action": "desarmer", "code": "12ab"},
    {"commande": "maison_alarme", "action": "desarmer", "code": "1" * 13},
    {"commande": "maison_alarme", "action": "couper"},
    {"commande": "maison_serrure", "id": "s_000000000000", "action": "ouvrir"}, {"commande": "maison_serrure", "id": "s_000000000000", "action": "deverrouiller", "confirme": "x"},
    {"commande": "maison_placer", "rev": "r", "emplacements": [], "meubles": []},
    {"commande": "maison_placer", "rev": "r", "plan": {}},
    {"commande": "maison_eteindre", "lampes": ["light.a"]},
    {"commande": "maison_camera", "entite": "camera.a"},
    {"commande": "maison_camera_regler", "masquee": "oui"},
    {"commande": "maison_photo", "nom": "../x.jpg"},
    {"commande": "maison_musique_agir", "geste": "Jouer!", "lecteur": "media_player.a"},
    {"commande": "maison_musique_agir", "geste": "jouer", "lecteur": "media_player.a", "uri": "x" * 321, "type": "track"},
    {"commande": "maison_son_agir", "geste": "volume", "cible": "general", "valeur": 100},
    {"commande": "maison_son_agir", "geste": "muet", "muet": 1},
])
def test_un_argument_hors_forme_est_refuse(demande):
    assert demande_propre(json.dumps(demande)) is None


@pytest.mark.parametrize("texte", ["", "x", "[]", "3", "null", '{"commande":"maison_vue"', None, 3, b'{"commande":"maison_vue"}', "[" * 5000])
def test_ce_qui_n_est_pas_un_objet_json_est_refuse(texte):
    assert demande_propre(texte) is None


def test_une_demande_de_plus_de_16_kio_est_refusee(tmp_path):
    service = FauxService(tmp_path, [{"ok": True}])
    grosse = json.dumps({"commande": "maison_placer", "rev": "r", "emplacements": {"light.l%d" % i: {"x": 1, "y": 1, "z": 1} for i in range(2000)}, "meubles": []})
    assert len(grosse) > DEMANDE_MAX and Pont(service.chemin).demander(grosse) == REFUS and service.recues == []


def test_une_demande_juste_part_reduite_et_la_reponse_revient_sans_y_toucher(tmp_path):
    reponse = '{"ok":true,"tuile":{"id":"light.a","nom":"<b>Lampe</b>","inconnu":[1,2]}}'
    service = FauxService(tmp_path, [(reponse + "\n").encode()])
    assert Pont(service.chemin).demander('{"commande":"maison_action","id":"light.a","action":"regler","quoi":"niveau","valeur":40}') == reponse
    assert json.loads(service.recues[0]) == {"commande": "maison_action", "id": "light.a", "action": "regler", "quoi": "niveau", "valeur": 40}


def test_seule_la_derniere_ligne_est_rendue(tmp_path):
    service = FauxService(tmp_path, [{"texte": "morceau"}, {"ok": False, "erreur": "verrouille"}])
    assert json.loads(Pont(service.chemin).demander('{"commande":"maison_vue"}')) == {"ok": False, "erreur": "verrouille"}


@pytest.mark.parametrize("lignes", [[], [b"pas du json\n"], [b"[1,2]\n"], [b"\xff\xfe\n"]])
def test_une_reponse_illisible_ou_absente_est_dite_service_absent(tmp_path, lignes):
    assert Pont(FauxService(tmp_path, lignes).chemin).demander('{"commande":"maison_vue"}') == ABSENT


def test_sans_service_le_pont_le_dit_sans_lever(tmp_path):
    assert Pont(str(tmp_path / "absente.sock")).demander('{"commande":"maison_vue"}') == ABSENT


def test_l_etat_de_la_session_est_lu_pour_l_hote(tmp_path):
    assert Pont(FauxService(tmp_path, [{"ok": True, "presence": "verrouille"}]).chemin).session_verrouillee() is True
    autre = tmp_path / "b"
    autre.mkdir()
    assert Pont(FauxService(autre, [{"ok": True, "presence": "actif"}]).chemin).session_verrouillee() is False
    assert Pont(str(tmp_path / "rien.sock")).session_verrouillee() is None


def test_le_code_de_l_alarme_traverse_le_pont_sans_y_rester(tmp_path):
    service = FauxService(tmp_path, [{"ok": True}])
    pont = Pont(service.chemin)
    pont.demander('{"commande":"maison_alarme","action":"desarmer","code":"839201"}')
    assert json.loads(service.recues[0])["code"] == "839201"
    assert "839201" not in repr(vars(pont))
    source = (FENETRE / "igor_fenetre" / "pont.py").read_text()
    assert "print(" not in source and "logging" not in source and "open(" not in source


# --- la ligne de commande et le rang de la pièce -----------------------------------------------------------------

@pytest.mark.parametrize("argv,attendu", [(["maison"], None), (["maison", "--piece", "1"], 1), (["maison", "--piece", "9"], 9)])
def test_les_seuls_arguments_acceptes(argv, attendu):
    assert arguments.lire(argv) == attendu


@pytest.mark.parametrize("argv", [[], ["salon"], ["maison", "--piece"], ["maison", "--piece", "0"], ["maison", "--piece", "10"], ["maison", "--piece", "Salon"],
                                  ["maison", "--piece", "1", "x"], ["maison", "--no-sandbox"], ["maison", "--remote-debugging-port=9222"], ["maison", "--piece", "１"],
                                  ["--piece", "1", "maison"], ["maison", "--piece", "1.0"], ["maison", "-platform", "xcb"]])
def test_tout_autre_argument_est_refuse(argv):
    with pytest.raises(arguments.Refus):
        arguments.lire(argv)


def test_piece_propre():
    assert [piece_propre(v) for v in (1, 9, 0, 10, "1", True, 1.0, None)] == [1, 9, None, None, None, None, None, None]


@pytest.mark.parametrize("env", [{"QTWEBENGINE_CHROMIUM_FLAGS": "--no-sandbox"}, {"QTWEBENGINE_CHROMIUM_FLAGS": "--foo --no-sandbox=1"}, {"QTWEBENGINE_DISABLE_SANDBOX": "1"},
                                 {"QTWEBENGINE_CHROMIUM_FLAGS": "--disable-web-security"}, {"QTWEBENGINE_CHROMIUM_FLAGS": "--remote-debugging-port=9"},
                                 {"QTWEBENGINE_REMOTE_DEBUGGING": "9222"}, {"QTWEBENGINE_CHROMIUM_FLAGS": "--disable-seccomp-filter-sandbox"},
                                 {"QTWEBENGINE_CHROMIUM_FLAGS": "--disable-setuid-sandbox --disable-namespace-sandbox"}])
def test_un_environnement_qui_coupe_le_bac_a_sable_est_refuse(env):
    with pytest.raises(arguments.Refus):
        arguments.verifier_environnement(env, uid=1000)


def test_l_administrateur_est_refuse_et_un_environnement_sain_passe():
    with pytest.raises(arguments.Refus):
        arguments.verifier_environnement({}, uid=0)
    arguments.verifier_environnement({"QTWEBENGINE_CHROMIUM_FLAGS": "--ozone-platform=wayland"}, uid=1000)


def test_l_hote_ne_coupe_jamais_le_bac_a_sable_et_n_ouvre_aucun_port():
    for fichier in (FENETRE / "igor_fenetre").glob("*.py"):
        code = "\n".join(l.split("#", 1)[0] for l in fichier.read_text().splitlines())
        if fichier.name != "arguments.py":
            assert "no-sandbox" not in code and "DISABLE_SANDBOX" not in code, fichier.name
        assert "AF_INET" not in code and "http.server" not in code and "subprocess" not in code and "os.system" not in code, fichier.name
        assert "remote-debugging" not in code or fichier.name == "arguments.py"
