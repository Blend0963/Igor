/**
 * Les prochains passages à l'arrêt le plus proche de la maison (accueil du mur, pièce `passages`, écran Explorer).
 *
 * igor-geo, au niveau « site » (le relais interne, jamais le navigateur) : l'arrêt le plus proche de `zone.home`
 * par `GET /geo/places/near` (la bibliothèque locale) ou, quand elle est vide ou n'a rien, par
 * `GET /geo/places/box` (Overpass, à la demande), puis ses départs par `GET /geo/transit`. La position de la maison part à igor-geo
 * (qui la connaît déjà), jamais au mur ni au journal : le mur ne reçoit que le nom de l'arrêt et les départs.
 * Gardé 30 s (l'arrêt trouvé, 6 h) ; une panne rend `indisponible`, jamais une exception.
 */
import type { GeoRelay } from "../geo-relay.js";
import type { EtatHa } from "../../pieces/resolveurs.js";
import { enregistrerResolveur } from "../../pieces/resolveurs.js";

export const ARRETS = ["station", "halt", "subway_entrance", "tram_stop", "bus_stop", "platform", "ferry_terminal"];
/** Les sortes d'arrêts que `places/box` connaît (geo : lieux_boite.py SORTES). */
export const ARRETS_BOITE = ["station", "halt", "subway", "tram_stop", "bus_stop", "bus"];
export const RAYON_M = 1500;
export const N_ARRETS = 30;
/** « Aucun arrêt » est gardé 10 min : la recherche par boîte interroge Overpass. */
export const AUCUN_FRAIS_MS = 600_000;
export const AUCUN_ARRET = "Aucun arrêt trouvé : épinglez-en un dans l'Explorer.";
export const FRAIS_MS = 30_000;
export const ARRET_FRAIS_MS = 6 * 3_600_000;

export interface Depart {
  mode: string;
  ligne: string;
  direction: string;
  min: number;
  retard?: number;
}

export interface Passages {
  etat: "ok" | "indisponible" | "aucun";
  arret?: { nom: string; sorte: string };
  departs: Depart[];
}

type Geo = Pick<GeoRelay, "internal" | "enabled">;
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const texte = (x: unknown, n: number): string => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n) : "");
const nombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

