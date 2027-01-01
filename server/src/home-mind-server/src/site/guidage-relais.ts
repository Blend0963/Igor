/**
 * Le guidage du téléphone, montré par l'autoradio.
 *
 * Le téléphone est le seul qui calcule l'itinéraire. Il publie UNE trame (POST /site/app/guidage,
 * site/app-guidage.ts) : le virage, ce qui reste, la frise de ce qui vient, la phrase à dire. Le
 * site la vérifie, la borne et la pousse, comme événement `guidage`, dans le flux déjà ouvert des
 * autoradios (`phone: "telecommande"`). Il ne transforme rien et ne calcule rien.
 *
 *  - Qui publie : un appareil dont le rôle a `phone: "tout"` (le téléphone), et lui seul.
 *  - Qui reçoit : les autoradios dont le propriétaire (`owner`) est renseigné et égal à celui de
 *    l'émetteur, lui aussi renseigné. La trame dit où est la personne et où elle va : sans ce
 *    propriétaire commun, elle ne va à personne. Elle ne revient jamais à l'émetteur, et n'est
 *    donnée ni au navigateur, ni à Home Assistant, ni aux tours d'Igor.
 *  - Quand : le téléphone se laisse piloter (capacité « telecommande ») et dit qu'il est dans la
 *    voiture (déclencheur « voiture »). Sinon la trame est acceptée et donnée à personne
 *    (`recu: 0`) : le téléphone guide alors lui-même.
 *  - Une trame par seconde au plus par téléphone. Deux téléphones du même propriétaire : celui
 *    qui a publié en dernier depuis moins de 20 s garde la main, l'autre est refusé (`conflict`).
 *  - La dernière trame de chaque propriétaire est gardée EN MÉMOIRE, 20 s : donnée à l'ouverture
 *    du flux de son autoradio, puis oubliée (au-delà elle mentirait). Jamais sur disque.
 *
 * Le journal dit qui a été refusé et qui a pris la main : jamais une coordonnée, une destination,
 * une rue ni une phrase.
 */

import { z } from "zod";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { DeviceMessages, Outgoing } from "./device-messages.js";
import { texteNet, type Capacite, type Declencheur } from "./phone-actions.js";

/** Le corps le plus gros d'une trame, 8192 octets (la porte le refuse avant de le lire : 413). */
export const GUIDAGE_MAX_OCTETS = 8 * 1024;
/** Une trame par seconde au plus, par téléphone. */
export const GUIDAGE_CADENCE = 1_000;
/** L'âge au-delà duquel une trame ne vaut plus rien : ni à l'ouverture d'un flux, ni pour garder la main. */
export const GUIDAGE_FRAIS = 20_000;
/** Les points devant, au plus. */
export const GUIDAGE_POINTS = 24;
/** Les itinéraires offerts, au plus (`trajet_choisir` prend n de 0 à GUIDAGE_CHOIX - 1). */
export const GUIDAGE_CHOIX = 5;
/** Une jonction peut être un peu derrière (on est dedans) : jusqu'à 200 m. */
export const JONCTION_DERRIERE = 200;

const DEVICE_ID = /^[0-9a-f]{24}$/;

// Le schéma, champ par champ : celui de l'application (le même, lu aussi strictement des deux côtés).
// Toute clé inconnue, tout `null`, tout nombre hors bornes fait refuser la trame entière.

/**
 * Les pictogrammes : la liste fermée de l'application (`commun/guidage/Fleches.kt`, `Pictos`), sans `mdi:`.
 * D'abord la famille d'Igor (croquis 78), puis les quinze noms d'avant, toujours lus (« ferry » est des deux).
 */
export const PICTOS_IGOR = [
  "tout-droit", "leger-gauche", "leger-droite", "tourner-gauche", "tourner-droite", "fort-gauche", "fort-droite", "demi-tour",
  "sortie-gauche", "sortie-droite", "insertion-gauche", "insertion-droite", "fourche-gauche", "fourche-droite", "fin-de-voie",
  "depart", "arrivee", "arrivee-gauche", "arrivee-droite", "etape", "peage", "ferry", "rond-point",
] as const;
export const PICTOS = [
  ...PICTOS_IGOR.filter((p) => p !== "ferry"),
  "arrow-up", "arrow-left-top", "arrow-right-top", "arrow-top-left", "arrow-top-right", "arrow-left-bottom", "arrow-right-bottom",
  "arrow-u-left-top", "rotate-left", "call-split", "call-merge", "navigation-variant", "flag-checkered", "ferry", "bus-clock",
] as const;

