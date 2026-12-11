/**
 * The sentence on the wall at rest, written by the model.
 *
 * Every few minutes the cheap model reads a few lines about the house (the
 * same ones the house watch reads: weather, who is home, what is open or
 * lit) and writes ONE short sentence, which is published as the state of an
 * entity in Home Assistant. The standby card shows it among its sentences
 * (`phrases: [{ entity: sensor.igor_phrase, text: "{}" }]`).
 *
 * It only ever writes a sentence: no tool, no action. When the model fails
 * or answers something unusable, nothing is published and the last sentence
 * stays. Off unless STANDBY_PHRASE_MINUTES is set, and to be switched on in
 * one Igor only.
 */

import type { EntityState } from "../ha/client.js";
import type { OneShot } from "../llm/one-shot.js";
import { VOUVOIEMENT } from "../llm/vouvoiement.js";

/** A sentence read at a glance: longer than this is refused. */
const MAX_LENGTH = 140;

export const PHRASE_SYSTEM = [
  "Tu écris la phrase affichée sur l'écran du salon quand il est au repos.",
  "Réponds par UNE seule phrase en français, de 90 caractères au plus, sans guillemets, sans émoji, sans liste.",
  "Elle dit une chose utile ou agréable à lire d'un coup d'œil, tirée UNIQUEMENT des lignes données : la météo qui vient, ce qui est resté ouvert ou allumé, le moment de la journée.",
  "N'invente rien, ne donne aucun ordre, ne pose pas de question, ne cite aucun nom de personne.",
  "Ne répète pas une phrase déjà affichée ; s'il n'y a rien de notable, une phrase calme sur le temps ou l'heure suffit.",
  VOUVOIEMENT,
].join("\n");

export function phraseQuestion(lines: string[], when: string, shown: string[]): string {
  return [
    `Moment : ${when}`,
    "La maison :",
    ...(lines.length ? lines.map((l) => `- ${l}`) : ["- (aucune donnée)"]),
    ...(shown.length ? ["Phrases déjà affichées (à ne pas répéter) :", ...shown.map((s) => `- ${s}`)] : []),
  ].join("\n");
}

/** One plain sentence out of the model's reply, or nothing. */
export function cleanPhrase(raw: string | undefined): string | undefined {
  let text = (raw ?? "").split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? "";
  text = text.replace(/[*_`#]/g, "").replace(/^[\s«»"'“”‘’-]+|[\s«»"'“”‘’]+$/g, "").trim();
  if (!text || text.length > MAX_LENGTH) return undefined;
  if (!/[.!?…]$/.test(text)) text += ".";
  return text;
}

export interface StandbyPhraseDeps {
  readStates: () => Promise<EntityState[]>;
  context: (states: EntityState[]) => Promise<string[]>;
  judge?: OneShot;
  publish: (text: string) => Promise<void>;
  /** The moment, in words ("mercredi 21:14"). */
  when: () => string | Promise<string>;
}

export class StandbyPhrase {
  private shown: string[] = [];
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly deps: StandbyPhraseDeps) {}

  start(intervalMinutes: number): void {
    if (!this.deps.judge || !(intervalMinutes > 0)) return;
    const ms = Math.max(1, intervalMinutes) * 60_000;
    setTimeout(() => void this.tick(), 20_000).unref?.();
    this.timer = setInterval(() => void this.tick(), ms);
    this.timer.unref?.();
    console.log(`[standby-phrase] a sentence for the wall every ${intervalMinutes} min`);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (!this.deps.judge) return;
    try {
      const lines = await this.deps.context(await this.deps.readStates());
      const text = cleanPhrase(await this.deps.judge(PHRASE_SYSTEM, phraseQuestion(lines, await this.deps.when(), this.shown), 80));
      if (!text || text === this.shown[this.shown.length - 1]) return;
      await this.deps.publish(text);
      this.shown = [...this.shown, text].slice(-6);
    } catch (error) {
      console.warn("[standby-phrase] skipped:", error instanceof Error ? error.message : error);
    }
  }
}
