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
