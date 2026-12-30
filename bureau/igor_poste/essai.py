"""Essayer une machine AVANT de s'y connecter : cinq étapes, dans l'ordre où elles peuvent échouer, chacune dite par un code.

    adresse    le nom se traduit en adresse          adresse_inconnue
    port       quelque chose écoute, et c'est ssh     port_ferme, port_muet, pas_ssh (avec `detail` : ce qui a été dit)
    empreinte  la machine est celle qu'on connaît     empreinte_inconnue (avec `empreinte`, `genre`), empreinte_changee
    cle        notre clé est admise                   cle_refusee, cle_protegee, cle_absente
    suivi      le shell saura dire où il en est       suivi_absent (étape « passee » : la connexion marche quand même)

Tout tient en `DELAI_S`, et s'arrête dès que la fenêtre raccroche. C'est `ssh` qui juge l'empreinte et la clé, avec les mêmes
options que le terminal (`SURES`) et sans rien pouvoir demander (`BatchMode`) : ce module lit ce qu'il en dit. Aucune clé
privée n'est ouverte ici. Le seul fichier regardé est son NOM (existe-t-il ?)."""
import errno
import glob
import os
import select
import socket
import subprocess
import threading
import time

from . import machines
from .cles import CHANGEE, NON_VERIFIEE
from .machines import Machine

DELAI_S = 20
ETAPES = ("adresse", "port", "empreinte", "cle", "suivi")
SORTIE_MAX = 256 * 1024
# Constante, et lue pareil par sh, bash, zsh et csh : le shell du compte, et si la ligne de suivi (suivi.py) y est déjà.
SONDE = "echo igor:$SHELL; grep -l '133;A' ~/.zshrc ~/.cshrc ~/.tcshrc"
FICHIERS_DE_SUIVI = {"zsh": (".zshrc",), "csh": (".cshrc",), "tcsh": (".tcshrc", ".cshrc")}


class Raccroche(Exception):
    """La fenêtre est partie, ou le temps est écoulé."""


class Echec(Exception):
    def __init__(self, code: str, **plus):
        super().__init__(code)
        self.code, self.plus = code, plus


def propre(texte: str, maxi: int = 80) -> str:
    """Un mot venu de la machine, bon à montrer."""
    return "".join(c for c in texte if c.isprintable())[:maxi]


def courir(args: list, fin: float, parti) -> tuple:
    """`(code, sortie, erreurs)`, bornées PENDANT la lecture ; code None si la commande a été arrêtée faute de temps ou de place."""
    p = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
    recu, ouverts = {p.stdout: b"", p.stderr: b""}, [p.stdout, p.stderr]
    code = None
    try:
        while ouverts and time.monotonic() < fin and sum(map(len, recu.values())) < SORTIE_MAX:
            if parti():
                raise Raccroche
            for f in select.select(ouverts, [], [], 0.1)[0]:
                bloc = os.read(f.fileno(), 64 * 1024)
                recu[f] += bloc
                if not bloc:
                    ouverts.remove(f)
        if not ouverts:
            try:
                code = p.wait(max(0.1, fin - time.monotonic()))
            except subprocess.TimeoutExpired:
                pass
        return code, recu[p.stdout].decode("utf-8", "replace"), recu[p.stderr].decode("utf-8", "replace")
    finally:
        if p.poll() is None:
            p.kill()
            p.wait()
        p.stdout.close()
        p.stderr.close()


def adresses(m: Machine, fin: float, parti) -> list:
    """`getaddrinfo` ne s'annule pas : il tourne à part, et on cesse de l'attendre."""
    rendu, fait = [], threading.Event()

    def chercher():
        try:
            rendu.extend(socket.getaddrinfo(m.adresse, m.port, type=socket.SOCK_STREAM))
        except (OSError, UnicodeError):
            pass
        fait.set()
    threading.Thread(target=chercher, daemon=True).start()
    while not fait.wait(0.1):
        if parti():
            raise Raccroche
        if time.monotonic() > fin:
            break
    if not rendu:
        raise Echec("adresse_inconnue")
    return list(rendu)


def banniere(trouvees: list, fin: float, parti) -> str:
    """Se connecte comme `ssh` le ferait (chaque adresse à son tour) et lit la première ligne « SSH-… »."""
    ferme = False
    for famille, sorte, proto, _, ou in trouvees[:4]:
        s = socket.socket(famille, sorte, proto)
        try:
            s.setblocking(False)
            ici = min(fin, time.monotonic() + 5)
            if s.connect_ex(ou) not in (0, errno.EINPROGRESS):
                continue
            while not select.select([], [s], [], 0.1)[1]:
                if parti():
                    raise Raccroche
                if time.monotonic() > ici:
                    break
            else:
                erreur = s.getsockopt(socket.SOL_SOCKET, socket.SO_ERROR)
                ferme |= erreur == errno.ECONNREFUSED
                if erreur == 0:
                    return _premiere_ligne(s, min(fin, time.monotonic() + 5), parti)
        except OSError:
            continue
        finally:
            s.close()
    raise Echec("port_ferme" if ferme else "port_muet")


