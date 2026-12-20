/**
 * L'écran « Les API d'Igor » (croquis 146 ; conception `architecture/2026-12-19-api-peages-fin-de-trajet-plein.md`
 * § 1 dans l'atelier), sur la porte des applications :
 *
 *   GET  /api        → {v: 1, apis: [{id, nom, ou, present, fonctions: [{nom, active}], essai: {ok, ms, detail, a} | null}]}
 *                      aucun appel extérieur (la présence des clés de la carte est lue chez igor-geo, sans essai)
 *   POST /api/essai  → la même forme, après un essai gratuit de chaque API présente, en parallèle, 8 s chacun
 *                      (6 par heure par appareil, 429 `too soon`)
 *
 * Droit : le téléphone administrateur de son propriétaire (`admin` avec `owner`, et, `proprietaire` réglé,
 * l'appareil du propriétaire d'Igor), sinon 403 `not allowed`. `detail` est une phrase fermée (`DETAILS`) :
 * jamais le texte d'un fournisseur, une clé ni une adresse. Le dernier essai est gardé en mémoire seulement.
 */
import type { Request, Response, Router } from "express";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { GeoRelay } from "./geo-relay.js";

export type OuApi = "reglages" | "carte" | "maison";
export interface DefApi { id: string; nom: string; ou: OuApi; fonctions: readonly string[] }

/** La table unique : chaque API, où se règle sa clé, et ce qu'elle allume. */
export const API_CATALOGUE: readonly DefApi[] = [
  { id: "mistral", nom: "Mistral", ou: "reglages", fonctions: ["Recherche sur le web", "Voix d'Igor", "Transcription", "Documents scannés", "Mode dégradé des appareils"] },
  { id: "local", nom: "Modèle local", ou: "reglages", fonctions: ["Les ordres à la voix (Assist)"] },
  { id: "acrcloud", nom: "ACRCloud", ou: "reglages", fonctions: ["C'est quoi cette chanson ?"] },
  { id: "agenda", nom: "Nextcloud (agenda)", ou: "reglages", fonctions: ["Agenda partagé avec Nextcloud"] },
  { id: "mapbox", nom: "Mapbox", ou: "carte", fonctions: ["Fonds de carte", "Relief 3D", "Image du tracé des trajets"] },
  { id: "tomtom", nom: "TomTom", ou: "carte", fonctions: ["Trafic", "Itinéraires", "Limites de vitesse", "Plaque de rue"] },
  { id: "here", nom: "HERE", ou: "carte", fonctions: ["Prix de chaque péage", "Météo de la voiture"] },
  { id: "foursquare", nom: "Foursquare", ou: "carte", fonctions: ["Notes et horaires des lieux"] },
  { id: "prim", nom: "PRIM", ou: "carte", fonctions: ["Transports d'Île-de-France"] },
  { id: "sncf", nom: "SNCF", ou: "carte", fonctions: ["Trains"] },
  { id: "meteofrance", nom: "Météo-France", ou: "carte", fonctions: ["Vigilance hors de la maison"] },
  { id: "nextcloud", nom: "Nextcloud (photos)", ou: "carte", fonctions: ["Photos sur la carte"] },
  { id: "homeassistant", nom: "Home Assistant", ou: "maison", fonctions: ["La maison", "Carnet de la voiture", "Le plein"] },
  { id: "son", nom: "Son de la maison", ou: "maison", fonctions: ["Volume et Bluetooth"] },
  { id: "searxng", nom: "SearXNG", ou: "maison", fonctions: ["Recherche sans clé"] },
];

/** Les seules phrases que `detail` peut porter (plus « HTTP n »). */
export const DETAILS = ["OK", "clé refusée (401)", "clé refusée (403)", "quota dépassé (429)", "injoignable", "délai dépassé", "réponse illisible", "non essayé", "absente"] as const;
const HTTP_N = /^HTTP [1-5]\d\d$/;
export const detailSur = (d: unknown): string => (typeof d === "string" && ((DETAILS as readonly string[]).includes(d) || HTTP_N.test(d)) ? d : "réponse illisible");

export const ESSAI_MS = 8_000;
export const ESSAIS_PAR_HEURE = 6;
const MISTRAL_MODELES = "https://api.mistral.ai/v1/models";

export interface Essai { ok: boolean | null; ms: number | null; detail: string; a: number }
export interface ApiVue { id: string; nom: string; ou: OuApi; present: boolean; fonctions: Array<{ nom: string; active: boolean }>; essai: Essai | null }

