import { describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import type { Device } from "./devices.js";
import { DeviceMessages, ORDER_KINDS, ORDRES_PERSONNELS, parseOrder, type Outgoing } from "./device-messages.js";

// L'ordre « destination » (contrat L3 ↔ L6, mur complet 0.90.0) : « Au téléphone » depuis l'Explorer du mur.
// Il ne va qu'aux téléphones `phone: "tout"` actifs du propriétaire, par `destination()` seulement.
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, notify: true, sendPosition: true, phone: "tout" },
  { name: "telecommande", device: true, admin: true, phone: "telecommande" },
  { name: "tablette", device: true, views: ["commandes"] },
] });
const T0 = 2_000_000_000_000;
const dev = (id: string, role: string, owner: string | undefined, state: Device["state"] = "active"): Device =>
  ({ id, name: `Appareil ${id.slice(0, 2)}`, role, publicKey: "", fingerprint: "", state, createdAt: 0, ...(owner ? { owner } : {}) });
const A = "a".repeat(24), B = "b".repeat(24), C = "c".repeat(24), D = "d".repeat(24), F = "f".repeat(24);

function make() {
  const devices = [dev(A, "telephone", "alex"), dev(B, "telephone", "lea"), dev(C, "telephone", "alex", "revoked"), dev(D, "telecommande", "alex"), dev(F, "tablette", "alex")];
  return new DeviceMessages({ roles: ROLES, devices: { list: () => devices }, now: () => T0, log: () => {} });
}
const BON = { kind: "destination", value: "transit", nom: "Avenue de la Porte d'Orléans", lat: 48.82345, lon: 2.32567 };

describe("L'ordre « destination »", () => {
  it("fait partie de la liste fermée et des ordres personnels, au schéma strict du contrat", () => {
    expect(ORDER_KINDS).toContain("destination");
    expect(ORDRES_PERSONNELS.has("destination")).toBe(true);
    expect(parseOrder(BON)).toEqual(BON);
    for (const value of ["car", "transit", "pedestrian", "bicycle"]) expect(parseOrder({ ...BON, value }), value).toBeTruthy();
    for (const bad of [
      { ...BON, value: "voiture" }, { ...BON, value: undefined }, { ...BON, nom: "" }, { ...BON, nom: "   " }, { ...BON, nom: 3 },
      { ...BON, lat: 91 }, { ...BON, lon: -181 }, { ...BON, lat: Number.NaN }, { ...BON, lat: "48.8" }, { ...BON, mode: "car" },
      { kind: "destination", value: "car", nom: "X", lat: 1 },
    ]) expect(parseOrder(bad), JSON.stringify(bad)).toBeUndefined();
  });

  it("nettoie le nom (contrôles, invisibles) et le borne à 120 caractères", () => {
    const o = parseOrder({ ...BON, nom: "Gare\u0007 du​ Nord\n" + "x".repeat(300) }) as { nom: string };
    expect(o.nom.startsWith("Gare du Nord")).toBe(true);
    expect(Array.from(o.nom).length).toBe(120);
  });

  it("ne va qu'aux téléphones « tout » actifs du propriétaire, coordonnées à 5 décimales, rien d'autre", () => {
    const m = make();
    const recus = new Map<string, Outgoing[]>();
    for (const id of [A, B, C, D, F]) m.subscribe(id, (o) => recus.set(id, [...(recus.get(id) ?? []), o]));
    expect(m.destination("alex", { value: "car", nom: "Gare", lat: 48.123456789, lon: 2.987654321 })).toBe(1);
    expect([...recus.keys()]).toEqual([A]);
    const [o] = recus.get(A)!;
    expect(o.event).toBe("ordre");
    expect(Object.keys(o.data).sort()).toEqual(["at", "id", "kind", "lat", "lon", "nom", "value"]);
    expect(o.data).toMatchObject({ kind: "destination", value: "car", nom: "Gare", lat: 48.12346, lon: 2.98765 });
  });

  it("une personne sans téléphone, ou un ordre invalide : 0, rien ne part", () => {
    const m = make();
    expect(m.destination("camille", { value: "car", nom: "Gare", lat: 1, lon: 1 })).toBe(0);
    expect(m.destination("", { value: "car", nom: "Gare", lat: 1, lon: 1 })).toBe(0);
    expect(m.destination("alex", { value: "avion" as "car", nom: "Gare", lat: 1, lon: 1 })).toBe(0);
    expect(m.destination("alex", { value: "car", nom: "", lat: 1, lon: 1 })).toBe(0);
    expect(m.destination("alex", { value: "car", nom: "Gare", lat: 100, lon: 1 })).toBe(0);
    expect(m.pending(A).filter((x) => x.event === "ordre")).toEqual([]);
  });

  it("ne part jamais par l'envoi général des ordres (order)", () => {
    const m = make();
    for (const to of ["all", "telephone", A]) expect(m.order(to, BON as never), to).toBe(0);
    expect(m.pending(A).filter((x) => x.event === "ordre")).toEqual([]);
  });
});
