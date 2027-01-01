/**
 * `POST /pieces/agir {jeton, confirme?}` : le toucher d'un bouton ⚡ d'une pièce (conception de la toile, § 3.3).
 * Monté sur les deux portes du site (`coeur.monter`) et sur celle du mur (`/site/app/mur/api/pieces/agir`, avant
 * son verrou : la route vérifie la clé elle-même, à chaque toucher).
 *
 * À chaque toucher, rien n'est cru de la composition :
 *   1. l'acteur : la personne du site (rôle de personne, `X-Igor-Site`), l'appareil signé, ou le mur ;
 *   2. le mur : la clé présente (`etatCle === "on"`) et son rôle effectif `wall`, sinon 403 `clé absente` ;
 *   3. le jeton : vivant, et fabriqué pour CET acteur (même porte, même appareil ou même personne), sinon
 *      404 `bouton périmé` (la même réponse dans les deux cas) ;
 *   4. le droit, recalculé maintenant : `canCall` du rôle de la personne, la portée de l'appareil
 *      (`deviceReach`, le rôle effectif), `son` pour `regler_son` ; sinon 403 `not allowed` ;
 *   5. une action lourde (site/mur/lourdes.ts : redémarrer ou arrêter une machine, couper une interface,
 *      supprimer une règle, une serrure, l'alarme, le portail, le garage) : `{ok: false, confirmer: "…?"}`
 *      et un `nonce` (30 s, lié au jeton) sans rien faire ; le même jeton renvoyé avec `confirme: true` ET ce nonce
 *      la lance (sans nonce valable : la question est reposée) ;
 *   6. le jeton est réservé dès sa lecture (deux touchers simultanés : le second répond 404), puis consommé
 *      (sauf répétable) juste avant l'action, l'action faite, les états d'après relus (ceux que l'acteur lit).
 *
 * Réponses : `{ok: true, message?, etats: [{entite, etat}]}` ; erreurs `{ok: false, error}` : 400 `requête
 * refusée`, 401, 403, 404 `bouton périmé`, 429 `too soon` (30 par minute par acteur), 502 `maison injoignable`.
 * Le journal dit qui, l'outil et le service, le résultat ; jamais les arguments ni le jeton.
 *
 * `GET /pieces/meteo?lieu=maison|zone.<id>` (mêmes portes, même quota) : la météo d'une pièce (« Réessayer »,
 * un autre lieu), lue par la météo d'Igor (pieces/resolveurs-base.ts `meteoDuLieu`) → `{etat, lieu, meteo?,
 * lieux}` ; 400 lieu mal formé, 404 lieu inconnu. Le mur l'a aussi sous `/toile/meteo`.
 */
import { NEVER } from "../site/jamais.js";
import { desarmerait } from "../llm/alarme-interrupteur.js";
import { json, type Request, type Response, type Router } from "express";
import { z } from "zod";
import type { Device } from "../site/devices.js";
import type { Identity, Role } from "../site/roles.js";
import { canCall, canRead } from "../site/roles.js";
import { corpsDe } from "../site/coeur-acces.js";
import { etatCle, type LireEtat } from "../site/mur-types.js";
import type { DeviceReach } from "../llm/device-turn.js";
import { PhraseQuota } from "../llm/phrase.js";
import { questionLourde } from "../site/mur/lourdes.js";
import { JETONS, memeActeur, type Acteur, type ActionGardee, type JetonsAction } from "./actions.js";
import { actionPermise, cibleDeLAction, executerAction, type DroitsAction } from "./agir.js";
import { OUTIL_VALEUR } from "./agir-valeur.js";
import { piecesAcces } from "./demande.js";
import { lieuxMeteo, meteoDuLieu } from "./resolveurs-base.js";
import type { EtatHa } from "./resolveurs.js";

export const AGIR_PAR_MINUTE = 30;
export const AGIR_PAR_JOUR = 3000;
export const AGIR_CORPS_MAX = 1024;
/** Ce qu'aucun bouton ne lance (le même que la porte du site, router.ts NEVER). */
const JAMAIS = NEVER;

export type PorteAgir = "site" | "app" | "mur";

export interface EtatLu {
  entity_id: string;
  state: string;
  attributes?: Record<string, unknown>;
}

