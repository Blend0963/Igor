/**
 * Explorer sur le PC (`igor-fenetre explorer`) : la carte, les lieux, le trajet. Réservé au PC ADMINISTRATEUR.
 *
 *   GET  /bureau/explorer/carte      → { token, style }                    le jeton PUBLIC de Mapbox (pk.), jamais un autre
 *   POST /bureau/explorer/chercher   { q, lat, lon } → { lieux: Lieu[] }     lat, lon : le centre de la carte regardée
 *   POST /bureau/explorer/autour     { famille, lat, lon, rayon } → { lieux: Lieu[] }
 *   POST /bureau/explorer/fiche      { id } → { horaires, telephone, adresse }
 *   POST /bureau/explorer/trajet     { lat, lon, nom } → { depart: {lat, lon, a}, modes: ModeCalcule[] }
 *   GET  /bureau/explorer/reperes    → { maison, travail, voiture, lieux }   ce que la personne du PC a sur sa carte
 *   POST /bureau/explorer/telephone  { lat, lon, nom, mode } → { telephones: n }   ouvre Explorer sur le téléphone
 *
 *  - le départ d'un trajet est le téléphone de la personne qui répond de ce PC, lu ICI : le PC n'envoie pas de départ ;
 *  - les repères sont ceux de cette même personne (ses lieux gardés, choisis ICI par le propriétaire du PC), la maison de
 *    Home Assistant si elle n'en a pas gardé, la voiture arrêtée ; une source muette manque, les autres restent ;
 *  - « Au téléphone » n'atteint que les téléphones de cette même personne (`destination`) ;
 *  - rien n'est gardé ; ni recherche, ni lieu, ni position ne vont au journal ;
 *  - une forme fermée (un champ de plus : 400), des plafonds par minute et par PC (429), igor-geo muet : 503.
 */
import type { Router } from "express";
import { z } from "zod";
import type { HaGate } from "./router.js";
import type { GeoRelay } from "./geo-relay.js";
import type { OutilsMaison } from "./app-bureau-maison.js";
import { trajetQuatreModes } from "../pieces/itineraire-modes.js";
import { MODES_DESTINATION, type ModeDestination } from "./device-messages.js";

export const PAR_MINUTE = { carte: 12, reperes: 20, chercher: 40, autour: 30, fiche: 40, trajet: 12, telephone: 6 } as const;
const REPONSE_MAX = 1024 * 1024;
const LIEUX_MAX = 40;
const GARDES_MAX = 200;

/** Les familles du téléphone (`FamilleBloc`, igor-android) : les sortes de la bibliothèque d'igor-geo, puis celles que sa boîte (Overpass) sait lire. */
export const FAMILLES = {
  voir: [["museum", "attraction", "theatre", "cinema", "art_gallery", "castle", "monument", "viewpoint", "zoo", "aquarium"], ["museum", "attraction", "theatre", "cinema", "gallery", "castle", "monument", "viewpoint", "zoo"]],
  transports: [["station", "subway", "tram_stop", "bus_stop", "bus_station", "ferry_terminal"], ["station", "subway", "tram_stop", "bus_stop", "bus_station", "ferry_terminal"]],
  manger: [["restaurant", "fast_food", "cafe", "bakery"], ["restaurant", "fast_food", "cafe", "bakery"]],
  stations: [["fuel", "charging_station"], ["fuel", "charging_station"]],
  parkings: [["parking"], ["parking"]],
  parcs: [["park", "garden", "playground"], ["park", "garden", "playground"]],
  commerces: [["supermarket", "convenience", "shop", "mall", "department_store", "clothes", "books", "florist", "hairdresser", "butcher", "greengrocer", "shoes", "laundry"], ["supermarket", "convenience", "mall", "department_store", "clothes", "books", "florist", "hairdresser", "butcher", "greengrocer", "shoes", "laundry"]],
  sante: [["pharmacy", "hospital", "clinic", "doctors", "dentist", "veterinary"], ["pharmacy", "hospital", "clinic", "doctors", "dentist", "veterinary"]],
  hotels: [["hotel", "hostel", "guest_house", "motel", "chalet", "alpine_hut"], ["hotel", "hostel", "guest_house", "motel", "chalet", "alpine_hut"]],
  loisirs: [["swimming_pool", "sports_centre", "stadium", "golf", "beach", "campsite", "camp_site", "picnic_site", "nature_reserve", "dog_park", "spring"], ["swimming_pool", "sports_centre", "stadium", "beach", "camp_site", "picnic_site", "nature_reserve", "dog_park", "spring"]],
  services: [["bank", "atm", "post", "post_office", "police", "fire_station", "town_hall", "townhall", "library", "school", "college", "university", "kindergarten", "place_of_worship", "toilets", "drinking_water", "recycling"], ["bank", "atm", "post_office", "police", "fire_station", "townhall", "library", "school", "college", "university", "kindergarten", "place_of_worship", "toilets", "drinking_water", "recycling"]],
  auto: [["car_repair", "car_wash", "car", "car_rental", "car_parts", "tyres"], ["car_repair", "car_wash", "car", "car_rental", "car_parts", "tyres"]],
} as const;
export type Famille = keyof typeof FAMILLES;

