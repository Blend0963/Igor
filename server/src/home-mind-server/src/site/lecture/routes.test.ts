import { afterEach, describe, expect, it, vi } from "vitest";
import express, { Router } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mountLecture } from "./routes.js";
import { PagesMur } from "./pages.js";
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
      pages: new PagesMur(), images: new RelaisImages({ resoudre: async () => ["93.184.216.34"], transport }), oneShot,
      prendre: () => o.plafond !== false, envoyer: () => 1, resoudre: async () => ["93.184.216.34"], transport,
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
