import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { outilsMur, executerReglerPassagesMur, isReglerPassagesMur, REGLER_PASSAGES_MUR, MUR_AFFICHER, MUR_AFFICHER_DEF, executerMurAfficher, isMurAfficher } from "./mur-outils.js";
import { brancherCoteMur, brancherCoteProprietaire, type CoteMur } from "../site/mur/commande-distante.js";
import { toolRefusal } from "./tool-policy.js";
import { isDeviceTool } from "./device-turn.js";
import type { ChatRequest } from "./interface.js";
import type { DemandePieces } from "../pieces/demande.js";
import { SourcePassages, brancherPiecePassages } from "../site/mur/passages.js";
import { MemoireMur } from "../site/mur/memoire-mur.js";

const demande = (over: Partial<DemandePieces> = {}): DemandePieces => ({
  ecran: "mur",
  types: ["passages"],
  acteur: { porte: "mur", personne: "maison", role: "mur", appareil: "d1" },
  droits: { peutAppeler: () => true, son: false },
  ...over,
});
const req = (over: Partial<ChatRequest> = {}): ChatRequest => ({ message: "x", userId: "u", pieces: demande(), ...over });

describe("l'outil regler_passages_mur", () => {
  it("n'est offert que pour une demande du mur", () => {
    expect(outilsMur(req(), {}).map((d) => d.name)).toEqual([REGLER_PASSAGES_MUR]);
    expect(outilsMur(req({ pieces: demande({ ecran: "telephone" as never }) }), {})).toEqual([]);
    expect(outilsMur(req({ pieces: undefined }), {})).toEqual([]);
    expect(outilsMur(req({ unattended: true }), { unattended: true })).toEqual([]);
  });

  it("est permis à un appareil, refusé à un tour sans personne", () => {
    expect(isDeviceTool(REGLER_PASSAGES_MUR)).toBe(true);
    expect(toolRefusal(REGLER_PASSAGES_MUR, { fromDevice: true })).toBeUndefined();
    expect(toolRefusal(REGLER_PASSAGES_MUR, { unattended: true })).toBeTruthy();
    expect(isReglerPassagesMur(REGLER_PASSAGES_MUR)).toBe(true);
  });

  it("borne les tailles dans sa définition", () => {
    const p = outilsMur(req(), {})[0].parameters.properties as Record<string, { maxLength?: number }>;
    expect([p.ligne.maxLength, p.arret.maxLength, p.sens.maxLength]).toEqual([20, 80, 80]);
  });

  describe("exécution", () => {
    let memoire: MemoireMur;
    beforeEach(() => {
      memoire = new MemoireMur();
      const geo = {
        enabled: true,
        internal: async (_m: string, c: string) => c.startsWith("/geo/places/near")
          ? { status: 200, body: { ok: true, library: "ready", places: [{ name: "Gare", lat: 45.5005, lon: 4.8 }, { name: "Mairie", lat: 45.505, lon: 4.8 }] } }
          : { status: 200, body: { ok: true, departures: decodeURIComponent(c).includes("name=Mairie") ? [{ line: "91", direction: "Bastille", min: 4 }] : [{ line: "J", direction: "Pontoise", min: 6 }] } },
      };
      brancherPiecePassages(new SourcePassages({ geo: geo as never, etats: async () => [{ entity_id: "zone.home", state: "0", attributes: { latitude: 45.5, longitude: 4.8 } }], memoire }));
    });

    it("la ligne J : garde l'arrêt qui la sert et rend la phrase", async () => {
      const r = await executerReglerPassagesMur({ ligne: "J" }, "d1", undefined);
      expect(r).toMatchObject({ success: true });
      expect((r as { message: string }).message).toContain("Gare");
      expect(memoire.passages("d1")).toEqual({ arret: "Gare", ligne: "J" });
    });

    it("la ligne Z : rien n'est gardé, et la réponse le dit", async () => {
      const r = await executerReglerPassagesMur({ ligne: "Z" }, "d1", undefined);
      expect(r).toMatchObject({ success: true, message: "Je ne vois pas de départ de la ligne Z dans les 2 prochaines heures près de la maison." });
      expect(memoire.passages("d1")).toBeUndefined();
    });

    it("refuse sans mur, des entrées trop longues ou d'un mauvais type, des champs inconnus", async () => {
      expect(await executerReglerPassagesMur({ ligne: "J" }, undefined, undefined)).toHaveProperty("error");
      for (const input of [{ ligne: "L".repeat(21) }, { arret: "A".repeat(81) }, { sens: "S".repeat(81) }, { ligne: 5 }, { retirer: "oui" }, { ligne: "J", autre: 1 }]) {
        expect(await executerReglerPassagesMur(input as never, "d1", undefined)).toHaveProperty("error");
      }
      expect(memoire.passages("d1")).toBeUndefined();
    });

    it("montre l'écran passages quand le réglage est gardé", async () => {
      const montres: unknown[] = [];
      const compositeur = { montrer: async (i: unknown) => { montres.push(i); return { ok: true, message: "p1" }; } } as never;
      await executerReglerPassagesMur({ ligne: "J" }, "d1", compositeur);
      expect(montres).toEqual([{ type: "passages", ref: { arret: "habituel" } }]);
      montres.length = 0;
      await executerReglerPassagesMur({ ligne: "Z" }, "d1", compositeur);
      expect(montres).toEqual([]);
    });
  });
});

