import { describe, expect, it } from "vitest";
import { CLE_SOURDINE_MS, Sourdine, prochain7h } from "./sourdine.js";

const H = 3_600_000;

describe("la sourdine d'Igor (micro fermé à la source)", () => {
  it("bouton : active pour toujours, puis désactivée ; chaque changement est annoncé", () => {
    const vus: unknown[] = [];
    let t = Date.UTC(2026, 11, 21, 12);
    const s = new Sourdine({ now: () => t, surChangement: (e) => vus.push(e) });
    expect(s.lire()).toBeNull();
    expect(s.regler(true, { cause: "bouton" })).toEqual({ active: true, jusqu_a: null, cause: "bouton" });
    expect(s.regler(false, { cause: "bouton" })).toBeNull();
    expect(vus).toEqual([{ active: true, jusqu_a: null, cause: "bouton" }, null]);
    // Pas de changement : rien d'annoncé.
    s.regler(false, { cause: "bouton" });
    expect(vus.length).toBe(2);
  });

  it("1 h : finit d'elle-même ; le tic l'annonce", () => {
    const vus: unknown[] = [];
    let t = Date.UTC(2026, 11, 21, 12);
    const s = new Sourdine({ now: () => t, surChangement: (e) => vus.push(e) });
    expect(s.regler(true, { cause: "bouton", duree: "1h" })?.jusqu_a).toBe(t + H);
    t += H - 1;
    s.tic("on");
    expect(s.lire()?.active).toBe(true);
    t += 2;
    s.tic("on");
    expect(s.lire()).toBeNull();
    expect(vus.at(-1)).toBeNull();
  });

  it("demain 7 h : le prochain 7 h à l'heure de la maison", () => {
    // 21 décembre 2026, 22 h à Paris (21 h UTC) → 22 décembre 7 h Paris = 6 h UTC.
    expect(prochain7h(Date.UTC(2026, 11, 21, 21), "Europe/Paris")).toBe(Date.UTC(2026, 11, 22, 6));
    // 3 h du matin à Paris → 7 h le même jour.
    expect(prochain7h(Date.UTC(2026, 11, 22, 2), "Europe/Paris")).toBe(Date.UTC(2026, 11, 22, 6));
    // En été (UTC+2).
    expect(prochain7h(Date.UTC(2026, 6, 1, 20), "Europe/Paris")).toBe(Date.UTC(2026, 6, 2, 5));
  });

  it("la clé : sourdine 5 min après son retrait, levée à son retour seulement si c'est elle qui l'avait mise", () => {
    let t = Date.UTC(2026, 11, 21, 12);
    const s = new Sourdine({ now: () => t });
    s.tic("off");
    t += CLE_SOURDINE_MS - 1000;
    s.tic("off");
    expect(s.lire()).toBeNull();
    t += 2000;
    s.tic("off");
    expect(s.lire()).toEqual({ active: true, jusqu_a: null, cause: "cle" });
    t += 1000;
    s.tic("on");
    expect(s.lire()).toBeNull();
    // Sourdine du bouton : la clé ne la lève pas.
    s.regler(true, { cause: "bouton" });
    s.tic("off");
    t += CLE_SOURDINE_MS + 1;
    s.tic("off");
    s.tic("on");
    expect(s.lire()?.cause).toBe("bouton");
  });

  it("une clé illisible ne compte pas comme retirée ; levée à la main pendant l'absence, la clé ne la remet pas", () => {
    let t = Date.UTC(2026, 11, 21, 12);
    const s = new Sourdine({ now: () => t });
    s.tic("inconnu");
    t += CLE_SOURDINE_MS * 2;
    s.tic("inconnu");
    expect(s.lire()).toBeNull();
    s.tic("off");
    t += CLE_SOURDINE_MS + 1;
    s.tic("off");
    expect(s.lire()?.cause).toBe("cle");
    s.regler(false, { cause: "bouton" });
    t += 60_000;
    s.tic("off");
    expect(s.lire()).toBeNull();
  });

  it("l'état se garde et se relit (redémarrage du cœur)", () => {
    let t = Date.UTC(2026, 11, 21, 12);
    const a = new Sourdine({ now: () => t });
    a.regler(true, { cause: "voix", duree: "1h" });
    const b = new Sourdine({ now: () => t, depart: a.exporter() });
    expect(b.lire()).toEqual(a.lire());
    expect(new Sourdine({ now: () => t, depart: { active: true, cause: "autre" } as never }).lire()).toBeNull();
  });
});
