/**
 * Le socle du morceau 7 : ce que /me dit de la voiture et des mises à jour.
 * Ces essais tiennent le socle, pas les lots (qui ont leurs propres fichiers d'essais).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], call: [{ services: ["*"], entities: ["*"], bare: true }] },
  { name: "autoradio", device: true, vehicle: true, read: ["sensor.*"] },
  { name: "tablette", device: true, views: ["commandes"] },
] });
describe("/me : la voiture et les mises à jour", () => {
  let nu: Bench, branche: Bench;
  beforeAll(async () => {
    nu = await bench(ROLES, {});
    branche = await bench(ROLES, { maj: {} });
  });
  afterAll(() => { nu.close(); branche.close(); });
  const me = async (b: Bench, role: string) => (await (await (await b.device(role))("GET", "/me")).json()) as { vehicle: boolean; updates: boolean };

  it("vehicle suit le rôle", async () => {
    expect((await me(nu, "autoradio")).vehicle).toBe(true);
    expect((await me(nu, "telephone")).vehicle).toBe(false);
    expect((await me(nu, "tablette")).vehicle).toBe(false);
  });
  it("updates : administrateur confirmé, et les mises à jour branchées", async () => {
    expect((await me(nu, "telephone")).updates).toBe(false);
    expect((await me(branche, "telephone")).updates).toBe(true);
    expect((await me(branche, "autoradio")).updates).toBe(false);
    expect((await me(branche, "tablette")).updates).toBe(false);
  });
  it("updates : pas pour un administrateur dont personne ne répond", async () => {
    const send = await branche.device("telephone", "Sans personne", null);
    expect(((await (await send("GET", "/me")).json()) as { updates: boolean }).updates).toBe(false);
  });
});
