import { describe, expect, it } from "vitest";
import { DetecteurEntreeMusique, ENTREE_FRAIS_MS, ENTREE_REESSAI_MS } from "./entree-auto.js";
import { MusicAssistant } from "./ma.js";
import { haSimule } from "./ma-test-kit.js";

/** Un faux Home Assistant au websocket : `config_entries/get` filtré par domaine. */
function fauxHa(entrees: unknown, o: { panne?: boolean } = {}) {
  const demandes: Array<Record<string, unknown>> = [];
  const demander = async (c: Record<string, unknown>) => {
    demandes.push(c);
    if (o.panne) throw new Error("Home Assistant ne répond pas");
    return entrees;
  };
  return { demandes, demander };
}
const MA = (entry_id: string, state = "loaded", domain = "music_assistant") => ({ entry_id, domain, state, title: "Music Assistant" });

describe("l'entrée de Music Assistant trouvée dans Home Assistant", () => {
  it("demande les entrées du domaine music_assistant et garde la chargée", async () => {
    const ha = fauxHa([MA("01AAAAAAAAAAAAAAAAAAAAAAAA", "setup_error"), MA("01BBBBBBBBBBBBBBBBBBBBBBBB")]);
    const d = new DetecteurEntreeMusique(ha.demander, () => 0);
    expect(await d.entree()).toBe("01BBBBBBBBBBBBBBBBBBBBBBBB");
    expect(ha.demandes).toEqual([{ type: "config_entries/get", domain: "music_assistant" }]);
    expect(d.etat).toBe("trouvee");
  });

  it("ignore un autre domaine, une forme fausse ou une entrée non chargée", async () => {
    const ha = fauxHa([MA("01CCCCCCCCCCCCCCCCCCCCCCCC", "loaded", "autre"), { entry_id: "a b", domain: "music_assistant", state: "loaded" }, MA("01DDDDDDDDDDDDDDDDDDDDDDDD", "not_loaded"), 42, null]);
    const d = new DetecteurEntreeMusique(ha.demander, () => 0);
    expect(await d.entree()).toBeUndefined();
    expect(d.etat).toBe("absente");
    expect(await new DetecteurEntreeMusique(fauxHa({ pas: "une liste" }).demander, () => 0).entree()).toBeUndefined();
  });

  it("garde la réponse 10 min ; un échec est réessayé après 1 min, sans jamais lever", async () => {
    let t = 0;
    const ha = fauxHa([MA("01EEEEEEEEEEEEEEEEEEEEEEEE")]);
    const d = new DetecteurEntreeMusique(ha.demander, () => t);
    await d.entree();
    t = ENTREE_FRAIS_MS - 1;
    await d.entree();
    expect(ha.demandes).toHaveLength(1);
    t = ENTREE_FRAIS_MS;
    await d.entree();
    expect(ha.demandes).toHaveLength(2);

    let u = 0;
    const panne = fauxHa([], { panne: true });
    const p = new DetecteurEntreeMusique(panne.demander, () => u);
    expect(await p.entree()).toBeUndefined();
    expect(p.etat).toBe("erreur");
    u = ENTREE_REESSAI_MS - 1;
    await p.entree();
    expect(panne.demandes).toHaveLength(1);
    u = ENTREE_REESSAI_MS;
    await p.entree();
    expect(panne.demandes).toHaveLength(2);
  });

  it("une panne après une réussite garde la dernière entrée connue", async () => {
    let t = 0, panne = false;
    const d = new DetecteurEntreeMusique(async () => { if (panne) throw new Error("x"); return [MA("01FFFFFFFFFFFFFFFFFFFFFFFF")]; }, () => t);
    expect(await d.entree()).toBe("01FFFFFFFFFFFFFFFFFFFFFFFF");
    panne = true; t = ENTREE_FRAIS_MS;
    expect(await d.entree()).toBe("01FFFFFFFFFFFFFFFFFFFFFFFF");
  });

  it("deux demandes en même temps ne font qu'une lecture", async () => {
    const ha = fauxHa([MA("01GGGGGGGGGGGGGGGGGGGGGGGG")]);
    const d = new DetecteurEntreeMusique(ha.demander, () => 0);
    await Promise.all([d.entree(), d.entree(), d.entree()]);
    expect(ha.demandes).toHaveLength(1);
  });
});

describe("Music Assistant sans réglage `musique_entree`", () => {
  it("cherche avec l'entrée trouvée dans Home Assistant", async () => {
    const ha = haSimule();
    const d = new DetecteurEntreeMusique(fauxHa([MA("01HHHHHHHHHHHHHHHHHHHHHHHH")]).demander, () => 0);
    await new MusicAssistant(ha, {} as NodeJS.ProcessEnv, () => d.entree()).chercher("jazz");
    expect(ha.appels[0].data).toMatchObject({ config_entry_id: "01HHHHHHHHHHHHHHHHHHHHHHHH" });
  });

  it("le réglage garde la priorité : Home Assistant n'est pas interrogé", async () => {
    const ha = haSimule();
    const faux = fauxHa([MA("01HHHHHHHHHHHHHHHHHHHHHHHH")]);
    const d = new DetecteurEntreeMusique(faux.demander, () => 0);
    await new MusicAssistant(ha, { MUSIQUE_ENTREE: "01REGLEE00" } as NodeJS.ProcessEnv, () => d.entree()).bibliotheque("playlist");
    expect(ha.appels[0].data).toMatchObject({ config_entry_id: "01REGLEE00" });
    expect(faux.demandes).toEqual([]);
  });

  it("rien trouvé : non_reglee, avec un message qui dit quoi faire, sans appel de service", async () => {
    const ha = haSimule();
    const d = new DetecteurEntreeMusique(fauxHa([]).demander, () => 0);
    const e = await new MusicAssistant(ha, {} as NodeJS.ProcessEnv, () => d.entree()).chercher("jazz").catch((x) => x);
    expect(e).toMatchObject({ code: "non_reglee" });
    expect(e.message).toMatch(/Music Assistant/);
    expect(e.message).toMatch(/Réglages d'Igor/);
    expect(ha.appels).toEqual([]);
  });

  it("un détecteur qui lève ne casse rien : non_reglee", async () => {
    const ha = haSimule();
    await expect(new MusicAssistant(ha, {} as NodeJS.ProcessEnv, async () => { throw new Error("x"); }).chercher("jazz")).rejects.toMatchObject({ code: "non_reglee" });
  });
});
