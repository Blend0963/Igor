import { describe, it, expect } from "vitest";
import express, { raw, type NextFunction, type Request, type Response } from "express";
import { readAskImages, ASK_BODY_LIMIT, ASK_MAX_IMAGE_BYTES, ASK_MAX_IMAGES } from "./app-ask-image.js";

// De vrais débuts de fichiers : l'en-tête doit correspondre au type annoncé.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(60, 2)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBP"), Buffer.alloc(60, 3)]);
const img = (type: string, data: Buffer) => ({ type, donnees: data.toString("base64") });

describe("readAskImages (/site/app/igor/ask, images comme K3)", () => {
  it("sans images : rien", () => {
    expect(readAskImages({ text: "x" })).toEqual({ ok: true, images: [] });
    expect(readAskImages({ text: "x", images: null })).toEqual({ ok: true, images: [] });
  });

  it("jpeg, png, webp → des data URL pour le modèle", () => {
    const r = readAskImages({ images: [img("image/jpeg", JPEG), img("image/png", PNG), img("image/webp", WEBP)] });
    expect(r.ok).toBe(true);
    const images = (r as { images: string[] }).images;
    expect(images[0]).toBe(`data:image/jpeg;base64,${JPEG.toString("base64")}`);
    expect(images[1].startsWith("data:image/png;base64,")).toBe(true);
    expect(images[2].startsWith("data:image/webp;base64,")).toBe(true);
  });

  it("type refusé → 415 (gif, svg, ou un contenu qui ne correspond pas au type)", () => {
    expect(readAskImages({ images: [img("image/gif", JPEG)] })).toMatchObject({ ok: false, status: 415 });
    expect(readAskImages({ images: [img("image/svg+xml", Buffer.from("<svg/>"))] })).toMatchObject({ ok: false, status: 415 });
    expect(readAskImages({ images: [img("image/png", JPEG)] })).toMatchObject({ ok: false, status: 415 });
    expect(readAskImages({ images: [img("image/jpeg", Buffer.from("<html>pas une image</html>"))] })).toMatchObject({ ok: false, status: 415 });
  });

  it("trop grosses (plus de 8 Mo en tout) ou trop nombreuses → 413", () => {
    const half = Buffer.concat([JPEG, Buffer.alloc(ASK_MAX_IMAGE_BYTES / 2, 0)]);
    expect(readAskImages({ images: [img("image/jpeg", half), img("image/jpeg", half)] })).toMatchObject({ ok: false, status: 413 });
    const many = Array.from({ length: ASK_MAX_IMAGES + 1 }, () => img("image/jpeg", JPEG));
    expect(readAskImages({ images: many })).toMatchObject({ ok: false, status: 413 });
    expect(readAskImages({ images: many.slice(0, ASK_MAX_IMAGES) }).ok).toBe(true);
  });

  it("mal formé → 400", () => {
    expect(readAskImages({ images: "x" })).toMatchObject({ ok: false, status: 400 });
    expect(readAskImages({ images: [42] })).toMatchObject({ ok: false, status: 400 });
    expect(readAskImages({ images: [{ type: "image/jpeg", donnees: "pas du base64 !" }] })).toMatchObject({ ok: false, status: 400 });
    expect(readAskImages({ images: [{ type: "image/jpeg", donnees: "" }] })).toMatchObject({ ok: false, status: 400 });
    expect(readAskImages({ images: [{ type: "image/jpeg" }] })).toMatchObject({ ok: false, status: 400 });
  });

  it("le corps de /igor/ask laisse passer 8 Mo d'images en base64, pas au-delà (413)", async () => {
    expect(ASK_BODY_LIMIT).toBeGreaterThan(Math.ceil(ASK_MAX_IMAGE_BYTES / 3) * 4);
    const app = express();
    app.post("/igor/ask", raw({ type: () => true, limit: ASK_BODY_LIMIT }), (req: Request, res: Response) => {
      const r = readAskImages(JSON.parse((req.body as Buffer).toString("utf8")));
      res.status(r.ok ? 200 : r.status).json(r.ok ? { n: r.images.length } : { error: r.error });
    });
    app.use((err: { status?: number }, _req: Request, res: Response, _next: NextFunction) => res.status(err.status ?? 500).end());
    const server = app.listen(0);
    try {
      const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/igor/ask`;
      const full = Buffer.concat([JPEG, Buffer.alloc(ASK_MAX_IMAGE_BYTES - JPEG.length - 4096, 0)]);
      const ok = await fetch(url, { method: "POST", body: JSON.stringify({ text: "Que voyez-vous ?", images: [img("image/jpeg", full)] }) });
      expect(ok.status).toBe(200);
      const huge = await fetch(url, { method: "POST", body: "x".repeat(ASK_BODY_LIMIT + 1) });
      expect(huge.status).toBe(413);
    } finally {
      server.close();
    }
  });
});
