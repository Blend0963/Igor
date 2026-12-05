/**
 * La page « Coûts » (contrat K6) : ce qu'Igor coûte, en euros, par mois calendaire de la maison,
 * par porte d'entrée, par sorte (conversation, titres, mémoire, OCR, recherche, voix), par jour et
 * par modèle ; une alerte une fois par mois au-delà d'un montant choisi (rien n'est coupé).
 *
 * Les dépenses arrivent par llm/depenses.ts (`setPuitsDepenses((d) => compteur.noter(d))`) et sont
 * écrites dans `couts.db` (sqlite) : on repart de zéro, l'ancien compteur de l'add-on (workspace.db,
 * en dollars) n'est pas repris. Chaque ligne est chiffrée à son arrivée aux tarifs du moment ; un
 * modèle sans tarif est noté « sans tarif » (jamais gratuit) et se chiffre quand on lui donne un prix
 * (les lignes du mois en cours sont alors recalculées). Douze mois sont gardés.
 *
 * Tarifs (euros par million de jetons, [entrée, sortie]) : ceux de llm/prices.ts, repris tels quels
 * en euros (les prix publics de Mistral ont les mêmes chiffres en euros et en dollars : à vérifier
 * sur la facture), complétés ou remplacés par le réglage `tarifs` (K2). Le cache compte à 10 %.
 * Pour une synthèse vocale, le tarif d'entrée de son modèle se lit en euros par million de caractères.
 */
import Database from "better-sqlite3";
import { DEFAULT_PRICES, CACHED_INPUT_RATE } from "../llm/prices.js";
import { ocrPricePer1000Pages } from "../llm/mistral-platform.js";
import { SORTES, type Depense, type SorteDepense } from "../llm/depenses.js";
import { localParts } from "../jobs/scheduler.js";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { DeviceMessages } from "./device-messages.js";

/** La recherche web de Mistral, en euros pour 1 000 recherches (prix public, à vérifier sur la facture). */
export const RECHERCHE_EUR_1000 = 30;
/** La transcription (Voxtral), en euros par minute d'audio (prix public, à vérifier). */
export const STT_EUR_MINUTE = 0.001;
/** Douze mois gardés (et le mois en cours). */
const MOIS_GARDES = 13;
const MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;
export const MODELE_NOM = /^[a-z0-9][a-z0-9._:/-]{0,79}$/;

/** Ce que la page Coûts lit et écrit des réglages du cœur (K2, lot R). */
export interface ReglagesCouts {
  lire(cle: "couts_alerte" | "tarifs" | "prix_ocr"): unknown;
  ecrire(valeurs: Record<string, unknown>, par: string): Promise<unknown>;
}

/** Les surcharges du réglage `tarifs` : un objet ou son JSON ; ce qui est illisible est ignoré. */
export function tarifsReglage(valeur: unknown): Record<string, [number, number]> {
  let v = valeur;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return {};
    }
  }
  const out: Record<string, [number, number]> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, p] of Object.entries(v as Record<string, unknown>)) {
    const nom = k.toLowerCase();
    if (MODELE_NOM.test(nom) && Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0)) out[nom] = [p[0], p[1]];
  }
  return out;
}

/** La table des tarifs en euros : par défaut, puis le réglage. */
export function tarifsEuros(reglage: unknown): Record<string, [number, number]> {
  return { ...DEFAULT_PRICES, ...tarifsReglage(reglage) };
}

