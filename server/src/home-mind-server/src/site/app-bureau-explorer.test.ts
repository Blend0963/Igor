import { afterEach, describe, expect, it, vi } from "vitest";
import { json, maison, type Maison } from "./app-bureau-maison-test-kit.js";
import { boite, lireLieu, PAR_MINUTE } from "./app-bureau-explorer.js";

const POS = { lat: 43.61, lon: 1.44, accuracy: 9, at: 2_000_000_000_000 };
const JETON = "pk." + "a".repeat(30);
const LIEU = { id: "n12", name: "Musée inventé", subclass: "museum", lat: 43.6, lon: 1.45, d: 270.4, opening_hours: "Mo-Su 09:00-17:00", secret: "x" };
const CENTRE = { lat: 43.6, lon: 1.44 };

describe("/bureau/explorer", () => {
  let m: Maison;
  let appels: { m: string; chemin: string; corps: any }[] = [], proprietaires: unknown[] = [];
  let repondre: (chemin: string, corps: any) => { status: number; body: unknown };
  const monter = async (enabled = true) => {
    appels = []; proprietaires = [];
    repondre = () => ({ status: 200, body: { ok: true } });
    m = await maison({ geo: { enabled, internal: async (me: string, chemin: string, _q: string, corps: unknown, options?: { owner?: string }) => { appels.push({ m: me, chemin, corps }); proprietaires.push([chemin, options?.owner]); return repondre(chemin, corps); } } as never });
    return m.b.device("pc", "PC", "alice");
  };
  afterEach(() => { vi.restoreAllMocks(); m.b.close(); });

  it("réservé au PC administrateur, pour chaque route", async () => {
    await monter();
    for (const [role, personne] of [["bureau", "alice"], ["telephone", "alice"], ["tablette", "alice"], ["pc", null]] as const) {
      const a = await m.b.device(role, "X", personne);
      for (const r of ["carte", "reperes"]) expect((await a("GET", `/bureau/explorer/${r}`)).status, `${role} ${r}`).toBe(403);
      for (const r of ["chercher", "autour", "fiche", "trajet", "telephone"]) expect((await a("POST", `/bureau/explorer/${r}`, {})).status, `${role} ${r}`).toBe(403);
    }
    expect(appels).toEqual([]);
  });

  it("la carte : le jeton public seulement, jamais un jeton secret", async () => {
    const pc = await monter();
    repondre = () => ({ status: 200, body: { ok: true, token: JETON, style: "mapbox://styles/mapbox/standard", autre: 1 } });
    expect(await json(await pc("GET", "/bureau/explorer/carte"))).toEqual({ status: 200, body: { token: JETON, style: "mapbox://styles/mapbox/standard" } });
    for (const token of ["sk." + "a".repeat(30), "", null, "pk.court", JETON + "\n"]) {
      repondre = () => ({ status: 200, body: { ok: true, token } });
      const r = await json(await pc("GET", "/bureau/explorer/carte"));
      expect(r.status, String(token)).toBe(404);
      expect(JSON.stringify(r.body)).not.toContain("sk.");
    }
    repondre = () => ({ status: 200, body: { ok: true, token: JETON, style: "https://ailleurs.example/style" } });
    expect((await json(await pc("GET", "/bureau/explorer/carte"))).body.style).toBe("mapbox://styles/mapbox/standard");
    expect(m.b.journal.join("\n")).not.toContain("pk.");
  });

  it("chercher : autour du centre regardé, réponse réduite", async () => {
    const pc = await monter();
    repondre = () => ({ status: 200, body: { ok: true, source: "x", results: [{ name: "Rue inventée", address: "1 rue", lat: 43.6, lon: 1.4, distance_km: 1.2, cle: "x" }, { name: "", lat: 1, lon: 1 }, { name: "sans place" }] } });
    const r = await json(await pc("POST", "/bureau/explorer/chercher", { q: "rue inv", ...CENTRE }));
    expect(r).toEqual({ status: 200, body: { lieux: [{ nom: "Rue inventée", adresse: "1 rue", lat: 43.6, lon: 1.4, distance: 1200 }] } });
    expect(appels).toEqual([{ m: "POST", chemin: "/geo/call/car_search", corps: { query: "rue inv", limit: 8, latitude: 43.6, longitude: 1.44 } }]);
    expect(m.b.journal.join("\n")).not.toMatch(/rue inv|43\.6/);
  });

  it("autour : la bibliothèque, et sa boîte quand elle est vide", async () => {
    const pc = await monter();
    const corps = { famille: "voir", ...CENTRE, rayon: 1500 };
    repondre = () => ({ status: 200, body: { ok: true, library: "ready", places: [LIEU] } });
    expect((await json(await pc("POST", "/bureau/explorer/autour", corps))).body.lieux).toEqual([{ id: "n12", nom: "Musée inventé", sorte: "museum", lat: 43.6, lon: 1.45, distance: 270, horaires: "Mo-Su 09:00-17:00" }]);
    expect(appels).toHaveLength(1);
    expect(appels[0]!.chemin).toMatch(/^\/geo\/places\/near\?p=43\.60000,1\.44000&r=1500&n=40&s=museum,/);
    repondre = (c) => ({ status: 200, body: c.includes("/near") ? { ok: true, library: "empty", places: [] } : { ok: true, places: [LIEU] } });
    expect((await json(await pc("POST", "/bureau/explorer/autour", corps))).body.lieux).toHaveLength(1);
    expect(appels[2]!.chemin).toMatch(/^\/geo\/places\/box\?bbox=[\d.]+,[\d.]+,[\d.]+,[\d.]+&s=museum,/);
    repondre = () => ({ status: 502, body: { ok: false } });
    expect((await pc("POST", "/bureau/explorer/autour", corps)).status).toBe(503);
  });

  it("le trajet part du téléphone de la personne du PC, lu par le site ; un départ envoyé par le PC est refusé", async () => {
    const pc = await monter();
    const lu = vi.spyOn(m.b.bureau, "telephone").mockImplementation((qui) => (qui === "alice" ? { position: POS } : {}) as never);
    repondre = (_c, b) => (b.mode === "pedestrian" ? { status: 200, body: { ok: true, route: { duration: 300, distance: 370, coords: [[1.44, 43.61], [1.45, 43.6]] } } } : { status: 502, body: {} });
    const vers = { lat: 43.6, lon: 1.45, nom: "Musée inventé" };
    const r = await json(await pc("POST", "/bureau/explorer/trajet", vers));
    expect(r.status).toBe(200);
    expect(r.body.depart).toEqual({ lat: POS.lat, lon: POS.lon, a: POS.at });
    expect(r.body.modes.map((x: any) => [x.mode, x.minutes])).toEqual([["pied", 5]]);
    expect(lu.mock.calls).toEqual([["alice"]]);
    expect((await pc("POST", "/bureau/explorer/trajet", { ...vers, depart: [1, 2] })).status).toBe(400);
    lu.mockImplementation(() => ({ position: null }) as never);
    expect((await json(await pc("POST", "/bureau/explorer/trajet", vers))).body).toEqual({ error: "aucune_position" });
    expect(m.b.journal.join("\n")).not.toMatch(/43\.6|inventé/);
  });

  it("au téléphone : les seuls téléphones de la personne du PC", async () => {
    const pc = await monter();
    const corps = { lat: 43.6, lon: 1.45, nom: "Musée inventé", mode: "pedestrian" };
    expect((await pc("POST", "/bureau/explorer/telephone", corps)).status).toBe(404);
    await m.b.device("telephone", "Tel A", "alice");
    await m.b.device("telephone", "Tel B", "bob");
    const envoi = vi.spyOn(m.b.messages, "destination");
    expect(await json(await pc("POST", "/bureau/explorer/telephone", corps))).toEqual({ status: 200, body: { telephones: 1 } });
    expect(envoi.mock.calls[0]).toEqual(["alice", { value: "pedestrian", nom: "Musée inventé", lat: 43.6, lon: 1.45 }]);
    expect((await pc("POST", "/bureau/explorer/telephone", { ...corps, personne: "bob" })).status).toBe(400);
  });

  it("formes fermées, plafonds, carte absente", async () => {
    let pc = await monter();
    for (const [r, corps] of [["chercher", { q: "a", ...CENTRE }], ["chercher", { q: "abc" }], ["autour", { famille: "secret", ...CENTRE, rayon: 500 }], ["autour", { famille: "voir", ...CENTRE, rayon: 1e6 }],
      ["fiche", { id: "../x" }], ["trajet", { lat: 91, lon: 0, nom: "x" }], ["telephone", { ...CENTRE, nom: "x", mode: "plane" }]] as const)
      expect((await pc("POST", `/bureau/explorer/${r}`, corps)).status, JSON.stringify(corps)).toBe(400);
    expect(appels).toEqual([]);
    for (let i = 0; i < PAR_MINUTE.telephone; i++) await pc("POST", "/bureau/explorer/telephone", {});
    expect((await pc("POST", "/bureau/explorer/telephone", {})).status).toBe(429);
    m.b.close();
    pc = await monter(false);
    expect((await pc("GET", "/bureau/explorer/carte")).status).toBe(503);
  });

  it("les repères : la maison, le travail, la voiture arrêtée, les lieux gardés de la personne du PC", async () => {
    const pc = await monter();
    m.etats.push({ entity_id: "zone.home", state: "0", attributes: { latitude: 43.5, longitude: 1.4 } } as never);
    const garde: Record<string, any> = { "/geo/saved": { ok: true, of: "personne", home: { lat: 1, lon: 2 }, work: { name: "T", lat: 43.7, lon: 1.5 }, places: [{ id: "a1", name: "Club inventé", lat: 43.4, lon: 1.3, address: "3 rue X" }, { name: "", lat: 1, lon: 1 }, { name: "sans place" }] },
      "/geo/car/parked": { ok: true, tracker: "autoradio", lat: 43.55, lon: 1.41, since: "2033-05-18T03:33:20+00:00", moving: false } };
    repondre = (c) => ({ status: 200, body: garde[c] });
    expect(await json(await pc("GET", "/bureau/explorer/reperes"))).toEqual({ status: 200, body: {
      maison: { lat: 43.5, lon: 1.4 }, travail: { lat: 43.7, lon: 1.5 }, voiture: { lat: 43.55, lon: 1.41, depuis: 2_000_000_000_000 }, lieux: [{ nom: "Club inventé", lat: 43.4, lon: 1.3, adresse: "3 rue X" }] } });
    expect(proprietaires).toEqual([["/geo/saved", "alice"], ["/geo/car/parked", undefined]]);
    expect(m.b.journal.join("\n")).not.toMatch(/43\.[4-7]|inventé/);
    // En route : pas de voiture. Une source muette manque, les autres restent ; sans maison dans Home Assistant, celle qui est gardée.
    garde["/geo/car/parked"].moving = true; m.haEnPanne = true;
    expect((await json(await pc("GET", "/bureau/explorer/reperes"))).body).toMatchObject({ maison: { lat: 1, lon: 2 }, voiture: null });
    repondre = () => { throw new Error("muet"); };
    expect(await json(await pc("GET", "/bureau/explorer/reperes"))).toEqual({ status: 200, body: { maison: null, travail: null, voiture: null, lieux: [] } });
    expect((await pc("GET", "/bureau/explorer/reperes?personne=bob")).status).toBe(400);
  });

  it("la fiche : horaires, téléphone, adresse ; rien d'autre", async () => {
    const pc = await monter();
    repondre = () => ({ status: 200, body: { ok: true, place: { opening_hours: "24/7", "contact:phone": "01", "addr:housenumber": "3", "addr:street": "rue Inventée", "addr:city": "Ville", website: "https://x" } } });
    expect(await json(await pc("POST", "/bureau/explorer/fiche", { id: "n12" }))).toEqual({ status: 200, body: { horaires: "24/7", telephone: "01", adresse: "3 rue Inventée, Ville" } });
    repondre = () => ({ status: 200, body: { ok: false, place: null } });
    expect((await pc("POST", "/bureau/explorer/fiche", { id: "n12" })).status).toBe(404);
  });

  it("lireLieu et boite", () => {
    expect(lireLieu({ name: "a\u0000b", lat: 1, lon: 2, id: "../" })).toEqual({ nom: "a b", lat: 1, lon: 2 });
    expect(lireLieu({ name: "x", lat: "1", lon: 2 })).toBeUndefined();
    expect(boite(0, 0, 1113.2)).toBe("-0.01000,-0.01000,0.01000,0.01000");
  });
});
