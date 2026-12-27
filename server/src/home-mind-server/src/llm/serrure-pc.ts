/**
 * La serrure depuis un PC (décision du 27 décembre 2026) : un PC, même administrateur, LIT la serrure mais ne la
 * commande jamais. Par /service, la règle est dans `deviceReach` (site/app-router.ts). Ici, la même règle pour un
 * tour d'Igor demandé par un PC : ce tour est entier (ce n'est pas un tour d'appareil borné), donc `call_service`
 * y est regardé à part. Posé par `ChatRequest.sansSerrure` (llm/device-ask.ts, site/fils.ts), lu par
 * llm/tool-handler.ts.
 *
 * Ce que cette règle ne voit pas : un script, une automatisation ou une scène de Home Assistant qui agiraient
 * eux-mêmes sur la serrure. Elle ferme la commande directe, pas ce que le propriétaire a écrit ailleurs.
 */
const REFUS = "NOTHING was done. This request comes from a PC, and a door lock is never driven from a PC: it can only be read here. Say so plainly: the lock is driven from the phone or at the door. Do not try another way.";

const SERRURE = /^lock\./;
const CIBLES_LARGES = new Set(["area_id", "device_id", "label_id", "floor_id"]);
/** Les services généraux qui agissent sur n'importe quelle sorte d'entité, donc aussi sur une serrure visée par une zone. */
const DOMAINES_GENERAUX = new Set(["homeassistant"]);
const CLES_D_ENTITES = new Set(["entity_id", "entity_ids"]);

function ids(valeur: unknown): string[] {
  const liste = Array.isArray(valeur) ? valeur : typeof valeur === "string" ? valeur.split(",") : [];
  return liste.map((e) => String(e).trim().toLowerCase());
}

/** Une serrure nommée comme cible, ou une cible large, où que ce soit dans l'appel (4 niveaux au plus). */
function vise(valeur: unknown, large: boolean, fond = 0): boolean {
  if (!valeur || typeof valeur !== "object" || fond > 4) return false;
  if (Array.isArray(valeur)) return valeur.some((v) => vise(v, large, fond + 1));
  return Object.entries(valeur).some(([cle, v]) =>
    (CLES_D_ENTITES.has(cle) && ids(v).some((e) => SERRURE.test(e))) || (large && CIBLES_LARGES.has(cle)) || vise(v, large, fond + 1));
}

/** Pourquoi cet appel d'outil est refusé dans un tour demandé par un PC, ou undefined. */
export function serrureRefusee(outil: string, input: Record<string, unknown>): string | undefined {
  if (outil !== "call_service") return undefined;
  const domaine = String(input.domain ?? "").trim().toLowerCase();
  if (domaine === "lock") return REFUS;
  return vise(input, DOMAINES_GENERAUX.has(domaine)) ? REFUS : undefined;
}
