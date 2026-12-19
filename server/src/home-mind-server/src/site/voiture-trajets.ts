/**
 * Le carnet des trajets (croquis 147, C ; conception `architecture/2026-12-19-api-peages-fin-de-trajet-plein.md`
 * § 4 dans l'atelier). Deux sortes de parts, par personne :
 * - celle du téléphone (`POST /site/app/voiture/trajets`) : heures, distance, tracé, lieux de départ et
 *   d'arrivée, péages et carburant estimés ;
 * - celle de l'autoradio : chaque `trajet` reçu par la file (`POST /site/app/voiture/file`), sans position.
 * Une part de l'autoradio qui recouvre pour moitié au moins une part du téléphone lui est rattachée
 * (`lien`) : la liste n'en montre qu'un trajet.
 *
 * `trajets.db` à côté des données du site, mode 600 ; 2 ans, 5 000 parts par personne et par sorte.
 * Jamais vers Home Assistant, ni le mur, ni un tour d'Igor ; le journal ne dit ni lieu, ni position, ni montant.
 */
import Database from "better-sqlite3";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { z } from "zod";
import { texteNet } from "./phone-actions.js";

export const TRAJETS_GARDE_MS = 2 * 365 * 86_400_000;
export const TRAJETS_MAX = 5_000;
export const TRACE_MAX = 2_000;
export const TRACE_RENDUE = 300;
export const TRAJETS_PAR_HEURE = 30;
export const TRAJETS_CORPS_MAX = 128 * 1024;
const DUREE_MAX_MS = 2 * 86_400_000;

const heure = z.number().int().min(0).max(1e13);
const montant = z.number().finite().min(0).max(1000);
const lieu = z.string().max(60).transform(texteNet).pipe(z.string().min(1).max(60));
const point = z.tuple([z.number().finite().min(-90).max(90), z.number().finite().min(-180).max(180)]);

const schemaTelephone = z.object({
  v: z.literal(1),
  id: z.string().regex(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/),
  debut: heure,
  fin: heure,
  distanceM: z.number().finite().min(0).max(5_000_000),
  trace: z.array(point).min(2).max(TRACE_MAX),
  depart: lieu.optional(),
  arrivee: lieu.optional(),
  peagesEur: montant.optional(),
  peagesEstime: z.boolean().optional(),
  carburantEur: montant.optional(),
}).strict().refine((t) => t.fin >= t.debut && t.fin - t.debut <= DUREE_MAX_MS);

export interface TrajetTelephone {
  id: string; debut: number; fin: number; distanceM: number; trace: Array<[number, number]>;
  depart?: string; arrivee?: string; peagesEur?: number; peagesEstime?: boolean; carburantEur?: number;
}

const arrondi = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

/** La part du téléphone, lue strictement (le contrat) ; undefined si elle est fausse. */
export function lireTrajetTelephone(x: unknown): TrajetTelephone | undefined {
  const r = schemaTelephone.safeParse(x);
  if (!r.success) return undefined;
  const { v: _v, ...t } = r.data;
  return { ...t, id: t.id.toLowerCase(), trace: t.trace.map(([a, b]) => [arrondi(a, 5), arrondi(b, 5)]) };
}

export interface TrajetListe {
  id: string; debut: number; fin: number; km: number | null;
  depart: string | null; arrivee: string | null;
  peagesEur: number | null; peagesEstime: boolean | null;
  litres: number | null; carburantEur: number | null; eco: number | null;
  /** Un tracé existe (part du téléphone). */
  trace: boolean;
}
export type TrajetDetail = TrajetListe & { points: Array<[number, number]> };

interface Ligne { owner: string; source: "tel" | "auto"; id: string; debut: number; fin: number; donnees: string; trace: Buffer | null; lien: string | null }

const recouvre = (a0: number, a1: number, b0: number, b1: number): boolean => {
  const commun = Math.min(a1, b1) - Math.max(a0, b0);
  const court = Math.max(1, Math.min(a1 - a0, b1 - b0));
  return commun >= 0 && commun / court >= 0.5;
};

function echantillon<T>(liste: T[], max: number): T[] {
  if (liste.length <= max) return liste;
  const out: T[] = [];
  for (let i = 0; i < max; i++) out.push(liste[Math.round((i * (liste.length - 1)) / (max - 1))]);
  return out;
}

const nombre = (t: Record<string, unknown>, k: string): number | null => {
  const v = t[k];
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
};

export class TrajetsVoiture {
  private readonly db: Database.Database;
  private readonly now: () => number;

