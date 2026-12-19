import express from "express";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { Carnets } from "./montre-carnet.js";
import { createSiteRouter } from "./router.js";
import type { MontreOptions } from "./app-montre.js";
import { jour, nuit, seance, seanceSalle, trace } from "./montre-test-kit.js";

// Tout est inventé : noms, positions, mesures.
const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"] },
  { name: "invite", groups: ["invites"], read: ["light.*"] },
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"] },
  { name: "mur", device: true, admin: true, read: ["*"] },
  { name: "tablette", device: true, read: ["light.*"] },
  { name: "autoradio", device: true, vehicle: true, phone: "telecommande", read: ["sensor.*"] },
] });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
const FIT = Buffer.concat([Buffer.from([14, 0x20, 0, 0, 0, 0, 0, 0]), Buffer.from(".FIT"), Buffer.alloc(40, 7)]);

interface Banc { b: Bench; lignes: string[]; meteo: Array<[number, number, number]>; carnets: Carnets }
let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

async function banc(meteo: "ok" | "panne" | "absente" = "ok", maxOctets?: number): Promise<Banc> {
  const x: Banc = { b: undefined as never, lignes: [], meteo: [], carnets: new Carnets({ fuseau: () => "Europe/Paris", ...(maxOctets ? { maxOctets } : {}) }) };
  const montre: MontreOptions = {
    carnets: x.carnets, fuseau: () => "Europe/Paris",
    ...(meteo === "absente" ? {} : {
      meteo: async (lat: number, lon: number, t: number) => {
        x.meteo.push([lat, lon, t]);
        if (meteo === "panne") throw new Error("igor-geo injoignable");
        return { temp: 11.5, condition: "rainy", vent: 12, pluie: 0.3, source: "open-meteo" };
      },
    }),
  };
  x.b = await bench(ROLES, { log: (l) => x.lignes.push(l), montre });
  ouvert = x.b;
  return x;
}

describe("la montre : les droits", () => {
  it("seul un téléphone `phone: \"tout\"` d'un propriétaire écrit et lit ; le mur, la tablette, l'autoradio : 403", async () => {
    const x = await banc();
    for (const role of ["mur", "tablette", "autoradio"]) {
      const d = await x.b.device(role);
      for (const [m, p, body] of [["POST", "/montre/seance", seance()], ["POST", "/montre/jour", jour("2026-12-06", 1_796_500_000_000)], ["GET", "/montre/seances", undefined], ["GET", "/montre/resume?de=2026-12-01&a=2026-12-07", undefined], ["GET", "/montre/reglages", undefined]] as const) {
        const r = await d(m, p, body);
        expect(r.status, `${role} ${p}`).toBe(403);
        expect(await r.json() as Lu).toEqual({ ok: false, error: "not allowed" });
      }
    }
    // Un téléphone que personne n'a confirmé pour soi (sans propriétaire) : 403 aussi.
    const sansProprio = await x.b.device("telephone", "Sans", null);
    expect((await sansProprio("GET", "/montre/seances")).status).toBe(403);
    expect(x.lignes.filter((l) => l.includes("[montre]") && l.includes("REFUSÉ")).length).toBeGreaterThan(0);
  });
});

describe("la montre : qui lit les détections", () => {
  it("GET /montre/detections : 403 pour le mur, la tablette, l'autoradio et un téléphone sans propriétaire ; chacun ne lit que les siennes", async () => {
    const x = await banc();
    const q = "/montre/detections?de=2026-12-01&a=2026-12-07";
    for (const role of ["mur", "tablette", "autoradio"]) {
      const r = await (await x.b.device(role))("GET", q);
      expect(r.status, role).toBe(403);
      expect(await r.json() as Lu).toEqual({ ok: false, error: "not allowed" });
    }
    expect((await (await x.b.device("telephone", "Sans", null))("GET", q)).status).toBe(403);
    // Le téléphone du propriétaire écrit une détection ; celui d'une autre personne ne la voit pas.
    const debutJour = Date.parse("2026-12-06T06:00:00Z");
    const marche = { debut: debutJour + 3_600_000, dureeS: 1500, type: "marche" };
    const tel = await x.b.device("telephone");
    expect((await tel("POST", "/montre/jour", jour("2026-12-06", debutJour, 30, { detections: [marche] }))).status).toBe(200);
    expect((await (await tel("GET", q)).json() as Lu).detections).toEqual([marche]);
    const autre = await x.b.device("telephone", "Autre", "dominique");
    const lu = await autre("GET", q);
    expect(lu.status).toBe(200);
    expect((await lu.json() as Lu).detections).toEqual([]);
  });
});

