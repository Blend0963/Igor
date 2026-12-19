import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { Carnets } from "./montre-carnet.js";
import type { MontreOptions } from "./app-montre.js";
import { lireMeteoMontre, type MeteoMontre } from "./montre-meteo.js";
import { seance, seanceSalle } from "./montre-test-kit.js";

// Igor Connect, deuxième morceau : la météo de la montre et le retour à la maison sur le mur.
// Tout est inventé : la maison, les positions, les mesures, les villes.
const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"] },
  { name: "tablette", device: true, read: ["light.*"] },
  { name: "autoradio", device: true, vehicle: true, phone: "telecommande", read: ["sensor.*"] },
] });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
const T = 2_000_000_000_000; // l'heure du banc (app-test-kit.ts)
const MAISON = { lat: 45.1 + 5400 / 111_320, lon: 5.7 }; // la fin de la sortie fabriquée (5,4 km au nord)

const PREVISION: MeteoMontre = {
  lieu: "Villebrune", t: T,
  maintenant: { t: T, temp: 8.4, code: 3, ventKmh: 14.4, ventDir: 225, humidite: 81, pluieProba: 3, ressentie: 6.1 },
  heures: [{ t: T + 3_600_000, temp: 9, code: 61, pluieProba: 40 }],
  jours: [{ date: "2033-05-18", min: 2.1, max: 9.5, code: 3, pluieProba: 10 }],
};

interface Banc { b: Bench; lignes: string[]; demandes: Array<[number, number]>; carnets: Carnets; envois: number }
let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

async function banc(opts: { prevision?: "ok" | "panne" | "lente" | "absente" | "illisible"; maison?: typeof MAISON | null | "panne" } = {}): Promise<Banc> {
  const x: Banc = { b: undefined as never, lignes: [], demandes: [], carnets: new Carnets({ fuseau: () => "Europe/Paris" }), envois: 0 };
  const p = opts.prevision ?? "ok";
  const m = opts.maison === undefined ? MAISON : opts.maison;
  const montre: MontreOptions = {
    carnets: x.carnets, fuseau: () => "Europe/Paris",
    ...(p === "absente" ? {} : {
      prevision: async (lat: number, lon: number) => {
        x.demandes.push([lat, lon]);
        if (p === "panne") throw new Error("igor-geo injoignable");
        if (p === "lente") return new Promise<MeteoMontre | null>(() => {});
        if (p === "illisible") return null;
        return PREVISION;
      },
    }),
    maison: async () => {
      if (m === "panne") throw new Error("Home Assistant injoignable");
      return m ?? undefined;
    },
    retour: (points) => { x.envois++; return x.b.messages.retour(points); },
  };
  x.b = await bench(ROLES, { log: (l) => x.lignes.push(l), montre });
  ouvert = x.b;
  return x;
}