  constructor(o: { chemin?: string; now?: () => number } = {}) {
    this.now = o.now ?? Date.now;
    if (o.chemin) {
      if (!existsSync(o.chemin)) writeFileSync(o.chemin, "", { mode: 0o600 });
      chmodSync(o.chemin, 0o600);
    }
    this.db = new Database(o.chemin ?? ":memory:");
    this.db.exec(`CREATE TABLE IF NOT EXISTS parts (
      owner TEXT NOT NULL, source TEXT NOT NULL, id TEXT NOT NULL, debut INTEGER NOT NULL, fin INTEGER NOT NULL,
      donnees TEXT NOT NULL, trace BLOB, lien TEXT, recu INTEGER NOT NULL, PRIMARY KEY (owner, source, id));
      CREATE INDEX IF NOT EXISTS parts_debut ON parts (owner, debut);`);
  }

  /** Range la part du téléphone ; "deja" si cet identifiant l'est déjà. */
  ajouterTelephone(owner: string, t: TrajetTelephone): "ok" | "deja" {
    const donnees = { distanceM: t.distanceM, depart: t.depart ?? null, arrivee: t.arrivee ?? null, peagesEur: t.peagesEur ?? null, peagesEstime: t.peagesEstime ?? null, carburantEur: t.carburantEur ?? null };
    const r = this.db.prepare("INSERT OR IGNORE INTO parts (owner, source, id, debut, fin, donnees, trace, lien, recu) VALUES (?, 'tel', ?, ?, ?, ?, ?, NULL, ?)")
      .run(owner, t.id, t.debut, t.fin, JSON.stringify(donnees), gzipSync(JSON.stringify(t.trace)), this.now());
    if (!r.changes) return "deja";
    // Les parts de l'autoradio encore seules, qui recouvrent celle-ci, lui sont rattachées.
    const seules = this.db.prepare("SELECT id, debut, fin FROM parts WHERE owner = ? AND source = 'auto' AND lien IS NULL AND fin >= ? AND debut <= ?").all(owner, t.debut, t.fin) as Array<{ id: string; debut: number; fin: number }>;
    const lier = this.db.prepare("UPDATE parts SET lien = ? WHERE owner = ? AND source = 'auto' AND id = ?");
    for (const p of seules) if (recouvre(p.debut, p.fin, t.debut, t.fin)) lier.run(t.id, owner, p.id);
    this.purgerPersonne(owner);
    return "ok";
  }

  /** Range le trajet fini de l'autoradio (forme de `Charges.trajet`) ; ignoré sans heures lisibles. */
  ajouterVoiture(owner: string, trip: Record<string, unknown>): void {
    const debut = nombre(trip, "start"), fin = nombre(trip, "end");
    if (debut === null || fin === null || fin < debut || fin - debut > DUREE_MAX_MS) return;
    const donnees = { km: nombre(trip, "distance_km"), litres: nombre(trip, "fuel_l"), eco: nombre(trip, "eco_score") };
    const id = String(Math.round(debut));
    const lien = this.telephoneQuiRecouvre(owner, debut, fin) ?? null;
    const r = this.db.prepare("INSERT OR IGNORE INTO parts (owner, source, id, debut, fin, donnees, trace, lien, recu) VALUES (?, 'auto', ?, ?, ?, ?, NULL, ?, ?)")
      .run(owner, id, Math.round(debut), Math.round(fin), JSON.stringify(donnees), lien, this.now());
    if (r.changes) this.purgerPersonne(owner);
  }

  private telephoneQuiRecouvre(owner: string, debut: number, fin: number): string | undefined {
    const parts = this.db.prepare("SELECT id, debut, fin FROM parts WHERE owner = ? AND source = 'tel' AND fin >= ? AND debut <= ?").all(owner, debut, fin) as Array<{ id: string; debut: number; fin: number }>;
    return parts.find((p) => recouvre(p.debut, p.fin, debut, fin))?.id;
  }

  /** Un trajet du téléphone recouvre-t-il ces heures (le résumé de l'autoradio est alors déjà dit) ? */
  recouvreTelephone(owner: string, debut: number, fin: number): boolean {
    return this.telephoneQuiRecouvre(owner, debut, fin) !== undefined;
  }

