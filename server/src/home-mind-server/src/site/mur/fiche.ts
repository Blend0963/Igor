/**
 * La fiche d'une tuile du mur (mosaïque, schéma) ou d'une entité : ce qu'on voit en la touchant. Pure : elle
 * reçoit l'entité, les entités de la même machine et ce que le rôle lit, et rend des données à poser dans
 * une pièce `fiche` (pieces/schema.ts : 12 lignes et 3 boutons au plus).
 *
 * - Les lignes : d'abord les autres entités de la machine (CPU, mémoire…), puis les attributs simples de l'entité.
 *   Jamais une structure imbriquée, un horodatage, ni un attribut qui a l'air d'un secret (jeton, mot de passe…),
 *   ni une adresse (IP, MAC, nom d'hôte) : ni par le nom de l'attribut, ni par l'allure de la valeur.
 * - Les boutons ne portent PAS de commande : `{libelle, service, entites, lourd}` est transformé par la route en
 *   jeton opaque (jetons-mur.ts), revérifié au toucher ; `lourd` dit que `/pieces/agir` demandera un second
 *   toucher (lourdes.ts) : arrêter, redémarrer, portail, serrure…
 */
import type { EtatHa } from "../../pieces/resolveurs.js";
import { BORNES } from "../../pieces/schema.js";
import { questionLourde } from "./lourdes.js";
import { appareilsReseau, machinesReseau, valeurLisible, type RegistreHa } from "./maison.js";

export interface BoutonFiche {
  libelle: string;
  service: string;
  entites: string[];
  lourd: boolean;
}

export interface DonneesFiche {
  titre: string;
  etat?: string;
  lignes: { libelle: string; valeur: string }[];
  boutons: BoutonFiche[];
}

const domaine = (id: string): string => id.slice(0, id.indexOf("."));
const maj = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function nomDe(e: EtatHa): string {
  const n = e.attributes?.friendly_name;
  return (typeof n === "string" && n.trim() ? n.trim() : e.entity_id.slice(e.entity_id.indexOf(".") + 1).replace(/_/g, " ")).slice(0, 60);
}

const ETATS: Record<string, string> = {
  on: "Allumé", off: "Éteint", unavailable: "Indisponible", unknown: "Inconnu", open: "Ouvert", closed: "Fermé", opening: "Ouverture", closing: "Fermeture",
  locked: "Verrouillé", unlocked: "Déverrouillé", home: "Présent", not_home: "Absent", playing: "Lecture", paused: "En pause", idle: "Au repos",
  running: "En marche", stopped: "Arrêté", online: "En ligne", offline: "Hors ligne",
};

function etatLisible(e: EtatHa): string {
  const unite = e.attributes?.unit_of_measurement;
  const v = valeurLisible(String(e.state), typeof unite === "string" && unite.length <= 8 ? unite : undefined);
  return (v ?? ETATS[String(e.state).toLowerCase()] ?? maj(String(e.state))).slice(0, 60);
}

/** Les attributs que la fiche ne montre jamais : du bruit, ou ce qui a l'air d'un secret. */
const ATTRIBUT_MUET = /^(friendly_name|icon|entity_picture|supported_features|supported_color_modes|attribution|device_class|state_class|unit_of_measurement|restored|editable|assumed_state|id)$/;
const SECRET = /token|secret|pass|pwd|api_?key|auth|credential|cookie|session|bearer|cle_|_cle|key/i;
const ATTRIBUT_ADRESSE = /^(ip_?address|ip|ipv[46](_address)?|host|hostname|mac|mac_?address)$/i;
const IPV4 = /\b\d{1,3}(\.\d{1,3}){3}\b/;
const MAC = /\b[0-9a-f]{2}([:-])[0-9a-f]{2}(\1[0-9a-f]{2}){4}\b/i;
const IPV6 = /(^|[^0-9a-f:])(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}($|[^0-9a-f:])/i;
/** Une valeur qui a l'allure d'une adresse IPv4, IPv6 ou MAC. */
export const ressembleAdresse = (t: string): boolean => IPV4.test(t) || MAC.test(t) || (IPV6.test(t) && /[0-9a-f]:[0-9a-f:]*:/i.test(t));
const HORODATAGE = /^\d{4}-\d\d-\d\d[T ]\d\d:/;

function valeurAttribut(v: unknown, unite?: string): string | undefined {
  if (typeof v === "boolean") return v ? "oui" : "non";
  if (typeof v === "number") return valeurLisible(String(v), unite);
  if (typeof v !== "string") return undefined;
  const t = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!t || HORODATAGE.test(t) || ressembleAdresse(t)) return undefined;
  return t.slice(0, 80);
}

/** Le libellé d'une entité de la même machine : son nom sans le début qu'elle partage avec la machine. */
function sansPrefixe(nom: string, machine: string): string {
  const r = nom.toLowerCase().startsWith(machine.toLowerCase()) ? nom.slice(machine.length).trim() : nom;
  return r || nom;
}

