/**
 * La route du téléphone, connue du cœur (croquis 157, conception `architecture/2026-12-21-le-long-du-trajet.md`, § 4.2).
 *
 *   POST   /site/app/guidage/trace   {v: 1, seq, points: [[lon, lat]] 2..400, depart_ms, destination: {nom ≤ 60, lat, lon},
 *                                     etapes?: [{nom, lat, lon}] ≤ 3}  → {ok: true}
 *   DELETE /site/app/guidage/trace   → {ok: true} (fin du guidage)
 *
 * Seul un rôle `phone: "tout"` dont l'appareil a un propriétaire l'envoie (403 sinon). Envoyée au début du guidage et à
 * chaque recalcul ; une trace plus ancienne (`seq` plus petit) que celle gardée est ignorée.
 *
 * Gardée EN MÉMOIRE seulement, par propriétaire, et oubliée à la fin du guidage, après 3 h, ou dès que le téléphone n'est
 * plus « dans la voiture » (déclencheur `voiture` de `phone-bridge.ts`). Jamais sur disque, jamais au navigateur ni à
 * Home Assistant ; le journal ne dit ni coordonnée ni destination. C'est elle que lisent les outils de la voiture
 * (llm/voiture-outils.ts).
 */
import { z } from "zod";
import { texteNet } from "./phone-actions.js";

export const TRACE_MAX_OCTETS = 24 * 1024;
export const TRACE_DUREE = 3 * 3_600_000;
export const TRACE_POINTS = 400;

const lat = z.number().finite().min(-90).max(90);
const lon = z.number().finite().min(-180).max(180);
const nom = z.string().transform((v) => texteNet(v).slice(0, 60)).refine((v) => v.length > 0);
const lieu = z.object({ nom, lat, lon }).strict();

const traceSchema = z.object({
  v: z.literal(1),
  seq: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  points: z.array(z.tuple([lon, lat])).min(2).max(TRACE_POINTS),
  depart_ms: z.number().int().min(0).max(9_999_999_999_999),
  destination: lieu,
  etapes: z.array(lieu).max(3).optional(),
}).strict();

export type TraceGuidage = z.infer<typeof traceSchema>;

/** Une trace lue strictement, ou undefined. */
export function lireTrace(body: unknown): TraceGuidage | undefined {
  const r = traceSchema.safeParse(body);
  return r.success ? r.data : undefined;
}

export interface TracesOptions {
  /** Le téléphone est-il encore dans la voiture (déclencheur `voiture` frais) ? */
  dansLaVoiture: (deviceId: string) => boolean;
  now?: () => number;
}

interface Gardee { de: string; trace: TraceGuidage; recueA: number }

export class TracesGuidage {
  private traces = new Map<string, Gardee>();
  private readonly now: () => number;

  constructor(private readonly options: TracesOptions) {
    this.now = options.now ?? Date.now;
  }

  /** Une trace d'un téléphone de `owner` ; false si elle est mal formée. */
  poser(owner: string, deviceId: string, body: unknown): boolean {
    const trace = lireTrace(body);
    if (!trace) return false;
    const deja = this.traces.get(owner);
    if (deja && deja.de === deviceId && trace.seq < deja.trace.seq && this.now() - deja.recueA < TRACE_DUREE) return true;
    this.traces.set(owner, { de: deviceId, trace, recueA: this.now() });
    return true;
  }

  /** La fin du guidage de ce téléphone. */
  oublier(owner: string, deviceId?: string): void {
    const g = this.traces.get(owner);
    if (g && (deviceId === undefined || g.de === deviceId)) this.traces.delete(owner);
  }

  /** Un appareil révoqué : sa trace s'en va. */
  oublierAppareil(deviceId: string): void {
    for (const [owner, g] of this.traces) if (g.de === deviceId) this.traces.delete(owner);
  }

  /** La trace de cette personne, si elle a moins de 3 h et que son téléphone est toujours dans la voiture. */
  pour(owner: string): (TraceGuidage & { telephone: string }) | undefined {
    const g = this.traces.get(owner);
    if (!g) return undefined;
    const age = this.now() - g.recueA;
    if (age < 0 || age >= TRACE_DUREE || !this.options.dansLaVoiture(g.de)) {
      this.traces.delete(owner);
      return undefined;
    }
    return { ...g.trace, telephone: g.de };
  }
}
