/**
 * Les commandes de la page « Homelab » : ce que Home Assistant a (un bouton, un interrupteur, un script), dans les bornes
 * du rôle, avec la question que chacune pose. Rien ici n'agit ; les identifiants de Home Assistant n'en sortent pas
 * (`montrer`). Partagé par site/app-bureau-homelab.ts et les modules de ce dossier.
 */
import type { DeviceReach } from "../../llm/device-turn.js";
import { nomNet } from "../app-bureau-maison.js";
import { questionLourde } from "../mur/lourdes.js";
import { empreinteId, type ElementModele, type EntiteHa, type EtatLu, type Sources } from "../mur/machines-modele.js";
import { PLATEFORMES_HOMELAB } from "../mur/plateformes.js";

const COMMANDES_MAX = 16;
export const RELANCES = ["script.relancer_tunnel", "script.relancer_vpn", "script.relancer_wireguard"];
const MACHINES = new Set<string>(PLATEFORMES_HOMELAB);
export const MUET = new Set(["unavailable", "unknown", ""]);

/** Agissent sans question : ces clés de l'intégration, exactement. Un nom ou un identifiant ne suffit jamais. */
const SURS = new Set(["resume_container", "pull_image", "check_image_updates", "start", "start_all", "resume", "unpause", "wake", "wakeup", "wake_up", "snapshot", "snapshot_create", "create_snapshot", "backup", "create_backup", "start_container"]);
export interface Geste { nom: string; /** Sa question entière, quand « Geste la machine ? » ne la dirait pas. */ question?: (machine: string) => string }
/** Le geste que dit un bouton, d'après sa clé, son nom ou son identifiant. */
export function gesteDe(quoi: string): Geste | undefined {
  const t = quoi.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const tout = /(^|_)(all|tout|toutes|tous)(_|$)/.test(t) ? " tout" : "";
  const dit = (r: RegExp): boolean => new RegExp(`(^|_)(${r.source})(_|$)`).test(t);
  // Nettoyer : ce qui part n'est pas la même chose, et les volumes portent des données.
  if (/prune|purger|nettoyer/.test(t)) {
    if (/volume/.test(t)) return { nom: "Supprimer les volumes inutilisés", question: (e) => `Supprimer les volumes inutilisés de ${e} ? Leurs données seront perdues.` };
    if (/network|reseau/.test(t)) return { nom: "Supprimer les réseaux inutilisés", question: (e) => `Supprimer les réseaux Docker inutilisés de ${e} ?` };
    if (/cache/.test(t)) return { nom: "Vider le cache de construction", question: (e) => `Vider le cache de construction de ${e} ?` };
    return { nom: "Nettoyer les images", question: (e) => `Supprimer les images inutilisées de ${e} ?` };
  }
  // Supprimer, restaurer, annuler… : Igor ne le traduit pas, son vrai nom est montré.
  if (/delete|remove|destroy|supprim|effac|restor|restaur|rollback|revert|cancel|annul|disable|desactiv|migrat/.test(t)) return undefined;
  if (dit(/reboot|restart|reset|redemarrer|redemarrage|reinitialiser/)) return { nom: `Redémarrer${tout}` };
  if (dit(/shutdown|eteindre|extinction/)) return { nom: `Éteindre${tout}` };
  if (dit(/suspend|suspendre|pause/)) return { nom: `Suspendre${tout}` };
  if (dit(/hibernate|hiberner/)) return { nom: "Mettre en veille prolongée" };
  if (dit(/stop|kill|arreter|arret/)) return { nom: tout ? "Arrêter tout" : "Forcer l'arrêt" };
  if (dit(/recreate|recreer/)) return { nom: "Recréer" };
  if (dit(/pull/)) return { nom: "Télécharger l'image" };
  if (dit(/snapshot|instantane/)) return { nom: "Créer un instantané" };
  if (dit(/backup|sauvegarder|sauvegarde/)) return { nom: `Sauvegarder${tout}` };
  if (dit(/resume|unpause|reprendre/)) return { nom: "Reprendre" };
  if (dit(/start|demarrer|wake|reveiller/)) return { nom: `Démarrer${tout}` };
  return undefined;
}

export interface Commande { ref: string; entite: string; nom: string; genre: "bouton" | "bascule"; actif?: boolean; question: Partial<Record<"on" | "off" | "press", string>>;
  /** Relancer un service du routeur : `opnsense.restart_service` avec ces données, au lieu d'appuyer sur l'entité. */
  relance?: { service_id: string } | { service_name: string } }
