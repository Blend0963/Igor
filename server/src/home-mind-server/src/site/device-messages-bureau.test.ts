import { describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import { parseRoles } from "./roles.js";
import type { Device } from "./devices.js";
import { DeviceMessages, ORDER_KINDS, parseOrder, type Outgoing } from "./device-messages.js";
import { createDevicesApiRouter } from "../api/devices-api.js";

// Igor sur le PC (lot 1) : le droit `bureau`, les ordres neufs, l'ordre retiré de la file, la retenue.
const ROLE = { name: "bureau", device: true, bureau: true };
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, phone: "tout", notify: true },
  ROLE,
  { name: "tablette", device: true, notify: true },
] });
const T0 = 2_000_000_000_000;
const dev = (id: string, role: string, owner?: string): Device => ({ id, name: role, role, publicKey: "", fingerprint: "", state: "active", createdAt: 0, ...(owner ? { owner } : {}) });
const TEL = "a".repeat(24), PC = "b".repeat(24), TAB = "c".repeat(24);
function make() {
  let t = T0;
  const m = new DeviceMessages({ roles: ROLES, devices: { list: () => [dev(TEL, "telephone", "alex"), dev(PC, "bureau", "alex"), dev(TAB, "tablette", "sam")] }, now: () => t, log: () => {} });
  return { m, advance: (ms: number) => { t += ms; } };
}
const genres = (o: Outgoing[]) => o.map((x) => x.data.kind);

describe("le droit « bureau » d'un rôle", () => {
  it("faux par défaut ; pour un rôle d'appareil, jamais téléphone d'Igor", () => {
    expect(ROLES.map((r) => r.bureau)).toEqual([false, true, false]);
    expect(() => parseRoles({ roles: [{ ...ROLE, device: false, users: ["alex"] }] })).toThrow(/bureau/);
    // Depuis le 26 décembre 2026, un PC peut être administrateur comme le téléphone (site/pc-administrateur.test.ts).
    expect(() => parseRoles({ roles: [{ ...ROLE, admin: true }] })).not.toThrow();
    expect(() => parseRoles({ roles: [{ ...ROLE, admin: true, phone: "tout" }] })).toThrow(/bureau/);
    expect(() => parseRoles({ roles: [{ ...ROLE, phone: "tout" }] })).toThrow();
    expect(() => parseRoles({ roles: [{ ...ROLE, talk: true, notify: true }] })).not.toThrow();
    // Ni télécommande du téléphone non plus : le rôle ne se cumule avec aucun autre droit (app-bureau-durcissement.test.ts).
    expect(() => parseRoles({ roles: [{ ...ROLE, talk: true, notify: true, phone: "telecommande" }] })).toThrow(/bureau cannot go with/);
  });
  it("le rôle d'une clé retirée ne peut pas être un bureau", () => {
    expect(() => parseRoles({ roles: [{ name: "mur", device: true, wall: true, key_locked: "bureau" }, ROLE] })).toThrow(/locked role/);
  });
});

