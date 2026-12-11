/**
 * Le réglage « Widget d'Igor » (`widget_sources`, contrat § 4.3) : famille, type long, lu à chaud,
 * aide en français qui donne le format, et sa famille dans l'ordre de la page.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { REGLAGES, verifierValeur } from "./schema.js";
import { lireSources } from "../site/moments/sources.js";

describe("le réglage widget_sources", () => {
  const r = REGLAGES.find((x) => x.cle === "widget_sources")!;

  it("famille « Widget d'Igor », type long, vide par défaut, sans redémarrage ni variable", () => {
    expect([r.famille, r.type, r.defaut, r.redemarrage, r.env]).toEqual(["Widget d'Igor", "long", "", false, undefined]);
  });

  it("l'aide donne le format et des exemples qui se lisent tels quels", () => {
    expect(r.aide).toContain("entité [condition] [: alerte|savoir|loisirs] [# sujet]");
    expect(r.aide).toContain("Seules les entités exposées à Assist sont lues, quand la liste d'exposition de Home Assistant est réglée");
    const exemples = [...r.aide.matchAll(/« ([a-z_]+\.[^»]+?) »/g)].map((m) => m[1]);
    expect(exemples.length).toBeGreaterThanOrEqual(2);
    for (const e of exemples) expect(lireSources(e).invalides, e).toEqual([]);
  });

  it("un texte jusqu'à 8000 caractères, sans caractère de contrôle", () => {
    expect(verifierValeur("widget_sources", "sensor.a > 3 : alerte\nswitch.b").ok).toBe(true);
    expect(verifierValeur("widget_sources", "x".repeat(8001)).ok).toBe(false);
    expect(verifierValeur("widget_sources", "sensor.a\u0007").ok).toBe(false);
  });

  it("la famille est rangée dans l'ordre de la page des réglages", () => {
    const ici = path.dirname(fileURLToPath(import.meta.url));
    const page = readFileSync(path.join(ici, "../../public/site/reglages-coeur.js"), "utf8");
    const ordre = /var FAMILLES = (\[[^\]]+\])/.exec(page)![1];
    const familles = JSON.parse(ordre) as string[];
    for (const f of new Set(REGLAGES.map((x) => x.famille))) expect(familles, f).toContain(f);
  });
});
