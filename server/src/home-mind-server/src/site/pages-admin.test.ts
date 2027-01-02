import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { adminRoutes, EssaiCles, ESSAI_CLES_MS, type AdminDeps } from "./admin-routes.js";
import { adressePrivee, FICHIERS_ADMIN, PAGES_ADMIN, pagesAdmin } from "./pages-admin.js";
import { TamponJournal } from "../journal/tampon.js";
import { createSiteRouter } from "./router.js";
import { parseRoles } from "./roles.js";

const PUBLIC = path.join(__dirname, "../../public");
const CARTES = path.join(__dirname, "../../../../../nives/rootfs/opt/nives/frontend");
const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"], pages: ["appareils"] },
  { name: "famille", groups: ["famille"], read: ["light.*"], pages: ["commandes"] },
] });
const PROPRIO = { "remote-user": "camille", "remote-groups": "admins", "x-forwarded-for": "192.168.1.20" };

let serveur: Server | undefined;
afterEach(() => serveur?.close());
async function banc(o: { partout?: boolean; deps?: Partial<AdminDeps> } = {}) {
  const app = express();
  const journal = new TamponJournal(() => 1000);
  journal.ajouter("info", "[site] bonjour");
  app.use("/site", pagesAdmin({ publicDir: PUBLIC, cardsDir: CARTES, version: "1.2.3", trustedProxies: ["127.0.0.1"], partout: o.partout }));
  const deps: AdminDeps = { version: "1.2.3", depuisMs: () => 0, now: () => 60_000, ha: { states: async () => [{ entity_id: "light.a" }] as never }, pilote: () => undefined, journal, tell: () => {}, log: () => {}, ...o.deps };
  app.use("/site/api", createSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], ha: { states: async () => [] } as never, log: () => {}, coeur: (r) => adminRoutes(r, deps) }));
  app.get("/site/app/mur/toile", (_q, res) => void res.send("mur"));
  serveur = app.listen(0, "127.0.0.1");
  await new Promise((r) => serveur!.once("listening", r));
  const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  return (chemin: string, h: Record<string, string> = PROPRIO, corps?: unknown) =>
    fetch(base + chemin, { headers: { ...h, ...(corps ? { "content-type": "application/json" } : {}) }, ...(corps ? { method: "POST", body: JSON.stringify(corps) } : {}) });
}

