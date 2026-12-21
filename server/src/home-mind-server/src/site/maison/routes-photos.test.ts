import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PhotosSignees } from "./alarme.js";
import { createPhotosAlarmeRouter } from "./routes-photos.js";

let serveur: Server | undefined;
afterEach(() => { serveur?.close(); });

describe("GET /site/app/alarme-photo/<nom>?e=&s=", () => {
  it("sert la photo à l'adresse signée, rien sinon", async () => {
    const photos = new PhotosSignees({ dossier: mkdtempSync(path.join(tmpdir(), "ph-")), base: "" });
    const nom = photos.garder("abc", 1, Buffer.from([0xff, 0xd8, 0xff]));
    const app = express();
    app.use("/site/app/alarme-photo", createPhotosAlarmeRouter(photos));
    serveur = app.listen(0, "127.0.0.1");
    await new Promise((r) => serveur!.once("listening", r));
    const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
    const r = await fetch(base + photos.adresse(nom));
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/jpeg");
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(Buffer.from(await r.arrayBuffer())).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    expect((await fetch(`${base}/site/app/alarme-photo/${nom}?e=1&s=${"0".repeat(64)}`)).status).toBe(404);
    expect((await fetch(`${base}/site/app/alarme-photo/${nom}`)).status).toBe(404);
  });
});