const lat = z.number().finite().min(-85).max(85);
const lon = z.number().finite().min(-180).max(180);
const nom = z.string().trim().min(1).max(120);
const FORMES = {
  chercher: z.object({ q: z.string().trim().min(2).max(120), lat, lon }).strict(),
  autour: z.object({ famille: z.enum(Object.keys(FAMILLES) as [Famille, ...Famille[]]), lat, lon, rayon: z.number().int().min(200).max(8000) }).strict(),
  fiche: z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,24}$/) }).strict(),
  trajet: z.object({ lat, lon, nom }).strict(),
  telephone: z.object({ lat, lon, nom, mode: z.enum(MODES_DESTINATION) }).strict(),
};

export interface AppBureauExplorerOptions {
  geo?: Pick<GeoRelay, "internal" | "enabled">;
  ha?: Pick<HaGate, "states">;
  outils: OutilsMaison | undefined;
  bodyOf: (req: never) => unknown;
  /** L'ordre `destination` aux téléphones de cette personne ; leur nombre. */
  destination?: (owner: string, d: { value: ModeDestination; nom: string; lat: number; lon: number }) => number;
}

export interface Lieu { id?: string; nom: string; sorte?: string; adresse?: string; lat: number; lon: number; distance?: number; horaires?: string }
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const texte = (x: unknown, n: number): string | undefined => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n) : "") || undefined;
const borne = (x: unknown, max: number): x is number => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= max;

/** L'adresse et le téléphone, sous leur nom à nous ou sous ceux d'OpenStreetMap. */
const adresse = (x: Record<string, unknown>): string | undefined => texte(x.address, 160)
  ?? texte([[x["addr:housenumber"], x["addr:street"]], [x["addr:postcode"], x["addr:city"]]].map((m) => m.filter((v) => typeof v === "string" && v).join(" ")).filter(Boolean).join(", "), 160);

/** Un lieu d'igor-geo, champ par champ ; sans nom ou sans place : rien. */
export function lireLieu(x: unknown): Lieu | undefined {
  if (!objet(x) || !borne(x.lat, 90) || !borne(x.lon, 180)) return undefined;
  const n = texte(x.name_fr, 120) ?? texte(x.name, 120);
  if (!n) return undefined;
  const m = borne(x.d, 1e8) && x.d >= 0 ? x.d : borne(x.distance_km, 1e5) && x.distance_km >= 0 ? x.distance_km * 1000 : undefined;
  const id = typeof x.id === "string" && /^[A-Za-z0-9_-]{1,24}$/.test(x.id) ? x.id : undefined;
  const l: Lieu = { id, nom: n, sorte: texte(x.subclass, 40), adresse: adresse(x), lat: x.lat, lon: x.lon, distance: m === undefined ? undefined : Math.round(m), horaires: texte(x.opening_hours, 300) };
  return Object.fromEntries(Object.entries(l).filter(([, v]) => v !== undefined)) as unknown as Lieu;
}
const point = (x: unknown): { lat: number; lon: number } | undefined => (objet(x) && borne(x.lat, 85) && borne(x.lon, 180) ? { lat: x.lat, lon: x.lon } : undefined);
const lieux = (x: unknown): Lieu[] => (Array.isArray(x) ? x : []).slice(0, 4 * LIEUX_MAX).map(lireLieu).filter((l): l is Lieu => !!l).slice(0, LIEUX_MAX);