  private vers(l: Ligne, liees: Ligne[]): TrajetListe {
    const d = JSON.parse(l.donnees) as Record<string, unknown>;
    if (l.source === "auto") {
      return { id: `v-${l.id}`, debut: l.debut, fin: l.fin, km: nombre(d, "km"), depart: null, arrivee: null, peagesEur: null, peagesEstime: null, litres: nombre(d, "litres"), carburantEur: null, eco: nombre(d, "eco"), trace: false };
    }
    const autos = liees.map((x) => JSON.parse(x.donnees) as Record<string, unknown>);
    const somme = (k: string) => autos.reduce<number | null>((s, a) => { const v = nombre(a, k); return v === null ? s : (s ?? 0) + v; }, null);
    const kmAuto = somme("km");
    const kmTel = nombre(d, "distanceM");
    return {
      id: `t-${l.id}`, debut: l.debut, fin: l.fin,
      km: kmAuto !== null ? arrondi(kmAuto, 1) : kmTel !== null ? arrondi(kmTel / 1000, 1) : null,
      depart: typeof d.depart === "string" ? d.depart : null, arrivee: typeof d.arrivee === "string" ? d.arrivee : null,
      peagesEur: nombre(d, "peagesEur"), peagesEstime: typeof d.peagesEstime === "boolean" ? d.peagesEstime : null,
      litres: (() => { const s = somme("litres"); return s === null ? null : arrondi(s, 2); })(),
      carburantEur: nombre(d, "carburantEur"),
      eco: autos.length ? nombre(autos[autos.length - 1], "eco") : null,
      trace: true,
    };
  }

  private liees(owner: string, id: string): Ligne[] {
    return this.db.prepare("SELECT * FROM parts WHERE owner = ? AND source = 'auto' AND lien = ? ORDER BY debut").all(owner, id) as Ligne[];
  }

  /** Les trajets de la personne, du plus récent, commencés avant `avant` ; `suite` pour la page suivante. */
  liste(owner: string, avant: number | undefined, n: number): { trajets: TrajetListe[]; suite: number | null } {
    const lignes = this.db.prepare("SELECT * FROM parts WHERE owner = ? AND debut < ? AND (source = 'tel' OR lien IS NULL) ORDER BY debut DESC LIMIT ?")
      .all(owner, avant ?? Number.MAX_SAFE_INTEGER, n + 1) as Ligne[];
    const page = lignes.slice(0, n);
    return {
      trajets: page.map((l) => this.vers(l, l.source === "tel" ? this.liees(owner, l.id) : [])),
      suite: lignes.length > n && page.length ? page[page.length - 1].debut : null,
    };
  }

  private ligne(owner: string, id: string): Ligne | undefined {
    const m = /^(t|v)-([0-9a-f-]{1,40})$/.exec(id);
    if (!m) return undefined;
    return this.db.prepare("SELECT * FROM parts WHERE owner = ? AND source = ? AND id = ?").get(owner, m[1] === "t" ? "tel" : "auto", m[2]) as Ligne | undefined;
  }

  /** Un trajet avec son tracé (300 points au plus) ; undefined s'il n'est pas à cette personne. */
  detail(owner: string, id: string): TrajetDetail | undefined {
    const l = this.ligne(owner, id);
    if (!l) return undefined;
    let points: Array<[number, number]> = [];
    if (l.trace) {
      try { points = JSON.parse(gunzipSync(l.trace).toString("utf8")) as Array<[number, number]>; } catch { points = []; }
    }
    return { ...this.vers(l, l.source === "tel" ? this.liees(owner, l.id) : []), points: echantillon(points, TRACE_RENDUE) };
  }

  /** Efface un trajet (et les parts de l'autoradio qui lui sont rattachées). */
  effacer(owner: string, id: string): boolean {
    const l = this.ligne(owner, id);
    if (!l) return false;
    this.db.prepare("DELETE FROM parts WHERE owner = ? AND source = ? AND id = ?").run(owner, l.source, l.id);
    if (l.source === "tel") this.db.prepare("DELETE FROM parts WHERE owner = ? AND source = 'auto' AND lien = ?").run(owner, l.id);
    return true;
  }

  private purgerPersonne(owner: string): void {
    for (const source of ["tel", "auto"]) {
      this.db.prepare(`DELETE FROM parts WHERE owner = ? AND source = ? AND id IN (
        SELECT id FROM parts WHERE owner = ? AND source = ? ORDER BY debut DESC LIMIT -1 OFFSET ?)`).run(owner, source, owner, source, TRAJETS_MAX);
    }
  }

  /** Oublie ce qui a plus de 2 ans. */
  purger(): void {
    this.db.prepare("DELETE FROM parts WHERE debut < ?").run(this.now() - TRAJETS_GARDE_MS);
  }

  close(): void { this.db.close(); }
}
