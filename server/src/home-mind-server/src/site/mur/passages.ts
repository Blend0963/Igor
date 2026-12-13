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
import { ARRET_MAX, LIGNE_MAX, SENS_MAX, type MemoireMur, type ReglagePassages } from "./memoire-mur.js";

export const ARRETS = ["station", "halt", "subway_entrance", "tram_stop", "bus_stop", "platform", "ferry_terminal"];
/** Les sortes d'arrêts que `places/box` connaît (geo : lieux_boite.py SORTES). */
export const ARRETS_BOITE = ["station", "halt", "subway", "tram_stop", "bus_stop", "bus"];
export const RAYON_M = 1500;
export const N_ARRETS = 30;
/** « Aucun arrêt » est gardé 10 min : la recherche par boîte interroge Overpass. Jamais dit à la page (elle cache la carte). */
export const AUCUN_FRAIS_MS = 600_000;
export const FRAIS_MS = 30_000;
export const ARRET_FRAIS_MS = 6 * 3_600_000;
/** Le réglage d'une ligne (la recherche de l'arrêt, les départs) : 15 s au plus, puis « igor-geo met trop de temps ». */
export const DELAI_REGLAGE_MS = 15_000;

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
  /** Ce mur a un réglage (ligne, sens) ; `annulable` : « Annuler » remet celui d'avant. */
  reglage?: { ligne?: string; sens?: string; annulable: boolean };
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

/** Un arrêt proche de la maison : sa position ne sort jamais de cette classe (ni vers le mur, ni vers le journal). */
interface ArretProche {
  nom: string;
  sorte: string;
  lat: number;
  lon: number;
}
type Chargement = { etat: "ok"; arrets: ArretProche[] } | { etat: "indisponible" } | { etat: "aucun" };

/** Au plus tant d'arrêts interrogés pour trouver celui qui sert une ligne. */
export const ARRETS_INTERROGES = 8;
/** Les arrêts proches gardés (les plus proches d'abord). */
const ARRETS_GARDES = 12;
const GARDES_PAR_MUR = 20;

export interface DemandeReglage {
  ligne?: string;
  arret?: string;
  sens?: string;
  retirer?: boolean;
}
export interface ResultatReglage {
  /** Ce qu'Igor dit : une phrase courte. */
  phrase: string;
  /** Le réglage est gardé (ou retiré) : l'écran passages peut être montré. */
  regle: boolean;
}

/** Sans casse ni accents, pour comparer une ligne, un arrêt ou un sens. */
const plier = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
/** Une ligne comparée : sans casse, sans espaces, sans « ligne », « RER », « bus », « tram », « métro » en tête. */
export function normaliserLigne(s: string): string {
  let l = plier(s);
  for (let i = 0; i < 3; i++) l = l.replace(/^(?:ligne|rer|bus|tram(?:way)?|metro|train|noctilien)\s+/, "");
  return l.replace(/\s+/g, "");
}

export class SourcePassages {
  private arrets?: { liste: ArretProche[]; a: number };
  private dernier = new Map<string, { p: Passages; a: number }>();
  private enVol = new Map<string, Promise<Passages>>();
  private departsPar = new Map<string, { d: Depart[]; lignes: string[]; a: number }>();
  private chargement?: Promise<Chargement>;
  private aucunA = 0;

  constructor(private readonly o: { geo?: Geo; etats: () => Promise<readonly EtatHa[]>; now?: () => number; memoire?: MemoireMur; delaiReglageMs?: number }) {}

  private get now(): number {
    return (this.o.now ?? Date.now)();
  }

  /**
   * Les passages du mur `appareil` : l'arrêt réglé pour lui (et sa ligne, son sens), sinon l'arrêt le plus proche
   * de la maison. Ne lève jamais.
   */
  async proches(appareil?: string): Promise<Passages> {
    const reg = appareil ? this.o.memoire?.passages(appareil) : undefined;
    const annulable = appareil ? this.o.memoire?.passagesAnnulable(appareil) === true : false;
    const cle = reg ? JSON.stringify([reg, annulable]) : annulable ? "annulable" : "";
    const frais = this.dernier.get(cle);
    if (frais && this.now - frais.a < FRAIS_MS) return frais.p;
    let vol = this.enVol.get(cle);
    if (!vol) {
      vol = this.lire(reg, annulable).catch((): Passages => ({ etat: "indisponible", departs: [] })).finally(() => { this.enVol.delete(cle); });
      this.enVol.set(cle, vol);
    }
    const p = await vol;
    this.dernier.delete(cle);
    this.dernier.set(cle, { p, a: this.now });
    while (this.dernier.size > GARDES_PAR_MUR) {
      const premier = this.dernier.keys().next().value;
      if (premier === undefined) break;
      this.dernier.delete(premier);
    }
    return p;
  }

