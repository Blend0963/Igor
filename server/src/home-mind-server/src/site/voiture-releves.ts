/**
 * Ce que la voiture a dit d'elle-même (croquis 245) : le relevé de chaque trajet, les codes vus, le dernier état du
 * diagnostic, les moments notés et l'étalonnage de la consommation. `releves.db` à côté des données du site, mode 600,
 * par personne, deux ans. Ni position, ni lieu ; jamais vers le mur ni dans un tour d'Igor.
 */
import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { TRAJETS_GARDE_MS } from "./voiture-trajets.js";
import { resumeReleve, type CodeVu, type Releve, type ResumeReleve } from "./voiture-releve.js";

const RELEVES_MAX = 3_000, CODES_MAX = 200, MOMENTS_MAX = 200, MEME_CODE_MS = 10 * 60_000;
/** Par personne ; un trajet d'une heure pèse environ 40 Ko. */
const OCTETS_MAX = 300 * 1024 * 1024;
export const MOMENT_MAX = 160;

export interface Moment { id: string; a: number; texte: string }
export interface CodeGarde extends Omit<CodeVu, "figee"> { releve: number | null; figee: Record<string, number> | null }
export interface EtatDiag {
  a: number; voyant: boolean | null;
  codes: Array<{ code: string; description: string; attente: boolean }>;
  controles: Array<{ nom: string; pret: boolean }>;
}
/** Le « diag » de l'autoradio (site/app-voiture.ts). */
export interface DiagRecu {
  mil: boolean | null; codes: Array<{ code: string; description: string }>; pending: Array<{ code: string; description: string }>;
  monitors: Array<{ name: string; complete: boolean }>; ts: number; last_clear?: { success: boolean; ts: number };
}
export interface Correction { valeur: number; source: "voiture" | "pleins" | "aucune" }
interface Etalon { k: number; pleins: number | null }

const plausible = (k: unknown): number | null => (typeof k === "number" && Number.isFinite(k) && k > 0.3 && k < 3 ? k : null);

export class RelevesVoiture {
  private readonly db: Database.Database;
  private readonly now: () => number;
  private readonly vus = new Map<string, string>();

  constructor(o: { chemin?: string; now?: () => number } = {}) {
    this.now = o.now ?? Date.now;
    if (o.chemin) {
      if (!existsSync(o.chemin)) writeFileSync(o.chemin, "", { mode: 0o600 });
      chmodSync(o.chemin, 0o600);
    }
    this.db = new Database(o.chemin ?? ":memory:");
    this.db.exec(`CREATE TABLE IF NOT EXISTS releves (owner TEXT NOT NULL, id INTEGER NOT NULL, n INTEGER NOT NULL, resume TEXT NOT NULL, gz BLOB NOT NULL, PRIMARY KEY (owner, id));
      CREATE TABLE IF NOT EXISTS codes (owner TEXT NOT NULL, code TEXT NOT NULL, a INTEGER NOT NULL, description TEXT NOT NULL, attente INTEGER NOT NULL, figee TEXT, releve INTEGER, PRIMARY KEY (owner, code, a));
      CREATE TABLE IF NOT EXISTS moments (owner TEXT NOT NULL, id TEXT NOT NULL, a INTEGER NOT NULL, texte TEXT NOT NULL, PRIMARY KEY (owner, id));
      CREATE TABLE IF NOT EXISTS etats (owner TEXT NOT NULL, cle TEXT NOT NULL, valeur TEXT NOT NULL, PRIMARY KEY (owner, cle));`);
  }

  private lis<T>(owner: string, cle: string): T | null {
    const r = this.db.prepare("SELECT valeur FROM etats WHERE owner = ? AND cle = ?").get(owner, cle) as { valeur: string } | undefined;
    try { return r ? (JSON.parse(r.valeur) as T) : null; } catch { return null; }
  }
  private note(owner: string, cle: string, valeur: unknown): void {
    this.db.prepare("INSERT OR REPLACE INTO etats (owner, cle, valeur) VALUES (?, ?, ?)").run(owner, cle, JSON.stringify(valeur));
  }