/** Coupé à `max` caractères, sans laisser la moitié d'un caractère double. */
function coupe(value: string, max: number): string {
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}
/** Un texte nettoyé puis coupé à `max` caractères (jamais refusé pour sa longueur : les 8 Ko bornent). Vide : comme absent. */
const texte = (max: number) => z.string().transform((v) => coupe(texteNet(v), max));
/** Un texte qui doit dire quelque chose : vide une fois nettoyé, la trame est refusée. */
const dit = (max: number) => texte(max).refine((v) => v.length > 0);
const entier = (min: number, max: number) => z.number().int().min(min).max(max);
const nombre = (min: number, max: number) => z.number().finite().min(min).max(max);
const METRES = 10_000_000;
const metres = entier(0, METRES);
const heure = entier(0, 9_999_999_999_999);
const lat = nombre(-90, 90);
const lon = nombre(-180, 180);
const bouchons = entier(0, 1440);
const limite = entier(5, 150);
const picto = z.enum(PICTOS);
const lieu = { nom: dit(60), lat, lon };
/** Ce que tout point de la frise porte ; `m` négatif : un bouchon ou une météo commencés derrière. */
const point = { m: entier(-METRES, METRES), nom: dit(40) };

/** Les sortes d'alertes (croquis 247) ; les mêmes dans l'application (`TrameGuidageWire.ALERTES`). */
export const ALERTES = ["accident", "danger", "panne", "ferme", "voie", "travaux"] as const;
/** L'identifiant d'une alerte, fabriqué par igor-geo. */
export const ALERTE_ID = /^[a-z0-9]{1,24}$/;

const pointSchema = z.discriminatedUnion("t", [
  z.object({ t: z.literal("c"), ...point }).strict(),
  z.object({ t: z.literal("f"), ...point, prix: nombre(0, 10).optional(), lat: lat.optional(), lon: lon.optional() }).strict(),
  z.object({ t: z.literal("j"), ...point, long: metres.optional(), niveau: entier(1, 2).optional() }).strict(),
  // Croquis 147 : le prix de la gare (HERE), ou l'estimation du téléphone (estime).
  z.object({ t: z.literal("p"), ...point, prix: nombre(0, 1000).optional(), estime: z.boolean().optional() }).strict(),
  z.object({ t: z.literal("w"), ...point, long: metres.optional(), sorte: z.enum(["rain", "snow", "ice", "fog", "storm", "wind"]).optional(), conseil: texte(60).optional() }).strict(),
  z.object({ t: z.literal("e"), ...point }).strict(),
  // Croquis 247 : ce qui est signalé sur la route. `id` : celui que `trajet_contourner` renvoie ; `autreMin` : ce que
  // l'autre route coûte de plus que la route sans l'incident ; `a` : quand il a été signalé.
  z.object({
    t: z.literal("i"), ...point, id: z.string().regex(ALERTE_ID), sorte: z.enum(ALERTES), long: metres.optional(), detail: texte(60).optional(),
    retardMin: bouchons.optional(), autreMin: bouchons.optional(), a: heure.optional(),
  }).strict(),
  // Une aire de notre côté de l'autoroute, et ce qu'elle a (`cafe` : « h24 », ouvert jour et nuit).
  z.object({
    t: z.literal("a"), ...point, prix: nombre(0, 10).optional(), restos: entier(0, 50).optional(), cafe: z.enum(["place", "h24"]).optional(),
    toilettes: z.boolean().optional(), autoroute: z.boolean().optional(), lat, lon,
  }).strict(),
// La position d'une station : les deux coordonnées, ou aucune.
]).refine((p) => p.t !== "f" || (p.lat === undefined) === (p.lon === undefined));

