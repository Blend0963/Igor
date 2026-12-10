/**
 * Les données de la montre telles que l'application Igor les envoie au site (lot G d'Igor Connect) :
 * les formes du contrat Kotlin `connect-contrat` (Contrat.kt, Wire.kt), vérifiées ici par zod.
 *
 *  - `{"v":1,"type":"jour"|"nuit"|"seance", …}` : un `v` autre que 1 ou un `type` faux sont refusés ;
 *  - les noms de champs sont ceux du contrat ; les clés inconnues sont ignorées (comme
 *    `ignoreUnknownKeys` côté Kotlin) ; un champ facultatif peut être absent ou `null` ;
 *  - les bornes du contrat : 2 000 points par jour, 50 000 points de flux, des colonnes de flux vides
 *    ou de la longueur de `t` ; un sport inconnu devient « autre » ;
 *  - en plus, des bornes de vraisemblance sur chaque mesure, et des identifiants sûrs : celui d'une
 *    séance et de son FIT passent dans une adresse (`/site/app/montre/seance/<id>`), dont la porte
 *    n'accepte que `[a-z0-9_-]` : ils sont en minuscules (`s-<numéro de série>-<time_created>`).
 *
 * Rien ici n'écrit ni ne journalise : une lecture rend l'objet, ou undefined.
 */
import { z } from "zod";

export const SPORTS = ["course", "trail", "marche", "randonnee", "velo", "vtt", "natation", "salle", "autre"] as const;
export type Sport = (typeof SPORTS)[number];
export const TYPES_PHASE = ["Profond", "Leger", "Paradoxal", "Eveil"] as const;
export type TypePhase = (typeof TYPES_PHASE)[number];

export const JOUR_MAX_POINTS = 2_000;
export const FLUX_MAX_POINTS = 50_000;
/** L'identifiant d'une séance ou d'un FIT : il passe dans une adresse. */
export const ID_SEANCE = /^[a-z0-9_-]{1,80}$/;
const ID_NUIT = /^[A-Za-z0-9_.:-]{1,80}$/;
export const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const ms = z.number().int().min(0).max(1e13);
const ent = (min: number, max: number) => z.number().int().min(min).max(max).nullish().transform((v) => v ?? null);
const reel = (min: number, max: number) => z.number().min(min).max(max).nullish().transform((v) => v ?? null);
/** Un pouls : la montre dit 255 (ou 0) quand elle n'a pas de mesure (retirée du poignet) ; hors de 25 à 240, aucun pouls. */
const pouls = z.number().int().nullish().transform((v) => (v != null && v >= 25 && v <= 240 ? v : null));
const col = <T extends z.ZodTypeAny>(t: T) => z.array(t.nullable()).max(FLUX_MAX_POINTS).nullish().transform((v) => v ?? []);
const dateValide = z.string().regex(DATE).refine((d) => !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toISOString().startsWith(d));

const pointJour = z.object({
  t: ms,
  bpm: pouls, stress: ent(-10, 100), energie: ent(0, 100), spo2: ent(0, 100),
  respiration: reel(0, 100), pas: ent(0, 1_000_000),
});

const jourSchema = z.object({
  v: z.literal(1), type: z.literal("jour"),
  date: dateValide,
  points: z.array(pointJour).max(JOUR_MAX_POINTS),
  repos: pouls, pas: ent(0, 1_000_000), calories: ent(0, 100_000),
});

const phase = z.object({ debut: ms, fin: ms, type: z.enum(TYPES_PHASE) }).refine((p) => p.fin >= p.debut);
const nuitSchema = z.object({
  v: z.literal(1), type: z.literal("nuit"),
  id: z.string().regex(ID_NUIT), debut: ms, fin: ms,
  phases: z.array(phase).max(2_000), score: ent(0, 100),
}).refine((n) => n.fin >= n.debut && n.fin - n.debut <= 24 * 3_600_000);

