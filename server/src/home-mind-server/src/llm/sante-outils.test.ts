import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Config } from "../config.js";
import type { IMemoryStore } from "../memory/interface.js";
import type { IConversationStore } from "../memory/types.js";
import type { IFactExtractor } from "./interface.js";
import type { HomeAssistantClient } from "../ha/client.js";
import type { DeviceScanner } from "../ha/device-scanner.js";
import type { TopologyScanner } from "../ha/topology-scanner.js";
import { Carnets } from "../site/montre-carnet.js";
import { lireJour, lireNuit, lireSeance } from "../site/montre-contrat.js";
import { jour, nuit, seance } from "../site/montre-test-kit.js";
import { LIRE_ACTIVITES, LIRE_SANTE, SANTE_RESULTAT_MAX, outilsSante, setSanteAccess } from "./sante-outils.js";
import { toolRefusal } from "./tool-policy.js";

// Le moteur est essayé avec le modèle simulé et le gestionnaire remplacé (comme openai-client.test.ts) ;
// le vrai gestionnaire est lu à part (vi.importActual) pour les refus.
const mockCreate = vi.fn();
vi.mock("openai", () => ({
  default: class {
    baseURL = "https://api.openai.com/v1";
    chat = { completions: { create: mockCreate } };
  },
}));
vi.mock("./tool-handler.js", () => ({
  handleToolCall: vi.fn().mockResolvedValue({ success: true }),
  extractAndStoreFacts: vi.fn().mockResolvedValue(1),
}));
import { handleToolCall, extractAndStoreFacts } from "./tool-handler.js";
import { OpenAIChatEngine } from "./openai-client.js";
const vrai = await vi.importActual<typeof import("./tool-handler.js")>("./tool-handler.js");

function stream(chunks: object[]) {
  return { async *[Symbol.asyncIterator]() { for (const c of chunks) yield c; } };
}
const words = (text: string) => stream([{ choices: [{ delta: { content: text }, finish_reason: null }] }, { choices: [{ delta: {}, finish_reason: "stop" }] }]);
const toolCall = (name: string, args: object) => stream([{ choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: "tool_calls" }] }]);
const sentNames = (i = 0): string[] => (mockCreate.mock.calls[i][0].tools ?? []).map((t: { function: { name: string } }) => t.function.name);
const REACH = { mayCall: () => true, mayRead: () => true };
const ha = {} as HomeAssistantClient;

// Un carnet fabriqué (valeurs inventées) pour « camille ».
const NOW = Date.parse("2026-12-07T09:00:00Z");
function carnetsDeCamille(): Carnets {
  const carnets = new Carnets({ fuseau: () => "Europe/Paris", now: () => NOW });
  const c = carnets.pour("camille");
  for (let i = 0; i < 7; i++) {
    const d = new Date(NOW - (i + 1) * 86_400_000).toISOString().slice(0, 10);
    c.ecrireJour(lireJour(jour(d, Date.parse(`${d}T07:00:00Z`), 90))!);
    c.ecrireNuit(lireNuit(nuit(`n-${i}`, Date.parse(`${d}T22:00:00Z`) - 86_400_000))!);
  }
  c.ecrireSeance(lireSeance(seance({ debut: Date.parse("2026-12-05T08:00:00Z") }))!);
  return carnets;
}

describe("lire_sante et lire_activites : qui les reçoit", () => {
  it("offerts au tour de la personne (son téléphone, son fil) ; jamais à un appareil borné, à une tâche, sans `sante`", () => {
    expect(outilsSante({ sante: true }).map((t) => t.name)).toEqual([LIRE_SANTE, LIRE_ACTIVITES]);
    expect(outilsSante({})).toEqual([]);
    expect(outilsSante({ sante: true, fromDevice: true })).toEqual([]);
    expect(outilsSante({ sante: true, unattended: true })).toEqual([]);
    expect(outilsSante({ ecouteMusique: true })).toEqual([]);
    for (const n of [LIRE_SANTE, LIRE_ACTIVITES]) expect(toolRefusal(n, {})).toMatch(/health log/);
  });
});

