/**
 * La page « Homelab » du PC administrateur (demande du propriétaire, 29 décembre 2026) : les machines, le réseau et le
 * DNS de la maison, et leurs commandes. Le modèle est celui de la page Machines du mur (mur/machines-modele.ts), avec
 * les mêmes corrections.
 *
 *   GET  /bureau/homelab                 → { sources, resume, aVoir, zones, elements, tunnel, parefeu }
 *   GET  /bureau/homelab/reseau          → { etat, bavards, echanges, refuses, regles, notes }
 *   GET  /bureau/homelab/dns?q=&bloquees=1 → { requetes, resume: { total, bloquees, cache, clients, domaines } }
 *   POST /bureau/homelab/action          { ref, sens?: "on"|"off", confirme? }   → { ok }
 *   POST /bureau/homelab/activer         { id, confirme? }                       → { ok, activees }
 *   POST /bureau/homelab/corriger        { id, nom?, type?, zone?, retire? }     → { ok }
 *
 * Les règles :
 *  - au PC administrateur seulement ; relu dans les bornes de son rôle (`except`) à chaque requête ;
 *  - une commande se désigne par une référence opaque prise dans la réponse, jamais par un service ni une entité ; elle
 *    n'existe que si Home Assistant a l'entité (un bouton, un interrupteur, un script) et que le rôle peut l'appeler ;
 *  - démarrer agit au premier appel ; tout ce qui coupe (arrêter, redémarrer, un réglage du pare-feu, le tunnel) répond
 *    d'abord 409 `{ question, confirme }`, que le SERVICE du PC pose dans sa propre fenêtre (bureau/igor_bureau) ;
 *  - l'interrupteur de l'alarme ne s'éteint jamais par ici, même relié à une machine ;
 *  - quotas par PC : lectures 60/min, actions 20/min ; Home Assistant muet : 503. Rien n'est écrit, sauf les corrections.
 */
import type { Request, Response, Router } from "express";
import { z } from "zod";
import { desarmerait } from "../llm/alarme-interrupteur.js";
import type { DeviceReach } from "../llm/device-turn.js";
import type { HaAsk } from "./ha-ws.js";
import type { HaGate } from "./router.js";
import type { Role } from "./roles.js";
import { nomNet, type OutilsMaison } from "./app-bureau-maison.js";
import { JETON } from "./bureau-confirme.js";
import type { Machines } from "./mur/machines.js";
import { validerCorrections } from "./mur/machines.js";
import { empreinteId, nomEntite, type ElementModele, type Modele, type Sources } from "./mur/machines-modele.js";
import { schemaReseau } from "./mur/schema-reseau.js";
import { PLATEFORMES_HOMELAB } from "./mur/plateformes.js";
import { questionLourde } from "./mur/lourdes.js";

export const HOMELAB_PAR_MINUTE = 60;
export const ACTIONS_PAR_MINUTE = 20;
const DNS_LUES = 400, DNS_RENDUES = 200, LIGNES = 150, REGLAGES_MAX = 400, COMMANDES_MAX = 16, DELAI_MS = 15_000;
const MAUVAIS = { error: "bad request" }, PANNE = { error: "unavailable" }, REFUS = { error: "not allowed" };
const RELANCES = ["script.relancer_tunnel", "script.relancer_vpn", "script.relancer_wireguard"];
const MACHINES = new Set<string>(PLATEFORMES_HOMELAB);
const MUET = new Set(["unavailable", "unknown", ""]);

const ref = z.string().regex(/^c_[0-9a-f]{12}$/), idElement = z.string().regex(/^[hra]_[a-z0-9]{6,16}$/), jeton = z.string().regex(JETON).optional();
const actionSchema = z.strictObject({ ref, sens: z.enum(["on", "off"]).optional(), confirme: jeton });
const activerSchema = z.strictObject({ id: idElement, confirme: jeton });
const corrigerSchema = z.strictObject({
  id: idElement, nom: z.string().max(40).optional(), type: z.enum(["vm", "ct", "hote", "reseau", "appareil"]).optional(), zone: z.string().max(40).nullable().optional(), retire: z.boolean().optional(),
}).refine((c) => Object.keys(c).length > 1);

