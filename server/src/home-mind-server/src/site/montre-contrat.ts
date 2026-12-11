/**
 * Les données de la montre telles que l'application Igor les envoie au site (lot G d'Igor Connect) :
 * les formes du contrat Kotlin `connect-contrat` (Contrat.kt, Wire.kt), vérifiées ici par zod.
 *
 *  - `{"v":1,"type":"jour"|"nuit"|"seance", …}` : un `v` autre que 1 ou un `type` faux sont refusés ;
 *  - les noms de champs sont ceux du contrat ; les clés inconnues sont ignorées (comme
 *    `ignoreUnknownKeys` côté Kotlin) ; un champ facultatif peut être absent ou `null` ;
 *  - les bornes du contrat : 2 000 points par jour, 50 000 points de flux, des colonnes de flux vides
 *    ou de la longueur de `t` ; un sport inconnu devient « autre » ;
 *  - le type d'activité (`activite`, une clé du catalogue `activites.json`), les codes FIT bruts
 *    (`sportFit`, `sousSportFit`) et le nom du profil de la montre (`nomProfil`) sont facultatifs :
 *    une valeur mal formée devient null, jamais un refus ; une clé que ce site ne connaît pas encore
 *    est gardée (elle s'affiche comme « Activité ») ;
 *  - un jour peut porter les activités détectées seules par la montre (`detections`, 100 au plus,
 *    une mauvaise est oubliée) ;
 *  - la montre complète (0.79.0) : les cumuls, la température, le solaire, la batterie, la forme et la VFC
 *    d'un Jour, la puissance d'un Flux, le Training Effect, la puissance, les longueurs, le solaire et les
 *    étapes d'une Seance, et l'état de la montre (`lireEtat`). Tous facultatifs (un envoi d'avant reste
 *    valable) ; une valeur hors bornes devient null et un point faux est oublié, sans refuser l'ensemble ;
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
/** Une clé de type d'activité (catalogue `activites.json`) : minuscules, chiffres et « _ », 40 au plus, comme le contrat Kotlin. */
export const CLE_ACTIVITE = /^[a-z0-9_]{1,40}$/;
const INVISIBLES = /[\p{Cc}\p{Cf}\u2028\u2029]/gu;
/** Le nom du profil de la montre, borné comme le contrat Kotlin (`Wire.nomProfil`) : une ligne, sans invisible, 40 caractères au plus. */
export function nettoyerNomProfil(nom: string | null | undefined): string | null {
  if (typeof nom !== "string") return null;
  const n = nom.replace(/[\r\n\t]/g, " ").replace(INVISIBLES, "").replace(/\s+/g, " ").trim();
  return [...n].slice(0, 40).join("").trim() || null;
}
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

/** Une activité détectée seule par la montre (Move IQ) : 10 min à 24 h ; une mal formée est oubliée. */
export const DETECTIONS_MAX = 100;
const detection = z.object({ debut: ms, dureeS: z.number().int().min(1).max(86_400), type: z.string().regex(CLE_ACTIVITE) });
const detections = z.array(z.unknown()).max(1_000).nullish().transform((l) =>
  (l ?? []).flatMap((d) => { const r = detection.safeParse(d); return r.success ? [r.data] : []; }).slice(0, DETECTIONS_MAX));
/** Un champ facultatif lu sans jamais refuser l'ensemble : mal formé, il devient null. */
const facultatif = <T>(t: z.ZodType<T>) => z.unknown().optional().transform((v): T | null => { const r = t.safeParse(v); return r.success ? r.data : null; });

/** Une liste lue sans jamais refuser l'ensemble : un élément mal formé est oublié, `max` gardés au plus. */
const liste = <T>(t: z.ZodType<T>, max: number) => z.array(z.unknown()).max(max * 4).nullish().transform((l) =>
  (l ?? []).flatMap((x) => { const r = t.safeParse(x); return r.success ? [r.data] : []; }).slice(0, max));
/** Un nombre facultatif borné : hors bornes ou mal formé, null. */
const fEnt = (min: number, max: number) => facultatif(z.number().int().min(min).max(max));
const fReel = (min: number, max: number) => facultatif(z.number().min(min).max(max));

/** Les plafonds du contrat Kotlin (`Jour.MAX_SOLAIRE`, `Jour.MAX_BATTERIE`, `Seance.MAX_ETAPES`). */
export const SOLAIRE_MAX = 2_000;
export const BATTERIE_MAX = 500;
export const ETAPES_MAX = 20;
export const STATUTS_VFC = ["equilibre", "desequilibre", "bas", "faible", "aucun"] as const;

const pointSolaire = z.object({ t: ms, intensite: z.number().min(0).max(100), gainS: fEnt(0, 86_400) });
const pointBatterie = z.object({ t: ms, pourcent: z.number().int().min(0).max(100) });
const formeSchema = z.object({
  vo2max: fReel(10, 100), vo2maxVelo: fReel(10, 100), ageForme: fEnt(5, 120),
  chargeAigue: fEnt(0, 10_000), chargeChronique: fEnt(0, 10_000), recuperationH: fEnt(0, 240),
});
const vfcSchema = z.object({
  moyenneNuitMs: fEnt(1, 500), max5MinMs: fEnt(1, 500), baseBasseMs: fEnt(1, 500), baseHauteMs: fEnt(1, 500),
  statut: facultatif(z.enum(STATUTS_VFC)),
});

