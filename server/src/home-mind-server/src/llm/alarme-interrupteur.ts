/**
 * Une alarme qui n'est qu'un interrupteur (réglage `alarme_armee` = `input_boolean.<nom>`) : l'éteindre, c'est
 * désarmer, et Home Assistant ne demande alors aucun code. Une seule règle, pour toutes les portes : on peut l'allumer
 * (armer) ; l'éteindre passe par `/alarme/desarmer`, avec le code. Lu ici à chaque fois : le réglage change à chaud.
 *
 *   /service et les ambiances du PC, les boutons ⚡ d'un appareil, un tour demandé par un PC : refusé ;
 *   le mur, clé présente : une action lourde, donc une question (site/mur/lourdes.ts), comme pour une centrale ;
 *   une conversation (téléphone, site) : confirmée au message suivant, comme `alarm_disarm` (llm/tool-handler.ts).
 *
 * Ce que cette règle ne voit pas : un script ou une automatisation que le propriétaire a écrits et qui l'éteindraient.
 */
const INTERRUPTEUR = /^input_boolean\.[a-z0-9_]+$/;
const LARGES = new Set(["area_id", "device_id", "label_id", "floor_id"]);
const GENERAUX = new Set(["homeassistant", "input_boolean"]);
const ALLUMER = new Set(["input_boolean.turn_on", "homeassistant.turn_on"]);
const PROFONDEUR = 6;

export const REFUS_DESARMER = "NOTHING was done. This would switch the house alarm off, and that always needs the alarm's code, typed by the person: never through a conversation here. Say so plainly: it is done in the Maison window (Sécurité) or on the phone's alarm screen. Do not try another way.";

let lire: () => unknown = () => undefined;
/** Branché au démarrage sur le réglage `alarme_armee`. */
export function brancherAlarme(f: () => unknown): void { lire = f; }
/** L'interrupteur de l'alarme, ou undefined (pas de réglage, ou une vraie centrale, qui a son propre code). */
export function alarmeInterrupteur(valeur: unknown = lire()): string | undefined {
  return typeof valeur === "string" && INTERRUPTEUR.test(valeur) ? valeur : undefined;
}

interface EtatLu { entity_id: string; state: string; attributes?: Record<string, unknown> }
export interface Appel { service: string; ids: readonly string[]; data?: unknown }

/** L'interrupteur est nommé quelque part dans ces données (une clé, une valeur, une liste écrite avec des virgules). */
function nomme(v: unknown, armee: string, fond = 0): boolean {
  if (typeof v === "string") return v.toLowerCase().split(/[^a-z0-9_.]+/).includes(armee);
  if (!v || typeof v !== "object") return false;
  if (fond > PROFONDEUR) return true; // trop profond pour être lu : refusé plutôt que deviné
  if (Array.isArray(v)) return v.some((x) => nomme(x, armee, fond + 1));
  return Object.entries(v).some(([k, x]) => nomme(k, armee) || nomme(x, armee, fond + 1));
}
const cibleLarge = (v: unknown, fond = 0): boolean =>
  !!v && typeof v === "object" && fond <= PROFONDEUR && Object.entries(v).some(([k, x]) => LARGES.has(k) || cibleLarge(x, fond + 1));

/** Ce groupe ou cette scène contient l'interrupteur, directement ou par un autre groupe (`scene` : par une scène seulement). */
function contient(id: string, armee: string, etats: ReadonlyMap<string, EtatLu>, scene: boolean, vus = new Set<string>()): boolean {
  if (id === armee) return !scene;
  if (!/^(group|scene)\./.test(id) || vus.has(id)) return false;
  vus.add(id);
  const membres = etats.get(id)?.attributes?.entity_id;
  return Array.isArray(membres) && membres.some((m) => typeof m === "string" && contient(m.trim().toLowerCase(), armee, etats, scene && !id.startsWith("scene."), vus));
}

/**
 * Vrai : cet appel pourrait éteindre l'interrupteur de l'alarme. Une scène ou un groupe qui le contient passe tant que
 * l'alarme est désarmée (il ne peut alors que l'armer) ; `etats` illisibles : l'erreur remonte, l'appelant refuse.
 */
export async function desarmerait(a: Appel, etats: () => Promise<readonly EtatLu[]>, armee: string | undefined = alarmeInterrupteur()): Promise<boolean> {
  if (!armee) return false;
  const service = a.service.trim().toLowerCase(), ids = a.ids.map((e) => e.trim().toLowerCase());
  // Allumer, c'est armer ; mais « allumer » une scène la lance, et elle peut remettre l'interrupteur à « éteint ».
  const allume = ALLUMER.has(service);
  if (allume) { /* seules les scènes comptent, plus bas */ }
  else if (ids.includes(armee) || nomme(a.data, armee)) return true;
  else if (GENERAUX.has(service.slice(0, service.indexOf("."))) && (ids.includes("all") || cibleLarge(a.data))) return true;
  if (!ids.some((e) => /^(group|scene)\./.test(e))) return false;
  const lus = new Map((await etats()).map((s) => [s.entity_id, s]));
  return lus.get(armee)?.state !== "off" && ids.some((e) => contient(e, armee, lus, allume));
}

/** Les entités protégées, plus l'interrupteur de l'alarme choisi dans les Réglages. */
export function avecAlarme(protegees: ReadonlySet<string> | undefined, armee: string | undefined = alarmeInterrupteur()): ReadonlySet<string> {
  const p = protegees ?? new Set<string>();
  return !armee || p.has(armee) ? p : new Set([...p, armee]);
}
