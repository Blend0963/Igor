r"""Suivre le terminal : le dossier où l'on est, si l'invite attend, et la sortie de la dernière commande.

Le shell de la machine le DIT, par des séquences que le terminal n'affiche pas : OSC 7 (le dossier) et OSC 133 (A : l'invite
est là ; C : une commande part ; D : elle a fini, avec son code). tmux nous passe la sortie brute par son mode de contrôle.

Poser ces séquences sans rien écrire sur la machine : pour bash, `amorce()` rend la commande que `ssh` lance à la place du
shell de connexion ; elle rouvre bash, qui lit d'un tuyau (`--rcfile <(…)`) les fichiers habituels puis nos crochets. zsh et
csh ne savent pas lire un réglage d'ailleurs que d'un fichier : une ligne à ajouter soi-même (SUIVI_ZSH, SUIVI_CSH). Sans ces
séquences : les fichiers partent du dossier personnel, et « Écrire » refuse, faute de savoir si l'invite attend.

Chaque séquence porte un JETON tiré à la connexion : un fichier piégé qu'on affiche (`cat`) ne peut pas imiter l'invite.
Une machine prise par un tiers, elle, le peut : elle connaît son jeton. Il y gagnerait de faire écrire, à la vue de la
personne et sans l'envoyer, un texte qu'elle a choisi. Une machine sans amorce (csh) a le jeton « libre » : moins sûr, dit ici."""
import re
import secrets
import shlex
import time
import urllib.parse

from igor_bureau.texte import texte_net

JETON_LIBRE = "libre"
SEQUENCE_MAX = 8 * 1024
SORTIE_MAX = 64 * 1024
COMMANDE_MAX = 500
POSE_S = 0.4            # l'invite finit de se dessiner ; au-delà, ce qui s'affiche est ce qu'on tape
ECHO_S = 2.0            # ce que nous avons écrit met ce temps au plus à revenir de la machine
LIGNES_MAX = 2000
SAISIE_MAX = 16 * 1024

# Ce que lit bash au lieu de ~/.bashrc : d'abord ce que lirait un shell de connexion, puis les crochets.
_BASH = r"""unset IGOR_RC
@DEBUT@
IGOR_SUIVI=@JETON@
__igor_avant() {
  local r=$? LC_ALL=C s=$PWD o= c i
  for ((i = 0; i < ${#s}; i++)); do
    c=${s:i:1}
    case $c in
      [a-zA-Z0-9/._~-]) o+=$c ;;
      *) printf -v c %d "'$c"; printf -v c %%%02X $((c & 255)); o+=$c ;;
    esac
  done
  __igor_n=$(HISTTIMEFORMAT= history 1); __igor_n=${__igor_n#"${__igor_n%%[![:space:]]*}"}; __igor_n=${__igor_n%%[!0-9]*}
  printf '\033]133;D;%s;igor=%s\007\033]7;file://%s%s\007\033]133;A;igor=%s\007' "$r" "$IGOR_SUIVI" "$HOSTNAME" "$o" "$IGOR_SUIVI"
  return $r
}
__igor_part() {
  local h=$(HISTTIMEFORMAT= history 1) n
  h=${h#"${h%%[![:space:]]*}"}; n=${h%%[!0-9]*}; h=${h#"$n"}; h=${h#\*}; h=${h#"${h%%[![:space:]]*}"}
  [ "$n" = "$__igor_n" ] && h=
  h=${h//[[:cntrl:]]/ }
  printf '\033]133;C;igor=%s;cmd=%s\007' "$IGOR_SUIVI" "${h:0:500}"
}
if [ "${BASH_VERSINFO[0]}${BASH_VERSINFO[1]}" -ge 51 ] 2>/dev/null; then PROMPT_COMMAND=(__igor_avant "${PROMPT_COMMAND[@]}")
else PROMPT_COMMAND="__igor_avant${PROMPT_COMMAND:+;$PROMPT_COMMAND}"; fi
PS0='$(__igor_part)'${PS0-}
"""
_CONNEXION = """[ -r /etc/profile ] && . /etc/profile
if [ -r ~/.bash_profile ]; then . ~/.bash_profile; elif [ -r ~/.bash_login ]; then . ~/.bash_login; elif [ -r ~/.profile ]; then . ~/.profile; fi"""
_ICI = """[ -r /etc/bashrc ] && . /etc/bashrc
[ -r ~/.bashrc ] && . ~/.bashrc"""

