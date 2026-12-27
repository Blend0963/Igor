/**
 * Igor connaît le PC (conception « Igor sur le PC », lot 1) : deux outils, et aucun qui modifie la machine.
 *
 *   pc_etat()          l'état gardé des PC de la personne (site/app-bureau.ts) : présence, batterie, disque, mises à
 *                      jour en attente, dernier instantané ; un état sans nouvelles depuis 3 minutes est dit périmé
 *   pc_verrouiller()   l'ordre `verrouiller` aux PC de la personne ; jamais de déverrouillage
 *
 * Les règles :
 *  - offerts seulement au propriétaire d'un PC (un appareil actif au rôle `bureau` dont il répond), à son propre
 *    tour : le même public que « rentrer » (`TurnPolicy.rentrer` : ses fils du site, son téléphone) ; jamais
 *    Assist, EAR, une tâche planifiée ni un appareil limité (dans la liste ET dans le gestionnaire) ;
 *  - jamais dans les outils du modèle local ;
 *  - le journal ne dit que le nom de l'outil.
 */
import type { ToolDefinition } from "./tool-definitions.js";
import { toolRefusal, type TurnPolicy } from "./tool-policy.js";
import type { EtatGarde } from "../site/app-bureau.js";

export const PC_ETAT = "pc_etat";
export const PC_VERROUILLER = "pc_verrouiller";
export const isOutilPc = (name: string): boolean => name === PC_ETAT || name === PC_VERROUILLER;

const SANS_ARGUMENT = { type: "object" as const, properties: {}, required: [] };
export const PC_DEFS: ToolDefinition[] = [
  {
    name: PC_ETAT,
    description:
      "Reads the last state the person's own computer (their PC, « le portable ») reported: presence (actif, verrouille, veille), " +
      "battery, disk space, pending updates, last snapshot. Read-only. A state marked « perime » is old: say so instead of presenting it as current.",
    parameters: SANS_ARGUMENT,
  },
  {
    name: PC_VERROUILLER,
    description:
      "Locks the session of the person's own computer (their PC). It can only lock: there is no way to unlock, update or run anything on the machine.",
    parameters: SANS_ARGUMENT,
  },
];

export interface PcAcces {
  aUnPc(personne: string): boolean;
  etats(personne: string): EtatGarde[];
  /** L'ordre `verrouiller` aux PC de la personne : le nombre de PC. */
  verrouiller(personne: string): number;
}
let acces: PcAcces | undefined;

/** Branché quand le site a ses appareils (index.ts). */
export function setPcAccess(a: PcAcces | undefined): void {
  acces = a;
}

/** Les outils, pour ce tour et cette personne, ou rien. */
export function outilsPc(turn: TurnPolicy, personne: string | undefined): ToolDefinition[] {
  if (!acces || !personne || toolRefusal(PC_ETAT, turn)) return [];
  try {
    return acces.aUnPc(personne) ? PC_DEFS : [];
  } catch {
    return [];
  }
}

const go = (octets: number | null): number | null => (octets === null ? null : Math.round(octets / 1e8) / 10);

/** Le gestionnaire : `personne` est `ToolContext.notesPour`, déjà vérifié par la politique du tour. */
export function executerOutilPc(name: string, _input: Record<string, unknown>, personne: string | undefined): Record<string, unknown> {
  if (!personne) return { error: "The computer is only reachable for the person asking, from their own phone or their own thread on the site." };
  if (!acces) return { error: "Igor's site has no paired computer yet. Nothing was done." };
  if (!acces.aUnPc(personne)) return { error: "This person has no paired computer. Nothing was done." };
  if (name === PC_VERROUILLER) {
    const n = acces.verrouiller(personne);
    return { success: true, pcs: n, message: n > 0 ? "Ordre de verrouillage envoyé au PC" : "Aucun PC à verrouiller" };
  }
  const pcs = acces.etats(personne).map((e) => ({
    nom: e.nom, perime: e.perime, recu_a: new Date(e.recuA).toISOString(), presence: e.presence, a_la_maison: e.maison, visio: e.visio,
    ...(e.batterie !== undefined ? { batterie: e.batterie } : {}), ...(e.enCharge !== undefined ? { en_charge: e.enCharge } : {}),
    ...(e.piece ? { piece: e.piece } : {}),
    ...(e.machine ? {
      disque_libre_go: go(e.machine.disqueLibre), disque_total_go: go(e.machine.disqueTotal), mises_a_jour_en_attente: e.machine.majs,
      dernier_instantane: e.machine.instantane === null ? null : new Date(e.machine.instantane).toISOString(),
    } : {}),
  }));
  return {
    pcs,
    ...(pcs.length === 0 ? { note: "Le PC n'a encore rien dit de lui." } : pcs.some((p) => p.perime) ? { note: "État périmé : le PC n'a pas donné de nouvelles depuis plus de 3 minutes (éteint, en veille ou hors ligne)." } : {}),
  };
}
