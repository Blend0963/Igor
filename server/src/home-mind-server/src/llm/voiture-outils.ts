/**
 * Les outils de la voiture rebranchés sur le vrai guidage, celui du téléphone (croquis 157, conception
 * `architecture/2026-12-21-le-long-du-trajet.md`, § 4.3).
 *
 * `car_navigate`, `car_add_stop`, `car_find_nearby` et `car_trip_status` gardent leurs noms et leurs paramètres (le modèle
 * local les connaît déjà). Quand la personne du tour a un téléphone dans la voiture, ou une route connue
 * (site/guidage-trace.ts), ils passent par ici ; sinon l'ancien chemin (`nives.car_*`, llm/home-tools.ts) reste inchangé.
 *
 * - `car_navigate` : le lieu est trouvé par igor-geo (`car_search` : les lieux d'Igor, la maison, puis le géocodage, près
 *   du téléphone), puis l'action `trajet_aller` part au téléphone du MÊME propriétaire.
 * - `car_add_stop` : l'action `trajet_etape` (3 étapes au plus : le téléphone le dit).
 * - `car_find_nearby {kind, q?}` : le long de la route (`route_le_long`) quand elle est connue, sinon autour du téléphone
 *   (`car_nearby`). La réponse donne au modèle la distance sur la route, le détour, l'autoroute, l'ouverture à l'heure de
 *   passage et le prix. La dernière liste est gardée 10 min, par personne, pour « emmène-moi s'y » (`choice`).
 * - `car_trip_status` : lu sur la dernière trame du téléphone (site/guidage-relais.ts) et la route connue.
 *
 * Rien n'est écrit sur disque ; rien n'est journalisé ici (ni lieu, ni position).
 */

export interface LieuVoiture { nom: string; lat: number; lon: number }

export interface ReponseTelephone { ok: boolean; erreur?: string; message?: string }

/** Ce que le cœur donne à ces outils (branché par site/app-router.ts). */
export interface VoitureDeps {
  /** Le téléphone de cette personne (celui qui est dans la voiture d'abord). */
  telephone(owner: string): { id: string } | undefined;
  dansLaVoiture(deviceId: string): boolean;
  demander(deviceId: string, action: "trajet_aller" | "trajet_etape" | "trajet_arreter", args: Record<string, unknown>): Promise<ReponseTelephone>;
  /** La route connue (site/guidage-trace.ts). */
  trace(owner: string): { points: [number, number][]; destination: LieuVoiture; etapes?: LieuVoiture[] } | undefined;
  /** La dernière trame de guidage de cette personne, fraîche (20 s). */
  trame(owner: string): { guide: boolean; destination?: LieuVoiture & { etapes?: LieuVoiture[] }; reste?: { m: number; s: number; arrivee: number; bouchonsMin?: number; etape?: { nom: string; arrivee: number } }; devant?: Array<{ t: string; m: number; nom: string; prix?: number }> } | undefined;
  /** La dernière position du téléphone. */
  position(deviceId: string): { lat: number; lon: number; speed?: number | null } | undefined;
  /** Un service d'igor-geo (niveau « site »). */
  geo(nom: "route_le_long" | "car_search" | "car_nearby", body: Record<string, unknown>): Promise<unknown>;
  /** L'heure de la maison, HH:MM. */
  heure?(ms: number): string;
  now?: () => number;
}

let deps: VoitureDeps | undefined;
const dernieres = new Map<string, { at: number; lieux: LieuVoiture[] }>();
const LISTE_MS = 10 * 60_000;

export function brancherVoitureTelephone(d: VoitureDeps | undefined): void {
  deps = d;
  dernieres.clear();
}

/** Les genres du long du trajet (igor-geo `le_long.GENRES`) pour un mot de `car_find_nearby`. */
export const GENRE_DE: Record<string, string> = {
  fuel: "carburant", charging: "bornes", rest: "aires", toilets: "toilettes", restaurant: "restos", cafe: "cafes",
  pharmacy: "pharmacies", hospital: "hopitaux", atm: "distributeurs", supermarket: "supermarches", parking: "parkings",
  car_wash: "lavage", car_repair: "garages", bakery: "boulangeries",
};

/** Le téléphone de la personne guide-t-il, ou est-il dans la voiture ? Alors les outils passent par lui. */
export function voitureParTelephone(owner: string | undefined): boolean {
  if (!deps || !owner) return false;
  const tel = deps.telephone(owner);
  return !!tel && (deps.dansLaVoiture(tel.id) || deps.trace(owner) !== undefined);
}

const now = () => (deps?.now ?? Date.now)();
const heure = (ms: number) => (deps?.heure ? deps.heure(ms) : new Date(ms).toTimeString().slice(0, 5));
const nombre = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

