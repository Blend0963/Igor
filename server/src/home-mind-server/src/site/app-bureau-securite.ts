/**
 * L'onglet « Sécurité » de la fenêtre « Maison » du PC (croquis 229) : la caméra, l'alarme, les détecteurs et ce qui
 * s'est passé aujourd'hui. Sur la porte des appareils (requêtes signées), derrière le refus de `appBureauRoutes`, et
 * réservé au PC ADMINISTRATEUR (403 pour tout autre).
 *
 *   GET  /bureau/maison/securite → { alarme: Alarme | null, depuis: ms | null,
 *                                    camera: { nom, positions: [texte] (≤ 6), position | null, masquee: bool | null } | null,
 *                                    detecteurs: [{ genre, nom, etat: "detecte" | "calme" | "indisponible", depuis }] (≤ 12),
 *                                    journal: [{ quoi: "armee" | "desarmee" | "declenchee" | "detecte", genre?, nom?, a }] (≤ 30) }
 *   GET  /bureau/maison/camera   → une image (JPEG ou PNG, 1 Mio au plus) ; 404 sans caméra, 409 { error: "masquee" }
 *   POST /bureau/maison/camera   { position } ou { masquee, confirme? } → { ok: true } ; masquer pendant que l'alarme
 *                                est armée ou sonne : 409 { question, confirme } d'abord
 *
 * Les règles :
 *  - le PC ne nomme aucune entité : la caméra, sa position, son masque, l'interrupteur de l'alarme sont ceux des Réglages
 *    d'Igor (famille « La maison qui écoute »), dans les bornes du rôle (`deviceReach`), relues à chaque requête. Une
 *    entité choisie là par le propriétaire est lue ici même si elle est protégée ailleurs (DEVICE_PROTECTED_ENTITIES) ;
 *  - une caméra masquée n'est pas lue : aucune image ne part. Rien n'est gardé, ni sur le disque ni en mémoire ;
 *  - sans liste de détecteurs dans les Réglages : les détecteurs rangés dans une pièce, sauf ceux que le mur masque ;
 *  - DÉSARMER n'existe pas ici : `POST /alarme/desarmer`, avec le code ;
 *  - quotas par PC : sécurité 60/min, image 90/min, geste 20/min ; Home Assistant muet : 503.
 */
import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { SiteState } from "./router.js";
import { nomNet } from "./app-bureau-maison.js";
import { JETON } from "./bureau-confirme.js";
import { alarmeVue, type AlarmeChoisie } from "./app-bureau-maison-vue.js";
import type { AppBureauMaisonGestesOptions } from "./app-bureau-maison-gestes.js";
import { dateLocale, minuitLocal } from "./montre-calculs.js";

export const SECURITE_PAR_MINUTE = 60;
export const CAMERA_PAR_MINUTE = 90;
export const GESTE_CAMERA_PAR_MINUTE = 20;
export const IMAGE_MAX = 1024 * 1024;
export const DETECTEURS_MAX = 12;
export const POSITIONS_MAX = 6;
export const JOURNAL_MAX = 30;
const JOURNAL_GARDE_MS = 20_000;
/** Un détecteur de mouvement bavarde : deux passages à moins de cinq minutes n'en font qu'un. */
const MEME_PASSAGE_MS = 5 * 60_000;
const NOM = 40;
const REFUS = { error: "not allowed" };
const MAUVAIS = { error: "bad request" };
const PANNE = { error: "unavailable" };

export type GenreDetecteur = "mouvement" | "ouverture" | "fumee" | "gaz" | "monoxyde" | "eau";
const GENRES: Readonly<Record<string, GenreDetecteur>> = {
  motion: "mouvement", occupancy: "mouvement", presence: "mouvement", door: "ouverture", window: "ouverture", opening: "ouverture", garage_door: "ouverture",
  smoke: "fumee", gas: "gaz", carbon_monoxide: "monoxyde", moisture: "eau",
};
const RANG: readonly GenreDetecteur[] = ["mouvement", "ouverture", "fumee", "gaz", "monoxyde", "eau"];

