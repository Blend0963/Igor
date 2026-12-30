"""Masquer les secrets d'une sortie AVANT de la montrer pour envoi à Igor.

Un masque ne voit pas tout : c'est pourquoi le texte exact s'affiche avant de partir, et ne part que par un geste. Le cœur
masque de nouveau de son côté (cas-secrets.json : les mêmes cas des deux côtés). Une commande qui lit un fichier de secrets
(`confidentielle`) ne se joint pas du tout."""
import re

MASQUE = "••••"
_CLE = (r"(?:[\w.-]{0,80}(?:pass(?:word|wd|phrase)?|passe|mdp|secret|token|jeton|credential|psk|cookie|webhook|signature|session[_-]?id)[\w.-]{0,80}|(?:[\w.-]{0,80}[_.-])?(?:pwd|pw|key|cle)|"
        r"[\w.-]{0,80}(?:api|auth|private|access|client|shared|encryption|signing|license)[_-]?key[\w.-]{0,40})")
_DEBUT = r"(?<![\w.-])"
_I = re.I | re.A
# Les mêmes règles que le cœur (server/…/site/homelab/masque.ts), dans le même ordre.
_REGLES = [(re.compile(m, f), r) for m, f, r in (
    (r"-----BEGIN [A-Z0-9 ]*(?:PRIVATE KEY|CERTIFICATE|MESSAGE)[A-Z0-9 ]*-----[\s\S]*?(?:-----END [A-Z0-9 ]*-----|\Z)", re.A, MASQUE),
    (r"(?:^[A-Za-z0-9+/=]{40,}[ \t]*\r?\n)+[A-Za-z0-9+/=]*[ \t]*\r?\n?-----END [A-Z0-9 ]*-----", re.A | re.M, MASQUE),
    # Jusqu'au dernier « @ » : un mot de passe peut contenir « @ » et « / ».
    (r"(\b[a-z][a-z0-9+.-]{0,30}://)(?:[^\s/@:]{0,200}:[^\s]{0,400}@|[^\s/@]{0,400}@)", _I, r"\1" + MASQUE + "@"),
    (r"((?:proxy-)?authorization[\"']?\s*[:=]\s*)[^\r\n]+", _I, r"\1" + MASQUE),
    (r"((?:set-)?cookie[\"']?\s*:\s*)[^\r\n]+", _I, r"\1" + MASQUE),
    (r"(\b(?:bearer|basic)\s+)[A-Za-z0-9._~+/=-]{8,}", _I, r"\1" + MASQUE),
    (rf"(<({_CLE})[^>\n]{{0,200}}>)[^<]+(?=</)", _I, r"\1" + MASQUE),
    # Un bloc YAML (« password: | ») : toutes ses lignes.
    (rf"(^([ \t]*)(?:-[ \t]+)?[\"']?{_CLE}[\"']?[ \t]*:[ \t]+[|>][-+0-9]*[ \t]*(?:#[^\r\n]*)?\r?\n)(?:\2[ \t]+[^\r\n]*|[ \t]*)(?:\r?\n(?:\2[ \t]+[^\r\n]*|[ \t]*(?=\r?\n)))*", _I | re.M, r"\1\2  " + MASQUE),
    (rf"({_DEBUT}[\"']?{_CLE}[\"']?[ \t]*(?::=|=>|[:=])[ \t]*)(\"(?:[^\"\\\n]|\\.)*\"|'[^'\n]*')", _I, r"\1" + MASQUE),
    (rf"({_DEBUT}[\"']?{_CLE}[\"']?[ \t]*:[ \t]+(?:[|>][-+]?[ \t]*\n[ \t]+)?)(?!{MASQUE})[^\r\n]+", _I, r"\1" + MASQUE),
    (rf"({_DEBUT}[\"']?{_CLE}[\"']?[ \t]*(?::=|=>|[:=])[ \t]*)(?!{MASQUE})[^\s&;,]+", _I, r"\1" + MASQUE),
    (rf"(--?{_CLE}[ \t]+)(?!-)(\"[^\"\n]*\"|'[^'\n]*'|\S+)", _I, r"\1" + MASQUE),
    (r"(\bIDENTIFIED[ \t]+(?:WITH[ \t]+\S+[ \t]+)?(?:BY|AS)[ \t]+(?:PASSWORD[ \t]+)?)(\"[^\"\n]*\"|'[^'\n]*'|\S+)", _I, r"\1" + MASQUE),
    # « clé valeur », sans signe entre les deux : netrc, Redis, SQL, Dockerfile.
    (rf"({_DEBUT}[\w.-]{{0,80}}(?:password|passwd|passphrase|requirepass|masterauth)[\w.-]{{0,40}}[ \t]+)(?![:=]|{MASQUE})(\"[^\"\n]*\"|'[^'\n]*'|\S+)", _I, r"\1" + MASQUE),
    (rf"(\bENV[ \t]+{_CLE}[ \t]+)(?![:=]|{MASQUE})[^\r\n]+", _I, r"\1" + MASQUE),
    (r"(\b(?:snmp-server[ \t]+community|r[ow]community6?)[ \t]+)(\"[^\"\n]*\"|\S+)", _I, r"\1" + MASQUE),
    (r"(\b(?:docker|podman)[ \t]+login\b[^\n]{0,200}?[ \t]-p[ \t]*)(\"[^\"\n]*\"|'[^'\n]*'|\S+)", re.A, r"\1" + MASQUE),
    (r"(\bredis-cli\b[^\n]{0,200}?[ \t]-a[ \t]*)(\"[^\"\n]*\"|'[^'\n]*'|\S+)", re.A, r"\1" + MASQUE),
    (r"((?:^|\s)(?:-U|--user)[ \t=]*[\"']?[^\s%\"']{1,80}%)[^\s\"']+", re.A, r"\1" + MASQUE),
    (r"((?:^|\s)(?:-u|--user)[ \t]+[\"']?[^\s:\"']{1,80}:)[^\s\"']+", re.A, r"\1" + MASQUE),
    (r"(\bsshpass[ \t]+-p[ \t]*)(\"[^\"\n]*\"|'[^'\n]*'|\S+)", re.A, r"\1" + MASQUE),
    (r"(\b(?:mysql|mysqldump|mariadb)\b[^\n]{0,200}?[ \t]-p)(?=\S)[^\s]+", re.A, r"\1" + MASQUE),
    (r"(/api/webhook/)[\w-]+", re.A, r"\1" + MASQUE),
    (r"\beyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]*)?", re.A, MASQUE),
    (r"\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|sk-[\w-]{16,}|xox[abpr]-[A-Za-z0-9-]{10,}|AKIA[A-Z0-9]{16}|tskey-[\w-]{8,}|hf_[A-Za-z0-9]{10,}|AIza[\w-]{30,}|[ps]k\.eyJ[\w.-]+)", re.A, MASQUE),
    (r"\$(?:argon2\w*|2[aby]|5|6|y|pbkdf2[\w-]*)\$[\w./$=,+-]{10,}", re.A, MASQUE),
    (r"(?<![A-Za-z0-9+/=])[A-Za-z0-9+/]{43}=(?![A-Za-z0-9+/=])", re.A, MASQUE),
    (r"(?<![\w+/=-])(?=[\w+-]{0,200}[0-9])(?=[\w+-]{0,200}[a-z])(?=[\w+-]{0,200}[A-Z])[\w+-]{32,}={0,2}(?![\w+/=-])", re.A, MASQUE),
    (r"(?<![A-Fa-f0-9:])[A-Fa-f0-9]{32,}(?![A-Fa-f0-9])", re.A, MASQUE),
)]
_CONFIDENTIEL = re.compile(
    r"(^|[\s/'\"=])(\.env(\.\S*)?|secrets?(\.\S+)?|\S*secrets?\.(ya?ml|json|toml|env|txt)|configuration\.ya?ml|config\.xml|core\.config_entries|auth(_provider\.\S+)?|\S*credentials?\S*|"
    r"shadow-?|gshadow|\.?htpasswd|id_(rsa|dsa|ecdsa|ed25519)|\S+\.(pem|key|p12|pfx|jks|kdbx|ovpn)|\.netrc|\.pgpass|\.vault\S*|authorized_keys|wg\d*\.conf|AdGuardHome\.yaml)(?=$|[\s'\";|&)])"
    r"|/(etc/wireguard|etc/ssl/private|\.ssh|\.gnupg|\.aws|\.kube|\.docker/config\.json)\b|\b(printenv|env|set|export|declare)\s*($|\|)|\bdocker(\s+compose)?\s+(container\s+)?(inspect|config)\b|"
    r"\b(pass|gopass|bw|op|vault|gpg|wg\s+showconf|wg-quick|sops|age)\s", re.I)


def masquer(texte: str) -> tuple:
    """`(texte masqué, combien de valeurs masquées)`."""
    for motif, remplacement in _REGLES:
        texte = motif.sub(remplacement, texte)
    return texte, texte.count(MASQUE)


def confidentielle(commande) -> bool:
    """La commande lit un fichier de secrets, ou montre l'environnement : sa sortie ne se joint pas."""
    return isinstance(commande, str) and _CONFIDENTIEL.search(commande) is not None


def fichier_confidentiel(chemin: str) -> bool:
    return confidentielle("cat " + chemin) or re.fullmatch(r"/proc/.+/environ", chemin) is not None
