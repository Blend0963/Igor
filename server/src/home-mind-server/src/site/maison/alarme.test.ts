import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, readdirSync, statSync, utimesSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { AlarmeMaison, PHOTO_GARDEE_MS, PhotosSignees } from "./alarme.js";

const dossier = () => mkdtempSync(path.join(tmpdir(), "alarme-"));
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
let alarmes: AlarmeMaison[] = [];
afterEach(() => { alarmes.forEach((a) => a.arreter()); alarmes = []; });

const fabriquer = (o: { etat: { v: string }; reglages?: Record<string, unknown>; cliche?: (c: string) => Promise<Buffer> }) => {
  const notes: Array<{ titre: string; extra: Record<string, unknown> }> = [];
  const cameras: string[] = [];
  const d = dossier();
  const photos = new PhotosSignees({ dossier: d, base: "https://igor.example" });
  const a = new AlarmeMaison({
    reglage: (c) => ({ alarme_entite: "alarm_control_panel.maison", alarme_camera: "camera.entree", ...o.reglages })[c],
    readState: (id) => (id === "alarm_control_panel.maison" ? { state: o.etat.v } : undefined),
    cliche: o.cliche ?? (async (c) => { cameras.push(c); return Buffer.from([0xff, 0xd8, 0xff, cameras.length]); }),
    photos,
    notifier: (_type, titre, _texte, extra) => notes.push({ titre, extra }),
    delais: [0, 30, 60],
    log: () => {},
  });
  alarmes.push(a);
  return { a, notes, cameras, d, photos };
};

describe("l'alarme : notification urgente et trois clichés", () => {
  it("au déclenchement : notification tout de suite, puis mise à jour à chaque cliché (0, +5 s, +10 s)", async () => {
    const etat = { v: "armed_away" };
    const { a, notes, cameras } = fabriquer({ etat });
    a.verifier();
    expect(notes.length).toBe(0);
    etat.v = "triggered";
    a.verifier();
    a.verifier(); // une seule fois par déclenchement
    expect(notes[0]).toMatchObject({ titre: "Alarme", extra: { photos: [] } });
    await attendre(150);
    expect(cameras).toEqual(["camera.entree", "camera.entree", "camera.entree"]);
    const dernier = notes.at(-1)!.extra as { photos: string[]; alarme: string; heure: string };
    expect(dernier.photos.length).toBe(3);
    expect(dernier.photos[0]).toMatch(/^https:\/\/igor\.example\/site\/app\/alarme-photo\/[a-z0-9-]+\?e=\d+&s=[0-9a-f]{64}$/);
    expect(notes.every((n) => (n.extra as { alarme: string }).alarme === dernier.alarme)).toBe(true);
    expect(dernier.heure).toMatch(/^\d{2}:\d{2}$/);
  });

  it("sans réglage, rien ; un cliché raté n'empêche pas la notification", async () => {
    const etat = { v: "triggered" };
    const sans = fabriquer({ etat, reglages: { alarme_entite: undefined } });
    sans.a.verifier();
    expect(sans.notes.length).toBe(0);
    const rate = fabriquer({ etat, cliche: async () => { throw new Error("caméra muette"); } });
    rate.a.verifier();
    await attendre(120);
    expect(rate.notes.length).toBe(1);
  });

  it("une caméra mal nommée n'est jamais demandée", async () => {
    const etat = { v: "triggered" };
    const { a, cameras, notes } = fabriquer({ etat, reglages: { alarme_camera: "../api/states" } });
    a.verifier();
    await attendre(100);
    expect(cameras).toEqual([]);
    expect(notes.length).toBe(1);
  });
});

describe("les photos servies par adresse signée éphémère, gardées 24 h", () => {
  it("une adresse juste ouvre la photo ; fausse ou périmée, non", () => {
    const d = dossier();
    let t = 1_000_000;
    const p = new PhotosSignees({ dossier: d, base: "https://igor.example", now: () => t });
    const nom = p.garder("abc", 1, Buffer.from([1, 2, 3]));
    const u = new URL(p.adresse(nom));
    expect(p.lire(nom, u.searchParams.get("e")!, u.searchParams.get("s")!)).toEqual(Buffer.from([1, 2, 3]));
    expect(p.lire(nom, u.searchParams.get("e")!, "0".repeat(64))).toBeUndefined();
    expect(p.lire("../secret", u.searchParams.get("e")!, u.searchParams.get("s")!)).toBeUndefined();
    t += 3_600_000 + 1;
    expect(p.lire(nom, u.searchParams.get("e")!, u.searchParams.get("s")!)).toBeUndefined();
    expect((statSync(path.join(d, `${nom}.jpg`)).mode & 0o777).toString(8)).toBe("600");
  });

  it("les photos de plus de 24 h sont effacées", () => {
    const d = dossier();
    const p = new PhotosSignees({ dossier: d, base: "https://igor.example" });
    const vieux = p.garder("vieux", 1, Buffer.from([1]));
    const neuf = p.garder("neuf", 1, Buffer.from([1]));
    const avant = (Date.now() - PHOTO_GARDEE_MS - 60_000) / 1000;
    utimesSync(path.join(d, `${vieux}.jpg`), avant, avant);
    writeFileSync(path.join(d, "autre.txt"), "x");
    expect(p.purger()).toBe(1);
    expect(existsSync(path.join(d, `${neuf}.jpg`))).toBe(true);
    expect(readdirSync(d).filter((f) => f.endsWith(".jpg")).length).toBe(1);
  });
});
