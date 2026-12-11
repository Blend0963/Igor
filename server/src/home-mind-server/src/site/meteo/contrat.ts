/**
 * La météo complète, telle qu'igor-geo la rend (`GET /geo/weather/complete`, contrat § 4.1 de la
 * conception « météo et widgets » du 11 décembre 2026 dans l'atelier), réduite champ par champ au
 * contrat `Meteo` : un nombre faux devient null, un élément de liste mal formé est oublié, les listes
 * sont coupées à leur borne, les textes nettoyés (`cleanText`). Seuls `ok`, `t` et `maintenant`
 * sont exigés ; sinon la réponse vaut « météo indisponible ».
 *
 *   Meteo = { lieu, t, departement, maintenant, pluie15 ≤ 8, heures ≤ 24, jours ≤ 10,
 *             air | null, pollens | null, vigilance | null, sources }
 *
 * Aussi la recherche de lieux (`GET /geo/weather/lieux`) : `{ok, lieux: [{nom, detail, lat, lon}] ≤ 8}`.
 */
import { z } from "zod";
import { cleanText } from "../device-messages.js";

export const COULEURS = ["verte", "jaune", "orange", "rouge"] as const;
export type Couleur = (typeof COULEURS)[number];
export const POLLENS = ["graminees", "bouleau", "aulne", "armoise", "olivier", "ambroisie"] as const;
export const DOMINANTS = ["pm25", "pm10", "o3", "no2"] as const;

export const PLUIE15_MAX = 8;
export const HEURES_MAX = 24;
export const JOURS_MAX = 10;
export const LIEU_NOM_MAX = 60;
export const RISQUE_NOM_MAX = 40;
export const RISQUES_MAX = 9;
export const SOURCES_MAX = 10;
export const LIEUX_TROUVES_MAX = 8;

const MS = z.number().int().min(0).max(1e13);
/** Un nombre borné, sinon null (absent compris). */
const n = (min: number, max: number) => z.number().finite().min(min).max(max).nullable().catch(null);
const nMs = MS.nullable().catch(null);
const booleen = z.boolean().nullable().catch(null);
const codeWmo = z.number().int().min(0).max(99).nullable().catch(null);
const temp = n(-90, 70);
const pc = n(0, 100);
const mm = n(0, 1000);
const texte = (max: number) => z.string().transform((v) => cleanText(v.slice(0, max * 4), max, false)).refine((v) => v.length > 0);
const couleur = z.enum(COULEURS);

const maintenantSchema = z.object({
  temp, ressentie: temp, code: codeWmo, jour: booleen, humidite: pc, ventKmh: n(0, 500), rafalesKmh: n(0, 500),
  ventDir: n(0, 360), pression: n(800, 1200), uv: n(0, 30), visibiliteM: n(0, 1_000_000),
});
const pluie15Schema = z.object({ t: MS, mm });
const heureSchema = z.object({ t: MS, temp, code: codeWmo, jour: booleen, pluieProba: pc, pluieMm: mm });
const jourSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), min: temp, max: temp, code: codeWmo, pluieProba: pc, pluieMm: mm,
  uvMax: n(0, 30), rafalesMax: n(0, 500), lever: nMs, coucher: nMs,
});
const airSchema = z.object({
  indice: z.number().int().min(1).max(6), aqi: n(0, 1000), pm25: n(0, 5000), pm10: n(0, 5000), o3: n(0, 5000), no2: n(0, 5000),
  dominant: z.enum(DOMINANTS).nullable().catch(null),
});
const pollenSchema = z.object({ nom: z.enum(POLLENS), niveau: z.number().int().min(0).max(4), grains: n(0, 1e6) });
const risqueSchema = z.object({ nom: texte(RISQUE_NOM_MAX), couleur });
const vigilanceSchema = z.object({
  couleur,
  risques: z.unknown().transform((v) => liste(v, risqueSchema, RISQUES_MAX)),
  fin: nMs,
  source: z.literal("meteofrance"),
});

export type Maintenant = z.output<typeof maintenantSchema>;
export type Pluie15 = z.output<typeof pluie15Schema>;
export type HeureMeteo = z.output<typeof heureSchema>;
export type JourMeteo = z.output<typeof jourSchema>;
export type Air = z.output<typeof airSchema>;
export type Pollen = z.output<typeof pollenSchema>;
export interface Vigilance { couleur: Couleur; risques: Array<{ nom: string; couleur: Couleur }>; fin: number | null; source: "meteofrance" | "ha" }

export interface Meteo {
  lieu: string;
  t: number;
  departement: string | null;
  maintenant: Maintenant;
  pluie15: Pluie15[];
  heures: HeureMeteo[];
  jours: JourMeteo[];
  air: Air | null;
  pollens: Pollen[] | null;
  vigilance: Vigilance | null;
  sources: string[];
}

/** Les éléments d'une liste qui ont leur forme, les autres oubliés ; au plus `max`. */
export function liste<T>(v: unknown, schema: z.ZodType<T>, max: number): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const x of v.slice(0, 500)) {
    const r = schema.safeParse(x);
    if (r.success) out.push(r.data);
    if (out.length >= max) break;
  }
  return out;
}

const DEPARTEMENT = /^(\d{2,3}|2A|2B)$/;
const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** La réponse d'igor-geo réduite au contrat ; null si elle n'a pas `ok`, `t` et `maintenant`. */
export function lireMeteo(status: number, body: unknown): Meteo | null {
  if (status !== 200 || !objet(body) || body.ok !== true) return null;
  const t = MS.safeParse(body.t);
  if (!t.success || !objet(body.maintenant)) return null;
  const maintenant = maintenantSchema.parse(body.maintenant);
  const air = airSchema.safeParse(body.air);
  const vigilance = vigilanceSchema.safeParse(body.vigilance);
  const lieu = (typeof body.lieu === "string" ? cleanText(body.lieu.slice(0, 400), LIEU_NOM_MAX, false) : "") || "Ici";
  return {
    lieu,
    t: t.data,
    departement: typeof body.departement === "string" && DEPARTEMENT.test(body.departement) ? body.departement : null,
    maintenant,
    pluie15: liste(body.pluie15, pluie15Schema, PLUIE15_MAX),
    heures: liste(body.heures, heureSchema, HEURES_MAX),
    jours: liste(body.jours, jourSchema, JOURS_MAX),
    air: air.success ? air.data : null,
    pollens: Array.isArray(body.pollens) ? liste(body.pollens, pollenSchema, POLLENS.length) : null,
    vigilance: vigilance.success ? vigilance.data : null,
    sources: liste(body.sources, texte(60), SOURCES_MAX),
  };
}

export interface LieuTrouve { nom: string; detail: string; lat: number; lon: number }
const centieme = (x: number) => Math.round(x * 100) / 100;
const lieuTrouveSchema = z.object({
  nom: texte(LIEU_NOM_MAX),
  detail: z.string().transform((v) => cleanText(v.slice(0, 400), 80, false)).catch(""),
  lat: z.number().finite().min(-90).max(90).transform(centieme),
  lon: z.number().finite().min(-180).max(180).transform(centieme),
});

/** Les lieux trouvés par igor-geo ; null si la réponse n'est pas lisible. */
export function lireLieuxTrouves(status: number, body: unknown): LieuTrouve[] | null {
  if (status !== 200 || !objet(body) || body.ok !== true || !Array.isArray(body.lieux)) return null;
  return liste(body.lieux, lieuTrouveSchema, LIEUX_TROUVES_MAX);
}
