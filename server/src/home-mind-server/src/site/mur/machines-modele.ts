/**
 * Le modèle de toute l'architecture pour la page Machines du mur (croquis 197) : des VLAN et des éléments (serveurs,
 * machines, conteneurs, matériel réseau, appareils), calculés à partir de ce qu'Igor voit déjà :
 *
 *  - `nives.net_map` (OPNsense) : les VLAN, les appareils qui échangent, les pairs WireGuard, ce qui est refusé ;
 *  - les registres et les états de Home Assistant pour `proxmoxve` (ou `proxmoxve_custom`) et `portainer`, et pour un appareil du réseau,
 *    les entités de l'appareil de Home Assistant qui porte la même MAC ;
 *  - `reseau.json` (site/mur/reseau.ts) : le nom et le numéro des VLAN, le rangement par motif.
 *
 * Les corrections du propriétaire (site/mur/machines.ts) l'emportent toujours sur la découverte. Rien n'est inventé :
 * une valeur que personne ne donne est absente. Les identifiants sont des empreintes stables (la MAC pour un appareil,
 * l'identifiant d'appareil de Home Assistant pour une machine) : ni un renommage ni un changement d'adresse ne les
 * change. Ce fichier est pur : ni lecture, ni écriture, ni horloge.
 */
import { createHash } from "node:crypto";
import { questionLourde } from "./lourdes.js";
import { vlanDe, type Reseau } from "./reseau.js";
import { PLATEFORMES_PROXMOX } from "./plateformes.js";

export const TYPES_ELEMENT = ["vm", "ct", "hote", "reseau", "appareil"] as const;
export type TypeElement = (typeof TYPES_ELEMENT)[number];
/** `absent` : plus vu (grisé, avec sa dernière vue) ; `inconnu` : la source ne répond pas, on ne sait pas. */
export type EtatElement = "on" | "off" | "alerte" | "absent" | "inconnu";
export type EtatSource = "ok" | "injoignable" | "absente";

export interface Corrections {
  v: 1;
  vlans: { id: string; nom: string }[];
  ajouts: { id: string; type: TypeElement }[];
  zones: Record<string, { nom: string }>;
  elements: Record<string, { nom?: string; type?: TypeElement; zone?: string; hote?: string | null; retire?: boolean; meme?: string; entites?: string[] }>;
}
export const SANS_CORRECTION: Corrections = { v: 1, vlans: [], ajouts: [], zones: {}, elements: {} };

/** La dernière vue de chaque élément et de chaque VLAN découvert (fichier privé du cœur). */
export interface Vues {
  elements: Record<string, { nom: string; type: TypeElement; zone?: string; hote?: string; adresse?: string; mac?: string; vu: number }>;
  zones: Record<string, { nom: string; passerelle?: string; distant?: boolean; vu: number }>;
}
export const SANS_VUE: Vues = { elements: {}, zones: {} };

export interface AppareilHa { id: string; nom: string; nomBrut: string; via?: string; macs: string[] }
export interface EntiteHa { id: string; plateforme: string; appareil: string; nom?: string; cle?: string; discrete: boolean }
/** `eteintes` : les commandes des machines que leur intégration laisse désactivées. */
export interface Registres { appareils: AppareilHa[]; entites: EntiteHa[]; eteintes: { id: string; appareil: string }[] }
export interface EtatLu { state: string; attributes?: Record<string, unknown> }

export interface Sources {
  /** La réponse de net_map, ou undefined si Home Assistant n'a pas répondu. */
  carte: unknown;
  /** undefined : les registres n'ont pas répondu. */
  registres: Registres | undefined;
  /** L'état d'une entité ; undefined si elle n'existe pas. */
  etat: (id: string) => EtatLu | undefined;
  /** Les états ont été lus. */
  etatsLus: boolean;
  reseau: Reseau;
}

export interface EntiteReliee {
  id: string;
  nom: string;
  genre: "valeur" | "bouton" | "bascule";
  /** Les services de cette entité pour lesquels la porte du mur pose déjà sa question (site/mur/lourdes.ts). */
  demande?: string[];
}
export interface ZoneModele { id: string; nom: string; numero?: string; reseau?: string; passerelle?: string; distant?: true; ajoute?: true }
export interface ElementModele {
  id: string; nom: string; type: TypeElement; zone: string | null; etat: EtatElement; entites: EntiteReliee[];
  hote?: string; cpu?: number; memoire?: number; lxc?: true; ajoute?: true; choisies?: true; vu?: number;
  adresse?: string; mac?: string; fabricant?: string; wifi?: { nom?: string; signal?: number };
  /** Les autres identifiants de la même machine (vue par Proxmox et par Docker) : ses commandes viennent des deux. */
  alias?: string[];
  /** Ce qui est découvert, quand une correction dit un autre nom ou un autre type (une question le cite). */
  origine?: { nom: string; type: TypeElement };
  vpn?: { enLigne: boolean; depuis?: string; contact?: number; recu?: number; envoye?: number };
  /** Les adresses sous lesquelles net_map connaît cet élément (ses échanges). */
  noeuds?: string[];
}
export interface AVoir { id?: string; titre: string; detail: string; valeur?: string; genre?: "machine" | "conteneur" | "maj" | "appareil" | "routeur"; ids?: string[] }
export interface Modele {
  sources: { reseau: EtatSource; proxmox: EtatSource; docker: EtatSource };
  zones: ZoneModele[];
  elements: ElementModele[];
  resume: { serveur?: { id: string; cpu?: number; temperature?: number }; bloques?: number };
  aVoir: AVoir[];
}