describe("le gestionnaire (le vrai)", () => {
  afterEach(() => setSanteAccess(undefined));

  it("refuse sans `santePour`, pour un tour d'appareil borné ou une tâche, même si le modèle l'appelle", async () => {
    setSanteAccess({ carnets: carnetsDeCamille(), fuseau: () => "Europe/Paris", now: () => NOW });
    for (const ctx of [{}, { fromDevice: REACH, santePour: "camille" }, { unattended: true, santePour: "camille" }]) {
      const out = (await vrai.handleToolCall(ha, LIRE_SANTE, {}, ctx)) as { error?: string; success?: boolean };
      expect(out.error, JSON.stringify(ctx)).toMatch(/health log/);
      expect(out.success).toBeUndefined();
    }
  });

  it("lit le carnet de la personne du tour, en 2 000 caractères au plus, jamais un flux", async () => {
    setSanteAccess({ carnets: carnetsDeCamille(), fuseau: () => "Europe/Paris", now: () => NOW });
    const ctx = { santePour: "camille" };
    const j = (await vrai.handleToolCall(ha, LIRE_SANTE, { quoi: "jour" }, ctx)) as { success: boolean; jours: Array<{ date: string; pas: number; repos: number }> };
    expect(j.success).toBe(true);
    expect(j.jours.length).toBeGreaterThan(0);
    expect(j.jours[0]).toMatchObject({ repos: 52 });
    const s = (await vrai.handleToolCall(ha, LIRE_SANTE, { quoi: "sommeil" }, ctx)) as { nuits: Array<{ dureeMin: number }> };
    expect(s.nuits[0].dureeMin).toBe(450);
    const a = (await vrai.handleToolCall(ha, LIRE_ACTIVITES, {}, ctx)) as { seances: Array<{ sport: string; km: number }>; records: unknown[] };
    expect(a.seances).toEqual([expect.objectContaining({ sport: "course", km: 5.4 })]);
    expect(a.records.length).toBe(1);
    for (const r of [j, s, a]) {
      const texte = JSON.stringify(r);
      expect(texte.length).toBeLessThanOrEqual(SANTE_RESULTAT_MAX);
      expect(texte).not.toMatch(/"flux"|"lat"|"lon"|"points"|"apercu"/);
    }
    // Un autre nom : un autre carnet (vide), jamais celui de camille.
    const autre = (await vrai.handleToolCall(ha, LIRE_SANTE, {}, { santePour: "dominique" })) as { jours: unknown[] };
    expect(autre.jours).toEqual([]);
    // Une période trop longue ou mal écrite : une erreur pour le modèle.
    expect(((await vrai.handleToolCall(ha, LIRE_SANTE, { de: "2026-01-01", a: "2026-12-01" }, ctx)) as { error: string }).error).toMatch(/31 days/);
    expect(((await vrai.handleToolCall(ha, LIRE_ACTIVITES, { de: "hier" }, ctx)) as { error: string }).error).toMatch(/YYYY-MM-DD/);
  });

  it("lire_activites : le type de chaque séance, et les activités détectées par la montre à part", async () => {
    const carnets = carnetsDeCamille();
    const c = carnets.pour("camille");
    c.ecrireSeance(lireSeance(seance({ id: "s-squash", fitId: null, debut: Date.parse("2026-12-04T17:00:00Z"), sport: "autre",
      activite: "squash", sportFit: 8, sousSportFit: 22, nomProfil: "Squash match - Player 1" }))!);
    const marche = { debut: Date.parse("2026-12-03T12:00:00Z"), dureeS: 1500, type: "marche" };
    c.ecrireJour(lireJour(jour("2026-12-03", Date.parse("2026-12-03T07:00:00Z"), 90, { detections: [marche] }))!);
    setSanteAccess({ carnets, fuseau: () => "Europe/Paris", now: () => NOW });
    const a = (await vrai.handleToolCall(ha, LIRE_ACTIVITES, {}, { santePour: "camille" })) as Record<string, Array<Record<string, unknown>>>;
    expect(a.seances.map((x) => [x.type, x.profil])).toEqual([["Squash", "Squash match - Player 1"], ["Course à pied", undefined]]);
    expect(a.detectees).toEqual([{ date: "2026-12-03", heure: "13:00", type: "Marche", dureeMin: 25 }]);
    const v = (await vrai.handleToolCall(ha, LIRE_ACTIVITES, { sport: "velo" }, { santePour: "camille" })) as Record<string, unknown>;
    expect(v.detectees).toBeUndefined();
  });

  it("après lire_sante ou lire_activites, call_service notify.x, tts. et send_notification sont refusés", async () => {
    setSanteAccess({ carnets: carnetsDeCamille(), fuseau: () => "Europe/Paris", now: () => NOW });
    const appels: unknown[] = [];
    const maison = { callService: async (...a: unknown[]) => { appels.push(a); return []; } } as unknown as HomeAssistantClient;
    for (const outil of [LIRE_SANTE, LIRE_ACTIVITES]) {
      const ctx: import("./tool-handler.js").ToolContext = { santePour: "camille", actions: [] };
      expect(((await vrai.handleToolCall(maison, outil, {}, ctx)) as { success?: boolean }).success).toBe(true);
      expect(ctx.lecturePrivee).toBe(true);
      for (const [nom, args] of [
        ["call_service", { domain: "notify", service: "x", data: { message: "8000 pas" } }],
        ["call_service", { domain: "tts", service: "speak", data: { message: "8000 pas" } }],
        ["call_service", { domain: "persistent_notification", service: "create", data: { message: "8000 pas" } }],
        ["send_notification", { message: "8000 pas" }],
      ] as const) {
        const r = (await vrai.handleToolCall(maison, nom, args as Record<string, unknown>, ctx)) as { error?: string };
        expect(r.error, `${outil} puis ${nom}`).toMatch(/Refusé/);
      }
    }
    expect(appels).toEqual([]);
  });

  it("borne un long résultat en laissant les plus anciennes lignes", async () => {
    const carnets = new Carnets({ fuseau: () => "UTC", now: () => NOW });
    const c = carnets.pour("camille");
    for (let i = 0; i < 30; i++) {
      const d = new Date(NOW - (i + 1) * 86_400_000).toISOString().slice(0, 10);
      c.ecrireJour(lireJour(jour(d, Date.parse(`${d}T07:00:00Z`), 60))!);
    }
    setSanteAccess({ carnets, fuseau: () => "UTC", now: () => NOW });
    const r = (await vrai.handleToolCall(ha, LIRE_SANTE, { quoi: "coeur", de: "2026-11-07", a: "2026-12-06" }, { santePour: "camille" })) as { jours: Array<{ date: string }>; omis?: number };
    expect(JSON.stringify(r).length).toBeLessThanOrEqual(SANTE_RESULTAT_MAX);
    expect(r.omis).toBeGreaterThan(0);
    expect(r.jours[r.jours.length - 1].date).toBe("2026-12-06");
  });
});

