/**
 * Le guidage du téléphone vers l'autoradio : le schéma de la trame, puis la route sur la porte
 * entière (qui publie, qui reçoit, la cadence, la main, l'ouverture du flux, la position de la
 * voiture). Tout est inventé : ni lieu, ni appareil, ni personne de la maison.
 */
import { describe, expect, it } from "vitest";
import { parseRoles } from "./roles.js";
import { bench, type Bench, type Send } from "./app-test-kit.js";
import { GUIDAGE_FRAIS, GUIDAGE_MAX_OCTETS, lireTrame, PICTOS, sansAlertes } from "./guidage-relais.js";
import { ACTIONS, REMOTE_ACTIONS, TRAJET_ACTIONS, texteNet } from "./phone-actions.js";

const ROLES = parseRoles({ roles: [
  { name: "telephone", device: true, admin: true, read: ["*"], phone: "tout", sendPosition: true },
  { name: "autoradio", device: true, read: ["sensor.*"], phone: "telecommande" },
  { name: "tablette", device: true, read: ["light.*"] },
] });
const T0 = 2_000_000_000_000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** L'exemple du contrat (§ 5.1), avec des lieux inventés. */
const TRAME = {
  v: 1, seq: 412, a: T0, guide: true,
  destination: { nom: "Place d'essai", lat: 10.5, lon: 20.25, etapes: [{ nom: "Station d'essai", lat: 10.4, lon: 20.2 }] },
  virage: { picto: "arrow-right-top", m: 300, texte: "Tournez à droite", puis: "puis à gauche", puisM: 150, rue: "Rue de l'Essai", direction: "Ville d'essai", numeros: ["D 14"], sortie: "12", voies: "g|d*", voiesM: 250, continuez: false },
  reste: { m: 14200, s: 1320, arrivee: T0 + 1_320_000, bouchonsMin: 6, etape: { nom: "Station d'essai", arrivee: T0 + 700_000 } },
  route: { rue: "Rue de l'Essai", limite: 50 },
  radar: { m: 420, limite: 80, quoi: "Radar fixe", sansVitesse: false },
  jonction: { modele: "rond_point", m: 380, cote: "d", voies: 2, voiesSortie: 1, branches: 4, sortie: 2, angle: 90, bras: [0, 90, 180, 270], ville: "Ville d'essai", suivant: { picto: "arrow-left-top", texte: "Tournez à gauche", m: 220 },
    codeVoies: "l,s*s,sr*r", sortieNumero: "12", numeros: ["A 15", "E 5"], vers: "Ville d'essai", route: ["N 14", "D 915"] },
  devant: [
    { t: "c", m: 2300, nom: "Radar fixe 80" },
    { t: "f", m: 5100, nom: "Station d'essai", prix: 1.689, lat: 10.41, lon: 20.21 },
    { t: "j", m: 7400, nom: "+6 min", long: 1800, niveau: 2 },
    { t: "p", m: 12000, nom: "péage" },
    { t: "w", m: 9000, nom: "Forte pluie", long: 12000, sorte: "rain", conseil: "distances doublées" },
    { t: "e", m: 6000, nom: "Station d'essai" },
  ],
  meteoArrivee: { temp: 7, texte: "pluie", condition: "rainy" },
  itineraires: { a: T0, choix: [{ min: 38, km: 21.7, bouchonsMin: 0, nom: "Le plus rapide", peageEur: 3.4, totalEur: 6.1, estime: false, zfe: false, meteo: "pluie vers 18 h", peage: true }] },
  dire: { id: 87, sorte: "virage", texte: "Dans 400 mètres, tournez à droite", a: T0 - 500 },
};
const BATTEMENT = { v: 1, seq: 1, a: T0, guide: false };

async function listen(res: Response, ms: number): Promise<string> {
  const reader = res.body!.getReader();
  let text = "";
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const part = await Promise.race([reader.read(), wait(end - Date.now()).then(() => null)]);
    if (!part || part.done) break;
    text += new TextDecoder().decode(part.value);
  }
  reader.cancel().catch(() => {});
  return text;
}
const guidages = (text: string) =>
  [...text.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].filter((m) => m[1] === "guidage").map((m) => JSON.parse(m[2]) as Record<string, unknown>);

/** Un téléphone posé dans la voiture : il se laisse piloter et dit qu'il y est. */
async function dansLaVoiture(b: Bench, tel: Send): Promise<void> {
  expect((await tel("POST", "/etat", { capacites: ["telecommande"] })).status).toBe(200);
  expect((await tel("POST", "/declencheur", { nom: "voiture", actif: true, at: T0 })).status).toBe(200);
  b.advance(2500);
}
const banc = (options = {}) => bench(ROLES, { events: { subscribe: () => () => {} }, streamCheckMs: 1000, heartbeatMs: 1000, ...options });
const publie = async (qui: Send, corps: unknown): Promise<[number, unknown]> => {
  const res = await qui("POST", "/guidage", corps);
  return [res.status, await res.json()];
};

