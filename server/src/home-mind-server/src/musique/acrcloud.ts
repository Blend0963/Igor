/**
 * L'appel à ACRCloud : un extrait de musique → son titre et ses artistes.
 *
 *   POST https://<ACRCLOUD_HOST>/v1/identify   (multipart : sample, sample_bytes, access_key,
 *        data_type=audio, signature_version=1, signature, timestamp en secondes)
 *   signature = base64(HMAC-SHA1(secret, "POST\n/v1/identify\n<clé>\naudio\n1\n<horodatage>"))
 *
 * Le cœur est le seul à tenir les clés (réglages « Reconnaissance musicale » : l'hôte
 * `musique_hote`, les secrets `acrcloud_cle` et `acrcloud_secret`), relues dans `env` à chaque
 * appel. **L'hôte est validé à chaque appel** (HOTE_ACR) : la signature ne part jamais ailleurs ;
 * aucune redirection n'est suivie. Sans hôte valable, sans clé ou sans secret : `non_reglee`,
 * et rien ne part.
 *
 * Rien n'est jamais jeté : tout échec devient un statut fermé. Le journal ne dit jamais la clé,
 * le secret, l'audio, ni le corps de la réponse ; seulement « clé refusée » (3001, 3014) ou la
 * cause d'une indisponibilité (code, HTTP, délai, réseau). Le titre et l'artiste ne sont dits
 * que par l'appelant, qui ne les journalise pas non plus (musique/service.ts).
 */
import { createHmac } from "node:crypto";

/** identify-<région>.acrcloud.com (ou .cn) : rien d'autre, ni schéma, ni port, ni chemin. */
export const HOTE_ACR = /^identify-[a-z0-9-]{2,40}\.acrcloud\.(com|cn)$/;

/** Le délai d'ACRCloud (la conception : 8 s), avant que l'appareil n'attende plus. */
export const DELAI_ACR_MS = 8_000;
/** Une réponse d'ACRCloud tient en quelques Ko ; au-delà, elle n'est pas lue. */
const REPONSE_MAX = 256 * 1024;

export type ResultatAcr =
  | { statut: "trouvee"; titre: string; artistes: string[]; deezer?: string; album?: string; dureeS?: number }
  | { statut: "inconnue" | "limite" | "indisponible" | "non_reglee" };

export interface OptionsAcr {
  /** Les variables (process.env) : ACRCLOUD_HOST, ACRCLOUD_ACCESS_KEY, ACRCLOUD_ACCESS_SECRET. */
  env: Record<string, string | undefined>;
  fetch?: typeof fetch;
  /** L'heure en ms (les essais la fixent). */
  maintenant?: () => number;
  delaiMs?: number;
  log?: (line: string) => void;
}

interface Reglage { hote: string; cle: string; secret: string }

function reglage(env: Record<string, string | undefined>): Reglage | undefined {
  const hote = (env.ACRCLOUD_HOST ?? "").trim();
  const cle = (env.ACRCLOUD_ACCESS_KEY ?? "").trim();
  const secret = (env.ACRCLOUD_ACCESS_SECRET ?? "").trim();
  if (!HOTE_ACR.test(hote) || !cle || !secret) return undefined;
  return { hote, cle, secret };
}

/** Vrai quand l'hôte est valable et que la clé et le secret sont posés. */
export function estReglee(env: Record<string, string | undefined>): boolean {
  return reglage(env) !== undefined;
}

export function signatureAcr(cle: string, secret: string, horodatage: number): string {
  return createHmac("sha1", secret).update(`POST\n/v1/identify\n${cle}\naudio\n1\n${horodatage}`).digest("base64");
}

/** Le premier morceau d'une réponse 0 : un titre (texte) et les noms d'artistes (textes). */
function morceau(corps: Record<string, unknown>): ResultatAcr {
  const meta = corps.metadata as { music?: unknown } | undefined;
  const premier = Array.isArray(meta?.music) ? (meta!.music as unknown[])[0] : undefined;
  if (!premier || typeof premier !== "object") return { statut: "inconnue" };
  const { title, artists } = premier as { title?: unknown; artists?: unknown };
  if (typeof title !== "string" || !title.trim()) return { statut: "inconnue" };
  const artistes = (Array.isArray(artists) ? artists : [])
    .map((a) => (a && typeof a === "object" ? (a as { name?: unknown }).name : undefined))
    .filter((n): n is string => typeof n === "string" && n.trim().length > 0)
    .slice(0, 10);
  const { album, duration_ms } = premier as { album?: unknown; duration_ms?: unknown };
  // L'album (`album.name`) et la durée (`duration_ms`), pour le carnet des musiques reconnues (musique/reconnues.ts).
  const nomAlbum = album && typeof album === "object" ? (album as { name?: unknown }).name : undefined;
  const dureeS = typeof duration_ms === "number" && Number.isFinite(duration_ms) ? Math.round(duration_ms / 1000) : undefined;
  const deezer = numeroDeezer((premier as { external_metadata?: unknown }).external_metadata);
  return {
    statut: "trouvee", titre: title, artistes,
    ...(deezer ? { deezer } : {}),
    ...(typeof nomAlbum === "string" && nomAlbum.trim() ? { album: nomAlbum } : {}),
    ...(dureeS !== undefined && dureeS >= 1 && dureeS <= 86_400 ? { dureeS } : {}),
  };
}

