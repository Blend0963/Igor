import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Compteur, RECHERCHE_EUR_1000, STT_EUR_MINUTE, tarifsEuros, type ReglagesCouts } from "./couts.js";
import { mountCouts } from "./couts-routes.js";
import { banc, type Banc } from "./coeur-test-kit.js";
import { avecContexteDepense, noterDepense, setPuitsDepenses } from "../llm/depenses.js";
import { handleToolCall } from "../llm/tool-handler.js";
import { WorkspaceStore } from "../memory/workspace-store.js";
import type { HomeAssistantClient } from "../ha/client.js";

const TZ = "Europe/Paris";
const DEC = Date.UTC(2026, 11, 5, 10, 0); // 5 décembre 2026, 11 h à Paris

function reglages(init: Record<string, unknown> = {}): ReglagesCouts & { valeurs: Record<string, unknown> } {
  const valeurs: Record<string, unknown> = { ...init };
  return {
    valeurs,
    lire: (cle) => valeurs[cle],
    ecrire: async (v) => {
      Object.assign(valeurs, v);
      return { ok: true };
    },
  };
}

describe("Compteur (K6) : en euros, par sorte, par porte, par jour, par modèle", () => {
  let now = DEC;
  const prevenus: string[] = [];
  let r = reglages();
  let c: Compteur;
  beforeEach(() => {
    now = DEC;
    prevenus.length = 0;
    r = reglages();
    c = new Compteur({ reglages: r, fuseau: () => TZ, now: () => now, prevenir: (_t, texte) => prevenus.push(texte), log: () => {} });
  });

  it("chiffre les six sortes", () => {
    c.noter({ sorte: "conversation", porte: "site", personne: "camille", modele: "mistral-medium-latest", appels: 2, entree: 1_000_000, cache: 500_000, sortie: 100_000 });
    c.noter({ sorte: "titres", porte: "site", modele: "mistral-small-latest", appels: 1, entree: 1000, sortie: 10 });
    c.noter({ sorte: "memoire", porte: "voix", modele: "mistral-small-latest", appels: 1, entree: 2000, sortie: 100 });
    c.noter({ sorte: "ocr", porte: "site", pages: 10 });
    c.noter({ sorte: "recherche", porte: "site", recherches: 1 });
    c.noter({ sorte: "voix", porte: "voix", modele: "voxtral-mini-latest", secondes: 120 });
    const m = c.mois("2026-12");
    const sorte = Object.fromEntries(m.parSorte.map((s) => [s.sorte, s.eur]));
    // mistral-medium : 0,4 € l'entrée, 2 € la sortie ; cache à 10 %.
    expect(sorte.conversation).toBeCloseTo(0.5 * 0.4 + 0.5 * 0.4 * 0.1 + 0.1 * 2, 6);
    expect(sorte.titres).toBeCloseTo((1000 * 0.1 + 10 * 0.3) / 1e6, 9);
    expect(sorte.memoire).toBeGreaterThan(0);
    expect(sorte.ocr).toBeCloseTo((10 * 4) / 1000, 9);
    expect(sorte.recherche).toBeCloseTo(RECHERCHE_EUR_1000 / 1000, 9);
    expect(sorte.voix).toBeCloseTo(2 * STT_EUR_MINUTE, 9);
    expect(m.parSorte.map((s) => s.sorte)).toEqual(["conversation", "titres", "memoire", "ocr", "recherche", "voix"]);
    expect(m.total).toBeCloseTo(m.parSorte.reduce((a, s) => a + s.eur, 0), 9);
    expect(m.parModele.find((x) => x.modele === "mistral-medium-latest")).toMatchObject({ jetonsEntree: 1_000_000, jetonsSortie: 100_000, appels: 2 });
    expect(m.parPorte.find((p) => p.porte === "site")!.eur).toBeGreaterThan(0);
    expect(m.parJour.find((j) => j.jour === "2026-12-05")!.eur).toBeCloseTo(m.total, 9);
    expect(m.parJour).toHaveLength(5);
    expect(m.alerte).toBeNull();
  });

  it("le jour est celui de la maison (minuit à Paris)", () => {
    now = Date.UTC(2026, 11, 31, 23, 30); // 1er janvier 0 h 30 à Paris
    c.noter({ sorte: "ocr", pages: 1000 });
    expect(c.mois("2026-12").total).toBe(0);
    expect(c.mois("2027-01").parJour[0]).toEqual({ jour: "2027-01-01", eur: 4 });
  });

  it("un modèle sans tarif n'est pas compté gratuit : il est signalé ; son prix donné vaut pour le mois", async () => {
    c.noter({ sorte: "conversation", porte: "site", modele: "open-mistral-7b", appels: 3, entree: 1_000_000, sortie: 0 });
    let m = c.mois("2026-12");
    expect(m.total).toBe(0);
    expect(m.sansTarif).toEqual({ appels: 3, modeles: ["open-mistral-7b"] });
    await c.changerTarifs({ "open-mistral-7b": [0.25, 0.25] }, "camille");
    expect(r.valeurs.tarifs).toEqual({ "open-mistral-7b": [0.25, 0.25] });
    m = c.mois("2026-12");
    expect(m.total).toBeCloseTo(0.25, 9);
    expect(m.sansTarif.appels).toBe(0);
    expect(tarifsEuros(r.valeurs.tarifs)["open-mistral-7b"]).toEqual([0.25, 0.25]);
    expect(tarifsEuros('{"x-model": [1, 2]}')["x-model"]).toEqual([1, 2]);
    expect(tarifsEuros("illisible")["mistral-large"]).toBeDefined();
  });

  it("l'alerte part une seule fois par mois, sans rien couper", () => {
    r.valeurs.couts_alerte = 1;
    c.noter({ sorte: "ocr", pages: 200 }); // 0,80 €
    expect(prevenus).toEqual([]);
    c.noter({ sorte: "ocr", pages: 100 }); // 1,20 €
    c.noter({ sorte: "ocr", pages: 100 });
    expect(prevenus).toHaveLength(1);
    expect(prevenus[0]).toContain("1 €");
    expect(c.mois("2026-12").alerte).toBe(1);
    now = Date.UTC(2027, 0, 10, 12);
    c.noter({ sorte: "ocr", pages: 400 });
    expect(prevenus).toHaveLength(2);
  });

  it("douze mois et la projection du mois en cours", () => {
    now = Date.UTC(2026, 10, 15, 12);
    c.noter({ sorte: "ocr", pages: 1000 });
    now = DEC;
    c.noter({ sorte: "ocr", pages: 500 });
    const m = c.mois("2026-12");
    expect(m.douzeMois.at(-1)).toEqual({ mois: "2026-12", eur: 2 });
    expect(m.douzeMois.at(-2)).toEqual({ mois: "2026-11", eur: 4 });
    expect(m.douzeMois).toHaveLength(12);
    expect(m.precedent).toBe(4);
    expect(m.projection).toBeCloseTo((2 / 5) * 31, 6);
    expect(c.mois("2026-11").projection).toBeNull();
  });

  it("le puits des dépenses : le contexte donne la porte et la personne", () => {
    setPuitsDepenses((d) => c.noter(d));
    avecContexteDepense({ porte: "voix", personne: "camille" }, () => noterDepense({ sorte: "ocr", pages: 1000 }));
    setPuitsDepenses(undefined);
    expect(c.mois("2026-12").parPorte).toEqual([{ porte: "voix", eur: 4 }]);
  });
});

