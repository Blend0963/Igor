// Les routes de lecture des cartes de l'application (contrat du 3 décembre 2026, § 7) :
// réponse des services de lecture de « nives », historique, statistiques, images, registre.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench, type Send } from "./app-test-kit.js";
import type { Dashboard } from "./router.js";
import { downsample } from "./app-read.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], call: [{ services: ["*"], entities: ["*"] }] },
  { name: "autoradio", device: true, read: ["sensor.*", "camera.route"], call: [] },
  { name: "tablette", device: true, views: ["accueil"], dashboards: ["igor-tablette"] },
] });

const FEED = "https://example.org/flux.xml";
const TABLETTE: Dashboard = { views: [
  { path: "accueil", cards: [{ type: "vertical-stack", cards: [
    { type: "custom:igor-news-card", url: FEED, limit: 10 },
    { type: "custom:igor-tiles-card", tiles: [{ entity: "sensor.temperature" }, { entity: "camera.entree" }] },
  ] }] },
  // A view the tablet does not show: its journal gives no right.
  { path: "cachee", cards: [{ type: "custom:igor-journal-card" }, { type: "custom:igor-tiles-card", tiles: [{ entity: "sensor.cachee" }] }] },
] };

describe("the applications' read routes (/site/app, § 7)", () => {
  let b: Bench;
  let admin: Send, radio: Send, tab: Send;
  const calls: { domain: string; service: string; entities: string[]; data: Record<string, unknown>; want?: boolean }[] = [];
  const asked: Record<string, unknown>[] = [];
  const pictures: string[] = [];
  let picture: { type: string; body: Buffer } = { type: "image/jpeg", body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) };
  let dashboards = new Map([["igor-tablette", TABLETTE]]);
  const lines: string[] = [];
  const STATES = ["sensor.temperature", "sensor.cachee", "camera.entree", "camera.route", "image.plan", "light.salon"].map((entity_id) => ({ entity_id, state: "1", attributes: {}, last_changed: "", last_updated: "" }));
  const T0 = 2_000_000_000_000;

  const ask = async (messages: readonly Record<string, unknown>[]) => {
    asked.push(...messages);
    return messages.map((m) => {
      if (m.type === "history/history_during_period") {
        const out: Record<string, unknown> = {};
        for (const id of m.entity_ids as string[]) {
          // 1200 changes, one a minute, ending at « now »; light.salon says words.
          out[id] = Array.from({ length: 1200 }, (_, i) => ({ s: id.startsWith("light.") ? (i % 2 ? "on" : "off") : String(i), lu: (T0 - (1199 - i) * 60_000) / 1000 }));
        }
        return out;
      }
      if (m.type === "recorder/statistics_during_period") {
        const out: Record<string, unknown> = {};
        for (const id of m.statistic_ids as string[]) out[id] = [
          { start: T0 - 7_200_000, end: T0 - 3_600_000, mean: 20, min: 18, max: 22 },
          { start: T0 - 3_600_000, end: T0, mean: 21, min: 19, max: 24, sum: 5 },
        ];
        return out;
      }
      if (m.type === "config/area_registry/list") return [{ area_id: "salon", name: "Salon" }, { area_id: "cave", name: "Cave" }];
      if (m.type === "config/device_registry/list") return [{ id: "dev1", name: "Thermomètre", name_by_user: "Thermo du salon", area_id: "salon" }, { id: "dev2", name: "Cave", area_id: "cave" }];
      if (m.type === "config/entity_registry/list_for_display") return { entity_categories: {}, entities: [
        { ei: "sensor.temperature", di: "dev1", en: "Température", ic: "mdi:thermometer" },
        { ei: "sensor.cachee", di: "dev2" },
        { ei: "light.salon", ai: "salon" },
      ] };
      return undefined;
    });
  };

  beforeAll(async () => {
    b = await bench(ROLES, {
      ha: {
        states: async () => STATES,
        call: async (domain: string, service: string, entities: string[], data: Record<string, unknown>, want?: boolean) => {
          calls.push({ domain, service, entities, data, want });
          return { entries: [{ at: "x", words: "bonjour" }] };
        },
        picture: async (path: string) => { pictures.push(path); return picture; },
      } as never,
      ask,
      dashboards: async () => dashboards,
      log: (l: string) => lines.push(l),
    });
    admin = await b.device("telephone");
    radio = await b.device("autoradio");
    tab = await b.device("tablette");
  });
  afterAll(() => b.close());
  beforeEach(() => {
    calls.length = 0;
    asked.length = 0;
    pictures.length = 0;
    dashboards = new Map([["igor-tablette", TABLETTE]]);
    picture = { type: "image/jpeg", body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) };
  });

  describe("POST /lire", () => {
    it("gives an administrator the service's answer, asked with return_response", async () => {
      const res = await admin("POST", "/lire", { service: "nives.journal", data: { limit: 20 } });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ resultat: { entries: [{ at: "x", words: "bonjour" }] } });
      expect(calls).toEqual([{ domain: "nives", service: "journal", entities: [], data: { limit: 20 }, want: true }]);
      // The journal never writes what was read.
      expect(lines.join("\n")).not.toContain("bonjour");
    });

    it("knows the eight services of the closed list, each with its own data", async () => {
      for (const [service, data] of [
        ["nives.journal", {}], ["nives.news", { url: FEED, limit: 5 }], ["nives.notifications", { limit: 1 }],
        ["nives.dns_log", { limit: 200, blocked_only: true, search: "exemple" }], ["nives.dns_map", { minutes: 15 }],
        ["nives.net_map", {}], ["nives.wifi_clients", {}], ["nives.wifi_scan", {}],
      ] as [string, Record<string, unknown>][]) {
        const res = await admin("POST", "/lire", { service, data });
        expect([service, res.status]).toEqual([service, 200]);
      }
      expect(calls.map((c) => c.service)).toEqual(["journal", "news", "notifications", "dns_log", "dns_map", "net_map", "wifi_clients", "wifi_scan"]);
    });

    it("refuses a service outside the list, even for an administrator", async () => {
      for (const service of ["nives.disarm", "nives.unlock_screen", "nives.car_search", "light.turn_on", "weather.get_forecasts"]) {
        const res = await admin("POST", "/lire", { service, data: {} });
        expect([service, res.status]).toEqual([service, 403]);
      }
      expect(calls).toEqual([]);
    });

    it("refuses data the service does not take, or out of its bounds", async () => {
      for (const [service, data] of [
        ["nives.journal", { limit: 0 }], ["nives.journal", { limit: 500 }], ["nives.journal", { entity_id: "light.salon" }],
        ["nives.news", {}], ["nives.news", { url: "file:///etc/passwd" }], ["nives.news", { url: FEED, limit: 51 }],
        ["nives.dns_log", { search: "x".repeat(101) }], ["nives.dns_map", { minutes: 121 }], ["nives.wifi_scan", { radio: "x" }],
        ["nives.net_map", "rien"],
      ] as [string, unknown][]) {
        const res = await admin("POST", "/lire", { service, data });
        expect([service, data, res.status]).toEqual([service, data, 400]);
      }
      expect((await admin("POST", "/lire", "pas un objet")).status).toBe(400);
      expect(calls).toEqual([]);
    });

    it("takes for the news only an https address of a public name, even from an administrator", async () => {
      for (const url of [
        "http://example.org/flux.xml", "https://192.0.2.10/flux", "https://10.0.0.1/", "https://127.0.0.1:8123/api", "https://3232235521/", "https://0x7f.1/",
        "https://[::1]/", "https://[fd00::1]/flux", "https://localhost/", "https://localhost./", "https://nas.local/flux", "https://box.lan/", "https://routeur.home/",
        "https://ha.internal/", "https://intranet/flux", "https://LOCALHOST/", "ftp://example.org/x",
      ]) {
        const res = await admin("POST", "/lire", { service: "nives.news", data: { url } });
        expect([url, res.status]).toEqual([url, 400]);
      }
      expect(calls).toEqual([]);
      expect((await admin("POST", "/lire", { service: "nives.news", data: { url: "https://www.example.org/rss?x=1" } })).status).toBe(200);
    });

    it("refuses a device that is not an administrator, for what is not journal or news", async () => {
      for (const who of [radio, tab]) {
        for (const service of ["nives.notifications", "nives.dns_log", "nives.wifi_clients"]) {
          expect((await who("POST", "/lire", { service, data: {} })).status).toBe(403);
        }
      }
      expect(calls).toEqual([]);
    });

    it("gives the tablet the news its view shows, only from the feed written in its card", async () => {
      expect((await tab("POST", "/lire", { service: "nives.news", data: { url: FEED, limit: 10 } })).status).toBe(200);
      // Another address: Home Assistant would fetch it from inside the house.
      expect((await tab("POST", "/lire", { service: "nives.news", data: { url: "https://example.net/autre.xml" } })).status).toBe(403);
      expect((await tab("POST", "/lire", { service: "nives.news", data: { url: "http://192.0.2.10/admin" } })).status).toBe(400);
      expect(calls.map((c) => c.data.url)).toEqual([FEED]);
    });

    it("refuses the tablet the journal while no view it shows holds the journal card", async () => {
      expect((await tab("POST", "/lire", { service: "nives.journal", data: {} })).status).toBe(403);
      dashboards = new Map([["igor-tablette", { views: [{ path: "accueil", cards: [{ type: "custom:igor-journal-card" }] }] }]]);
      expect((await tab("POST", "/lire", { service: "nives.journal", data: { limit: 30 } })).status).toBe(200);
      // And without the news card, no news.
      expect((await tab("POST", "/lire", { service: "nives.news", data: { url: FEED } })).status).toBe(403);
    });

    it("refuses the car (no views, not an administrator) the journal and the news", async () => {
      expect((await radio("POST", "/lire", { service: "nives.journal", data: {} })).status).toBe(403);
      expect((await radio("POST", "/lire", { service: "nives.news", data: { url: FEED } })).status).toBe(403);
    });
  });

  describe("GET /historique", () => {
    it("gives at most 500 points a series, numbers when they are", async () => {
      const res = await admin("GET", "/historique?entites=sensor.temperature,light.salon&heures=24");
      expect(res.status).toBe(200);
      const { series } = (await res.json()) as { series: Record<string, [number, number | string][]> };
      expect(Object.keys(series).sort()).toEqual(["light.salon", "sensor.temperature"]);
      expect(series["sensor.temperature"].length).toBeLessThanOrEqual(500);
      expect(series["sensor.temperature"][0]).toEqual([T0 - 1199 * 60_000, 0]);
      expect(series["sensor.temperature"].at(-1)).toEqual([T0, 1199]);
      expect(typeof series["light.salon"][0][1]).toBe("string");
      expect(asked[0]).toMatchObject({ type: "history/history_during_period", entity_ids: ["sensor.temperature", "light.salon"], start_time: new Date(T0 - 24 * 3_600_000).toISOString(), end_time: new Date(T0).toISOString() });
    });

    it("keeps to the bounds: 1 to 168 hours, 1 to 8 entities", async () => {
      for (const q of ["entites=sensor.temperature&heures=0", "entites=sensor.temperature&heures=169", "entites=sensor.temperature&heures=douze", "entites=&heures=1", "heures=1",
        `entites=${Array.from({ length: 9 }, (_, i) => `sensor.s_${"abcdefghi"[i]}`).join(",")}&heures=1`, "entites=pas-un-id&heures=1"]) {
        expect([q, (await admin("GET", `/historique?${q}`)).status]).toEqual([q, 400]);
      }
      expect((await admin("GET", "/historique?entites=sensor.temperature")).status).toBe(200);
      expect(asked.length).toBe(1);
    });

    it("refuses an entity the role does not read", async () => {
      expect((await radio("GET", "/historique?entites=sensor.temperature,light.salon&heures=1")).status).toBe(403);
      expect((await tab("GET", "/historique?entites=sensor.cachee&heures=1")).status).toBe(403);
      expect((await tab("GET", "/historique?entites=sensor.temperature&heures=1")).status).toBe(200);
      expect(asked.length).toBe(1);
    });
  });

  describe("POST /statistiques", () => {
    it("gives [ms, mean, min, max, sum?] by hour or day", async () => {
      const res = await radio("POST", "/statistiques", { entites: ["sensor.temperature"], periode: "day", heures: 720 });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ series: { "sensor.temperature": [[T0 - 7_200_000, 20, 18, 22], [T0 - 3_600_000, 21, 19, 24, 5]] } });
      expect(asked[0]).toMatchObject({ type: "recorder/statistics_during_period", statistic_ids: ["sensor.temperature"], period: "day", start_time: new Date(T0 - 720 * 3_600_000).toISOString() });
    });

    it("keeps to the bounds and to what the role reads", async () => {
      for (const body of [
        { entites: ["sensor.temperature"], periode: "week", heures: 24 }, { entites: ["sensor.temperature"], periode: "hour", heures: 2161 },
        { entites: ["sensor.temperature"], periode: "hour", heures: 0 }, { entites: [], periode: "hour", heures: 1 }, { entites: "sensor.temperature", periode: "hour", heures: 1 },
        { entites: ["sensor.temperature"], periode: "hour", heures: 1, en_plus: true },
      ]) expect((await admin("POST", "/statistiques", body)).status).toBe(400);
      expect((await radio("POST", "/statistiques", { entites: ["light.salon"], periode: "hour", heures: 1 })).status).toBe(403);
      expect(asked.length).toBe(0);
    });
  });

  describe("GET /image", () => {
    // A new minute: the reads' count (60 a minute per device) is not what these test.
    beforeEach(() => b.advance(61_000));
    it("gives a camera's image to whom reads it, never kept", async () => {
      const res = await radio("GET", "/image?entity=camera.route");
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/jpeg");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(Buffer.from(await res.arrayBuffer())).toEqual(picture.body);
      expect(pictures).toEqual(["/api/camera_proxy/camera.route"]);
      expect((await admin("GET", "/image?entity=image.plan")).status).toBe(200);
      expect(pictures.at(-1)).toBe("/api/image_proxy/image.plan");
      expect((await tab("GET", "/image?entity=camera.entree")).status).toBe(200);
    });

    it("refuses what the role does not read, what is no camera nor image, what does not exist", async () => {
      expect((await radio("GET", "/image?entity=camera.entree")).status).toBe(403);
      expect((await tab("GET", "/image?entity=camera.route")).status).toBe(403);
      expect((await admin("GET", "/image?entity=sensor.temperature")).status).toBe(400);
      expect((await admin("GET", "/image")).status).toBe(400);
      expect((await admin("GET", "/image?entity=camera.absente")).status).toBe(404);
      expect(pictures).toEqual([]);
    });

    it("lets only a JPEG or a PNG of 4 MB at most leave", async () => {
      picture = { type: "text/html", body: Buffer.from("<html>") };
      expect((await admin("GET", "/image?entity=camera.entree")).status).toBe(502);
      picture = { type: "image/png", body: Buffer.alloc(4 * 1024 * 1024 + 1) };
      expect((await admin("GET", "/image?entity=camera.entree")).status).toBe(502);
      picture = { type: "image/png", body: Buffer.alloc(16) };
      const res = await admin("GET", "/image?entity=camera.entree");
      expect([res.status, res.headers.get("content-type")]).toEqual([200, "image/png"]);
    });
  });

  describe("GET /registre", () => {
    // A new minute: the reads' count (60 a minute per device) is not what these test.
    beforeEach(() => b.advance(61_000));
    it("gives rooms and entities, reduced to what the role reads, read once a minute", async () => {
      const res = await admin("GET", "/registre");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        pieces: [{ id: "salon", nom: "Salon" }, { id: "cave", nom: "Cave" }],
        entites: {
          "sensor.temperature": { piece: "salon", nom: "Température", icone: "mdi:thermometer", appareil: "dev1", appareil_nom: "Thermo du salon" },
          "sensor.cachee": { piece: "cave", appareil: "dev2", appareil_nom: "Cave" },
          "light.salon": { piece: "salon" },
        },
      });
      const first = asked.length;
      const r2 = (await (await tab("GET", "/registre")).json()) as { pieces: unknown[]; entites: Record<string, unknown> };
      expect(asked.length).toBe(first);
      expect(Object.keys(r2.entites)).toEqual(["sensor.temperature"]);
      expect(r2.pieces).toEqual([{ id: "salon", nom: "Salon" }]);
      b.advance(61_000);
      await radio("GET", "/registre");
      expect(asked.length).toBeGreaterThan(first);
    });
  });

  it("answers 60 reads a minute per device, then 429 until the minute has passed", async () => {
    const r = await bench(ROLES, { ha: { states: async () => STATES, call: async () => ({}), picture: async () => picture } as never, ask });
    try {
      const one = await r.device("telephone");
      const other = await r.device("telephone");
      for (let i = 0; i < 20; i++) expect((await one("GET", "/registre")).status).toBe(200);
      for (let i = 0; i < 20; i++) expect((await one("POST", "/lire", { service: "nives.journal", data: {} })).status).toBe(200);
      for (let i = 0; i < 10; i++) expect((await one("GET", "/historique?entites=sensor.temperature&heures=1")).status).toBe(200);
      for (let i = 0; i < 5; i++) expect((await one("POST", "/statistiques", { entites: ["sensor.temperature"], periode: "hour", heures: 2 })).status).toBe(200);
      for (let i = 0; i < 5; i++) expect((await one("GET", "/image?entity=camera.entree")).status).toBe(200);
      for (const [method, path, body] of [["GET", "/registre"], ["POST", "/lire", { service: "nives.journal", data: {} }], ["GET", "/image?entity=camera.entree"]] as const) {
        const res = await one(method, path, body);
        expect([path, res.status]).toEqual([path, 429]);
      }
      // Each device its own count.
      expect((await other("GET", "/registre")).status).toBe(200);
      r.advance(61_000);
      expect((await one("GET", "/registre")).status).toBe(200);
    } finally {
      r.close();
    }
  });

  it("every new path passes the door's guard (lower case, no digit)", () => {
    for (const p of ["/site/app/lire", "/site/app/historique?entites=sensor.a_1&heures=24", "/site/app/statistiques", "/site/app/image?entity=camera.x", "/site/app/registre"]) {
      expect(/^\/site\/app\/[a-z/-]+(\?.*)?$/.test(p)).toBe(true);
    }
  });
});

describe("downsample", () => {
  it("keeps short series, and the first and last point of long ones", () => {
    expect(downsample([1, 2, 3], 500)).toEqual([1, 2, 3]);
    const long = Array.from({ length: 1201 }, (_, i) => i);
    const kept = downsample(long, 500);
    expect(kept.length).toBeLessThanOrEqual(500);
    expect(kept[0]).toBe(0);
    expect(kept.at(-1)).toBe(1200);
  });
});