  /** Range un relevé ; plus long, il remplace celui du même trajet ; « deja » sinon. */
  ajouter(owner: string, r: Releve, gz: string): "ok" | "deja" {
    return this.db.transaction(() => this.range(owner, r, gz))();
  }
  private range(owner: string, r: Releve, gz: string): "ok" | "deja" {
    const avant = this.db.prepare("SELECT n FROM releves WHERE owner = ? AND id = ?").get(owner, r.id) as { n: number } | undefined;
    if (avant && avant.n >= r.n) return "deja";
    this.db.prepare("INSERT OR REPLACE INTO releves (owner, id, n, resume, gz) VALUES (?, ?, ?, ?, ?)").run(owner, r.id, r.n, JSON.stringify(resumeReleve(r)), Buffer.from(gz, "base64"));
    for (const c of r.codes) this.code(owner, c, r.id);
    if (r.serie) this.note(owner, "serie", r.serie);
    this.db.prepare("DELETE FROM releves WHERE owner = ? AND id IN (SELECT id FROM releves WHERE owner = ? ORDER BY id DESC LIMIT -1 OFFSET ?)").run(owner, owner, RELEVES_MAX);
    this.db.prepare("DELETE FROM releves WHERE owner = ? AND id IN (SELECT id FROM (SELECT id, SUM(length(gz)) OVER (ORDER BY id DESC) AS s FROM releves WHERE owner = ?) WHERE s > ?)").run(owner, owner, OCTETS_MAX);
    return "ok";
  }

  private code(owner: string, c: CodeVu, releve: number | null): void {
    const meme = this.db.prepare("SELECT a FROM codes WHERE owner = ? AND code = ? AND abs(a - ?) <= ? ORDER BY abs(a - ?) LIMIT 1").get(owner, c.code, c.a, MEME_CODE_MS, c.a) as { a: number } | undefined;
    if (meme) {
      this.db.prepare("UPDATE codes SET releve = COALESCE(?, releve), figee = COALESCE(?, figee) WHERE owner = ? AND code = ? AND a = ?").run(releve, c.figee ? JSON.stringify(c.figee) : null, owner, c.code, meme.a);
      return;
    }
    this.db.prepare("INSERT OR IGNORE INTO codes (owner, code, a, description, attente, figee, releve) VALUES (?, ?, ?, ?, ?, ?, ?)").run(owner, c.code, c.a, c.description, c.attente ? 1 : 0, c.figee ? JSON.stringify(c.figee) : null, releve);
    this.db.prepare("DELETE FROM codes WHERE owner = ? AND rowid IN (SELECT rowid FROM codes WHERE owner = ? ORDER BY a DESC LIMIT -1 OFFSET ?)").run(owner, owner, CODES_MAX);
  }

  /** L'état du diagnostic, reçu en direct ou par la file : gardé quand il change, ou toutes les dix minutes. */
  diag(owner: string, d: DiagRecu): void {
    // L'horloge de l'autoradio peut être en avance : jamais plus tard que maintenant, et un effacement futur ne compte pas.
    const t = this.now();
    const e: EtatDiag = {
      a: Math.min(d.ts, t), voyant: d.mil,
      codes: [...d.codes.map((c) => ({ ...c, attente: false })), ...d.pending.filter((p) => !d.codes.some((c) => c.code === p.code)).map((c) => ({ ...c, attente: true }))],
      controles: d.monitors.map((m) => ({ nom: m.name, pret: m.complete })),
    };
    const efface = d.last_clear?.success && d.last_clear.ts <= t + MEME_CODE_MS ? Math.min(d.last_clear.ts, e.a) : null;
    const empreinte = JSON.stringify([e.voyant, e.codes, e.controles, efface, Math.floor(e.a / MEME_CODE_MS)]);
    if (this.vus.get(owner) === empreinte) return;
    this.vus.set(owner, empreinte);
    const avant = this.lis<EtatDiag>(owner, "diag");
    // Un élément de la file, plus ancien que le direct, ne le remplace pas.
    if (avant && avant.a > e.a) return;
    this.note(owner, "diag", e);
    if (efface !== null && (this.lis<number>(owner, "efface") ?? 0) < efface) this.note(owner, "efface", efface);
    const depuis = this.lis<number>(owner, "efface") ?? 0;
    for (const c of e.codes) {
      const connu = this.db.prepare("SELECT 1 FROM codes WHERE owner = ? AND code = ? AND a >= ?").get(owner, c.code, depuis);
      if (!connu) this.code(owner, { ...c, a: e.a }, null);
    }
  }

  etat(owner: string): { diag: EtatDiag | null; efface: number | null; serie: string | null } {
    return { diag: this.lis<EtatDiag>(owner, "diag"), efface: this.lis<number>(owner, "efface"), serie: this.lis<string>(owner, "serie") };
  }

