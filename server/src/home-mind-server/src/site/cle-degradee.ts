/**
 * La clé Mistral du mode dégradé (conception `architecture/2026-12-11-mode-degrade-mistral.md`
 * dans l'atelier) : saisie une seule fois (« Réglages d'Igor » ou le téléphone), gardée par le site
 * avec ses autres clés, et donnée aux appareils qui y ont droit pour parler à Mistral quand le site
 * est injoignable.
 *
 * Porte des applications (appareil signé et actif, site/app-router.ts) :
 *   GET    /site/app/cle-degradee   → 200 { cle: string | null, version: string | null }
 *          rôle `phone: "tout"` (le téléphone) ou `vehicle` (l'autoradio) ; 403 sinon (tablette, mur…) ;
 *          10 par minute et 300 par jour par appareil (429 au-delà).
 *   PUT    /site/app/cle-degradee   { cle } → 200 { ok: true, version }
 *   DELETE /site/app/cle-degradee   → 200 { ok: true, version: null | <celle de la clé du site> }
 *          le téléphone seulement (`phone: "tout"`, donc `admin`), et, une fois `proprietaire`
 *          réglé, un appareil dont `owner` est le propriétaire (comme /reglages/coeur) ; 403 sinon ;
 *          `cle` : 16 à 128 caractères imprimables, sans espace (400 sinon) ; 5 par minute, 30 par jour.
 *          `si_version` facultatif, dans le corps du PUT comme du DELETE (`{}` ou `{si_version}`, aussi en
 *          POST + X-HTTP-Method-Override: DELETE) : 8 hex en minuscules ou null (« aucune clé »), la version
 *          que l'appareil croyait en place ; mal formé → 400 ; différent de la version de ce qui part
 *          maintenant → 409 { ok: false, error: "conflit", version } sans rien changer (vérifié après la
 *          forme et après le quota : un 409 compte comme un geste) ; absent : écrit sans condition.
 *
 * Quelle clé part : la clé dédiée (`mistral_appareils`) si elle est réglée ; sinon, et seulement
 * si l'interrupteur `appareils_cle_site` est vrai, la clé Mistral principale du site ; sinon rien.
 * `version` : les 8 premiers caractères hexadécimaux du SHA-256 de la clé qui part (null sans clé).
 *
 * Événement `cle_degradee` `{ version }` (jamais la clé) sur les flux ouverts (/evenements) des
 * appareils actifs qui y ont droit, chaque fois que la clé qui part change (clé dédiée, interrupteur,
 * clé principale, d'où que vienne le changement). Un appareil hors ligne relit la porte à sa connexion.
 *
 * Aucune réponse autre que le GET ne porte la clé ; aucune ligne du journal ne porte la clé, un
 * morceau, sa longueur ni sa version.
 */
import { createHash } from "node:crypto";
import type { Request, Response, Router } from "express";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { DeviceMessages } from "./device-messages.js";
import type { ReglagesStore } from "../settings/store.js";
import { changerSecret, type ReglagesCoeurDeps } from "./reglages-coeur-routes.js";
import { secret } from "../settings/schema.js";
import { PhraseQuota } from "../llm/phrase.js";

export const SECRET_CLE_DEGRADEE = "mistral_appareils";
export const REGLAGE_CLE_SITE = "appareils_cle_site";
export const LECTURES_PAR_MINUTE = 10;
export const LECTURES_PAR_JOUR = 300;
export const ECRITURES_PAR_MINUTE = 5;
export const ECRITURES_PAR_JOUR = 30;

/**
 * Le téléphone d'Igor et l'autoradio, jamais un autre rôle. Un rôle à vues (la tablette) est
 * toujours exclu, même s'il porte aussi `vehicle` par erreur de configuration.
 */
export const roleRecoitCle = (role: Pick<Role, "device" | "phone" | "vehicle" | "views"> | undefined): boolean =>
  !!role?.device && !role.views && (role.phone === "tout" || role.vehicle === true);

/** Une empreinte courte, non réversible, de la clé : de quoi savoir qu'elle a changé. */
export function versionCle(cle: string | undefined): string | null {
  return cle ? createHash("sha256").update(cle).digest("hex").slice(0, 8) : null;
}

export interface CleDegradeeDeps {
  store?: ReglagesStore;
  /** La clé Mistral principale du site telle qu'Igor s'en sert (le magasin, sinon igor.env). */
  clePrincipale: () => string | undefined;
  roles: () => readonly Role[];
  devices: () => { list(): Device[] } | undefined;
  messages: () => Pick<DeviceMessages, "push"> | undefined;
  log: (line: string) => void;
  now?: () => number;
}

/** La clé qui part vers les appareils, ou undefined. */
export function cleDistribuee(deps: Pick<CleDegradeeDeps, "store" | "clePrincipale">): string | undefined {
  const store = deps.store;
  if (!store) return undefined;
  const dediee = store.lireSecret(SECRET_CLE_DEGRADEE);
  if (dediee) return dediee;
  if (store.valeur(REGLAGE_CLE_SITE) !== true) return undefined;
  const principale = deps.clePrincipale()?.trim();
  return principale || undefined;
}

/**
 * Prévient les appareils quand la clé qui part a changé. `annoncer()` compare à la dernière version
 * connue (prise au premier appel) : rien ne part si elle est la même. Rend le nombre d'appareils prévenus.
 */
export class AnnonceCleDegradee {
  private derniere: string | null | undefined;
  constructor(private readonly deps: CleDegradeeDeps) {}

  /** Prend la version de départ sans rien envoyer (au montage). */
  amorcer(): void {
    if (this.derniere === undefined) this.derniere = versionCle(cleDistribuee(this.deps));
  }

