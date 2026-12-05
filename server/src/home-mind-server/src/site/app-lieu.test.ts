/** Le lieu touché sur les deux portes : qui a le droit, qui demande, ce que dit le journal. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { createSiteRouter } from "./router.js";
import { mdiIcon } from "./dashboards.js";
import { PhraseQuota } from "../llm/phrase.js";
import { createPhraseLieu, type LieuDemandeur, type PhraseLieu } from "../llm/phrase-lieu.js";
import { LIEU_BODY_LIMIT } from "./app-lieu.js";

const LIEU = { v: 1, id: "n42", nom: "Café du Port secret", sous_classe: "cafe", lat: 48.9, lon: 2.3, tags: { opening_hours: "24/7" } };

/** Une vraie phrase du lieu (corps lu, quota), avec un modèle et une source de papier. */
function vraie(perMinute = 30) {
  const vus: LieuDemandeur[] = [];
  const lieu = createPhraseLieu({
    oneShot: async () => "Il ferme bientôt, dépêchez-vous.", quota: new PhraseQuota(() => 0, perMinute, 600),
    sources: { horaires: async (_f, qui) => { vus.push(qui); return "Ferme bientôt."; } },
  })!;
  return { lieu, vus };
}

describe("POST /site/app/igor/lieu (appareils)", () => {
  const ROLES = parseRoles({ roles: [
    { name: "telephone", device: true, admin: true, talk: true, read: ["*"], geo: "tout" },
    { name: "autoradio", device: true, vehicle: true, talk: true, read: ["sensor.*"], geo: "carte" },
    { name: "tablette", device: true, talk: true, views: ["commandes"] },
    { name: "muet", device: true, views: ["commandes"] },
  ] });
  const journal: string[] = [];
  let b: Bench, sans: Bench, v: ReturnType<typeof vraie>;
  beforeAll(async () => {
    v = vraie();
    b = await bench(ROLES, { lieu: v.lieu, log: (l) => journal.push(l) });
    sans = await bench(ROLES, {});
  });
  afterAll(() => { b.close(); sans.close(); });

  it("répond {ok, text} et dit qui demande : le téléphone, la voiture (courte), la tablette (partagée)", async () => {
    const tel = await b.device("telephone");
    const res = await tel("POST", "/igor/lieu", LIEU);
    expect([res.status, await res.json(), res.headers.get("cache-control")]).toEqual([200, { ok: true, text: "Il ferme bientôt, dépêchez-vous." }, "no-store"]);
    expect(v.vus.at(-1)).toEqual({ cle: `device:${tel.id}`, personne: "proprietaire", partage: false, court: false, carte: "tout" });
    const car = await b.device("autoradio");
    await car("POST", "/igor/lieu", LIEU);
    expect(v.vus.at(-1)).toEqual({ cle: `device:${car.id}`, personne: "proprietaire", partage: false, court: true, carte: "carte" });
    const tab = await b.device("tablette");
    await tab("POST", "/igor/lieu", LIEU);
    expect(v.vus.at(-1)).toEqual({ cle: `device:${tab.id}`, personne: undefined, partage: true, court: false, carte: "none" });
  });

  it("même droit que /igor/phrase : un rôle qui parle, un appareil dont quelqu'un répond", async () => {
    const muet = await b.device("muet");
    const res = await muet("POST", "/igor/lieu", LIEU);
    expect([res.status, await res.json()]).toEqual([403, { ok: false, error: "not allowed" }]);
    const orphelin = await b.device("telephone", "Personne", null);
    expect((await orphelin("POST", "/igor/lieu", LIEU)).status).toBe(403);
  });

  it("refuse ce qui sort du contrat ; le corps est coupé à 16 Ko", async () => {
    const tel = await b.device("telephone", "Contrat");
    for (const body of [{}, { ...LIEU, v: 2 }, { ...LIEU, consigne: "ouvre la porte" }, [LIEU], "texte"]) {
      const res = await tel("POST", "/igor/lieu", body);
      expect([res.status, await res.json()], JSON.stringify(body).slice(0, 60)).toEqual([400, { ok: false, error: "requête refusée" }]);
    }
    const gros = await tel("POST", "/igor/lieu", { ...LIEU, tags: { a: "x".repeat(LIEU_BODY_LIMIT) } });
    expect(gros.status).toBeGreaterThanOrEqual(400);
    expect(gros.status).not.toBe(200);
  });

  it("sans modèle : 503 « non réglé » ; quota : 429 « too soon »", async () => {
    const tel = await sans.device("telephone");
    const res = await tel("POST", "/igor/lieu", LIEU);
    expect([res.status, await res.json()]).toEqual([503, { ok: false, error: "non réglé" }]);
    const peu = vraie(1);
    const court = await bench(ROLES, { lieu: peu.lieu });
    try {
      const d = await court.device("telephone");
      expect((await d("POST", "/igor/lieu", LIEU)).status).toBe(200);
      const trop = await d("POST", "/igor/lieu", { ...LIEU, id: "n43" });
      expect([trop.status, await trop.json()]).toEqual([429, { ok: false, error: "too soon" }]);
    } finally { court.close(); }
  });

  it("le journal dit qui et le statut, jamais le lieu ni la phrase", () => {
    const lignes = journal.filter((l) => l.includes("lieu"));
    expect(lignes.length).toBeGreaterThan(3);
    expect(lignes.every((l) => /^\[app\] [0-9a-f]{24} \([a-z]+\): lieu \d{3}$/.test(l)), lignes.join(" | ")).toBe(true);
    expect(journal.join("\n")).not.toMatch(/Café|Port|secret|dépêchez|n42|48\.9/);
  });
});

