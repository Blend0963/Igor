import { describe, expect, it, vi } from "vitest";
import { nextRun, Scheduler, describeSchedule, PASSES_JOURS } from "./scheduler.js";
import type { IChatEngine } from "../llm/interface.js";

const TZ = "Europe/Paris";
const JOUR = 86_400_000;

const nouveau = (deliver?: (task: unknown, title: string, message: string) => Promise<unknown>) => {
  const notify = vi.fn().mockResolvedValue(undefined);
  const llm = { chat: vi.fn().mockResolvedValue({ response: "Fait.", toolsUsed: [], factsLearned: 0 }) } as unknown as IChatEngine;
  const s = new Scheduler({ llm, notify, timeZone: async () => TZ });
  if (deliver) s.setTaskDelivery(deliver as never);
  return { s, notify, llm };
};

describe("le planificateur pour la page « Rappels »", () => {
  it("répète chaque mois, le jour dit (le dernier jour quand le mois est court)", () => {
    const apres = new Date("2026-01-20T12:00:00Z");
    expect(nextRun({ type: "monthly", day: 15, time: "09:00" }, apres, TZ)?.toISOString()).toBe("2026-02-15T08:00:00.000Z");
    expect(nextRun({ type: "monthly", day: 31, time: "09:00" }, new Date("2026-02-01T00:00:00Z"), TZ)?.toISOString()).toBe("2026-02-28T08:00:00.000Z");
    expect(describeSchedule({ type: "monthly", day: 3, time: "09:00" }, TZ)).toBe("chaque mois, le 3, à 09:00");
  });

  it("garde un rappel passé 30 jours, hors de la liste du modèle, puis l'oublie", async () => {
    const { s } = nouveau();
    const t0 = Date.now();
    const t = await s.add({ userId: "camille", kind: "reminder", text: "Sortir les poubelles", schedule: { type: "once", at: new Date(t0 + 60_000).toISOString() } });
    await s.tick(new Date(t0 + 120_000));
    expect(s.list("camille")).toEqual([]);
    const passe = s.allFor("camille").find((x) => x.id === t.id)!;
    expect(passe.doneAt).toBe(new Date(t0 + 120_000).toISOString());
    // Un rappel passé ne sonne plus.
    await s.tick(new Date(t0 + 240_000));
    expect(s.allFor("camille").filter((x) => x.id === t.id)).toHaveLength(1);
    await s.tick(new Date(t0 + (PASSES_JOURS + 1) * JOUR));
    expect(s.allFor("camille")).toEqual([]);
  });

  it("ne fait pas sonner un rappel suspendu ; le reprend à la date dite", async () => {
    const deliver = vi.fn().mockResolvedValue(undefined);
    const { s } = nouveau(deliver);
    const t0 = Date.now();
    const t = await s.add({ userId: "camille", kind: "reminder", text: "Piano", schedule: { type: "daily", time: "17:00" } });
    await s.update(t.id, { paused: true, pausedUntil: new Date(t0 + 3 * JOUR).toISOString() });
    await s.tick(new Date(t0 + 2 * JOUR));
    expect(deliver).not.toHaveBeenCalled();
    await s.tick(new Date(t0 + 3 * JOUR + 1000));
    const repris = s.get(t.id)!;
    expect(repris.paused).toBe(false);
    expect(new Date(repris.nextRunAt).getTime()).toBeGreaterThan(t0 + 3 * JOUR);
  });

  it("livre par la livraison de la page quand elle est posée, avec ses lieux ; l'essai sonne tout de suite", async () => {
    const deliver = vi.fn().mockResolvedValue(undefined);
    const { s, notify } = nouveau(deliver);
    const t0 = Date.now();
    const t = await s.add({ userId: "camille", kind: "reminder", text: "Plombier", schedule: { type: "once", at: new Date(t0 + 60_000).toISOString() }, where: ["telephone", "autoradio"], shared: false });
    await s.ringNow(t.id);
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ id: t.id, where: ["telephone", "autoradio"] }), "⏰ Rappel (essai)", "Plombier");
    await s.tick(new Date(t0 + 120_000));
    expect(deliver).toHaveBeenLastCalledWith(expect.objectContaining({ id: t.id }), "⏰ Rappel", "Plombier");
    expect(notify).not.toHaveBeenCalled();
  });

  it("voit les rappels communs de chacun, modifie le texte et l'heure", async () => {
    const { s } = nouveau();
    const commun = await s.add({ userId: "camille", kind: "reminder", text: "Réunion de famille", schedule: { type: "weekly", days: [0], time: "18:00" }, shared: true });
    await s.add({ userId: "camille", kind: "reminder", text: "Le mien", schedule: { type: "daily", time: "08:00" } });
    expect(s.allFor("lea").map((t) => t.id)).toEqual([commun.id]);
    expect(s.allFor("camille")).toHaveLength(2);
    await s.update(commun.id, { text: "Réunion", schedule: { type: "daily", time: "19:00" } });
    expect(s.get(commun.id)).toMatchObject({ text: "Réunion", schedule: { type: "daily", time: "19:00" } });
  });
});
