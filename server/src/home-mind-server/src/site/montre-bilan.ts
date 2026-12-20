/**
 * Le matériel, les défis et le bilan de l'année (croquis 145 C, 19 décembre 2026). Calculs purs sur les séances
 * telles que la montre les a mesurées (distance, montée, durée) ; Igor n'en recalcule aucune.
 *
 * - Le matériel (20 au plus, réglage `materiel`) : une paire de chaussures, un vélo… avec son sport (catégorie de
 *   la séance), sa date de mise en service et, facultatif, un kilométrage maximal. Une séance porte le matériel
 *   choisi pour elle (table `materiel_seance` du carnet), sinon, par défaut, le plus récent matériel non retiré de
 *   sa catégorie mis en service avant elle.
 * - Les défis (6 au plus, réglage `defis`) : des km par an, pour une catégorie ou « tout ».
 * - Le casier, partie 2 (conception `architecture/2026-12-20-sport-dans-igor-sport.md`, demandes du 20 décembre) :
 *   un objet peut être « déjà utilisé » (`departKm`, `departSeances`, `departHeures`, ajoutés à ce qu'Igor compte) ;
 *   les sets (10 au plus, réglage `sets`, 20 objets chacun, au plus un `parDefaut` compté par sport). Une séance porte
 *   (`equipementDe`), dans cet ordre : les objets cochés pour elle, le set choisi pour elle, l'ancien choix d'un seul
 *   objet, le set prévu pour ce jour et ce sport (« Je prends ce set » dans Sorties : la première séance de ce sport
 *   ce jour-là), le set par défaut du sport, sinon un objet par place (le plus récent non retiré du sport mis en
 *   service avant elle). Chaque objet porté reçoit les km, la durée et la séance.
 */
import { z } from "zod";
import type Database from "better-sqlite3";
import { CATEGORIES, nettoyerNom, type Categorie } from "./montre-etiquettes.js";
import type { SeanceLue } from "./montre-carnet.js";
import { dateLocale } from "./montre-calculs.js";

export const MATERIEL_MAX = 20;
export const SETS_MAX = 10;
export const SET_OBJETS_MAX = 20;
export const DEFIS_MAX = 6;
export const ID_MATERIEL = /^[a-z0-9_-]{1,40}$/;
/** Où l'objet se porte dans le casier d'Igor Sport (croquis 148). */
export const PLACES = ["tete", "haut", "bas", "pieds", "mains", "sac", "montre", "batons", "velo", "ski", "bateau", "autre"] as const;
export type Place = (typeof PLACES)[number];

// Schémas paresseux : montre-contrat.ts les reprend, et montre-etiquettes.ts (CATEGORIES) est dans un cycle
// d'imports avec lui ; rien n'est lu avant la première validation.
export const materielListeSchema = z.lazy(() => z.array(z.object({
  id: z.string().regex(ID_MATERIEL),
  nom: z.string().max(200).transform((v) => (nettoyerNom(v) ?? "").slice(0, 40)).refine((v) => v.length > 0),
  sport: z.enum(CATEGORIES),
  depuis: z.number().int().min(0).max(8_640_000_000_000),
  kmMax: z.number().min(1).max(1_000_000).nullable(),
  retire: z.boolean(),
  // Igor Sport (croquis 148), facultatifs : un matériel d'avant reste valable.
  marque: z.string().max(200).transform((v) => (nettoyerNom(v) ?? "").slice(0, 40) || null).nullable().optional(),
  place: z.enum(PLACES).optional(),
  // Matériel déjà utilisé (demande du 20 décembre), facultatifs.
  departKm: z.number().min(0).max(1_000_000).nullable().optional(),
  departSeances: z.number().int().min(0).max(100_000).nullable().optional(),
  departHeures: z.number().min(0).max(100_000).nullable().optional(),
}).strict()).max(MATERIEL_MAX).refine((l) => new Set(l.map((m) => m.id)).size === l.length));
export const setsListeSchema = z.lazy(() => z.array(z.object({
  id: z.string().regex(ID_MATERIEL),
  nom: z.string().max(200).transform((v) => (nettoyerNom(v) ?? "").slice(0, 40)).refine((v) => v.length > 0),
  sport: z.enum(CATEGORIES),
  objets: z.array(z.string().regex(ID_MATERIEL)).max(SET_OBJETS_MAX).transform((l) => [...new Set(l)]),
  parDefaut: z.boolean(),
}).strict()).max(SETS_MAX).refine((l) => new Set(l.map((x) => x.id)).size === l.length));
export const defisListeSchema = z.lazy(() => z.array(z.object({
  sport: z.union([z.enum(CATEGORIES), z.literal("tout")]),
  kmAn: z.number().min(1).max(100_000),
}).strict()).max(DEFIS_MAX));

