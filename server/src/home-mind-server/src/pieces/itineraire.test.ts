import { describe, expect, it } from "vitest";
import { reconnaitreTrajet, resoudreItineraire, type GeoItineraire } from "./itineraire.js";
import { resoudre } from "./resolveurs.js";
import "./resolveurs-base.js";
import { transportsRealiste } from "./itineraire-fixture.js";

// Des lieux publics seulement : la « maison » des essais est la place de la République, à Paris.
const MAISON = { lat: 48.8675, lon: 2.3638 };
const ORLEANS = { name: "Porte d'Orléans", address: "Paris", lat: 48.8233, lon: 2.3258 };

interface Appel { method: string; path: string; body: Record<string, unknown>; maxAnswer?: number }
function faux(reponses: Array<{ status?: number; body: unknown } | "panne">, enabled = true): { geo: GeoItineraire; appels: Appel[] } {
  const appels: Appel[] = [];
  let i = 0;
  const geo: GeoItineraire = {
    enabled,
    internal: async (method, path, _who, body, o) => {
      appels.push({ method, path, body: (body ?? {}) as Record<string, unknown>, ...(o?.maxAnswer ? { maxAnswer: o.maxAnswer } : {}) });
      const r = reponses[Math.min(i++, reponses.length - 1)];
      if (r === "panne") throw new Error("off");
      return { status: r.status ?? 200, body: r.body };
    },
  };
  return { geo, appels };
}
const recherche = (...results: unknown[]) => ({ body: { ok: true, source: "tomtom", results } });

const RER_J = {
  enabled: true, ok: true, source: "here",
  route: {
    mode: "transit", dep_time: "2026-12-13T14:02:00+01:00", duration: 1500,
    legs: [
      { mode: "pedestrian", kind: "à pied", duration: 240, coords: [[2.3638, 48.8675], [2.3640, 48.8680]], from: "", to: "Gare Saint-Lazare", color: "", line: "" },
      { mode: "cityTrain", kind: "RER", line: "J", color: "#CEC73D", duration: 900, coords: [[2.3250, 48.8760], [2.2900, 48.9000]], from: "Gare Saint-Lazare", to: "Pontoise", departure: { name: "Gare Saint-Lazare" }, arrival: { name: "Pontoise" } },
      { mode: "pedestrian", kind: "à pied", duration: 330, coords: [[2.2900, 48.9000], [2.2905, 48.9003]], from: "Pontoise", to: "", color: "", line: "" },
    ],
  },
};