const SANS_LIGNE = new Set(["button", "input_button", "scene", "script"]);

/** Les boutons d'une entité (au plus un ou deux), sans commande : la route en fait des jetons. */
function boutonsDe(e: EtatHa, titre: string): BoutonFiche[] {
  const id = e.entity_id;
  const d = domaine(id);
  const etat = String(e.state);
  const b = (libelle: string, service: string, lourd = questionLourde({ service, entites: [id] }) !== undefined): BoutonFiche => ({
    libelle: libelle.slice(0, BORNES.libelle), service, entites: [id], lourd,
  });
  switch (d) {
    case "light": case "switch": case "fan": case "input_boolean": {
      const arret = questionLourde({ service: `${d}.turn_off`, entites: [id] }) !== undefined;
      // Démarrer une machine est lourd comme l'arrêter (même reconnaissance de la machine).
      return etat === "on" ? [b(arret ? "Arrêter" : "Éteindre", `${d}.turn_off`)] : etat === "off" ? [b(arret ? "Démarrer" : "Allumer", `${d}.turn_on`, arret)] : [];
    }
    case "cover":
      return etat === "open" ? [b("Fermer", "cover.close_cover")] : etat === "closed" ? [b("Ouvrir", "cover.open_cover")] : [b("Ouvrir", "cover.open_cover"), b("Fermer", "cover.close_cover")];
    case "lock":
      return etat === "locked" ? [b("Déverrouiller", "lock.unlock")] : [b("Verrouiller", "lock.lock")];
    case "button": case "input_button":
      return [b(sansPrefixe(nomDe(e), titre), `${d}.press`)];
    case "scene": case "script":
      return [b(`Lancer ${nomDe(e)}`, `${d}.turn_on`)];
    default:
      return [];
  }
}

/**
 * La fiche d'une entité, avec les autres entités de sa machine (`voisines`). Ce que `lisible` refuse n'est ni
 * dit, ni commandé. 12 lignes et 3 boutons au plus.
 */
export function ficheDe(entite: EtatHa, voisines: readonly EtatHa[], lisible: (id: string) => boolean): DonneesFiche {
  const titre = nomDe(entite);
  const lignes: DonneesFiche["lignes"] = [];
  const poser = (libelle: string, valeur: string): void => {
    if (lignes.length < BORNES.lignesFiche && libelle) lignes.push({ libelle: maj(libelle).slice(0, 40), valeur: valeur.slice(0, 80) });
  };
  const lisibles = voisines.filter((v) => v.entity_id !== entite.entity_id && lisible(v.entity_id));
  for (const v of lisibles) {
    if (SANS_LIGNE.has(domaine(v.entity_id))) continue;
    const valeur = etatLisible(v);
    if (!ressembleAdresse(valeur)) poser(sansPrefixe(nomDe(v), titre), valeur);
  }
  const unite = typeof entite.attributes?.unit_of_measurement === "string" ? entite.attributes.unit_of_measurement : undefined;
  for (const [k, v] of Object.entries(entite.attributes ?? {})) {
    if (lignes.length >= BORNES.lignesFiche) break;
    if (ATTRIBUT_MUET.test(k) || ATTRIBUT_ADRESSE.test(k) || SECRET.test(k)) continue;
    const t = valeurAttribut(v, k === "value" ? unite : undefined);
    if (t !== undefined) poser(k.replace(/_/g, " ").trim(), t);
  }
  // Ses boutons d'abord, puis ceux de la machine ; sans doublon, et seulement sur ce que le rôle lit.
  const boutons: BoutonFiche[] = [];
  for (const e of [entite, ...lisibles]) {
    if (boutons.length >= BORNES.boutonsFiche) break;
    if (!lisible(e.entity_id)) continue;
    for (const x of boutonsDe(e, titre)) {
      if (boutons.length < BORNES.boutonsFiche && !boutons.some((y) => y.service === x.service && y.entites[0] === x.entites[0])) boutons.push(x);
    }
  }
  return { titre, etat: etatLisible(entite), lignes, boutons };
}

/** Les autres entités de la machine de cette entité (au sens de « Réseau et home lab »), lisibles seulement. */
export function voisinesDe(entityId: string, etats: readonly EtatHa[], lisible: (id: string) => boolean, registre?: RegistreHa): EtatHa[] {
  const apps = appareilsReseau(etats, lisible, registre).map((a) => ({ ...a, jetons: {} }));
  const machine = machinesReseau(apps).find((m) => m.details.some((d) => d.entite === entityId));
  if (!machine) return [];
  const parId = new Map(etats.map((e) => [e.entity_id, e]));
  return machine.details.map((d) => parId.get(d.entite)).filter((e): e is EtatHa => !!e && e.entity_id !== entityId);
}
