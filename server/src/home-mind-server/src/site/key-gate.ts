/**
 * Le rôle selon la clé (plan du mur, T2).
 *
 * Un rôle qui porte `key_locked` (le mur) n'est lui-même que si la clé de la maison
 * (`binary_sensor.igor_cle`) vaut exactement « on » ; sinon c'est le rôle nommé par
 * `key_locked` (« mur-verrouille », qui n'a rien). Recalculé à CHAQUE demande, par la porte
 * signée (app-router.ts) et par la session du navigateur du mur (mur-router.ts).
 * Une panne n'ouvre jamais : clé absente, « unavailable », Home Assistant injoignable,
 * ou rôle verrouillé introuvable donnent un rôle verrouillé.
 */
import { parseRoles, type Role } from "./roles.js";
import type { EtatCle } from "./mur-types.js";

export { etatCle, ENTITE_CLE, type EtatCle, type LireEtat } from "./mur-types.js";

/** Un rôle d'appareil qui ne lit rien, ne fait rien et ne parle pas. */
const RIEN: Role = parseRoles({ roles: [{ name: "verrouille", device: true }] })[0];

export function roleEffectif(role: Role, roles: readonly Role[], cle: EtatCle): Role {
  if (role.key_locked === undefined || cle === "on") return role;
  // parseRoles garantit qu'il existe ; s'il manque quand même, un rôle vide plutôt que le rôle ouvert.
  return roles.find((r) => r.device && !r.admin && r.name === role.key_locked) ?? { ...RIEN, name: role.key_locked };
}
