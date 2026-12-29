/**
 * La fenêtre « Maison » du PC : les gestes qui ne sont pas une tuile. Sur la porte des appareils (requêtes signées),
 * derrière le refus de `appBureauRoutes`, et réservés au PC ADMINISTRATEUR (403 pour le PC borné et tout autre rôle).
 *
 *   POST /bureau/maison/ambiance  { id, confirme? }    → { ok: true } ou 409 { question, confirme }
 *   POST /bureau/maison/eteindre  {}                   → { ok: true, eteintes: n }
 *   POST /bureau/maison/alarme    { mode }             → { ok: true, alarme: Alarme }
 *   POST /bureau/maison/serrure   { id, action: "verrouiller"|"deverrouiller", confirme? } → { ok: true }
 *
 * Les règles :
 *  - aucune requête ne porte un nom de service ni une liste d'entités : le site traduit (`AMBIANCES`, `MODES`,
 *    `light.turn_off`), dans les bornes du rôle (`deviceReach`), relues à chaque requête ;
 *  - une ambiance est une de celles que la vue rend (celles du mur, masques compris), et rien d'autre : un
 *    identifiant d'un autre genre est refusé (400), une ambiance que le mur ne montre pas aussi (403). Comme au mur,
 *    une scène touchée par la personne part au premier appel ; un script, qui peut tout lancer, demande sa
 *    confirmation (`mur/lourdes.ts`, `toucher`) ;
 *  - « tout éteindre » : les lampes allumées que le rôle commande, sans liste venue du PC, 200 au plus, en un
 *    appel ; sans confirmation (décision du propriétaire, 27 décembre 2026) ; une lampe dont l'extinction serait une
 *    action lourde, ou protégée, n'est pas touchée ;
 *  - l'alarme : ARMER seulement, sans code, dans un mode que la centrale offre, et seulement quand elle est
 *    désarmée (changer le mode d'une alarme armée pourrait protéger moins) ; d'un clic, sans question (décision du
 *    propriétaire, 29 décembre 2026 ; un `confirme` d'un PC pas encore à jour est accepté et ne sert à rien).
 *    L'alarme est celle des Réglages d'Igor (`alarme_armee`) ; si c'est un interrupteur, armer l'allume, rien d'autre.
 *    Le journal dit le geste, jamais le mode ni l'entité. DÉSARMER n'existe pas ici : le seul chemin est celui du
 *    téléphone, `POST /alarme/desarmer { code }` (rôle `disarm`, code tapé à chaque fois, vérifié par Home Assistant
 *    seul, jamais gardé ni écrit, trois essais comptés par appareil puis 423, propriétaire prévenu) ;
 *  - la SERRURE se commande (décision du propriétaire, 29 décembre 2026 : « le PC a accès à tout ») par la référence
 *    que la vue a rendue, jamais par son identifiant : verrouiller agit d'un clic, déverrouiller demande une
 *    confirmation, que le service du PC pose dans sa propre fenêtre ;
 *  - quotas par PC (429) : ambiance 10/min, éteindre 6/min, alarme 6/min, serrure 6/min ; Home Assistant muet : 503.
 */
import { alarmeInterrupteur, desarmerait } from "../llm/alarme-interrupteur.js";
import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { Role } from "./roles.js";
import type { HaGate } from "./router.js";
import type { DeviceReach } from "../llm/device-turn.js";
import { ID_MAX, nomNet, type OutilsMaison } from "./app-bureau-maison.js";
import { JETON } from "./bureau-confirme.js";
import { alarmeVue, AMBIANCES, ARMER_INTERRUPTEUR, ambiancesVues, MODES, refSerrure, type AppBureauMaisonVueOptions } from "./app-bureau-maison-vue.js";

export const AMBIANCE_PAR_MINUTE = 10;
export const ETEINDRE_PAR_MINUTE = 6;
export const ALARME_PAR_MINUTE = 6;
export const ETEINDRE_MAX = 200;
const REFUS = { error: "not allowed" };
const MAUVAIS = { error: "bad request" };
const PANNE = { error: "unavailable" };