describe("reconnaitreTrajet (niveau 1, sans modèle)", () => {
  it("de chez moi jusqu'à un lieu : la maison, et le lieu avec ses accents et sa casse", () => {
    expect(reconnaitreTrajet("quel est mon trajet de chez moi jusqu'à Porte d'Orléans")).toEqual({ de: "maison", a: { recherche: "Porte d'Orléans" } });
  });
  it("d'un lieu à un autre, avec le mode dit", () => {
    expect(reconnaitreTrajet("Comment aller de Gare de Lyon à Châtelet en voiture ?")).toEqual({ de: { recherche: "Gare de Lyon" }, a: { recherche: "Châtelet" }, mode: "voiture" });
    expect(reconnaitreTrajet("itinéraire de la maison à la gare du Nord à pied")).toEqual({ de: "maison", a: { recherche: "la gare du Nord" }, mode: "pied" });
  });
  it("sans départ : la maison", () => {
    expect(reconnaitreTrajet("itinéraire jusqu'à la gare Saint-Lazare")).toEqual({ de: "maison", a: { recherche: "la gare Saint-Lazare" } });
    expect(reconnaitreTrajet("comment aller à Nation ?")).toEqual({ de: "maison", a: { recherche: "Nation" } });
  });
  it("une autre demande n'est jamais un trajet", () => {
    expect(reconnaitreTrajet("allume le salon")).toBeUndefined();
    expect(reconnaitreTrajet("quelle est la météo")).toBeUndefined();
    expect(reconnaitreTrajet("mon trajet de ce matin")).toBeUndefined();
    expect(reconnaitreTrajet("trajet")).toBeUndefined();
    expect(reconnaitreTrajet("")).toBeUndefined();
    expect(reconnaitreTrajet("allume la lumière de chez moi à la cuisine")).toBeUndefined();
  });
  it("les phrases de la maison qui ressemblent à un trajet n'en sont pas un", () => {
    expect(reconnaitreTrajet("le trajet est bloqué à cause du tram")).toBeUndefined();
    expect(reconnaitreTrajet("allume la lumière du trajet à la cave")).toBeUndefined();
    expect(reconnaitreTrajet("comment j'irais mieux à la cuisine")).toBeUndefined();
    expect(reconnaitreTrajet("comment je vais mieux")).toBeUndefined();
    expect(reconnaitreTrajet("éteins la lumière, comment aller à la cave")).toBeUndefined();
  });
  it("un verbe d'état dans la destination : ce n'est pas une demande", () => {
    expect(reconnaitreTrajet("est-ce que le trajet à pied est long")).toBeUndefined();
    expect(reconnaitreTrajet("le trajet à Lyon est bloqué")).toBeUndefined();
  });
  it("« l'Est » ou « Paris-Est » dans un nom de lieu n'est pas un verbe", () => {
    expect(reconnaitreTrajet("comment aller à la gare de l'Est")).toEqual({ de: "maison", a: { recherche: "la gare de l'Est" } });
    expect(reconnaitreTrajet("comment aller à Paris-Est")).toEqual({ de: "maison", a: { recherche: "Paris-Est" } });
  });
  it("une interpellation ou une salutation en tête est retirée", () => {
    expect(reconnaitreTrajet("bonjour, comment aller à Lyon")).toEqual({ de: "maison", a: { recherche: "Lyon" } });
    expect(reconnaitreTrajet("Igor, comment aller à Lyon ?")).toEqual({ de: "maison", a: { recherche: "Lyon" } });
    expect(reconnaitreTrajet("dis Igor, comment aller à Lyon")).toEqual({ de: "maison", a: { recherche: "Lyon" } });
    expect(reconnaitreTrajet("salut, itinéraire jusqu'à Nation")).toEqual({ de: "maison", a: { recherche: "Nation" } });
  });
  it("« pour demain » coupe la destination, « depuis chez moi » en est retiré", () => {
    expect(reconnaitreTrajet("trajet jusqu'à Lyon pour demain")).toEqual({ de: "maison", a: { recherche: "Lyon" } });
    expect(reconnaitreTrajet("comment aller à Lyon pour ce soir")).toEqual({ de: "maison", a: { recherche: "Lyon" } });
    expect(reconnaitreTrajet("comment aller à Lyon depuis chez moi")).toEqual({ de: "maison", a: { recherche: "Lyon" } });
    expect(reconnaitreTrajet("itinéraire jusqu'à Lyon depuis la maison en voiture")).toEqual({ de: "maison", a: { recherche: "Lyon" }, mode: "voiture" });
  });
  it("une adresse garde son « de » ; la destination s'arrête aux mots de temps", () => {
    expect(reconnaitreTrajet("comment aller au 12 rue de la Paix à Paris")).toEqual({ de: "maison", a: { recherche: "12 rue de la Paix à Paris" } });
    expect(reconnaitreTrajet("comment je vais à l'école demain")).toEqual({ de: "maison", a: { recherche: "l'école" } });
    expect(reconnaitreTrajet("itinéraire jusqu'à la gare du Nord ce soir")).toEqual({ de: "maison", a: { recherche: "la gare du Nord" } });
    expect(reconnaitreTrajet("trajet jusqu'à Nation à 8 h")).toEqual({ de: "maison", a: { recherche: "Nation" } });
    expect(reconnaitreTrajet("peux-tu me dire comment aller à Nation")).toEqual({ de: "maison", a: { recherche: "Nation" } });
  });
});

