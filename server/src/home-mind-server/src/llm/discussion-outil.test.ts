import { afterEach, describe, expect, it } from "vitest";
import { EtatDiscussion } from "../site/mur/discussion.js";
import { MODE_DISCUSSION, brancherDiscussion, executerModeDiscussion, outilsDiscussion } from "./discussion-outil.js";
import { toolRefusal } from "./tool-policy.js";
import { isDeviceTool } from "./device-turn.js";
import { handleToolCall, type ToolContext } from "./tool-handler.js";

function oreillePresente(): EtatDiscussion {
  const e = new EtatDiscussion();
  e.rapporter({ actif: false, resteS: 0 });
  brancherDiscussion(e);
  return e;
}

afterEach(() => brancherDiscussion(undefined));

describe("mode_discussion", () => {
  it("n'est offert qu'aux tours de la voix de la maison, oreille présente", () => {
    expect(outilsDiscussion({ discussion: true })).toEqual([]);
    brancherDiscussion(new EtatDiscussion());
    expect(outilsDiscussion({ discussion: true })).toEqual([]);
    oreillePresente();
    expect(outilsDiscussion({ discussion: true }).map((t) => t.name)).toEqual([MODE_DISCUSSION]);
    expect(outilsDiscussion({})).toEqual([]);
    expect(outilsDiscussion({ discussion: true, unattended: true })).toEqual([]);
  });

  it("est refusé hors de ces tours, et permis à l'appareil de l'oreille", () => {
    expect(toolRefusal(MODE_DISCUSSION, {})).toBeTruthy();
    expect(toolRefusal(MODE_DISCUSSION, { discussion: true })).toBeUndefined();
    expect(toolRefusal(MODE_DISCUSSION, { discussion: true, fromDevice: true })).toBeUndefined();
    expect(isDeviceTool(MODE_DISCUSSION)).toBe(true);
  });

  it("pose l'ordre pour l'oreille, source Igor", () => {
    const e = oreillePresente();
    expect(executerModeDiscussion({ actif: true })).toMatchObject({ success: true });
    expect(e.rapporter({ actif: false, resteS: 0 })).toMatchObject({ actif: true, source: "igor" });
    expect(executerModeDiscussion({ actif: false })).toMatchObject({ success: true });
    expect(e.rapporter({ actif: true, resteS: 100 })).toMatchObject({ actif: false, source: "igor" });
  });

  it("refuse des arguments faux et l'absence d'oreille", () => {
    oreillePresente();
    expect(executerModeDiscussion({})).toHaveProperty("error");
    expect(executerModeDiscussion({ actif: "oui" })).toHaveProperty("error");
    brancherDiscussion(undefined);
    expect(executerModeDiscussion({ actif: true })).toHaveProperty("error");
  });

  it("par le gestionnaire : ouvrir après un autre outil du tour est refusé, fermer toujours permis", async () => {
    const e = oreillePresente();
    const ctx = { discussion: true, otherToolRan: true } as ToolContext;
    expect(await handleToolCall({} as never, MODE_DISCUSSION, { actif: true }, ctx)).toHaveProperty("error");
    expect(e.rapporter({ actif: false, resteS: 0 })).toBeNull();
    expect(await handleToolCall({} as never, MODE_DISCUSSION, { actif: false }, ctx)).toMatchObject({ success: true });
    expect(await handleToolCall({} as never, MODE_DISCUSSION, { actif: true }, { discussion: true } as ToolContext)).toMatchObject({ success: true });
  });

  it("par le gestionnaire : refusé à un tour qui n'est pas la voix de la maison", async () => {
    oreillePresente();
    expect(await handleToolCall({} as never, MODE_DISCUSSION, { actif: true }, {} as ToolContext)).toHaveProperty("error");
  });
});
