"""Les capteurs : une interface simple, simulée ici. Un capteur absent ou en panne ne fait jamais tomber le service.

La partie « réelle » (igor_bureau/capteurs_reels.py) n'est essayée ici que par ses fonctions pures (lecture de fichiers
dans un faux /sys et un faux /proc, analyse de sorties de commandes recopiées de la documentation) : jamais sur une
vraie machine.
"""
import os

import pytest

from faux import FauxCapteurs, Journal
from igor_bureau import capteurs_reels as reels
from igor_bureau.capteurs import Batterie, Generation, Machine, Releveur
from igor_bureau.config import Reglages


def test_releve_complet():
    r = Releveur(FauxCapteurs(), horloge=lambda: 0.0).relever()
    assert r.presence == "actif" and r.batterie == Batterie(80, False) and r.visio is False and r.wifi == "maison"
    assert r.machine.generation == Generation(142, 1_700_000_000_000 - 3_600_000) and r.machine.generations == 12


@pytest.mark.parametrize("nom", ["session", "batterie", "visio", "wifi", "machine"])
def test_un_capteur_en_panne_donne_une_valeur_manquante_pas_une_chute(nom):
    journal = Journal()
    r = Releveur(FauxCapteurs(**{nom: RuntimeError("secret /chemin/prive")}), horloge=lambda: 0.0, log=journal).relever()
    champ = "presence" if nom == "session" else nom
    assert getattr(r, champ) is None
    autres = {"presence", "batterie", "visio", "wifi", "machine"} - {champ}
    assert all(getattr(r, a) is not None for a in autres)
    assert "secret" not in journal.tout() and "RuntimeError" in journal.tout()   # le type de l'erreur, jamais son texte


def test_la_panne_n_est_dite_qu_une_fois_puis_le_retour():
    journal = Journal()
    capteurs = FauxCapteurs(visio=OSError("x"))
    r = Releveur(capteurs, horloge=lambda: 0.0, log=journal)
    r.relever(); r.relever(); r.relever()
    assert len(journal.lignes) == 1
    capteurs.valeurs["visio"] = True
    assert r.relever().visio is True
    assert len(journal.lignes) == 2


@pytest.mark.parametrize("nom,valeur", [
    ("session", "ouvert"), ("session", 3), ("batterie", Batterie(140, True)), ("batterie", Batterie(True, True)), ("batterie", 80),
    ("visio", "oui"), ("wifi", 12), ("wifi", "x" * 33), ("wifi", ""), ("machine", {"generations": 1}),
])
def test_une_valeur_de_mauvaise_forme_est_une_valeur_manquante(nom, valeur):
    r = Releveur(FauxCapteurs(**{nom: valeur}), horloge=lambda: 0.0, log=Journal()).relever()
    assert getattr(r, "presence" if nom == "session" else nom) is None


def test_machine_les_champs_faux_manquent_un_par_un():
    r = Releveur(FauxCapteurs(machine=Machine(disque_libre=-1, disque_total=100, generation="142", generations=True)), horloge=lambda: 0.0).relever()
    assert r.machine == Machine(disque_libre=None, disque_total=100, generation=None, generations=None)
    r = Releveur(FauxCapteurs(machine=Machine(50, 100, Generation(-3, 5), 0)), horloge=lambda: 0.0).relever()
    assert r.machine == Machine(50, 100, None, 0)                       # un numéro faux : pas de version du tout
    r = Releveur(FauxCapteurs(machine=Machine(50, 100, Generation(3, "hier"), 2)), horloge=lambda: 0.0).relever()
    assert r.machine == Machine(50, 100, Generation(3, None), 2)        # une date fausse : le numéro reste


def test_les_capteurs_lents_ne_sont_relus_qu_a_leur_cadence():
    t = [0.0]
    capteurs = FauxCapteurs()
    r = Releveur(capteurs, horloge=lambda: t[0], periodes={"session": 0, "visio": 0, "batterie": 30, "wifi": 30, "machine": 600})
    for instant in (0, 5, 10, 31, 601):
        t[0] = float(instant)
        r.relever()
    assert capteurs.appels == {"session": 5, "visio": 5, "batterie": 3, "wifi": 3, "machine": 2}


