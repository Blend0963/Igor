/**
 * La voiture, pour l'application de l'autoradio (porte signée, site/app-router.ts) :
 *
 *   POST /voiture/mesures   le direct, relayé au webhook de Home Assistant
 *   POST /voiture/file      ce qui ne doit pas se perdre (trajet, défauts, effacement, geste, kilométrage) ;
 *                           un effacement sans relevé (`diag` absent ou null) est noté, sans rien envoyer
 *   GET  /voiture/carnet    le carnet, lu dans Home Assistant, avec le véhicule (voiture.json) et
 *                           la météo là où est la voiture (igor-geo, site/voiture-meteo.ts ; `null`
 *                           si elle manque : elle ne retarde ni ne fait échouer le carnet)
 *   ordre « obd »           envoyé à l'autoradio quand le bouton d'effacement est pressé
 *   événement « voiture »   `{marche, a}` au téléphone du même propriétaire (site/voiture-marche.ts)
 *
 * Droit : un rôle d'appareil avec `vehicle: true`, sinon 403.
 *
 * Le branchement :
 * - app-router.ts appelle `appVoitureRoutes(router, { ...options.voiture, ha, events, messages, now, log, bodyOf })` ;
 * - index.ts appelle `voitureDeps(contexte)` et passe le résultat en `voiture`.
 * Le corps brut de la requête est `req.body` (un Buffer, 16 Ko au plus à la porte) : 12 Ko au plus ici.
 * `req.device` et `req.role` sont posés par la porte.
 *
 * Ce que le site garde : les identifiants de la file déjà traités (site/voiture-relais.ts), rien
 * d'autre. Le journal dit qui a été refusé, ce qui a été fait, et chaque panne avec l'appareil et sa
 * cause (503 « non réglé », 502 « maison injoignable », relais absent, mesures non relayées, carnet
 * sans météo ; une ligne par minute et par cause au plus) : `docker logs igor | grep '[voiture]'`
 * suffit à comprendre. Jamais une mesure, un défaut, un trajet, une position, un nom d'entité ni
 * l'identifiant du webhook.
 *
 * Erreurs : `{"ok":false,"error":"<mot>"}` avec les mots du contrat : 400 « requête refusée »,
 * 403 « not allowed », 404 « geste inconnu », 409 « trop tard » (un geste de plus de 24 h dont
 * l'heure est sûre ; avec `heure_douteuse`, il est daté à la réception et fait), 400 « hors bornes »
 * (un kilométrage hors des bornes de l'entité de Home Assistant), 400 « non réglé » (un kilométrage
 * quand le recalage n'est pas réglé : refus durable, pour ne pas bloquer la file), 429 « too soon »,
 * 502 « maison injoignable », 503 « non réglé ».
 */
import type { ResumeTrajet, Trajet } from "./trajet-resume.js";
import { join } from "node:path";
import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { HaGate } from "./router.js";
import type { HaEvents } from "./ha-events.js";
import type { DeviceMessages } from "./device-messages.js";
import type { SiteContexte } from "./contexte.js";
import type { Device } from "./devices.js";
import { TrajetsVoiture } from "./voiture-trajets.js";
import { RelevesVoiture } from "./voiture-releves.js";
import type { Role } from "./roles.js";
import { EVENEMENT_VOITURE, FileVue, lecteurReglages, relaisEvenement, relaisWebhook, WEBHOOK_ID } from "./voiture-relais.js";
import { correctionPleins, lireCarnet } from "./voiture-carnet.js";
import type { Pompe } from "./voiture-pompe.js";
import { PLEIN_PAR_JOUR, PLEIN_PAR_MINUTE, faitPlein, pleinSchema, type Plein } from "./voiture-plein.js";
import { KILOMETRAGE_PAR_JOUR, KILOMETRAGE_PAR_MINUTE, kilometrageSchema, recaleKilometrage } from "./voiture-kilometrage.js";
import { meteoVoiture, type MeteoVoiture } from "./voiture-meteo.js";
import type { VoitureMarche } from "./voiture-marche.js";

