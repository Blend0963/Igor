/**
 * Les routes nées avec la 0.129.0 : trafic, règles, pause et domaine du DNS, mise à jour des conteneurs, enregistrement
 * de ce qui est neuf (`/bureau/homelab…` et `/homelab…`, mêmes gardes) ; aide et procédures (`/bureau/homelab…` seul).
 */
import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { OneShot } from "../../llm/one-shot.js";
import type { OutilsMaison } from "../app-bureau-maison.js";
import { JETON } from "../bureau-confirme.js";
import type { HaAsk } from "../ha-ws.js";
import { empreinteId } from "../mur/machines-modele.js";
import type { Role } from "../roles.js";
import type { HaGate } from "../router.js";
import { aideSchema, demanderAide } from "./aide.js";
import { domaineNet, preuveDeRegle, questionDomaine, questionPause, type Pause } from "./dns.js";
import type { Historiques } from "./courbes.js";
import type { Lu } from "./lecture.js";
import { MAJ_MAX, mettreAJour, preparer, questionMaj } from "./maj.js";
import { creerProcedures, idProcedure, procedureSchema } from "./procedures.js";
import { matriceDesRegles } from "./regles.js";
import { passerellesDe } from "./routeur.js";
import { entitesParElement } from "./serveurs.js";
import { traficDe } from "./trafic.js";

export type Garde = (req: Request, res: Response, geste: string, parMinute: number) => Role | undefined;
const LECTURES = 60, ACTIONS = 20, AIDES = 10;
const MAUVAIS = { error: "bad request" }, PANNE = { error: "unavailable" }, REFUS = { error: "not allowed" };
const jeton = z.string().regex(JETON).optional(), idElement = z.string().regex(/^[hra]_[a-z0-9]{6,16}$/);
const pauseSchema = z.strictObject({ minutes: z.union([z.literal(0), z.literal(5), z.literal(30)]), confirme: jeton });
const domaineSchema = z.strictObject({ domaine: z.string().max(253), autoriser: z.boolean(), confirme: jeton });
const majSchema = z.strictObject({ ids: z.array(idElement).min(1).max(MAJ_MAX), confirme: jeton });
const enregistrerSchema = z.strictObject({ ids: z.array(idElement).min(1).max(200) });
const retirerSchema = z.strictObject({ id: idProcedure });

export interface HomelabRoutesOptions {
  outils: OutilsMaison; garde: Garde; lire: (role: Role) => Promise<Lu | undefined>;
  ha: Pick<HaGate, "call" | "states">; ask?: HaAsk; bodyOf: (req: Request) => unknown; log: (l: string) => void; now: () => number;
  historiques: Historiques; pause: Pause; peutSuspendre: (domaine: string, service: string) => Promise<boolean>;
  dataDir?: string; aide?: OneShot; cleLien?: () => string | undefined; dormir?: (ms: number) => Promise<void>;
}