const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const texte = (x: unknown, n = 80): string => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const nombre = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
export const empreinteId = (lettre: string, cle: string): string => `${lettre}_${createHash("sha256").update(cle).digest("hex").slice(0, 12)}`;
/** Un nom pour comparer deux sources : sans casse, sans accent, sans domaine. */
export const nomNu = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/^([a-z0-9-]*[a-z][a-z0-9-]*)\..*$/, "$1");
const propre = <T>(r: Record<string, T>, k: string): T | undefined => (Object.hasOwn(r, k) ? r[k] : undefined);
const MAC = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/;
export const mac = (x: unknown): string => { const m = typeof x === "string" ? x.trim().toLowerCase().replace(/-/g, ":") : ""; return MAC.test(m) && m !== "00:00:00:00:00:00" ? m : ""; };
const MUET = new Set(["unavailable", "unknown", ""]);

/* ---------- Proxmox et Portainer : les mêmes règles que leurs cartes (cards/src/system) ---------- */
const PROXMOX = new Set<string>(PLATEFORMES_PROXMOX);
const PVE: [string, RegExp][] = [
  ["cpu", /^sensor\..*_(cpu_used|cpu_utilise)$/], ["memoire", /^sensor\..*_(memory_used_percentage|memoire_utilisee_en_pourcentage)$/],
  ["disque", /^sensor\..*_(disk_used_percentage|disque_utilise_en_pourcentage|used_percentage|utilise_en_pourcentage)$/], ["demarrage", /^sensor\..*_(last_boot|dernier_demarrage)$/],
  ["etat", /^binary_sensor\..*_(status|etat)$/], ["echecs", /^sensor\..*_(failed_tasks|taches_echouees)$/],
];
const DOCKER: [string, RegExp][] = [
  ["cpu", /^sensor\..*(cpu_usage_total|utilisation_totale_du_processeur)(_\d+)?$/], ["memoire", /^sensor\..*(memory_usage_percentage|pourcentage_d_utilisation_de_la_memoire)(_\d+)?$/],
  ["etat", /^sensor\..*(_state|_etat)(_\d+)?$/], ["sante", /^sensor\..*(_health|_sante)(_\d+)?$/], ["demarrage", /^sensor\..*_started(_\d+)?$/],
];
const DOCKER_CLES: Record<string, string> = { cpu_usage_total: "cpu", memory_usage_percentage: "memoire", state: "etat", health: "sante", started: "demarrage", container_state: "etat", container_health_state: "sante", container_started_at: "demarrage" };
/** L'intégration officielle nomme ses appareils sans « Node », « QEMU » ni « LXC » : ce sont ses clés qui disent ce qu'ils sont. */
const PVE_CLES: Record<string, string> = { node_cpu: "cpu", vm_cpu: "cpu", container_cpu: "cpu", node_memory_percentage: "memoire", vm_memory_percentage: "memoire", container_memory_percentage: "memoire", storage_used_percentage: "disque" };
const TERMINAL = /^sensor\..*_containers_running$/;
/** L'hôte de Docker, parmi les appareils de Portainer. */
const estTerminal = (e: EntiteHa): boolean => e.cle === "containers_running" || TERMINAL.test(e.id);
const LIBELLES: Record<string, string> = { cpu: "Processeur", memoire: "Mémoire", disque: "Disque", demarrage: "Démarré", etat: "État", sante: "Santé" };
const ORDRE = ["cpu", "memoire", "disque", "etat", "sante", "demarrage"];

/** Une entité proposée ou reliée : son genre, et ce que la porte du mur demandera déjà. */
export function decrireEntite(id: string, nom: string): EntiteReliee {
  const domaine = id.slice(0, id.indexOf("."));
  const services = { button: ["press"], input_button: ["press"], script: ["turn_on"], scene: ["turn_on"], switch: ["turn_on", "turn_off"], input_boolean: ["turn_on", "turn_off"], light: ["turn_on", "turn_off"], fan: ["turn_on", "turn_off"] }[domaine];
  if (!services) return { id, nom, genre: "valeur" };
  const demande = services.filter((s) => questionLourde({ service: `${domaine}.${s}`, entites: [id] }) !== undefined);
  return { id, nom, genre: services.length === 1 ? "bouton" : "bascule", ...(demande.length ? { demande } : {}) };
}
/** Le nom d'une entité sans celui de son élément (« serveur-a Température » → « Température »). */
export function nomEntite(ami: string, element: string): string {
  const n = ami.toLowerCase().startsWith(element.toLowerCase()) ? ami.slice(element.length).replace(/^[\s:·_-]+/, "") : ami;
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : ami;
}