def _premiere_ligne(s, fin: float, parti) -> str:
    recu = b""
    while time.monotonic() < fin and len(recu) < 8192:
        if parti():
            raise Raccroche
        if select.select([s], [], [], 0.1)[0]:
            bloc = s.recv(1024)
            if not bloc:
                break
            recu += bloc
            for ligne in recu.split(b"\n")[:-1]:
                if ligne.startswith(b"SSH-"):
                    return propre(ligne.decode("ascii", "replace").strip())
    # Un sshd récent qui boude après plusieurs refus dit « Not allowed at this time » : on montre ce qui a été dit.
    dit = propre(recu.split(b"\n")[0].decode("ascii", "replace").strip())
    raise Echec("pas_ssh", **({"detail": dit} if dit else {}))


def _une_cle_ici(m: Machine) -> bool:
    if m.cle:
        chemin = os.path.expanduser(m.cle)
        return os.path.exists(chemin) or os.path.exists(chemin + ".pub")
    return bool(glob.glob(os.path.expanduser("~/.ssh/id_*")))


def juger_la_cle(m: Machine, code, erreurs: str, cle_ici: bool) -> str | None:
    """Ce que `ssh -v` dit de la clé : un code d'échec, ou None (admise)."""
    if code == 0 or "Authenticated to " in erreurs:
        return None
    if "Server accepts key: " in erreurs:
        return "cle_protegee"                             # admise là-bas, mais sa phrase secrète manque ici : l'agent ne la tient pas
    if not cle_ici and (m.cle or "Offering public key: " not in erreurs):      # une clé nommée absente : ssh essaie les autres sans le dire
        return "cle_absente"
    return "cle_refusee"


def essayer(m: Machine, cles, ecrire, parti, delai: float = DELAI_S, courir=courir) -> bool:
    """Écrit une ligne par étape ; rend vrai si la connexion marche. Lève `Raccroche` si la fenêtre s'en va."""
    fin, en_cours = time.monotonic() + delai, 0

    def dire(etat: str, **plus) -> None:
        ecrire({"etape": ETAPES[en_cours], "etat": etat, **plus})

    def passer(**plus) -> None:
        nonlocal en_cours
        dire("ok", **plus)
        en_cours += 1
        dire("encours")
    try:
        dire("encours")
        trouvees = adresses(m, min(fin, time.monotonic() + 6), parti)
        passer(detail=propre(trouvees[0][4][0]))
        dit = banniere(trouvees, fin, parti)
        passer(detail=dit)

        def montrer_l_empreinte():
            vue = cles.relever(m, min(8, max(1, fin - time.monotonic())))
            if parti():
                raise Raccroche
            raise Echec("empreinte_inconnue", **vue) if vue else Echec("pas_ssh")
        if not cles.connue(m):
            montrer_l_empreinte()
        code, sortie, erreurs = courir(machines.ssh_essai(m, SONDE), fin, parti)
        if CHANGEE.search(erreurs):
            raise Echec("empreinte_changee")
        if NON_VERIFIEE in erreurs:              # ssh ne la connaît pas (sous ce nom-là) : à comparer, sans crier à l'interception
            montrer_l_empreinte()
        if not any(x in erreurs for x in ("Authentications that can continue", "Authenticated to ")):       # coupé avant de parler de clé
            en_cours = 1
            raise Echec("port_muet")
        passer()
        refus = juger_la_cle(m, code, erreurs, _une_cle_ici(m))
        if refus:
            raise Echec(refus)
        passer()
        shell, rc = _lire_la_sonde(sortie)
        if shell == "bash" and m.suivi or any(f in rc for f in FICHIERS_DE_SUIVI.get(shell, ())):
            dire("ok", detail=shell)
        else:
            dire("passee", code="suivi_absent", detail=shell)
        return True
    except Echec as e:
        dire("echec", code=e.code, **e.plus)
        for i in range(en_cours + 1, len(ETAPES)):
            ecrire({"etape": ETAPES[i], "etat": "passee"})
        return False


def _lire_la_sonde(sortie: str) -> tuple:
    lignes = sortie.splitlines()[:200]
    shell = next((os.path.basename(l[5:].strip()) for l in lignes if l.startswith("igor:")), "")
    return propre(shell, 20), {os.path.basename(l.strip()) for l in lignes if not l.startswith("igor:")}
