"""Un vrai `sshd` sur cette machine, un vrai `tmux`, le vrai service igor-poste : le banc de test_poste_reel.py.

Tout vit dans un dossier jetable. Quand l'essai tourne en root, les comptes (`/etc/passwd`) sont remplacés le temps de
l'essai dans un espace de montage à part (`unshare -m`) : ni le dossier personnel, ni le known_hosts de la machine d'essai
ne sont touchés."""
import json
import os
import pathlib
import shutil
import signal
import socket
import subprocess
import sys
import time

BUREAU = pathlib.Path(__file__).resolve().parent.parent
OUTILS = ("sshd", "ssh", "ssh-keygen", "ssh-keyscan", "tmux", "bash")


def possible() -> bool:
    if not all(shutil.which(o) for o in OUTILS):
        return False
    return os.getuid() != 0 or subprocess.run(["unshare", "-m", "true"], capture_output=True).returncode == 0


def attendre(fait, delai=12.0, pas=0.05, quoi="?"):
    fin = time.monotonic() + delai
    while time.monotonic() < fin:
        v = fait()
        if v:
            return v
        time.sleep(pas)
    raise AssertionError(f"jamais arrivé : {quoi}")


def port_libre() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Banc:
    def __init__(self, base: pathlib.Path, shell: str = "bash"):
        self.base, self.port = base, port_libre()
        self.pc, self.serveur, self.execution = base / "pc", base / "serveur", base / "run"
        for d in (self.pc / ".ssh", self.serveur / ".ssh", self.execution, base / "reglages"):
            d.mkdir(parents=True, mode=0o700)
        self._processus, self.shell = [], shutil.which(shell)
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", "essai", "-f", str(base / "hote")], check=True)
        subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-C", "essai", "-f", str(self.pc / ".ssh/id_ed25519")], check=True)
        self.cle_admise(True)
        (base / "sshd.conf").write_text(
            f"Port {self.port}\nListenAddress 127.0.0.1\nHostKey {base}/hote\nPidFile none\nPasswordAuthentication no\nKbdInteractiveAuthentication no\n"
            f"PermitRootLogin yes\nStrictModes no\nAuthorizedKeysFile {self.serveur}/.ssh/authorized_keys\nSubsystem sftp internal-sftp\nSetEnv LANG=C.UTF-8\nMaxSessions 20\n")
        self.compte = "root" if os.getuid() == 0 else subprocess.run(["id", "-un"], capture_output=True, text=True).stdout.strip()
        self.sshd = None
        self.allumer()

    def cle_admise(self, oui: bool) -> None:
        (self.serveur / ".ssh/authorized_keys").write_text((self.pc / ".ssh/id_ed25519.pub").read_text() if oui else "")

    def _comptes(self, dossier, shell, args, env):
        """La même commande, avec `dossier` pour dossier personnel et `shell` pour shell de connexion."""
        env = {**os.environ, **env, "HOME": str(dossier)}
        if os.getuid() == 0:
            passwd = self.base / ("passwd-" + dossier.name)
            passwd.write_text(f"root:x:0:0:root:{dossier}:{shell}\nsshd:x:74:74::/var/empty:/bin/false\n")
            args = ["unshare", "-m", "sh", "-c", 'mount --bind "$0" /etc/passwd && mkdir -p /var/empty && exec "$@"', str(passwd), *args]
        p = subprocess.Popen(args, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=open(self.base / (dossier.name + ".log"), "ab"), start_new_session=True, cwd=str(BUREAU))
        self._processus.append(p)
        return p

    def allumer(self) -> None:
        self.sshd = self._comptes(self.serveur, self.shell, [shutil.which("sshd"), "-D", "-e", "-f", str(self.base / "sshd.conf")], {})
        attendre(self._repond, quoi="sshd")

    def _repond(self) -> bool:
        with socket.socket() as s:
            return s.connect_ex(("127.0.0.1", self.port)) == 0

    def eteindre(self) -> None:
        """La machine disparaît : sshd et toutes ses sessions."""
        _tuer(self.sshd)

    def lancer(self, machines=None) -> None:
        env = {"XDG_RUNTIME_DIR": str(self.execution), "IGOR_POSTE_SURCOUCHE": os.path.realpath(sys.executable), "PYTHONPATH": str(BUREAU), "XDG_CONFIG_HOME": str(self.pc / ".config")}
        env["SSH_AUTH_SOCK"] = ""
        if machines is not None:
            (self.base / "machines.json").write_text(json.dumps(machines))
            env["IGOR_POSTE_MACHINES"] = str(self.base / "machines.json")
        self.service = self._comptes(self.pc, shutil.which("bash"), [sys.executable, "-m", "igor_poste", "service"], env)
        attendre(lambda: self.prise.exists() and self.dire("etat_inconnu") is not None, quoi="le service")

    @property
    def prise(self) -> pathlib.Path:
        return self.execution / "igor-poste/prise"

    def machine(self, nom="serveur-1", **plus) -> dict:
        return {"nom": nom, "adresse": "localhost", "utilisateur": self.compte, "port": self.port, **plus}

    def appel(self, commande, **champs):
        s = socket.socket(socket.AF_UNIX)
        s.settimeout(30)
        s.connect(str(self.prise))
        s.sendall((json.dumps({"commande": commande, **champs}) + "\n").encode())
        return s

    def dire(self, commande, **champs):
        try:
            with self.appel(commande, **champs) as s, s.makefile("rb") as f:
                return json.loads(f.readlines()[-1])
        except (OSError, IndexError):
            return None

    def etat(self) -> dict:
        with self.appel("suivre") as s, s.makefile("rb") as f:
            return json.loads(f.readline())["etat"]

    def onglet(self, nom) -> dict:
        return next((o for o in self.etat()["onglets"] if o["nom"] == nom), {})

    def jusqua(self, nom, delai=12.0, **voulu) -> dict:
        vu = {}

        def fait():
            nonlocal vu
            vu = self.onglet(nom)
            return vu if vu and all(vu.get(k) == v for k, v in voulu.items()) else None
        try:
            return attendre(fait, delai)
        except AssertionError:
            raise AssertionError(f"{nom} : voulu {voulu}, vu {vu}\n{self.ecran()}") from None

    def tmux(self, *args) -> str:
        return subprocess.run(["tmux", "-S", str(self.execution / "igor-poste/tmux"), *args], capture_output=True, text=True).stdout

    def case(self, nom) -> str:
        return next(l.split()[0] for l in self.tmux("list-panes", "-s", "-t", "igor", "-F", "#{pane_id} #{@igor-nom}").splitlines() if l.endswith(" " + nom))

    def ecran(self, nom=None) -> str:
        return self.tmux("capture-pane", "-p", "-t", self.case(nom)) if nom else "\n---\n".join(self.tmux("capture-pane", "-p", "-t", c) for c in self.tmux("list-panes", "-s", "-t", "igor", "-F", "#{pane_id}").split())

    def taper(self, nom, *touches) -> None:
        """Ce que ferait la personne au clavier."""
        self.tmux("send-keys", "-t", self.case(nom), *touches)

    def commande(self, nom, ligne) -> dict:
        """Tape une commande, l'envoie, attend sa fin."""
        rang = (self.onglet(nom).get("derniere") or {"rang": 0})["rang"]
        self.taper(nom, "-l", ligne)
        self.taper(nom, "Enter")
        return attendre(lambda: (o := self.onglet(nom)) and o["etat"] == "invite" and (o["derniere"] or {"rang": 0})["rang"] > rang and o, quoi=f"la fin de « {ligne} »\n{self.ecran()}")

    def arreter(self) -> None:
        self.tmux("kill-server")
        for p in self._processus:
            _tuer(p)


def _tuer(p) -> None:
    """Le processus et tous ses enfants, y compris ceux qui ont leur propre session (sshd)."""
    vus, a_voir = [], [p.pid]
    while a_voir:
        n = a_voir.pop()
        vus.append(n)
        try:
            a_voir += [int(x) for x in open(f"/proc/{n}/task/{n}/children").read().split()]
        except OSError:
            pass
    for n in vus:
        try:
            os.kill(n, signal.SIGKILL)
        except ProcessLookupError:
            pass
    p.wait()
