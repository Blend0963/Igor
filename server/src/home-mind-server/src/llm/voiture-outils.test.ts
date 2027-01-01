import { afterEach, describe, expect, it } from "vitest";
import { brancherVoitureTelephone, executerVoiture, leLongAutoradio, voitureParTelephone, type VoitureDeps } from "./voiture-outils.js";
import { filterTools, toolRefusal } from "./tool-policy.js";
import { handleHomeTool } from "./home-tools.js";
import { deviceAskRequest } from "./device-ask.js";

const NOW = 1_800_000_000_000;

function monde(options: Partial<Omit<VoitureDeps, "trace">> & { aBord?: boolean; trace?: boolean } = {}) {
  const { aBord, trace, ...o } = options;
  const demandes: Array<{ id: string; action: string; args: Record<string, unknown> }> = [];
  const geo: Array<{ nom: string; body: Record<string, unknown> }> = [];
  const deps: VoitureDeps = {
    telephone: (owner) => (owner === "zoe" ? { id: "tel1" } : undefined),
    dansLaVoiture: () => aBord ?? true,
    demander: async (id, action, args) => { demandes.push({ id, action, args }); return { ok: true }; },
    trace: () => (trace ? { points: [[2.0, 48.5], [2.8, 48.5]], destination: { nom: "Brive", lat: 45.15, lon: 1.53 } } : undefined),
    trame: () => undefined,
    position: () => ({ lat: 48.5, lon: 2.1, speed: 25 }),
    geo: async (nom, body) => {
      geo.push({ nom, body });
      if (nom === "car_search") return { ok: true, results: [{ name: "Leclerc Brive", lat: 45.16, lon: 1.52 }, { name: "Leclerc Tulle", lat: 45.27, lon: 1.77 }] };
      if (nom === "route_le_long") {
        return { ok: true, degrade: false, lieux: [
          { nom: "Total Access", marque: "TotalEnergies", lat: 48.5005, lon: 2.135, along_m: 9960, detour_min: 0, autoroute: false, ouvert: true, passage_ms: NOW + 7 * 60_000, prix: { gazole: 1.79, maj: "x" } },
          { nom: "Shell", lat: 48.501, lon: 2.4, along_m: 29_500, detour_min: 3.2, autoroute: true, aire: "Aire de la Forêt", ouvert: false, ouvre_a: "demain 06:00", passage_ms: NOW + 20 * 60_000 },
        ] };
      }
      return { ok: true, places: [{ name: "McDonald's", brand: "McDonald's", lat: 48.6, lon: 2.2 }, { name: "Quick", lat: 48.61, lon: 2.21 }] };
    },
    heure: () => "14:05",
    now: () => NOW,
    ...o,
  };
  brancherVoitureTelephone(deps);
  return { demandes, geo };
}

afterEach(() => brancherVoitureTelephone(undefined));