/** Ce que la page en reçoit : ni entité, ni service. */
export const montrer = (c: Commande): { ref: string; nom: string; genre: string; actif?: boolean; coupe?: true } => ({ ref: c.ref, nom: c.nom, genre: c.genre, ...(c.actif !== undefined ? { actif: c.actif } : {}), ...(c.question.press ? { coupe: true as const } : {}) });
export const domaineDe = (id: string): string => id.slice(0, id.indexOf("."));
export const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
export const liste = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter(objet) : []);
export const nombre = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0);
export const mots = (x: unknown, n: number, taille = 60): string[] => (Array.isArray(x) ? x.slice(0, n).map((y) => nomNet(typeof y === "number" ? String(y) : y, taille)).filter(Boolean) : []);

/** Un nom cité dans une question : sans guillemet qui en changerait la phrase. */
export const cite = (x: unknown): string => nomNet(typeof x === "string" ? x.replace(/[«»"]/g, " ") : x, 60);
/** La machine, comme elle a été découverte : le nom choisi (que la page peut changer sans question) ne vient qu'à la suite. */
export const citer = (e: ElementModele): string => { const vrai = cite(e.origine?.nom ?? e.nom), choisi = cite(e.nom); return `« ${vrai} »${choisi && choisi !== vrai ? ` (« ${choisi} »)` : ""}`; };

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
    } else if (relie ? lourde(services[0]) || !!gesteDe(ami || brut) || d !== "scene" : !SURS.has(cle)) question.press = relie || !g ? `Lancer ${dite} sur ${citer(e)} ?` : g.question?.(citer(e)) ?? `${g.nom} ${vise}`;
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


/** Ce qu'il faut pour lire et fabriquer une commande dans les bornes d'un rôle. */
export interface Droits { s: Sources; reach: DeviceReach; interdites: ReadonlySet<string> }

/** L'état d'une entité que ce rôle lit et qui dit quelque chose ; undefined sinon : rien n'est deviné. */
export function lisible(d: Pick<Droits, "s" | "reach">, id: string | undefined): EtatLu | undefined {
  const st = id && d.reach.mayRead(id) ? d.s.etat(id) : undefined;
  return st && !MUET.has(st.state.toLowerCase()) ? st : undefined;
}

/** Une commande hors d'une machine (une pile, un réglage du DNS), ou undefined si Home Assistant ou le rôle ne la permet pas. */
export function fabriquer(d: Droits, id: string, nom: string, question: Commande["question"]): Commande | undefined {
  const st = d.s.etat(id), dom = domaineDe(id), bascule = dom === "switch";
  if (!st || st.state === "unavailable" || (bascule && MUET.has(st.state)) || (!bascule && dom !== "button") || d.interdites.has(id) || !d.reach.mayRead(id)) return undefined;
  if (!(bascule ? ["switch.turn_on", "switch.turn_off"] : ["button.press"]).every((x) => d.reach.mayCall(x, [id]))) return undefined;
  return { ref: empreinteId("c", id), entite: id, nom, genre: bascule ? "bascule" : "bouton", ...(bascule ? { actif: st.state === "on" } : {}), question };
}

/** L'entité d'une intégration qui porte une clé, sinon celle dont l'identifiant finit comme elle. */
export function trouver(l: readonly EntiteHa[], cles: readonly string[], suffixe: RegExp): EntiteHa | undefined {
  return l.find((e) => e.cle !== undefined && cles.includes(e.cle)) ?? l.find((e) => suffixe.test(e.id));
}

/** Un nombre et son unité, en octets ; undefined si l'unité n'est pas dite. */
export function octets(st: EtatLu | undefined): number | undefined {
  const n = st && st.state.trim() !== "" ? Number(st.state) : NaN, u = String(st?.attributes?.unit_of_measurement ?? "");
  const m = /^([kKMGTP]?)(i?)B$/.exec(u);
  return Number.isFinite(n) && n >= 0 && m ? Math.round(n * (m[2] ? 1024 : 1000) ** " KMGTP".indexOf(m[1].toUpperCase() || " ")) : undefined;
}
/** Un nombre positif, sans unité à convertir. */
export function chiffre(st: EtatLu | undefined): number | undefined {
  const n = st && st.state.trim() !== "" ? Number(st.state) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
/** Une date de Home Assistant, en ms. */
export function quand(st: EtatLu | undefined): number | undefined {
  const t = st ? Date.parse(st.state) : NaN;
  return Number.isFinite(t) ? t : undefined;
}