/** Le nom d'un stockage de Proxmox (« Storage noeud/local », « Storage (local) »), ou undefined si l'appareil n'en est pas un. */
export function nomStockage(a: Pick<AppareilHa, "nom" | "nomBrut">): string | undefined {
  const m = /^Storage (.+)$/.exec(a.nomBrut);
  return m ? (a.nom !== a.nomBrut ? a.nom : m[1].replace(/^\((.+)\)$/, "$1").split("/").pop()!) : undefined;
}

interface Decouvert {
  id: string; alias: string[]; nom: string; type: TypeElement; vivant: boolean; etat: EtatElement;
  source: "reseau" | "proxmox" | "docker"; zone?: string; hote?: string; cpu?: number; memoire?: number; lxc?: true;
  adresse?: string; mac?: string; fabricant?: string; wifi?: ElementModele["wifi"]; vpn?: ElementModele["vpn"]; noeuds: string[];
  autos: { id: string; nom: string }[];
}

interface Decouverte { zones: Map<string, ZoneModele>; elements: Decouvert[]; sources: Modele["sources"]; carte?: Record<string, unknown>; extras: { stockages: { nom: string; pct: number }[]; echecs: { id: string; n: number }[] } }

/** Un VLAN de reseau.json porte son identifiant ; un VLAN seulement découvert, une empreinte (ou celle déjà connue). */
function zonesDecouvertes(carte: Record<string, unknown> | undefined, reseau: Reseau, vues: Vues): { zones: Map<string, ZoneModele>; parNom: Map<string, string> } {
  const zones = new Map<string, ZoneModele>(), parNom = new Map<string, string>();
  for (const v of reseau.vlans) {
    zones.set(v.id, { id: v.id, nom: v.nom, reseau: v.reseau, ...(/^\d{1,4}$/.test(v.id) ? { numero: v.id } : {}) });
    parNom.set(nomNu(v.nom), v.id);
  }
  const poser = (nom: string, passerelle: string, distant: boolean): void => {
    const cle = nomNu(nom);
    if (!cle || (parNom.has(cle) && !passerelle)) return;
    const connu = passerelle ? vlanDe({ nom: "", adresse: passerelle }, { vlans: reseau.vlans }) : undefined;
    let id = connu ?? parNom.get(cle);
    if (!id) {
      // Renommé dans OPNsense : la même passerelle ; readressé : le même nom.
      const vu = Object.entries(vues.zones).find(([, z]) => nomNu(z.nom) === cle) ?? (passerelle ? Object.entries(vues.zones).find(([, z]) => z.passerelle === passerelle) : undefined);
      id = vu?.[0] ?? empreinteId("d", `${distant ? "vpn" : "vlan"}:${cle}`);
    }
    parNom.set(cle, id);
    const la = zones.get(id);
    if (la) { if (passerelle) la.passerelle = passerelle; }
    else zones.set(id, { id, nom, ...(passerelle ? { passerelle } : {}), ...(distant ? { distant: true as const } : {}) });
  };
  if (carte) {
    for (const v of (Array.isArray(carte.vlans) ? carte.vlans : []).slice(0, 60)) if (objet(v)) poser(texte(v.name, 60), texte(v.gateway, 45), false);
    for (const n of Array.isArray(carte.nodes) ? carte.nodes : []) if (objet(n) && n.kind === "device") { const nom = texte(n.vlan, 60); if (nom && zones.size < 60) poser(nom, "", nom.startsWith("VPN")); }
  }
  return { zones, parNom };
}