describe("les outils de la voiture par le téléphone (croquis 157, § 4.3)", () => {
  it("passent par le téléphone seulement quand il est dans la voiture ou qu'une route est connue", () => {
    monde({ aBord: false });
    expect(voitureParTelephone("zoe")).toBe(false);
    expect(voitureParTelephone(undefined)).toBe(false);
    monde({ aBord: false, trace: true });
    expect(voitureParTelephone("zoe")).toBe(true);
    monde();
    expect(voitureParTelephone("leo")).toBe(false); // pas de téléphone à lui
  });

  it("car_find_nearby cherche le long de la route et dit plus qu'avant ; « emmène-moi s'y » ajoute une étape", async () => {
    const m = monde({ trace: true });
    const r = await executerVoiture("zoe", "car_find_nearby", { kind: "fuel", q: "Total" }) as { guided: boolean; places: Array<Record<string, unknown>> };
    expect(m.geo[0].nom).toBe("route_le_long");
    expect(m.geo[0].body).toMatchObject({ v: 1, genres: ["carburant"], max: 5, q: "Total", position: [2.1, 48.5], vitesse_kmh: 90, depart_ms: NOW });
    expect(r.guided).toBe(true);
    expect(r.places[0]).toMatchObject({ choice: 1, name: "Total Access", distance_km: 10, minutes_to_reach: 7, on_route: true, open_when_passing: true, prices_eur_per_litre: { gazole: 1.79 } });
    expect(r.places[1]).toMatchObject({ motorway: true, service_area: "Aire de la Forêt", open_when_passing: false, opens_at: "demain 06:00" });
    const s = await executerVoiture("zoe", "car_add_stop", { choice: 1 });
    expect(s).toMatchObject({ done: true, stop: "Total Access" });
    expect(m.demandes).toEqual([{ id: "tel1", action: "trajet_etape", args: { lat: 48.5005, lon: 2.135, nom: "Total Access" } }]);
  });

  it("sans route, cherche autour du téléphone et filtre l'enseigne", async () => {
    const m = monde();
    const r = await executerVoiture("zoe", "car_find_nearby", { kind: "restaurant", q: "mcdo" }) as { guided: boolean; places: Array<Record<string, unknown>> };
    expect(m.geo[0]).toMatchObject({ nom: "car_nearby", body: { kind: "restaurant", latitude: 48.5, longitude: 2.1 } });
    expect(r.guided).toBe(false);
    const r2 = await executerVoiture("zoe", "car_find_nearby", { kind: "restaurant", q: "Quick" }) as { places: Array<Record<string, unknown>> };
    expect(r2.places.map((p) => p.name)).toEqual(["Quick"]);
    await executerVoiture("zoe", "car_navigate", { choice: 1 });
    expect(m.demandes.at(-1)).toEqual({ id: "tel1", action: "trajet_aller", args: { lat: 48.61, lon: 2.21, nom: "Quick" } });
  });

  it("car_navigate trouve le lieu, demande lequel quand plusieurs portent le même nom, arrête le guidage", async () => {
    const m = monde();
    const r = await executerVoiture("zoe", "car_navigate", { destination: "Leclerc Brive" });
    expect(r).toMatchObject({ done: true, destination: "Leclerc Brive" });
    expect(m.demandes[0]).toMatchObject({ action: "trajet_aller", args: { nom: "Leclerc Brive" } });
    expect(m.geo[0].body).toMatchObject({ query: "Leclerc Brive", latitude: 48.5, longitude: 2.1 });
    brancherVoitureTelephone(undefined);
    const m2 = monde({ geo: async () => ({ ok: true, results: [{ name: "Gare", lat: 1, lon: 1 }, { name: "gare", lat: 2, lon: 2 }] }) });
    const r2 = await executerVoiture("zoe", "car_navigate", { destination: "la gare" }) as { done: boolean; other_matches: unknown[] };
    expect(r2.done).toBe(false);
    expect(r2.other_matches).toHaveLength(2);
    expect(m2.demandes).toEqual([]);
    expect(await executerVoiture("zoe", "car_navigate", { stop: true })).toEqual({ done: true, stopped: true });
    expect(m2.demandes.at(-1)?.action).toBe("trajet_arreter");
  });

  it("un téléphone qui refuse ou ne répond pas : rien n'est fait, et le modèle le sait", async () => {
    monde({ demander: async () => ({ ok: false, erreur: "hors_ligne" }) });
    expect(await executerVoiture("zoe", "car_navigate", { latitude: 45, longitude: 1, name: "X" })).toEqual({ error: expect.stringContaining("nothing was done") });
    expect(await executerVoiture("zoe", "car_add_stop", { choice: 3 })).toEqual({ error: expect.stringContaining("no longer known") });
  });

  it("car_trip_status lit la trame et la route", async () => {
    monde({
      trace: true,
      trame: () => ({ guide: true, destination: { nom: "Brive", lat: 45.15, lon: 1.53 }, reste: { m: 123_456, s: 4_500, arrivee: NOW + 4_500_000, bouchonsMin: 6 },
        devant: [{ t: "p", m: 12_000, nom: "Péage de Saint-Arnoult", prix: 4.6 }, { t: "x", m: 1, nom: "?" }] }),
    });
    expect(await executerVoiture("zoe", "car_trip_status", {})).toEqual({
      guided: true, destination: "Brive", km_left: 123.5, minutes_left: 75, arrival: "14:05", jam_delay_min: 6,
      ahead: [{ what: "toll", name: "Péage de Saint-Arnoult", km: 12, price: 4.6 }],
    });
    monde();
    expect(await executerVoiture("zoe", "car_trip_status", {})).toMatchObject({ guided: false });
  });

  it("l'ancien chemin reste quand le téléphone ne guide pas", async () => {
    monde({ aBord: false });
    let appele = "";
    const ha = { callService: async (_d: string, s: string) => { appele = s; return { service_response: { ok: true } }; } } as never;
    await handleHomeTool(ha, "car_find_nearby", { kind: "fuel" }, { voiturePour: "zoe" });
    expect(appele).toBe("car_nearby");
    monde({ trace: true });
    appele = "";
    await handleHomeTool(ha, "car_find_nearby", { kind: "fuel" }, { voiturePour: "zoe" });
    expect(appele).toBe("");
  });
});

describe("« Sur le trajet » à l'autoradio (planche B)", () => {
  it("cherche sur la route du téléphone, les fermés compris, 60 au plus, et garde la liste pour « emmène-moi s'y »", async () => {
    const m = monde({ trace: true });
    const r = await leLongAutoradio("zoe", ["carburant", "restos", "inconnu"]);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.lieux).toHaveLength(2);
    expect(m.geo[0].nom).toBe("route_le_long");
    expect(m.geo[0].body).toMatchObject({ v: 1, genres: ["carburant", "restos"], ouvert_au_passage: false, max: 60, position: [2.1, 48.5], vitesse_kmh: 90 });
    await executerVoiture("zoe", "car_add_stop", { choice: 1 });
    expect(m.demandes.at(-1)).toMatchObject({ action: "trajet_etape", args: { nom: "Total Access" } });
  });

  it("sans route ni igor-geo : une erreur courte", async () => {
    monde({ trace: false });
    expect(await leLongAutoradio("zoe", ["aires"])).toEqual({ ok: false, error: "pas de guidage" });
    monde({ trace: true, geo: async () => { throw new Error("x"); } });
    expect(await leLongAutoradio("zoe", ["aires"])).toEqual({ ok: false, error: "indisponible" });
    brancherVoitureTelephone(undefined);
    expect(await leLongAutoradio("zoe", ["aires"])).toEqual({ ok: false, error: "indisponible" });
  });
});

describe("les droits", () => {
  it("un appareil n'a les outils de la voiture que s'il est un autoradio ou le téléphone de la personne", () => {
    const tools = ["car_navigate", "car_find_nearby", "car_add_stop", "car_trip_status"].map((name) => ({ name }));
    expect(filterTools(tools, { fromDevice: true })).toEqual([]);
    expect(filterTools(tools, { fromDevice: true, voiture: true })).toEqual(tools);
    expect(toolRefusal("car_navigate", {})).toBeUndefined(); // Assist et les fils : l'ancien chemin, inchangé
  });

  it("le tour d'un appareil de la voiture porte la personne", () => {
    const base = { owner: "zoe", deviceId: "d1", text: "trouve une station", prompts: {} };
    expect(deviceAskRequest({ ...base, voiture: true }).voiturePour).toBe("zoe");
    expect(deviceAskRequest(base).voiturePour).toBeUndefined();
  });
});
