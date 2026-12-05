import { describe, expect, it } from "vitest";
import { lieuSources, metres, mots } from "./lieu-sources.js";
import { PhraseQuota } from "./phrase.js";
import type { LieuDemandeur, LieuFaits } from "./phrase-lieu.js";
import type { SiteContexte } from "../site/contexte.js";
import type { Fact } from "../memory/types.js";

const MOI: LieuDemandeur = { cle: "device:abc", personne: "proprietaire", partage: false, court: false, carte: "tout" };
const lieu = (more: Partial<LieuFaits> = {}): LieuFaits => ({ id: "n1", nom: "Lieu", lat: 48.9, lon: 2.3, ...more });
/** Vendredi 4 décembre 2026, 18 h 40 à Paris. */
const NOW = Date.UTC(2026, 11, 4, 17, 40);

interface Faux {
  geo?: (method: string, path: string, body?: unknown) => { status: number; body: unknown };
  states?: Array<{ entity_id: string; state: string; attributes: Record<string, unknown> }>;
  call?: (domain: string, service: string, ids: string[], data: Record<string, unknown>) => unknown;
  facts?: Array<Pick<Fact, "content" | "category">>;
  env?: Record<string, string>;
}
function site(f: Faux = {}) {
  const asked: Array<{ method: string; path: string; who: string; body?: unknown }> = [];
  const called: Array<{ domain: string; service: string; ids: string[]; data: Record<string, unknown>; want?: boolean }> = [];
  const remembered: Array<{ user: string; context?: string }> = [];
  const contexte = {
    env: f.env ?? {}, haUrl: "http://ha.invalid", roles: [],
    ha: {
      states: async () => (f.states ?? []).map((s) => ({ ...s, last_changed: "", last_updated: "" })),
      call: async (domain: string, service: string, ids: string[], data: Record<string, unknown>, want?: boolean) => { called.push({ domain, service, ids, data, want }); return f.call?.(domain, service, ids, data); },
    },
    ...(f.geo ? { geo: { enabled: true, internal: async (method: string, path: string, who: string, body?: unknown) => { asked.push({ method, path, who, body }); return f.geo!(method, path, body); } } } : {}),
    ...(f.facts ? { memory: { getFactsWithinTokenLimit: async (user: string, _max: number, context?: string) => { remembered.push({ user, context }); return f.facts as Fact[]; } } } : {}),
    oneShot: () => undefined, phraseQuota: new PhraseQuota(), timeZone: async () => "Europe/Paris", log: () => {},
  } as unknown as SiteContexte;
  return { sources: lieuSources(contexte, { now: () => NOW }), asked, called, remembered };
}