# --- les fonctions pures des capteurs réels ---

def test_batterie_lue_dans_sys(tmp_path):
    for nom, type_, capacite, statut in (("AC", "Mains", None, None), ("BAT0", "Battery", "73\n", "Discharging\n")):
        d = tmp_path / "class" / "power_supply" / nom
        d.mkdir(parents=True)
        (d / "type").write_text(type_ + "\n")
        if capacite:
            (d / "capacity").write_text(capacite)
            (d / "status").write_text(statut)
    assert reels.lire_batterie(str(tmp_path)) == Batterie(73, False)
    (tmp_path / "class" / "power_supply" / "BAT0" / "status").write_text("Charging\n")
    assert reels.lire_batterie(str(tmp_path)) == Batterie(73, True)
    (tmp_path / "class" / "power_supply" / "BAT0" / "status").write_text("Full\n")
    assert reels.lire_batterie(str(tmp_path)).en_charge is True


def test_sans_batterie_rien(tmp_path):
    assert reels.lire_batterie(str(tmp_path)) is None
    d = tmp_path / "class" / "power_supply" / "BAT0"
    d.mkdir(parents=True)
    (d / "type").write_text("Battery\n")
    (d / "capacity").write_text("beaucoup\n")
    assert reels.lire_batterie(str(tmp_path)) is None


def test_une_batterie_de_souris_n_est_pas_celle_du_portable(tmp_path):
    d = tmp_path / "class" / "power_supply" / "hidpp_battery_0"
    d.mkdir(parents=True)
    (d / "type").write_text("Battery\n")
    (d / "scope").write_text("Device\n")
    (d / "capacity").write_text("20\n")
    (d / "status").write_text("Discharging\n")
    assert reels.lire_batterie(str(tmp_path)) is None


def test_presence_selon_logind():
    assert reels.presence_de_logind("LockedHint=no\nIdleHint=no\n") == "actif"
    assert reels.presence_de_logind("LockedHint=yes\nIdleHint=no\n") == "verrouille"
    assert reels.presence_de_logind("IdleHint=yes\nLockedHint=yes\n") == "veille"
    assert reels.presence_de_logind("IdleHint=yes\nLockedHint=no\n") == "veille"
    assert reels.presence_de_logind("") is None
    assert reels.presence_de_logind("LockedHint=peut-etre\n") is None


def test_ssid_lu_dans_la_sortie_de_iw():
    sortie = "phy#0\n\tInterface wlan0\n\t\tifindex 3\n\t\ttype managed\n\t\tssid Ma Maison 5G\n\t\tchannel 36 (5180 MHz)\n"
    assert reels.ssid_de_iw(sortie) == "Ma Maison 5G"
    assert reels.ssid_de_iw("phy#0\n\tInterface wlan0\n\t\ttype managed\n") is None
    assert reels.ssid_de_iw("") is None


def test_micro_en_service_selon_pactl():
    assert reels.micro_en_service("") is False
    assert reels.micro_en_service("71\t52\t70\tPipeWire\tfloat32le 2ch 48000Hz\n") is True
    sources = "52\talsa_output.carte.monitor\tPipeWire\ts32le 2ch 48000Hz\tRUNNING\n53\talsa_input.carte\tPipeWire\ts32le 2ch 48000Hz\tRUNNING\n"
    spectre, appel = "71\t52\t70\tPipeWire\tfloat32le 1ch 48000Hz\n", "72\t53\t70\tPipeWire\tfloat32le 1ch 48000Hz\n"
    assert reels.micro_en_service(spectre, sources) is False            # le spectre écoute ce qui sort, pas le micro
    assert reels.micro_en_service(spectre + appel, sources) is True


def test_micro_dont_la_source_reste_inconnue_compte_comme_utilise(tmp_path):
    def lancer(cmd):
        if "source-outputs" in cmd:
            return "71\t52\t70\tPipeWire\tfloat32le 1ch 48000Hz\n"
        raise OSError("pactl")
    (tmp_path / "123" / "fd").mkdir(parents=True)
    c = object.__new__(reels.CapteursReels)
    c._proc, c._lancer = str(tmp_path), lancer
    assert c.visio() is True


