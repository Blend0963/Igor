/**
 * Le carnet de santé et de sport de la montre (lot G d'Igor Connect), PAR PERSONNE : le propriétaire
 * de l'appareil qui envoie (`device.owner`), ou la personne connectée au site. Un fichier SQLite par
 * personne, `sante/<clé>.db` sous le dossier des données du site, la clé étant son nom en UTF-8
 * encodé en base64url (comme `X-Igor-Geo-Owner`, site/geo-relay.ts `encodeOwner`) ; dossier en mode
 * 700, fichiers en mode 600. Rien de ce carnet ne va à Home Assistant, au mur, à la tablette, à
 * l'autoradio ni à la mémoire longue d'Igor ; rien n'en est journalisé.
 *
 * Tables :
 *   jours(date PK, json, maj)          le résumé et les points par 5 minutes ; gardés 2 ans
 *   nuits(id PK, debut, json)          la nuit telle que reçue ; gardées 2 ans
 *   seances(id PK, debut, sport, resume_json, flux_gz, meteo_json)   sans limite de durée
 *   fits(id PK, octets)                le FIT brut, pour l'export
 *   reglages(cle PK, json)             seuils, zones, objectifs
 *
 * Un jour reçu plusieurs fois (la montre en donne des morceaux) est fusionné ; une nuit, remplacée si
 * elle a changé ; une séance n'est jamais remplacée (son identifiant vient du FIT : un renvoi dit « déjà »).
 */
import { chmodSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import Database from "better-sqlite3";
import { encodeOwner } from "./geo-relay.js";
import {
  REGLAGES_DEFAUT, type ChangementReglages, type JourContrat, type NuitContrat, type ReglagesMontre, type SeanceContrat, type TourContrat, type FluxContrat,
} from "./montre-contrat.js";
import {
  cinqMinutes, dateLocale, fusionnerCinq, poulsMaxZones, resumeDe, resumeJour, resumeNuit,
  type PointCinq, type ResumeJour, type ResumeNuit, type ResumeSeance, type SeanceCalcul,
} from "./montre-calculs.js";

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

export type JourLu = ResumeJour & { points: PointCinq[] };
export type SeanceLue = ResumeSeance & { meteo: MeteoSortie | null };
export type SeanceComplete = SeanceLue & { tours: TourContrat[]; flux: FluxContrat };

export interface CarnetOptions {
  now?: () => number;
  /** Le fuseau de la maison (les jours locaux des nuits). */
  fuseau?: () => string;
}

const fuseauSysteme = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

/** La clé de fichier d'une personne (base64url de son nom) ; lève si le nom n'en est pas un. */
export function cleDePersonne(nom: string): string {
  const cle = encodeOwner(nom);
  if (!cle) throw new Error("nom de personne refusé");
  return cle;
}

export class CarnetMontre {
  private readonly db: Database.Database;
  private readonly now: () => number;
  private readonly fuseau: () => string;
  private purgeA = 0;

  constructor(chemin: string, options: CarnetOptions = {}) {
    this.now = options.now ?? Date.now;
    this.fuseau = options.fuseau ?? fuseauSysteme;
    this.db = new Database(chemin);
    if (chemin !== ":memory:") chmodSync(chemin, 0o600);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS jours (date TEXT PRIMARY KEY, json TEXT NOT NULL, maj INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS nuits (id TEXT PRIMARY KEY, debut INTEGER NOT NULL, json TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS nuits_debut ON nuits(debut);
      CREATE TABLE IF NOT EXISTS seances (id TEXT PRIMARY KEY, debut INTEGER NOT NULL, sport TEXT NOT NULL, resume_json TEXT NOT NULL, flux_gz BLOB NOT NULL, meteo_json TEXT);
      CREATE INDEX IF NOT EXISTS seances_debut ON seances(debut);
      CREATE TABLE IF NOT EXISTS fits (id TEXT PRIMARY KEY, octets BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, json TEXT NOT NULL);
    `);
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
  }

  // ---------- jours ----------

  ecrireJour(j: JourContrat): { deja: boolean } {
    const avant = this.db.prepare("SELECT json FROM jours WHERE date = ?").get(j.date) as { json: string } | undefined;
    const ancien = avant ? (JSON.parse(avant.json) as { points: PointCinq[]; repos: number | null; pas: number | null; calories: number | null }) : undefined;
    const points = fusionnerCinq(ancien?.points ?? [], cinqMinutes(j.points));
    const pas = j.pas !== null || ancien?.pas != null ? Math.max(j.pas ?? 0, ancien?.pas ?? 0) : null;
    const garde = { points, repos: j.repos ?? ancien?.repos ?? null, pas, calories: j.calories ?? ancien?.calories ?? null };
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
      const g = JSON.parse(json) as { points: PointCinq[]; repos: number | null; pas: number | null; calories: number | null };
      return { ...resumeJour(date, g.points, g), points: g.points };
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
      .map((r) => (JSON.parse(r.resume_json) as ResumeSeance).poulsMax);
    return poulsMaxZones(this.lireReglages().zonesMax, [...vus, poulsMax]);
  }

  ecrireSeance(s: SeanceContrat, meteo: MeteoSortie | null = null): { deja: boolean } {
    if (this.db.prepare("SELECT 1 FROM seances WHERE id = ?").get(s.id)) return { deja: true };
    const resume = { ...resumeDe(s, this.zonesMax(s.debut, s.poulsMax)), tours: s.tours };
    this.db.prepare("INSERT INTO seances (id, debut, sport, resume_json, flux_gz, meteo_json) VALUES (?, ?, ?, ?, ?, ?)")
      .run(s.id, s.debut, s.sport, JSON.stringify(resume), gzipSync(JSON.stringify(s.flux)), meteo ? JSON.stringify(meteo) : null);
    return { deja: false };
  }

  majMeteo(id: string, meteo: MeteoSortie): void {
    this.db.prepare("UPDATE seances SET meteo_json = ? WHERE id = ?").run(JSON.stringify(meteo), id);
  }

  private lue(r: { resume_json: string; meteo_json: string | null }): SeanceLue & { tours: TourContrat[] } {
    const resume = JSON.parse(r.resume_json) as ResumeSeance & { tours: TourContrat[] };
    return { ...resume, meteo: r.meteo_json ? (JSON.parse(r.meteo_json) as MeteoSortie) : null };
  }

  /** Les séances commencées avant `avant` (ms), les plus récentes d'abord, `n` au plus : leurs résumés. */
  lireSeances(avant: number, n: number): SeanceLue[] {
    return (this.db.prepare("SELECT resume_json, meteo_json FROM seances WHERE debut < ? ORDER BY debut DESC LIMIT ?").all(avant, n) as Array<{ resume_json: string; meteo_json: string | null }>)
      .map((r) => { const { tours: _t, ...x } = this.lue(r); return x; });
  }

  /** Tous les résumés depuis `depuis` (ms), pour les calculs (records, charge, objectifs). */
  resumes(depuis = 0): ResumeSeance[] {
    return (this.db.prepare("SELECT resume_json FROM seances WHERE debut >= ? ORDER BY debut").all(depuis) as Array<{ resume_json: string }>)
      .map((r) => { const { tours: _t, ...x } = JSON.parse(r.resume_json) as ResumeSeance & { tours: unknown }; return x; });
  }

  lireSeance(id: string): SeanceComplete | undefined {
    const r = this.db.prepare("SELECT resume_json, meteo_json, flux_gz FROM seances WHERE id = ?").get(id) as { resume_json: string; meteo_json: string | null; flux_gz: Buffer } | undefined;
    if (!r) return undefined;
    return { ...this.lue(r), flux: JSON.parse(gunzipSync(r.flux_gz).toString("utf8")) as FluxContrat };
  }

  /** Les séances avec positions, les plus récentes d'abord (`n` au plus), avec leur flux : pour les portions. */
  seancesAvecTrace(n: number): SeanceCalcul[] {
    return (this.db.prepare("SELECT resume_json, flux_gz FROM seances ORDER BY debut DESC LIMIT ?").all(n * 3) as Array<{ resume_json: string; flux_gz: Buffer }>)
      .map((r) => ({ resume: JSON.parse(r.resume_json) as ResumeSeance, gz: r.flux_gz }))
      .filter((x) => x.resume.gps)
      .slice(0, n)
      .map((x) => ({ resume: x.resume, flux: JSON.parse(gunzipSync(x.gz).toString("utf8")) as FluxContrat }));
  }

  /** Efface une séance et son FIT ; false si elle n'existe pas. */
  effacerSeance(id: string): boolean {
    const r = this.db.prepare("SELECT resume_json FROM seances WHERE id = ?").get(id) as { resume_json: string } | undefined;
    if (!r) return false;
    const fitId = (JSON.parse(r.resume_json) as ResumeSeance).fitId;
    this.db.prepare("DELETE FROM seances WHERE id = ?").run(id);
    if (fitId) this.db.prepare("DELETE FROM fits WHERE id = ?").run(fitId);
    return true;
  }

  // ---------- FIT ----------

  ecrireFit(id: string, octets: Buffer): { deja: boolean } {
    if (this.db.prepare("SELECT 1 FROM fits WHERE id = ?").get(id)) return { deja: true };
    this.db.prepare("INSERT INTO fits (id, octets) VALUES (?, ?)").run(id, octets);
    return { deja: false };
  }

  lireFit(id: string): Buffer | undefined {
    return (this.db.prepare("SELECT octets FROM fits WHERE id = ?").get(id) as { octets: Buffer } | undefined)?.octets;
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
    this.db.exec("DELETE FROM jours; DELETE FROM nuits; DELETE FROM seances; DELETE FROM fits; DELETE FROM reglages;");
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