describe("resoudreItineraire", () => {
  it("transports : marche, RER J, marche → 3 tracés, minutes sommées, rien de la maison dans la phrase", async () => {
    const { geo, appels } = faux([recherche(ORLEANS), { body: RER_J }]);
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "Porte d'Orléans" } }, geo, MAISON);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = r.donnees;
    expect(d.tracé).toHaveLength(3);
    expect(d.tracé.map((t) => t.pied)).toEqual([true, false, true]);
    expect(d.tracé[1].couleur).toBe("#CEC73D");
    expect(d.tracé[0].coords[0]).toEqual([2.364, 48.868]);
    expect(d.etapes).toMatchObject([
      { mode: "à pied", de: "Maison", a: "Gare Saint-Lazare", minutes: 4 },
      { mode: "RER", ligne: "J", couleur: "#CEC73D", de: "Gare Saint-Lazare", a: "Pontoise", minutes: 15 },
      { mode: "à pied", de: "Pontoise", a: "Porte d'Orléans", minutes: 6 },
    ]);
    expect(d.minutes).toBe(25);
    expect(d.depart).toBe(Date.parse("2026-12-13T14:02:00+01:00"));
    expect(d.repli).toBeUndefined();
    expect(appels[0]).toMatchObject({ method: "POST", path: "/geo/call/car_search" });
    expect(appels[0].body.query).toBe("Porte d'Orléans");
    expect(appels[1]).toMatchObject({ method: "POST", path: "/geo/call/route" });
    expect(appels[1].body).toMatchObject({ from: [48.868, 2.364], to: [ORLEANS.lat, ORLEANS.lon], mode: "transit" });
  });

  it("sans clé HERE, sur 5 km : un nouvel appel en voiture, et le repli le dit", async () => {
    const voiture = { enabled: true, ok: true, route: { mode: "car", duration: 900, distance: 5200, coords: [[2.3638, 48.8675], [2.3258, 48.8233]] } };
    const { geo, appels } = faux([recherche(ORLEANS), { body: { enabled: false, ok: false, error: "transports en commun : clé HERE absente" } }, { body: voiture }]);
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "Porte d'Orléans" } }, geo, MAISON);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(appels).toHaveLength(3);
    expect(appels[2].body.mode).toBe("car");
    expect(r.donnees.repli).toBe("Pas d'horaires de transports : voici le trajet en voiture");
    expect(r.donnees.minutes).toBe(15);
    expect(r.donnees.tracé).toMatchObject([{ pied: false }]);
  });

  it("transports en échec pour une autre raison (plafond, service) : repli à pied sous 2 km, sinon en voiture", async () => {
    const proche = { name: "Gare de l'Est", lat: 48.877, lon: 2.359 };
    const pied = { enabled: true, ok: true, route: { mode: "pedestrian", duration: 600, coords: [[2.3638, 48.8675], [2.359, 48.877]] } };
    const a = faux([recherche(proche), { body: { enabled: true, ok: false, error: "plafond HERE atteint" } }, { body: pied }]);
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "Gare de l'Est" } }, a.geo, MAISON);
    expect(a.appels[2].body.mode).toBe("pedestrian");
    expect(r.ok && r.donnees).toMatchObject({ mode: "pied", repli: "Pas d'horaires de transports : voici le trajet à pied" });
    const voiture = { enabled: true, ok: true, route: { mode: "car", duration: 900, coords: [[2.3638, 48.8675], [2.3258, 48.8233]] } };
    const b = faux([recherche(ORLEANS), { status: 502, body: { error: "x" } }, { body: voiture }]);
    const r2 = await resoudreItineraire({ de: "maison", a: { recherche: "Porte d'Orléans" } }, b.geo, MAISON);
    expect(b.appels[2].body.mode).toBe("car");
    expect(r2.ok && r2.donnees.mode).toBe("voiture");
  });

  it("une exception du relais pendant les transports (délai, réponse trop grosse) : le même repli qu'une panne", async () => {
    const voiture = { enabled: true, ok: true, route: { mode: "car", duration: 900, coords: [[2.3638, 48.8675], [2.3258, 48.8233]] } };
    const appels: string[] = [];
    let n = 0;
    const geo: GeoItineraire = {
      enabled: true,
      internal: async (_m, path, _w, body) => {
        appels.push(path + ((body as { mode?: string })?.mode ?? ""));
        if (path.endsWith("car_search")) return { status: 200, body: { results: [ORLEANS] } };
        if (n++ === 0) throw new Error("too large");
        return { status: 200, body: voiture };
      },
    };
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "Porte d'Orléans" } }, geo, MAISON);
    expect(r.ok && r.donnees.mode).toBe("voiture");
    expect(appels[2]).toBe("/geo/call/routecar");
  });

  it("« aucun itinéraire » est un trajet introuvable : pas de repli", async () => {
    const { geo, appels } = faux([recherche(ORLEANS), { body: { enabled: true, ok: false, error: "Aucun itinéraire trouvé" } }]);
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "Porte d'Orléans" } }, geo, MAISON);
    expect(r.ok).toBe(false);
    expect(appels).toHaveLength(2);
  });

  it("aucun trajet en transports trouvé : pas de repli, une erreur", async () => {
    const { geo, appels } = faux([recherche(ORLEANS), { body: { enabled: true, ok: false, error: "pas de transports en commun pour ce trajet" } }]);
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "Porte d'Orléans" } }, geo, MAISON);
    expect(r.ok).toBe(false);
    expect(appels).toHaveLength(2);
  });

  it("sans clé HERE, sous 2 km : à pied", async () => {
    const proche = { name: "Gare de l'Est", lat: 48.877, lon: 2.359 };
    const pied = { enabled: true, ok: true, route: { mode: "pedestrian", duration: 600, distance: 700, coords: [[2.3638, 48.8675], [2.359, 48.877]] } };
    const { geo, appels } = faux([recherche(proche), { body: { enabled: false, ok: false, error: "x" } }, { body: pied }]);
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "Gare de l'Est" } }, geo, MAISON);
    expect(appels[2].body.mode).toBe("pedestrian");
    expect(r.ok && r.donnees.repli).toBe("Pas d'horaires de transports : voici le trajet à pied");
    expect(r.ok && r.donnees.tracé[0].pied).toBe(true);
  });

  it("le biais de la recherche est arrondi à 0,01° ; la maison exacte n'y va pas", async () => {
    const { geo, appels } = faux([recherche(ORLEANS), { body: RER_J }]);
    await resoudreItineraire({ de: "maison", a: { recherche: "Porte d'Orléans" } }, geo, { lat: 48.867512, lon: 2.363849 });
    expect(appels[0].body).toMatchObject({ latitude: 48.87, longitude: 2.36 });
  });

  it("une réponse de transports réaliste (5 options, plus de 64 Ko) est lue avec un plafond d'1 Mo ; minutes = trip_s", async () => {
    const gros = transportsRealiste();
    expect(JSON.stringify(gros).length).toBeGreaterThan(64 * 1024);
    const { geo, appels } = faux([recherche(ORLEANS), { body: gros }]);
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "Porte d'Orléans" } }, geo, MAISON);
    expect(appels[1].maxAnswer).toBe(1024 * 1024);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.donnees.tracé).toHaveLength(4);
    expect(r.donnees.tracé.every((t) => t.coords.length <= 300)).toBe(true);
    expect(r.donnees.minutes).toBe(39);
    expect(r.donnees.etapes.map((e) => e.minutes)).toEqual([4, 11, 15, 6]);
  });

  it("un nom de lieu venu du service est coupé à 60 caractères dans l'erreur donnée au modèle", async () => {
    const long = "Z".repeat(200);
    const { geo } = faux([recherche({ name: long + "1", lat: 48.8675, lon: 2.3638 }, { name: long + "2", lat: 48.8678, lon: 2.3641 })]);
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "Z" } }, geo, MAISON);
    expect(!r.ok && r.erreur.length).toBeLessThan(400);
    expect(!r.ok && r.erreur).not.toContain("Z".repeat(61));
  });

  it("le mode voiture demandé : un seul appel de trajet, sans repli", async () => {
    const voiture = { enabled: true, ok: true, route: { mode: "car", duration: 900, coords: [[2.3638, 48.8675], [2.3258, 48.8233]] } };
    const { geo, appels } = faux([recherche(ORLEANS), { body: voiture }]);
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "Porte d'Orléans" }, mode: "voiture" }, geo, MAISON);
    expect(appels.map((a) => a.path)).toEqual(["/geo/call/car_search", "/geo/call/route"]);
    expect(r.ok && r.donnees.repli).toBeUndefined();
  });

  it("deux lieux proches de noms différents : « plusieurs lieux » (le modèle posera une question)", async () => {
    const { geo, appels } = faux([recherche({ name: "République (métro)", lat: 48.8675, lon: 2.3638 }, { name: "République (tram)", lat: 48.8678, lon: 2.3641 })]);
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "République" } }, geo, MAISON);
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.erreur).toMatch(/^Plusieurs lieux/);
    expect(!r.ok && r.erreur).toContain("République (tram)");
    expect(appels).toHaveLength(1);
  });

  it("le premier résultat qui porte exactement le nom dit n'est pas ambigu ; deux lieux éloignés non plus", async () => {
    const route = { enabled: true, ok: true, route: { mode: "transit", legs: [{ mode: "subway", kind: "métro", line: "1", color: "#FFCD00", duration: 600, coords: [[2.36, 48.86], [2.37, 48.87]], from: "A", to: "B" }] } };
    const a = faux([recherche({ name: "Nation", lat: 48.848, lon: 2.396 }, { name: "Nation (tram)", lat: 48.849, lon: 2.397 }), { body: route }]);
    expect((await resoudreItineraire({ de: "maison", a: { recherche: "Nation" } }, a.geo, MAISON)).ok).toBe(true);
    const b = faux([recherche({ name: "Saint-Denis", lat: 48.93, lon: 2.35 }, { name: "Saint-Denis (Réunion)", lat: -20.88, lon: 55.45 }), { body: route }]);
    expect((await resoudreItineraire({ de: "maison", a: { recherche: "Denis" } }, b.geo, MAISON)).ok).toBe(true);
  });

  it("aucun lieu, igor-geo muet ou éteint, maison inconnue : une erreur claire, jamais une exception", async () => {
    expect((await resoudreItineraire({ de: "maison", a: { recherche: "Nulle part" } }, faux([recherche()]).geo, MAISON)).ok).toBe(false);
    expect((await resoudreItineraire({ de: "maison", a: { recherche: "X" } }, faux(["panne"]).geo, MAISON)).ok).toBe(false);
    expect((await resoudreItineraire({ de: "maison", a: { recherche: "X" } }, faux([{ status: 502, body: { error: "x" } }]).geo, MAISON)).ok).toBe(false);
    expect((await resoudreItineraire({ de: "maison", a: { recherche: "X" } }, faux([recherche(ORLEANS)], false).geo, MAISON)).ok).toBe(false);
    expect((await resoudreItineraire({ de: "maison", a: { recherche: "X" } }, faux([recherche(ORLEANS)]).geo, undefined)).ok).toBe(false);
  });

  it("un lieu par son identifiant (places/info)", async () => {
    const route = { enabled: true, ok: true, route: { mode: "transit", legs: [{ mode: "subway", kind: "métro", line: "4", duration: 600, coords: [[2.36, 48.86], [2.37, 48.87]], from: "A", to: "B" }] } };
    const { geo, appels } = faux([{ body: { ok: true, place: { id: "n123", lat: 48.8233, lon: 2.3258, name: "Porte d'Orléans" } } }, { body: route }]);
    const r = await resoudreItineraire({ de: "maison", a: { lieu: "n123" } }, geo, MAISON);
    expect(r.ok).toBe(true);
    expect(appels[0]).toMatchObject({ method: "GET", path: "/geo/places/info?id=n123" });
  });

  it("le tracé est allégé et arrondi (rien au-delà de ce que le dessin exige)", async () => {
    const coords = Array.from({ length: 2000 }, (_, i) => [2.3 + i * 0.000012345678, 48.8 + i * 0.00001234567]);
    const voiture = { enabled: true, ok: true, route: { mode: "car", duration: 900, coords } };
    const { geo } = faux([recherche(ORLEANS), { body: voiture }]);
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "x" }, mode: "voiture" }, geo, MAISON);
    expect(r.ok && r.donnees.tracé[0].coords.length).toBeLessThanOrEqual(300);
    expect(r.ok && r.donnees.tracé[0].coords[0].every((v) => Math.abs(v * 1e5 - Math.round(v * 1e5)) < 1e-6)).toBe(true);
  });
});