describe("la météo de la montre : GET /site/app/montre/meteo", () => {
  it("avec une position : arrondie à 0,01° pour igor-geo, la réponse a exactement la forme du contrat `Meteo` (sans v ni type)", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    const r = await tel("GET", "/montre/meteo?lat=45.12345&lon=5.67891");
    expect(r.status).toBe(200);
    expect(await r.json() as Lu).toEqual(PREVISION);
    expect(x.demandes).toEqual([[45.12, 5.68]]);
    // Aucune position dans le journal.
    expect(x.lignes.join("\n")).not.toMatch(/45[.,]1|5[.,]6/);
  });
  it("sans position : la maison (zone.home) ; sans maison connue : 404 « position inconnue »", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    expect((await tel("GET", "/montre/meteo")).status).toBe(200);
    expect(x.demandes).toEqual([[Math.round(MAISON.lat * 100) / 100, 5.7]]);
    for (const maison of [null, "panne"] as const) {
      const y = await banc({ maison });
      const t2 = await y.b.device("telephone");
      const r = await t2("GET", "/montre/meteo");
      expect(r.status).toBe(404);
      expect(await r.json() as Lu).toEqual({ ok: false, error: "position inconnue" });
      expect(y.demandes).toEqual([]);
      y.b.close();
    }
  });
  it("une question fausse : 400, sans rien demander", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    for (const q of ["lat=45", "lon=5", "lat=91&lon=5", "lat=45&lon=181", "lat=abc&lon=5", "lat=1e3&lon=5", "lat=45&lon=5&lat=46"]) {
      const r = await tel("GET", `/montre/meteo?${q}`);
      expect(r.status, q).toBe(400);
    }
    expect(x.demandes).toEqual([]);
  });
  it("igor-geo en panne, illisible, trop lent (5 s) ou absent : 503 court, jamais une exception", async () => {
    for (const prevision of ["panne", "illisible", "absente"] as const) {
      const x = await banc({ prevision });
      const tel = await x.b.device("telephone");
      const r = await tel("GET", "/montre/meteo?lat=45&lon=5");
      expect(r.status, prevision).toBe(503);
      expect(await r.json() as Lu).toEqual({ ok: false, error: "météo indisponible" });
      x.b.close();
    }
  });
  it("trop lent : 503 au bout de 5 s", async () => {
    const x = await banc({ prevision: "lente" });
    const tel = await x.b.device("telephone");
    const debut = Date.now();
    const r = await tel("GET", "/montre/meteo?lat=45&lon=5");
    expect(r.status).toBe(503);
    expect(Date.now() - debut).toBeGreaterThanOrEqual(4_900);
    expect(Date.now() - debut).toBeLessThan(8_000);
  }, 10_000);
  it("seul un téléphone `phone: \"tout\"` d'un propriétaire : la tablette, l'autoradio, un téléphone sans propriétaire : 403", async () => {
    const x = await banc();
    for (const d of [await x.b.device("tablette"), await x.b.device("autoradio"), await x.b.device("telephone", "Sans", null)]) {
      const r = await d("GET", "/montre/meteo?lat=45&lon=5");
      expect(r.status).toBe(403);
    }
    expect(x.demandes).toEqual([]);
  });
});

describe("lireMeteoMontre : la réponse d'igor-geo réduite au contrat", () => {
  const bon = { ok: true, ...PREVISION, extra: "x" };
  it("garde les champs du contrat, retire `ok` et le reste, borne heures (24) et jours (7)", () => {
    expect(lireMeteoMontre(200, bon)).toEqual(PREVISION);
    const beaucoup = { ...bon, heures: Array.from({ length: 30 }, (_, i) => ({ t: T + i, temp: 1, code: 0 })), jours: Array.from({ length: 9 }, () => PREVISION.jours[0]) };
    const lu = lireMeteoMontre(200, beaucoup)!;
    expect(lu.heures).toHaveLength(24);
    expect(lu.jours).toHaveLength(7);
  });
  it("une heure ou un jour hors de sa forme est retiré ; un « maintenant » faux ou un statut d'erreur : null", () => {
    const lu = lireMeteoMontre(200, { ...bon, heures: [{ t: T, temp: "8", code: 3 }, { t: T, temp: 8, code: 3.5 }, { t: T, temp: 8, code: 3, humidite: 140 }, PREVISION.heures[0]], jours: [{ date: "18/05", min: 1, max: 2, code: 0 }, PREVISION.jours[0]] })!;
    expect(lu.heures).toEqual(PREVISION.heures);
    expect(lu.jours).toEqual(PREVISION.jours);
    expect(lireMeteoMontre(200, { ...bon, maintenant: { t: T, code: 3 } })).toBeNull();
    expect(lireMeteoMontre(502, bon)).toBeNull();
    expect(lireMeteoMontre(200, { ...bon, ok: false })).toBeNull();
    expect(lireMeteoMontre(200, "texte")).toBeNull();
  });
  it("le nom du lieu nettoyé et court ; sans nom lisible : « Ici »", () => {
    expect(lireMeteoMontre(200, { ...bon, lieu: "Ville\u0000‮-Haute" })!.lieu).toBe("Ville-Haute");
    expect(lireMeteoMontre(200, { ...bon, lieu: "x".repeat(200) })!.lieu.length).toBeLessThanOrEqual(40);
    expect(lireMeteoMontre(200, { ...bon, lieu: "" })!.lieu).toBe("Ici");
    expect(lireMeteoMontre(200, { ...bon, lieu: 3 })!.lieu).toBe("Ici");
  });
});