describe("les sources de faits du lieu touché", () => {
  it("ne fournit que ce que le site a : sans igor-geo, sans mémoire, sans réglage, ces sources sont absentes", () => {
    expect(Object.keys(site().sources).sort()).toEqual(["horaires", "pluie"]);
    expect(Object.keys(site({ geo: () => ({ status: 200, body: {} }), facts: [], env: { LIEU_COURSES_ENTITY: "todo.courses", LIEU_AGENDA_ENTITY: "calendar.maison" } }).sources).sort())
      .toEqual(["agenda", "carburant", "courses", "departs", "gouts", "horaires", "pluie", "trajet"]);
    // Un réglage qui n'est pas une entité de la bonne sorte est ignoré.
    expect(Object.keys(site({ env: { LIEU_COURSES_ENTITY: "light.salon", LIEU_AGENDA_ENTITY: "calendar.x; drop" } }).sources).sort()).toEqual(["horaires", "pluie"]);
  });

  it("horaires : calculés à l'heure de la maison ; rien sans étiquette ou dans le doute", async () => {
    const { sources } = site();
    expect(await sources.horaires!(lieu({ tags: { opening_hours: "Mo-Su 09:00-19:00" } }), MOI)).toBe("Ferme bientôt : dans 20 min (à 19 h).");
    expect(await sources.horaires!(lieu(), MOI)).toBeUndefined();
    expect(await sources.horaires!(lieu({ tags: { opening_hours: "Mo-Su 09:00-19:00; PH off" } }), MOI)).toBeUndefined();
  });

  it("départs : pour un arrêt seulement, trois au plus, demandés à igor-geo par le site lui-même", async () => {
    const deps = [{ mode: "RER", line: "A", direction: "Cergy", min: 4, delay: 0 }, { mode: "Bus", line: "30", direction: "Gare", min: 0 }, { mode: "TER", line: "", direction: "Rouen", min: 31, delay: 5 }, { mode: "Bus", line: "9", direction: "Loin", min: 50 }, { min: "x" }];
    const s = site({ geo: () => ({ status: 200, body: { ok: true, enabled: true, departures: deps } }) });
    expect(await s.sources.departs!(lieu({ sous_classe: "station", nom: "Gare d'Igor" }), MOI))
      .toBe("Prochains départs ici : RER A vers Cergy dans 4 min ; Bus 30 vers Gare à quai ; TER vers Rouen dans 31 min (retard de 5 min).");
    expect(s.asked).toEqual([{ method: "GET", path: "/geo/transit?lat=48.90000&lon=2.30000&name=Gare%20d'Igor", who: "site:lieu", body: undefined }]);
    expect(await s.sources.departs!(lieu({ sous_classe: "restaurant" }), MOI)).toBeUndefined();
    expect(s.asked).toHaveLength(1);
    for (const body of [{ ok: false, enabled: true, error: "x" }, { ok: true, enabled: false }, { ok: true, departures: [] }, null]) {
      expect(await site({ geo: () => ({ status: 200, body }) }).sources.departs!(lieu({ sous_classe: "bus_stop" }), MOI)).toBeUndefined();
    }
    expect(await site({ geo: () => ({ status: 502, body: { ok: true, departures: deps } }) }).sources.departs!(lieu({ sous_classe: "bus_stop" }), MOI)).toBeUndefined();
  });

  it("carburant : les prix de la station du relevé à moins de 150 m, sinon rien", async () => {
    const stations = [{ lat: 48.95, lon: 2.3, prices: { gazole: 1.5 } }, { lat: 48.9004, lon: 2.3, prices: { gazole: 1.689, e10: 1.729, sp98: 99 }, rupture: { e85: "temporaire" } }];
    const s = site({ geo: () => ({ status: 200, body: { ok: true, stations } }) });
    expect(await s.sources.carburant!(lieu({ sous_classe: "fuel" }), MOI))
      .toBe("Prix relevés à cette station (flux officiel des prix des carburants) : gazole 1,689 €, SP95-E10 1,729 € ; en rupture : E85.");
    expect(s.asked[0]).toEqual({ method: "POST", path: "/geo/call/car_fuel", who: "site:lieu", body: { latitude: 48.9, longitude: 2.3, radius_km: 0.5 } });
    expect(await s.sources.carburant!(lieu({ sous_classe: "fuel", lat: 48.0 }), MOI)).toBeUndefined();
    expect(await s.sources.carburant!(lieu({ sous_classe: "parking" }), MOI)).toBeUndefined();
  });

  it("trajet : le lieu est la destination, ou tout près ; jamais le nom de la destination", async () => {
    const s = site({ geo: () => ({ status: 200, body: { destination: "48.9,2.3;Chez Mamie", parsed: { lat: 48.9, lon: 2.3, name: "Chez Mamie", via: [] } } }) });
    expect(await s.sources.trajet!(lieu(), MOI)).toBe("Ce lieu est la destination du trajet en cours.");
    expect(await s.sources.trajet!(lieu({ lat: 48.92 }), MOI)).toBe("Un trajet est en cours : ce lieu est à environ 2 km de sa destination.");
    expect(await s.sources.trajet!(lieu({ lat: 49.5 }), MOI)).toBeUndefined();
    expect(await site({ geo: () => ({ status: 200, body: { destination: "", parsed: null } }) }).sources.trajet!(lieu(), MOI)).toBeUndefined();
    // La destination est du niveau « tout » de la carte : sans lui, elle n'est même pas demandée.
    const avant = s.asked.length;
    for (const carte of ["carte", "none"] as const) expect(await s.sources.trajet!(lieu(), { ...MOI, carte })).toBeUndefined();
    expect(s.asked).toHaveLength(avant);
  });

  it("pluie : un lieu de plein air, près de la maison, s'il pleut ou va pleuvoir", async () => {
    const maison = { entity_id: "zone.home", state: "1", attributes: { latitude: 48.95, longitude: 2.3 } };
    const meteo = (state: string) => ({ entity_id: "weather.maison", state, attributes: {} });
    const parc = lieu({ sous_classe: "park" });
    expect(await site({ states: [maison, meteo("rainy")] }).sources.pluie!(parc, MOI)).toBe("Il pleut ou il neige en ce moment dans le secteur (météo de la maison).");
    const prevu = site({ states: [maison, meteo("cloudy")], call: () => ({ "weather.maison": { forecast: [{ condition: "cloudy", precipitation: 0 }, { condition: "cloudy", precipitation: 1.2 }] } }) });
    expect(await prevu.sources.pluie!(parc, MOI)).toBe("De la pluie est annoncée dans les trois prochaines heures dans le secteur (météo de la maison).");
    expect(prevu.called).toEqual([{ domain: "weather", service: "get_forecasts", ids: ["weather.maison"], data: { type: "hourly" }, want: true }]);
    // Sec, loin de la maison, maison inconnue, lieu couvert : rien (et rien n'est demandé pour un lieu couvert).
    expect(await site({ states: [maison, meteo("sunny")], call: () => ({ "weather.maison": { forecast: [{ condition: "sunny" }, {}, {}, { condition: "rainy" }] } }) }).sources.pluie!(parc, MOI)).toBeUndefined();
    expect(await site({ states: [maison, meteo("rainy")] }).sources.pluie!(lieu({ sous_classe: "park", lat: 45 }), MOI)).toBeUndefined();
    expect(await site({ states: [meteo("rainy")] }).sources.pluie!(parc, MOI)).toBeUndefined();
    expect(await site({ states: [maison, meteo("rainy")] }).sources.pluie!(lieu({ sous_classe: "museum" }), MOI)).toBeUndefined();
  });

  it("goûts : trois préférences au plus, qui parlent de ce genre de lieu, de la personne seulement", async () => {
    const facts = [{ content: "Aime beaucoup les sushis", category: "preference" as const }, { content: "Préfère le thé au café", category: "preference" as const },
      { content: "Habite près du restaurant de sushis", category: "identity" as const }, { content: "N'aime pas les restaurants bruyants", category: "preference" as const }];
    const s = site({ facts });
    expect(await s.sources.gouts!(lieu({ sous_classe: "restaurant", nom: "Sakura", tags: { cuisine: "sushi;japanese" } }), MOI))
      .toBe("Ce qu'Igor sait des goûts de la personne : Aime beaucoup les sushis ; N'aime pas les restaurants bruyants.");
    expect(await s.sources.gouts!(lieu({ sous_classe: "cafe", nom: "Le Comptoir" }), MOI)).toBe("Ce qu'Igor sait des goûts de la personne : Préfère le thé au café.");
    expect(s.remembered[0].user).toBe("proprietaire");
    expect(await s.sources.gouts!(lieu({ sous_classe: "pharmacy", nom: "Pharmacie" }), MOI)).toBeUndefined();
    const avant = s.remembered.length;
    expect(await s.sources.gouts!(lieu({ sous_classe: "restaurant" }), { ...MOI, personne: undefined })).toBeUndefined();
    expect(s.remembered).toHaveLength(avant);
    expect([...mots("Crêperie d'Été, thé")]).toEqual(["creperie"]);
  });

  it("courses : devant un commerce, le nombre d'articles, jamais les articles", async () => {
    const s = site({ env: { LIEU_COURSES_ENTITY: "todo.courses" }, call: () => ({ "todo.courses": { items: [{ summary: "pain secret", status: "needs_action" }, { summary: "lait", status: "needs_action" }] } }) });
    const said = await s.sources.courses!(lieu({ sous_classe: "supermarket" }), MOI);
    expect(said).toBe("La liste de courses de la maison compte 2 articles à acheter.");
    expect(s.called).toEqual([{ domain: "todo", service: "get_items", ids: ["todo.courses"], data: { status: "needs_action" }, want: true }]);
    expect(await s.sources.courses!(lieu({ sous_classe: "museum" }), MOI)).toBeUndefined();
    expect(await site({ env: { LIEU_COURSES_ENTITY: "todo.courses" }, call: () => ({ "todo.courses": { items: [] } }) }).sources.courses!(lieu({ sous_classe: "bakery" }), MOI)).toBeUndefined();
  });

  it("agenda : « dans N min », jamais le titre ; ni une journée entière, ni un rendez-vous commencé", async () => {
    const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
    const events = [{ start: "2026-12-04", end: "2026-12-05", summary: "Anniversaire secret" }, { start: at(-10), end: at(50), summary: "En cours" }, { start: at(95), summary: "Dentiste" }, { start: at(35), summary: "Notaire" }];
    const s = site({ env: { LIEU_AGENDA_ENTITY: "calendar.maison" }, call: () => ({ "calendar.maison": { events } }) });
    expect(await s.sources.agenda!(lieu(), MOI)).toBe("La personne a un rendez-vous dans 35 min.");
    expect(s.called[0]).toMatchObject({ domain: "calendar", service: "get_events", ids: ["calendar.maison"], want: true });
    expect(await site({ env: { LIEU_AGENDA_ENTITY: "calendar.maison" }, call: () => ({ "calendar.maison": { events: events.slice(0, 2) } }) }).sources.agenda!(lieu(), MOI)).toBeUndefined();
  });

  it("mesure une distance", () => {
    expect(Math.round(metres({ lat: 48.9, lon: 2.3 }, { lat: 48.91, lon: 2.3 }))).toBe(1112);
  });
});