describe("le schéma de la trame", () => {
  const sans = (patch: Record<string, unknown>) => lireTrame({ ...TRAME, ...patch });

  it("prend l'exemple du contrat tel quel, et le battement hors guidage", () => {
    expect(lireTrame(TRAME)).toEqual(TRAME);
    expect(lireTrame(BATTEMENT)).toEqual(BATTEMENT);
    // Aucune règle croisée avec `guide` : une offre d'itinéraires arrive avant le guidage.
    expect(lireTrame({ ...BATTEMENT, itineraires: TRAME.itineraires })).toEqual({ ...BATTEMENT, itineraires: TRAME.itineraires });
    // Un objet `route` vide est permis ; un entier écrit 300.0 est un entier.
    expect(lireTrame({ ...BATTEMENT, route: {} })).toEqual({ ...BATTEMENT, route: {} });
    expect(lireTrame(JSON.parse('{"v":1,"seq":7,"a":1796480000000,"guide":false,"radar":{"m":300.0,"quoi":"Radar"}}'))).toBeDefined();
  });

  it("refuse une clé inconnue et null, à tous les étages", () => {
    expect(sans({ consigne: "x" })).toBeUndefined();
    expect(sans({ virage: { ...TRAME.virage, mdi: "x" } })).toBeUndefined();
    expect(sans({ destination: { ...TRAME.destination, etapes: [{ nom: "x", lat: 1, lon: 1, id: 3 }] } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, suivant: { picto: "arrow-up", texte: "x", m: 1, z: 1 } } })).toBeUndefined();
    expect(sans({ itineraires: { a: T0, choix: [{ ...TRAME.itineraires.choix[0], peages: true }] } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, voiesCode: "l" } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, route: null } })).toBeUndefined();
    expect(sans({ dire: { ...TRAME.dire, a: null } })).toBeUndefined();
    expect(sans({ virage: null })).toBeUndefined();
    expect(sans({ virage: { ...TRAME.virage, puis: null } })).toBeUndefined();
    expect(sans({ devant: [{ t: "f", m: 10, nom: "x", prix: null }] })).toBeUndefined();
  });

  it("types stricts : un nombre n'est pas une chaîne, un booléen n'est pas un nombre", () => {
    expect(sans({ seq: "412" })).toBeUndefined();
    expect(sans({ guide: 1 })).toBeUndefined();
    expect(sans({ guide: "oui" })).toBeUndefined();
    expect(sans({ virage: { ...TRAME.virage, m: "300" } })).toBeUndefined();
    expect(sans({ virage: { ...TRAME.virage, continuez: 0 } })).toBeUndefined();
    expect(sans({ virage: { ...TRAME.virage, texte: 3 } })).toBeUndefined();
  });

  it("borne chaque nombre : fini, dans ses limites (bornes comprises)", () => {
    expect(sans({ v: 2 })).toBeUndefined();
    expect(sans({ seq: -1 })).toBeUndefined();
    expect(sans({ seq: 1.5 })).toBeUndefined();
    expect(sans({ seq: Number.MAX_SAFE_INTEGER })).toBeDefined();
    expect(sans({ a: 9_999_999_999_999 })).toBeDefined();
    expect(sans({ a: 10_000_000_000_000 })).toBeUndefined();
    expect(sans({ destination: { nom: "x", lat: 90, lon: -180 } })).toBeDefined();
    expect(sans({ destination: { nom: "x", lat: 90.01, lon: 0 } })).toBeUndefined();
    expect(sans({ destination: { nom: "x", lat: 0, lon: 180.01 } })).toBeUndefined();
    expect(sans({ virage: { ...TRAME.virage, m: -1 } })).toBeUndefined();
    expect(sans({ virage: { ...TRAME.virage, m: 10_000_000 } })).toBeDefined();
    expect(sans({ virage: { ...TRAME.virage, m: 10_000_001 } })).toBeUndefined();
    expect(sans({ virage: { ...TRAME.virage, m: 300.5 } })).toBeUndefined();
    expect(sans({ reste: { ...TRAME.reste, s: 864_001 } })).toBeUndefined();
    expect(sans({ reste: { ...TRAME.reste, bouchonsMin: 1441 } })).toBeUndefined();
    expect(sans({ route: { limite: 4 } })).toBeUndefined();
    expect(sans({ route: { limite: 151 } })).toBeUndefined();
    expect(sans({ route: { limite: 5 } })).toBeDefined();
    expect(sans({ radar: { ...TRAME.radar, limite: 0.5 } })).toBeUndefined();
    // La jonction peut être un peu derrière (on est dedans) : jusqu'à -200 m.
    expect(sans({ jonction: { ...TRAME.jonction, m: -200 } })).toBeDefined();
    expect(sans({ jonction: { ...TRAME.jonction, m: -201 } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, m: 10_000_000 } })).toBeDefined();
    expect(sans({ jonction: { ...TRAME.jonction, m: 10_000_001 } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, m: -0.5 } })).toBeUndefined();
    // Les autres distances restent positives.
    expect(sans({ jonction: { ...TRAME.jonction, suivant: { ...TRAME.jonction.suivant, m: -1 } } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, voies: 0 } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, voiesSortie: 13 } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, angle: 361 } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, angle: 90.5 } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, bras: [0, 361] } })).toBeUndefined();
    expect(sans({ meteoArrivee: { temp: 61, texte: "x" } })).toBeUndefined();
    expect(sans({ meteoArrivee: { temp: -81, texte: "x" } })).toBeUndefined();
    expect(sans({ meteoArrivee: { temp: 7.5, texte: "x" } })).toBeUndefined();
    const choix = TRAME.itineraires.choix[0];
    expect(sans({ itineraires: { a: T0, choix: [{ ...choix, min: 14_401 }] } })).toBeUndefined();
    expect(sans({ itineraires: { a: T0, choix: [{ ...choix, km: 10_000.5 }] } })).toBeUndefined();
    expect(sans({ itineraires: { a: T0, choix: [{ ...choix, peageEur: 1000.01 }] } })).toBeUndefined();
    expect(sans({ itineraires: { a: T0, choix: [{ ...choix, totalEur: 10_000.01 }] } })).toBeUndefined();
    expect(sans({ dire: { ...TRAME.dire, id: -1 } })).toBeUndefined();
    // L'heure de naissance de la phrase : obligatoire, en ms.
    // Sans elle (une application d'avant la 0.68) : la trame passe, sans sa phrase.
    const { a: _a, ...sansHeure } = TRAME.dire;
    const ancienne = sans({ dire: sansHeure })!;
    expect(ancienne).toBeDefined();
    expect(Object.keys(ancienne)).not.toContain("dire");
    const { dire: _dire, ...sansDire } = TRAME;
    expect(ancienne).toEqual(sansDire);
    expect(sans({ dire: { ...TRAME.dire, a: -1 } })).toBeUndefined();
    expect(sans({ dire: { ...TRAME.dire, a: 10_000_000_000_000 } })).toBeUndefined();
    expect(sans({ dire: { ...TRAME.dire, a: 1.5 } })).toBeUndefined();
    expect(sans({ dire: { ...TRAME.dire, a: "1" } })).toBeUndefined();
    expect(sans({ dire: { ...TRAME.dire, a: 0 } })).toBeDefined();
    // Le péage d'un itinéraire : un booléen.
    expect(sans({ itineraires: { a: T0, choix: [{ ...choix, peage: 1 }] } })).toBeUndefined();
    expect(sans({ itineraires: { a: T0, choix: [{ ...choix, peage: "oui" }] } })).toBeUndefined();
    expect(sans({ itineraires: { a: T0, choix: [{ ...choix, peage: false }] } })).toBeDefined();
    // JSON n'écrit ni NaN ni l'infini, mais le schéma ne s'y fie pas.
    expect(sans({ destination: { nom: "x", lat: Number.NaN, lon: 0 } })).toBeUndefined();
    expect(sans({ itineraires: { a: T0, choix: [{ ...choix, km: Number.POSITIVE_INFINITY }] } })).toBeUndefined();
  });

  it("croquis 78 : les pictos de la famille d'Igor (les mêmes noms que l'application), les anciens toujours lus", () => {
    const nouveaux = [
      "tout-droit", "leger-gauche", "leger-droite", "tourner-gauche", "tourner-droite", "fort-gauche", "fort-droite", "demi-tour",
      "sortie-gauche", "sortie-droite", "insertion-gauche", "insertion-droite", "fourche-gauche", "fourche-droite", "fin-de-voie",
      "depart", "arrivee", "arrivee-gauche", "arrivee-droite", "etape", "peage", "ferry", "rond-point",
    ];
    const anciens = [
      "arrow-up", "arrow-left-top", "arrow-right-top", "arrow-top-left", "arrow-top-right", "arrow-left-bottom", "arrow-right-bottom",
      "arrow-u-left-top", "rotate-left", "call-split", "call-merge", "navigation-variant", "flag-checkered", "ferry", "bus-clock",
    ];
    // « ferry » est des deux listes : 37 noms.
    expect([...PICTOS].sort()).toEqual([...new Set([...nouveaux, ...anciens])].sort());
    for (const picto of nouveaux) {
      expect(sans({ virage: { ...TRAME.virage, picto } }), picto).toBeDefined();
      expect(sans({ virage: { ...TRAME.virage, puisPicto: picto } }), picto).toBeDefined();
      expect(sans({ jonction: { ...TRAME.jonction, suivant: { ...TRAME.jonction.suivant, picto } } }), picto).toBeDefined();
    }
    for (const picto of ["Rond-point", "rond_point", "<svg>", "tout-droit ", "mdi:tout-droit", ""]) {
      expect(sans({ virage: { ...TRAME.virage, puisPicto: picto } }), picto).toBeUndefined();
    }
  });

  it("croquis 78 : virage.rang (1 à 12) et virage.angle (-360 à 360), entiers et facultatifs", () => {
    const lu = sans({ virage: { ...TRAME.virage, picto: "rond-point", puisPicto: "tourner-gauche", rang: 3, angle: -45 } })!;
    expect(lu.virage).toMatchObject({ picto: "rond-point", puisPicto: "tourner-gauche", rang: 3, angle: -45 });
    for (const rang of [1, 12]) expect(sans({ virage: { ...TRAME.virage, rang } }), String(rang)).toBeDefined();
    for (const rang of [0, 13, 2.5, -1, "3", null, Number.NaN]) expect(sans({ virage: { ...TRAME.virage, rang } }), String(rang)).toBeUndefined();
    for (const angle of [-360, 0, 360]) expect(sans({ virage: { ...TRAME.virage, angle } }), String(angle)).toBeDefined();
    for (const angle of [-361, 361, 90.5, "90", null, Number.POSITIVE_INFINITY]) expect(sans({ virage: { ...TRAME.virage, angle } }), String(angle)).toBeUndefined();
    // Une trame d'avant (sans ces champs) reste lue telle quelle.
    expect(sans({})).toBeDefined();
  });

  it("les listes fermées : pictogrammes, côté, modèle, condition, genre de phrase", () => {
    expect(PICTOS).toHaveLength(37);
    for (const picto of PICTOS) expect(sans({ virage: { ...TRAME.virage, picto } }), picto).toBeDefined();
    for (const picto of ["droite", "mdi:arrow-up", "Arrow-up", ""]) expect(sans({ virage: { ...TRAME.virage, picto } }), picto).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, suivant: { picto: "gauche", texte: "x", m: 1 } } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, cote: "c" } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, modele: "Rond-point" } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, modele: "a".repeat(33) } })).toBeUndefined();
    expect(sans({ meteoArrivee: { temp: 7, texte: "pluie", condition: "partly_cloudy" } })).toBeUndefined();
    expect(sans({ meteoArrivee: { temp: 7, texte: "pluie", condition: "a".repeat(25) } })).toBeUndefined();
    expect(sans({ meteoArrivee: { temp: 7, texte: "pluie", condition: "clear-night" } })).toBeDefined();
    expect(sans({ meteoArrivee: { texte: "pluie" } })).toBeUndefined();
    for (const sorte of ["virage", "alerte", "info"]) expect(sans({ dire: { ...TRAME.dire, sorte } })).toBeDefined();
    expect(sans({ dire: { ...TRAME.dire, sorte: "nav" } })).toBeUndefined();
  });

  it("les listes : 24 points devant, 8 étapes, 4 numéros de route, 12 bras, 2 routes de jonction, 1 à 5 itinéraires", () => {
    const point = { t: "c", m: 100, nom: "Radar" };
    expect(lireTrame({ ...BATTEMENT, devant: Array.from({ length: 24 }, () => point) })).toBeDefined();
    expect(lireTrame({ ...BATTEMENT, devant: Array.from({ length: 25 }, () => point) })).toBeUndefined();
    const etape = { nom: "x", lat: 1, lon: 1 };
    expect(sans({ destination: { ...etape, etapes: Array.from({ length: 8 }, () => etape) } })).toBeDefined();
    expect(sans({ destination: { ...etape, etapes: Array.from({ length: 9 }, () => etape) } })).toBeUndefined();
    expect(sans({ virage: { ...TRAME.virage, numeros: Array.from({ length: 5 }, () => "A 1") } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, bras: Array.from({ length: 13 }, () => 0) } })).toBeUndefined();
    const choix = TRAME.itineraires.choix[0];
    expect(sans({ itineraires: { a: T0, choix: [] } })).toBeUndefined();
    expect(sans({ itineraires: { a: T0, choix: Array.from({ length: 5 }, () => choix) } })).toBeDefined();
    expect(sans({ itineraires: { a: T0, choix: Array.from({ length: 6 }, () => choix) } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, numeros: Array.from({ length: 4 }, () => "A 1") } })).toBeDefined();
    expect(sans({ jonction: { ...TRAME.jonction, numeros: Array.from({ length: 5 }, () => "A 1") } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, route: ["N 14"] } })).toBeDefined();
    expect(sans({ jonction: { ...TRAME.jonction, route: ["N 14", "D 915", "A 1"] } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, route: "N 14" } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, numeros: [14] } })).toBeUndefined();
  });

  it("les points devant : les clés permises dépendent de la sorte ; m peut être négatif", () => {
    const d = (p: Record<string, unknown>) => lireTrame({ ...BATTEMENT, devant: [p] });
    for (const t of ["c", "f", "j", "p", "w", "e"]) expect(d({ t, m: -10_000_000, nom: "x" }), t).toBeDefined();
    expect(d({ t: "x", m: 1, nom: "x" })).toBeUndefined();
    expect(d({ t: "c", m: 10_000_001, nom: "x" })).toBeUndefined();
    expect(d({ t: "c", m: -10_000_001, nom: "x" })).toBeUndefined();
    expect(d({ t: "c", m: 1 })).toBeUndefined();
    // Une clé d'une autre sorte fait refuser la trame.
    expect(d({ t: "c", m: 1, nom: "x", prix: 1.5 })).toBeUndefined();
    expect(d({ t: "p", m: 1, nom: "x", long: 10 })).toBeUndefined();
    expect(d({ t: "e", m: 1, nom: "x", lat: 1, lon: 1 })).toBeUndefined();
    expect(d({ t: "j", m: 1, nom: "x", sorte: "rain" })).toBeUndefined();
    expect(d({ t: "w", m: 1, nom: "x", niveau: 1 })).toBeUndefined();
    expect(d({ t: "f", m: 1, nom: "x", conseil: "x" })).toBeUndefined();
    // Croquis 147 : le péage porte son prix (0 à 1000) et s'il est estimé, rien d'autre.
    expect(d({ t: "p", m: 1, nom: "x", prix: 8.4, estime: true })).toBeDefined();
    expect(d({ t: "p", m: 1, nom: "x", prix: 1000.01 })).toBeUndefined();
    expect(d({ t: "p", m: 1, nom: "x", estime: "oui" })).toBeUndefined();
    expect(d({ t: "p", m: 1, nom: "x", lat: 1, lon: 1 })).toBeUndefined();
    // La station : un prix de 0 à 10, la position entière ou pas du tout.
    expect(d({ t: "f", m: 1, nom: "x", prix: 10 })).toBeDefined();
    expect(d({ t: "f", m: 1, nom: "x", prix: 10.01 })).toBeUndefined();
    expect(d({ t: "f", m: 1, nom: "x", lat: 1 })).toBeUndefined();
    expect(d({ t: "f", m: 1, nom: "x", lon: 1 })).toBeUndefined();
    expect(d({ t: "f", m: 1, nom: "x", lat: 1, lon: 1 })).toBeDefined();
    expect(d({ t: "j", m: 1, nom: "x", niveau: 3 })).toBeUndefined();
    expect(d({ t: "j", m: 1, nom: "x", long: -1 })).toBeUndefined();
    expect(d({ t: "w", m: 1, nom: "x", sorte: "grêle" })).toBeUndefined();
  });

  it("nettoie les textes puis les coupe à leur borne, sans jamais les refuser pour leur longueur", () => {
    const lue = sans({ virage: { ...TRAME.virage, texte: "  Tournez\u0007 à\r\ndroite\tici\u0085 ", rue: "a".repeat(100) }, dire: { ...TRAME.dire, texte: `  ${"é".repeat(400)}` } })!;
    const virage = lue.virage as { texte: string; rue: string };
    expect(virage.texte).toBe("Tournez à droite ici");
    expect(virage.rue).toBe("a".repeat(60));
    expect((lue.dire as { texte: string }).texte).toBe("é".repeat(300));
    // Les compléments de la jonction : coupés à 64, 12, 24, 80 et 24 caractères.
    const j = sans({ jonction: { ...TRAME.jonction, codeVoies: "l".repeat(70), sortieNumero: "1".repeat(20), numeros: ["A".repeat(30)], vers: "v".repeat(90), route: ["N".repeat(30), "D 1"] } })!.jonction as Record<string, unknown>;
    expect(j).toMatchObject({ codeVoies: "l".repeat(64), sortieNumero: "1".repeat(12), numeros: ["A".repeat(24)], vers: "v".repeat(80), route: ["N".repeat(24), "D 1"] });
    // Les caractères invisibles et ceux qui retournent le texte (bidi) sont retirés, comme ailleurs sur le site.
    expect(texteNet("Rue\u200B de\u202E l'Essai\u2066\uFEFF\u200F\u2060")).toBe("Rue de l'Essai");
    expect((sans({ route: { rue: "\u202ERue\u200D" } })!.route as { rue: string }).rue).toBe("Rue");
    expect(sans({ dire: { ...TRAME.dire, texte: "\u200B\u202E" } })).toBeUndefined();
    // Coupé sans laisser la moitié d'un caractère double.
    expect((sans({ route: { rue: `${"a".repeat(59)}😀` } })!.route as { rue: string }).rue).toBe("a".repeat(59));
  });

  it("un texte vide une fois nettoyé : obligatoire, la trame est refusée ; facultatif, il vaut absent ; dans une liste, refusée", () => {
    expect(sans({ destination: { nom: " \n ", lat: 1, lon: 1 } })).toBeUndefined();
    expect(sans({ virage: { ...TRAME.virage, texte: "\u0007" } })).toBeUndefined();
    expect(sans({ radar: { m: 1, quoi: "" } })).toBeUndefined();
    expect(sans({ dire: { ...TRAME.dire, texte: "  " } })).toBeUndefined();
    expect(sans({ meteoArrivee: { temp: 7, texte: "" } })).toBeUndefined();
    expect(lireTrame({ ...BATTEMENT, devant: [{ t: "c", m: 1, nom: " " }] })).toBeUndefined();
    expect(sans({ virage: { ...TRAME.virage, numeros: ["D 14", " "] } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, numeros: ["A 15", "\t"] } })).toBeUndefined();
    expect(sans({ jonction: { ...TRAME.jonction, route: ["N 14", ""] } })).toBeUndefined();
    const j = sans({ jonction: { ...TRAME.jonction, codeVoies: " ", sortieNumero: "", vers: "\n" } })!.jonction as Record<string, unknown>;
    expect(Object.keys(j)).not.toContain("codeVoies");
    expect(Object.keys(j)).not.toContain("sortieNumero");
    expect(Object.keys(j)).not.toContain("vers");
    const lue = sans({ virage: { ...TRAME.virage, puis: " ", rue: "", sortie: "\t" }, route: { rue: " ", limite: 50 } })!;
    expect(lue.virage).toEqual({ ...TRAME.virage, puis: undefined, rue: undefined, sortie: undefined });
    expect(Object.keys(lue.virage as object)).not.toContain("puis");
    expect(lue.route).toEqual({ limite: 50 });
  });

  // Croquis 247 : ce qui est signalé sur la route, et les aires.
  const ALERTE = { t: "i", m: 1800, nom: "Accident", id: "a1b2c3", sorte: "accident", long: 400, detail: "voie de droite fermée", retardMin: 14, autreMin: 5, a: T0 - 240_000 };
  const AIRE = { t: "a", m: 12000, nom: "Aire des Tilleuls", prix: 1.789, restos: 2, cafe: "h24", toilettes: true, autoroute: true, lat: 10.4, lon: 20.2 };

  it("prend une alerte et une aire, et rien qui n'est pas à elles", () => {
    const d = (p: unknown) => sans({ devant: [p] });
    expect(d(ALERTE)!.devant).toEqual([ALERTE]);
    expect(d(AIRE)!.devant).toEqual([AIRE]);
    expect(d({ t: "i", m: 1, nom: "Travaux", id: "x", sorte: "travaux" })).toBeDefined();
    expect(d({ t: "a", m: 1, nom: "Aire", lat: 1, lon: 1 })).toBeDefined();
    for (const faux of [
      { ...ALERTE, sorte: "bouchon" }, { ...ALERTE, id: "A/../b" }, { ...ALERTE, id: "" }, { ...ALERTE, id: undefined }, { ...ALERTE, prix: 1 }, { ...ALERTE, retardMin: -1 },
      { ...ALERTE, a: "hier" }, { ...ALERTE, lat: 1, lon: 1 }, { ...AIRE, cafe: "oui" }, { ...AIRE, restos: 51 }, { ...AIRE, prix: 11 }, { ...AIRE, lat: undefined }, { ...AIRE, id: "x" },
    ]) expect(d(faux), JSON.stringify(faux)).toBeUndefined();
  });

  it("sansAlertes : la même trame sans ces points ; une trame qui n'en a pas est rendue telle quelle", () => {
    const t = lireTrame({ ...TRAME, devant: [TRAME.devant[0], ALERTE, AIRE, TRAME.devant[3]] })!;
    expect(sansAlertes(t)).toEqual({ ...TRAME, devant: [TRAME.devant[0], TRAME.devant[3]] });
    const sansRien = lireTrame(TRAME)!;
    expect(sansAlertes(sansRien)).toBe(sansRien);
  });

  it("refuse ce qui n'est pas un objet, et ce qui pèse plus de 8192 octets", () => {
    for (const mauvais of [undefined, null, 3, "x", []]) expect(lireTrame(mauvais)).toBeUndefined();
    const pese = (n: number) => ({ ...BATTEMENT, dire: { id: 1, sorte: "info", texte: "a".repeat(n), a: T0 } });
    const vide = Buffer.byteLength(JSON.stringify(pese(0)));
    expect(lireTrame(pese(GUIDAGE_MAX_OCTETS - vide))).toBeDefined();
    expect(lireTrame(pese(GUIDAGE_MAX_OCTETS - vide + 1))).toBeUndefined();
  });
});