  annoncer(): number {
    const version = versionCle(cleDistribuee(this.deps));
    if (this.derniere === undefined) {
      this.derniere = version;
      return 0;
    }
    if (version === this.derniere) return 0;
    this.derniere = version;
    const messages = this.deps.messages();
    const appareils = this.deps.devices()?.list() ?? [];
    const roles = this.deps.roles();
    let n = 0;
    for (const d of appareils) {
      if (d.state !== "active") continue;
      if (!roleRecoitCle(roles.find((r) => r.device && r.name === d.role))) continue;
      if (messages?.push(d.id, { event: "cle_degradee", data: { version } })) n++;
    }
    this.deps.log(`[app] clé des appareils changée : ${n} appareil(s) prévenu(s)`);
    return n;
  }
}

type Signed = Request & { device?: Device; role?: Role };
const MOTIF = /^[\x21-\x7e]{16,128}$/;
const SI_VERSION = /^[0-9a-f]{8}$/;

/** Monte les trois routes sur la porte des applications (après la signature). */
export function mountCleDegradee(
  router: Router,
  deps: CleDegradeeDeps & { reglages: ReglagesCoeurDeps; annonce: AnnonceCleDegradee; bodyOf: (req: Request) => Record<string, unknown> | undefined },
): void {
  const now = deps.now ?? Date.now;
  const lectures = new PhraseQuota(now, LECTURES_PAR_MINUTE, LECTURES_PAR_JOUR);
  const ecritures = new PhraseQuota(now, ECRITURES_PAR_MINUTE, ECRITURES_PAR_JOUR);
  deps.annonce.amorcer();

  router.get("/cle-degradee", (req: Signed, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const d = req.device!, role = req.role!;
    if (!roleRecoitCle(role)) {
      deps.log(`[app] ${d.id} (${role.name}): REFUSED la clé des appareils`);
      return void res.status(403).json({ error: "not allowed" });
    }
    if (!lectures.take(d.id)) return void res.status(429).json({ error: "too many" });
    if (!deps.store) return void res.status(503).json({ error: "réglages indisponibles" });
    const cle = cleDistribuee(deps);
    // Le rôle seulement : jamais la clé, ni sa version.
    deps.log(`[app] ${d.id}: clé des appareils lue (${role.name})${cle ? "" : " : aucune"}`);
    // Écrit à la main, sans `res.json` : Express y ajouterait un ETag, une empreinte de la clé.
    res.status(200).type("application/json").end(JSON.stringify({ cle: cle ?? null, version: versionCle(cle) }));
  });

  /** Le téléphone du propriétaire, seulement. */
  const telephone = (req: Signed, res: Response): { par: string; prefix: string; moi: string } | undefined => {
    res.setHeader("Cache-Control", "no-store");
    const d = req.device!, role = req.role!;
    const proprio = deps.store?.valeur("proprietaire");
    if (role.phone === "tout" && role.admin && (typeof proprio !== "string" || d.owner === proprio)) {
      return { par: `« ${d.name} »${d.owner ? ` (${d.owner})` : ""} depuis le téléphone`, prefix: `[app] ${d.id}:`, moi: d.owner ?? "" };
    }
    deps.log(`[app] ${d.id} (${role.name}): REFUSED de changer la clé des appareils`);
    res.status(403).json({ error: "not allowed" });
    return undefined;
  };

  const changer = (req: Signed, res: Response, effacer: boolean) => {
    const qui = telephone(req, res);
    if (!qui) return;
    const corps = deps.bodyOf(req);
    let cle: string | undefined;
    if (!effacer) {
      const brut = corps?.cle;
      if (typeof brut !== "string" || !MOTIF.test(brut)) {
        return void res.status(400).json({ error: secret(SECRET_CLE_DEGRADEE)?.motif?.aide ?? "clé refusée" });
      }
      cle = brut;
    }
    // La version que l'appareil croyait en place (facultative) : un envoi resté en attente hors ligne
    // n'écrase pas une clé posée depuis (par la page, l'autre téléphone…).
    const attendue = corps && "si_version" in corps ? corps.si_version : undefined;
    if (attendue !== undefined && attendue !== null && (typeof attendue !== "string" || !SI_VERSION.test(attendue))) {
      return void res.status(400).json({ error: "si_version : 8 caractères hexadécimaux en minuscules, ou null" });
    }
    // Compté après la forme (une demande mal formée n'écrit rien), avant le conflit et toute écriture :
    // un 409 compte comme un geste, la version ne se sonde pas sans limite.
    if (!ecritures.take(req.device!.id)) return void res.status(429).json({ error: "too many" });
    if (attendue !== undefined) {
      const actuelle = versionCle(cleDistribuee(deps));
      if (attendue !== actuelle) {
        deps.log(`[app] ${req.device!.id}: clé des appareils non changée (conflit de version)`);
        return void res.status(409).json({ ok: false, error: "conflit", version: actuelle });
      }
    }
    // Écrit comme la page « Réglages d'Igor » : même magasin, même journal, même notification ; l'annonce suit.
    const a = changerSecret({ ...deps.reglages, apresChangement: () => deps.annonce.annoncer() }, SECRET_CLE_DEGRADEE, cle, effacer, qui);
    if (a.status !== 200) {
      const b = (a.body ?? {}) as { erreur?: unknown; error?: unknown };
      return void res.status(a.status).json({ error: typeof b.erreur === "string" ? b.erreur : typeof b.error === "string" ? b.error : "refusé" });
    }
    res.json({ ok: true, version: versionCle(cleDistribuee(deps)) });
  };
  router.put("/cle-degradee", (req: Signed, res: Response) => changer(req, res, false));
  router.delete("/cle-degradee", (req: Signed, res: Response) => changer(req, res, true));
}
