import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench, type Send } from "./app-test-kit.js";

const ROLES = parseRoles({
  roles: [
    { name: "proprietaire", groups: ["admins"], read: ["*"] },
    { name: "mur", device: true, wall: true, key_locked: "mur-verrouille", read: ["light.*"] },
    { name: "mur-verrouille", device: true },
    { name: "tablette", device: true, read: ["light.*"] },
    { name: "tablette-cle", device: true, read: ["light.*"], son: true, key_locked: "tablette-verrouillee" },
    { name: "tablette-verrouillee", device: true },
  ],
});
const roleDe = async (s: Send): Promise<string> => ((await (await s("GET", "/me")).json()) as { role: string }).role;
const STATES = [{ entity_id: "light.salon", state: "on", attributes: {}, last_changed: "", last_updated: "" }];

describe("la porte signée : le rôle suit la clé à chaque demande", () => {
  let b: Bench, mur: Send, tablette: Send;
  let cle: string | undefined = "off";
  beforeAll(async () => {
    b = await bench(ROLES, {
      readState: (id) => (id === "binary_sensor.igor_cle" && cle !== undefined ? { state: cle } : undefined),
      ha: { states: async () => STATES, call: async () => undefined },
    });
    mur = await b.device("mur", "Mur");
    tablette = await b.device("tablette", "Tablette");
  });
  afterAll(() => b.close());

  it("clé off : /me dit mur-verrouille, /states ne rend rien ; puis clé on : mur", async () => {
    cle = "off";
    expect(await roleDe(mur)).toBe("mur-verrouille");
    expect(await (await mur("GET", "/states")).json()).toEqual([]);
    cle = "on";
    expect(await roleDe(mur)).toBe("mur");
    expect(((await (await mur("GET", "/states")).json()) as Array<{ entity_id: string }>).map((s) => s.entity_id)).toEqual(["light.salon"]);
    cle = "unavailable";
    expect(await roleDe(mur)).toBe("mur-verrouille");
    cle = undefined;
    expect(await roleDe(mur)).toBe("mur-verrouille");
  });

  it("/me dit `verrouillee` (le rôle vient de la clé retirée) et `roleAppaire` (le rôle de l'appairage)", async () => {
    const tab = await b.device("tablette-cle", "Tablette du salon");
    const me = async (s: Send) => (await (await s("GET", "/me")).json()) as { role: string; verrouillee: boolean; roleAppaire: string };
    cle = "off";
    expect(await me(tab)).toMatchObject({ role: "tablette-verrouillee", verrouillee: true, roleAppaire: "tablette-cle" });
    cle = "on";
    expect(await me(tab)).toMatchObject({ role: "tablette-cle", verrouillee: false, roleAppaire: "tablette-cle" });
    cle = "off";
    expect(await me(tablette)).toMatchObject({ role: "tablette", verrouillee: false, roleAppaire: "tablette" });
  });

  it("un rôle sans key_locked ne change pas", async () => {
    cle = "off";
    expect(await roleDe(tablette)).toBe("tablette");
  });

  it("sans lecteur d'états, la clé est inconnue : verrouillé", async () => {
    const c = await bench(ROLES, { ha: { states: async () => STATES, call: async () => undefined } });
    try {
      const m = await c.device("mur", "Mur");
      expect(await roleDe(m)).toBe("mur-verrouille");
    } finally {
      c.close();
    }
  });
});
