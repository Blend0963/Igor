import { describe, it, expect, beforeEach } from "vitest";
import { outilsMur, executerReglerPassagesMur, isReglerPassagesMur, REGLER_PASSAGES_MUR } from "./mur-outils.js";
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
