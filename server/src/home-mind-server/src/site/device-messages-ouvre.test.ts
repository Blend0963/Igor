import { describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import type { Device } from "./devices.js";
import { DeviceMessages, OUVRE, ouvreValide, PANNEAUX } from "./device-messages.js";
import { annonceAdmins } from "./maj-veille.js";

const ROLES = parseRoles({ roles: [{ name: "telephone", device: true, admin: true, notify: true }] });
const PHONE = "a".repeat(24);
const dev = (id: string): Device => ({ id, name: "T", role: "telephone", publicKey: "", fingerprint: "", state: "active", createdAt: 0 });
const U = "0b5c9a3e-6f1d-4c2a-9e7b-1a2b3c4d5e6f";

describe("La destination d'une notification (`ouvre`) : un contrat figé", () => {
  it("accepte exactement note/<uuid>, agenda/<uuid> et agenda/<uuid>_<ms>", () => {
    expect(ouvreValide(`note/${U}`)).toBe(`note/${U}`);
    expect(ouvreValide(`agenda/${U}`)).toBe(`agenda/${U}`);
    expect(ouvreValide(`agenda/${U}_1765443600000`)).toBe(`agenda/${U}_1765443600000`);
    expect(OUVRE.test(`note/${U}`)).toBe(true);
  });

  it("refuse tout le reste : suffixe pour une note, majuscules, autre page, adresse, trop long", () => {
    for (const bad of [
      `note/${U}_1765443600000`, `note/${U.toUpperCase()}`, `agenda/${U}_`, `agenda/${U}_1234567890123456`, `rappel/${U}`,
      `note/${U}/x`, ` note/${U}`, `note/${U}\n`, "note/abc", `note/${"-".repeat(36)}`, `agenda/${"0".repeat(36)}`, `note/${U.replace(/-/g, "0")}`, "https://exemple.invalid", `agenda/${U}_12a`, "", 42, null, undefined,
    ]) expect(ouvreValide(bad)).toBeUndefined();
  });

  it("part avec la notification quand elle est exacte, jamais autrement", () => {
    const m = new DeviceMessages({ roles: ROLES, devices: { list: () => [dev(PHONE)] }, log: () => {} });
    m.notify(PHONE, "⏰ Rappel", "Courses", undefined, `note/${U}`);
    m.notify(PHONE, "⏰ Rappel", "Sans", undefined, "javascript:alert(1)");
    m.notify(PHONE, "Essai", "Rien");
    const datas = m.pending(PHONE).filter((o) => o.event === "message").map((o) => o.data);
    expect(datas[0]).toMatchObject({ kind: "notification", title: "⏰ Rappel", text: "Courses", ouvre: `note/${U}` });
    expect(datas[1]).not.toHaveProperty("ouvre");
    expect(datas[2]).not.toHaveProperty("ouvre");
  });

  it("0.95.0 : un panneau de la liste fermée, et rien d'autre (« panneau/reglages », majuscules, suffixe)", () => {
    for (const p of PANNEAUX) expect(ouvreValide(`panneau/${p}`)).toBe(`panneau/${p}`);
    for (const bad of ["panneau/reglages", "panneau/MAJ", "panneau/maj/x", "panneau/", "panneau/maj "]) expect(ouvreValide(bad)).toBeUndefined();
  });

  it("l'annonce des mises à jour ouvre le panneau des mises à jour", () => {
    const m = new DeviceMessages({ roles: ROLES, devices: { list: () => [{ ...dev(PHONE), owner: "camille" }] }, log: () => {} });
    expect(annonceAdmins(m, ROLES, "Igor 0.95.0 est disponible.")).toBe(1);
    expect(m.pending(PHONE).find((o) => o.event === "message")?.data).toMatchObject({ title: "Mises à jour", ouvre: "panneau/maj" });
  });
});
