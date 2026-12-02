import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], notify: true, sendPosition: true },
  { name: "autoradio", device: true, read: ["sensor.*"], positions: ["telephone"] },
  { name: "tablette", device: true, read: ["light.*"] },
] });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const POS = { lat: 48.85, lon: 2.35, accuracy: 12, speed: 8.5, bearing: 270, altitude: 40, at: 2_000_000_000_000 };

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
/** The events of a stream's text, parsed. */
const events = (text: string) =>
  [...text.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].map((m) => ({ event: m[1], data: JSON.parse(m[2]) as Record<string, unknown> }));

describe("messages, orders and positions on the devices' stream", () => {
  let b: Bench;
  beforeAll(async () => {
    b = await bench(ROLES, { events: { subscribe: () => () => {} }, streamCheckMs: 40, heartbeatMs: 1000 });
  });
  afterAll(() => b.close());

  it("what waits is given at the opening, then what comes is pushed at once", async () => {
    const phone = await b.device("telephone");
    b.messages.notify(phone.id, "Avant", "Envoyé avant l'ouverture");
    b.messages.order(phone.id, { kind: "ecran", value: "on" });
    const res = await phone("GET", "/evenements");
    expect(res.status).toBe(200);
    const reading = listen(res, 150);
    await wait(30);
    b.messages.notify("telephone", "Après", "Pendant le flux");
    b.messages.order(phone.id, { kind: "ouvrir", value: "tableau/igor-admin/maison" });
    const got = events(await reading);
    expect(got.map((e) => `${e.event}:${e.data.title ?? e.data.kind}`)).toEqual(["message:Avant", "ordre:ecran", "message:Après", "ordre:ouvrir"]);
    expect(got[0].data).toMatchObject({ kind: "notification", text: "Envoyé avant l'ouverture" });
    expect(got[1].data).toMatchObject({ kind: "ecran", value: "on" });
  });
  it("what was acknowledged is not given again; a device acknowledges only its own", async () => {
    const phone = await b.device("telephone");
    const other = await b.device("tablette");
    b.messages.notify(phone.id, "Un", "x");
    const id = String(b.messages.pending(phone.id)[0].data.id);
    expect((await other("POST", "/recu", { ids: [id] })).status).toBe(200);
    expect(b.messages.pending(phone.id)).toHaveLength(1);
    const res = await phone("POST", "/recu", { ids: [id] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, removed: 1 });
    const text = await listen(await phone("GET", "/evenements"), 60);
    expect(events(text)).toEqual([]);
  });
  it("an acknowledgement is well formed: uuids, 100 at most", async () => {
    const phone = await b.device("telephone");
    expect((await phone("POST", "/recu", { ids: ["pas-un-uuid"] })).status).toBe(400);
    expect((await phone("POST", "/recu", { ids: "x" })).status).toBe(400);
    expect((await phone("POST", "/recu", {})).status).toBe(400);
    expect((await phone("POST", "/recu", { ids: Array.from({ length: 101 }, () => crypto.randomUUID()) })).status).toBe(400);
    expect((await phone("POST", "/recu", { ids: [crypto.randomUUID()], extra: 1 })).status).toBe(400);
  });
  it("a position goes from the phone to the head unit, not elsewhere, and is kept for its opening", async () => {
    const phone = await b.device("telephone", "Téléphone");
    const car = await b.device("autoradio");
    const tab = await b.device("tablette");
    const carStream = listen(await car("GET", "/evenements"), 150);
    const tabStream = listen(await tab("GET", "/evenements"), 150);
    const phoneStream = listen(await phone("GET", "/evenements"), 150);
    await wait(30);
    expect((await phone("POST", "/position", POS)).status).toBe(200);
    const carGot = events(await carStream).filter((e) => e.event === "position");
    expect(carGot.at(-1)!.data).toEqual({ from: "Téléphone", lat: 48.85, lon: 2.35, accuracy: 12, speed: 8.5, bearing: 270, altitude: 40, at: POS.at });
    expect(await tabStream).not.toContain("event: position");
    expect(await phoneStream).not.toContain("event: position");
    // A head unit that opens its stream later gets the last one.
    const later = events(await listen(await car("GET", "/evenements"), 60));
    expect(later.some((e) => e.event === "position" && e.data.from === "Téléphone")).toBe(true);
  });
  it("a position: 403 for a role that does not send, 400 out of bounds, 429 more than once every 5 seconds", async () => {
    const phone = await b.device("telephone");
    const car = await b.device("autoradio");
    expect((await car("POST", "/position", POS)).status).toBe(403);
    expect((await phone("POST", "/position", { ...POS, lat: 95 })).status).toBe(400);
    expect((await phone("POST", "/position", { ...POS, bearing: 400 })).status).toBe(400);
    expect((await phone("POST", "/position", "pas un objet")).status).toBe(400);
    expect((await phone("POST", "/position", POS)).status).toBe(200);
    expect((await phone("POST", "/position", POS)).status).toBe(429);
    b.advance(5_000);
    expect((await phone("POST", "/position", POS)).status).toBe(200);
  });
  it("a device's state is kept", async () => {
    const tab = await b.device("tablette");
    expect((await tab("POST", "/etat", { battery: 64, charging: false, screen: "on" })).status).toBe(200);
    expect((await tab("POST", "/etat", { battery: -1 })).status).toBe(400);
    expect(b.messages.reported(tab.id)).toMatchObject({ battery: 64, charging: false, screen: "on" });
  });
  it("a device removed gets nothing more, and its queue is forgotten", async () => {
    const phone = await b.device("telephone");
    const res = await phone("GET", "/evenements");
    const reading = listen(res, 300);
    await wait(20);
    b.registry.revoke(phone.id);
    expect(await reading).toContain("<fin>");
    expect(b.messages.notify(phone.id, "t", "x")).toBeUndefined();
    expect(b.messages.pending(phone.id)).toEqual([]);
    expect((await phone("POST", "/recu", { ids: [crypto.randomUUID()] })).status).toBe(401);
    expect((await phone("POST", "/position", POS)).status).toBe(401);
  });
});

describe("without the devices' messages", () => {
  it("their routes answer 404, the stream of states still works", async () => {
    const b = await bench(ROLES, { messages: undefined, events: { subscribe: () => () => {} }, heartbeatMs: 1000 });
    const phone = await b.device("telephone");
    expect((await phone("POST", "/recu", { ids: [] })).status).toBe(404);
    expect((await phone("POST", "/position", POS)).status).toBe(404);
    expect((await phone("POST", "/etat", { battery: 1 })).status).toBe(404);
    const res = await phone("GET", "/evenements");
    expect(res.status).toBe(200);
    res.body!.cancel().catch(() => {});
    b.close();
  });
  it("the stream opens with the messages alone, without Home Assistant's events", async () => {
    const b = await bench(ROLES, { heartbeatMs: 1000 });
    const phone = await b.device("telephone");
    b.messages.notify(phone.id, "Seul", "x");
    const got = events(await listen(await phone("GET", "/evenements"), 60));
    expect(got.map((e) => e.event)).toEqual(["message"]);
    b.close();
  });
});