/** Le tarif d'un modèle (préfixe le plus long, sans le fournisseur), ou undefined. */
export function tarifDe(modele: string, table: Record<string, [number, number]>): [number, number] | undefined {
  const nom = modele.toLowerCase().replace(/^.*\//, "");
  const cle = Object.keys(table)
    .sort((a, b) => b.length - a.length)
    .find((k) => nom.startsWith(k));
  return cle ? table[cle] : undefined;
}

export const euros = (n: number) => (Number.isInteger(n) ? `${n} €` : `${n.toFixed(2).replace(".", ",")} €`);

export interface CompteurDeps {
  /** Le fichier (couts.db) ; sans lui, en mémoire. */
  chemin?: string;
  reglages: ReglagesCouts;
  /** Le fuseau de la maison (les jours et les mois sont les siens). */
  fuseau?: () => string;
  /** Le modèle local (VM IA) : gratuit, hors total. Par défaut, LOCAL_LLM_MODEL quand LOCAL_LLM_URL est réglé. */
  estLocal?: (modele: string) => boolean;
  /** Prévenir le propriétaire (ses téléphones) : l'alerte. */
  prevenir?: (titre: string, texte: string) => void;
  now?: () => number;
  log: (line: string) => void;
}

interface Ligne {
  id: number; sorte: string; modele: string | null; appels: number; entree: number; cache: number; sortie: number;
  pages: number; recherches: number; secondes: number; caracteres: number;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);

export class Compteur {
  private db: Database.Database;
  private readonly now: () => number;

  constructor(private readonly deps: CompteurDeps) {
    this.now = deps.now ?? Date.now;
    this.db = new Database(deps.chemin ?? ":memory:");
    if (deps.chemin) this.db.pragma("journal_mode = WAL");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS depenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        a INTEGER NOT NULL,
        jour TEXT NOT NULL,
        mois TEXT NOT NULL,
        personne TEXT,
        porte TEXT,
        sorte TEXT NOT NULL,
        modele TEXT,
        appels INTEGER NOT NULL DEFAULT 0,
        entree INTEGER NOT NULL DEFAULT 0,
        cache INTEGER NOT NULL DEFAULT 0,
        sortie INTEGER NOT NULL DEFAULT 0,
        pages INTEGER NOT NULL DEFAULT 0,
        recherches INTEGER NOT NULL DEFAULT 0,
        secondes REAL NOT NULL DEFAULT 0,
        caracteres INTEGER NOT NULL DEFAULT 0,
        eur REAL
      );
      CREATE INDEX IF NOT EXISTS idx_depenses_mois ON depenses(mois);
      CREATE TABLE IF NOT EXISTS alertes (mois TEXT PRIMARY KEY, a INTEGER NOT NULL);
    `);
  }

  private fuseau(): string {
    try {
      return this.deps.fuseau?.() || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  }

  /** Le jour et le mois de la maison d'un instant. */
  private jourDe(t: number): { jour: string; mois: string; j: number } {
    const p = localParts(new Date(t), this.fuseau());
    const mois = `${p.y}-${String(p.m).padStart(2, "0")}`;
    return { jour: `${mois}-${String(p.d).padStart(2, "0")}`, mois, j: p.d };
  }

  private estLocal(modele: string): boolean {
    if (this.deps.estLocal) return this.deps.estLocal(modele);
    const url = (process.env.LOCAL_LLM_URL ?? "").trim();
    return !!url && modele === ((process.env.LOCAL_LLM_MODEL ?? "").trim() || "qwen3-8b");
  }

  private table(): Record<string, [number, number]> {
    return tarifsEuros(this.deps.reglages.lire("tarifs"));
  }

  private prixOcr(): number {
    const v = Number(this.deps.reglages.lire("prix_ocr"));
    return this.deps.reglages.lire("prix_ocr") !== undefined && this.deps.reglages.lire("prix_ocr") !== null && Number.isFinite(v) && v >= 0 ? v : ocrPricePer1000Pages();
  }

  /** Le prix d'une ligne, ou null (sans tarif). */
  private chiffrer(l: Omit<Ligne, "id">, table: Record<string, [number, number]>): number | null {
    const jetons = () => {
      if (!l.modele) return null;
      const t = tarifDe(l.modele, table);
      if (!t) return null;
      const cache = Math.min(l.cache, l.entree);
      return ((l.entree - cache) * t[0] + cache * t[0] * CACHED_INPUT_RATE + l.sortie * t[1]) / 1e6;
    };
    if (l.modele && this.estLocal(l.modele)) return 0;
    switch (l.sorte as SorteDepense) {
      case "ocr":
        return (l.pages * this.prixOcr()) / 1000;
      case "recherche":
        return (l.recherches * RECHERCHE_EUR_1000) / 1000 + (l.entree || l.sortie ? jetons() ?? 0 : 0);
      case "voix": {
        if (l.secondes) return (l.secondes / 60) * STT_EUR_MINUTE;
        if (l.caracteres && l.modele) {
          const t = tarifDe(l.modele, table);
          return t ? (l.caracteres * t[0]) / 1e6 : null;
        }
        return null;
      }
      default:
        return jetons();
    }
  }

  /** Une dépense arrive : écrite, chiffrée ; l'alerte du mois est vérifiée. */
  noter(d: Depense): void {
    if (!(SORTES as readonly string[]).includes(d.sorte)) return;
    const a = this.now();
    const { jour, mois } = this.jourDe(a);
    const l: Omit<Ligne, "id"> = {
      sorte: d.sorte, modele: d.modele ? d.modele.slice(0, 120) : null,
      appels: Math.round(num(d.appels ?? 1)), entree: Math.round(num(d.entree)), cache: Math.round(num(d.cache)), sortie: Math.round(num(d.sortie)),
      pages: Math.round(num(d.pages)), recherches: Math.round(num(d.recherches)), secondes: num(d.secondes), caracteres: Math.round(num(d.caracteres)),
    };
    const eur = this.chiffrer(l, this.table());
    this.db
      .prepare(
        `INSERT INTO depenses (a, jour, mois, personne, porte, sorte, modele, appels, entree, cache, sortie, pages, recherches, secondes, caracteres, eur)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(a, jour, mois, d.personne ?? null, d.porte ?? null, l.sorte, l.modele, l.appels, l.entree, l.cache, l.sortie, l.pages, l.recherches, l.secondes, l.caracteres, eur);
    this.verifierAlerte(mois);
  }

  private totalDu(mois: string): number {
    return (this.db.prepare(`SELECT COALESCE(SUM(eur), 0) t FROM depenses WHERE mois = ?`).get(mois) as { t: number }).t;
  }

  /** L'alerte du réglage `couts_alerte` (euros), ou null. */
  alerte(): number | null {
    const v = this.deps.reglages.lire("couts_alerte");
    const n = typeof v === "string" && v.trim() ? Number(v) : v;
    return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
  }

  private verifierAlerte(mois: string): void {
    const seuil = this.alerte();
    if (seuil === null) return;
    const total = this.totalDu(mois);
    if (total <= seuil) return;
    if (this.db.prepare(`SELECT 1 FROM alertes WHERE mois = ?`).get(mois)) return;
    this.db.prepare(`INSERT INTO alertes (mois, a) VALUES (?, ?)`).run(mois, this.now());
    this.deps.log(`[couts] alerte du mois ${mois} : ${euros(seuil)} passés`);
    try {
      this.deps.prevenir?.("Igor · coûts", `Les coûts d'Igor ont passé ${euros(seuil)} ce mois-ci (${euros(Math.round(total * 100) / 100)}). Rien n'est coupé.`);
    } catch {
      this.deps.log("[couts] l'alerte n'a pas pu être envoyée");
    }
  }

  /** Change le montant de l'alerte ; un seuil plus haut que le total du mois peut prévenir de nouveau. */
  async changerAlerte(eur: number | null, par: string): Promise<void> {
    await this.deps.reglages.ecrire({ couts_alerte: eur }, par);
    const { mois } = this.jourDe(this.now());
    if (eur === null || eur >= this.totalDu(mois)) this.db.prepare(`DELETE FROM alertes WHERE mois = ?`).run(mois);
    this.deps.log(`[couts] alerte ${eur === null ? "retirée" : `à ${euros(eur)}`} par ${par}`);
  }

  /** Donne ou retire des tarifs (null retire) ; les lignes du mois en cours sont rechiffrées. */
  async changerTarifs(changes: Record<string, [number, number] | null>, par: string): Promise<void> {
    const surcharges = tarifsReglage(this.deps.reglages.lire("tarifs"));
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) delete surcharges[k.toLowerCase()];
      else surcharges[k.toLowerCase()] = v;
    }
    await this.deps.reglages.ecrire({ tarifs: surcharges }, par);
    const table = tarifsEuros(surcharges);
    const { mois } = this.jourDe(this.now());
    const lignes = this.db.prepare(`SELECT * FROM depenses WHERE mois = ?`).all(mois) as Ligne[];
    const maj = this.db.prepare(`UPDATE depenses SET eur = ? WHERE id = ?`);
    this.db.transaction(() => {
      for (const l of lignes) maj.run(this.chiffrer(l, table), l.id);
    })();
    this.deps.log(`[couts] tarifs changés par ${par} (${Object.keys(changes).length})`);
  }

  /** Les tarifs utilisés, lisibles, et ce que la page doit savoir pour les donner. */
  tarifs() {
    const surcharges = tarifsReglage(this.deps.reglages.lire("tarifs"));
    const table = tarifsEuros(surcharges);
    const { mois } = this.jourDe(this.now());
    return {
      tarifs: Object.entries(table)
        .map(([modele, [entree, sortie]]) => ({ modele, entree, sortie, origine: modele in surcharges ? "vous" : "defaut" }))
        .sort((a, b) => a.modele.localeCompare(b.modele)),
      cache: CACHED_INPUT_RATE,
      ocr: this.prixOcr(),
      recherche: RECHERCHE_EUR_1000,
      transcriptionMinute: STT_EUR_MINUTE,
      sansTarif: this.mois(mois).sansTarif.modeles,
    };
  }

  /** Le mois (YYYY-MM) au format K6, avec en plus les douze mois, la projection et ce qui est sans tarif. */
  mois(mois: string) {
    if (!MOIS.test(mois)) throw new Error("mois mal formé");
    this.purger();
    const maintenant = this.jourDe(this.now());
    const somme = (col: string) =>
      (this.db.prepare(`SELECT ${col} k, COALESCE(SUM(eur), 0) eur FROM depenses WHERE mois = ? GROUP BY ${col} ORDER BY eur DESC`).all(mois) as Array<{ k: string | null; eur: number }>);
    const total = this.totalDu(mois);
    const parSorteBrut = new Map(somme("sorte").map((r) => [r.k, r.eur]));
    const [y, m] = mois.split("-").map(Number);
    const joursDuMois = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const enCours = mois === maintenant.mois;
    const derniers = enCours ? maintenant.j : mois > maintenant.mois ? 0 : joursDuMois;
    const parJourBrut = new Map(
      (this.db.prepare(`SELECT jour, COALESCE(SUM(eur), 0) eur FROM depenses WHERE mois = ? GROUP BY jour`).all(mois) as Array<{ jour: string; eur: number }>).map((r) => [r.jour, r.eur])
    );
    const parJour = Array.from({ length: derniers }, (_, i) => {
      const jour = `${mois}-${String(i + 1).padStart(2, "0")}`;
      return { jour, eur: parJourBrut.get(jour) ?? 0 };
    });
    const parModele = (
      this.db
        .prepare(
          `SELECT modele, COALESCE(SUM(eur), 0) eur, SUM(entree) entree, SUM(sortie) sortie, SUM(appels) appels, SUM(eur IS NULL) sans
           FROM depenses WHERE mois = ? AND modele IS NOT NULL GROUP BY modele ORDER BY eur DESC`
        )
        .all(mois) as Array<{ modele: string; eur: number; entree: number; sortie: number; appels: number; sans: number }>
    ).map((r) => ({
      modele: r.modele, eur: r.eur, jetonsEntree: r.entree, jetonsSortie: r.sortie, appels: r.appels, sansTarif: r.sans > 0,
      ...(this.estLocal(r.modele) ? { local: true } : {}),
    }));
    const sans = this.db.prepare(`SELECT COALESCE(SUM(appels), 0) n FROM depenses WHERE mois = ? AND eur IS NULL`).get(mois) as { n: number };
    const modelesSans = (this.db.prepare(`SELECT DISTINCT modele FROM depenses WHERE mois = ? AND eur IS NULL AND modele IS NOT NULL`).all(mois) as Array<{ modele: string }>).map((r) => r.modele);
    const appels = (this.db.prepare(`SELECT COALESCE(SUM(appels), 0) n FROM depenses WHERE mois = ?`).get(mois) as { n: number }).n;
    const douzeMois = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(y, m - 12 + i, 1));
      const k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      return { mois: k, eur: this.totalDu(k) };
    });
    const plusCher = parJour.reduce<{ jour: string; eur: number } | null>((a, j) => (j.eur > (a?.eur ?? 0) ? j : a), null);
    return {
      mois,
      total,
      alerte: this.alerte(),
      parPorte: somme("porte").filter((r) => r.k !== null).map((r) => ({ porte: r.k as string, eur: r.eur })),
      parSorte: SORTES.map((sorte) => ({ sorte, eur: parSorteBrut.get(sorte) ?? 0 })),
      parJour,
      parModele,
      appels,
      sansTarif: { appels: sans.n, modeles: modelesSans },
      enCours,
      projection: enCours && maintenant.j > 0 ? (total / maintenant.j) * joursDuMois : null,
      precedent: douzeMois[10].eur,
      douzeMois,
      jourLePlusCher: plusCher,
    };
  }

  /** Au-delà de douze mois, les lignes partent. */
  private purger(): void {
    const { mois } = this.jourDe(this.now());
    const [y, m] = mois.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - MOIS_GARDES, 1));
    const limite = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    this.db.prepare(`DELETE FROM depenses WHERE mois < ?`).run(limite);
  }

  close(): void {
    this.db.close();
  }
}

/**
 * Prévenir le propriétaire sur ses téléphones (appareils actifs, rôle `notify`, `owner` = le
 * propriétaire) ; sans téléphone, `repli` (la notification de Home Assistant).
 */
export function prevenirProprietaire(deps: {
  proprietaire: () => string | undefined;
  appareils: { list(): Device[] };
  roles: readonly Role[];
  messages?: Pick<DeviceMessages, "notify">;
  repli?: (titre: string, texte: string) => void | Promise<void>;
}): (titre: string, texte: string) => void {
  return (titre, texte) => {
    const qui = deps.proprietaire();
    const notifient = new Set(deps.roles.filter((r) => r.device && r.notify).map((r) => r.name));
    const tels = qui ? deps.appareils.list().filter((d) => d.state === "active" && d.owner === qui && notifient.has(d.role)) : [];
    let n = 0;
    for (const d of tels) n += deps.messages?.notify(d.id, titre, texte) ?? 0;
    if (!n) void Promise.resolve(deps.repli?.(titre, texte)).catch(() => undefined);
  };
}