const gesteSchema = z.union([
  z.object({ position: z.string().min(1).max(NOM) }).strict(),
  z.object({ masquee: z.boolean(), confirme: z.string().regex(JETON).optional() }).strict(),
]);

export interface ReglagesSecurite {
  /** Un réglage du cœur, lu à chaque fois (settings/schema.ts). */
  reglage: (cle: string) => unknown;
  fuseau: () => string;
}
const entite = (r: ReglagesSecurite | undefined, cle: string, motif: RegExp): string | undefined => {
  const v = r?.reglage(cle);
  return typeof v === "string" && v.length <= 120 && motif.test(v) ? v : undefined;
};
/** Les deux entités de l'alarme choisies dans les Réglages : celle qui dit « armée », celle qui dit « elle sonne ». */
export const alarmeChoisie = (r: ReglagesSecurite | undefined): AlarmeChoisie => ({
  armee: entite(r, "alarme_armee", /^(alarm_control_panel|input_boolean)\.[a-z0-9_]+$/),
  sonne: entite(r, "alarme_entite", /^(alarm_control_panel|binary_sensor|input_boolean)\.[a-z0-9_]+$/),
});

export interface AppBureauSecuriteOptions extends AppBureauMaisonGestesOptions {
  reglages?: ReglagesSecurite;
  now: () => number;
}

interface Ligne { quoi: "armee" | "desarmee" | "declenchee" | "detecte"; genre?: GenreDetecteur; nom?: string; a: number }
interface Detecteur { id: string; genre: GenreDetecteur; nom: string; etat: "detecte" | "calme" | "indisponible"; depuis: number | null }

