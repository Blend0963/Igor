import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DISQUE_MAX, RelaisImages, adresseReduite } from "./images.js";

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
const GRANDE = "https://cdn-images.dzcdn.net/images/cover/0123456789abcdef0123456789abcdef/1000x1000-000000-80-0-0.jpg";
let dossier: string, demandes: string[], temps: number, statut: (u: string) => number;
beforeEach(() => { dossier = mkdtempSync(path.join(tmpdir(), "pochettes-")); demandes = []; temps = 1e12; statut = () => 200; });
afterEach(() => rmSync(dossier, { recursive: true, force: true }));
const relais = (disque = true) => new RelaisImages({
  ...(disque ? { dossier: path.join(dossier, "p") } : {}), now: () => temps, resoudre: async () => ["93.184.216.34"],
  transport: async (u) => { demandes.push(u.toString()); await new Promise((r) => setTimeout(r, 5)); return { status: statut(u.toString()), headers: { get: (n) => (n === "content-type" ? "image/jpeg" : null) }, body: (async function* () { yield JPEG; })() }; },
});

describe("les pochettes : vite, une seule fois, gardées", () => {
  it("une grande pochette de Deezer est demandée en 500 ; une autre adresse ne change pas", () => {
    expect(adresseReduite(GRANDE)).toBe(GRANDE.replace("1000x1000", "500x500"));
    for (const u of [GRANDE.replace("1000x1000", "250x250"), "https://exemple.fr/1000x1000-1.jpg", "https://dzcdn.net.exemple.fr/images/cover/a/1000x1000-1.jpg"]) expect(adresseReduite(u)).toBe(u);
  });
  it("si la petite n'existe pas, l'originale", async () => {
    statut = (u) => (u.includes("500x500") ? 404 : 200);
    const r = relais(), id = r.garderPochette(GRANDE)!;
    expect((await r.servir(id))?.corps).toEqual(JPEG);
    expect(demandes).toHaveLength(2);
  });
  it("trois appareils à la fois : une seule demande ; cent pochettes restent en mémoire", async () => {
    const r = relais(false), id = r.garderPochette(GRANDE)!;
    expect((await Promise.all([r.servir(id), r.servir(id), r.servir(id)])).every(Boolean)).toBe(true);
    expect(demandes).toHaveLength(1);
    const ids = Array.from({ length: 100 }, (_, i) => r.garderPochette(`https://exemple.fr/${i}.jpg`)!);
    await Promise.all(ids.map((x) => r.servir(x))); const n = demandes.length;
    for (const x of [id, ...ids]) await r.servir(x);
    expect(demandes).toHaveLength(n);
  });
  it("après un redémarrage, la pochette vient du disque, même si son identifiant n'a pas été redonné", async () => {
    const r = relais(), id = r.garderPochette(GRANDE)!; await r.servir(id);
    const f = readdirSync(path.join(dossier, "p")); expect(f).toEqual([id]); expect(statSync(path.join(dossier, "p", id)).mode & 0o777).toBe(0o600);
    demandes = []; const s = await relais().servir(id);
    expect(s).toEqual({ type: "image/jpeg", corps: JPEG }); expect(demandes).toEqual([]);
  });
  it("seules les pochettes vont au disque ; un fichier qui n'est pas une image n'est pas servi", async () => {
    const r = relais(), lue = r.garder("https://exemple.fr/article.jpg")!; await r.servir(lue);
    expect(readdirSync(dossier)).toEqual([]);
    const id = r.garderPochette(GRANDE)!; await r.servir(id); writeFileSync(path.join(dossier, "p", id), "<html>");
    expect(await relais().servir(id)).toBeUndefined();
  });
  it("un échec n'est pas redemandé pendant deux minutes ; « préparer » charge sans qu'on attende", async () => {
    statut = () => 500; const r = relais(), id = r.garderPochette("https://exemple.fr/a.jpg")!;
    await r.servir(id); await r.servir(id); expect(demandes).toHaveLength(1);
    temps += 121_000; statut = () => 200; r.preparer([id, undefined, "inconnuinconnu00"]);
    await new Promise((x) => setTimeout(x, 40)); expect(demandes).toHaveLength(2);
    await r.servir(id); expect(demandes).toHaveLength(2);
  });
  it("le disque est borné", async () => {
    const r = relais(); expect(DISQUE_MAX).toBeGreaterThan(500);
    const petit = new RelaisImages({ dossier: path.join(dossier, "q"), disqueMax: 3, resoudre: async () => ["93.184.216.34"], transport: async () => ({ status: 200, headers: { get: (n) => (n === "content-type" ? "image/jpeg" : null) }, body: (async function* () { yield JPEG; })() }) });
    for (let i = 0; i < 8; i++) await petit.servir(petit.garderPochette(`https://exemple.fr/${i}.jpg`)!);
    expect(readdirSync(path.join(dossier, "q")).length).toBeLessThanOrEqual(3); void r;
  });
});
