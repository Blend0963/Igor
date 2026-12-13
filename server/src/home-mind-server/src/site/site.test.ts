import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import type { Request } from "express";
import { parseRoles, roleOf, canRead, canCall, matches } from "./roles.js";
import { identityOf } from "./identity.js";
import { createSiteRouter, type SiteState } from "./router.js";
import { liveDashboards, mdiIcon } from "./dashboards.js";
import { createHaAsk } from "./ha-ws.js";
import { catalogue, parsePick } from "./scene.js";
import { PhraseQuota, type PhraseRequest } from "../llm/phrase.js";

const ROLES = parseRoles({
  roles: [
    { name: "mur", users: ["mur"], read: ["sensor.*", "light.salon"], pages: ["mur"] },
    {
      name: "invite",
      groups: ["invites"],
      read: ["light.salon"],
      call: [{ services: ["light.turn_on", "light.turn_off"], entities: ["light.salon"] }],
      pages: ["commandes"],
    },
    {
      name: "famille",
      groups: ["famille"],
      read: ["light.*", "cover.*", "sensor.*"],
      call: [
        { services: ["light.*"], entities: ["light.*"] },
        { services: ["cover.open_cover", "cover.close_cover"], entities: ["cover.*"] },
      ],
      pages: ["fil", "commandes"],
    },
  ],
});

const req = (headers: Record<string, string | string[]>, remoteAddress = "10.0.0.5") => ({ headers, socket: { remoteAddress } }) as unknown as Request;

describe("roles", () => {
  it("matches exact ids, whole domains and the star, nothing looser", () => {
    expect(matches(["light.salon"], "light.salon")).toBe(true);
    expect(matches(["light.salon"], "light.salon_2")).toBe(false);
    expect(matches(["light.*"], "light.cuisine")).toBe(true);
    expect(matches(["light.*"], "lights.cuisine")).toBe(false);
    expect(matches(["*"], "lock.entree")).toBe(true);
    expect(matches(["*"], "not an id")).toBe(false);
    expect(matches([], "light.salon")).toBe(false);
  });

  it("matches ids that begin alike, within one domain", () => {
    expect(matches(["light.browser_mod_*"], "light.browser_mod_00431c8_screen")).toBe(true);
    expect(matches(["light.browser_mod_*"], "light.salon")).toBe(false);
    expect(matches(["light.browser_mod_*"], "switch.browser_mod_x")).toBe(false);
    expect(matches(["light.*"], "lightx.salon")).toBe(false);
  });

  it("takes back what a role excepts, for reading and calling alike", () => {
    const [role] = parseRoles({
      roles: [{ name: "r", groups: ["g"], read: ["light.*"], except: ["light.browser_mod_*", "light.cave"], call: [{ services: ["light.toggle"], entities: ["light.*"] }] }],
    });
    expect(canRead(role, "light.salon")).toBe(true);
    expect(canRead(role, "light.browser_mod_1_screen")).toBe(false);
    expect(canRead(role, "light.cave")).toBe(false);
    expect(canCall(role, "light.toggle", ["light.salon"])).toBe(true);
    expect(canCall(role, "light.toggle", ["light.browser_mod_1_screen"])).toBe(false);
    expect(canCall(role, "light.toggle", ["light.salon", "light.cave"])).toBe(false);
  });

  it("finds a role by user first, then by group, else none", () => {
    expect(roleOf(ROLES, { user: "mur", groups: ["famille"] })?.name).toBe("mur");
    expect(roleOf(ROLES, { user: "zoe", groups: ["invites", "famille"] })?.name).toBe("invite");
    expect(roleOf(ROLES, { user: "zoe", groups: ["famille"] })?.name).toBe("famille");
    expect(roleOf(ROLES, { user: "inconnu", groups: ["autre"] })).toBeUndefined();
  });

  it("allows only what is listed", () => {
    const invite = roleOf(ROLES, { user: "x", groups: ["invites"] })!;
    expect(canRead(invite, "light.salon")).toBe(true);
    expect(canRead(invite, "light.chambre")).toBe(false);
    expect(canCall(invite, "light.turn_on", ["light.salon"])).toBe(true);
    expect(canCall(invite, "light.toggle", ["light.salon"])).toBe(false);
    expect(canCall(invite, "light.turn_on", ["light.salon", "light.chambre"])).toBe(false);
    expect(canCall(invite, "light.turn_on", [])).toBe(false);
    const famille = roleOf(ROLES, { user: "x", groups: ["famille"] })!;
    expect(canCall(famille, "light.toggle", ["light.salon", "light.chambre"])).toBe(true);
    expect(canCall(famille, "cover.open_cover", ["cover.salon"])).toBe(true);
    expect(canCall(famille, "cover.set_cover_position", ["cover.salon"])).toBe(false);
    // One rule must cover the whole call: a light service on a cover is in no rule.
    expect(canCall(famille, "light.turn_on", ["cover.salon"])).toBe(false);
    expect(canCall(famille, "lock.unlock", ["lock.entree"])).toBe(false);
    expect(canCall(roleOf(ROLES, { user: "mur", groups: [] })!, "light.turn_on", ["light.salon"])).toBe(false);
  });

  it("refuses a roles file that is wrong", () => {
    expect(() => parseRoles({ roles: [{ name: "a", groups: ["g"], read: ["light.Salon"] }] })).toThrow();
    expect(() => parseRoles({ roles: [{ name: "a", groups: ["g"], read: ["sal*"] }] })).toThrow();
    expect(() => parseRoles({ roles: [{ name: "a", groups: ["g"], except: ["*.salon"] }] })).toThrow();
    expect(() => parseRoles({ roles: [{ name: "a", read: ["*"] }] })).toThrow(/neither groups nor users/);
    expect(() => parseRoles({ roles: [{ name: "a", groups: ["g"] }, { name: "a", groups: ["h"] }] })).toThrow(/twice/);
    expect(() => parseRoles({})).toThrow();
  });
});

