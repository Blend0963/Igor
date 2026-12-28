import { afterEach, describe, expect, it } from "vitest";
import { parseRoles } from "../roles.js";
import { bench, type Bench } from "../app-test-kit.js";
import { EtatDiscussion } from "../mur/discussion.js";
import { MaisonEcoute } from "./maison.js";
import { monterMaisonApp } from "./routes-app.js";
import { INVITE_PREFIX } from "../../memory/memory-scope.js";
import { PHRASE_SOURDINE } from "./phrases.js";

// Tout est inventé.
const ROLES = parseRoles({ roles: [
  { name: "oreille", device: true, talk: true, oreille: true, read: ["light.*"] },
  { name: "telephone", device: true, admin: true, talk: true, phone: "tout", read: ["*"] },
  { name: "pc", device: true, admin: true, talk: true, bureau: true, read: ["*"] },
] });

let ouvert: Bench | undefined;
afterEach(() => { ouvert?.close(); });

type Extra = { signal?: AbortSignal; invite?: boolean; conversationId?: string };
const monter = async (reglages: Record<string, unknown> = {}, repondre?: (extra: Extra) => Promise<{ answer: string }>) => {
  const lignes: string[] = [];
  const m = new MaisonEcoute({ discussion: new EtatDiscussion(), readState: () => ({ state: "on" }), reglage: (c) => reglages[c], log: (l) => lignes.push(l) });
  const appels: Extra[] = [];
  ouvert = await bench(ROLES, {
    log: () => {},
    maisonEcoute: m,
    maison: (router: never, corps: never) => monterMaisonApp(router, corps, { maison: m }),
    askFromDevice: async (...a: unknown[]) => { const extra = (a[10] ?? {}) as Extra; appels.push(extra); return repondre ? repondre(extra) : { answer: "C'est fait." }; },
  } as never);
  return { m, appels, lignes, oreille: await ouvert.device("oreille"), tel: await ouvert.device("telephone"), pc: await ouvert.device("pc") };
};

describe("la voix de la maison et la maison qui écoute (/igor/ask)", () => {
  it("« désactive-toi » : sourdine à la voix, sans modèle", async () => {
    const { m, appels, oreille } = await monter();
    const r = await (await oreille("POST", "/igor/ask", { text: "Igor, désactive-toi" })).json() as { answer: string };
    expect(r.answer).toBe(PHRASE_SOURDINE);
    expect(m.sourdine.lire()).toMatchObject({ cause: "voix" });
    expect(m.ordres.enAttente(0)).toEqual([expect.objectContaining({ type: "sourdine", active: true })]);
    expect(appels.length).toBe(0);
  });

  it("la note du locuteur est journalisée ; réglage arrêté, rien ne change pour le tour", async () => {
    const { appels, lignes, oreille } = await monter();
    await oreille("POST", "/igor/ask", { text: "allume le salon", locuteur: { score: 0.41, modele: "resnet34" } });
    expect(lignes.some((l) => /note 0\.41/.test(l))).toBe(true);
    expect(appels[0].invite).toBeUndefined();
    expect(appels[0].conversationId).toBeUndefined();
  });

  it("réglage en marche, voix inconnue : tour d'invité dans une session scellée", async () => {
    const { appels, oreille } = await monter({ reconnaissance_voix: true });
    await oreille("POST", "/igor/ask", { text: "allume le salon", locuteur: { score: 0.1, modele: "resnet34" } });
    expect(appels[0].invite).toBe(true);
    expect(appels[0].conversationId?.startsWith(INVITE_PREFIX)).toBe(true);
  });

  it("mode invité : tout tour de l'oreille est un tour d'invité ; le téléphone, jamais", async () => {
    const { m, appels, oreille, tel } = await monter();
    m.reglerInvite(true, "mur");
    await oreille("POST", "/igor/ask", { text: "quelle heure est-il" });
    expect(appels[0].invite).toBe(true);
    await tel("POST", "/igor/ask", { text: "quelle heure est-il" });
    expect(appels[1].invite).toBeUndefined();
  });

  it("sans le nom : refusé sans le réglage ou sous le seuil des ordres ; permis au-dessus", async () => {
    const arret = await monter({ reconnaissance_voix: true });
    let r = await (await arret.oreille("POST", "/igor/ask", { text: "éteins la cuisine", sans_nom: true, locuteur: { score: 0.9, modele: "resnet34" } })).json() as { answer: string; ignore?: boolean };
    expect(r).toMatchObject({ answer: "", ignore: true });
    expect(arret.appels.length).toBe(0);
    ouvert?.close();
    const marche = await monter({ reconnaissance_voix: true, ordres_sans_nom: true });
    r = await (await marche.oreille("POST", "/igor/ask", { text: "éteins la cuisine", sans_nom: true, locuteur: { score: 0.47, modele: "resnet34" } })).json() as { answer: string; ignore?: boolean };
    expect(r.ignore).toBe(true);
    await marche.oreille("POST", "/igor/ask", { text: "éteins la cuisine", sans_nom: true, locuteur: { score: 0.6, modele: "resnet34" } });
    expect(marche.appels.length).toBe(1);
  });

  it("un mot d'arrêt pendant le tour : la génération est annulée, rien n'est dit", async () => {
    const { oreille } = await monter({}, (extra) => new Promise((resolve) => extra.signal!.addEventListener("abort", () => resolve({ answer: "début de répon" }))));
    const tour = oreille("POST", "/igor/ask", { text: "raconte une histoire" });
    await new Promise((r) => setTimeout(r, 50));
    expect((await oreille("POST", "/igor/arreter", {})).status).toBe(200);
    const r = await (await tour).json() as { answer: string; arrete?: boolean };
    expect(r).toMatchObject({ answer: "", arrete: true });
  });
});

