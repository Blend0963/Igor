import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { extrasVoix, commandeMurDite } from "./pieces-voix.js";
import { brancherCoteMur, brancherCoteProprietaire, type CoteMur } from "./commande-distante.js";

describe("la voix de la maison : « … sur le mur » au niveau 1 (L7)", () => {
  let publies: unknown[];
  let ecrans: string[];
  let ancien: string | undefined;
  beforeEach(() => {
    publies = [];
    ecrans = [];
    ancien = process.env.MUR_PRESENCE;
    process.env.MUR_PRESENCE = "person.proprio";
    const cote: CoteMur = {
      cle: () => "on", lire: (id) => (id === "person.proprio" ? { state: "home" } : undefined),
      publier: async (p) => { publies.push(p); return { ok: true, resume: "" }; },
      vider: () => true, ecran: (v) => { ecrans.push(v); return true; }, admettre: () => undefined, rendre: () => {},
    };
    brancherCoteMur(cote);
    brancherCoteProprietaire({ proprietaire: () => "proprio" });
  });
  afterEach(() => {
    if (ancien === undefined) delete process.env.MUR_PRESENCE; else process.env.MUR_PRESENCE = ancien;
    brancherCoteMur(undefined);
    brancherCoteProprietaire(undefined);
  });

  it("le propriétaire : la commande est faite et sa phrase est dite, sans modèle", async () => {
    expect(await commandeMurDite("Igor, ouvre la calculatrice sur le mur", "proprio")).toBe("Voici la calculatrice sur le mur.");
    expect(await commandeMurDite("éteins l'écran du mur", "proprio")).toBe("J'éteins l'écran du mur.");
    expect(publies).toEqual([{ type: "calculatrice", ref: {} }]);
    expect(ecrans).toEqual(["veille"]);
  });

  it("le refus est dit aussi (le propriétaire absent)", async () => {
    process.env.MUR_PRESENCE = "person.inconnu";
    expect(await commandeMurDite("vide le mur", "proprio")).toContain("Je ne sais pas si vous êtes à la maison");
  });

  it("un autre que le propriétaire, une phrase non reconnue ou niée : rien (le modèle comme avant)", async () => {
    expect(await commandeMurDite("ouvre la calculatrice sur le mur", "invite")).toBeUndefined();
    expect(await commandeMurDite("ouvre la calculatrice sur le mur", undefined)).toBeUndefined();
    expect(await commandeMurDite("n'ouvre pas la calculatrice sur le mur", "proprio")).toBeUndefined();
    expect(await commandeMurDite("quelle heure est-il", "proprio")).toBeUndefined();
    expect(publies).toEqual([]);
  });

  it("passe avant les passages, avec ou sans modèle local ; sinon les passages comme avant", async () => {
    const vus: string[] = [];
    const mur = () => ({ piecesVoix: async () => undefined, passagesVoix: async (q: string) => { vus.push(q); return "ligne J"; } });
    for (const config of [{}, { localLlmUrl: "http://local" }]) {
      const e = extrasVoix(config, mur as never);
      expect(await e.passagesVoix("rallume le mur", "proprio")).toBe("Je rallume l'écran du mur.");
      expect(await e.passagesVoix("mets-moi la ligne J", "proprio")).toBe("ligne J");
    }
    expect(vus).toEqual(["mets-moi la ligne J", "mets-moi la ligne J"]);
  });
});