const ambianceSchema = z.object({
  id: z.string().min(3).max(ID_MAX).regex(/^(scene|script|input_button)\.[a-z0-9_]+$/),
  confirme: z.string().regex(JETON).optional(),
}).strict();
const serrureSchema = z.object({ id: z.string().regex(/^s_[0-9a-f]{12}$/), action: z.enum(["verrouiller", "deverrouiller"]), confirme: z.string().regex(JETON).optional() }).strict();
const alarmeSchema = z.object({
  mode: z.enum(["absence", "presence", "nuit", "vacances"]),
  confirme: z.string().regex(JETON).optional(),
}).strict();

export interface AppBureauMaisonGestesOptions extends AppBureauMaisonVueOptions {
  ha: HaGate;
  reach: (role: Role) => Promise<DeviceReach>;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  log: (line: string) => void;
}

/** À brancher après `appBureauMaisonRoutes`. */
export function appBureauMaisonGestesRoutes(router: Router, options: AppBureauMaisonGestesOptions): void {
  const o = options.outils;
  if (!o) return;
  const domaine = (id: string): string => id.slice(0, id.indexOf("."));

  router.post("/bureau/maison/ambiance", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!o.administrateur(req, res)) return;
    const { device, role } = o.qui(req);
    const parsed = ambianceSchema.safeParse(options.bodyOf(req));
    if (!parsed.success) { res.status(400).json(MAUVAIS); return; }
    const { id } = parsed.data;
    if (!o.quota(req, res, "ambiance", AMBIANCE_PAR_MINUTE)) return;
    try {
      const [reach, etats, reg] = await Promise.all([options.reach(role), options.ha.states(), o.registre()]);
      // La même liste que la vue : ce que le mur montre et que le rôle peut lancer. L'`id` ne vaut rien par lui-même.
      const ambiance = ambiancesVues({ reach, etats, protegees: options.protegees }, reg, o.nomsDesPieces(reg), options.perso?.() ?? {}).find((a) => a.id === id);
      if (!ambiance) {
        options.log(`[app] ${device.id} (${role.name}): REFUSÉ, maison ambiance ${id}`);
        res.status(403).json(REFUS);
        return;
      }
      const service = AMBIANCES[domaine(id)];
      // Une ambiance qui contient l'interrupteur de l'alarme, alors qu'elle veille, pourrait la désarmer sans le code.
      if (await desarmerait({ service, ids: [id] }, async () => etats, alarmeInterrupteur(options.alarme?.().armee ?? ""))) {
        options.log(`[app] ${device.id} (${role.name}): REFUSÉ, maison ambiance ${id} (l'alarme est armée)`);
        res.status(409).json({ error: "alarme_armee" });
        return;
      }
      const q = o.question(service, id, ambiance.nom, true);
      if (q !== undefined && !o.confirme(req, res, ["ambiance", id, service].join("|"), q, parsed.data.confirme)) return;
      const [dom, nom] = service.split(".");
      await options.ha.call(dom, nom, [id], {});
      options.log(`[app] ${device.id} (${role.name}): maison, ambiance ${id}`);
      res.json({ ok: true });
    } catch {
      res.status(503).json(PANNE);
    }
  });

  router.post("/bureau/maison/eteindre", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!o.administrateur(req, res)) return;
    const { device, role } = o.qui(req);
    const corps = options.bodyOf(req);
    // Aucune liste ne vient du PC : le corps est vide, ou la requête est refusée.
    if (!corps || Object.keys(corps).length > 0) { res.status(400).json(MAUVAIS); return; }
    if (!o.quota(req, res, "eteindre", ETEINDRE_PAR_MINUTE)) return;
    try {
      const [reach, etats] = await Promise.all([options.reach(role), options.ha.states()]);
      const ids = etats
        .filter((s) => s.state === "on" && typeof s.entity_id === "string" && s.entity_id.startsWith("light.") && o.visible(reach, s.entity_id) &&
          reach.mayCall("light.turn_off", [s.entity_id]) && o.question("light.turn_off", s.entity_id, "") === undefined)
        .map((s) => s.entity_id).sort().slice(0, ETEINDRE_MAX);
      if (ids.length) await options.ha.call("light", "turn_off", ids, {});
      options.log(`[app] ${device.id} (${role.name}): maison, tout éteindre (${ids.length})`);
      res.json({ ok: true, eteintes: ids.length });
    } catch {
      res.status(503).json(PANNE);
    }
  });

  router.post("/bureau/maison/alarme", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!o.administrateur(req, res)) return;
    const { device, role } = o.qui(req);
    // Le corps ne porte qu'un mode à armer (et le jeton) : ni code, ni service, ni entité, et « désarmer » n'est pas un mode.
    const parsed = alarmeSchema.safeParse(options.bodyOf(req));
    if (!parsed.success) { res.status(400).json(MAUVAIS); return; }
    if (!o.quota(req, res, "alarme", ALARME_PAR_MINUTE)) return;
    try {
      const [reach, etats] = await Promise.all([options.reach(role), options.ha.states()]);
      const peutDesarmer = role.disarm && !options.bloque(device.id);
      const lue = alarmeVue({ reach, etats, protegees: options.protegees, alarme: options.alarme?.() }, peutDesarmer);
      const mode = MODES.find((m) => m.mode === parsed.data.mode)!;
      const interrupteur = !!lue?.id.startsWith("input_boolean.");
      const service = interrupteur ? ARMER_INTERRUPTEUR : mode.service;
      // Armer seulement, une alarme désarmée, dans un mode qu'elle offre à ce rôle.
      if (!lue || lue.alarme.etat !== "desarmee" || !lue.alarme.modes.includes(mode.mode) || !reach.mayCall(service, [lue.id])) {
        options.log(`[app] ${device.id} (${role.name}): REFUSÉ, maison alarme`);
        res.status(403).json(REFUS);
        return;
      }
      const [dom, nom] = service.split(".");
      await options.ha.call(dom, nom, [lue.id], {});
      options.log(`[app] ${device.id} (${role.name}): maison, alarme armée`);
      res.json({ ok: true, alarme: { ...lue.alarme, etat: interrupteur ? "armee" : "en_cours", mode: interrupteur ? null : mode.mode, desarmable: peutDesarmer } });
    } catch {
      res.status(503).json(PANNE);
    }
  });

  router.post("/bureau/maison/serrure", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (!o.administrateur(req, res)) return;
    const { device, role } = o.qui(req);
    const parsed = serrureSchema.safeParse(options.bodyOf(req));
    if (!parsed.success) { res.status(400).json(MAUVAIS); return; }
    if (!o.quota(req, res, "serrure", ALARME_PAR_MINUTE)) return;
    const { id, action, confirme } = parsed.data, geste = action === "verrouiller" ? "lock" : "unlock";
    try {
      const [reach, etats] = await Promise.all([options.reach(role), options.ha.states()]);
      const s = etats.find((x) => /^lock\./.test(x.entity_id) && refSerrure(x.entity_id) === id);
      if (!s || options.protegees?.has(s.entity_id) || !reach.mayRead(s.entity_id) || !reach.mayCall(`lock.${geste}`, [s.entity_id])) {
        options.log(`[app] ${device.id} (${role.name}): REFUSÉ, maison serrure`);
        res.status(403).json(REFUS);
        return;
      }
      if (geste === "unlock" && !o.confirme(req, res, `serrure ${id} unlock`, `Déverrouiller « ${nomNet(s.attributes?.friendly_name, 40) || "la serrure"} » ?`, confirme)) return;
      await options.ha.call("lock", geste, [s.entity_id], {});
      options.log(`[app] ${device.id} (${role.name}): maison, serrure ${geste === "lock" ? "verrouillée" : "déverrouillée"}`);
      res.json({ ok: true });
    } catch {
      if (!res.headersSent) res.status(503).json(PANNE);
    }
  });
}
