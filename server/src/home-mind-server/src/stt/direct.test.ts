import { describe, expect, it } from "vitest";
import { DicteesDirectes, ErreurDirecte, type OuvrePrise, type RappelsPrise } from "./direct.js";

/** Un faux service de Mistral : il note ce qu'on lui envoie, et l'essai lui fait répondre. */
class FauxMistral {
  envoyes: Record<string, unknown>[] = [];
  url = "";
  entetes: Record<string, string> = {};
  rappels!: RappelsPrise;
  fermee = false;
  /** Répond `session.created` dès l'ouverture (sinon : l'essai le fait). */
  constructor(private repondOuverture = true) {}
  ouvre: OuvrePrise = (url, entetes, rappels) => {
    this.url = url; this.entetes = entetes; this.rappels = rappels;
    if (this.repondOuverture) queueMicrotask(() => this.dit({ type: "session.created", session: { request_id: "r", model: "m" } }));
    return { envoie: (m) => { this.envoyes.push(JSON.parse(m)); return true; }, ferme: () => { this.fermee = true; } };
  };
  dit(e: Record<string, unknown>) { this.rappels.message(JSON.stringify(e)); }
  types() { return this.envoyes.map((e) => e.type); }
}

function banc(o: { repond?: boolean; delaiFin?: number } = {}) {
  const faux = new FauxMistral(o.repond ?? true);
  let t = 1_000_000;
  const journal: string[] = [];
  const depenses: { secondes?: number }[] = [];
  const d = new DicteesDirectes({
    cle: "XXX", modele: "voxtral-mini-transcribe-realtime-2602", base: "https://api.mistral.ai/v1",
    ouvre: faux.ouvre, now: () => t, log: (l) => journal.push(l), depense: (x) => depenses.push(x),
    delaiFinMs: o.delaiFin ?? 50, delaiOuvertureMs: 50, balayage: false,
  });
  return { d, faux, journal, depenses, avance: (ms: number) => { t += ms; } };
}

const pcm = (octets: number) => Buffer.alloc(octets, 1);

