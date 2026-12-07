/**
 * La météo de la montre (Igor Connect, deuxième morceau) : `GET /site/app/montre/meteo?lat=&lon=`,
 * branchée par `appMontreRoutes` APRÈS sa garde (un téléphone `phone: "tout"` dont un propriétaire a
 * répondu ; 403 `not allowed` sinon). Le navigateur n'a pas cette route.
 *
 *  - `lat` et `lon` facultatifs, ensemble ou pas du tout (400 sinon), arrondis à 0,01° (≈ 1 km) avant
 *    de partir à igor-geo ; sans eux : la maison (`zone.home` de Home Assistant), sinon 404
 *    `{"ok":false,"error":"position inconnue"}` ;
 *  - igor-geo `GET /geo/weather/forecast` (niveau « site ») : 5 s au plus ; une panne, une réponse
 *    illisible ou igor-geo absent → 503 `{"ok":false,"error":"météo indisponible"}`, jamais une exception ;
 *  - 200 : exactement la forme du contrat Kotlin `Meteo` sans `v` ni `type` :
 *      { lieu, t, maintenant: Temps, heures: Temps[] (≤ 24), jours: JourMeteo[] (≤ 7) }
 *      Temps     = { t, temp, code, ventKmh?, ventDir?, humidite?, pluieProba?, ressentie? }
 *      JourMeteo = { date "AAAA-MM-JJ", min, max, code, pluieProba? }
 *  - 30 demandes par minute et par appareil (429 `too soon`). Le journal ne dit jamais une position.
 */
import type { Request, Response, Router } from "express";
import { z } from "zod";
import { cleanText } from "./device-messages.js";
import { DATE } from "./montre-contrat.js";

export const METEO_MONTRE_DELAI_MS = 5_000;
export const METEO_HEURES_MAX = 24;
export const METEO_JOURS_MAX = 7;
export const METEO_LIEU_MAX = 40;
const PAR_MINUTE = 30;

const ms = z.number().int().min(0).max(1e13);
const temp = z.number().finite().min(-90).max(70);
const code = z.number().int().min(0).max(99);
const pc = z.number().int().min(0).max(100);
const tempsSchema = z.object({
  t: ms, temp, code,
  ventKmh: z.number().finite().min(0).max(500).optional(),
  ventDir: z.number().int().min(0).max(360).optional(),
  humidite: pc.optional(),
  pluieProba: pc.optional(),
  ressentie: temp.optional(),
});
const jourSchema = z.object({ date: z.string().regex(DATE), min: temp, max: temp, code, pluieProba: pc.optional() });

export type Temps = z.output<typeof tempsSchema>;
export type JourMeteo = z.output<typeof jourSchema>;
export interface MeteoMontre { lieu: string; t: number; maintenant: Temps; heures: Temps[]; jours: JourMeteo[] }

/** Les éléments d'une liste qui ont leur forme, les autres retirés ; au plus `max`. */
function liste<T>(v: unknown, schema: z.ZodType<T>, max: number): T[] {
  if (!Array.isArray(v)) return [];
  const out: T[] = [];
  for (const x of v.slice(0, 200)) {
    const r = schema.safeParse(x);
    if (r.success) out.push(r.data);
    if (out.length >= max) break;
  }
  return out;
}

/** La réponse d'igor-geo réduite au contrat ; null si « maintenant » n'y est pas lisible. */
export function lireMeteoMontre(status: number, body: unknown): MeteoMontre | null {
  if (status !== 200 || !body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (b.ok !== true) return null;
  const t = ms.safeParse(b.t), maintenant = tempsSchema.safeParse(b.maintenant);
  if (!t.success || !maintenant.success) return null;
  const lieu = (typeof b.lieu === "string" ? cleanText(b.lieu.slice(0, 400), METEO_LIEU_MAX, false) : "") || "Ici";
  return {
    lieu, t: t.data, maintenant: maintenant.data,
    heures: liste(b.heures, tempsSchema, METEO_HEURES_MAX),
    jours: liste(b.jours, jourSchema, METEO_JOURS_MAX),
  };
}

export interface MeteoMontreOptions {
  /** La prévision à (lat, lon) déjà arrondis ; peut lever ou rendre null. */
  prevision?: (lat: number, lon: number) => Promise<MeteoMontre | null>;
  /** La maison (`zone.home`) ; peut lever ou rendre undefined. */
  maison?: () => Promise<{ lat: number; lon: number } | undefined>;
}

const NOMBRE = /^-?\d{1,3}(\.\d{1,12})?$/;
const centieme = (x: number) => Math.round(x * 100) / 100;
const erreur = (res: Response, status: number, mot: string) => res.status(status).json({ ok: false, error: mot });

/** Une valeur dans la limite de temps ; undefined si elle tarde, lève comme elle. */
export async function avant<T>(promesse: Promise<T>, delai: number): Promise<T | undefined> {
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  promesse.catch(() => {});
  try {
    return await Promise.race([promesse, new Promise<undefined>((ok) => { minuteur = setTimeout(() => ok(undefined), delai); minuteur.unref?.(); })]);
  } finally {
    if (minuteur) clearTimeout(minuteur);
  }
}

export function meteoMontreRoute(router: Router, p: {
  options: () => MeteoMontreOptions | undefined;
  now: () => number;
  nom: (req: Request) => string;
  cle: (req: Request) => string;
  log: (line: string) => void;
}): void {
  const vus = new Map<string, number[]>();
  const permis = (cle: string) => {
    const t = p.now();
    const l = (vus.get(cle) ?? []).filter((x) => t - x < 60_000);
    if (vus.size > 1000) vus.clear();
    if (l.length >= PAR_MINUTE) { vus.set(cle, l); return false; }
    l.push(t);
    vus.set(cle, l);
    return true;
  };

  router.get("/montre/meteo", async (req, res) => {
    const o = p.options();
    if (!o) return void erreur(res, 503, "non réglé");
    if (!permis(p.cle(req))) return void erreur(res, 429, "too soon");
    const la = req.query.lat, lo = req.query.lon;
    let lat: number, lon: number;
    if (la === undefined && lo === undefined) {
      let m: { lat: number; lon: number } | undefined;
      try {
        m = o.maison ? await avant(o.maison(), METEO_MONTRE_DELAI_MS) : undefined;
      } catch {
        m = undefined;
      }
      if (!m || !Number.isFinite(m.lat) || !Number.isFinite(m.lon) || Math.abs(m.lat) > 90 || Math.abs(m.lon) > 180) return void erreur(res, 404, "position inconnue");
      lat = m.lat; lon = m.lon;
    } else {
      if (typeof la !== "string" || typeof lo !== "string" || !NOMBRE.test(la) || !NOMBRE.test(lo)) return void erreur(res, 400, "requête refusée");
      lat = Number(la); lon = Number(lo);
      if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return void erreur(res, 400, "requête refusée");
    }
    let meteo: MeteoMontre | null | undefined;
    try {
      meteo = o.prevision ? await avant(o.prevision(centieme(lat), centieme(lon)), METEO_MONTRE_DELAI_MS) : undefined;
    } catch {
      meteo = undefined;
    }
    if (!meteo) {
      p.log(`[montre] ${p.nom(req)} : météo indisponible`);
      return void erreur(res, 503, "météo indisponible");
    }
    res.json({ lieu: meteo.lieu, t: meteo.t, maintenant: meteo.maintenant, heures: meteo.heures, jours: meteo.jours });
  });
}
