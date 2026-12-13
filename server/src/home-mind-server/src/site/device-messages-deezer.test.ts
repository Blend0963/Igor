import { describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import type { Device } from "./devices.js";
import { DeviceMessages, ORDER_KINDS, parseOrder, type Outgoing } from "./device-messages.js";
import { executerAutoradioDeezer, outilsAutoradioDeezer, setAutoradioDeezerAccess } from "../llm/autoradio-deezer-outil.js";
import { toolRefusal } from "../llm/tool-policy.js";

// B2 : l'ordre « deezer » ne va qu'aux autoradios (rôle `vehicle`) actifs du propriétaire du tour.
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, notify: true, phone: "tout" },
  { name: "autoradio", device: true, vehicle: true },
  { name: "tablette", device: true, views: ["commandes"] },
] });
const dev = (id: string, role: string, owner: string | undefined, state: Device["state"] = "active"): Device =>
  ({ id, name: `Appareil ${id.slice(0, 2)}`, role, publicKey: "", fingerprint: "", state, createdAt: 0, ...(owner ? { owner } : {}) });
const A = "a".repeat(24), B = "b".repeat(24), C = "c".repeat(24), D = "d".repeat(24), E = "e".repeat(24);

function make() {
  const devices = [dev(A, "autoradio", "alex"), dev(B, "autoradio", "lea"), dev(C, "autoradio", "alex", "revoked"), dev(D, "telephone", "alex"), dev(E, "tablette", "alex")];
  return new DeviceMessages({ roles: ROLES, devices: { list: () => devices }, now: () => 2_000_000_000_000, log: () => {} });
}

describe("L'ordre « deezer »", () => {
  it("liste fermée ; « chercher » exige un texte, les autres n'en ont pas", () => {
    expect(ORDER_KINDS).toContain("deezer");
    expect(parseOrder({ kind: "deezer", value: "pause" })).toEqual({ kind: "deezer", value: "pause" });
    expect(parseOrder({ kind: "deezer", value: "chercher", texte: "  Daft\u0000 Punk " })).toEqual({ kind: "deezer", value: "chercher", texte: "Daft Punk" });
    expect(parseOrder({ kind: "deezer", value: "chercher" })).toBeUndefined();
    expect(parseOrder({ kind: "deezer", value: "pause", texte: "x" })).toBeUndefined();
    expect(parseOrder({ kind: "deezer", value: "stop" })).toBeUndefined();
    expect(parseOrder({ kind: "deezer", value: "pause", autre: 1 })).toBeUndefined();
  });

  it("ne va qu'aux autoradios actifs du propriétaire, jamais par order()", () => {
    const m = make();
    const recus = new Map<string, Outgoing[]>();
    for (const id of [A, B, C, D, E]) m.subscribe(id, (o) => recus.set(id, [...(recus.get(id) ?? []), o]));
    expect(m.deezer("alex", "chercher", "Daft Punk")).toBe(1);
    expect([...recus.keys()]).toEqual([A]);
    expect(recus.get(A)![0].data).toMatchObject({ kind: "deezer", value: "chercher", texte: "Daft Punk" });
    expect(m.deezer("camille", "pause")).toBe(0);
    expect(m.deezer("alex", "chercher")).toBe(0);
    for (const to of ["all", "autoradio", A]) expect(m.order(to, { kind: "deezer", value: "pause" }), to).toBe(0);
  });

  it("l'outil : même public que « rentrer », vérifie ses arguments, appelle l'accès", () => {
    expect(outilsAutoradioDeezer({ rentrer: true })).toHaveLength(1);
    expect(toolRefusal("autoradio_deezer", { rentrer: false })).toBeTruthy();
    expect(toolRefusal("autoradio_deezer", { rentrer: true, unattended: true })).toBeTruthy();
    expect(toolRefusal("autoradio_deezer", { rentrer: true, fromDevice: true })).toBeTruthy();
    const appels: unknown[] = [];
    setAutoradioDeezerAccess({ envoyer: (p, g, t) => { appels.push([p, g, t]); return 1; } });
    try {
      expect(executerAutoradioDeezer({ geste: "suivant" }, undefined)).toHaveProperty("error");
      expect(executerAutoradioDeezer({ geste: "chercher" }, "alex")).toHaveProperty("error");
      expect(executerAutoradioDeezer({ geste: "danser" }, "alex")).toHaveProperty("error");
      expect(executerAutoradioDeezer({ geste: "chercher", texte: "Daft Punk" }, "alex")).toMatchObject({ success: true, autoradios: 1 });
      expect(appels).toEqual([["alex", "chercher", "Daft Punk"]]);
    } finally { setAutoradioDeezerAccess(undefined); }
  });
});
