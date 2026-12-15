/**
 * La transcription par le Whisper de la maison (whisper.cpp sur la machine IA), Mistral seulement en secours.
 *
 * Réglage `whisper_url` → `LOCAL_STT_URL`, relu à chaque appel : sans chemin, `/inference` (le serveur de
 * whisper.cpp) ; avec un chemin, tel quel (un serveur compatible OpenAI, `/v1/audio/transcriptions`). Corps
 * multipart : `file`, `response_format=json`, `language`, `model` ; réponse `{text}`. Même clé que le modèle
 * local (ignorée par whisper.cpp). 20 s au plus, aucun nouvel essai : en panne, le service d'avant (Mistral) répond
 * et le journal le dit. Rien n'est gardé ; le journal ne dit jamais le texte.
 */
import type { ISttService } from "./stt-service.js";

export const WHISPER_DELAI_MS = 20_000;

export function whisperAdresse(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const brut = (env.LOCAL_STT_URL ?? "").trim();
  let u: URL;
  try {
    u = new URL(brut);
  } catch {
    return undefined;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
  const chemin = u.pathname.replace(/\/+$/, "");
  return chemin ? `${u.origin}${chemin}` : `${u.origin}/inference`;
}

export class SttLocale implements ISttService {
  private env: NodeJS.ProcessEnv;
  private fetcher: typeof fetch;
  private log: (ligne: string) => void;

  constructor(
    private secours: ISttService | null,
    deps: { env?: NodeJS.ProcessEnv; fetcher?: typeof fetch; log?: (ligne: string) => void } = {}
  ) {
    this.env = deps.env ?? process.env;
    this.fetcher = deps.fetcher ?? fetch;
    this.log = deps.log ?? ((l) => console.log(l));
  }

  /** Vrai quand le Whisper de la maison est réglé (la dictée en direct de Mistral est alors laissée de côté). */
  local(): boolean {
    return Boolean(whisperAdresse(this.env));
  }

  async transcribe(audio: Buffer, mimeType: string, filename: string, language?: string): Promise<string> {
    const adresse = whisperAdresse(this.env);
    if (!adresse) {
      if (!this.secours) throw new Error("transcription non réglée");
      return this.secours.transcribe(audio, mimeType, filename, language);
    }
    const debut = Date.now();
    try {
      const corps = new FormData();
      corps.append("file", new Blob([new Uint8Array(audio)], { type: mimeType || "application/octet-stream" }), filename);
      corps.append("response_format", "json");
      corps.append("model", "whisper-1");
      if (language) corps.append("language", language);
      const cle = (this.env.LOCAL_LLM_KEY ?? "").trim();
      const r = await this.fetcher(adresse, {
        method: "POST",
        body: corps,
        ...(cle ? { headers: { Authorization: `Bearer ${cle}` } } : {}),
        signal: AbortSignal.timeout(WHISPER_DELAI_MS),
        redirect: "error",
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const lu = (await r.json()) as { text?: unknown };
      if (typeof lu.text !== "string") throw new Error("réponse sans texte");
      const texte = lu.text.trim();
      this.log(`[stt] whisper local ${((Date.now() - debut) / 1000).toFixed(1)} s : ${texte ? `${texte.length} caractères` : "rien entendu"}`);
      return texte;
    } catch (e) {
      const cause = e instanceof Error ? e.message.slice(0, 80) : "erreur";
      if (!this.secours) {
        this.log(`[stt] whisper local en échec (${cause}), pas de secours`);
        throw e;
      }
      this.log(`[stt] whisper local en échec (${cause}) : Mistral en secours`);
      return this.secours.transcribe(audio, mimeType, filename, language);
    }
  }
}
