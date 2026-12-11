import { describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import type { Device } from "./devices.js";
import { DeviceMessages, ORDER_KINDS, ORDER_TTL, parseOrder, type Outgoing } from "./device-messages.js";

// L'ordre « rentrer » (conception « finir la montre » du 11 décembre 2026, § 2 et § 3) : il ne va
// qu'aux téléphones `phone: "tout"` actifs du propriétaire du tour, par la file d'ordres habituelle.
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, notify: true, sendPosition: true, phone: "tout" },
  { name: "telecommande", device: true, admin: true, phone: "telecommande" },
  { name: "autoradio", device: true, positions: ["telephone"] },
  { name: "tablette", device: true, views: ["commandes"] },
] });
const T0 = 2_000_000_000_000;
const dev = (id: string, role: string, owner: string | undefined, state: Device["state"] = "active"): Device =>
  ({ id, name: `Appareil ${id.slice(0, 2)}`, role, publicKey: "", fingerprint: "", state, createdAt: 0, ...(owner ? { owner } : {}) });
const A = "a".repeat(24), B = "b".repeat(24), C = "c".repeat(24), D = "d".repeat(24), E = "e".repeat(24), F = "f".repeat(24), G = "1".repeat(24);

function make() {
  let t = T0;
  const devices = [
    dev(A, "telephone", "alex"),            // le téléphone d'Alex : seul destinataire
    dev(B, "telephone", "lea"),             // le téléphone d'une autre personne
    dev(C, "telephone", "alex", "revoked"), // révoqué
    dev(D, "telecommande", "alex"),         // pas un téléphone « tout »
    dev(E, "autoradio", "alex"),
    dev(F, "tablette", "alex"),
    dev(G, "telephone", undefined),         // sans propriétaire
  ];
  const m = new DeviceMessages({ roles: ROLES, devices: { list: () => devices }, now: () => t, log: () => {} });
  return { m, advance: (ms: number) => { t += ms; } };
}

describe("L'ordre « rentrer »", () => {
  it("fait partie de la liste fermée, avec la seule valeur « pied » ou « velo »", () => {
    expect(ORDER_KINDS).toContain("rentrer");
    expect(parseOrder({ kind: "rentrer", value: "pied" })).toEqual({ kind: "rentrer", value: "pied" });
    expect(parseOrder({ kind: "rentrer", value: "velo" })).toEqual({ kind: "rentrer", value: "velo" });
    for (const bad of ["vélo", "voiture", "", "PIED", 1, null, undefined]) expect(parseOrder({ kind: "rentrer", value: bad }), String(bad)).toBeUndefined();
    expect(parseOrder({ kind: "rentrer", value: "pied", lat: 48.8 })).toBeUndefined();
  });

  it("ne va qu'aux téléphones « tout » actifs du propriétaire", () => {
    const { m } = make();
    const recus = new Map<string, Outgoing[]>();
    for (const id of [A, B, C, D, E, F, G]) m.subscribe(id, (o) => recus.set(id, [...(recus.get(id) ?? []), o]));
    expect(m.rentrer("alex", "velo")).toBe(1);
    expect([...recus.keys()]).toEqual([A]);
    const [o] = recus.get(A)!;
    expect(o.event).toBe("ordre");
    expect(Object.keys(o.data).sort()).toEqual(["at", "id", "kind", "value"]);
    expect(o.data).toMatchObject({ kind: "rentrer", value: "velo", at: T0 });
    for (const id of [B, C, D, E, F, G]) expect(m.pending(id).filter((x) => x.event === "ordre"), id).toEqual([]);
  });

  it("une personne sans téléphone, ou un mode invalide : rien ne part", () => {
    const { m } = make();
    expect(m.rentrer("camille", "pied")).toBe(0);
    expect(m.rentrer("", "pied")).toBe(0);
    expect(m.rentrer("alex", "voiture" as "pied")).toBe(0);
    expect(m.pending(A).filter((x) => x.event === "ordre")).toEqual([]);
  });

  it("passe par la file : rejoué à l'ouverture moins de 2 minutes, oublié ensuite", () => {
    const { m, advance } = make();
    expect(m.rentrer("alex", "pied")).toBe(1);
    advance(ORDER_TTL - 1000);
    expect(m.pending(A).filter((x) => x.event === "ordre").map((x) => x.data)).toEqual([expect.objectContaining({ kind: "rentrer", value: "pied" })]);
    advance(2000);
    expect(m.pending(A).filter((x) => x.event === "ordre")).toEqual([]);
  });

  it("ne part jamais par l'envoi général des ordres (order) : ni à un rôle, ni à un appareil, ni à tous", () => {
    const { m } = make();
    for (const to of ["all", "telephone", A]) expect(m.order(to, { kind: "rentrer", value: "pied" }), to).toBe(0);
    expect(m.pending(A).filter((x) => x.event === "ordre")).toEqual([]);
  });
});
