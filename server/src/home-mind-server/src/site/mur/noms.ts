/**
 * Les noms que le mur montre (mosaïque, schéma, titre de la fiche, liste du réseau) : le `friendly_name` de l'entité,
 * jamais une adresse IP ou MAC ni un nom d'hôte brut. Les clients d'un routeur (nmap, OPNsense, UniFi…) sont souvent
 * nommés par leur adresse ; un invité qui regarde l'écran n'a pas à la lire. Fonctions pures.
 */
import type { EtatHa } from "../../pieces/resolveurs.js";

const IPV4 = /\b\d{1,3}(\.\d{1,3}){3}\b/;
const MAC = /\b[0-9a-f]{2}([:-])[0-9a-f]{2}(\1[0-9a-f]{2}){4}\b/i;
const IPV6 = /(^|[^0-9a-f:])(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}($|[^0-9a-f:])/i;
/** Une valeur qui a l'allure d'une adresse IPv4, IPv6 ou MAC. */
export const ressembleAdresse = (t: string): boolean => IPV4.test(t) || MAC.test(t) || (IPV6.test(t) && /[0-9a-f]:[0-9a-f:]*:/i.test(t));

/** Un mot qui est une adresse IPv6 (au moins deux « : », des chiffres hexadécimaux), ponctuation de bord retirée. */
const motIPv6 = (m: string): boolean => /[0-9a-f]:[0-9a-f:]*:/i.test(m) && /^[0-9a-f:.]+$/i.test(m.replace(/^[^0-9a-f:]+|[^0-9a-f:]+$/gi, ""));
/** Les séparateurs qui restent aux bords d'un nom dont on a retiré l'adresse. */
const BORDS = /^[\s\-–—·@:;,|/\\([{<]+|[\s\-–—·@:;,|/\\)\]}>]+$/g;

/** Retire d'un nom les motifs IPv4, IPv6 et MAC, puis les séparateurs et parenthèses vides laissés derrière. */
export function sansAdresse(nom: string): string {
  let t = nom.replace(/[\u0000-\u001f\u007f]/g, " ");
  t = t.replace(new RegExp(MAC.source, "gi"), " ").replace(new RegExp(IPV4.source, "g"), " ");
  t = t.split(/\s+/).filter((m) => m && !motIPv6(m)).join(" ");
  t = t.replace(/[([{<]\s*[)\]}>]/g, " ").replace(/\s+/g, " ");
  return t.replace(BORDS, "").trim();
}

/** Un nom tiré d'un identifiant (`device_tracker.aa_bb_cc_dd_ee_ff`, `192_0_2_10`) : les adresses écrites avec des « _ » aussi. */
function sansAdresseId(brut: string): string {
  const t = brut.replace(/_/g, " ").replace(/\b\d{1,3}( \d{1,3}){3}\b/g, " ").replace(/\b[0-9a-f]{2}( [0-9a-f]{2}){5}\b/gi, " ");
  return sansAdresse(t);
}

export const NOM_PAR_DEFAUT = "Appareil";

/**
 * Le nom d'une entité pour le mur : son `friendly_name` sans adresse ; à défaut, son identifiant lisible sans adresse ;
 * à défaut encore, « Appareil ». 60 caractères au plus.
 */
export function nomPropre(e: EtatHa): string {
  const n = e.attributes?.friendly_name;
  const ami = typeof n === "string" ? sansAdresse(n) : "";
  if (ami) return ami.slice(0, 60);
  const id = sansAdresseId(e.entity_id.slice(e.entity_id.indexOf(".") + 1));
  return (id || NOM_PAR_DEFAUT).slice(0, 60);
}
