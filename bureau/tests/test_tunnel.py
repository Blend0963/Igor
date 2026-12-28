"""La pause du coupe-circuit (« igor-tunnel pause ») : le service ne fait que LIRE son état, pour la pastille de la barre.

Ni le service ni le site ne peuvent la lancer : pas de commande de prise, pas d'ordre, pas d'appel dans le paquet.
Dans la surcouche, deux gestes : « pause » (réglages rapides, après confirmation) et « reprise » ; polkit garde les deux."""
import ast
import json
import re
from pathlib import Path

from faux import FaussesActions, FauxCapteurs, FauxSite, Journal, T
from igor_bureau import ordres
from igor_bureau.capteurs import Releve, Releveur
from igor_bureau.config import Reglages
from igor_bureau.etat import CHEMIN_PAUSE_TUNNEL, FichierEtat, contenu_fichier, corps_etat, hors_tunnel
from igor_bureau.service import Bureau

RACINE = Path(__file__).resolve().parents[1]
PAQUET = {p.name: p.read_text() for p in (RACINE / "igor_bureau").glob("*.py")}
SURCOUCHE = {str(p.relative_to(RACINE)): p.read_text() for p in (RACINE / "surcouche").rglob("*") if p.suffix in (".qml", ".js")}


def bureau(tmp_path, pause):
    t = 1000.0
    return Bureau(FauxSite(), Releveur(FauxCapteurs(), horloge=lambda: t, periodes={}), Reglages(wifi_maison=("maison",), piece="bureau"),
                  FichierEtat(tmp_path / "etat.json"), FaussesActions(), log=Journal(), horloge=lambda: t, hors_tunnel=pause)


def test_l_etat_se_lit_dans_un_fichier_de_run_ecrit_par_le_systeme(tmp_path):
    assert CHEMIN_PAUSE_TUNNEL == "/run/igor-tunnel/pause"
    fichier = tmp_path / "pause"
    assert hors_tunnel(fichier) is False
    fichier.write_text("depuis=1700000000\n")
    assert hors_tunnel(fichier) is True
    # Un dossier ou un lien à la place du fichier : pas de pause annoncée.
    (tmp_path / "dossier").mkdir()
    assert hors_tunnel(tmp_path / "dossier") is False
    (tmp_path / "lien").symlink_to(fichier)
    assert hors_tunnel(tmp_path / "lien") is False


def test_le_fichier_d_etat_de_la_barre_dit_hors_tunnel_et_rien_ne_part_au_site(tmp_path):
    vide = Releve(None, None, None, None, None)
    assert contenu_fichier(vide, Reglages(), "relie", {}, None, T)["horsTunnel"] is False
    assert contenu_fichier(vide, Reglages(), "relie", {}, None, T, hors_tunnel=True)["horsTunnel"] is True
    for pause in (False, True):
        b = bureau(tmp_path, lambda: pause)
        b.tic()
        assert json.loads((tmp_path / "etat.json").read_text())["horsTunnel"] is pause
        assert b.commander({"commande": "etat"}, lambda o: None)["etat"]["horsTunnel"] is pause
        # Le site n'en sait rien : l'état envoyé garde sa forme.
        envoye = json.dumps(b._site.etats)
        assert "unnel" not in envoye and "pause" not in envoye
    assert "horsTunnel" not in (corps_etat(Releve("actif", None, None, None, None), Reglages()) or {})


def test_une_lecture_qui_echoue_ne_fait_pas_tomber_le_service(tmp_path):
    def casse():
        raise OSError("illisible")
    b = bureau(tmp_path, casse)
    b.tic()
    assert json.loads((tmp_path / "etat.json").read_text())["horsTunnel"] is False


def test_aucune_commande_de_la_prise_ne_touche_au_tunnel(tmp_path):
    b = bureau(tmp_path, lambda: False)
    for commande in ("tunnel", "tunnel_pause", "pause", "reprise", "igor-tunnel", "portail"):
        assert b.commander({"commande": commande}, lambda o: None) == {"ok": False, "erreur": "commande_inconnue"}, commande


def test_aucun_ordre_du_site_ne_touche_au_tunnel():
    assert ordres.ORDRES == ("verrouiller", "concentration")


def test_le_paquet_ne_lance_ni_pause_ni_reprise_il_lit_un_fichier():
    for nom, texte in PAQUET.items():
        arbre = ast.parse(texte)
        notices = {id(n.value) for n in ast.walk(arbre) if isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant)}
        chaines = [n.value for n in ast.walk(arbre) if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in notices]
        for chaine in chaines:
            if chaine == CHEMIN_PAUSE_TUNNEL:
                continue
            # Seule la commande « igor » en parle, dans une phrase affichée ; elle ne lance aucun programme.
            assert nom == "cli.py" or "igor-tunnel" not in chaine, (nom, chaine)
            assert "igor-portail" not in chaine and "wg-quick" not in chaine and chaine not in ("nft", "systemctl", "pkexec", "sudo"), (nom, chaine)
    # Le chemin n'apparaît que dans etat.py, et n'y est que lu.
    assert [nom for nom, texte in PAQUET.items() if CHEMIN_PAUSE_TUNNEL in texte] == ["etat.py"]
    assert "subprocess" not in PAQUET["cli.py"]
    corps = PAQUET["etat.py"].split("def hors_tunnel", 1)[1].split("\ndef ", 1)[0]
    assert "open(" not in corps and "write" not in corps and "unlink" not in corps and "subprocess" not in corps


