import { describe, expect, it } from "vitest";
import { CarnetMontre, Carnets, CONSERVATION_MS } from "./montre-carnet.js";
import { fusionnerJourMontre, resumeSolaire } from "./montre-calculs.js";
import { BATTERIE_MAX, ETAPES_MAX, SOLAIRE_MAX, lireEtat, lireJour, lireSeance } from "./montre-contrat.js";
import { jour, seance, trace } from "./montre-test-kit.js";

// La montre complète (version 0.79.0) : tout est inventé, aucune mesure de personne.
const T = Date.UTC(2026, 11, 7, 12);
const D = Date.UTC(2026, 11, 6, 8);
const FIT = Buffer.concat([Buffer.from([14, 0x20, 0, 0, 0, 0, 0, 0]), Buffer.from(".FIT"), Buffer.alloc(40, 7)]);

describe("le contrat : les nouveaux champs du Jour", () => {
  it("un envoi d'avant, sans les nouveaux champs, est lu comme avant (tout à null ou vide)", () => {
    const j = lireJour(jour("2026-12-06", D, 10))!;
    expect(j).toBeDefined();
    expect(j).toMatchObject({ distanceM: null, montee: null, descente: null, minutesModerees: null, minutesSoutenues: null, tempMin: null, tempMax: null, solaire: [], batterie: [], forme: null, vfc: null });
  });

  it("les nouveaux champs, aux noms du contrat Kotlin, sont lus", () => {
    const j = lireJour(jour("2026-12-06", D, 10, {
      distanceM: 6400.5, montee: 120, descente: 118, minutesModerees: 25, minutesSoutenues: 12, tempMin: 18.5, tempMax: 31,
      solaire: [{ t: D, intensite: 40, gainS: 30 }, { t: D + 60_000, intensite: 55.5 }],
      batterie: [{ t: D, pourcent: 81 }],
      forme: { vo2max: 51.2, vo2maxVelo: 49, ageForme: 31, chargeAigue: 420, chargeChronique: 380, recuperationH: 18 },
      vfc: { moyenneNuitMs: 48, max5MinMs: 70, baseBasseMs: 40, baseHauteMs: 55, statut: "equilibre" as const },
    }))!;
    expect(j).toMatchObject({ distanceM: 6400.5, montee: 120, descente: 118, minutesModerees: 25, minutesSoutenues: 12, tempMin: 18.5, tempMax: 31 });
    expect(j.solaire).toEqual([{ t: D, intensite: 40, gainS: 30 }, { t: D + 60_000, intensite: 55.5, gainS: null }]);
    expect(j.batterie).toEqual([{ t: D, pourcent: 81 }]);
    expect(j.forme).toEqual({ vo2max: 51.2, vo2maxVelo: 49, ageForme: 31, chargeAigue: 420, chargeChronique: 380, recuperationH: 18 });
    expect(j.vfc).toEqual({ moyenneNuitMs: 48, max5MinMs: 70, baseBasseMs: 40, baseHauteMs: 55, statut: "equilibre" as const });
  });

  it("les bornes : une valeur invraisemblable devient null, un point faux est oublié, jamais tout le jour refusé", () => {
    const j = lireJour(jour("2026-12-06", D, 10, {
      distanceM: -5, montee: 1e9, minutesModerees: 5000, tempMin: -500, tempMax: "chaud",
      solaire: [{ t: D, intensite: 140 }, { t: D, intensite: 10 }, "x"],
      batterie: [{ t: D, pourcent: 101 }, { t: D + 1, pourcent: 50 }],
      forme: { vo2max: 999, recuperationH: 12, inconnu: 3 },
      vfc: { moyenneNuitMs: 48, statut: "superbe" },
    }))!;
    expect(j).toBeDefined();
    expect(j).toMatchObject({ distanceM: null, montee: null, minutesModerees: null, tempMin: null, tempMax: null });
    expect(j.solaire).toEqual([{ t: D, intensite: 10, gainS: null }]);
    expect(j.batterie).toEqual([{ t: D + 1, pourcent: 50 }]);
    expect(j.forme).toEqual({ vo2max: null, vo2maxVelo: null, ageForme: null, chargeAigue: null, chargeChronique: null, recuperationH: 12 });
    expect(j.vfc).toMatchObject({ moyenneNuitMs: 48, statut: null });
  });

  it("les listes solaire et batterie sont plafonnées comme le contrat (2 000 et 500)", () => {
    const solaire = Array.from({ length: SOLAIRE_MAX + 50 }, (_, i) => ({ t: D + i * 60_000, intensite: 20 }));
    const batterie = Array.from({ length: BATTERIE_MAX + 50 }, (_, i) => ({ t: D + i * 60_000, pourcent: 80 }));
    const j = lireJour(jour("2026-12-06", D, 10, { solaire, batterie }))!;
    expect(j.solaire).toHaveLength(SOLAIRE_MAX);
    expect(j.batterie).toHaveLength(BATTERIE_MAX);
    expect(SOLAIRE_MAX).toBe(2000);
    expect(BATTERIE_MAX).toBe(500);
  });
});

