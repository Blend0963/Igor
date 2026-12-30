/**
 * Les conteneurs de Docker et les hôtes, par l'intégration Portainer de Home Assistant. Pur : ni lecture, ni horloge.
 *
 * Une entité se reconnaît à la clé que l'intégration lui donne, sinon à la fin de son identifiant (français ou anglais).
 * L'état « alerte » ne vient que de ce que Docker dit :
 *  - la mémoire a été épuisée (« Out of memory » allumé), ou la vérification de santé échoue (« unhealthy ») ;
 *  - l'état est « restarting » (Docker le relance après un arrêt en erreur), ou il est démarré depuis moins de dix
 *    minutes alors que Docker l'a déjà relancé trois fois ou plus : il redémarre sans cesse.
 * Un grand nombre de redémarrages anciens, seul, n'est pas une alerte.
 */
import { nomNet } from "../app-bureau-maison.js";
import { empreinteId, type Corrections, type ElementModele, type EntiteHa, type Modele, type Sources } from "../mur/machines-modele.js";
import { chiffre, cite, fabriquer, lisible, montrer, octets, quand, trouver, type Commande, type Droits } from "./commandes.js";

export type ActionMontree = ReturnType<typeof montrer>;
/** Pourquoi un conteneur est en alerte. */
export type RaisonAlerte = "relances" | "memoire" | "sante";
const RAISONS: Record<RaisonAlerte, string> = { relances: "redémarre sans cesse", memoire: "a épuisé sa mémoire", sante: "est en mauvaise santé" };
export type EtatConteneur = "on" | "off" | "pause" | "alerte" | "inconnu";
export interface Conteneur {
  id: string; nom: string; hote: string | null; pile: string | null; etat: EtatConteneur; raison: RaisonAlerte | null; cpu: number | null; memoireMo: number | null;
  redemarrages: number | null; image: string | null;
  /** Une version plus récente, que Home Assistant sait installer maintenant. */
  majDispo: boolean; actions: ActionMontree[];
}
export interface HoteDocker { hote: string; imagesOctets: number | null; volumesOctets: number | null; nettoyer: ActionMontree | null }
export interface Pile { nom: string; hote: string | null; actions: ActionMontree[] }
export interface Contexte extends Droits {
  /** L'élément du modèle qui porte cet appareil de Home Assistant. */
  elementDe: (appareil: string) => ElementModele | undefined;
  commandesDe: (element: string) => readonly Commande[];
  now: number;
}
export interface Conteneurs {
  conteneurs: Conteneur[]; docker: HoteDocker[]; piles: Pile[];
  /** Les commandes des piles : elles n'appartiennent à aucune machine du modèle. */
  commandes: Commande[];
  /** Pour « À voir » et les mises à jour : ce que la page ne reçoit pas. */
  raisons: Map<string, string>; majs: Map<string, { entite: string; version: string }>;
}

/** L'élément qui porte un identifiant, un de ses alias, ou un élément qu'une correction lui confond. */
export function indexer(m: Modele, corrections: Corrections): { memes: (id: string) => string[]; parId: Map<string, ElementModele> } {
  const memes = (id: string): string[] => Object.entries(corrections.elements).filter(([, x]) => x.meme === id).map(([x]) => x), parId = new Map<string, ElementModele>();
  for (const e of m.elements) for (const id of [...memes(e.id), ...(e.alias ?? []), e.id]) parId.set(id, e);
  return { memes, parId };
}
/** Les conteneurs en lecture seule (la page Machines du mur) : aucune commande n'est fabriquée. */
export function conteneursLus(s: Sources, m: Modele, corrections: Corrections, mayRead: (id: string) => boolean, now: number): Conteneurs {
  const { parId } = indexer(m, corrections);
  return conteneursDe({ s, reach: { mayRead, mayCall: () => false } as Contexte["reach"], interdites: new Set(), elementDe: (a) => parId.get(empreinteId("h", `ha:${a}`)), commandesDe: () => [], now });
}

export const RECENT_MS = 10 * 60_000, RELANCES_ALERTE = 3;
const CLES = {
  etat: [["container_state", "state"], /^sensor\..*_(state|etat)(_\d+)?$/], sante: [["container_health_state", "health"], /^sensor\..*_(health|sante)(_\d+)?$/],
  memoireEpuisee: [["container_out_of_memory"], /^binary_sensor\..*_(out_of_memory|memoire_epuisee|memoire_insuffisante)(_\d+)?$/],
  cpu: [["cpu_usage_total"], /^sensor\..*(cpu_usage_total|utilisation_totale_du_processeur)(_\d+)?$/],
  memoire: [["memory_usage"], /^sensor\.(?!.*pourcentage).*_(memory_usage|utilisation_de_la_memoire)(_\d+)?$/],
  relances: [["container_restart_count"], /^sensor\..*_(restart_count|nombre_de_redemarrages)(_\d+)?$/], demarre: [["container_started_at", "started"], /^sensor\..*_(started|demarre)(_\d+)?$/],
  image: [["image"], /^sensor\..*_image(_\d+)?$/], maj: [["container_image_update"], /^update\./],
  enMarche: [["containers_running"], /^sensor\..*_containers_running$/], images: [["image_disk_usage_total_size"], /^sensor\..*_(image_disk_usage_total_size|taille_totale_de_l_espace_disque_des_images)(_\d+)?$/],
  volumes: [["volume_disk_usage_total_size"], /^sensor\..*_(volume_disk_usage_total_size|taille_totale_de_l_espace_disque_des_volumes)(_\d+)?$/],
  nettoyer: [["images_prune"], /^button\..*_(prune_unused_images|nettoyer_les_images_inutilisees)(_\d+)?$/],
  pile: [["stack"], /^switch\..*_stack(_\d+)?$/], majPile: [["update_stack"], /^button\..*_update_stack(_\d+)?$/],
} as const satisfies Record<string, readonly [readonly string[], RegExp]>;
type Cle = keyof typeof CLES;
/** L'installation d'une image par Home Assistant (`supported_features` d'une entité `update`). */
const INSTALLER = 1;