export function decouvrir(s: Sources, vues: Vues): Decouverte {
  const carte = objet(s.carte) && Array.isArray(s.carte.nodes) && !texte(s.carte.error) ? s.carte : undefined;
  const { zones, parNom } = zonesDecouvertes(carte, s.reseau, vues);
  const elements: Decouvert[] = [], parId = new Map<string, Decouvert>();
  const poser = (e: Decouvert): Decouvert => { const la = parId.get(e.id); if (la) return la; parId.set(e.id, e); elements.push(e); return e; };
  const lu = (id: string | undefined): string => (id ? (s.etat(id)?.state ?? "") : "");
  const chiffre = (id: string | undefined): number | undefined => { const t = lu(id); return MUET.has(t.toLowerCase()) ? undefined : nombre(Number(t)); };

  // Les appareils du réseau.
  const parMac = new Map<string, Decouvert>();
  for (const n of ((carte?.nodes as unknown[]) ?? []).slice(0, 1000)) {
    if (!objet(n) || n.kind !== "device") continue;
    const m = mac(n.mac), ip = texte(n.ip, 45), noeud = texte(n.id, 80), vpn = objet(n.vpn) ? n.vpn : undefined;
    const nom = texte(n.name, 60) || ip;
    if (!nom) continue;
    const vpnNom = vpn ? texte(vpn.name, 60) : "";
    const id = empreinteId("r", m ? `mac:${m}` : vpnNom ? `vpn:${vpnNom}` : `ip:${ip || noeud}`);
    const zone = (ip ? vlanDe({ nom: "", adresse: ip }, { vlans: s.reseau.vlans }) : undefined) ?? parNom.get(nomNu(texte(n.vlan, 60))) ?? vlanDe({ nom }, s.reseau);
    const reseauWifi = texte(n.net, 60), signal = nombre(n.signal), enLigne = vpn ? vpn.online === true : true;
    const e = poser({
      id, alias: [], nom, type: "appareil", source: "reseau", vivant: enLigne, etat: enLigne ? "on" : "off", noeuds: [], autos: [], ...(zone ? { zone } : {}),
      ...(ip ? { adresse: ip } : {}), ...(m ? { mac: m } : {}), ...(texte(n.vendor, 60) ? { fabricant: texte(n.vendor, 60) } : {}),
      ...(signal !== undefined || (reseauWifi && reseauWifi !== texte(n.vlan, 60)) ? { wifi: { ...(reseauWifi && reseauWifi !== texte(n.vlan, 60) ? { nom: reseauWifi } : {}), ...(signal !== undefined ? { signal } : {}) } } : {}),
      ...(vpn ? { vpn: { enLigne, ...(texte(vpn.endpoint, 80) ? { depuis: [texte(vpn.endpoint, 80), texte(vpn.org, 60)].filter(Boolean).join(" · ") } : {}), ...(nombre(vpn.handshake_s) !== undefined ? { contact: nombre(vpn.handshake_s)! } : {}), ...(nombre(vpn.rx) ? { recu: nombre(vpn.rx)! } : {}), ...(nombre(vpn.tx) ? { envoye: nombre(vpn.tx)! } : {}) } } : {}),
    });
    if (noeud) e.noeuds.push(noeud);
    if (m) parMac.set(m, e);
  }

  // Les machines de Proxmox et les conteneurs de Portainer, par leur appareil de Home Assistant.
  const reg = s.registres, parAppareil = new Map<string, EntiteHa[]>(), appareils = new Map((reg?.appareils ?? []).map((a) => [a.id, a]));
  for (const e of reg?.entites ?? []) { const l = parAppareil.get(e.appareil); if (l) l.push(e); else parAppareil.set(e.appareil, [e]); }
  const extras: Decouverte["extras"] = { stockages: [], echecs: [] };
  const boite = (l: EntiteHa[], regles: [string, RegExp][], cles?: Record<string, string>): Record<string, string> => {
    const b: Record<string, string> = {};
    for (const e of l) { const k = (cles && e.cle && Object.hasOwn(cles, e.cle) ? cles[e.cle] : undefined) ?? regles.find(([, r]) => r.test(e.id))?.[0]; if (k && !b[k]) b[k] = e.id; }
    return b;
  };
  const autos = (b: Record<string, string>): Decouvert["autos"] => ORDRE.filter((k) => b[k]).map((k) => ({ id: b[k], nom: LIBELLES[k] }));
  const compte = { proxmox: [0, 0], docker: [0, 0] };
  // Un conteneur est relié à son hôte, ou à sa pile, elle-même reliée à l'hôte.
  const hoteDocker = (via: string | undefined): string => {
    let x = via;
    for (let i = 0; x && i < 4; i++) { if (parAppareil.get(x)?.some((e) => e.plateforme === "portainer" && estTerminal(e))) return x; x = appareils.get(x)?.via; }
    return via ?? "";
  };
  const noeudsPve: string[] = [], invites: Decouvert[] = [];
  const conteneurs: { e: Decouvert; groupe: string }[] = [];
  for (const [appareil, toutes] of parAppareil) {
    const a = appareils.get(appareil), pve = toutes.filter((e) => PROXMOX.has(e.plateforme)), doc = toutes.filter((e) => e.plateforme === "portainer");
    if (!a) continue;
    const id = empreinteId("h", `ha:${appareil}`);
    if (pve.length) {
      const b = boite(pve, PVE, PVE_CLES), cle = (d: string): boolean => pve.some((e) => e.cle?.startsWith(d));
      let noeud: string[] | null = /^Node (.+)$/.exec(a.nomBrut), invite: string[] | null = /^(QEMU|LXC) (.+) \((\d+)\)$/.exec(a.nomBrut);
      if (!noeud && !invite && !cle("storage_")) { if (cle("node_")) noeud = ["", a.nomBrut]; else if (cle("vm_")) invite = ["", "QEMU", a.nomBrut]; else if (cle("container_")) invite = ["", "LXC", a.nomBrut]; }
      if (!noeud && !invite) {
        const pct = chiffre(b.disque), stock = nomStockage(a);
        if (stock && pct !== undefined) extras.stockages.push({ nom: stock, pct });
        continue;
      }
      const muet = [b.etat, b.cpu].filter(Boolean).every((x) => MUET.has(lu(x).toLowerCase()));
      compte.proxmox[0]++; if (!muet) compte.proxmox[1]++;
      const etat = lu(b.etat).toLowerCase(), marche = etat ? ["on", "running", "online"].includes(etat) : !muet, cpu = chiffre(b.cpu), memoire = chiffre(b.memoire);
      const e = poser({
        id, alias: [], source: "proxmox", type: noeud ? "hote" : "vm", nom: a.nom !== a.nomBrut ? a.nom : noeud ? noeud[1] : invite![2].toLowerCase(),
        vivant: !muet, etat: muet ? "inconnu" : marche ? "on" : "off", noeuds: [], autos: autos(b), ...(invite?.[1] === "LXC" ? { lxc: true as const } : {}),
        ...(marche && cpu !== undefined ? { cpu } : {}), ...(marche && memoire !== undefined ? { memoire } : {}),
      });
      const echecs = chiffre(b.echecs);
      if (noeud) { noeudsPve.push(e.id); if (echecs) extras.echecs.push({ id: e.id, n: echecs }); }
      else { invites.push(e); if (a.via && appareils.has(a.via)) e.hote = empreinteId("h", `ha:${a.via}`); }
    } else if (doc.length) {
      const compteur = doc.find(estTerminal);
      if (compteur) {
        const repond = !MUET.has(lu(compteur.id).toLowerCase());
        poser({ id, alias: [], source: "docker", type: "hote", nom: a.nom, vivant: repond, etat: repond ? "on" : "inconnu", noeuds: [], autos: [] });
        continue;
      }
      const b = boite(doc, DOCKER, DOCKER_CLES);
      if (!b.etat || !b.cpu) continue;
      const etat = lu(b.etat).toLowerCase(), muet = MUET.has(etat), cpu = chiffre(b.cpu), sante = lu(b.sante).toLowerCase();
      compte.docker[0]++; if (!muet) compte.docker[1]++;
      conteneurs.push({ groupe: hoteDocker(a.via), e: { id, alias: [], source: "docker", type: "ct", nom: a.nom, vivant: !muet, etat: muet ? "inconnu" : sante === "unhealthy" ? "alerte" : etat === "running" ? "on" : "off", noeuds: [], autos: autos(b), ...(etat === "running" && cpu !== undefined ? { cpu } : {}) } });
    }
  }
  // Un conteneur supprimé de Docker laisse ses entités derrière lui, muettes : il n'est pas posé tant que d'autres du
  // même hôte répondent (le modèle le garde seulement s'il a déjà été vu ou corrigé).
  const repond = new Set(conteneurs.filter((c) => c.e.vivant).map((c) => c.groupe));
  for (const c of conteneurs) if (c.e.vivant || !repond.has(c.groupe)) { const e = poser(c.e); if (c.groupe && parId.has(empreinteId("h", `ha:${c.groupe}`))) e.hote = empreinteId("h", `ha:${c.groupe}`); }
  const seulTerminal = elements.filter((e) => e.source === "docker" && e.type === "hote");
  for (const c of conteneurs) if (!c.e.hote && seulTerminal.length === 1) c.e.hote = seulTerminal[0].id;
  for (const e of invites) if ((!e.hote || !parId.has(e.hote)) && noeudsPve.length === 1) e.hote = noeudsPve[0];

  // Une machine vue par deux sources : le même nom, une seule fois de chaque côté.
  const seuls = (l: Decouvert[]): Map<string, Decouvert | null> => { const m = new Map<string, Decouvert | null>(); for (const e of l) { const k = nomNu(e.nom); m.set(k, m.has(k) ? null : e); } return m; };
  const machines = seuls(elements.filter((e) => e.source === "proxmox")), voisins = seuls(elements.filter((e) => e.source === "reseau")), terminaux = seuls(seulTerminal);
  for (const [k, m] of machines) for (const autre of [voisins.get(k), terminaux.get(k)]) if (m && autre) fondre(m, autre, elements);

  // Un appareil du réseau que Home Assistant connaît par sa MAC : ses entités ordinaires, six au plus.
  for (const a of reg?.appareils ?? []) for (const m of a.macs) {
    const e = parMac.get(m);
    if (!e || e.source !== "reseau") continue;
    for (const x of parAppareil.get(a.id) ?? []) if (!x.discrete && e.autos.length < 6 && !e.autos.some((y) => y.id === x.id)) e.autos.push({ id: x.id, nom: x.nom || "" });
  }
  // Une machine sans adresse connue : le motif de son nom.
  for (const e of elements) if (!e.zone && e.type !== "ct") { const z = vlanDe({ nom: e.nom, ...(e.adresse ? { adresse: e.adresse } : {}) }, s.reseau); if (z) e.zone = z; }
  const source = (c: number[], lue: boolean): EtatSource => (!lue ? "injoignable" : !c[0] ? "absente" : c[1] ? "ok" : "injoignable");
  const regLu = !!reg && s.etatsLus, erreur = objet(s.carte) ? texte(s.carte.error) : "";
  return { zones, elements, extras, ...(carte ? { carte } : {}), sources: { reseau: carte ? "ok" : /^no opnsense/.test(erreur) ? "absente" : "injoignable", proxmox: source(compte.proxmox, regLu), docker: source(compte.docker, regLu) } };
}

