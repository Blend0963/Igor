import { describe, expect, it } from "vitest";
import { createHaEvents } from "./ha-events.js";

/** A fake Home Assistant WebSocket: records what it is sent, answers what the test says. */
class FakeSocket {
  sent: Record<string, unknown>[] = [];
  private listeners: Record<string, ((e: { data?: unknown }) => void)[]> = {};
  addEventListener(type: string, l: (e: { data?: unknown }) => void) { (this.listeners[type] ??= []).push(l); }
  send(data: string) { this.sent.push(JSON.parse(data)); }
  close() { this.emit("close"); }
  emit(type: string, data?: unknown) { for (const l of this.listeners[type] ?? []) l({ data: data === undefined ? undefined : JSON.stringify(data) }); }
}
const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const change = (id: number, entity_id: string, state: string) => ({ id, type: "event", event: { event_type: "state_changed", data: { entity_id, new_state: { entity_id, state, attributes: { friendly_name: "x" }, last_changed: "", last_updated: "" } } } });

describe("the stream of Home Assistant's changes", () => {
  it("signs in, subscribes once, and hands each change to every listener", async () => {
    const sockets: FakeSocket[] = [];
    const events = createHaEvents("http://ha.example:8123", "TOKEN", (url) => { expect(url).toBe("ws://ha.example:8123/api/websocket"); const s = new FakeSocket(); sockets.push(s); return s; }, { retryMs: 10 });
    const a: string[] = [], b: string[] = [];
    const stopA = events.subscribe((s) => a.push(`${s.entity_id}=${s.state}`));
    events.subscribe((s) => b.push(s.entity_id));
    const ws = sockets[0];
    ws.emit("message", { type: "auth_required" });
    expect(ws.sent[0]).toEqual({ type: "auth", access_token: "TOKEN" });
    ws.emit("message", { type: "auth_ok" });
    expect(ws.sent[1]).toMatchObject({ type: "subscribe_events", event_type: "state_changed" });
    ws.emit("message", change(ws.sent[1].id as number, "light.salon", "on"));
    expect(a).toEqual(["light.salon=on"]);
    expect(b).toEqual(["light.salon"]);
    stopA();
    ws.emit("message", change(ws.sent[1].id as number, "light.salon", "off"));
    expect(a).toEqual(["light.salon=on"]);
    expect(sockets.length).toBe(1);
  });
  it("a removed entity (no new state) is not handed on", async () => {
    const sockets: FakeSocket[] = [];
    const events = createHaEvents("http://ha.example", "T", () => { const s = new FakeSocket(); sockets.push(s); return s; });
    const seen: string[] = [];
    events.subscribe((s) => seen.push(s.entity_id));
    sockets[0].emit("message", { type: "auth_ok" });
    sockets[0].emit("message", { id: 1, type: "event", event: { event_type: "state_changed", data: { entity_id: "light.x", new_state: null } } });
    expect(seen).toEqual([]);
  });
  it("reconnects after the line drops, and stops when nobody listens", async () => {
    const sockets: FakeSocket[] = [];
    const events = createHaEvents("http://ha.example", "T", () => { const s = new FakeSocket(); sockets.push(s); return s; }, { retryMs: 10 });
    const stop = events.subscribe(() => {});
    sockets[0].emit("close");
    await wait(30);
    expect(sockets.length).toBe(2);
    stop();
    sockets[1].emit("close");
    await wait(30);
    expect(sockets.length).toBe(2);
  });
  it("says when it came back after a drop, not on the first sign-in", async () => {
    const sockets: FakeSocket[] = [];
    const events = createHaEvents("http://ha.example", "T", () => { const s = new FakeSocket(); sockets.push(s); return s; }, { retryMs: 10 });
    let back = 0;
    events.subscribe(() => {}, () => back++);
    sockets[0].emit("message", { type: "auth_ok" });
    expect(back).toBe(0);
    sockets[0].emit("close");
    await wait(30);
    sockets[1].emit("message", { type: "auth_ok" });
    expect(back).toBe(1);
  });
  it("opens nothing until someone listens", () => {
    let opened = 0;
    createHaEvents("http://ha.example", "T", () => { opened++; return new FakeSocket(); });
    expect(opened).toBe(0);
  });
});