export interface AgirDeps {
  ha: {
    call(domain: string, service: string, entityIds: string[], data: Record<string, unknown>): Promise<unknown>;
    states?(): Promise<EtatLu[]>;
  };
  /** La portée d'un rôle d'appareil (site/app-router.ts `deviceReach`, rôle effectif). Requis pour app et mur. */
  reachOf?: (role: Role) => Promise<DeviceReach>;
  /** L'état de la clé du mur (porte « mur »). */
  readState?: LireEtat;
  proprietaire: () => string | undefined;
  log: (l: string) => void;
  /** Le corps brut déjà lu (porte des applications). */
  bodyOf?: (req: Request) => Record<string, unknown> | undefined;
  jetons?: JetonsAction;
  now?: () => number;
}

type Demande = Request & { who?: Identity; role?: Role; device?: Device };

/** La valeur d'un jeton « avec valeur » (agir-valeur.ts) : un nombre, un préréglage ou une couleur ; bornée ensuite par le jeton. */
const valeurSchema = z.union([z.number().finite(), z.string().min(1).max(60), z.array(z.number().int().min(0).max(255)).length(3)]);
const corpsSchema = z.object({ jeton: z.string().regex(/^[A-Za-z0-9_-]{22}$/), confirme: z.boolean().optional(), nonce: z.string().regex(/^[A-Za-z0-9_-]{22}$/).optional(), valeur: valeurSchema.optional() }).strict();
type CorpsAgir = { jeton: string; confirme?: boolean | undefined; nonce?: string | undefined; valeur?: number | string | number[] | undefined };

const erreur = (res: Response, status: number, mot: string) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json({ ok: false, error: mot });
};

export interface Toucheur {
  acteur: Acteur;
  qui: string;
  droits: DroitsAction;
  lisible: (id: string) => boolean;
  /** Le mur hors de sa session (porte des applications) : aucune action lourde, la confirmation n'existe pas ici. */
  sansLourdes?: boolean;
}

/** Qui touche, et ses droits recalculés maintenant ; undefined quand le refus est parti. */
async function toucheur(req: Request, res: Response, porte: PorteAgir, deps: AgirDeps): Promise<Toucheur | undefined> {
  const r = req as Demande;
  if (porte === "site") {
    if (!r.who || !r.role) return void erreur(res, 401, "not signed in");
    if (r.role.device) {
      deps.log(`[pieces] ${r.who.user} (${r.role.name}) : refusé (rôle d'appareil)`);
      return void erreur(res, 403, "not allowed");
    }
    if (req.headers["x-igor-site"] !== "1") return void erreur(res, 400, "missing X-Igor-Site");
    const role = r.role, personne = r.who.user;
    const proprio = deps.proprietaire();
    return {
      acteur: { porte: "site", personne, role: role.name },
      qui: personne,
      droits: { peutAppeler: (s, ids) => !JAMAIS.test(s) && canCall(role, s, [...ids]), son: role.son === true || (!!proprio && personne === proprio) },
      lisible: (id) => canRead(role, id),
    };
  }
  if (porte === "mur") {
    const role = r.role;
    const appareil = typeof r.res?.locals?.murDevice === "string" ? (r.res.locals.murDevice as string) : undefined;
    if (!role || !appareil || !role.wall || !deps.readState || etatCle(deps.readState) !== "on") {
      deps.log(`[pieces] mur ${appareil ?? "?"} : refusé (clé absente)`);
      return void erreur(res, 403, "clé absente");
    }
    if (!deps.reachOf) return void erreur(res, 403, "not allowed");
    const reach = await deps.reachOf(role);
    return {
      acteur: { porte: "mur", personne: "maison", role: role.name, appareil },
      qui: `mur ${appareil}`,
      droits: { peutAppeler: (s, ids) => reach.mayCall(s, ids), son: role.son === true },
      lisible: (id) => reach.mayRead(id),
    };
  }
  const d = r.device;
  if (!d || !r.role || !deps.reachOf) {
    deps.log(`[pieces] ${d?.id ?? "?"} : refusé`);
    return void erreur(res, 403, "not allowed");
  }
  const role = r.role;
  const reach = await deps.reachOf(role);
  return {
    acteur: { porte: "app", personne: d.owner ?? "", role: role.name, appareil: d.id },
    qui: `« ${d.name} » (${role.name})`,
    droits: { peutAppeler: (s, ids) => reach.mayCall(s, ids), son: role.son === true },
    lisible: (id) => reach.mayRead(id),
    ...(role.wall ? { sansLourdes: true } : {}),
  };
}