describe("la montre complète (0.79.0) dans les outils", () => {
  afterEach(() => setSanteAccess(undefined));

  function carnetsComplets(): Carnets {
    const carnets = carnetsDeCamille();
    const c = carnets.pour("camille");
    const d = "2026-12-06", debut = Date.parse(`${d}T07:00:00Z`);
    c.ecrireJour(lireJour(jour(d, debut, 30, {
      distanceM: 6400, montee: 120, descente: 110, minutesModerees: 25, minutesSoutenues: 10, tempMin: 15, tempMax: 29,
      solaire: [{ t: debut, intensite: 40, gainS: 600 }, { t: debut + 60_000, intensite: 60, gainS: 600 }], batterie: [{ t: debut, pourcent: 70 }],
      forme: { vo2max: 51, chargeAigue: 400, chargeChronique: 380, recuperationH: 14 }, vfc: { moyenneNuitMs: 47, statut: "equilibre" },
    }))!);
    c.ecrireEtat({ batterie: 64, enCharge: false, derniereSynchro: Date.parse("2026-12-07T08:30:00Z"), micrologiciel: "19.10", nom: "Montre" });
    c.ecrireSeance(lireSeance(seance({ id: "s-tri", fitId: null, debut: Date.parse("2026-12-06T09:00:00Z"), sport: "autre",
      teAerobie: 3.4, teAnaerobie: 1.2, vo2max: 51, recuperationH: 30, puissanceMoy: 190, puissanceMax: 420, longueurs: 30,
      etapes: [{ sport: "natation", debut: Date.parse("2026-12-06T09:00:00Z"), dureeS: 900, distanceM: 750 }, { sport: "velo", debut: Date.parse("2026-12-06T09:15:00Z"), dureeS: 1800, distanceM: 15000 }] }))!);
    return carnets;
  }

  it("lire_sante : la forme, la VFC et les cumuls ; quoi \"montre\" : batterie, solaire, dernière synchronisation", async () => {
    setSanteAccess({ carnets: carnetsComplets(), fuseau: () => "Europe/Paris", now: () => NOW });
    const ctx = { santePour: "camille" };
    const j = (await vrai.handleToolCall(ha, LIRE_SANTE, { quoi: "jour" }, ctx)) as { jours: Array<Record<string, unknown>> };
    expect(j.jours.find((x) => x.date === "2026-12-06")).toMatchObject({ km: 6.4, montee: 120, descente: 110, minutesIntensite: 35, tempMin: 15, tempMax: 29 });
    const f = (await vrai.handleToolCall(ha, LIRE_SANTE, { quoi: "forme" }, ctx)) as { jours: Array<Record<string, unknown>> };
    expect(f.jours.find((x) => x.date === "2026-12-06")).toMatchObject({ vo2max: 51, chargeAigue: 400, chargeChronique: 380, recuperationH: 14, vfcNuitMs: 47, vfcStatut: "equilibre" });
    const m = (await vrai.handleToolCall(ha, LIRE_SANTE, { quoi: "montre" }, ctx)) as Record<string, unknown> & { jours: Array<Record<string, unknown>> };
    expect(m.success).toBe(true);
    expect(m.montre).toMatchObject({ batterie: 64, enCharge: false, derniereSynchro: "2026-12-07 09:30", micrologiciel: "19.10" });
    expect(m.jours.find((x) => x.date === "2026-12-06")).toMatchObject({ solaireMoy: 50, solaireGainMin: 20, batterieFin: 70 });
    for (const r of [j, f, m]) expect(JSON.stringify(r).length).toBeLessThanOrEqual(SANTE_RESULTAT_MAX);
  });

  it("lire_activites : Training Effect, VO2max, récupération, puissance, longueurs et étapes, sous 2 000 caractères", async () => {
    setSanteAccess({ carnets: carnetsComplets(), fuseau: () => "Europe/Paris", now: () => NOW });
    const a = (await vrai.handleToolCall(ha, LIRE_ACTIVITES, {}, { santePour: "camille" })) as { seances: Array<Record<string, unknown>> };
    const tri = a.seances.find((x) => x.teAerobie === 3.4)!;
    expect(tri).toMatchObject({ teAerobie: 3.4, teAnaerobie: 1.2, vo2max: 51, recuperationH: 30, puissanceMoy: 190, puissanceMax: 420, longueurs: 30 });
    expect(tri.etapes).toEqual([{ sport: "natation", dureeMin: 15, km: 0.75 }, { sport: "velo", dureeMin: 30, km: 15 }]);
    expect(JSON.stringify(a).length).toBeLessThanOrEqual(SANTE_RESULTAT_MAX);
    expect(JSON.stringify(a)).not.toMatch(/"puissance"|"flux"/);
  });

  it("refusés hors du propriétaire : sans santePour, pour un appareil borné, une tâche ; le carnet d'une autre personne est vide", async () => {
    setSanteAccess({ carnets: carnetsComplets(), fuseau: () => "Europe/Paris", now: () => NOW });
    for (const ctx of [{}, { fromDevice: REACH, santePour: "camille" }, { unattended: true, santePour: "camille" }]) {
      const out = (await vrai.handleToolCall(ha, LIRE_SANTE, { quoi: "montre" }, ctx)) as { error?: string };
      expect(out.error, JSON.stringify(ctx)).toMatch(/health log/);
    }
    const autre = (await vrai.handleToolCall(ha, LIRE_SANTE, { quoi: "montre" }, { santePour: "dominique" })) as Record<string, unknown>;
    expect(autre.montre).toBeNull();
    expect(autre.jours).toEqual([]);
  });
});

