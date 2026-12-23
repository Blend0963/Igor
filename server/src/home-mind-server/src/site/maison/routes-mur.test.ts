import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { EtatDiscussion } from "../mur/discussion.js";
import { MaisonEcoute } from "./maison.js";
import { createMaisonMurRouter } from "./routes-mur.js";

let serveur: Server | undefined;
afterEach(() => { serveur?.close(); });

const monter = async (mur = true) => {
  const d = new EtatDiscussion(), faits: string[] = [];
  const m = new MaisonEcoute({ discussion: d, ecoute: { redemander: () => faits.push("redemander"), annuler: () => faits.push("annuler") }, readState: () => ({ state: "on" }) });
  const app = express();
  app.use((req, res, next) => { (req as unknown as { role: unknown }).role = mur ? { name: "mur", wall: true, device: true } : { name: "verrou", device: true }; res.locals.murDevice = "a".repeat(24); next(); });
  app.use(createMaisonMurRouter({ maison: m }));
  serveur = app.listen(0, "127.0.0.1");
  await new Promise((r) => serveur!.once("listening", r));
  const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  const post = (chemin: string, corps?: unknown) => fetch(base + chemin, { method: "POST", headers: { "content-type": "application/json" }, body: corps === undefined ? undefined : JSON.stringify(corps) });
  return { m, d, faits, post };
};

describe("les routes du mur : arrêter, sourdine, invité", () => {
  it("POST /toile/arreter annule le tour du mur et met « arreter » en file", async () => {
    const { m, post } = await monter();
    const tour = m.tours.commencer("a".repeat(24));
    const r = await post("/toile/arreter");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(tour.signal.aborted).toBe(true);
    expect(m.ordres.enAttente(0).map((o) => o.type)).toEqual(["arreter"]);
  });

  it("POST /toile/ecouter {actif} : l'ordre part à l'oreille présente ; sinon 409 et la raison", async () => {
    const { m, d, faits, post } = await monter();
    const non = async (raison: string) => {
      const r = await post("/toile/ecouter", { actif: true });
      expect(r.status).toBe(409);
      expect(await r.json()).toEqual({ erreur: raison });
    };
    await non("sans_oreille");
    d.rapporter({ actif: false, resteS: 0 });
    expect((await post("/toile/ecouter", { actif: true })).status).toBe(200);
    expect(m.ordres.prendre(0)).toMatchObject([{ type: "ecouter", actif: true }]);
    expect((await post("/toile/ecouter", { actif: false })).status).toBe(200);
    expect(m.ordres.prendre(0)).toMatchObject([{ type: "ecouter", actif: false }]);
    expect(faits).toEqual(["redemander", "annuler"]);
    for (const faux of [{}, { actif: "oui" }, { actif: true, autre: 1 }]) expect((await post("/toile/ecouter", faux)).status).toBe(400);
    m.reglerSourdine(true, "toujours", "bouton");
    await non("sourdine");
    m.reglerSourdine(false, undefined, "bouton");
    m.reglerInvite(true, "mur");
    await non("invite");
  });

  it("POST /toile/sourdine {active, duree?}", async () => {
    const { m, post } = await monter();
    let r = await post("/toile/sourdine", { active: true, duree: "1h" });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { sourdine: unknown }).sourdine).toMatchObject({ active: true, cause: "bouton" });
    expect(m.sourdine.lire()?.jusqu_a).toBeGreaterThan(Date.now());
    r = await post("/toile/sourdine", { active: false });
    expect(await r.json()).toEqual({ ok: true, sourdine: null });
    for (const faux of [{ active: "oui" }, { active: true, duree: "2h" }, { active: true, autre: 1 }, {}]) expect((await post("/toile/sourdine", faux)).status, JSON.stringify(faux)).toBe(400);
  });

  it("POST /toile/invite : le mur ouvre ; fermer depuis le mur → 403 seul_le_telephone", async () => {
    const { m, post } = await monter();
    expect((await post("/toile/invite", { actif: true })).status).toBe(200);
    expect(m.invite.actif()).toBe(true);
    const r = await post("/toile/invite", { actif: false });
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ erreur: "seul_le_telephone" });
    expect(m.invite.actif()).toBe(true);
  });

  it("un rôle qui n'est pas le mur (clé retirée) : 403 partout", async () => {
    const { post } = await monter(false);
    expect((await post("/toile/arreter")).status).toBe(403);
    expect((await post("/toile/ecouter", { actif: true })).status).toBe(403);
    expect((await post("/toile/sourdine", { active: true })).status).toBe(403);
    expect((await post("/toile/invite", { actif: true })).status).toBe(403);
  });
});