/** Les gestes du carnet (liste fermée du contrat). */
export const VOITURE_GESTES = ["plein", "vidange", "filtre-gasoil", "filtre-air", "distribution", "controle", "reprendre"] as const;
export type VoitureGeste = (typeof VOITURE_GESTES)[number];

/**
 * `voiture.json` (propre à la maison, jamais dans ce dépôt) une fois lu (`parseVoitureReglages`,
 * site/voiture-relais.ts). Les entités du carnet sont des références : `domaine.nom` (l'état) ou
 * `domaine.nom#attribut` (un attribut), voir site/voiture-carnet.ts.
 */
/** Le véhicule : son nom et ses chiffres d'usine (tous facultatifs). */
export interface VoitureVehicule { nom?: string; chevaux?: number; regime_puissance?: number; couple_nm?: number; regime_couple?: number }

export interface VoitureReglages {
  v: 1;
  /** Le bouton de Home Assistant dont la pression demande l'effacement des défauts. */
  effacer_bouton?: string;
  /** L'entité du kilométrage que l'autoradio peut recaler (input_number.* seulement, site/voiture-kilometrage.ts). */
  recaler_km?: string;
  /** Le script du plein (script.* seulement, site/voiture-plein.ts). */
  plein_script?: string;
  /** Geste → bouton de Home Assistant (input_button.* seulement). */
  gestes: Partial<Record<VoitureGeste, string>>;
  carnet?: {
    km?: string;
    echeances: Array<{ nom: string; reste_km: string | null; reste_jours: string | null }>;
    carburant_mois?: string;
    pleins?: string;
    /** Les litres brûlés depuis le dernier plein, et leur correction apprise : l'estimation du plein suivant (croquis 242). */
    litres_depuis_plein?: string;
    correction_conso?: string;
    dernier_trajet?: string;
  };
  vehicule?: VoitureVehicule;
}

export interface VoitureDeps {
  ha: Pick<HaGate, "states" | "call">;
  events?: HaEvents;
  messages?: DeviceMessages;
  /** Poste au webhook de Home Assistant ; false s'il ne répond pas. */
  webhook?: (body: unknown) => Promise<boolean>;
  /** Pourquoi le dernier envoi au webhook a échoué (« HTTP 404 », « injoignable », « délai dépassé »), pour le journal. */
  webhookPanne?: () => string | undefined;
  /** Le plein en cours, partagé avec le téléphone (site/voiture-pompe.ts). */
  pompe?: Pick<Pompe, "noter" | "dejaDuTelephone">;
  /** voiture.json, relu s'il change. */
  reglages?: () => VoitureReglages | undefined;
  /** Où garder les identifiants déjà traités (voiture-file.json). */
  dossier?: string;
  /** « La voiture est en marche » pour le téléphone du même propriétaire (site/voiture-marche.ts). */
  marche?: Pick<VoitureMarche, "mesure">;
  /** Le résumé du trajet au téléphone, quand la voiture reste arrêtée (site/trajet-resume.ts). */
  resume?: Pick<ResumeTrajet, "trajet">;
  /** Le carnet des trajets (site/voiture-trajets.ts) : la part de l'autoradio y est rangée. */
  trajets?: Pick<TrajetsVoiture, "ajouterVoiture">;
  /** Le diagnostic et la correction de la consommation (site/voiture-releves.ts). */
  releves?: Pick<RelevesVoiture, "diag" | "correction">;
  /** La météo là où est la voiture (igor-geo) ; null si elle manque. Ne doit pas faire attendre. */
  meteo?: () => Promise<MeteoVoiture | null>;
  now?: () => number;
  log: (line: string) => void;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
}

