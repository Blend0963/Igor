/**
 * Le lieu touché sur la carte : quelques mots d'Igor, s'il a quelque chose à dire.
 *
 *   POST /site/app/igor/lieu   (appareils, porte signée)        → appLieuRoutes
 *   POST /site/api/igor/lieu   (navigateur, derrière le portail) → siteLieuRoutes
 *
 * Même droit que /igor/phrase sur chaque porte (un rôle qui parle ; pour un appareil,
 * quelqu'un qui en répond ; pour le navigateur, l'en-tête X-Igor-Site), même quota.
 * Le travail est dans llm/phrase-lieu.ts ; ici, seulement qui demande et la réponse HTTP.
 *
 * Le contrat est celui de llm/phrase-lieu.ts ; les refus propres aux portes :
 *   403 {"ok":false,"error":"not allowed"}      le rôle ne parle pas à Igor, ou personne ne répond de l'appareil
 *   400 {"ok":false,"error":"requête refusée"}  (navigateur) sans l'en-tête X-Igor-Site, corps illisible ou trop gros
 *   503 {"ok":false,"error":"non réglé"}        le serveur n'a pas de modèle
 * Qui demande est dit par la porte, jamais par le corps : un appareil qui n'est ni
 * administrateur (le téléphone) ni la voiture est partagé (la tablette) ; au navigateur,
 * un rôle d'écran (un rôle qui nomme des comptes par `users` : le mur) est partagé, que
 * le compte y soit nommé ou qu'il le tienne d'un groupe. Le niveau de carte du rôle suit.
 * Le journal dit qui et le statut, jamais le lieu ni la phrase.
 *
 * Le branchement (lot S0) :
 * - app-router.ts lit le corps de /igor/lieu jusqu'à `LIEU_BODY_LIMIT` puis appelle
 *   `appLieuRoutes(router, { lieu: options.lieu, log, bodyOf })` ; `req.device` et `req.role`
 *   sont posés par la porte (voir app-devices.ts) ;
 * - router.ts appelle `siteLieuRoutes(router, { lieu: options.lieu, log })` AVANT toute lecture
 *   du corps : la route pose elle-même `json({ limit })` ; `req.who` et `req.role` sont posés
 *   par le routeur (voir devices-admin.ts).
 * Un site ancien, qui n'a pas ces routes, répond 404 : l'application et la carte reprennent alors /igor/phrase.
 */
import { json, type NextFunction, type Request, type Response, type Router } from "express";
import type { LieuDemandeur, PhraseLieu } from "../llm/phrase-lieu.js";
import type { Device } from "./devices.js";
import type { Identity, Role } from "./roles.js";

/** Le corps de /site/app/igor/lieu, en octets, au plus (la porte le lit avant la signature). */
export const LIEU_BODY_LIMIT = 16 * 1024;

export interface AppLieuDeps {
  /** Sans elle (pas de modèle), la route répond 503. */
  lieu?: PhraseLieu;
  log: (line: string) => void;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
}

export interface SiteLieuDeps {
  lieu?: PhraseLieu;
  log: (line: string) => void;
}

type Signed = Request & { device?: Device; role?: Role };
type Asked = Request & { who?: Identity; role?: Role };

/** Un appareil : la voiture a la phrase courte ; ni téléphone ni voiture, il est partagé. */
export function demandeurAppareil(device: Device, role: Role): LieuDemandeur {
  const partage = !(role.admin || role.vehicle);
  return { cle: `device:${device.id}`, partage, court: role.vehicle, carte: role.geo, ...(!partage && device.owner ? { personne: device.owner } : {}) };
}

/**
 * Le navigateur : un rôle d'écran (il nomme des comptes : le mur) est partagé, même pour un compte
 * qui le tient d'un groupe ; sinon, la personne connectée. Un rôle donné seulement par des groupes
 * reste celui d'une personne : les rôles ne savent pas dire autrement qu'un compte est un écran.
 */
export function demandeurNavigateur(who: Identity, role: Role): LieuDemandeur {
  const partage = role.users.length > 0;
  return { cle: `user:${who.user}`, partage, court: false, carte: role.geo, ...(partage ? {} : { personne: who.user }) };
}

/** POST /igor/lieu sur la porte des applications. */
export function appLieuRoutes(router: Router, deps: AppLieuDeps): void {
  router.post("/igor/lieu", async (req: Signed, res: Response) => {
    const d = req.device!;
    const role = req.role!;
    if (!role.talk || !d.owner) {
      res.status(403).json({ ok: false, error: "not allowed" });
      return;
    }
    if (!deps.lieu) {
      res.status(503).json({ ok: false, error: "non réglé" });
      return;
    }
    const said = await deps.lieu(deps.bodyOf(req), demandeurAppareil(d, role));
    // Ni le lieu ni la phrase dans le journal.
    deps.log(`[app] ${d.id} (${role.name}): lieu ${said.status}`);
    res.status(said.status).json(said.body);
  });
}

/** POST /igor/lieu sur le routeur du navigateur. */
export function siteLieuRoutes(router: Router, deps: SiteLieuDeps): void {
  const lire = json({ limit: LIEU_BODY_LIMIT });
  router.post(
    "/igor/lieu",
    // Le droit d'abord, le corps ensuite : rien n'est lu pour qui n'a pas le droit.
    (req: Asked, res: Response, next: NextFunction) => {
      if (req.headers["x-igor-site"] !== "1") {
        res.status(400).json({ ok: false, error: "requête refusée" });
        return;
      }
      if (!req.role!.talk) {
        res.status(403).json({ ok: false, error: "not allowed" });
        return;
      }
      if (!deps.lieu) {
        res.status(503).json({ ok: false, error: "non réglé" });
        return;
      }
      lire(req, res, (err?: unknown) => {
        if (err) res.status(400).json({ ok: false, error: "requête refusée" });
        else next();
      });
    },
    async (req: Asked, res: Response) => {
      const said = await deps.lieu!(req.body, demandeurNavigateur(req.who!, req.role!));
      deps.log(`[site] ${req.who!.user} (${req.role!.name}): lieu ${said.status}`);
      res.status(said.status).json(said.body);
    }
  );
}
