/**
 * Les lieux enregistrés de la météo (§ 4.2) : par personne, 12 au plus, nom nettoyé, coordonnées
 * au centième, fichier `meteo-lieux.json` en mode 600 écrit par un voisin puis renommé.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { LIEUX_MAX, LieuxMeteo, nomDeLieu } from "./lieux.js";

describe("les lieux enregistrés", () => {
  let dossier = "", fichier = "";
  beforeEach(() => {
    dossier = mkdtempSync(path.join(tmpdir(), "meteo-lieux-"));
    fichier = path.join(dossier, "meteo-lieux.json");
  });
  afterEach(() => rmSync(dossier, { recursive: true, force: true }));

  it("ajoute, liste sans coordonnées, retrouve avec, retire ; chacun les siens", () => {
    const l = new LieuxMeteo({ fichier });
    const a = l.ajouter("camille", "Chalet", 45.92345, 6.86789);
    expect(a.ok).toBe(true);
    const id = (a as { id: string }).id;
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(l.lister("camille")).toEqual([{ id, nom: "Chalet" }]);
    expect(l.lister("lea")).toEqual([]);
    expect(l.trouver("camille", id)).toEqual({ id, nom: "Chalet", lat: 45.92, lon: 6.87 });
    expect(l.trouver("lea", id)).toBeUndefined();
    expect(l.retirer("lea", id)).toBe(false);
    expect(l.retirer("camille", id)).toBe(true);
    expect(l.lister("camille")).toEqual([]);
  });

  it("écrit le fichier en mode 600, par un voisin renommé, et le relit au démarrage", () => {
    const l = new LieuxMeteo({ fichier });
    const { id } = l.ajouter("camille", "Mer", 43.29512, 5.37511) as { id: string };
    expect(statSync(fichier).mode & 0o777).toBe(0o600);
    expect(existsSync(`${fichier}.tmp`)).toBe(false);
    const brut = JSON.parse(readFileSync(fichier, "utf8"));
    expect(brut.personnes.camille[0]).toEqual({ id, nom: "Mer", lat: 43.3, lon: 5.38 });
    expect(new LieuxMeteo({ fichier }).trouver("camille", id)).toEqual({ id, nom: "Mer", lat: 43.3, lon: 5.38 });
  });

  it(`${LIEUX_MAX} par personne au plus`, () => {
    const l = new LieuxMeteo({ fichier });
    for (let i = 0; i < LIEUX_MAX; i++) expect(l.ajouter("camille", `Lieu ${i}`, 45, 5).ok).toBe(true);
    expect(l.ajouter("camille", "Un de trop", 45, 5)).toEqual({ ok: false, erreur: "trop" });
    expect(l.ajouter("lea", "Le sien", 45, 5).ok).toBe(true);
  });

  it("le nom : invisibles et contrôles retirés, 60 caractères, vide refusé", () => {
    expect(nomDeLieu("  Le‮ chalet\u0007 \n ")).toBe("Le chalet");
    expect(nomDeLieu("x".repeat(100))).toHaveLength(60);
    expect(nomDeLieu("​ ​")).toBe("");
    const l = new LieuxMeteo({ fichier });
    expect(l.ajouter("camille", "​", 45, 5)).toEqual({ ok: false, erreur: "nom" });
  });

  it("un fichier abîmé ou hostile : on repart de ce qui est sain", () => {
    writeFileSync(fichier, JSON.stringify({ personnes: {
      camille: [
        { id: "9b2f6a64-1f6e-4f39-9d0e-6a0f5d1b2c3d", nom: "Bon", lat: 45.1, lon: 5.2 },
        { id: "pas-un-uuid", nom: "Faux", lat: 45, lon: 5 },
        { id: "0b2f6a64-1f6e-4f39-9d0e-6a0f5d1b2c3d", nom: "Loin", lat: 200, lon: 5 },
      ],
      __proto__: [{ id: "1b2f6a64-1f6e-4f39-9d0e-6a0f5d1b2c3d", nom: "Piège", lat: 1, lon: 1 }],
    } }));
    const l = new LieuxMeteo({ fichier });
    expect(l.lister("camille")).toEqual([{ id: "9b2f6a64-1f6e-4f39-9d0e-6a0f5d1b2c3d", nom: "Bon" }]);
    writeFileSync(fichier, "{pas du json");
    expect(new LieuxMeteo({ fichier, log: () => {} }).lister("camille")).toEqual([]);
  });

  it("une écriture qui échoue ne laisse rien en mémoire : ni l'ajout, ni le retrait", () => {
    const perdu = new LieuxMeteo({ fichier: path.join(dossier, "absent", "meteo-lieux.json") });
    expect(() => perdu.ajouter("camille", "Chalet", 45, 6)).toThrow();
    expect(perdu.lister("camille")).toEqual([]);
    const l = new LieuxMeteo({ fichier });
    const { id } = l.ajouter("camille", "Mer", 43.3, 5.4) as { id: string };
    mkdirSync(`${fichier}.tmp`); // le voisin ne peut plus s'écrire
    expect(() => l.ajouter("camille", "Montagne", 45, 6)).toThrow();
    expect(() => l.retirer("camille", id)).toThrow();
    expect(l.lister("camille")).toEqual([{ id, nom: "Mer" }]);
    expect(JSON.parse(readFileSync(fichier, "utf8")).personnes.camille).toHaveLength(1);
  });

  it("sans fichier : en mémoire seulement", () => {
    const l = new LieuxMeteo({});
    const r = l.ajouter("camille", "Ici", 1, 2);
    expect(r.ok).toBe(true);
    expect(l.lister("camille")).toHaveLength(1);
  });
});