describe("le réglage murRetour", () => {
  it("faux par défaut, lu et écrit par les routes de réglages, refusé s'il n'est pas un booléen", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    expect(await (await tel("GET", "/montre/reglages")).json() as Lu).toMatchObject({ murRetour: false, motMatinVoix: false });
    expect(await (await tel("POST", "/montre/reglages", { murRetour: true })).json() as Lu).toMatchObject({ murRetour: true });
    expect(await (await tel("GET", "/montre/reglages")).json() as Lu).toMatchObject({ murRetour: true });
    for (const v of ["oui", 1, null]) expect((await tel("POST", "/montre/reglages", { murRetour: v })).status).toBe(400);
  });
});

describe("le retour à la maison sur le mur", () => {
  const recente = (over: Record<string, unknown> = {}) => seance({ debut: T - 3_600_000, dureeS: 1800, ...over });
  async function avecReglage(murRetour: boolean, opts: Parameters<typeof banc>[0] = {}) {
    const x = await banc(opts);
    const tel = await x.b.device("telephone");
    const tab = await x.b.device("tablette");
    const car = await x.b.device("autoradio");
    await tel("POST", "/montre/reglages", { murRetour });
    return { x, tel, tab, car };
  }
  const retours = (x: Banc, id: string) => x.b.messages.pending(id).filter((o) => o.data.kind === "retour");

  it("réglage allumé, séance finie il y a 30 min à la maison : la tablette reçoit le tracé seul ; ni le téléphone ni l'autoradio", async () => {
    const { x, tel, tab, car } = await avecReglage(true);
    expect((await tel("POST", "/montre/seance", recente())).status).toBe(200);
    const l = retours(x, tab.id);
    expect(l).toHaveLength(1);
    expect(Object.keys(l[0].data).sort()).toEqual(["at", "id", "kind", "points"]);
    const points = l[0].data.points as Array<[number, number]>;
    expect(points.length).toBeGreaterThan(1);
    expect(points.length).toBeLessThanOrEqual(300);
    expect(JSON.stringify(l[0].data)).not.toMatch(/bpm|pouls|duree|distance|sport|course|calories/);
    expect(retours(x, tel.id)).toEqual([]);
    expect(retours(x, car.id)).toEqual([]);
    // Le journal le dit, sans position.
    const ligne = x.lignes.find((s) => s.includes("retour"));
    expect(ligne).toBeDefined();
    expect(ligne).not.toMatch(/\d+[.,]\d{2}/);
  });
  it("une fois par séance : le même envoi rejoué ne renvoie rien", async () => {
    const { x, tel, tab } = await avecReglage(true);
    await tel("POST", "/montre/seance", recente());
    await tel("POST", "/montre/seance", recente());
    expect(retours(x, tab.id)).toHaveLength(1);
    expect(x.envois).toBe(1);
  });
  it("réglage éteint (par défaut) : rien", async () => {
    const { x, tel, tab } = await avecReglage(false);
    await tel("POST", "/montre/seance", recente());
    expect(retours(x, tab.id)).toEqual([]);
    expect(x.envois).toBe(0);
  });
  it("finie il y a plus de 2 h, loin de la maison, sans positions, ou maison inconnue : rien", async () => {
    const cas: Array<[Record<string, unknown> | "salle", Parameters<typeof banc>[0]]> = [
      [{ debut: T - 3 * 3_600_000 }, {}],
      [{}, { maison: { lat: 45.1, lon: 5.7 } }],
      ["salle", {}],
      [{}, { maison: null }],
      [{}, { maison: "panne" }],
    ];
    for (const [over, opts] of cas) {
      const { x, tel, tab } = await avecReglage(true, opts);
      const corps = over === "salle" ? seanceSalle({ debut: T - 3_600_000 }) : recente(over);
      expect((await tel("POST", "/montre/seance", corps)).status).toBe(200);
      expect(retours(x, tab.id)).toEqual([]);
      x.b.close();
    }
  });
});
