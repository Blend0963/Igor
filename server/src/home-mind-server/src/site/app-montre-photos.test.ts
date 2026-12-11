import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { Carnets } from "./montre-carnet.js";
import { siteMontreRoutes, type MontreOptions } from "./app-montre.js";
import { jpegSansMeta, PHOTO_MAX_OCTETS, PHOTOS_PAR_SEANCE } from "./montre-photos.js";
import { lirePassages, PASSAGES_PAR_MINUTE, PASSAGES_POINTS, PASSAGES_SEANCES } from "./montre-passages.js";
import { seance, seanceSalle, trace } from "./montre-test-kit.js";

// La carte Sport (croquis 95, conception « finir la montre » §3) : les photos d'une sortie et « Tous mes
// passages ». Tout est inventé : aucune photo, aucune position de personne.
const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"] },
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"] },
  { name: "mur", device: true, admin: true, read: ["*"] },
  { name: "tablette", device: true, read: ["light.*"] },
  { name: "autoradio", device: true, vehicle: true, phone: "telecommande", read: ["sensor.*"] },
] });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
const JPEG = "image/jpeg";
const SID = "s-3999999999-1100000000";

/** Un segment JPEG : marqueur, longueur sur 2 octets (elle-même comprise), contenu. */
function seg(marqueur: number, contenu: Buffer): Buffer {
  const l = Buffer.alloc(2);
  l.writeUInt16BE(contenu.length + 2);
  return Buffer.concat([Buffer.from([0xff, marqueur]), l, contenu]);
}
/** Le secret qu'un EXIF porterait (une position, un appareil) : il ne doit jamais rester. */
const SECRET = Buffer.from("Exif\0\0GPS-45.12345-5.67890-TELEPHONE-DE-BANC");
const XMP = Buffer.from("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>HEURE-DE-PRISE</x:xmpmeta>");
const DQT = seg(0xdb, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 1)]));
const SOF0 = seg(0xc0, Buffer.from([8, 0, 16, 0, 16, 1, 1, 0x11, 0]));
const DHT = seg(0xc4, Buffer.concat([Buffer.from([0]), Buffer.alloc(16, 0), Buffer.from([])]));
const SOS = seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0]));
// Des données d'image avec un octet FF échappé (FF 00) et un marqueur de reprise (FF D0).
const DONNEES = Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78, 0x9a]);
const EOI = Buffer.from([0xff, 0xd9]);
const SOI = Buffer.from([0xff, 0xd8]);

