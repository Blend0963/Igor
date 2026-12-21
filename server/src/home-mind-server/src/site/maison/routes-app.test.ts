import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "../roles.js";
import { bench, type Bench } from "../app-test-kit.js";
import { EtatDiscussion } from "../mur/discussion.js";
import { MaisonEcoute } from "./maison.js";
import { monterMaisonApp } from "./routes-app.js";

// Tout est inventé.
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, talk: true, phone: "tout", read: ["*"] },
  { name: "oreille", device: true, talk: true, oreille: true, read: ["light.*"] },
  { name: "tablette", device: true, talk: true, read: ["light.*"] },
] });

let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); });

const monter = async () => {
  const m = new MaisonEcoute({ discussion: new EtatDiscussion(), readState: () => ({ state: "on" }) });
  ouvert = await bench(ROLES, { log: () => {}, maison: (router: never, corps: never) => monterMaisonApp(router, corps, { maison: m }) } as never);
  return { m, tel: await ouvert.device("telephone"), oreille: await ouvert.device("oreille"), tablette: await ouvert.device("tablette") };
};

describe("les routes signées : le téléphone du propriétaire, l'oreille", () => {
  it("le téléphone ouvre et ferme le mode invité, règle la sourdine, lit l'état", async () => {
    const { m, tel } = await monter();
    expect((await tel("POST", "/igor/invite", { actif: true })).status).toBe(200);
    expect(m.invite.actif()).toBe(true);
    expect(await (await tel("POST", "/igor/invite", { actif: false })).json()).toEqual({ ok: true, actif: false });
    expect((await tel("POST", "/igor/sourdine", { active: true, duree: "demain7h" })).status).toBe(200);
    expect(await (await tel("GET", "/igor/maison")).json()).toMatchObject({ sourdine: { active: true, cause: "bouton" }, invite: false });
    expect((await tel("POST", "/igor/invite", { actif: 1 })).status).toBe(400);
  });

  it("un autre appareil n'y touche pas", async () => {
    const { tablette, oreille } = await monter();
    expect((await tablette("POST", "/igor/invite", { actif: false })).status).toBe(403);
    expect((await oreille("POST", "/igor/sourdine", { active: false })).status).toBe(403);
    expect((await tablette("GET", "/igor/maison")).status).toBe(403);
  });

  it("l'oreille annule la génération en cours par un mot d'arrêt (POST /igor/arreter)", async () => {
    const { m, oreille, tel } = await monter();
    const tour = m.tours.commencer("x");
    expect(await (await oreille("POST", "/igor/arreter", {})).json()).toEqual({ ok: true });
    expect(tour.signal.aborted).toBe(true);
    expect((await tel("POST", "/igor/arreter", {})).status).toBe(403);
  });
});

describe("les photos de la dernière alarme, en adresses fraîches", () => {
  it("le téléphone du propriétaire les relit ; un autre appareil non", async () => {
    const m = new MaisonEcoute({ discussion: new EtatDiscussion(), readState: () => ({ state: "on" }) });
    const alarme = { photosDeLaDerniere: () => ({ alarme: "a1", photos: ["https://igor.example/site/app/alarme-photo/a1-1?e=1&s=x"] }) };
    ouvert = await bench(ROLES, { log: () => {}, maison: (router: never, corps: never) => monterMaisonApp(router, corps, { maison: m, alarme }) } as never);
    const tel = await ouvert.device("telephone");
    expect(await (await tel("GET", "/igor/alarme/photos")).json()).toEqual({ alarme: "a1", photos: ["https://igor.example/site/app/alarme-photo/a1-1?e=1&s=x"] });
    expect((await (await ouvert.device("tablette"))("GET", "/igor/alarme/photos")).status).toBe(403);
  });
});
