import { afterEach, describe, expect, it } from "vitest";
import { alarmeInterrupteur, avecAlarme, brancherAlarme, desarmerait } from "./alarme-interrupteur.js";
import { protegeesActuelles } from "./device-turn.js";
import { handleToolCall } from "./tool-handler.js";
import { questionLourde } from "../site/mur/lourdes.js";

const A = "input_boolean.veille";
const etats = (veille: string) => async () => [
  { entity_id: A, state: veille }, { entity_id: "group.a", state: "on", attributes: { entity_id: ["group.b", "scene.s"] } }, { entity_id: "group.b", state: "on", attributes: { entity_id: ["group.a"] } },
  { entity_id: "scene.s", state: "x", attributes: { entity_id: [A] } }, { entity_id: "scene.lampes", state: "x", attributes: { entity_id: ["light.x"] } },
];
afterEach(() => brancherAlarme(() => undefined));

describe("l'alarme qui n'est qu'un interrupteur", () => {
  it("se lit à chaud, et seulement si c'est un interrupteur", () => {
    expect(alarmeInterrupteur()).toBeUndefined();
    brancherAlarme(() => A); expect(alarmeInterrupteur()).toBe(A); expect(protegeesActuelles().has(A)).toBe(true);
    brancherAlarme(() => "alarm_control_panel.x"); expect(alarmeInterrupteur()).toBeUndefined();
    expect([...avecAlarme(new Set(["a.b"]), A)]).toEqual(["a.b", A]);
  });
  it("désarmerait : directement, par un groupe en boucle, une scène, une cible large ou des données ; allumer, non", async () => {
    const d = (service: string, ids: string[], data?: unknown, veille = "on") => desarmerait({ service, ids, data }, etats(veille), A);
    for (const x of [["input_boolean.turn_off", [A]], ["homeassistant.turn_off", ["group.a"]], ["homeassistant.turn_on", ["group.a"]], ["scene.turn_on", ["scene.s"]], ["homeassistant.turn_off", ["all"]]] as const) expect(await d(x[0], [...x[1]]), x[0]).toBe(true);
    expect(await d("homeassistant.turn_off", [], { target: { area_id: "entree" } })).toBe(true);
    expect(await d("scene.apply", [], { entities: { [A]: { state: "off" } } })).toBe(true);
    for (const x of [["input_boolean.turn_on", [A]], ["scene.turn_on", ["scene.lampes"]], ["light.turn_off", ["light.x"]]] as const) expect(await d(x[0], [...x[1]]), x[0]).toBe(false);
    expect(await d("scene.turn_on", ["scene.s"], undefined, "off")).toBe(false);
    expect(await d("scene.turn_on", ["scene.s"], undefined, "unavailable")).toBe(true);
  });
  it("au mur, une action lourde ; un tour du PC : refusé ; une conversation : à confirmer ; rien ne part", async () => {
    brancherAlarme(() => A);
    expect(questionLourde({ service: "input_boolean.turn_off", entites: [A] })).toBeDefined();
    const partis: unknown[] = [];
    const ha = { getEntities: etats("on"), callService: async (...a: unknown[]) => { partis.push(a); return []; } } as unknown as Parameters<typeof handleToolCall>[0];
    const appel = { domain: "input_boolean", service: "off", entity_id: A };
    expect(JSON.stringify(await handleToolCall(ha, "call_service", { ...appel }, { sansSerrure: true, conversationId: "c", turnId: "t" } as never))).toContain("alarm");
    expect(await handleToolCall(ha, "call_service", { ...appel }, { conversationId: "c", turnId: "t" } as never)).toMatchObject({ confirmation_required: true });
    expect(await handleToolCall(ha, "call_service", { ...appel }, { unattended: true } as never)).toHaveProperty("error");
    expect(partis).toEqual([]);
  });
});