describe("la dictée en direct, relayée vers la transcription en temps réel de Mistral", () => {
  it("ouvre la session sur la bonne adresse, avec la clé seulement dans l'en-tête, et règle le format", async () => {
    const { d, faux } = banc();
    const { id } = await d.ouvre("tel1");
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(faux.url).toBe("wss://api.mistral.ai/v1/audio/transcriptions/realtime?model=voxtral-mini-transcribe-realtime-2602");
    expect(faux.entetes.Authorization).toBe("Bearer XXX");
    expect(faux.envoyes[0]).toEqual({ type: "session.update", session: { audio_format: { encoding: "pcm_s16le", sample_rate: 16000 }, language: "fr" } });
  });

  it("chaque morceau part en base64, dans l'ordre ; le texte entendu revient au morceau suivant", async () => {
    const { d, faux } = banc();
    const { id } = await d.ouvre("tel1");
    expect(await d.morceau("tel1", id, 0, pcm(12_800))).toEqual({ texte: "", sur: "" });
    expect(faux.envoyes[1]).toEqual({ type: "input_audio.append", audio: pcm(12_800).toString("base64") });
    faux.dit({ type: "transcription.text.delta", text: "Allume" });
    faux.dit({ type: "transcription.text.delta", text: " le salon" });
    faux.dit({ type: "transcription.segment", text: "Allume", start: 0, end: 0.5 });
    expect(await d.morceau("tel1", id, 1, pcm(100))).toEqual({ texte: "Allume le salon", sur: "Allume" });
  });

  it("refuse un morceau hors d'ordre, impair, vide ou trop gros, sans le transmettre", async () => {
    const { d, faux } = banc();
    const { id } = await d.ouvre("tel1");
    await expect(d.morceau("tel1", id, 1, pcm(10))).rejects.toMatchObject({ code: "ordre" });
    await expect(d.morceau("tel1", id, 0, pcm(11))).rejects.toMatchObject({ code: "invalide" });
    await expect(d.morceau("tel1", id, 0, pcm(0))).rejects.toMatchObject({ code: "invalide" });
    await expect(d.morceau("tel1", id, 0, pcm(65_538))).rejects.toMatchObject({ code: "invalide" });
    expect(faux.types()).toEqual(["session.update"]);
  });

  it("une session n'est qu'à son appareil", async () => {
    const { d } = banc();
    const { id } = await d.ouvre("tel1");
    await expect(d.morceau("tel2", id, 0, pcm(10))).rejects.toMatchObject({ code: "introuvable" });
    await expect(d.fin("tel2", id)).rejects.toMatchObject({ code: "introuvable" });
  });

  it("la fin vide, termine et rend le texte final de Mistral, puis ferme ; la dépense est notée en secondes", async () => {
    const { d, faux, depenses, journal } = banc({ delaiFin: 1000 });
    const { id } = await d.ouvre("tel1");
    await d.morceau("tel1", id, 0, pcm(32_000));
    faux.dit({ type: "transcription.text.delta", text: "allume" });
    const fin = d.fin("tel1", id);
    await new Promise((r) => setTimeout(r, 5));
    expect(faux.types().slice(-2)).toEqual(["input_audio.flush", "input_audio.end"]);
    faux.dit({ type: "transcription.done", text: "Allume le salon.", usage: { prompt_audio_seconds: 1 } });
    expect(await fin).toEqual({ texte: "Allume le salon." });
    expect(faux.fermee).toBe(true);
    expect(depenses).toEqual([expect.objectContaining({ secondes: 1 })]);
    // Le journal ne dit jamais le texte.
    expect(journal.join("\n")).not.toContain("salon");
    await expect(d.morceau("tel1", id, 1, pcm(10))).rejects.toMatchObject({ code: "introuvable" });
  });

  it("sans `transcription.done` à temps, la fin rend ce qui a été entendu", async () => {
    const { d, faux } = banc({ delaiFin: 20 });
    const { id } = await d.ouvre("tel1");
    await d.morceau("tel1", id, 0, pcm(100));
    faux.dit({ type: "transcription.text.delta", text: " Allume la cuisine " });
    expect(await d.fin("tel1", id)).toEqual({ texte: "Allume la cuisine" });
  });

  it("une erreur de Mistral rend la session indisponible (l'appareil passe à l'envoi entier)", async () => {
    const { d, faux } = banc();
    const { id } = await d.ouvre("tel1");
    faux.dit({ type: "error", error: { message: "boom", code: 1 } });
    await expect(d.morceau("tel1", id, 0, pcm(10))).rejects.toMatchObject({ code: "indisponible" });
  });

  it("pas de `session.created` à temps : indisponible", async () => {
    const { d } = banc({ repond: false });
    await expect(d.ouvre("tel1")).rejects.toBeInstanceOf(ErreurDirecte);
  });

  it("une nouvelle ouverture du même appareil ferme l'ancienne", async () => {
    const { d, faux } = banc();
    const a = await d.ouvre("tel1");
    const premiere = faux.fermee;
    const b = await d.ouvre("tel1");
    expect(premiere).toBe(false);
    expect(b.id).not.toBe(a.id);
    await expect(d.morceau("tel1", a.id, 0, pcm(10))).rejects.toMatchObject({ code: "introuvable" });
  });

  it("annuler ferme sans rien rendre", async () => {
    const { d, faux } = banc();
    const { id } = await d.ouvre("tel1");
    d.annule("tel1", id);
    expect(faux.fermee).toBe(true);
    await expect(d.morceau("tel1", id, 0, pcm(10))).rejects.toMatchObject({ code: "introuvable" });
  });

  it("10 s sans morceau ou 3 min au total : la session est fermée", async () => {
    const { d, faux, avance } = banc();
    const { id } = await d.ouvre("tel1");
    avance(10_001); d.balaye();
    expect(faux.fermee).toBe(true);
    await expect(d.morceau("tel1", id, 0, pcm(10))).rejects.toMatchObject({ code: "introuvable" });
  });

  it("au-delà de 3 min d'audio : trop", async () => {
    const { d } = banc();
    const { id } = await d.ouvre("tel1");
    let n = 0;
    // 180 s × 32 000 octets = 5 760 000 octets, par morceaux de 64 000.
    for (; n < 90; n++) await d.morceau("tel1", id, n, pcm(64_000));
    await expect(d.morceau("tel1", id, n, pcm(64_000))).rejects.toMatchObject({ code: "trop" });
  });

  it("20 sessions par heure et par appareil", async () => {
    const { d, avance } = banc();
    for (let i = 0; i < 20; i++) await d.ouvre("tel1");
    await expect(d.ouvre("tel1")).rejects.toMatchObject({ code: "limite" });
    await d.ouvre("tel2");
    avance(3_600_001);
    await d.ouvre("tel1");
  });

  it("relecture : une trame illisible (null, un nombre) ne fait jamais tomber le serveur", async () => {
    const { d, faux } = banc();
    await d.ouvre("tel1");
    expect(() => faux.rappels.message("null")).not.toThrow();
    expect(() => faux.rappels.message("42")).not.toThrow();
  });

  it("relecture : le balayage ne coupe pas une fin en cours ; le texte final arrive quand même", async () => {
    const { d, faux, avance } = banc({ delaiFin: 1000 });
    const { id } = await d.ouvre("tel1");
    await d.morceau("tel1", id, 0, pcm(3_200));
    faux.dit({ type: "transcription.text.delta", text: "bonjour" });
    avance(9_000);
    const fin = d.fin("tel1", id);
    avance(1_500); d.balaye();
    expect(faux.fermee).toBe(false);
    faux.dit({ type: "transcription.done", text: "bonjour tout le monde" });
    expect(await fin).toEqual({ texte: "bonjour tout le monde" });
  });

  it("relecture : deux fins en même temps rendent le même texte, une seule dépense, un seul flush", async () => {
    const { d, faux, depenses } = banc({ delaiFin: 1000 });
    const { id } = await d.ouvre("tel1");
    await d.morceau("tel1", id, 0, pcm(32_000));
    const a = d.fin("tel1", id);
    const b = d.fin("tel1", id);
    faux.dit({ type: "transcription.done", text: "salut" });
    expect(await a).toEqual({ texte: "salut" });
    expect(await b).toEqual({ texte: "salut" });
    expect(depenses).toHaveLength(1);
    expect(faux.types().filter((t) => t === "input_audio.flush")).toHaveLength(1);
  });

  it("relecture : une session annulée ou balayée après de l'audio note quand même sa dépense, une fois", async () => {
    const { d, depenses } = banc();
    const { id } = await d.ouvre("tel1");
    await d.morceau("tel1", id, 0, pcm(32_000));
    d.annule("tel1", id);
    d.annule("tel1", id);
    expect(depenses).toEqual([expect.objectContaining({ secondes: 1 })]);
    const autre = banc();
    await autre.d.ouvre("tel1");
    autre.d.balaye();
    expect(autre.depenses).toEqual([]);
  });

  it("relecture : au-delà de 3 min, le morceau est refusé mais la session reste, et la fin rend le texte", async () => {
    const { d, faux } = banc();
    const { id } = await d.ouvre("tel1");
    let n = 0;
    for (; n < 90; n++) await d.morceau("tel1", id, n, pcm(64_000));
    faux.dit({ type: "transcription.text.delta", text: "très long" });
    await expect(d.morceau("tel1", id, n, pcm(64_000))).rejects.toMatchObject({ code: "trop" });
    expect(await d.fin("tel1", id)).toEqual({ texte: "très long" });
  });

  it("relecture : un morceau rejoué (réponse perdue) est accepté sans être renvoyé", async () => {
    const { d, faux } = banc();
    const { id } = await d.ouvre("tel1");
    await d.morceau("tel1", id, 0, pcm(100));
    faux.dit({ type: "transcription.text.delta", text: "oui" });
    expect(await d.morceau("tel1", id, 0, pcm(100))).toEqual({ texte: "oui", sur: "" });
    expect(faux.types().filter((t) => t === "input_audio.append")).toHaveLength(1);
    await expect(d.morceau("tel1", id, 0, pcm(102))).rejects.toMatchObject({ code: "ordre" });
    await d.morceau("tel1", id, 1, pcm(100));
  });

  it("relecture : un morceau que la prise n'a pas pu envoyer répond indisponible", async () => {
    let ouverte = true;
    let rappels!: RappelsPrise;
    const d = new DicteesDirectes({
      cle: "XXX", modele: "m", base: "https://api.mistral.ai/v1", balayage: false, delaiOuvertureMs: 50, log: () => {},
      ouvre: (_u, _e, r) => { rappels = r; queueMicrotask(() => r.message(JSON.stringify({ type: "session.created" }))); return { envoie: () => ouverte, ferme: () => {} }; },
    });
    const { id } = await d.ouvre("tel1");
    void rappels;
    ouverte = false;
    await expect(d.morceau("tel1", id, 0, pcm(100))).rejects.toMatchObject({ code: "indisponible" });
  });
});