describe("les ordres neufs", () => {
  it("silence, verrouiller et concentration : leur forme exacte, et jamais par l'API externe", () => {
    expect(parseOrder({ kind: "silence" })).toEqual({ kind: "silence", value: null });
    expect(parseOrder({ kind: "verrouiller", value: null })).toEqual({ kind: "verrouiller", value: null });
    expect(parseOrder({ kind: "concentration", value: { active: true, jusqua: T0 } })).toEqual({ kind: "concentration", value: { active: true, jusqua: T0 } });
    expect(parseOrder({ kind: "concentration", value: { active: false, jusqua: null } })).toBeDefined();
    for (const mauvais of [{ kind: "silence", value: 1 }, { kind: "verrouiller", value: "non" }, { kind: "deverrouiller" }, { kind: "concentration" }, { kind: "concentration", value: { active: true } },
      { kind: "concentration", value: { active: true, jusqua: null, commande: "x" } }, { kind: "verrouiller", value: null, commande: "x" }]) expect(parseOrder(mauvais)).toBeUndefined();
    for (const k of ["silence", "verrouiller", "concentration"]) expect((ORDER_KINDS as readonly string[]).includes(k)).toBe(false);
  });
  it("l'API externe les refuse (400), rien ne part", async () => {
    const { m } = make();
    const app = express();
    app.use(express.json());
    app.use("/api/devices", createDevicesApiRouter({ messages: m, log: () => {} }));
    const server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/devices/order`;
    for (const kind of ["silence", "verrouiller", "concentration"]) {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: "all", kind, value: kind === "concentration" ? { active: true, jusqua: null } : null }) });
      expect(r.status).toBe(400);
    }
    server.close();
    expect(m.pending(PC)).toEqual([]);
    expect(m.pending(TEL)).toEqual([]);
  });
  it("verrouiller et concentration ne vont qu'aux appareils « bureau », même adressés à tous", () => {
    const { m } = make();
    expect(m.order("all", { kind: "verrouiller", value: null })).toBe(1);
    expect(m.order(TEL, { kind: "concentration", value: { active: true, jusqua: null } })).toBe(0);
    expect(m.ordreSuivi(TEL, { kind: "verrouiller", value: null }, 10)).toBeUndefined();
    expect(genres(m.pending(PC))).toEqual(["verrouiller"]);
    expect(m.pending(TEL)).toEqual([]);
    expect(m.pending(TAB)).toEqual([]);
  });
});

describe("un ordre retiré de la file", () => {
  it("n'est plus rejoué ; les autres ordres et les messages restent", () => {
    const { m } = make();
    m.notify(TEL, "Titre", "Texte");
    const suivi = m.ordreSuivi(TEL, { kind: "sonner", value: null }, 10_000)!;
    m.order(TEL, { kind: "sonner", value: null });
    m.order(TEL, { kind: "ecran", value: "on" });
    expect(m.retirerOrdres(TEL, "sonner", suivi.id)).toBe(1);
    expect(genres(m.pending(TEL))).toEqual(["notification", "sonner", "ecran"]);
    expect(m.retirerOrdres(TEL, "sonner")).toBe(1);
    expect(genres(m.pending(TEL))).toEqual(["notification", "ecran"]);
    expect(m.retirerOrdres(TEL, "sonner")).toBe(0);
    expect(m.retirerOrdres(PC, "sonner")).toBe(0);
  });
});

describe("la retenue des notifications (concentration)", () => {
  it("seule une note de l'API avec une sorte est proposée à la retenue ; gardée, elle n'est ni poussée ni donnée à l'ouverture", () => {
    const { m } = make();
    const vues: Array<string | undefined> = [];
    m.retenirSi((d, note) => { vues.push(note.sorte); return d.owner === "alex" && note.sorte === "colis"; });
    const recus: Outgoing[] = [];
    m.subscribe(PC, (o) => recus.push(o));
    m.notify("all", "Colis", "Arrivé", { sorte: "colis" });
    m.notify("all", "Alarme", "Intrusion", { sorte: "alarme" });
    m.notify("all", "Sans sorte", "x", {});
    m.notify(PC, "Du site", "x");
    m.notifyRoles("Veille", "x");
    m.notifierMaison("alex", "alarme", "Alarme", "x");
    expect([...new Set(vues)].sort()).toEqual(["alarme", "colis"]);
    expect(recus.map((o) => o.data.title)).toEqual(["Alarme", "Sans sorte", "Du site"]);
    expect(m.pending(PC).map((o) => o.data.title)).toEqual(["Alarme", "Sans sorte", "Du site"]);
    expect(m.pending(TAB).map((o) => o.data.title)).toEqual(["Colis", "Alarme", "Sans sorte", "Veille"]);
    expect(m.rendre([PC])).toBe(1);
    expect(recus.at(-1)!.data).toMatchObject({ title: "Colis", text: "Arrivé", kind: "notification" });
    expect(m.pending(PC).map((o) => o.data.title)).toContain("Colis");
    expect(m.pending(TEL).map((o) => o.data.title)).not.toContain("Colis");
    expect(m.rendre([PC, TEL])).toBe(1);
    expect(m.rendre([PC, TEL])).toBe(0);
  });
  it("une note gardée trop longtemps (24 h) n'est pas rendue ; une retenue qui échoue ne garde rien", () => {
    const { m, advance } = make();
    m.retenirSi(() => true);
    m.notify(PC, "Colis", "x", { sorte: "colis" });
    advance(24 * 3_600_000 + 1);
    expect(m.rendre([PC])).toBe(0);
    expect(m.pending(PC)).toEqual([]);
    m.retenirSi(() => { throw new Error("boum"); });
    m.notify(PC, "Colis", "x", { sorte: "colis" });
    expect(m.pending(PC).map((o) => o.data.title)).toEqual(["Colis"]);
  });
});
