"""L'état du tunnel, visible en permanence (« igor-tunnel-etat ») : le relevé du système et les notifications.

Essayé avec de faux « wg », « notify-send », « date » et « sleep » : aucun vrai tunnel ici. Le relevé ne fait que lire
WireGuard et écrire un fichier ; ni lui ni l'avis ne montent ou ne coupent le tunnel."""
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RACINE = Path(__file__).resolve().parents[1]
SCRIPT = RACINE / "nixos" / "igor-tunnel-etat.sh"
pytestmark = pytest.mark.skipif(shutil.which("bash") is None, reason="bash absent : igor-tunnel-etat non essayé")
M = 1_800_000_000

FAUX = {
    "date": '#!/usr/bin/env bash\ncat "$FAUX/heure"\n',
    # « sleep » fait avancer l'horloge et joue l'étape suivante du scénario (un fichier d'état, une poignée de main).
    "sleep": r'''#!/usr/bin/env bash
n=$(( $(cat "$FAUX/tour" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$FAUX/tour"
echo $(( $(cat "$FAUX/heure") + ${1:-5} )) > "$FAUX/heure"
[ -f "$FAUX/etape-$n" ] && . "$FAUX/etape-$n"
exit 0
''',
    "wg": '#!/usr/bin/env bash\necho "wg $*" >> "$FAUX/journal"\n[ -f "$FAUX/poignees" ] || exit 1\ncat "$FAUX/poignees"\n',
    "notify-send": '#!/usr/bin/env bash\n{ printf "%s|" "$@"; echo; } >> "$FAUX/notifs"\n',
}


class Banc:
    def __init__(self, t):
        self.t, self.faux, self.etat = t, t / "faux", t / "etat"
        (t / "bin").mkdir(parents=True)
        self.faux.mkdir()
        for nom, texte in FAUX.items():
            (t / "bin" / nom).write_text(texte)
            (t / "bin" / nom).chmod(0o755)
        (self.faux / "heure").write_text(str(M))

    def lancer(self, mode, tours, pas=5):
        import os
        env = {"PATH": f"{self.t / 'bin'}:{os.environ['PATH']}", "FAUX": str(self.faux), "LC_ALL": "C.UTF-8", "IGOR_TUNNEL_ETAT": str(self.etat),
               "IGOR_TUNNEL_PAUSE": str(self.t / "pause"), "IGOR_TUNNEL_TOURS": str(tours), "IGOR_TUNNEL_PAS": str(pas)}
        r = subprocess.run(["bash", str(SCRIPT), mode], env=env, capture_output=True, text=True, timeout=60)
        return r.returncode, r.stdout + r.stderr

    def ecrire(self, etat, depuis, releve):
        self.etat.write_text(f"etat={etat}\ndepuis={depuis}\nreleve={releve}\n")

    def etape(self, n, commande):
        (self.faux / f"etape-{n}").write_text(commande + "\n")

    def lu(self):
        return dict(l.split("=", 1) for l in self.etat.read_text().split())

    def notifs(self):
        f = self.faux / "notifs"
        return f.read_text().splitlines() if f.exists() else []


@pytest.fixture
def banc(tmp_path):
    return Banc(tmp_path)


def test_le_releve_dit_monte_seulement_apres_une_poignee_de_main_recente(banc):
    # Pas d'interface : « essai ».
    assert banc.lancer("--releve", 1)[0] == 0
    assert banc.lu() == {"etat": "essai", "depuis": str(M), "releve": str(M)}
    assert banc.etat.stat().st_mode & 0o777 == 0o644
    # Interface là, jamais de poignée de main (0), ou trop vieille : « essai ».
    for poignee in (0, M - 300):
        (banc.faux / "poignees").write_text(f"clepublique=\t{poignee}\n")
        banc.lancer("--releve", 1)
        assert banc.lu()["etat"] == "essai", poignee
    # Une poignée de main récente (le plus récent des pairs compte) : « monte ».
    (banc.faux / "poignees").write_text(f"a=\t0\nb=\t{M - 100}\n")
    banc.lancer("--releve", 1)
    assert banc.lu()["etat"] == "monte"
    # Une réponse étrange : « essai », jamais « monte ».
    (banc.faux / "poignees").write_text("a=\t$(touch PIRATE)\nb=\t99999999999999999999\n")
    banc.lancer("--releve", 1)
    assert banc.lu()["etat"] == "essai" and not list(banc.t.rglob("PIRATE"))
    # Il ne fait que lire : une seule commande, toujours la même.
    assert set((banc.faux / "journal").read_text().splitlines()) == {"wg show maison latest-handshakes"}


def test_le_releve_garde_l_heure_du_changement_d_etat(banc):
    (banc.faux / "poignees").write_text(f"a=\t{M}\n")
    # Au 3e regard la maison ne répond plus depuis longtemps ; au 5e elle revient.
    banc.etape(2, f'printf "a=\\t{M - 500}\\n" > "$FAUX/poignees"')
    banc.etape(3, f'cp "{banc.etat}" "$FAUX/vu-3"')
    banc.etape(4, f'printf "a=\\t{M + 20}\\n" > "$FAUX/poignees"')
    assert banc.lancer("--releve", 5)[0] == 0
    vu = dict(l.split("=", 1) for l in (banc.faux / "vu-3").read_text().split())
    assert vu == {"etat": "essai", "depuis": str(M + 10), "releve": str(M + 10)}
    assert banc.lu() == {"etat": "monte", "depuis": str(M + 20), "releve": str(M + 20)}


