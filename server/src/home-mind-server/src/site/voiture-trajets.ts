/**
 * Le carnet des trajets (croquis 147, C ; conception `architecture/2026-12-19-api-peages-fin-de-trajet-plein.md`
 * § 4 dans l'atelier). Deux sortes de parts, par personne :
 * - celle du téléphone (`POST /site/app/voiture/trajets`) : heures, distance, tracé, lieux de départ et
 *   d'arrivée, péages et carburant estimés ;
 * - celle de l'autoradio : chaque `trajet` reçu par la file (`POST /site/app/voiture/file`), sans position.
 * Une part de l'autoradio qui recouvre pour moitié au moins une part du téléphone lui est rattachée
 * (`lien`) : la liste n'en montre qu'un trajet.
 *
 * Les péages (croquis 244) : ceux de la part du téléphone, estimés, et les sommes payées lues au téléphone, réunis à la
 * lecture (`voiture-peages.ts`).
 *
 * `trajets.db` à côté des données du site, mode 600 ; 2 ans, 5 000 parts par personne et par sorte.
 * Jamais vers Home Assistant, ni le mur, ni un tour d'Igor ; le journal ne dit ni lieu, ni position, ni montant.
 */
import Database from "better-sqlite3";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { z } from "zod";
import { texteNet } from "./phone-actions.js";
import { peagesSchema, reunis, total, type Paiement, type Peage } from "./voiture-peages.js";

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
  peages: peagesSchema.optional(),
}).strict().refine((t) => t.fin >= t.debut && t.fin - t.debut <= DUREE_MAX_MS);

export interface TrajetTelephone {
  id: string; debut: number; fin: number; distanceM: number; trace: Array<[number, number]>;
  depart?: string; arrivee?: string; peagesEur?: number; peagesEstime?: boolean; carburantEur?: number;
  /** Les gares passées et leur prix estimé (croquis 244) ; absentes d'une ancienne application. */
  peages?: Array<{ eur: number; a: number; nom?: string }>;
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
  /** Les péages un à un, estimés ou payés (croquis 244) ; vide : aucun, ou seulement un total. */
  peages: Peage[];
  /** Un tracé existe (part du téléphone). */
  trace: boolean;
}
export interface MoisDepenses { mois: string; peagesEur: number; carburantEur: number }
/** Le prix du litre à une heure donnée ; null : inconnu. */
export type PrixLitre = (a: number) => number | null;
export type TrajetDetail = TrajetListe & { points: Array<[number, number]> };

export interface PartsVoiture {
  debut: number; fin: number; ids: number[]; km: number | null; litres: number | null;
  /** Faux : un morceau est sans litres, la moyenne n'est pas celle de tout le trajet. */
  complet: boolean;
  eco: number | null; freinages: number | null; ralentiMin: number | null; creux: number | null;
}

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

const MOIS = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

const estimes = (x: unknown): Peage[] =>
  (Array.isArray(x) ? (x as Array<{ eur: number; a: number; nom?: string }>) : []).map((p) => ({ nom: p.nom || null, eur: p.eur, a: p.a, paye: false }));

/** Le trajet, ses péages placés, ses litres corrigés (`k`, voiture-releves.ts) et son carburant au prix du dernier plein. */
function avecPrix(brut: TrajetListe, peages: Peage[], prix?: PrixLitre, k = 1): TrajetListe {
  const t = brut.litres === null ? brut : { ...brut, litres: arrondi(brut.litres * k, 2) };
  const p = t.litres === null ? null : prix?.(t.debut) ?? null;
  const carburantEur = p === null ? t.carburantEur : arrondi((t.litres ?? 0) * p, 2);
  const somme = total(peages);
  // Une ancienne part ne donne qu'un total : il tient tant que les sommes payées ne le dépassent pas.
  if (!peages.length || (!t.peages.length && (t.peagesEur ?? 0) > somme)) return { ...t, peages, carburantEur };
  return { ...t, peages, peagesEur: somme, peagesEstime: peages.some((x) => !x.paye), carburantEur };
}

