/**
 * Le trajet de l'Explorer du mur (mur complet, lot L3) : depuis la maison vers un lieu touché, les QUATRE modes
 * calculés en parallèle — voiture (avec le trafic de TomTom, sinon HERE, sinon Mapbox), transports (HERE),
 * à pied, à vélo — pour la rangée « Voiture 18 min · Transports 56 min · À pied 2 h 10 · Vélo 41 min ».
 * Aucun guidage : seulement les minutes et les tracés.
 *
 * - Par le relais « site » (`GeoRelay.internal`) : igor-geo tient ses propres quotas (le plafond HERE du jour, ses
 *   caches) ; aucune clé, aucun jeton n'est en jeu ici.
 *     POST /geo/call/route {from: [lat, lon], to: [lat, lon], mode: car|transit|pedestrian|bicycle, alternatives: 0,
 *                           tolls: false, orbis: false}   (geo/igor_geo/areas/routes.py)
 * - Chaque mode a son délai (`DELAI_MODE_MS`) ; un mode en panne, refusé, introuvable ou trop lent est simplement
 *   absent. Aucun mode : une erreur.
 * - La maison part au millième de degré (≈ 100 m), jamais exacte, et le tracé part de ce point. Les tracés sont
 *   allégés (pieces/itineraire.ts `alleger`) ; des transports, seuls des champs choisis un par un reviennent.
 * - Le plafond du jour du mur (une demande pour tout le trajet) est pris par la route (site/mur/explorer-routes.ts).
 */
import { alleger, REPONSE_MAX, type GeoItineraire } from "./itineraire.js";

export type { GeoItineraire };
export const MODES_TRAJET = ["voiture", "transports", "pied", "velo"] as const;
export type ModeTrajet = (typeof MODES_TRAJET)[number];
const GEO_MODE: Record<ModeTrajet, string> = { voiture: "car", transports: "transit", pied: "pedestrian", velo: "bicycle" };
/** Le délai de chaque mode (les quatre partent ensemble : le trajet entier tient dans ce délai). */
export const DELAI_MODE_MS = 15_000;
export const OPTIONS_MAX = 5;
const ETAPES_MAX = 30;
const QUI = "mur:trajet";

export interface EtapeTransports {
  mode: string;
  kind?: string;
  line?: string;
  color?: string;
  text_color?: string;
  headsign?: string;
  from?: string;
  to?: string;
  dep?: string;
  stops?: number;
  duration: number;
  distance: number;
  departure?: { name?: string; platform?: string; hhmm?: string };
  coords: [number, number][];
}
export interface OptionTransports {
  trip_s: number;
  duration: number;
  dep?: string;
  arr?: string;
  transfers: number;
  walk_min?: number;
  lines: { kind?: string; line?: string; color?: string; text_color?: string }[];
  legs: EtapeTransports[];
}
export type ModeCalcule =
  | { mode: "voiture" | "pied" | "velo"; minutes: number; distance_m?: number; retard_min?: number; tracé: [number, number][] }
  | { mode: "transports"; minutes: number; options: OptionTransports[] };
export type TrajetModes = { ok: true; modes: ModeCalcule[] } | { ok: false; erreur: string };

const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const nombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const texte = (x: unknown, n: number): string => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n) : "");
const couleur = (x: unknown): string | undefined => (typeof x === "string" && /^#[0-9a-fA-F]{6}$/.test(x) ? x : undefined);
const millieme = (x: number): number => Math.round(x * 1000) / 1000;
const minutes = (s: number): number => Math.max(1, Math.round(s / 60));
const hhmm = (x: unknown): string | undefined => (typeof x === "string" && /^\d{1,2}:\d{2}$/.test(x) ? x : undefined);
/** Les clés présentes seulement : un champ vide n'est pas envoyé. */
function sans<T extends Record<string, unknown>>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;
}

function etape(l: Record<string, unknown>): EtapeTransports {
  const pied = l.mode === "pedestrian";
  const d = objet(l.departure) ? l.departure : undefined;
  const depart = d ? sans({ name: texte(d.name, 60), platform: texte(typeof d.platform === "number" ? String(d.platform) : d.platform, 10), hhmm: hhmm(d.hhmm) }) : undefined;
  return sans({
    mode: pied ? "pedestrian" : texte(l.mode, 20) || "transit",
    kind: texte(l.kind, 20),
    line: pied ? undefined : texte(l.line, 12),
    color: pied ? undefined : couleur(l.color),
    text_color: pied ? undefined : couleur(l.text_color),
    headsign: texte(l.headsign, 50),
    from: texte(l.from, 60),
    to: texte(l.to, 60),
    dep: hhmm(l.dep),
    stops: nombre(l.stops) && l.stops >= 0 ? Math.min(200, Math.round(l.stops)) : undefined,
    duration: nombre(l.duration) && l.duration > 0 ? Math.round(l.duration) : 0,
    distance: nombre(l.distance) && l.distance > 0 ? Math.round(l.distance) : 0,
    departure: depart && Object.keys(depart).length ? depart : undefined,
    coords: alleger(l.coords),
  }) as EtapeTransports;
}