def test_connecte_a_la_premiere_connexion_et_a_chaque_retour(banc):
    banc.ecrire("monte", M - 5, M)
    banc.etape(1, f'printf "etat=monte\\ndepuis={M - 5}\\nreleve={M + 5}\\n" > "{banc.etat}"')
    banc.etape(2, f'printf "etat=essai\\ndepuis={M + 10}\\nreleve={M + 10}\\n" > "{banc.etat}"')      # coupure brève
    banc.etape(3, f'printf "etat=monte\\ndepuis={M + 15}\\nreleve={M + 15}\\n" > "{banc.etat}"')      # retour
    banc.etape(4, f'printf "etat=monte\\ndepuis={M + 15}\\nreleve={M + 20}\\n" > "{banc.etat}"')
    assert banc.lancer("--avis", 5)[0] == 0
    notifs = banc.notifs()
    assert len(notifs) == 2 and all(n.startswith("-a|Igor · système|Tunnel de la maison connecté|") for n in notifs), notifs


def test_n_arrive_pas_a_se_connecter_apres_trente_secondes_une_seule_fois(banc):
    banc.ecrire("essai", M, M)
    for n in range(1, 12):     # l'essai dure : le relevé continue, toujours « essai »
        banc.etape(n, f'printf "etat=essai\\ndepuis={M}\\nreleve={M + 5 * n}\\n" > "{banc.etat}"')
    banc.etape(12, f'printf "etat=monte\\ndepuis={M + 60}\\nreleve={M + 60}\\n" > "{banc.etat}"')
    banc.etape(13, f'printf "etat=essai\\ndepuis={M + 65}\\nreleve={M + 65}\\n" > "{banc.etat}"')    # nouvel épisode
    for n in range(14, 22):
        banc.etape(n, f'printf "etat=essai\\ndepuis={M + 65}\\nreleve={M + 5 * n}\\n" > "{banc.etat}"')
    assert banc.lancer("--avis", 22)[0] == 0
    notifs = banc.notifs()
    echecs = [n for n in notifs if "n'arrive pas à se connecter" in n]
    # Rien avant 30 s, puis une seule par épisode ; « connecté » au retour.
    assert [next(c for c in n.split("|") if "unnel" in c) for n in notifs] == ["Le tunnel n'arrive pas à se connecter", "Tunnel de la maison connecté", "Le tunnel n'arrive pas à se connecter"], notifs
    assert all(n.startswith("-a|Igor · système|-u|critical|") for n in echecs)
    # Avant trente secondes : silence.
    banc2 = Banc(banc.t / "second")
    banc2.ecrire("essai", M, M)
    for n in range(1, 5):
        banc2.etape(n, f'printf "etat=essai\\ndepuis={M}\\nreleve={M + 5 * n}\\n" > "{banc2.etat}"')
    banc2.lancer("--avis", 5)
    assert banc2.notifs() == []


def test_pendant_la_pause_et_sans_releve_frais_silence(banc):
    # Pas de fichier, puis un relevé périmé (le relevé du système est arrêté) : rien.
    assert banc.lancer("--avis", 2)[0] == 0 and banc.notifs() == []
    banc.ecrire("monte", M - 500, M - 500)
    banc.lancer("--avis", 2)
    assert banc.notifs() == []
    # Un fichier étrange : rien, et rien n'est exécuté.
    banc.etat.write_text("etat=$(touch PIRATE)\ndepuis=x\nreleve=" + str(M + 10) + "\n")
    banc.lancer("--avis", 2)
    assert banc.notifs() == [] and not list(banc.t.rglob("PIRATE"))
    # Pause du coupe-circuit : silence, même si l'essai dure ; à la reprise, « connecté ».
    (banc.faux / "heure").write_text(str(M))
    (banc.faux / "tour").unlink()
    (banc.t / "pause").write_text("depuis=1\n")
    banc.ecrire("essai", M - 100, M)
    banc.etape(1, f'printf "etat=essai\\ndepuis={M - 100}\\nreleve={M + 5}\\n" > "{banc.etat}"')
    banc.etape(2, f'rm "{banc.t / "pause"}"; printf "etat=monte\\ndepuis={M + 10}\\nreleve={M + 10}\\n" > "{banc.etat}"')
    banc.lancer("--avis", 3)
    assert [n.split("|")[2] for n in banc.notifs()] == ["Tunnel de la maison connecté"]


def test_ni_le_releve_ni_l_avis_ne_touchent_au_tunnel():
    texte = "\n".join(l.split("#", 1)[0] for l in SCRIPT.read_text().splitlines())
    assert re.findall(r"\bwg\b[^\n|]*", texte) == ['wg show "$NOM" latest-handshakes 2> /dev/null ']
    for mot in ("wg-quick", "systemctl", "nft ", "sudo", "pkexec", "wg set", "ip link"):
        assert mot not in texte, mot
    nix = (RACINE / "nixos" / "tunnel-etat.nix").read_text()
    assert 'CapabilityBoundingSet = [ "CAP_NET_ADMIN" ]' in nix and 'User = "igor-tunnel-etat"' in nix and "NoNewPrivileges = true" in nix
    for variable in set(re.findall(r"IGOR_TUNNEL_[A-Z]+", SCRIPT.read_text())):
        assert re.search(rf"(unset|export)[^\n]*\b{variable}\b", nix), variable
    # La surcouche lit le fichier : elle n'appelle jamais « wg ».
    for p in (RACINE / "surcouche").rglob("*.qml"):
        assert '"wg"' not in p.read_text(), p