describe("la montre : les séances", () => {
  it("écrit puis relit sa séance ; un deuxième envoi rend 200 `deja: true`", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    const r1 = await tel("POST", "/montre/seance", seance());
    expect(r1.status).toBe(200);
    expect(await r1.json() as Lu).toEqual({ ok: true });
    const r2 = await tel("POST", "/montre/seance", seance());
    expect(r2.status).toBe(200);
    expect(await r2.json() as Lu).toEqual({ ok: true, deja: true });
    const lu = await (await tel("GET", "/montre/seance/s-3999999999-1100000000")).json() as Lu;
    expect(lu).toMatchObject({ id: "s-3999999999-1100000000", sport: "course", gps: true, calories: 420, meteo: { temp: 11.5, condition: "rainy" } });
    expect(lu.flux.t).toHaveLength(1801);
    expect(lu.tours).toHaveLength(2);
    expect(Array.isArray(lu.portions)).toBe(true);
    const liste = await (await tel("GET", "/montre/seances?n=10")).json() as Lu;
    expect(liste.seances.map((s: { id: string }) => s.id)).toEqual(["s-3999999999-1100000000"]);
    expect(liste.seances[0].flux).toBeUndefined();
    expect(liste.suite).toBeNull();
    expect(liste.records[0]).toMatchObject({ sport: "course" });
    // La météo : demandée une fois, au milieu de la séance, position arrondie au centième.
    expect(x.meteo).toHaveLength(1);
    expect(x.meteo[0][2]).toBe(1_796_000_000_000 + 900_000);
    // Le journal ne dit que « séance reçue » : ni chiffre, ni position.
    const montre = x.lignes.filter((l) => l.includes("[montre]"));
    expect(montre.some((l) => l.includes("séance reçue"))).toBe(true);
    expect(montre.join("\n")).not.toMatch(/45\.|420|rainy|course/);
  });

  it("un appareil d'un autre propriétaire ne lit pas la séance (404, jamais celle de l'autre)", async () => {
    const x = await banc();
    const a = await x.b.device("telephone", "A", "camille");
    const b = await x.b.device("telephone", "B", "dominique");
    await a("POST", "/montre/seance", seance());
    const r = await b("GET", "/montre/seance/s-3999999999-1100000000");
    expect(r.status).toBe(404);
    expect(await r.json() as Lu).toEqual({ ok: false, error: "introuvable" });
    expect((await (await b("GET", "/montre/seances")).json() as Lu).seances).toEqual([]);
    expect((await b("DELETE", "/montre/seance/s-3999999999-1100000000")).status).toBe(404);
    expect((await a("GET", "/montre/seance/s-3999999999-1100000000")).status).toBe(200);
  });

  it("séance sans positions : pas d'appel à igor-geo ; igor-geo en panne : séance écrite quand même", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    expect((await tel("POST", "/montre/seance", seanceSalle())).status).toBe(200);
    expect(x.meteo).toEqual([]);
    const lu = await (await tel("GET", "/montre/seance/s-3999999999-1100100000")).json() as Lu;
    expect(lu).toMatchObject({ gps: false, meteo: null, apercu: [] });
    expect(lu.flux.bpm).toHaveLength(1201);

    const y = await banc("panne");
    const tel2 = await y.b.device("telephone");
    const r = await tel2("POST", "/montre/seance", seance());
    expect(r.status).toBe(200);
    expect(y.meteo).toHaveLength(1);
    expect(await (await tel2("GET", "/montre/seance/s-3999999999-1100000000")).json() as Lu).toMatchObject({ meteo: null });
  });

  it("corps de 5 Mo → 413 ; corps faux → 400 « requête refusée » ; version plus récente → 400", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    const gros = await tel("POST", "/montre/seance", { ...seance(), bourrage: "x".repeat(5 * 1024 * 1024) });
    expect(gros.status).toBe(413);
    for (const corps of [{ ...seance(), v: 2 }, { ...seance(), type: "jour" }, { ...seance(), id: "S-MAJUSCULES" }, { ...seance(), debut: undefined }, { ...seance(), dureeS: -5 }, { ...seance(), dureeS: 8 * 86_400 }, { ...seance(), debut: "hier" }]) {
      const r = await tel("POST", "/montre/seance", corps);
      expect(r.status).toBe(400);
      expect(await r.json() as Lu).toEqual({ ok: false, error: "requête refusée" });
    }
    // Un sport inconnu devient « autre ».
    await tel("POST", "/montre/seance", seance({ sport: "parapente" }));
    expect((await (await tel("GET", "/montre/seance/s-3999999999-1100000000")).json() as Lu).sport).toBe("autre");
  });

  it("le FIT : PUT puis GET, idempotent ; ce qui n'est pas un FIT : 400 ; effacer la séance efface son FIT", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    await tel("POST", "/montre/seance", seance());
    const p1 = await tel("PUT", "/montre/fit/f-3999999999-1100000000", FIT, "application/octet-stream");
    expect(await p1.json() as Lu).toEqual({ ok: true });
    expect(await (await tel("PUT", "/montre/fit/f-3999999999-1100000000", FIT, "application/octet-stream")).json() as Lu).toEqual({ ok: true, deja: true });
    expect((await tel("PUT", "/montre/fit/f-autre", Buffer.from("pas un fit, pas du tout"), "application/octet-stream")).status).toBe(400);
    const g = await tel("GET", "/montre/fit/f-3999999999-1100000000");
    expect(g.status).toBe(200);
    expect(Buffer.from(await g.arrayBuffer()).equals(FIT)).toBe(true);
    expect(await (await tel("DELETE", "/montre/seance/s-3999999999-1100000000")).json() as Lu).toEqual({ ok: true });
    expect((await tel("GET", "/montre/fit/f-3999999999-1100000000")).status).toBe(404);
  });
});

