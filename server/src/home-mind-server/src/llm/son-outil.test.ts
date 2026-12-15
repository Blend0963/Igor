/**
 * L'outil `regler_son` (contrat du son, § 2) : offert quand le son est réglé, à tout tour qui parle, jamais
 * à un tour sans personne ; arguments vérifiés ; l'état rendu en une phrase courte. La machine du son est simulée.
 */
import { describe, expect, it } from "vitest";
import { executerReglerSon, outilsSon, phraseSon, REGLER_SON } from "./son-outil.js";
import { toolRefusal } from "./tool-policy.js";
import { isDeviceTool } from "./device-turn.js";
import { handleToolCall } from "./tool-handler.js";
import { deviceAskRequest } from "./device-ask.js";
import { ErreurSon, type EtatSon } from "../son/client.js";

const REGLE = { SON_URL: "http://10.0.0.5:8790", SON_API_TOKEN: "t".repeat(40) };
const etat = (general = 40, muet = false, tele: number | null = 25, igor: number | null = 70): EtatSon => ({ v: 1, general: { volume: general, muet, sortie: "enceintes" }, tele: { volume: tele }, igor: { volume: igor }, bluetooth: { actif: false, appareil: null } });

function faux(depart = etat(), panne = false) {
  let e = depart;
  const appels: string[] = [];
  const rendre = async (a: string, apres: () => EtatSon) => {
    appels.push(a);
    if (panne) throw new ErreurSon();
    e = apres();
    return e;
  };
  return {
    appels,
    client: {
      etat: () => rendre("etat", () => e),
      volume: (c: "general" | "tele" | "igor", v: number) => rendre(`volume ${c} ${v}`, () => (c === "general" ? { ...e, general: { ...e.general, volume: v } } : c === "igor" ? { ...e, igor: { volume: v } } : { ...e, tele: { volume: v } })),
      muet: (m: boolean) => rendre(`muet ${m}`, () => ({ ...e, general: { ...e.general, muet: m } })),
      bluetooth: (_a: string) => rendre("bluetooth", () => e),
    },
  };
}

describe("regler_son : quand il est offert", () => {
  it("seulement quand le son est réglé, à un tour qui en a le droit (`son`), jamais sans personne", () => {
    expect(outilsSon({ son: true }, {}).map((t) => t.name)).toEqual([]);
    expect(outilsSon({ son: true }, REGLE).map((t) => t.name)).toEqual([REGLER_SON]);
    expect(outilsSon({ son: true, fromDevice: true }, REGLE).map((t) => t.name)).toEqual([REGLER_SON]);
    expect(outilsSon({ son: true, unattended: true }, REGLE)).toEqual([]);
    expect(toolRefusal(REGLER_SON, { son: true, unattended: true })).toBeTruthy();
    expect(toolRefusal(REGLER_SON, { son: true, fromDevice: true })).toBeUndefined();
    expect(isDeviceTool(REGLER_SON)).toBe(true);
  });

  it("un rôle qui parle sans le droit `son` (talk seul) : outil absent et refusé", () => {
    expect(outilsSon({}, REGLE)).toEqual([]);
    expect(outilsSon({ fromDevice: true, son: false }, REGLE)).toEqual([]);
    expect(toolRefusal(REGLER_SON, {})).toMatch(/son/);
    expect(toolRefusal(REGLER_SON, { fromDevice: true })).toBeTruthy();
  });

  it("le droit vient de l'appairage du tour : appareil (rôle effectif), fil (rôle ou propriétaire)", () => {
    const base = { owner: "camille", deviceId: "a".repeat(24), text: "baisse le son", prompts: {} };
    expect(deviceAskRequest({ ...base, son: true }).son).toBe(true);
    expect(deviceAskRequest({ ...base, son: false }).son).toBeUndefined();
    expect(deviceAskRequest(base).son).toBeUndefined();
  });
});

