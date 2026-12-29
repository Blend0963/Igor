/**
 * « Qui peut joindre qui », lu dans les règles du pare-feu (`nives.net_map`, `rules`). Une lecture indicative, jamais
 * une promesse : pf décide avec des états, des alias et des routes que cette liste ne montre pas. Pur.
 *
 * Pour chaque couple de réseaux, les règles sont suivies dans l'ordre où OPNsense les évalue : une règle « quick »
 * décide dès qu'elle correspond ; sinon, la dernière qui correspond l'emporte. Une règle porte sur tout le couple,
 * sur une partie (un port, un protocole, une adresse), sur rien, ou on ne sait pas (`?` : un alias, un groupe
 * d'interfaces, un horaire, un champ qu'OPNsense n'a pas donné…). Alors :
 *  - « tout »    : une règle laisse tout passer, et rien de lu ni de douteux ne bloque avant elle ;
 *  - « bloque »  : une règle bloque tout, et rien de lu ni de douteux ne laisse passer avant elle ;
 *  - « partie »  : une partie passe à coup sûr ;
 *  - « inconnu » : tout le reste, dont une liste tronquée ou l'absence de règle qui tranche.
 * OPNsense ne rend toutes ses règles (celles des interfaces, les anciennes, les siennes) que depuis la 26.1 ; avant, les
 * règles flottantes seules, sans le dire. `rules_full` (nives/opnsense.py) le reconnaît ; sans lui, tout est « inconnu ».
 * L'IPv4 seule est suivie ; une règle IPv6 qui laisse passer empêche seulement de dire « bloque ».
 */
import { isIPv4 } from "node:net";
import { nomNet } from "../app-bureau-maison.js";
import { nomNu, type EtatSource, type Modele, type Sources, type ZoneModele } from "../mur/machines-modele.js";
import { liste, nombre, objet } from "./commandes.js";

export type EtatCase = "tout" | "partie" | "bloque" | "inconnu";
export interface Matrice { etat: EtatSource; zones: { id: string; nom: string }[]; cases: { de: string; vers: string; etat: EtatCase; detail: string[]; refus: number }[] }
export const ZONES_MAX = 12, DETAILS_MAX = 6;

type Portee = "tout" | "partie" | "non" | "?";
type Regle = Record<string, unknown>;
interface Lieu { zone: ZoneModele; cle?: string }

const texte = (x: unknown): string => (typeof x === "string" ? x.trim() : "");
const nu = (x: string): string => x.toLowerCase().replace(/^<(.+)>$/, "$1").trim();
/** Les tables qu'OPNsense remplit lui-même d'adresses fautives : elles ne disent rien d'un réseau de la maison. */
const TABLES = new Set(["virusprot", "sshlockout", "webconfiguratorlockout", "bogons", "bogonsv6", "__captiveportal_zone_0"]);
const SOI = /^(\(self\)|self|this firewall|loopback|lo0|.+ip|.+ address)$/;
const BOUCLE = new Set(["lo0", "loopback"]);

/** « 400000.0000001 » : le groupe de priorité, puis la place dans le groupe. */
const rang = (x: unknown): [number, number] | undefined => { const m = /^(\d{1,9})\.(\d{1,12})$/.exec(texte(x)); return m ? [Number(m[1]), Number(m[2])] : undefined; };
const adresse = (ip: string): number => ip.split(".").reduce((n, x) => n * 256 + Number(x), 0);
function plage(x: string): [number, number] | undefined {
  const [ip, bits = "32", trop] = x.split("/");
  const n = Number(bits);
  if (trop !== undefined || !isIPv4(ip) || !/^\d{1,2}$/.test(bits) || n > 32) return undefined;
  const taille = 2 ** (32 - n), debut = Math.floor(adresse(ip) / taille) * taille;
  return [debut, debut + taille - 1];
}
const PRIVEES = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "169.254.0.0/16", "127.0.0.0/8", "224.0.0.0/3", "0.0.0.0/8"].map((x) => plage(x)!);
const inverse = (p: Portee): Portee => (p === "tout" ? "non" : p === "non" ? "tout" : p);
const union = (l: Portee[]): Portee => (l.includes("tout") ? "tout" : l.includes("?") ? "?" : l.includes("partie") ? "partie" : "non");
const ensemble = (l: Portee[]): Portee => (l.includes("non") ? "non" : l.includes("?") ? "?" : l.includes("partie") ? "partie" : "tout");
const morceaux = (x: unknown): string[] => texte(x).split(",").map((y) => nu(y)).filter(Boolean);
const vide = (x: unknown): boolean => ["", "any", "*", "0-65535", "1:65535"].includes(nu(texte(x)));

