import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mountAgenda } from "./agenda-routes.js";
import { banc, type Banc } from "./coeur-test-kit.js";
import { Agenda } from "../agenda/agenda.js";

const PROPRIO = ["camille", "admins"] as const;
const FAMILLE = ["lea", "famille"] as const;
const INVITE = ["zoe", "invites"] as const;
const TEL_CAMILLE = "aaaaaaaaaaaaaaaaaaaaaaaa";

describe("Agenda : le réglage « Alertes de l'agenda par Igor », par personne", () => {
  let b: Banc;
  let agenda: Agenda;
  beforeAll(async () => {
    agenda = new Agenda({ chemin: ":memory:", fuseau: () => "Europe/Paris" });
    b = await banc((router, porte) => mountAgenda(router, { agenda, proprietaire: () => "camille", log: () => {} }, porte));
  });
  afterAll(() => {
    b.close();
    agenda.close();
  });
  const site = (m: string, p: string, body?: unknown, qui: readonly [string, string] = PROPRIO) => b.site(m, p, qui[0], qui[1], body);

  it("allumé par défaut, rendu avec les calendriers ; éteint par la personne, pour elle seule", async () => {
    expect(((await (await site("GET", "/agenda/calendriers")).json()) as { alertes: boolean }).alertes).toBe(true);
    const r = await site("PATCH", "/agenda/preferences", { alertes: false });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ alertes: false });
    expect(agenda.alertesActives("camille")).toBe(false);
    expect(agenda.alertesActives("lea")).toBe(true);
    expect(((await (await site("GET", "/agenda/calendriers", undefined, FAMILLE)).json()) as { alertes: boolean }).alertes).toBe(true);
    // L'application (appareil administrateur, pour son propriétaire).
    expect(await (await b.app("PATCH", "/agenda/preferences", TEL_CAMILLE, { alertes: true })).json()).toEqual({ alertes: true });
    expect(agenda.alertesActives("camille")).toBe(true);
  });

  it("refuse un corps mal formé, un invité sans la page, un geste sans X-Igor-Site", async () => {
    expect((await site("PATCH", "/agenda/preferences", { alertes: "oui" })).status).toBe(400);
    expect((await site("PATCH", "/agenda/preferences", { alertes: true, autre: 1 })).status).toBe(400);
    expect((await site("PATCH", "/agenda/preferences", { alertes: false }, INVITE)).status).toBe(403);
    expect((await b.site("PATCH", "/agenda/preferences", "camille", "admins", { alertes: false }, false)).status).toBe(400);
    expect(agenda.alertesActives("camille")).toBe(true);
  });
});
