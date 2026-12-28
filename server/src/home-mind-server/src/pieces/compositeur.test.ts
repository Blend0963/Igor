import { describe, it, expect, vi } from "vitest";
import { ditAction, Compositeur } from "./compositeur.js";
import { blocsDuTexte, phraseDuTexte } from "./blocs.js";
import { lieuxMeteo, meteoDuLieu, serviceDuToucher } from "./resolveurs-base.js";
import { resoudre, PAS_ENCORE, type ContexteResolution, type EtatHa } from "./resolveurs.js";
import { TYPES_PIECES, type TypePiece } from "./schema.js";
import { JetonsAction } from "./actions.js";
import type { Meteo } from "../site/meteo/contrat.js";

const ETATS: EtatHa[] = [
  { entity_id: "zone.home", state: "0", attributes: { latitude: 48.8566, longitude: 2.3522, friendly_name: "Maison" } },
  { entity_id: "zone.travail", state: "0", attributes: { latitude: 48.9, longitude: 2.4, friendly_name: "Travail" } },
  { entity_id: "weather.voiture", state: "rainy", attributes: {} },
  { entity_id: "light.salon", state: "on", attributes: { friendly_name: "Salon" } },
  { entity_id: "light.cave", state: "off", attributes: { friendly_name: "Cave" } },
  { entity_id: "lock.porte", state: "locked", attributes: { friendly_name: "Porte" } },
];

const METEO = { lieu: "Maison", t: 1, departement: null, maintenant: { temp: 12.4 }, pluie15: [], heures: [], jours: [{ min: 3, max: 9 }, { min: 4, max: 11 }], air: null, pollens: null, vigilance: null, sources: [] } as unknown as Meteo;

function ctx(over: Partial<ContexteResolution> = {}): ContexteResolution {
  const jetons = new JetonsAction();
  return {
    ecran: "mur",
    lisible: () => true,
    etats: async () => ETATS,
    meteo: () => ({ pret: true, deLaMaison: async () => ({ meteo: METEO }), pour: async () => METEO }),
    jeton: (d) => jetons.creer({ acteur: { porte: "mur", personne: "maison", role: "mur", appareil: "d" }, ...d }),
    now: () => 1_000,
    ...over,
  };
}

const tous = TYPES_PIECES as unknown as TypePiece[];

describe("surPiece : les pièces au fil du tour", () => {
  it("chaque pièce gardée est annoncée, un refus ne l'est pas, une exception est avalée", async () => {
    const vues: string[] = [];
    const c = new Compositeur({ ecran: "mur", types: tous, contexte: ctx(), surPiece: (p) => { vues.push(p.id); } });
    await c.montrer({ type: "meteo", ref: { lieu: "maison" } });
    await c.montrer({ type: "meteo", ref: { lieu: "maison" } });
    expect(vues).toHaveLength(2);
    const refus = await c.montrer({ type: "inconnu", ref: {} });
    expect("error" in refus).toBe(true);
    expect(vues).toHaveLength(2);
    const qui = new Compositeur({ ecran: "mur", types: tous, contexte: ctx(), surPiece: () => { throw new Error("boum"); } });
    expect("error" in (await qui.montrer({ type: "meteo", ref: { lieu: "maison" } }))).toBe(false);
  });
});