const fluxSchema = z.object({
  t: z.array(z.number().int().min(0).max(7 * 86_400)).max(FLUX_MAX_POINTS),
  lat: col(z.number().min(-90).max(90)),
  lon: col(z.number().min(-180).max(180)),
  alt: col(z.number().min(-1_000).max(10_000)),
  bpm: col(z.number().int()).transform((c) => c.map((v) => (v != null && v >= 25 && v <= 240 ? v : null))),
  cadence: col(z.number().int().min(0).max(400)),
  vitesse: col(z.number().min(0).max(200)),
  temp: col(z.number().min(-80).max(80)),
}).refine((f) => [f.lat, f.lon, f.alt, f.bpm, f.cadence, f.vitesse, f.temp].every((c) => c.length === 0 || c.length === f.t.length));

const tour = z.object({ debut: ms, dureeS: z.number().int().min(0).max(7 * 86_400), distanceM: reel(0, 10_000_000) });

const seanceSchema = z.object({
  v: z.literal(1), type: z.literal("seance"),
  id: z.string().regex(ID_SEANCE),
  sport: z.string().max(40).transform((s) => ((SPORTS as readonly string[]).includes(s) ? (s as Sport) : "autre")),
  debut: ms,
  dureeS: z.number().int().min(0).max(7 * 86_400),
  distanceM: reel(0, 10_000_000), dPlus: reel(0, 100_000), dMoins: reel(0, 100_000),
  calories: ent(0, 100_000), poulsMoy: pouls, poulsMax: pouls, cadenceMoy: ent(0, 400),
  tours: z.array(tour).max(1_000).nullish().transform((v) => v ?? []),
  flux: fluxSchema,
  fitId: z.string().regex(ID_SEANCE).nullish().transform((v) => v ?? null),
});

export type JourContrat = z.output<typeof jourSchema>;
export type PointJourContrat = JourContrat["points"][number];
export type NuitContrat = z.output<typeof nuitSchema>;
export type PhaseContrat = NuitContrat["phases"][number];
export type SeanceContrat = z.output<typeof seanceSchema>;
export type FluxContrat = SeanceContrat["flux"];
export type TourContrat = SeanceContrat["tours"][number];

const lire = <T>(schema: z.ZodType<T>, corps: unknown): T | undefined => {
  const r = schema.safeParse(corps);
  return r.success ? r.data : undefined;
};

export const lireJour = (corps: unknown): JourContrat | undefined => lire(jourSchema, corps);
export const lireNuit = (corps: unknown): NuitContrat | undefined => lire(nuitSchema, corps);
export const lireSeance = (corps: unknown): SeanceContrat | undefined => lire(seanceSchema, corps);

/** Les réglages de la montre gardés au site (seuils d'alerte, zones, objectifs). */
export interface ReglagesMontre {
  zonesMax?: number;
  seuilHaut: number;
  seuilBas: number;
  minutes: number;
  objectifPas?: number;
  objectifKmSemaine?: number;
  /** Montrer le tracé d'une sortie sur la tablette du mur en rentrant (site/montre-retour.ts) ; faux par défaut. */
  murRetour: boolean;
}
export const REGLAGES_DEFAUT: ReglagesMontre = { seuilHaut: 110, seuilBas: 40, minutes: 10, murRetour: false };

/** Un changement de réglages : chaque champ facultatif ; `null` retire un réglage facultatif. */
export const reglagesSchema = z.object({
  zonesMax: z.number().int().min(100).max(230).nullable().optional(),
  seuilHaut: z.number().int().min(60).max(220).optional(),
  seuilBas: z.number().int().min(25).max(80).optional(),
  minutes: z.number().int().min(1).max(120).optional(),
  objectifPas: z.number().int().min(500).max(100_000).nullable().optional(),
  objectifKmSemaine: z.number().min(1).max(1_000).nullable().optional(),
  murRetour: z.boolean().optional(),
}).strict();
export type ChangementReglages = z.output<typeof reglagesSchema>;