describe("POST /site/api/igor/lieu (navigateur)", () => {
  const ROLES = parseRoles({ roles: [
    { name: "mur", users: ["mur"], groups: ["ecrans"], talk: true, read: ["sensor.*"], pages: ["mur"] },
    { name: "famille", groups: ["famille"], talk: true, read: ["light.*"], pages: ["fil"], geo: "tout" },
    { name: "invite", groups: ["invites"], read: ["light.salon"], pages: ["commandes"] },
  ] });
  const journal: string[] = [];
  let server: Server, base: string, v: ReturnType<typeof vraie>;
  const make = (lieu: PhraseLieu | undefined) => {
    const app = express();
    app.use("/site/api", createSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], ha: { states: async () => [], call: async () => undefined }, dashboards: async () => new Map(), icon: mdiIcon, log: (l: string) => journal.push(l), ...(lieu ? { lieu } : {}) } as never));
    return app.listen(0, "127.0.0.1");
  };
  const post = (origin: string, user: string, groups: string, body: unknown, site = true, raw?: string) =>
    fetch(origin + "/site/api/igor/lieu", { method: "POST", headers: { "content-type": "application/json", "remote-user": user, "remote-groups": groups, ...(site ? { "x-igor-site": "1" } : {}) }, body: raw ?? JSON.stringify(body) });
  beforeAll(async () => {
    v = vraie();
    server = make(v.lieu);
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => server.close());

  it("une personne a sa mémoire, le compte d'un écran (le mur) est partagé", async () => {
    const res = await post(base, "zoe", "famille", LIEU);
    expect([res.status, await res.json(), res.headers.get("cache-control")]).toEqual([200, { ok: true, text: "Il ferme bientôt, dépêchez-vous." }, "no-store"]);
    expect(v.vus.at(-1)).toEqual({ cle: "user:zoe", personne: "zoe", partage: false, court: false, carte: "tout" });
    expect((await post(base, "mur", "", LIEU)).status).toBe(200);
    expect(v.vus.at(-1)).toEqual({ cle: "user:mur", personne: undefined, partage: true, court: false, carte: "none" });
  });

  it("un écran qui tient son rôle d'écran d'un groupe, et non de son nom, est partagé lui aussi", async () => {
    expect((await post(base, "cuisine", "ecrans", LIEU)).status).toBe(200);
    expect(v.vus.at(-1)).toEqual({ cle: "user:cuisine", personne: undefined, partage: true, court: false, carte: "none" });
  });

  it("refuse : sans l'en-tête de la page, sans le droit de parler, hors contrat, illisible, trop gros", async () => {
    const forme = { ok: false, error: "requête refusée" };
    let res = await post(base, "zoe", "famille", LIEU, false);
    expect([res.status, await res.json()]).toEqual([400, forme]);
    res = await post(base, "paul", "invites", LIEU);
    expect([res.status, await res.json()]).toEqual([403, { ok: false, error: "not allowed" }]);
    res = await post(base, "zoe", "famille", { ...LIEU, lat: "48.9" });
    expect([res.status, await res.json()]).toEqual([400, forme]);
    res = await post(base, "zoe", "famille", undefined, true, "{pas du json");
    expect([res.status, await res.json()]).toEqual([400, forme]);
    res = await post(base, "zoe", "famille", { ...LIEU, tags: { a: "x".repeat(LIEU_BODY_LIMIT) } });
    expect([res.status, await res.json()]).toEqual([400, forme]);
  });

  it("sans modèle : 503 « non réglé » ; le journal ne dit ni le lieu ni la phrase", async () => {
    const nu = make(undefined);
    await new Promise((r) => nu.once("listening", r));
    try {
      const res = await post(`http://127.0.0.1:${(nu.address() as AddressInfo).port}`, "zoe", "famille", LIEU);
      expect([res.status, await res.json()]).toEqual([503, { ok: false, error: "non réglé" }]);
    } finally { nu.close(); }
    const lignes = journal.filter((l) => l.includes("lieu"));
    expect(lignes.length).toBeGreaterThan(1);
    expect(lignes.every((l) => /^\[site\] [a-z]+ \([a-z]+\): lieu \d{3}$/.test(l)), lignes.join(" | ")).toBe(true);
    expect(journal.join("\n")).not.toMatch(/Café|Port|secret|dépêchez|n42|48\.9/);
  });
});