# À ajouter soi-même (README) : à la fin de ~/.zshrc ; à la fin de ~/.cshrc.
SUIVI_ZSH = r"""if [[ -n $IGOR_SUIVI ]]; then
  __igor_avant() { local r=$?; print -rn -- $'\e]133;D;'$r$';igor='$IGOR_SUIVI$'\a\e]1337;CurrentDir='${PWD//[[:cntrl:]]/?}$'\a\e]133;A;igor='$IGOR_SUIVI$'\a' }
  __igor_part() { print -rn -- $'\e]133;C;igor='$IGOR_SUIVI$';cmd='${1//[[:cntrl:]]/ }$'\a' }
  precmd_functions=(__igor_avant $precmd_functions); preexec_functions+=(__igor_part)
fi"""
SUIVI_CSH = r"""if ($?prompt) then
  alias precmd 'printf "\033]133;D;$status;igor=libre\007\033]1337;CurrentDir=%s\007\033]133;A;igor=libre\007" "$cwd"'
  alias postcmd 'printf "\033]133;C;igor=libre\007"'
endif"""


def jeton() -> str:
    return secrets.token_hex(12)


def reglage_bash(jeton_: str, connexion: bool = True) -> str:
    return _BASH.replace("@DEBUT@", _CONNEXION if connexion else _ICI).replace("@JETON@", jeton_)


def amorce(jeton_: str) -> str:
    """La commande que `ssh` donne au shell de connexion, quel qu'il soit : une ligne, sans apostrophe ni « ! » à
    l'intérieur (csh), le vrai texte en octal. Elle n'écrit aucun fichier et finit dans le shell de la personne."""
    script = (f"s=${{SHELL:-/bin/sh}}; case \"$s\" in */bash) IGOR_RC={shlex.quote(reglage_bash(jeton_))}; export IGOR_RC; "
              "exec \"$s\" -c 'exec \"$0\" --rcfile <(printf %s \"$IGOR_RC\") -i' \"$s\" ;; "
              f"*) IGOR_SUIVI={jeton_}; export IGOR_SUIVI; exec \"$s\" -l ;; esac")
    octal = "".join(f"\\0{o:03o}" for o in script.encode())
    return f"exec /bin/sh -c 'eval \"$(printf %b \"{octal}\")\"'"


_CSI = re.compile(r"\x1b\[([0-?]*)([ -/]*)([@-~])")
_AUTRE = re.compile(r"\x1b(?:[()*+][0-~]|[P^_X][^\x1b]*(?:\x1b\\|\Z)|\][^\x07\x1b]*(?:\x07|\x1b\\|\Z)|[ -/]*[0-~])")
_SUITE = re.compile(r"[^\x00-\x1f\x7f]+")