export interface Materiel {
  id: string; nom: string; sport: Categorie; depuis: number; kmMax: number | null; retire: boolean; marque?: string | null; place?: Place;
  departKm?: number | null; departSeances?: number | null; departHeures?: number | null;
}
export interface SetMateriel { id: string; nom: string; sport: Categorie; objets: string[]; parDefaut: boolean }
/** Ce que le casier connaît : le matériel et les sets. */
export interface Casier { materiel: readonly Materiel[]; sets?: readonly SetMateriel[] }
/** L'équipement posé pour une séance : un set, ou des objets cochés un par un (qui passent avant le set). */
export interface Equipement { set: string | null; objets: string[] | null }
/** Les choix gardés dans le carnet : `un` (ancien choix d'un seul objet), `equipement`, `prevus` (« jour|sport » → set). */
export interface ChoixSeances {
  un: ReadonlyMap<string, string>;
  equipement: ReadonlyMap<string, Equipement>;
  prevus: ReadonlyMap<string, string>;
}
export type SourceEquipement = "objets" | "set" | "un" | "prevu" | "defaut" | "places";
export interface EquipementLu { objets: string[]; set: string | null; source: SourceEquipement }
export interface Defi { sport: Categorie | "tout"; kmAn: number }

const arrondi = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const kmDe = (s: SeanceLue) => (s.distanceM ?? 0) / 1000;

const versChoix = (c: ChoixSeances | ReadonlyMap<string, string>): ChoixSeances =>
  c instanceof Map ? { un: c as ReadonlyMap<string, string>, equipement: new Map(), prevus: new Map() } : (c as ChoixSeances);

/** Les séances qui reçoivent un set prévu : la première de ce sport, ce jour-là (heure de la maison). id → set. */
export function premiersDuJour(seances: readonly SeanceLue[], prevus: ReadonlyMap<string, string>, tz: string): Map<string, string> {
  const premier = new Map<string, SeanceLue>();
  if (prevus.size === 0) return new Map();
  for (const s of seances) {
    const cle = `${dateLocale(s.debut, tz)}|${s.categorie}`;
    if (!prevus.has(cle)) continue;
    const p = premier.get(cle);
    if (!p || s.debut < p.debut) premier.set(cle, s);
  }
  return new Map([...premier.entries()].map(([cle, s]) => [s.id, prevus.get(cle)!]));
}

/** L'équipement d'une séance (voir l'en-tête) ; `prevu` : le set prévu si c'est la première de son sport ce jour-là. */
export function equipementDe(s: SeanceLue, r: Casier, choixLu: ChoixSeances | ReadonlyMap<string, string>, prevu?: string): EquipementLu {
  const choix = versChoix(choixLu);
  const connus = new Map(r.materiel.map((m) => [m.id, m]));
  const sets = r.sets ?? [];
  const existants = (ids: readonly string[]) => ids.filter((id) => connus.has(id));
  const portables = (ids: readonly string[]) => ids.filter((id) => { const m = connus.get(id); return !!m && !m.retire && m.depuis <= s.debut; });
  const eq = choix.equipement.get(s.id);
  if (eq?.objets) return { objets: existants(eq.objets), set: eq.set, source: "objets" };
  const choisi = eq?.set ? sets.find((x) => x.id === eq.set) : undefined;
  if (choisi) return { objets: existants(choisi.objets), set: choisi.id, source: "set" };
  const un = choix.un.get(s.id);
  if (un !== undefined) return { objets: connus.has(un) ? [un] : [], set: null, source: "un" };
  const p = prevu ? sets.find((x) => x.id === prevu) : undefined;
  if (p) return { objets: portables(p.objets), set: p.id, source: "prevu" };
  const parDefaut = sets.find((x) => x.parDefaut && x.sport === s.categorie);
  if (parDefaut) return { objets: portables(parDefaut.objets), set: parDefaut.id, source: "defaut" };
  const parPlace = new Map<string, Materiel>();
  for (const m of r.materiel) {
    if (m.retire || m.sport !== s.categorie || m.depuis > s.debut) continue;
    const place = m.place ?? "autre";
    const d = parPlace.get(place);
    if (!d || m.depuis > d.depuis) parPlace.set(place, m);
  }
  return { objets: [...parPlace.values()].map((m) => m.id), set: null, source: "places" };
}