function maison(etats: readonly EtatHa[]): { lat: number; lon: number } | undefined {
  const z = etats.find((e) => e.entity_id === "zone.home");
  const lat = z?.attributes?.latitude, lon = z?.attributes?.longitude;
  return nombre(lat) && nombre(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : undefined;
}

/** Le pas de la grille des boîtes (degrés) : la boîte demandée dehors n'est jamais centrée sur la maison. */
export const PAS_GRILLE = 0.02;

/**
 * La boîte de recherche des arrêts : elle couvre le rayon autour de la maison, mais ses bords sont calés
 * sur une grille fixe de PAS_GRILLE degrés (Overpass et TomTom ne reçoivent donc pas les coordonnées de la
 * maison au centre d'une boîte : seulement les cases de la grille qui la contiennent).
 */
export function boiteSurGrille(m: { lat: number; lon: number }): string {
  const dLat = RAYON_M / 111_320, dLon = dLat / Math.max(0.1, Math.cos((m.lat * Math.PI) / 180));
  const bas = (x: number) => Math.floor(x / PAS_GRILLE) * PAS_GRILLE;
  const haut = (x: number) => Math.ceil(x / PAS_GRILLE) * PAS_GRILLE;
  return [bas(m.lat - dLat), bas(m.lon - dLon), haut(m.lat + dLat), haut(m.lon + dLon)].map((x) => x.toFixed(2)).join(",");
}

export class SourcePassages {
  private arret?: { nom: string; sorte: string; lat: number; lon: number; a: number };
  private dernier?: { p: Passages; a: number };
  private enVol?: Promise<Passages>;
  private aucunA = 0;

  constructor(private readonly o: { geo?: Geo; etats: () => Promise<readonly EtatHa[]>; now?: () => number }) {}

  private get now(): number {
    return (this.o.now ?? Date.now)();
  }

  /** Les passages de l'arrêt le plus proche de la maison. Ne lève jamais. */
  async proches(): Promise<Passages> {
    if (this.dernier && this.now - this.dernier.a < FRAIS_MS) return this.dernier.p;
    this.enVol ??= this.lire().catch((): Passages => ({ etat: "indisponible", departs: [] })).finally(() => { this.enVol = undefined; });
    const p = await this.enVol;
    this.dernier = { p, a: this.now };
    return p;
  }

  private async lire(): Promise<Passages> {
    const geo = this.o.geo;
    if (!geo?.enabled) return { etat: "indisponible", departs: [] };
    if (!this.arret || this.now - this.arret.a > ARRET_FRAIS_MS) {
      const m = maison(await this.o.etats());
      if (!m) return { etat: "indisponible", departs: [] };
      if (this.aucunA && this.now - this.aucunA < AUCUN_FRAIS_MS) return { etat: "aucun", departs: [] };
      // La bibliothèque locale d'abord. Une panne n'est pas « aucun arrêt ».
      const r = await geo.internal("GET", `/geo/places/near?p=${m.lat},${m.lon}&r=${RAYON_M}&n=${N_ARRETS}&s=${ARRETS.join(",")}`, "mur:passages");
      if (r.status !== 200 || !objet(r.body)) return { etat: "indisponible", departs: [] };
      let lieux: unknown[] = Array.isArray(r.body.places) ? r.body.places : [];
      // Bibliothèque non fabriquée (`library: "empty"`) ou rien autour : la recherche par boîte (Overpass).
      if (r.body.library === "empty" || !lieux.length) {
        const bbox = boiteSurGrille(m);
        const b = await geo.internal("GET", `/geo/places/box?bbox=${bbox}&s=${ARRETS_BOITE.join(",")}&n=${N_ARRETS}`, "mur:passages");
        if (b.status !== 200 || !objet(b.body) || b.body.ok === false) return { etat: "indisponible", departs: [] };
        lieux = Array.isArray(b.body.places) ? b.body.places : [];
      }
      let meilleur: { nom: string; sorte: string; lat: number; lon: number; d: number } | undefined;
      for (const l of lieux) {
        if (!objet(l) || !nombre(l.lat) || !nombre(l.lon)) continue;
        const d = Math.hypot(l.lat - m.lat, (l.lon - m.lon) * Math.cos((m.lat * Math.PI) / 180));
        const nom = texte(l.name, 60);
        if (!nom) continue;
        if (!meilleur || d < meilleur.d) meilleur = { nom, sorte: texte(l.subclass, 30), lat: l.lat, lon: l.lon, d };
      }
      if (!meilleur) {
        this.aucunA = this.now;
        return { etat: "aucun", departs: [] };
      }
      this.aucunA = 0;
      this.arret = { nom: meilleur.nom, sorte: meilleur.sorte, lat: meilleur.lat, lon: meilleur.lon, a: this.now };
    }
    const a = this.arret;
    const r = await geo.internal("GET", `/geo/transit?lat=${a.lat}&lon=${a.lon}&name=${encodeURIComponent(a.nom)}`, "mur:passages");
    if (r.status !== 200 || !objet(r.body) || r.body.ok !== true) return { etat: "indisponible", arret: { nom: a.nom, sorte: a.sorte }, departs: [] };
    return { etat: "ok", arret: { nom: a.nom, sorte: a.sorte }, departs: lireDeparts(r.body.departures) };
  }
}

/** Les départs d'igor-geo relus champ par champ : 6 au plus, dans les 2 h, les plus proches d'abord. */
export function lireDeparts(x: unknown): Depart[] {
  const deps: Depart[] = [];
  for (const d of Array.isArray(x) ? x.slice(0, 40) : []) {
    if (!objet(d) || !nombre(d.min) || d.min < 0 || d.min > 120) continue;
    const ligne = texte(d.line, 12), direction = texte(d.direction, 60);
    if (!ligne && !direction) continue;
    deps.push({ mode: texte(d.mode, 16), ligne, direction, min: Math.round(d.min), ...(nombre(d.delay) && d.delay > 0 ? { retard: Math.round(d.delay) } : {}) });
  }
  return deps.sort((a, b) => a.min - b.min).slice(0, 6);
}

let source: SourcePassages | undefined;

/** Branche la pièce `passages` sur cette source (mur-branchement.ts) ; l'arrêt « habituel » est le plus proche. */
export function brancherPiecePassages(s: SourcePassages): void {
  source = s;
}

enregistrerResolveur("passages", async (ref) => {
  if (!source) return { ok: false, erreur: "Les passages ne sont pas disponibles." };
  if (ref.arret !== undefined && ref.arret !== "habituel") return { ok: false, erreur: "Seul l'arrêt le plus proche de la maison est connu." };
  const p = await source.proches();
  if (p.etat !== "ok" || !p.arret) return { ok: false, erreur: p.etat === "aucun" ? AUCUN_ARRET : "Les passages sont indisponibles." };
  const premier = p.departs[0];
  const resume = premier ? `${p.arret.nom} : ${premier.ligne || premier.mode} vers ${premier.direction} dans ${premier.min} min` : `${p.arret.nom} : aucun départ dans les 2 h`;
  return { ok: true, titre: p.arret.nom, donnees: { arret: p.arret, departs: p.departs }, resume: resume.slice(0, 200), boutons: [{ libelle: "Carte", genre: "ouvrir", cible: { ecran: "explorer" } }] };
});