describe("le moteur : la liste envoyée au modèle, et aucune extraction", () => {
  let engine: OpenAIChatEngine;
  beforeEach(() => {
    mockCreate.mockReset();
    vi.mocked(handleToolCall).mockReset().mockResolvedValue({ success: true, jours: [] });
    vi.mocked(extractAndStoreFacts).mockReset().mockResolvedValue(1);
    const memory = { getFactsWithinTokenLimit: vi.fn().mockResolvedValue([]) } as unknown as IMemoryStore;
    const conversations = {
      getConversationHistory: vi.fn().mockReturnValue([]), storeMessage: vi.fn(), getKnownUsers: vi.fn().mockReturnValue([]),
      cleanupOldConversations: vi.fn().mockReturnValue(0), close: vi.fn(),
    } as unknown as IConversationStore;
    const scanner = { refreshIfStale: vi.fn().mockResolvedValue(undefined), hasProfiles: () => false, formatCheatSheet: () => "" } as unknown as DeviceScanner;
    const topology = { refreshIfStale: vi.fn().mockResolvedValue(undefined), hasLayout: () => false, formatSection: () => "" } as unknown as TopologyScanner;
    engine = new OpenAIChatEngine({ llmProvider: "openai", llmModel: "gpt-test", openaiApiKey: "x", memoryTokenLimit: 1500 } as Config, memory, conversations, {} as IFactExtractor, { getEntities: vi.fn().mockResolvedValue([]) } as unknown as HomeAssistantClient, scanner, topology);
  });

  it("offerts au téléphone de la personne et à son fil du site", async () => {
    mockCreate.mockResolvedValue(words("ok"));
    // Le téléphone `phone: "tout"` (askFromDevice : un administrateur, sans `fromDevice`).
    await engine.chat({ message: "J'ai bien dormi ?", userId: "camille", conversationId: "mado-thread:app-tel", deviceId: "tel", ecouteMusique: true, santePour: "camille" });
    expect(sentNames(0)).toEqual(expect.arrayContaining([LIRE_SANTE, LIRE_ACTIVITES]));
    // Un fil du site de la personne connectée.
    await engine.chat({ message: "Mes séances de la semaine ?", userId: "camille", conversationId: "mado-thread:11111111-2222-3333-4444-555555555555", santePour: "camille" });
    expect(sentNames(1)).toEqual(expect.arrayContaining([LIRE_SANTE, LIRE_ACTIVITES]));
  });

  it("absents pour Assist, EAR, une tâche, la tablette, le mur, ou une autre personne", async () => {
    mockCreate.mockResolvedValue(words("ok"));
    await engine.chat({ message: "J'ai bien dormi ?", userId: "camille", isVoice: true }); // Assist et EAR : jamais de santePour
    await engine.chat({ message: "Bilan sport", userId: "camille", conversationId: "mado-thread:scheduled-tasks", unattended: true, santePour: "camille" });
    await engine.chat({ message: "J'ai bien dormi ?", userId: "camille", conversationId: "mado-thread:app-tab", deviceId: "tab", fromDevice: REACH, santePour: "camille" });
    await engine.chat({ message: "J'ai bien dormi ?", userId: "camille", conversationId: "mado-thread:app-mur", deviceId: "mur", ecouteMusique: true }); // le mur : askFromDevice ne pose pas santePour
    await engine.chat({ message: "Et lui, il a dormi ?", userId: "camille", conversationId: "mado-thread:abc", santePour: "dominique" });
    for (let i = 0; i < 5; i++) {
      expect(sentNames(i), `appel ${i}`).not.toContain(LIRE_SANTE);
      expect(sentNames(i), `appel ${i}`).not.toContain(LIRE_ACTIVITES);
    }
  });

  it("après lire_sante, le même tour n'a plus d'envoi : send_notification, le web, les tâches retirés", async () => {
    mockCreate.mockResolvedValueOnce(toolCall(LIRE_SANTE, { quoi: "jour" })).mockResolvedValueOnce(words("Huit mille pas."));
    await engine.chat({ message: "Mes pas ?", userId: "camille", conversationId: "mado-thread:abc", santePour: "camille" });
    expect(sentNames(0)).toEqual(expect.arrayContaining(["send_notification", "web_search", "schedule_task"]));
    for (const parti of ["send_notification", "web_search", "schedule_task", "notify_when", "use_connector"]) expect(sentNames(1), parti).not.toContain(parti);
    expect(vi.mocked(handleToolCall).mock.calls[0][3]).toMatchObject({ lecturePrivee: true });
  });

  it("donne la personne au gestionnaire ; un tour qui lit le carnet n'extrait aucun souvenir", async () => {
    mockCreate.mockResolvedValueOnce(toolCall(LIRE_SANTE, { quoi: "sommeil" })).mockResolvedValueOnce(words("Sept heures et demie."));
    await engine.chat({ message: "J'ai dormi combien ?", userId: "camille", conversationId: "mado-thread:abc", santePour: "camille" });
    expect(vi.mocked(handleToolCall).mock.calls[0][1]).toBe(LIRE_SANTE);
    expect(vi.mocked(handleToolCall).mock.calls[0][3]).toMatchObject({ santePour: "camille" });
    expect(extractAndStoreFacts).not.toHaveBeenCalled();
    // Le même fil sans outil de santé : l'extraction a bien lieu (l'essai voit la différence).
    mockCreate.mockResolvedValueOnce(words("Bonjour."));
    await engine.chat({ message: "Bonjour", userId: "camille", conversationId: "mado-thread:abc", santePour: "camille" });
    await new Promise((r) => setTimeout(r, 0));
    expect(extractAndStoreFacts).toHaveBeenCalled();
  });
});