/**
 * Le numéro du morceau chez Deezer (`external_metadata.deezer.track.id`), quand le projet ACRCloud
 * a coché Deezer : seulement des chiffres (texte ou entier positif), 20 au plus. Il ne sert qu'à
 * l'appareil, pour « Ouvrir dans Deezer » (https://www.deezer.com/track/<numéro>).
 */
function numeroDeezer(externe: unknown): string | undefined {
  if (!externe || typeof externe !== "object") return undefined;
  const deezer = (externe as { deezer?: unknown }).deezer;
  const track = deezer && typeof deezer === "object" ? (deezer as { track?: unknown }).track : undefined;
  const id = track && typeof track === "object" ? (track as { id?: unknown }).id : undefined;
  const texte = typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? String(id) : id;
  return typeof texte === "string" && /^[0-9]{1,20}$/.test(texte) ? texte : undefined;
}

export async function identifier(audio: Buffer, format: "m4a" | "wav", o: OptionsAcr): Promise<ResultatAcr> {
  const r = reglage(o.env);
  if (!r) return { statut: "non_reglee" };
  const log = o.log ?? ((l: string) => console.log(l));
  const horodatage = Math.floor((o.maintenant ?? Date.now)() / 1000);
  const corps = new FormData();
  corps.append("sample", new Blob([new Uint8Array(audio)], { type: format === "wav" ? "audio/wav" : "audio/mp4" }), format === "wav" ? "extrait.wav" : "extrait.m4a");
  corps.append("sample_bytes", String(audio.length));
  corps.append("access_key", r.cle);
  corps.append("data_type", "audio");
  corps.append("signature_version", "1");
  corps.append("signature", signatureAcr(r.cle, r.secret, horodatage));
  corps.append("timestamp", String(horodatage));
  let texte: string;
  try {
    const res = await (o.fetch ?? fetch)(`https://${r.hote}/v1/identify`, {
      method: "POST", body: corps, redirect: "error", signal: AbortSignal.timeout(o.delaiMs ?? DELAI_ACR_MS),
    });
    if (!res.ok) {
      log(`[musique] ACRCloud indisponible (HTTP ${res.status})`);
      return { statut: "indisponible" };
    }
    texte = await lireBorne(res, REPONSE_MAX);
  } catch (err) {
    const nom = err instanceof Error ? err.name : "";
    log(`[musique] ACRCloud indisponible (${nom === "TimeoutError" || nom === "AbortError" ? "délai dépassé" : "injoignable"})`);
    return { statut: "indisponible" };
  }
  let lu: unknown;
  try {
    lu = texte.length <= REPONSE_MAX ? JSON.parse(texte) : undefined;
  } catch {
    lu = undefined;
  }
  if (!lu || typeof lu !== "object" || Array.isArray(lu)) {
    log("[musique] ACRCloud indisponible (réponse illisible)");
    return { statut: "indisponible" };
  }
  const code = ((lu as { status?: { code?: unknown } }).status ?? {}).code;
  if (code === 0) return morceau(lu as Record<string, unknown>);
  if (code === 1001 || code === 2004) return { statut: "inconnue" };
  if (code === 3003 || code === 3015) {
    log("[musique] ACRCloud : quota du compte atteint");
    return { statut: "limite" };
  }
  if (code === 3001 || code === 3014) {
    log("[musique] ACRCloud : clé refusée");
    return { statut: "indisponible" };
  }
  log(`[musique] ACRCloud indisponible (code ${typeof code === "number" && Number.isInteger(code) ? code : "illisible"})`);
  return { statut: "indisponible" };
}

/** Le corps de la réponse, coupé dès qu'il dépasse `max` octets (rien d'énorme n'est gardé en mémoire). */
async function lireBorne(res: Response, max: number): Promise<string> {
  const annonce = Number(res.headers?.get?.("content-length") ?? NaN);
  if (Number.isFinite(annonce) && annonce > max) {
    await res.body?.cancel().catch(() => undefined);
    return "";
  }
  if (!res.body) return (await res.text()).slice(0, max + 1);
  const lecteur = res.body.getReader();
  const morceaux: Uint8Array[] = [];
  let taille = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    taille += value.byteLength;
    if (taille > max) {
      await lecteur.cancel().catch(() => undefined);
      return "";
    }
    morceaux.push(value);
  }
  return Buffer.concat(morceaux).toString("utf8");
}
