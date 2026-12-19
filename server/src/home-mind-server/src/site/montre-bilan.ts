/**
 * Le matériel, les défis et le bilan de l'année (croquis 145 C, 19 décembre 2026). Calculs purs sur les séances
 * telles que la montre les a mesurées (distance, montée, durée) ; Igor n'en recalcule aucune.
 *
 * - Le matériel (20 au plus, réglage `materiel`) : une paire de chaussures, un vélo… avec son sport (catégorie de
 *   la séance), sa date de mise en service et, facultatif, un kilométrage maximal. Une séance porte le matériel
 *   choisi pour elle (table `materiel_seance` du carnet), sinon, par défaut, le plus récent matériel non retiré de
 *   sa catégorie mis en service avant elle.
 * - Les défis (6 au plus, réglage `defis`) : des km par an, pour une catégorie ou « tout ».
 */
import { z } from "zod";
import type Database from "better-sqlite3";
import { CATEGORIES, nettoyerNom, type Categorie } from "./montre-etiquettes.js";
import type { SeanceLue } from "./montre-carnet.js";
import { dateLocale } from "./montre-calculs.js";

export const MATERIEL_MAX = 20;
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
}).strict()).max(MATERIEL_MAX).refine((l) => new Set(l.map((m) => m.id)).size === l.length));
export const defisListeSchema = z.lazy(() => z.array(z.object({
  sport: z.union([z.enum(CATEGORIES), z.literal("tout")]),
  kmAn: z.number().min(1).max(100_000),
}).strict()).max(DEFIS_MAX));

export interface Materiel { id: string; nom: string; sport: Categorie; depuis: number; kmMax: number | null; retire: boolean; marque?: string | null; place?: Place }
export interface Defi { sport: Categorie | "tout"; kmAn: number }

const arrondi = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const kmDe = (s: SeanceLue) => (s.distanceM ?? 0) / 1000;

/** Le matériel d'une séance : le choix explicite, sinon le plus récent non retiré de sa catégorie, sinon null. */
export function materielDe(s: SeanceLue, materiel: readonly Materiel[], choix: ReadonlyMap<string, string>): string | null {
  const c = choix.get(s.id);
  if (c !== undefined) return materiel.some((m) => m.id === c) ? c : null;
  const pris = materiel.filter((m) => !m.retire && m.sport === s.categorie && m.depuis <= s.debut).sort((a, b) => b.depuis - a.depuis)[0];
  return pris?.id ?? null;
}

export function kmMateriel(materiel: readonly Materiel[], seances: readonly SeanceLue[], choix: ReadonlyMap<string, string>): Array<{ id: string; km: number; usurePct: number | null }> {
  const km = new Map<string, number>(materiel.map((m) => [m.id, 0]));
  for (const s of seances) {
    const m = materielDe(s, materiel, choix);
    if (m) km.set(m, (km.get(m) ?? 0) + kmDe(s));
  }
  return materiel.map((m) => {
    const k = km.get(m.id) ?? 0;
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
export function bilanAnnee(seances: readonly SeanceLue[], annee: number, tz: string, r: { materiel: readonly Materiel[]; defis: readonly Defi[] }, choix: ReadonlyMap<string, string>): Bilan {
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
    materiel: kmMateriel(r.materiel, seances, choix),
    defis: r.defis.map((d) => ({ sport: d.sport, kmAn: d.kmAn, fait: arrondi(dans.filter((s) => d.sport === "tout" || s.categorie === d.sport).reduce((a, s) => a + kmDe(s), 0)) })),
  };
}

/** Les choix de matériel par séance, dans le carnet de la personne. */
export class ChoixMateriel {
  constructor(private readonly db: Database.Database) {
    db.exec("CREATE TABLE IF NOT EXISTS materiel_seance (id TEXT PRIMARY KEY, materiel TEXT NOT NULL)");
  }
  tous(): Map<string, string> {
    return new Map((this.db.prepare("SELECT id, materiel FROM materiel_seance").all() as Array<{ id: string; materiel: string }>).map((r) => [r.id, r.materiel]));
  }
  poser(id: string, materiel: string | null): void {
    if (materiel === null) this.db.prepare("DELETE FROM materiel_seance WHERE id = ?").run(id);
    else this.db.prepare("INSERT OR REPLACE INTO materiel_seance (id, materiel) VALUES (?, ?)").run(id, materiel);
  }
}
