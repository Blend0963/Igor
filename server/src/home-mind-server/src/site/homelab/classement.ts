/**
 * Une commande proposée est-elle de lecture ? `modifie` vaut vrai au moindre doute. La liste blanche est étroite : UNE
 * commande connue, des arguments simples (lettres, chiffres, `_ . / : = , @ % + -`), aucune option qui écrit. Tout le reste
 * est réputé modifier : tube, redirection, substitution, enchaînement, guillemet, joker, sudo, commande inconnue.
 * Une aide contre l'erreur, pas une protection : rien n'est jamais exécuté par le cœur. Les cas partagés avec le PC
 * (bureau/igor_poste/commandes.py) sont dans cas-commandes.json.
 */
export const COMMANDE_MAX = 500;

/** Une ligne lisible telle quelle : ni contrôle, ni signe invisible ou de direction, ni saut de ligne. */
export function commandeNette(x: unknown): string | undefined {
  const t = typeof x === "string" ? x.trim() : "";
  return t && t.length <= COMMANDE_MAX && /^[^\p{C}\u2028\u2029]+$/u.test(t) ? t : undefined;
}

type Regle = (args: string[]) => boolean;
const libre: Regle = () => true;
const sauf = (r: RegExp): Regle => (a) => !a.some((x) => r.test(x));
const que = (r: RegExp): Regle => (a) => a.every((x) => r.test(x));
/** La première partie est l'une de ces lectures ; `non` : une option qui écrit. */
const sous = (noms: string, non?: RegExp): Regle => { const s = new Set(noms.split(" ")); return (a) => s.has(a[0]) && !(non && a.some((x) => non.test(x))); };
const DOCKER = sous("ps logs images stats top port version info events diff history search inspect");
const COMPOSE = sous("ps logs images ls top port version events config", /^-\w*o|^--(o|lock|resolve)/);
const compose: Regle = (a) => { let i = 0; while (["-f", "-p", "--file", "--project-name"].includes(a[i])) i += 2; return COMPOSE(a.slice(i)); };
const parmi: Record<string, Regle> = { container: sous("ls list ps logs inspect stats top port"), image: sous("ls list inspect history"), volume: sous("ls inspect"), network: sous("ls inspect"), system: sous("df info events"), compose };

const LECTURES: Record<string, Regle> = {
  ...Object.fromEntries("ls ll pwd wc stat du df free uptime uname whoami id groups ps pgrep ping dig nslookup host whereis which lsblk lscpu lsmem lsusb lsmod findmnt last w who nproc arch pveversion vmstat iostat grep egrep fgrep zgrep readlink realpath basename dirname cmp md5sum sha1sum sha256sum getent tac nl cut echo printenv".split(" ").map((x) => [x, libre])),
  // Un périphérique : le lire peut agir (`/dev/watchdog`).
  cat: sauf(/\/dev(\/|$)/), head: sauf(/\/dev(\/|$)/), tail: sauf(/\/dev(\/|$)/), lsof: sauf(/^-\w*D/),
  date: que(/^(\+|-u$|-I|-R$)/), hostname: que(/^-[fIiAs]$/), mount: (a) => !a.length, sensors: que(/^-[ufjA]$/), sort: que(/^(-[nrhkuVbfdgMtsc0-9,.]+|[^-].*)$/),
  uniq: que(/^-/), ss: sauf(/^(-\w*[KDF]|--[kdf])/), netstat: libre, dmesg: que(/^(-[THxewkudLP]+|--(ctime|human|decode|follow|kernel|userspace|level=[\w,]+|since=.*|until=.*))$/), tree: sauf(/^(-\w*[oR]|--o)/),
  find: sauf(/^-(delete|exec|ok|fprint|fls)/), file: sauf(/^(-\w*C|--c)/), sysctl: que(/^(-a|-n|[a-zA-Z0-9_.]+)$/),
  journalctl: que(/^(-[a-zA-Z0-9]+|--(no-pager|since|until|unit|lines|priority|boot|follow|reverse|output|user|disk-usage|list-boots)(=.*)?|[^-].*)$/),
  systemctl: (a) => a.every((x) => /^--(failed|all|no-pager|user)$/.test(x)) || sous("status list-units list-timers list-unit-files list-dependencies list-sockets is-active is-enabled is-failed show cat")(a),
  service: (a) => a.length === 2 && a[1] === "status",
  ip: (a) => { const m = a.filter((x) => !x.startsWith("-")); return !a.some((x) => /^-(b|n)/.test(x)) && ["a", "addr", "address", "r", "route", "l", "link", "n", "neigh", "rule"].includes(m[0]) && (m.length === 1 || ["show", "list", "ls", "get"].includes(m[1])); },
  docker: (a) => (Object.hasOwn(parmi, a[0]) ? parmi[a[0]](a.slice(1)) : DOCKER(a)), "docker-compose": compose,
  git: sous("status log diff show blame shortlog describe rev-parse ls-files", /^(--ou|--ext|-O)/),
  apt: sous("list search show policy"), "apt-cache": sous("search show policy depends rdepends"), pkg: sous("info search version"),
  qm: sous("list status config pending listsnapshot"), pct: sous("list status config pending listsnapshot"), pvesm: sous("status list"), pvesh: sous("get ls"),
  zpool: sous("status list iostat history"), zfs: sous("list get"), wg: (a) => !a.length || (a[0] === "show" && !a.some((x) => /^(private-key|preshared-keys|dump)$/.test(x))), tailscale: sous("status ip"), pfctl: que(/^-s[a-zA-Z]*$|^(rules|nat|states|info|all|Tables|memory|timeouts)$/),
};

export function modifie(ligne: unknown): boolean {
  if (typeof ligne !== "string" || ligne.length > COMMANDE_MAX || !/^[A-Za-z0-9_./:=,@%+\- ]+$/.test(ligne)) return true;
  const [nom, ...args] = ligne.trim().split(/ +/);
  return !nom || !Object.hasOwn(LECTURES, nom) || !LECTURES[nom](args);
}