describe("l'outil mur_afficher (commander le mur d'ailleurs, L7)", () => {
  const coteMur = (publies: unknown[]): CoteMur => ({
    cle: () => "on",
    lire: (id) => (id === "person.proprio" ? { state: "home" } : undefined),
    publier: async (p) => { publies.push(p); return { ok: true, resume: "ok" }; },
    vider: () => true, ecran: () => true, admettre: () => undefined, rendre: () => {},
  });
  let ancien: string | undefined;
  beforeEach(() => {
    ancien = process.env.MUR_PRESENCE;
    process.env.MUR_PRESENCE = "person.proprio";
    brancherCoteMur(coteMur([]));
    brancherCoteProprietaire({ proprietaire: () => "proprio" });
  });
  afterEach(() => {
    if (ancien === undefined) delete process.env.MUR_PRESENCE; else process.env.MUR_PRESENCE = ancien;
    brancherCoteMur(undefined);
    brancherCoteProprietaire(undefined);
  });

  const noms = (r: Partial<ChatRequest>) => outilsMur({ message: "x", userId: "proprio", ...r } as ChatRequest, { fromDevice: !!r.fromDevice, unattended: r.unattended }).map((d) => d.name);

  it("est offert au propriétaire (fil, voix de la maison, son téléphone), jamais ailleurs", () => {
    expect(noms({})).toEqual([MUR_AFFICHER]);
    expect(noms({ deviceId: "tel", fromDevice: { mayCall: () => false, mayRead: () => false }, murDistant: true })).toEqual([MUR_AFFICHER]);
    expect(noms({ userId: "invite" })).toEqual([]);
    expect(noms({ unattended: true })).toEqual([]);
    expect(noms({ deviceId: "autoradio" })).toEqual([]);
    // Le tour du mur lui-même garde son outil des passages, pas celui-ci (il a `montrer`).
    expect(noms({ deviceId: "d1", pieces: demande() })).toEqual([REGLER_PASSAGES_MUR]);
    // La voix de la maison, qui compose déjà pour le mur : les deux.
    expect(noms({ pieces: demande() })).toEqual([REGLER_PASSAGES_MUR, MUR_AFFICHER]);
  });

  it("est un outil d'appareil, jamais pour un tour sans personne ; sa définition est bornée", () => {
    expect(isDeviceTool(MUR_AFFICHER)).toBe(true);
    expect(toolRefusal(MUR_AFFICHER, { fromDevice: true })).toBeUndefined();
    expect(toolRefusal(MUR_AFFICHER, { unattended: true })).toBeTruthy();
    expect(isMurAfficher(MUR_AFFICHER)).toBe(true);
    const p = MUR_AFFICHER_DEF.parameters.properties as Record<string, { enum?: string[] }>;
    expect(p.quoi.enum).toEqual(["onglet", "piece", "vider", "eteindre_ecran", "rallumer_ecran", "allumer_tablette", "eteindre_tablette"]);
    expect(p.onglet.enum).toContain("meteo");
    expect(p.type.enum).toContain("calculatrice");
    expect(p.type.enum).not.toContain("question");
    expect(p.type.enum).not.toContain("fiche");
  });

  it("« ouvre une calculatrice sur le mur » depuis le téléphone : publiée sur le mur", async () => {
    const publies: unknown[] = [];
    brancherCoteMur(coteMur(publies));
    const r = await executerMurAfficher({ quoi: "piece", type: "calculatrice" }, { murDistant: true, ownerId: "proprio" });
    expect(r).toMatchObject({ success: true });
    expect((r as { message: string }).message).toContain("Voici la calculatrice sur le mur.");
    expect(publies).toEqual([{ type: "calculatrice", ref: {} }]);
  });

  it("refuse un tour à qui l'outil n'est pas offert, et dit pourquoi quand les conditions manquent", async () => {
    expect(await executerMurAfficher({ quoi: "vider" }, { ownerId: "proprio" })).toHaveProperty("error");
    expect(await executerMurAfficher({ quoi: "vider" }, { murDistant: true, ownerId: "invite" })).toHaveProperty("error");
    process.env.MUR_PRESENCE = "person.absent";
    const r = await executerMurAfficher({ quoi: "vider" }, { murDistant: true, ownerId: "proprio" });
    expect((r as { error: string }).error).toContain("Je ne sais pas si vous êtes à la maison");
  });

  it("dans le tour de la voix qui compose pour le mur, la pièce va dans ce tour", async () => {
    const montres: unknown[] = [];
    const compositeur = { ecran: "mur", montrer: async (i: unknown) => { montres.push(i); return { ok: true, message: "p1" }; } } as never;
    expect(await executerMurAfficher({ quoi: "onglet", onglet: "musique" }, { murDistant: true, ownerId: "proprio", compositeur })).toMatchObject({ success: true });
    expect(montres).toEqual([{ type: "onglet", ref: { onglet: "musique" } }]);
  });
});