def appels_du_tunnel():
    appels = []
    for nom, texte in SURCOUCHE.items():
        if Path(nom).name in ("autorisation.js", "Fausse.qml"):
            continue                    # les noms des services, pour reconnaître une phrase de polkit : rien n'y est lancé
        code = "\n".join(l.split("//", 1)[0] for l in texte.replace('"/run/igor-tunnel/pause"', '"(le fichier lu)"').replace("Panne de la maison : igor-tunnel pause.", "(phrase affichée)").replace('"/run/igor-tunnel-etat/etat"', '"(le relevé lu)"').splitlines())
        for m in re.finditer(r"\[([^\]]*igor-tunnel[^\]]*)\]", code):
            appels.append((nom, [mot.strip().strip("\"'") for mot in m.group(1).split(",")]))
        assert code.count("igor-tunnel") == len(re.findall(r"\[[^\]]*igor-tunnel[^\]]*\]", code)), nom
    return appels


def test_la_surcouche_ne_connait_que_deux_commandes_fixes_du_tunnel():
    # La pause depuis les réglages rapides : demande du propriétaire (27 décembre 2026). Les deux passent par polkit.
    appels = appels_du_tunnel()
    assert sorted(mots for _, mots in appels) == [["igor-tunnel", "pause"], ["igor-tunnel", "reprise"]], appels
    assert {Path(nom).name for nom, _ in appels} == {"Igor.qml"}


def test_la_pause_ne_part_que_des_reglages_rapides_apres_confirmation():
    code = {nom: "\n".join(l.split("//", 1)[0] for l in texte.splitlines()) for nom, texte in SURCOUCHE.items()}
    qui = [Path(nom).name for nom, texte in code.items() if "suspendreTunnel()" in texte]
    assert sorted(qui) == ["Igor.qml", "Rapide.qml"]
    rapide = next(t for n, t in code.items() if Path(n).name == "Rapide.qml")
    assert rapide.count("Igor.suspendreTunnel()") == 1
    agir = rapide.split("function agir(quoi)", 1)[1].split("\n    }", 1)[0]
    # La première demande ne fait que poser la question ; la commande est dans la branche de la seconde.
    assert agir.index("aConfirmer !== quoi") < agir.index("Igor.suspendreTunnel()")
    # Le rond pose ou retire la question, il ne la confirme jamais (un double clic non plus) : seul « Oui » le fait.
    rond = rapide.split("readonly property bool monte", 1)[1].split("\n            }", 1)[0]
    assert 'rapide.aConfirmer === "tunnel") rapide.aConfirmer = ""' in rond
    assert "suspendreTunnel" not in rond


def test_un_tunnel_coupe_ne_remonte_pas_pendant_la_pause():
    # Une mise à jour du système relance les services du démarrage : sans cette condition, le tunnel remontait seul.
    nix = (RACINE / "nixos" / "tunnel.nix").read_text()
    assert 'ConditionPathExists = [ cfg.fichier "!${etatPause}" ];' in nix
    # Dans l'ordre : la pause descend le tunnel puis pose le fichier ; la reprise l'enlève, puis remonte le tunnel.
    suspendre = nix[nix.index("suspendre = pkgs"):nix.index("reprendre = pkgs")]
    reprendre = nix[nix.index("reprendre = pkgs"):nix.index("uniteRelance =")]
    assert suspendre.index("systemctl stop") < suspendre.index("> ${etatPause}")
    assert reprendre.index("rm -f ${etatPause}") < reprendre.index("systemctl start")


def test_seuls_la_reprise_et_un_redemarrage_terminent_la_pause():
    nix = (RACINE / "nixos" / "tunnel.nix").read_text()
    assert "sleep.target" not in nix and "stop --no-block" not in nix
    unite = nix[nix.index("systemd.services.igor-tunnel-pause = {"):nix.index("systemd.services.igor-portail = {")]
    assert "restartIfChanged = false;" in unite and unite.count("${garderPause}") == 2
    # Sans fichier d'état, rien ne s'ouvre ; et si la reprise passe pendant ce temps, on referme.
    garder = nix[nix.index("garderPause = pkgs"):nix.index("reprendre = pkgs")]
    assert garder.index("|| exit 0") < garder.index("${ouvrirPause}") < garder.index("flush set")