describe("la pièce explorer avec un itinéraire", () => {
  const ctx = (geo?: GeoItineraire) => ({
    ecran: "mur" as const, lisible: () => true, now: () => 0, geoNiveau: "carte" as const, ...(geo ? { geo } : {}),
    etats: async () => [{ entity_id: "zone.home", state: "zoning", attributes: { latitude: MAISON.lat, longitude: MAISON.lon } }],
  });

  it("le résolveur rend les données du trajet et un résumé sans coordonnées", async () => {
    const { geo } = faux([recherche(ORLEANS), { body: RER_J }]);
    const r = await resoudre("explorer", { centre: "maison", itineraire: { de: "maison", a: { recherche: "Porte d'Orléans" } } }, ctx(geo));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.donnees.itineraire).toMatchObject({ minutes: 25 });
    expect(r.resume).toContain("25 min");
    expect(r.resume).not.toMatch(/48\.\d|2\.3\d/);
  });

  it("une erreur du trajet est rendue au modèle", async () => {
    const r = await resoudre("explorer", { centre: "maison", itineraire: { de: "maison", a: { recherche: "X" } } }, ctx());
    expect(r.ok).toBe(false);
  });

  it("sans itinéraire, la carte est comme avant", async () => {
    const r = await resoudre("explorer", { centre: "maison" }, ctx());
    expect(r.ok && r.donnees.itineraire).toBeUndefined();
  });
});

