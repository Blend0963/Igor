/**
 * Les réglages « Modèles d'IA » (lot 2, contrat du 15 décembre 2026) : qui fait quoi, en local (les machines
 * de la maison) ou en ligne. `ia_mode` l'emporte : « local » ou « en_ligne » pour tous les rôles ;
 * « sur_mesure » lit le réglage de chaque rôle. Le code reste en ligne (Mistral Large), quoi qu'il arrive.
 * Lus à chaud dans le magasin des réglages (aucun redémarrage).
 */
export type ModeIa = "local" | "sur_mesure" | "en_ligne";
export type RoleIa = "voix" | "fils" | "code" | "recherche";
export type OuIa = "local" | "en_ligne";

export const MODES_IA: readonly ModeIa[] = ["local", "sur_mesure", "en_ligne"];
export const ROLES_IA: readonly RoleIa[] = ["voix", "fils", "code", "recherche"];
/** Les valeurs permises pour chaque rôle (le code : en ligne seulement pour l'instant). */
export const CHOIX_ROLES: Readonly<Record<RoleIa, readonly OuIa[]>> = {
  voix: ["local", "en_ligne"],
  fils: ["local", "en_ligne"],
  code: ["en_ligne"],
  recherche: ["local", "en_ligne"],
};
const DEFAUTS: Readonly<Record<RoleIa, OuIa>> = { voix: "local", fils: "en_ligne", code: "en_ligne", recherche: "local" };

export type LireReglage = (cle: string) => unknown;

/** Le mode enregistré, « sur_mesure » par défaut. */
export function modeIa(lire: LireReglage): ModeIa {
  const v = lire("ia_mode");
  return MODES_IA.includes(v as ModeIa) ? (v as ModeIa) : "sur_mesure";
}

/** Le choix enregistré pour ce rôle (celui du « sur mesure »), son défaut sinon. */
export function roleEnregistre(lire: LireReglage, role: RoleIa): OuIa {
  const v = lire(`ia_role_${role}`);
  return CHOIX_ROLES[role].includes(v as OuIa) ? (v as OuIa) : DEFAUTS[role];
}

/** Où tourne ce rôle maintenant : le mode d'abord, puis le choix du rôle. */
export function roleEffectif(lire: LireReglage, role: RoleIa): OuIa {
  if (role === "code") return "en_ligne";
  const mode = modeIa(lire);
  if (mode === "local" || mode === "en_ligne") return mode;
  return roleEnregistre(lire, role);
}

/** Le mode et les choix enregistrés (la forme du contrat). */
export function lireModeles(lire: LireReglage): { mode: ModeIa; roles: Record<RoleIa, OuIa> } {
  return { mode: modeIa(lire), roles: Object.fromEntries(ROLES_IA.map((r) => [r, roleEnregistre(lire, r)])) as Record<RoleIa, OuIa> };
}