describe("la montre : jours, nuits, résumé, réglages, tout effacer", () => {
  it("un jour et une nuit, relus dans le résumé avec la charge, les objectifs et la semaine", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    const j = jour("2026-12-06", Date.parse("2026-12-06T08:00:00Z"), 60);
    expect(await (await tel("POST", "/montre/jour", j)).json() as Lu).toEqual({ ok: true });
    expect(await (await tel("POST", "/montre/jour", j)).json() as Lu).toEqual({ ok: true, deja: true });
    const n = nuit("n-1", Date.parse("2026-12-05T22:00:00Z"));
    expect(await (await tel("POST", "/montre/nuit", n)).json() as Lu).toEqual({ ok: true });
    expect(await (await tel("POST", "/montre/nuit", n)).json() as Lu).toEqual({ ok: true, deja: true });
    await tel("POST", "/montre/seance", seance({ debut: Date.parse("2026-12-06T10:00:00Z") }));
    await tel("POST", "/montre/reglages", { objectifPas: 10000 });
    const r = await (await tel("GET", "/montre/resume?de=2026-11-30&a=2026-12-06")).json() as Lu;
    expect(r.de).toBe("2026-11-30");
    expect(r.jours).toHaveLength(1);
    expect(r.jours[0]).toMatchObject({ date: "2026-12-06", repos: 52 });
    expect(r.jours[0].points).toHaveLength(12);
    expect(r.nuits[0]).toMatchObject({ id: "n-1", dureeMin: 450 });
    expect(r.charge.j7).toBeGreaterThan(0);
    expect(r.objectifs.pas).toMatchObject({ objectif: 10000, date: "2026-12-06" });
    expect(r.semaine).toHaveLength(7);
    for (const q of ["de=2026-12-07&a=2026-12-01", "de=2026-01-01&a=2026-12-01", "de=hier&a=2026-12-01", "a=2026-12-01"]) {
      expect((await tel("GET", `/montre/resume?${q}`)).status).toBe(400);
    }
    expect(x.lignes.some((l) => l.includes("jour reçu"))).toBe(true);
    expect(x.lignes.some((l) => l.includes("nuit reçue"))).toBe(true);
  });

  it("les réglages : les défauts, un changement borné, null retire", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    expect(await (await tel("GET", "/montre/reglages")).json() as Lu).toEqual({ seuilHaut: 110, seuilBas: 40, minutes: 10, murRetour: false, motMatinVoix: false });
    expect(await (await tel("POST", "/montre/reglages", { zonesMax: 186, objectifKmSemaine: 30 })).json() as Lu).toEqual({ seuilHaut: 110, seuilBas: 40, minutes: 10, murRetour: false, motMatinVoix: false, zonesMax: 186, objectifKmSemaine: 30 });
    expect((await tel("POST", "/montre/reglages", { seuilHaut: 900 })).status).toBe(400);
    expect((await tel("POST", "/montre/reglages", { inconnu: 1 })).status).toBe(400);
    expect(await (await tel("POST", "/montre/reglages", { zonesMax: null })).json() as Lu).toEqual({ seuilHaut: 110, seuilBas: 40, minutes: 10, murRetour: false, motMatinVoix: false, objectifKmSemaine: 30 });
  });

  it("tout effacer : seulement avec `confirmer: true`, et seulement le carnet de cette personne", async () => {
    const x = await banc();
    const a = await x.b.device("telephone", "A", "camille");
    const b = await x.b.device("telephone", "B", "dominique");
    await a("POST", "/montre/seance", seance());
    await b("POST", "/montre/seance", seance());
    expect((await a("POST", "/montre/effacer-tout", {})).status).toBe(400);
    expect(await (await a("POST", "/montre/effacer-tout", { confirmer: true })).json() as Lu).toEqual({ ok: true });
    expect((await (await a("GET", "/montre/seances")).json() as Lu).seances).toEqual([]);
    expect((await (await b("GET", "/montre/seances")).json() as Lu).seances).toHaveLength(1);
  });

  it("sans dossier de données : 503 « non réglé »", async () => {
    const b = await bench(ROLES, { log: () => {} });
    ouvert = b;
    const tel = await b.device("telephone");
    const r = await tel("GET", "/montre/seances");
    expect(r.status).toBe(503);
    expect(await r.json() as Lu).toEqual({ ok: false, error: "non réglé" });
  });
});