/** Ce que chaque objet a fait : départ (matériel déjà utilisé) + les séances où il était porté. km, secondes, séances. */
export function totauxMateriel(r: Casier, seances: readonly SeanceLue[], choixLu: ChoixSeances | ReadonlyMap<string, string>, tz: string): Map<string, { km: number; s: number; n: number }> {
  const choix = versChoix(choixLu);
  const tot = new Map(r.materiel.map((m) => [m.id, { km: m.departKm ?? 0, s: (m.departHeures ?? 0) * 3600, n: m.departSeances ?? 0 }]));
  const premiers = premiersDuJour(seances, choix.prevus, tz);
  for (const s of seances) {
    for (const id of equipementDe(s, r, choix, premiers.get(s.id)).objets) {
      const t = tot.get(id);
      if (t) { t.km += kmDe(s); t.s += s.dureeS; t.n++; }
    }
  }
  return tot;
}

export function kmMateriel(r: Casier, seances: readonly SeanceLue[], choix: ChoixSeances | ReadonlyMap<string, string>, tz: string): Array<{ id: string; km: number; usurePct: number | null }> {
  const tot = totauxMateriel(r, seances, choix, tz);
  return r.materiel.map((m) => {
    const k = tot.get(m.id)?.km ?? 0;
    return { id: m.id, km: arrondi(k), usurePct: m.kmMax ? arrondi((k / m.kmMax) * 100) : null };
  });
}

export interface Bilan {
  annee: number;
  parSport: Array<{ sport: Categorie; seances: number; km: number; montee: number; dureeS: number }>;
  total: { seances: number; km: number; montee: number; dureeS: number };
  records: { plusLongueKm: number; plusGrandeMontee: number };
  materiel: Array<{ id: string; km: number; usurePct: number | null }>;
  defis: Array<{ sport: Categorie | "tout"; kmAn: number; fait: number }>;
}

/** Le bilan d'une année (heure de la maison) ; le matériel compte, lui, toutes les séances données. */
export function bilanAnnee(seances: readonly SeanceLue[], annee: number, tz: string, r: { materiel: readonly Materiel[]; sets?: readonly SetMateriel[]; defis: readonly Defi[] }, choix: ChoixSeances | ReadonlyMap<string, string>): Bilan {
  const dans = seances.filter((s) => dateLocale(s.debut, tz).startsWith(`${annee}-`));
  const par = new Map<Categorie, Bilan["parSport"][number]>();
  const total = { seances: 0, km: 0, montee: 0, dureeS: 0 };
  let plusLongueKm = 0, plusGrandeMontee = 0;
  for (const s of dans) {
    const cat = s.categorie;
    const l = par.get(cat) ?? { sport: cat, seances: 0, km: 0, montee: 0, dureeS: 0 };
    const k = kmDe(s), m = s.dPlus ?? 0;
    for (const x of [l, total]) { x.seances++; x.km += k; x.montee += m; x.dureeS += s.dureeS; }
    par.set(cat, l);
    plusLongueKm = Math.max(plusLongueKm, k);
    plusGrandeMontee = Math.max(plusGrandeMontee, m);
  }
  const net = <T extends { km: number; montee: number }>(x: T): T => ({ ...x, km: arrondi(x.km), montee: Math.round(x.montee) });
  return {
    annee,
    parSport: [...par.values()].map(net).sort((a, b) => b.km - a.km),
    total: net(total),
    records: { plusLongueKm: arrondi(plusLongueKm), plusGrandeMontee: Math.round(plusGrandeMontee) },
    materiel: kmMateriel({ materiel: r.materiel, sets: r.sets ?? [] }, seances, choix, tz),
    defis: r.defis.map((d) => ({ sport: d.sport, kmAn: d.kmAn, fait: arrondi(dans.filter((s) => d.sport === "tout" || s.categorie === d.sport).reduce((a, s) => a + kmDe(s), 0)) })),
  };
}