/** À brancher après `appBureauMaisonGestesRoutes`. */
export function appBureauSecuriteRoutes(router: Router, options: AppBureauSecuriteOptions): void {
  const o = options.outils;
  if (!o) return;
  const instant = (v: unknown): number | null => { const t = typeof v === "string" ? Date.parse(v) : NaN; return Number.isFinite(t) && t > 0 ? t : null; };
  const camera = (): string | undefined => entite(options.reglages, "alarme_camera", /^camera\.[a-z0-9_]+$/);
  const position = (): string | undefined => entite(options.reglages, "camera_position", /^(select|input_select)\.[a-z0-9_]+$/);
  const masque = (): string | undefined => entite(options.reglages, "camera_masque", /^(switch|input_boolean)\.[a-z0-9_]+$/);
  const positionsDe = (s: SiteState | undefined): string[] => {
    const l = s?.attributes?.options;
    return Array.isArray(l) ? l.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= NOM && !/[<>]/.test(x) && nomNet(x, NOM) === x).slice(0, POSITIONS_MAX) : [];
  };
  let garde: { cle: string; a: number; lignes: Ligne[] } | undefined;

  /** Ce qui s'est passé depuis minuit (heure de la maison), le plus récent d'abord ; illisible : rien. */
  const journal = async (alarme: { armee?: string; sonne?: string }, detecteurs: readonly Detecteur[]): Promise<Ligne[]> => {
    const ids = [...new Set([alarme.armee, alarme.sonne, ...detecteurs.map((d) => d.id)].filter((x): x is string => !!x))];
    if (!ids.length || !options.ha.history) return [];
    const now = options.now(), cle = ids.join(",");
    if (garde && garde.cle === cle && now - garde.a >= 0 && now - garde.a < JOURNAL_GARDE_MS) return garde.lignes;
    let brut: unknown;
    const fuseau = options.reglages?.fuseau() ?? "Europe/Paris";
    const debut = minuitLocal(dateLocale(now, fuseau), fuseau);
    try { brut = await options.ha.history(new Date(debut).toISOString(), ids); } catch { return garde?.cle === cle ? garde.lignes : []; }
    const lignes: Ligne[] = [];
    for (const serie of Array.isArray(brut) ? brut : []) {
      if (!Array.isArray(serie) || !serie.length) continue;
      const id = (serie[0] as { entity_id?: unknown })?.entity_id;
      const det = detecteurs.find((d) => d.id === id);
      let avant: string | undefined, dernier = -Infinity;
      // Le premier état est celui de minuit : ce n'est pas un événement.
      for (const x of serie as { state?: unknown; last_changed?: unknown }[]) {
        const etat = typeof x?.state === "string" ? x.state : "", a = instant(x?.last_changed);
        if (etat === "unavailable" || etat === "unknown" || etat === "") continue;
        const change = avant !== undefined && etat !== avant;
        avant = etat;
        if (!change || a === null || a < debut || a > now + 60_000) continue;
        if (id === alarme.sonne && (etat === "triggered" || (etat === "on" && id !== alarme.armee))) lignes.push({ quoi: "declenchee", a });
        else if (id === alarme.armee && (etat === "on" || etat.startsWith("armed_"))) lignes.push({ quoi: "armee", a });
        else if (id === alarme.armee && (etat === "off" || etat === "disarmed")) lignes.push({ quoi: "desarmee", a });
        else if (det && etat === "on") {
          if (a - dernier >= MEME_PASSAGE_MS) lignes.push({ quoi: "detecte", genre: det.genre, nom: det.nom, a });
          dernier = a;
        }
      }
    }
    lignes.sort((x, y) => y.a - x.a);
    garde = { cle, a: now, lignes: lignes.slice(0, JOURNAL_MAX) };
    return garde.lignes;
  };

  router.get("/bureau/maison/securite", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!o.administrateur(req, res)) return;
    if (!o.quota(req, res, "securite", SECURITE_PAR_MINUTE)) return;
    const { device, role } = o.qui(req);
    try {
      const [reach, etats, reg] = await Promise.all([options.reach(role), options.ha.states(), o.registre()]);
      const lu = (id: string | undefined): SiteState | undefined => (id && reach.mayRead(id) ? etats.find((s) => s.entity_id === id) : undefined);
      const choisie = alarmeChoisie(options.reglages);
      const alarme = alarmeVue({ reach, etats, protegees: options.protegees, alarme: choisie }, role.disarm && !options.bloque(device.id));

      const voulus = options.reglages?.reglage("securite_detecteurs");
      const liste = Array.isArray(voulus) ? voulus.filter((x): x is string => typeof x === "string") : [];
      const perso = options.perso?.() ?? {}, pieces = o.nomsDesPieces(reg);
      const detecteurs: Detecteur[] = [];
      for (const s of etats) {
        const id = s.entity_id;
        if (typeof id !== "string" || !/^binary_sensor\.[a-z0-9_]+$/.test(id) || !reach.mayRead(id)) continue;
        const classe = s.attributes?.device_class;
        const genre = typeof classe === "string" && Object.hasOwn(GENRES, classe) ? GENRES[classe] : undefined;
        const zone = reg?.entities.get(id)?.piece;
        const choix = Object.hasOwn(perso, id) ? perso[id] : undefined;
        const garder = liste.length ? liste.includes(id) : genre !== undefined && !options.protegees?.has(id) && !choix?.masque && zone !== undefined && pieces.has(zone);
        if (!garder) continue;
        detecteurs.push({
          id, genre: genre ?? "mouvement", nom: nomNet(choix?.nom, NOM) || nomNet(s.attributes?.friendly_name, NOM) || "Détecteur",
          etat: s.state === "on" ? "detecte" : s.state === "off" ? "calme" : "indisponible", depuis: instant(s.last_changed),
        });
      }
      detecteurs.sort((a, b) => RANG.indexOf(a.genre) - RANG.indexOf(b.genre) || a.nom.localeCompare(b.nom, "fr") || (a.id < b.id ? -1 : 1));
      detecteurs.splice(DETECTEURS_MAX);

      const cam = lu(camera()), pos = lu(position()), msq = lu(masque());
      const positions = pos && reach.mayCall(`${pos.entity_id.split(".")[0]}.select_option`, [pos.entity_id]) ? positionsDe(pos) : [];
      const lisibles = { armee: choisie.armee ?? (alarme && lu(alarme.id) ? alarme.id : undefined), sonne: choisie.sonne };
      const depuis = alarme ? instant(etats.find((s) => s.entity_id === (alarme.alarme.etat === "declenchee" && choisie.sonne ? choisie.sonne : alarme.id))?.last_changed) : null;
      res.json({
        alarme: alarme?.alarme ?? null, depuis,
        camera: cam ? {
          nom: nomNet(cam.attributes?.friendly_name, NOM) || "Caméra", positions,
          position: pos && positions.includes(pos.state) ? pos.state : null,
          masquee: msq && (msq.state === "on" || msq.state === "off") ? msq.state === "on" : null,
        } : null,
        detecteurs: detecteurs.map(({ genre, nom, etat, depuis: d }) => ({ genre, nom, etat, depuis: d })),
        journal: await journal({ armee: lu(lisibles.armee) ? lisibles.armee : undefined, sonne: lu(lisibles.sonne) ? lisibles.sonne : undefined }, detecteurs),
      });
    } catch {
      res.status(503).json(PANNE);
    }
  });

  router.get("/bureau/maison/camera", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!o.administrateur(req, res)) return;
    if (!o.quota(req, res, "camera", CAMERA_PAR_MINUTE)) return;
    const { role } = o.qui(req);
    try {
      const [reach, etats] = await Promise.all([options.reach(role), options.ha.states()]);
      const id = camera(), m = masque();
      if (!id || !options.ha.picture || !reach.mayRead(id) || !etats.some((s) => s.entity_id === id)) { res.status(404).json({ error: "aucune_camera" }); return; }
      // Masquée, ou masque illisible : aucune image. On préfère ne rien montrer.
      if (m && etats.find((s) => s.entity_id === m)?.state !== "off") { res.status(409).json({ error: "masquee" }); return; }
      const image = await options.ha.picture(`/api/camera_proxy/${id}`);
      const type = image.type.split(";")[0].trim().toLowerCase();
      if (!/^image\/(jpeg|jpg|png)$/.test(type) || !image.body.length || image.body.length > IMAGE_MAX) { res.status(503).json(PANNE); return; }
      res.setHeader("Content-Type", type === "image/png" ? "image/png" : "image/jpeg");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.end(image.body);
    } catch {
      res.status(503).json(PANNE);
    }
  });

  router.post("/bureau/maison/camera", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!o.administrateur(req, res)) return;
    const { device, role } = o.qui(req);
    const parsed = gesteSchema.safeParse(options.bodyOf(req));
    if (!parsed.success) { res.status(400).json(MAUVAIS); return; }
    if (!o.quota(req, res, "geste camera", GESTE_CAMERA_PAR_MINUTE)) return;
    const corps = parsed.data;
    const refuse = (): void => { options.log(`[app] ${device.id} (${role.name}): REFUSÉ, maison caméra`); res.status(403).json(REFUS); };
    try {
      const [reach, etats] = await Promise.all([options.reach(role), options.ha.states()]);
      const s = etats.find((x) => x.entity_id === ("position" in corps ? position() : masque()));
      if (!s || !reach.mayRead(s.entity_id)) return refuse();
      const dom = s.entity_id.split(".")[0];
      const service = "position" in corps ? "select_option" : corps.masquee ? "turn_on" : "turn_off";
      if (!reach.mayCall(`${dom}.${service}`, [s.entity_id])) return refuse();
      if ("position" in corps) {
        if (!positionsDe(s).includes(corps.position)) return refuse();
        await options.ha.call(dom, service, [s.entity_id], { option: corps.position });
      } else {
        // Masquer la caméra pendant que l'alarme veille : une question d'abord.
        const a = alarmeVue({ reach, etats, protegees: options.protegees, alarme: alarmeChoisie(options.reglages) }, false)?.alarme.etat;
        if (corps.masquee && a !== undefined && a !== "desarmee" &&
          !o.confirme(req, res, ["camera", s.entity_id, service].join("|"), a === "inconnue" ? "Masquer la caméra ?" : "L'alarme est armée. Masquer la caméra ?", corps.confirme)) return;
        await options.ha.call(dom, service, [s.entity_id], {});
      }
      options.log(`[app] ${device.id} (${role.name}): maison, caméra ${"position" in corps ? "tournée" : corps.masquee ? "masquée" : "montrée"}`);
      res.json({ ok: true });
    } catch {
      res.status(503).json(PANNE);
    }
  });
}
