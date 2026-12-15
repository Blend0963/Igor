/**
 * L'appel entrant dans la maison : pause, annonce, réponse à la voix sans modèle, verrou pendant l'appel, son remis
 * à la fin ; seulement le téléphone du propriétaire d'Igor, seulement clé posée. Tout est inventé.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppelMaison, FENETRE_MS, phraseAppel, plier, reponseDite, SONNE_MAX_MS } from "./appel.js";
import { annonceAppel, pauseMaison } from "./maison.js";
import { direAnnonce, verrouAnnonces } from "../annonces-maison.js";

const TEL = "a".repeat(24);
const PROPRIO = { id: TEL, owner: "proprietaire" };

function make() {
  let t = 1_000_000;
  let cle = true;
  const evenements: string[] = [];
  const demandes: { nom: string; args: Record<string, unknown> }[] = [];
  const journal: string[] = [];
  const verrous: boolean[] = [];
  const m = new AppelMaison({
    proprietaire: () => "proprietaire",
    clePosee: () => cle,
    demander: async (_id, nom, args) => { demandes.push({ nom, args }); return { ok: true }; },
    pauser: async () => { evenements.push("pause"); return async () => { evenements.push("reprise"); }; },
    annoncer: async (texte) => { evenements.push("annonce:" + texte); },
    verrou: (p) => verrous.push(p),
    now: () => t,
    log: (l) => journal.push(l),
  });
  return { m, evenements, demandes, journal, verrous, avancer: (ms: number) => { t += ms; }, cle: (v: boolean) => { cle = v; } };
}
const attendre = () => new Promise((r) => setTimeout(r, 0));

describe("les phrases", () => {
  it("la liste fermée, sans casse, accents ni ponctuation", () => {
    expect(["Oui.", "oui, décroche !", "Décroche", "Vas-y", "Igor, oui"].map(reponseDite)).toEqual(["oui", "oui", "oui", "oui", "oui"]);
    expect(["Non", "refuse", "Raccroche."].map(reponseDite)).toEqual(["non", "non", "non"]);
    expect(["Laisse sonner", "laisse"].map(reponseDite)).toEqual(["laisse", "laisse"]);
    expect(["oui mais non", "allume le salon", "décroche le téléphone", ""].map(reponseDite)).toEqual([undefined, undefined, undefined, undefined]);
    expect(plier("  Igor, Vas-y !  ")).toBe("vas y");
  });

  it("l'annonce : le nom, jamais le numéro", () => {
    expect(phraseAppel("Paul")).toBe("Appel de Paul. Je décroche ?");
    expect(phraseAppel("Anne")).toBe("Appel d'Anne. Je décroche ?");
    expect(phraseAppel(undefined)).toBe("Appel d'un numéro inconnu. Je décroche ?");
    expect(phraseAppel("06 00 00 00 00")).toBe("Appel d'un numéro inconnu. Je décroche ?");
    expect(phraseAppel("+33 6 00 00 00 00")).not.toContain("33");
  });
});

describe("l'appel entrant", () => {
  it("sonne : pause puis annonce ; « oui » décroche en haut-parleur, sans modèle ; fini : le son revient", async () => {
    const k = make();
    k.m.recevoir(PROPRIO, { etat: "sonne", nom: "Paul", numero: "0600000000", depuis: 0 });
    await attendre();
    expect(k.evenements).toEqual(["pause", "annonce:Appel de Paul. Je décroche ?"]);
    expect(k.m.pourMur(TEL)).toEqual({ attend: true, muet: false });
    expect(k.m.entendre("allume le salon")).toBeUndefined();
    expect(k.m.entendre("Oui, décroche")).toBe("");
    await attendre();
    expect(k.demandes).toEqual([{ nom: "appel_repondre", args: { hautParleur: true } }]);
    // La fenêtre est fermée : un second « oui » suit son chemin.
    expect(k.m.entendre("oui")).toBeUndefined();
    k.m.recevoir(PROPRIO, { etat: "en_cours", nom: "Paul", depuis: 0 });
    expect(k.verrous).toEqual([true]);
    expect(k.m.muet()).toBe(true);
    expect(k.m.entendre("allume le salon")).toBe("");
    expect(k.m.pourMur(TEL)).toEqual({ attend: false, muet: true });
    k.m.recevoir(PROPRIO, { etat: "aucun", depuis: 0 });
    await attendre();
    expect(k.evenements).toEqual(["pause", "annonce:Appel de Paul. Je décroche ?", "reprise"]);
    expect(k.verrous).toEqual([true, false]);
    expect(k.m.entendre("allume le salon")).toBeUndefined();
    expect(k.journal.join("\n")).not.toMatch(/Paul|0600/);
  });

  it("« non » raccroche ; « laisse sonner » ne fait rien", async () => {
    const k = make();
    k.m.recevoir(PROPRIO, { etat: "sonne", depuis: 0 });
    expect(k.m.entendre("Refuse")).toBe("D'accord.");
    await attendre();
    expect(k.demandes).toEqual([{ nom: "appel_raccrocher", args: {} }]);
    const k2 = make();
    k2.m.recevoir(PROPRIO, { etat: "sonne", depuis: 0 });
    expect(k2.m.entendre("laisse sonner")).toBe("");
    await attendre();
    expect(k2.demandes).toEqual([]);
  });

  it("après 30 s, la réponse à la voix n'est plus attendue", () => {
    const k = make();
    k.m.recevoir(PROPRIO, { etat: "sonne", depuis: 0 });
    k.avancer(FENETRE_MS + 1);
    expect(k.m.entendre("oui")).toBeUndefined();
    expect(k.m.pourMur(TEL).attend).toBe(false);
  });

  it("la sonnerie répétée n'annonce qu'une fois", async () => {
    const k = make();
    k.m.recevoir(PROPRIO, { etat: "sonne", depuis: 0 });
    k.m.recevoir(PROPRIO, { etat: "sonne", depuis: 0 });
    await attendre();
    expect(k.evenements.filter((e) => e.startsWith("annonce"))).toHaveLength(1);
  });

  it("un appel pris sur le téléphone : pause et verrou, sans annonce", async () => {
    const k = make();
    k.m.recevoir(PROPRIO, { etat: "en_cours", depuis: 0 });
    await attendre();
    expect(k.evenements).toEqual(["pause"]);
    expect(k.verrous).toEqual([true]);
  });

  it("clé retirée : rien ; retirée pendant l'appel : le son revient, Igor reparle", async () => {
    const k = make();
    k.cle(false);
    k.m.recevoir(PROPRIO, { etat: "sonne", depuis: 0 });
    await attendre();
    expect(k.evenements).toEqual([]);
    k.cle(true);
    k.m.recevoir(PROPRIO, { etat: "en_cours", depuis: 0 });
    k.cle(false);
    expect(k.m.entendre("allume le salon")).toBeUndefined();
    expect(k.m.muet()).toBe(false);
    k.m.recevoir(PROPRIO, { etat: "en_cours", depuis: 0 });
    await attendre();
    expect(k.evenements).toEqual(["pause", "reprise"]);
    expect(k.verrous).toEqual([true, false]);
  });

  it("le téléphone d'un autre que le propriétaire d'Igor : rien", async () => {
    const k = make();
    k.m.recevoir({ id: "b".repeat(24), owner: "invite" }, { etat: "sonne", depuis: 0 });
    k.m.recevoir({ id: "c".repeat(24) }, { etat: "sonne", depuis: 0 });
    await attendre();
    expect(k.evenements).toEqual([]);
    expect(k.m.entendre("oui")).toBeUndefined();
  });

  describe("sans nouvelles du téléphone", () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });
    it("la sonnerie finit seule : le son revient", async () => {
      const k = make();
      k.m.recevoir(PROPRIO, { etat: "sonne", depuis: 0 });
      await vi.advanceTimersByTimeAsync(SONNE_MAX_MS + 1);
      expect(k.evenements).toContain("reprise");
      expect(k.m.pourMur(TEL)).toEqual({ attend: false, muet: false });
    });
  });
});

describe("dans la maison", () => {
  it("pause : les lecteurs qui jouent et la télé ; reprise : les mêmes, la télé au volume d'avant", async () => {
    const appels: string[] = [];
    let tele = 40;
    const son = { etat: async () => ({ v: 1 as const, general: { volume: 50, muet: false, sortie: "enceintes" as const }, tele: { volume: tele }, bluetooth: { actif: false, appareil: null } }), volume: async (_c: "tele", v: number) => { tele = v; appels.push("tele:" + v); return son.etat(); } };
    const pauser = pauseMaison({
      musique: { pauser: async () => { appels.push("pause"); return ["media_player.salon"]; }, reprendre: async (l) => { appels.push("lecture:" + l.join(",")); } },
      son: () => son,
    });
    const remettre = await pauser();
    expect(tele).toBe(0);
    await remettre();
    expect(appels).toEqual(["pause", "tele:0", "lecture:media_player.salon", "tele:40"]);
  });

  it("une télé remontée pendant l'appel n'est pas écrasée ; une panne ne gêne rien", async () => {
    let tele = 30;
    const son = { etat: async () => ({ v: 1 as const, general: { volume: 50, muet: false, sortie: "enceintes" as const }, tele: { volume: tele }, bluetooth: { actif: false, appareil: null } }), volume: async (_c: "tele", v: number) => { tele = v; return son.etat(); } };
    const remettre = await pauseMaison({ musique: { pauser: async () => { throw new Error("ha"); }, reprendre: async () => {} }, son: () => son })();
    tele = 25;
    await remettre();
    expect(tele).toBe(25);
  });

  it("l'annonce passe par la voix de la maison ; sans lecteur réglé, rien", async () => {
    const appels: unknown[] = [];
    const ha = { call: async (...a: unknown[]) => { appels.push(a); } };
    await annonceAppel({ ha, lecteur: () => "media_player.salon", tts: () => "tts.igor" })("Appel de Paul. Je décroche ?");
    expect(appels).toEqual([["tts", "speak", ["tts.igor"], { media_player_entity_id: "media_player.salon", message: "Appel de Paul. Je décroche ?" }]]);
    await annonceAppel({ ha, lecteur: () => undefined, tts: () => "tts.igor" })("x");
    expect(appels).toHaveLength(1);
  });

  it("pendant l'appel, les annonces de la maison sont retenues puis dites ; celle de l'appel passe", async () => {
    const dites: string[] = [];
    verrouAnnonces(true);
    expect(await direAnnonce("maison", "Rappel", async () => { dites.push("rappel"); })).toBe("retenue");
    expect(await direAnnonce("appel", "Appel", async () => { dites.push("appel"); })).toBe("dite");
    expect(dites).toEqual(["appel"]);
    verrouAnnonces(false);
    await attendre();
    expect(dites).toEqual(["appel", "rappel"]);
  });

  it("pendant l'appel, l'alarme, la fumée et les fuites passent quand même", async () => {
    const dites: string[] = [];
    verrouAnnonces(true);
    for (const sorte of ["alarme", "fumee", "fuite"]) expect(await direAnnonce(sorte, "Urgent", async () => { dites.push(sorte); })).toBe("dite");
    expect(dites).toEqual(["alarme", "fumee", "fuite"]);
    verrouAnnonces(false);
    await attendre();
  });
});