describe("les résolveurs", () => {
  it("météo : la maison par le service d'Igor, jamais une entité weather au hasard", async () => {
    const pour = vi.fn();
    const r = await resoudre("meteo", { lieu: "maison" }, ctx({ meteo: () => ({ pret: true, deLaMaison: async () => ({ meteo: METEO }), pour }) }));
    expect(r.ok && r.donnees.etat).toBe("ok");
    expect(r.ok && r.resume).toContain("12 °C");
    expect(pour).not.toHaveBeenCalled();
    expect(JSON.stringify(r)).not.toContain("weather.voiture");
  });

  it("météo : un vrai état « indisponible » quand le service ne répond pas, sans valeur inventée", async () => {
    const r = await resoudre("meteo", { lieu: "maison" }, ctx({ meteo: () => ({ pret: true, deLaMaison: async () => { throw new Error("x"); }, pour: async () => null }) }));
    expect(r.ok && r.donnees.etat).toBe("indisponible");
    expect(r.ok && r.resume).toMatch(/indisponible/);
  });

  it("météo : une zone par sa position ; les autres lieux en boutons locaux", async () => {
    const pour = vi.fn().mockResolvedValue(METEO);
    const r = await resoudre("meteo", { lieu: "zone.travail" }, ctx({ meteo: () => ({ pret: true, deLaMaison: async () => ({ meteo: METEO }), pour }) }));
    expect(pour).toHaveBeenCalledWith({ lat: 48.9, lon: 2.4 });
    expect(r.ok && r.boutons?.map((b) => b.cible)).toEqual([{ lieu: "maison" }]);
    expect(lieuxMeteo(ETATS)).toEqual([{ id: "maison", nom: "Maison" }, { id: "zone.travail", nom: "Travail" }]);
    expect(await meteoDuLieu(ctx(), "zone.inconnue")).toBeUndefined();
  });

  it("explorer : centré sur la maison, arrondi au centième", async () => {
    const r = await resoudre("explorer", { centre: "maison" }, ctx());
    expect(r.ok && r.donnees.centre).toEqual({ lat: 48.86, lon: 2.35 });
  });

  it("appareils : lisibles seulement, un jeton par appareil qui bascule", async () => {
    const r = await resoudre("appareils", { type: "light" }, ctx({ lisible: (id) => id !== "light.cave" }));
    expect(r.ok && (r.donnees.appareils as Array<{ entite: string; jeton?: string }>).map((a) => a.entite)).toEqual(["light.salon"]);
    expect(r.ok && (r.donnees.appareils as Array<{ jeton?: string }>)[0].jeton).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(serviceDuToucher("light.a", "on")).toBe("light.toggle");
    expect(serviceDuToucher("lock.p", "locked")).toBe("lock.unlock");
  });

  it("les types sans résolveur rendent « pas encore disponible »", async () => {
    for (const t of ["musique", "agenda", "courses", "page", "passages"] as TypePiece[]) {
      expect(await resoudre(t, {}, ctx())).toEqual({ ok: false, erreur: PAS_ENCORE });
    }
  });

  it("un résolveur qui lève devient une erreur, jamais une exception", async () => {
    const r = await resoudre("appareils", {}, ctx({ etats: async () => { throw new Error("ha"); } }));
    expect(r.ok).toBe(false);
  });
});