export function mountAgir(router: Router, deps: AgirDeps, porte: PorteAgir): void {
  const jetons = deps.jetons ?? JETONS;
  const quota = new PhraseQuota(deps.now ?? Date.now, AGIR_PAR_MINUTE, AGIR_PAR_JOUR);
  const lecteurCorps = porte === "app" ? [] : [json({ limit: AGIR_CORPS_MAX })];

  router.get("/pieces/meteo", async (req: Request, res: Response) => {
    const r = req as Demande;
    const permis = porte === "site" ? !!r.who && !!r.role && !r.role.device
      : porte === "mur" ? !!r.role?.wall && !!deps.readState && etatCle(deps.readState) === "on"
      // Un appareil : son rôle d'appairage (jamais celui d'une clé retirée, key_locked) et qui lit quelque chose.
      : !!r.device && !!r.role && r.role.name === r.device.role && r.role.read.length > 0;
    if (!permis) return erreur(res, 403, "not allowed");
    if (!quota.take(`meteo:${porte}:${r.device?.id ?? r.who?.user ?? "mur"}`)) return erreur(res, 429, "too soon");
    const lieu = typeof req.query.lieu === "string" ? req.query.lieu : "maison";
    if (lieu !== "maison" && !/^zone\.[a-z0-9_]{1,60}$/.test(lieu)) return erreur(res, 400, "requête refusée");
    const a = piecesAcces();
    const etats = a.etats ?? (async () => [] as EtatHa[]);
    const lu = await meteoDuLieu({ etats, ...(a.meteo ? { meteo: a.meteo } : {}) }, lieu);
    if (!lu) return erreur(res, 404, "lieu inconnu");
    res.setHeader("Cache-Control", "no-store");
    res.json({ ...lu, lieux: lieuxMeteo(await etats().catch(() => [] as EtatHa[])) });
  });

  router.post("/pieces/agir", ...lecteurCorps, async (req: Request, res: Response) => {
    const t = await toucheur(req, res, porte, deps);
    if (!t) return;
    if (!quota.take(`${t.acteur.porte}:${t.acteur.appareil ?? t.acteur.personne}`)) return erreur(res, 429, "too soon");
    if (Buffer.isBuffer(req.body) && req.body.length > AGIR_CORPS_MAX) return erreur(res, 413, "too large");
    const lu = corpsSchema.safeParse(deps.bodyOf ? deps.bodyOf(req) : corpsDe(req));
    if (!lu.success) return erreur(res, 400, "requête refusée");

    const r = await agirSurJeton({ ha: deps.ha, log: deps.log }, jetons, t, lu.data);
    res.setHeader("Cache-Control", "no-store");
    res.status(r.status).json(r.body);
  });
}

export interface ReponseAgir {
  status: number;
  body: Record<string, unknown>;
}

const refus = (status: number, mot: string): ReponseAgir => ({ status, body: { ok: false, error: mot } });

/**
 * Le toucher d'un bouton ⚡ une fois l'acteur connu : le jeton (vivant, fabriqué pour CET acteur, réservé tout de
 * suite), le droit recalculé, la question des actions lourdes (second toucher avec nonce), l'action, les états d'après.
 * C'est le corps de `POST /pieces/agir`, partagé avec le « Oui » d'un moment du mur (site/mur/ecrans.ts) : le même
 * chemin, jamais une seconde façon d'agir. Ne lève pas ; rend le statut et le corps de la réponse.
 */
export async function agirSurJeton(
  deps: Pick<AgirDeps, "ha" | "log">,
  jetons: JetonsAction,
  t: Toucheur,
  corps: CorpsAgir,
): Promise<ReponseAgir> {
  const jeton = corps.jeton;
  const lue = jetons.lire(jeton);
  // Réservé tout de suite, avant tout `await` : deux touchers simultanés n'agissent jamais deux fois (I-5).
  const garde = lue && memeActeur(lue.acteur, t.acteur) ? jetons.reserver(jeton) : undefined;
  if (!garde) {
    deps.log(`[pieces] ${t.qui} : bouton périmé`);
    return refus(404, "bouton périmé");
  }
  try {
    return await executer(deps, jetons, t, garde, corps);
  } finally {
    // Rendu s'il n'a pas été consommé (question posée, refus, répétable).
    jetons.liberer(jeton);
  }
}

