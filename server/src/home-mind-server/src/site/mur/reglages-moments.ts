/**
 * `mur-moments.json` (dans `dataDir`, lecture seule) : les réglages de « En ce moment » propres à la maison —
 * quelles entités sonnent, lesquelles comptent comme alertes en plus de celles par défaut, quelles machines
 * annoncent leur fin. Rien de tout cela n'est dans le dépôt public. Fichier absent ou illisible : aucune
 * sonnette, aucune fin, et les alertes par défaut (en-ce-moment.ts). Relu quand sa date change.
 */
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { ReglagesMoments } from "./en-ce-moment.js";

export const FICHIER_MOMENTS = "mur-moments.json";
const ID = z.string().regex(/^[a-z0-9_]+\.[a-z0-9_]+$/);
const schema = z.object({
  sonnettes: z.array(ID).max(20).default([]),
  alertes: z.array(ID).max(100).optional(),
  fins: z.array(ID).max(50).optional(),
});

export const VIDES: ReglagesMoments = { sonnettes: [] };

export function lireReglagesMoments(fichier: string): ReglagesMoments {
  try {
    const r = schema.safeParse(JSON.parse(fs.readFileSync(fichier, "utf8")));
    if (!r.success) return VIDES;
    return { sonnettes: r.data.sonnettes, ...(r.data.alertes ? { alertes: r.data.alertes } : {}), ...(r.data.fins ? { fins: r.data.fins } : {}) };
  } catch {
    return VIDES;
  }
}

/** Un lecteur qui ne relit le fichier que si sa date a changé. */
export function lecteurReglagesMoments(dataDir: string | undefined): () => ReglagesMoments {
  if (!dataDir) return () => VIDES;
  const fichier = path.join(dataDir, FICHIER_MOMENTS);
  let gardee: { m: number; r: ReglagesMoments } | undefined;
  return () => {
    let m = -1;
    try { m = fs.statSync(fichier).mtimeMs; } catch { /* absent */ }
    if (!gardee || gardee.m !== m) gardee = { m, r: m < 0 ? VIDES : lireReglagesMoments(fichier) };
    return gardee.r;
  };
}