describe("regler_son : ce qu'il fait", () => {
  it("sans argument : lit l'état et le dit", async () => {
    const f = faux();
    const r = await executerReglerSon({}, f.client);
    expect(f.appels).toEqual(["etat"]);
    expect(r).toEqual({ success: true, message: "Télé à 25 %. Ma voix à 70 %." });
  });

  it("trois volumes indépendants : la télé par défaut, la voix d'Igor ; jamais le général ; un écart borné ; le muet", async () => {
    let f = faux();
    expect(await executerReglerSon({ volume: 60 }, f.client)).toMatchObject({ success: true, message: "Télé : de 25 % à 60 %." });
    expect(f.appels).toEqual(["etat", "volume tele 60"]);
    f = faux(etat(40, false, 90));
    await executerReglerSon({ ecart: 20 }, f.client);
    expect(f.appels).toEqual(["etat", "volume tele 100"]);
    f = faux();
    expect(await executerReglerSon({ cible: "tele", ecart: -30 }, f.client)).toMatchObject({ message: "Télé : de 25 % à 0 %." });
    expect(f.appels).toEqual(["etat", "volume tele 0"]);
    f = faux();
    expect(await executerReglerSon({ cible: "igor", ecart: -20 }, f.client)).toMatchObject({ message: "Ma voix : de 70 % à 50 %." });
    expect(f.appels).toEqual(["etat", "volume igor 50"]);
    f = faux();
    expect(await executerReglerSon({ muet: true }, f.client)).toMatchObject({ message: "Son coupé. Télé à 25 %. Ma voix à 70 %." });
    expect(f.appels).toEqual(["muet true"]);
    f = faux();
    await executerReglerSon({ volume: 30, muet: false }, f.client);
    expect(f.appels).toEqual(["etat", "volume tele 30", "muet false"]);
  });

  it("refuse les arguments faux sans rien toucher", async () => {
    for (const faux_ of [{ volume: 101 }, { volume: -1 }, { ecart: 51 }, { volume: 10, ecart: 5 }, { cible: "salon" }, { cible: "general" }, { muet: "oui" }, { volume: "fort" }, { autre: 1 }]) {
      const f = faux();
      const r = await executerReglerSon(faux_ as Record<string, unknown>, f.client);
      expect("error" in r, JSON.stringify(faux_)).toBe(true);
      expect(f.appels).toEqual([]);
    }
  });

  it("la télé absente, le son non réglé, la machine du son injoignable : une erreur claire", async () => {
    const f = faux(etat(40, false, null));
    expect(await executerReglerSon({ cible: "tele", ecart: 10 }, f.client)).toMatchObject({ error: expect.stringMatching(/TV/) });
    expect(await executerReglerSon({}, undefined)).toMatchObject({ error: expect.stringMatching(/not set up/) });
    expect(await executerReglerSon({ volume: 10 }, faux(etat(), true).client)).toMatchObject({ error: expect.stringMatching(/unreachable/) });
  });

  it("la voix d'Igor indisponible (machine du son pas à jour) : une erreur claire", async () => {
    const f = faux({ ...etat(), igor: undefined });
    expect(await executerReglerSon({ cible: "igor", volume: 50 }, f.client)).toMatchObject({ error: expect.stringMatching(/update/) });
    expect(f.appels).toEqual(["etat"]);
  });

  it("la phrase : casque, télé absente, rien à dire", () => {
    expect(phraseSon({ ...etat(35, false, null, null), general: { volume: 35, muet: false, sortie: "casque" } })).toBe("Son sur le casque.");
    expect(phraseSon({ ...etat(35, true, 20, null), general: { volume: 35, muet: true, sortie: "casque" } })).toBe("Son coupé (casque). Télé à 20 %.");
    expect(phraseSon({ ...etat(35, false, null, null) })).toBe("Le son est réglé.");
  });
});

describe("regler_son par le gestionnaire", () => {
  it("refusé à un tour sans personne ou sans le droit `son` ; sans réglage, il le dit sans appeler personne", async () => {
    const avant = { u: process.env.SON_URL, t: process.env.SON_API_TOKEN };
    delete process.env.SON_URL;
    delete process.env.SON_API_TOKEN;
    try {
      expect(await handleToolCall({} as never, REGLER_SON, { volume: 10 }, { son: true, unattended: true })).toMatchObject({ error: expect.stringMatching(/nobody to confirm/) });
      expect(await handleToolCall({} as never, REGLER_SON, { volume: 10 }, {})).toMatchObject({ error: expect.stringMatching(/right to set the house's sound/) });
      expect(await handleToolCall({} as never, REGLER_SON, { volume: 10 }, { son: true })).toMatchObject({ error: expect.stringMatching(/not set up/) });
    } finally {
      if (avant.u !== undefined) process.env.SON_URL = avant.u;
      if (avant.t !== undefined) process.env.SON_API_TOKEN = avant.t;
    }
  });
});
