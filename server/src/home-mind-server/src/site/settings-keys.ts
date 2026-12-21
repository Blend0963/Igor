/**
 * « Réglages d'Igor », rubrique « Clés des services » : les clés de la carte et des
 * services qu'igor-geo garde dans son geo.env (Mapbox, TomTom, HERE, Foursquare,
 * PRIM, SNCF, Nextcloud ; la clé Tavily est retirée). Le site ne les garde pas : il vérifie le droit,
 * relaie à igor-geo au niveau « site » (GeoRelay.internal, jamais un chemin ouvert
 * au dehors) et trace le geste.
 *
 * Navigateur (routeur des personnes, derrière le portail ; même droit que la page
 * « Appareils » : la page « appareils » et un rôle qui n'est pas un appareil) :
 *   GET    /site/api/reglages/cles          { ok, keys: [{ name, label, group, set }] }
 *   PUT    /site/api/reglages/cles/:name    { value } → { ok, name, set }   (X-Igor-Site exigé)
 *   DELETE /site/api/reglages/cles/:name    → { ok, name, set: false }       (X-Igor-Site exigé)
 * Appareil signé (site/app-router.ts), rôle `admin` seulement :
 *   GET    /site/app/reglages/cles
 *   POST   /site/app/reglages/cles          { name, value | null } (null ou "" efface)
 * Et, au même droit, en lecture seule : GET …/reglages/overpass (site/overpass-etat.ts).
 *
 * Les clés sont écrites, jamais relues : aucune réponse ni aucune ligne du journal ne
 * porte une valeur, un morceau de valeur ou sa longueur. Chaque changement est noté
 * (« clé TomTom remplacée par … depuis le site ») et signalé dans Home Assistant.
 */
import { json, Router, type NextFunction, type Request, type Response } from "express";
import type { GeoRelay } from "./geo-relay.js";
import { etatOverpass } from "./overpass-etat.js";
import type { HaGate } from "./router.js";
import type { Identity, Role } from "./roles.js";
import type { Device } from "./devices.js";

/** La liste fermée (celle d'igor-geo), avec le nom court que disent le journal et Home Assistant. */
export const KEY_NAMES: Readonly<Record<string, string>> = {
  mapbox_public_token: "Mapbox (jeton public)",
  mapbox_token: "Mapbox (jeton secret)",
  traffic_key: "TomTom",
  here_key: "HERE",
  foursquare_key: "Foursquare",
  prim_key: "PRIM",
  sncf_key: "SNCF",
  meteofrance_key: "Météo-France",
  nextcloud_url: "Nextcloud (adresse)",
  nextcloud_user: "Nextcloud (utilisateur)",
  nextcloud_password: "Nextcloud (mot de passe d'application)",
  nextcloud_photos: "Nextcloud (dossier des photos)",
};
/** Le plus grand corps accepté (une clé fait au plus 512 caractères). */
export const KEYS_MAX_BODY = 2048;
export const KEY_MAX = 512;

const known = (name: unknown): name is string => typeof name === "string" && Object.prototype.hasOwnProperty.call(KEY_NAMES, name);

type Answer = { status: number; body: Record<string, unknown> };
const refused = (status: number, error: string): Answer => ({ status, body: { ok: false, error } });

export interface KeysDeps {
  relay?: GeoRelay;
  ha?: Pick<HaGate, "call">;
  /** Le propriétaire d'Igor : un appel venu du mur n'est reçu que de lui (et seulement s'il est posé). */
  proprietaire?: () => string | undefined;
  log: (line: string) => void;
}

