/**
 * La page « Homelab » du PC administrateur (demande du propriétaire, 29 décembre 2026) : les machines, le réseau et le
 * DNS de la maison, et leurs commandes. Le modèle est celui de la page Machines du mur (mur/machines-modele.ts), avec
 * les mêmes corrections.
 *
 *   GET  /bureau/homelab                 → { sources, resume, aVoir, zones, elements, tunnel, parefeu, serveurs, stockage,
 *                                            routeur, passerelles, adguard, … } (homelab/serveurs.ts, homelab/routeur.ts)
 *   GET  /bureau/homelab/courbes         → { courbes: { <élément>: [{t, v}] }, passerelles } (homelab/courbes.ts)
 *   GET  /bureau/homelab/reseau          → { etat, bavards, echanges, refuses, regles, notes }
 *   GET  /bureau/homelab/dns?q=&bloquees=1 → { requetes, resume: { total, bloquees, cache, clients, domaines } }
 *   POST /bureau/homelab/action          { ref, sens?: "on"|"off", confirme? }   → { ok }
 *   POST /bureau/homelab/activer         { id, confirme? }                       → { ok, activees }
 *   POST /bureau/homelab/corriger        { id, nom?, type?, zone?, retire? }     → { ok }
 *   et trafic, regles, pause, domaine, maj, enregistrer, aide, procedures : homelab/routes.ts
 *
 * Les règles :
 *  - `/bureau/homelab…` au PC administrateur ; `/homelab…`, les mêmes, au téléphone du propriétaire d'Igor (jamais le mur,
 *    la voiture ni un invité), sauf l'aide et les procédures, au PC seulement ; relu dans les bornes de son rôle (`except`) à chaque requête ;
 *  - une commande se désigne par une référence opaque prise dans la réponse, jamais par un service ni une entité ; elle
 *    n'existe que si Home Assistant a l'entité (un bouton, un interrupteur, un script) et que le rôle peut l'appeler ;
 *  - démarrer agit au premier appel ; tout ce qui coupe (arrêter, redémarrer, un réglage du pare-feu, le tunnel) répond
 *    d'abord 409 `{ question, confirme }`, que le SERVICE du PC pose dans sa propre fenêtre (bureau/igor_bureau) ;
 *  - l'interrupteur de l'alarme ne s'éteint jamais par ici, même relié à une machine ;
 *  - quotas par PC : lectures 60/min, actions 20/min ; Home Assistant muet : 503. Ne sont écrits
 *    que les corrections, ce qui est enregistré, la fin d'une pause et les procédures.
 */
import type { Request, Response, Router } from "express";
import { z } from "zod";
import { desarmerait } from "../llm/alarme-interrupteur.js";
import type { DeviceReach } from "../llm/device-turn.js";
import type { HaAsk } from "./ha-ws.js";
import type { HaGate } from "./router.js";
import { appareilPersonnel, type Role } from "./roles.js";
import { nomNet, type OutilsMaison } from "./app-bureau-maison.js";
import { JETON } from "./bureau-confirme.js";
import type { Machines } from "./mur/machines.js";
import { validerCorrections } from "./mur/machines.js";
import { empreinteId } from "./mur/machines-modele.js";
import { schemaReseau } from "./mur/schema-reseau.js";
import { estProprietaireDIgor } from "./mur/onglets.js";
import type { OneShot } from "../llm/one-shot.js";
import { aVoirDe } from "./homelab/avoir.js";
import { citer, domaineDe, liste, montrer, mots, nombre, objet } from "./homelab/commandes.js";
import { connaitService, memoirePause, montrerDns } from "./homelab/dns.js";
import { eteintes, infos, lireHomelab, type Lu } from "./homelab/lecture.js";
import { sourceDe } from "./homelab/nouveaux.js";
import { proxmoxDe } from "./homelab/proxmox.js";
import { creerHistoriques } from "./homelab/courbes.js";
import { adguardDe, passerellesDe, routeurDe, zonesDe } from "./homelab/routeur.js";
import { entitesParElement, mesuresDe, serveursDe, stockageDe } from "./homelab/serveurs.js";
import { homelabRoutes, type Garde } from "./homelab/routes.js";
export { commandesDe, gesteDe } from "./homelab/commandes.js";

