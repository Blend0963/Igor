import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { activiteDe, catalogue, CHEMIN_CATALOGUE, deDetection, deFit, estSante, sportDe, typeActivite } from "./activites.js";
import { bench, type Bench } from "./app-test-kit.js";
import type { MontreOptions } from "./app-montre.js";
import { CarnetMontre, Carnets, reunirDetections } from "./montre-carnet.js";
import { lireJour, lireSeance, nettoyerNomProfil } from "./montre-contrat.js";
import { jour, seance } from "./montre-test-kit.js";
import { parseRoles } from "./roles.js";

// Tout est inventé : identifiants, dates, mesures, positions.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
const H = 3_600_000;
const T = Date.UTC(2026, 11, 7, 12);

describe("le catalogue des activités (public/site/activites.json)", () => {
  it("se lit, chaque règle et chaque détection nomment un type, chaque type a son pictogramme", () => {
    expect(catalogue.version).toBe(1);
    expect(catalogue.types.length).toBeGreaterThan(50);
    const cles = new Set(catalogue.types.map((t) => t.cle));
    expect(cles.size).toBe(catalogue.types.length);
    for (const r of catalogue.fit) expect(cles.has(r.type)).toBe(true);
    for (const t of Object.values(catalogue.detections)) expect(cles.has(t)).toBe(true);
    for (const t of catalogue.types) {
      expect(t.cle).toMatch(/^[a-z0-9_]{1,40}$/);
      expect(catalogue.pictos[t.picto]).toMatch(/^M[0-9 .,MLHVCSQTAZmlhvcsqtaz-]+$/);
    }
    expect(readFileSync(CHEMIN_CATALOGUE, "utf8").endsWith("}\n")).toBe(true);
  });

  it("les activités de l'Instinct 2 Tactical ont leur type, le même algorithme que l'application", () => {
    expect(deFit(1, 0)).toBe("course");
    expect(deFit(1, 3)).toBe("trail");
    expect(deFit(17, 0)).toBe("randonnee");
    expect(deFit(45, 0)).toBe("tactique");
    expect(deFit(46, 0)).toBe("jumpmaster");
    expect(deFit(63, 77)).toBe("jeux");
    expect(deFit(60, 0)).toBe("apercu_sante");
    expect(deFit(0, 64)).toBe("calcul_zone");
    expect(deFit(23, 0)).toBe("bateau");
    expect(deFit(18, 78)).toBe("triathlon");
    expect(deFit(1, 58)).toBe("course_virtuelle");
    // Le squash écrit « tennis / match » : seul le nom du profil le dit ; il ne fait jamais d'une course autre chose.
    expect(deFit(8, 22, "Squash match - Player 1")).toBe("squash");
    expect(deFit(8, 0, "Squash")).toBe("squash");
    expect(deFit(8, 22, null)).toBe("tennis");
    expect(deFit(1, 0, "Squash")).toBe("course");
    // Repli.
    expect(deFit(250, 3)).toBe("autre");
    expect(deFit(null, null)).toBe("autre");
    expect(typeActivite("inconnue_demain").nom).toBe("Activité");
    expect(sportDe("tactique")).toBe("autre");
    expect(sportDe("ultra")).toBe("trail");
    expect(deDetection(6)).toBe("marche");
    expect(deDetection(1)).toBe("course");
    expect(deDetection(8)).toBeNull();
    expect(estSante("apercu_sante")).toBe(true);
    expect(estSante("course")).toBe(false);
  });

  it("une séance d'avant le catalogue reçoit le type de son sport ; ses codes bruts passent avant", () => {
    expect(activiteDe({ sport: "velo" })).toBe("velo");
    expect(activiteDe({ sport: "salle" })).toBe("musculation");
    expect(activiteDe({ sport: "autre", sportFit: 45, sousSportFit: 0 })).toBe("tactique");
    expect(activiteDe({ sport: "autre", activite: "nouveau_sport" })).toBe("nouveau_sport");
  });
});