export function conteneursDe(c: Contexte): Conteneurs {
  const r: Conteneurs = { conteneurs: [], docker: [], piles: [], commandes: [], raisons: new Map(), majs: new Map() };
  const appareils = new Map((c.s.registres?.appareils ?? []).map((a) => [a.id, a])), parAppareil = new Map<string, EntiteHa[]>();
  for (const e of c.s.registres?.entites ?? []) if (e.plateforme === "portainer") { const l = parAppareil.get(e.appareil); if (l) l.push(e); else parAppareil.set(e.appareil, [e]); }
  const de = (l: readonly EntiteHa[] | undefined, k: Cle): EntiteHa | undefined => (l ? trouver(l, CLES[k][0], CLES[k][1]) : undefined);
  const lu = (l: readonly EntiteHa[] | undefined, k: Cle) => lisible(c, de(l, k)?.id);
  const estHote = (l: readonly EntiteHa[] | undefined): boolean => !!de(l, "enMarche");
  const estPile = (l: readonly EntiteHa[] | undefined): boolean => !!l && !estHote(l) && !!(de(l, "pile") ?? de(l, "majPile"));
  const vus = new Set<string>();

  for (const [appareil, l] of parAppareil) {
    const a = appareils.get(appareil);
    if (!a) continue;
    if (estPile(l)) {
      const nom = nomNet(a.nom, 60), marche = de(l, "pile"), maj = de(l, "majPile");
      const commandes = [
        marche && fabriquer(c, marche.id, "En marche", { off: `Arrêter la pile « ${cite(a.nomBrut || a.nom)} » ? Tous ses conteneurs s'arrêteront.` }),
        maj && fabriquer(c, maj.id, "Mettre à jour la pile", { press: `Mettre à jour la pile « ${cite(a.nomBrut || a.nom)} » ? Ses conteneurs redémarreront, sans instantané.` }),
      ].filter((x): x is Commande => !!x);
      if (nom && commandes.length) { r.commandes.push(...commandes); r.piles.push({ nom, hote: (a.via && c.elementDe(a.via)?.id) || null, actions: commandes.map(montrer) }); }
      continue;
    }
    const e = c.elementDe(appareil);
    if (!e) continue;
    if (estHote(l)) {
      const nettoyer = de(l, "nettoyer"), commande = nettoyer && c.commandesDe(e.id).find((x) => x.entite === nettoyer.id);
      r.docker.push({ hote: e.id, imagesOctets: octets(lu(l, "images")) ?? null, volumesOctets: octets(lu(l, "volumes")) ?? null, nettoyer: commande ? montrer(commande) : null });
      continue;
    }
    if (!de(l, "etat") || vus.has(e.id)) continue;
    vus.add(e.id);
    const etat = lu(l, "etat")?.state.toLowerCase(), depuis = quand(lu(l, "demarre")), relances = chiffre(lu(l, "relances"));
    const raison: RaisonAlerte | undefined = !etat ? undefined
      : etat === "restarting" || (etat === "running" && depuis !== undefined && relances !== undefined && relances >= RELANCES_ALERTE && c.now - depuis >= 0 && c.now - depuis < RECENT_MS) ? "relances"
      : lu(l, "memoireEpuisee")?.state === "on" ? "memoire"
      : etat === "running" && lu(l, "sante")?.state === "unhealthy" ? "sante" : undefined;
    if (raison) r.raisons.set(e.id, RAISONS[raison]);
    const marche = etat === "running", memoire = marche ? octets(lu(l, "memoire")) : undefined, cpu = marche ? chiffre(lu(l, "cpu")) : undefined;
    const maj = de(l, "maj"), stMaj = lisible(c, maj?.id), dispo = stMaj?.state === "on" && !!(Number(stMaj.attributes?.supported_features) & INSTALLER) && !stMaj.attributes?.in_progress;
    if (dispo) r.majs.set(e.id, { entite: maj!.id, version: nomNet(stMaj.attributes?.latest_version, 80) });
    const pile = a.via && estPile(parAppareil.get(a.via)) ? nomNet(appareils.get(a.via)?.nom, 60) : "";
    r.conteneurs.push({
      id: e.id, nom: e.nom, hote: e.hote ?? null, pile: pile || null,
      etat: !etat ? "inconnu" : raison ? "alerte" : marche ? "on" : etat === "paused" ? "pause" : "off", raison: raison ?? null,
      cpu: cpu !== undefined ? Math.round(cpu * 10) / 10 : null, memoireMo: memoire !== undefined ? Math.round(memoire / 1e6) : null,
      redemarrages: relances !== undefined ? Math.round(relances) : null, image: nomNet(lu(l, "image")?.state, 120) || null, majDispo: dispo, actions: c.commandesDe(e.id).map(montrer),
    });
  }
  const ordre = (x: { nom: string }, y: { nom: string }): number => x.nom.localeCompare(y.nom, "fr", { numeric: true });
  r.conteneurs.sort(ordre); r.piles.sort(ordre);
  return r;
}