/** Agissent sans question : ces clés de l'intégration, exactement. Un nom ou un identifiant ne suffit jamais. */
const SURS = new Set(["start", "start_all", "resume", "unpause", "wake", "wakeup", "wake_up", "snapshot", "snapshot_create", "create_snapshot", "backup", "create_backup", "start_container"]);
/** Le geste que dit un bouton, d'après sa clé, son nom ou son identifiant. */
export function gesteDe(quoi: string): { nom: string } | undefined {
  const t = quoi.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const tout = /(^|_)(all|tout|toutes|tous)(_|$)/.test(t) ? " tout" : "";
  const dit = (r: RegExp): boolean => new RegExp(`(^|_)(${r.source})(_|$)`).test(t);
  // Supprimer, restaurer, annuler… : Igor ne le traduit pas, son vrai nom est montré.
  if (/delete|remove|destroy|supprim|effac|restor|restaur|rollback|revert|cancel|annul|disable|desactiv|migrat/.test(t)) return undefined;
  if (dit(/reboot|restart|reset|redemarrer|redemarrage|reinitialiser/)) return { nom: `Redémarrer${tout}` };
  if (dit(/shutdown|eteindre|extinction/)) return { nom: `Éteindre${tout}` };
  if (dit(/suspend|suspendre|pause/)) return { nom: `Suspendre${tout}` };
  if (dit(/hibernate|hiberner/)) return { nom: "Mettre en veille prolongée" };
  if (dit(/stop|kill|arreter|arret/)) return { nom: tout ? "Arrêter tout" : "Forcer l'arrêt" };
  if (dit(/prune|purger|nettoyer/)) return { nom: "Nettoyer les images" };
  if (dit(/recreate|pull|recreer/)) return { nom: "Recréer" };
  if (dit(/snapshot|instantane/)) return { nom: "Créer un instantané" };
  if (dit(/backup|sauvegarder|sauvegarde/)) return { nom: `Sauvegarder${tout}` };
  if (dit(/resume|unpause|reprendre/)) return { nom: "Reprendre" };
  if (dit(/start|demarrer|wake|reveiller/)) return { nom: `Démarrer${tout}` };
  return undefined;
}

interface Commande { ref: string; entite: string; nom: string; genre: "bouton" | "bascule"; actif?: boolean; question: Partial<Record<"on" | "off" | "press", string>> }
/** Ce que la page en reçoit : ni entité, ni service. */
const montrer = (c: Commande): { ref: string; nom: string; genre: string; actif?: boolean; coupe?: true } => ({ ref: c.ref, nom: c.nom, genre: c.genre, ...(c.actif !== undefined ? { actif: c.actif } : {}), ...(c.question.press ? { coupe: true as const } : {}) });
const domaineDe = (id: string): string => id.slice(0, id.indexOf("."));
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const liste = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter(objet) : []);
const nombre = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);
const mots = (x: unknown, n: number, taille = 60): string[] => (Array.isArray(x) ? x.slice(0, n).map((y) => nomNet(typeof y === "number" ? String(y) : y, taille)).filter(Boolean) : []);