/** `b` est la même machine que `a` : `a` garde son identité et prend ce qui lui manque. */
function fondre(a: Decouvert, b: Decouvert, elements: Decouvert[]): void {
  a.alias.push(b.id, ...b.alias);
  a.noeuds.push(...b.noeuds);
  for (const k of ["zone", "adresse", "mac", "fabricant", "wifi", "vpn", "cpu", "memoire"] as const) if (a[k] === undefined && b[k] !== undefined) (a as unknown as Record<string, unknown>)[k] = b[k];
  // L'adresse vraie dit mieux le VLAN que le motif du nom.
  if (b.adresse && b.zone) a.zone = b.zone;
  for (const x of b.autos) if (!a.autos.some((y) => y.id === x.id)) a.autos.push(x);
  if (!a.vivant && b.vivant && a.etat === "inconnu") { a.vivant = true; a.etat = "on"; }
  for (const e of elements) if (e.hote === b.id && e !== a) e.hote = a.id;
  const i = elements.indexOf(b);
  if (i >= 0) elements.splice(i, 1);
}

/** Ce qui vient d'être vu, ajouté à ce qui l'était ; ce qui n'a plus été vu depuis `garde` et n'est pas corrigé s'oublie. */
export function noterVues(vues: Vues, d: Decouverte, c: Corrections, now: number, garde: number): Vues {
  const elements: Vues["elements"] = {}, zones: Vues["zones"] = {};
  const corrige = (id: string): boolean => Object.hasOwn(c.elements, id);
  const cites = new Set(Object.values(c.elements).map((e) => e.zone));
  for (const [id, e] of Object.entries(vues.elements).sort((a, b) => b[1].vu - a[1].vu).slice(0, 600)) if (now - e.vu < garde || corrige(id)) elements[id] = e;
  for (const [id, z] of Object.entries(vues.zones).slice(0, 80)) if (now - z.vu < garde || cites.has(id) || Object.hasOwn(c.zones, id)) zones[id] = z;
  for (const e of d.elements) if (e.vivant) elements[e.id] = { nom: e.nom, type: e.type, vu: now, ...(e.zone ? { zone: e.zone } : {}), ...(e.hote ? { hote: e.hote } : {}), ...(e.adresse ? { adresse: e.adresse } : {}), ...(e.mac ? { mac: e.mac } : {}) };
  for (const e of d.elements) for (const a of e.alias) delete elements[a];
  if (d.sources.reseau === "ok") for (const z of d.zones.values()) if (/^d_/.test(z.id)) zones[z.id] = { nom: z.nom, vu: now, ...(z.passerelle ? { passerelle: z.passerelle } : {}), ...(z.distant ? { distant: true } : {}) };
  return { elements, zones };
}

