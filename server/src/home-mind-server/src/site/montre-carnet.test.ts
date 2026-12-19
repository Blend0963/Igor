import { mkdtempSync, statSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Carnets, CarnetMontre, CARNET_MAX_OCTETS, FITS_EN_ATTENTE_MAX, JOUR_MAX_CRENEAUX, PORTIONS_POINTS_MAX, cleDePersonne } from "./montre-carnet.js";
import { dateLocale } from "./montre-calculs.js";
import { lireJour, lireNuit, lireSeance } from "./montre-contrat.js";
import { jour, nuit, seance, seanceSalle, trace } from "./montre-test-kit.js";

const AN = 365 * 86_400_000;
const T = Date.UTC(2026, 11, 7, 12);
const s = () => lireSeance(seance())!;

describe("le carnet de la montre, par personne", () => {
  it("ce qui est effacé est écrasé sur le disque (secure_delete)", () => {
    const c = new CarnetMontre(":memory:");
    expect(c.base.pragma("secure_delete", { simple: true })).toBe(1);
    c.fermer();
  });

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
    expect(c.lireReglages()).toEqual({ seuilHaut: 110, seuilBas: 40, minutes: 10, murRetour: false, motMatinVoix: false });
  });

  it("les réglages : les défauts du plan, puis ce qui est écrit", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    expect(c.lireReglages()).toEqual({ seuilHaut: 110, seuilBas: 40, minutes: 10, murRetour: false, motMatinVoix: false });
    c.ecrireReglages({ zonesMax: 188, objectifPas: 10000 });
    expect(c.lireReglages()).toEqual({ seuilHaut: 110, seuilBas: 40, minutes: 10, murRetour: false, motMatinVoix: false, zonesMax: 188, objectifPas: 10000 });
    c.ecrireReglages({ zonesMax: null });
    expect(c.lireReglages()).toEqual({ seuilHaut: 110, seuilBas: 40, minutes: 10, murRetour: false, motMatinVoix: false, objectifPas: 10000 });
  });

  it("un jour : au plus 288 créneaux de 5 min ; au-delà, seuls ceux de la journée restent", () => {
    const c = new CarnetMontre(":memory:", { now: () => T, fuseau: () => "Europe/Paris" });
    expect(JOUR_MAX_CRENEAUX).toBe(288);
    // Trois jours de points, un toutes les 5 minutes, de minuit (Paris) la veille au surlendemain.
    const debut = Date.parse("2026-12-04T23:00:00Z");
    c.ecrireJour(lireJour({ ...jour("2026-12-06", debut, 0, { pas: 0 }), points: Array.from({ length: 3 * 288 }, (_, i) => ({ t: debut + i * 300_000, bpm: 60 })) })!);
    const { jours } = c.lireResume("2026-12-06", "2026-12-06");
    expect(jours[0].points).toHaveLength(288);
    expect(jours[0].points.every((p) => dateLocale(p.t, "Europe/Paris") === "2026-12-06")).toBe(true);
    // En dessous de la borne, rien n'est jeté (même un point de la veille).
    c.ecrireJour(lireJour(jour("2026-12-03", Date.parse("2026-12-02T22:00:00Z"), 60))!);
    expect(c.lireResume("2026-12-03", "2026-12-03").jours[0].points).toHaveLength(12);
  });

  it("un FIT nommé par une séance est gardé ; sans séance, au plus 3 attendent la leur, le plus vieux part", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    c.ecrireSeance(s()); // nomme f-3999999999-1100000000
    expect(c.ecrireFit("f-3999999999-1100000000", Buffer.from([1]))).toEqual({ deja: false });
    expect(FITS_EN_ATTENTE_MAX).toBe(3);
    for (let i = 1; i <= 5; i++) expect(c.ecrireFit(`f-orphelin-${i}`, Buffer.from([i]))).toEqual({ deja: false });
    expect(c.lireFit("f-orphelin-1")).toBeUndefined();
    expect(c.lireFit("f-orphelin-2")).toBeUndefined();
    for (const i of [3, 4, 5]) expect(c.lireFit(`f-orphelin-${i}`)).toBeDefined();
    expect(c.lireFit("f-3999999999-1100000000")).toBeDefined();
    // La séance arrive après son FIT (Connect annonce le FIT d'abord) : il n'est plus « en attente ».
    c.ecrireSeance(lireSeance(seance({ id: "s-3999999999-1100000003", fitId: "f-orphelin-3" }))!);
    for (let i = 6; i <= 9; i++) c.ecrireFit(`f-orphelin-${i}`, Buffer.from([i]));
    expect(c.lireFit("f-orphelin-3")).toBeDefined();
    expect(c.lireFit("f-orphelin-5")).toBeUndefined();
  });

  it("le quota : plein au-delà de la borne ; effacer libère ; 2 Go par défaut", () => {
    expect(CARNET_MAX_OCTETS).toBe(2 * 1024 ** 3);
    expect(new CarnetMontre(":memory:", { now: () => T }).plein()).toBe(false);
    const c = new CarnetMontre(":memory:", { now: () => T, maxOctets: 200_000 });
    let n = 0;
    while (!c.plein() && n < 100) c.ecrireSeance(lireSeance(seance({ id: `s-1-${n++}`, fitId: null }))!);
    expect(c.plein()).toBe(true);
    for (let i = 0; i < n; i++) c.effacerSeance(`s-1-${i}`);
    expect(c.plein()).toBe(false);
  });

  it("les portions ne décompressent que les séances qui croisent la trace, et dans un budget de points", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    const ici = (id: string, debut: number, over: Record<string, unknown> = {}) => lireSeance(seance({ id, debut, fitId: null, ...over }))!;
    c.ecrireSeance(ici("s-1-1", 1_796_000_000_000));
    c.ecrireSeance(ici("s-1-2", 1_796_100_000_000));
    // Loin (Paris) : jamais décompressée pour une trace de Grenoble.
    c.ecrireSeance(lireSeance(seance({ id: "s-1-3", debut: 1_796_200_000_000, fitId: null }, trace({ secondes: 1800, lat0: 48.85, lon0: 2.35 })))!);
    c.ecrireSeance(lireSeance(seanceSalle({ id: "s-1-4", debut: 1_796_300_000_000 }))!);
    expect(c.seancesAvecTrace("s-1-1", 60).map((x) => x.resume.id).sort()).toEqual(["s-1-1", "s-1-2"]);
    expect(c.seancesAvecTrace("s-1-3", 60).map((x) => x.resume.id)).toEqual(["s-1-3"]);
    expect(c.seancesAvecTrace("s-1-4", 60)).toEqual([]);
    expect(c.seancesAvecTrace("s-inconnue", 60)).toEqual([]);
    // Douze longues sorties au même endroit (50 000 points chacune) : le budget borne ce qui est décompressé.
    const longue = trace({ secondes: 49_999, vitesse: 0.1 });
    for (let i = 0; i < 12; i++) c.ecrireSeance(lireSeance(seance({ id: `s-2-${i}`, debut: 1_797_000_000_000 + i * 86_400_000, dureeS: 50_000, fitId: null }, longue))!);
    const lues = c.seancesAvecTrace("s-1-1", 60);
    expect(lues[0].resume.id).toBe("s-1-1");
    const total = lues.reduce((a, x) => a + x.flux.t.length, 0);
    expect(total).toBeLessThanOrEqual(PORTIONS_POINTS_MAX + 50_000);
    expect(lues.length).toBeLessThan(14);
    // Les plus récentes d'abord après la séance elle-même.
    expect(lues[1].resume.id).toBe("s-2-11");
  });

  it("un carnet d'avant les boîtes : les colonnes sont ajoutées et remplies depuis les flux", async () => {
    const Database = (await import("better-sqlite3")).default;
    const { gzipSync } = await import("node:zlib");
    const chemin = join(mkdtempSync(join(tmpdir(), "carnet-")), "ancien.db");
    const vieux = new Database(chemin);
    vieux.exec("CREATE TABLE seances (id TEXT PRIMARY KEY, debut INTEGER NOT NULL, sport TEXT NOT NULL, resume_json TEXT NOT NULL, flux_gz BLOB NOT NULL, meteo_json TEXT)");
    const tmp = new CarnetMontre(":memory:", { now: () => T });
    tmp.ecrireSeance(s());
    const resume = JSON.stringify(tmp.lireSeances(Number.MAX_SAFE_INTEGER, 1)[0]);
    vieux.prepare("INSERT INTO seances VALUES (?, ?, ?, ?, ?, NULL)").run(s().id, s().debut, "course", resume, gzipSync(JSON.stringify(s().flux)));
    vieux.prepare("INSERT INTO seances VALUES (?, ?, ?, ?, ?, NULL)").run("s-1-9", s().debut + 1, "course", resume.replace(s().id, "s-1-9"), gzipSync(JSON.stringify(s().flux)));
    vieux.close();
    const c = new CarnetMontre(chemin, { now: () => T });
    expect(c.seancesAvecTrace(s().id, 60).map((x) => x.resume.id)).toEqual([s().id, "s-1-9"]);
    c.fermer();
  });
});