export interface ApisDeps {
  geo?: Pick<GeoRelay, "internal" | "enabled">;
  ha?: { states(): Promise<unknown[]> };
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  proprietaire?: () => string | undefined;
  now?: () => number;
  log: (line: string) => void;
}

const reglee = (v: string | undefined) => typeof v === "string" && v.trim() !== "";

export function motHttp(status: number): string {
  if (status === 200) return "OK";
  if (status === 401 || status === 403) return `clé refusée (${status})`;
  if (status === 429) return "quota dépassé (429)";
  return `HTTP ${status}`;
}

/** Les API du cœur présentes, d'après l'environnement (jamais une valeur lue au-delà de « réglée »). */
export function presencesCoeur(env: Record<string, string | undefined>): Record<string, boolean> {
  return {
    mistral: reglee(env.MISTRAL_API_KEY),
    local: reglee(env.LOCAL_LLM_URL),
    acrcloud: reglee(env.ACRCLOUD_ACCESS_KEY) && reglee(env.ACRCLOUD_ACCESS_SECRET),
    agenda: reglee(env.AGENDA_NEXTCLOUD_PASSWORD),
    homeassistant: reglee(env.HA_URL) && reglee(env.HA_TOKEN),
    son: reglee(env.SON_URL) && reglee(env.SON_API_TOKEN),
    searxng: reglee(env.SEARXNG_URL),
  };
}

/** Les clés de la carte présentes, d'après la liste d'igor-geo (`set` seulement). */
export function presencesCarte(keys: Array<{ name: string; set: boolean }>): Record<string, boolean> {
  const s = (n: string) => keys.some((k) => k.name === n && k.set === true);
  return {
    mapbox: s("mapbox_token") || s("mapbox_public_token"),
    tomtom: s("traffic_key"), here: s("here_key"), foursquare: s("foursquare_key"), prim: s("prim_key"),
    sncf: s("sncf_key"), meteofrance: s("meteofrance_key"),
    nextcloud: s("nextcloud_url") && s("nextcloud_user") && s("nextcloud_password"),
  };
}

/** La vue d'une API : une fonction est active si l'API est présente et que son dernier essai n'a pas échoué. */
export function vueApi(def: DefApi, present: boolean, essai: Essai | null): ApiVue {
  const active = present && essai?.ok !== false;
  return { id: def.id, nom: def.nom, ou: def.ou, present, fonctions: def.fonctions.map((nom) => ({ nom, active })), essai: present ? essai : null };
}

export class ApisIgor {
  private readonly essais = new Map<string, Essai>();
  private readonly now: () => number;
  constructor(private readonly deps: ApisDeps) { this.now = deps.now ?? Date.now; }

  private env() { return this.deps.env ?? process.env; }

  private async clesCarte(who: string): Promise<Array<{ name: string; set: boolean }>> {
    if (!this.deps.geo?.enabled) return [];
    try {
      const r = await this.deps.geo.internal("GET", "/geo/internal/keys", who);
      const b = r.body as { ok?: unknown; keys?: unknown } | undefined;
      if (r.status !== 200 || b?.ok !== true || !Array.isArray(b.keys)) return [];
      return (b.keys as Array<Record<string, unknown>>).filter((k) => k && typeof k.name === "string").map((k) => ({ name: k.name as string, set: k.set === true }));
    } catch {
      return [];
    }
  }

  async etat(who: string): Promise<{ v: 1; apis: ApiVue[] }> {
    const p = { ...presencesCoeur(this.env()), ...presencesCarte(await this.clesCarte(who)) };
    return { v: 1, apis: API_CATALOGUE.map((d) => vueApi(d, p[d.id] === true, this.essais.get(d.id) ?? null)) };
  }

  private async mesure(f: () => Promise<number | "ok">): Promise<Omit<Essai, "a">> {
    const t0 = this.now();
    try {
      const r = await Promise.race([
        f(),
        new Promise<never>((_, ko) => { setTimeout(() => ko(new Error("délai")), ESSAI_MS).unref?.(); }),
      ]);
      const ms = Math.max(0, this.now() - t0);
      if (r === "ok") return { ok: true, ms, detail: "OK" };
      return { ok: r === 200, ms, detail: motHttp(r) };
    } catch (e) {
      return { ok: false, ms: null, detail: e instanceof Error && e.message === "délai" ? "délai dépassé" : "injoignable" };
    }
  }