/** Les choix de matériel par séance et les sets prévus, dans le carnet de la personne. */
export class ChoixMateriel {
  constructor(private readonly db: Database.Database) {
    db.exec(`CREATE TABLE IF NOT EXISTS materiel_seance (id TEXT PRIMARY KEY, materiel TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS equipement_seance (id TEXT PRIMARY KEY, set_id TEXT, objets TEXT);
      CREATE TABLE IF NOT EXISTS set_prevu (jour TEXT NOT NULL, sport TEXT NOT NULL, set_id TEXT NOT NULL, PRIMARY KEY (jour, sport));`);
  }
  tous(): ChoixSeances {
    const un = new Map((this.db.prepare("SELECT id, materiel FROM materiel_seance").all() as Array<{ id: string; materiel: string }>).map((r) => [r.id, r.materiel]));
    const equipement = new Map<string, Equipement>();
    for (const r of this.db.prepare("SELECT id, set_id, objets FROM equipement_seance").all() as Array<{ id: string; set_id: string | null; objets: string | null }>) {
      let objets: string[] | null = null;
      try {
        const l = r.objets === null ? null : (JSON.parse(r.objets) as unknown);
        if (Array.isArray(l)) objets = l.filter((x): x is string => typeof x === "string" && ID_MATERIEL.test(x)).slice(0, SET_OBJETS_MAX);
      } catch { /* une ligne illisible ne coche rien */ }
      equipement.set(r.id, { set: r.set_id, objets });
    }
    const prevus = new Map((this.db.prepare("SELECT jour, sport, set_id FROM set_prevu").all() as Array<{ jour: string; sport: string; set_id: string }>).map((r) => [`${r.jour}|${r.sport}`, r.set_id]));
    return { un, equipement, prevus };
  }
  /** L'ancien choix d'un seul objet (route d'avant, gardée). */
  poser(id: string, materiel: string | null): void {
    if (materiel === null) this.db.prepare("DELETE FROM materiel_seance WHERE id = ?").run(id);
    else this.db.prepare("INSERT OR REPLACE INTO materiel_seance (id, materiel) VALUES (?, ?)").run(id, materiel);
  }
  /** L'équipement d'une séance ; tout à null : retour au choix par défaut. Remplace l'ancien choix d'un seul objet. */
  poserEquipement(id: string, e: Equipement): void {
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM materiel_seance WHERE id = ?").run(id);
      if (e.set === null && e.objets === null) this.db.prepare("DELETE FROM equipement_seance WHERE id = ?").run(id);
      else this.db.prepare("INSERT OR REPLACE INTO equipement_seance (id, set_id, objets) VALUES (?, ?, ?)").run(id, e.set, e.objets === null ? null : JSON.stringify(e.objets));
    })();
  }
  /** « Je prends ce set » pour un jour et un sport ; null le retire. Les jours de plus de 60 jours sont oubliés. */
  poserPrevu(jour: string, sport: string, set: string | null, oublierAvant?: string): void {
    this.db.transaction(() => {
      if (oublierAvant) this.db.prepare("DELETE FROM set_prevu WHERE jour < ?").run(oublierAvant);
      if (set === null) this.db.prepare("DELETE FROM set_prevu WHERE jour = ? AND sport = ?").run(jour, sport);
      else this.db.prepare("INSERT OR REPLACE INTO set_prevu (jour, sport, set_id) VALUES (?, ?, ?)").run(jour, sport, set);
    })();
  }
}