def texte_de_sortie(brut: bytes) -> str:
    """Ce qu'une sortie montre une fois affichée : les retours chariot, effacements et remontées de curseur sont rejoués
    (une barre de progression ne laisse que son dernier état), les couleurs et tout le reste disparaissent."""
    t = brut.decode("utf-8", "replace")
    lignes, y, x, i = [""], 0, 0, 0
    while i < len(t):
        c = t[i]
        suite = _SUITE.match(t, i)
        if suite:
            mot = suite.group()
            ligne = lignes[y]
            lignes[y] = ligne[:x].ljust(x) + mot + ligne[x + len(mot):]
            x += len(mot)
            i = suite.end()
            continue
        i += 1
        if c == "\n":
            y += 1
            x = 0                      # le terminal a déjà rendu « \r\n » ; seul, un « \n » vaut une nouvelle ligne
            if y == len(lignes):
                lignes.append("")
                if len(lignes) > LIGNES_MAX:
                    del lignes[0]
                    y -= 1
        elif c == "\r":
            x = 0
        elif c == "\b":
            x = max(0, x - 1)
        elif c == "\t":
            n = 8 - x % 8
            lignes[y] = lignes[y][:x].ljust(x + n) + lignes[y][x + n:]
            x += n
        elif c == "\x1b":
            m = _CSI.match(t, i - 1)
            if m is None:
                m = _AUTRE.match(t, i - 1)
                i = m.end() if m else i
                continue
            i = m.end()
            params, _, fin = m.groups()
            premier = params.split(";")[0]
            n = min(int(premier), 9999) if premier.isdigit() else 0
            if fin == "A":
                y = max(0, y - max(1, n))
            elif fin == "B":
                y = min(len(lignes) - 1, y + max(1, n))
            elif fin == "C":
                x = min(x + max(1, n), 999)
            elif fin == "D":
                x = max(0, x - max(1, n))
            elif fin == "G":
                x = min(max(0, n - 1), 999)
            elif fin == "K":
                lignes[y] = lignes[y][:x] if n == 0 else " " * x + lignes[y][x:] if n == 1 else ""
            elif fin == "J":
                if n >= 2:
                    lignes, y, x = [""], 0, 0
                elif n == 0:
                    lignes[y] = lignes[y][:x]
                    del lignes[y + 1:]
            elif fin == "H":
                y, x = 0, 0
    return texte_net("\n".join(l.rstrip() for l in lignes)).strip("\n")


_OSC = re.compile(rb"\x1b\]([^\x07\x1b]*)(?:\x07|\x1b\\)")
_PLEIN = re.compile(rb"\x1b\[\?(?:1049|1047|47)([hl])")


