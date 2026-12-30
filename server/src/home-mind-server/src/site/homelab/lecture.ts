/** Ce que la page « Homelab » lit en une fois, dans les bornes d'un rôle : le modèle, les commandes, les conteneurs, le DNS. */
import type { DeviceReach } from "../../llm/device-turn.js";
import { nomNet } from "../app-bureau-maison.js";
import type { Corrections, ElementModele, Modele, Sources } from "../mur/machines-modele.js";
import { empreinteId, nomEntite } from "../mur/machines-modele.js";
import type { Machines } from "../mur/machines.js";
import type { Role } from "../roles.js";
import { cite, commandesDe, MUET, RELANCES, type Commande, type Droits } from "./commandes.js";
import { conteneursDe, indexer, type Conteneurs } from "./conteneurs.js";
import type { Nouveaux } from "./nouveaux.js";
import { relancesDe } from "./routeur.js";
import { reglagesDns, type ReglagesDns } from "./dns.js";

const REGLAGES_MAX = 400;

export interface Lu extends Droits {
  m: Modele; corrections: Corrections;
  parElement: Map<string, Commande[]>;
  parefeu: (Commande & { groupe: string })[];
  coupures: { zone: string; commande: Commande }[];
  tunnel?: Commande & { encours: boolean; quand: number | null };
  docker: Conteneurs; dns: ReglagesDns | null;
  memes: (id: string) => string[];
  /** L'élément qui porte cet identifiant, un de ses alias ou un élément qu'une correction lui confond. */
  elementDe: (id: string) => ElementModele | undefined;
  nouveaux: Nouveaux;
  /** « Relancer » de chaque service du routeur. */
  relances: Commande[];
  /** Toutes les commandes que la page a pu recevoir. */
  commandes: Commande[];
}
export interface LectureOptions {
  machines?: () => Machines | undefined;
  interdites?: () => ReadonlySet<string>;
  reach: (role: Role) => Promise<DeviceReach>;
  now?: () => number;
  /** Home Assistant a-t-il cette action ? */
  connait?: (domaine: string, service: string) => Promise<boolean>;
}

const nu = (x: string): string => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
/** « Firewall: LAN: IGOR couper Invités » → « invites » ; rien d'autre qu'exactement cette phrase. */
export const reseauCoupe = (nom: string): string | undefined => /^igor couper (.+)$/.exec(nu(nom.replace(/^firewall:\s*(?:[^:]*:\s*)?/i, "")))?.[1];

