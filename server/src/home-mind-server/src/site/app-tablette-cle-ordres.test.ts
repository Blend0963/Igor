import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";

// Les rôles de la maison (maj-site.sh) : la tablette prend « tablette-verrouillee » sans la clé.
const ROLES = parseRoles({
  roles: [
    { name: "mur", device: true, wall: true, key_locked: "mur-verrouille", read: ["light.*"] },
    { name: "mur-verrouille", device: true },
    { name: "tablette", device: true, read: ["light.*"], son: true, key_locked: "tablette-verrouillee" },
    { name: "tablette-verrouillee", device: true },
  ],
});
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function listen(res: Response, ms: number): Promise<string> {
  const reader = res.body!.getReader();
  let text = "";
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const part = await Promise.race([reader.read(), wait(end - Date.now()).then(() => null)]);
    if (!part || part.done) break;
    text += new TextDecoder().decode(part.value);
  }
  reader.cancel().catch(() => {});
  return text;
}

describe("clé retirée : les ordres « tablette » arrivent à la tablette verrouillée", () => {
  let b: Bench;
  let cle = "off";
  beforeAll(async () => {
    b = await bench(ROLES, { readState: (id) => (id === "binary_sensor.igor_cle" ? { state: cle } : undefined), streamCheckMs: 40, heartbeatMs: 30 });
  });
  afterAll(() => b.close());

  it("clé off : la tablette est « tablette-verrouillee », son flux reçoit l'écran éteint envoyé à « tablette »", async () => {
    cle = "off";
    const tab = await b.device("tablette", "Tablette");
    expect(((await (await tab("GET", "/me")).json()) as { role: string }).role).toBe("tablette-verrouillee");
    const res = await tab("GET", "/evenements");
    expect(res.status).toBe(200);
    const lu = listen(res, 200);
    await wait(30);
    expect(b.messages.order("tablette", { kind: "ecran", value: "off" })).toBe(1);
    const text = await lu;
    expect(text).toMatch(/event: ordre\ndata: \{[^\n]*"kind":"ecran","value":"off"/);
  });

  it("un ordre envoyé au nom verrouillé (« tablette-verrouillee ») l'atteint aussi", async () => {
    const tab = await b.device("tablette", "Tablette 2");
    expect(b.messages.order("tablette-verrouillee", { kind: "ecran", value: "off" })).toBeGreaterThanOrEqual(1);
    const res = await tab("GET", "/evenements");
    const text = await listen(res, 120);
    expect(text).toContain('"kind":"ecran","value":"off"');
  });

  it("un ordre en attente (tablette hors ligne) est rendu à l'ouverture du flux, clé toujours retirée", async () => {
    cle = "off";
    const tab = await b.device("tablette", "Tablette 3");
    b.messages.order(tab.id, { kind: "ecran", value: "on" });
    const text = await listen(await tab("GET", "/evenements"), 120);
    expect(text).toContain('"kind":"ecran","value":"on"');
  });
});
