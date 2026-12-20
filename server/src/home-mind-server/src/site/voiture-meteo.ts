/**
 * La météo là où est la voiture, pour le carnet de l'autoradio (`GET /site/app/voiture/carnet`,
 * site/app-voiture.ts) : demandée à igor-geo (`GET /geo/weather/car`) par une question du site
 * lui-même (niveau « site », au-dessus de « tout » : igor-geo y connaît la voiture).
 *
 * Jamais bloquante : igor-geo absent, sans météo (ni HERE ni Open-Meteo), en panne ou plus lent que 2 s donne `null`,
 * et le carnet répond quand même. Une réponse est gardée 2 minutes (la voiture roule), un échec 1 minute (pour ne
 * pas faire attendre 2 s chaque lecture du carnet tant qu'igor-geo ne répond pas). Seuls la
 * température, la condition et « bientôt » sortent d'ici : ni le lieu, ni la position.
 */
import type { GeoRelay } from "./geo-relay.js";

export interface MeteoVoiture {
  /** En °C, arrondie. */
  temp: number | null;
  /** Au vocabulaire de Home Assistant : « cloudy », « rainy », « partlycloudy »… */
  condition: string | null;
  /** « pluie vers 15 h », ou une chaîne vide. */
  bientot: string;
}

export const METEO_DELAI_MS = 2000;
export const METEO_GARDE_MS = 2 * 60_000;
export const METEO_ECHEC_MS = 60_000;
const CONDITION = /^[a-z][a-z-]{0,29}$/;
const CONTROLE = /[\u0000-\u001F\u007F-\u009F]/;

/** Ce qu'igor-geo a répondu, réduit aux trois champs du contrat ; null si rien n'y est lisible. */
function lire(status: number, body: unknown): MeteoVoiture | null {
  if (status !== 200 || !body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (b.ok !== true) return null;
  const t = b.temperature;
  const temp = typeof t === "number" && Number.isFinite(t) && t >= -90 && t <= 70 ? Math.round(t) + 0 : null;
  const condition = typeof b.condition === "string" && CONDITION.test(b.condition) ? b.condition : null;
  if (temp === null && condition === null) return null;
  const p = b.prochainement;
  const bientot = typeof p === "string" && Array.from(p).length <= 60 && !CONTROLE.test(p) ? p : "";
  return { temp, condition, bientot };
}

export interface MeteoVoitureOptions { now?: () => number; delaiMs?: number }

/** La météo de la voiture, gardée en mémoire ; ne lève jamais. */
export function meteoVoiture(geo: Pick<GeoRelay, "enabled" | "internal"> | undefined, options: MeteoVoitureOptions = {}): () => Promise<MeteoVoiture | null> {
  const now = options.now ?? Date.now;
  const delai = options.delaiMs ?? METEO_DELAI_MS;
  let garde: { at: number; pour: number; meteo: MeteoVoiture | null } | undefined;
  let enCours: Promise<MeteoVoiture | null> | undefined;
  const demande = async (): Promise<MeteoVoiture | null> => {
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    let meteo: MeteoVoiture | null = null;
    try {
      const reponse = geo!.internal("GET", "/geo/weather/car", "site:voiture");
      // Passé le délai, la réponse d'igor-geo n'est plus attendue (elle est laissée finir, sans effet).
      reponse.catch(() => {});
      const r = await Promise.race([reponse, new Promise<undefined>((resolve) => { minuteur = setTimeout(() => resolve(undefined), delai); minuteur.unref?.(); })]);
      meteo = r ? lire(r.status, r.body) : null;
    } catch {
      meteo = null;
    } finally {
      if (minuteur) clearTimeout(minuteur);
    }
    garde = { at: now(), pour: meteo ? METEO_GARDE_MS : METEO_ECHEC_MS, meteo };
    return meteo;
  };
  return async () => {
    if (!geo?.enabled) return null;
    const t = now();
    if (garde && t >= garde.at && t - garde.at < garde.pour) return garde.meteo;
    enCours ??= demande().finally(() => { enCours = undefined; });
    return enCours;
  };
}
