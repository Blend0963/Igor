/**
 * Le son de la maison depuis Igor (contrat du 12 décembre 2026, § 2), sur les deux portes du site
 * (`coeur.monter`) et sur la porte du mur (`/site/app/mur/api/son…`, site/mur-branchement.ts) :
 *
 *   GET  /son                                          → Etat (son/client.ts)
 *   POST /son/volume    {cible: general|tele|igor, volume: 0..100}  → Etat
 *   POST /son/muet      {muet: bool}                    → Etat
 *   POST /son/bluetooth {action: allumer|eteindre|appairer|deconnecter|casque|enceintes|rechercher|musique}
 *                       {action: connecter|appairer|deconnecter|oublier, appareil: adresse Bluetooth}
 *                       | {action: "connecter", appareil: "AA:BB:CC:DD:EE:FF"} → Etat
 *
 * Corps zod stricts (400), 1 Ko au plus (413). Droit : un rôle qui a `son` (le rôle EFFECTIF : une tablette
 * dont la clé est retirée a son rôle verrouillé, donc rien), ou, au navigateur, le propriétaire d'Igor ; un
 * rôle d'appareil n'arrive à la porte « site » que par celle du mur, et seulement s'il est `wall` avec `son`.
 * `X-Igor-Site` sur les gestes du navigateur (400). 60 demandes par minute par appareil ou personne (429).
 * Erreurs `{ok: false, error}` : 503 `son non réglé`, 502 `son injoignable`. Réponses `Cache-Control: no-store`.
 * Le journal dit qui, l'action et le résultat ; jamais le jeton ni l'adresse.
 */
import { json, type Request, type Response, type Router } from "express";
import { z } from "zod";
import { corpsDe, type PorteCoeur } from "../site/coeur-acces.js";
import type { Device } from "../site/devices.js";
import type { Identity, Role } from "../site/roles.js";
import { PhraseQuota } from "../llm/phrase.js";
import { ACTIONS_APPAREIL, ACTIONS_BLUETOOTH, CIBLES, MAC_BLUETOOTH, clientDepuisEnv, type Cible, type ClientSon, type EtatSon } from "./client.js";

export const SON_PAR_MINUTE = 60;
const SON_PAR_JOUR = 20_000;
export const SON_CORPS_MAX = 1024;

/** Ce dont les routes ont besoin du client (son/client.ts). */
export type ClientSonRoutes = Pick<ClientSon, "etat" | "volume" | "muet" | "bluetooth">;

export interface SonRoutesDeps {
  /** Le client, relu à chaque demande (réglages à chaud) ; undefined : le son n'est pas réglé. */
  client?: () => ClientSonRoutes | undefined;
  proprietaire: () => string | undefined;
  log: (l: string) => void;
  now?: () => number;
  /** Essais : un quota plus court. */
  parMinute?: number;
}

type Demande = Request & { who?: Identity; role?: Role; device?: Device };

const erreur = (res: Response, status: number, mot: string) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json({ ok: false, error: mot });
};

/** Le rôle a-t-il droit au son à cette porte ? `{qui, cle}`, ou undefined quand le refus est parti. */
export function droitSon(req: Request, res: Response, porte: PorteCoeur, proprietaire: string | undefined, log: (l: string) => void): { qui: string; cle: string } | undefined {
  const r = req as Demande;
  if (porte === "site") {
    if (!r.who || !r.role) {
      erreur(res, 401, "not signed in");
      return undefined;
    }
    const personne = r.who.user;
    // Un rôle d'appareil ici ne peut venir que de la porte du mur (sa session) : `wall` et `son`.
    const permis = r.role.device ? r.role.wall === true && r.role.son : r.role.son || (!!proprietaire && personne === proprietaire);
    if (!permis) {
      log(`[son] ${personne} (${r.role.name}): REFUSED`);
      erreur(res, 403, "not allowed");
      return undefined;
    }
    if (req.method !== "GET" && req.method !== "HEAD" && req.headers["x-igor-site"] !== "1") {
      erreur(res, 400, "missing X-Igor-Site");
      return undefined;
    }
    return { qui: personne, cle: `personne:${personne}` };
  }
  const d = r.device;
  if (!d || !r.role || !r.role.son) {
    log(`[son] ${d?.id ?? "?"} (${r.role?.name ?? "?"}): REFUSED`);
    erreur(res, 403, "not allowed");
    return undefined;
  }
  return { qui: `« ${d.name} » (${r.role.name})`, cle: `appareil:${d.id}` };
}