export const HOMELAB_PAR_MINUTE = 60;
export const ACTIONS_PAR_MINUTE = 20;
const DNS_LUES = 400, DNS_RENDUES = 200, LIGNES = 150, DELAI_MS = 15_000, HISTORIQUE_MS = 3_000;
const MAUVAIS = { error: "bad request" }, PANNE = { error: "unavailable" }, REFUS = { error: "not allowed" };

const ref = z.string().regex(/^c_[0-9a-f]{12}$/), idElement = z.string().regex(/^[hra]_[a-z0-9]{6,16}$/), jeton = z.string().regex(JETON).optional();
const actionSchema = z.strictObject({ ref, sens: z.enum(["on", "off"]).optional(), confirme: jeton });
const activerSchema = z.strictObject({ id: idElement, confirme: jeton });
const corrigerSchema = z.strictObject({
  id: idElement, nom: z.string().max(40).optional(), type: z.enum(["vm", "ct", "hote", "reseau", "appareil"]).optional(), zone: z.string().max(40).nullable().optional(), retire: z.boolean().optional(),
}).refine((c) => Object.keys(c).length > 1);

export interface AppBureauHomelabOptions {
  outils: OutilsMaison | undefined;
  /** Le modèle du mur (mur/machines.ts) ; absent tant que le mur n'est pas branché : 503. */
  machines?: () => Machines | undefined;
  ha: Pick<HaGate, "call" | "states">;
  ask?: HaAsk;
  /** Jamais commandées d'ici : l'interrupteur de l'alarme, le masque de la caméra, les entités protégées. */
  interdites?: () => ReadonlySet<string>;
  reach: (role: Role) => Promise<DeviceReach>;
  bodyOf: (req: Request) => unknown;
  log: (ligne: string) => void;
  now?: () => number;
  /** Le propriétaire d'Igor : son téléphone ouvre `/homelab`. */
  proprietaire?: () => string | undefined;
  /** Les fichiers privés (pause, procédures) ; sans lui, rien n'est gardé. */
  dataDir?: string;
  /** Le modèle de « Demander à Igor », sans outil ; absent : 503. */
  aide?: OneShot;
  /** L'empreinte du jeton de Home Assistant (api/ha-link.ts) : elle signe `nives.dns_rule`. */
  cleLien?: () => string | undefined;
  /** Pour les essais : l'attente de l'instantané. */
  dormir?: (ms: number) => Promise<void>;
}