/** Vu il y a moins de ce délai : encore là (un appareil silencieux quelques minutes n'a pas disparu). */
export const SILENCE_MS = 30 * 60_000;
export const CHARGE_FORTE = 80;

export function construireModele(d0: Decouverte, c: Corrections, vues: Vues, s: Pick<Sources, "etat">, lisible: (id: string) => boolean, now: number): Modele {
  const elements = d0.elements.map((e) => ({ ...e, alias: [...e.alias], noeuds: [...e.noeuds], autos: [...e.autos] }));
  const zones = new Map([...d0.zones].map(([k, z]) => [k, { ...z }]));
  const connus = new Set(elements.flatMap((e) => [e.id, ...e.alias]));
  const vuA = new Map<string, number>();
  const corr = (e: { id: string; alias: string[] }): Corrections["elements"][string] => Object.assign({}, ...[...e.alias].reverse().map((a) => propre(c.elements, a) ?? {}), propre(c.elements, e.id) ?? {}) as Corrections["elements"][string];

  // Ce qui a été vu et ne l'est plus : grisé avec sa dernière vue ; source injoignable : on ne sait pas.
  const sourceDe = (id: string, type: TypeElement): EtatSource => (id.startsWith("r_") ? d0.sources.reseau : type === "ct" ? d0.sources.docker : d0.sources.proxmox);
  for (const [id, v] of Object.entries(vues.elements)) {
    if (connus.has(id)) continue;
    const src = sourceDe(id, v.type), recent = src === "ok" && now - v.vu < SILENCE_MS;
    vuA.set(id, v.vu);
    elements.push({ id, alias: [], nom: v.nom, type: v.type, vivant: recent, source: "reseau", etat: recent && id.startsWith("r_") ? "on" : src === "injoignable" ? "inconnu" : "absent", noeuds: [], autos: [],
      ...(v.zone ? { zone: v.zone } : {}), ...(v.hote ? { hote: v.hote } : {}), ...(v.adresse ? { adresse: v.adresse } : {}), ...(v.mac ? { mac: v.mac } : {}) });
  }
  const ajoutes = new Set<string>();
  for (const a of c.ajouts) if (!connus.has(a.id)) { ajoutes.add(a.id); elements.push({ id: a.id, alias: [], nom: "", type: a.type, vivant: true, source: "reseau", etat: "inconnu", noeuds: [], autos: [] }); }

  // « C'est la même machine que… » : la cible garde son nom, prend le reste.
  const fondus = new Map<string, Decouvert>();
  const la = (id: string): Decouvert | undefined => elements.find((e) => e.id === id || e.alias.includes(id)) ?? fondus.get(id);
  for (const e of [...elements]) {
    const vise = corr(e).meme;
    if (!vise || !elements.includes(e)) continue;
    let cible = la(vise);
    for (let i = 0; cible && i < 5; i++) { const suite = corr(cible).meme; if (!suite || !la(suite)) break; cible = la(suite); }
    if (cible && cible !== e && !(corr(cible).meme && la(corr(cible).meme!) === e)) {
      const avant = cible.alias.length;
      fondre(cible, e, elements);
      // Les corrections de l'élément fondu ne débordent pas sur la cible.
      for (const x of cible.alias.splice(avant)) fondus.set(x, cible);
    }
  }

  // Les VLAN ajoutés : celui qui porte le nom d'un VLAN découvert s'y confond.
  const renvoi = new Map<string, string>();
  for (const v of c.vlans) {
    const meme = [...zones.values()].find((z) => nomNu(z.nom) === nomNu(v.nom));
    if (meme) renvoi.set(v.id, meme.id); else zones.set(v.id, { id: v.id, nom: v.nom, ajoute: true });
  }
  const cites = new Set(Object.values(c.elements).map((e) => e.zone));
  for (const [id, z] of Object.entries(vues.zones)) if (!zones.has(id) && (d0.sources.reseau !== "ok" || cites.has(id))) zones.set(id, { id, nom: z.nom, ...(z.passerelle ? { passerelle: z.passerelle } : {}), ...(z.distant ? { distant: true as const } : {}) });
  for (const [id, z] of zones) { const k = propre(c.zones, id); if (k) z.nom = k.nom; }

  const parId = new Map<string, Decouvert>();
  for (const e of elements) for (const id of [e.id, ...e.alias]) parId.set(id, e);
  for (const [id, e] of fondus) parId.set(id, e);
  const rendus: ElementModele[] = [];
  const hoteDe = (e: Decouvert): string | undefined => { const k = corr(e), h = k.hote === null ? undefined : (k.hote ?? e.hote); const x = h ? parId.get(h) : undefined; return x && x !== e ? x.id : undefined; };
  const zoneDe = (e: Decouvert, n = 0): string | null => {
    const k = corr(e);
    if (k.retire) return null;
    const voulue = k.zone ? (renvoi.get(k.zone) ?? k.zone) : undefined;
    if (voulue && zones.has(voulue)) return voulue;
    const h = hoteDe(e);
    if ((k.type ?? e.type) === "ct" && h && n < 5) return zoneDe(parId.get(h)!, n + 1);
    return e.zone && zones.has(e.zone) ? e.zone : null;
  };
  for (const e of elements) {
    const k = corr(e), ajoute = ajoutes.has(e.id);
    // Retiré et plus vu : oublié ; un ajout retiré aussi.
    if (k.retire && (ajoute || e.etat === "absent")) continue;
    const nom = k.nom ?? e.nom, type = k.type ?? e.type, hote = hoteDe(e);
    if (!nom) continue;
    const choisies = Array.isArray(k.entites);
    const ids = choisies ? k.entites!.map((id) => ({ id, nom: "" })) : e.autos;
    const entites = ids.filter((x) => lisible(x.id)).map((x) => {
      const auto = e.autos.find((y) => y.id === x.id)?.nom, ami = texte(s.etat(x.id)?.attributes?.friendly_name, 80);
      return decrireEntite(x.id, auto || (ami ? nomEntite(ami, nom) : x.id));
    });
    // Un élément ajouté ne dit que ce que ses entités disent.
    let etat = e.etat, cpu = e.cpu;
    if (ajoute) {
      const dites = entites.map((x) => ({ x, st: s.etat(x.id)?.state ?? "" })).filter((y) => !MUET.has(y.st.toLowerCase()));
      const binaire = dites.find((y) => /^(binary_sensor|device_tracker|switch|input_boolean)\./.test(y.x.id));
      etat = binaire ? (["on", "home"].includes(binaire.st) ? "on" : "off") : dites.length ? "on" : "inconnu";
      const p = dites.find((y) => PVE[0][1].test(y.x.id) || DOCKER[0][1].test(y.x.id));
      if (p && nombre(Number(p.st)) !== undefined) cpu = Number(p.st);
    }
    // La charge d'une entité que le rôle ne lit pas n'est pas dite non plus.
    const mesure = e.autos.find((x) => x.nom === LIBELLES.cpu);
    if (mesure && !lisible(mesure.id)) cpu = undefined;
    const mem = e.autos.find((x) => x.nom === LIBELLES.memoire), memoire = mem && !lisible(mem.id) ? undefined : e.memoire;
    if (etat === "on" && type !== "ct" && cpu !== undefined && cpu >= CHARGE_FORTE) etat = "alerte";
    rendus.push({
      id: e.id, nom, type, zone: zoneDe(e), etat, entites, ...(hote ? { hote } : {}), ...(cpu !== undefined ? { cpu } : {}), ...(memoire !== undefined ? { memoire } : {}),
      ...(e.lxc ? { lxc: true as const } : {}), ...(ajoute ? { ajoute: true as const } : {}), ...(choisies ? { choisies: true as const } : {}), ...(vuA.has(e.id) ? { vu: vuA.get(e.id)! } : {}),
      ...(e.adresse ? { adresse: e.adresse } : {}), ...(e.mac ? { mac: e.mac } : {}), ...(e.fabricant ? { fabricant: e.fabricant } : {}), ...(e.wifi ? { wifi: e.wifi } : {}), ...(e.vpn ? { vpn: e.vpn } : {}), ...(e.noeuds.length ? { noeuds: e.noeuds } : {}), ...(e.nom && (e.nom !== nom || e.type !== type) ? { origine: { nom: e.nom, type: e.type } } : {}), ...(e.alias.length ? { alias: e.alias } : {}),
    });
  }
  rendus.sort((a, b) => TYPES_ELEMENT.indexOf(a.type) - TYPES_ELEMENT.indexOf(b.type) || a.nom.localeCompare(b.nom, "fr", { numeric: true }) || a.id.localeCompare(b.id));
  const rangees = [...zones.values()].sort((a, b) => Number(!!a.distant) - Number(!!b.distant) || Number(a.numero ?? 1e6) - Number(b.numero ?? 1e6) || a.nom.localeCompare(b.nom, "fr", { numeric: true }));

  // Le résumé et « À voir » : seulement ce qui est lu.
  const temperature = (e: ElementModele): number | undefined => {
    for (const x of e.entites) { const st = s.etat(x.id), v = Number(st?.state); if (st?.attributes?.device_class === "temperature" && st.state !== "" && Number.isFinite(v)) return Math.round(v); }
    return undefined;
  };
  const serveur = rendus.filter((e) => e.type === "hote" && e.cpu !== undefined).sort((a, b) => b.cpu! - a.cpu!)[0];
  const aVoir: AVoir[] = [];
  const pct = (v: number): string => `${Math.round(v)} %`;
  for (const e of rendus) {
    if (e.type === "ct" && e.etat === "alerte") aVoir.push({ id: e.id, titre: `${e.nom} est en mauvaise santé`, detail: "dit par Docker" });
    if (e.type !== "ct" && e.cpu !== undefined && e.cpu >= CHARGE_FORTE) { const t = temperature(e); aVoir.push({ id: e.id, titre: `${e.nom} travaille beaucoup`, detail: ["processeur", ...(t !== undefined ? [`${t}°`] : [])].join(" · "), valeur: pct(e.cpu) }); }
    if (e.memoire !== undefined && e.memoire >= 95) aVoir.push({ id: e.id, titre: `${e.nom} n'a presque plus de mémoire`, detail: "mémoire", valeur: pct(e.memoire) });
  }
  for (const x of d0.extras.stockages) if (x.pct >= 90) aVoir.push({ titre: `${x.nom} est presque plein`, detail: "stockage", valeur: pct(x.pct) });
  for (const x of d0.extras.echecs) { const e = rendus.find((y) => y.id === x.id); if (e) aVoir.push({ id: e.id, titre: `${x.n} tâche${x.n > 1 ? "s" : ""} en échec sur ${e.nom}`, detail: "Proxmox" }); }
  const refus = d0.carte && Array.isArray(d0.carte.blocked) ? d0.carte.blocked.reduce((n: number, b) => n + (objet(b) ? (nombre(b.count) ?? 0) : 0), 0) : undefined;
  const t = serveur ? temperature(serveur) : undefined;
  return {
    sources: d0.sources, zones: rangees, elements: rendus, aVoir,
    resume: { ...(serveur ? { serveur: { id: serveur.id, cpu: serveur.cpu!, ...(t !== undefined ? { temperature: t } : {}) } } : {}), ...(refus !== undefined ? { bloques: refus } : {}) },
  };
}