describe("le compositeur d'un tour", () => {
  it("montrer : pose une pièce relue, remplie par le serveur, et rend un résumé court", async () => {
    const c = new Compositeur({ ecran: "mur", types: tous, contexte: ctx() });
    const r = await c.montrer({ type: "meteo", ref: {} });
    expect("ok" in r && r.message).toMatch(/Maison/);
    const comp = await c.finir("Il fait doux.");
    expect(comp!.pieces[0]).toMatchObject({ type: "meteo", sorte: "native", ref: { lieu: "maison" } });
    expect(comp!.phrase).toBe("Il fait doux.");
  });

  it("refuse un type que l'écran n'annonce pas, et un ref faux", async () => {
    const c = new Compositeur({ ecran: "fil", types: ["meteo"], contexte: ctx() });
    expect("error" in (await c.montrer({ type: "appareils", ref: {} }))).toBe(true);
    expect("error" in (await c.montrer({ type: "meteo", ref: { lieu: "weather.voiture" } }))).toBe(true);
    expect("error" in (await c.montrer({ type: "texte", ref: { corps: "x" } }))).toBe(true);
  });

  it("montrer « carte » ouvre une vignette ; remplace garde l'id", async () => {
    const c = new Compositeur({ ecran: "mur", types: tous, contexte: ctx({ cartes: [{ id: "c1", label: "Lumières", config: { type: "x" } }] }) });
    const r = await c.montrer({ type: "carte", ref: { id: "c1" } });
    const id = "ok" in r ? r.message.match(/piece (p\w{10})/)![1] : "";
    await c.montrer({ type: "meteo", ref: {}, remplace: id });
    expect(c.pieces).toHaveLength(1);
    expect(c.pieces[0]).toMatchObject({ id, type: "meteo" });
  });

  it("3 pièces au mur au plus", async () => {
    const c = new Compositeur({ ecran: "mur", types: tous, contexte: ctx() });
    for (let i = 0; i < 3; i++) await c.montrer({ type: "explorer", ref: {} });
    expect("error" in (await c.montrer({ type: "explorer", ref: {} }))).toBe(true);
  });

  it("demander_choix : la pièce question, vivante une minute", async () => {
    const c = new Compositeur({ ecran: "mur", types: tous, contexte: ctx() });
    await c.demanderChoix({ question: "Laquelle ?", choix: ["Salon", "Cave"] });
    const comp = await c.finir("Laquelle ?");
    expect(comp!.question).toBe(comp!.pieces[0].id);
    expect(comp!.pieces[0].vit_jusqua).toBe(61_000);
  });

  it("proposer : ✦ une demande, ⚡ seulement un outil permis avec un jeton ; jamais « annuler »", async () => {
    const c = new Compositeur({ ecran: "mur", types: tous, contexte: ctx(), refusAction: (_o, a) => (a.domain === "lock" ? "non" : undefined) });
    const r = await c.proposer({ boutons: [
      { libelle: "Et demain ?", demande: "Et demain ?" },
      { libelle: "Éteindre", outil: "call_service", arguments: { domain: "light", service: "turn_off", entity_id: ["light.salon"] } },
      { libelle: "Ouvrir", outil: "call_service", arguments: { domain: "lock", service: "unlock", entity_id: ["lock.porte"] } },
      { libelle: "Annuler", outil: "annuler", arguments: { etats: [] } },
      { libelle: "Shell", outil: "run_on_sandbox", arguments: {} },
    ] });
    expect("ok" in r && r.message).toMatch(/refused/);
    expect(c.suite.map((b) => [b.genre, b.libelle])).toEqual([["demande", "Et demain ?"], ["action", "Éteindre"]]);
    expect(c.suite[1].jeton).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(c.suite[1].texte).toBe("light.turn_off : light.salon");      // ce qu'il fera, écrit par le serveur
  });

  it("ditAction : l'outil et ses arguments, sur une ligne bornée", () => {
    expect(ditAction("call_service", { domain: "light", service: "turn_on", entity_id: ["light.a", "light.b"], data: { brightness_pct: 40 } }))
      .toBe('light.turn_on : light.a, light.b (data {"brightness_pct":40})');
    expect(ditAction("regler_son", { volume: 20 })).toBe("regler_son (volume 20)");
    expect(ditAction("call_service", { domain: "x\n", service: "y".repeat(500) })).toHaveLength(200);
  });

  it("proposer : sans droit (pas de jeton), aucun ⚡", async () => {
    const c = new Compositeur({ ecran: "mur", types: tous, contexte: ctx({ jeton: () => undefined }) });
    const r = await c.proposer({ boutons: [{ libelle: "Éteindre", outil: "call_service", arguments: { domain: "light", service: "turn_off", entity_id: ["light.salon"] } }] });
    expect("error" in r).toBe(true);
  });

  it("finir : copie les blocs chart et sondage en pièces, et ajoute les commandes du tour", async () => {
    const c = new Compositeur({ ecran: "fil", types: tous, contexte: ctx() });
    c.noterCommande({ entite: "light.salon", service: "light.turn_off", avant: "on", apres: "off", ok: true });
    const texte = "Voici.\n```chart\n{\"type\":\"bar\",\"labels\":[\"a\",\"b\"],\"series\":[{\"name\":\"x\",\"data\":[1,2]}]}\n```\n```sondage\n{\"question\":\"Lequel ?\",\"choix\":[\"un\",\"deux\"]}\n```";
    const comp = await c.finir(texte);
    expect(comp!.pieces.map((p) => p.type)).toEqual(["graphique-valeurs", "question", "commandes"]);
    const cmd = comp!.pieces[2];
    expect(cmd.boutons?.[0]).toMatchObject({ libelle: "Annuler", genre: "action" });
    expect(comp!.phrase).toBe("Voici.");
  });

  it("I-a : pas d'« Annuler » quand la remise serait une action lourde (une VM allumée, à éteindre)", async () => {
    const c = new Compositeur({ ecran: "fil", types: tous, contexte: ctx() });
    c.noterCommande({ entite: "switch.vm_igor", service: "switch.turn_on", avant: "off", apres: "on", ok: true });
    const comp = await c.finir("Fait.");
    const cmd = comp!.pieces.find((p) => p.type === "commandes")!;
    expect(cmd.boutons ?? []).toEqual([]);
    // Une lampe à côté : l'Annuler ne remet que la lampe.
    const c2 = new Compositeur({ ecran: "fil", types: tous, contexte: ctx() });
    c2.noterCommande({ entite: "switch.vm_igor", service: "switch.turn_on", avant: "off", apres: "on", ok: true });
    c2.noterCommande({ entite: "light.salon", service: "light.turn_off", avant: "on", apres: "off", ok: true });
    const cmd2 = (await c2.finir("Fait."))!.pieces.find((p) => p.type === "commandes")!;
    expect(cmd2.boutons?.[0]).toMatchObject({ libelle: "Annuler" });
  });

  it("finir : rien à montrer, pas de composition", async () => {
    const c = new Compositeur({ ecran: "fil", types: tous, contexte: ctx() });
    expect(await c.finir("Bonjour.")).toBeUndefined();
  });
});

describe("les blocs du texte", () => {
  it("garde le texte d'un sondage de plus de 6 choix, sans pièce", () => {
    const s = `\`\`\`sondage\n${JSON.stringify({ question: "Q ?", choix: ["1", "2", "3", "4", "5", "6", "7"] })}\n\`\`\``;
    expect(blocsDuTexte(s)).toEqual([]);
  });
  it("ignore un bloc illisible", () => {
    expect(blocsDuTexte("```chart\n{pas du json\n```")).toEqual([]);
  });
  it("la phrase : sans code ni mise en forme, 300 caractères au plus", () => {
    expect(phraseDuTexte("**Bonjour** [ici](https://x.fr)\n```js\ncode\n```")).toBe("Bonjour ici");
    expect(phraseDuTexte("a ".repeat(400)).length).toBeLessThanOrEqual(300);
  });
});