describe("ce qui est compté là où ça naît", () => {
  let c: Compteur;
  beforeEach(() => {
    c = new Compteur({ reglages: reglages(), fuseau: () => TZ, log: () => {} });
    setPuitsDepenses((d) => c.noter(d));
  });
  afterEach(() => {
    setPuitsDepenses(undefined);
    vi.unstubAllGlobals();
    delete process.env.MISTRAL_API_KEY;
  });

  it("la recherche web de Mistral (web_search)", async () => {
    process.env.MISTRAL_API_KEY = "XXX";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ outputs: [], usage: { prompt_tokens: 1000, completion_tokens: 200 } }), { status: 200 })));
    await handleToolCall({} as HomeAssistantClient, "web_search", { query: "météo" }, { conversationId: "mado-thread:abc", ownerId: "camille" });
    const m = c.mois(new Date().toISOString().slice(0, 7));
    const recherche = m.parSorte.find((s) => s.sorte === "recherche")!;
    expect(recherche.eur).toBeGreaterThanOrEqual(RECHERCHE_EUR_1000 / 1000);
    expect(m.parPorte).toEqual([{ porte: "site", eur: recherche.eur }]);
  });

  it("une recherche refusée par Mistral n'est pas comptée", async () => {
    process.env.MISTRAL_API_KEY = "XXX";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("non", { status: 401 })));
    await handleToolCall({} as HomeAssistantClient, "web_search", { query: "météo" }, { conversationId: "mado-thread:abc" });
    expect(c.mois(new Date().toISOString().slice(0, 7)).total).toBe(0);
  });

  it("les conversations, par le compteur de l'espace de travail", () => {
    const w = new WorkspaceStore(":memory:");
    w.recordUsage("camille", "assist", { model: "mistral-small-latest", calls: 1, promptTokens: 1000, cachedTokens: 0, completionTokens: 100 });
    w.recordUsage("camille", "mado-thread:scheduled-tasks", { model: "mistral-small-latest", calls: 1, promptTokens: 1000, cachedTokens: 0, completionTokens: 100 });
    const m = c.mois(new Date().toISOString().slice(0, 7));
    expect(m.parSorte.find((s) => s.sorte === "conversation")!.eur).toBeGreaterThan(0);
    expect(m.parPorte.map((p) => p.porte).sort()).toEqual(["assist", "taches"]);
  });
});