/** La liste, telle qu'igor-geo la donne, reprise champ par champ (rien d'autre ne passe). */
export async function listKeys(deps: KeysDeps, who: string): Promise<Answer> {
  if (!deps.relay?.enabled) return refused(503, "carte indisponible");
  let got: { status: number; body: unknown };
  try {
    got = await deps.relay.internal("GET", "/geo/internal/keys", who);
  } catch {
    return refused(502, "igor-geo ne répond pas");
  }
  const b = got.body as { ok?: unknown; keys?: unknown } | undefined;
  if (got.status !== 200 || b?.ok !== true || !Array.isArray(b.keys)) return refused(502, "igor-geo n'a pas donné la liste des clés");
  const keys = (b.keys as Array<Record<string, unknown>>)
    .filter((k) => k && known(k.name))
    .map((k) => ({
      name: k.name as string,
      label: typeof k.label === "string" ? k.label.slice(0, 200) : KEY_NAMES[k.name as string],
      group: typeof k.group === "string" ? k.group.slice(0, 40) : "",
      set: k.set === true,
    }));
  return { status: 200, body: { ok: true, keys } };
}

/**
 * Remplace (`value` texte) ou efface (`value` null ou "") une clé, puis le note :
 * `actor` dit qui (« camille », « « Téléphone » (camille) »), `from` d'où (« le site », « le téléphone »).
 */
export async function changeKey(deps: KeysDeps, name: unknown, value: unknown, who: string, actor: string, from: string, prefix: string): Promise<Answer> {
  if (!known(name)) return refused(404, "clé inconnue");
  if (value !== null && typeof value !== "string") return refused(400, "la valeur doit être un texte");
  if (typeof value === "string" && value.length > KEY_MAX) return refused(400, `valeur trop longue (au plus ${KEY_MAX} caractères)`);
  if (!deps.relay?.enabled) return refused(503, "carte indisponible");
  let got: { status: number; body: unknown };
  try {
    got = await deps.relay.internal("POST", "/geo/internal/keys", who, { name, value });
  } catch {
    return refused(502, "igor-geo ne répond pas");
  }
  const b = (got.body ?? {}) as { ok?: unknown; set?: unknown; error?: unknown };
  if (got.status === 200 && b.ok === true) {
    const set = b.set === true;
    const done = set ? "remplacée" : "effacée";
    const label = KEY_NAMES[name];
    // Jamais la valeur : le nom de la clé, qui, d'où.
    deps.log(`${prefix} clé ${label} ${done} par ${actor} depuis ${from}`);
    if (deps.ha) {
      void deps.ha.call("persistent_notification", "create", [], { title: "Igor · réglages", message: `La clé ${label} a été ${done} par ${actor} depuis ${from}.` })
        .catch(() => deps.log(`${prefix} Home Assistant n'a pas pu être prévenu (clé ${label})`));
    }
    return { status: 200, body: { ok: true, name, set } };
  }
  // Les refus d'igor-geo (valeur mal formée) sont dits tels quels : ses messages ne portent jamais la valeur.
  if ((got.status === 400 || got.status === 413) && typeof b.error === "string") return refused(got.status, b.error.slice(0, 200));
  deps.log(`${prefix} clé ${KEY_NAMES[name]} : igor-geo a répondu ${got.status}`);
  return refused(502, "igor-geo n'a pas enregistré la clé");
}

type Asked = Request & { who?: Identity; role?: Role; deMur?: boolean };

/**
 * Les routes du navigateur, montées par site/router.ts sous /reglages (après l'identification
 * du portail). Le droit est celui de la page « Appareils ».
 */
