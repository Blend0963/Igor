/** Les exemples du contrat (docs/pieces-igor.md) : chacun est une composition valide, relue sans changement. */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compositionSchema, lireComposition } from "./schema.js";

const DOSSIER = path.join(path.dirname(fileURLToPath(import.meta.url)), "exemples");
const fichiers = readdirSync(DOSSIER).filter((f) => f.endsWith(".json"));

describe("les exemples du contrat des pièces", () => {
  it.each(fichiers)("%s est une composition v1 valide, relue telle quelle", (f) => {
    const brut = JSON.parse(readFileSync(path.join(DOSSIER, f), "utf8"));
    const r = compositionSchema.safeParse(brut);
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues)).toBe(true);
    expect(lireComposition(brut, "fil")).toEqual(brut);
  });

  it("couvre chaque type construit en phase A", () => {
    const types = new Set(fichiers.flatMap((f) => (JSON.parse(readFileSync(path.join(DOSSIER, f), "utf8")).pieces as Array<{ type: string }>).map((p) => p.type)));
    for (const t of ["meteo", "question", "formulaire", "graphique-valeurs", "texte", "vignette", "explorer", "appareils", "commandes", "passages"]) expect(types).toContain(t);
  });
});
