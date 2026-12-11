/**
 * Le magasin des réglages du cœur (contrat K2).
 *
 *   <dir>/reglages.json      (600) { version: 1, valeurs: { <clé>: <valeur> }, historique: [ { a, par, cles, avant } ] }
 *   <dir>/secrets/<clé>      (600, dossier 700) un fichier par secret, la valeur seule
 *
 * - Toute valeur est vérifiée (settings/schema.ts) avant d'être écrite ; une demande dont
 *   une seule valeur est refusée n'écrit rien.
 * - Un reglages.json illisible est mis de côté (`reglages.json.casse-<date>`) et Igor part
 *   des valeurs par défaut ; une valeur fausse dans un fichier lisible est laissée de côté.
 * - L'historique garde les 10 derniers changements, chacun avec l'état d'AVANT lui (`avant`),
 *   jamais un secret ; `revenir(i)` remet l'état d'avant le changement n° i.
 * - Les secrets sont écrits seulement : rien ici ne les rend, sauf `lireSecret`, réservé à
 *   settings/apply.ts (la variable d'environnement du processus) et à site/cle-degradee.ts
 *   (la clé Mistral distribuée aux appareils qui y ont droit).
 * - Le magasin ne note pas les gestes sur les secrets : les routes le font (qui, d'où), sans la valeur.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { REGLAGES, RETIRES, SECRETS, reglage, secret, verifierValeur } from "./schema.js";

export const HISTORIQUE_MAX = 10;
export const SECRET_MAX = 4096;

export type Valeurs = Record<string, unknown>;
export interface EntreeHistorique { a: number; par: string; cles: string[] }
interface EntreeStockee extends EntreeHistorique { avant: Valeurs }

export type Ecriture = { ok: true; cles: string[] } | { ok: false; erreurs: Record<string, string> };
export type Geste = { ok: true } | { ok: false; erreur: string };

export interface ReglagesStoreOptions {
  dir: string;
  now?: () => number;
  log?: (line: string) => void;
  /** L'environnement du processus (pour juger qu'un fournisseur a sa clé). */
  env?: NodeJS.ProcessEnv;
}

const PLAIN = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const CONTROLE = /[\u0000-\u001f\u007f]/;

export class ReglagesStore {
  readonly dir: string;
  private readonly file: string;
  private readonly secretsDir: string;
  private readonly now: () => number;
  private readonly log: (line: string) => void;
  private readonly env: NodeJS.ProcessEnv;
  private etat: Valeurs = {};
  private histo: EntreeStockee[] = [];
  private readonly auDemarrage: Valeurs;
  private secretsChanges = false;
  /**
   * Les variables telles qu'igor.env les donnait avant que le magasin ne les remplace
   * (settings/apply.ts les note ici) : c'est l'amorçage, que l'on regarde pour juger
   * qu'un fournisseur a une clé ailleurs que dans le magasin.
   */
  readonly amorce = new Map<string, string | undefined>();

  constructor(options: ReglagesStoreOptions) {
    this.dir = options.dir;
    this.file = path.join(this.dir, "reglages.json");
    this.secretsDir = path.join(this.dir, "secrets");
    this.now = options.now ?? Date.now;
    this.log = options.log ?? ((l) => console.log(l));
    this.env = options.env ?? process.env;
    this.charger();
    this.auDemarrage = { ...this.etat };
  }

  // ---- lecture ---------------------------------------------------------------------