export function homelabRoutes(router: Router, options: HomelabRoutesOptions): void {
  const { outils: o, garde, lire } = options, deux = (x: string): string[] => [`/bureau/homelab/${x}`, `/homelab/${x}`];
  const dormir = options.dormir ?? ((ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms).unref(); }));
  const procedures = creerProcedures(options.dataDir);
  /** Une route : la garde, le corps, puis le travail ; une panne vaut 503, jamais un demi-succès. */
  const poster = <T>(chemins: string | string[], geste: string, parMinute: number, schema: z.ZodType<T>, faire: (x: T, role: Role, req: Request, res: Response) => Promise<void> | void): void => {
    router.post(chemins, async (req: Request, res: Response) => {
      const role = garde(req, res, geste, parMinute);
      if (!role) return;
      const corps = schema.safeParse(options.bodyOf(req));
      if (!corps.success) { res.status(400).json(MAUVAIS); return; }
      try { await faire(corps.data, role, req, res); } catch { if (!res.headersSent) res.status(503).json(PANNE); }
    });
  };
  const lecture = (chemin: string, rendre: (l: Lu) => unknown): void => {
    router.get(deux(chemin), async (req: Request, res: Response) => {
      const role = garde(req, res, "homelab", LECTURES);
      if (!role) return;
      try { const l = await lire(role); if (l) res.json(await rendre(l)); else res.status(503).json(PANNE); } catch { if (!res.headersSent) res.status(503).json(PANNE); }
    });
  };
  const refuser = (req: Request, res: Response): void => { const { device, role } = o.qui(req); options.log(`[app] ${device.id} (${role.name}): REFUSÉ, homelab`); res.status(403).json(REFUS); };
  const noter = (req: Request, quoi: string): void => { const { device, role } = o.qui(req); options.log(`[app] ${device.id} (${role.name}): homelab, ${quoi}`); };

  lecture("trafic", (l) => traficDe(l, options.ask, options.now()));
  lecture("courbes", (l) => options.historiques.courbes({ m: l.m, par: entitesParElement(l, l.elementDe), passerelles: passerellesDe(l, l.m), d: l }));
  lecture("regles", (l) => matriceDesRegles(l.m, l.s));

  poster(deux("pause"), "homelab action", ACTIONS, pauseSchema, async ({ minutes, confirme }, role, req, res) => {
    const l = await lire(role), p = l?.dns?.protection;
    if (!l) { res.status(503).json(PANNE); return; }
    if (!p) { res.status(404).json({ error: "inconnue" }); return; }
    if (!minutes) {
      await options.ha.call("switch", "turn_on", [p.entite], {});
      options.pause.noter(null);
    } else {
      if (!l.reach.mayCall("adguard.pause_protection", [])) { refuser(req, res); return; }
      if (!(await options.peutSuspendre("adguard", "pause_protection"))) { res.status(404).json({ error: "inconnue" }); return; }
      if (!o.confirme(req, res, `homelab pause ${minutes}`, questionPause(minutes), confirme)) return;
      // AdGuard tient lui-même la durée : il se rallume même si Igor ou Home Assistant s'arrête.
      await options.ha.call("adguard", "pause_protection", [], { duration: { minutes } });
      options.pause.noter(options.now() + minutes * 60_000);
    }
    noter(req, minutes ? `protection du DNS suspendue ${minutes} min` : "protection du DNS rétablie");
    res.json({ ok: true });
  });

  poster(deux("domaine"), "homelab action", ACTIONS, domaineSchema, async (x, role, req, res) => {
    const domaine = domaineNet(x.domaine);
    if (!domaine) { res.status(400).json(MAUVAIS); return; }
    const l = await lire(role);
    if (!l) { res.status(503).json(PANNE); return; }
    // `nives.dns_rule` est fermé partout ailleurs (router.ts NEVER) : ici, c'est le droit sur la protection du DNS qui vaut.
    if (!l.dns?.protection) { refuser(req, res); return; }
    if (!o.confirme(req, res, `homelab domaine ${x.autoriser ? "autoriser" : "bloquer"} ${domaine}`, questionDomaine(domaine, x.autoriser), x.confirme)) return;
    const action = x.autoriser ? "autoriser" : "bloquer", preuve = preuveDeRegle(domaine, action, options.now(), options.cleLien?.());
    if (!preuve) { options.log("[homelab] domaine : Home Assistant n'est pas appairé, il refuserait l'ordre"); res.status(503).json(PANNE); return; }
    await options.ha.call("nives", "dns_rule", [], { domaine, action, preuve });
    noter(req, `un domaine ${x.autoriser ? "autorisé" : "bloqué"}`);
    res.json({ ok: true });
  });

  let enCours = false;
  poster(deux("maj"), "homelab action", ACTIONS, majSchema, async ({ ids, confirme }, role, req, res) => {
    const l = await lire(role), prets = l && preparer(l, [...new Set(ids)]);
    if (!l) { res.status(503).json(PANNE); return; }
    if (!prets) { res.status(404).json({ error: "inconnue" }); return; }
    const { lots, ecartes } = prets;
    if (enCours) { res.status(429).json({ error: "en_cours" }); return; }
    // Le jeton vaut pour cette question exacte : si l'instantané n'est plus possible entre-temps, elle est reposée.
    const question = questionMaj(lots), quoi = empreinteId("m", JSON.stringify([question, lots.map((x) => [x.bouton ?? "", x.compte ?? "", x.conteneurs.map((c) => c.entite).sort()])]));
    if (!o.confirme(req, res, `homelab maj ${quoi}`, question, confirme)) return;
    enCours = true;
    try {
      const r = await mettreAJour(lots, { ha: options.ha, dormir, log: options.log });
      r.refusees.push(...ecartes);
      noter(req, `${r.faites} mise(s) à jour de conteneur lancée(s), ${r.instantanes.length} instantané(s) créé(s), ${r.nonVerifies.length} demandé(s) sans vérification, ${r.refusees.length} refusée(s)`);
      res.json({ ok: true, ...r });
    } finally { enCours = false; }
  });

  poster(deux("enregistrer"), "homelab action", ACTIONS, enregistrerSchema, async ({ ids }, role, req, res) => {
    const l = await lire(role);
    if (!l) { res.status(503).json(PANNE); return; }
    const n = l.nouveaux.enregistrer(ids, l.m);
    if (!n) { res.status(404).json({ error: "inconnue" }); return; }
    noter(req, `${n} élément(s) enregistré(s)`);
    res.json({ ok: true });
  });

  // PC administrateur seulement.
  poster("/bureau/homelab/aide", "homelab aide", AIDES, aideSchema, async (x, _role, req, res) => {
    const r = options.aide && await demanderAide(x, options.aide);
    if (!r) { res.status(503).json(PANNE); return; }
    // Ni la question, ni la sortie, ni les commandes.
    noter(req, "une aide demandée");
    res.json(r);
  });
  router.get("/bureau/homelab/procedures", (req: Request, res: Response) => {
    if (!garde(req, res, "homelab", LECTURES)) return;
    const l = procedures.lire();
    if (l) res.json({ procedures: l }); else res.status(503).json(PANNE);
  });
  poster("/bureau/homelab/procedures", "homelab action", ACTIONS, procedureSchema, (x, _role, _req, res) => {
    const r = procedures.ajouter(x);
    if (typeof r === "object") res.json({ ok: true, ...r }); else if (r === "abime") res.status(503).json(PANNE); else res.status(400).json({ error: r === "plein" ? "plein" : "bad request" });
  });
  poster("/bureau/homelab/procedures/retirer", "homelab action", ACTIONS, retirerSchema, ({ id }, _role, _req, res) => {
    const r = procedures.retirer(id);
    if (r === true) res.json({ ok: true }); else res.status(r === false ? 404 : 503).json(r === false ? { error: "inconnue" } : PANNE);
  });
}