async function executer(
  deps: Pick<AgirDeps, "ha" | "log">,
  jetons: JetonsAction,
  t: Toucheur,
  garde: ActionGardee,
  corps: CorpsAgir,
): Promise<ReponseAgir> {
  const jeton = corps.jeton;
  // Un jeton « avec valeur » exige sa valeur ; tout autre jeton la refuse (la page ne glisse rien d'autre).
  const avecValeur = garde.outil === OUTIL_VALEUR;
  if (avecValeur !== (corps.valeur !== undefined)) {
    deps.log(`[pieces] ${t.qui} : ${garde.outil} : valeur ${avecValeur ? "absente" : "inattendue"}`);
    return refus(400, "requête refusée");
  }
  const args = avecValeur ? { ...garde.arguments, valeur: corps.valeur } : garde.arguments;
  const cible = cibleDeLAction(garde.outil, args);
  const quoi = `${garde.outil}${cible ? ` ${cible.service}` : ""}`;
  // Le toucher d'une tuile de scène sur le mur (jeton posé par site/mur/jetons-mur.ts) lance la scène sans question ;
  // toute autre voie (tour d'Igor, pièce composée, porte signée) la garde lourde.
  const toucher = garde.toucher === true && t.acteur.porte === "mur";
  const lourde = !!cible && questionLourde({ service: cible.service, entites: cible.entites, toucher }) !== undefined;
  if (!actionPermise(garde.outil, args, t.droits) || (lourde && t.sansLourdes)) {
    deps.log(`[pieces] ${t.qui} : ${quoi} : refusé`);
    return refus(403, "not allowed");
  }

  // Désarmer, par la centrale ou par l'intégration (nives.disarm, nives.unlock_screen), et nives.dns_rule : d'un appareil, seulement par
  // /alarme/desarmer, avec le code et ses trois essais comptés. La même règle que NO_DISARM de site/app-router.ts.
  if (cible && t.acteur.porte === "app" && /^(nives\.(disarm|unlock_screen|dns_rule)|alarm_control_panel\.alarm_disarm)$/.test(cible.service)) {
    deps.log(`[pieces] ${t.qui} : ${quoi} : refusé (le désarmement demande son code)`);
    return refus(403, "not allowed");
  }

  // L'alarme qui n'est qu'un interrupteur : d'un appareil, elle ne s'éteint qu'avec son code (/alarme/desarmer).
  if (cible && t.acteur.porte === "app" && await desarmerait({ service: cible.service, ids: cible.entites, data: args.data }, async () => {
    if (!deps.ha.states) throw new Error("états illisibles");
    return deps.ha.states();
  }).catch(() => true)) {
    deps.log(`[pieces] ${t.qui} : ${quoi} : refusé (l'alarme demande son code)`);
    return refus(403, "not allowed");
  }

  // Les actions lourdes : une question d'abord, rien n'est fait ni consommé ; `confirme: true` ne vaut qu'avec le
  // nonce de la question (30 s, lié à ce jeton) : sans lui, la question est reposée (M-1).
  if (cible && lourde && !(corps.confirme === true && jetons.nonceValide(jeton, corps.nonce))) {
    const noms = new Map<string, string>();
    if (deps.ha.states) {
      const etats = await deps.ha.states().catch(() => [] as EtatLu[]);
      for (const e of etats) {
        const n = e.attributes?.friendly_name;
        if (cible.entites.includes(e.entity_id) && typeof n === "string") noms.set(e.entity_id, n);
      }
    }
    const question = questionLourde({ service: cible.service, entites: cible.entites, toucher, nom: (id) => noms.get(id) }) ?? "Confirmer ?";
    const nonce = jetons.poserNonce(jeton);
    deps.log(`[pieces] ${t.qui} : ${quoi} : confirmation demandée`);
    return { status: 200, body: { ok: false, confirmer: question, ...(nonce ? { nonce } : {}) } };
  }

  jetons.consommer(jeton);
  let fait;
  try {
    fait = await executerAction(garde.outil, args, { appeler: (d, s, e, data) => deps.ha.call(d, s, e, data) });
  } catch {
    deps.log(`[pieces] ${t.qui} : ${quoi} : injoignable`);
    return refus(502, "maison injoignable");
  }
  deps.log(`[pieces] ${t.qui} : ${quoi} : ${fait.ok ? "fait" : "échec"}`);
  const relire = (fait.entites ?? []).filter((id) => t.lisible(id));
  let etats: Array<{ entite: string; etat: string }> = [];
  if (relire.length && deps.ha.states) {
    const tous = await deps.ha.states().catch(() => [] as EtatLu[]);
    etats = tous.filter((e) => relire.includes(e.entity_id)).map((e) => ({ entite: e.entity_id, etat: String(e.state).slice(0, 40) }));
  }
  if (!fait.ok) return { status: 502, body: { ok: false, error: "maison injoignable", ...(fait.message ? { message: fait.message } : {}) } };
  return { status: 200, body: { ok: true, ...(fait.message ? { message: fait.message } : {}), etats } };
}
