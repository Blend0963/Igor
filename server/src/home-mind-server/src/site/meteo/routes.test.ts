/**
 * Les routes de la météo sur les deux portes (contrat § 4.2) : droits, quota, Maison / Ici / lieu
 * enregistré, `procheMaison`, vigilance de Home Assistant en secours, lieux, recherche. igor-geo et
 * Home Assistant sont simulés ; tout est inventé.
 */
import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { banc, type Banc } from "../coeur-test-kit.js";
import { mountMeteo } from "./routes.js";
import { LieuxMeteo } from "./lieux.js";
import { ServiceMeteo } from "./service.js";
import { reponseComplete } from "./banc-meteo.js";

const TEL = "aaaaaaaaaaaaaaaaaaaaaaaa", TEL_LEA = "bbbbbbbbbbbbbbbbbbbbbbbb", AUTORADIO = "cccccccccccccccccccccccc", TABLETTE = "dddddddddddddddddddddddd", SANS_PROPRIO = "eeeeeeeeeeeeeeeeeeeeeeee";
const MAISON = { lat: 45.0, lon: 5.0 };
type Json = Record<string, any>;
const j = async (r: globalThis.Response | Promise<globalThis.Response>): Promise<Json> => (await (await r).json()) as Json;

interface Faux { appels: string[]; reponse: (chemin: string) => Promise<{ status: number; body: unknown }>; etats: Array<Record<string, unknown>> }

function faux(): Faux {
  return {
    appels: [],
    reponse: async (chemin) => (chemin.startsWith("/geo/weather/lieux")
      ? { status: 200, body: { ok: true, lieux: [{ nom: "Annecy", detail: "Auvergne-Rhône-Alpes, France", lat: 45.899, lon: 6.129 }] } }
      : { status: 200, body: reponseComplete() }),
    etats: [{ entity_id: "zone.home", state: "0", attributes: { latitude: MAISON.lat, longitude: MAISON.lon } }],
  };
}

