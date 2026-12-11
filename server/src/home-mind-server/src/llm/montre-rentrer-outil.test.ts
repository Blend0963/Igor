import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeAssistantClient } from "../ha/client.js";
import { executerMontreRentrer, isMontreRentrer, MONTRE_RENTRER, outilsMontreRentrer, setMontreRentrerAccess } from "./montre-rentrer-outil.js";
import { toolRefusal } from "./tool-policy.js";
import { handleToolCall, type ToolContext } from "./tool-handler.js";

// « Rentrer » demandé à Igor (conception « finir la montre » du 11 décembre 2026, § 2) : l'outil
// envoie l'ordre `rentrer` aux téléphones de la personne du tour, et à personne d'autre.
const ha = {} as HomeAssistantClient;
const REACH = { mayCall: () => true, mayRead: () => true };

describe("L'outil montre_rentrer", () => {
  afterEach(() => {
    setMontreRentrerAccess(undefined);
    vi.restoreAllMocks();
  });

  it("offert seulement au tour de la personne, jamais à une tâche ni à un appareil limité", () => {
    expect(outilsMontreRentrer({ rentrer: true }).map((t) => t.name)).toEqual([MONTRE_RENTRER]);
    expect(outilsMontreRentrer({})).toEqual([]);
    expect(outilsMontreRentrer({ rentrer: true, unattended: true })).toEqual([]);
    expect(outilsMontreRentrer({ rentrer: true, fromDevice: true })).toEqual([]);
    expect(toolRefusal(MONTRE_RENTRER, {})).toBeTruthy();
    expect(toolRefusal(MONTRE_RENTRER, { rentrer: true })).toBeUndefined();
    expect(isMontreRentrer(MONTRE_RENTRER)).toBe(true);
    expect(isMontreRentrer("get_state")).toBe(false);
  });

  it("envoie à la personne du tour, à pied par défaut, et dit combien de téléphones", () => {
    const envoyer = vi.fn().mockReturnValue(1);
    setMontreRentrerAccess({ envoyer });
    expect(executerMontreRentrer({}, "alex")).toMatchObject({ success: true, telephones: 1, message: "Envoyé à votre téléphone" });
    expect(envoyer).toHaveBeenLastCalledWith("alex", "pied");
    expect(executerMontreRentrer({ mode: "velo" }, "alex")).toMatchObject({ success: true, telephones: 1 });
    expect(envoyer).toHaveBeenLastCalledWith("alex", "velo");
    envoyer.mockReturnValue(0);
    expect(executerMontreRentrer({}, "alex")).toMatchObject({ success: true, telephones: 0, message: "Aucun téléphone joignable" });
  });

  it("un mode invalide est refusé, rien ne part", () => {
    const envoyer = vi.fn().mockReturnValue(1);
    setMontreRentrerAccess({ envoyer });
    for (const mode of ["voiture", "vélo", "", 3, null]) expect(executerMontreRentrer({ mode }, "alex"), String(mode)).toHaveProperty("error");
    expect(envoyer).not.toHaveBeenCalled();
  });

  it("sans personne ni accès : une erreur claire, rien ne part", () => {
    expect(executerMontreRentrer({}, undefined)).toHaveProperty("error");
    expect(executerMontreRentrer({}, "alex")).toHaveProperty("error");
  });

  it("refusé par le gestionnaire pour Assist, EAR, une tâche planifiée et un appareil limité, même nommé par le modèle", async () => {
    const envoyer = vi.fn().mockReturnValue(1);
    setMontreRentrerAccess({ envoyer });
    // Assist et EAR n'ont jamais `notesPour` ; une tâche est `unattended` ; un appareil limité est `fromDevice`.
    for (const ctx of [{}, { ownerId: "alex" }, { unattended: true, notesPour: "alex" }, { fromDevice: REACH, notesPour: "alex" }] as ToolContext[]) {
      const out = (await handleToolCall(ha, MONTRE_RENTRER, { mode: "pied" }, ctx)) as { error?: string };
      expect(out.error, JSON.stringify(ctx)).toBeTruthy();
    }
    expect(envoyer).not.toHaveBeenCalled();
  });

  it("le journal ne dit que le nom de l'outil : ni mode, ni position, ni personne", async () => {
    setMontreRentrerAccess({ envoyer: () => 1 });
    const lignes: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => { lignes.push(a.map(String).join(" ")); });
    const out = (await handleToolCall(ha, MONTRE_RENTRER, { mode: "velo", lat: 48.85341, lon: 2.3488 }, { notesPour: "alex", ownerId: "alex" })) as { success?: boolean };
    expect(out.success).toBe(true);
    const journal = lignes.join("\n");
    expect(journal).toContain(MONTRE_RENTRER);
    expect(journal).not.toMatch(/48\.85|2\.348|velo|alex|lat|lon/);
  });
});