describe("la position de la maison part arrondie (M-2)", () => {
  it("le départ du trajet est au millième de degré, jamais la position exacte", async () => {
    const exacte = { lat: 48.867512, lon: 2.363847 };
    const { geo, appels } = faux([recherche(ORLEANS), { body: RER_J }]);
    await resoudreItineraire({ de: "maison", a: { recherche: "Porte d'Orléans" } }, geo, exacte);
    const from = (appels[1].body as { from: number[] }).from;
    expect(from).toEqual([48.868, 2.364]);
    expect(JSON.stringify(appels)).not.toMatch(/48\.867512|2\.363847/);
  });
});

describe("le point de départ du tracé garde la précision arrondie (M-2)", () => {
  it("un tracé qui part de la maison commence au point arrondi, même si le service rend la position exacte", async () => {
    const voiture = { enabled: true, ok: true, route: { mode: "car", duration: 900, coords: [[2.363847, 48.867512], [2.35, 48.86], [2.3258, 48.8233]] } };
    const { geo } = faux([recherche(ORLEANS), { body: voiture }]);
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "x" }, mode: "voiture" }, geo, { lat: 48.867512, lon: 2.363847 });
    expect(r.ok && r.donnees.tracé[0].coords[0]).toEqual([2.364, 48.868]);
    expect(r.ok && r.donnees.tracé[0].coords[2]).toEqual([2.3258, 48.8233]);
  });

  it("un départ nommé n'est pas arrondi (ce n'est pas la maison)", async () => {
    const voiture = { enabled: true, ok: true, route: { mode: "car", duration: 900, coords: [[2.363847, 48.867512], [2.3258, 48.8233]] } };
    const { geo } = faux([recherche({ name: "Gare", lat: 48.867512, lon: 2.363847 }), recherche(ORLEANS), { body: voiture }]);
    const r = await resoudreItineraire({ de: { recherche: "Gare" }, a: { recherche: "x" }, mode: "voiture" }, geo, MAISON);
    expect(r.ok && r.donnees.tracé[0].coords[0]).toEqual([2.36385, 48.86751]);
  });
});