export function matriceDesRegles(m: Modele, s: Pick<Sources, "carte">): Matrice {
  const carte = m.sources.reseau === "ok" && objet(s.carte) ? s.carte : undefined, toutes = liste(carte?.rules);
  if (!carte) return { etat: m.sources.reseau, zones: [], cases: [] };
  if (!toutes.length) return { etat: "absente", zones: [], cases: [] };
  const zones = m.zones.filter((z) => !z.distant).slice(0, ZONES_MAX), regles = toutes.filter((r) => r.enabled !== false);
  // Une liste coupée ne dit pas ce qui vient après, ni ce qui passe avant.
  const total = carte.rules_total, rangs = toutes.map((r) => rang(r.order)), range = rangs.every(Boolean);
  const coupee = carte.rules_full !== true || (typeof total === "number" && total > toutes.length) || (!range && rangs.some(Boolean));
  if (range) regles.sort((a, b) => { const [x, y] = [rang(a.order)!, rang(b.order)!]; return x[0] - y[0] || x[1] - y[1]; });

  // Les interfaces : leur clé (« opt1 »), leur nom, et le réseau qu'elles portent.
  const interfaces = liste(carte.traffic).map((t) => ({ cle: nu(texte(t.key)), nom: nu(texte(t.name)) })).filter((x) => x.cle);
  const passerelles = new Map(liste(carte.vlans).map((v) => [nomNu(texte(v.name)), texte(v.gateway)])), lieux = new Map<string, Lieu>(zones.map((z) => [z.id, { zone: z }]));
  for (const i of interfaces) {
    const g = passerelles.get(nomNu(i.nom)), z = (g ? zones.find((x) => x.passerelle === g) : undefined) ?? zones.find((x) => nomNu(x.nom) === nomNu(i.nom));
    const l = z && lieux.get(z.id);
    if (l && !l.cle) l.cle = i.cle;
  }
  const cleDe = (mot: string): string | undefined => interfaces.find((i) => i.cle === mot)?.cle ?? interfaces.find((i) => i.nom === mot)?.cle;
  // Dans une adresse, un nom nu est celui d'un alias, même s'il ressemble à celui d'un réseau : seule la clé vaut le réseau.
  const cleAdresse = (x: string): string | undefined => { const m = /^(.+) (?:net|network)$/.exec(x), k = x.replace(/^__(.+)_network$/, "$1"); return m ? cleDe(m[1]) : interfaces.find((i) => i.cle === k)?.cle; };
  const sorties = new Set(liste(carte.gateways).map((g) => nu(texte(g.key))));
  for (const i of interfaces) if (/^wan/.test(i.cle) || /^wan/.test(i.nom)) sorties.add(i.cle);

  const surInterface = (r: Regle, l: Lieu): Portee => {
    const mots = morceaux(r.iface);
    if (!mots.length || mots.includes("any")) return r.iface_not === true ? "?" : "tout";
    const p = union(mots.map((x) => {
      if (BOUCLE.has(x)) return "non";
      const cle = cleDe(x);
      return cle ? (l.cle ? (cle === l.cle ? "tout" : "non") : "?") : "?";
    }));
    return r.iface_not === undefined && !("quick" in r) ? "?" : r.iface_not === true ? inverse(p) : p;
  };
  /** Une adresse de règle, vue d'un réseau (ou d'Internet, sans `l`). */
  const surAdresse = (brut: unknown, non: unknown, l: Lieu | undefined): Portee => {
    const mots = morceaux(brut);
    const p = union((mots.length ? mots : ["any"]).map((x): Portee => {
      if (x === "any" || x === "*" || x === "0.0.0.0/0") return "tout";
      if (TABLES.has(x)) return "non";
      const cle = cleAdresse(x);
      if (cle) return l ? (l.cle ? (cle === l.cle ? "tout" : "non") : "?") : sorties.has(cle) ? "partie" : lieuDe(cle) ? "non" : "?";
      if (SOI.test(x) && (x.startsWith("(") || BOUCLE.has(x) || x === "self" || x === "this firewall" || cleDe(x.replace(/( address|ip)$/, "")))) return "non";
      if (x.includes(":") && /^[0-9a-f:/.]+$/.test(x)) return "non";
      const a = plage(x);
      if (!a) return "?";
      if (!l) return PRIVEES.some(([d, f]) => a[0] >= d && a[1] <= f) ? "non" : "partie";
      const b = l.zone.reseau ? plage(l.zone.reseau) : undefined;
      if (!b) return "?";
      return a[1] < b[0] || a[0] > b[1] ? "non" : a[0] <= b[0] && a[1] >= b[1] ? "tout" : "partie";
    }));
    return non === undefined ? (p === "tout" && mots.every((x) => x === "any") ? "tout" : "?") : non === true ? inverse(p) : p;
  };
  const lieuDe = (cle: string): Lieu | undefined => [...lieux.values()].find((l) => l.cle === cle);

  /** Ce qu'une règle dit du passage de `de` vers `vers` (undefined : Internet). */
  const lire = (r: Regle, de: Lieu, vers: Lieu | undefined): { portee: Portee; passe?: boolean; v6?: true } => {
    const action = nu(texte(r.action)), passe = action === "pass" ? true : action === "block" || action === "reject" ? false : undefined, dir = nu(texte(r.dir));
    const v6 = /^(inet6|ipv6)$/.test(nu(texte(r.ipv))), proto = nu(texte(r.proto));
    // En sortie d'interface : ce qui laisse passer ne change rien (OPNsense laisse déjà sortir) ; ce qui bloque, on ne sait pas.
    if (dir === "out") return { portee: passe === false && ensemble([surAdresse(r.src, r.src_not, de), surAdresse(r.dst, r.dst_not, vers)]) !== "non" ? "?" : "non", passe };
    if (passe === false && (texte(r.port) === "0" || texte(r.sport) === "0")) return { portee: "non", passe };
    const base = ensemble([surInterface(r, de), surAdresse(r.src, r.src_not, de), surAdresse(r.dst, r.dst_not, vers)]);
    if (base === "non") return { portee: "non", passe };
    if (v6) return { portee: passe !== false && !/icmp/.test(proto) ? base : "non", passe, v6: true };
    if (passe === undefined || !("quick" in r) || texte(r.sched) || texte(r.tagged)) return { portee: "?", ...(passe !== undefined ? { passe } : {}) };
    // Vers un autre réseau, une passerelle imposée emmène le trafic ailleurs.
    if (passe && vers && !["", "default", "none"].includes(nu(texte(r.gateway)))) return { portee: "?", passe };
    return { portee: ensemble([base, vide(r.proto) ? "tout" : "partie", vide(r.port) ? "tout" : "partie", vide(r.sport) ? "tout" : "partie"]), passe };
  };

  const juger = (de: Lieu, vers: Lieu | undefined): { etat: EtatCase; detail: string[] } => {
    const suivies = regles.map((r) => ({ r, ...lire(r, de, vers) })).filter((x) => x.portee !== "non");
    const dire = (x: (typeof suivies)[number]): string => {
      const port = [vide(x.r.proto) ? "" : nomNet(x.r.proto, 20), vide(x.r.port) ? "" : `port ${nomNet(x.r.port, 40)}`].filter(Boolean).join(", ");
      return `${x.portee === "?" ? "Peut-être " : ""}${x.passe === undefined ? "règle" : x.passe ? "autorise" : "bloque"} : ${nomNet(x.r.descr, 80) || "sans nom"}${port ? ` (${port})` : ""}${x.v6 ? " (IPv6)" : ""}`.replace(/^./, (c) => c.toUpperCase());
    };
    const quick = suivies.filter((x) => x.r.quick === true && !x.v6), i = quick.findIndex((x) => x.portee === "tout" && x.passe !== undefined);
    let utiles = i >= 0 ? quick.slice(0, i) : quick, tranche = i >= 0 ? quick[i] : undefined, apres: typeof suivies = [];
    if (!tranche) {
      const lentes = suivies.filter((x) => x.r.quick !== true && !x.v6).reverse(), j = lentes.findIndex((x) => x.portee === "tout" && x.passe !== undefined);
      apres = j >= 0 ? lentes.slice(0, j) : lentes;
      tranche = j >= 0 ? lentes[j] : undefined;
    }
    const autres = [...utiles, ...apres], v6 = suivies.filter((x) => x.v6);
    utiles = [...autres, ...(tranche ? [tranche] : []), ...v6];
    const detail = [...new Set(utiles.map(dire))].slice(0, DETAILS_MAX);
    const doute = (passe: boolean): boolean => autres.some((x) => x.portee === "?" && x.passe !== !passe);
    // Une partie passe à coup sûr si aucune règle qui bloque, lue ou douteuse, n'a pu la prendre avant.
    const sure = autres.some((x, k) => x.portee === "partie" && x.passe === true && !(apres.includes(x) ? autres : autres.slice(0, k)).some((y) => y !== x && y.passe !== true));
    if (coupee) return { etat: "inconnu", detail: ["La liste des règles est incomplète", ...detail].slice(0, DETAILS_MAX) };
    if (tranche?.passe === true) return { etat: doute(false) ? "inconnu" : autres.some((x) => x.passe === false) ? "partie" : "tout", detail };
    if (sure) return { etat: "partie", detail };
    if (tranche?.passe === false && !v6.length && !autres.some((x) => x.passe !== false)) return { etat: "bloque", detail };
    return { etat: "inconnu", detail: detail.length ? detail : ["Aucune règle lue ne tranche"] };
  };

  // Ce que le pare-feu a refusé, par réseau.
  const zoneDe = new Map<string, string>();
  for (const n of liste(carte.nodes)) if (n.kind === "remote") zoneDe.set(String(n.id), "internet");
  for (const e of m.elements) if (e.zone) for (const n of e.noeuds ?? []) zoneDe.set(n, e.zone);
  const refus = new Map<string, number>();
  for (const b of liste(carte.blocked)) { const k = `${zoneDe.get(String(b.a))} ${zoneDe.get(String(b.b))}`; refus.set(k, (refus.get(k) ?? 0) + nombre(b.count)); }

  const cases: Matrice["cases"] = [];
  for (const de of lieux.values()) for (const vers of [...lieux.values(), undefined]) {
    if (vers === de) continue;
    const id = vers?.zone.id ?? "internet";
    cases.push({ de: de.zone.id, vers: id, ...juger(de, vers), refus: refus.get(`${de.zone.id} ${id}`) ?? 0 });
  }
  return { etat: "ok", zones: zones.map((z) => ({ id: z.id, nom: z.nom })), cases };
}