describe("le contrat : la séance complète", () => {
  it("une séance d'avant, sans les nouveaux champs : lue, tout à null, puissance et étapes vides", () => {
    const s = lireSeance(seance())!;
    expect(s).toMatchObject({ teAerobie: null, teAnaerobie: null, vo2max: null, recuperationH: null, puissanceMoy: null, puissanceMax: null, longueurs: null, solaireIntensite: null, gainBatterieS: null, etapes: [] });
    expect(s.flux.puissance).toEqual([]);
  });

  it("Training Effect, VO2max, puissance, longueurs, solaire, étapes et Flux.puissance", () => {
    const f = trace({ secondes: 60 });
    const s = lireSeance(seance({
      teAerobie: 3.4, teAnaerobie: 1.2, vo2max: 52, recuperationH: 20, puissanceMoy: 210, puissanceMax: 480, longueurs: 40, solaireIntensite: 35.5, gainBatterieS: 600,
      etapes: [
        { sport: "natation", debut: 1_796_000_000_000, dureeS: 900, activite: "natation_eau_libre", sportFit: 5, sousSportFit: 18, distanceM: 750, poulsMoy: 140 },
        { sport: "parapente", debut: 1_796_000_900_000, dureeS: 120 },
        { sport: "course", debut: 1_796_001_020_000, dureeS: 1500, poulsMoy: 255 },
      ],
    }, { ...f, puissance: f.t.map((i) => (i % 2 ? 200 : null)) }))!;
    expect(s).toMatchObject({ teAerobie: 3.4, teAnaerobie: 1.2, vo2max: 52, recuperationH: 20, puissanceMoy: 210, puissanceMax: 480, longueurs: 40, solaireIntensite: 35.5, gainBatterieS: 600 });
    expect(s.etapes).toEqual([
      { sport: "natation", debut: 1_796_000_000_000, dureeS: 900, activite: "natation_eau_libre", sportFit: 5, sousSportFit: 18, distanceM: 750, poulsMoy: 140 },
      { sport: "autre", debut: 1_796_000_900_000, dureeS: 120, activite: null, sportFit: null, sousSportFit: null, distanceM: null, poulsMoy: null },
      { sport: "course", debut: 1_796_001_020_000, dureeS: 1500, activite: null, sportFit: null, sousSportFit: null, distanceM: null, poulsMoy: null },
    ]);
    expect(s.flux.puissance.filter((x) => x === 200)).toHaveLength(30);
  });

  it("les bornes : Training Effect au-delà de 5 et puissance absurde deviennent null ; 20 étapes au plus ; une colonne de puissance d'une autre longueur est oubliée (0.81.0 : plus de refus)", () => {
    const etapes = Array.from({ length: 30 }, (_, i) => ({ sport: "course", debut: 1_796_000_000_000 + i * 1000, dureeS: 10 }));
    const s = lireSeance(seance({ teAerobie: 7, puissanceMax: 50_000, longueurs: -1, etapes }))!;
    expect(s).toMatchObject({ teAerobie: null, puissanceMax: null, longueurs: null });
    expect(s.etapes).toHaveLength(ETAPES_MAX);
    expect(ETAPES_MAX).toBe(20);
    const f = trace({ secondes: 10 });
    const sans = lireSeance(seance({}, { ...f, puissance: [100, 200] }))!;
    expect([sans.flux.t.length, sans.flux.puissance, sans.flux.bpm.length]).toEqual([11, [], 11]);
  });
});