describe("la montre : les bornes du carnet", () => {
  it("un jour dont un point sort de [minuit local la veille, minuit local le surlendemain] : accepté, ce point oublié", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    const debut = Date.parse("2026-12-04T23:00:00Z"); // minuit à Paris, le 5
    const fin = Date.parse("2026-12-07T23:00:00Z"); // minuit à Paris, le 8
    const avec = (t: number) => ({ ...jour("2026-12-06", Date.parse("2026-12-06T08:00:00Z"), 10), points: [...jour("2026-12-06", Date.parse("2026-12-06T08:00:00Z"), 10).points, { t, bpm: 60 }] });
    for (const t of [debut - 1, fin + 1, 0]) {
      const r = await tel("POST", "/montre/jour", avec(t));
      expect(r.status, String(t)).toBe(200);
      const [j] = x.carnets.pour("proprietaire").lireResume("2026-12-06", "2026-12-06").jours;
      // Les points sont gardés par créneaux de 5 min : seuls ceux de 08:00 à 08:10 restent.
      expect(j.points.every((p: { t: number }) => p.t >= Date.parse("2026-12-06T08:00:00Z") && p.t < Date.parse("2026-12-06T08:10:00Z")), String(t)).toBe(true);
    }
    // Une date fausse reste un refus.
    expect((await tel("POST", "/montre/jour", { ...avec(debut), date: "2026-13-01" })).status).toBe(400);
    expect((await tel("POST", "/montre/jour", avec(debut))).status).toBe(200);
    expect((await tel("POST", "/montre/jour", avec(fin))).status).toBe(200);
  });

  it("le FIT avant sa séance (l'ordre d'Igor Connect) est accepté, puis rattaché à sa séance", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    expect(await (await tel("PUT", "/montre/fit/f-3999999999-1100000000", FIT, "application/octet-stream")).json() as Lu).toEqual({ ok: true });
    expect((await tel("POST", "/montre/seance", seance())).status).toBe(200);
    expect((await tel("GET", "/montre/fit/f-3999999999-1100000000")).status).toBe(200);
  });

  it("carnet plein : toute écriture rend 507 « carnet plein » ; lire et effacer restent possibles", async () => {
    const x = await banc("absente", 200_000);
    const tel = await x.b.device("telephone");
    let n = 0, r: Response | undefined;
    do { r = await tel("POST", "/montre/seance", seance({ id: `s-1-${n++}`, fitId: null })); } while (r.status === 200 && n < 100);
    expect(r.status).toBe(507);
    expect(await r.json() as Lu).toEqual({ ok: false, error: "carnet plein" });
    for (const [m, p, body] of [["POST", "/montre/jour", jour("2026-12-06", Date.parse("2026-12-06T08:00:00Z"), 10)], ["POST", "/montre/nuit", nuit("n-1", Date.parse("2026-12-05T22:00:00Z"))], ["POST", "/montre/reglages", { objectifPas: 9000 }]] as const) {
      const w = await tel(m, p, body);
      expect(w.status, p).toBe(507);
      expect(await w.json() as Lu).toEqual({ ok: false, error: "carnet plein" });
    }
    expect((await tel("PUT", "/montre/fit/f-1", FIT, "application/octet-stream")).status).toBe(507);
    expect((await tel("GET", "/montre/seances")).status).toBe(200);
    expect(await (await tel("POST", "/montre/effacer-tout", { confirmer: true })).json() as Lu).toEqual({ ok: true });
    expect((await tel("POST", "/montre/seance", seance())).status).toBe(200);
  });
});