const jourSchema = z.object({
  v: z.literal(1), type: z.literal("jour"),
  date: dateValide,
  points: z.array(pointJour).max(JOUR_MAX_POINTS),
  repos: pouls, pas: ent(0, 1_000_000), calories: ent(0, 100_000),
  detections,
  distanceM: fReel(0, 1_000_000), montee: fReel(0, 20_000), descente: fReel(0, 20_000),
  minutesModerees: fEnt(0, 1_440), minutesSoutenues: fEnt(0, 1_440),
  tempMin: fReel(-60, 80), tempMax: fReel(-60, 80),
  solaire: liste(pointSolaire, SOLAIRE_MAX),
  batterie: liste(pointBatterie, BATTERIE_MAX),
  forme: facultatif(formeSchema),
  vfc: facultatif(vfcSchema),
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
  puissance: col(z.number().int().min(0).max(3_000)),
}).refine((f) => [f.lat, f.lon, f.alt, f.bpm, f.cadence, f.vitesse, f.temp, f.puissance].every((c) => c.length === 0 || c.length === f.t.length));

/** Une étape d'un multisport : un sport inconnu devient « autre » ; le reste, facultatif, devient null s'il est mal formé. */
const etape = z.object({
  sport: z.string().max(40).transform((s) => ((SPORTS as readonly string[]).includes(s) ? (s as Sport) : "autre")),
  debut: ms,
  dureeS: z.number().int().min(0).max(7 * 86_400),
  activite: facultatif(z.string().regex(CLE_ACTIVITE)),
  sportFit: fEnt(0, 255), sousSportFit: fEnt(0, 255),
  distanceM: fReel(0, 10_000_000),
  poulsMoy: z.unknown().optional().transform((v) => (typeof v === "number" && Number.isInteger(v) && v >= 25 && v <= 240 ? v : null)),
});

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
  activite: facultatif(z.string().regex(CLE_ACTIVITE)),
  sportFit: facultatif(z.number().int().min(0).max(255)),
  sousSportFit: facultatif(z.number().int().min(0).max(255)),
  nomProfil: facultatif(z.string().max(400)).transform((v) => nettoyerNomProfil(v)),
  teAerobie: fReel(0, 5), teAnaerobie: fReel(0, 5), vo2max: fReel(10, 100), recuperationH: fEnt(0, 240),
  puissanceMoy: fEnt(0, 3_000), puissanceMax: fEnt(0, 3_000), longueurs: fEnt(0, 10_000),
  solaireIntensite: fReel(0, 100), gainBatterieS: fEnt(0, 7 * 86_400),
  etapes: liste(etape, ETAPES_MAX),
});

/** Un texte court de la montre (nom, micrologiciel) : une ligne, sans invisible, `max` caractères au plus ; vide : null. */
function texteCourt(v: string | null | undefined, max: number): string | null {
  if (typeof v !== "string") return null;
  const n = v.replace(/[\r\n\t]/g, " ").replace(INVISIBLES, "").replace(/\s+/g, " ").trim();
  return [...n].slice(0, max).join("").trim() || null;
}

/**
 * L'état de la montre (`Etat` du contrat, sans `connectee` ni `direct`, qui ne servent qu'au téléphone) :
 * `v` et `type` facultatifs mais vérifiés s'ils sont là ; les autres clés ignorées ; une batterie hors de
 * 0 à 100 ou un type faux refusent l'envoi ; nom (40) et micrologiciel (20) nettoyés et coupés.
 */
const etatSchema = z.object({
  v: z.literal(1).optional(), type: z.literal("etat").optional(),
  batterie: z.number().int().min(0).max(100).nullish().transform((v) => v ?? null),
  enCharge: z.boolean().nullish().transform((v) => v ?? null),
  derniereSynchro: ms.nullish().transform((v) => v ?? null),
  micrologiciel: z.string().max(200).nullish().transform((v) => texteCourt(v, 20)),
  nom: z.string().max(400).nullish().transform((v) => texteCourt(v, 40)),
}).transform(({ v: _v, type: _t, ...e }) => e);

export type JourContrat = z.output<typeof jourSchema>;
export type PointJourContrat = JourContrat["points"][number];
export type NuitContrat = z.output<typeof nuitSchema>;
export type PhaseContrat = NuitContrat["phases"][number];
export type SeanceContrat = z.output<typeof seanceSchema>;
export type FluxContrat = SeanceContrat["flux"];
export type TourContrat = SeanceContrat["tours"][number];
export type DetectionContrat = JourContrat["detections"][number];
export type PointSolaireContrat = JourContrat["solaire"][number];
export type PointBatterieContrat = JourContrat["batterie"][number];
export type FormeContrat = z.output<typeof formeSchema>;
export type VfcContrat = z.output<typeof vfcSchema>;
export type EtapeContrat = SeanceContrat["etapes"][number];
export type EtatContrat = z.output<typeof etatSchema>;

const lire = <T>(schema: z.ZodType<T>, corps: unknown): T | undefined => {
  const r = schema.safeParse(corps);
  return r.success ? r.data : undefined;
};

export const lireJour = (corps: unknown): JourContrat | undefined => lire(jourSchema, corps);
export const lireNuit = (corps: unknown): NuitContrat | undefined => lire(nuitSchema, corps);
export const lireSeance = (corps: unknown): SeanceContrat | undefined => lire(seanceSchema, corps);
export const lireEtat = (corps: unknown): EtatContrat | undefined => lire(etatSchema, corps);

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