  /** Les arrêts proches de la maison, le plus proche d'abord ; les demandes simultanées partagent la même lecture. */
  private charger(): Promise<Chargement> {
    this.chargement ??= this.chargerVraiment().finally(() => { this.chargement = undefined; });
    return this.chargement;
  }

  private async chargerVraiment(): Promise<Chargement> {
    const geo = this.o.geo;
    if (!geo?.enabled) return { etat: "indisponible" };
    if (this.arrets && this.now - this.arrets.a <= ARRET_FRAIS_MS) return { etat: "ok", arrets: this.arrets.liste };
    const m = maison(await this.o.etats());
    if (!m) return { etat: "indisponible" };
    if (this.aucunA && this.now - this.aucunA < AUCUN_FRAIS_MS) return { etat: "aucun" };
    // La bibliothèque locale d'abord. Une panne n'est pas « aucun arrêt ».
    const r = await geo.internal("GET", `/geo/places/near?p=${m.lat},${m.lon}&r=${RAYON_M}&n=${N_ARRETS}&s=${ARRETS.join(",")}`, "mur:passages");
    if (r.status !== 200 || !objet(r.body)) return { etat: "indisponible" };
    let lieux: unknown[] = Array.isArray(r.body.places) ? r.body.places : [];
    // Bibliothèque non fabriquée (`library: "empty"`) ou rien autour : la recherche par boîte (Overpass).
    if (r.body.library === "empty" || !lieux.length) {
      const bbox = boiteSurGrille(m);
      const b = await geo.internal("GET", `/geo/places/box?bbox=${bbox}&s=${ARRETS_BOITE.join(",")}&n=${N_ARRETS}`, "mur:passages");
      if (b.status !== 200 || !objet(b.body) || b.body.ok === false) return { etat: "indisponible" };
      lieux = Array.isArray(b.body.places) ? b.body.places : [];
    }
    const trouves: (ArretProche & { d: number })[] = [];
    for (const l of lieux) {
      if (!objet(l) || !nombre(l.lat) || !nombre(l.lon)) continue;
      const nom = texte(l.name, 60);
      if (!nom) continue;
      const d = Math.hypot(l.lat - m.lat, (l.lon - m.lon) * Math.cos((m.lat * Math.PI) / 180));
      trouves.push({ nom, sorte: texte(l.subclass, 30), lat: l.lat, lon: l.lon, d });
    }
    trouves.sort((x, y) => x.d - y.d);
    // Un nom une seule fois (les quais d'une même gare) : le plus proche.
    const vus = new Set<string>();
    const liste = trouves.filter((x) => (vus.has(x.nom) ? false : (vus.add(x.nom), true))).slice(0, ARRETS_GARDES).map(({ d: _d, ...x }) => x);
    if (!liste.length) {
      this.aucunA = this.now;
      return { etat: "aucun" };
    }
    this.aucunA = 0;
    this.arrets = { liste, a: this.now };
    return { etat: "ok", arrets: liste };
  }

  /**
   * Les départs d'un arrêt dans les 2 h (40 lus au plus, les plus proches d'abord) et toutes les lignes que le service
   * a citées (même sans départ dans les 2 h), gardés 30 s ; undefined en cas de panne.
   */
  private async departs(a: ArretProche): Promise<{ d: Depart[]; lignes: string[] } | undefined> {
    const vu = this.departsPar.get(a.nom);
    if (vu && this.now - vu.a < FRAIS_MS) return vu;
    const r = await this.o.geo!.internal("GET", `/geo/transit?lat=${a.lat}&lon=${a.lon}&name=${encodeURIComponent(a.nom)}`, "mur:passages");
    if (r.status !== 200 || !objet(r.body) || r.body.ok !== true) return undefined;
    const d = lireTousDeparts(r.body.departures);
    const lignes = lireLignes(r.body.departures);
    this.departsPar.delete(a.nom);
    this.departsPar.set(a.nom, { d, lignes, a: this.now });
    while (this.departsPar.size > ARRETS_GARDES * 2) {
      const premier = this.departsPar.keys().next().value;
      if (premier === undefined) break;
      this.departsPar.delete(premier);
    }
    return { d, lignes };
  }