/** À brancher après `appBureauSecuriteRoutes`. */
export function appBureauHomelabRoutes(router: Router, options: AppBureauHomelabOptions): void {
  const o = options.outils;
  if (!o) return;
  const avantDelai = async <T>(p: Promise<T>): Promise<T> => {
    let m: NodeJS.Timeout | undefined;
    p.catch(() => undefined);
    try { return await Promise.race([p, new Promise<never>((_, non) => { m = setTimeout(() => non(new Error("trop long")), DELAI_MS); })]); } finally { clearTimeout(m); }
  };

  const now = options.now ?? Date.now;
  const pause = memoirePause(options.dataDir, now), peutSuspendre = connaitService(options.ask, now), historiques = creerHistoriques(options.ask, now);
  const lire = (role: Role): Promise<Lu | undefined> => lireHomelab({ ...options, now, connait: peutSuspendre }, role);
  /** Un complément venu de l'historique : en retard ou refusé, il manque, et la page s'affiche quand même. */
  const siTot = async <T>(p: Promise<T>): Promise<T | undefined> => {
    let m: NodeJS.Timeout | undefined;
    try { return await Promise.race([p, new Promise<undefined>((ok) => { m = setTimeout(() => ok(undefined), HISTORIQUE_MS); })]); } catch { return undefined; } finally { clearTimeout(m); }
  };

  /** La porte `/homelab` : le téléphone du propriétaire d'Igor (son appareil personnel), et lui seul. Ni mur, ni voiture, ni invité. */
  const telephoneDuProprietaire = (req: Request, res: Response): boolean => {
    const { device, role } = o.qui(req);
    if (appareilPersonnel(role) && role.phone === "tout" && !role.bureau && !role.vehicle && !role.wall && estProprietaireDIgor(device.owner, options.proprietaire?.())) return true;
    options.log(`[app] ${device.id} (${role.name}): REFUSÉ, homelab`);
    res.status(403).json(REFUS);
    return false;
  };
  const garde: Garde = (req: Request, res: Response, geste: string, parMinute: number): Role | undefined => {
    res.setHeader("Cache-Control", "no-store");
    if (/^\/bureau\//i.test(req.path) ? !o.administrateur(req, res) : !telephoneDuProprietaire(req, res)) return undefined;
    return o.quota(req, res, geste, parMinute) ? o.qui(req).role : undefined;
  };

  router.get(["/bureau/homelab", "/homelab"], async (req: Request, res: Response) => {
    const role = garde(req, res, "homelab", HOMELAB_PAR_MINUTE);
    if (!role) return;
    try {
      const l = await lire(role);
      if (!l) { res.status(503).json(PANNE); return; }
      const neufs = l.nouveaux.lire(l.m, l.corrections, sourceDe(l)), dns = l.dns;
      const possible = !!dns?.protection && l.reach.mayCall("adguard.pause_protection", []) && await peutSuspendre("adguard", "pause_protection");
      const schema = schemaReseau(l.m, l.s, (id) => l.reach.mayRead(id)) ?? null, par = entitesParElement(l, l.elementDe), passerelles = passerellesDe(l, l.m), source = { m: l.m, par, passerelles, d: l };
      const [debits, mois] = await Promise.all([siTot(historiques.debits(source)), siTot(historiques.mois(source))]);
      const proxmox = proxmoxDe(l, (a) => l.elementDe(empreinteId("h", `ha:${a}`)));
      res.json({
        schema,
        sources: l.m.sources, resume: l.m.resume, aVoir: aVoirDe(l.m, l, l.docker, neufs), zones: zonesDe(l, l.m, l.coupures, passerelles),
        serveurs: serveursDe(l, l.m, par), stockage: stockageDe(proxmox), routeur: routeurDe(l, l.m, l.relances, mois, schema?.routeur?.debit), passerelles: passerelles.map((p) => p.vue), adguard: adguardDe(l),
        // Aucun identifiant de Home Assistant ne va au PC : les valeurs sont lues ici, les commandes sont des références.
        elements: l.m.elements.map((e) => {
          const { entites: _e, noeuds: _n, alias: _a, origine: _o, ...reste } = e, dormantes = eteintes(l, e.id).length, debit = debits?.get(e.id);
          return { ...reste, ...mesuresDe(l, e, par.get(e.id)), ...(debit ? { debit } : {}), infos: infos(l, e), actions: (l.parElement.get(e.id) ?? []).map(montrer), ...(dormantes ? { dormantes } : {}) };
        }),
        tunnel: l.tunnel ? { ref: l.tunnel.ref, nom: l.tunnel.nom, encours: l.tunnel.encours, quand: l.tunnel.quand } : null,
        conteneurs: l.docker.conteneurs, docker: l.docker.docker, piles: l.docker.piles,
        proxmox,
        dnsReglages: dns ? montrerDns(dns, possible, pause.jusqua(dns.protection)) : null,
        coupures: l.coupures.map((c) => ({ zone: c.zone, action: montrer(c.commande) })), nouveaux: neufs,
        parefeu: l.parefeu.map((c) => ({ ref: c.ref, nom: c.nom, groupe: c.groupe, actif: c.actif })),
      });
    } catch {
      res.status(503).json(PANNE);
    }
  });

  router.get(["/bureau/homelab/reseau", "/homelab/reseau"], async (req: Request, res: Response) => {
    const role = garde(req, res, "homelab", HOMELAB_PAR_MINUTE);
    if (!role) return;
    try {
      const l = await lire(role);
      if (!l) { res.status(503).json(PANNE); return; }
      const carte = objet(l.s.carte) ? l.s.carte : undefined;
      if (l.m.sources.reseau !== "ok" || !carte) { res.json({ etat: l.m.sources.reseau, bavards: [], echanges: [], refuses: [], regles: [], notes: [] }); return; }
      const noms = new Map<string, { nom: string; genre: string }>([["router", { nom: "OPNsense", genre: "routeur" }]]);
      for (const n of liste(carte.nodes)) if (typeof n.id === "string") noms.set(n.id, { nom: nomNet(n.name, 60) || nomNet(n.ip, 45) || nomNet(n.id, 60), genre: n.kind === "remote" ? "internet" : n.kind === "router" ? "routeur" : "appareil" });
      // Le nom choisi sur la page Machines l'emporte.
      for (const e of l.m.elements) for (const n of e.noeuds ?? []) if (noms.has(n)) noms.set(n, { nom: e.nom, genre: "appareil" });
      const dit = (id: unknown) => noms.get(String(id)) ?? { nom: nomNet(id, 60), genre: "appareil" };
      const total = new Map<string, { nom: string; octets: number; vers: Map<string, number> }>();
      const echanges = liste(carte.edges).map((x) => ({ a: dit(x.a), b: dit(x.b), octets: nombre(x.bytes), ports: mots(x.ports, 6) })).sort((x, y) => y.octets - x.octets);
      for (const x of echanges) for (const [de, vers] of [[x.a, x.b], [x.b, x.a]]) {
        if (de.genre !== "appareil") continue;
        const t = total.get(de.nom) ?? { nom: de.nom, octets: 0, vers: new Map() };
        t.octets += x.octets; t.vers.set(vers.nom, (t.vers.get(vers.nom) ?? 0) + x.octets); total.set(de.nom, t);
      }
      res.json({
        etat: "ok",
        bavards: [...total.values()].sort((x, y) => y.octets - x.octets).slice(0, 30).map((t) => ({ nom: t.nom, octets: t.octets, vers: [...t.vers].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([n]) => n) })),
        echanges: echanges.slice(0, LIGNES).map((x) => ({ de: x.a.nom, vers: x.b.nom, internet: x.a.genre === "internet" || x.b.genre === "internet", octets: x.octets, ports: x.ports })),
        refuses: liste(carte.blocked).map((x) => ({ de: dit(x.a).nom, vers: dit(x.b).nom, fois: nombre(x.count), ports: mots(x.ports, 6), regles: mots(x.rules, 3) })).sort((x, y) => y.fois - x.fois).slice(0, LIGNES),
        regles: liste(carte.rules).slice(0, LIGNES * 2).map((x) => ({ nom: nomNet(x.descr, 100) || "Sans nom", action: nomNet(x.action, 12), interface: nomNet(x.iface, 60), de: nomNet(x.src, 60), vers: nomNet(x.dst, 60), port: nomNet(x.port, 40), protocole: nomNet(x.proto, 20), active: x.enabled !== false })),
        notes: mots(carte.notes, 6, 200),
      });
    } catch {
      res.status(503).json(PANNE);
    }
  });

  router.get(["/bureau/homelab/dns", "/homelab/dns"], async (req: Request, res: Response) => {
    const q = req.query.q, bloquees = req.query.bloquees;
    if ((q !== undefined && (typeof q !== "string" || q.length > 100)) || (bloquees !== undefined && bloquees !== "1")) { res.status(400).json(MAUVAIS); return; }
    if (!garde(req, res, "homelab dns", HOMELAB_PAR_MINUTE)) return;
    try {
      const lu = await avantDelai(options.ha.call("nives", "dns_log", [], { limit: DNS_LUES, blocked_only: bloquees === "1", search: q ?? "" }, true));
      if (!objet(lu) || !Array.isArray(lu.entries) || (typeof lu.error === "string" && lu.error)) { res.json({ etat: "injoignable", requetes: [], resume: null }); return; }
      const entrees = liste(lu.entries).slice(0, DNS_LUES).map((x) => ({
        a: Date.parse(String(x.time ?? "")) || null, client: nomNet(x.name, 60) || nomNet(x.client, 60) || "Inconnu", domaine: nomNet(x.domain, 120), type: nomNet(x.type, 10),
        etat: x.status === "blocked" ? "bloquee" : x.status === "rewritten" ? "reecrite" : "permise", regle: nomNet(x.rule, 120), reponse: nomNet(Array.isArray(x.answer) ? x.answer.join(", ") : x.answer, 120), cache: x.cached === true, ms: nombre(x.ms),
      })).filter((x) => x.domaine);
      const compte = (cle: "client" | "domaine", l: typeof entrees) => {
        const m = new Map<string, { nom: string; total: number; bloquees: number }>();
        for (const x of l) { const t = m.get(x[cle]) ?? { nom: x[cle], total: 0, bloquees: 0 }; t.total++; if (x.etat === "bloquee") t.bloquees++; m.set(x[cle], t); }
        return [...m.values()].sort((x, y) => y.total - x.total || x.nom.localeCompare(y.nom, "fr")).slice(0, 20);
      };
      const refusees = entrees.filter((x) => x.etat === "bloquee");
      res.json({ etat: "ok", requetes: entrees.slice(0, DNS_RENDUES), resume: { total: entrees.length, bloquees: refusees.length, cache: entrees.filter((x) => x.cache).length, depuis: entrees.reduce<number | null>((m, x) => (x.a && (m === null || x.a < m) ? x.a : m), null), clients: compte("client", entrees), domaines: compte("domaine", refusees) } });
    } catch {
      res.status(503).json(PANNE);
    }
  });

  router.post(["/bureau/homelab/action", "/homelab/action"], async (req: Request, res: Response) => {
    const role = garde(req, res, "homelab action", ACTIONS_PAR_MINUTE);
    if (!role) return;
    const corps = actionSchema.safeParse(options.bodyOf(req));
    if (!corps.success) { res.status(400).json(MAUVAIS); return; }
    const { device } = o.qui(req), { sens } = corps.data;
    try {
      const l = await lire(role);
      if (!l) { res.status(503).json(PANNE); return; }
      const c = l.commandes.find((x) => x.ref === corps.data.ref);
      if (!c) { res.status(404).json({ error: "inconnue" }); return; }
      if ((c.genre === "bascule") !== (sens !== undefined)) { res.status(400).json(MAUVAIS); return; }
      if (c.relance) {
        if (!l.reach.mayCall("opnsense.restart_service", [c.entite])) { options.log(`[app] ${device.id} (${role.name}): REFUSÉ, homelab`); res.status(403).json(REFUS); return; }
        if (!o.confirme(req, res, `homelab ${c.ref} relancer`, c.question.press ?? "", corps.data.confirme)) return;
        // L'entité désigne le routeur, en texte : l'action refuse une liste ; le service est celui que l'intégration nomme elle-même.
        await options.ha.call("opnsense", "restart_service", [], { ...c.relance, entity_id: c.entite });
        options.log(`[app] ${device.id} (${role.name}): homelab, un service du routeur relancé (${c.entite})`);
        res.json({ ok: true });
        return;
      }
      const d = domaineDe(c.entite), nom = sens ? `turn_${sens}` : d === "script" || d === "scene" ? "turn_on" : "press";
      if (!l.reach.mayCall(`${d}.${nom}`, [c.entite]) || await desarmerait({ service: `${d}.${nom}`, ids: [c.entite] }, () => options.ha.states())) {
        options.log(`[app] ${device.id} (${role.name}): REFUSÉ, homelab`);
        res.status(403).json(REFUS);
        return;
      }
      const question = c.question[sens ?? "press"];
      if (question && !o.confirme(req, res, `homelab ${c.ref} ${nom}`, question, corps.data.confirme)) return;
      await options.ha.call(d, nom, [c.entite], {});
      // La protection du DNS coupée ou rallumée à la main : la fin de la pause d'avant ne vaut plus.
      if (c.ref === l.dns?.protection?.ref) pause.noter(null);
      options.log(`[app] ${device.id} (${role.name}): homelab, ${nom} sur ${c.entite}`);
      res.json({ ok: true });
    } catch {
      if (!res.headersSent) res.status(503).json(PANNE);
    }
  });

  router.post(["/bureau/homelab/activer", "/homelab/activer"], async (req: Request, res: Response) => {
    const role = garde(req, res, "homelab action", ACTIONS_PAR_MINUTE);
    if (!role) return;
    const corps = activerSchema.safeParse(options.bodyOf(req));
    if (!corps.success) { res.status(400).json(MAUVAIS); return; }
    const { device } = o.qui(req);
    try {
      const l = options.ask ? await lire(role) : undefined;
      if (!l || !options.ask) { res.status(503).json(PANNE); return; }
      const ids = eteintes(l, corps.data.id), e = l.m.elements.find((x) => x.id === corps.data.id);
      if (!e || !ids.length) { res.status(404).json({ error: "inconnue" }); return; }
      if (!o.confirme(req, res, `homelab activer ${e.id}`, `Activer dans Home Assistant les commandes de ${citer(e)} ?`, corps.data.confirme)) return;
      // Relu juste avant : ce que la personne vient de désactiver elle-même le reste.
      const fraiches = await avantDelai(options.ask(ids.map((entity_id) => ({ type: "config/entity_registry/get", entity_id }))));
      const encore = ids.filter((_, i) => { const x = fraiches[i]; return objet(x) && x.disabled_by === "integration"; });
      // Une réponse absente : Home Assistant a refusé.
      const faites = encore.length ? (await avantDelai(options.ask(encore.map((entity_id) => ({ type: "config/entity_registry/update", entity_id, disabled_by: null }))))).filter(objet).length : 0;
      options.log(`[app] ${device.id} (${role.name}): homelab, ${faites} commande(s) activée(s) sur ${ids.length}`);
      if (!faites) { res.status(503).json(PANNE); return; }
      res.json({ ok: true, activees: faites });
    } catch {
      if (!res.headersSent) res.status(503).json(PANNE);
    }
  });

  homelabRoutes(router, { ...options, outils: o, now, garde, lire, pause, peutSuspendre, historiques });

  router.post(["/bureau/homelab/corriger", "/homelab/corriger"], async (req: Request, res: Response) => {
    const role = garde(req, res, "homelab action", ACTIONS_PAR_MINUTE);
    if (!role) return;
    const corps = corrigerSchema.safeParse(options.bodyOf(req)), machines = options.machines?.();
    if (!corps.success) { res.status(400).json(MAUVAIS); return; }
    if (!machines) { res.status(503).json(PANNE); return; }
    const { id, nom, type, zone, retire } = corps.data, { device } = o.qui(req);
    try {
      const { m } = await machines.modele(role), avant = machines.corrections.lire();
      if (avant.abime) { res.status(409).json({ error: "corrections" }); return; }
      if (!m.elements.some((e) => e.id === id)) { res.status(404).json({ error: "inconnue" }); return; }
      if (typeof zone === "string" && !m.zones.some((z) => z.id === zone)) { res.status(400).json(MAUVAIS); return; }
      const x = { ...(Object.hasOwn(avant.corrections.elements, id) ? avant.corrections.elements[id] : {}) };
      // Un nom vide ou un VLAN nul : on revient à ce qui est découvert.
      if (nom !== undefined) { if (nom.trim()) x.nom = nom.trim(); else delete x.nom; }
      if (type !== undefined) x.type = type;
      if (zone !== undefined) { if (zone) x.zone = zone; else delete x.zone; }
      if (retire !== undefined) { if (retire) x.retire = true; else delete x.retire; }
      const neuves = validerCorrections({ ...avant.corrections, elements: { ...avant.corrections.elements, [id]: x } });
      if (!neuves) { res.status(400).json(MAUVAIS); return; }
      machines.corrections.ecrire(neuves);
      options.log(`[app] ${device.id} (${role.name}): homelab, une machine corrigée`);
      res.json({ ok: true });
    } catch {
      res.status(503).json(PANNE);
    }
  });
}