/** Les points qu'un autoradio d'avant le croquis 247 ne sait pas lire : il refuserait la trame entière. */
const POINTS_247: ReadonlySet<string> = new Set(["i", "a"]);

const trameSchema = z.object({
  v: z.literal(1),
  seq: entier(0, Number.MAX_SAFE_INTEGER),
  a: heure,
  guide: z.boolean(),
  destination: z.object({ ...lieu, etapes: z.array(z.object(lieu).strict()).max(8).optional() }).strict().optional(),
  virage: z.object({
    picto, m: metres, texte: dit(160), puis: texte(80).optional(), puisM: metres.optional(),
    // Croquis 78 : le pictogramme du « puis … » ; rond-point : le rang de la sortie et son cap (0 en face, 90 à droite) ; étape : son numéro.
    puisPicto: picto.optional(), rang: entier(1, 12).optional(), angle: entier(-360, 360).optional(),
    rue: texte(60).optional(), direction: texte(80).optional(), numeros: z.array(dit(24)).max(4).optional(), sortie: texte(12).optional(),
    voies: texte(64).optional(), voiesM: metres.optional(), continuez: z.boolean().optional(),
  }).strict().optional(),
  reste: z.object({
    m: metres, s: entier(0, 864_000), arrivee: heure, bouchonsMin: bouchons.optional(),
    etape: z.object({ nom: dit(60), arrivee: heure }).strict().optional(),
  }).strict().optional(),
  route: z.object({ rue: texte(60).optional(), limite: limite.optional() }).strict().optional(),
  radar: z.object({ m: metres, quoi: dit(40), limite: limite.optional(), sansVitesse: z.boolean().optional() }).strict().optional(),
  jonction: z.object({
    modele: z.string().regex(/^[a-z0-9_]{1,32}$/), m: entier(-JONCTION_DERRIERE, METRES), cote: z.enum(["g", "d"]).optional(),
    voies: entier(1, 12).optional(), voiesSortie: entier(0, 12).optional(), branches: entier(0, 12).optional(), sortie: entier(0, 12).optional(),
    angle: entier(-360, 360).optional(), bras: z.array(entier(-360, 360)).max(12).optional(), ville: texte(40).optional(),
    suivant: z.object({ picto, texte: dit(160), m: metres }).strict().optional(),
    codeVoies: texte(64).optional(), sortieNumero: texte(12).optional(), numeros: z.array(dit(24)).max(4).optional(),
    vers: texte(80).optional(), route: z.array(dit(24)).max(2).optional(),
  }).strict().optional(),
  devant: z.array(pointSchema).max(GUIDAGE_POINTS).optional(),
  meteoArrivee: z.object({ temp: entier(-80, 60), texte: dit(40), condition: z.string().regex(/^[a-z0-9-]{1,24}$/).optional() }).strict().optional(),
  itineraires: z.object({
    a: heure,
    choix: z.array(z.object({
      min: entier(0, 14_400), km: nombre(0, 10_000), nom: dit(40), bouchonsMin: bouchons.optional(),
      peageEur: nombre(0, 1000).optional(), totalEur: nombre(0, 10_000).optional(), estime: z.boolean().optional(), zfe: z.boolean().optional(),
      meteo: texte(40).optional(), peage: z.boolean().optional(),
    }).strict()).min(1).max(GUIDAGE_CHOIX),
  }).strict().optional(),
  dire: z.object({ id: entier(0, Number.MAX_SAFE_INTEGER), sorte: z.enum(["virage", "alerte", "info"]), texte: dit(300), a: heure.optional() }).strict().optional(),
}).strict();

export type TrameGuidage = z.infer<typeof trameSchema>;

/**
 * Un texte facultatif vide une fois nettoyé vaut « absent » : sa clé est retirée. Les textes
 * obligatoires et ceux des listes ne sont jamais vides ici (le schéma les a refusés).
 */
function sansVides<T>(value: T): T {
  if (Array.isArray(value)) return value.map(sansVides) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== "").map(([k, v]) => [k, sansVides(v)])) as T;
  return value;
}