function lieuDe(v: unknown): LieuVoiture | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const lat = nombre(o.lat), lon = nombre(o.lon);
  const nom = typeof o.nom === "string" ? o.nom : typeof o.name === "string" ? o.name : "";
  if (lat === undefined || lon === undefined || lat < -90 || lat > 90 || lon < -180 || lon > 180) return undefined;
  return { nom: (nom.trim() || "Lieu").slice(0, 60), lat, lon };
}

function garder(owner: string, lieux: LieuVoiture[]): void {
  dernieres.set(owner, { at: now(), lieux: lieux.slice(0, 15) });
  if (dernieres.size > 100) dernieres.delete(dernieres.keys().next().value as string);
}

function choisi(owner: string, choice: unknown): LieuVoiture | undefined {
  const n = Number(choice);
  const l = dernieres.get(owner);
  if (!l || now() - l.at >= LISTE_MS || !Number.isInteger(n) || n < 1) return undefined;
  return l.lieux[n - 1];
}

const ERREURS: Record<string, string> = {
  hors_ligne: "The phone cannot be reached right now: nothing was done.",
  refuse: "The phone refused: nothing was done.",
  delai: "The phone did not answer in time: nothing was done.",
};

function echec(r: ReponseTelephone): { error: string } {
  return { error: ERREURS[r.erreur ?? ""] ?? `The phone said no${r.message ? ` (${r.message.slice(0, 120)})` : ""}: nothing was done.` };
}

/** Un lieu dit (« la maison », « le Leclerc de Brive ») : les lieux d'igor-geo, près du téléphone. */
async function trouver(owner: string, query: string, d: VoitureDeps): Promise<{ lieu?: LieuVoiture; autres: LieuVoiture[] } | { error: string }> {
  const tel = d.telephone(owner);
  const pos = tel ? d.position(tel.id) : undefined;
  const r = await d.geo("car_search", { query: query.slice(0, 200), limit: 5, ...(pos ? { latitude: pos.lat, longitude: pos.lon } : {}) }).catch(() => undefined) as
    { ok?: boolean; results?: unknown[] } | undefined;
  if (!r || r.ok === false) return { error: "The place search is unavailable right now: nothing was done." };
  const lieux = (r.results ?? []).map(lieuDe).filter((l): l is LieuVoiture => !!l);
  if (!lieux.length) return { error: `Nothing found for « ${query.slice(0, 80)} »: ask the driver to say it another way.` };
  const memeNom = lieux.filter((l) => l.nom.toLowerCase() === lieux[0].nom.toLowerCase());
  if (memeNom.length > 1) {
    garder(owner, memeNom);
    return { autres: memeNom };
  }
  return { lieu: lieux[0], autres: [] };
}

async function aller(owner: string, action: "trajet_aller" | "trajet_etape", input: Record<string, unknown>, d: VoitureDeps): Promise<unknown> {
  const tel = d.telephone(owner);
  if (!tel) return { error: "No phone of the driver can be reached: nothing was done." };
  let lieu: LieuVoiture | undefined;
  const lat = nombre(input.latitude), lon = nombre(input.longitude);
  const query = typeof input.destination === "string" ? input.destination.trim() : typeof input.query === "string" ? input.query.trim() : "";
  if (input.choice != null) {
    lieu = choisi(owner, input.choice);
    if (!lieu) return { error: "That choice is no longer known (the last list is kept 10 minutes): search again." };
  } else if (lat !== undefined && lon !== undefined) {
    lieu = lieuDe({ lat, lon, nom: typeof input.name === "string" ? input.name : "" });
  } else if (query) {
    const t = await trouver(owner, query, d);
    if ("error" in t) return t;
    if (!t.lieu) {
      return { done: false, other_matches: t.autres.map((l, i) => ({ choice: i + 1, name: l.nom })), note: "Several places have this name: list them with their numbers and ASK which one; then call again with choice." };
    }
    lieu = t.lieu;
  } else if (action === "trajet_etape") {
    lieu = choisi(owner, 1);
  }
  if (!lieu) return { error: action === "trajet_aller" ? "Where to? Pass destination, or stop: true." : "Which place? Pass choice, or query." };
  const r = await d.demander(tel.id, action, { lat: lieu.lat, lon: lieu.lon, nom: lieu.nom });
  if (!r.ok) return echec(r);
  return action === "trajet_aller"
    ? { done: true, destination: lieu.nom, note: "The driver's phone now guides there: the route, the distance and the arrival time show on its screen and the car's." }
    : { done: true, stop: lieu.nom, note: "Added as a stop on the phone's guidance (3 stops at most)." };
}