  private charger(): void {
    let texte: string;
    try {
      texte = readFileSync(this.file, "utf8");
    } catch {
      return; // pas encore de fichier : les défauts
    }
    let lu: unknown;
    try {
      lu = JSON.parse(texte);
      if (!PLAIN(lu) || !PLAIN(lu.valeurs)) throw new Error("forme");
    } catch {
      const cote = `${this.file}.casse-${new Date(this.now()).toISOString().replace(/[:.]/g, "-")}`;
      try {
        renameSync(this.file, cote);
      } catch {
        // Même sans pouvoir le déplacer, on ne s'en sert pas.
      }
      this.log(`[reglages] reglages.json illisible : mis de côté (${path.basename(cote)}), Igor part des valeurs par défaut`);
      return;
    }
    const brut = lu as { valeurs: Record<string, unknown>; historique?: unknown };
    this.etat = this.nettoyer(brut.valeurs, true);
    if (Array.isArray(brut.historique)) {
      for (const e of brut.historique.slice(0, HISTORIQUE_MAX)) {
        if (!PLAIN(e) || typeof e.a !== "number" || typeof e.par !== "string" || !Array.isArray(e.cles) || !PLAIN(e.avant)) continue;
        this.histo.push({ a: e.a, par: e.par.slice(0, 200), cles: e.cles.filter((c): c is string => typeof c === "string" && !!reglage(c)), avant: this.nettoyer(e.avant, false) });
      }
    }
  }

  /** Ne garde que les clés connues aux valeurs justes. */
  private nettoyer(valeurs: Record<string, unknown>, dire: boolean): Valeurs {
    const out: Valeurs = {};
    for (const cle of Object.keys(valeurs)) {
      if (RETIRES.has(cle)) continue;
      const v = verifierValeur(cle, valeurs[cle]);
      if (v.ok && v.valeur !== undefined) out[cle] = v.valeur;
      else if (!v.ok && dire) this.log(`[reglages] réglage « ${cle.slice(0, 40)} » laissé de côté : ${v.raison}`);
    }
    return out;
  }

  valeurs(): Valeurs {
    return structuredClone(this.etat);
  }

  valeur(cle: string): unknown {
    return Object.prototype.hasOwnProperty.call(this.etat, cle) ? structuredClone(this.etat[cle]) : undefined;
  }

  historique(): EntreeHistorique[] {
    return this.histo.map((e) => ({ a: e.a, par: e.par, cles: [...e.cles] }));
  }

  secrets(): Record<string, "reglee" | "vide"> {
    const out: Record<string, "reglee" | "vide"> = {};
    for (const s of SECRETS) out[s.cle] = this.lireSecret(s.cle) ? "reglee" : "vide";
    return out;
  }

  /** Réservé à settings/apply.ts et site/cle-degradee.ts : jamais vers un journal ou un fichier. */
  lireSecret(cle: string): string | undefined {
    if (!secret(cle)) return undefined;
    try {
      const v = readFileSync(path.join(this.secretsDir, cle), "utf8").trim();
      return v || undefined;
    } catch {
      return undefined;
    }
  }

  /** Vrai quand un réglage lu au démarrage, ou un secret, a changé depuis. */
  redemarrageAttendu(): boolean {
    if (this.secretsChanges) return true;
    return REGLAGES.some((r) => r.redemarrage && !same(this.etat[r.cle], this.auDemarrage[r.cle]));
  }

  // ---- écriture ----------------------------------------------------------------------

  modifier(changes: unknown, par: string): Ecriture {
    if (!PLAIN(changes)) return { ok: false, erreurs: { _: "un objet { clé: valeur } est attendu" } };
    const erreurs: Record<string, string> = {};
    const suivant: Valeurs = { ...this.etat };
    for (const cle of Object.keys(changes)) {
      const v = verifierValeur(cle, changes[cle]);
      if (!v.ok) {
        erreurs[cle.slice(0, 60)] = v.raison;
        continue;
      }
      if (v.valeur === undefined) delete suivant[cle];
      else suivant[cle] = v.valeur;
    }
    if (Object.keys(erreurs).length) return { ok: false, erreurs };
    return this.passer(suivant, par);
  }