  private async lire(reg: ReglagePassages | undefined, annulable: boolean): Promise<Passages> {
    const c = await this.charger();
    if (c.etat !== "ok") return { etat: c.etat, departs: [] };
    // L'arrêt réglé s'il est toujours proche ; sinon le plus proche, sans filtre.
    const choisi = reg ? c.arrets.find((x) => x.nom === reg.arret) : undefined;
    const a = choisi ?? c.arrets[0];
    const filtre = choisi ? reg : undefined;
    const indicatif = { arret: { nom: a.nom, sorte: a.sorte }, ...(filtre || annulable ? { reglage: { ...(filtre?.ligne ? { ligne: filtre.ligne } : {}), ...(filtre?.sens ? { sens: filtre.sens } : {}), annulable } } : {}) };
    const d = await this.departs(a);
    if (!d) return { etat: "indisponible", arret: indicatif.arret, departs: [] };
    return { etat: "ok", ...indicatif, departs: filtrer(d.d, filtre).slice(0, 6) };
  }

  /**
   * Règle ce que ce mur montre (l'outil `regler_passages_mur` et la règle de niveau 1 passent par ici). Cherche,
   * parmi les arrêts proches déjà lus, celui qui dessert la ligne ; sinon ne garde rien.
   */
  async regler(appareil: string, a: DemandeReglage): Promise<ResultatReglage> {
    let minuterie: ReturnType<typeof setTimeout> | undefined;
    const limite = new Promise<ResultatReglage>((resolve) => {
      minuterie = setTimeout(() => { expire = true; resolve({ phrase: "igor-geo met trop de temps", regle: false }); }, this.o.delaiReglageMs ?? DELAI_REGLAGE_MS);
      minuterie.unref?.();
    });
    let expire = false;
    try {
      return await Promise.race([this.reglerSansDelai(appareil, a, () => expire), limite]);
    } finally {
      clearTimeout(minuterie);
    }
  }

  private async reglerSansDelai(appareil: string, a: DemandeReglage, expire: () => boolean): Promise<ResultatReglage> {
    const memoire = this.o.memoire;
    const pas = (phrase: string): ResultatReglage => ({ phrase, regle: false });
    // Passé le délai, la réponse « trop de temps » est partie : rien n'est gardé après coup.
    const garder = (r: ReglagePassages): void => { if (!expire()) memoire!.reglerPassages(appareil, r); };
    const bornes: Array<[unknown, number]> = [[a?.ligne, LIGNE_MAX], [a?.arret, ARRET_MAX], [a?.sens, SENS_MAX]];
    if (!a || typeof a !== "object" || !appareil || !memoire || bornes.some(([v, n]) => v !== undefined && (typeof v !== "string" || v.length > n)) || (a.retirer !== undefined && typeof a.retirer !== "boolean")) {
      return pas("Je n'ai pas compris ce réglage des passages.");
    }
    if (a.retirer) {
      memoire.reglerPassages(appareil, undefined);
      return { phrase: "Les passages reviennent à l'arrêt le plus proche de la maison.", regle: true };
    }
    const ligne = texte(a.ligne, LIGNE_MAX), arret = texte(a.arret, ARRET_MAX), sens = texte(a.sens, SENS_MAX);
    if (!ligne && !arret) return pas("Dites-moi quelle ligne ou quel arrêt vous voulez voir.");
    const introuvable = arret && !ligne
      ? `Je ne trouve pas d'arrêt « ${arret} » près de la maison.`
      : `Je ne trouve pas d'arrêt de la ligne ${ligne}${sens ? ` vers ${sens}` : ""}${arret ? ` nommé « ${arret} »` : ""} près de la maison.`;
    const c = await this.charger().catch((): Chargement => ({ etat: "indisponible" }));
    if (c.etat === "indisponible") return pas("Les passages sont indisponibles pour le moment.");
    if (c.etat === "aucun") return pas(introuvable);
    const pliee = plier(arret);
    // Un nom qui se plie en vide ne correspond à rien.
    if (arret && !pliee) return pas(introuvable);
    const candidats = (arret ? c.arrets.filter((x) => plier(x.nom).includes(pliee)) : c.arrets).slice(0, ARRETS_INTERROGES);
    if (!candidats.length) return pas(introuvable);
    if (!ligne) {
      garder({ arret: candidats[0].nom });
      return { phrase: `Voici les prochains passages à l'arrêt ${candidats[0].nom}.`, regle: true };
    }
    const voulue = normaliserLigne(ligne);
    const sansDepart = `Je ne vois pas de départ de la ligne ${ligne}${sens ? ` vers ${sens}` : ""} dans les 2 prochaines heures près de la maison.`;
    let panne = false;
    let connue: { arret: string; ligne: string } | undefined;
    for (const x of candidats) {
      if (expire()) break;
      const r = await this.departs(x).catch(() => undefined);
      if (!r) { panne = true; continue; }
      const servis = r.d.filter((y) => normaliserLigne(y.ligne) === voulue);
      if (!servis.length) {
        // La ligne est citée par l'arrêt, mais sans départ dans les 2 h : le réglage est gardé quand même.
        const citee = r.lignes.find((l) => normaliserLigne(l) === voulue);
        if (citee && !connue && !sens) connue = { arret: x.nom, ligne: citee };
        continue;
      }
      if (sens && !servis.some((y) => plier(y.direction).includes(plier(sens)))) continue;
      const nom = servis[0].ligne;
      garder({ arret: x.nom, ligne: nom, ...(sens ? { sens } : {}) });
      return { phrase: `Voici les prochains passages de la ligne ${nom}${sens ? ` vers ${sens}` : ""} à l'arrêt ${x.nom}.`, regle: true };
    }
    if (connue) {
      garder({ arret: connue.arret, ligne: connue.ligne });
      return { phrase: `Pas de départ de la ligne ${connue.ligne} dans les 2 prochaines heures.`, regle: true };
    }
    return pas(panne ? "Les passages sont indisponibles pour le moment." : sansDepart);
  }
}