function octets(value: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(value) ?? "");
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/** Une trame vérifiée et nettoyée, ou undefined : mal formée, hors bornes, ou de plus de 8 Ko. */
export function lireTrame(body: unknown): TrameGuidage | undefined {
  if (!body || typeof body !== "object" || Array.isArray(body) || octets(body) > GUIDAGE_MAX_OCTETS) return undefined;
  const parsed = trameSchema.safeParse(body);
  if (!parsed.success) return undefined;
  const trame = sansVides(parsed.data);
  // Une application d'avant la 0.68 n'envoie pas l'heure de la phrase : la trame passe, sans sa
  // phrase (l'autoradio ne dit jamais une consigne qu'il ne peut pas dater).
  if (trame.dire && trame.dire.a === undefined) delete trame.dire;
  return trame;
}

/** La trame pour un autoradio qui n'a pas dit lire les alertes et les aires : la même, sans ces points. */
export function sansAlertes(trame: TrameGuidage): TrameGuidage {
  return trame.devant?.some((p) => POINTS_247.has(p.t)) ? { ...trame, devant: trame.devant.filter((p) => !POINTS_247.has(p.t)) } : trame;
}

export type Publie = { etat: "ok"; recu: number; alertes?: number } | { etat: "not allowed" | "too soon" | "bad request" | "conflict" };

export interface GuidageRelaisOptions {
  roles: readonly Role[];
  devices: { list(): Device[] };
  messages: Pick<DeviceMessages, "push" | "onOpening">;
  /** Ce que le téléphone annonce de lui (site/phone-bridge.ts). */
  phone: { capacites(deviceId: string): Capacite[]; triggers(deviceId: string): Partial<Record<Declencheur, { actif: boolean }>> };
  now?: () => number;
  log?: (line: string) => void;
}

interface Gardee { de: string; data: TrameGuidage; recueA: number }

export class GuidageRelais {
  /** Par propriétaire : la dernière trame relayée, et de quel téléphone (il a la main). */
  private dernieres = new Map<string, Gardee>();
  /** Par téléphone : quand sa dernière trame a été prise (la cadence). */
  private cadence = new Map<string, number>();
  /** Les autoradios qui ont dit, en ouvrant leur flux, lire les alertes (`x-igor-route: alertes`). */
  private readonly lisentAlertes = new Set<string>();
  private readonly now: () => number;
  private readonly log: (line: string) => void;

  constructor(private readonly options: GuidageRelaisOptions) {
    this.now = options.now ?? Date.now;
    this.log = options.log ?? ((line) => console.log(line));
    options.messages.onOpening((device) => this.aLOuverture(device));
  }

  private roleDe(device: Device): Role | undefined {
    return this.options.roles.find((r) => r.device && r.name === device.role);
  }

  private actifs(): Device[] {
    return this.options.devices.list().filter((d) => d.state === "active");
  }

  private telephone(deviceId: string): Device | undefined {
    const d = DEVICE_ID.test(deviceId) ? this.actifs().find((x) => x.id === deviceId) : undefined;
    return d && this.roleDe(d)?.phone === "tout" ? d : undefined;
  }

  /** Le téléphone se laisse piloter et dit qu'il est dans la voiture. */
  private dansLaVoiture(deviceId: string): boolean {
    return this.options.phone.capacites(deviceId).includes("telecommande") && this.options.phone.triggers(deviceId).voiture?.actif === true;
  }

  /** Les autoradios actifs du propriétaire (jamais sans propriétaire). */
  private autoradiosDe(owner: string | undefined): Device[] {
    if (!owner) return [];
    return this.actifs().filter((d) => d.owner === owner && this.roleDe(d)?.phone === "telecommande");
  }

  /**
   * Les autoradios pour qui ce téléphone EST la voiture en ce moment : même propriétaire,
   * renseigné des deux côtés, et le téléphone dans la voiture. Vide sinon.
   */
  voitures(deviceId: string): Device[] {
    const tel = this.telephone(deviceId);
    return tel?.owner && this.dansLaVoiture(tel.id) ? this.autoradiosDe(tel.owner) : [];
  }

  /** Le flux d'un appareil va s'ouvrir : lit-il les alertes et les aires ? L'en-tête est relu à chaque ouverture. */
  annonce(deviceId: string, entete: unknown): void {
    const lit = typeof entete === "string" && entete.split(",").some((x) => x.trim() === "alertes");
    if (lit) this.lisentAlertes.add(deviceId);
    else this.lisentAlertes.delete(deviceId);
  }