describe("la montre dans le navigateur (/site/api/montre)", () => {
  async function site(carnets: Carnets) {
    const app = express();
    app.use("/site/api", createSiteRouter({ roles: ROLES, trustedProxies: ["127.0.0.1"], ha: { states: async () => [], call: async () => ({}) } as never, montre: { carnets, fuseau: () => "Europe/Paris" }, log: () => {} }));
    const s = app.listen(0, "127.0.0.1");
    await new Promise((r) => s.once("listening", r));
    const base = `http://127.0.0.1:${(s.address() as AddressInfo).port}/site/api`;
    return { s, get: (user: string, path: string, groups = "admins") => fetch(base + path, { headers: { "remote-user": user, "remote-groups": groups } }),
      send: (user: string, method: string, path: string, body: unknown, siteHeader = true) => fetch(base + path, { method, headers: { "remote-user": user, "remote-groups": "admins", "content-type": "application/json", ...(siteHeader ? { "x-igor-site": "1" } : {}) }, body: JSON.stringify(body) }) };
  }

  it("la personne connectée lit SON carnet (le même que son téléphone), jamais celui d'un autre", async () => {
    const carnets = new Carnets({ fuseau: () => "Europe/Paris" });
    const { lireSeance, lireJour } = await import("./montre-contrat.js");
    carnets.pour("camille").ecrireSeance(lireSeance(seance())!);
    const w = await site(carnets);
    try {
      const mine = await w.get("camille", "/montre/seances");
      expect(mine.status).toBe(200);
      expect((await mine.json() as Lu).seances).toHaveLength(1);
      expect((await w.get("camille", "/montre/seance/s-3999999999-1100000000")).status).toBe(200);
      expect((await w.get("dominique", "/montre/seance/s-3999999999-1100000000")).status).toBe(404);
      expect((await (await w.get("dominique", "/montre/seances", "invites")).json() as Lu).seances).toEqual([]);
      // Aucun envoi de données de la montre par le navigateur : seulement le téléphone.
      expect((await w.send("camille", "POST", "/montre/seance", { v: 1, type: "seance" })).status).toBe(404);
      // Une écriture du navigateur exige X-Igor-Site.
      expect((await w.send("camille", "POST", "/montre/reglages", { objectifPas: 9000 }, false)).status).toBe(400);
      expect((await w.send("camille", "POST", "/montre/reglages", { objectifPas: 9000 })).status).toBe(200);
      expect((await w.get("inconnu-sans-role", "/montre/seances", "personne")).status).toBe(403);
      // Les détections : seulement celles de la personne connectée.
      const debutJour = Date.parse("2026-12-06T06:00:00Z");
      const marche = { debut: debutJour + 3_600_000, dureeS: 1500, type: "marche" };
      carnets.pour("camille").ecrireJour(lireJour(jour("2026-12-06", debutJour, 30, { detections: [marche] }))!);
      const q = "/montre/detections?de=2026-12-01&a=2026-12-07";
      expect((await (await w.get("camille", q)).json() as Lu).detections).toEqual([marche]);
      const autre = await w.get("dominique", q, "invites");
      expect(autre.status).toBe(200);
      expect((await autre.json() as Lu).detections).toEqual([]);
      expect((await w.get("inconnu-sans-role", q, "personne")).status).toBe(403);
    } finally {
      w.s.close();
    }
  });
});