def test_camera_en_service_selon_proc(tmp_path):
    (tmp_path / "123" / "fd").mkdir(parents=True)
    (tmp_path / "self").mkdir()
    os.symlink("/dev/null", tmp_path / "123" / "fd" / "0")
    assert reels.camera_en_service(str(tmp_path)) is False
    os.symlink("/dev/video0", tmp_path / "123" / "fd" / "7")
    assert reels.camera_en_service(str(tmp_path)) is True


def test_processus_de_verrouillage_vu_dans_proc(tmp_path):
    (tmp_path / "200").mkdir()
    (tmp_path / "200" / "comm").write_text("hyprlock\n")
    assert reels.processus_present(str(tmp_path), ("hyprlock",)) is True
    assert reels.processus_present(str(tmp_path), ("autre",)) is False
    assert reels.processus_present(str(tmp_path), ()) is False


def profils(dossier, numeros, courante=None, heure=1_700_000_000):
    """Un faux /nix/var/nix/profiles : un lien par version, et « system » qui montre celle en service."""
    dossier.mkdir(exist_ok=True)
    for n in numeros:
        lien = dossier / f"system-{n}-link"
        os.symlink(f"/nix/store/faux-{n}", lien)
        os.utime(lien, (heure + n, heure + n), follow_symlinks=False)
    if courante is not None:
        os.symlink(f"system-{courante}-link", dossier / "system")


def test_la_version_du_systeme_se_lit_dans_les_profils_de_nix(tmp_path):
    profils(tmp_path / "p", [140, 141, 142], courante=142)
    # D'autres profils (ceux d'un compte, un nom approchant) ne comptent pas.
    os.symlink("/nix/store/x", tmp_path / "p" / "per-user")
    os.symlink("/nix/store/x", tmp_path / "p" / "system-9-link.bak")
    os.symlink("/nix/store/x", tmp_path / "p" / "autre-3-link")
    assert reels.lire_generations(str(tmp_path / "p")) == (Generation(142, 1_700_000_142_000), 3)


def test_la_version_en_service_n_est_pas_toujours_la_derniere(tmp_path):
    # Après un retour en arrière, « system » montre une version plus ancienne.
    profils(tmp_path / "p", [140, 141, 142], courante=141)
    assert reels.lire_generations(str(tmp_path / "p")) == (Generation(141, 1_700_000_141_000), 3)


def test_ailleurs_que_sous_nixos_pas_de_version(tmp_path):
    assert reels.lire_generations(str(tmp_path / "absent")) == (None, None)
    (tmp_path / "vide").mkdir()
    assert reels.lire_generations(str(tmp_path / "vide")) == (None, 0)


@pytest.mark.parametrize("cible", ["/nix/store/ailleurs", "system-abc-link", "../system-3-link", "system-3-link/..", "system-12345678901-link", "system--1-link"])
def test_un_lien_system_de_forme_inattendue_ne_donne_pas_de_version(tmp_path, cible):
    profils(tmp_path / "p", [3])
    os.symlink(cible, tmp_path / "p" / "system")
    assert reels.lire_generations(str(tmp_path / "p")) == (None, 1)


def test_un_lien_system_qui_montre_une_version_absente(tmp_path):
    profils(tmp_path / "p", [3], courante=4)
    assert reels.lire_generations(str(tmp_path / "p")) == (Generation(4, None), 1)      # le numéro, sans date


class FauxLancer:
    """Remplace l'exécution des commandes du système : note les listes d'arguments, rend la sortie prévue."""

    def __init__(self, sorties):
        self.sorties = sorties
        self.appels = []

    def __call__(self, args, delai=5):
        assert isinstance(args, list) and all(isinstance(a, str) for a in args)
        self.appels.append(args)
        v = self.sorties.get(args[0])
        if isinstance(v, Exception):
            raise v
        if v is None:
            raise FileNotFoundError(args[0])
        return v(args) if callable(v) else v