export async function lireHomelab(o: LectureOptions, role: Role): Promise<Lu | undefined> {
  const machines = o.machines?.();
  if (!machines) return undefined;
  const [reach, { s, m, c }] = await Promise.all([o.reach(role), machines.modele(role)]);
  const interdites = o.interdites?.() ?? new Set<string>();
  const { memes, parId } = indexer(m, c.corrections);
  const parElement = new Map(m.elements.map((e) => [e.id, commandesDe(e, s, memes(e.id), reach, interdites)]));

  // Le pare-feu : les interrupteurs que l'intégration OPNsense donne (règles, redirections, services).
  const parefeu: Lu["parefeu"] = [], coupes = new Map<string, Commande | null>();
  const noms = new Map((s.registres?.appareils ?? []).map((a) => [a.id, a.nom]));
  for (const x of s.registres?.entites ?? []) {
    const st = x.plateforme === "opnsense" && /^switch\./.test(x.id) ? s.etat(x.id) : undefined;
    if (!st || MUET.has(st.state) || interdites.has(x.id) || !["switch.turn_on", "switch.turn_off"].every((q) => reach.mayCall(q, [x.id])) || !reach.mayRead(x.id)) continue;
    const nom = nomNet(x.nom || nomEntite(nomNet(st.attributes?.friendly_name, 120), noms.get(x.appareil) ?? ""), 80) || "Sans nom", t = `${x.cle ?? ""} ${x.id} ${nom}`.toLowerCase();
    const groupe = /(^|[_\s])nat([_\s]|$)|port_forward|outbound/.test(t) ? "Redirections" : /filter|rule|regle/.test(t) ? "Règles" : /service|running/.test(t) ? "Services" : "Autres réglages";
    const quoi = groupe === "Services" ? "le service" : groupe === "Règles" ? "la règle" : groupe === "Redirections" ? "la redirection" : "le réglage";
    const commande = { ref: empreinteId("c", x.id), entite: x.id, nom, genre: "bascule" as const, actif: st.state === "on", groupe, question: { on: `Activer ${quoi} « ${cite(nom)} » du pare-feu ?`, off: `${groupe === "Services" ? "Arrêter" : "Désactiver"} ${quoi} « ${cite(nom)} » du pare-feu ?` } };
    // « IGOR couper <réseau> » : la règle allumée coupe Internet à ce réseau.
    const coupe = groupe === "Redirections" || groupe === "Services" ? undefined : reseauCoupe(nom), zones = coupe ? m.zones.filter((z) => nu(z.nom) === coupe) : [];
    if (zones.length === 1) {
      const z = zones[0], dit = cite(z.nom);
      commande.question = { on: `Couper Internet pour le réseau « ${dit} » ?`, off: `Rendre Internet au réseau « ${dit} » ?` };
      // Deux règles pour le même réseau : l'une ne dirait pas l'état de l'autre, la page n'en propose aucune.
      coupes.set(z.id, coupes.has(z.id) ? null : commande);
    }
    parefeu.push(commande);
    if (parefeu.length >= REGLAGES_MAX) break;
  }
  parefeu.sort((a, b) => a.groupe.localeCompare(b.groupe, "fr") || a.nom.localeCompare(b.nom, "fr", { numeric: true }));

  const idTunnel = RELANCES.find((x) => { const st = s.etat(x); return st && st.state !== "unavailable" && reach.mayRead(x) && reach.mayCall("script.turn_on", [x]); });
  const etat = idTunnel ? s.etat(idTunnel)! : undefined, quand = Date.parse(String(etat?.attributes?.last_triggered ?? ""));
  const tunnel = idTunnel ? { ref: empreinteId("c", idTunnel), entite: idTunnel, nom: nomNet(etat!.attributes?.friendly_name, 60) || "Relancer le tunnel", genre: "bouton" as const, question: { press: "Relancer le tunnel ? Internet sera coupé quelques secondes." }, encours: etat!.state === "on", quand: Number.isFinite(quand) ? quand : null } : undefined;

  const droits: Droits = { s, reach, interdites };
  const docker = conteneursDe({ ...droits, elementDe: (a) => parId.get(empreinteId("h", `ha:${a}`)), commandesDe: (id) => parElement.get(id) ?? [], now: (o.now ?? Date.now)() });
  const dns = reglagesDns(droits);
  const relances = relancesDe(droits), relancer = relances.length > 0 && (await o.connait?.("opnsense", "restart_service")) === true ? relances : [];
  return {
    ...droits, m, corrections: c.corrections, nouveaux: machines.nouveaux, parElement, parefeu, relances: relancer, ...(tunnel ? { tunnel } : {}), docker, dns, memes, elementDe: (id) => parId.get(id),
    coupures: [...coupes].flatMap(([zone, commande]) => (commande ? [{ zone, commande }] : [])),
    commandes: [...parefeu, ...relancer, ...(tunnel ? [tunnel] : []), ...docker.commandes, ...(dns ? dns.commandes : []), ...[...parElement.values()].flat()],
  };
}

/** Les commandes d'une machine que Home Assistant connaît mais que l'intégration a laissées désactivées. */
export function eteintes(l: Lu, id: string): string[] {
  const cles = new Set([id, ...(l.m.elements.find((e) => e.id === id)?.alias ?? []), ...l.memes(id)]);
  return (l.s.registres?.eteintes ?? []).filter((x) => cles.has(empreinteId("h", `ha:${x.appareil}`)) && l.reach.mayRead(x.id)).map((x) => x.id).slice(0, 20);
}

/** Les valeurs reliées à une machine, dites comme Home Assistant les dit. */
export function infos(l: Lu, e: ElementModele): { nom: string; valeur: string }[] {
  return e.entites.filter((x) => x.genre === "valeur").flatMap((x) => {
    const st = l.s.etat(x.id);
    if (!st || MUET.has(st.state)) return [];
    const n = Number(st.state), unite = nomNet(st.attributes?.unit_of_measurement, 12), quand = /T\d\d:\d\d/.test(st.state) ? Date.parse(st.state) : NaN;
    const valeur = Number.isFinite(quand) ? new Date(quand).toISOString() : st.state.trim() !== "" && Number.isFinite(n) ? `${String(Math.round(n * 10) / 10).replace(".", ",")}${unite ? ` ${unite}` : ""}` : nomNet(st.state, 60);
    return valeur ? [{ nom: nomNet(x.nom, 60), valeur }] : [];
  }).slice(0, 12);
}
