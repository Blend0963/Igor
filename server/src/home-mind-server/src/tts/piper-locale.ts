/**
 * La voix d'Igor par le Piper de la maison (igor-voix sur la machine IA), Mistral seulement en secours.
 *
 * Réglage `piper_url` → `LOCAL_TTS_URL`, relu à chaque appel (un changement de la page vaut tout de suite) :
 * sans chemin ou avec `/v1`, `/v1/audio/speech` est ajouté ; avec le chemin complet, tel quel. Voix : réglage
 * `piper_voix` → `LOCAL_TTS_VOICE`, sinon la voix d'Igor entraînée. Corps compatible OpenAI
 * `{model, voice, input, response_format: "mp3"}`. Même clé que le modèle local (ignorée par igor-voix).
 * 15 s au plus, aucun nouvel essai : en panne, le fournisseur réglé (Mistral) parle et le journal dit pourquoi.
 * Rien n'est gardé ; le journal ne dit jamais le texte.
 */

import { prepareTextForSpeech, type ITtsService } from "./tts-service.js";

export const PIPER_DELAI_MS = 15_000;
export const PIPER_VOIX_DEFAUT = "fr_FR-igor-medium";

export function piperAdresse(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const brut = (env.LOCAL_TTS_URL ?? "").trim();
  let u: URL;
  try {
    u = new URL(brut);
  } catch {
    return undefined;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
  const chemin = u.pathname.replace(/\/+$/, "");
  if (!chemin) return `${u.origin}/v1/audio/speech`;
  if (chemin === "/v1") return `${u.origin}/v1/audio/speech`;
  return `${u.origin}${chemin}`;
}

export class TtsLocale implements ITtsService {
  private env: NodeJS.ProcessEnv;
  private fetcher: typeof fetch;
  private log: (ligne: string) => void;

  constructor(
    private secours: ITtsService | null,
    deps: { env?: NodeJS.ProcessEnv; fetcher?: typeof fetch; log?: (ligne: string) => void } = {}
  ) {
    this.env = deps.env ?? process.env;
    this.fetcher = deps.fetcher ?? fetch;
    this.log = deps.log ?? ((l) => console.log(l));
  }

  /** Vrai quand le Piper de la maison est réglé. */
  local(): boolean {
    return Boolean(piperAdresse(this.env));
  }

  async synthesize(text: string, language?: string): Promise<Buffer> {
    const adresse = piperAdresse(this.env);
    if (!adresse) {
      if (!this.secours) throw new Error("synthèse vocale non réglée");
      return this.secours.synthesize(text, language);
    }
    const debut = Date.now();
    try {
      const voix = (this.env.LOCAL_TTS_VOICE ?? "").trim() || PIPER_VOIX_DEFAUT;
      const cle = (this.env.LOCAL_LLM_KEY ?? "").trim();
      const r = await this.fetcher(adresse, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(cle ? { Authorization: `Bearer ${cle}` } : {}) },
        body: JSON.stringify({ model: "piper", voice: voix, input: prepareTextForSpeech(text, language ?? "fr").slice(0, 4000), response_format: "mp3" }),
        signal: AbortSignal.timeout(PIPER_DELAI_MS),
        redirect: "error",
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const son = Buffer.from(await r.arrayBuffer());
      if (son.length === 0) throw new Error("son vide");
      this.log(`[tts] piper local ${((Date.now() - debut) / 1000).toFixed(1)} s`);
      return son;
    } catch (e) {
      const cause = e instanceof Error ? (e.name === "TimeoutError" ? "délai dépassé" : e.message.slice(0, 80)) : "erreur";
      if (!this.secours) {
        this.log(`[tts] piper local en échec (${cause}), pas de secours`);
        throw e;
      }
      this.log(`[tts] piper local en échec (${cause}) : Mistral en secours`);
      return this.secours.synthesize(text, language);
    }
  }
}