  codes(owner: string, n = CODES_MAX): CodeGarde[] {
    const l = this.db.prepare("SELECT code, a, description, attente, figee, releve FROM codes WHERE owner = ? ORDER BY a DESC LIMIT ?").all(owner, n) as Array<{ code: string; a: number; description: string; attente: number; figee: string | null; releve: number | null }>;
    return l.map((c) => ({ ...c, attente: c.attente === 1, figee: c.figee ? (JSON.parse(c.figee) as Record<string, number>) : null }));
  }

  resumes(owner: string): Array<{ id: number; resume: ResumeReleve }> {
    return (this.db.prepare("SELECT id, resume FROM releves WHERE owner = ? ORDER BY id").all(owner) as Array<{ id: number; resume: string }>).map((r) => ({ id: r.id, resume: JSON.parse(r.resume) as ResumeReleve }));
  }
  resume(owner: string, id: number): ResumeReleve | null {
    const r = this.db.prepare("SELECT resume FROM releves WHERE owner = ? AND id = ?").get(owner, id) as { resume: string } | undefined;
    return r ? (JSON.parse(r.resume) as ResumeReleve) : null;
  }
  gz(owner: string, id: number): string | null {
    const r = this.db.prepare("SELECT gz FROM releves WHERE owner = ? AND id = ?").get(owner, id) as { gz: Buffer } | undefined;
    return r ? r.gz.toString("base64") : null;
  }

  /** Le trajet est effacé : son relevé, et ce qui a été noté pendant. */
  effacer(owner: string, ids: number[], debut: number, fin: number): void {
    const ote = this.db.prepare("DELETE FROM releves WHERE owner = ? AND id = ?");
    for (const id of ids) ote.run(owner, id);
    this.db.prepare("DELETE FROM moments WHERE owner = ? AND a BETWEEN ? AND ?").run(owner, debut, fin);
    this.db.prepare("UPDATE codes SET releve = NULL WHERE owner = ? AND a BETWEEN ? AND ?").run(owner, debut, fin);
  }

  noter(owner: string, texte: string): Moment {
    const m: Moment = { id: randomUUID().replaceAll("-", ""), a: this.now(), texte: Array.from(texte).slice(0, MOMENT_MAX).join("") };
    this.db.prepare("INSERT INTO moments (owner, id, a, texte) VALUES (?, ?, ?, ?)").run(owner, m.id, m.a, m.texte);
    this.db.prepare("DELETE FROM moments WHERE owner = ? AND id IN (SELECT id FROM moments WHERE owner = ? ORDER BY a DESC LIMIT -1 OFFSET ?)").run(owner, owner, MOMENTS_MAX);
    return m;
  }
  moments(owner: string): Moment[] {
    return this.db.prepare("SELECT id, a, texte FROM moments WHERE owner = ? ORDER BY a DESC").all(owner) as Moment[];
  }
  effacerMoment(owner: string, id: string): boolean {
    return this.db.prepare("DELETE FROM moments WHERE owner = ? AND id = ?").run(owner, id).changes > 0;
  }

  /**
   * La correction de la consommation : celle lue sur la voiture, jusqu'à ce que la maison en apprenne une autre d'un
   * plein. `pleins` : la correction de la maison (null : aucune) ; undefined : la maison n'a pas répondu, la dernière vaut.
   */
  correction(owner: string, pleins: number | null | undefined): Correction {
    const p = pleins === undefined ? plausible(this.lis<number>(owner, "pleins")) : plausible(pleins);
    if (pleins !== undefined && p !== this.lis<number>(owner, "pleins")) this.note(owner, "pleins", p);
    const e = this.lis<Etalon>(owner, "etalon");
    if (e && plausible(e.k) !== null && e.pleins === p) return { valeur: e.k, source: "voiture" };
    return p === null ? { valeur: 1, source: "aucune" } : { valeur: p, source: "pleins" };
  }
  /** `k` : moyenne de la voiture ÷ moyenne brute ; false s'il est invraisemblable. */
  etalonner(owner: string, k: number, pleins: number | null | undefined): boolean {
    if (!(k >= 0.4 && k <= 2.5)) return false;
    const p = pleins === undefined ? plausible(this.lis<number>(owner, "pleins")) : plausible(pleins);
    this.note(owner, "etalon", { k: Math.round(k * 1000) / 1000, pleins: p } satisfies Etalon);
    return true;
  }

  purger(): void {
    const avant = this.now() - TRAJETS_GARDE_MS;
    this.db.prepare("DELETE FROM releves WHERE id < ?").run(avant);
    for (const t of ["codes", "moments"]) this.db.prepare(`DELETE FROM ${t} WHERE a < ?`).run(avant);
  }
  close(): void { this.db.close(); }
}
