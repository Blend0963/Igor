import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench } from "./app-test-kit.js";
import { Carnets } from "./montre-carnet.js";
import type { MontreOptions } from "./app-montre.js";
import { BRUT_MAX_OCTETS } from "./app-montre.js";
import { jour, seance } from "./montre-test-kit.js";

// La montre complète (0.79.0) : les fichiers bruts et l'état de la montre. Tout est inventé.
const ROLES = parseRoles({ roles: [
  { name: "proprietaire", groups: ["admins"], read: ["*"] },
  { name: "telephone", device: true, admin: true, phone: "tout", read: ["*"] },
  { name: "mur", device: true, admin: true, read: ["*"] },
  { name: "tablette", device: true, read: ["light.*"] },
  { name: "autoradio", device: true, vehicle: true, phone: "telecommande", read: ["sensor.*"] },
] });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lu = any;
const FIT = Buffer.concat([Buffer.from([14, 0x20, 0, 0, 0, 0, 0, 0]), Buffer.from(".FIT"), Buffer.alloc(40, 7)]);
const OCTETS = "application/octet-stream";

interface Banc { b: Bench; lignes: string[]; carnets: Carnets; retours: number }
let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); ouvert = undefined; });

async function banc(maxOctets?: number): Promise<Banc> {
  const x: Banc = { b: undefined as never, lignes: [], carnets: new Carnets({ fuseau: () => "Europe/Paris", ...(maxOctets ? { maxOctets } : {}) }), retours: 0 };
  const montre: MontreOptions = {
    carnets: x.carnets, fuseau: () => "Europe/Paris",
    maison: async () => ({ lat: 45.1, lon: 5.7 }),
    retour: () => { x.retours++; return 1; },
  };
  x.b = await bench(ROLES, { log: (l) => x.lignes.push(l), montre });
  ouvert = x.b;
  return x;
}

const ETAT = { v: 1, type: "etat", connectee: true, batterie: 37, enCharge: true, derniereSynchro: 1_999_999_000_000, micrologiciel: "19.10", nom: "Montre de banc" };

describe("PUT /montre/brut/:id?type=N : les fichiers FIT gardés tels quels", () => {
  it("le mur, la tablette, l'autoradio et un téléphone sans propriétaire : 403", async () => {
    const x = await banc();
    for (const role of ["mur", "tablette", "autoradio"]) {
      const d = await x.b.device(role);
      const r = await d("PUT", "/montre/brut/b-1?type=44", FIT, OCTETS);
      expect(r.status, role).toBe(403);
      expect(await r.json() as Lu).toEqual({ ok: false, error: "not allowed" });
    }
    expect((await (await x.b.device("telephone", "Sans", null))("PUT", "/montre/brut/b-1?type=44", FIT, OCTETS)).status).toBe(403);
    expect(x.carnets.pour("proprietaire").compterBruts()).toBe(0);
  });

  it("accepté, puis « déjà » au renvoi ; type de 0 à 255 ; ce qui n'est pas un FIT : 400", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    const r = await tel("PUT", "/montre/brut/b-3999999999-44?type=213", FIT, OCTETS);
    expect(r.status).toBe(200);
    expect(await r.json() as Lu).toEqual({ ok: true });
    expect(await (await tel("PUT", "/montre/brut/b-3999999999-44?type=213", FIT, OCTETS)).json() as Lu).toEqual({ ok: true, deja: true });
    expect(x.carnets.pour("proprietaire").lireBrut("b-3999999999-44")).toMatchObject({ typeFit: 213 });
    for (const q of ["/montre/brut/b-2", "/montre/brut/b-2?type=256", "/montre/brut/b-2?type=-1", "/montre/brut/b-2?type=4x", "/montre/brut/b-2?type=1.5"]) {
      const k = await tel("PUT", q, FIT, OCTETS);
      expect(k.status, q).toBe(400);
      expect(await k.json() as Lu).toEqual({ ok: false, error: "requête refusée" });
    }
    // Un id en majuscules n'atteint même pas la route (la porte du routeur n'accepte que [a-z0-9/_-]).
    expect((await tel("PUT", "/montre/brut/B-MAJ?type=4", FIT, OCTETS)).status).toBe(404);
    expect((await tel("PUT", "/montre/brut/b-2?type=0", FIT, OCTETS)).status).toBe(200);
    expect((await tel("PUT", "/montre/brut/b-4?type=255", FIT, OCTETS)).status).toBe(200);
    expect((await tel("PUT", "/montre/brut/b-5?type=44", Buffer.from("pas un fit, pas du tout"), OCTETS)).status).toBe(400);
    expect(x.carnets.pour("proprietaire").compterBruts()).toBe(3);
    // Le journal ne dit ni le type ni la taille.
    const lignes = x.lignes.filter((l) => l.includes("[montre]"));
    expect(lignes.some((l) => l.includes("fichier brut reçu"))).toBe(true);
    for (const l of lignes) expect(l).not.toMatch(/213|255|\b44\b|octets/);
  });

  it("son propre quota : 20 fichiers bruts par minute, les autres envois continuent", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    for (let i = 0; i < 20; i++) expect((await tel("PUT", `/montre/brut/b-q${i}?type=44`, FIT, OCTETS)).status, `brut ${i}`).toBe(200);
    const r = await tel("PUT", "/montre/brut/b-q20?type=44", FIT, OCTETS);
    expect(r.status).toBe(429);
    expect(await r.json() as Lu).toEqual({ ok: false, error: "too soon" });
    expect(x.carnets.pour("proprietaire").compterBruts()).toBe(20);
    expect((await tel("POST", "/montre/etat", ETAT)).status).toBe(200);
  });

  it("au-delà de 4 Mo : 413, rien n'est gardé", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    expect(BRUT_MAX_OCTETS).toBe(4 * 1024 * 1024);
    const gros = Buffer.concat([FIT, Buffer.alloc(BRUT_MAX_OCTETS, 1)]);
    expect((await tel("PUT", "/montre/brut/b-gros?type=44", gros, OCTETS)).status).toBe(413);
    expect(x.carnets.pour("proprietaire").compterBruts()).toBe(0);
  });

  it("chacun son carnet : le brut d'une personne n'est pas chez l'autre ; carnet plein : 507", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    const autre = await x.b.device("telephone", "Autre", "dominique");
    await tel("PUT", "/montre/brut/b-1?type=44", FIT, OCTETS);
    expect(x.carnets.pour("dominique").compterBruts()).toBe(0);
    // Le même id chez l'autre personne n'est pas « déjà ».
    expect(await (await autre("PUT", "/montre/brut/b-1?type=44", FIT, OCTETS)).json() as Lu).toEqual({ ok: true });
    const y = await banc(1);
    const t2 = await y.b.device("telephone");
    const r = await t2("PUT", "/montre/brut/b-1?type=44", FIT, OCTETS);
    expect(r.status).toBe(507);
  });
});