describe("la météo sur les deux portes", () => {
  let b: Banc | undefined, dossier = "";
  const lignes: string[] = [];
  afterEach(() => { b?.close(); b = undefined; if (dossier) rmSync(dossier, { recursive: true, force: true }); lignes.length = 0; });

  async function monter(f: Faux, o: { delai?: number; parMinute?: number; geo?: boolean } = {}) {
    dossier = mkdtempSync(path.join(tmpdir(), "meteo-routes-"));
    const lieux = new LieuxMeteo({ fichier: path.join(dossier, "meteo-lieux.json") });
    const service = new ServiceMeteo({
      geo: o.geo === false ? undefined : { enabled: true, internal: async (_m: "GET" | "POST", chemin: string) => { f.appels.push(chemin); return f.reponse(chemin); } },
      etats: async () => f.etats as never,
    });
    b = await banc((router, porte) => mountMeteo(router, {
      service: () => service, lieux, proprietaire: () => "camille", log: (l) => lignes.push(l), delai: o.delai, parMinute: o.parMinute,
    }, porte));
    return { lieux, service };
  }

  it("Maison : `{v: 1, lieu: {id, nom}, …Meteo sans lieu}`, au centième chez igor-geo, sans coordonnée rendue", async () => {
    const f = faux();
    f.etats[0].attributes = { latitude: 45.123456, longitude: 5.987654 };
    await monter(f);
    const r = await b!.app("GET", "/meteo?lieu=maison", TEL);
    expect(r.status).toBe(200);
    const m = await j(r);
    expect(m.v).toBe(1);
    expect(m.lieu).toEqual({ id: "maison", nom: "Maison" });
    expect(Object.keys(m).sort()).toEqual(["air", "departement", "heures", "jours", "lieu", "maintenant", "pluie15", "pollens", "sources", "t", "v", "vigilance"]);
    expect(f.appels).toEqual(["/geo/weather/complete?lat=45.12&lon=5.99"]);
    expect(JSON.stringify(m)).not.toMatch(/45\.12|5\.98|5\.99/);
    expect(lignes.join("\n")).not.toMatch(/45|5\.9/);
  });

  it("Maison sans vigilance d'igor-geo : celle du capteur d'alerte de Home Assistant, `source: \"ha\"`", async () => {
    const f = faux();
    f.etats.push({ entity_id: "sensor.dep_weather_alert", state: "Jaune", attributes: { "Orages": "Jaune", "Vent violent": "Vert" } });
    await monter(f);
    const m = await j(b!.app("GET", "/meteo?lieu=maison", TEL));
    expect(m.vigilance).toEqual({ couleur: "jaune", risques: [{ nom: "Orages", couleur: "jaune" }], fin: null, source: "ha" });
    // La vigilance d'igor-geo, quand elle est là, passe avant.
    f.reponse = async () => ({ status: 200, body: reponseComplete({ vigilance: { couleur: "orange", risques: [], fin: null, source: "meteofrance" } }) });
    const m2 = await j(b!.app("GET", "/meteo?lieu=maison", TEL));
    expect(m2.vigilance.source).toBe("meteofrance");
  });

  it("Ici : le nom d'igor-geo ; `procheMaison` comparé carreau contre carreau (centièmes), vrai à 1 km au plus", async () => {
    const f = faux();
    f.etats[0].attributes = { latitude: 45.0049, longitude: 4.9951 }; // carreau (45.00, 5.00)
    f.reponse = async () => ({ status: 200, body: reponseComplete({ lieu: "Le Bourg" }) });
    await monter(f);
    const pres = await j(b!.app("GET", "/meteo?lieu=ici&lat=45.0018&lon=5.0", TEL));
    expect(pres.lieu).toEqual({ id: "ici", nom: "Le Bourg" });
    expect(pres.procheMaison).toBe(true);
    // Deux positions précises du même carreau donnent la même réponse : pas d'oracle de distance.
    for (const [lat, lon] of [["44.9951", "5.0049"], ["45.0049", "4.9951"], ["45.0001", "5.0001"]]) {
      expect((await j(b!.app("GET", `/meteo?lieu=ici&lat=${lat}&lon=${lon}`, TEL))).procheMaison).toBe(true);
    }
    // Le carreau voisin vers l'est (≈ 0,8 km à cette latitude) : encore proche ; deux carreaux plus loin : non.
    expect((await j(b!.app("GET", "/meteo?lieu=ici&lat=45.0&lon=5.0099", TEL))).procheMaison).toBe(true);
    for (const [lat, lon] of [["45.0099", "5.0"], ["45.0", "5.0251"], ["45.0351", "5.0"]]) {
      expect((await j(b!.app("GET", `/meteo?lieu=ici&lat=${lat}&lon=${lon}`, TEL))).procheMaison).toBe(false);
    }
    expect(f.appels.at(-1)).toBe("/geo/weather/complete?lat=45.04&lon=5");
    f.etats = [];
    const sans = await j(b!.app("GET", "/meteo?lieu=ici&lat=45.0018&lon=5.0", TEL));
    expect(sans.procheMaison).toBe(false);
    // Absent pour les autres lieux.
    f.etats = faux().etats;
    expect((await j(b!.app("GET", "/meteo?lieu=maison", TEL))).procheMaison).toBeUndefined();
  });

  it("Ici exige lat et lon bien formés (400) ; Maison inconnue → 404 ; requête inconnue → 400", async () => {
    const f = faux();
    f.etats = [];
    await monter(f);
    for (const q of ["lieu=ici", "lieu=ici&lat=45", "lieu=ici&lat=91&lon=5", "lieu=ici&lat=4e1&lon=5", "lieu=ailleurs", "", "lieu=maison&lieu=ici", "lieu=maison&x=1"]) {
      const r = await b!.app("GET", `/meteo?${q}`, TEL);
      expect([q, r.status]).toEqual([q, 400]);
      expect(await r.json()).toEqual({ ok: false, error: "requête refusée" });
    }
    const r = await b!.app("GET", "/meteo?lieu=maison", TEL);
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ ok: false, error: "position inconnue" });
  });

  it("igor-geo en panne, lent, illisible ou absent → 503 `météo indisponible`", async () => {
    const f = faux();
    await monter(f, { delai: 50 });
    f.reponse = async () => ({ status: 502, body: { ok: false } });
    expect((await b!.app("GET", "/meteo?lieu=maison", TEL)).status).toBe(503);
    f.reponse = async () => { throw new Error("injoignable"); };
    expect((await b!.app("GET", "/meteo?lieu=maison", TEL)).status).toBe(503);
    f.reponse = () => new Promise(() => {});
    const r = await b!.app("GET", "/meteo?lieu=ici&lat=1&lon=2", TEL);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ ok: false, error: "météo indisponible" });
  });

  it("sans igor-geo réglé → 503", async () => {
    await monter(faux(), { geo: false });
    expect((await b!.app("GET", "/meteo?lieu=maison", TEL)).status).toBe(503);
  });

  it("les lieux enregistrés : ajout, liste sans coordonnées, météo du lieu, 404 pour celui d'un autre, retrait", async () => {
    const f = faux();
    await monter(f);
    const ajout = await b!.app("POST", "/meteo/lieux", TEL, { nom: " Chalet‮ ", lat: 45.92345, lon: 6.86789 });
    expect(ajout.status).toBe(200);
    const { id } = await j(ajout);
    expect(await j(b!.app("GET", "/meteo/lieux", TEL))).toEqual({ lieux: [{ id, nom: "Chalet" }] });
    // La même personne au navigateur voit les mêmes.
    expect(await j(b!.site("GET", "/meteo/lieux", "camille", "admins"))).toEqual({ lieux: [{ id, nom: "Chalet" }] });
    const m = await j(b!.app("GET", `/meteo?lieu=${id}`, TEL));
    expect(m.lieu).toEqual({ id, nom: "Chalet" });
    expect(f.appels.at(-1)).toBe("/geo/weather/complete?lat=45.92&lon=6.87");
    expect((await b!.app("GET", `/meteo?lieu=${id}`, TEL_LEA)).status).toBe(404);
    expect((await b!.app("DELETE", `/meteo/lieux/${id}`, TEL_LEA)).status).toBe(404);
    expect((await b!.app("DELETE", `/meteo/lieux/${id}`, TEL)).status).toBe(200);
    expect((await b!.app("GET", `/meteo?lieu=${id}`, TEL)).status).toBe(404);
    expect(lignes.join("\n")).not.toContain("Chalet");
  });

  it("le corps d'un lieu est lu strictement ; 409 au-delà de 12", async () => {
    await monter(faux());
    for (const corps of [{ nom: "A", lat: 45 }, { nom: "A", lat: 95, lon: 5 }, { nom: "", lat: 1, lon: 1 }, { nom: "A", lat: 1, lon: 1, autre: 1 }, { nom: "x".repeat(400), lat: 1, lon: 1 }, "pas du json", { nom: 3, lat: 1, lon: 1 }]) {
      expect([corps, (await b!.app("POST", "/meteo/lieux", TEL, corps)).status]).toEqual([corps, 400]);
    }
    for (let i = 0; i < 12; i++) expect((await b!.app("POST", "/meteo/lieux", TEL, { nom: `L${i}`, lat: 1, lon: 1 })).status).toBe(200);
    const r = await b!.app("POST", "/meteo/lieux", TEL, { nom: "Treize", lat: 1, lon: 1 });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ ok: false, error: "trop de lieux" });
    expect((await b!.app("DELETE", "/meteo/lieux/pas-un-uuid", TEL)).status).toBe(404);
  });

  it("la recherche relaie igor-geo, `q` de 2 à 80 caractères, sans le journaliser", async () => {
    const f = faux();
    await monter(f);
    const r = await b!.app("GET", "/meteo/chercher?q=Anne%20cy", TEL);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, lieux: [{ nom: "Annecy", detail: "Auvergne-Rhône-Alpes, France", lat: 45.9, lon: 6.13 }] });
    expect(f.appels).toEqual(["/geo/weather/lieux?q=Anne%20cy"]);
    for (const q of ["a", "x".repeat(81), ""]) expect((await b!.app("GET", `/meteo/chercher?q=${q}`, TEL)).status).toBe(400);
    expect((await b!.app("GET", "/meteo/chercher", TEL)).status).toBe(400);
    f.reponse = async () => ({ status: 500, body: {} });
    expect((await b!.app("GET", "/meteo/chercher?q=Paris", TEL)).status).toBe(503);
    expect(lignes.join("\n")).not.toMatch(/Anne|Paris/);
  });

  it("droits : appareil avec propriétaire et rôle talk ou admin ; navigateur : rôle talk ou le propriétaire ; jamais un rôle d'appareil au navigateur", async () => {
    await monter(faux());
    for (const d of [AUTORADIO, TABLETTE, SANS_PROPRIO]) {
      const r = await b!.app("GET", "/meteo/lieux", d);
      expect([d, r.status]).toEqual([d, 403]);
    }
    expect((await b!.site("GET", "/meteo/lieux", "zoe", "invites")).status).toBe(403);
    expect((await b!.site("GET", "/meteo/lieux", "camille", "invites")).status).toBe(200); // le propriétaire d'Igor
    expect((await b!.site("GET", "/meteo/lieux", "lea", "famille")).status).toBe(200);
    // X-Igor-Site sur les gestes du navigateur.
    expect((await b!.site("POST", "/meteo/lieux", "lea", "famille", { nom: "A", lat: 1, lon: 1 }, false)).status).toBe(400);
    expect((await b!.site("POST", "/meteo/lieux", "lea", "famille", { nom: "A", lat: 1, lon: 1 })).status).toBe(200);
  });

  it("GET /meteo : 20 demandes par minute par appareil ou personne (429 `too soon`), les autres routes à part", async () => {
    await monter(faux());
    for (let i = 0; i < 20; i++) expect((await b!.app("GET", "/meteo?lieu=maison", TEL)).status).toBe(200);
    const r = await b!.app("GET", "/meteo?lieu=maison", TEL);
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ ok: false, error: "too soon" });
    expect((await b!.app("GET", "/meteo/lieux", TEL)).status).toBe(200);
    expect((await b!.app("GET", "/meteo?lieu=maison", TEL_LEA)).status).toBe(200);
  });

  it("les autres routes : 60 demandes par minute par appareil ou personne (429 `too soon`)", async () => {
    await monter(faux(), { parMinute: 3 });
    for (let i = 0; i < 3; i++) expect((await b!.app("GET", "/meteo/lieux", TEL)).status).toBe(200);
    const r = await b!.app("GET", "/meteo/lieux", TEL);
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ ok: false, error: "too soon" });
    expect((await b!.app("GET", "/meteo/lieux", TEL_LEA)).status).toBe(200);
  });
});