async function navigate(owner: string, input: Record<string, unknown>, d: VoitureDeps): Promise<unknown> {
  if (input.stop === true) {
    const tel = d.telephone(owner);
    if (!tel) return { error: "No phone of the driver can be reached: nothing was done." };
    const r = await d.demander(tel.id, "trajet_arreter", {});
    return r.ok ? { done: true, stopped: true } : echec(r);
  }
  const avoid = Array.isArray(input.avoid) ? input.avoid : [];
  if (avoid.length && input.destination == null && input.choice == null) {
    return { error: "The phone's guidance chooses its route among the routes it proposes: ask the driver to pick the one without tolls or motorways on the phone." };
  }
  return aller(owner, "trajet_aller", input, d);
}

function rond(n: number, pas = 1): number {
  return Math.round(n / pas) * pas;
}

async function chercher(owner: string, input: Record<string, unknown>, d: VoitureDeps): Promise<unknown> {
  const kind = typeof input.kind === "string" && input.kind.trim() ? input.kind.trim().toLowerCase() : "fuel";
  const q = typeof input.q === "string" && input.q.trim() ? input.q.trim().slice(0, 80) : undefined;
  const trace = d.trace(owner);
  const tel = d.telephone(owner);
  const pos = tel ? d.position(tel.id) : undefined;
  const genre = GENRE_DE[kind];
  if (trace && genre) {
    const vitesse = pos?.speed != null && Number.isFinite(pos.speed) ? Math.max(0, Math.min(250, pos.speed * 3.6)) : undefined;
    const r = await d.geo("route_le_long", {
      v: 1, points: trace.points, depart_ms: now(), genres: [genre], max: 5,
      ...(pos ? { position: [pos.lon, pos.lat] } : {}), ...(vitesse !== undefined ? { vitesse_kmh: vitesse } : {}), ...(q ? { q } : {}),
    }).catch(() => undefined) as { ok?: boolean; lieux?: Array<Record<string, unknown>>; degrade?: boolean } | undefined;
    if (!r || r.ok !== true || !Array.isArray(r.lieux)) return { error: "The search along the route is unavailable right now. The guidance itself goes on." };
    const lieux = r.lieux.map((l) => ({ src: l, lieu: lieuDe(l) })).filter((x): x is { src: Record<string, unknown>; lieu: LieuVoiture } => !!x.lieu);
    garder(owner, lieux.map((x) => x.lieu));
    if (!lieux.length) return { guided: true, places: [], note: "Nothing of this kind on the next 150 km of the route, within 1 km of it." };
    return {
      guided: true,
      places: lieux.map(({ src: l }, i) => {
        const along = nombre(l.along_m) ?? 0;
        const passage = nombre(l.passage_ms);
        const prix = l.prix && typeof l.prix === "object" ? Object.fromEntries(Object.entries(l.prix as Record<string, unknown>).filter(([k, v]) => k !== "maj" && typeof v === "number")) : undefined;
        return {
          choice: i + 1, name: l.nom, ...(l.marque ? { brand: l.marque } : {}),
          distance_km: rond(along / 1000, 0.1), ...(passage !== undefined ? { minutes_to_reach: Math.max(0, Math.round((passage - now()) / 60_000)) } : {}),
          detour_min: l.detour_min, on_route: typeof l.detour_min === "number" && l.detour_min <= 1,
          motorway: l.autoroute === true, ...(l.aire ? { service_area: l.aire } : {}),
          open_when_passing: l.ouvert ?? null, ...(l.ferme_a ? { closes_at: l.ferme_a } : {}), ...(l.ouvre_a ? { opens_at: l.ouvre_a } : {}),
          ...(prix && Object.keys(prix).length ? { prices_eur_per_litre: prix } : {}),
        };
      }),
      ...(r.degrade ? { note: "Found through a backup source: the list may be shorter than usual." } : {}),
    };
  }
  if (!pos) return { error: "Where the car is is not known yet (the phone has not given its position)." };
  const r = await d.geo("car_nearby", { kind, count: 5, latitude: pos.lat, longitude: pos.lon }).catch(() => undefined) as
    { ok?: boolean; places?: Array<Record<string, unknown>>; error?: string } | undefined;
  if (!r || r.ok === false || !Array.isArray(r.places)) return { error: r?.error ?? "The search is unavailable right now." };
  let places = r.places;
  if (q) {
    const plie = (s: unknown) => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    places = places.filter((p) => plie(p.name).includes(plie(q)) || plie(p.brand).includes(plie(q)));
  }
  garder(owner, places.map(lieuDe).filter((l): l is LieuVoiture => !!l));
  return { guided: false, places: places.map((p, i) => ({ ...p, choice: i + 1 })) };
}