describe("le contrat : type, codes FIT, profil et détections (facultatifs)", () => {
  it("une séance d'avant (sans ces champs) se lit toujours", () => {
    const s = lireSeance(seance())!;
    expect(s).toMatchObject({ activite: null, sportFit: null, sousSportFit: null, nomProfil: null });
  });

  it("les champs sont gardés, une valeur mal formée devient null sans refuser la séance", () => {
    const s = lireSeance(seance({ activite: "squash", sportFit: 8, sousSportFit: 22, nomProfil: "Squash\nmatch​ - Player 1" }))!;
    expect(s).toMatchObject({ activite: "squash", sportFit: 8, sousSportFit: 22, nomProfil: "Squash match - Player 1" });
    const m = lireSeance(seance({ activite: "Pas Une Clé", sportFit: 300, sousSportFit: -1, nomProfil: 12 }))!;
    expect(m).toMatchObject({ activite: null, sportFit: null, sousSportFit: null, nomProfil: null });
    expect(lireSeance(seance({ activite: "inconnue_demain" }))!.activite).toBe("inconnue_demain");
    expect(nettoyerNomProfil("x".repeat(60))).toHaveLength(40);
    expect(nettoyerNomProfil("  ‮ ")).toBeNull();
  });

  it("un jour garde ses détections bornées ; un jour d'avant n'en a aucune", () => {
    expect(lireJour(jour("2026-12-06", T - 86_400_000))!.detections).toEqual([]);
    const d = { debut: T - 5 * H, dureeS: 1800, type: "marche" };
    const j = lireJour(jour("2026-12-06", T - 86_400_000, 60, { detections: [d, { ...d, type: "Marche" }, { ...d, dureeS: 0 }, "x", ...Array(200).fill(d)] }))!;
    expect(j.detections[0]).toEqual(d);
    expect(j.detections.length).toBe(100);
    expect(j.detections.every((x) => x.type === "marche" && x.dureeS === 1800)).toBe(true);
  });

  it("les détections de deux envois sont réunies, une par début et type, la plus longue", () => {
    const a = [{ debut: 10, dureeS: 600, type: "marche" }, { debut: 20, dureeS: 900, type: "course" }];
    const b = [{ debut: 10, dureeS: 1200, type: "marche" }, { debut: 5, dureeS: 700, type: "marche" }];
    expect(reunirDetections(a, b)).toEqual([
      { debut: 5, dureeS: 700, type: "marche" }, { debut: 10, dureeS: 1200, type: "marche" }, { debut: 20, dureeS: 900, type: "course" },
    ]);
  });
});

