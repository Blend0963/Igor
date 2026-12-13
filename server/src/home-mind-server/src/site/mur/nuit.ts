/**
 * L'écran Nuit du mur (croquis 126) : l'heure, le réveil, ce qui est resté allumé avec son bouton.
 * Il ne réinvente pas « maison éteinte » (jobs/maison-eteinte.ts) : il en lit les règles (les lumières, les volets,
 * `eteints_aussi`) et depuis quand la maison est éteinte ; `eteindre` dit à la page de passer au noir quand la
 * règle a, elle aussi, éteint les écrans (même délai, `delai_s`).
 */
import type { EtatHa } from "../../pieces/resolveurs.js";
import type { ReglesMaison } from "../../jobs/maison-eteinte.js";
import type { FabriqueJetons } from "./jetons-mur.js";
import { nomDe } from "./maison.js";

export const NUIT_DEBUT_H = 22;
export const NUIT_FIN_H = 6;

export interface Reste {
  entite: string;
  nom: string;
  etat: string;
  jeton?: string;
}

export interface BlocNuit {
  /** La page montre l'écran Nuit (de 22 h à 6 h, ou maison éteinte). */
  active: boolean;
  /** La maison est éteinte depuis au moins le délai de la règle : l'écran passe au noir. */
  eteindre: boolean;
  restes: Reste[];
  /** Le prochain réveil (ms), lu dans un `sensor.*next_alarm*` (application compagnon). */
  reveil?: number;
}

/** L'heure de la maison (0..23). */
export function heureLocale(now: number, fuseau: string): number {
  try {
    const h = new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hourCycle: "h23", timeZone: fuseau }).format(new Date(now));
    const n = Number.parseInt(h, 10);
    return Number.isFinite(n) ? n % 24 : new Date(now).getHours();
  } catch {
    return new Date(now).getHours();
  }
}

/** Le premier réveil à venir (dans les 24 h), lu dans un capteur dont l'identifiant contient `next_alarm`. */
export function prochainReveil(etats: readonly EtatHa[], lisible: (id: string) => boolean, now: number): number | undefined {
  let meilleur: number | undefined;
  for (const e of etats) {
    if (!/^sensor\.[a-z0-9_]*next_alarm[a-z0-9_]*$/.test(e.entity_id) || !lisible(e.entity_id)) continue;
    const t = Date.parse(e.state);
    if (!Number.isFinite(t) || t < now || t > now + 24 * 3_600_000) continue;
    if (meilleur === undefined || t < meilleur) meilleur = t;
  }
  return meilleur;
}

export function blocNuit(o: {
  etats: readonly EtatHa[];
  regles?: ReglesMaison;
  eteinteDepuis?: number;
  lisible: (id: string) => boolean;
  jetons: FabriqueJetons;
  now: number;
  fuseau: string;
}): BlocNuit {
  const h = heureLocale(o.now, o.fuseau);
  const eteinte = o.eteinteDepuis !== undefined;
  const delai = (o.regles?.delai_s ?? 120) * 1000;
  const parId = new Map(o.etats.map((e) => [e.entity_id, e]));
  const restes: Reste[] = [];
  const voir = (id: string, allume: (s: string) => boolean, service: (d: string) => string | undefined, verbe: string): void => {
    const e = parId.get(id);
    if (!e || !allume(e.state) || !o.lisible(id) || restes.length >= 8) return;
    const s = service(id.slice(0, id.indexOf(".")));
    const nom = nomDe(e);
    const jeton = s ? o.jetons.service(`${verbe} ${nom}`, s, [id]) : undefined;
    restes.push({ entite: id, nom, etat: e.state, ...(jeton ? { jeton } : {}) });
  };
  const eteindre = (d: string): string | undefined => (["light", "switch", "fan", "media_player", "input_boolean"].includes(d) ? `${d}.turn_off` : undefined);
  for (const id of o.regles?.lumieres ?? []) voir(id, (s) => s === "on", eteindre, "Éteindre");
  for (const id of o.regles?.eteints_aussi ?? []) voir(id, (s) => s !== "off" && s !== "unavailable" && s !== "unknown", eteindre, "Éteindre");
  for (const id of o.regles?.volets ?? []) voir(id, (s) => s === "open" || s === "opening", (d) => (d === "cover" ? "cover.close_cover" : undefined), "Fermer");
  const reveil = prochainReveil(o.etats, o.lisible, o.now);
  return {
    active: h >= NUIT_DEBUT_H || h < NUIT_FIN_H || eteinte,
    eteindre: eteinte && o.now - (o.eteinteDepuis as number) >= delai,
    restes,
    ...(reveil !== undefined ? { reveil } : {}),
  };
}
