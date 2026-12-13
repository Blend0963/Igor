/**
 * Le réseau de la maison par VLAN, pour le schéma et la mosaïque du mur autonome.
 *
 * `reseau.json` vit dans le dossier de données du cœur (jamais dans le dépôt public) :
 *   { "vlans": [{ "id", "nom", "reseau": "<CIDR v4>" }], "machines": [{ "motif": "<glob sur le nom>", "vlan": "<id>" }] }
 *
 * Pur et tolérant : un fichier absent ou illisible donne `{ vlans: [] }` (tout est alors « Non classé », rien ne
 * casse à l'écran) ; un VLAN au CIDR ou à l'identifiant invalide est ignoré, pas le fichier entier.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

export interface Reseau {
  vlans: { id: string; nom: string; reseau: string }[];
  machines?: { motif: string; vlan: string }[];
}

export const FICHIER_RESEAU = "reseau.json";
/** L'identifiant du groupe des machines qu'aucun VLAN ne réclame (réservé : un VLAN ne peut pas le porter). */
export const NON_CLASSE = "non_classe";
export const CACHE_RESEAU_MS = 60_000;
const MAX_VLANS = 40;
const MAX_MOTIFS = 200;

const ID_VLAN = /^[A-Za-z0-9_.-]{1,40}$/;
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const texte = (x: unknown, max: number): string => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Une adresse IPv4 en entier non signé de 32 bits, ou undefined. */
function ipv4(s: string): number | undefined {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s.trim());
  if (!m) return undefined;
  const o = m.slice(1).map(Number);
  if (o.some((x) => x > 255)) return undefined;
  return ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
}

interface Plage {
  base: number;
  masque: number;
  longueur: number;
}

/** Un CIDR v4 (« a.b.c.d/n », n de 0 à 32), ou undefined. Testé en entier sur 32 bits, sans bibliothèque. */
function cidr(s: string): Plage | undefined {
  const m = /^([0-9.]+)\/(\d{1,2})$/.exec(s.trim());
  if (!m) return undefined;
  const ip = ipv4(m[1]);
  const n = Number(m[2]);
  if (ip === undefined || n > 32) return undefined;
  const masque = n === 0 ? 0 : (0xffffffff << (32 - n)) >>> 0;
  return { base: (ip & masque) >>> 0, masque, longueur: n };
}

/** Le fichier relu : tolérant (un texte JSON est essayé), jamais une exception. */
export function lireReseau(brut: unknown): Reseau {
  let b = brut;
  if (typeof b === "string") {
    try { b = JSON.parse(b); } catch { return { vlans: [] }; }
  }
  if (!objet(b) || !Array.isArray(b.vlans)) return { vlans: [] };
  const vlans: Reseau["vlans"] = [];
  const vus = new Set<string>();
  for (const v of b.vlans.slice(0, MAX_VLANS)) {
    if (!objet(v) || typeof v.id !== "string" || !ID_VLAN.test(v.id) || v.id === NON_CLASSE || vus.has(v.id)) continue;
    const reseau = typeof v.reseau === "string" ? v.reseau.trim() : "";
    const nom = texte(v.nom, 60);
    if (!nom || !cidr(reseau)) continue;
    vus.add(v.id);
    vlans.push({ id: v.id, nom, reseau });
  }
  const machines: NonNullable<Reseau["machines"]> = [];
  if (Array.isArray(b.machines)) {
    for (const m of b.machines.slice(0, MAX_MOTIFS)) {
      if (!objet(m) || typeof m.vlan !== "string" || !vus.has(m.vlan)) continue;
      const motif = texte(m.motif, 80);
      if (motif) machines.push({ motif, vlan: m.vlan });
    }
  }
  return { vlans, ...(machines.length ? { machines } : {}) };
}

const MAX_ETOILES = 4;

/**
 * Un motif « * ? » (sans autre syntaxe) comme expression, casse ignorée. Les `*` consécutifs sont fusionnés ;
 * un motif à plus de 4 `*` est refusé (undefined : il est ignoré), pour éviter le retour arrière exponentiel.
 */
function glob(motif: string): RegExp | undefined {
  const m = motif.replace(/\*+/g, "*");
  if ((m.match(/\*/g) ?? []).length > MAX_ETOILES) return undefined;
  const re = m.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${re}$`, "i");
}

/**
 * Le VLAN d'une machine : d'abord par son adresse (le réseau le plus précis), puis par un motif de son nom ;
 * sinon undefined (la machine va dans la colonne « Non classé »).
 */
export function vlanDe(m: { nom: string; adresse?: string }, r: Reseau): string | undefined {
  const ip = m.adresse ? ipv4(m.adresse) : undefined;
  if (ip !== undefined) {
    let meilleur: { id: string; longueur: number } | undefined;
    for (const v of r.vlans) {
      const p = cidr(v.reseau);
      if (p && ((ip & p.masque) >>> 0) === p.base && (!meilleur || p.longueur > meilleur.longueur)) meilleur = { id: v.id, longueur: p.longueur };
    }
    if (meilleur) return meilleur.id;
  }
  for (const x of r.machines ?? []) {
    if (r.vlans.some((v) => v.id === x.vlan) && glob(x.motif)?.test(m.nom)) return x.vlan;
  }
  return undefined;
}

const cache = new Map<string, { a: number; reseau: Reseau }>();

/** Lit `<dataDir>/reseau.json` ; relu au plus toutes les 60 s. Un fichier absent ou illisible donne un réseau vide. */
export function chargerReseau(dataDir: string, now: () => number = Date.now): Reseau {
  const t = now();
  const c = cache.get(dataDir);
  if (c && t - c.a < CACHE_RESEAU_MS && t >= c.a) return c.reseau;
  let reseau: Reseau;
  try {
    reseau = lireReseau(readFileSync(path.join(dataDir, FICHIER_RESEAU), "utf8"));
  } catch {
    reseau = { vlans: [] };
  }
  cache.set(dataDir, { a: t, reseau });
  return reseau;
}
