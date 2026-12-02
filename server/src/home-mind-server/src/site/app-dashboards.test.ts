import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import type { DeviceReach } from "../llm/device-turn.js";
import type { Dashboard } from "./router.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, talk: true, read: ["*"], call: [{ services: ["*"], entities: ["*"] }], dashboards: ["igor-admin", "igor-banque"], home: "/igor-admin" },
  { name: "tablette", device: true, views: ["commandes"], dashboards: ["igor-admin"] },
  { name: "autoradio", device: true, talk: true, read: ["sensor.*"], dashboards: ["igor-voiture"] },
] });
const tiles = { type: "custom:igor-tiles-card", tiles: [{ entity: "light.salon", icon: "mdi:ceiling-light" }, { entity: "scene.x", icon: "mdi:inconnue-de-tous" }] };
const DASHBOARDS = new Map<string, Dashboard>([
  ["igor-admin", { title: "Igor", views: [{ path: "commandes", title: "Commandes", cards: [tiles] }, { path: "maison", title: "Maison", icon: "mdi:home", cards: [{ type: "custom:igor-mini-card", entity: "sensor.t" }] }] }],
  ["igor-banque", { title: "Banque", views: [{ path: "comptes", cards: [] }] }],
  ["igor-voiture", { title: "Voiture", views: [{ path: "route", cards: [] }] }],
  ["igor-pc", { title: "PC", views: [{ path: "maison", cards: [] }] }],
]);

describe("the dashboards, and Igor with his cards", () => {
  let b: Bench;
  const reaches: (DeviceReach | undefined)[] = [];
  beforeAll(async () => {
    b = await bench(ROLES, {
      dashboards: async () => DASHBOARDS,
      icon: (name: string) => (name === "mdi:ceiling-light" || name === "mdi:home" ? "M0 0h24v24H0z" : undefined),
      judge: async () => '{"cartes": ["c1"]}',
      askFromDevice: async (_owner: string, _id: string, reach: DeviceReach | undefined) => { reaches.push(reach); return { answer: "C'est fait.", actions: [] }; },
    });
  });
  afterAll(() => b.close());
  const json = async (r: Promise<Response>) => { const res = await r; return { status: res.status, body: (await res.json()) as Record<string, unknown> & unknown[] }; };

  it("lists the role's dashboards only", async () => {
    const phone = await b.device("telephone");
    expect((await json(phone("GET", "/tableaux"))).body).toEqual([{ url_path: "igor-admin", title: "Igor" }, { url_path: "igor-banque", title: "Banque" }]);
  });
  it("a dashboard of another role is 404, like an unknown one", async () => {
    const phone = await b.device("telephone");
    expect((await phone("GET", "/tableau/igor-pc")).status).toBe(404);
    expect((await phone("GET", "/tableau/igor-nulle-part")).status).toBe(404);
  });
  it("icons are resolved, the unknown ones left out", async () => {
    const phone = await b.device("telephone");
    const { body } = await json(phone("GET", "/tableau/igor-admin"));
    expect(body.title).toBe("Igor");
    expect((body.views as unknown[]).length).toBe(2);
    expect(body.icons).toEqual({ "mdi:ceiling-light": "M0 0h24v24H0z", "mdi:home": "M0 0h24v24H0z" });
  });
  it("views are filtered for the tablet", async () => {
    const tab = await b.device("tablette");
    const { body } = await json(tab("GET", "/tableau/igor-admin"));
    expect((body.views as { path: string }[]).map((v) => v.path)).toEqual(["commandes"]);
  });
  it("/me says admin, views, dashboards and home", async () => {
    const phone = await b.device("telephone"), tab = await b.device("tablette");
    expect((await json(phone("GET", "/me"))).body).toMatchObject({ admin: true, views: null, dashboards: ["igor-admin", "igor-banque"], home: "/igor-admin", edit: false });
    expect((await json(tab("GET", "/me"))).body).toMatchObject({ admin: false, views: ["commandes"], dashboards: ["igor-admin"] });
  });
  it("igor answers with cards of the role's dashboards", async () => {
    const phone = await b.device("telephone");
    const { status, body } = await json(phone("POST", "/igor/ask", { text: "allume le salon" }));
    expect(status).toBe(200);
    expect(body.answer).toBe("C'est fait.");
    expect(body.scene).toEqual([tiles]);
  });
  it("the admin's turn is not bounded, the car's stays bounded", async () => {
    reaches.length = 0;
    const phone = await b.device("telephone"), car = await b.device("autoradio");
    await phone("POST", "/igor/ask", { text: "x" });
    await car("POST", "/igor/ask", { text: "x" });
    expect(reaches[0]).toBeUndefined();
    expect(reaches[1]?.mayCall("light.turn_on", ["light.salon"])).toBe(false);
    expect(reaches[1]?.mayRead("sensor.t")).toBe(true);
  });
});