export function siteSettingsRouter(deps: KeysDeps): Router {
  const router = Router();
  router.use((req: Asked, res: Response, next: NextFunction) => {
    const role = req.role;
    const proprio = deps.proprietaire?.();
    const duMurSansDroit = req.deMur === true && (typeof proprio !== "string" || proprio !== req.who?.user);
    if (!role || !role.pages.includes("appareils") || role.device || duMurSansDroit) {
      deps.log(`[site] ${req.who?.user ?? "?"} (${role?.name ?? "?"}): REFUSED the settings`);
      res.status(403).json({ ok: false, error: "not allowed" });
      return;
    }
    // Une page du site pose cet en-tête elle-même ; le formulaire d'un autre site ne le peut pas.
    if (req.method !== "GET" && req.method !== "HEAD" && req.headers["x-igor-site"] !== "1") {
      res.status(400).json({ ok: false, error: "missing X-Igor-Site" });
      return;
    }
    next();
  });
  const who = (req: Asked) => `user:${req.who!.user}|${req.role!.name}`;
  const send = (res: Response, a: Answer) => res.status(a.status).json(a.body);

  router.get("/cles", async (req: Asked, res: Response) => send(res, await listKeys(deps, who(req))));
  // « Overpass de la maison » (site/overpass-etat.ts) : lecture seule, même droit que les clés.
  router.get("/overpass", async (req: Asked, res: Response) => {
    const a = await etatOverpass(deps.relay, who(req));
    res.status(a.status).json(a.body);
  });
  router.put("/cles/:name", json({ limit: KEYS_MAX_BODY }), async (req: Asked, res: Response) => {
    const value = (req.body as { value?: unknown } | undefined)?.value;
    if (typeof value !== "string" || !value.trim()) {
      send(res, refused(400, "valeur vide : pour retirer la clé, utilisez « Effacer »"));
      return;
    }
    send(res, await changeKey(deps, String(req.params.name), value, who(req), req.who!.user, req.deMur === true ? "le mur" : "le site", "[site]"));
  });
  router.delete("/cles/:name", async (req: Asked, res: Response) => {
    send(res, await changeKey(deps, String(req.params.name), null, who(req), req.who!.user, req.deMur === true ? "le mur" : "le site", "[site]"));
  });
  router.use((_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: "not found" });
  });
  // Un corps trop gros ou illisible : jamais la pile, jamais le corps.
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400;
    res.status(status).json({ ok: false, error: status === 413 ? "trop gros" : "requête illisible" });
  });
  return router;
}

/**
 * Les routes de l'application (site/app-router.ts, après la signature) : un appareil dont
 * le rôle a `admin`, jamais un autre (tablette, autoradio, mur). Le corps est limité à
 * KEYS_MAX_BODY par app-router.ts avant la vérification de la signature.
 */
export function appSettingsRoutes(router: Router, deps: KeysDeps & { bodyOf: (req: Request) => Record<string, unknown> | undefined }): void {
  type Signed = Request & { device?: Device; role?: Role };
  const admin = (req: Signed, res: Response): Device | undefined => {
    if (req.role?.admin && req.device) return req.device;
    deps.log(`[app] ${req.device?.id ?? "?"} (${req.role?.name ?? "?"}): REFUSED the settings (not admin)`);
    res.status(403).json({ ok: false, error: "not allowed" });
    return undefined;
  };
  router.get("/reglages/cles", async (req: Signed, res: Response) => {
    const d = admin(req, res);
    if (!d) return;
    const a = await listKeys(deps, `device:${d.id}|${req.role!.name}`);
    res.status(a.status).json(a.body);
  });
  router.get("/reglages/overpass", async (req: Signed, res: Response) => {
    const d = admin(req, res);
    if (!d) return;
    const a = await etatOverpass(deps.relay, `device:${d.id}|${req.role!.name}`);
    res.status(a.status).json(a.body);
  });
  router.post("/reglages/cles", async (req: Signed, res: Response) => {
    const d = admin(req, res);
    if (!d) return;
    const body = deps.bodyOf(req);
    if (!body || !("name" in body) || !("value" in body)) {
      res.status(400).json({ ok: false, error: "requête refusée" });
      return;
    }
    const value = typeof body.value === "string" && !body.value.trim() ? null : body.value;
    const actor = `« ${d.name} »${d.owner ? ` (${d.owner})` : ""}`;
    const a = await changeKey(deps, body.name, value, `device:${d.id}|${req.role!.name}`, actor, "le téléphone", `[app] ${d.id}:`);
    res.status(a.status).json(a.body);
  });
}
