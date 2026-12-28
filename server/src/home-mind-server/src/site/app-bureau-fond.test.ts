import { afterEach, describe, expect, it, vi } from "vitest";
import { e, ETATS_MAISON, json, maison, type Maison } from "./app-bureau-maison-test-kit.js";
import { FONDS_PAR_MINUTE, RAYON } from "./app-bureau-fond.js";

const POS = { lat: 43.61, lon: 1.44, accuracy: 9, at: 2_000_000_000_000 };
const DESSIN = { rayon: 450, eau: [], vert: [], bati: [[[0, 0, 5, 0, 5, 5]]], routes: [{ c: 2, p: [0, 0, 9, 9], n: "Rue Inventée" }] };
const ZONE = e("zone.home", "zoning", { latitude: 47.9, longitude: 1.9 });

describe("GET /bureau/fond", () => {
  let m: Maison;
  let appels: { chemin: string; corps: any }[] = [];
  let reponse: { status: number; body: unknown };
  const monter = async (enabled = true) => {
    appels = []; reponse = { status: 200, body: { ok: true, dessin: DESSIN } };
    m = await maison({ geo: { enabled, internal: async (_m: string, chemin: string, _q: string, corps: unknown) => { appels.push({ chemin, corps }); return reponse; } } as never });
    m.etats = [...ETATS_MAISON, ZONE];
  };
  afterEach(() => m.b.close());

  it("réservé au PC administrateur", async () => {
    await monter();
    for (const [role, personne] of [["bureau", "alice"], ["telephone", "alice"], ["tablette", "alice"], ["pc", null]] as const)
      expect((await (await m.b.device(role, "X", personne))("GET", "/bureau/fond?lieu=maison")).status, role).toBe(403);
    expect(appels).toEqual([]);
  });

  it("la maison : zone.home lue côté serveur, sans nom de rue ni coordonnée, gardée un jour", async () => {
    await monter();
    const pc = await m.b.device("pc", "PC", "alice");
    const r = await json(await pc("GET", "/bureau/fond?lieu=maison"));
    expect(r.status).toBe(200);
    expect(appels).toEqual([{ chemin: "/geo/internal/dessin", corps: { lat: 47.9, lon: 1.9, rayon: RAYON.maison } }]);
    expect(r.body.dessin.routes).toEqual([{ c: 2, p: [0, 0, 9, 9] }]);
    expect(JSON.stringify(r.body)).not.toMatch(/47\.9|Inventée/);
    await pc("GET", "/bureau/fond?lieu=maison");
    expect(appels).toHaveLength(1);
    m.etats = [e("zone.home", "zoning", { latitude: 45, longitude: 2 })];
    await pc("GET", "/bureau/fond?lieu=maison");
    expect(appels).toHaveLength(2);
    expect(m.b.journal.join("\n")).not.toMatch(/47\.9|1\.9/);
  });

  it("le téléphone : celui de la personne du PC, jamais celui d'un autre ; relu à chaque fois", async () => {
    await monter();
    const pc = await m.b.device("pc", "PC", "alice");
    // Ce que le bureau rend (son propre essai garde le rôle et la personne) : ici, la personne demandée est celle du PC.
    const lu = vi.spyOn(m.b.bureau, "telephone").mockImplementation((qui) => (qui === "alice" ? { position: POS } : { position: { ...POS, lat: 10 } }) as never);
    const r = await json(await pc("GET", "/bureau/fond?lieu=telephone"));
    expect(r).toEqual({ status: 200, body: { dessin: DESSIN, a: POS.at } });
    expect(lu.mock.calls).toEqual([["alice"]]);
    expect(appels[0].corps).toEqual({ lat: POS.lat, lon: POS.lon, rayon: RAYON.telephone });
    lu.mockReturnValue({ position: null } as never);
    expect((await pc("GET", "/bureau/fond?lieu=telephone")).status).toBe(404);
    lu.mockReturnValue(undefined);
    expect((await pc("GET", "/bureau/fond?lieu=telephone")).status).toBe(404);
    expect(appels).toHaveLength(1);
  });

  it("aucune coordonnée du PC n'est acceptée", async () => {
    await monter();
    const pc = await m.b.device("pc", "PC", "alice");
    for (const q of ["", "?lieu=ailleurs", "?lieu=maison&lat=1&lon=2", "?lieu=maison&lieu=telephone", "?lieu[a]=maison"])
      expect((await pc("GET", `/bureau/fond${q}`)).status, q).toBe(400);
    expect(appels).toEqual([]);
  });

  it("sans carte ni épingle : 404 ; igor-geo ou Home Assistant en panne : 503 ; trop de demandes : 429", async () => {
    await monter();
    const pc = await m.b.device("pc", "PC", "alice");
    for (const faux of [{ status: 503, body: { ok: false } }, { status: 200, body: "x" }, { status: 200, body: { ok: true, dessin: {} } }]) {
      reponse = faux;
      expect((await pc("GET", "/bureau/fond?lieu=maison")).status).toBe(503);
    }
    m.haEnPanne = true;
    expect((await pc("GET", "/bureau/fond?lieu=maison")).status).toBe(503);
    m.haEnPanne = false; m.etats = ETATS_MAISON.filter((x) => x.entity_id !== "zone.home");
    expect((await pc("GET", "/bureau/fond?lieu=maison")).status).toBe(404);
    let dernier = 0;
    for (let i = 0; i < FONDS_PAR_MINUTE; i++) dernier = (await pc("GET", "/bureau/fond?lieu=maison")).status;
    expect(dernier).toBe(429);
    m.b.close(); await monter(false);
    expect((await (await m.b.device("pc", "PC", "alice"))("GET", "/bureau/fond?lieu=maison")).status).toBe(404);
  });
});