const volumeSchema = z.object({ cible: z.enum(CIBLES as [string, ...string[]]), volume: z.number().finite().min(0).max(100) }).strict();
const muetSchema = z.object({ muet: z.boolean() }).strict();
const bluetoothSchema = z.union([
  z.object({ action: z.enum(ACTIONS_BLUETOOTH as [string, ...string[]]) }).strict(),
  z.object({ action: z.enum(ACTIONS_APPAREIL as [string, ...string[]]), appareil: z.string().regex(MAC_BLUETOOTH) }).strict(),
]);

export function mountSon(router: Router, deps: SonRoutesDeps, porte: PorteCoeur): void {
  const log = deps.log;
  const quota = new PhraseQuota(deps.now ?? Date.now, deps.parMinute ?? SON_PAR_MINUTE, SON_PAR_JOUR);
  const client = deps.client ?? (() => clientDepuisEnv());
  if (porte === "site") router.use("/son", json({ limit: SON_CORPS_MAX }));

  const prendre = (req: Request, res: Response) => {
    const q = droitSon(req, res, porte, deps.proprietaire(), log);
    if (!q) return undefined;
    if (!quota.take(q.cle)) {
      erreur(res, 429, "too soon");
      return undefined;
    }
    return q;
  };

  /** Le corps lu par `schema`, ou undefined (la réponse est partie). */
  const corps = <T>(req: Request, res: Response, schema: z.ZodType<T>): T | undefined => {
    if (Buffer.isBuffer(req.body) && req.body.length > SON_CORPS_MAX) {
      erreur(res, 413, "too large");
      return undefined;
    }
    const lu = schema.safeParse(corpsDe(req));
    if (!lu.success) {
      erreur(res, 400, "requête refusée");
      return undefined;
    }
    return lu.data;
  };

  const faire = async (res: Response, qui: string, action: string, appel: (c: ClientSonRoutes) => Promise<EtatSon>) => {
    const c = client();
    if (!c) {
      log(`[son] ${qui} : ${action} : non réglé`);
      return erreur(res, 503, "son non réglé");
    }
    let etat: EtatSon;
    try {
      etat = await appel(c);
    } catch {
      log(`[son] ${qui} : ${action} : injoignable`);
      return erreur(res, 502, "son injoignable");
    }
    if (action !== "lecture") log(`[son] ${qui} : ${action} : ok`);
    res.setHeader("Cache-Control", "no-store");
    res.json(etat);
  };

  router.get("/son", async (req, res) => {
    const q = prendre(req, res);
    if (q) await faire(res, q.qui, "lecture", (c) => c.etat());
  });

  router.post("/son/volume", async (req, res) => {
    const q = prendre(req, res);
    if (!q) return;
    const b = corps(req, res, volumeSchema);
    if (!b) return;
    const v = Math.round(b.volume);
    await faire(res, q.qui, `volume ${b.cible} ${v}`, (c) => c.volume(b.cible as Cible, v));
  });

  router.post("/son/muet", async (req, res) => {
    const q = prendre(req, res);
    if (!q) return;
    const b = corps(req, res, muetSchema);
    if (b) await faire(res, q.qui, `muet ${b.muet}`, (c) => c.muet(b.muet));
  });

  router.post("/son/bluetooth", async (req, res) => {
    const q = prendre(req, res);
    if (!q) return;
    const b = corps(req, res, bluetoothSchema);
    if (!b) return;
    const appareil = "appareil" in b ? b.appareil : undefined;
    await faire(res, q.qui, `bluetooth ${b.action}`, (c) => c.bluetooth(b.action as "allumer", appareil));
  });
}