/** Un JPEG de banc : sa structure est celle d'un vrai (le site ne le décode pas, il le lit segment par segment). */
function photo(avecMeta = true): Buffer {
  return Buffer.concat([
    SOI,
    ...(avecMeta ? [seg(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1")), seg(0xe1, SECRET), seg(0xe1, XMP), seg(0xe2, Buffer.from("ICC_PROFILE\0abc"))] : []),
    DQT, SOF0, DHT,
    ...(avecMeta ? [seg(0xfe, Buffer.from("commentaire de banc"))] : []),
    SOS, DONNEES, EOI,
  ]);
}

describe("jpegSansMeta : le JPEG relu segment par segment", () => {
  it("retire tous les APPn et les commentaires, garde l'image", () => {
    const propre = jpegSansMeta(photo())!;
    expect(propre).toBeDefined();
    expect(propre.equals(photo(false))).toBe(true);
    expect(propre.includes(SECRET)).toBe(false);
    expect(propre.includes(Buffer.from("GPS-45.12345"))).toBe(false);
    expect(propre.includes(Buffer.from("HEURE-DE-PRISE"))).toBe(false);
    expect(propre.includes(Buffer.from("commentaire"))).toBe(false);
    for (let m = 0xe0; m <= 0xef; m++) expect(propre.includes(Buffer.from([0xff, m, 0x00]))).toBe(false);
  });
  it("un JPEG progressif (plusieurs balayages) passe en entier", () => {
    const p = Buffer.concat([SOI, DQT, seg(0xc2, Buffer.from([8, 0, 16, 0, 16, 1, 1, 0x11, 0])), DHT, SOS, DONNEES, DHT, SOS, DONNEES, EOI]);
    expect(jpegSansMeta(p)?.equals(p)).toBe(true);
  });
  it("refuse ce qui est mal formé", () => {
    const tronque = photo().subarray(0, 30);
    const longueurFausse = Buffer.concat([SOI, Buffer.from([0xff, 0xe1, 0xff, 0xff]), Buffer.alloc(10)]);
    const longueurUn = Buffer.concat([SOI, Buffer.from([0xff, 0xdb, 0x00, 0x01]), SOF0, SOS, DONNEES, EOI]);
    const sansImage = Buffer.concat([SOI, DQT, EOI]);
    const sansFin = Buffer.concat([SOI, DQT, SOF0, DHT, SOS, DONNEES]);
    const deuxSoi = Buffer.concat([SOI, SOI, DQT, SOF0, SOS, DONNEES, EOI]);
    const pasUnMarqueur = Buffer.concat([SOI, Buffer.from([0x12, 0x34]), DQT, SOF0, SOS, DONNEES, EOI]);
    const sosAvantSof = Buffer.concat([SOI, DQT, SOS, DONNEES, SOF0, EOI]);
    for (const [nom, b] of Object.entries({ vide: Buffer.alloc(0), png: Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), tronque, longueurFausse, longueurUn, sansImage, sansFin, deuxSoi, pasUnMarqueur, sosAvantSof })) {
      expect(jpegSansMeta(b), nom).toBeUndefined();
    }
  });
  it("borné : des milliers de petits segments ne le font pas tourner sans fin", () => {
    const beaucoup = Buffer.concat([SOI, ...Array.from({ length: 20_000 }, () => seg(0xfe, Buffer.alloc(0))), DQT, SOF0, SOS, DONNEES, EOI]);
    expect(jpegSansMeta(beaucoup)).toBeUndefined();
  });
});

let ouverts: Array<{ close(): void }> = [];
afterEach(() => { for (const o of ouverts) o.close(); ouverts = []; });

interface Banc { b: Bench; lignes: string[]; carnets: Carnets }
async function banc(maxOctets?: number): Promise<Banc> {
  const x: Banc = { b: undefined as never, lignes: [], carnets: new Carnets({ fuseau: () => "Europe/Paris", ...(maxOctets ? { maxOctets } : {}) }) };
  const montre: MontreOptions = { carnets: x.carnets, fuseau: () => "Europe/Paris" };
  x.b = await bench(ROLES, { log: (l) => x.lignes.push(l), montre });
  ouverts.push(x.b);
  return x;
}

/** La porte du navigateur, derrière un portail de banc (la personne connectée dans `who`). */
async function site(carnets: Carnets, user = "proprietaire") {
  const app = express();
  const roles = ROLES;
  app.use("/site/api", (req, _res, next) => { Object.assign(req, { who: { user }, role: roles.find((r) => r.name === "proprietaire") }); next(); });
  const router = express.Router();
  siteMontreRoutes(router, { montre: { carnets, fuseau: () => "Europe/Paris" }, log: () => {} });
  app.use("/site/api", router);
  const server: Server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  ouverts.push(server);
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}/site/api`;
  return (method: string, path: string, entete = true) => fetch(origin + path, { method, headers: entete ? { "x-igor-site": "1" } : {} });
}

describe("PUT /montre/seance/:id/photo/:pid : une photo de la sortie (téléphone seulement)", () => {
  it("le mur, la tablette, l'autoradio et un téléphone sans propriétaire : 403", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    await tel("POST", "/montre/seance", seance());
    for (const role of ["mur", "tablette", "autoradio"]) {
      const d = await x.b.device(role);
      const r = await d("PUT", `/montre/seance/${SID}/photo/p1`, photo(), JPEG);
      expect(r.status, role).toBe(403);
      expect(await r.json() as Lu).toEqual({ ok: false, error: "not allowed" });
      expect((await d("GET", `/montre/seance/${SID}/photos`)).status, role).toBe(403);
    }
    expect((await (await x.b.device("telephone", "Sans", null))("PUT", `/montre/seance/${SID}/photo/p1`, photo(), JPEG)).status).toBe(403);
    expect(await (await tel("GET", `/montre/seance/${SID}/photos`)).json() as Lu).toEqual({ photos: [] });
  });

  it("gardée sans EXIF, relue en image/jpeg privée ; « déjà » au renvoi ; position à 5 décimales", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    await tel("POST", "/montre/seance", seance());
    const r = await tel("PUT", `/montre/seance/${SID}/photo/img_42-a?t=1796000600000&lat=45.1234567&lon=-5.7654321`, photo(), JPEG);
    expect(r.status).toBe(200);
    expect(await r.json() as Lu).toEqual({ ok: true });
    expect(await (await tel("PUT", `/montre/seance/${SID}/photo/img_42-a?t=1796000600000`, photo(), JPEG)).json() as Lu).toEqual({ ok: true, deja: true });
    const liste = await (await tel("GET", `/montre/seance/${SID}/photos`)).json() as Lu;
    expect(liste).toEqual({ photos: [{ id: "img_42-a", t: 1796000600000, lat: 45.12346, lon: -5.76543, octets: photo(false).length }] });
    const lue = await tel("GET", `/montre/seance/${SID}/photo/img_42-a`);
    expect(lue.status).toBe(200);
    expect(lue.headers.get("content-type")).toBe("image/jpeg");
    expect(lue.headers.get("cache-control")).toBe("private, no-store");
    expect(lue.headers.get("x-content-type-options")).toBe("nosniff");
    const octets = Buffer.from(await lue.arrayBuffer());
    expect(octets.equals(photo(false))).toBe(true);
    // Les octets du segment APP1 (EXIF) ont disparu, dans la réponse comme dans le carnet.
    expect(octets.includes(SECRET)).toBe(false);
    const brut = x.carnets.pour("proprietaire").base.prepare("SELECT octets FROM photos").get() as { octets: Buffer };
    expect(brut.octets.includes(SECRET)).toBe(false);
    expect(brut.octets.includes(Buffer.from("GPS-45"))).toBe(false);
    // Sans heure ni position : null.
    await tel("PUT", `/montre/seance/${SID}/photo/p2`, photo(), JPEG);
    expect((await (await tel("GET", `/montre/seance/${SID}/photos`)).json() as Lu).photos[1]).toEqual({ id: "p2", t: null, lat: null, lon: null, octets: photo(false).length });
  });

  it("ce qui n'est pas un JPEG, un JPEG mal formé, des paramètres faux : 400 ; au-delà de 3 Mo : 413", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    await tel("POST", "/montre/seance", seance());
    const casses: Array<[string, Buffer]> = [
      [`/montre/seance/${SID}/photo/p1`, Buffer.from("pas une image")],
      [`/montre/seance/${SID}/photo/p1`, photo().subarray(0, 40)],
      [`/montre/seance/${SID}/photo/p1`, Buffer.concat([SOI, Buffer.from([0xff, 0xe1, 0xff, 0xff]), Buffer.alloc(10)])],
      [`/montre/seance/${SID}/photo/p1?t=abc`, photo()],
      [`/montre/seance/${SID}/photo/p1?lat=91&lon=5`, photo()],
      [`/montre/seance/${SID}/photo/p1?lat=45`, photo()],
      [`/montre/seance/${SID}/photo/p1?lat=45&lon=181`, photo()],
      [`/montre/seance/${SID}/photo/${"p".repeat(41)}`, photo()],
    ];
    for (const [q, corps] of casses) {
      const r = await tel("PUT", q, corps, JPEG);
      expect(r.status, q).toBe(400);
      expect(await r.json() as Lu).toEqual({ ok: false, error: "requête refusée" });
    }
    expect(PHOTO_MAX_OCTETS).toBe(3 * 1024 * 1024);
    const gros = Buffer.concat([photo(), Buffer.alloc(PHOTO_MAX_OCTETS, 0)]);
    expect((await tel("PUT", `/montre/seance/${SID}/photo/gros`, gros, JPEG)).status).toBe(413);
    expect((await (await tel("GET", `/montre/seance/${SID}/photos`)).json() as Lu).photos).toEqual([]);
  });

  it("50 photos par séance au plus : 409 « trop de photos » ; un renvoi reste « déjà »", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    await tel("POST", "/montre/seance", seance());
    expect(PHOTOS_PAR_SEANCE).toBe(50);
    for (let i = 0; i < 50; i++) {
      // Le quota d'écriture des photos est d'une minute : le banc avance l'horloge.
      if (i && i % 20 === 0) x.b.advance(61_000);
      expect((await tel("PUT", `/montre/seance/${SID}/photo/p${i}`, photo(), JPEG)).status, `photo ${i}`).toBe(200);
    }
    x.b.advance(61_000);
    const r = await tel("PUT", `/montre/seance/${SID}/photo/p50`, photo(), JPEG);
    expect(r.status).toBe(409);
    expect(await r.json() as Lu).toEqual({ ok: false, error: "trop de photos" });
    expect(await (await tel("PUT", `/montre/seance/${SID}/photo/p3`, photo(), JPEG)).json() as Lu).toEqual({ ok: true, deja: true });
  });

  it("son quota : 20 photos par minute, puis 429", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    await tel("POST", "/montre/seance", seance());
    for (let i = 0; i < 20; i++) expect((await tel("PUT", `/montre/seance/${SID}/photo/q${i}`, photo(), JPEG)).status).toBe(200);
    const r = await tel("PUT", `/montre/seance/${SID}/photo/q20`, photo(), JPEG);
    expect(r.status).toBe(429);
    expect(await r.json() as Lu).toEqual({ ok: false, error: "too soon" });
  });

  it("la séance d'une autre personne : 404 « séance inconnue » ; carnet plein : 507", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    const autre = await x.b.device("telephone", "Autre", "dominique");
    await tel("POST", "/montre/seance", seance());
    await tel("PUT", `/montre/seance/${SID}/photo/p1`, photo(), JPEG);
    const r = await autre("PUT", `/montre/seance/${SID}/photo/p1`, photo(), JPEG);
    expect(r.status).toBe(404);
    expect(await r.json() as Lu).toEqual({ ok: false, error: "séance inconnue" });
    expect((await autre("GET", `/montre/seance/${SID}/photos`)).status).toBe(404);
    expect((await autre("GET", `/montre/seance/${SID}/photo/p1`)).status).toBe(404);
    expect((await autre("DELETE", `/montre/seance/${SID}/photo/p1`)).status).toBe(404);
    expect((await tel("GET", `/montre/seance/${SID}/photos`)).status).toBe(200);
    const y = await banc(1);
    const t2 = await y.b.device("telephone");
    expect((await t2("PUT", `/montre/seance/${SID}/photo/p1`, photo(), JPEG)).status).toBe(507);
  });

  it("retirée une à une, effacée avec la séance et par « tout effacer »", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    await tel("POST", "/montre/seance", seance());
    await tel("POST", "/montre/seance", seanceSalle());
    await tel("PUT", `/montre/seance/${SID}/photo/p1`, photo(), JPEG);
    await tel("PUT", `/montre/seance/${SID}/photo/p2`, photo(), JPEG);
    await tel("PUT", "/montre/seance/s-3999999999-1100100000/photo/p1", photo(), JPEG);
    expect(await (await tel("DELETE", `/montre/seance/${SID}/photo/p1`)).json() as Lu).toEqual({ ok: true });
    expect((await tel("DELETE", `/montre/seance/${SID}/photo/p1`)).status).toBe(404);
    expect((await tel("GET", `/montre/seance/${SID}/photo/p1`)).status).toBe(404);
    const base = x.carnets.pour("proprietaire").base;
    const compter = () => (base.prepare("SELECT COUNT(*) AS n FROM photos").get() as { n: number }).n;
    expect(compter()).toBe(2);
    expect((await tel("DELETE", `/montre/seance/${SID}`)).status).toBe(200);
    expect(compter()).toBe(1);
    expect((await tel("POST", "/montre/effacer-tout", { confirmer: true })).status).toBe(200);
    expect(compter()).toBe(0);
  });

  it("le journal ne dit ni position, ni heure, ni taille, ni nom de photo", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    await tel("POST", "/montre/seance", seance());
    await tel("PUT", `/montre/seance/${SID}/photo/img-777?t=1796000600000&lat=45.12345&lon=5.6789`, photo(), JPEG);
    await tel("PUT", `/montre/seance/${SID}/photo/img-778`, Buffer.from("rien"), JPEG);
    await tel("DELETE", `/montre/seance/${SID}/photo/img-777`);
    const lignes = x.lignes.filter((l) => l.includes("[montre]"));
    expect(lignes.some((l) => l.includes("photo reçue"))).toBe(true);
    expect(lignes.some((l) => l.includes("photo retirée"))).toBe(true);
    for (const l of lignes) expect(l).not.toMatch(/45\.1|5\.67|1796000600000|img-77|octets|\b\d{3,}\b/);
  });
});

describe("les photos par la porte du navigateur", () => {
  it("lire la liste et une photo, la retirer avec X-Igor-Site ; jamais d'envoi", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    await tel("POST", "/montre/seance", seance());
    await tel("PUT", `/montre/seance/${SID}/photo/p1?lat=45.1&lon=5.7`, photo(), JPEG);
    const nav = await site(x.carnets);
    expect((await (await nav("GET", `/montre/seance/${SID}/photos`)).json() as Lu).photos).toHaveLength(1);
    const img = await nav("GET", `/montre/seance/${SID}/photo/p1`);
    expect(img.headers.get("content-type")).toBe("image/jpeg");
    expect(img.headers.get("cache-control")).toBe("private, no-store");
    // Le navigateur n'envoie pas de photo.
    expect((await nav("PUT", `/montre/seance/${SID}/photo/p2`)).status).toBe(404);
    // Retirer : sans X-Igor-Site, refusé.
    expect((await nav("DELETE", `/montre/seance/${SID}/photo/p1`, false)).status).toBe(400);
    expect((await nav("DELETE", `/montre/seance/${SID}/photo/p1`)).status).toBe(200);
    expect((await (await nav("GET", `/montre/seance/${SID}/photos`)).json() as Lu).photos).toEqual([]);
    // Une autre personne connectée : sa séance n'existe pas.
    const autre = await site(x.carnets, "dominique");
    expect((await autre("GET", `/montre/seance/${SID}/photos`)).status).toBe(404);
  });
});

describe("GET /montre/passages : la carte de chaleur des séances d'un même type", () => {
  it("les traces du type demandé, sans les autres ni celles sans positions ; 300 points au plus à 5 décimales", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    await tel("POST", "/montre/seance", seance());
    await tel("POST", "/montre/seance", seance({ id: "s-3999999999-1100000001", debut: 1_796_100_000_000 }, trace({ secondes: 600, lat0: 45.123456789, versEst: true })));
    await tel("POST", "/montre/seance", seance({ id: "s-3999999999-1100000002", sport: "velo", debut: 1_796_200_000_000 }));
    await tel("POST", "/montre/seance", seanceSalle());
    const r = await (await tel("GET", "/montre/passages?sport=course&jours=3650")).json() as Lu;
    expect(Object.keys(r)).toEqual(["traces"]);
    expect(r.traces).toHaveLength(2);
    for (const t of r.traces) {
      expect(t.length).toBeLessThanOrEqual(PASSAGES_POINTS);
      expect(t.length).toBeGreaterThan(100);
      for (const [lat, lon] of t) {
        expect(Math.round(lat * 1e5) / 1e5).toBe(lat);
        expect(Math.round(lon * 1e5) / 1e5).toBe(lon);
      }
    }
    expect(r.traces[0][0]).toEqual([45.12346, 5.7]);
    expect((await (await tel("GET", "/montre/passages?sport=velo&jours=3650")).json() as Lu).traces).toHaveLength(1);
    expect((await (await tel("GET", "/montre/passages?sport=natation&jours=3650")).json() as Lu).traces).toEqual([]);
  });

  it("les jours comptent depuis maintenant ; bornes refusées : 400", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    // L'horloge du banc est à 2 000 000 000 000 : la séance de 1 796 000 000 000 a environ 2 361 jours.
    await tel("POST", "/montre/seance", seance());
    expect((await (await tel("GET", "/montre/passages?sport=course&jours=365")).json() as Lu).traces).toEqual([]);
    expect((await (await tel("GET", "/montre/passages?sport=course&jours=2400")).json() as Lu).traces).toHaveLength(1);
    for (const q of ["?jours=30", "?sport=course&jours=0", "?sport=course&jours=3651", "?sport=COURSE&jours=30", "?sport=course&jours=1.5", `?sport=${"a".repeat(41)}&jours=30`]) {
      const r = await tel("GET", `/montre/passages${q}`);
      expect(r.status, q).toBe(400);
      expect(await r.json() as Lu).toEqual({ ok: false, error: "requête refusée" });
    }
  });

  it("200 séances au plus, les plus récentes", async () => {
    expect(PASSAGES_SEANCES).toBe(200);
    const x = await banc();
    const c = x.carnets.pour("proprietaire");
    const t = trace({ secondes: 60 });
    // Écrites directement dans le carnet (la porte a son quota) : 205 petites séances.
    const { lireSeance } = await import("./montre-contrat.js");
    for (let i = 0; i < 205; i++) c.ecrireSeance(lireSeance(seance({ id: `s-p-${i}`, debut: 1_990_000_000_000 + i * 1000, dureeS: 60 }, t))!);
    const tel = await x.b.device("telephone");
    const r = await (await tel("GET", "/montre/passages?sport=course&jours=3650")).json() as Lu;
    expect(r.traces).toHaveLength(200);
  });

  it("chaque trace n'est décompressée qu'une fois ; une séance réécrite l'est de nouveau", async () => {
    const x = await banc();
    const c = x.carnets.pour("proprietaire");
    const { lireSeance } = await import("./montre-contrat.js");
    const { gunzipSync } = await import("node:zlib");
    for (let i = 0; i < 3; i++) c.ecrireSeance(lireSeance(seance({ id: `s-c-${i}`, debut: 1_990_000_000_000 + i * 1000, dureeS: 60 }, trace({ secondes: 60 })))!);
    let n = 0;
    const compte = (b: Buffer) => { n++; return gunzipSync(b); };
    const a = lirePassages(c, "course", 0, compte);
    expect(n).toBe(3);
    expect(lirePassages(c, "course", 0, compte)).toEqual(a);
    expect(n).toBe(3);
    c.effacerSeance("s-c-1");
    c.ecrireSeance(lireSeance(seance({ id: "s-c-1", debut: 1_990_000_001_000, dureeS: 120 }, trace({ secondes: 120 })))!);
    lirePassages(c, "course", 0, compte);
    expect(n).toBe(4);
  });

  it("6 demandes valables par minute et par appareil, puis 429 ; les demandes refusées ne comptent pas", async () => {
    expect(PASSAGES_PAR_MINUTE).toBe(6);
    const x = await banc();
    const tel = await x.b.device("telephone");
    for (let i = 0; i < 3; i++) expect((await tel("GET", "/montre/passages?sport=course&jours=0")).status).toBe(400);
    for (let i = 0; i < 6; i++) expect((await tel("GET", "/montre/passages?sport=course&jours=30")).status, String(i)).toBe(200);
    const r = await tel("GET", "/montre/passages?sport=course&jours=30");
    expect(r.status).toBe(429);
    expect(await r.json() as Lu).toEqual({ ok: false, error: "too soon" });
  });

  it("aux deux portes ; le mur et la tablette : 403", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    await tel("POST", "/montre/seance", seance());
    for (const role of ["mur", "tablette", "autoradio"]) expect((await (await x.b.device(role))("GET", "/montre/passages?sport=course&jours=3650")).status, role).toBe(403);
    const nav = await site(x.carnets);
    expect((await (await nav("GET", "/montre/passages?sport=course&jours=3650")).json() as Lu).traces).toHaveLength(1);
  });
});