describe("POST /site/app/guidage", () => {
  it("seul un téléphone d'Igor publie ; l'autoradio et la tablette sont refusés (403)", async () => {
    const b = await banc();
    try {
      const car = await b.device("autoradio"), tab = await b.device("tablette");
      expect(await publie(car, TRAME)).toEqual([403, { error: "not allowed" }]);
      expect(await publie(tab, BATTEMENT)).toEqual([403, { error: "not allowed" }]);
    } finally { b.close(); }
  });

  it("va à l'autoradio du même propriétaire, pas à l'émetteur, pas à l'autoradio d'un autre, pas à la tablette", async () => {
    const b = await banc();
    try {
      const tel = await b.device("telephone", "Téléphone"), car = await b.device("autoradio", "Voiture"), autre = await b.device("autoradio", "Autre voiture", "quelqu-un-d-autre");
      const orpheline = await b.device("autoradio", "Sans personne", null), tab = await b.device("tablette");
      await dansLaVoiture(b, tel);
      const ouverts = await Promise.all([car, autre, orpheline, tab, tel].map((d) => d("GET", "/evenements")));
      const flux = ouverts.map((res) => listen(res, 300));
      await wait(40);
      expect(await publie(tel, TRAME)).toEqual([200, { ok: true, recu: 1 }]);
      const [vuCar, vuAutre, vuOrpheline, vuTab, vuTel] = (await Promise.all(flux)).map(guidages);
      expect(vuCar).toEqual([TRAME]);
      expect(vuAutre).toEqual([]);
      expect(vuOrpheline).toEqual([]);
      expect(vuTab).toEqual([]);
      expect(vuTel).toEqual([]);
    } finally { b.close(); }
  });

  it("une alerte ou une aire ne va qu'à l'autoradio qui a dit les lire, en direct comme à l'ouverture", async () => {
    const b = await banc();
    try {
      const tel = await b.device("telephone"), neuf = await b.device("autoradio", "Neuf"), ancien = await b.device("autoradio", "Ancien");
      await dansLaVoiture(b, tel);
      const radar = TRAME.devant[0];
      const trame = { ...TRAME, devant: [radar, { t: "i", m: 900, nom: "Accident", id: "a1", sorte: "accident" }, { t: "a", m: 9000, nom: "Aire", lat: 1, lon: 1 }] };
      const dit = { "x-igor-route": "alertes" };
      const flux = [listen(await neuf("GET", "/evenements", undefined, undefined, undefined, dit), 300), listen(await ancien("GET", "/evenements"), 300)];
      await wait(40);
      expect(await publie(tel, trame)).toEqual([200, { ok: true, recu: 2, alertes: 1 }]);
      const [vuNeuf, vuAncien] = (await Promise.all(flux)).map(guidages);
      expect(vuNeuf).toEqual([trame]);
      expect(vuAncien).toEqual([{ ...trame, devant: [radar] }]);
      // L'en-tête est relu à chaque ouverture : un autoradio revenu à une version d'avant ne reçoit plus ces points.
      expect(guidages(await listen(await neuf("GET", "/evenements"), 120))).toEqual([{ ...trame, devant: [radar] }]);
    } finally { b.close(); }
  });

  it("recu: 0 quand aucun flux d'autoradio n'est ouvert, quand le téléphone n'a pas de propriétaire, ne se laisse pas piloter ou n'est pas dans la voiture", async () => {
    const b = await banc();
    try {
      const tel = await b.device("telephone"), car = await b.device("autoradio"), orphelin = await b.device("telephone", "Orphelin", null);
      // Pas encore dans la voiture : accepté, donné à personne, et rien n'attend l'ouverture d'un flux.
      const ecoute = listen(await car("GET", "/evenements"), 1500);
      await wait(40);
      expect(await publie(tel, TRAME)).toEqual([200, { ok: true, recu: 0 }]);
      await dansLaVoiture(b, orphelin);
      expect(await publie(orphelin, TRAME)).toEqual([200, { ok: true, recu: 0 }]);
      expect(guidages(await listen(await car("GET", "/evenements"), 120))).toEqual([]);
      await dansLaVoiture(b, tel);
      expect(await publie(tel, { ...TRAME, seq: 413 })).toEqual([200, { ok: true, recu: 1 }]);
      expect(guidages(await ecoute)).toEqual([{ ...TRAME, seq: 413 }]);
      // Le flux fermé : plus personne n'affiche, le téléphone le sait.
      await wait(60);
      b.advance(1500);
      expect(await publie(tel, { ...TRAME, seq: 414 })).toEqual([200, { ok: true, recu: 0 }]);
    } finally { b.close(); }
  });

  it("une trame par seconde au plus (429 too soon) ; une trame mal formée est refusée (400) ; plus de 8 Ko, 413", async () => {
    const b = await banc();
    try {
      const tel = await b.device("telephone");
      await dansLaVoiture(b, tel);
      expect((await publie(tel, BATTEMENT))[0]).toBe(200);
      expect(await publie(tel, { ...BATTEMENT, seq: 2 })).toEqual([429, { error: "too soon" }]);
      b.advance(999);
      expect((await publie(tel, { ...BATTEMENT, seq: 2 }))[0]).toBe(429);
      b.advance(1);
      expect((await publie(tel, { ...BATTEMENT, seq: 2 }))[0]).toBe(200);
      b.advance(1000);
      expect(await publie(tel, { ...BATTEMENT, autre: 1 })).toEqual([400, { error: "bad request" }]);
      expect(await publie(tel, [BATTEMENT])).toEqual([400, { error: "bad request" }]);
      expect((await tel("POST", "/guidage", { ...BATTEMENT, x: "a".repeat(GUIDAGE_MAX_OCTETS) })).status).toBe(413);
      // Les autres routes gardent leurs 16 Ko.
      expect((await tel("POST", "/etat", { battery: 1, x: "a".repeat(9 * 1024) })).status).toBe(400);
    } finally { b.close(); }
  });

  it("deux téléphones du même propriétaire : le dernier qui a publié depuis moins de 20 s garde la main (409 pour l'autre)", async () => {
    const b = await banc();
    try {
      const un = await b.device("telephone", "Un"), deux = await b.device("telephone", "Deux"), car = await b.device("autoradio");
      const ailleurs = await b.device("telephone", "Ailleurs", "quelqu-un-d-autre");
      for (const t of [un, deux, ailleurs]) await dansLaVoiture(b, t);
      const ecoute = listen(await car("GET", "/evenements"), 1000);
      await wait(40);
      expect(await publie(un, { ...TRAME, seq: 1 })).toEqual([200, { ok: true, recu: 1 }]);
      expect(await publie(deux, { ...TRAME, seq: 100 })).toEqual([409, { error: "conflict" }]);
      // Le téléphone d'un autre propriétaire n'est pas en concurrence : il publie, pour personne ici.
      expect(await publie(ailleurs, { ...TRAME, seq: 900 })).toEqual([200, { ok: true, recu: 0 }]);
      b.advance(GUIDAGE_FRAIS - 1);
      expect((await publie(deux, { ...TRAME, seq: 101 }))[0]).toBe(409);
      b.advance(1);
      // Le premier s'est tu 20 s : le second prend la main, et c'est au premier d'attendre.
      expect(await publie(deux, { ...TRAME, seq: 102 })).toEqual([200, { ok: true, recu: 1 }]);
      expect(await publie(un, { ...TRAME, seq: 2 })).toEqual([409, { error: "conflict" }]);
      expect(guidages(await ecoute).map((t) => t.seq)).toEqual([1, 102]);
    } finally { b.close(); }
  });

  it("à l'ouverture du flux d'un autoradio : la dernière trame de son propriétaire si elle a moins de 20 s, sinon rien", async () => {
    const b = await banc();
    try {
      const tel = await b.device("telephone"), car = await b.device("autoradio"), autre = await b.device("autoradio", "Autre", "quelqu-un-d-autre"), tab = await b.device("tablette");
      await dansLaVoiture(b, tel);
      expect(await publie(tel, TRAME)).toEqual([200, { ok: true, recu: 0 }]);
      b.advance(GUIDAGE_FRAIS - 1);
      expect(guidages(await listen(await car("GET", "/evenements"), 120))).toEqual([TRAME]);
      for (const d of [autre, tab, tel]) expect(guidages(await listen(await d("GET", "/evenements"), 120))).toEqual([]);
      b.advance(1);
      expect(guidages(await listen(await car("GET", "/evenements"), 120))).toEqual([]);
    } finally { b.close(); }
  });

  it("à l'ouverture, rien si le téléphone a quitté la voiture entre-temps", async () => {
    const b = await banc();
    try {
      const tel = await b.device("telephone"), car = await b.device("autoradio");
      await dansLaVoiture(b, tel);
      expect((await publie(tel, TRAME))[0]).toBe(200);
      expect((await tel("POST", "/declencheur", { nom: "voiture", actif: false, at: T0 })).status).toBe(200);
      expect(guidages(await listen(await car("GET", "/evenements"), 120))).toEqual([]);
    } finally { b.close(); }
  });

  it("le journal ne porte ni coordonnée, ni destination, ni rue, ni phrase", async () => {
    const lignes: string[] = [];
    const b = await banc({ log: (l: string) => lignes.push(l) });
    try {
      const tel = await b.device("telephone"), car = await b.device("autoradio"), deux = await b.device("telephone", "Deux");
      await dansLaVoiture(b, tel);
      await dansLaVoiture(b, deux);
      await publie(tel, TRAME);
      await publie(deux, TRAME);
      await publie(car, TRAME);
      await publie(tel, { ...TRAME, x: 1 });
      const dit = lignes.join("\n");
      expect(dit).toMatch(/REFUSED the guidance/);
      for (const mot of ["Essai", "essai", "10.5", "20.25", "Tournez", "mètres", "Radar"]) expect(dit).not.toContain(mot);
    } finally { b.close(); }
  });
});

