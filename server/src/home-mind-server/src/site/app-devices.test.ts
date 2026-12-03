import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], phone: "tout" },
  { name: "autoradio", device: true, read: ["sensor.*"], phone: "telecommande" },
  { name: "tablette", device: true, views: ["commandes"] },
] });
const spki = () => generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey.export({ format: "der", type: "spki" }).toString("base64");

describe("managing the devices from the application", () => {
  let b: Bench;
  beforeAll(async () => { b = await bench(ROLES, {}); });
  afterAll(() => b.close());

  it("is refused to a device whose role is not admin", async () => {
    const car = await b.device("autoradio");
    expect((await car("GET", "/appareils")).status).toBe(403);
    expect((await car("POST", "/appareils/code", { nom: "x", role: "tablette" })).status).toBe(403);
    expect((await car("POST", "/appareils/revoquer", { id: car.id })).status).toBe(403);
  });

  it("lists the roles and the devices, never a key", async () => {
    const phone = await b.device("telephone", "Téléphone");
    await phone("POST", "/etat", { battery: 80, capacites: ["sms"] });
    const res = await phone("GET", "/appareils");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { roles: unknown[]; appareils: Array<Record<string, unknown>> };
    expect(body.roles).toEqual([{ nom: "telephone", admin: true }, { nom: "autoradio", admin: false }, { nom: "tablette", admin: false }]);
    const me = body.appareils.find((a) => a.id === phone.id)!;
    expect(me).toMatchObject({ nom: "Téléphone", role: "telephone", etat: "active", verrouille: false, capacites: ["sms"], rapporte: { battery: 80 } });
    expect(typeof me.empreinte).toBe("string");
    expect(typeof me.cree).toBe("number");
    expect(JSON.stringify(body)).not.toContain("publicKey");
  });

  it("gives a pairing code for a device role", async () => {
    const phone = await b.device("telephone");
    const res = await phone("POST", "/appareils/code", { nom: "Tablette du salon", role: "tablette" });
    expect(res.status).toBe(200);
    const made = (await res.json()) as { code: string; expire: number };
    expect(made.code).toMatch(/^[A-Z2-9]{9}$/);
    expect(made.expire).toBeGreaterThan(0);
    expect((await phone("POST", "/appareils/code", { nom: "x", role: "proprietaire" })).status).toBe(400);
    expect((await phone("POST", "/appareils/code", { nom: "", role: "tablette" })).status).toBe(400);
  });

  it("confirms with the owner of the administrator device", async () => {
    const phone = await b.device("telephone");
    const claimed = b.registry.claim(b.registry.createCode("tablette", "Nouvelle").code, spki(), "192.0.2.9");
    if (!claimed.ok) throw new Error("claim");
    const res = await phone("POST", "/appareils/confirmer", { id: claimed.deviceId });
    expect(res.status).toBe(200);
    const d = b.registry.list().find((x) => x.id === claimed.deviceId)!;
    expect(d.state).toBe("active");
    expect(d.owner).toBe("proprietaire");
    expect((await phone("POST", "/appareils/confirmer", { id: claimed.deviceId })).status).toBe(404);
    expect((await phone("POST", "/appareils/confirmer", { id: "pas-un-id" })).status).toBe(400);
  });

  it("unlocks and tests a device", async () => {
    const phone = await b.device("telephone");
    const tab = await b.device("tablette");
    expect((await phone("POST", "/appareils/deverrouiller", { id: tab.id })).status).toBe(200);
    expect((await phone("POST", "/appareils/essai", { id: tab.id })).status).toBe(200);
    expect(b.messages.pending(tab.id).some((o) => o.event === "message")).toBe(true);
  });

  it("revokes, but never itself nor the last active administrator", async () => {
    const r = await bench(ROLES, {});
    try {
      const a = await r.device("telephone");
      const car = await r.device("autoradio");
      expect((await a("POST", "/appareils/revoquer", { id: a.id })).status).toBe(409);
      expect((await a("POST", "/appareils/revoquer", { id: car.id })).status).toBe(200);
      expect(r.registry.list().find((x) => x.id === car.id)!.state).toBe("revoked");
      expect((await a("POST", "/appareils/revoquer", { id: car.id })).status).toBe(404);
      const b2 = await r.device("telephone");
      expect((await b2("POST", "/appareils/revoquer", { id: a.id })).status).toBe(200);
      // b2 is now the last administrator: still refused, as itself.
      expect((await b2("POST", "/appareils/revoquer", { id: b2.id })).status).toBe(409);
    } finally {
      r.close();
    }
  });
  it("never unlocks itself (409)", async () => {
    const phone = await b.device("telephone");
    expect((await phone("POST", "/appareils/deverrouiller", { id: phone.id })).status).toBe(409);
  });

  it("leaves the administrator roles to the site's page (403), and tells the owner of every gesture", async () => {
    const told: string[] = [];
    const ha = { states: async () => [], call: async (domain: string, service: string, _ids: string[], data: Record<string, unknown>) => { if (domain === "persistent_notification" && service === "create") told.push(String(data.message)); return undefined; } };
    const r = await bench(ROLES, { ha: ha as never });
    try {
      const phone = await r.device("telephone", "Téléphone");
      const res = await phone("POST", "/appareils/code", { nom: "Autre", role: "telephone" });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "admin roles are paired from the site" });
      const claimed = r.registry.claim(r.registry.createCode("telephone", "Intrus").code, spki(), "192.0.2.9");
      if (!claimed.ok) throw new Error("claim");
      expect((await phone("POST", "/appareils/confirmer", { id: claimed.deviceId })).status).toBe(403);
      expect(r.registry.list().find((x) => x.id === claimed.deviceId)!.state).not.toBe("active");
      expect(told).toEqual([]);

      const made = (await (await phone("POST", "/appareils/code", { nom: "Tablette", role: "tablette" })).json()) as { code: string };
      expect(told).toEqual(["L'appareil « Téléphone » a créé un code d'appairage pour le rôle tablette depuis l'application."]);
      expect(told.join(" ")).not.toContain(made.code);
      const tab = r.registry.claim(made.code, spki(), "192.0.2.9");
      if (!tab.ok) throw new Error("claim");
      expect((await phone("POST", "/appareils/confirmer", { id: tab.deviceId })).status).toBe(200);
      expect((await phone("POST", "/appareils/deverrouiller", { id: tab.deviceId })).status).toBe(200);
      expect((await phone("POST", "/appareils/revoquer", { id: tab.deviceId })).status).toBe(200);
      expect(told.slice(1)).toEqual([
        "L'appareil « Téléphone » a confirmé l'appareil « Tablette » depuis l'application.",
        "L'appareil « Téléphone » a déverrouillé le désarmement de l'appareil « Tablette » depuis l'application.",
        "L'appareil « Téléphone » a révoqué l'appareil « Tablette » depuis l'application.",
      ]);
    } finally {
      r.close();
    }
  });
});