describe("POST /montre/etat et GET /montre/etat : le dernier état de la montre", () => {
  it("le mur, la tablette, l'autoradio et un téléphone sans propriétaire : 403 (écrire et lire)", async () => {
    const x = await banc();
    for (const role of ["mur", "tablette", "autoradio"]) {
      const d = await x.b.device(role);
      expect((await d("POST", "/montre/etat", ETAT)).status, role).toBe(403);
      expect((await d("GET", "/montre/etat")).status, role).toBe(403);
    }
    const sans = await x.b.device("telephone", "Sans", null);
    expect((await sans("POST", "/montre/etat", ETAT)).status).toBe(403);
    expect((await sans("GET", "/montre/etat")).status).toBe(403);
    expect(x.carnets.pour("proprietaire").lireEtat()).toBeNull();
  });

  it("gardé par personne, relu avec le nombre de fichiers bruts ; bornes refusées ; journal sans valeur", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    expect(await (await tel("GET", "/montre/etat")).json() as Lu).toEqual({ etat: null, bruts: 0 });
    expect(await (await tel("POST", "/montre/etat", ETAT)).json() as Lu).toEqual({ ok: true });
    await tel("PUT", "/montre/brut/b-1?type=44", FIT, OCTETS);
    const lu = await (await tel("GET", "/montre/etat")).json() as Lu;
    expect(lu).toEqual({ etat: { batterie: 37, enCharge: true, derniereSynchro: 1_999_999_000_000, micrologiciel: "19.10", nom: "Montre de banc", recu: expect.any(Number) }, bruts: 1 });
    // Le dernier l'emporte.
    await tel("POST", "/montre/etat", { ...ETAT, batterie: 36, enCharge: false });
    expect((await (await tel("GET", "/montre/etat")).json() as Lu).etat).toMatchObject({ batterie: 36, enCharge: false });
    // Une autre personne : rien.
    const autre = await x.b.device("telephone", "Autre", "dominique");
    expect(await (await autre("GET", "/montre/etat")).json() as Lu).toEqual({ etat: null, bruts: 0 });
    for (const corps of [{ batterie: 101 }, { batterie: "plein" }, { enCharge: 1 }, { v: 2 }, { nom: "x".repeat(1000) }, [1]]) {
      const r = await tel("POST", "/montre/etat", corps);
      expect(r.status, JSON.stringify(corps).slice(0, 40)).toBe(400);
    }
    const lignes = x.lignes.filter((l) => l.includes("[montre]"));
    expect(lignes.some((l) => l.includes("état de la montre reçu"))).toBe(true);
    for (const l of lignes) expect(l).not.toMatch(/\b3[67]\b|19\.10|Montre de banc/);
  });
});