describe("où est la voiture : la position du téléphone, redite à la carte sous le rôle de l'autoradio", () => {
  const POSITION = { lat: 10.5, lon: 20.25, accuracy: 8, speed: 13.5, at: T0 };
  async function avecCarte() {
    const dites: Array<Record<string, unknown>> = [];
    const b = await banc({ geo: { enabled: true, position: (p: Record<string, unknown>) => { dites.push(p); } } as never });
    return { b, dites };
  }

  it("téléphone dans la voiture, autoradio du même propriétaire : une seconde fois, sous le rôle et l'identifiant de l'autoradio", async () => {
    const { b, dites } = await avecCarte();
    try {
      const tel = await b.device("telephone"), car = await b.device("autoradio");
      await b.device("autoradio", "Autre", "quelqu-un-d-autre");
      await b.device("autoradio", "Sans personne", null);
      await dansLaVoiture(b, tel);
      expect((await tel("POST", "/position", POSITION)).status).toBe(200);
      expect(dites).toEqual([
        { device: tel.id, role: "telephone", lat: 10.5, lon: 20.25, at: T0, speed: 13.5 },
        { device: car.id, role: "autoradio", lat: 10.5, lon: 20.25, at: T0, speed: 13.5 },
      ]);
    } finally { b.close(); }
  });

  it("hors de la voiture, sans propriétaire, ou sans autoradio du même propriétaire : une seule fois, sous son propre rôle", async () => {
    const { b, dites } = await avecCarte();
    try {
      const tel = await b.device("telephone"), orphelin = await b.device("telephone", "Orphelin", null), seul = await b.device("telephone", "Seul", "personne-sans-voiture");
      await b.device("autoradio");
      // Pas dans la voiture.
      expect((await tel("POST", "/position", POSITION)).status).toBe(200);
      await dansLaVoiture(b, orphelin);
      await dansLaVoiture(b, seul);
      expect((await orphelin("POST", "/position", POSITION)).status).toBe(200);
      expect((await seul("POST", "/position", POSITION)).status).toBe(200);
      expect(dites.map((p) => [p.device, p.role])).toEqual([[tel.id, "telephone"], [orphelin.id, "telephone"], [seul.id, "telephone"]]);
      // Le déclencheur éteint : la voiture reste où elle était.
      await dansLaVoiture(b, tel);
      b.advance(5000);
      expect((await tel("POST", "/declencheur", { nom: "voiture", actif: false, at: T0 })).status).toBe(200);
      expect((await tel("POST", "/position", POSITION)).status).toBe(200);
      expect(dites.filter((p) => p.role === "autoradio")).toEqual([]);
    } finally { b.close(); }
  });
});