  revenir(index: unknown, par: string): Ecriture {
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= this.histo.length) {
      return { ok: false, erreurs: { index: "cet état n'existe pas" } };
    }
    return this.passer(this.nettoyer(this.histo[index].avant, false), par);
  }

  /** Vérifie l'ensemble, écrit, note l'historique. */
  private passer(suivant: Valeurs, par: string): Ecriture {
    const cles = [...new Set([...Object.keys(this.etat), ...Object.keys(suivant)])].filter((c) => !same(this.etat[c], suivant[c])).sort();
    if (!cles.length) return { ok: true, cles };
    if (cles.includes("fournisseur")) {
      const manque = this.cleManquante(suivant.fournisseur as string | undefined, this.secrets());
      if (manque) return { ok: false, erreurs: { fournisseur: manque } };
    }
    const histo = [{ a: this.now(), par: par.slice(0, 200), cles, avant: this.etat }, ...this.histo].slice(0, HISTORIQUE_MAX);
    this.ecrireFichier(suivant, histo);
    this.etat = suivant;
    this.histo = histo;
    return { ok: true, cles };
  }

  private ecrireFichier(valeurs: Valeurs, historique: EntreeStockee[]): void {
    mkdirSync(this.dir, { recursive: true });
    const tmp = `${this.file}.tmp-${process.pid}`;
    writeFileSync(tmp, JSON.stringify({ version: 1, valeurs, historique }, null, 1), { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, this.file);
  }

  private amorcage(variable: string): string | undefined {
    const v = this.amorce.has(variable) ? this.amorce.get(variable) : this.env[variable];
    return v && v.trim() ? v : undefined;
  }

  /** Une raison si le fournisseur n'aurait pas sa clé au démarrage (config.ts refuserait de démarrer). */
  private cleManquante(fournisseur: string | undefined, secrets: Record<string, "reglee" | "vide">): string | undefined {
    const cleModele = secrets.cle_modele === "reglee" || !!this.amorcage("OPENAI_API_KEY");
    if (fournisseur === "anthropic" && !this.amorcage("ANTHROPIC_API_KEY")) return "Anthropic demande sa clé (ANTHROPIC_API_KEY), absente : Igor ne redémarrerait pas";
    if (fournisseur === "openai" && !cleModele) return "réglez d'abord la clé du modèle : sans elle Igor ne redémarrerait pas";
    if (fournisseur === "mistral" && !cleModele && secrets.mistral !== "reglee" && !this.amorcage("MISTRAL_API_KEY")) return "réglez d'abord la clé Mistral : sans elle Igor ne redémarrerait pas";
    return undefined;
  }

  ecrireSecret(cle: string, valeur: unknown, _par: string): Geste {
    const def = secret(cle);
    if (!def) return { ok: false, erreur: "secret inconnu" };
    if (typeof valeur !== "string") return { ok: false, erreur: "la valeur doit être un texte" };
    const v = valeur.trim();
    if (!v) return { ok: false, erreur: "valeur vide : pour retirer la clé, utilisez « Effacer »" };
    if (v.length > SECRET_MAX) return { ok: false, erreur: `valeur trop longue (au plus ${SECRET_MAX} caractères)` };
    if (CONTROLE.test(v)) return { ok: false, erreur: "caractères de contrôle refusés" };
    if (def.motif && !def.motif.re.test(v)) return { ok: false, erreur: def.motif.aide };
    mkdirSync(this.secretsDir, { recursive: true, mode: 0o700 });
    chmodSync(this.secretsDir, 0o700);
    const f = path.join(this.secretsDir, cle);
    const tmp = `${f}.tmp-${process.pid}`;
    writeFileSync(tmp, v, { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, f);
    // Un secret lu à chaud (sans variable) ne demande pas de redémarrage.
    if (def.env) this.secretsChanges = true;
    return { ok: true };
  }

  effacerSecret(cle: string, _par: string): Geste {
    const def = secret(cle);
    if (!def) return { ok: false, erreur: "secret inconnu" };
    const apres = { ...this.secrets(), [cle]: "vide" as const };
    const manque = this.cleManquante(this.etat.fournisseur as string | undefined, apres);
    if (manque) return { ok: false, erreur: `le fournisseur réglé en a besoin : changez d'abord de fournisseur` };
    const f = path.join(this.secretsDir, cle);
    if (existsSync(f)) {
      rmSync(f, { force: true });
      if (def.env) this.secretsChanges = true;
    }
    return { ok: true };
  }
}
