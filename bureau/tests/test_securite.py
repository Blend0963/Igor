"""Garde-fous lus dans le code du paquet : pas d'interpréteur de commandes, pas de port ouvert, pas d'adresse en dur."""
import re
from pathlib import Path

PAQUET = Path(__file__).resolve().parents[1] / "igor_bureau"
SOURCES = {p.name: p.read_text() for p in PAQUET.glob("*.py")}


def test_le_paquet_est_la():
    assert {"service.py", "ordres.py", "actions.py", "prise.py", "client.py", "capteurs_reels.py"} <= set(SOURCES)


def test_aucun_interpreteur_de_commandes():
    for nom, texte in SOURCES.items():
        code = "\n".join(l.split("#", 1)[0] for l in texte.splitlines())
        assert not re.search(r"shell\s*=\s*True|os\.system|os\.popen|\bpopen\(|\beval\(|\bexec\(|pty\.spawn|[\"'](?:ba|z|da)?sh[\"']\s*,\s*[\"']-c", code), nom


def test_les_commandes_du_systeme_ne_partent_que_de_six_modules():
    avec = {nom for nom, texte in SOURCES.items() if re.search(r"^\s*(import subprocess|from subprocess)", texte, re.M)}
    assert avec <= {"actions.py", "capteurs_reels.py", "question.py", "parole.py", "joints.py", "enceinte_mpv.py"}
    # parole.py ne lance que le lecteur de son, par des arguments fixes ; le son passe en mémoire.
    assert SOURCES["parole.py"].count("lancer(") == 1 and 'lancer([LECTEUR, "--media-role", "Communication", "--", f"/proc/self/fd/{fd}"]' in SOURCES["parole.py"]
    # enceinte_mpv.py ne lance que mpv, par des arguments fixes (test_enceinte_mpv.py) : ni titre, ni adresse, ni clé.
    assert SOURCES["enceinte_mpv.py"].count("Popen(") == 1 and "subprocess.Popen(commande_mpv(" in SOURCES["enceinte_mpv.py"]
    # joints.py ne lance que le choix de fichier du système, sans argument venu d'ailleurs, et hors du service.
    assert SOURCES["joints.py"].count("lancer(") == 1 and "lancer(CHOIX, " in SOURCES["joints.py"] and "choisir" not in SOURCES["service.py"]
    # question.py ne lance qu'UN programme, toujours le même (celui du service), avec la sorte pour seul argument.
    assert re.findall(r"self\._lancer\((\[[^\]]*\]),", SOURCES["question.py"]) == ["[self._programme, sorte]"]


def test_aucun_port_ouvert_seule_la_prise_unix_ecoute():
    for nom, texte in SOURCES.items():
        assert "AF_INET" not in texte and "http.server" not in texte and "socketserver" not in texte, nom
        if ".listen(" in texte or ".bind(" in texte:
            assert nom == "prise.py" and "AF_UNIX" in texte


def test_tout_passe_en_https_et_aucune_adresse_en_dur():
    for nom, texte in SOURCES.items():
        assert "http://" not in texte, nom
        assert not re.search(r"\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b", texte), nom
        for adresse in re.findall(r"https://[A-Za-z0-9][^\s\"'{}]*", texte):
            raise AssertionError(f"{nom} : adresse en dur {adresse}")


def test_les_ordres_traites_forment_une_liste_fermee():
    from igor_bureau import ordres
    assert ordres.ORDRES == ("verrouiller", "concentration")