/** Les départs d'un arrêt réglé : la ligne et le sens, s'ils sont dits. */
function filtrer(d: Depart[], reg: ReglagePassages | undefined): Depart[] {
  if (!reg) return d;
  return d.filter((x) => (!reg.ligne || normaliserLigne(x.ligne) === normaliserLigne(reg.ligne)) && (!reg.sens || plier(x.direction).includes(plier(reg.sens))));
}

/** Les départs d'igor-geo relus champ par champ : 6 au plus, dans les 2 h, les plus proches d'abord. */
export function lireDeparts(x: unknown): Depart[] {
  return lireTousDeparts(x).slice(0, 6);
}

/** Toutes les lignes citées par les départs (40 lus au plus), même hors des 2 h : l'arrêt les dessert. */
export function lireLignes(x: unknown): string[] {
  const l = new Set<string>();
  for (const d of Array.isArray(x) ? x.slice(0, 40) : []) {
    if (!objet(d)) continue;
    const ligne = texte(d.line, 12);
    if (ligne) l.add(ligne);
  }
  return [...l];
}

/** Les mêmes, sans la limite de 6 (40 lus au plus) : pour trouver les lignes qu'un arrêt dessert. */
export function lireTousDeparts(x: unknown): Depart[] {
  const deps: Depart[] = [];
  for (const d of Array.isArray(x) ? x.slice(0, 40) : []) {
    if (!objet(d) || !nombre(d.min) || d.min < 0 || d.min > 120) continue;
    const ligne = texte(d.line, 12), direction = texte(d.direction, 60);
    if (!ligne && !direction) continue;
    deps.push({ mode: texte(d.mode, 16), ligne, direction, min: Math.round(d.min), ...(nombre(d.delay) && d.delay > 0 ? { retard: Math.round(d.delay) } : {}) });
  }
  return deps.sort((a, b) => a.min - b.min);
}

let source: SourcePassages | undefined;

/** Branche la pièce `passages` et le réglage sur cette source (mur-branchement.ts) ; l'arrêt « habituel » est le plus proche. */
export function brancherPiecePassages(s: SourcePassages): void {
  source = s;
}

/** Le réglage des passages d'un mur : l'unique chemin de l'outil `regler_passages_mur` et de la règle de niveau 1. */
export async function reglerPassagesMur(appareil: string, a: DemandeReglage): Promise<ResultatReglage> {
  if (!source) return { phrase: "Les passages ne sont pas disponibles.", regle: false };
  return source.regler(appareil, a);
}

enregistrerResolveur("passages", async (ref, ctx) => {
  if (!source) return { ok: false, erreur: "Les passages ne sont pas disponibles." };
  if (ref.arret !== undefined && ref.arret !== "habituel") return { ok: false, erreur: "Seul l'arrêt le plus proche de la maison est connu." };
  const p = await source.proches(ctx.appareil);
  // Jamais « aucun arrêt » à l'écran : sans arrêt, pas de pièce.
  if (p.etat !== "ok" || !p.arret) return { ok: false, erreur: p.etat === "aucun" ? "Il n'y a pas d'arrêt près de la maison." : "Les passages sont indisponibles." };
  const premier = p.departs[0];
  const resume = premier ? `${p.arret.nom} : ${premier.ligne || premier.mode} vers ${premier.direction} dans ${premier.min} min` : `${p.arret.nom} : aucun départ dans les 2 h`;
  return { ok: true, titre: p.arret.nom, donnees: { arret: p.arret, departs: p.departs, ...(p.reglage ? { reglage: p.reglage } : {}) }, resume: resume.slice(0, 200), boutons: [{ libelle: "Carte", genre: "ouvrir", cible: { ecran: "explorer" } }] };
});
