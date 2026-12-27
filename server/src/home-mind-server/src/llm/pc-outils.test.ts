import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeAssistantClient } from "../ha/client.js";
import { executerOutilPc, isOutilPc, outilsPc, PC_ETAT, PC_VERROUILLER, setPcAccess, type PcAcces } from "./pc-outils.js";
import { toolRefusal } from "./tool-policy.js";
import { handleToolCall, type ToolContext } from "./tool-handler.js";
import { LOCAL_TOOL_DEFS } from "./local-protocol.js";

// Igor lit le PC et le verrouille (conception « Igor sur le PC », lot 1) : pour le propriétaire du PC seulement.
const ha = {} as HomeAssistantClient;
const ETAT = { nom: "PC", recuA: 1000, perime: false, presence: "actif" as const, maison: true, visio: false, batterie: 71, enCharge: false, piece: "bureau", machine: { disqueLibre: 5e10, disqueTotal: 2e11, majs: 3, instantane: 900 } };
const acces = (p: Partial<PcAcces> = {}): PcAcces => ({ aUnPc: (personne) => personne === "alex", etats: () => [ETAT], verrouiller: () => 1, ...p });

describe("Les outils pc_etat et pc_verrouiller", () => {
  afterEach(() => {
    setPcAccess(undefined);
    vi.restoreAllMocks();
  });

  it("offerts seulement au propriétaire d'un PC, à son propre tour ; jamais à une tâche, un appareil limité ni au modèle local", () => {
    expect(outilsPc({ rentrer: true }, "alex")).toEqual([]);
    setPcAccess(acces());
    expect(outilsPc({ rentrer: true }, "alex").map((t) => t.name)).toEqual([PC_ETAT, PC_VERROUILLER]);
    expect(outilsPc({ rentrer: true }, "sam")).toEqual([]);
    expect(outilsPc({ rentrer: true }, undefined)).toEqual([]);
    expect(outilsPc({}, "alex")).toEqual([]);
    expect(outilsPc({ rentrer: true, unattended: true }, "alex")).toEqual([]);
    expect(outilsPc({ rentrer: true, fromDevice: true }, "alex")).toEqual([]);
    for (const nom of [PC_ETAT, PC_VERROUILLER]) {
      expect(toolRefusal(nom, {})).toBeTruthy();
      expect(toolRefusal(nom, { rentrer: true, fromDevice: true })).toBeTruthy();
      expect(toolRefusal(nom, { rentrer: true })).toBeUndefined();
      expect(isOutilPc(nom)).toBe(true);
      expect(JSON.stringify(LOCAL_TOOL_DEFS)).not.toContain(nom);
    }
    expect(isOutilPc("get_state")).toBe(false);
  });

  it("pc_etat rend l'état gardé de la personne, et dit quand il est périmé", () => {
    const etats = vi.fn().mockReturnValue([ETAT]);
    setPcAccess(acces({ etats }));
    const lu = executerOutilPc(PC_ETAT, {}, "alex") as { pcs: Array<Record<string, unknown>> };
    expect(etats).toHaveBeenCalledWith("alex");
    expect(lu.pcs).toHaveLength(1);
    expect(lu.pcs[0]).toMatchObject({ nom: "PC", perime: false, presence: "actif", batterie: 71, disque_libre_go: 50, disque_total_go: 200, mises_a_jour_en_attente: 3 });
    etats.mockReturnValue([{ ...ETAT, perime: true }]);
    const vieux = executerOutilPc(PC_ETAT, {}, "alex") as { pcs: Array<Record<string, unknown>>; note?: string };
    expect(vieux.pcs[0].perime).toBe(true);
    expect(vieux.note).toMatch(/périmé/);
    etats.mockReturnValue([]);
    expect(executerOutilPc(PC_ETAT, {}, "alex")).toMatchObject({ pcs: [] });
  });

  it("pc_verrouiller envoie l'ordre aux PC de la personne ; rien sans personne ni PC", () => {
    const verrouiller = vi.fn().mockReturnValue(1);
    setPcAccess(acces({ verrouiller }));
    expect(executerOutilPc(PC_VERROUILLER, {}, "alex")).toMatchObject({ success: true, pcs: 1 });
    expect(verrouiller).toHaveBeenCalledWith("alex");
    expect(executerOutilPc(PC_VERROUILLER, {}, undefined)).toHaveProperty("error");
    expect(executerOutilPc(PC_VERROUILLER, {}, "sam")).toHaveProperty("error");
    expect(verrouiller).toHaveBeenCalledTimes(1);
    setPcAccess(undefined);
    expect(executerOutilPc(PC_ETAT, {}, "alex")).toHaveProperty("error");
  });

  it("le gestionnaire refuse hors du tour de la personne, et son journal ne dit que le nom de l'outil", async () => {
    const verrouiller = vi.fn().mockReturnValue(1);
    setPcAccess(acces({ verrouiller }));
    const dit = vi.spyOn(console, "log").mockImplementation(() => {});
    const ctx = { userId: "alex", notesPour: "alex" } as ToolContext;
    expect(await handleToolCall(ha, PC_VERROUILLER, {}, ctx)).toMatchObject({ success: true });
    expect(await handleToolCall(ha, PC_ETAT, {}, ctx)).toHaveProperty("pcs");
    expect(await handleToolCall(ha, PC_VERROUILLER, {}, { userId: "alex" } as ToolContext)).toHaveProperty("error");
    expect(await handleToolCall(ha, PC_VERROUILLER, {}, { userId: "alex", notesPour: "alex", unattended: true } as ToolContext)).toHaveProperty("error");
    expect(verrouiller).toHaveBeenCalledTimes(1);
    expect(dit.mock.calls.flat().join("\n")).not.toMatch(/bureau|71|disque/);
  });
});
