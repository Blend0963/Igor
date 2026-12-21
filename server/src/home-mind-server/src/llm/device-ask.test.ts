import { describe, it, expect } from "vitest";
import { deviceAskRequest } from "./device-ask.js";

// Demande 14 : l'assistant vocal de l'application (téléphone, autoradio) passe par /site/app/igor/ask,
// qui appelait le LLM sans aucune consigne : Igor y répondait avec son identité intégrée, alors que
// les fils (site/fils.ts) reçoivent la consigne commune et celle des fils.
const prompts = { commune: "Tu t'appelles Igor et tu tutoies.", voix: "À voix haute, deux phrases au plus.", fil: "Dans un fil, détaille." };
const base = { owner: "pierre", deviceId: "tel1", text: "Bonjour", prompts };

describe("deviceAskRequest", () => {
  it("une question dite (assistant vocal) porte la consigne commune puis celle de la voix", () => {
    const r = deviceAskRequest({ ...base, spoken: true });
    expect(r.customPrompt).toBe(`${prompts.commune}\n\n${prompts.voix}`);
    expect(r.isVoice).toBe(true);
    expect(r.spoken).toBe(true);
  });

  it("une question écrite de l'appareil porte la consigne commune puis celle des fils", () => {
    const r = deviceAskRequest({ ...base, spoken: false });
    expect(r.customPrompt).toBe(`${prompts.commune}\n\n${prompts.fil}`);
    expect(r.isVoice).toBe(false);
    expect(r.spoken).toBeUndefined();
  });

  it("la consigne commune seule suffit", () => {
    expect(deviceAskRequest({ ...base, spoken: true, prompts: { commune: "  Sois bref.  " } }).customPrompt).toBe("Sois bref.");
  });

  it("aucune consigne réglée : l'identité intégrée (pas de customPrompt)", () => {
    expect("customPrompt" in deviceAskRequest({ ...base, spoken: true, prompts: {} })).toBe(false);
  });

  it("garde le reste du tour d'appareil (fil propre, appareil, portée, santé)", () => {
    const reach = { mayCall: () => false, mayRead: () => false };
    const r = deviceAskRequest({ ...base, spoken: false, reach, sante: true, images: ["data:image/png;base64,AA"] });
    expect(r.conversationId).toBe("mado-thread:app-tel1");
    expect(r.userId).toBe("pierre");
    expect(r.deviceId).toBe("tel1");
    expect(r.fromDevice).toBe(reach);
    expect(r.santePour).toBeUndefined();
    expect(r.notesPour).toBeUndefined();
    expect(r.reasoning).toBe("low");
    expect(r.images).toEqual(["data:image/png;base64,AA"]);
    expect(deviceAskRequest({ ...base, spoken: false, sante: true }).santePour).toBe("pierre");
    expect(deviceAskRequest({ ...base, spoken: false, sante: true }).notesPour).toBe("pierre");
    expect(deviceAskRequest({ ...base, spoken: true }).reasoning).toBeUndefined();
  });

  it("le téléphone personnel (phone: tout) peut commander le mur ; un autre appareil non (L7)", () => {
    expect(deviceAskRequest({ ...base, spoken: true, sante: true }).murDistant).toBe(true);
    expect(deviceAskRequest({ ...base, spoken: true }).murDistant).toBeUndefined();
    expect(deviceAskRequest({ ...base, spoken: true, sante: false }).murDistant).toBeUndefined();
  });

  it("le contexte oral de la maison passe en situation, seulement s'il y en a un (L7)", () => {
    expect(deviceAskRequest({ ...base, spoken: true, sante: true, contexteOral: "À la maison, il y a 5 min : …" }).situation).toBe("À la maison, il y a 5 min : …");
    expect("situation" in deviceAskRequest({ ...base, spoken: true, sante: true })).toBe(false);
  });
});

describe("la maison qui écoute : un tour d'invité de l'oreille", () => {
  it("porte `invite` et sa conversation scellée, sans santé ni notes", async () => {
    const { deviceAskRequest } = await import("./device-ask.js");
    const r = deviceAskRequest({ owner: "corentin", deviceId: "ab", text: "allume", prompts: {}, spoken: true, sante: true, invite: true, conversationId: "mado-thread:invite-ab-1" });
    expect(r).toMatchObject({ invite: true, conversationId: "mado-thread:invite-ab-1" });
    expect(r.santePour).toBeUndefined();
    expect(r.notesPour).toBeUndefined();
    expect(r.murDistant).toBeUndefined();
  });
});

describe("C7 : un tour dit du propriétaire écrit dans la mémoire commune", () => {
  it("conversation mado-user du propriétaire, apprentissage permis", async () => {
    const { deviceAskRequest } = await import("./device-ask.js");
    const r = deviceAskRequest({ owner: "corentin", deviceId: "ab", text: "retiens que", prompts: {}, spoken: true, commune: true, reach: { mayCall: () => true, mayRead: () => true } });
    expect(r).toMatchObject({ conversationId: "mado-user:corentin", memoireCommune: true });
    const invite = deviceAskRequest({ owner: "corentin", deviceId: "ab", text: "x", prompts: {}, spoken: true, commune: true, invite: true, conversationId: "mado-thread:invite-ab-1" });
    expect(invite.conversationId).toBe("mado-thread:invite-ab-1");
    expect(invite.memoireCommune).toBeUndefined();
  });
});

describe("C7 : la porte du tour (origine des faits)", () => {
  it("passée au moteur telle quelle", async () => {
    const { deviceAskRequest } = await import("./device-ask.js");
    expect(deviceAskRequest({ owner: "corentin", deviceId: "ab", text: "x", prompts: {}, spoken: true, commune: true, porte: "autoradio" }).porte).toBe("autoradio");
    expect(deviceAskRequest({ owner: "corentin", deviceId: "ab", text: "x", prompts: {} }).porte).toBeUndefined();
  });
});
