/**
 * L'itinéraire de la pièce `explorer` (mur autonome, § 5.5) : de la demande (« mon trajet de chez moi jusqu'à… »)
 * aux données que le mur dessine (tracé, étapes, minutes).
 *
 * - `reconnaitreTrajet` : la règle de niveau 1 (sans modèle), pure. Elle sert la voix et la demande écrite du mur
 *   par `reconnaitreToile` (site/toile-pieces.ts).
 * - `resoudreItineraire` : les lieux et le trajet viennent d'igor-geo, côté serveur, par le relais « site »
 *   (`GeoRelay.internal`) : aucun jeton, aucune clé n'est en jeu. Les adresses sont celles d'Explorer :
 *     lieu     POST /geo/call/car_search {query, limit, latitude, longitude} → {ok, results: [{name, address, lat, lon}]}
 *              GET  /geo/places/info?id=<id>                                 → {ok, place: {id, lat, lon, name, …}}
 *     trajet   POST /geo/call/route {from: [lat, lon], to: [lat, lon], mode: "transit"|"car"|"pedestrian", alternatives}
 *              → {enabled, ok, route: {mode, duration (s), distance (m), coords: [[lon, lat]…], legs?: [étapes]}}
 *   (nives/rootfs/opt/nives/__init__.py : `_route`, `_search` ; geo/README.md, « Itinéraire en transports en commun ».)
 * - Sans clé HERE (`enabled: false`) : repli à pied sous 3 km, en voiture au-delà, avec une phrase claire.
 * - La position de la maison ne sert qu'à demander le trajet : elle n'est écrite dans aucun journal ni dans le
 *   résumé du modèle ; le tracé est arrondi (1 m) et allégé (300 points au plus par étape).
 */
import type { GeoRelay } from "../site/geo-relay.js";

export type GeoItineraire = Pick<GeoRelay, "internal" | "enabled">;
export type ModeItineraire = "transports" | "voiture" | "pied";
export interface RefItineraire {
  de: "maison" | { recherche: string };
  a: { recherche: string } | { lieu: string };
  mode?: ModeItineraire;
}

export interface DonneesItineraire {
  tracé: { coords: [number, number][]; couleur?: string; pied: boolean }[];
  etapes: { mode: string; ligne?: string; couleur?: string; de: string; a: string; minutes: number }[];
  minutes: number;
  /** L'heure de départ (ms), quand le service la donne. */
  depart?: number;
  /** Quand le mode demandé n'était pas possible : la phrase qui le dit. */
  repli?: string;
  /** Le mode du trajet dessiné, et les noms des deux bouts (jamais leurs coordonnées). */
  mode: ModeItineraire;
  de: string;
  a: string;
}

export type ResolutionItineraire = { ok: true; donnees: DonneesItineraire } | { ok: false; erreur: string };

export const REPLI_PIED_MAX_M = 3000;
export const PROCHE_M = 300;
export const POINTS_MAX = 300;
const QUI = "mur:itineraire";

// ----- la règle de niveau 1 -----

/** Minuscules sans accents, longueur conservée (un caractère pour un caractère) : les indices valent pour l'original. */
function plier(s: string): string {
  let o = "";
  for (const c of s) {
    const x = c.normalize("NFD")[0] ?? c;
    o += x === "’" || x === "`" ? "'" : x.toLowerCase();
  }
  return o;
}

