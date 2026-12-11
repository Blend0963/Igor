/**
 * Les réglages du cœur dans l'environnement du processus, AVANT config.ts (contrat K2) :
 * le magasin l'emporte sur igor.env ; un réglage absent du magasin laisse la variable telle
 * qu'igor.env (l'amorçage) l'a posée.
 *
 * À appeler en tête de index.ts, avant `loadConfig()` :
 *
 *   const reglages = openAndApplySettings();
 *   const config = loadConfig();
 *
 * Rien ici n'empêche Igor de démarrer : un fichier illisible est mis de côté par le
 * magasin, une erreur inattendue est notée et l'environnement reste celui d'igor.env.
 */
import path from "node:path";
import { CLE_SANDBOX, REGLAGES, SECRETS, versEnv } from "./schema.js";
import { ReglagesStore } from "./store.js";

export const MISTRAL_BASE_URL = "https://api.mistral.ai/v1";

/** Où vivent reglages.json et secrets/ : IGOR_SETTINGS_DIR, sinon le dossier de la base des conversations, sinon /data. */
export function settingsDir(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = (env.IGOR_SETTINGS_DIR ?? "").trim();
  if (explicit) return explicit;
  const db = (env.CONVERSATION_DB_PATH ?? "").trim();
  return db ? path.dirname(db) : "/data";
}

function poser(store: ReglagesStore, env: NodeJS.ProcessEnv, variable: string, valeur: string): void {
  // L'amorçage est noté une fois, avant le premier remplacement.
  if (!store.amorce.has(variable)) store.amorce.set(variable, env[variable]);
  env[variable] = valeur;
}

export function applySettingsToEnv(store: ReglagesStore, env: NodeJS.ProcessEnv = process.env): void {
  const valeurs = store.valeurs();
  // Rejoué après une écriture : on repart de l'amorçage, pour qu'un réglage retiré rende la valeur d'igor.env.
  for (const [variable, avant] of store.amorce) {
    if (avant === undefined) delete env[variable];
    else env[variable] = avant;
  }
  for (const def of REGLAGES) {
    if (!def.env || !Object.prototype.hasOwnProperty.call(valeurs, def.cle)) continue;
    poser(store, env, def.env, versEnv(def, valeurs[def.cle]));
  }
  for (const s of SECRETS) {
    // Un secret sans variable (la clé des appareils) ne va jamais dans l'environnement.
    if (!s.env) continue;
    const v = store.lireSecret(s.cle);
    if (v) poser(store, env, s.env, v);
  }
  // Mistral : le moteur compatible OpenAI, vers l'API de Mistral, avec la clé Mistral à défaut d'une clé du modèle.
  if (valeurs.fournisseur === "mistral") {
    poser(store, env, "LLM_PROVIDER", "openai");
    poser(store, env, "OPENAI_BASE_URL", MISTRAL_BASE_URL);
    if (!store.lireSecret("cle_modele") && !(store.amorce.get("OPENAI_API_KEY") ?? env.OPENAI_API_KEY)) {
      const cle = store.lireSecret("mistral") ?? env.MISTRAL_API_KEY;
      if (cle) poser(store, env, "OPENAI_API_KEY", cle);
    }
  }
  // La clé de la Sandbox, fabriquée sur la VM par le script de l'atelier.
  if (!(env.VM_SSH_KEY_PATH ?? "").trim()) env.VM_SSH_KEY_PATH = path.join(store.dir, "secrets", CLE_SANDBOX);
}

/** Ouvre le magasin et l'applique ; ne jette jamais. */
export function openAndApplySettings(env: NodeJS.ProcessEnv = process.env, log: (line: string) => void = (l) => console.log(l)): ReglagesStore | undefined {
  try {
    const store = new ReglagesStore({ dir: settingsDir(env), log, env });
    applySettingsToEnv(store, env);
    const n = Object.keys(store.valeurs()).length;
    log(`[reglages] ${n} réglage(s) du cœur appliqué(s)`);
    return store;
  } catch (err) {
    log(`[reglages] réglages du cœur non appliqués : ${err instanceof Error ? err.message : "erreur"}`);
    return undefined;
  }
}