def test_capteurs_reels_assembles_sur_de_fausses_commandes(tmp_path):
    lancer = FauxLancer({
        "loginctl": lambda a: "42\n" if "show-user" in a else "LockedHint=yes\nIdleHint=no\n",
        "iw": "phy#0\n\tInterface wlan0\n\t\tssid Maison\n",
        "pactl": "",
    })
    profils(tmp_path / "p", [41, 42], courante=42)
    c = reels.CapteursReels(Reglages(), lancer=lancer, racine_sys=str(tmp_path), racine_proc=str(tmp_path), env={}, disque=lambda chemin: (200, 150, 50),
                            profils=str(tmp_path / "p"))
    assert c.session() == "verrouille"
    assert ["loginctl", "show-session", "42", "-p", "LockedHint", "-p", "IdleHint"] in lancer.appels
    assert c.wifi() == "Maison"
    assert c.visio() is False
    assert c.batterie() is None
    m = c.machine()
    assert m == Machine(50, 200, Generation(42, 1_700_000_042_000), 2)
    # La version du système se lit dans des fichiers : aucune commande n'est lancée pour elle.
    assert {a[0] for a in lancer.appels} == {"loginctl", "iw", "pactl"}


def test_l_identifiant_de_session_de_l_environnement_n_est_pris_que_s_il_est_sage(tmp_path):
    lancer = FauxLancer({"loginctl": lambda a: "7\n" if "show-user" in a else "LockedHint=no\nIdleHint=no\n"})
    c = reels.CapteursReels(Reglages(), lancer=lancer, racine_sys=str(tmp_path), racine_proc=str(tmp_path), env={"XDG_SESSION_ID": "3; rm -rf /"})
    assert c.session() == "actif"
    assert all("rm" not in " ".join(a) for a in lancer.appels)
    assert ["loginctl", "show-session", "7", "-p", "LockedHint", "-p", "IdleHint"] in lancer.appels


def test_le_processus_de_verrouillage_complete_logind(tmp_path):
    (tmp_path / "200").mkdir()
    (tmp_path / "200" / "comm").write_text("hyprlock\n")
    lancer = FauxLancer({"loginctl": lambda a: "7\n" if "show-user" in a else "LockedHint=no\nIdleHint=no\n"})
    c = reels.CapteursReels(Reglages(processus_verrou=("hyprlock",)), lancer=lancer, racine_sys=str(tmp_path), racine_proc=str(tmp_path), env={})
    assert c.session() == "verrouille"


def test_le_processus_de_verrouillage_d_un_autre_compte_ne_compte_pas(tmp_path):
    """Un programme nommé « hyprlock » lancé par un autre compte ne fait pas dire « verrouillé »."""
    (tmp_path / "200").mkdir()
    (tmp_path / "200" / "comm").write_text("hyprlock\n")
    assert reels.processus_present(str(tmp_path), ("hyprlock",)) is True
    assert reels.processus_present(str(tmp_path), ("hyprlock",), uid=os.getuid()) is True
    assert reels.processus_present(str(tmp_path), ("hyprlock",), uid=os.getuid() + 1) is False
    lancer = FauxLancer({"loginctl": lambda a: "7\n" if "show-user" in a else "LockedHint=no\nIdleHint=no\n"})
    c = reels.CapteursReels(Reglages(processus_verrou=("hyprlock",)), lancer=lancer, racine_sys=str(tmp_path), racine_proc=str(tmp_path), env={}, uid=os.getuid() + 1)
    assert c.session() == "actif"


def test_une_commande_absente_ne_donne_qu_une_valeur_manquante(tmp_path):
    c = reels.CapteursReels(Reglages(), lancer=FauxLancer({}), racine_sys=str(tmp_path), racine_proc=str(tmp_path), env={}, disque=lambda chemin: (200, 150, 50),
                            profils=str(tmp_path / "absent"))
    r = Releveur(c, horloge=lambda: 0.0, log=Journal()).relever()
    assert r.presence is None and r.wifi is None and r.batterie is None
    assert r.visio is False            # la caméra se lit sans commande : pas de caméra ouverte, micro inconnu
    assert r.machine == Machine(disque_libre=50, disque_total=200, generation=None, generations=None)
