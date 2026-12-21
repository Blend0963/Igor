/**
 * « Overpass de la maison » (croquis 157, planche C) : une ligne d'état en lecture seule dans
 * les réglages de la carte. Le site la demande à igor-geo (`GET /geo/overpass/etat`, niveau
 * « site », chemin écrit ici, jamais pris d'une requête) et relit chaque champ : rien d'autre ne
 * passe, ni adresse interne, ni texte d'igor-geo.
 *
 *   GET /site/api/reglages/overpass      navigateur, même droit que les clés (page « appareils »)
 *   GET /site/app/reglages/overpass      appareil signé dont le rôle a `admin`
 *   → { ok: true, repond: bool | null (null : Overpass de la maison non réglé), ms, donnees_du,
 *       part_maison: {maison, miroir, tomtom} | null, pays: string[] | null,
 *       disque: {utilise_go?, libre_go?, total_go?} | null, construction: {depuis} | null }
 */
import type { GeoRelay } from "./geo-relay.js";

export interface EtatOverpass {
  ok: true;
  repond: boolean | null;
  ms: number | null;
  donnees_du: string | null;
  part_maison: { maison: number; miroir: number; tomtom: number } | null;
  pays: string[] | null;
  disque: { utilise_go?: number; libre_go?: number; total_go?: number } | null;
  construction: { depuis: string } | null;
}

type Reponse = { status: number; body: EtatOverpass | { ok: false; error: string } };

const nombre = (v: unknown, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? v : null;

/** Relit la réponse d'igor-geo champ par champ ; tout le reste est oublié. */
export function lireEtatOverpass(b: unknown): EtatOverpass | null {
  if (!b || typeof b !== "object" || (b as { ok?: unknown }).ok !== true) return null;
  const o = b as Record<string, unknown>;
  const ms = nombre(o.ms, 600_000);
  const date = typeof o.donnees_du === "string" && /^[0-9A-Za-z:.\-]{1,40}$/.test(o.donnees_du) ? o.donnees_du : null;
  let part: EtatOverpass["part_maison"] = null;
  if (o.part_maison && typeof o.part_maison === "object") {
    const p = o.part_maison as Record<string, unknown>;
    const m = nombre(p.maison, 1e7), r = nombre(p.miroir, 1e7), t = nombre(p.tomtom, 1e7);
    if (m !== null && r !== null && t !== null) part = { maison: Math.round(m), miroir: Math.round(r), tomtom: Math.round(t) };
  }
  const pays = Array.isArray(o.pays)
    ? o.pays.filter((x): x is string => typeof x === "string").map((x) => x.replace(/[^\p{L}\p{N} '-]/gu, "").slice(0, 40)).filter(Boolean).slice(0, 50)
    : null;
  let disque: EtatOverpass["disque"] = null;
  if (o.disque && typeof o.disque === "object") {
    const d = o.disque as Record<string, unknown>;
    const out: NonNullable<EtatOverpass["disque"]> = {};
    for (const k of ["utilise_go", "libre_go", "total_go"] as const) {
      const v = nombre(d[k], 1e6);
      if (v !== null) out[k] = v;
    }
    disque = Object.keys(out).length ? out : null;
  }
  const c = o.construction as { depuis?: unknown } | null | undefined;
  const construction = c && typeof c === "object" && typeof c.depuis === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(c.depuis)
    ? { depuis: c.depuis } : null;
  return {
    ok: true,
    repond: typeof o.repond === "boolean" ? o.repond : null,
    ms: ms === null ? null : Math.round(ms),
    donnees_du: date,
    part_maison: part,
    pays,
    disque,
    construction,
  };
}

/** La question au nom de `who` (`user:…|rôle` ou `device:…|rôle`) ; ne jette jamais. */
export async function etatOverpass(relay: GeoRelay | undefined, who: string): Promise<Reponse> {
  if (!relay?.enabled) return { status: 503, body: { ok: false, error: "carte indisponible" } };
  try {
    const r = await relay.internal("GET", "/geo/overpass/etat", who, undefined, { maxAnswer: 16 * 1024 });
    const etat = r.status === 200 ? lireEtatOverpass(r.body) : null;
    if (etat) return { status: 200, body: etat };
    return { status: 502, body: { ok: false, error: "igor-geo n'a pas donné l'état" } };
  } catch {
    return { status: 502, body: { ok: false, error: "igor-geo ne répond pas" } };
  }
}