describe("le carnet : les séances lancées à la main, à part des détections", () => {
  const ecrire = (c: CarnetMontre, id: string, debut: number, over: Record<string, unknown>) =>
    c.ecrireSeance(lireSeance(seance({ id, fitId: null, debut, ...over }))!);

  it("chaque séance rend son type et son profil ; l'aperçu santé n'est ni dans la liste ni dans les records", () => {
    const c = new CarnetMontre(":memory:", { now: () => T, fuseau: () => "Europe/Paris" });
    ecrire(c, "s-1", T - 9 * H, { sport: "autre", activite: "squash", sportFit: 8, sousSportFit: 22, nomProfil: "Squash" });
    ecrire(c, "s-2", T - 8 * H, { sport: "autre", activite: "apercu_sante", sportFit: 60, sousSportFit: 0, dureeS: 120 });
    ecrire(c, "s-3", T - 7 * H, { sport: "course" });
    const l = c.lireSeances(Number.MAX_SAFE_INTEGER, 10);
    expect(l.map((s) => [s.id, s.activite, s.nomProfil])).toEqual([["s-3", "course", null], ["s-1", "squash", "Squash"]]);
    expect(c.resumes().map((s) => s.id)).toEqual(["s-1", "s-3"]);
    expect(c.lireSeance("s-2")?.activite).toBe("apercu_sante");
  });

  it("une séance écrite par un site d'avant (sans type) le reçoit de son sport", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    ecrire(c, "s-1", T - 9 * H, { sport: "velo" });
    // Le résumé tel qu'un site d'avant l'écrivait : sans activite, nomProfil ni codes.
    const db = (c as unknown as { db: { prepare: (q: string) => { run: (...a: unknown[]) => void } } }).db;
    db.prepare("UPDATE seances SET resume_json = json_remove(resume_json, '$.activite', '$.nomProfil', '$.sportFit', '$.sousSportFit')").run();
    expect(c.lireSeances(Number.MAX_SAFE_INTEGER, 10)[0]).toMatchObject({ activite: "velo", nomProfil: null });
    expect(c.lireSeance("s-1")).toMatchObject({ activite: "velo" });
  });

  it("les détections du jour, sans celles qui recouvrent une séance, et les aperçus santé à part", () => {
    const c = new CarnetMontre(":memory:", { now: () => T, fuseau: () => "Europe/Paris" });
    const debutJour = Date.parse("2026-12-06T06:00:00Z");
    ecrire(c, "s-1", debutJour + 2 * H, { sport: "course", dureeS: 1800 });
    ecrire(c, "s-2", debutJour + 6 * H, { sport: "autre", activite: "apercu_sante", dureeS: 120, poulsMoy: 70 });
    const marche = { debut: debutJour + H, dureeS: 1500, type: "marche" };
    const doublon = { debut: debutJour + 2 * H + 60_000, dureeS: 1200, type: "course" };
    c.ecrireJour(lireJour(jour("2026-12-06", debutJour, 30, { detections: [marche] }))!);
    expect(c.ecrireJour(lireJour(jour("2026-12-06", debutJour, 30, { detections: [marche, doublon] }))!)).toEqual({ deja: false });
    expect(c.ecrireJour(lireJour(jour("2026-12-06", debutJour, 30, { detections: [doublon] }))!)).toEqual({ deja: true });
    // Un envoi d'avant (sans détections) ne les efface pas.
    c.ecrireJour(lireJour(jour("2026-12-06", debutJour, 30))!);
    const r = c.lireDetections("2026-12-06", "2026-12-06");
    expect(r.detections).toEqual([marche]);
    expect(r.apercus).toEqual([{ id: "s-2", debut: debutJour + 6 * H, dureeS: 120, poulsMoy: 70 }]);
    // Le résumé du jour ne les porte pas.
    expect(Object.keys(c.lireResume("2026-12-06", "2026-12-06").jours[0])).not.toContain("detections");
    expect(c.lireDetections("2026-12-07", "2026-12-07")).toEqual({ detections: [], apercus: [] });
  });
});

const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"] },
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"] },
] });
let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

describe("la route des détections", () => {
  it("GET /montre/detections rend les détections et les aperçus ; les séances portent leur type", async () => {
    const montre: MontreOptions = { carnets: new Carnets({ fuseau: () => "Europe/Paris" }), fuseau: () => "Europe/Paris" };
    const b = await bench(ROLES, { log: () => {}, montre });
    ouvert = b;
    const tel = await b.device("telephone");
    const debutJour = Date.parse("2026-12-06T06:00:00Z");
    const marche = { debut: debutJour + H, dureeS: 1500, type: "marche" };
    expect((await tel("POST", "/montre/jour", jour("2026-12-06", debutJour, 30, { detections: [marche] }))).status).toBe(200);
    await tel("POST", "/montre/seance", seance({ debut: debutJour + 3 * H, sport: "autre", activite: "tactique", sportFit: 45, sousSportFit: 0, nomProfil: "Tactique" }));
    const r = await (await tel("GET", "/montre/detections?de=2026-12-01&a=2026-12-07")).json() as Lu;
    expect(r).toEqual({ de: "2026-12-01", a: "2026-12-07", detections: [marche], apercus: [] });
    const l = await (await tel("GET", "/montre/seances")).json() as Lu;
    expect(l.seances[0]).toMatchObject({ activite: "tactique", nomProfil: "Tactique", sportFit: 45, sousSportFit: 0 });
    for (const q of ["de=2026-12-07&a=2026-12-01", "de=2026-01-01&a=2026-12-01", "a=2026-12-01"]) {
      expect((await tel("GET", `/montre/detections?${q}`)).status).toBe(400);
    }
  });
});