/** Les genres que l'autoradio peut demander (croquis 157, planche B) : Carburant, Bornes, Aires, Pause. */
export const GENRES_AUTORADIO = new Set(["carburant", "bornes", "aires", "boulangeries", "restos", "cafes", "toilettes"]);

const LIEUX_AUTORADIO = 60;

/**
 * « Sur le trajet » à l'autoradio (planche B) : il n'a pas la route, le cœur cherche sur celle du téléphone de la même
 * personne, les fermés compris (l'écran les estompe : croquis 248). La réponse d'igor-geo est rendue telle quelle (déjà lue et bornée
 * là-bas), 60 lieux au plus (un trajet en ville en a vite vingt) ; la liste est gardée pour « emmène-moi s'y ».
 */
export async function leLongAutoradio(owner: string, genres: string[]): Promise<{ ok: true; lieux: unknown[]; degrade: boolean; tronque: boolean } | { ok: false; error: string }> {
  const d = deps;
  if (!d) return { ok: false, error: "indisponible" };
  const trace = d.trace(owner);
  if (!trace) return { ok: false, error: "pas de guidage" };
  const tel = d.telephone(owner);
  const pos = tel ? d.position(tel.id) : undefined;
  const vitesse = pos?.speed != null && Number.isFinite(pos.speed) ? Math.max(0, Math.min(250, pos.speed * 3.6)) : undefined;
  const r = await d.geo("route_le_long", {
    v: 1, points: trace.points, depart_ms: now(), genres: [...new Set(genres)].filter((g) => GENRES_AUTORADIO.has(g)).slice(0, 6),
    ouvert_au_passage: false, max: LIEUX_AUTORADIO,
    ...(pos ? { position: [pos.lon, pos.lat] } : {}), ...(vitesse !== undefined ? { vitesse_kmh: vitesse } : {}),
  }).catch(() => undefined) as { ok?: boolean; lieux?: unknown[]; degrade?: boolean; tronque?: boolean } | undefined;
  if (!r || r.ok !== true || !Array.isArray(r.lieux)) return { ok: false, error: "indisponible" };
  const lieux = r.lieux.slice(0, LIEUX_AUTORADIO);
  garder(owner, lieux.map(lieuDe).filter((l): l is LieuVoiture => !!l));
  return { ok: true, lieux, degrade: r.degrade === true, tronque: r.tronque === true };
}

function statut(owner: string, d: VoitureDeps): unknown {
  const t = d.trame(owner);
  const trace = d.trace(owner);
  if (!t?.guide && !trace) return { guided: false, note: "The phone is not guiding the car right now." };
  const out: Record<string, unknown> = { guided: true };
  const dest = t?.destination ?? trace?.destination;
  if (dest) out.destination = dest.nom;
  const etapes = t?.destination?.etapes ?? trace?.etapes;
  if (etapes?.length) out.stops = etapes.map((e) => e.nom);
  if (t?.reste) {
    out.km_left = rond(t.reste.m / 1000, 0.1);
    out.minutes_left = Math.round(t.reste.s / 60);
    out.arrival = heure(t.reste.arrivee);
    if (t.reste.bouchonsMin) out.jam_delay_min = t.reste.bouchonsMin;
    if (t.reste.etape) out.next_stop = { name: t.reste.etape.nom, arrival: heure(t.reste.etape.arrivee) };
  }
  const QUOI: Record<string, string> = { p: "toll", j: "jam", f: "fuel", w: "weather", e: "stop", c: "town", i: "road_alert", a: "service_area" };
  const devant = (t?.devant ?? []).filter((p) => p.m >= 0 && QUOI[p.t]).slice(0, 6);
  if (devant.length) out.ahead = devant.map((p) => ({ what: QUOI[p.t], name: p.nom, km: rond(p.m / 1000, 0.1), ...(p.prix !== undefined ? { price: p.prix } : {}) }));
  return out;
}

/** Un outil de la voiture, par le téléphone de `owner` (voitureParTelephone(owner) vrai). */
export async function executerVoiture(owner: string, name: string, input: Record<string, unknown>): Promise<unknown> {
  const d = deps;
  if (!d) return { error: "The car is not set up." };
  switch (name) {
    case "car_navigate": return navigate(owner, input, d);
    case "car_add_stop": return aller(owner, "trajet_etape", input, d);
    case "car_find_nearby": return chercher(owner, input, d);
    case "car_trip_status": return statut(owner, d);
  }
  return { error: `Unknown tool: ${name}` };
}
