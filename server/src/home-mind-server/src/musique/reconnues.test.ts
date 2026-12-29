/** Le carnet des musiques reconnues : dédoublonnage, bornes, conservation, pages, fichier en mode 600. */
import { describe, expect, it } from "vitest";
import { mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CONSERVATION_MS, DOUBLON_MS, RECONNUES_PAR_PERSONNE, ReconnuesStore, type Morceau } from "./reconnues.js";

const T0 = 1_800_000_000_000;
const morceau = (titre = "Chanson", artiste = "Artiste", plus: Partial<Morceau> = {}): Morceau => ({ titre, artiste, album: null, dureeS: null, deezer: null, ...plus });

function banc() {
  let t = T0;
  const store = new ReconnuesStore({ now: () => t });
  return { store, avance: (ms: number) => { t += ms; }, maintenant: () => t };
}

describe("ReconnuesStore", () => {
  it("range un morceau avec toutes ses colonnes, par personne", () => {
    const b = banc();
    const r = b.store.ranger("camille", morceau("Titre", "A et B", { album: "Album", dureeS: 215, deezer: "987654" }), "voiture");
    expect(r).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), a: T0, titre: "Titre", artiste: "A et B", album: "Album", dureeS: 215, deezer: "987654", appareil: "voiture", fois: 1 });
    expect(b.store.lister("camille").reconnues).toEqual([r]);
    expect(b.store.lister("lea").reconnues).toEqual([]);
  });

  it("même titre et même artiste (sans casse ni accents) dans les 10 min : fois + 1 et la nouvelle heure", () => {
    const b = banc();
    const r = b.store.ranger("camille", morceau("Été Indien", "Joe Dassin"), "telephone");
    b.avance(DOUBLON_MS - 1000);
    const bis = b.store.ranger("camille", morceau("ete indien", "JOE DASSIN"), "maison");
    expect(bis).toMatchObject({ id: r.id, fois: 2, a: T0 + DOUBLON_MS - 1000, titre: "Été Indien" });
    expect(b.store.lister("camille").reconnues).toHaveLength(1);
    // Une autre personne : sa propre ligne.
    expect(b.store.ranger("lea", morceau("Été Indien", "Joe Dassin"), "telephone").fois).toBe(1);
    // Plus de 10 min après la dernière fois : une nouvelle ligne.
    b.avance(DOUBLON_MS + 1);
    const ter = b.store.ranger("camille", morceau("Été Indien", "Joe Dassin"), "telephone");
    expect(ter.id).not.toBe(r.id);
    expect(ter.fois).toBe(1);
    // Un autre artiste : une autre ligne.
    expect(b.store.ranger("camille", morceau("Été Indien", "Autre"), "telephone").fois).toBe(1);
    expect(b.store.lister("camille").reconnues).toHaveLength(3);
  });

  it("refuse un morceau hors du contrat (zod strict)", () => {
    const b = banc();
    const mauvais: unknown[] = [
      morceau(""), morceau("x".repeat(121)), morceau("t", "a".repeat(81)), morceau("t", "a", { album: "x".repeat(121) }),
      morceau("t", "a", { dureeS: 1.5 }), morceau("t", "a", { dureeS: 0 }), morceau("t", "a", { deezer: "12a" }), morceau("t", "a", { deezer: "1".repeat(21) }),
      { ...morceau(), autre: 1 },
    ];
    for (const m of mauvais) expect(() => b.store.ranger("camille", m as Morceau, "telephone"), JSON.stringify(m)).toThrow();
    expect(() => b.store.ranger("camille", morceau(), "tablette" as never)).toThrow();
    expect(() => b.store.ranger("", morceau(), "telephone")).toThrow();
    expect(b.store.lister("camille").reconnues).toEqual([]);
  });

  it("plus récent d'abord ; pages par `avant` et `n` ; `suite` null à la fin", () => {
    const b = banc();
    for (let i = 0; i < 5; i++) {
      b.store.ranger("camille", morceau(`Titre ${i}`), "telephone");
      b.avance(60_000);
    }
    const p1 = b.store.lister("camille", { n: 2 });
    expect(p1.reconnues.map((r) => r.titre)).toEqual(["Titre 4", "Titre 3"]);
    expect(p1.suite).toBe(p1.reconnues[1].a);
    const p2 = b.store.lister("camille", { n: 2, avant: p1.suite! });
    expect(p2.reconnues.map((r) => r.titre)).toEqual(["Titre 2", "Titre 1"]);
    const p3 = b.store.lister("camille", { n: 2, avant: p2.suite! });
    expect([p3.reconnues.map((r) => r.titre), p3.suite]).toEqual([["Titre 0"], null]);
  });

  it("deux morceaux rangés à la même milliseconde ne se perdent pas entre deux pages", () => {
    const b = banc();
    b.store.ranger("camille", morceau("Un"), "telephone");
    b.store.ranger("camille", morceau("Deux"), "telephone");
    const p1 = b.store.lister("camille", { n: 1 });
    const p2 = b.store.lister("camille", { n: 1, avant: p1.suite! });
    expect([...p1.reconnues, ...p2.reconnues].map((r) => r.titre).sort()).toEqual(["Deux", "Un"]);
  });

  it("cherche dans le titre, l'artiste et l'album (sans casse ni accents) ; filtre par appareil", () => {
    const b = banc();
    b.store.ranger("camille", morceau("Bohémienne", "Zaz"), "voiture");
    b.store.ranger("camille", morceau("Autre", "Personne", { album: "Les Bohémiens" }), "maison");
    b.store.ranger("camille", morceau("Rien", "Personne"), "telephone");
    expect(b.store.lister("camille", { q: "BOHEMIEN" }).reconnues.map((r) => r.titre).sort()).toEqual(["Autre", "Bohémienne"]);
    expect(b.store.lister("camille", { appareil: "voiture" }).reconnues.map((r) => r.titre)).toEqual(["Bohémienne"]);
    // Les caractères d'un motif SQL ne sont pas des jokers.
    expect(b.store.lister("camille", { q: "%" }).reconnues).toEqual([]);
  });

  it("supprime à l'unité (seulement les siennes) et efface tout", () => {
    const b = banc();
    const r = b.store.ranger("camille", morceau("Un"), "telephone");
    b.store.ranger("camille", morceau("Deux"), "telephone");
    const l = b.store.ranger("lea", morceau("Trois"), "telephone");
    expect(b.store.supprimer("lea", r.id)).toBe(false);
    expect(b.store.supprimer("camille", r.id)).toBe(true);
    expect(b.store.supprimer("camille", r.id)).toBe(false);
    expect(b.store.effacerTout("camille")).toBe(1);
    expect(b.store.lister("camille").reconnues).toEqual([]);
    expect(b.store.lister("lea").reconnues.map((x) => x.id)).toEqual([l.id]);
  });

  it("2 000 au plus par personne : les plus anciens partent", () => {
    const b = banc();
    for (let i = 0; i < RECONNUES_PAR_PERSONNE + 3; i++) {
      b.store.ranger("camille", morceau(`T${i}.`), "telephone");
      b.avance(1000);
    }
    const tous = b.store.lister("camille", { n: 100 });
    expect(tous.reconnues[0].titre).toBe(`T${RECONNUES_PAR_PERSONNE + 2}.`);
    expect(b.store.compte("camille")).toBe(RECONNUES_PAR_PERSONNE);
    expect(b.store.lister("camille", { q: "T2." }).reconnues.some((r) => r.titre === "T2.")).toBe(false);
    expect(b.store.lister("camille", { q: "T3." }).reconnues.some((r) => r.titre === "T3.")).toBe(true);
  }, 20_000);

  it("purger efface ce qui a plus de 2 ans", () => {
    const b = banc();
    b.store.ranger("camille", morceau("Vieux"), "telephone");
    b.avance(CONSERVATION_MS - 1000);
    b.store.ranger("camille", morceau("Récent"), "telephone");
    expect(b.store.purger()).toBe(0);
    b.avance(2000);
    expect(b.store.purger()).toBe(1);
    expect(b.store.lister("camille").reconnues.map((r) => r.titre)).toEqual(["Récent"]);
  });

  it("le fichier est en mode 600 et survit à une réouverture", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "reconnues-"));
    const chemin = path.join(dir, "reconnues.db");
    const a = new ReconnuesStore({ chemin, now: () => T0 });
    const r = a.ranger("camille", morceau(), "telephone");
    a.fermer();
    expect(statSync(chemin).mode & 0o777).toBe(0o600);
    const b = new ReconnuesStore({ chemin, now: () => T0 });
    expect(b.lister("camille").reconnues.map((x) => x.id)).toEqual([r.id]);
    b.fermer();
  });
});
