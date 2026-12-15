import { afterEach, describe, expect, it, vi } from "vitest";
import express, { Router } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mountLecture } from "./routes.js";
import { PagesMur } from "./pages.js";
import { PageOuverte } from "./page-ouverte.js";
import { RelaisImages } from "./images.js";
import type { Transport } from "./fetch-sur.js";

const page = `<html><head><title>Article</title></head><body><article><p>Texte de la page.</p><img src="https://img.exemple.fr/a.jpg"></article></body></html>`;
const transport: Transport = async (u) => ({
  status: 200, headers: { get: (n: string) => (n === "content-type" ? (u.pathname.endsWith(".jpg") ? "image/jpeg" : "text/html") : null) },
  body: (async function* () { yield new TextEncoder().encode(u.pathname.endsWith(".jpg") ? "jpg" : page); })(),
});

describe("les routes du mode lecture", () => {
  let server: Server | undefined;
  afterEach(() => server?.close());

  async function monter(o: { garde?: boolean; plafond?: boolean } = {}) {
    const r = Router();
    const oneShot = vi.fn(async () => "Résumé.");
    mountLecture(r, "/toile", {
      pages: new PagesMur(), images: new RelaisImages({ resoudre: async () => ["203.0.113.10"], transport }), oneShot,
      prendre: () => o.plafond !== false, envoyer: () => 1, resoudre: async () => ["203.0.113.10"], transport,
      chercher: async () => ({ ok: true, resultats: [] }),
    }, (_req, res) => (o.garde === false ? (res.status(403).json({}), undefined) : "mur"));
    const app = express().use(r);
    await new Promise<void>((ok) => { server = app.listen(0, "127.0.0.1", () => ok()); });
    return { base: `http://127.0.0.1:${(server!.address() as AddressInfo).port}`, oneShot };
  }

  it("lit une page, images en identifiants, et la garde dans les récentes", async () => {
    const { base } = await monter();
    const r = (await (await fetch(`${base}/toile/page?url=${encodeURIComponent("https://exemple.fr/a")}`)).json()) as any;
    expect(r.page.titre).toBe("Article");
    const img = r.page.blocs.find((b: any) => b.g === "image");
    expect(img.src).toMatch(/^[A-Za-z0-9_-]{16}$/);
    const i = await fetch(`${base}/toile/page/image/${img.src}`);
    expect(i.headers.get("content-type")).toBe("image/jpeg");
    const pages = (await (await fetch(`${base}/toile/pages`)).json()) as any;
    expect(pages.recentes[0].url).toBe("https://exemple.fr/a");
  });

  it("refuse une adresse locale (422) et respecte la garde", async () => {
    const { base } = await monter();
    expect((await fetch(`${base}/toile/page?url=${encodeURIComponent("https://10.0.0.1/")}`)).status).toBe(422);
    server?.close();
    const m = await monter({ garde: false });
    expect((await fetch(`${m.base}/toile/pages`)).status).toBe(403);
  });

  it("le résumé compte dans le plafond", async () => {
    const { base, oneShot } = await monter({ plafond: false });
    const r = await fetch(`${base}/toile/page/resumer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "https://exemple.fr/a" }) });
    expect(r.status).toBe(429);
    expect(oneShot).not.toHaveBeenCalled();
  });
});

describe("ouvrir une page dans le vrai navigateur du mur (I-2)", () => {
  let server: Server | undefined;
  afterEach(() => server?.close());

  async function monter() {
    const r = Router();
    const envoyes: Array<[string, string]> = [];
    const resoudre = async (h: string) => (h.startsWith("nas.") ? ["192.168.1.20"] : ["203.0.113.10"]);
    mountLecture(r, "/toile", {
      pages: new PagesMur(), images: new RelaisImages({ resoudre, transport }), resoudre, transport,
      prendre: () => true, envoyer: (_q, _r, vers, url) => { envoyes.push([vers, url]); return 1; },
      env: { MUR_PAGES_ADMIN: "Routeur|https://192.168.1.1/" } as NodeJS.ProcessEnv,
    }, () => "mur");
    const app = express().use(r);
    await new Promise<void>((ok) => { server = app.listen(0, "127.0.0.1", () => ok()); });
    return { base: `http://127.0.0.1:${(server!.address() as AddressInfo).port}`, envoyes };
  }
  const poster = (base: string, chemin: string, corps: unknown) => fetch(`${base}${chemin}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

  it("une adresse privée venue d'une pièce ou d'un lien ne s'ouvre pas ; une publique, oui", async () => {
    const { base, envoyes } = await monter();
    for (const url of ["https://192.168.1.1/", "https://nas.exemple.fr/", "https://[fd00::1]/", "https://routeur.lan/"]) {
      const r = await poster(base, "/toile/pages/ouvrir", { url });
      expect([url, r.status, ((await r.json()) as { error: string }).error]).toEqual([url, 422, "privee"]);
      expect((await poster(base, "/toile/page/telephone", { url })).status).toBe(422);
    }
    expect(envoyes).toEqual([]);
    expect((await poster(base, "/toile/pages/ouvrir", { url: "https://exemple.fr/a" })).status).toBe(200);
    expect(envoyes).toEqual([["mur", "https://exemple.fr/a"]]);
  });

  it("une page d'administration (réglages du serveur) s'ouvre par son id", async () => {
    const { base, envoyes } = await monter();
    const admin = ((await (await fetch(`${base}/toile/pages`)).json()) as { admin: Array<{ id: string }> }).admin;
    expect(admin.length).toBe(1);
    expect((await poster(base, "/toile/pages/ouvrir", { id: admin[0].id })).status).toBe(200);
    expect(envoyes).toEqual([["mur", "https://192.168.1.1/"]]);
  });
});

describe("la page ouverte et sa fermeture (croquis 136)", () => {
  let server: Server | undefined;
  afterEach(() => server?.close());

  async function monter(envoye = 1) {
    const r = Router();
    const ordres: string[] = [];
    const ouvertes = new PageOuverte();
    const resoudre = async () => ["203.0.113.10"];
    mountLecture(r, "/toile", {
      pages: new PagesMur(), images: new RelaisImages({ resoudre, transport }), resoudre, transport, prendre: () => true,
      envoyer: () => envoye, ouvertes, fermer: () => { ordres.push("fermer_page"); return 1; },
      env: { MUR_PAGES_ADMIN: "Routeur|https://192.168.1.1/" } as NodeJS.ProcessEnv,
    }, () => "mur");
    const app = express().use(r);
    await new Promise<void>((ok) => { server = app.listen(0, "127.0.0.1", () => ok()); });
    return { base: `http://127.0.0.1:${(server!.address() as AddressInfo).port}`, ordres, ouvertes };
  }
  const poster = (base: string, chemin: string, corps: unknown = {}) => fetch(`${base}${chemin}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  const etat = async (base: string) => (await (await fetch(`${base}/toile/pages/etat`)).json()) as Record<string, unknown>;

  it("ouvrir retient la page ; état la rend ; fermer envoie l'ordre et l'oublie", async () => {
    const { base, ordres } = await monter();
    expect(await etat(base)).toEqual({ ouverte: false });
    expect((await poster(base, "/toile/pages/ouvrir", { url: "https://www.exemple.fr/a" })).status).toBe(200);
    expect(await etat(base)).toEqual({ ouverte: true, url: "https://www.exemple.fr/a", site: "exemple.fr" });
    const f = await poster(base, "/toile/pages/fermer");
    expect(await f.json()).toEqual({ ok: true, envoye: 1 });
    expect(ordres).toEqual(["fermer_page"]);
    expect(await etat(base)).toEqual({ ouverte: false });
  });

  it("un ordre qui n'est pas parti (aucun appareil) ne retient rien", async () => {
    const { base } = await monter(0);
    await poster(base, "/toile/pages/ouvrir", { url: "https://exemple.fr/a" });
    expect(await etat(base)).toEqual({ ouverte: false });
  });

  it("une page d'administration : son nom seulement dans l'état", async () => {
    const { base } = await monter();
    const admin = ((await (await fetch(`${base}/toile/pages`)).json()) as { admin: Array<{ id: string }> }).admin;
    await poster(base, "/toile/pages/ouvrir", { id: admin[0].id });
    const e = await etat(base);
    expect(e).toEqual({ ouverte: true, site: "Routeur" });
    expect(JSON.stringify(e)).not.toContain("192.168");
  });

  it("refus de la garde : 403 sur état et fermer", async () => {
    const r = Router();
    mountLecture(r, "/toile", { pages: new PagesMur(), images: new RelaisImages({ transport }), prendre: () => true, envoyer: () => 1, ouvertes: new PageOuverte() }, (_q, res) => (res.status(403).json({}), undefined));
    server = express().use(r).listen(0, "127.0.0.1");
    await new Promise((ok) => server!.once("listening", ok));
    const base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
    expect((await fetch(`${base}/toile/pages/etat`)).status).toBe(403);
    expect((await poster(base, "/toile/pages/fermer")).status).toBe(403);
  });
});