describe("identity", () => {
  const trusted = ["10.0.0.5"];
  it("believes the portal's headers from the proxy only", () => {
    expect(identityOf(req({ "remote-user": "zoe", "remote-groups": "famille, invites" }), trusted)).toEqual({ user: "zoe", groups: ["famille", "invites"], name: undefined });
    expect(identityOf(req({ "remote-user": "zoe" }, "::ffff:10.0.0.5"), trusted)?.user).toBe("zoe");
    expect(identityOf(req({ "remote-user": "zoe", "remote-groups": "famille" }, "10.0.0.66"), trusted)).toBeUndefined();
    expect(identityOf(req({ "remote-user": "zoe" }), [])).toBeUndefined();
  });
  it("takes no identity from a missing, doubled or odd header", () => {
    expect(identityOf(req({}), trusted)).toBeUndefined();
    expect(identityOf(req({ "remote-user": ["zoe", "admin"] }), trusted)).toBeUndefined();
    expect(identityOf(req({ "remote-user": "zoe admin" }), trusted)).toBeUndefined();
    expect(identityOf(req({ "remote-user": "zoe", "remote-groups": "famille,bad group,,ok" }), trusted)?.groups).toEqual(["famille", "ok"]);
  });
});

describe("gateway", () => {
  let server: Server;
  let base = "";
  const calls: unknown[] = [];
  const lines: string[] = [];
  const phrased: PhraseRequest[] = [];
  let haDown = false;
  const STATES: SiteState[] = [
    { entity_id: "light.salon", state: "on", attributes: { brightness: 200 }, last_changed: "t", last_updated: "t" },
    { entity_id: "light.chambre", state: "off", attributes: {}, last_changed: "t", last_updated: "t" },
    { entity_id: "camera.entree", state: "idle", attributes: { access_token: "secret", entity_picture: "/api/x?token=secret" }, last_changed: "t", last_updated: "t" },
    { entity_id: "camera.salon", state: "idle", attributes: { access_token: "secret", entity_picture: "/api/camera_proxy/camera.salon?token=secret" }, last_changed: "t", last_updated: "t2" },
    { entity_id: "media_player.salon", state: "playing", attributes: { entity_picture: "/api/autre/chose?token=secret" }, last_changed: "t", last_updated: "t" },
    { entity_id: "weather.maison", state: "cloudy", attributes: {}, last_changed: "t", last_updated: "t" },
    { entity_id: "sensor.temperature", state: "21", attributes: { unit_of_measurement: "°C" }, last_changed: "t", last_updated: "t" },
  ];
  beforeAll(async () => {
    const app = express();
    app.use(
      "/site/api",
      createSiteRouter({
        roles: [
          ...ROLES,
          ...parseRoles({
            roles: [
              { name: "tout", groups: ["admins"], read: ["*"], talk: true, dashboards: ["igor-wall"] },
              { name: "patron", users: ["patron"], read: ["*"], call: [{ services: ["*"], entities: ["*"], bare: true }] },
              { name: "voiture", users: ["autoradio"], read: ["sensor.*"], call: [{ services: ["script.voiture_dire"], bare: true }], dashboards: ["igor-voiture"], home: "/igor-voiture/route" },
            ],
          }),
        ],
        dashboards: async () =>
          new Map([
            ["igor-voiture", { title: "Voiture", views: [{ path: "route" }] }],
            ["igor-wall", { views: [{ path: "maison", cards: [{ type: "custom:igor-wall", columns: [{ cards: [{ type: "custom:igor-weather-card", entity: "weather.maison" }, { type: "custom:igor-buttons-card", buttons: [] }, { card: { type: "custom:igor-camera-card", entity: "camera.salon", title: "caméra" } }] }] }] }] }],
          ]),
        icon: mdiIcon,
        ask: async (messages) => messages.map((m) => ({ asked: m })),
        igor: {
          ask: async (user, text) => ({ answer: `${user} a dit ${text}`, actions: [{ kind: "light", label: "Salon · allumé" }] }),
          judge: async (_system, question) => (question.includes("c2 — camera") ? 'Voici : {"cartes": ["c2", "c9", "c2"]}' : "{}"),
          transcribe: async (audio, mime) => `${audio.length} octets de ${mime}`,
          speak: async (text) => Buffer.from(text),
        },
        phrase: { say: async (r) => { phrased.push({ ...r }); return { ok: true, text: "Un mot." }; }, quota: new PhraseQuota(() => 0, 2, 10) },
        trustedProxies: ["127.0.0.1"],
        log: (l) => lines.push(l),
        ha: {
          states: async () => {
            if (haDown) throw new Error("down");
            return STATES;
          },
          call: async (...args) => {
            if (haDown) throw new Error("down");
            calls.push(args.slice(0, 4));
            return args[4] ? { "weather.maison": { forecast: [{ temperature: 7 }] } } : undefined;
          },
          history: async (start, ids) => [{ start, ids }],
          picture: async (path) => ({ type: path.includes("camera_proxy") ? "image/jpeg" : "text/html", body: Buffer.from(path) }),
        },
      })
    );
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/site/api`;
  });
  afterAll(() => server.close());

  const get = (path: string, headers: Record<string, string> = {}) => fetch(base + path, { headers });
  const post = (body: unknown, headers: Record<string, string>) =>
    fetch(base + "/service", { method: "POST", headers: { "content-type": "application/json", "x-igor-site": "1", ...headers }, body: JSON.stringify(body) });
  const invite = { "remote-user": "zoe", "remote-groups": "invites" };

  it("gives nothing without an identity, nor to a user with no role", async () => {
    expect((await get("/me")).status).toBe(401);
    expect((await get("/states")).status).toBe(401);
    expect((await get("/me", { "remote-user": "inconnu", "remote-groups": "autre" })).status).toBe(403);
    expect((await post({ service: "light.turn_on", entity_id: "light.salon" }, {})).status).toBe(401);
  });

  it("says who you are", async () => {
    expect(await (await get("/me", invite)).json()).toMatchObject({ user: "zoe", name: "zoe", role: "invite", pages: ["commandes"] });
  });

  it("shows only the entities of the role, without the attributes that carry a key", async () => {
    const seen = (await (await get("/states", invite)).json()) as SiteState[];
    expect(seen.map((s) => s.entity_id)).toEqual(["light.salon"]);
    const all = (await (await get("/states", { "remote-user": "a", "remote-groups": "admins" })).json()) as SiteState[];
    expect(all).toHaveLength(7);
    expect(all.find((s) => s.entity_id === "camera.entree")!.attributes).toEqual({});
  });

  it("calls what the role lists, and logs it", async () => {
    calls.length = 0;
    const res = await post({ service: "light.turn_on", entity_id: "light.salon", data: { brightness: 80 } }, invite);
    expect(res.status).toBe(200);
    expect(calls).toEqual([["light", "turn_on", ["light.salon"], { brightness: 80 }]]);
    expect(lines.at(-1)).toContain("zoe (invite): light.turn_on on light.salon");
  });

  it("refuses what the role does not list, and logs the refusal", async () => {
    calls.length = 0;
    expect((await post({ service: "light.turn_on", entity_id: "light.chambre" }, invite)).status).toBe(403);
    expect((await post({ service: "light.toggle", entity_id: "light.salon" }, invite)).status).toBe(403);
    expect((await post({ service: "light.turn_on", entity_id: ["light.salon", "light.chambre"] }, invite)).status).toBe(403);
    expect((await post({ service: "homeassistant.restart", entity_id: "light.salon" }, invite)).status).toBe(403);
    expect(calls).toEqual([]);
    expect(lines.at(-1)).toContain("REFUSED");
  });

  it("les mises à jour ne passent jamais par ici, même pour qui a tous les services", async () => {
    calls.length = 0;
    const admin = { "remote-user": "patron", "remote-groups": "" };
    for (const body of [
      { service: "update.install", entity_id: "update.un_module" },
      { service: "update.install", entity_id: "update.un_module", data: { backup: true } },
      { service: "update.skip", entity_id: "update.un_module" },
      { service: "update.clear_skipped", entity_id: "update.un_module" },
      { service: "update.install" },
      { service: "homeassistant.turn_on", entity_id: ["light.salon", "update.un_module"] },
    ]) {
      const res = await post(body, admin);
      expect([res.status, await res.json()]).toEqual([403, { error: "not allowed" }]);
    }
    expect(calls).toEqual([]);
    expect(lines.at(-1)).toContain("REFUSED");
    // Le reste lui reste ouvert.
    expect((await post({ service: "light.turn_on", entity_id: "light.salon" }, admin)).status).toBe(200);
  });

  it("refuses a call that aims elsewhere than the entities it names", async () => {
    calls.length = 0;
    for (const data of [{ entity_id: "light.chambre" }, { target: { entity_id: "all" } }, { area_id: "salon" }, { device_id: "x" }, { label_id: "y" }, { floor_id: "z" }]) {
      expect((await post({ service: "light.turn_on", entity_id: "light.salon", data }, invite)).status).toBe(400);
    }
    for (const body of [{ service: "light.turn_on", entity_id: "all" }, { service: "light.turn_on", entity_id: ["light.salon", 3] }, { service: "turn_on", entity_id: "light.salon" }, { service: "light.turn_on", entity_id: "light.salon", data: [] }, { service: "light.turn_on", entity_id: "light.salon,light.chambre" }]) {
      expect((await post(body, invite)).status).toBe(400);
    }
    expect(calls).toEqual([]);
  });

  it("refuses a call that does not come from a page of the site", async () => {
    const res = await fetch(base + "/service", { method: "POST", headers: { "content-type": "application/json", ...invite }, body: JSON.stringify({ service: "light.turn_on", entity_id: "light.salon" }) });
    expect(res.status).toBe(400);
  });

  it("says so when Home Assistant does not answer, without detail", async () => {
    haDown = true;
    expect((await get("/states", invite)).status).toBe(502);
    expect((await post({ service: "light.turn_on", entity_id: "light.salon" }, invite)).status).toBe(502);
    haDown = false;
  });

  const car = { "remote-user": "autoradio" };

  it("gives a screen its own dashboard and landing page, and no other", async () => {
    const me = (await (await get("/me", car)).json()) as { home: string; dashboards: { url_path: string }[] };
    expect(me.home).toBe("/igor-voiture/route");
    expect(me.dashboards).toEqual([{ url_path: "igor-voiture", title: "Voiture" }]);
    expect((await get("/dashboard/igor-voiture", car)).status).toBe(200);
    expect((await get("/dashboard/igor-wall", car)).status).toBe(404);
    expect((await get("/dashboard/igor-nulle-part", car)).status).toBe(404);
    expect((await get("/dashboard/igor-voiture", invite)).status).toBe(404);
  });

  it("lets a call without entity through only for a rule marked bare", async () => {
    calls.length = 0;
    expect((await post({ service: "script.voiture_dire", data: { texte: "bonjour" } }, car)).status).toBe(200);
    expect(calls).toEqual([["script", "voiture_dire", [], { texte: "bonjour" }]]);
    expect((await post({ service: "script.autre" }, car)).status).toBe(403);
    expect((await post({ service: "light.turn_on" }, invite)).status).toBe(403);
    expect((await post({ service: "light.turn_on" }, { "remote-groups": "famille", "remote-user": "zoe" })).status).toBe(403);
  });

  it("never stops or rewrites the house, even for a role allowed everything", async () => {
    const boss = { "remote-user": "patron" };
    expect((await post({ service: "light.turn_on", entity_id: "light.salon" }, boss)).status).toBe(200);
    expect((await post({ service: "script.nimporte" }, boss)).status).toBe(200);
    for (const service of ["homeassistant.restart", "homeassistant.stop", "hassio.host_shutdown", "shell_command.x", "recorder.purge", "backup.create"]) {
      expect((await post({ service }, boss)).status).toBe(403);
    }
  });

  it("draws the icons Home Assistant draws", async () => {
    const res = await get("/icon/mdi:ceiling-light", car);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { path: string }).path).toMatch(/^M/);
    expect((await get("/icon/mdi:nothing-like-this", car)).status).toBe(404);
  });

  // Le Nginx devant le mur refuse « : » et « % » dans un chemin : la page demande « mdi.close ».
  it("sert aussi un pictogramme demandé avec un point à la place des deux-points", async () => {
    const res = await get("/icon/mdi.ceiling-light", car);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { path: string }).path).toBe(((await (await get("/icon/mdi:ceiling-light", car)).json()) as { path: string }).path);
    expect((await get("/icon/mdi.nothing-like-this", car)).status).toBe(404);
    expect((await get("/icon/mdi.a.b", car)).status).toBe(404);
    expect((await get("/icon/mdi..close", car)).status).toBe(404);
  });

  const all = { "remote-user": "camille", "remote-groups": "admins" };

  it("gives the past and the forecast of what the role may read, nothing else", async () => {
    const start = "2026-12-01T00:00:00.000Z";
    expect(await (await get(`/history?start=${encodeURIComponent(start)}&ids=sensor.temperature,sensor.autre`, { "remote-user": "mur" })).json()).toEqual([{ start, ids: ["sensor.temperature", "sensor.autre"] }]);
    expect((await get(`/history?start=${encodeURIComponent(start)}&ids=sensor.temperature,light.chambre`, { "remote-user": "mur" })).status).toBe(403);
    expect((await get("/history?start=hier&ids=sensor.temperature", { "remote-user": "mur" })).status).toBe(400);
    const recorder = (body: unknown, who: Record<string, string>) => fetch(base + "/recorder", { method: "POST", headers: { "content-type": "application/json", ...who }, body: JSON.stringify(body) });
    const answer = (await (await recorder({ type: "recorder/statistics_during_period", start_time: start, statistic_ids: ["sensor.temperature"], period: "n'importe", types: ["mean", "delete"], extra: 1 }, { "remote-user": "mur" })).json()) as { asked: Record<string, unknown> };
    expect(answer.asked).toEqual({ type: "recorder/statistics_during_period", start_time: start, statistic_ids: ["sensor.temperature"], period: "hour", types: ["mean"] });
    expect((await recorder({ type: "history/history_during_period", start_time: start, entity_ids: ["light.chambre"] }, { "remote-user": "mur" })).status).toBe(403);
    expect((await recorder({ type: "config/auth/list", start_time: start, entity_ids: ["sensor.temperature"] }, all)).status).toBe(400);
    // The forecast only reads: no call rule needed, but the entity must be readable.
    calls.length = 0;
    const forecast = await post({ service: "weather.get_forecasts", entity_id: "weather.maison", data: { type: "daily" }, return_response: true }, all);
    expect(((await forecast.json()) as { response: unknown }).response).toEqual({ "weather.maison": { forecast: [{ temperature: 7 }] } });
    expect((await post({ service: "weather.get_forecasts", entity_id: "weather.maison", return_response: true }, invite)).status).toBe(403);
  });

  it("serves a camera's image itself, and never the key to it", async () => {
    const states = (await (await get("/states", all)).json()) as SiteState[];
    expect(states.find((s) => s.entity_id === "camera.salon")!.attributes).toEqual({ entity_picture: "/site/api/picture/camera.salon?v=t2" });
    expect(states.find((s) => s.entity_id === "media_player.salon")!.attributes).toEqual({});
    expect(JSON.stringify(states)).not.toContain("secret");
    const res = await get("/picture/camera.salon", all);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect((await get("/picture/camera.salon", invite)).status).toBe(404);
    expect((await get("/picture/media_player.salon", all)).status).toBe(404);
  });

  it("lets a role that may talk ask Igor, and shows cards of its own dashboards only", async () => {
    const say = (body: unknown, who: Record<string, string>, path = "/igor/ask") => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", "x-igor-site": "1", ...who }, body: JSON.stringify(body) });
    const res = (await (await say({ text: "montre la caméra" }, all)).json()) as { answer: string; scene: { type: string }[]; actions: unknown[] };
    expect(res.answer).toBe("camille a dit montre la caméra");
    expect(res.scene).toEqual([{ type: "custom:igor-camera-card", entity: "camera.salon", title: "caméra" }]);
    expect(res.actions).toHaveLength(1);
    expect((await say({ text: "bonjour" }, invite)).status).toBe(403);
    expect((await say({ text: "" }, all)).status).toBe(400);
    expect((await fetch(base + "/igor/ask", { method: "POST", headers: { "content-type": "application/json", ...all }, body: "{}" })).status).toBe(400);
    const heard = await fetch(base + "/igor/stt", { method: "POST", headers: { "content-type": "audio/webm", "x-igor-site": "1", ...all }, body: Buffer.from("abcd") });
    expect(await heard.json()).toEqual({ text: "4 octets de audio/webm" });
    expect((await fetch(base + "/igor/stt", { method: "POST", headers: { "content-type": "audio/webm", "x-igor-site": "1", ...invite }, body: Buffer.from("abcd") })).status).toBe(403);
    expect((await say({ text: "bonjour" }, all, "/igor/tts")).headers.get("content-type")).toBe("audio/mpeg");
    expect(((await (await get("/me", all)).json()) as { talk: boolean }).talk).toBe(true);
    expect(((await (await get("/me", invite)).json()) as { talk: boolean }).talk).toBe(false);
  });

  it("gives Igor's phrase (no tool) to a role that may talk, from a page of the site only", async () => {
    const say = (body: unknown, who: Record<string, string>, site = true) =>
      fetch(base + "/igor/phrase", { method: "POST", headers: { "content-type": "application/json", ...(site ? { "x-igor-site": "1" } : {}), ...who }, body: JSON.stringify(body) });
    const before = calls.length;
    const res = await say({ question: "Ça vaut le coup ?", contexte: "Fiche du lieu", format: "texte" }, all);
    expect([res.status, await res.json()]).toEqual([200, { ok: true, text: "Un mot." }]);
    expect(phrased.at(-1)).toEqual({ question: "Ça vaut le coup ?", contexte: "Fiche du lieu", format: "texte" });
    expect(calls.length).toBe(before);
    expect((await say({ contexte: "x", format: "texte" }, all, false)).status).toBe(400);
    expect(await (await say({ contexte: "x", format: "texte" }, invite)).json()).toEqual({ ok: false, error: "not allowed" });
    expect(await (await say({ contexte: "x" }, all)).json()).toEqual({ ok: false, error: "bad request" });
    // Its own quota (2 a minute here): the third is refused.
    expect((await say({ contexte: "x", format: "json" }, all)).status).toBe(200);
    expect((await say({ contexte: "x", format: "json" }, all)).status).toBe(429);
    expect(lines.join("\n")).not.toContain("Fiche du lieu");
  });
});

describe("dashboards from Home Assistant", () => {
  it("reads those named igor-…, keeps the files as fallback and the last good answer", async () => {
    let down = false;
    const asked: unknown[] = [];
    const ask = async (messages: readonly Record<string, unknown>[]) => {
      if (down) throw new Error("down");
      asked.push(...messages);
      return messages.map((m) =>
        m.type === "lovelace/dashboards/list"
          ? [{ url_path: "igor-wall", title: "Mur" }, { url_path: "lovelace-autre" }, { url_path: "igor-vide" }]
          : m.url_path === "igor-wall"
            ? { views: [{ path: "maison" }] }
            : undefined
      );
    };
    let now = 0;
    const realNow = Date.now;
    Date.now = () => now;
    try {
      const read = liveDashboards(ask, new Map([["igor-fichier", { views: [{}] }]]), 1000, () => {});
      now = 5000;
      expect([...(await read()).keys()].sort()).toEqual(["igor-fichier", "igor-wall"]);
      expect((await read()).get("igor-wall")!.title).toBe("Mur");
      expect(asked.filter((m) => (m as { url_path?: string }).url_path === "lovelace-autre")).toEqual([]);
      down = true;
      now = 9000;
      expect([...(await read()).keys()].sort()).toEqual(["igor-fichier", "igor-wall"]);
    } finally {
      Date.now = realNow;
    }
  });

  it("signs in, asks, and hangs up", async () => {
    const sent: { type?: string; id?: number }[] = [];
    let closed = false;
    const listeners: Record<string, (e: { data?: unknown }) => void> = {};
    const say = (m: unknown) => queueMicrotask(() => listeners.message({ data: JSON.stringify(m) }));
    const ask = createHaAsk("http://ha:8123/", "jeton", (url) => {
      expect(url).toBe("ws://ha:8123/api/websocket");
      say({ type: "auth_required" });
      return {
        addEventListener: (type, l) => void (listeners[type] = l),
        close: () => void (closed = true),
        send: (data) => {
          const m = JSON.parse(data) as { type?: string; id?: number };
          sent.push(m);
          if (m.type === "auth") say({ type: "auth_ok" });
          else if (m.id === 1) say({ type: "result", id: 1, success: false });
          else say({ type: "result", id: m.id, success: true, result: "b" });
        },
      };
    });
    expect(await ask([{ type: "a" }, { type: "b" }])).toEqual([undefined, "b"]);
    expect(sent[0]).toEqual({ type: "auth", access_token: "jeton" });
    expect(closed).toBe(true);
  });

  it("fails when the token is refused", async () => {
    const listeners: Record<string, (e: { data?: unknown }) => void> = {};
    const ask = createHaAsk("https://ha", "x", () => {
      queueMicrotask(() => listeners.message({ data: JSON.stringify({ type: "auth_invalid" }) }));
      return { addEventListener: (type, l) => void (listeners[type] = l), close: () => {}, send: () => {} };
    });
    await expect(ask([{ type: "a" }])).rejects.toThrow(/token/);
  });
});

describe("scene", () => {
  const boards = new Map([["igor-a", { views: [{ title: "Maison", cards: [{ type: "custom:igor-wall", bar: { groups: [{ type: "custom:igor-x-card" }] }, columns: [{ cards: [{ type: "custom:igor-weather-card", entity: "weather.m" }, { type: "grid", cards: [{ type: "custom:igor-mini-card", entity: "sensor.t", name: "température" }] }, { type: "custom:igor-weather-card", entity: "weather.m" }, { type: "tile", entity: "light.x" }] }] }] }] }]]);
  it("lists each card that can answer once, never the containers", () => {
    const cards = catalogue(boards, ["igor-a", "igor-absent"]);
    expect(cards.map((c) => c.label)).toEqual(["weather · weather.m (page Maison)", "mini · température · sensor.t (page Maison)"]);
    expect(catalogue(boards, [])).toEqual([]);
  });
  it("keeps of the model's answer only ids that exist", () => {
    const cards = catalogue(boards, ["igor-a"]);
    expect(parsePick('```json\n{"cartes":["c2","c7","c1","c2"]}\n```', cards).map((c) => c.id)).toEqual(["c2", "c1"]);
    for (const bad of [undefined, "", "rien", '{"cartes":"c1"}', "{oups}"]) expect(parsePick(bad, cards)).toEqual([]);
  });
});
