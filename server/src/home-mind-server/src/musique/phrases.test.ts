import { describe, expect, it } from "vitest";
import { PhrasesMusique } from "./phrases.js";

// Un Music Assistant et un lecteur qui notent ce qu'on leur demande.
function banc() {
  const faits: string[] = [];
  const ma = {
    chercher: async () => ({ artistes: [{ nom: "Miles Davis", type: "artist", uri: "a://1" }], albums: [], titres: [], playlists: [], radios: [] }),
    jouer: async (_l: string, o: { media: string }) => { faits.push(`jouer ${o.media}`); },
  };
  const lecteur = {
    parDefaut: async () => "media_player.salon",
    commande: async (_l: string, c: string) => { faits.push(c); },
    lire: async () => ({ etat: { etat: "lecture", titre: "So What", artiste: "Miles Davis" } }),
    quiJoue: async () => ["media_player.salon"],
    bonneNuit: async () => { faits.push("bonne nuit"); },
  };
  return { faits, phrases: new PhrasesMusique(ma as never, lecteur as never) };
}

describe("le niveau 1 de la musique suit le droit `son` du rôle (I-3)", () => {
  it("sans `son` : aucune commande à Music Assistant, la phrase passe à Igor", async () => {
    const { faits, phrases } = banc();
    for (const q of ["pause", "suivant", "mets Miles Davis", "bonne nuit", "reprends la musique"]) expect([q, await phrases.reconnaitre(q, "mur", { son: false })]).toEqual([q, undefined]);
    expect(faits).toEqual([]);
    // Lire ce qui joue ne commande rien.
    expect((await phrases.reconnaitre("c'est quoi ce morceau", "mur", { son: false }))?.phrase).toMatch(/So What/);
  });

  it("avec `son` : la commande part", async () => {
    const { faits, phrases } = banc();
    expect((await phrases.reconnaitre("pause", "mur", { son: true }))?.phrase).toBe("Pause.");
    expect(faits).toEqual(["pause"]);
  });
});