/** Ce que `voitureDeps` prépare ; le reste (ha, events, messages, now, log, bodyOf) vient de la porte. */
export type VoitureOptions = Pick<VoitureDeps, "webhook" | "webhookPanne" | "reglages" | "dossier" | "meteo"> & { trajets?: TrajetsVoiture; releves?: RelevesVoiture };

/**
 * Les dépendances de la voiture, tirées du site tel qu'il s'assemble (index.ts) : le relais si
 * `VOITURE_WEBHOOK_ID` est réglé (un secret : jamais journalisé), `voiture.json` et le fichier
 * des identifiants traités dans le dossier des données, la météo de la voiture si igor-geo est réglé.
 */
export function voitureDeps(site: SiteContexte): VoitureOptions {
  const out: VoitureOptions = {};
  const id = (site.env.VOITURE_WEBHOOK_ID ?? "").trim();
  if (id && WEBHOOK_ID.test(id)) {
    let panne: string | undefined;
    out.webhook = relaisWebhook(site.haUrl, id, fetch, undefined, (r) => { panne = r; });
    out.webhookPanne = () => panne;
  }
  else if (id) site.log("[voiture] VOITURE_WEBHOOK_ID mal formé : les mesures ne sont pas relayées");
  else if ((site.env.HA_TOKEN ?? "").trim()) {
    // Sans webhook : l'événement igor_voiture, par la liaison du cœur avec Home Assistant (aucun secret de plus).
    let panne: string | undefined;
    out.webhook = relaisEvenement(site.haUrl, (site.env.HA_TOKEN ?? "").trim(), fetch, undefined, (r) => { panne = r; });
    out.webhookPanne = () => panne;
    site.log(`[voiture] les mesures passent par l'événement ${EVENEMENT_VOITURE} de Home Assistant`);
  }
  else site.log("[voiture] ni VOITURE_WEBHOOK_ID ni jeton de Home Assistant : les mesures ne sont pas relayées");
  if (site.dataDir) {
    out.reglages = lecteurReglages(join(site.dataDir, "voiture.json"), site.log);
    out.dossier = site.dataDir;
    try {
      const trajets = new TrajetsVoiture({ chemin: join(site.dataDir, "trajets.db") });
      trajets.purger();
      setInterval(() => { try { trajets.purger(); } catch { /* le prochain tour */ } }, 86_400_000).unref?.();
      out.trajets = trajets;
    } catch {
      site.log("[voiture] trajets.db illisible : le carnet des trajets est éteint");
    }
  }
  if (site.dataDir) {
    try {
      const releves = new RelevesVoiture({ chemin: join(site.dataDir, "releves.db") });
      releves.purger();
      setInterval(() => { try { releves.purger(); } catch { /* le prochain tour */ } }, 86_400_000).unref?.();
      out.releves = releves;
    } catch {
      site.log("[voiture] releves.db illisible : la santé de la voiture est éteinte");
    }
  }
  if (site.geo?.enabled) out.meteo = meteoVoiture(site.geo);
  return out;
}

export const VOITURE_CORPS_MAX = 12 * 1024;
const JOUR = 86_400_000;
/** Au-delà de cet écart avec l'horloge du site, l'heure d'un élément de la file n'est pas crue. */
const HEURE_CRUE_MS = 30 * JOUR;
/** Le direct : une mesure par seconde, rafale de trois. */
const MESURES_RAFALE = 3;
const MESURES_CHAQUE_MS = 1000;
const FILE_PAR_MINUTE = 30;
const FILE_PAR_JOUR = 500;
const CARNET_PAR_MINUTE = 30;
/** Une panne (503, 502, mesures non relayées, carnet sans météo) : une ligne au plus par minute et par cause. */
export const PANNE_JOURNAL_MS = 60_000;
const RELAIS_ABSENT = "relais absent (VOITURE_WEBHOOK_ID mal formé, ou ni webhook ni jeton de Home Assistant)";
const REGLAGES_ABSENTS = "voiture.json absent ou illisible";
/** Le bouton d'effacement n'est écouté que si l'autoradio a envoyé des mesures depuis moins de 5 min. */
export const ECOUTE_MS = 5 * 60_000;
/** Seules les pressions de moins de 2 min comptent (comme la durée de vie d'un ordre). */
export const PRESSION_MS = 2 * 60_000;

