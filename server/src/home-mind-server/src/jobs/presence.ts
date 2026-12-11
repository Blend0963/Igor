/**
 * Who is home, with the house's presence key (demande 17).
 *
 * The key is the FIDO key of the key station: the integration tells the core
 * which entity it is (`key_entity`, POST /api/security, api/house-lock.ts).
 * - checked in (« on »): the owner is at home, for certain, above Wi-Fi and
 *   the phone's position (a phone's Wi-Fi drops; the key does not lie);
 * - taken out (« off »): back to the other clues (person.*), unchanged;
 * - anything else (unavailable, unknown, unreadable): nothing is concluded,
 *   and above all never « everyone has left ».
 * No key set (undefined): exactly the former rules.
 */

import type { EntityState } from "../ha/client.js";

export type KeyPresence = "verifiee" | "absente" | "inconnue";

export function keyPresence(state: string | undefined): KeyPresence {
  if (state === "on") return "verifiee";
  if (state === "off") return "absente";
  return "inconnue";
}

/** Everyone out of the house: the people say so, and the key does not contradict it. */
export function everyoneAway(states: EntityState[], key?: KeyPresence): boolean {
  if (key === "verifiee" || key === "inconnue") return false;
  const persons = states.filter((s) => s.entity_id.startsWith("person."));
  return persons.length > 0 && persons.every((p) => p.state !== "home" && p.state !== "unknown" && p.state !== "unavailable");
}

/** The line given to the model next to the people's states. */
export function presenceLine(key: KeyPresence): string {
  if (key === "verifiee") return "Presence key: in place and checked — the owner is at home for certain, whatever the phones or Wi-Fi say.";
  if (key === "absente") return "Presence key: taken out — rely on the people's states above.";
  return "Presence key: unknown (its station is silent) — do not conclude anyone has left.";
}
