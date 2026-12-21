/**
 * Le carnet de santé et de sport de la montre (lot G d'Igor Connect), PAR PERSONNE : le propriétaire
 * de l'appareil qui envoie (`device.owner`), ou la personne connectée au site. Un fichier SQLite par
 * personne, `sante/<clé>.db` sous le dossier des données du site, la clé étant son nom en UTF-8
 * encodé en base64url (comme `X-Igor-Geo-Owner`, site/geo-relay.ts `encodeOwner`) ; dossier en mode
 * 700, fichiers en mode 600. Rien de ce carnet ne va à Home Assistant, au mur, à la tablette, à
 * l'autoradio ni à la mémoire longue d'Igor ; rien n'en est journalisé.
 *
 * Tables :
 *   jours(date PK, json, maj)          le résumé, les points par 5 minutes et les activités détectées seules
 *                                      par la montre (`detections`, réunies d'un envoi à l'autre), et depuis la
 *                                      0.79.0 les cumuls, températures, solaire, batterie, forme et VFC
 *                                      (`fusionnerJourMontre`) ; gardés 2 ans
 *   nuits(id PK, debut, json)          la nuit telle que reçue ; gardées 2 ans
 *   seances(id PK, debut, sport, resume_json, flux_gz, meteo_json,   sans limite de durée
 *           lat_min, lat_max, lon_min, lon_max, points)              la boîte de la trace et le nombre
 *                                      de points du flux : les portions ne décompressent que ce qui croise
 *   fits(id PK, octets)                le FIT brut, pour l'export
 *   bruts(id PK, type_fit, recu, octets_gz)   un fichier FIT de la montre gardé tel quel (METRICS, HRV…, la
 *                                      montre complète 0.79.0), compressé ; gardé 2 ans (par `recu`) ; jamais relu
 *                                      par le site, seulement compté
 *   etat(cle PK, json, recu)           le dernier état de la montre (batterie, en charge, dernière synchro,
 *                                      micrologiciel, nom) : une seule ligne
 *   reglages(cle PK, json)             seuils, zones, objectifs
 *   etiquettes(id PK, nom, categorie)  le nom et la catégorie choisis par la personne (montre-etiquettes.ts),
 *                                      effacés avec la séance ; la séance reçue n'est jamais réécrite
 *   photos(seance, id, t, lat, lon, octets)   les photos d'une sortie, sans métadonnée (montre-photos.ts) :
 *                                      50 par séance au plus, effacées avec la séance et par « tout effacer »
 *
 * Un jour reçu plusieurs fois (la montre en donne des morceaux) est fusionné ; une nuit, remplacée si
 * elle a changé ; une séance n'est jamais remplacée (son identifiant vient du FIT : un renvoi dit « déjà »).
 *
 * Les bornes (relecture de sécurité) :
 *  - un jour garde au plus 288 créneaux de 5 min après fusion ; au-delà, seulement ceux de la journée ;
 *  - un FIT qu'aucune séance ne nomme encore (Igor Connect annonce le FIT AVANT sa séance) attend la
 *    sienne ; ils sont 3 au plus, le plus ancien part ;
 *  - le carnet est « plein » au-delà de 2 Go de pages utilisées : app-montre.ts refuse alors toute
 *    écriture (507), lire et effacer restent possibles ;
 *  - un aperçu santé (groupe « sante » du catalogue `activites.json`) n'est pas une séance de sport :
 *    ni dans la liste des séances, ni dans les records, la charge et les objectifs ; `lireDetections` le rend
 *    à part, avec les activités détectées par la montre ;
 *  - les portions d'une séance ne décompressent que les séances dont la trace croise la sienne, les
 *    plus récentes d'abord, dans un budget de points.
 */
import { chmodSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import Database from "better-sqlite3";
import { encodeOwner } from "./geo-relay.js";
import {
  DETECTIONS_MAX, REGLAGES_DEFAUT, type ChangementReglages, type DetectionContrat, type EtatContrat, type JourContrat, type NuitContrat, type ReglagesMontre, type SeanceContrat, type TourContrat, type FluxContrat,
} from "./montre-contrat.js";
import { activiteDe, CLES_SANTE } from "./activites.js";
import { categorieDuSport, type Categorie, type ChangementEtiquette } from "./montre-etiquettes.js";
import {
  cinqMinutes, dateLocale, fusionnerCinq, fusionnerJourMontre, poulsMaxZones, resumeDe, resumeJour, resumeNuit, resumeSolaire,
  type JourMontre, type PointCinq, type ResumeJour, type ResumeNuit, type ResumeSeance, type SeanceCalcul,
} from "./montre-calculs.js";

/** Un pouls relu : 255 (ou 0), « aucune mesure » de la montre gardé par un site d'avant, n'en est pas un. */
const pouls = (v: number | null | undefined): number | null => (typeof v === "number" && v >= 25 && v <= 240 ? v : null);
/** Le flux relu : les 255 deviennent des trous dans la courbe du pouls. */
const fluxSansFauxPouls = (f: FluxContrat): FluxContrat => ({ ...f, bpm: f.bpm.map((v) => pouls(v)), puissance: f.puissance ?? [] });
function sansFauxPouls<T extends { poulsMoy: number | null; poulsMax: number | null }>(r: T): T {
  return { ...r, poulsMoy: pouls(r.poulsMoy), poulsMax: pouls(r.poulsMax) };
}

/** Le plus gros carnet d'une personne (pages utilisées du fichier .db). */
export const CARNET_MAX_OCTETS = 2 * 1024 ** 3;
/** Les créneaux de 5 minutes d'une journée. */
export const JOUR_MAX_CRENEAUX = 288;
/** Les FIT qui attendent leur séance. */
export const FITS_EN_ATTENTE_MAX = 3;
/** Les points de flux décompressés au plus pour les portions d'une séance (sans compter la sienne). */
export const PORTIONS_POINTS_MAX = 500_000;
/** La marge autour de la boîte d'une trace (degrés) : bien plus que les cellules de 50 m des portions. */
const MARGE_BOITE = 0.01;

/** Jours et nuits : 2 ans. */
export const CONSERVATION_MS = 2 * 365 * 86_400_000;
const JOUR_MS = 86_400_000;

/** La météo d'une sortie (igor-geo, GET /geo/weather/at). */
export interface MeteoSortie {
  temp: number | null;
  condition: string | null;
  vent: number | null;
  pluie: number | null;
  source: string;
}

/** Ce qu'un jour rend en plus (la montre complète, 0.79.0) : null quand la montre ne l'a pas donné. */
export interface JourMontreLu {
  distanceM: number | null;
  montee: number | null;
  descente: number | null;
  minutesModerees: number | null;
  minutesSoutenues: number | null;
  tempMin: number | null;
  tempMax: number | null;
  forme: JourMontre["forme"];
  vfc: JourMontre["vfc"];
  /** La recharge solaire du jour : intensité moyenne (%) et secondes de batterie gagnées (somme). */
  solaireMoy: number | null;
  solaireGainS: number | null;
  /** La batterie de la montre ce jour-là (%) : la plus basse et la dernière. */
  batterieMin: number | null;
  batterieFin: number | null;
}
export type JourLu = ResumeJour & JourMontreLu & { points: PointCinq[] };
/** Le dernier état de la montre, avec l'heure (ms) où le site l'a reçu. */
export type EtatLu = EtatContrat & { recu: number };
/** Le nom choisi (null : aucun) et la catégorie (choisie, sinon celle du sport). */
export interface Etiquette { nom: string | null; categorie: Categorie }
export type SeanceLue = ResumeSeance & { meteo: MeteoSortie | null } & Etiquette;
export type SeanceComplete = SeanceLue & { tours: TourContrat[]; flux: FluxContrat };

export interface CarnetOptions {
  now?: () => number;
  /** Le fuseau de la maison (les jours locaux des nuits). */
  fuseau?: () => string;
  /** La taille au-delà de laquelle le carnet est plein (essais) ; CARNET_MAX_OCTETS par défaut. */
  maxOctets?: number;
}

type Boite = { latMin: number; latMax: number; lonMin: number; lonMax: number };

/** La boîte des positions d'un flux, ou undefined sans position. */
function boiteDe(flux: FluxContrat): Boite | undefined {
  let b: Boite | undefined;
  for (let i = 0; i < flux.t.length; i++) {
    const la = flux.lat[i], lo = flux.lon[i];
    if (la == null || lo == null) continue;
    if (!b) b = { latMin: la, latMax: la, lonMin: lo, lonMax: lo };
    else { b.latMin = Math.min(b.latMin, la); b.latMax = Math.max(b.latMax, la); b.lonMin = Math.min(b.lonMin, lo); b.lonMax = Math.max(b.lonMax, lo); }
  }
  return b;
}

const fuseauSysteme = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** La clé de fichier d'une personne (base64url de son nom) ; lève si le nom n'en est pas un. */
export function cleDePersonne(nom: string): string {
  const cle = encodeOwner(nom);
  if (!cle) throw new Error("nom de personne refusé");
  return cle;
}

/** Une séance qui n'est pas un aperçu santé (le type d'avant le catalogue : aucun ne l'est). */
const HORS_SANTE = CLES_SANTE.length
  ? `COALESCE(json_extract(s.resume_json, '$.activite'), '') NOT IN (${CLES_SANTE.map(() => "?").join(", ")})`
  : "1";

/** Le type à montrer et les champs de profil, pour une séance d'avant comme d'aujourd'hui. */
function typeDe(r: ResumeSeance): { activite: string; nomProfil: string | null } {
  return { activite: activiteDe(r), nomProfil: r.nomProfil ?? null };
}

/** Les détections d'un jour réunies : une par début et type (la plus longue), dans l'ordre, DETECTIONS_MAX au plus. */
export function reunirDetections(a: DetectionContrat[], b: DetectionContrat[]): DetectionContrat[] {
  const m = new Map<string, DetectionContrat>();
  for (const d of [...a, ...b]) {
    const k = `${d.debut}|${d.type}`;
    const deja = m.get(k);
    if (!deja || d.dureeS > deja.dureeS) m.set(k, { debut: d.debut, dureeS: d.dureeS, type: d.type });
  }
  return [...m.values()].sort((x, y) => x.debut - y.debut || x.type.localeCompare(y.type)).slice(0, DETECTIONS_MAX);
}

/** Ce qu'un jour gardé rend en plus ; un jour d'avant : tout à null. */
function montreLue(g: Partial<JourMontre>): JourMontreLu {
  const sol = resumeSolaire(g.solaire ?? []);
  const bat = (g.batterie ?? []).map((b) => b.pourcent);
  return {
    distanceM: g.distanceM ?? null, montee: g.montee ?? null, descente: g.descente ?? null,
    minutesModerees: g.minutesModerees ?? null, minutesSoutenues: g.minutesSoutenues ?? null,
    tempMin: g.tempMin ?? null, tempMax: g.tempMax ?? null, forme: g.forme ?? null, vfc: g.vfc ?? null,
    solaireMoy: sol.intensiteMoy, solaireGainS: sol.gainS,
    batterieMin: bat.length ? Math.min(...bat) : null, batterieFin: bat.length ? bat[bat.length - 1] : null,
  };
}

export class CarnetMontre {
  private readonly db: Database.Database;
  private readonly now: () => number;
  private readonly fuseau: () => string;
  private readonly maxOctets: number;
  private purgeA = 0;

  constructor(chemin: string, options: CarnetOptions = {}) {
    this.now = options.now ?? Date.now;
    this.fuseau = options.fuseau ?? fuseauSysteme;
    this.maxOctets = options.maxOctets ?? CARNET_MAX_OCTETS;
    this.db = new Database(chemin);
    if (chemin !== ":memory:") chmodSync(chemin, 0o600);
    // Ce qui est effacé (une photo, une séance) est écrasé sur le disque, pas seulement oublié.
    this.db.pragma("secure_delete = ON");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS jours (date TEXT PRIMARY KEY, json TEXT NOT NULL, maj INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS nuits (id TEXT PRIMARY KEY, debut INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS nuits_debut ON nuits(debut);
      CREATE TABLE IF NOT EXISTS seances (id TEXT PRIMARY KEY, debut INTEGER NOT NULL, sport TEXT NOT NULL, resume_json TEXT NOT NULL, flux_gz BLOB NOT NULL, meteo_json TEXT);
      CREATE INDEX IF NOT EXISTS seances_debut ON seances(debut);
      CREATE TABLE IF NOT EXISTS fits (id TEXT PRIMARY KEY, octets BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS etiquettes (id TEXT PRIMARY KEY, nom TEXT, categorie TEXT);
      CREATE TABLE IF NOT EXISTS bruts (id TEXT PRIMARY KEY, type_fit INTEGER NOT NULL, recu INTEGER NOT NULL, octets_gz BLOB NOT NULL);
      CREATE INDEX IF NOT EXISTS bruts_recu ON bruts(recu);
      CREATE TABLE IF NOT EXISTS etat (cle TEXT PRIMARY KEY, json TEXT NOT NULL, recu INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS photos (seance TEXT NOT NULL, id TEXT NOT NULL, t INTEGER, lat REAL, lon REAL, octets BLOB NOT NULL, PRIMARY KEY (seance, id));
      CREATE TABLE IF NOT EXISTS mots (cle TEXT PRIMARY KEY, texte TEXT NOT NULL, cree INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS materiel_seance (id TEXT PRIMARY KEY, materiel TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS equipement_seance (id TEXT PRIMARY KEY, set_id TEXT, objets TEXT);
      CREATE TABLE IF NOT EXISTS set_prevu (jour TEXT NOT NULL, sport TEXT NOT NULL, set_id TEXT NOT NULL, PRIMARY KEY (jour, sport));
      CREATE TABLE IF NOT EXISTS courses_faites (course TEXT NOT NULL, seance TEXT NOT NULL, debut INTEGER, PRIMARY KEY (course, seance));
      CREATE TABLE IF NOT EXISTS courses_lues (seance TEXT PRIMARY KEY);
    `);
    this.migrerBoites();
  }

  /** Un carnet d'avant les boîtes : les colonnes ajoutées, puis remplies une fois depuis les flux. */
  private migrerBoites(): void {
    const colonnes = new Set((this.db.prepare("PRAGMA table_info(seances)").all() as Array<{ name: string }>).map((c) => c.name));
    if (colonnes.has("points")) return;
    this.db.transaction(() => this.remplirBoites())();
  }

  private remplirBoites(): void {
    this.db.exec(`
      ALTER TABLE seances ADD COLUMN lat_min REAL; ALTER TABLE seances ADD COLUMN lat_max REAL;
      ALTER TABLE seances ADD COLUMN lon_min REAL; ALTER TABLE seances ADD COLUMN lon_max REAL;
      ALTER TABLE seances ADD COLUMN points INTEGER NOT NULL DEFAULT 0;
    `);
    const maj = this.db.prepare("UPDATE seances SET lat_min = ?, lat_max = ?, lon_min = ?, lon_max = ?, points = ? WHERE id = ?");
    const lire = this.db.prepare("SELECT flux_gz FROM seances WHERE id = ?");
    for (const r of this.db.prepare("SELECT id FROM seances").all() as Array<{ id: string }>) {
      const flux = JSON.parse(gunzipSync((lire.get(r.id) as { flux_gz: Buffer }).flux_gz).toString("utf8")) as FluxContrat;
      const b = boiteDe(flux);
      maj.run(b?.latMin ?? null, b?.latMax ?? null, b?.lonMin ?? null, b?.lonMax ?? null, flux.t.length, r.id);
    }
  }

  /** La base de ce carnet, pour les modules voisins qui ont leur propre table (montre-photos.ts, montre-passages.ts). */
  get base(): Database.Database {
    return this.db;
  }

  /** Les pages utilisées du fichier dépassent la borne : plus aucune écriture (effacer libère des pages). */
  plein(): boolean {
    const n = (p: string) => Number(this.db.pragma(p, { simple: true }));
    return (n("page_count") - n("freelist_count")) * n("page_size") > this.maxOctets;
  }

  /** Purge une fois par jour au plus (appelé à chaque ouverture du carnet par Carnets.pour). */
  purgerSiBesoin(): void {
    const t = this.now();
    if (t - this.purgeA < JOUR_MS) return;
    this.purger(t);
  }

  /** Les jours et les nuits de plus de 2 ans partent ; les séances restent. */
  purger(now: number): void {
    this.purgeA = now;
    const limite = now - CONSERVATION_MS;
    this.db.prepare("DELETE FROM jours WHERE date < ?").run(dateLocale(limite, this.fuseau()));
    this.db.prepare("DELETE FROM nuits WHERE debut < ?").run(limite);
    this.db.prepare("DELETE FROM bruts WHERE recu < ?").run(limite);
  }

  // ---------- jours ----------

  ecrireJour(j: JourContrat): { deja: boolean } {
    const avant = this.db.prepare("SELECT json FROM jours WHERE date = ?").get(j.date) as { json: string } | undefined;
    const ancien = avant ? (JSON.parse(avant.json) as { points: PointCinq[]; repos: number | null; pas: number | null; calories: number | null; detections?: DetectionContrat[] }) : undefined;
    let points = fusionnerCinq(ancien?.points ?? [], cinqMinutes(j.points));
    if (points.length > JOUR_MAX_CRENEAUX) {
      const tz = this.fuseau();
      points = points.filter((p) => dateLocale(p.t, tz) === j.date).slice(0, JOUR_MAX_CRENEAUX);
    }
    const pas = j.pas !== null || ancien?.pas != null ? Math.max(j.pas ?? 0, ancien?.pas ?? 0) : null;
    const detections = reunirDetections(ancien?.detections ?? [], j.detections ?? []);
    const montre = fusionnerJourMontre(ancien as Partial<JourMontre> | undefined, {
      distanceM: j.distanceM ?? null, montee: j.montee ?? null, descente: j.descente ?? null, minutesModerees: j.minutesModerees ?? null,
      minutesSoutenues: j.minutesSoutenues ?? null, tempMin: j.tempMin ?? null, tempMax: j.tempMax ?? null,
      solaire: j.solaire ?? [], batterie: j.batterie ?? [], forme: j.forme ?? null, vfc: j.vfc ?? null,
    });
    // Seulement ce qui est connu : un jour d'avant garde exactement le même JSON (« déjà »).
    const enPlus = Object.fromEntries(Object.entries(montre).filter(([, v]) => v !== null && !(Array.isArray(v) && v.length === 0)));
    const garde = { points, repos: j.repos ?? ancien?.repos ?? null, pas, calories: j.calories ?? ancien?.calories ?? null, ...(detections.length ? { detections } : {}), ...enPlus };
    const json = JSON.stringify(garde);
    if (avant?.json === json) return { deja: true };
    this.db.prepare("INSERT INTO jours (date, json, maj) VALUES (?, ?, ?) ON CONFLICT(date) DO UPDATE SET json = excluded.json, maj = excluded.maj").run(j.date, json, this.now());
    return { deja: false };
  }

  // ---------- nuits ----------

  ecrireNuit(n: NuitContrat): { deja: boolean } {
    const json = JSON.stringify(n);
    const avant = this.db.prepare("SELECT json FROM nuits WHERE id = ?").get(n.id) as { json: string } | undefined;
    if (avant?.json === json) return { deja: true };
    this.db.prepare("INSERT INTO nuits (id, debut, json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET debut = excluded.debut, json = excluded.json").run(n.id, n.debut, json);
    return { deja: false };
  }

  /** Les jours de `de` à `a` (dates locales comprises) et les nuits qui finissent ces jours-là. */
  lireResume(de: string, a: string): { jours: JourLu[]; nuits: ResumeNuit[] } {
    const lignes = this.db.prepare("SELECT date, json FROM jours WHERE date >= ? AND date <= ? ORDER BY date").all(de, a) as Array<{ date: string; json: string }>;
    const jours = lignes.map(({ date, json }) => {
      const { detections: _d, ...brut } = JSON.parse(json) as { points: PointCinq[]; repos: number | null; pas: number | null; calories: number | null; detections?: unknown } & Partial<JourMontre>;
      const g = { ...brut, repos: pouls(brut.repos), points: brut.points.map((p) => ({ ...p, bpm: pouls(p.bpm) })) };
      return { ...resumeJour(date, g.points, g), ...montreLue(brut), points: g.points };
    });
    // Les nuits : une marge d'un jour de chaque côté, puis le jour local de leur fin.
    const debut = Date.parse(`${de}T00:00:00Z`) - 2 * JOUR_MS, fin = Date.parse(`${a}T23:59:59Z`) + JOUR_MS;
    const tz = this.fuseau();
    const nuits = (this.db.prepare("SELECT json FROM nuits WHERE debut >= ? AND debut <= ? ORDER BY debut").all(debut, fin) as Array<{ json: string }>)
      .map((r) => JSON.parse(r.json) as NuitContrat)
      .filter((n) => { const d = dateLocale(n.fin, tz); return d >= de && d <= a; })
      .map(resumeNuit);
    return { jours, nuits };
  }

  // ---------- séances ----------

  /** Le maximum de pouls des zones pour une séance de cet instant (réglage, 90 jours, 190). */
  zonesMax(debut: number, poulsMax: number | null = null): number {
    const vus = (this.db.prepare("SELECT resume_json FROM seances WHERE debut >= ? AND debut <= ?").all(debut - 90 * JOUR_MS, debut) as Array<{ resume_json: string }>)
      .map((r) => pouls((JSON.parse(r.resume_json) as ResumeSeance).poulsMax));
    return poulsMaxZones(this.lireReglages().zonesMax, [...vus, poulsMax]);
  }

  ecrireSeance(s: SeanceContrat, meteo: MeteoSortie | null = null): { deja: boolean } {
    if (this.db.prepare("SELECT 1 FROM seances WHERE id = ?").get(s.id)) return { deja: true };
    const resume = { ...resumeDe(s, this.zonesMax(s.debut, s.poulsMax)), tours: s.tours };
    const b = resume.gps ? boiteDe(s.flux) : undefined;
    this.db.prepare("INSERT INTO seances (id, debut, sport, resume_json, flux_gz, meteo_json, lat_min, lat_max, lon_min, lon_max, points) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(s.id, s.debut, s.sport, JSON.stringify(resume), gzipSync(JSON.stringify(s.flux)), meteo ? JSON.stringify(meteo) : null,
        b?.latMin ?? null, b?.latMax ?? null, b?.lonMin ?? null, b?.lonMax ?? null, s.flux.t.length);
    return { deja: false };
  }

  majMeteo(id: string, meteo: MeteoSortie): void {
    this.db.prepare("UPDATE seances SET meteo_json = ? WHERE id = ?").run(JSON.stringify(meteo), id);
  }

  private lue(r: { resume_json: string; meteo_json: string | null; nom?: string | null; categorie?: string | null }): SeanceLue & { tours: TourContrat[] } {
    const resume = sansFauxPouls(JSON.parse(r.resume_json) as ResumeSeance & { tours: TourContrat[] });
    return { ...resume, ...typeDe(resume), meteo: r.meteo_json ? (JSON.parse(r.meteo_json) as MeteoSortie) : null, ...this.etiquetteDe(resume.sport, r.nom, r.categorie) };
  }

  private etiquetteDe(sport: string, nom: string | null | undefined, categorie: string | null | undefined): Etiquette {
    return { nom: nom ?? null, categorie: (categorie as Categorie | null | undefined) ?? categorieDuSport(sport) };
  }

  /** Les séances commencées avant `avant` (ms), les plus récentes d'abord, `n` au plus : leurs résumés. */
  lireSeances(avant: number, n: number): SeanceLue[] {
    return (this.db.prepare(`SELECT s.resume_json, s.meteo_json, e.nom, e.categorie FROM seances s LEFT JOIN etiquettes e ON e.id = s.id
      WHERE s.debut < ? AND ${HORS_SANTE} ORDER BY s.debut DESC LIMIT ?`).all(avant, ...CLES_SANTE, n) as Array<{ resume_json: string; meteo_json: string | null; nom: string | null; categorie: string | null }>)
      .map((r) => { const { tours: _t, ...x } = this.lue(r); return x; });
  }

  /**
   * Le nom et la catégorie d'une séance : un champ absent ne change pas, `null` rend la valeur par défaut
   * (aucun nom, la catégorie du sport). Rend l'étiquette obtenue, ou undefined si la séance n'existe pas.
   */
  ecrireEtiquette(id: string, c: ChangementEtiquette): Etiquette | undefined {
    const s = this.db.prepare("SELECT sport FROM seances WHERE id = ?").get(id) as { sport: string } | undefined;
    if (!s) return undefined;
    const avant = this.db.prepare("SELECT nom, categorie FROM etiquettes WHERE id = ?").get(id) as { nom: string | null; categorie: string | null } | undefined;
    const nom = c.nom !== undefined ? c.nom : avant?.nom ?? null;
    const categorie = c.categorie !== undefined ? c.categorie : (avant?.categorie as Categorie | null | undefined) ?? null;
    if (nom === null && categorie === null) this.db.prepare("DELETE FROM etiquettes WHERE id = ?").run(id);
    else this.db.prepare("INSERT INTO etiquettes (id, nom, categorie) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET nom = excluded.nom, categorie = excluded.categorie").run(id, nom, categorie);
    return this.etiquetteDe(s.sport, nom, categorie);
  }

  /** Tous les résumés depuis `depuis` (ms), pour les calculs (records, charge, objectifs). */
  resumes(depuis = 0): ResumeSeance[] {
    return (this.db.prepare(`SELECT resume_json FROM seances s WHERE debut >= ? AND ${HORS_SANTE} ORDER BY debut`).all(depuis, ...CLES_SANTE) as Array<{ resume_json: string }>)
      .map((r) => { const { tours: _t, ...x } = sansFauxPouls(JSON.parse(r.resume_json) as ResumeSeance & { tours: unknown }); return { ...x, ...typeDe(x) }; });
  }

  /**
   * Les activités détectées seules par la montre de `de` à `a` (jours locaux), sans celles qui recouvrent une
   * séance (la montre détecte aussi ce qu'on a lancé), et les aperçus santé de ces jours-là.
   */
  lireDetections(de: string, a: string): { detections: DetectionContrat[]; apercus: Array<{ id: string; debut: number; dureeS: number; poulsMoy: number | null }> } {
    const lignes = this.db.prepare("SELECT json FROM jours WHERE date >= ? AND date <= ? ORDER BY date").all(de, a) as Array<{ json: string }>;
    const toutes = lignes.flatMap((r) => (JSON.parse(r.json) as { detections?: DetectionContrat[] }).detections ?? []);
    const tz = this.fuseau();
    const debut = Date.parse(`${de}T00:00:00Z`) - 2 * JOUR_MS, fin = Date.parse(`${a}T23:59:59Z`) + JOUR_MS;
    const seances = (this.db.prepare("SELECT debut, resume_json FROM seances WHERE debut >= ? AND debut <= ? ORDER BY debut").all(debut - JOUR_MS, fin) as Array<{ debut: number; resume_json: string }>)
      .map((r) => { const x = JSON.parse(r.resume_json) as ResumeSeance; return { ...x, ...typeDe(x) }; });
    const recouvre = (d: DetectionContrat) => seances.some((s) => d.debut < s.debut + s.dureeS * 1000 && s.debut < d.debut + d.dureeS * 1000);
    const apercus = seances
      .filter((s) => CLES_SANTE.includes(s.activite) && dateLocale(s.debut, tz) >= de && dateLocale(s.debut, tz) <= a)
      .map((s) => ({ id: s.id, debut: s.debut, dureeS: s.dureeS, poulsMoy: pouls(s.poulsMoy) }));
    return { detections: toutes.filter((d) => !recouvre(d)).sort((x, y) => x.debut - y.debut), apercus };
  }

  lireSeance(id: string): SeanceComplete | undefined {
    const r = this.db.prepare(`SELECT s.resume_json, s.meteo_json, s.flux_gz, e.nom, e.categorie FROM seances s LEFT JOIN etiquettes e ON e.id = s.id
      WHERE s.id = ?`).get(id) as { resume_json: string; meteo_json: string | null; flux_gz: Buffer; nom: string | null; categorie: string | null } | undefined;
    if (!r) return undefined;
    return { ...this.lue(r), flux: fluxSansFauxPouls(JSON.parse(gunzipSync(r.flux_gz).toString("utf8")) as FluxContrat) };
  }

  /**
   * Pour les portions de la séance `pour` : elle d'abord, puis les séances dont la trace croise la sienne
   * (boîtes, marge comprise), les plus récentes d'abord, `n` au plus et PORTIONS_POINTS_MAX points au
   * plus en tout ; seules celles-là sont décompressées. Vide si `pour` n'a pas de positions.
   */
  seancesAvecTrace(pour: string, n: number): SeanceCalcul[] {
    const ref = this.db.prepare("SELECT lat_min, lat_max, lon_min, lon_max FROM seances WHERE id = ? AND lat_min IS NOT NULL").get(pour) as { lat_min: number; lat_max: number; lon_min: number; lon_max: number } | undefined;
    if (!ref) return [];
    const voisines = this.db.prepare(`SELECT id, points FROM seances WHERE id != ? AND lat_min IS NOT NULL
      AND lat_min <= ? AND lat_max >= ? AND lon_min <= ? AND lon_max >= ? ORDER BY debut DESC LIMIT ?`)
      .all(pour, ref.lat_max + MARGE_BOITE, ref.lat_min - MARGE_BOITE, ref.lon_max + MARGE_BOITE, ref.lon_min - MARGE_BOITE, n) as Array<{ id: string; points: number }>;
    const ids = [pour];
    let budget = PORTIONS_POINTS_MAX;
    for (const v of voisines) {
      if (v.points > budget) break;
      budget -= v.points;
      ids.push(v.id);
    }
    const lire = this.db.prepare("SELECT resume_json, flux_gz FROM seances WHERE id = ?");
    return ids.map((id) => {
      const r = lire.get(id) as { resume_json: string; flux_gz: Buffer };
      return { resume: sansFauxPouls(JSON.parse(r.resume_json) as ResumeSeance), flux: fluxSansFauxPouls(JSON.parse(gunzipSync(r.flux_gz).toString("utf8")) as FluxContrat) };
    });
  }

  /** Efface une séance et son FIT ; false si elle n'existe pas. */
  effacerSeance(id: string): boolean {
    const r = this.db.prepare("SELECT resume_json FROM seances WHERE id = ?").get(id) as { resume_json: string } | undefined;
    if (!r) return false;
    const fitId = (JSON.parse(r.resume_json) as ResumeSeance).fitId;
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM seances WHERE id = ?").run(id);
      this.db.prepare("DELETE FROM etiquettes WHERE id = ?").run(id);
      this.db.prepare("DELETE FROM photos WHERE seance = ?").run(id);
      this.db.prepare("DELETE FROM materiel_seance WHERE id = ?").run(id);
      this.db.prepare("DELETE FROM equipement_seance WHERE id = ?").run(id);
      this.db.prepare("DELETE FROM mots WHERE cle = ?").run(`seance:${id}`);
      this.db.prepare("DELETE FROM courses_faites WHERE seance = ?").run(id);
      this.db.prepare("DELETE FROM courses_lues WHERE seance = ?").run(id);
      if (fitId) this.db.prepare("DELETE FROM fits WHERE id = ?").run(fitId);
    })();
    return true;
  }

  // ---------- FIT ----------

  /**
   * Un FIT : gardé s'il est nommé par une séance de ce carnet ; sinon il attend la sienne (Igor Connect
   * l'annonce avant elle), FITS_EN_ATTENTE_MAX au plus : le plus ancien de ceux qui attendent part.
   */
  ecrireFit(id: string, octets: Buffer): { deja: boolean } {
    if (this.db.prepare("SELECT 1 FROM fits WHERE id = ?").get(id)) return { deja: true };
    this.db.transaction(() => {
      this.db.prepare("INSERT INTO fits (id, octets) VALUES (?, ?)").run(id, octets);
      const enAttente = (this.db.prepare(`SELECT id FROM fits WHERE id NOT IN
        (SELECT json_extract(resume_json, '$.fitId') FROM seances WHERE json_extract(resume_json, '$.fitId') IS NOT NULL)
        ORDER BY rowid DESC`).all() as Array<{ id: string }>).map((r) => r.id);
      const effacer = this.db.prepare("DELETE FROM fits WHERE id = ?");
      for (const vieux of enAttente.slice(FITS_EN_ATTENTE_MAX)) effacer.run(vieux);
    })();
    return { deja: false };
  }

  lireFit(id: string): Buffer | undefined {
    return (this.db.prepare("SELECT octets FROM fits WHERE id = ?").get(id) as { octets: Buffer } | undefined)?.octets;
  }

  // ---------- fichiers bruts (la montre complète, 0.79.0) ----------

  /** Un fichier FIT de la montre gardé tel quel (compressé), avec son type FIT ; un id déjà là : « déjà », rien n'est remplacé. */
  ecrireBrut(id: string, typeFit: number, octets: Buffer): { deja: boolean } {
    if (this.db.prepare("SELECT 1 FROM bruts WHERE id = ?").get(id)) return { deja: true };
    this.db.prepare("INSERT INTO bruts (id, type_fit, recu, octets_gz) VALUES (?, ?, ?, ?)").run(id, typeFit, this.now(), gzipSync(octets));
    return { deja: false };
  }

  /** Un fichier brut relu (essais, export à venir) ; undefined s'il n'est pas là. */
  lireBrut(id: string): { typeFit: number; recu: number; octets: Buffer } | undefined {
    const r = this.db.prepare("SELECT type_fit, recu, octets_gz FROM bruts WHERE id = ?").get(id) as { type_fit: number; recu: number; octets_gz: Buffer } | undefined;
    return r ? { typeFit: r.type_fit, recu: r.recu, octets: gunzipSync(r.octets_gz) } : undefined;
  }

  compterBruts(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM bruts").get() as { n: number }).n;
  }

  // ---------- état de la montre ----------

  /** Le dernier état reçu remplace le précédent. */
  ecrireEtat(e: EtatContrat): void {
    this.db.prepare("INSERT INTO etat (cle, json, recu) VALUES ('montre', ?, ?) ON CONFLICT(cle) DO UPDATE SET json = excluded.json, recu = excluded.recu")
      .run(JSON.stringify(e), this.now());
  }

  lireEtat(): EtatLu | null {
    const r = this.db.prepare("SELECT json, recu FROM etat WHERE cle = 'montre'").get() as { json: string; recu: number } | undefined;
    return r ? { ...(JSON.parse(r.json) as EtatContrat), recu: r.recu } : null;
  }

  // ---------- réglages ----------

  lireReglages(): ReglagesMontre {
    const r = this.db.prepare("SELECT json FROM reglages WHERE cle = 'montre'").get() as { json: string } | undefined;
    return { ...REGLAGES_DEFAUT, ...(r ? (JSON.parse(r.json) as Partial<ReglagesMontre>) : {}) };
  }

  /** Applique un changement ; `null` retire un réglage facultatif. Rend les réglages obtenus. */
  ecrireReglages(c: ChangementReglages): ReglagesMontre {
    const r = this.db.prepare("SELECT json FROM reglages WHERE cle = 'montre'").get() as { json: string } | undefined;
    const garde: Record<string, unknown> = r ? (JSON.parse(r.json) as Record<string, unknown>) : {};
    for (const [k, v] of Object.entries(c)) {
      if (v === undefined) continue;
      if (v === null) delete garde[k];
      else garde[k] = v;
    }
    this.db.prepare("INSERT INTO reglages (cle, json) VALUES ('montre', ?) ON CONFLICT(cle) DO UPDATE SET json = excluded.json").run(JSON.stringify(garde));
    return this.lireReglages();
  }

  /** « Tout effacer » : le carnet entier de cette personne. */
  effacerTout(): void {
    this.db.exec("DELETE FROM jours; DELETE FROM nuits; DELETE FROM seances; DELETE FROM fits; DELETE FROM reglages; DELETE FROM etiquettes; DELETE FROM bruts; DELETE FROM etat; DELETE FROM photos; DELETE FROM mots; DELETE FROM materiel_seance; DELETE FROM equipement_seance; DELETE FROM set_prevu; DELETE FROM courses_faites; DELETE FROM courses_lues;");
    this.db.exec("DROP TABLE IF EXISTS sport_sommets; DROP TABLE IF EXISTS sport_lues;");
    this.db.exec("VACUUM");
  }

  fermer(): void {
    this.db.close();
  }
}

/** Les carnets ouverts, un par personne ; sans dossier, en mémoire (essais). */
export class Carnets {
  private readonly ouverts = new Map<string, CarnetMontre>();
  constructor(private readonly options: CarnetOptions & { dossier?: string } = {}) {}

  pour(personne: string): CarnetMontre {
    const cle = cleDePersonne(personne);
    let c = this.ouverts.get(cle);
    if (!c) {
      let chemin = ":memory:";
      if (this.options.dossier) {
        const dir = join(this.options.dossier, "sante");
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        chmodSync(dir, 0o700);
        chemin = join(dir, `${cle}.db`);
      }
      c = new CarnetMontre(chemin, this.options);
      this.ouverts.set(cle, c);
    }
    c.purgerSiBesoin();
    return c;
  }

  fermer(): void {
    for (const c of this.ouverts.values()) c.fermer();
    this.ouverts.clear();
  }
}
