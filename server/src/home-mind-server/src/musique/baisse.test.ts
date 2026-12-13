import { describe, expect, it } from "vitest";
import { MusicAssistant } from "./ma.js";
import { Lecteur } from "./lecteur.js";
import { BaisseMusique, dureeDite, FILET_MS } from "./baisse.js";
import { haSimule, salon } from "./ma-test-kit.js";
import { memeMorceau, resoudreMusique, resoudreMorceau, setMusiqueAcces } from "./pieces.js";
import { actionPermise } from "../pieces/agir.js";
import { RelaisImages } from "../site/lecture/images.js";
import { ReconnuesStore } from "./reconnues.js";

const env = { MUSIQUE_LECTEUR: "media_player.salon", MUSIQUE_ENTREE: "01ABCDEFGH" } as NodeJS.ProcessEnv;

function minuteries() {
  const l: Array<{ f: () => void; ms: number; annule: boolean }> = [];
  return { l, m: (f: () => void, ms: number) => { const x = { f, ms, annule: false }; l.push(x); return { annuler: () => { x.annule = true; } }; } };
}

describe("la musique baisse pendant la voix", () => {
  it("baisse à 30 %, puis remet après la phrase", async () => {
    const ha = haSimule({ etats: [salon()] });
    const ma = new MusicAssistant(ha, env);
    const t = minuteries();
    const b = new BaisseMusique(ma, new Lecteur(ma), t.m);
    await b.debut();
    expect(ha.appels.at(-1)?.data).toEqual({ volume_level: 0.12 });
    b.fin("Il fait beau.");
    const retour = t.l.find((x) => x.ms === dureeDite("Il fait beau.") && !x.annule)!;
    retour.f();
    await new Promise((r) => setTimeout(r, 0));
    await b.remettre();
    expect(ha.appels.at(-1)?.data).toEqual({ volume_level: 0.4 });
    expect(t.l.some((x) => x.ms === FILET_MS)).toBe(true);
  });

  it("ne remet pas un volume changé par quelqu'un pendant la baisse", async () => {
    const ha = haSimule({ etats: [salon()] });
    const ma = new MusicAssistant(ha, env);
    const b = new BaisseMusique(ma, new Lecteur(ma), minuteries().m);
    await b.debut();
    ha.etats[0].attributes = { ...ha.etats[0].attributes, volume_level: 0.7 };
    const n = ha.appels.length;
    await b.remettre();
    expect(ha.appels.length).toBe(n);
  });

  it("une panne de Home Assistant ne gêne rien", async () => {
    const ha = haSimule({ etats: [salon()], panne: ["media_player.volume_set"] });
    const ma = new MusicAssistant(ha, env);
    const b = new BaisseMusique(ma, new Lecteur(ma), minuteries().m);
    await expect(b.debut()).resolves.toBeUndefined();
    await expect(b.remettre()).resolves.toBeUndefined();
  });
});

describe("les pièces de la musique", () => {
  const ctx = (jeton?: boolean) => ({ ecran: "fil" as const, lisible: () => true, etats: async () => [], personne: "camille", now: Date.now, ...(jeton ? { jeton: () => "j".repeat(22) } : {}) });

  it("musique : ce qui joue, les boutons ⚡ seulement avec jetons", async () => {
    const ha = haSimule({ etats: [salon()] });
    const ma = new MusicAssistant(ha, env);
    setMusiqueAcces({ ma, lecteur: new Lecteur(ma), images: new RelaisImages(), proprietaire: () => "camille" });
    const r = await resoudreMusique({}, ctx());
    expect(r.ok && r.resume).toContain("So What");
    // Les champs à plat que lit l'application Android.
    expect(r.ok && r.donnees).toMatchObject({ lecteur: "media_player.salon", titre: "So What", etat: "lecture" });
    expect(r.ok && Object.keys(r.donnees ?? {})).toEqual(expect.arrayContaining(["artiste", "album", "detail"]));
    expect(r.ok && r.boutons).toBeUndefined();
    const avec = await resoudreMusique({}, ctx(true));
    expect(avec.ok && avec.boutons?.map((b) => b.libelle)).toEqual(["Pause", "Suivant"]);
  });

  it("morceau : une reconnue de la personne seulement", async () => {
    const ha = haSimule();
    const ma = new MusicAssistant(ha, env);
    const reconnues = new ReconnuesStore();
    const r = reconnues.ranger("camille", { titre: "Hey", artiste: "Pixies", album: null, dureeS: null, deezer: "77" }, "telephone");
    setMusiqueAcces({ ma, lecteur: new Lecteur(ma), images: new RelaisImages(), reconnues, proprietaire: () => "camille" });
    const m = await resoudreMorceau({ reconnue: r.id }, ctx(true));
    expect(m.ok && m.donnees).toMatchObject({ titre: "Hey", media: "deezer://track/77", source: "Deezer" });
    expect(m.ok && m.boutons?.map((b) => b.libelle)).toEqual(["Jouer à la maison", "Ajouter à mes favoris", "Mettre dans la file"]);
    expect((await resoudreMorceau({ reconnue: r.id }, { ...ctx(), personne: "lea" })).ok).toBe(false);
  });
});

describe("« Ajouter à mes favoris » d'un morceau", () => {
  it("seulement le morceau qui joue (numéro Deezer, ou « artiste - titre » sans casse ni accents)", () => {
    expect(memeMorceau("deezer://track/77", { etat: "lecture", deezer: "77" })).toBe(true);
    expect(memeMorceau("deezer://track/77", { etat: "lecture", deezer: "78" })).toBe(false);
    expect(memeMorceau("Pixies - Hey", { etat: "pause", titre: "HEY", artiste: "Pixiés" })).toBe(true);
    expect(memeMorceau("Pixies - Hey", { etat: "arret", titre: "Hey", artiste: "Pixies" })).toBe(false);
  });

  it("l'action demande le droit du son", () => {
    expect(actionPermise("musique_favori", { media: "deezer://track/77" }, { peutAppeler: () => true, son: true })).toBe(true);
    expect(actionPermise("musique_favori", { media: "deezer://track/77" }, { peutAppeler: () => true, son: false })).toBe(false);
  });
});
