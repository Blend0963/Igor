"""Un vrai `sshd` sur cette machine, un vrai `tmux`, le vrai service igor-poste : le banc de test_poste_reel.py.

Tout vit dans un dossier jetable. Quand l'essai tourne en root, les comptes (`/etc/passwd`) sont remplacés le temps de
l'essai dans un espace de montage à part (`unshare -m`) : ni le dossier personnel, ni le known_hosts de la machine d'essai
ne sont touchés.

La prise n'écoute que la fenêtre Homelab (programme ET ligne de commande) : l'essai passe donc par un vrai processus
`python -m igor_fenetre homelab`, un relais (RELAIS) qui recopie les demandes et le terminal qui les accompagne."""
import json
import os
import pathlib
import re
import shutil
import signal
import socket
import subprocess
import sys
import time

BUREAU = pathlib.Path(__file__).resolve().parent.parent
OUTILS = ("sshd", "ssh", "ssh-keygen", "ssh-keyscan", "tmux", "bash")


RELAIS = """import os, socket, sys, threading
ici, vers = os.environ["RELAIS"], os.environ["PRISE"]
s = socket.socket(socket.AF_UNIX); s.bind(ici); s.listen(16)
def servir(c):
    try:
        brut, fds, _, _ = socket.recv_fds(c, 65536, 1)
        v = socket.socket(socket.AF_UNIX); v.connect(vers)
        try: socket.send_fds(v, [brut], fds)
        except OSError: pass            # refusé avant d'être lu : le refus reste à lire
        for fd in fds: os.close(fd)
        def monter():
            try:
                while c.recv(1): pass
            except OSError: pass
            try: v.shutdown(socket.SHUT_RDWR)
            except OSError: pass
        threading.Thread(target=monter, daemon=True).start()
        while b := v.recv(65536): c.sendall(b)
    except OSError: pass
    try: c.shutdown(socket.SHUT_RDWR)
    except OSError: pass
    c.close()
while True: threading.Thread(target=servir, args=(s.accept()[0],), daemon=True).start()
"""


def relais(base: pathlib.Path, prise: pathlib.Path, *mots):
    """Un programme que la prise prend pour la fenêtre Homelab ; rend (processus, sa prise à lui)."""
    paquet = base / "relais" / "igor_fenetre"
    if not paquet.exists():
        paquet.mkdir(parents=True)
        (paquet / "__init__.py").write_text("")
        (paquet / "__main__.py").write_text(RELAIS)
    ici = base / f"r{len(list(base.glob('r*')))}"
    env = {**os.environ, "PYTHONPATH": str(paquet.parent), "RELAIS": str(ici), "PRISE": str(prise)}
    p = subprocess.Popen([sys.executable, "-m", "igor_fenetre", *(mots or ("homelab",))], env=env, stdin=subprocess.DEVNULL)
    attendre(ici.exists, quoi="le relais")
    return p, ici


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


def _ipv6() -> bool:
    try:
        with socket.socket(socket.AF_INET6) as s:
            s.bind(("::1", 0))
            return True
    except OSError:
        return False


IPV6 = _ipv6()


def _sans_bouderie() -> str:
    """Depuis 9.8, sshd ferme sa porte à qui échoue plusieurs fois : ces essais échouent exprès."""
    if shutil.which("ssh") is None:
        return ""
    v = re.search(r"OpenSSH_(\d+)\.(\d+)", subprocess.run(["ssh", "-V"], capture_output=True, text=True).stderr)
    return "PerSourcePenalties no\n" if v and (int(v[1]), int(v[2])) >= (9, 8) else ""


SANS_BOUDERIE = _sans_bouderie()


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
            f"Port {self.port}\nListenAddress 127.0.0.1\n{'ListenAddress ::1' if IPV6 else ''}\nHostKey {base}/hote\nPidFile none\nPasswordAuthentication no\nKbdInteractiveAuthentication no\n"
            f"PermitRootLogin yes\nStrictModes no\nAuthorizedKeysFile {self.serveur}/.ssh/authorized_keys\nSubsystem sftp internal-sftp\nSetEnv LANG=C.UTF-8\nMaxSessions 20\n" + SANS_BOUDERIE)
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
        env = {"XDG_RUNTIME_DIR": str(self.execution), "IGOR_POSTE_FENETRE": os.path.realpath(sys.executable), "PYTHONPATH": str(BUREAU), "XDG_CONFIG_HOME": str(self.pc / ".config")}
        env["SSH_AUTH_SOCK"] = ""
        if machines is not None:
            (self.base / "machines.json").write_text(json.dumps(machines))
            env["IGOR_POSTE_MACHINES"] = str(self.base / "machines.json")
        self.service = self._comptes(self.pc, shutil.which("bash"), [sys.executable, "-m", "igor_poste", "service"], env)
        vraie = self.execution / "igor-poste/fenetre/prise"
        attendre(vraie.exists, quoi="la prise")
        p, self.prise = relais(self.base, vraie)
        self._processus.append(p)
        attendre(lambda: self.dire("etat_inconnu") is not None, quoi="le service")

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