describe("C7 : la mémoire commune pour les tours du propriétaire", () => {
  it("téléphone dit ou écrit, autoradio, voix reconnue à la maison : `commune` ; voix inconnue : non", async () => {
    const { appels, oreille, tel } = await monter({ reconnaissance_voix: true });
    await tel("POST", "/igor/ask", { text: "allume le salon", voix: true });
    expect((appels[0] as { commune?: boolean }).commune).toBe(true);
    // « Depuis mon téléphone, c'est la même mémoire » : la conversation Igor écrite de l'application aussi.
    await tel("POST", "/igor/ask", { text: "allume le salon" });
    expect((appels[1] as { commune?: boolean }).commune).toBe(true);
    await oreille("POST", "/igor/ask", { text: "allume le salon", locuteur: { score: 0.8, modele: "resnet34" } });
    expect((appels[2] as { commune?: boolean }).commune).toBe(true);
    await oreille("POST", "/igor/ask", { text: "allume le salon", locuteur: { score: 0.1, modele: "resnet34" } });
    expect((appels[3] as { commune?: boolean }).commune).toBeUndefined();
  });
});

describe("C7 : la reconnaissance de la voix arrêtée", () => {
  it("l'oreille garde le fil de son appareil, sans mémoire commune", async () => {
    const { appels, oreille } = await monter({});
    await oreille("POST", "/igor/ask", { text: "allume le salon", locuteur: { score: 0.9, modele: "resnet34" } });
    expect((appels[0] as { commune?: boolean }).commune).toBeUndefined();
  });
});

describe("le bouton « Arrêter » du PC (/bureau/igor/arreter)", () => {
  const jusquALArret = (extra: Extra) => new Promise<{ answer: string }>((_, non) => extra.signal!.addEventListener("abort", () => non(new Error("coupé"))));

  it("arrête la question en cours de ce PC, dans la mémoire commune", async () => {
    const { appels, pc } = await monter({}, jusquALArret);
    const tour = pc("POST", "/igor/ask", { text: "raconte une histoire", flux: true });
    await new Promise((r) => setTimeout(r, 50));
    expect((appels[0] as { commune?: boolean }).commune).toBe(true);
    expect(await (await pc("POST", "/bureau/igor/arreter", {})).json()).toEqual({ arretes: 1 });
    expect(await (await tour).json()).toMatchObject({ answer: "", arrete: true });
    expect(await (await pc("POST", "/bureau/igor/arreter", {})).json()).toEqual({ arretes: 0 });
  });

  it("un « stop » dit à la maison ne l'arrête pas ; un téléphone n'a pas cette route", async () => {
    const { appels, pc, oreille, tel } = await monter({}, jusquALArret);
    const tour = pc("POST", "/igor/ask", { text: "raconte une histoire" });
    await new Promise((r) => setTimeout(r, 50));
    await oreille("POST", "/igor/arreter", {});
    expect((await tel("POST", "/bureau/igor/arreter", {})).status).toBe(403);
    expect(appels[0].signal!.aborted).toBe(false);
    await pc("POST", "/bureau/igor/arreter", {});
    await tour;
  });
});
