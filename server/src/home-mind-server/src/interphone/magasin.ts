/**
 * L'interphone : ce que le cœur garde sur le disque.
 *
 *   <dir>/interphone/identite.json  (600, dossier 700) l'identité rendue par l'appairage, en JSON sur une ligne
 *   <dir>/interphone/reglage.json   (600) { platine, sortie }
 *
 * L'identité contient une clé privée : elle est écrite seulement. Rien ici ne la rend, sauf `identite()`,
 * réservée au lanceur (interphone/lanceur.ts) qui la passe au programme par son entrée standard ; jamais vers
 * une réponse, un journal ou un argument. `etat()` ne dit que « réglée » ou « vide », et la date de fin du certificat.
 */
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

export const IDENTITE_MAX = 32 * 1024;

/** Les champs de l'identité (bibliothèque aiphone-jo, `CloudCredentials.to_storage`) ; tout autre champ est laissé de côté. */
const TEXTES = ["host", "client_id", "recv_topic", "send_topic", "cert_pem", "key_pem", "root_ca_pem", "alpn", "api_origin", "term_name", "system_version", "expires"] as const;
const NOMBRES = ["schema", "port", "sys_type"] as const;
const EXIGES = ["host", "client_id", "recv_topic", "cert_pem", "key_pem"] as const;

export type Sortie = 1 | 2;
/** [nom] : celui du bouton (l'autoradio), saisi dans les Réglages ; jamais écrit dans le code. */
export interface ReglageInterphone { platine?: number; sortie: Sortie; nom?: string }
export const NOM_MAX = 20;
/** Le nom nettoyé (une ligne, 20 signes), ou undefined s'il ne reste rien. */
export function lireNom(brut: unknown): string | undefined {
  if (typeof brut !== "string") return undefined;
  // Les signes de contrôle et de mise en forme (retours, sens d'écriture) n'ont rien à faire dans un bouton.
  const net = Array.from(brut.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim()).slice(0, NOM_MAX).join("").trim();
  return net || undefined;
}
export interface EtatInterphone { identite: "reglee" | "vide"; expire?: string; platine?: number; sortie: Sortie; nom?: string }

export type Identite = Record<string, string | number>;

/**
 * L'identité nettoyée, ou le mot du refus. Accepte le fichier de l'outil d'appairage tel quel
 * (`{credentials: {...}, monitor: {...}}`), l'objet `credentials` seul, ou leur texte JSON.
 */
export function lireIdentite(brut: unknown): { identite: Identite } | { erreur: string } {
  let v: unknown = brut;
  if (typeof v === "string") {
    if (v.length > IDENTITE_MAX) return { erreur: "fichier trop long" };
    try {
      v = JSON.parse(v);
    } catch {
      return { erreur: "ce n'est pas du JSON" };
    }
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return { erreur: "un objet JSON est attendu" };
  const dedans = (v as Record<string, unknown>).credentials;
  const src = (dedans && typeof dedans === "object" && !Array.isArray(dedans) ? dedans : v) as Record<string, unknown>;
  const out: Identite = {};
  for (const k of TEXTES) {
    const x = src[k];
    if (typeof x === "string" && x) out[k] = x;
  }
  for (const k of NOMBRES) {
    const x = src[k];
    if (typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 65535) out[k] = x;
  }
  for (const k of EXIGES) if (out[k] === undefined) return { erreur: `il manque « ${k} » : ce n'est pas le fichier d'identité de l'appairage` };
  if (!String(out.cert_pem).includes("BEGIN CERTIFICATE") || !String(out.key_pem).includes("PRIVATE KEY")) return { erreur: "le certificat ou la clé n'a pas la forme attendue" };
  if (JSON.stringify(out).length > IDENTITE_MAX) return { erreur: "fichier trop long" };
  return { identite: out };
}

const entier = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

export class MagasinInterphone {
  private readonly dir: string;
  private readonly fIdentite: string;
  private readonly fReglage: string;

  /** `dir` : le dossier des données du cœur. */
  constructor(dir: string) {
    this.dir = path.join(dir, "interphone");
    this.fIdentite = path.join(this.dir, "identite.json");
    this.fReglage = path.join(this.dir, "reglage.json");
  }

  private ecrire(fichier: string, texte: string): void {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    chmodSync(this.dir, 0o700);
    const tmp = `${fichier}.tmp`;
    writeFileSync(tmp, texte, { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, fichier);
  }

  /** Réservé au lanceur : jamais vers une réponse ni un journal. */
  identite(): Identite | undefined {
    try {
      const lu = lireIdentite(readFileSync(this.fIdentite, "utf8"));
      return "identite" in lu ? lu.identite : undefined;
    } catch {
      return undefined;
    }
  }

  ecrireIdentite(identite: Identite): void {
    this.ecrire(this.fIdentite, JSON.stringify(identite));
  }

  effacerIdentite(): void {
    rmSync(this.fIdentite, { force: true });
  }

  reglage(): ReglageInterphone {
    try {
      const v = JSON.parse(readFileSync(this.fReglage, "utf8")) as Record<string, unknown>;
      return { ...(entier(v.platine, 1, 65535) ? { platine: v.platine } : {}), sortie: v.sortie === 2 ? 2 : 1, ...(lireNom(v.nom) ? { nom: lireNom(v.nom) } : {}) };
    } catch {
      return { sortie: 1 };
    }
  }

  ecrireReglage(r: ReglageInterphone): void {
    this.ecrire(this.fReglage, JSON.stringify({ ...(r.platine !== undefined ? { platine: r.platine } : {}), sortie: r.sortie, ...(r.nom ? { nom: r.nom } : {}) }));
  }

  etat(): EtatInterphone {
    const id = this.identite();
    const expire = id && typeof id.expires === "string" && !Number.isNaN(Date.parse(id.expires)) ? new Date(id.expires).toISOString() : undefined;
    return { identite: id ? "reglee" : "vide", ...(expire ? { expire } : {}), ...this.reglage() };
  }

  /** Tout ce qu'il faut pour ouvrir, ou undefined tant que l'interphone n'est pas réglé. */
  pret(): { identite: Identite; platine: number; sortie: Sortie } | undefined {
    const identite = this.identite();
    const r = this.reglage();
    return identite && r.platine !== undefined ? { identite, platine: r.platine, sortie: r.sortie } : undefined;
  }
}
