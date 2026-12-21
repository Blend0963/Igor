/**
 * « Toutes les lumières » (croquis 167, L2 ; plan du lot « la maison qui écoute », C5). Le modèle local a appris
 * par cœur les lampes du fichier de maison de son entraînement ; Mistral, lui, n'a pas le droit d'écrire
 * `entity_id: "all"`. Quand la phrase demande toute la maison (« éteins toutes les lumières », « éteins tout ») et que
 * l'appel `light.turn_on` / `light.turn_off` vise plusieurs lumières ou « all », le cœur remplace la cible par les
 * lumières ACTUELLES de Home Assistant, moins les écrans (`browser_mod`, kiosque, tablette), les voyants (LED de
 * caméra, Overkiz) et la liste d'exclusions réglable (`lumieres_exclues`, LUMIERES_EXCLUES, lue à chaque appel).
 * Rien à réentraîner. Les droits ordinaires s'appliquent ensuite à la liste (exposition, droits d'un appareil).
 */
const VERBE = /\b(allume|allumer|eteins|eteindre|eteint|coupe|couper|rallume)\b/;
const TOUT = /\b(toutes? les (lumieres|lampes|lumiere)|tout|partout|plus de lumiere)\b/;
/** « du salon », « dans la chambre » : une pièce, pas toute la maison (« de la maison » reste toute la maison). */
const PIECE = /\b(lumieres|lampes|tout)\s+(du|des|dans|au|aux|de l|de la (?!maison))\b/;

const sansAccents = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’']/g, " ");

export function demandeToutesLumieres(texte: string): boolean {
  const t = sansAccents(texte);
  if (/\?/.test(texte) || /\bquelles?\b/.test(t)) return false;
  return TOUT.test(t) && (VERBE.test(t) || /^\s*(igor\W*)?(toutes les lumieres|plus de lumiere)\b/.test(t)) && !PIECE.test(t);
}

/** Un écran, un kiosque, une tablette ou un voyant déguisé en lumière : jamais dans « toutes les lumières ». */
export function estEcranOuVoyant(entityId: string): boolean {
  const n = entityId.slice(entityId.indexOf(".") + 1);
  return /browser_mod|kiosk|kiosque|tablette|tablet|ecran|screen|fully|camera|overkiz|(^|_)led(_|$)|(^|_)voyant(_|$)/.test(n);
}

const correspond = (motif: string, id: string): boolean => motif === "*" || (motif.endsWith("*") ? id.startsWith(motif.slice(0, -1)) : id === motif);

export function exclusionsReglees(env: string | undefined = process.env.LUMIERES_EXCLUES): string[] {
  return (env ?? "").split(",").map((x) => x.trim()).filter((x) => /^[a-z_]+\.[a-z0-9_*]+$/.test(x));
}

/** Les lumières de la maison, dans l'ordre de Home Assistant. */
export function lumieresDeLaMaison(etats: ReadonlyArray<{ entity_id: string }>, exclusions: readonly string[]): string[] {
  return etats
    .map((e) => e.entity_id)
    .filter((id) => typeof id === "string" && id.startsWith("light.") && !estEcranOuVoyant(id) && !exclusions.some((m) => correspond(m, id)));
}

const cibles = (v: unknown): string[] =>
  (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : []).filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean);

/** L'appel réécrit, ou undefined s'il n'y a rien à changer. */
export function reecrireToutesLumieres(input: Record<string, unknown>, texte: string | undefined, lumieres: readonly string[]): Record<string, unknown> | undefined {
  const domaine = String(input.domain ?? "").trim().toLowerCase();
  const service = String(input.service ?? "").trim().toLowerCase();
  if (domaine !== "light" || (service !== "turn_on" && service !== "turn_off")) return undefined;
  if (!texte || !demandeToutesLumieres(texte) || !lumieres.length) return undefined;
  const vise = cibles(input.entity_id);
  if (!(vise.includes("all") || vise.length >= 2)) return undefined;
  return { ...input, domain: "light", service, entity_id: [...lumieres] };
}
