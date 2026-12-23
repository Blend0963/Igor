/**
 * Igor propose (planche 12, conception § 5.7 et § 10.4) : des règles écrites dans le cœur, jamais un modèle qui
 * tourne en fond. Une proposition au plus, comme moment `proposition` avec Oui, Non, Plus tard.
 *
 *   - jamais la nuit (le paramètre `nuit`, calculé avec nuit.ts), sans son, rien sans « Oui » ;
 *   - deux « Non » sur un sujet : 7 jours de silence (memoire-mur.ts) ; un sujet se coupe aussi dans les réglages ;
 *   - une entité que le rôle ne lit pas n'existe pas : la proposition disparaît au calcul suivant, et « Oui »
 *     est refusé (la route recalcule, puis le jeton d'action est revérifié au toucher).
 *
 * Les sujets, du plus urgent au moins urgent : securite (serrure déverrouillée, porte ou fenêtre ouverte),
 * chauffage (fenêtre ouverte et chauffage allumé), depart (un rendez-vous dans l'heure et des passages connus),
 * homelab (machine ou conteneur arrêté), muette (appareil `unavailable` depuis
 * plus de 6 h sans interruption, dont aucune autre entité ne répond : une coupure passagère ne dit rien).
 *
 * Chaque règle définit son geste « Oui » (`Geste`) : ouvrir un écran, ouvrir la fiche d'une entité, ou une action
 * (le cœur en fait un jeton lié au mur, ou, s'il ne peut pas le faire sûrement, ouvre la fiche à la place).
 * Module pur : ni fichier, ni horloge.
 */
import type { EtatHa } from "../../pieces/resolveurs.js";
import { dureeFr, idDe, type Bouton, type EntreeMoments, type MomentMur } from "./en-ce-moment.js";
import { SUJETS_PROPOSITIONS } from "./memoire-mur.js";
import { nomDe, type RegistreHa } from "./maison.js";

export type Sujet = (typeof SUJETS_PROPOSITIONS)[number];

export type Geste =
  | { ouvrir: { ecran: "passages" | "explorer" } }
  | { fiche: string }
  | { service: string; entites: string[]; libelle: string; repli: string };

export interface EntreeProposition extends Omit<EntreeMoments, "proposition"> {
  /** De 22 h à 6 h (nuit.ts). */
  nuit: boolean;
  /** Des passages sont connus pour l'arrêt de la maison (jamais « aucun arrêt »). */
  passages: boolean;
  /** Le registre de Home Assistant, quand il est lu : entités cachées ou de diagnostic, appareil de chacune. */
  registre?: RegistreHa;
}

export interface PropositionFaite {
  moment: MomentMur;
  sujet: Sujet;
  oui: Geste;
}

/** Une vraie panne, pas une coupure : le compteur repart de zéro dès que l'entité répond, ne serait-ce qu'une fois. */
export const MUETTE_MS = 6 * 3_600_000;
export const OUVERT_SECURITE_MS = 30 * 60_000;
export const OUVERT_CHAUFFAGE_MS = 10 * 60_000;
export const DEPART_MS = 45 * 60_000;
const ARRETEE_MIN_MS = 5 * 60_000;
const PERIME_MS = 24 * 3_600_000;

const BOUTONS: Bouton[] = [{ libelle: "Oui", choix: "oui" }, { libelle: "Non", choix: "non" }, { libelle: "Plus tard", choix: "plus_tard" }];
const domaine = (id: string): string => id.slice(0, id.indexOf("."));
const classeDe = (e: EtatHa): string => (typeof e.attributes?.device_class === "string" ? e.attributes.device_class : "");
const OUVERTURES = new Set(["door", "window", "opening", "garage_door"]);
/** Les domaines dont le silence mérite une proposition (pas les boutons, mises à jour, scènes, événements). */
const MUETTES = new Set(["sensor", "binary_sensor", "light", "switch", "climate", "cover", "lock", "media_player", "camera"]);
const MACHINE = /(^|_)(vm|lxc|container|conteneur|docker|proxmox|nas|serveur|server|homelab)(_|$)|vm_?\d+/;