describe("le contrat : le flux borné", () => {
  it("50 001 points : 50 000 gardés ; au-delà de 200 000 éléments, le reste n'est pas lu", async () => {
    const { FLUX_MAX_POINTS } = await import("./montre-contrat.js");
    const n = FLUX_MAX_POINTS + 1;
    const t = Array.from({ length: n }, (_, i) => i % (7 * 86_400));
    const s = lireSeance(seance({}, { t, bpm: t.map(() => 120) }))!;
    expect([s.flux.t.length, s.flux.bpm.length]).toEqual([FLUX_MAX_POINTS, FLUX_MAX_POINTS]);
    // 200 000 t faux puis un bon : ce dernier n'est jamais lu.
    const faux = [...Array.from({ length: FLUX_MAX_POINTS * 4 }, () => -1), 5];
    expect(lireSeance(seance({}, { t: faux }))!.flux.t).toEqual([]);
  });
});

describe("le contrat : l'état de la montre", () => {
  it("lit batterie, enCharge, derniereSynchro, micrologiciel et nom ; ignore les clés inconnues", () => {
    expect(lireEtat({ v: 1, type: "etat", connectee: true, direct: false, batterie: 64, enCharge: false, derniereSynchro: T, micrologiciel: "19.10", nom: "Instinct 2", autre: 1 }))
      .toEqual({ batterie: 64, enCharge: false, derniereSynchro: T, micrologiciel: "19.10", nom: "Instinct 2" });
    expect(lireEtat({ batterie: null })).toEqual({ batterie: null, enCharge: null, derniereSynchro: null, micrologiciel: null, nom: null });
  });

  it("les bornes : batterie de 0 à 100, textes courts et nettoyés, version et type vérifiés", () => {
    expect(lireEtat({ batterie: 101 })).toBeUndefined();
    expect(lireEtat({ batterie: -1 })).toBeUndefined();
    expect(lireEtat({ batterie: 50.5 })).toBeUndefined();
    expect(lireEtat({ enCharge: "oui" })).toBeUndefined();
    expect(lireEtat({ v: 2, batterie: 50 })).toBeUndefined();
    expect(lireEtat({ type: "jour", batterie: 50 })).toBeUndefined();
    expect(lireEtat("texte")).toBeUndefined();
    const e = lireEtat({ micrologiciel: "19.10\u0000\n" + "x".repeat(100), nom: "Montre‮ de test ".repeat(10) })!;
    expect([...e.micrologiciel!].length).toBeLessThanOrEqual(20);
    expect(e.micrologiciel).not.toMatch(/[\u0000\n]/);
    expect([...e.nom!].length).toBeLessThanOrEqual(40);
    expect(e.nom).not.toMatch(/‮/);
    expect(lireEtat({ nom: "x".repeat(1000) })).toBeUndefined();
  });
});