describe("le site n'est plus que l'administration", () => {
  it("six pages, avec la colonne de gauche ajoutée à l'envoi seulement", async () => {
    const va = await banc();
    for (const [adresse, p] of Object.entries(PAGES_ADMIN)) {
      const r = await va(`/site${adresse}`), t = await r.text();
      expect([adresse, r.status]).toEqual([adresse, 200]);
      expect(t).toContain(`<body class="adm p-${p.page}" data-page="${p.page}">`);
      expect(t).toContain("/site/admin.css?v=1.2.3");
      expect(readFileSync(path.join(PUBLIC, "site", p.fichier), "utf8")).not.toContain("admin.css");
    }
    for (const f of FICHIERS_ADMIN) {
      expect([f, existsSync(path.join(PUBLIC, "site", f))]).toEqual([f, true]);
      expect([f, (await va(`/site/${f}`)).status]).toEqual([f, 200]);
    }
    expect((await va("/site/nives_static/fonts/barlow-latin-400-normal.woff2")).status).toBe(200);
  });

  it("chaque fichier que demandent ces pages est servi", async () => {
    const va = await banc();
    const demandes = new Set<string>();
    for (const p of Object.values(PAGES_ADMIN)) for (const m of readFileSync(path.join(PUBLIC, "site", p.fichier), "utf8").matchAll(/(?:src|href)="(\/site\/[^"#]+\.(?:js|css|svg))"/g)) demandes.add(m[1]);
    for (const d of demandes) expect([d, (await va(d)).status]).toEqual([d, 200]);
  });

  it("tout le reste : 404, pages comme API, même écrites autrement", async () => {
    const va = await banc();
    for (const c of ["/site/t/igor-admin", "/site/t/igor-pc/maison", "/site/fils", "/site/fils.html", "/site/index.html", "/site/mur.html", "/site/editeur.html", "/site/pont", "/site/sante", "/site/sport", "/site/agenda", "/site/notes",
      "/site/couts", "/site/memoire", "/site/rappels", "/site/reglages.html", "/site/nives_static/igor-wall.js", "/site/geo/x", "/site/api/states", "/site/api/dashboards", "/site/api/service", "/site/api/igor/ask", "/site/api/fils", "/site/api/editor/igor-pc",
      "/site/Reglages", "/site/%61pi/states", "/site/API/states", "/site/api/mexico", "/site/nives_static/fonts/../igor-wall.js", "/site/..%2findex.html"]) {
      expect([c, (await va(c)).status]).toEqual([c, 404]);
    }
    expect((await va("/site/api/me")).status).toBe(200);
  });

  it("réseau de la maison seulement ; les applications et le mur ne sont pas touchés", async () => {
    const va = await banc(), dehors = { ...PROPRIO, "x-forwarded-for": "203.0.113.9" };
    expect((await va("/site/", dehors)).status).toBe(403);
    expect((await va("/site/api/me", dehors)).status).toBe(403);
    expect((await va("/site/app/mur/toile", dehors)).status).toBe(200);
    // Ce qu'un client a écrit avant le mandataire n'est pas cru.
    expect((await va("/site/", { ...PROPRIO, "x-forwarded-for": "192.168.1.2, 203.0.113.9" })).status).toBe(403);
    serveur!.close();
    expect((await (await banc({ partout: true }))("/site/", dehors)).status).toBe(200);
  });
  it("les adresses privées, et elles seules", () => {
    for (const a of ["10.1.2.3", "172.16.0.1", "172.31.9.9", "192.168.0.4", "127.0.0.1", "::1", "::ffff:10.0.0.1", "fd12:3456::1", "fe80::1"]) expect([a, adressePrivee(a)]).toEqual([a, true]);
    for (const a of ["203.0.113.9", "198.51.100.1", "192.0.2.1", "10.0.0.999", "2001:db8::1", "", undefined, "fdabc", "10.0.0.1.example"]) expect([a, adressePrivee(a)]).toEqual([a, false]);
    // De 172.16 à 172.31, bornes comprises.
    for (let n = 14; n <= 33; n++) expect([n, adressePrivee(`172.${n}.0.1`)]).toEqual([n, n >= 16 && n <= 31]);
  });
});

const cles = (apis: Record<string, unknown>) => ({ enabled: true, internal: async () => ({ status: 200, body: { ok: true, apis } }) });
describe("la page État", () => {
  const ok = { present: true, detail: "OK" }, refusee = { present: true, detail: "clé refusée (401)" };
  it("dit ce qui va et ce qui est à voir, sans valeur de clé", async () => {
    const va = await banc({ deps: {
      geo: cles({ mapbox: ok, tomtom: ok, sncf: refusee, prim: { present: false, detail: "absente" } }) as never,
      pilote: () => ({ etat: async () => ({ mains: { installee: true, actif: true, repond: true } }) }) as never,
      maj: { igor: { lire: async () => ({ a_jour: true, disponible: "1.2.3" }) } as never, maison: { liste: async () => [{ ignoree: false }, { ignoree: true }] } as never },
      dispositionsTenues: () => false,
    } });
    const e = await (await va("/site/api/etat")).json() as any;
    expect(e).toMatchObject({ version: "1.2.3", en_service_ms: 60_000, ha: "connecté", modele: "prêt", cartes: ["Mapbox", "TomTom"], maj: { igor: { a_jour: true }, maison: 1 }, journaux: [{ texte: "[site] bonjour" }] });
    expect(e.points.map((p: any) => `${p.titre} ${p.detail}`)).toEqual(["Clé SNCF refusée", "Dispositions encore lues dans Home Assistant"]);
  });
  it("tout éteint : rien ne casse, et cela se voit", async () => {
    const va = await banc({ deps: { ha: { states: async () => { throw new Error("x"); } }, pilote: () => ({ etat: async () => { throw new Error("x"); } }) as never, geo: { enabled: true, internal: async () => { throw new Error("x"); } } as never } });
    const e = await (await va("/site/api/etat")).json() as any;
    expect(e).toMatchObject({ ha: "déconnecté", modele: "sans réponse", cartes: null, maj: { igor: null, maison: null } });
    expect(e.points.map((p: any) => p.titre)).toEqual(["Home Assistant", "Modèle local"]);
  });
  it("réservée au rôle qui a la page « appareils »", async () => {
    const va = await banc(), famille = { ...PROPRIO, "remote-user": "zoe", "remote-groups": "famille" };
    for (const c of ["/etat", "/maj", "/maj/maison"]) expect((await va(`/site/api${c}`, famille)).status).toBe(403);
  });
  it("une clé refusée garde sa date ; une panne du service ne l'efface pas, un essai réussi si", async () => {
    let t = 1_000, sncf: unknown = refusee, n = 0;
    const e = new EssaiCles({ enabled: true, internal: async () => { n++; return { status: 200, body: { apis: { sncf } } }; } } as never, () => t);
    await e.essayer(); await e.essayer();
    expect(n).toBe(1);
    t += ESSAI_CLES_MS; sncf = { present: true, detail: "délai dépassé" };
    await e.essayer();
    expect(e.refusees.get("sncf")).toBe(1_000);
    e.perime(); sncf = ok;
    await e.essayer();
    expect(e.refusees.size).toBe(0);
  });
});

describe("les mises à jour depuis l'administration", () => {
  it("un geste exige l'en-tête du site, et dit qui l'a fait", async () => {
    const dit: string[] = [];
    const va = await banc({ deps: { tell: (t) => dit.push(t), maj: { igor: {
      lire: async () => ({}), preparer: async (id: string) => ({ ok: true, jeton: id, de: "1.0.0", vers: "1.0.1", expire_dans_s: 1 }),
      lancer: async (id: string, jeton: string) => (id === jeton ? { ok: true, id: "a", de: "1.0.0", vers: "1.0.1" } : { ok: false, status: 409, error: "jeton" }),
    } as never } } });
    expect((await va("/site/api/maj/igor/preparer", PROPRIO, { v: 1 })).status).toBe(400);
    const site = { ...PROPRIO, "x-igor-site": "1" };
    const p = await (await va("/site/api/maj/igor/preparer", site, { v: 1 })).json() as any;
    expect(p.jeton).toBe("site:camille");
    expect((await va("/site/api/maj/igor/lancer", site, { jeton: p.jeton })).status).toBe(202);
    expect(dit).toEqual(["Mise à jour d'Igor lancée (1.0.0 → 1.0.1) depuis l'administration (camille)."]);
  });
});
