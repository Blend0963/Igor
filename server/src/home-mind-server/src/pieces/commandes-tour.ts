/**
 * Les commandes d'un tour avec écran (pièce `commandes`) : chaque `call_service` réussi ou raté est noté par le
 * gestionnaire de l'outil (llm/tool-handler.ts) avec l'état d'avant (lu juste avant l'appel, 3 entités au plus)
 * et l'état d'après (lu dans la réponse de Home Assistant). Seuls les états courts sont gardés.
 */
import type { Compositeur } from "./compositeur.js";

const ID = /^[a-z_]+\.[a-z0-9_]+$/;
const LUES_MAX = 3;

interface LecteurEtat {
  getState(entityId: string): Promise<{ state: string }>;
}

function entitesDe(input: Record<string, unknown>): string[] {
  const v = input.entity_id;
  const liste = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  return liste.map((e) => String(e).trim().toLowerCase()).filter((e) => ID.test(e)).slice(0, 12);
}

const court = (s: unknown): string | undefined => (typeof s === "string" && s.length <= 40 ? s : undefined);

async function avant(ha: LecteurEtat, input: Record<string, unknown>): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  await Promise.all(entitesDe(input).slice(0, LUES_MAX).map(async (id) => {
    try {
      const e = court((await ha.getState(id)).state);
      if (e) m.set(id, e);
    } catch { /* illisible : sans état d'avant, pas d'« Annuler » */ }
  }));
  return m;
}

function etatsApres(brut: unknown): Map<string, string> {
  const m = new Map<string, string>();
  const liste = Array.isArray(brut) ? brut : brut && typeof brut === "object" && Array.isArray((brut as { changed_states?: unknown }).changed_states) ? (brut as { changed_states: unknown[] }).changed_states : [];
  for (const e of liste) {
    if (!e || typeof e !== "object") continue;
    const id = (e as { entity_id?: unknown }).entity_id, st = court((e as { state?: unknown }).state);
    if (typeof id === "string" && st) m.set(id, st);
  }
  return m;
}

function apres(c: Compositeur, input: Record<string, unknown>, lus: Map<string, string> | undefined, brut: unknown, ok: boolean): void {
  const service = `${String(input.domain ?? "")}.${String(input.service ?? "")}`.slice(0, 80);
  const changes = etatsApres(brut);
  for (const entite of entitesDe(input)) {
    const a = lus?.get(entite), b = changes.get(entite);
    c.noterCommande({ entite, service, ok, ...(a ? { avant: a } : {}), ...(b ? { apres: b } : {}) });
  }
}

export const noterCommandes = { avant, apres, entitesDe };
