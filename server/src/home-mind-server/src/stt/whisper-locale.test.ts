import { describe, expect, it, vi } from "vitest";
import { SttLocale, whisperAdresse } from "./whisper-locale.js";

const AUDIO = Buffer.from("RIFF....WAVE");
const repondre = (corps: unknown, status = 200) => vi.fn().mockResolvedValue(new Response(JSON.stringify(corps), { status, headers: { "content-type": "application/json" } }));
const secours = (texte = "par Mistral") => ({ transcribe: vi.fn().mockResolvedValue(texte) });

describe("Whisper local", () => {
  it("l'adresse : sans chemin, /inference (whisper.cpp) ; avec un chemin, telle quelle ; vide ou fausse, rien", () => {
    expect(whisperAdresse({ LOCAL_STT_URL: "http://192.0.2.2:8178" })).toBe("http://192.0.2.2:8178/inference");
    expect(whisperAdresse({ LOCAL_STT_URL: "http://192.0.2.2:8178/" })).toBe("http://192.0.2.2:8178/inference");
    expect(whisperAdresse({ LOCAL_STT_URL: "http://192.0.2.2:8178/v1/audio/transcriptions" })).toBe("http://192.0.2.2:8178/v1/audio/transcriptions");
    expect(whisperAdresse({ LOCAL_STT_URL: "" })).toBeUndefined();
    expect(whisperAdresse({ LOCAL_STT_URL: "ftp://x" })).toBeUndefined();
  });

  it("réglé : Whisper transcrit, Mistral n'est pas appelé", async () => {
    const fetcher = repondre({ text: " Allume le salon. " });
    const m = secours();
    const stt = new SttLocale(m, { env: { LOCAL_STT_URL: "http://192.0.2.2:8178" }, fetcher, log: () => {} });
    expect(await stt.transcribe(AUDIO, "audio/wav", "a.wav", "fr")).toBe("Allume le salon.");
    expect(fetcher.mock.calls[0][0]).toBe("http://192.0.2.2:8178/inference");
    const corps = fetcher.mock.calls[0][1].body as FormData;
    expect(corps.get("language")).toBe("fr");
    expect(corps.get("response_format")).toBe("json");
    expect(corps.get("file")).toBeInstanceOf(Blob);
    expect(m.transcribe).not.toHaveBeenCalled();
  });

  it("Whisper en panne : Mistral en secours, et le journal le dit", async () => {
    const lignes: string[] = [];
    const m = secours();
    const stt = new SttLocale(m, { env: { LOCAL_STT_URL: "http://192.0.2.2:8178" }, fetcher: repondre({ error: "x" }, 500), log: (l) => lignes.push(l) });
    expect(await stt.transcribe(AUDIO, "audio/wav", "a.wav", "fr")).toBe("par Mistral");
    expect(lignes.join()).toMatch(/secours/);
  });

  it("Whisper en panne et pas de secours : l'erreur remonte", async () => {
    const stt = new SttLocale(null, { env: { LOCAL_STT_URL: "http://192.0.2.2:8178" }, fetcher: vi.fn().mockRejectedValue(new Error("injoignable")), log: () => {} });
    await expect(stt.transcribe(AUDIO, "audio/wav", "a.wav")).rejects.toThrow();
  });

  it("pas réglé : le service d'avant (Mistral)", async () => {
    const m = secours();
    const fetcher = vi.fn();
    const stt = new SttLocale(m, { env: {}, fetcher, log: () => {} });
    expect(await stt.transcribe(AUDIO, "audio/wav", "a.wav")).toBe("par Mistral");
    expect(fetcher).not.toHaveBeenCalled();
    expect(stt.local()).toBe(false);
  });

  it("une réponse sans texte : rien entendu, pas de secours", async () => {
    const m = secours();
    const stt = new SttLocale(m, { env: { LOCAL_STT_URL: "http://192.0.2.2:8178" }, fetcher: repondre({ text: "" }), log: () => {} });
    expect(await stt.transcribe(AUDIO, "audio/wav", "a.wav")).toBe("");
    expect(m.transcribe).not.toHaveBeenCalled();
  });
});