describe("la fusion des jours (montre-calculs.ts, pur)", () => {
  const vide = { distanceM: null, montee: null, descente: null, minutesModerees: null, minutesSoutenues: null, tempMin: null, tempMax: null, solaire: [], batterie: [], forme: null, vfc: null };
  it("un champ absent garde l'ancienne valeur ; les cumuls prennent le plus grand ; tempMin le plus petit, tempMax le plus grand", () => {
    const a = { ...vide, distanceM: 5000, montee: 80, minutesModerees: 10, tempMin: 15, tempMax: 28 };
    const b = { ...vide, distanceM: 4000, descente: 60, minutesModerees: 22, minutesSoutenues: 5, tempMin: 17, tempMax: 30 };
    expect(fusionnerJourMontre(a, b)).toMatchObject({ distanceM: 5000, montee: 80, descente: 60, minutesModerees: 22, minutesSoutenues: 5, tempMin: 15, tempMax: 30 });
    expect(fusionnerJourMontre(undefined, b)).toMatchObject({ distanceM: 4000, montee: null, tempMin: 17 });
    expect(fusionnerJourMontre(a, vide)).toMatchObject({ distanceM: 5000, tempMin: 15, tempMax: 28 });
  });

  it("solaire et batterie : fusionnés par t (le nouveau l'emporte), triés, plafonnés (les plus récents restent)", () => {
    const a = { ...vide, solaire: [{ t: 2, intensite: 10, gainS: 1 }, { t: 1, intensite: 5, gainS: null }], batterie: [{ t: 1, pourcent: 90 }] };
    const b = { ...vide, solaire: [{ t: 2, intensite: 20, gainS: 2 }, { t: 3, intensite: 30, gainS: null }], batterie: [{ t: 1, pourcent: 89 }, { t: 5, pourcent: 70 }] };
    const f = fusionnerJourMontre(a, b);
    expect(f.solaire).toEqual([{ t: 1, intensite: 5, gainS: null }, { t: 2, intensite: 20, gainS: 2 }, { t: 3, intensite: 30, gainS: null }]);
    expect(f.batterie).toEqual([{ t: 1, pourcent: 89 }, { t: 5, pourcent: 70 }]);
    const beaucoup = { ...vide, batterie: Array.from({ length: BATTERIE_MAX }, (_, i) => ({ t: i, pourcent: 50 })) };
    const plus = { ...vide, batterie: [{ t: 10_000, pourcent: 40 }] };
    const g = fusionnerJourMontre(beaucoup, plus);
    expect(g.batterie).toHaveLength(BATTERIE_MAX);
    expect(g.batterie[g.batterie.length - 1]).toEqual({ t: 10_000, pourcent: 40 });
    expect(g.batterie[0].t).toBe(1);
  });

  it("forme et VFC : le dernier non nul l'emporte, champ par champ", () => {
    const a = { ...vide, forme: { vo2max: 50, vo2maxVelo: 48, ageForme: 30, chargeAigue: 400, chargeChronique: null, recuperationH: 10 }, vfc: { moyenneNuitMs: 45, max5MinMs: 60, baseBasseMs: null, baseHauteMs: null, statut: "equilibre" as const } };
    const b = { ...vide, forme: { vo2max: 51, vo2maxVelo: null, ageForme: null, chargeAigue: null, chargeChronique: 370, recuperationH: null }, vfc: { moyenneNuitMs: null, max5MinMs: null, baseBasseMs: 40, baseHauteMs: 55, statut: null } };
    const f = fusionnerJourMontre(a, b);
    expect(f.forme).toEqual({ vo2max: 51, vo2maxVelo: 48, ageForme: 30, chargeAigue: 400, chargeChronique: 370, recuperationH: 10 });
    expect(f.vfc).toEqual({ moyenneNuitMs: 45, max5MinMs: 60, baseBasseMs: 40, baseHauteMs: 55, statut: "equilibre" as const });
    expect(fusionnerJourMontre(a, vide).forme).toEqual(a.forme);
    expect(fusionnerJourMontre(vide, vide).forme).toBeNull();
  });

  it("le résumé solaire : intensité moyenne et secondes gagnées (la somme)", () => {
    expect(resumeSolaire([])).toEqual({ intensiteMoy: null, gainS: null });
    expect(resumeSolaire([{ t: 1, intensite: 10, gainS: 30 }, { t: 2, intensite: 30, gainS: null }, { t: 3, intensite: 20, gainS: 90 }])).toEqual({ intensiteMoy: 20, gainS: 120 });
  });
});