describe("le jour et la séance complets, par la porte", () => {
  it("POST /montre/jour : nouveaux champs gardés, un second morceau fusionné, lus par GET /montre/resume", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    const debut = Date.parse("2026-12-06T07:00:00Z");
    expect((await tel("POST", "/montre/jour", jour("2026-12-06", debut, 30, { distanceM: 3000, minutesModerees: 10, solaire: [{ t: debut, intensite: 50, gainS: 120 }], forme: { vo2max: 50 }, vfc: { moyenneNuitMs: 44, statut: "equilibre" } }))).status).toBe(200);
    expect((await tel("POST", "/montre/jour", jour("2026-12-06", debut + 3_600_000, 30, { distanceM: 2000, minutesModerees: 15, tempMin: 12, tempMax: 27 }))).status).toBe(200);
    const r = await (await tel("GET", "/montre/resume?de=2026-12-06&a=2026-12-06")).json() as Lu;
    expect(r.jours[0]).toMatchObject({ distanceM: 3000, minutesModerees: 15, tempMin: 12, tempMax: 27, solaireMoy: 50, solaireGainS: 120, forme: { vo2max: 50 }, vfc: { moyenneNuitMs: 44, statut: "equilibre" } });
    // Un point solaire loin de la journée est oublié, le jour reste accepté.
    expect((await tel("POST", "/montre/jour", jour("2026-12-06", debut, 1, { solaire: [{ t: debut + 30 * 86_400_000, intensite: 10 }] }))).status).toBe(200);
    // Rien de la montre n'est parti vers le mur.
    expect(x.retours).toBe(0);
  });

  it("POST /montre/seance : Training Effect, puissance et étapes relus ; GET /montre/seance/:id rend la puissance", async () => {
    const x = await banc();
    const tel = await x.b.device("telephone");
    const s = seance({ teAerobie: 3.2, teAnaerobie: 1.1, vo2max: 51, recuperationH: 22, puissanceMoy: 180, puissanceMax: 400, longueurs: null, solaireIntensite: 20, gainBatterieS: 240,
      etapes: [{ sport: "natation", debut: 1_796_000_000_000, dureeS: 600 }, { sport: "velo", debut: 1_796_000_600_000, dureeS: 1200 }] });
    (s.flux as Lu).puissance = (s.flux as Lu).t.map(() => 180);
    expect((await tel("POST", "/montre/seance", s)).status).toBe(200);
    const lu = await (await tel("GET", "/montre/seance/s-3999999999-1100000000")).json() as Lu;
    expect(lu).toMatchObject({ teAerobie: 3.2, teAnaerobie: 1.1, vo2max: 51, recuperationH: 22, puissanceMoy: 180, puissanceMax: 400, solaireIntensite: 20, gainBatterieS: 240 });
    expect(lu.etapes.map((e: Lu) => e.sport)).toEqual(["natation", "velo"]);
    expect(lu.flux.puissance).toHaveLength(lu.flux.t.length);
  });
});

describe("la montre n'existe pas pour Home Assistant, les cartes ni le mur (photos et passages compris)", () => {
  const racine = join(__dirname, "../../../../..");
  const MOTS = /micrologiciel|solaireIntensite|gainBatterieS|teAerobie|montre\/etat|montre\/brut|compterBruts|lireEtat|CarnetMontre|recuperationH|vo2max|moyenneNuitMs/;
  // La carte Sport (croquis 95) : les photos d'une sortie et « Tous mes passages ».
  const MOTS_CARTE_SPORT = /montre\/passages|\/photos?\/|jpegSansMeta|lirePassages|photosLectures|Tous mes passages|PHOTO_MAX_OCTETS|montre-photos|montre-passages/;
  function fichiers(dir: string): string[] {
    return readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? fichiers(p) : /\.(ts|js|mjs|py|html|css|json|yaml)$/.test(f) ? [p] : [];
    });
  }
  it("aucun mot de la montre dans src/ha, cards/src, l'intégration, le mur et les messages des appareils", () => {
    const lieux = [
      ...fichiers(join(__dirname, "../ha")),
      ...fichiers(join(racine, "cards/src")),
      ...fichiers(join(racine, "nives/rootfs/opt/nives")).filter((f) => !f.endsWith("igor-wall.js")),
      join(racine, "nives/rootfs/opt/nives/frontend/igor-wall.js"),
      join(__dirname, "../../public/site/mur.html"),
      join(__dirname, "device-messages.ts"),
    ];
    expect(lieux.length).toBeGreaterThan(20);
    for (const f of lieux) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(MOTS);
      expect(readFileSync(f, "utf8"), f).not.toMatch(MOTS_CARTE_SPORT);
    }
  });
  it("app-montre.ts n'envoie au mur que le tracé du retour, depuis la seule route de la séance", () => {
    const src = readFileSync(join(__dirname, "app-montre.ts"), "utf8");
    // Deux appels : celui de la séance, et le branchement de DeviceMessages.retour dans montreDeps.
    expect(src.match(/\.retour\(/g)?.length).toBe(2);
    expect(src).not.toMatch(/notify|\.call\(/);
  });
});
