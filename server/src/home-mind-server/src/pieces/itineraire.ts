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
 * - Sans clé HERE (`enabled: false`) : repli à pied sous 2 km, en voiture au-delà, avec une phrase claire.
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

/** Le repli sans transports : à pied sous 2 km à vol d'oiseau, sinon en voiture. */
export const REPLI_PIED_MAX_M = 2000;
/** La réponse d'un trajet en transports (5 options, tracés, arrêts) dépasse les 64 Ko du relais : plafond d'1 Mo pour cet appel. */
export const REPONSE_MAX = 1024 * 1024;
export const PROCHE_M = 300;
/** Ce que dit Igor à un rôle qui n'a pas le droit `geo` (aucun appel à igor-geo n'a eu lieu). */
export const REFUS_GEO = "Les trajets ne sont pas ouverts à cet appareil";
/** Ce que dit Igor quand igor-geo n'a pas répondu dans le délai. */
export const DELAI_GEO = "igor-geo met trop de temps";
/** Un trajet entier (les recherches et le calcul) : 20 s au plus. */
export const DELAI_TRAJET_MS = 20_000;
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

const CONNECTEUR = "(?:jusqu'(?:a|au|aux)|jusque|vers|aux|au|a)";
const MAISON = /^(?:chez moi|chez nous|la maison|ma maison|moi|ici|d'ici)$/;
const TEMPS = /^(?:ce|cet|cette|hier|demain|aujourd|la semaine|le week|l'autre|avant|apres|ce soir)\b/;
const MODE_FIN = /\s+(?:en (?:voiture|auto)|a pied|en transports?(?: en commun)?|en bus|en metro)\s*$/;
/** Un mot de commande de la maison dans le début de la phrase : ce n'est pas une demande de trajet. */
const COMMANDE = /\b(?:allume|allumer|eteins|eteindre|ouvre|ouvrir|ferme|fermer|lumieres?|baisse|monte|mets|met|active|desactive|lance|joue|coupe|regle|volet|volets|chauffage|prise)\b/;
/** Où s'arrête la destination : un mot de temps (demain, ce soir, à 8 h, lundi…). */
/** Le départ dit après la destination (« … depuis chez moi ») : retiré de la destination. */
const DEPUIS_MAISON = /\s+depuis (?:chez moi|chez nous|la maison|ma maison)\b/;
/** Un verbe d'état dans une destination : une constatation, pas une demande. */
const ETAT = /(?<!['-])\b(?:est|sont|etait|etaient|sera|seront)\b(?=\s+\S)/;
/** Une interpellation ou une salutation suivie d'une virgule, en tête. */
const APPEL = /^(?:(?:bonjour|bonsoir|salut|coucou|hey|dis|ok)[\s,]+)?igor\s*,\s*|^(?:bonjour|bonsoir|salut|coucou|hey)\s*,\s*/;
const TEMPS_FIN = /\s+(?:demain|apres-demain|ce (?:soir|matin|midi|week-end)|cet apres-midi|aujourd'hui|maintenant|tout de suite|dans \d+|(?:a|vers) \d{1,2} ?(?:h|heures?)(?: ?\d{2})?|(?:a|vers) \d{1,2}:\d{2}|pour (?:demain|apres-demain|ce|cet|cette|aujourd'hui|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|\d)|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b.*$/;
// La tournure de déplacement, en tête de demande (quelques mots de politesse avant, aucune commande) :
// « trajet », « itinéraire », « comment aller / se rendre / je vais / on va », « pour aller ».
const TOURNURE = "(?:trajet|itineraire|comment (?:aller|se rendre|je vais|on va|y aller)|pour aller|pour se rendre)";
const TRAJET = new RegExp(`^((?:[a-z0-9'-]+ ){0,6}?)${TOURNURE}(?: pour (?:aller|se rendre))?(?: en (?:transports?|voiture|metro|bus))? (?:de (.+?) ${CONNECTEUR} (.+)|${CONNECTEUR} (.+))$`, "d");
const REJOINDRE = /^((?:[a-z0-9'-]+ ){0,6}?)comment rejoindre (.+)$/d;

function propre(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").replace(/^[\s,;:.]+|[\s,;:.!?]+$/g, "").trim();
}

/**
 * « trajet / itinéraire / comment aller de X à Y » (ou « jusqu'à Y », « de chez moi ») : la référence, sinon rien.
 * Resserrée : la tournure de déplacement est en tête de demande, sans mot de commande de la maison avant elle ;
 * le « de » du départ suit directement la tournure (le « de » d'« une rue de la Paix » n'en est pas un) ;
 * la destination s'arrête aux mots de temps.
 */
export function reconnaitreTrajet(question: string): RefItineraire | undefined {
  if (typeof question !== "string") return undefined;
  let brut = question.replace(/\s+/g, " ").trim();
  if (!brut || brut.length > 160) return undefined;
  let plie = plier(brut);
  const appel = APPEL.exec(plie);
  if (appel) {
    brut = brut.slice(appel[0].length);
    plie = plie.slice(appel[0].length);
  }

  // Le mode dit en fin de phrase (« … en voiture », « … à pied »), puis la politesse.
  let p = plie.replace(/\s*(?:s'il (?:te|vous) plait|stp|svp|merci)[\s.!?]*$/, "").replace(/[\s.!?]+$/, "");
  let mode: ModeItineraire | undefined;
  const m = MODE_FIN.exec(p);
  if (m) {
    mode = /voiture|auto/.test(m[0]) ? "voiture" : /pied/.test(m[0]) ? "pied" : "transports";
    p = p.slice(0, m.index);
  }
  const original = brut.slice(0, p.length);
  const bout = (a: number, b: number, destination: boolean): { de: "maison" } | { recherche: string } | undefined => {
    let t = original.slice(a, b);
    if (destination) {
      const c = TEMPS_FIN.exec(plier(t));
      if (c) t = t.slice(0, c.index);
      const d = DEPUIS_MAISON.exec(plier(t));
      if (d) t = t.slice(0, d.index) + t.slice(d.index + d[0].length);
    }
    const texte = propre(t).slice(0, 100);
    const f = plier(texte);
    if (!f || f.length < 2 || TEMPS.test(f) || ETAT.test(f)) return undefined;
    return MAISON.test(f) ? { de: "maison" } : { recherche: texte };
  };
  const fini = (de: "maison" | { recherche: string }, a: { recherche: string }): RefItineraire => ({ de, a, ...(mode ? { mode } : {}) });

  const t = TRAJET.exec(p);
  if (t?.indices && !COMMANDE.test(t[1] ?? "")) {
    if (t[3] !== undefined) {
      // « de X à Y »
      const x = bout(t.indices[2]![0], t.indices[2]![1], false);
      const y = bout(t.indices[3]![0], t.indices[3]![1], true);
      return x && y && !("de" in y) ? fini("de" in x ? "maison" : x, y) : undefined;
    }
    // « jusqu'à Y », « à Y », « vers Y » : depuis la maison.
    const y = bout(t.indices[4]![0], t.indices[4]![1], true);
    return y && !("de" in y) ? fini("maison", y) : undefined;
  }
  const r = REJOINDRE.exec(p);
  if (r?.indices && !COMMANDE.test(r[1] ?? "")) {
    const y = bout(r.indices[2]![0], r.indices[2]![1], true);
    return y && !("de" in y) ? fini("maison", y) : undefined;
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

/** La position de la maison envoyée comme départ : au millième de degré (≈ 100 m), comme l'Explorer, jamais exacte. */
const millieme = (x: number): number => Math.round(x * 1000) / 1000;

/** Le biais de la recherche : la maison au centième de degré (≈ 1 km), jamais exacte (le moteur de recherche est extérieur). */
const centieme = (x: number): number => Math.round(x * 100) / 100;

const nomPlie = (s: string): string => plier(s).replace(/[^a-z0-9]+/g, " ").trim();

async function appeler(geo: GeoItineraire, method: "GET" | "POST", path: `/geo/${string}`, body?: unknown, maxAnswer?: number): Promise<unknown> {
  const r = await geo.internal(method, path, QUI, body, maxAnswer ? { maxAnswer } : undefined);
  return r.status === 200 ? r.body : undefined;
}

/** Un lieu par sa recherche (le premier résultat) ou par son identifiant ; « plusieurs lieux » si deux sont proches et de noms différents. */
export async function chercher(geo: GeoItineraire, qui: { recherche: string } | { lieu: string }, maison: { lat: number; lon: number } | undefined): Promise<{ lieu: Lieu } | { erreur: string }> {
  if ("lieu" in qui) {
    const b = await appeler(geo, "GET", `/geo/places/info?id=${encodeURIComponent(qui.lieu)}`);
    const p = objet(b) && objet(b.place) ? b.place : undefined;
    if (!p || !nombre(p.lat) || !nombre(p.lon) || !valide(p.lat, p.lon)) return { erreur: "Ce lieu n'est pas connu d'igor-geo." };
    return { lieu: { nom: texte(p.name, 60) || "Lieu", lat: p.lat, lon: p.lon } };
  }
  const b = await appeler(geo, "POST", "/geo/call/car_search", { query: qui.recherche.slice(0, 100), limit: 5, ...(maison ? { latitude: centieme(maison.lat), longitude: centieme(maison.lon) } : {}) });
  const liste = objet(b) && b.ok !== false && Array.isArray(b.results) ? b.results : [];
  const lieux: Lieu[] = [];
  for (const r of liste.slice(0, 10)) {
    if (!objet(r) || !nombre(r.lat) || !nombre(r.lon) || !valide(r.lat, r.lon)) continue;
    lieux.push({ nom: texte(r.name, 60) || texte(r.brand, 60) || "Lieu", lat: r.lat, lon: r.lon });
  }
  if (!lieux.length) return { erreur: `Je n'ai trouvé aucun lieu pour « ${qui.recherche.slice(0, 60)} ».` };
  const premier = lieux[0];
  // Écart assumé avec la fiche : le premier résultat qui porte exactement le nom demandé n'est pas ambigu (sinon
  // « Nation » serait toujours ambigu avec « Nation (tram) »). La comparaison ne retire pas les articles (« la gare »
  // n'est pas « Gare du Nord ») et ne regarde que les voisins du premier résultat. Sinon, un voisin de nom différent
  // à moins de 300 m rend « plusieurs lieux » (3 noms au plus, 60 caractères chacun).
  if (nomPlie(premier.nom) !== nomPlie(qui.recherche)) {
    const proches = lieux.slice(1).filter((l) => metres(premier, l) < PROCHE_M && nomPlie(l.nom) !== nomPlie(premier.nom));
    if (proches.length) {
      const noms = [premier, ...proches].map((l) => l.nom.slice(0, 60)).filter((n, i, t) => t.indexOf(n) === i).slice(0, 3);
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
  // Porte à porte (attentes comprises) quand HERE le donne ; sinon la somme des étapes.
  const minutes = mode === "transports" && nombre(route.trip_s) && route.trip_s > 0 ? Math.max(1, Math.round(route.trip_s / 60)) : etapes.reduce((s, e) => s + e.minutes, 0);
  return { tracé: trace, etapes, minutes, ...(Number.isFinite(depart) ? { depart } : {}), mode, de, a };
}

const GEO_MODE = { voiture: "car", pied: "pedestrian", transports: "transit" } as const;

type Trajet = { route: unknown } | { introuvable: true; erreur: string } | { panne: true; erreur: string };

async function trajet(geo: GeoItineraire, de: Lieu, a: Lieu, mode: ModeItineraire): Promise<Trajet> {
  // Une exception du relais (délai dépassé, réponse trop grosse, relais coupé) vaut une panne du service.
  const b = await appeler(geo, "POST", "/geo/call/route", { from: [de.lat, de.lon], to: [a.lat, a.lon], mode: GEO_MODE[mode], alternatives: 0 }, REPONSE_MAX).catch(() => undefined);
  if (objet(b) && b.ok === true && objet(b.route)) return { route: b.route };
  // Un trajet introuvable (HERE répond, rien à proposer) n'est pas une panne : pas de repli.
  if (objet(b) && b.enabled === true && b.ok === false && /pas de transports|pas d'itin[eé]raire|aucun (?:trajet|itin[eé]raire)|no route/i.test(String(b.error ?? ""))) {
    return { introuvable: true, erreur: mode === "transports" ? "Aucun trajet en transports en commun n'a été trouvé." : "Aucun trajet n'a été trouvé." };
  }
  if (objet(b) && b.enabled === false) return { panne: true, erreur: "Le calcul d'itinéraire n'est pas disponible." };
  return { panne: true, erreur: "Le calcul du trajet n'a pas abouti." };
}

/**
 * Résout un itinéraire : les deux lieux, puis le trajet. Ne lève jamais (une panne est une erreur). `maison` :
 * la position de `zone.home`, côté serveur seulement (elle part arrondie à 100 m). Le trajet entier, recherches
 * comprises, tient dans `delaiMs` (20 s) : au-delà, « igor-geo met trop de temps » et plus aucun appel ne part.
 */
export async function resoudreItineraire(ref: RefItineraire, geo: GeoItineraire | undefined, maison: { lat: number; lon: number } | undefined, delaiMs: number = DELAI_TRAJET_MS): Promise<ResolutionItineraire> {
  if (!geo?.enabled) return { ok: false, erreur: "Les itinéraires ne sont pas disponibles pour l'instant." };
  let fini = false;
  // Le relais vu de ce trajet seul : passé le délai, il refuse de partir (les appels en vol finissent d'eux-mêmes).
  const borne: GeoItineraire = {
    enabled: geo.enabled,
    internal: (...a) => (fini ? Promise.reject(new Error("délai")) : geo.internal(...a)),
  };
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<ResolutionItineraire>((resolve) => {
    minuterie = setTimeout(() => { fini = true; resolve({ ok: false, erreur: DELAI_GEO }); }, delaiMs);
    minuterie.unref?.();
  });
  try {
    return await Promise.race([calculer(ref, borne, maison), limite]);
  } finally {
    clearTimeout(minuterie);
    fini = true;
  }
}

async function calculer(ref: RefItineraire, geo: GeoItineraire, maison: { lat: number; lon: number } | undefined): Promise<ResolutionItineraire> {
  try {
    let de: Lieu;
    if (ref.de === "maison") {
      if (!maison) return { ok: false, erreur: "La position de la maison n'est pas connue : dites d'où partir." };
      // Arrondie dès ici : le départ du trajet, le repli à pied et le tracé partent de ce point, jamais de la maison exacte.
      de = { nom: "Maison", lat: millieme(maison.lat), lon: millieme(maison.lon) };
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
    // Les transports en panne (pas de clé HERE, plafond atteint, service muet) : à pied ou en voiture, et on le dit.
    if (!("route" in t) && demande === "transports" && "panne" in t) {
      mode = metres(de, a) < REPLI_PIED_MAX_M ? "pied" : "voiture";
      repli = `Pas d'horaires de transports : voici le trajet ${mode === "pied" ? "à pied" : "en voiture"}`;
      t = await trajet(geo, de, a, mode);
    }
    if (!("route" in t)) return { ok: false, erreur: t.erreur };
    const donnees = donneesDuTrajet(t.route, mode, de.nom, a.nom);
    if (!donnees) return { ok: false, erreur: "Le trajet reçu est illisible." };
    // Le tracé part du point arrondi de la maison, jamais de la position qu'un service aurait pu rendre plus précise.
    if (ref.de === "maison" && donnees.tracé[0]?.coords.length) donnees.tracé[0].coords[0] = [de.lon, de.lat];
    return { ok: true, donnees: { ...donnees, ...(repli ? { repli } : {}) } };
  } catch {
    return { ok: false, erreur: "igor-geo ne répond pas : l'itinéraire est indisponible." };
  }
}