/** Un nom cité dans une question : sans guillemet qui en changerait la phrase. */
const cite = (x: unknown): string => nomNet(typeof x === "string" ? x.replace(/[«»"]/g, " ") : x, 60);
/** La machine, comme elle a été découverte : le nom choisi (que la page peut changer sans question) ne vient qu'à la suite. */
const citer = (e: ElementModele): string => { const vrai = cite(e.origine?.nom ?? e.nom), choisi = cite(e.nom); return `« ${vrai} »${choisi && choisi !== vrai ? ` (« ${choisi} »)` : ""}`; };

/**
 * Les commandes d'une machine : ses boutons et interrupteurs chez Home Assistant, et ce que la personne lui a relié.
 * `interdites` : jamais ici (l'interrupteur de l'alarme, le masque de la caméra, les entités protégées).
 */
export function commandesDe(e: ElementModele, s: Sources, memes: readonly string[], reach: DeviceReach, interdites: ReadonlySet<string> = new Set()): Commande[] {
  const cles = new Set([e.id, ...(e.alias ?? []), ...memes]), vues = new Set<string>(), rendues: Commande[] = [];
  const type = [e.type, e.origine?.type].includes("hote") ? "hote" : e.origine?.type ?? e.type;
  const vise = type === "hote" ? `le serveur ${citer(e)} ? Toutes ses machines seront touchées.` : type === "ct" ? `le conteneur ${citer(e)} ?` : `${citer(e)} ?`;
  const poser = (id: string, cle: string, nomBrut: string, relie: boolean): void => {
    const d = domaineDe(id), st = s.etat(id);
    if (vues.has(id) || interdites.has(id) || !st || st.state === "unavailable" || !reach.mayRead(id) || rendues.length >= COMMANDES_MAX) return;
    const bascule = ["switch", "input_boolean", "light", "fan"].includes(d);
    if (!bascule && !["button", "input_button", "script", "scene"].includes(d)) return;
    const services = bascule ? [`${d}.turn_on`, `${d}.turn_off`] : [d === "script" || d === "scene" ? `${d}.turn_on` : `${d}.press`];
    if (!services.every((x) => reach.mayCall(x, [id]))) return;
    vues.add(id);
    // Jamais l'identifiant à l'écran : à défaut de nom, « Commande ».
    const ami = cite(st.attributes?.friendly_name), brut = nomBrut && nomBrut !== id ? nomBrut : "";
    const g = bascule ? undefined : cle ? gesteDe(cle) : gesteDe(brut);
    const nom = nomNet(relie || !g ? brut || ami || g?.nom || "Commande" : g.nom, 60), dite = `« ${ami || cite(nom)} »`;
    const lourde = (service: string): boolean => questionLourde({ service, entites: [id] }) !== undefined;
    const question: Commande["question"] = {};
    if (bascule) {
      question.off = relie ? `Éteindre ${dite} ?` : `Arrêter ${vise}`;
      if (relie && lourde(services[0])) question.on = `Activer ${dite} ?`;
    } else if (relie ? lourde(services[0]) || !!gesteDe(ami || brut) || d !== "scene" : !SURS.has(cle)) question.press = relie || !g ? `Lancer ${dite} sur ${citer(e)} ?` : `${g.nom} ${vise}`;
    rendues.push({ ref: empreinteId("c", id), entite: id, nom: bascule && !relie ? "En marche" : nom, genre: bascule ? "bascule" : "bouton", ...(bascule && !MUET.has(st.state) ? { actif: st.state === "on" } : {}), question });
  };
  const natives = new Set<string>(RELANCES);
  for (const x of s.registres?.entites ?? []) {
    if (x.plateforme === "opnsense") natives.add(x.id);
    if (!MACHINES.has(x.plateforme) || !/^(button|switch)\./.test(x.id)) continue;
    natives.add(x.id);
    if (cles.has(empreinteId("h", `ha:${x.appareil}`))) poser(x.id, x.cle ?? "", x.nom ?? "", false);
  }
  // Une commande de machine, du pare-feu ou du tunnel n'a qu'une définition, la sienne : reliée ailleurs, elle n'y est pas.
  for (const x of e.entites) if (x.genre !== "valeur" && !natives.has(x.id)) poser(x.id, "", x.nom, true);
  return rendues;
}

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

  interface Lu { s: Sources; m: Modele; reach: DeviceReach; parElement: Map<string, Commande[]>; parefeu: (Commande & { groupe: string })[]; tunnel?: Commande & { encours: boolean; quand: number | null }; memes: (id: string) => string[] }
  const lire = async (role: Role): Promise<Lu | undefined> => {
    const machines = options.machines?.();
    if (!machines) return undefined;
    const [reach, { s, m, c }] = await Promise.all([options.reach(role), machines.modele(role)]);
    const interdites = options.interdites?.() ?? new Set<string>();
    const memes = (id: string): string[] => Object.entries(c.corrections.elements).filter(([, x]) => x.meme === id).map(([x]) => x);
    const parElement = new Map(m.elements.map((e) => [e.id, commandesDe(e, s, memes(e.id), reach, interdites)]));
    // Le pare-feu : les interrupteurs que l'intégration OPNsense donne (règles, redirections, services).
    const parefeu: Lu["parefeu"] = [];
    const noms = new Map((s.registres?.appareils ?? []).map((a) => [a.id, a.nom]));
    for (const x of s.registres?.entites ?? []) {
      const st = x.plateforme === "opnsense" && /^switch\./.test(x.id) ? s.etat(x.id) : undefined;
      if (!st || MUET.has(st.state) || interdites.has(x.id) || !reach.mayCall("switch.turn_off", [x.id]) || !reach.mayRead(x.id)) continue;
      const nom = nomNet(x.nom || nomEntite(nomNet(st.attributes?.friendly_name, 120), noms.get(x.appareil) ?? ""), 80) || "Sans nom", t = `${x.cle ?? ""} ${x.id} ${nom}`.toLowerCase();
      const groupe = /(^|[_\s])nat([_\s]|$)|port_forward|outbound/.test(t) ? "Redirections" : /filter|rule|regle/.test(t) ? "Règles" : /service|running/.test(t) ? "Services" : "Autres réglages";
      const quoi = groupe === "Services" ? "le service" : groupe === "Règles" ? "la règle" : groupe === "Redirections" ? "la redirection" : "le réglage";
      parefeu.push({ ref: empreinteId("c", x.id), entite: x.id, nom, genre: "bascule", actif: st.state === "on", groupe, question: { on: `Activer ${quoi} « ${cite(nom)} » du pare-feu ?`, off: `${groupe === "Services" ? "Arrêter" : "Désactiver"} ${quoi} « ${cite(nom)} » du pare-feu ?` } });
      if (parefeu.length >= REGLAGES_MAX) break;
    }
    parefeu.sort((a, b) => a.groupe.localeCompare(b.groupe, "fr") || a.nom.localeCompare(b.nom, "fr", { numeric: true }));
    const idTunnel = RELANCES.find((x) => { const st = s.etat(x); return st && st.state !== "unavailable" && reach.mayRead(x) && reach.mayCall("script.turn_on", [x]); });
    const etat = idTunnel ? s.etat(idTunnel)! : undefined, quand = Date.parse(String(etat?.attributes?.last_triggered ?? ""));
    const tunnel = idTunnel ? { ref: empreinteId("c", idTunnel), entite: idTunnel, nom: nomNet(etat!.attributes?.friendly_name, 60) || "Relancer le tunnel", genre: "bouton" as const, question: { press: "Relancer le tunnel ? Internet sera coupé quelques secondes." }, encours: etat!.state === "on", quand: Number.isFinite(quand) ? quand : null } : undefined;
    return { s, m, reach, parElement, parefeu, ...(tunnel ? { tunnel } : {}), memes };
  };
  /** Les commandes d'une machine que Home Assistant connaît mais que l'intégration a laissées désactivées. */
  const eteintes = (l: Lu, id: string): string[] => {
    const cles = new Set([id, ...(l.m.elements.find((e) => e.id === id)?.alias ?? []), ...l.memes(id)]);
    return (l.s.registres?.eteintes ?? []).filter((x) => cles.has(empreinteId("h", `ha:${x.appareil}`)) && l.reach.mayRead(x.id)).map((x) => x.id).slice(0, 20);
  };
  /** Les valeurs reliées à une machine, dites comme Home Assistant les dit. */
  const infos = (l: Lu, e: ElementModele): { nom: string; valeur: string }[] => e.entites.filter((x) => x.genre === "valeur").flatMap((x) => {
    const st = l.s.etat(x.id);
    if (!st || MUET.has(st.state)) return [];
    const n = Number(st.state), unite = nomNet(st.attributes?.unit_of_measurement, 12), quand = /T\d\d:\d\d/.test(st.state) ? Date.parse(st.state) : NaN;
    const valeur = Number.isFinite(quand) ? new Date(quand).toISOString() : st.state.trim() !== "" && Number.isFinite(n) ? `${String(Math.round(n * 10) / 10).replace(".", ",")}${unite ? ` ${unite}` : ""}` : nomNet(st.state, 60);
    return valeur ? [{ nom: nomNet(x.nom, 60), valeur }] : [];
  }).slice(0, 12);

  const garde = (req: Request, res: Response, geste: string, parMinute: number): Role | undefined => {
    res.setHeader("Cache-Control", "no-store");
    if (!o.administrateur(req, res) || !o.quota(req, res, geste, parMinute)) return undefined;
    return o.qui(req).role;
  };

  router.get("/bureau/homelab", async (req: Request, res: Response) => {
    const role = garde(req, res, "homelab", HOMELAB_PAR_MINUTE);
    if (!role) return;
    try {
      const l = await lire(role);
      if (!l) { res.status(503).json(PANNE); return; }
      res.json({
        schema: schemaReseau(l.m, l.s, (id) => l.reach.mayRead(id)) ?? null,
        sources: l.m.sources, resume: l.m.resume, aVoir: l.m.aVoir, zones: l.m.zones,
        // Aucun identifiant de Home Assistant ne va au PC : les valeurs sont lues ici, les commandes sont des références.
        elements: l.m.elements.map((e) => {
          const { entites: _e, noeuds: _n, alias: _a, origine: _o, ...reste } = e, dormantes = eteintes(l, e.id).length;
          return { ...reste, infos: infos(l, e), actions: (l.parElement.get(e.id) ?? []).map(montrer), ...(dormantes ? { dormantes } : {}) };
        }),
        tunnel: l.tunnel ? { ref: l.tunnel.ref, nom: l.tunnel.nom, encours: l.tunnel.encours, quand: l.tunnel.quand } : null,
        parefeu: l.parefeu.map((c) => ({ ref: c.ref, nom: c.nom, groupe: c.groupe, actif: c.actif })),
      });
    } catch {
      res.status(503).json(PANNE);
    }
  });

  router.get("/bureau/homelab/reseau", async (req: Request, res: Response) => {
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

  router.get("/bureau/homelab/dns", async (req: Request, res: Response) => {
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

  router.post("/bureau/homelab/action", async (req: Request, res: Response) => {
    const role = garde(req, res, "homelab action", ACTIONS_PAR_MINUTE);
    if (!role) return;
    const corps = actionSchema.safeParse(options.bodyOf(req));
    if (!corps.success) { res.status(400).json(MAUVAIS); return; }
    const { device } = o.qui(req), { sens } = corps.data;
    try {
      const l = await lire(role);
      if (!l) { res.status(503).json(PANNE); return; }
      const c = [l.parefeu, l.tunnel ? [l.tunnel] : [], ...l.parElement.values()].flat().find((x) => x.ref === corps.data.ref);
      if (!c) { res.status(404).json({ error: "inconnue" }); return; }
      if ((c.genre === "bascule") !== (sens !== undefined)) { res.status(400).json(MAUVAIS); return; }
      const d = domaineDe(c.entite), nom = sens ? `turn_${sens}` : d === "script" || d === "scene" ? "turn_on" : "press";
      if (!l.reach.mayCall(`${d}.${nom}`, [c.entite]) || await desarmerait({ service: `${d}.${nom}`, ids: [c.entite] }, () => options.ha.states())) {
        options.log(`[app] ${device.id} (${role.name}): REFUSÉ, homelab`);
        res.status(403).json(REFUS);
        return;
      }
      const question = c.question[sens ?? "press"];
      if (question && !o.confirme(req, res, `homelab ${c.ref} ${nom}`, question, corps.data.confirme)) return;
      await options.ha.call(d, nom, [c.entite], {});
      options.log(`[app] ${device.id} (${role.name}): homelab, ${nom} sur ${c.entite}`);
      res.json({ ok: true });
    } catch {
      if (!res.headersSent) res.status(503).json(PANNE);
    }
  });

  router.post("/bureau/homelab/activer", async (req: Request, res: Response) => {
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

  router.post("/bureau/homelab/corriger", async (req: Request, res: Response) => {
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