  private pour(deviceId: string, trame: TrameGuidage): TrameGuidage {
    return this.lisentAlertes.has(deviceId) ? trame : sansAlertes(trame);
  }

  /** Une trame publiée par un téléphone d'Igor. */
  publier(deviceId: string, body: unknown): Publie {
    const tel = this.telephone(deviceId);
    if (!tel) return { etat: "not allowed" };
    const trame = lireTrame(body);
    if (!trame) return { etat: "bad request" };
    const now = this.now();
    this.balaie(now);
    const derniere = this.cadence.get(tel.id);
    if (derniere !== undefined && now - derniere < GUIDAGE_CADENCE && now >= derniere) return { etat: "too soon" };
    // Sans propriétaire, ou hors de la voiture : acceptée, donnée à personne, rien n'est gardé.
    if (!tel.owner || !this.dansLaVoiture(tel.id)) {
      this.cadence.set(tel.id, now);
      return { etat: "ok", recu: 0 };
    }
    const enPlace = this.dernieres.get(tel.owner);
    if (enPlace && enPlace.de !== tel.id) {
      if (this.telephone(enPlace.de)) return { etat: "conflict" };
      this.dernieres.delete(tel.owner);
    }
    this.cadence.set(tel.id, now);
    if (enPlace?.de !== tel.id) this.log(`[guidage] ${tel.id} (${tel.role}): guides`);
    this.dernieres.set(tel.owner, { de: tel.id, data: trame, recueA: now });
    // `alertes` : combien d'entre eux montrent les alertes, donc peuvent proposer « Contourner ».
    let recu = 0, alertes = 0;
    for (const d of this.autoradiosDe(tel.owner)) {
      if (d.id !== tel.id && this.options.messages.push(d.id, { event: "guidage", data: this.pour(d.id, trame) })) { recu += 1; if (this.lisentAlertes.has(d.id)) alertes += 1; }
    }
    return { etat: "ok", recu, ...(alertes ? { alertes } : {}) };
  }

  /**
   * La dernière trame de cette personne, fraîche (20 s) et de son téléphone toujours dans la voiture : pour les outils de
   * la voiture (llm/voiture-outils.ts, `car_trip_status`). Jamais donnée ailleurs.
   */
  derniere(owner: string): TrameGuidage | undefined {
    this.balaie(this.now());
    const g = this.dernieres.get(owner);
    const tel = g ? this.telephone(g.de) : undefined;
    return g && tel && tel.owner === owner && this.dansLaVoiture(tel.id) ? g.data : undefined;
  }

  /** Ce qui a plus de 20 s est oublié ; ce qui reste d'un appareil qui n'est plus actif aussi. */
  private balaie(now: number): void {
    for (const [owner, g] of this.dernieres) if (now - g.recueA >= GUIDAGE_FRAIS || now < g.recueA) this.dernieres.delete(owner);
    if (this.cadence.size > 64) {
      const actifs = new Set(this.actifs().map((d) => d.id));
      for (const id of this.cadence.keys()) if (!actifs.has(id)) this.cadence.delete(id);
    }
    if (this.lisentAlertes.size > 64) {
      const actifs = new Set(this.actifs().map((d) => d.id));
      for (const id of this.lisentAlertes) if (!actifs.has(id)) this.lisentAlertes.delete(id);
    }
  }

  /** Le flux d'un autoradio s'ouvre : la dernière trame de son propriétaire, si elle est fraîche et que son téléphone est toujours dans la voiture. */
  private aLOuverture(device: Device): Outgoing[] {
    if (!device.owner || this.roleDe(device)?.phone !== "telecommande") return [];
    this.balaie(this.now());
    const g = this.dernieres.get(device.owner);
    if (!g || g.de === device.id) return [];
    const tel = this.telephone(g.de);
    if (!tel || tel.owner !== device.owner || !this.dansLaVoiture(tel.id)) return [];
    return [{ event: "guidage", data: this.pour(device.id, g.data) }];
  }
}