describe("routes des Coûts : propriétaire seul", () => {
  let b: Banc;
  const r = reglages();
  beforeAll(async () => {
    const c = new Compteur({ reglages: r, fuseau: () => TZ, log: () => {} });
    c.noter({ sorte: "ocr", porte: "site", pages: 250 });
    b = await banc((router, porte) => mountCouts(router, { compteur: c, reglages: r, proprietaire: () => "camille", log: () => {} }, porte));
  });
  afterAll(() => b.close());

  it("lit le mois, l'alerte et les tarifs ; refuse les autres", async () => {
    const mois = new Date().toISOString().slice(0, 7);
    const g = await b.site("GET", `/couts?mois=${mois}`, "camille", "admins");
    expect(g.status).toBe(200);
    const j = (await g.json()) as { mois: string; total: number };
    expect(j).toMatchObject({ mois, total: 1 });
    expect((await b.site("GET", "/couts?mois=2026-13", "camille", "admins")).status).toBe(400);
    expect((await b.site("GET", "/couts", "lea", "famille")).status).toBe(403);
    expect((await b.app("GET", "/couts", "bbbbbbbbbbbbbbbbbbbbbbbb")).status).toBe(403);
    expect((await b.app("GET", "/couts", "aaaaaaaaaaaaaaaaaaaaaaaa")).status).toBe(200);

    expect((await b.site("PUT", "/couts/alerte", "camille", "admins", { eur: 20 })).status).toBe(200);
    expect(r.valeurs.couts_alerte).toBe(20);
    expect((await b.site("PUT", "/couts/alerte", "camille", "admins", { eur: -1 })).status).toBe(400);
    expect((await b.site("PUT", "/couts/alerte", "camille", "admins", { eur: null })).status).toBe(200);
    expect(r.valeurs.couts_alerte).toBeNull();
    expect((await b.site("PUT", "/couts/alerte", "lea", "famille", { eur: 1 })).status).toBe(403);

    const t = (await (await b.site("GET", "/couts/tarifs", "camille", "admins")).json()) as { tarifs: Array<{ modele: string; entree: number; sortie: number }> };
    expect(t.tarifs.find((x) => x.modele === "mistral-medium")).toMatchObject({ entree: 0.4, sortie: 2 });
    expect((await b.site("PUT", "/couts/tarifs", "camille", "admins", { tarifs: { "mon-modele": [1, 3] } })).status).toBe(200);
    expect(r.valeurs.tarifs).toEqual({ "mon-modele": [1, 3] });
    expect((await b.site("PUT", "/couts/tarifs", "camille", "admins", { tarifs: { "mon-modele": [-1, 3] } })).status).toBe(400);
    expect((await b.site("PUT", "/couts/tarifs", "camille", "admins", { tarifs: { "mon-modele": null } })).status).toBe(200);
    expect(r.valeurs.tarifs).toEqual({});
    // La forme de l'application (une liste, comme la réponse du GET) vaut la même chose.
    expect((await b.site("PUT", "/couts/tarifs", "camille", "admins", { tarifs: [{ modele: "mon-modele", entree: 0.5, sortie: 1.5 }] })).status).toBe(200);
    expect(r.valeurs.tarifs).toEqual({ "mon-modele": [0.5, 1.5] });
    expect((await b.site("PUT", "/couts/tarifs", "camille", "admins", { tarifs: [{ modele: "mon-modele", entree: -1, sortie: 1 }] })).status).toBe(400);
  });
});
