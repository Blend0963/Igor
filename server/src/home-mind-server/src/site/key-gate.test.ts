import { describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { etatCle, roleEffectif } from "./key-gate.js";

const ROLES = parseRoles({
  roles: [
    { name: "proprietaire", groups: ["admins"], read: ["*"] },
    { name: "mur", device: true, wall: true, key_locked: "mur-verrouille", read: ["light.*"] },
    { name: "mur-verrouille", device: true },
    { name: "tablette", device: true, read: ["light.*"] },
  ],
});
const mur = ROLES.find((r) => r.name === "mur")!;
const tablette = ROLES.find((r) => r.name === "tablette")!;
const lire = (state: string | undefined) => (id: string) => (id === "binary_sensor.igor_cle" && state !== undefined ? { state } : undefined);

describe("le rôle selon la clé", () => {
  it("la clé « on » laisse le rôle du mur", () => {
    expect(roleEffectif(mur, ROLES, etatCle(lire("on"))).name).toBe("mur");
  });

  it.each(["off", "unavailable", "unknown", "ON", "On", ""])("la clé « %s » verrouille", (state) => {
    expect(roleEffectif(mur, ROLES, etatCle(lire(state))).name).toBe("mur-verrouille");
  });

  it("une clé absente, ou Home Assistant injoignable, verrouille", () => {
    expect(roleEffectif(mur, ROLES, etatCle(lire(undefined))).name).toBe("mur-verrouille");
    expect(roleEffectif(mur, ROLES, etatCle(() => { throw new Error("déconnecté"); })).name).toBe("mur-verrouille");
  });

  it("un rôle sans key_locked est rendu tel quel, quelle que soit la clé", () => {
    for (const cle of ["on", "off", "inconnu"] as const) expect(roleEffectif(tablette, ROLES, cle)).toBe(tablette);
  });

  it("le rôle verrouillé a disparu de la liste : un rôle vide, jamais le rôle ouvert", () => {
    const seul = roleEffectif(mur, [mur], "off");
    expect(seul.name).toBe("mur-verrouille");
    expect(seul.read).toEqual([]);
    expect(seul.call).toEqual([]);
    expect(seul.wall).toBeFalsy();
    expect(seul.talk).toBe(false);
  });
});

describe("parseRoles et key_locked", () => {
  const base = { name: "mur", device: true, wall: true, read: ["light.*"] };
  it("refuse un key_locked qui nomme un rôle inexistant", () => {
    expect(() => parseRoles({ roles: [{ ...base, key_locked: "absent" }] })).toThrow(/key_locked/);
  });
  it("refuse un key_locked qui nomme un rôle de personne", () => {
    expect(() => parseRoles({ roles: [{ ...base, key_locked: "gens" }, { name: "gens", groups: ["g"] }] })).toThrow(/key_locked/);
  });
  it("refuse un key_locked sur un rôle de personne", () => {
    expect(() => parseRoles({ roles: [{ name: "gens", groups: ["g"], key_locked: "v" }, { name: "v", device: true }] })).toThrow();
  });
  it("refuse un key_locked qui nomme un rôle administrateur, ou lui-même", () => {
    expect(() => parseRoles({ roles: [{ ...base, key_locked: "adm" }, { name: "adm", device: true, admin: true }] })).toThrow(/key_locked/);
    expect(() => parseRoles({ roles: [{ ...base, key_locked: "mur" }] })).toThrow(/key_locked/);
  });
  it("wall est réservé aux rôles d'appareil", () => {
    expect(() => parseRoles({ roles: [{ name: "gens", groups: ["g"], wall: true }] })).toThrow();
  });
  it("refuse un rôle mur sans key_locked, ou administrateur", () => {
    expect(() => parseRoles({ roles: [base] })).toThrow(/key_locked/);
    expect(() => parseRoles({ roles: [{ ...base, admin: true, key_locked: "v" }, { name: "v", device: true }] })).toThrow(/admin/);
  });
  it("refuse un rôle verrouillé qui parle, commande, ou est lui-même un mur", () => {
    for (const ferme of [{ talk: true }, { wall: true, key_locked: "mur" }, { call: [{ services: ["light.turn_on"], bare: true }] }, { geo: "carte" }, { son: true }]) {
      expect(() => parseRoles({ roles: [{ ...base, key_locked: "v" }, { name: "v", device: true, ...ferme }] })).toThrow(/locked role/);
    }
  });
  it("accepte la paire mur / mur-verrouille", () => {
    expect(ROLES.find((r) => r.name === "mur")!.key_locked).toBe("mur-verrouille");
  });
});