function option(r: Record<string, unknown>): OptionTransports | undefined {
  const legs = (Array.isArray(r.legs) ? r.legs : []).filter(objet).slice(0, ETAPES_MAX).map(etape);
  const duree = nombre(r.duration) && r.duration > 0 ? r.duration : legs.reduce((s, l) => s + l.duration, 0);
  const trip = nombre(r.trip_s) && r.trip_s > 0 ? r.trip_s : duree;
  if (!legs.length || !(trip > 0)) return undefined;
  return sans({
    trip_s: Math.round(trip),
    duration: Math.round(duree),
    dep: hhmm(r.dep),
    arr: hhmm(r.arr),
    transfers: nombre(r.transfers) && r.transfers >= 0 ? Math.min(20, Math.round(r.transfers)) : 0,
    walk_min: nombre(r.walk_min) && r.walk_min >= 0 ? Math.round(r.walk_min) : undefined,
    lines: (Array.isArray(r.lines) ? r.lines : []).filter(objet).slice(0, 8).map((x) => sans({ kind: texte(x.kind, 20), line: texte(x.line, 12), color: couleur(x.color), text_color: couleur(x.text_color) })),
    legs,
  }) as OptionTransports;
}

/** La réponse de `route` pour un mode, lue champ par champ ; undefined : pas de mode. */
export function lireMode(mode: ModeTrajet, b: unknown, depart: [number, number]): ModeCalcule | undefined {
  if (!objet(b) || b.ok !== true) return undefined;
  if (mode === "transports") {
    const brutes = Array.isArray(b.routes) && b.routes.length ? b.routes : objet(b.route) ? [b.route] : [];
    const options = brutes.filter(objet).map(option).filter((o): o is OptionTransports => !!o).slice(0, OPTIONS_MAX);
    if (!options.length) return undefined;
    const premier = options[0].legs.find((l) => l.coords.length);
    if (premier) premier.coords[0] = depart;
    return { mode, minutes: minutes(options[0].trip_s), options };
  }
  const r = objet(b.route) ? b.route : undefined;
  if (!r || !nombre(r.duration) || r.duration <= 0) return undefined;
  const trace = alleger(r.coords);
  if (trace.length < 2) return undefined;
  trace[0] = depart;
  const retard = mode === "voiture" && nombre(r.delay) && r.delay >= 60 ? Math.round(r.delay / 60) : undefined;
  return sans({ mode, minutes: minutes(r.duration), distance_m: nombre(r.distance) && r.distance > 0 ? Math.round(r.distance) : undefined, retard_min: retard, tracé: trace }) as ModeCalcule;
}

function avecDelai<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<undefined>((resolve) => { t = setTimeout(() => resolve(undefined), ms); t.unref?.(); });
  return Promise.race([p.catch(() => undefined), limite]).finally(() => clearTimeout(t));
}

/**
 * Les quatre modes depuis la maison vers `a`, en parallèle. Ne lève jamais. `maison` : `zone.home`, côté serveur
 * seulement ; elle part arrondie à 100 m.
 */
export async function trajetQuatreModes(geo: GeoItineraire | undefined, maison: { lat: number; lon: number }, a: { nom: string; lat: number; lon: number }, o?: { delaiModeMs?: number }): Promise<TrajetModes> {
  if (!geo?.enabled) return { ok: false, erreur: "Les itinéraires ne sont pas disponibles pour l'instant." };
  const de: [number, number] = [millieme(maison.lat), millieme(maison.lon)];
  const vers: [number, number] = [a.lat, a.lon];
  const delai = o?.delaiModeMs ?? DELAI_MODE_MS;
  const lus = await Promise.all(MODES_TRAJET.map((mode) => avecDelai(
    geo.internal("POST", "/geo/call/route", QUI, { from: de, to: vers, mode: GEO_MODE[mode], alternatives: 0, tolls: false, orbis: false }, { maxAnswer: REPONSE_MAX })
      .then((r) => (r.status === 200 ? lireMode(mode, r.body, [de[1], de[0]]) : undefined)),
    delai,
  )));
  const modes = lus.filter((m): m is ModeCalcule => !!m);
  if (!modes.length) return { ok: false, erreur: "Aucun trajet n'a pu être calculé pour l'instant." };
  return { ok: true, modes };
}