  /** Les essais gratuits, en parallèle ; ceux qu'on ne sait pas faire gratuitement restent « non essayé ». */
  async essayer(who: string): Promise<{ v: 1; apis: ApiVue[] }> {
    const env = this.env();
    const coeur = presencesCoeur(env);
    const f = this.deps.fetch ?? fetch;
    const a = this.now();
    const taches: Array<Promise<void>> = [];
    const poser = (id: string, e: Omit<Essai, "a">) => { this.essais.set(id, { ...e, detail: detailSur(e.detail), a }); };
    if (coeur.mistral) {
      taches.push(this.mesure(async () => {
        const r = await f(MISTRAL_MODELES, { headers: { Authorization: `Bearer ${env.MISTRAL_API_KEY!.trim()}` }, redirect: "error", signal: AbortSignal.timeout(ESSAI_MS) });
        await r.body?.cancel().catch(() => undefined);
        return r.status;
      }).then((e) => poser("mistral", e)));
    }
    if (coeur.homeassistant && this.deps.ha) {
      const ha = this.deps.ha;
      taches.push(this.mesure(async () => {
        const s = await ha.states();
        if (!Array.isArray(s)) throw new Error("illisible");
        return "ok" as const;
      }).then((e) => poser("homeassistant", e)));
    }
    for (const id of ["local", "acrcloud", "agenda", "son", "searxng"]) {
      if (coeur[id]) poser(id, { ok: null, ms: null, detail: "non essayé" });
    }
    if (this.deps.geo?.enabled) {
      const geo = this.deps.geo;
      taches.push((async () => {
        try {
          const r = await geo.internal("GET", "/geo/internal/keys/test", who);
          const b = r.body as { ok?: unknown; apis?: unknown } | undefined;
          if (r.status !== 200 || b?.ok !== true || !b.apis || typeof b.apis !== "object") return;
          for (const d of API_CATALOGUE.filter((x) => x.ou === "carte")) {
            const e = (b.apis as Record<string, Record<string, unknown> | undefined>)[d.id];
            if (!e || e.present !== true) { this.essais.delete(d.id); continue; }
            poser(d.id, {
              ok: typeof e.ok === "boolean" ? e.ok : null,
              ms: typeof e.ms === "number" && Number.isFinite(e.ms) && e.ms >= 0 ? Math.round(e.ms) : null,
              detail: typeof e.detail === "string" ? e.detail : "réponse illisible",
            });
          }
        } catch {
          // igor-geo ne répond pas : les clés de la carte gardent leur dernier essai.
        }
      })());
    }
    await Promise.all(taches);
    return this.etat(who);
  }
}

type Signe = Request & { device?: Device; role?: Role };

export function mountApisIgor(router: Router, apis: ApisIgor, deps: Pick<ApisDeps, "proprietaire" | "now" | "log">): void {
  const now = deps.now ?? Date.now;
  const fenetres = new Map<string, number[]>();
  const droit = (req: Signe, res: Response): Device | undefined => {
    res.setHeader("Cache-Control", "no-store");
    const d = req.device, role = req.role;
    const proprio = deps.proprietaire?.();
    if (d && role?.admin && d.owner && (!proprio || d.owner === proprio)) return d;
    deps.log(`[api] ${d?.id ?? "?"} (${role?.name ?? "?"}) : REFUSÉ (Les API d'Igor)`);
    res.status(403).json({ ok: false, error: "not allowed" });
    return undefined;
  };
  router.get("/api", async (req: Signe, res: Response) => {
    const d = droit(req, res);
    if (!d) return;
    res.json(await apis.etat(`device:${d.id}|${req.role!.name}`));
  });
  router.post("/api/essai", async (req: Signe, res: Response) => {
    const d = droit(req, res);
    if (!d) return;
    const t = now();
    const vus = (fenetres.get(d.id) ?? []).filter((x) => t - x < 3_600_000 && x <= t);
    if (vus.length >= ESSAIS_PAR_HEURE) { fenetres.set(d.id, vus); return void res.status(429).json({ ok: false, error: "too soon" }); }
    vus.push(t);
    fenetres.set(d.id, vus);
    const r = await apis.essayer(`device:${d.id}|${req.role!.name}`);
    const ko = r.apis.filter((x) => x.essai?.ok === false).length;
    deps.log(`[api] ${d.id} : essai des API (${ko} en échec)`);
    res.json(r);
  });
}