/**
 * L'identifiant nu, tel que le téléphone l'a créé : il remplace sa part par une autre (un trajet repris), il ne l'efface
 * pas. Avec `t-` ou `v-`, c'est la personne qui efface un trajet de la liste.
 */
export const remplace = (id: string): boolean => !/^[tv]-/.test(id);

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
      CREATE INDEX IF NOT EXISTS parts_debut ON parts (owner, debut);
      CREATE TABLE IF NOT EXISTS paiements (owner TEXT NOT NULL, id TEXT NOT NULL, eur REAL NOT NULL, a INTEGER NOT NULL, nom TEXT, PRIMARY KEY (owner, id));
      CREATE TABLE IF NOT EXISTS effaces (owner TEXT NOT NULL, debut INTEGER NOT NULL, fin INTEGER NOT NULL, PRIMARY KEY (owner, debut, fin));`);
  }

  /** Range la part du téléphone ; "deja" si cet identifiant l'est déjà. */
  ajouterTelephone(owner: string, t: TrajetTelephone): "ok" | "deja" {
    const donnees = { distanceM: t.distanceM, depart: t.depart ?? null, arrivee: t.arrivee ?? null, peagesEur: t.peagesEur ?? null, peagesEstime: t.peagesEstime ?? null, carburantEur: t.carburantEur ?? null, ...(t.peages ? { peages: t.peages } : {}) };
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
    if (this.estEfface(owner, debut, fin)) return;
    const donnees = { km: nombre(trip, "distance_km"), litres: nombre(trip, "fuel_l"), eco: nombre(trip, "eco_score"), freinages: nombre(trip, "harsh_brake"), ralentiMin: nombre(trip, "idle_min"), creux: nombre(trip, "crank_v") };
    const id = String(Math.round(debut));
    const lien = this.telephoneQuiRecouvre(owner, debut, fin) ?? null;
    const r = this.db.prepare("INSERT OR IGNORE INTO parts (owner, source, id, debut, fin, donnees, trace, lien, recu) VALUES (?, 'auto', ?, ?, ?, ?, NULL, ?, ?)")
      .run(owner, id, Math.round(debut), Math.round(fin), JSON.stringify(donnees), lien, this.now());
    if (r.changes) this.purgerPersonne(owner);
  }

  /** Une somme payée au badge ; "deja" si cet identifiant l'est déjà. */
  ajouterPaiement(owner: string, p: { id: string; eur: number; a: number; nom?: string }): "ok" | "deja" {
    const r = this.db.prepare("INSERT OR IGNORE INTO paiements (owner, id, eur, a, nom) VALUES (?, ?, ?, ?, ?)").run(owner, p.id, p.eur, p.a, p.nom || null);
    if (!r.changes) return "deja";
    this.db.prepare("DELETE FROM paiements WHERE owner = ? AND id IN (SELECT id FROM paiements WHERE owner = ? ORDER BY a DESC LIMIT -1 OFFSET ?)").run(owner, owner, TRAJETS_MAX);
    return "ok";
  }

  /** La personne a effacé un trajet à ces heures : ce que l'autoradio envoie plus tard (il s'éteint avec le contact) ne le fait pas revenir. */
  estEfface(owner: string, debut: number, fin: number): boolean {
    const l = this.db.prepare("SELECT debut, fin FROM effaces WHERE owner = ? AND fin >= ? AND debut <= ?").all(owner, debut, fin) as Array<{ debut: number; fin: number }>;
    return l.some((e) => recouvre(e.debut, e.fin, debut, fin));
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
      return { id: `v-${l.id}`, debut: l.debut, fin: l.fin, km: nombre(d, "km"), depart: null, arrivee: null, peagesEur: null, peagesEstime: null, peages: [], litres: nombre(d, "litres"), carburantEur: null, eco: nombre(d, "eco"), trace: false };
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
      peages: estimes(d.peages),
      litres: (() => { const s = somme("litres"); return s === null ? null : arrondi(s, 2); })(),
      carburantEur: nombre(d, "carburantEur"),
      eco: autos.length ? nombre(autos[autos.length - 1], "eco") : null,
      trace: true,
    };
  }

  /** Tous les trajets de la personne, du plus récent, paiements placés, et les paiements d'aucun trajet. */
  private tous(owner: string, prix?: PrixLitre, k = 1): { trajets: TrajetListe[]; seuls: Paiement[]; places: string[][] } {
    const lignes = this.db.prepare("SELECT owner, source, id, debut, fin, donnees, lien FROM parts WHERE owner = ? ORDER BY debut DESC").all(owner) as Ligne[];
    const liees = new Map<string, Ligne[]>();
    for (const l of lignes) if (l.lien !== null) liees.set(l.lien, [l, ...(liees.get(l.lien) ?? [])]);
    const trajets = lignes.filter((l) => l.source === "tel" || l.lien === null).map((l) => this.vers(l, l.source === "tel" ? liees.get(l.id) ?? [] : []));
    const paiements = this.db.prepare("SELECT id, eur, a, nom FROM paiements WHERE owner = ?").all(owner) as Paiement[];
    const { peages, seuls, places } = reunis(trajets.map((t) => ({ debut: t.debut, fin: t.fin, estimes: t.peages })), paiements);
    return { seuls, places, trajets: trajets.map((t, i) => avecPrix(t, peages[i], prix, k)) };
  }

  /** Les trajets de la personne, du plus récent, commencés avant `avant` ; `suite` pour la page suivante. */
  liste(owner: string, avant: number | undefined, n: number, prix?: PrixLitre, k = 1): { trajets: TrajetListe[]; suite: number | null } {
    const l = this.tous(owner, prix, k).trajets.filter((t) => t.debut < (avant ?? Number.MAX_SAFE_INTEGER));
    const page = l.slice(0, n);
    return { trajets: page, suite: l.length > n && page.length ? page[page.length - 1].debut : null };
  }

  /** Péages et carburant par mois (heure de Paris), du plus récent ; un péage hors de tout trajet compte aussi. */
  depenses(owner: string, prix?: PrixLitre, k = 1): MoisDepenses[] {
    const m = new Map<string, MoisDepenses>();
    const ajoute = (a: number, peages: number, carburant: number) => {
      const mois = MOIS.format(a).slice(0, 7);
      const v = m.get(mois) ?? { mois, peagesEur: 0, carburantEur: 0 };
      m.set(mois, { mois, peagesEur: arrondi(v.peagesEur + peages, 2), carburantEur: arrondi(v.carburantEur + carburant, 2) });
    };
    const { trajets, seuls } = this.tous(owner, prix, k);
    for (const t of trajets) ajoute(t.debut, t.peagesEur ?? 0, t.carburantEur ?? 0);
    for (const p of seuls) ajoute(p.a, p.eur, 0);
    return [...m.values()].sort((a, b) => (a.mois < b.mois ? 1 : -1)).slice(0, 12);
  }

  private ligne(owner: string, id: string): Ligne | undefined {
    const m = /^(t|v)-([0-9a-f-]{1,40})$/.exec(remplace(id) ? `t-${id}` : id);
    if (!m) return undefined;
    return this.db.prepare("SELECT * FROM parts WHERE owner = ? AND source = ? AND id = ?").get(owner, m[1] === "t" ? "tel" : "auto", m[2]) as Ligne | undefined;
  }

  /** Un trajet avec son tracé (300 points au plus) ; undefined s'il n'est pas à cette personne. */
  detail(owner: string, id: string, prix?: PrixLitre, k = 1): TrajetDetail | undefined {
    const l = this.ligne(owner, id);
    if (!l) return undefined;
    let points: Array<[number, number]> = [];
    if (l.trace) {
      try { points = JSON.parse(gunzipSync(l.trace).toString("utf8")) as Array<[number, number]>; } catch { points = []; }
    }
    const cle = `${l.source === "tel" ? "t" : "v"}-${l.id}`;
    const t = this.tous(owner, prix, k).trajets.find((x) => x.id === cle) ?? this.vers(l, []);
    return { ...t, points: echantillon(points, TRACE_RENDUE) };
  }

  /** Ce que l'autoradio a dit d'un trajet : ses parts (un trajet repris en a plusieurs), brutes ; undefined : trajet inconnu. */
  voiture(owner: string, id: string): PartsVoiture | undefined {
    const l = this.ligne(owner, id);
    if (!l) return undefined;
    const autos = l.source === "auto" ? [l]
      : this.db.prepare("SELECT * FROM parts WHERE owner = ? AND source = 'auto' AND lien = ? ORDER BY debut").all(owner, l.id) as Ligne[];
    const d = autos.map((x) => JSON.parse(x.donnees) as Record<string, unknown>);
    const total = (parts: typeof d, k: string) => parts.reduce<number | null>((s, x) => { const v = nombre(x, k); return v === null ? s : (s ?? 0) + v; }, null);
    const somme = (k: string) => total(d, k);
    // La moyenne ne compte que les morceaux dont on a les kilomètres et les litres.
    const mesures = d.filter((x) => nombre(x, "km") !== null && nombre(x, "litres") !== null);
    return {
      debut: l.debut, fin: l.fin, ids: autos.map((x) => Number(x.id)), km: total(mesures, "km"), litres: total(mesures, "litres"), complet: mesures.length === d.length,
      eco: d.length ? nombre(d[d.length - 1], "eco") : null, freinages: somme("freinages"), ralentiMin: somme("ralentiMin"), creux: d.length ? nombre(d[0], "creux") : null,
    };
  }

  /** La tension au démarrage de chaque trajet, quand elle a été vue. */
  creux(owner: string): Array<{ a: number; v: number }> {
    return (this.db.prepare("SELECT debut, donnees FROM parts WHERE owner = ? AND source = 'auto' ORDER BY debut").all(owner) as Array<{ debut: number; donnees: string }>)
      .flatMap((l) => { const v = nombre(JSON.parse(l.donnees) as Record<string, unknown>, "creux"); return v ? [{ a: l.debut, v }] : []; });
  }

  /** Le trajet en cours à cet instant ; null : aucun. */
  trajetA(owner: string, a: number): string | null {
    const l = this.db.prepare("SELECT source, id, lien FROM parts WHERE owner = ? AND debut <= ? AND fin >= ? ORDER BY source DESC LIMIT 1").get(owner, a, a) as Pick<Ligne, "source" | "id" | "lien"> | undefined;
    return !l ? null : l.source === "tel" ? `t-${l.id}` : l.lien ? `t-${l.lien}` : `v-${l.id}`;
  }

  /**
   * Efface un trajet et les parts de l'autoradio qui lui sont rattachées ; `paiements` : ses sommes payées aussi. Avec un
   * identifiant nu (`remplace`), tout cela reste, pour la part qui vient.
   */
  effacer(owner: string, id: string, paiements = false): boolean {
    const l = this.ligne(owner, id);
    if (!l) return false;
    if (paiements) {
      const { trajets, places } = this.tous(owner);
      const i = trajets.findIndex((t) => t.id === `${l.source === "tel" ? "t" : "v"}-${l.id}`);
      const ote = this.db.prepare("DELETE FROM paiements WHERE owner = ? AND id = ?");
      for (const p of places[i] ?? []) ote.run(owner, p);
    }
    this.db.prepare("DELETE FROM parts WHERE owner = ? AND source = ? AND id = ?").run(owner, l.source, l.id);
    if (remplace(id)) {
      this.db.prepare("UPDATE parts SET lien = NULL WHERE owner = ? AND source = 'auto' AND lien = ?").run(owner, l.id);
      return true;
    }
    this.db.prepare("INSERT OR IGNORE INTO effaces (owner, debut, fin) VALUES (?, ?, ?)").run(owner, l.debut, l.fin);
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
    this.db.prepare("DELETE FROM effaces WHERE debut < ?").run(this.now() - TRAJETS_GARDE_MS);
    this.db.prepare("DELETE FROM paiements WHERE a < ?").run(this.now() - TRAJETS_GARDE_MS);
  }

  close(): void { this.db.close(); }
}
