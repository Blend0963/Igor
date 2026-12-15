/**
 * Qui fait quoi, en local ou en ligne (lot 2, page « Modèles d'IA ») : la règle, pure.
 *
 * Les réglages (famille « Modèles », settings/schema.ts) :
 * - `ia_mode` : « local » met tout en local, « en_ligne » tout en ligne, « sur_mesure » lit chaque rôle ;
 * - `ia_role_voix`, `ia_role_fils`, `ia_role_code`, `ia_role_recherche` : « local » ou « en_ligne ».
 * Le code reste en ligne pour l'instant, quel que soit le réglage (Mistral Large).
 *
 * Lus à chaud dans l'environnement (IA_MODE, IA_ROLE_VOIX…), posés par settings/apply.ts.
 */

export const IA_MODES = ["local", "sur_mesure", "en_ligne"] as const;
export type IaMode = (typeof IA_MODES)[number];
export const IA_ROLES = ["voix", "fils", "code", "recherche"] as const;
export type IaRole = (typeof IA_ROLES)[number];
export type IaOu = "local" | "en_ligne";

export interface ReglagesIa {
  ia_mode?: unknown;
  ia_role_voix?: unknown;
  ia_role_fils?: unknown;
  ia_role_code?: unknown;
  ia_role_recherche?: unknown;
}

/** Les valeurs par défaut du contrat : la voix et la recherche en local, les fils et le code en ligne. */
export const ROLES_PAR_DEFAUT: Readonly<Record<IaRole, IaOu>> = { voix: "local", fils: "en_ligne", code: "en_ligne", recherche: "local" };

/** Les rôles qui ne peuvent pas (encore) être locaux. */
const TOUJOURS_EN_LIGNE: ReadonlySet<IaRole> = new Set<IaRole>(["code"]);

const ou = (v: unknown): IaOu | undefined => (v === "local" || v === "en_ligne" ? v : undefined);

/** Où un rôle s'exécute vraiment, d'après le mode et le réglage du rôle ; une valeur inconnue vaut le défaut. */
export function roleEffectif(reglages: ReglagesIa, role: IaRole): IaOu {
  if (TOUJOURS_EN_LIGNE.has(role)) return "en_ligne";
  const mode = (IA_MODES as readonly unknown[]).includes(reglages.ia_mode) ? (reglages.ia_mode as IaMode) : "sur_mesure";
  if (mode !== "sur_mesure") return mode;
  return ou(reglages[`ia_role_${role}`]) ?? ROLES_PAR_DEFAUT[role];
}

/** Les réglages tels que settings/apply.ts les a posés dans l'environnement. */
export function reglagesIaDepuisEnv(env: NodeJS.ProcessEnv = process.env): ReglagesIa {
  const lire = (nom: string) => (env[nom] ?? "").trim() || undefined;
  return {
    ia_mode: lire("IA_MODE"),
    ia_role_voix: lire("IA_ROLE_VOIX"),
    ia_role_fils: lire("IA_ROLE_FILS"),
    ia_role_code: lire("IA_ROLE_CODE"),
    ia_role_recherche: lire("IA_ROLE_RECHERCHE"),
  };
}