const DECLENCHEUR = /\b(?:trajet|itineraire)\b|\bcomment (?:aller|se rendre|rejoindre|j'irais|je vais|y aller)\b/;
const CONNECTEUR = "(?:jusqu'(?:a|au|aux)|jusque|vers|aux|au|a)";
const MAISON = /^(?:chez moi|chez nous|la maison|ma maison|moi|ici|d'ici)$/;
const TEMPS = /^(?:ce|cet|cette|hier|demain|aujourd|la semaine|le week|l'autre|avant|apres|ce soir)\b/;
const MODE_FIN = /\s+(?:en (?:voiture|auto)|a pied|en transports?(?: en commun)?|en bus|en metro)\s*$/;

function propre(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").replace(/^[\s,;:.]+|[\s,;:.!?]+$/g, "").trim();
}

/** « trajet / itinéraire / comment aller de X à Y » (ou « jusqu'à Y », « de chez moi ») : la référence, sinon rien. */
export function reconnaitreTrajet(question: string): RefItineraire | undefined {
  if (typeof question !== "string") return undefined;
  const brut = question.replace(/\s+/g, " ").trim();
  if (!brut || brut.length > 160) return undefined;
  let p = plier(brut);
  if (!DECLENCHEUR.test(p)) return undefined;

  // Le mode dit en fin de phrase (« … en voiture », « … à pied »), puis la politesse.
  let fin = p.replace(/\s*(?:s'il (?:te|vous) plait|stp|svp|merci)[\s.!?]*$/, "").replace(/[\s.!?]+$/, "");
  let mode: ModeItineraire | undefined;
  const m = MODE_FIN.exec(fin);
  if (m) {
    mode = /voiture|auto/.test(m[0]) ? "voiture" : /pied/.test(m[0]) ? "pied" : "transports";
    fin = fin.slice(0, m.index);
  }
  p = fin;
  const longueur = p.length;
  const original = brut.slice(0, longueur);
  const lire = (debut: number, fin2: number): string => propre(original.slice(debut, fin2)).slice(0, 100);
  const bout = (a: number, b: number): { de: "maison" } | { recherche: string } | undefined => {
    const brutBout = lire(a, b);
    const f = plier(brutBout);
    if (!f || f.length < 2 || TEMPS.test(f)) return undefined;
    return MAISON.test(f) ? { de: "maison" } : { recherche: brutBout };
  };

  // « de X à Y » : X jusqu'au premier connecteur, Y le reste.
  const de = new RegExp(`\\bde (.+?) ${CONNECTEUR} (.+)$`, "d").exec(p);
  if (de?.indices) {
    const x = bout(de.indices[1]![0], de.indices[1]![1]);
    const y = bout(de.indices[2]![0], de.indices[2]![1]);
    if (x && y && !("de" in y)) return { de: "de" in x ? "maison" : x, a: y, ...(mode ? { mode } : {}) };
    return undefined;
  }
  // « jusqu'à Y », « à Y », « vers Y » : depuis la maison.
  const vers = new RegExp(`(?:^| )(?:pour aller |pour se rendre |pour rejoindre )?${CONNECTEUR} (.+)$`, "d").exec(p);
  if (vers?.indices) {
    const y = bout(vers.indices[1]![0], vers.indices[1]![1]);
    if (y && !("de" in y)) return { de: "maison", a: y, ...(mode ? { mode } : {}) };
  }
  // « comment rejoindre Y » : le verbe seul.
  const rejoindre = /\bcomment rejoindre (.+)$/d.exec(p);
  if (rejoindre?.indices) {
    const y = bout(rejoindre.indices[1]![0], rejoindre.indices[1]![1]);
    if (y && !("de" in y)) return { de: "maison", a: y, ...(mode ? { mode } : {}) };
  }
  return undefined;
}

// ----- le trajet -----

const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const nombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const texte = (x: unknown, n: number): string => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n) : "");
const couleur = (x: unknown): string | undefined => (typeof x === "string" && /^#[0-9a-fA-F]{6}$/.test(x) ? x : undefined);
const valide = (lat: number, lon: number): boolean => Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

interface Lieu { nom: string; lat: number; lon: number }

function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371000;
}

const nomPlie = (s: string): string => plier(s).replace(/[^a-z0-9]+/g, " ").trim();

async function appeler(geo: GeoItineraire, method: "GET" | "POST", path: `/geo/${string}`, body?: unknown): Promise<unknown> {
  const r = await geo.internal(method, path, QUI, body);
  return r.status === 200 ? r.body : undefined;
}

/** Un lieu par sa recherche (le premier résultat) ou par son identifiant ; « plusieurs lieux » si deux sont proches et de noms différents. */
async function chercher(geo: GeoItineraire, qui: { recherche: string } | { lieu: string }, maison: { lat: number; lon: number } | undefined): Promise<{ lieu: Lieu } | { erreur: string }> {
  if ("lieu" in qui) {
    const b = await appeler(geo, "GET", `/geo/places/info?id=${encodeURIComponent(qui.lieu)}`);
    const p = objet(b) && objet(b.place) ? b.place : undefined;
    if (!p || !nombre(p.lat) || !nombre(p.lon) || !valide(p.lat, p.lon)) return { erreur: "Ce lieu n'est pas connu d'igor-geo." };
    return { lieu: { nom: texte(p.name, 60) || "Lieu", lat: p.lat, lon: p.lon } };
  }
  const b = await appeler(geo, "POST", "/geo/call/car_search", { query: qui.recherche.slice(0, 100), limit: 5, ...(maison ? { latitude: maison.lat, longitude: maison.lon } : {}) });
  const liste = objet(b) && b.ok !== false && Array.isArray(b.results) ? b.results : [];
  const lieux: Lieu[] = [];
  for (const r of liste.slice(0, 10)) {
    if (!objet(r) || !nombre(r.lat) || !nombre(r.lon) || !valide(r.lat, r.lon)) continue;
    lieux.push({ nom: texte(r.name, 60) || texte(r.brand, 60) || "Lieu", lat: r.lat, lon: r.lon });
  }
  if (!lieux.length) return { erreur: `Je n'ai trouvé aucun lieu pour « ${qui.recherche.slice(0, 60)} ».` };
  const premier = lieux[0];
  // Le premier qui porte exactement le nom demandé n'est pas ambigu ; sinon, un voisin de nom différent l'est.
  if (nomPlie(premier.nom) !== nomPlie(qui.recherche)) {
    const proches = lieux.slice(1).filter((l) => metres(premier, l) < PROCHE_M && nomPlie(l.nom) !== nomPlie(premier.nom));
    if (proches.length) {
      const noms = [premier, ...proches].map((l) => l.nom).filter((n, i, t) => t.indexOf(n) === i).slice(0, 4);
      return { erreur: `Plusieurs lieux possibles pour « ${qui.recherche.slice(0, 60)} » : ${noms.join(" ; ")}. Ask the person which one (a question piece), then call again with the exact name.` };
    }
  }
  return { lieu: premier };
}

/** Allège un tracé : au plus POINTS_MAX points (le premier et le dernier gardés), arrondis au mètre. */
export function alleger(coords: unknown): [number, number][] {
  const sains: [number, number][] = [];
  for (const c of Array.isArray(coords) ? coords : []) {
    if (Array.isArray(c) && nombre(c[0]) && nombre(c[1]) && valide(c[1], c[0])) sains.push([Math.round(c[0] * 1e5) / 1e5, Math.round(c[1] * 1e5) / 1e5]);
  }
  if (sains.length <= POINTS_MAX) return sains;
  const pas = (sains.length - 1) / (POINTS_MAX - 1);
  const out: [number, number][] = [];
  for (let i = 0; i < POINTS_MAX; i++) out.push(sains[Math.round(i * pas)]);
  return out;
}

const minutesDe = (s: unknown): number => (nombre(s) && s > 0 ? Math.max(1, Math.round(s / 60)) : 1);

/** Une réponse de `route` en données de pièce ; la marche avant et après est celle de la première et de la dernière étape. */
export function donneesDuTrajet(route: unknown, mode: ModeItineraire, de: string, a: string): DonneesItineraire | undefined {
  if (!objet(route)) return undefined;
  const etapes: DonneesItineraire["etapes"] = [];
  const trace: DonneesItineraire["tracé"] = [];
  const legs = Array.isArray(route.legs) ? route.legs.filter(objet).slice(0, 30) : [];
  if (mode === "transports" && legs.length) {
    legs.forEach((l, i) => {
      const pied = l.mode === "pedestrian";
      const coords = alleger(l.coords);
      const c = pied ? undefined : couleur(l.color);
      if (coords.length >= 2) trace.push({ coords, ...(c ? { couleur: c } : {}), pied });
      const depart = texte(l.from, 60) || texte(objet(l.departure) ? l.departure.name : "", 60) || (i === 0 ? de : "");
      const arrivee = texte(l.to, 60) || texte(objet(l.arrival) ? l.arrival.name : "", 60) || (i === legs.length - 1 ? a : "");
      const ligne = pied ? "" : texte(l.line, 12);
      etapes.push({ mode: texte(l.kind, 20) || (pied ? "à pied" : texte(l.mode, 20)), ...(ligne ? { ligne } : {}), ...(c ? { couleur: c } : {}), de: depart, a: arrivee, minutes: minutesDe(l.duration) });
    });
  } else {
    const coords = alleger(route.coords);
    if (coords.length >= 2) trace.push({ coords, pied: mode === "pied" });
    etapes.push({ mode: mode === "pied" ? "à pied" : mode === "voiture" ? "voiture" : "trajet", de, a, minutes: minutesDe(route.duration) });
  }
  if (!trace.length) return undefined;
  const depart = typeof route.dep_time === "string" ? Date.parse(route.dep_time) : NaN;
  const minutes = etapes.reduce((s, e) => s + e.minutes, 0);
  return { tracé: trace, etapes, minutes, ...(Number.isFinite(depart) ? { depart } : {}), mode, de, a };
}

const GEO_MODE = { voiture: "car", pied: "pedestrian", transports: "transit" } as const;

async function trajet(geo: GeoItineraire, de: Lieu, a: Lieu, mode: ModeItineraire): Promise<{ route?: unknown; sansCle?: boolean; erreur?: string }> {
  const b = await appeler(geo, "POST", "/geo/call/route", { from: [de.lat, de.lon], to: [a.lat, a.lon], mode: GEO_MODE[mode], alternatives: 0 });
  if (!objet(b)) return { erreur: "Le calcul du trajet n'a pas répondu." };
  if (b.ok === true && objet(b.route)) return { route: b.route };
  if (b.enabled === false) return { sansCle: true, erreur: "Le calcul d'itinéraire n'est pas disponible." };
  return { erreur: mode === "transports" ? "Aucun trajet en transports en commun n'a été trouvé." : "Aucun trajet n'a été trouvé." };
}

/**
 * Résout un itinéraire : les deux lieux, puis le trajet. Ne lève jamais (une panne est une erreur). `maison` :
 * la position de `zone.home`, côté serveur seulement.
 */
export async function resoudreItineraire(ref: RefItineraire, geo: GeoItineraire | undefined, maison: { lat: number; lon: number } | undefined): Promise<ResolutionItineraire> {
  if (!geo?.enabled) return { ok: false, erreur: "Les itinéraires ne sont pas disponibles pour l'instant." };
  try {
    let de: Lieu;
    if (ref.de === "maison") {
      if (!maison) return { ok: false, erreur: "La position de la maison n'est pas connue : dites d'où partir." };
      de = { nom: "Maison", lat: maison.lat, lon: maison.lon };
    } else {
      const r = await chercher(geo, ref.de, maison);
      if ("erreur" in r) return { ok: false, erreur: r.erreur };
      de = r.lieu;
    }
    const r = await chercher(geo, ref.a, maison);
    if ("erreur" in r) return { ok: false, erreur: r.erreur };
    const a = r.lieu;

    const demande: ModeItineraire = ref.mode ?? "transports";
    let mode = demande;
    let repli: string | undefined;
    let t = await trajet(geo, de, a, mode);
    if (!t.route && demande === "transports" && t.sansCle) {
      mode = metres(de, a) < REPLI_PIED_MAX_M ? "pied" : "voiture";
      repli = `Pas d'horaires de transports : voici le trajet ${mode === "pied" ? "à pied" : "en voiture"}`;
      t = await trajet(geo, de, a, mode);
    }
    if (!t.route) return { ok: false, erreur: t.erreur ?? "Aucun trajet n'a été trouvé." };
    const donnees = donneesDuTrajet(t.route, mode, de.nom, a.nom);
    if (!donnees) return { ok: false, erreur: "Le trajet reçu est illisible." };
    return { ok: true, donnees: { ...donnees, ...(repli ? { repli } : {}) } };
  } catch {
    return { ok: false, erreur: "igor-geo ne répond pas : l'itinéraire est indisponible." };
  }
}