const fini = (min: number, max: number) => z.number().min(min).max(max);
const heureMs = z.number().int().min(0).max(1e13);
/** Aucun caractère de contrôle dans un texte qui part vers Home Assistant et ses écrans. */
const CONTROLE = /[\u0000-\u001F\u007F-\u009F]/;
const device = z.string().min(1).refine((v) => Array.from(v).length <= 40 && !CONTROLE.test(v));
const texte = (max: number) => z.string().refine((v) => Array.from(v).length <= max && !CONTROLE.test(v));
const pids = z.record(z.string().regex(/^[0-9A-F]{2,4}$/), fini(-1e7, 1e7)).refine((p) => Object.keys(p).length <= 96);
const code = z.object({ code: z.string().regex(/^[PCBU][0-9A-F]{4}$/), description: texte(200) }).strict();
const diag = z.object({
  mil: z.boolean().nullable(),
  codes: z.array(code).max(40),
  pending: z.array(code).max(40),
  incomplete_monitors: z.array(texte(80)).max(20),
  monitors: z.array(z.object({ name: texte(80), complete: z.boolean() }).strict()).max(20),
  ts: heureMs,
  last_clear: z.object({ success: z.boolean(), message: texte(200), ts: heureMs }).strict().optional(),
}).strict();
/** Le trajet d'obd2mqtt : `id`, deux drapeaux, et des nombres finis ou null (32 champs au plus). */
const trip = z.record(z.string().regex(/^[a-z][a-z0-9_]{0,23}$/), z.union([fini(-1e13, 1e13), z.boolean(), z.null()]))
  .refine((t) => Object.keys(t).length <= 32 && Number.isInteger(t.id) && (t.id as number) > 0 && typeof t.active === "boolean")
  .refine((t) => Object.entries(t).every(([k, v]) => (k === "active" || k === "paused") === (typeof v === "boolean")));

const mesuresSchema = z.object({
  v: z.literal(1), at: heureMs, available: z.boolean(), device, pids,
  diag: diag.optional(), trip: trip.optional(),
}).strict();

const ID_FILE = z.string().regex(/^[0-9a-f]{32}$/);
const fileSchema = z.object({
  v: z.literal(1), id: ID_FILE, kind: z.enum(["trajet", "defauts", "effacement", "geste", "kilometrage", "plein"]), at: heureMs,
  heure_douteuse: z.boolean().optional(), data: z.record(z.string(), z.unknown()),
}).strict();
const trajetSchema = z.object({ device, trip: trip.refine((t) => t.active === false) }).strict();
const defautsSchema = z.object({ device, diag }).strict();
/** Un effacement : le relevé relu avec son compte rendu, ou rien (`diag` absent ou null) si rien n'a été lu. */
const effacementSchema = z.object({ device, diag: diag.refine((d) => !!d.last_clear).nullable().optional() }).strict();
const gesteSchema = z.object({ geste: z.string().min(1).max(40) }).strict();

type Signe = Request & { device?: Device; role?: Role };

