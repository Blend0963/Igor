import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, HOST, type Bench } from "./app-test-kit.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, talk: true, read: ["*"], dashboards: [] },
  { name: "tablette", device: true, views: ["commandes"], dashboards: [] },
] });

describe("the application's voice, transcribed by the site", () => {
  let b: Bench;
  const heard: { size: number; mime: string }[] = [];
  beforeAll(async () => {
    b = await bench(ROLES, { askFromDevice: async () => ({ answer: "" }), transcribe: async (audio: Buffer, mime: string) => { heard.push({ size: audio.length, mime }); return "allume le salon"; } });
  });
  afterAll(() => b.close());
  const audio = (n: number) => Buffer.alloc(n, 7);

  it("transcribes a signed recording", async () => {
    const phone = await b.device("telephone");
    const res = await phone("POST", "/igor/stt", audio(20_000), "audio/mp4");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "allume le salon" });
    expect(heard.at(-1)).toEqual({ size: 20_000, mime: "audio/mp4" });
  });
  it("refuses an empty recording", async () => {
    const phone = await b.device("telephone");
    const before = heard.length;
    expect((await phone("POST", "/igor/stt", Buffer.alloc(0), "audio/mp4")).status).toBe(400);
    expect(heard.length).toBe(before);
  });
  it("refuses more than 8 MB", async () => {
    const phone = await b.device("telephone");
    expect((await phone("POST", "/igor/stt", audio(8 * 1024 * 1024 + 1), "audio/webm")).status).toBe(413);
  });
  it("refuses a type that is not audio", async () => {
    const phone = await b.device("telephone");
    expect((await phone("POST", "/igor/stt", audio(100), "application/json")).status).toBe(400);
  });
  it("a role without talk is refused", async () => {
    const tab = await b.device("tablette");
    expect((await tab("POST", "/igor/stt", audio(100), "audio/mp4")).status).toBe(403);
  });
  it("refuses an unsigned recording", async () => {
    const res = await fetch(`${b.origin}/site/app/igor/stt`, { method: "POST", headers: { "content-type": "audio/mp4", host: HOST }, body: audio(100) });
    expect(res.status).toBe(401);
  });
});
