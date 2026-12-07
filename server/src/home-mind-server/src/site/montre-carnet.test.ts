import { mkdtempSync, statSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Carnets, CarnetMontre, cleDePersonne } from "./montre-carnet.js";
import { lireJour, lireNuit, lireSeance } from "./montre-contrat.js";
import { jour, nuit, seance, seanceSalle } from "./montre-test-kit.js";

const AN = 365 * 86_400_000;
const T = Date.UTC(2026, 11, 7, 12);
const s = () => lireSeance(seance())!;

describe("le carnet de la montre, par personne", () => {
  it("un fichier par personne, nommé par la clé base64url, dossier 700 et fichier 600", () => {
    const dir = mkdtempSync(join(tmpdir(), "carnet-"));
    const carnets = new Carnets({ dossier: dir, now: () => T });
    carnets.pour("Zoé").ecrireSeance(s());
    carnets.pour("Zoë").ecrireJour(lireJour(jour("2026-12-06", T - 86_400_000))!);
    const sante = join(dir, "sante");
    expect(statSync(sante).mode & 0o777).toBe(0o700);
    const fichiers = readdirSync(sante).filter((f) => f.endsWith(".db")).sort();
    expect(fichiers).toEqual([`${cleDePersonne("Zoé")}.db`, `${cleDePersonne("Zoë")}.db`].sort());
    for (const f of fichiers) expect(statSync(join(sante, f)).mode & 0o777).toBe(0o600);
    expect(cleDePersonne("Zoé")).toBe(Buffer.from("Zoé").toString("base64url"));
    // Chacun ne voit que son carnet.
    expect(carnets.pour("Zoë").lireSeance(s().id)).toBeUndefined();
    expect(carnets.pour("Zoé").lireSeance(s().id)?.id).toBe(s().id);
    carnets.fermer();
  });

  it("refuse un nom qui n'en est pas un", () => {
    const carnets = new Carnets({ now: () => T });
    expect(() => carnets.pour("")).toThrow();
    expect(() => carnets.pour(" x")).toThrow();
  });

  it("une séance écrite deux fois : la seconde dit « déjà », rien n'est remplacé", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    expect(c.ecrireSeance(s())).toEqual({ deja: false });
    expect(c.ecrireSeance({ ...s(), calories: 999 })).toEqual({ deja: true });
    const lu = c.lireSeance(s().id)!;
    expect(lu.calories).toBe(420);
    expect(lu.flux.t).toHaveLength(1801);
    expect(lu.tours).toHaveLength(2);
    expect(lu.gps).toBe(true);
    expect(c.lireSeances(Number.MAX_SAFE_INTEGER, 10).map((x) => x.id)).toEqual([s().id]);
  });

  it("une séance sans position : pas de carte, les courbes restent", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    const salle = lireSeance(seanceSalle())!;
    c.ecrireSeance(salle);
    const lu = c.lireSeance(salle.id)!;
    expect(lu.gps).toBe(false);
    expect(lu.apercu).toEqual([]);
    expect(lu.flux.bpm).toHaveLength(1201);
  });

  it("un jour reçu en deux fois est fusionné, par points de 5 minutes", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    const debut = Date.UTC(2026, 11, 6, 8);
    expect(c.ecrireJour(lireJour(jour("2026-12-06", debut, 60))!)).toEqual({ deja: false });
    expect(c.ecrireJour(lireJour(jour("2026-12-06", debut + 3_600_000, 60, { pas: 6000 }))!)).toEqual({ deja: false });
    expect(c.ecrireJour(lireJour(jour("2026-12-06", debut + 3_600_000, 60, { pas: 6000 }))!)).toEqual({ deja: true });
    const { jours } = c.lireResume("2026-12-01", "2026-12-07");
    expect(jours).toHaveLength(1);
    expect(jours[0].points).toHaveLength(24);
    expect(jours[0].pas).toBe(6000);
    expect(jours[0].repos).toBe(52);
    expect(jours[0].points.every((p, i, a) => i === 0 || p.t > a[i - 1].t)).toBe(true);
  });

  it("purge : les jours et les nuits de plus de 2 ans partent, les séances restent", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    const vieux = T - 2 * AN - 5 * 86_400_000;
    c.ecrireJour(lireJour(jour("2024-12-01", vieux, 10))!);
    c.ecrireJour(lireJour(jour("2026-12-06", T - 86_400_000, 10))!);
    c.ecrireNuit(lireNuit(nuit("n-vieille", vieux))!);
    c.ecrireNuit(lireNuit(nuit("n-recente", T - 86_400_000))!);
    c.ecrireSeance(lireSeance(seance({ debut: vieux }))!);
    c.purger(T);
    const r = c.lireResume("2020-01-01", "2026-12-31");
    expect(r.jours.map((j) => j.date)).toEqual(["2026-12-06"]);
    expect(r.nuits.map((n) => n.id)).toEqual(["n-recente"]);
    expect(c.lireSeance(s().id)).toBeDefined();
  });

  it("une nuit : résumée par phases", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    const n = lireNuit(nuit("n-1", T - 86_400_000))!;
    expect(c.ecrireNuit(n)).toEqual({ deja: false });
    expect(c.ecrireNuit(n)).toEqual({ deja: true });
    const lu = c.lireResume("2026-12-01", "2026-12-07").nuits[0];
    expect(lu).toMatchObject({ id: "n-1", dureeMin: 450, profondMin: 90, paradoxalMin: 60, eveilMin: 15, legerMin: 285, score: 78 });
  });

  it("le FIT brut, effacer une séance (et son FIT), tout effacer", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    c.ecrireSeance(s());
    expect(c.ecrireFit("f-3999999999-1100000000", Buffer.from([1, 2, 3]))).toEqual({ deja: false });
    expect(c.ecrireFit("f-3999999999-1100000000", Buffer.from([1, 2, 3]))).toEqual({ deja: true });
    expect([...c.lireFit("f-3999999999-1100000000")!]).toEqual([1, 2, 3]);
    expect(c.effacerSeance(s().id)).toBe(true);
    expect(c.effacerSeance(s().id)).toBe(false);
    expect(c.lireFit("f-3999999999-1100000000")).toBeUndefined();
    c.ecrireSeance(s());
    c.ecrireJour(lireJour(jour("2026-12-06", T - 86_400_000, 10))!);
    c.ecrireReglages({ seuilHaut: 120 });
    c.effacerTout();
    expect(c.lireSeances(Number.MAX_SAFE_INTEGER, 50)).toEqual([]);
    expect(c.lireResume("2020-01-01", "2030-01-01").jours).toEqual([]);
    expect(c.lireReglages()).toEqual({ seuilHaut: 110, seuilBas: 40, minutes: 10 });
  });

  it("les réglages : les défauts du plan, puis ce qui est écrit", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    expect(c.lireReglages()).toEqual({ seuilHaut: 110, seuilBas: 40, minutes: 10 });
    c.ecrireReglages({ zonesMax: 188, objectifPas: 10000 });
    expect(c.lireReglages()).toEqual({ seuilHaut: 110, seuilBas: 40, minutes: 10, zonesMax: 188, objectifPas: 10000 });
    c.ecrireReglages({ zonesMax: null });
    expect(c.lireReglages()).toEqual({ seuilHaut: 110, seuilBas: 40, minutes: 10, objectifPas: 10000 });
  });
});
