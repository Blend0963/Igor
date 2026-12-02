import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import type { SiteState } from "./router.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["light.*", "camera.*"], dashboards: [] },
] });
const st = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): SiteState => ({ entity_id, state, attributes, last_changed: "", last_updated: "" });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Reads what a stream says for a while. */
async function listen(res: Response, ms: number): Promise<string> {
  const reader = res.body!.getReader();
  let text = "";
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const part = await Promise.race([reader.read(), wait(end - Date.now()).then(() => null)]);
    if (!part) break;
    if (part.done) { text += "<fin>"; break; }
    text += new TextDecoder().decode(part.value);
  }
  reader.cancel().catch(() => {});
  return text;
}

describe("the stream of changes, per device", () => {
  let b: Bench;
  const listeners = new Set<(s: SiteState) => void>();
  const push = (s: SiteState) => listeners.forEach((l) => l(s));
  beforeAll(async () => {
    b = await bench(ROLES, { events: { subscribe: (l: (s: SiteState) => void) => { listeners.add(l); return () => listeners.delete(l); } }, streamCheckMs: 40, heartbeatMs: 30 });
  });
  afterAll(() => b.close());

  it("a stream carries only what the role reads, without secret attributes", async () => {
    const phone = await b.device("telephone");
    const res = await phone("GET", "/evenements");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/event-stream/);
    const reading = listen(res, 150);
    await wait(20);
    push(st("light.salon", "on", { rgb_color: [255, 200, 0] }));
    push(st("sensor.secret", "42"));
    push(st("camera.entree", "idle", { access_token: "TOKEN", entity_picture: "/api/camera_proxy/camera.entree?token=TOKEN" }));
    const text = await reading;
    expect(text).toContain('event: etat\ndata: {"entity_id":"light.salon","state":"on","attributes":{"rgb_color":[255,200,0]}}');
    expect(text).not.toContain("sensor.secret");
    expect(text).toContain("camera.entree");
    expect(text).not.toContain("TOKEN");
    expect(text).toMatch(/^: /m);
  });
  it("a device removed while its stream is open stops listening to Home Assistant", async () => {
    await wait(80);
    const before = listeners.size;
    const phone = await b.device("telephone");
    const res = await phone("GET", "/evenements");
    await wait(20);
    expect(listeners.size).toBe(before + 1);
    b.registry.revoke(b.registry.list().at(-1)!.id);
    await wait(120);
    expect(listeners.size).toBe(before);
    res.body!.cancel().catch(() => {});
  });
  it("revoked device stream closes", async () => {
    const phone = await b.device("telephone");
    const res = await phone("GET", "/evenements");
    const id = (b.registry.list().at(-1))!.id;
    const reading = listen(res, 300);
    await wait(20);
    b.registry.revoke(id);
    expect(await reading).toContain("<fin>");
  });
  it("at most 3 streams per device", async () => {
    const phone = await b.device("telephone");
    const open = [await phone("GET", "/evenements"), await phone("GET", "/evenements"), await phone("GET", "/evenements")];
    expect(open.map((r) => r.status)).toEqual([200, 200, 200]);
    expect((await phone("GET", "/evenements")).status).toBe(429);
    open.forEach((r) => r.body!.cancel().catch(() => {}));
  });
  it("a closed stream stops listening to Home Assistant", async () => {
    await wait(80); // the streams of the tests before have closed
    const before = listeners.size;
    const phone = await b.device("telephone");
    const res = await phone("GET", "/evenements");
    await wait(20);
    expect(listeners.size).toBe(before + 1);
    await res.body!.cancel();
    await wait(30);
    expect(listeners.size).toBe(before);
  });
});

describe("the stream, when things go wrong", () => {
  it("a device that hangs up while its stream opens leaves nothing behind", async () => {
    const listeners = new Set<(s: SiteState) => void>();
    let release!: () => void;
    const slow = new Promise<void>((r) => { release = r; });
    const roles = parseRoles({ roles: [{ name: "tablette", device: true, views: ["commandes"], dashboards: ["igor-admin"] }] });
    const b = await bench(roles, {
      events: { subscribe: (l: (s: SiteState) => void) => { listeners.add(l); return () => listeners.delete(l); } },
      dashboards: async () => { await slow; return new Map(); },
      streamCheckMs: 30, heartbeatMs: 30,
    });
    const tab = await b.device("tablette");
    const aborts = [new AbortController(), new AbortController(), new AbortController()];
    // Three openings cut off while the dashboards are being read.
    for (const a of aborts) void tab("GET", "/evenements", undefined, undefined, a.signal).catch(() => {});
    await wait(20);
    for (const a of aborts) a.abort();
    await wait(20);
    release();
    await wait(80);
    expect(listeners.size).toBe(0);
    // And the device may open its stream again.
    const res = await tab("GET", "/evenements");
    expect(res.status).toBe(200);
    res.body!.cancel().catch(() => {});
    b.close();
  });
  it("tells the application to read again after Home Assistant came back", async () => {
    let reconnected!: () => void;
    const listeners = new Set<(s: SiteState) => void>();
    const roles = parseRoles({ roles: [{ name: "telephone", device: true, admin: true, read: ["*"], dashboards: [] }] });
    const b = await bench(roles, {
      events: {
        subscribe: (l: (s: SiteState) => void, again?: () => void) => { listeners.add(l); if (again) reconnected = again; return () => listeners.delete(l); },
      },
      streamCheckMs: 1000, heartbeatMs: 1000,
    });
    const phone = await b.device("telephone");
    const res = await phone("GET", "/evenements");
    const reading = listen(res, 120);
    await wait(20);
    reconnected();
    expect(await reading).toContain("event: relire");
    b.close();
  });
});