/** La boîte « sud,ouest,nord,est » d'un cercle. */
export function boite(la: number, lo: number, rayon: number): string {
  const dy = rayon / 111_320, dx = dy / Math.max(0.05, Math.cos((la * Math.PI) / 180));
  return [la - dy, lo - dx, la + dy, lo + dx].map((v) => v.toFixed(5)).join(",");
}

export function appBureauExplorerRoutes(router: Router, o: AppBureauExplorerOptions): void {
  const outils = o.outils;
  if (!outils) return;
  const QUI = "site:bureau";
  const geo = (methode: "GET" | "POST", chemin: `/geo/${string}`, corps?: unknown, owner?: string) => o.geo!.internal(methode, chemin, QUI, corps, { maxAnswer: REPONSE_MAX, ...(owner ? { owner } : {}) });
  type Requete = Parameters<Parameters<Router["post"]>[1]>[0];
  type Reponse = Parameters<Parameters<Router["post"]>[1]>[1];

  /** Les gardes communes : administrateur, forme fermée, plafond, carte présente ; une panne ne dit que « unavailable ». */
  const garder = (sorte: keyof typeof PAR_MINUTE, faire: (req: Requete, res: Reponse) => Promise<void>) => async (req: Requete, res: Reponse): Promise<void> => {
    res.set("Cache-Control", "no-store");
    if (!outils.administrateur(req, res)) return;
    if (!outils.quota(req, res, `explorer:${sorte}`, PAR_MINUTE[sorte])) return;
    if (!o.geo?.enabled) { res.status(503).json({ error: "unavailable" }); return; }
    try {
      await faire(req, res);
    } catch {
      if (!res.headersSent) res.status(503).json({ error: "unavailable" });
    }
  };
  const poster = <K extends keyof typeof FORMES>(sorte: K, faire: (corps: z.infer<(typeof FORMES)[K]>, req: Requete, res: Reponse) => Promise<void>): void => {
    router.post(`/bureau/explorer/${sorte}`, garder(sorte, async (req, res) => {
      const lu = FORMES[sorte].safeParse(o.bodyOf(req as never));
      if (!lu.success || Object.keys(req.query).length) { res.status(400).json({ error: "bad_request" }); return; }
      await faire(lu.data as z.infer<(typeof FORMES)[K]>, req, res);
    }));
  };
  const muet = (res: Reponse): void => { res.status(503).json({ error: "unavailable" }); };

  router.get("/bureau/explorer/carte", garder("carte", async (_req, res) => {
    const r = await geo("GET", "/geo/mapbox");
    const b = r.body as { token?: unknown; style?: unknown } | undefined;
    // Seul un jeton PUBLIC sort, quoi que rende igor-geo.
    if (r.status !== 200) return muet(res);           // une panne n'est pas une clé absente
    if (typeof b?.token !== "string" || !/^pk\.[A-Za-z0-9._-]{20,400}$/.test(b.token)) { res.status(404).json({ error: "aucune_carte" }); return; }
    const style = typeof b.style === "string" && /^mapbox:\/\/styles\/[A-Za-z0-9_-]{1,60}\/[A-Za-z0-9_-]{1,60}$/.test(b.style) ? b.style : "mapbox://styles/mapbox/standard";
    res.json({ token: b.token, style });
  }));

  router.get("/bureau/explorer/reperes", garder("reperes", async (req, res) => {
    if (Object.keys(req.query).length) { res.status(400).json({ error: "bad_request" }); return; }
    const owner = outils.qui(req).device.owner;
    const [gardes, garee, etats] = await Promise.all([
      owner ? geo("GET", "/geo/saved", undefined, owner).catch(() => undefined) : undefined,
      geo("GET", "/geo/car/parked").catch(() => undefined),
      o.ha?.states().catch(() => undefined),
    ]);
    const mes = gardes?.status === 200 && objet(gardes.body) && gardes.body.ok === true ? gardes.body : {};
    const v = garee?.status === 200 && objet(garee.body) && garee.body.ok === true ? garee.body : undefined;
    const z = etats?.find((e) => e.entity_id === "zone.home")?.attributes;
    const maison = point(z && { lat: z.latitude, lon: z.longitude }) ?? point(mes.home);
    const depuis = typeof v?.since === "string" ? Date.parse(v.since) : NaN, voiture = point(v);
    res.json({
      maison: maison ?? null, travail: point(mes.work) ?? null,
      // En route, sa place n'est déjà plus la bonne : comme sur le mur, elle ne se montre qu'arrêtée.
      voiture: voiture && v?.moving !== true ? { ...voiture, depuis: Number.isFinite(depuis) ? depuis : null } : null,
      lieux: (Array.isArray(mes.places) ? mes.places : []).slice(0, GARDES_MAX).flatMap((x) => {
        const p = point(x), n = objet(x) ? texte(x.name, 120) : undefined;
        return p && n ? [{ nom: n, ...p, ...(objet(x) && texte(x.address, 160) ? { adresse: texte(x.address, 160) } : {}) }] : [];
      }),
    });
  }));

  poster("chercher", async (c, _req, res) => {
    const r = await geo("POST", "/geo/call/car_search", { query: c.q, limit: 8, latitude: c.lat, longitude: c.lon });
    const b = r.body as { ok?: unknown; results?: unknown } | undefined;
    if (r.status !== 200 || b?.ok !== true) return muet(res);
    res.json({ lieux: lieux(b.results) });
  });

  poster("autour", async (c, _req, res) => {
    const [bib, boites] = FAMILLES[c.famille];
    const p = await geo("GET", `/geo/places/near?p=${c.lat.toFixed(5)},${c.lon.toFixed(5)}&r=${c.rayon}&n=${LIEUX_MAX}&s=${bib.join(",")}`);
    let b = p.body as { ok?: unknown; library?: unknown; places?: unknown } | undefined;
    let trouves = p.status === 200 && b?.ok === true ? lieux(b.places) : undefined;
    // La bibliothèque locale est vide : les mêmes sortes dans la boîte du cercle.
    if (!trouves || (!trouves.length && b?.library === "empty")) {
      const q = await geo("GET", `/geo/places/box?bbox=${boite(c.lat, c.lon, c.rayon)}&s=${boites.join(",")}&n=${LIEUX_MAX}`);
      b = q.body as typeof b;
      if (q.status !== 200 || b?.ok !== true) return muet(res);
      trouves = lieux(b.places);
    }
    res.json({ lieux: trouves });
  });

  poster("fiche", async (c, _req, res) => {
    const r = await geo("GET", `/geo/places/info?id=${encodeURIComponent(c.id)}`);
    const p = (r.body as { place?: unknown } | undefined)?.place;
    if (r.status !== 200 || !objet(p)) { res.status(404).json({ error: "not_found" }); return; }
    res.json({ horaires: texte(p.opening_hours, 300) ?? null, telephone: texte(p.phone, 40) ?? texte(p["contact:phone"], 40) ?? null, adresse: adresse(p) ?? null });
  });

  poster("trajet", async (c, req, res) => {
    const p = outils.bureau.telephone(outils.qui(req).device.owner)?.position;
    if (!p || !borne(p.lat, 85) || !borne(p.lon, 180)) { res.status(409).json({ error: "aucune_position" }); return; }
    const r = await trajetQuatreModes(o.geo, p, { nom: c.nom, lat: c.lat, lon: c.lon });
    if (!r.ok) return muet(res);
    res.json({ depart: { lat: p.lat, lon: p.lon, a: p.at }, modes: r.modes });
  });

  poster("telephone", async (c, req, res) => {
    const owner = outils.qui(req).device.owner;
    const n = owner && o.destination ? o.destination(owner, { value: c.mode, nom: c.nom, lat: c.lat, lon: c.lon }) : 0;
    if (!n) { res.status(404).json({ error: "aucun_telephone" }); return; }
    res.json({ telephones: n });
  });
}
