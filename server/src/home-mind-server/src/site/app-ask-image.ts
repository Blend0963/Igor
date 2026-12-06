/**
 * Les images de `POST /site/app/igor/ask` (l'application : trombone, photo, « Partager vers
 * Igor »), au format des fils (contrat K3) :
 *
 *   { text, images?: [ { type: "image/jpeg" | "image/png" | "image/webp", donnees: <base64> } ] }
 *
 * Au plus `ASK_MAX_IMAGES` (4) images et `ASK_MAX_IMAGE_BYTES` (8 Mo) décodés en tout → sinon
 * 413 ; un autre type, ou un contenu dont l'en-tête ne correspond pas au type annoncé → 415 ;
 * une forme fausse (base64 invalide, champ manquant) → 400. Les images deviennent des data URL
 * pour le modèle (`ChatRequest.images`) ; elles ne sont gardées nulle part (le fil de l'appareil
 * ne garde que le texte) et jamais écrites au journal.
 *
 * Le corps de /igor/ask doit pouvoir les porter : `ASK_BODY_LIMIT` (le base64 de 8 Mo, plus le
 * texte et l'enveloppe JSON) remplace pour cette route la limite commune de site/app-router.ts.
 */

export const ASK_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const ASK_MAX_IMAGES = 4;
export const ASK_MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** Le base64 de 8 Mo (4/3), plus 64 Ko pour le texte (2000 caractères) et le JSON. */
export const ASK_BODY_LIMIT = Math.ceil(ASK_MAX_IMAGE_BYTES / 3) * 4 + 64 * 1024;

export type AskImages = { ok: true; images: string[] } | { ok: false; status: 400 | 413 | 415; error: string };

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** L'en-tête de chaque type accepté. */
function looksLike(type: string, head: Buffer): boolean {
  switch (type) {
    case "image/jpeg":
      return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    case "image/png":
      return head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/webp":
      return head.length >= 12 && head.subarray(0, 4).toString("latin1") === "RIFF" && head.subarray(8, 12).toString("latin1") === "WEBP";
    default:
      return false;
  }
}

/** Lit et vérifie les images d'un corps de /igor/ask (déjà lu en JSON). */
export function readAskImages(body: Record<string, unknown> | undefined): AskImages {
  const list = body?.images;
  if (list === undefined || list === null) return { ok: true, images: [] };
  if (!Array.isArray(list)) return { ok: false, status: 400, error: "bad request" };
  if (list.length > ASK_MAX_IMAGES) return { ok: false, status: 413, error: "trop d'images" };
  let total = 0;
  const checked: { type: string; data: string }[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { ok: false, status: 400, error: "bad request" };
    const { type, donnees } = item as { type?: unknown; donnees?: unknown };
    if (typeof type !== "string" || typeof donnees !== "string") return { ok: false, status: 400, error: "bad request" };
    if (!(ASK_IMAGE_TYPES as readonly string[]).includes(type)) return { ok: false, status: 415, error: "type d'image refusé" };
    // La taille se lit sur la longueur avant tout décodage.
    if (donnees.length > Math.ceil(ASK_MAX_IMAGE_BYTES / 3) * 4) return { ok: false, status: 413, error: "images trop grosses" };
    if (!donnees || donnees.length % 4 !== 0 || !BASE64.test(donnees)) return { ok: false, status: 400, error: "bad request" };
    total += (donnees.length / 4) * 3 - (donnees.endsWith("==") ? 2 : donnees.endsWith("=") ? 1 : 0);
    if (total > ASK_MAX_IMAGE_BYTES) return { ok: false, status: 413, error: "images trop grosses" };
    if (!looksLike(type, Buffer.from(donnees.slice(0, 24), "base64"))) return { ok: false, status: 415, error: "type d'image refusé" };
    checked.push({ type, data: donnees });
  }
  return { ok: true, images: checked.map((c) => `data:${c.type};base64,${c.data}`) };
}