describe("la montre et Igor : /igor/ask dit au tour s'il peut lire le carnet", () => {
  it("vrai pour le téléphone `phone: \"tout\"` de son propriétaire ; faux pour le mur et l'autoradio", async () => {
    const vus: Array<[string, boolean | undefined]> = [];
    const roles = parseRoles({ roles: [
      { name: "telephone", device: true, admin: true, phone: "tout", talk: true, read: ["*"] },
      { name: "mur", device: true, admin: true, talk: true, read: ["*"] },
      { name: "autoradio", device: true, vehicle: true, phone: "telecommande", talk: true, read: ["sensor.*"] },
    ] });
    const b = await bench(roles, { log: () => {}, askFromDevice: async (_owner, deviceId, _reach, _text, _images, _spoken, sante) => { vus.push([deviceId, sante]); return { answer: "ok" }; } });
    ouvert = b;
    const tel = await b.device("telephone"), mur = await b.device("mur"), auto = await b.device("autoradio");
    for (const d of [tel, mur, auto]) expect((await d("POST", "/igor/ask", { text: "J'ai bien dormi ?" })).status).toBe(200);
    expect(vus).toEqual([[tel.id, true], [mur.id, false], [auto.id, false]]);
  });
});

describe("la montre : un point ou un tour faux ne fait plus refuser l'ensemble (séances importées de Gadgetbridge)", () => {
  it("une vraie séance avec un point à t = -2 et un tour de trop : acceptée, le point et le tour oubliés", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    const f = trace({ secondes: 600 });
    const flux = {
      t: [-2, ...f.t], lat: [45, ...f.lat], lon: [5, ...f.lon], alt: [300, ...f.alt], bpm: [120, ...f.bpm],
      cadence: [170, ...f.cadence.map((c, i) => (i === 5 ? 999 : c))],
      vitesse: [3, ...f.vitesse], temp: [],
      puissance: [200, ...f.t.map((_, i) => (i === 7 ? 4_000 : 250))],
    };
    const tours = Array.from({ length: 1_002 }, (_, i) => ({ debut: 1_796_000_000_000 + i * 1000, dureeS: 1, distanceM: 3 }));
    tours[3] = { debut: -1, dureeS: 1, distanceM: 3 } as never;
    const r = await tel("POST", "/montre/seance", seance({ dureeS: 600, tours }, flux));
    expect(r.status).toBe(200);
    const lu = await (await tel("GET", "/montre/seance/s-3999999999-1100000000")).json() as Lu;
    expect(lu.flux.t).toHaveLength(601);
    expect(lu.flux.t[0]).toBe(0);
    expect(lu.flux.lat[0]).toBe(f.lat[0]);
    expect(lu.flux.cadence[5]).toBeNull();
    expect(lu.flux.puissance[7]).toBeNull();
    expect(lu.flux.puissance[8]).toBe(250);
    expect(lu.tours).toHaveLength(1_000);
    expect(lu.tours.some((t: { debut: number }) => t.debut === -1)).toBe(false);
  });

  it("des valeurs hors bornes deviennent null ; une colonne de la mauvaise longueur est oubliée ; un point de jour faux est oublié", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    const f = trace({ secondes: 60 });
    const r = await tel("POST", "/montre/seance", seance({ dureeS: 60, distanceM: -3, calories: 1e9, cadenceMoy: 999, tours: "pas une liste" }, { ...f, bpm: [100], t: [...f.t, "x"] }));
    expect(r.status).toBe(200);
    const lu = await (await tel("GET", "/montre/seance/s-3999999999-1100000000")).json() as Lu;
    expect(lu).toMatchObject({ distanceM: null, calories: null, cadenceMoy: null, tours: [] });
    expect(lu.flux.t).toHaveLength(61);
    expect(lu.flux.bpm).toEqual([]);
    const base = jour("2026-12-06", Date.parse("2026-12-06T08:00:00Z"), 5);
    const j = await tel("POST", "/montre/jour", { ...base, points: [...base.points, { t: -2, bpm: 60 }, "faux", { t: Date.parse("2026-12-06T09:00:00Z"), stress: 500, pas: -1 }], calories: -4 });
    expect(j.status).toBe(200);
    const { lireJour } = await import("./montre-contrat.js");
    const lj = lireJour({ ...base, points: [...base.points, { t: -2, bpm: 60 }, "faux", { t: Date.parse("2026-12-06T09:00:00Z"), stress: 500, pas: -1 }], calories: -4 })!;
    expect(lj.points).toHaveLength(6);
    expect(lj.points.at(-1)).toMatchObject({ stress: null, pas: null });
    expect(lj.calories).toBeNull();
  });
});