describe("un trajet entier tient dans 20 s (M-3)", () => {
  it("passé le délai : « igor-geo met trop de temps », et plus aucun appel ne part", async () => {
    const appels: string[] = [];
    const geo: GeoItineraire = {
      enabled: true,
      internal: (_m, path) => {
        appels.push(path);
        return new Promise((resolve) => setTimeout(() => resolve({ status: 200, body: { ok: true, results: [ORLEANS] } }), 80));
      },
    };
    const r = await resoudreItineraire({ de: "maison", a: { recherche: "Porte d'Orléans" } }, geo, MAISON, 30);
    expect(r).toEqual({ ok: false, erreur: "igor-geo met trop de temps" });
    await new Promise((r2) => setTimeout(r2, 200));
    expect(appels).toEqual(["/geo/call/car_search"]);
  });

  it("le délai par défaut est de 20 s", async () => {
    const { DELAI_TRAJET_MS } = await import("./itineraire.js");
    expect(DELAI_TRAJET_MS).toBe(20_000);
  });
});

describe("le droit geo du rôle (I-2)", () => {
  const ctxNiveau = (geoNiveau?: "none" | "carte" | "tout", geo?: GeoItineraire) => ({
    ecran: "mur" as const, lisible: () => true, now: () => 0, ...(geoNiveau ? { geoNiveau } : {}), ...(geo ? { geo } : {}),
    etats: async () => [{ entity_id: "zone.home", state: "zoning", attributes: { latitude: MAISON.lat, longitude: MAISON.lon } }],
  });
  const REF = { centre: "maison", itineraire: { de: "maison", a: { recherche: "Porte d'Orléans" } } };

  it("geo none ou niveau inconnu : refus, aucun appel à igor-geo", async () => {
    for (const niveau of ["none", undefined] as const) {
      const { geo, appels } = faux([recherche(ORLEANS), { body: RER_J }]);
      const r = await resoudre("explorer", REF, ctxNiveau(niveau, geo));
      expect(r).toEqual({ ok: false, erreur: "Les trajets ne sont pas ouverts à cet appareil" });
      expect(appels).toEqual([]);
    }
  });

  it("carte et tout : le trajet est calculé", async () => {
    for (const niveau of ["carte", "tout"] as const) {
      const { geo } = faux([recherche(ORLEANS), { body: RER_J }]);
      expect((await resoudre("explorer", REF, ctxNiveau(niveau, geo))).ok).toBe(true);
    }
  });

  it("le contexte d'un tour porte le niveau du rôle (DemandePieces.geo)", async () => {
    const { contexteDuTour } = await import("./demande.js");
    const base = { ecran: "mur" as const, types: ["explorer" as const], acteur: { porte: "mur" as const, personne: "maison", role: "mur", appareil: "m" }, droits: { peutAppeler: () => false, son: false } };
    expect(contexteDuTour({ ...base, geo: "carte" }, {}).geoNiveau).toBe("carte");
    expect(contexteDuTour(base, {}).geoNiveau).toBeUndefined();
  });
});
