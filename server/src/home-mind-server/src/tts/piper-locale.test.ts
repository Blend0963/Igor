import { describe, expect, it, vi } from "vitest";
import { TtsLocale, piperAdresse, PIPER_VOIX_DEFAUT } from "./piper-locale.js";
import { prepareTextForSpeech } from "./tts-service.js";

const MP3 = Buffer.from("ID3-son");
const sonOk = () => vi.fn().mockResolvedValue(new Response(new Uint8Array(MP3), { status: 200, headers: { "content-type": "audio/mpeg" } }));
const secours = () => ({ synthesize: vi.fn().mockResolvedValue(Buffer.from("par Mistral")) });

describe("Piper local", () => {
  it("l'adresse : sans chemin, /v1/audio/speech ; /v1 complété ; avec le chemin complet, telle quelle ; vide ou fausse, rien", () => {
    expect(piperAdresse({ LOCAL_TTS_URL: "http://192.0.2.2:8185" })).toBe("http://192.0.2.2:8185/v1/audio/speech");
    expect(piperAdresse({ LOCAL_TTS_URL: "http://192.0.2.2:8185/v1/" })).toBe("http://192.0.2.2:8185/v1/audio/speech");
    expect(piperAdresse({ LOCAL_TTS_URL: "http://192.0.2.2:8185/v1/audio/speech" })).toBe("http://192.0.2.2:8185/v1/audio/speech");
    expect(piperAdresse({ LOCAL_TTS_URL: "" })).toBeUndefined();
    expect(piperAdresse({ LOCAL_TTS_URL: "ftp://x" })).toBeUndefined();
  });

  it("réglé : Piper parle avec la voix réglée, Mistral n'est pas appelé", async () => {
    const fetcher = sonOk();
    const m = secours();
    const tts = new TtsLocale(m, { env: { LOCAL_TTS_URL: "http://192.0.2.2:8185", LOCAL_TTS_VOICE: "fr_FR-autre" }, fetcher, log: () => {} });
    expect(await tts.synthesize("Il est 10 h.", "fr")).toEqual(MP3);
    expect(fetcher.mock.calls[0][0]).toBe("http://192.0.2.2:8185/v1/audio/speech");
    const corps = JSON.parse(fetcher.mock.calls[0][1].body as string);
    expect(corps.voice).toBe("fr_FR-autre");
    expect(corps.response_format).toBe("mp3");
    expect(corps.input).toBe(prepareTextForSpeech("Il est 10 h.", "fr"));
    expect(m.synthesize).not.toHaveBeenCalled();
  });

  it("sans voix réglée : la voix d'Igor entraînée", async () => {
    const fetcher = sonOk();
    const tts = new TtsLocale(null, { env: { LOCAL_TTS_URL: "http://192.0.2.2:8185" }, fetcher, log: () => {} });
    await tts.synthesize("Bonjour");
    expect(JSON.parse(fetcher.mock.calls[0][1].body as string).voice).toBe(PIPER_VOIX_DEFAUT);
  });

  it("Piper en panne : Mistral en secours, et le journal dit la raison", async () => {
    const lignes: string[] = [];
    const m = secours();
    const fetcher = vi.fn().mockResolvedValue(new Response("x", { status: 500 }));
    const tts = new TtsLocale(m, { env: { LOCAL_TTS_URL: "http://192.0.2.2:8185" }, fetcher, log: (l) => lignes.push(l) });
    expect((await tts.synthesize("Bonjour", "fr")).toString()).toBe("par Mistral");
    expect(m.synthesize).toHaveBeenCalledWith("Bonjour", "fr");
    expect(lignes.join()).toMatch(/\[tts\].*HTTP 500.*secours/);
  });

  it("Piper injoignable et pas de secours : l'erreur remonte", async () => {
    const tts = new TtsLocale(null, { env: { LOCAL_TTS_URL: "http://192.0.2.2:8185" }, fetcher: vi.fn().mockRejectedValue(new Error("injoignable")), log: () => {} });
    await expect(tts.synthesize("Bonjour")).rejects.toThrow();
  });

  it("un son vide de Piper compte comme une panne", async () => {
    const m = secours();
    const fetcher = vi.fn().mockResolvedValue(new Response(new Uint8Array(0), { status: 200 }));
    const tts = new TtsLocale(m, { env: { LOCAL_TTS_URL: "http://192.0.2.2:8185" }, fetcher, log: () => {} });
    expect((await tts.synthesize("Bonjour")).toString()).toBe("par Mistral");
  });

  it("non réglé : le fournisseur réglé parle seul ; ni l'un ni l'autre : erreur", async () => {
    const m = secours();
    const fetcher = sonOk();
    expect((await new TtsLocale(m, { env: {}, fetcher, log: () => {} }).synthesize("Bonjour")).toString()).toBe("par Mistral");
    expect(fetcher).not.toHaveBeenCalled();
    await expect(new TtsLocale(null, { env: {}, fetcher, log: () => {} }).synthesize("Bonjour")).rejects.toThrow();
  });

  it("l'adresse est relue à chaque appel (réglage changé à chaud)", async () => {
    const env: NodeJS.ProcessEnv = {};
    const m = secours();
    const fetcher = sonOk();
    const tts = new TtsLocale(m, { env, fetcher, log: () => {} });
    await tts.synthesize("Un");
    env.LOCAL_TTS_URL = "http://192.0.2.2:8185";
    await tts.synthesize("Deux");
    expect(m.synthesize).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