describe("les gestes du trajet, par la télécommande", () => {
  it("sont dans la liste de l'autoradio, demandent la capacité « telecommande », et vérifient leurs arguments strictement", () => {
    for (const nom of ["trajet_aller", "trajet_etape", "trajet_choisir", "trajet_arreter", "trajet_carte", "trajet_ouvrir", "trajet_etapes", "trajet_contourner"] as const) {
      expect(TRAJET_ACTIONS).toContain(nom);
      expect(REMOTE_ACTIONS).toContain(nom);
      expect(ACTIONS[nom].capacite).toBe("telecommande");
    }
    const lieu = { lat: 10.5, lon: 20.25, nom: "Place d'essai" };
    for (const nom of ["trajet_aller", "trajet_etape"] as const) {
      const a = ACTIONS[nom].arguments;
      expect(a.safeParse(lieu)).toMatchObject({ success: true, data: lieu });
      expect(a.safeParse({ ...lieu, nom: " Place\u0007 d'essai\n" })).toMatchObject({ success: true, data: lieu });
      expect(a.safeParse({ ...lieu, lat: 90.1 }).success).toBe(false);
      expect(a.safeParse({ ...lieu, lon: -180.1 }).success).toBe(false);
      expect(a.safeParse({ ...lieu, lat: "10.5" }).success).toBe(false);
      expect(a.safeParse({ ...lieu, nom: "" }).success).toBe(false);
      expect(a.safeParse({ ...lieu, nom: "a".repeat(61) }).success).toBe(false);
      expect(a.safeParse({ ...lieu, nom: ` ${"a".repeat(60)} ` }).success).toBe(true);
      expect(a.safeParse({ ...lieu, nom: " \n" }).success).toBe(false);
      expect(a.safeParse({ ...lieu, nom: null }).success).toBe(false);
      expect(a.safeParse({ lat: 1, lon: 1 }).success).toBe(false);
      expect(a.safeParse({ ...lieu, via: [] }).success).toBe(false);
    }
    const k = ACTIONS.trajet_contourner.arguments;
    expect(k.safeParse({ id: "a1b2c3" }).success).toBe(true);
    expect(k.safeParse({ id: "a1b2c3", garder: true }).success).toBe(true);
    expect(k.safeParse({ id: "a1b2c3", garder: false }).success).toBe(false);
    for (const faux of [{}, { id: "" }, { id: "A1" }, { id: "a".repeat(25) }, { id: 3 }, { id: "a1", lat: 1 }]) expect(k.safeParse(faux).success).toBe(false);
    const c = ACTIONS.trajet_choisir.arguments;
    expect(c.safeParse({ a: T0, n: 0 }).success).toBe(true);
    expect(c.safeParse({ a: T0, n: 4 }).success).toBe(true);
    expect(c.safeParse({ a: T0, n: 5 }).success).toBe(false);
    expect(c.safeParse({ a: T0, n: -1 }).success).toBe(false);
    expect(c.safeParse({ a: T0, n: 0.5 }).success).toBe(false);
    expect(c.safeParse({ a: 10_000_000_000_000, n: 0 }).success).toBe(false);
    expect(c.safeParse({ a: "1", n: 0 }).success).toBe(false);
    expect(c.safeParse({ n: 0 }).success).toBe(false);
    expect(ACTIONS.trajet_arreter.arguments.safeParse({}).success).toBe(true);
    expect(ACTIONS.trajet_arreter.arguments.safeParse({ tout: true }).success).toBe(false);
    // La couleur de la carte de l'écran déporté, choisie dans les réglages de l'autoradio.
    const t = ACTIONS.trajet_carte.arguments;
    expect(t.safeParse({ theme: "heure" }).success).toBe(true);
    expect(t.safeParse({ theme: "noir" }).success).toBe(true);
    expect(t.safeParse({ theme: "rose" }).success).toBe(false);
    expect(t.safeParse({}).success).toBe(false);
    expect(t.safeParse({ theme: "noir", en_plus: 1 }).success).toBe(false);
    // Croquis 144 : rouvrir la carte du téléphone (Explorer fermé pendant un guidage), sans argument.
    expect(ACTIONS.trajet_ouvrir.arguments.safeParse({}).success).toBe(true);
    expect(ACTIONS.trajet_ouvrir.arguments.safeParse({ ecran: "plein" }).success).toBe(false);
    // Croquis 152 : l'ordre des étapes, ou l'ordre automatique.
    const e = ACTIONS.trajet_etapes.arguments;
    expect(e.safeParse({ n: 3, ordre: [2, 0, 1] }).success).toBe(true);
    expect(e.safeParse({ n: 2, auto: true }).success).toBe(true);
    expect(e.safeParse({ n: 2, ordre: [1, 1] }).success).toBe(false);
    expect(e.safeParse({ n: 2, ordre: [2, 0] }).success).toBe(false);
    expect(e.safeParse({ n: 4, ordre: [0] }).success).toBe(false);
    expect(e.safeParse({ n: 2, ordre: ["1", 0] }).success).toBe(false);
    expect(e.safeParse({ n: 2, auto: false }).success).toBe(false);
    expect(e.safeParse({ n: 2, auto: true, ordre: [0, 1] }).success).toBe(false);
    expect(e.safeParse({ n: 2, ordre: [0, 1], via: 1 }).success).toBe(false);
  });

  it("vont au téléphone du MÊME propriétaire, celui qui est dans la voiture ; jamais à celui d'un autre", async () => {
    const b = await banc();
    try {
      const tel = await b.device("telephone", "Téléphone"), car = await b.device("autoradio", "Voiture");
      const etranger = await b.device("telephone", "Étranger", "quelqu-un-d-autre"), carOrpheline = await b.device("autoradio", "Sans personne", null);
      await dansLaVoiture(b, tel);
      // L'étranger est vu en dernier, dans une voiture lui aussi, son flux ouvert : il ne reçoit rien.
      await dansLaVoiture(b, etranger);
      const chezLui = listen(await etranger("GET", "/evenements"), 400);
      const flux = await tel("GET", "/evenements");
      const reader = flux.body!.getReader();
      await wait(40);
      const lieu = { lat: 10.5, lon: 20.25, nom: "Place d'essai" };
      const demande = car("POST", "/telecommande", { nom: "trajet_aller", arguments: lieu });
      let text = "";
      while (!/event: action/.test(text)) text += new TextDecoder().decode((await reader.read()).value);
      const action = JSON.parse(/event: action\ndata: (.*)\n/.exec(text)![1]) as { id: string; nom: string; arguments: unknown };
      expect([action.nom, action.arguments]).toEqual(["trajet_aller", lieu]);
      expect((await tel("POST", "/reponse", { id: action.id, ok: true, resultat: {} })).status).toBe(200);
      expect(await (await demande).json()).toEqual({ ok: true, resultat: {} });
      reader.cancel().catch(() => {});
      expect(await chezLui).not.toMatch(/event: action/);
      // Des arguments mal formés ne partent pas.
      expect(await (await car("POST", "/telecommande", { nom: "trajet_choisir", arguments: { a: T0, n: 9 } })).json()).toMatchObject({ ok: false, erreur: "invalide" });
      // Un autoradio dont personne ne répond : aucun téléphone n'est « le sien ».
      expect(await (await carOrpheline("POST", "/telecommande", { nom: "trajet_arreter", arguments: {} })).json()).toEqual({ ok: false, erreur: "hors_ligne" });
    } finally { b.close(); }
  });
});