class Suivi:
    """Un terminal suivi. On lui donne sa sortie brute (`recevoir`) ; il tient `dossier`, `etat` et `derniere`."""

    def __init__(self, jeton_: str, horloge=time.monotonic):
        self.jeton = jeton_
        self._horloge = horloge
        self.etat = "inconnu"           # "inconnu" (aucun suivi), "invite" (elle attend), "occupe" (un programme tient le terminal)
        self.dossier = None             # le dossier annoncé, chemin absolu
        self.derniere = None            # {"commande"|None, "code"|None, "vue", "brut", "tronquee", "plein"}
        self.rang = 0                   # une commande de plus
        self._reste = b""
        self._dossier_dit = None
        self._invite_a = None
        self._frappe = False
        self._notre_a = None
        self._sortie, self._coupe, self._plein, self._commande = bytearray(), False, False, None
        self._avance = ""               # la fin de la sortie d'avant, sans retour à la ligne : peut-être une frappe d'avance
        self._ligne, self._vue, self._repos = bytearray(), "", None      # ce que l'écran montre de l'invite au départ de la commande

    def recevoir(self, brut: bytes) -> bool:
        """Rend vrai si ce qu'on montre a changé (dossier, état, dernière commande)."""
        avant = (self.etat, self.dossier, self.rang)
        t = self._reste + brut
        self._reste = b""
        i = 0
        while True:
            m = _OSC.search(t, i)
            if m is None:
                break
            self._texte(t[i:m.start()])
            self._sequence(m.group(1))
            i = m.end()
        fin = t[i:]
        # Une séquence coupée en deux : on garde son début (borné), le reste arrive.
        j = fin.rfind(b"\x1b")
        if j >= 0 and len(fin) - j <= SEQUENCE_MAX and (fin[j:] == b"\x1b" or (fin[j:j + 2] == b"\x1b]" and b"\x07" not in fin[j:])):
            self._reste, fin = fin[j:], fin[:j]
        self._texte(fin)
        return (self.etat, self.dossier, self.rang) != avant

    def _texte(self, morceau: bytes) -> None:
        if not morceau:
            return
        if self.etat == "occupe":
            for m in _PLEIN.finditer(morceau):
                self._plein = True
            self._sortie += morceau
            if len(self._sortie) > SORTIE_MAX:
                del self._sortie[:len(self._sortie) - SORTIE_MAX]
                self._coupe = True
        elif self.etat == "invite":
            maintenant = self._horloge()
            pose = maintenant - self._invite_a > POSE_S and not (self._notre_a is not None and maintenant - self._notre_a <= ECHO_S)
            if pose and self._repos is None:
                self._repos = texte_de_sortie(bytes(self._ligne)).rpartition("\n")[2]
            self._ligne += morceau
            del self._ligne[:-SAISIE_MAX]
            if pose:                    # une ligne redessinée telle quelle (la case a changé de taille) n'est pas une frappe
                self._frappe = texte_de_sortie(bytes(self._ligne)).rpartition("\n")[2] != self._repos

    def _sequence(self, corps: bytes) -> None:
        genre, _, reste = corps.partition(b";")
        if genre == b"7":
            try:
                u = urllib.parse.urlsplit(reste.decode("utf-8", "replace"))
            except ValueError:              # « file://[x » : une adresse impossible, venue de la machine
                return
            if u.scheme == "file":
                self._dossier_dit = urllib.parse.unquote(u.path, errors="replace")
        elif genre == b"1337" and reste.startswith(b"CurrentDir="):
            self._dossier_dit = reste[11:].decode("utf-8", "replace")
        elif genre == b"133":
            self._etape(reste.decode("utf-8", "replace"))

    def _etape(self, reste: str) -> None:
        lettre, _, suite = reste.partition(";")
        code = None
        if lettre == "D":
            dit, _, suite = suite.partition(";")
            code = int(dit) if re.fullmatch(r"[0-9]{1,5}", dit) else None
        marque = "igor=" + self.jeton
        if suite != marque and not suite.startswith(marque + ";"):
            return                      # une séquence d'ailleurs (un fichier affiché, un autre shell) : elle ne compte pas
        suite = suite[len(marque) + 1:]
        if lettre == "D" and self.etat != "occupe":
            self._avance = ""
        elif lettre == "D":
            self.derniere = {"commande": self._commande, "vue": self._vue, "code": code, "brut": bytes(self._sortie), "tronquee": self._coupe, "plein": self._plein}
            self.rang += 1
            self._avance = texte_de_sortie(bytes(self._sortie[-4096:]) + b"|").rpartition("\n")[2][:-1].strip()
            self._sortie = bytearray()
        elif lettre == "A":
            if self._dossier_dit and chemin_dit(self._dossier_dit):
                self.dossier = self._dossier_dit
            self.etat, self._invite_a, self._frappe, self._notre_a = "invite", self._horloge(), False, None
            self._ligne, self._repos = bytearray(), None
        elif lettre == "C":
            dit = suite[4:].strip() if suite.startswith("cmd=") else ""
            self._commande = texte_net(dit, COMMANDE_MAX) or None
            # Répétée, précédée d'une espace, historique coupé, csh : le shell ne la dit pas. L'écran l'a montrée, après l'invite.
            self._vue = texte_de_sortie(bytes(self._ligne))
            self._sortie, self._coupe, self._plein = bytearray(), False, False
            self.etat = "occupe"

    @property
    def ligne(self) -> str:
        """La ligne de l'invite : "vide", "notre" (ce que nous y avons écrit, intact) ou "saisie" (la personne tape)."""
        if self._frappe or self._notre_a is not None:
            return "saisie" if self._frappe else "notre"
        # Tapé pendant la commande : montré à la fin de sa sortie, puis de nouveau après l'invite.
        return "saisie" if self._avance and texte_de_sortie(bytes(self._ligne)).endswith(self._avance) else "vide"

    def ecrit(self) -> None:
        self._notre_a, self._frappe, self._repos = self._horloge(), False, None

    def perdre(self) -> None:
        """Une partie de la sortie nous a échappé : on ne sait plus si l'invite attend."""
        self.etat, self._reste, self._sortie, self._coupe = "inconnu", b"", bytearray(), False


def chemin_dit(c: str) -> bool:
    return isinstance(c, str) and c.startswith("/") and len(c) <= 4096 and "\ufffd" not in c and texte_net(c) == c and "\n" not in c and "\t" not in c
