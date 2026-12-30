/**
 * Les réglages d'AdGuard Home (ses interrupteurs chez Home Assistant), sa pause et ses règles par domaine.
 *
 * La pause est tenue par AdGuard lui-même : l'action `adguard.pause_protection` de Home Assistant lui donne une durée, et
 * c'est lui qui se rallume, même si Igor ou Home Assistant redémarre. Sans cette action, `possible: false` : Igor ne coupe
 * jamais la protection en promettant de la rétablir. `jusqua` est retenu dans un petit fichier, et n'est dit que tant
 * que la protection est réellement coupée.
 */
import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import type { HaAsk } from "../ha-ws.js";
import { fabriquer, montrer, objet, trouver, type Commande, type Droits } from "./commandes.js";
import type { ActionMontree } from "./conteneurs.js";
import { fichier, type Fichier } from "./fichier.js";

const REGLAGES: { cles: string[]; suffixe: RegExp; nom: string; off: string }[] = [
  { cles: ["filtering"], suffixe: /^switch\..*_(filtering|filtrage)(_\d+)?$/, nom: "Filtrage", off: "Arrêter le filtrage du DNS ? Les listes de blocage ne serviront plus." },
  { cles: ["safe_browsing"], suffixe: /^switch\..*_(safe_browsing|navigation_securisee)(_\d+)?$/, nom: "Navigation sécurisée", off: "Désactiver la navigation sécurisée ?" },
  { cles: ["parental"], suffixe: /^switch\..*_(parental_control|parental|controle_parental)(_\d+)?$/, nom: "Contrôle parental", off: "Désactiver le contrôle parental ?" },
  { cles: ["safe_search"], suffixe: /^switch\..*_(safe_search|recherche_securisee)(_\d+)?$/, nom: "Recherche sécurisée", off: "Désactiver la recherche sécurisée ?" },
  { cles: ["query_log"], suffixe: /^switch\..*_(query_log|journal_des_requetes)(_\d+)?$/, nom: "Journal des requêtes", off: "Arrêter le journal des requêtes ? Igor ne verra plus les requêtes DNS." },
];

export interface ReglagesDns { protection?: Commande; reglages: Commande[]; commandes: Commande[] }

/** null : pas d'AdGuard chez Home Assistant, ou rien que ce rôle puisse commander. */
export function reglagesDns(d: Droits): ReglagesDns | null {
  const l = (d.s.registres?.entites ?? []).filter((e) => e.plateforme === "adguard" && e.id.startsWith("switch."));
  const p = trouver(l, ["protection"], /^switch\..*_protection(_\d+)?$/);
  const protection = p && fabriquer(d, p.id, "Protection", { off: "Couper la protection d'AdGuard ? Plus rien ne sera bloqué, jusqu'à ce que vous la rallumiez." });
  const reglages = REGLAGES.flatMap((r) => { const e = trouver(l, r.cles, r.suffixe), c = e && e !== p ? fabriquer(d, e.id, r.nom, { off: r.off }) : undefined; return c ? [c] : []; });
  return protection || reglages.length ? { ...(protection ? { protection } : {}), reglages, commandes: [...(protection ? [protection] : []), ...reglages] } : null;
}

/**
 * La preuve que l'ordre vient de la page Homelab, après sa question : `nives.dns_rule` la vérifie (nives/dns.py) et ne
 * l'accepte qu'une fois, pendant deux minutes. Une automatisation ou un script, même écrits par le modèle, ne savent pas
 * la fabriquer : elle demande l'empreinte (SHA-256, en hexadécimal) du
 * jeton de Home Assistant, que seuls le cœur et l'intégration connaissent.
 */
export function preuveDeRegle(domaine: string, action: string, now: number, cle: string | undefined): string | undefined {
  if (!cle) return undefined;
  const debut = `${Math.floor(now / 1000)}.${randomBytes(8).toString("hex")}`;
  return `${debut}.${createHmac("sha256", cle).update(`nives.dns_rule\n${debut}\n${action}\n${domaine}`).digest("hex")}`;
}

/** Un nom de domaine et rien d'autre : le même contrôle que `nives.dns_rule` (nives/rootfs/opt/nives/dns.py). */
const DOMAINE = /^(?=.{3,253}$)[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?(?:\.[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?)+$/;
export function domaineNet(x: string): string | undefined {
  const d = x.toLowerCase();
  return DOMAINE.test(d) && !/\.\d+$/.test(d) && !d.includes("\n") ? d : undefined;
}
export const questionDomaine = (domaine: string, autoriser: boolean): string => `${autoriser ? "Autoriser" : "Bloquer"} ${domaine.length > 100 ? `${domaine.slice(0, 45)}…${domaine.slice(-50)}` : domaine} et ses sous-domaines pour toute la maison ?`;

const SERVICES_MS = 10 * 60_000, ECHEC_MS = 60_000;
/** Home Assistant a-t-il cette action ? Relu toutes les dix minutes ; une panne vaut non, une minute. */
export function connaitService(ask: HaAsk | undefined, now: () => number): (domaine: string, service: string) => Promise<boolean> {
  let lu: { a: number; vie: number; services?: Record<string, unknown> } | undefined;
  return async (domaine, service) => {
    if (!ask) return false;
    const t = now();
    if (!lu || t - lu.a >= lu.vie || t < lu.a) {
      const [r] = await ask([{ type: "get_services" }]).catch(() => [undefined]);
      lu = objet(r) ? { a: t, vie: SERVICES_MS, services: r } : { a: t, vie: ECHEC_MS };
    }
    const d = lu.services && Object.hasOwn(lu.services, domaine) ? lu.services[domaine] : undefined;
    return objet(d) && Object.hasOwn(d, service);
  };
}

export interface Pause { jusqua(protection: Commande | undefined): number | null; noter(jusqua: number | null): void }
/** La fin de la dernière pause demandée d'ici. Un fichier illisible ou absent : on ne sait pas, donc rien n'est dit. */
export function memoirePause(dataDir: string | undefined, now: () => number): Pause {
  const f: Fichier<{ v: 1; jusqua: number }> = fichier(dataDir, "homelab_pause.json", z.object({ v: z.literal(1), jusqua: z.number() }));
  let vive: number | undefined;
  return {
    jusqua: (protection) => {
      if (protection?.actif !== false) return null;
      const lu = vive ?? (() => { const x = f.lire(); return x && x !== "abime" ? x.jusqua : 0; })();
      vive = lu;
      return lu > now() ? lu : null;
    },
    noter: (jusqua) => { vive = jusqua ?? 0; try { f.ecrire({ v: 1, jusqua: vive }); } catch { /* sans dossier : en mémoire seulement */ } },
  };
}

export const montrerDns = (r: ReglagesDns, possible: boolean, jusqua: number | null): { protection: ActionMontree | null; reglages: ActionMontree[]; pause: { possible: boolean; jusqua: number | null } } =>
  ({ protection: r.protection ? montrer(r.protection) : null, reglages: r.reglages.map(montrer), pause: { possible, jusqua } });
export const questionPause = (minutes: number): string => `Suspendre la protection d'AdGuard pendant ${minutes} minutes ? Plus rien ne sera bloqué, puis elle se rallumera seule.`;
