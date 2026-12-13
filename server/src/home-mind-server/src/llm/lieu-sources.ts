/**
 * Les sources de faits notables du lieu touché (llm/phrase-lieu.ts), tirées de ce que
 * le site a déjà en main (site/contexte.ts) :
 *
 *   horaires   l'étiquette opening_hours, calculée ici (llm/horaires-lieu.ts)
 *   departs    les prochains départs d'un arrêt (igor-geo, GET /geo/transit)
 *   carburant  les prix relevés à la station (igor-geo, service car_fuel)
 *   pluie      la pluie, pour un lieu de plein air proche de la maison (météo de Home Assistant)
 *   trajet     le lieu est la destination du trajet en cours, ou tout près (igor-geo, GET /geo/car/destination)
 *   gouts      au plus 3 goûts de la mémoire qui parlent de ce genre de lieu
 *   courses    le nombre d'articles de la liste de courses, devant un commerce (LIEU_COURSES_ENTITY)
 *   agenda     « un rendez-vous dans N min », sans titre (LIEU_AGENDA_ENTITY)
 *
 * Chaque source rend UNE ligne ou rien, et peut lever : phrase-lieu.ts borne son délai
 * et ignore ses échecs. Les coordonnées du lieu vont à igor-geo (la maison), jamais au
 * modèle ; aucun nom de personne, aucun titre d'agenda, aucun article de la liste.
 * Une source dont il manque le nécessaire (igor-geo, la mémoire, le réglage) est absente.
 */
import { meteoDeLaMaison } from "../ha/meteo-maison.js";
import type { SiteContexte } from "../site/contexte.js";
import type { LieuFaits, LieuSource, LieuSourceFn } from "./phrase-lieu.js";
import { faitHoraires } from "./horaires-lieu.js";

const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const nombre = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** La distance entre deux points, en mètres. */
export function metres(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

const ARRET = /^(station|halt|subway|subway_entrance|tram_stop|bus_stop|bus_station|train_station|platform|stop_position|railway|ferry_terminal)$/;
const STATION = /^(fuel|gas_station|petrol_station)$/;
const PLEIN_AIR = /^(park|garden|nature_reserve|viewpoint|beach|camp_site|campsite|caravan_site|picnic_site|playground|pitch|golf|dog_park|zoo|theme_park|peak|swimming|water_park|stadium)$/;
const COMMERCE = /^(supermarket|convenience|grocery|greengrocer|bakery|pastry|butcher|marketplace|mall|department_store|shop|wine|alcohol_shop|chemist)$/;
const PLUIE = new Set(["rainy", "pouring", "lightning-rainy", "hail", "snowy", "snowy-rainy"]);
/** Le lieu de plein air doit être à moins de tant de la maison pour que sa météo vaille. */
const METEO_RAYON_M = 25_000;
/** « Tout près de la destination » : moins de tant. */
const TRAJET_PRES_M = 5_000;
const CARBURANTS: Array<[string, string]> = [["gazole", "gazole"], ["e10", "SP95-E10"], ["sp95", "SP95"], ["sp98", "SP98"], ["e85", "E85"], ["gplc", "GPL"]];

/** Les mots qui comptent d'un texte : sans accents, de quatre lettres au moins, sans la marque du pluriel. */
export function mots(texte: string): Set<string> {
  return new Set(texte.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 4).map((w) => w.replace(/[sx]$/, "")));
}
/** Ce que la classe de la carte veut dire, en mots de tous les jours : pour reconnaître un goût. */
const GENRE_FR: Record<string, string> = {
  restaurant: "restaurant restaurants", fast_food: "restauration rapide burger burgers", cafe: "cafe cafes", bar: "bars", pub: "pubs biere bieres",
  ice_cream: "glace glaces", bakery: "boulangerie boulangeries pain", pastry: "patisserie patisseries", cinema: "cinema films", theatre: "theatre",
  museum: "musee musees", art_gallery: "galerie exposition expositions", gallery: "galerie exposition expositions", park: "parc parcs", garden: "jardin jardins",
  viewpoint: "panorama point de vue", castle: "chateau chateaux", books: "librairie livres", library: "bibliotheque livres", swimming_pool: "piscine nager",
  swimming: "piscine nager", beach: "plage plages", zoo: "animaux", wine: "vins cave", supermarket: "supermarche courses", florist: "fleurs fleuriste",
  bicycle: "velo velos", music_venue: "concert concerts musique", playground: "aire de jeux enfants", peak: "sommet randonnee montagne",
};

/** Un point de igor-geo : {lat, lon} finis. */
const point = (v: unknown): { lat: number; lon: number } | undefined => (objet(v) && nombre(v.lat) && nombre(v.lon) ? { lat: v.lat, lon: v.lon } : undefined);

