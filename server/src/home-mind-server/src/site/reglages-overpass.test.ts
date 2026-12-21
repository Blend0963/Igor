import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// La mise en mots de « Overpass de la maison » (public/site/reglages-overpass.js), chargée comme dans la page.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
const SOURCE = readFileSync(join(__dirname, "../../public/site/reglages-overpass.js"), "utf8");
function charger(): Lu {
  const window: Lu = {};
  runInNewContext(SOURCE, { window });
  return window.OverpassEtat;
}
const O = charger();
const base = { ok: true, repond: true, ms: 412, donnees_du: "2026-12-21T07:45:00Z", part_maison: { maison: 97, miroir: 2, tomtom: 1 },
  pays: ["france"], disque: { utilise_go: 61.5, libre_go: 80, total_go: 140 }, construction: null };

describe("OverpassEtat.lignes", () => {
  it("dit la planche C quand la maison répond", () => {
    const l = O.lignes(base, "2026-12-21");
    expect(l.lignes.map((x: Lu) => [x.libelle, x.valeur, x.ton])).toEqual([
      ["État", "Répond · 0,4 s", "ok"],
      ["Données d'OpenStreetMap", "du 21 déc. 2026", ""],
      ["Pays", "France", ""],
      ["Recherches servies par la maison", "97 % (7 jours)", ""],
    ]);
    expect(l.disque).toEqual({ texte: "62 Go sur 140 Go", pct: 44, reservePct: 44, manque: false });
    expect(l.note).toBeNull();
  });

  it("ne répond pas, construction en cours", () => {
    const l = O.lignes({ ...base, repond: false, ms: 5000, construction: { depuis: "2026-12-21T07:45" } }, "2026-12-21");
    expect(l.lignes[0]).toEqual({ libelle: "État", valeur: "Ne répond pas", ton: "ko" });
    expect(l.note).toBe("Les recherches passent par les serveurs publics en attendant.");
    expect(l.lignes.find((x: Lu) => x.libelle === "Construction en cours").valeur).toBe("commencée à 07:45");
    expect(l.lignes.some((x: Lu) => x.libelle === "Données d'OpenStreetMap")).toBe(false);
    expect(O.lignes({ ...base, construction: { depuis: "2026-12-20T23:10" } }, "2026-12-21").lignes.at(-2).valeur).toBe("commencée le 20 déc. 2026 à 23:10");
  });

  it("pas réglé, sans fichier d'état, disque trop plein, noms de pays", () => {
    const l = O.lignes({ ok: true, repond: null, ms: null, donnees_du: null, part_maison: { maison: 0, miroir: 0, tomtom: 3 }, pays: null, disque: null, construction: null }, "2026-12-21");
    expect(l.lignes).toEqual([{ libelle: "État", valeur: "Pas réglé", ton: "dim" }]);
    expect(l.disque).toBeNull();
    expect(O.lignes({ ...base, disque: { utilise_go: 90, total_go: 140 } }, "x").disque.manque).toBe(true);
    expect(O.lignes({ ...base, part_maison: { maison: 0, miroir: 0, tomtom: 0 } }, "x").lignes.at(-1).valeur).toBe("aucune recherche ces 7 jours");
    expect(["belgium", "united-kingdom", "ile-de-france"].map(O.nomPays)).toEqual(["Belgique", "Royaume-Uni", "Ile de france"]);
  });
});