/** Les appareils dont au moins une entité répond : une seule de leurs entités muette n'est pas une panne. */
function appareilsQuiRepondent(etats: readonly EtatHa[], registre: RegistreHa | undefined): Set<string> {
  const out = new Set<string>();
  if (!registre) return out;
  for (const x of etats) {
    if (x.state === "unavailable" || x.state === "unknown" || x.attributes?.restored === true || !MUETTES.has(domaine(x.entity_id))) continue;
    const a = registre.appareils.get(x.entity_id);
    if (a) out.add(a.id);
  }
  return out;
}

/** Ce rendez-vous proche (pour savoir s'il vaut la peine de lire les passages). */
export function rendezVousProche(agenda: EntreeMoments["agenda"], now: number): boolean {
  return agenda.some((r) => !r.journee && r.debut > now && r.debut - now <= DEPART_MS && r.titre.trim() !== "");
}

type Regle = { sujet: Sujet; faire: (e: EntreeProposition, lu: (id: string) => EtatHa | undefined, depuis: (id: string) => number | undefined) => { cle: string; titre: string; sous_titre: string; icone: string; oui: Geste } | undefined };

const REGLES: readonly Regle[] = [
  {
    sujet: "securite",
    faire: (e, _lu, depuis) => {
      for (const x of e.etats) {
        if (domaine(x.entity_id) !== "lock" || x.state !== "unlocked" || !e.lisible(x.entity_id)) continue;
        const d = depuis(x.entity_id);
        if (d === undefined || e.now - d < OUVERT_SECURITE_MS) continue;
        return { cle: x.entity_id, titre: `${nomDe(x)} : déverrouillée depuis ${dureeFr(e.now - d)}`, sous_titre: "La verrouiller ?", icone: "mdi:lock-open-alert", oui: { service: "lock.lock", entites: [x.entity_id], libelle: `Verrouiller ${nomDe(x)}`, repli: x.entity_id } };
      }
      return undefined;
    },
  },
  {
    sujet: "chauffage",
    faire: (e, _lu, depuis) => {
      const chauffages = e.etats.filter((x) => domaine(x.entity_id) === "climate" && (x.state === "heat" || x.state === "heat_cool") && e.lisible(x.entity_id));
      if (!chauffages.length) return undefined;
      for (const x of e.etats) {
        if (domaine(x.entity_id) !== "binary_sensor" || x.state !== "on" || !OUVERTURES.has(classeDe(x)) || !e.lisible(x.entity_id)) continue;
        const d = depuis(x.entity_id);
        if (d === undefined || e.now - d < OUVERT_CHAUFFAGE_MS) continue;
        // Un seul chauffage allumé : on peut le couper sûrement ; plusieurs : laquelle ? La fiche de l'ouverture.
        const seul = chauffages.length === 1 ? chauffages[0] : undefined;
        return {
          cle: x.entity_id,
          titre: `${nomDe(x)} ouverte depuis ${dureeFr(e.now - d)}, chauffage allumé`,
          sous_titre: seul ? "Couper le chauffage ?" : "La voir ?",
          icone: "mdi:radiator",
          oui: seul ? { service: "climate.turn_off", entites: [seul.entity_id], libelle: `Couper ${nomDe(seul)}`, repli: x.entity_id } : { fiche: x.entity_id },
        };
      }
      return undefined;
    },
  },
  {
    sujet: "securite",
    faire: (e, _lu, depuis) => {
      for (const x of e.etats) {
        if (domaine(x.entity_id) !== "binary_sensor" || x.state !== "on" || !OUVERTURES.has(classeDe(x)) || !e.lisible(x.entity_id)) continue;
        const d = depuis(x.entity_id);
        if (d === undefined || e.now - d < OUVERT_SECURITE_MS) continue;
        return { cle: x.entity_id, titre: `${nomDe(x)} : ouverte depuis ${dureeFr(e.now - d)}`, sous_titre: "La voir ?", icone: "mdi:door-open", oui: { fiche: x.entity_id } };
      }
      return undefined;
    },
  },
  {
    sujet: "depart",
    faire: (e) => {
      if (!e.passages) return undefined;
      const r = [...e.agenda].sort((a, b) => a.debut - b.debut).find((x) => !x.journee && x.debut > e.now && x.debut - e.now <= DEPART_MS && x.titre.trim() !== "");
      if (!r) return undefined;
      const titre = r.titre.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 60);
      return { cle: `${titre}|${r.debut}`, titre: `Vous avez « ${titre} » dans ${dureeFr(r.debut - e.now)}`, sous_titre: "Voir les prochains passages ?", icone: "mdi:train", oui: { ouvrir: { ecran: "passages" } } };
    },
  },
  {
    sujet: "homelab",
    faire: (e, _lu, depuis) => {
      let meilleur: { x: EtatHa; d: number } | undefined;
      for (const x of e.etats) {
        const dom = domaine(x.entity_id);
        if ((dom !== "switch" && dom !== "binary_sensor") || x.state !== "off" || !e.lisible(x.entity_id)) continue;
        if (dom === "binary_sensor" && !["running", "connectivity", "power"].includes(classeDe(x))) continue;
        if (!MACHINE.test(x.entity_id.slice(x.entity_id.indexOf(".") + 1))) continue;
        const d = depuis(x.entity_id);
        if (d === undefined || e.now - d < ARRETEE_MIN_MS || e.now - d > PERIME_MS) continue;
        if (!meilleur || d > meilleur.d) meilleur = { x, d };
      }
      if (!meilleur) return undefined;
      return { cle: meilleur.x.entity_id, titre: `${nomDe(meilleur.x)} est à l'arrêt`, sous_titre: `depuis ${dureeFr(e.now - meilleur.d)}. Voir sa fiche ?`, icone: "mdi:server-off", oui: { fiche: meilleur.x.entity_id } };
    },
  },
  {
    sujet: "muette",
    faire: (e, _lu, depuis) => {
      const vivants = appareilsQuiRepondent(e.etats, e.registre);
      let meilleur: { x: EtatHa; d: number } | undefined;
      for (const x of e.etats) {
        if (x.state !== "unavailable" || !e.lisible(x.entity_id) || !MUETTES.has(domaine(x.entity_id)) || e.registre?.caches.has(x.entity_id)) continue;
        const appareil = e.registre?.appareils.get(x.entity_id);
        if (appareil && vivants.has(appareil.id)) continue;
        const d = depuis(x.entity_id);
        if (d === undefined || e.now - d < MUETTE_MS || e.now - d > PERIME_MS) continue;
        if (!meilleur || d > meilleur.d) meilleur = { x, d };
      }
      if (!meilleur) return undefined;
      return { cle: meilleur.x.entity_id, titre: `${nomDe(meilleur.x)} ne répond plus`, sous_titre: `depuis ${dureeFr(e.now - meilleur.d)}. Voir sa fiche ?`, icone: "mdi:lan-disconnect", oui: { fiche: meilleur.x.entity_id } };
    },
  },
];

/** La proposition du moment et son geste « Oui », ou undefined. Une seule à la fois ; jamais la nuit. */
export function proposer(e: EntreeProposition): PropositionFaite | undefined {
  if (e.nuit) return undefined;
  const etat = new Map(e.etats.map((x) => [x.entity_id, x]));
  const lu = (id: string): EtatHa | undefined => (e.lisible(id) ? etat.get(id) : undefined);
  const depuis = (id: string): number | undefined => e.transitions.depuis(id);
  for (const r of REGLES) {
    if (e.memoire.coupe(r.sujet, e.now)) continue;
    const p = r.faire(e, lu, depuis);
    if (!p || p.titre.trim() === "") continue;
    const id = idDe(`proposition-${r.sujet}`, p.cle);
    if (e.memoire.masque(id, e.now)) continue;
    return { sujet: r.sujet, oui: p.oui, moment: { id, genre: "proposition", titre: p.titre.slice(0, 120), sous_titre: p.sous_titre, icone: p.icone, boutons: BOUTONS.map((b) => ({ ...b })) } };
  }
  return undefined;
}

export function propositionDuMur(e: EntreeProposition): MomentMur | undefined {
  return proposer(e)?.moment;
}