describe("le carnet : le jour complet, les bruts et l'état", () => {
  it("un jour en deux morceaux : cumuls, températures, solaire, forme fusionnés ; relus dans le résumé", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    c.ecrireJour(lireJour(jour("2026-12-06", D, 30, { distanceM: 3000, montee: 40, tempMin: 16, tempMax: 25, solaire: [{ t: D, intensite: 40, gainS: 60 }], batterie: [{ t: D, pourcent: 80 }], forme: { vo2max: 50 }, vfc: { moyenneNuitMs: 45, statut: "equilibre" as const } }))!);
    c.ecrireJour(lireJour(jour("2026-12-06", D + 3_600_000, 30, { distanceM: 2500, descente: 35, tempMin: 18, tempMax: 29, solaire: [{ t: D + 60_000, intensite: 20, gainS: 30 }], batterie: [{ t: D + 3_600_000, pourcent: 74 }], forme: { recuperationH: 12 } }))!);
    const j = c.lireResume("2026-12-06", "2026-12-06").jours[0];
    expect(j).toMatchObject({ distanceM: 3000, montee: 40, descente: 35, tempMin: 16, tempMax: 29, solaireMoy: 30, solaireGainS: 90, batterieMin: 74, batterieFin: 74 });
    expect(j.forme).toMatchObject({ vo2max: 50, recuperationH: 12 });
    expect(j.vfc).toMatchObject({ moyenneNuitMs: 45, statut: "equilibre" as const });
    // Le même morceau renvoyé : « déjà ».
    expect(c.ecrireJour(lireJour(jour("2026-12-06", D + 3_600_000, 30, { distanceM: 2500, descente: 35, tempMin: 18, tempMax: 29, solaire: [{ t: D + 60_000, intensite: 20, gainS: 30 }], batterie: [{ t: D + 3_600_000, pourcent: 74 }], forme: { recuperationH: 12 } }))!)).toEqual({ deja: true });
  });

  it("un jour d'avant (sans les nouveaux champs) se relit, nouveaux champs à null", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    c.ecrireJour(lireJour(jour("2026-12-06", D, 30))!);
    expect(c.ecrireJour(lireJour(jour("2026-12-06", D, 30))!)).toEqual({ deja: true });
    expect(c.lireResume("2026-12-06", "2026-12-06").jours[0]).toMatchObject({ distanceM: null, forme: null, vfc: null, solaireMoy: null, batterieFin: null });
  });

  it("les bruts : gardés compressés avec leur type, « déjà » au renvoi, comptés, effacés avec tout, purgés après 2 ans", () => {
    let now = T;
    const c = new CarnetMontre(":memory:", { now: () => now });
    expect(c.ecrireBrut("b-1", 44, FIT)).toEqual({ deja: false });
    expect(c.ecrireBrut("b-1", 44, FIT)).toEqual({ deja: true });
    expect(c.ecrireBrut("b-2", 68, FIT)).toEqual({ deja: false });
    expect(c.compterBruts()).toBe(2);
    expect(c.lireBrut("b-1")).toEqual({ typeFit: 44, recu: T, octets: FIT });
    now = T + CONSERVATION_MS + 86_400_000;
    c.ecrireBrut("b-3", 70, FIT);
    c.purger(now);
    expect(c.compterBruts()).toBe(1);
    expect(c.lireBrut("b-1")).toBeUndefined();
    c.ecrireEtat({ batterie: 50, enCharge: null, derniereSynchro: null, micrologiciel: null, nom: null });
    c.effacerTout();
    expect(c.compterBruts()).toBe(0);
    expect(c.lireEtat()).toBeNull();
  });

  it("l'état : le dernier par personne, avec l'heure de réception", () => {
    let now = T;
    const carnets = new Carnets({ now: () => now });
    carnets.pour("camille").ecrireEtat({ batterie: 50, enCharge: true, derniereSynchro: T - 1000, micrologiciel: "19.10", nom: "Montre" });
    now = T + 5000;
    carnets.pour("camille").ecrireEtat({ batterie: 52, enCharge: true, derniereSynchro: T, micrologiciel: "19.10", nom: "Montre" });
    expect(carnets.pour("camille").lireEtat()).toEqual({ batterie: 52, enCharge: true, derniereSynchro: T, micrologiciel: "19.10", nom: "Montre", recu: T + 5000 });
    expect(carnets.pour("dominique").lireEtat()).toBeNull();
    carnets.fermer();
  });

  it("une séance complète : ses nouveaux champs dans le résumé, la puissance dans le flux", () => {
    const c = new CarnetMontre(":memory:", { now: () => T });
    const f = trace({ secondes: 60 });
    c.ecrireSeance(lireSeance(seance({ teAerobie: 3.1, vo2max: 50, recuperationH: 24, puissanceMoy: 200, puissanceMax: 400, longueurs: 12, solaireIntensite: 30, gainBatterieS: 300, etapes: [{ sport: "velo", debut: 1_796_000_000_000, dureeS: 60 }] }, { ...f, puissance: f.t.map(() => 200) }))!);
    const s = c.lireSeance("s-3999999999-1100000000")!;
    expect(s).toMatchObject({ teAerobie: 3.1, vo2max: 50, recuperationH: 24, puissanceMoy: 200, puissanceMax: 400, longueurs: 12, solaireIntensite: 30, gainBatterieS: 300 });
    expect(s.etapes).toHaveLength(1);
    expect(s.flux.puissance).toHaveLength(61);
    expect(c.lireSeances(Number.MAX_SAFE_INTEGER, 5)[0]).toMatchObject({ teAerobie: 3.1 });
  });
});