export interface LieuSourcesOptions {
  now?: () => number;
}

/** Les sources que le site peut réellement fournir ; les autres sont absentes. */
export function lieuSources(site: SiteContexte, options: LieuSourcesOptions = {}): Partial<Record<LieuSource, LieuSourceFn>> {
  const now = options.now ?? (() => Date.now());
  const sources: Partial<Record<LieuSource, LieuSourceFn>> = {};
  const tz = site.timeZone;

  if (tz) sources.horaires = async (f) => (f.tags?.opening_hours ? faitHoraires(f.tags.opening_hours, new Date(now()), await tz()) : undefined);

  const geo = site.geo;
  if (geo?.enabled) {
    // Une question du site lui-même à igor-geo (niveau « site »), par un chemin écrit ici.
    const ask = (method: "GET" | "POST", path: `/geo/${string}`, body?: unknown): Promise<{ status: number; body: unknown }> =>
      geo.internal(method, path, "site:lieu", body);
    const ici = (f: LieuFaits) => `lat=${f.lat.toFixed(5)}&lon=${f.lon.toFixed(5)}`;

    sources.departs = async (f) => {
      if (!f.sous_classe || !ARRET.test(f.sous_classe)) return undefined;
      const r = await ask("GET", `/geo/transit?${ici(f)}&name=${encodeURIComponent(f.nom.slice(0, 80))}`);
      const deps = r.status === 200 && objet(r.body) && r.body.ok === true && Array.isArray(r.body.departures) ? r.body.departures : [];
      const dits: string[] = [];
      for (const d of deps) {
        if (!objet(d) || !nombre(d.min) || d.min < 0 || d.min > 120) continue;
        const quoi = [d.mode, d.line].filter((x): x is string => typeof x === "string" && !!x.trim()).join(" ").slice(0, 40);
        const vers = typeof d.direction === "string" && d.direction.trim() ? ` vers ${d.direction.trim().slice(0, 60)}` : "";
        if (!quoi && !vers) continue;
        dits.push(`${quoi || "départ"}${vers} ${d.min <= 0 ? "à quai" : `dans ${Math.round(d.min)} min`}${nombre(d.delay) && d.delay > 0 ? ` (retard de ${Math.round(d.delay)} min)` : ""}`);
        if (dits.length === 3) break;
      }
      return dits.length ? `Prochains départs ici : ${dits.join(" ; ")}.` : undefined;
    };

    sources.carburant = async (f) => {
      if (!f.sous_classe || !STATION.test(f.sous_classe)) return undefined;
      const r = await ask("POST", "/geo/call/car_fuel", { latitude: f.lat, longitude: f.lon, radius_km: 0.5 });
      const stations = r.status === 200 && objet(r.body) && r.body.ok === true && Array.isArray(r.body.stations) ? r.body.stations : [];
      // La station du relevé la plus proche du lieu, à moins de 150 m : sinon, on ne sait pas laquelle c'est.
      let best: { d: number; s: Record<string, unknown> } | undefined;
      for (const s of stations) {
        const p = point(s);
        if (!p || !objet(s)) continue;
        const d = metres(f, p);
        if (d <= 150 && (!best || d < best.d)) best = { d, s };
      }
      if (!best) return undefined;
      const prix = objet(best.s.prices) ? best.s.prices : {};
      const sec = objet(best.s.rupture) ? best.s.rupture : {};
      const dits = CARBURANTS.filter(([k]) => nombre(prix[k]) && (prix[k] as number) > 0.2 && (prix[k] as number) < 5).map(([k, nom]) => `${nom} ${(prix[k] as number).toFixed(3).replace(".", ",")} €`);
      const vides = CARBURANTS.filter(([k]) => k in sec && !(k in prix)).map(([, nom]) => nom);
      if (!dits.length && !vides.length) return undefined;
      return `Prix relevés à cette station (flux officiel des prix des carburants) : ${dits.join(", ") || "aucun"}${vides.length ? ` ; en rupture : ${vides.join(", ")}` : ""}.`;
    };

    sources.trajet = async (f, qui) => {
      // La destination est du niveau « tout » de la carte, comme par la porte d'igor-geo.
      if (qui.carte !== "tout") return undefined;
      const r = await ask("GET", "/geo/car/destination");
      const dest = r.status === 200 && objet(r.body) ? point(r.body.parsed) : undefined;
      if (!dest) return undefined;
      const d = metres(f, dest);
      if (d <= 150) return "Ce lieu est la destination du trajet en cours.";
      if (d <= TRAJET_PRES_M) return `Un trajet est en cours : ce lieu est à environ ${Math.max(1, Math.round(d / 1000))} km de sa destination.`;
      return undefined;
    };
  }

  sources.pluie = async (f) => {
    if (!f.sous_classe || !PLEIN_AIR.test(f.sous_classe)) return undefined;
    const states = await site.ha.states();
    const maison = states.find((s) => s.entity_id === "zone.home");
    const chezNous = maison ? point({ lat: maison.attributes?.latitude, lon: maison.attributes?.longitude }) : undefined;
    // La météo est celle de la maison : loin d'elle (ou sans savoir où elle est), on ne dit rien.
    if (!chezNous || metres(f, chezNous) > METEO_RAYON_M) return undefined;
    // L'entité de la maison, par une règle fixe (ha/meteo-maison.ts), jamais la première venue.
    const meteo = meteoDeLaMaison(states);
    if (!meteo) return undefined;
    if (PLUIE.has(String(meteo.state))) return "Il pleut ou il neige en ce moment dans le secteur (météo de la maison).";
    const raw = await site.ha.call("weather", "get_forecasts", [meteo.entity_id], { type: "hourly" }, true);
    const heures = objet(raw) && objet(raw[meteo.entity_id]) && Array.isArray((raw[meteo.entity_id] as Record<string, unknown>).forecast) ? ((raw[meteo.entity_id] as Record<string, unknown>).forecast as unknown[]) : [];
    const bientot = heures.slice(0, 3).some((h) => objet(h) && (PLUIE.has(String(h.condition)) || (nombre(h.precipitation) && h.precipitation >= 0.5)));
    return bientot ? "De la pluie est annoncée dans les trois prochaines heures dans le secteur (météo de la maison)." : undefined;
  };

  const memory = site.memory;
  if (memory) {
    sources.gouts = async (f, qui) => {
      if (!qui.personne) return undefined;
      const genre = `${f.sous_classe ? (GENRE_FR[f.sous_classe] ?? f.sous_classe.replace(/_/g, " ")) : ""} ${(f.tags?.cuisine ?? "").replace(/[;_,]/g, " ")}`;
      const cherche = mots(`${genre} ${f.nom}`);
      if (!cherche.size) return undefined;
      const facts = await memory.getFactsWithinTokenLimit(qui.personne, 600, `${f.nom} ${genre}`.trim().slice(0, 200));
      const gouts = facts
        .filter((x) => x.category === "preference" && typeof x.content === "string" && [...mots(x.content)].some((w) => cherche.has(w)))
        .slice(0, 3)
        .map((x) => x.content.replace(/\s+/g, " ").trim().slice(0, 160));
      return gouts.length ? `Ce qu'Igor sait des goûts de la personne : ${gouts.join(" ; ")}.` : undefined;
    };
  }

  const courses = (site.env.LIEU_COURSES_ENTITY ?? "").trim();
  if (/^todo\.[a-z0-9_]+$/.test(courses)) {
    sources.courses = async (f) => {
      if (!f.sous_classe || !COMMERCE.test(f.sous_classe)) return undefined;
      const raw = await site.ha.call("todo", "get_items", [courses], { status: "needs_action" }, true);
      const items = objet(raw) && objet(raw[courses]) && Array.isArray((raw[courses] as Record<string, unknown>).items) ? ((raw[courses] as Record<string, unknown>).items as unknown[]) : [];
      const n = items.filter((i) => objet(i) && i.status !== "completed").length;
      // Le nombre seulement : les articles ne sortent pas de la maison.
      return n > 0 ? `La liste de courses de la maison compte ${n} article${n > 1 ? "s" : ""} à acheter.` : undefined;
    };
  }

  const agenda = (site.env.LIEU_AGENDA_ENTITY ?? "").trim();
  if (/^calendar\.[a-z0-9_]+$/.test(agenda)) {
    sources.agenda = async () => {
      const t = now();
      const raw = await site.ha.call("calendar", "get_events", [agenda], { start_date_time: new Date(t).toISOString(), end_date_time: new Date(t + 2 * 3_600_000).toISOString() }, true);
      const events = objet(raw) && objet(raw[agenda]) && Array.isArray((raw[agenda] as Record<string, unknown>).events) ? ((raw[agenda] as Record<string, unknown>).events as unknown[]) : [];
      let dans: number | undefined;
      for (const e of events) {
        // Un rendez-vous à une heure dite (pas une journée entière), qui n'a pas commencé.
        const debut = objet(e) && typeof e.start === "string" && e.start.includes("T") ? Date.parse(e.start) : NaN;
        const min = Math.round((debut - t) / 60_000);
        if (Number.isFinite(min) && min > 0 && min <= 120 && (dans === undefined || min < dans)) dans = min;
      }
      // Jamais le titre : seulement dans combien de temps.
      return dans === undefined ? undefined : `La personne a un rendez-vous dans ${dans} min.`;
    };
  }
  return sources;
}