/** Les routes de la voiture sur la porte des applications. */
export function appVoitureRoutes(router: Router, deps: VoitureDeps): void {
  const now = deps.now ?? Date.now;
  const log = deps.log;
  const vue = new FileVue(deps.dossier ? join(deps.dossier, "voiture-file.json") : undefined, now, log);
  const refus = (res: Response, status: number, error: string) => { res.status(status).json({ ok: false, error }); };

  /** Le droit : un rôle `vehicle`. Rend l'appareil, ou répond 403 et rend undefined. */
  const voiture = (req: Signe, res: Response): Device | undefined => {
    const d = req.device;
    if (!d || !req.role?.vehicle) {
      log(`[voiture] ${d?.id ?? "?"} (${d?.role ?? "?"}) : REFUSÉ (rôle sans la voiture)`);
      refus(res, 403, "not allowed");
      return undefined;
    }
    return d;
  };
  const tropGros = (req: Request) => Buffer.isBuffer(req.body) && req.body.length > VOITURE_CORPS_MAX;

  // Le journal des pannes : de quoi comprendre avec `docker logs igor | grep '[voiture]'`, sans aucun contenu
  // (ni mesure, ni entité, ni webhook) ; une ligne par minute et par cause au plus, puis combien ont été tues.
  const pannes = new Map<string, { at: number; tues: number }>();
  const panne = (cause: string, d: Device, texte: string) => {
    const t = now();
    const p = pannes.get(cause);
    if (p && t - p.at < PANNE_JOURNAL_MS && t >= p.at) { p.tues += 1; return; }
    log(`[voiture] ${d.id} : ${texte}${p?.tues ? ` (${p.tues} de plus tues depuis la ligne précédente)` : ""}`);
    pannes.set(cause, { at: t, tues: 0 });
  };
  const pourquoiWebhook = () => {
    const r = deps.webhookPanne?.();
    return `le webhook de Home Assistant n'a pas répondu${r ? ` (${r})` : ""}`;
  };

  // Les quotas, par appareil, en mémoire.
  const seaux = new Map<string, { jetons: number; at: number }>();
  const direct = (id: string): boolean => {
    const t = now();
    const s = seaux.get(id) ?? { jetons: MESURES_RAFALE, at: t };
    s.jetons = Math.min(MESURES_RAFALE, s.jetons + Math.max(0, t - s.at) / MESURES_CHAQUE_MS);
    s.at = t;
    seaux.set(id, s);
    if (s.jetons < 1) return false;
    s.jetons -= 1;
    return true;
  };
  const fenetres = new Map<string, number[]>();
  /**
   * Au plus `max` par `ms` pour cette clé ; les heures plus vieilles que `garde` sont oubliées.
   * `noter: false` regarde seulement (le recalage ne décompte son jour qu'après un succès, avec `note`).
   */
  const compte = (key: string, limites: Array<[number, number]>, noter = true): boolean => {
    const t = now();
    const garde = Math.max(...limites.map(([, ms]) => ms));
    const times = (fenetres.get(key) ?? []).filter((x) => t - x < garde && x <= t);
    const ok = limites.every(([max, ms]) => times.filter((x) => t - x < ms).length < max);
    if (ok && noter) times.push(t);
    fenetres.set(key, times);
    return ok;
  };
  const note = (key: string) => { fenetres.set(key, [...(fenetres.get(key) ?? []), now()]); };

  // ---- L'ordre « obd » : le bouton d'effacement de Home Assistant, écouté tant que la voiture envoie.
  let derniereMesure = -Infinity;
  let arret: (() => void) | undefined;
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  let dernierePression = 0;
  const pression = (etat: string | undefined) => {
    const t = typeof etat === "string" && etat.length <= 40 ? Date.parse(etat) : NaN;
    const age = now() - t;
    if (!Number.isFinite(t) || t <= dernierePression || age >= PRESSION_MS || age < -PRESSION_MS) return;
    dernierePression = t;
    const sent = deps.messages?.order("all", { kind: "obd", value: "effacer" }) ?? 0;
    log(`[voiture] bouton d'effacement pressé : ordre « obd » envoyé à ${sent} appareil(s)`);
  };
  const cesse = () => {
    if (minuteur) clearTimeout(minuteur);
    minuteur = undefined;
    arret?.();
    arret = undefined;
  };
  /** Ce que le bouton dit maintenant (à l'abonnement et au retour de la ligne : les changements entre-temps sont perdus). */
  const relit = () => {
    const bouton = deps.reglages?.()?.effacer_bouton;
    if (!bouton) return;
    deps.ha.states().then((states) => pression(states.find((s) => s.entity_id === bouton)?.state)).catch(() => {});
  };
  const ecoute = () => {
    derniereMesure = now();
    if (!deps.events || !deps.messages || !deps.reglages?.()?.effacer_bouton) return;
    if (minuteur) clearTimeout(minuteur);
    minuteur = setTimeout(() => { if (now() - derniereMesure >= ECOUTE_MS) cesse(); }, ECOUTE_MS + 1000);
    minuteur.unref?.();
    if (arret) return;
    arret = deps.events.subscribe((state) => {
      if (now() - derniereMesure >= ECOUTE_MS) { cesse(); return; }
      if (state.entity_id === deps.reglages?.()?.effacer_bouton) pression(state.state);
    }, relit);
    relit();
  };

  /** Le diagnostic, pour la santé de la voiture ; une panne de disque ne retient pas l'envoi. */
  const garde = (d: Device, x: z.infer<typeof diag>) => { if (d.owner) try { deps.releves?.diag(d.owner, x); } catch { panne("diag", d, "diagnostic non rangé"); } };

  router.post("/voiture/mesures", async (req: Signe, res: Response) => {
    const d = voiture(req, res);
    if (!d) return;
    const parsed = tropGros(req) ? undefined : mesuresSchema.safeParse(deps.bodyOf(req));
    if (!parsed?.success || Math.abs(parsed.data.at - now()) >= JOUR) { refus(res, 400, "requête refusée"); return; }
    if (!direct(d.id)) { refus(res, 429, "too soon"); return; }
    ecoute();
    const m = parsed.data;
    deps.marche?.mesure(d, m.pids);
    if (m.diag) garde(d, m.diag);
    // Le format exact d'avant : sans `v`, avec `ts`.
    const body = { available: m.available, ts: m.at, device: m.device, pids: m.pids, ...(m.diag ? { diag: m.diag } : {}), ...(m.trip ? { trip: m.trip } : {}) };
    const relaye = deps.webhook ? await deps.webhook(body).catch(() => false) : false;
    if (!deps.webhook) panne("mesures:relais", d, `mesures non relayées : ${RELAIS_ABSENT}`);
    else if (!relaye) panne("mesures:maison", d, `mesures non relayées : ${pourquoiWebhook()}`);
    res.json({ ok: true, relaye });
  });

  const enCours = new Set<string>();
  router.post("/voiture/file", async (req: Signe, res: Response) => {
    const d = voiture(req, res);
    if (!d) return;
    const parsed = tropGros(req) ? undefined : fileSchema.safeParse(deps.bodyOf(req));
    if (!parsed?.success) { refus(res, 400, "requête refusée"); return; }
    const { id, kind, at, data } = parsed.data;
    const douteuse = parsed.data.heure_douteuse === true;
    const forme = kind === "trajet" ? trajetSchema.safeParse(data) : kind === "defauts" ? defautsSchema.safeParse(data) : kind === "effacement" ? effacementSchema.safeParse(data)
      : kind === "kilometrage" ? kilometrageSchema.safeParse(data) : kind === "plein" ? pleinSchema.safeParse(data) : gesteSchema.safeParse(data);
    if (!forme.success) { refus(res, 400, "requête refusée"); return; }
    if (!compte(`file:${d.id}`, [[FILE_PAR_MINUTE, 60_000], [FILE_PAR_JOUR, JOUR]])) { refus(res, 429, "too soon"); return; }
    // Le recalage : trois essais par minute comptés ici ; le jour n'est décompté qu'après un succès.
    if (kind === "kilometrage" && !vue.vu(id) && !(compte(`km-jour:${d.id}`, KILOMETRAGE_PAR_JOUR, false) && compte(`km:${d.id}`, KILOMETRAGE_PAR_MINUTE))) {
      refus(res, 429, "too soon");
      return;
    }
    if (kind === "plein" && !vue.vu(id) && !(compte(`plein-jour:${d.id}`, PLEIN_PAR_JOUR, false) && compte(`plein:${d.id}`, PLEIN_PAR_MINUTE))) {
      refus(res, 429, "too soon");
      return;
    }
    if (vue.vu(id)) { res.json({ ok: true, deja: true }); return; }
    // Le trajet de l'autoradio va au carnet des trajets, que la maison réponde ou non (rangé une fois).
    if (kind === "trajet") {
      if (d.owner) try { deps.trajets?.ajouterVoiture(d.owner, (forme.data as { trip: Record<string, unknown> }).trip); } catch { log(`[voiture] ${d.id} : trajet non rangé dans le carnet`); }
    }
    if ((kind === "defauts" || kind === "effacement") && (forme.data as { diag?: z.infer<typeof diag> | null }).diag) garde(d, (forme.data as { diag: z.infer<typeof diag> }).diag);
    // Le même élément envoyé deux fois en même temps : le second attend son tour chez l'application.
    if (enCours.has(id)) { refus(res, 429, "too soon"); return; }
    enCours.add(id);
    try {
      if (kind === "kilometrage") {
        // Le recalage : son heure ne compte pas (son ordre dans la file le place parmi les trajets).
        const r = await recaleKilometrage(deps.ha, deps.reglages?.(), (forme.data as z.infer<typeof kilometrageSchema>).km);
        if (!r.ok) {
          panne(`kilometrage:${r.status}:${r.cause}`, d, `file (kilometrage) ${r.status} « ${r.error} » : ${r.cause}`);
          refus(res, r.status, r.error);
          return;
        }
        vue.note(id);
        note(`km-jour:${d.id}`);
        log(`[voiture] ${d.id} : kilométrage recalé`);
        res.json({ ok: true, deja: false });
        return;
      }
      if (kind === "plein") {
        if (deps.pompe?.dejaDuTelephone(d.owner, forme.data as Plein)) {
          vue.note(id);
          log(`[voiture] ${d.id} : plein déjà enregistré depuis le téléphone`);
          res.json({ ok: true, deja: true });
          return;
        }
        const r = await faitPlein(deps.ha, deps.reglages?.(), forme.data as Plein);
        if (!r.ok) {
          panne(`plein:${r.status}:${r.cause}`, d, `file (plein) ${r.status} « ${r.error} » : ${r.cause}`);
          refus(res, r.status, r.error);
          return;
        }
        vue.note(id);
        note(`plein-jour:${d.id}`);
        deps.pompe?.noter(d.owner, forme.data as Plein, false);
        log(`[voiture] ${d.id} : plein enregistré`);
        res.json({ ok: true, deja: false });
        return;
      }
      if (kind === "geste") {
        const geste = (forme.data as z.infer<typeof gesteSchema>).geste;
        // Un geste fait hors ligne avec une horloge fausse (`heure_douteuse`) ne se perd pas : le site le
        // date à sa propre heure de réception. Son identifiant le garde d'être fait deux fois.
        if (!douteuse && Math.abs(now() - at) > JOUR) { log(`[voiture] ${d.id} : geste trop vieux, refusé`); refus(res, 409, "trop tard"); return; }
        const reglages = deps.reglages?.();
        if (!reglages) { panne("geste:reglages", d, `file (geste) 503 « non réglé » : ${REGLAGES_ABSENTS}`); refus(res, 503, "non réglé"); return; }
        const bouton = (VOITURE_GESTES as readonly string[]).includes(geste) ? reglages.gestes[geste as VoitureGeste] : undefined;
        // Deuxième verrou (le premier est au chargement de voiture.json) : rien d'autre qu'un input_button.
        if (!bouton || !/^input_button\.[a-z0-9_]{1,80}$/.test(bouton)) { refus(res, 404, "geste inconnu"); return; }
        try {
          await deps.ha.call("input_button", "press", [bouton], {});
        } catch {
          panne("geste:maison", d, "file (geste) 502 « maison injoignable » : Home Assistant n'a pas pressé le bouton");
          refus(res, 502, "maison injoignable");
          return;
        }
        vue.note(id);
        log(`[voiture] ${d.id} : geste « ${geste} » fait${douteuse ? " (heure de l'appareil douteuse : daté à la réception)" : ""}`);
        res.json({ ok: true, deja: false });
        return;
      }
      const f = forme.data as { device: string; trip?: unknown; diag?: z.infer<typeof diag> | null };
      // Un effacement sans relevé : rien n'est envoyé à la maison. Des listes vides diraient « 0 code »,
      // et un envoi sans relevé éteindrait les capteurs de défauts : les dernières valeurs connues restent.
      if (kind === "effacement" && !f.diag) {
        vue.note(id);
        log(`[voiture] ${d.id} : effacement sans relevé, rien à relayer`);
        res.json({ ok: true, deja: false });
        return;
      }
      if (!deps.webhook) { panne("file:relais", d, `file (${kind}) 503 « non réglé » : ${RELAIS_ABSENT}`); refus(res, 503, "non réglé"); return; }
      // Une horloge douteuse, ou à plus de 30 jours de celle du site : daté à la réception.
      const ts = douteuse || Math.abs(now() - at) > HEURE_CRUE_MS ? now() : at;
      const body = { available: false, ts, device: f.device, pids: {}, ...(kind === "trajet" ? { trip: f.trip } : { diag: f.diag }) };
      if (!(await deps.webhook(body).catch(() => false))) {
        panne("file:maison", d, `file (${kind}) 502 « maison injoignable » : ${pourquoiWebhook()}`);
        refus(res, 502, "maison injoignable");
        return;
      }
      vue.note(id);
      if (kind === "trajet") deps.resume?.trajet(d.owner, f.trip as Trajet);
      if (kind === "effacement") log(`[voiture] défauts effacés depuis l'autoradio (${d.id}) : ${f.diag?.last_clear?.success ? "réussi" : "échoué"}`);
      else log(`[voiture] ${d.id} : ${kind === "trajet" ? "trajet" : "défauts"} relayé`);
      res.json({ ok: true, deja: false });
    } finally {
      enCours.delete(id);
    }
  });

  router.get("/voiture/carnet", async (req: Signe, res: Response) => {
    const d = voiture(req, res);
    if (!d) return;
    if (!compte(`carnet:${d.id}`, [[CARNET_PAR_MINUTE, 60_000]])) { refus(res, 429, "too soon"); return; }
    const reglages = deps.reglages?.();
    if (!reglages?.carnet) {
      panne("carnet:reglages", d, `carnet 503 « non réglé » : ${reglages ? "voiture.json n'a pas de bloc « carnet »" : REGLAGES_ABSENTS}`);
      refus(res, 503, "non réglé");
      return;
    }
    // La météo est demandée en même temps que les états ; en panne, elle vaut null et le carnet répond.
    const meteo: Promise<MeteoVoiture | null> = deps.meteo ? Promise.resolve().then(deps.meteo).catch(() => null) : Promise.resolve(null);
    let states: Awaited<ReturnType<typeof deps.ha.states>>;
    try {
      states = await deps.ha.states();
    } catch {
      panne("carnet:maison", d, "carnet 502 « maison injoignable » : les états de Home Assistant n'ont pas été lus");
      refus(res, 502, "maison injoignable");
      return;
    }
    const m = await meteo;
    if (!m) panne("carnet:meteo", d, `carnet rendu sans météo : ${deps.meteo ? "igor-geo n'a pas donné de météo (voir son diagnostic)" : "igor-geo n'est pas réglé"}`);
    const c = d.owner ? deps.releves?.correction(d.owner, correctionPleins(states, reglages)) : undefined;
    const correction = c && c.source !== "aucune" ? c.valeur : null;
    res.json({ ok: true, at: now(), ...lireCarnet(states, reglages), correction, meteo: m });
  });
}
