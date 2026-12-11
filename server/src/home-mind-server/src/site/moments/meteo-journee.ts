/**
 * La météo du moment `journee`, en deux temps qui ne se mêlent pas : « maintenant » (température,
 * ciel) et « à venir » (la pluie probable, à partir de quelle heure). La pluie se lit dans les heures
 * de la prévision : la première heure des 12 prochaines (l'heure en cours comprise) dont la
 * probabilité atteint `SEUIL_PLUIE` ; sinon, le soir (à partir de 18 h), la journée de demain.
 * Heures en heure de la maison. Pur. Essais : `meteo-journee.test.ts`, `moteur.test.ts`.
 */
import type { Meteo } from "../meteo/contrat.js";
import { conditionMeteo } from "../meteo/mots.js";

export const SEUIL_PLUIE = 50;
export const FENETRE_PLUIE_MS = 12 * 3_600_000;
export const HEURE_DU_SOIR = 18;
const HEURE_MS = 3_600_000;

export interface MeteoJournee {
  /** Ce qui est vrai maintenant, pour la phrase toute faite : « 5°, ciel clair ». */
  maintenant?: string;
  /** La température seule : « 5° » (le mot coloré). */
  temp?: string;
  /** Ce qui arrive : « pluie probable vers 3 h », « … dans l'heure », « … demain ». */
  aVenir?: string;
  /** Les lignes données au modèle (une pour maintenant, une pour ce qui arrive, une pour la journée). */
  donnees: string[];
  /** Ce qui change la clé du moment : l'heure de la pluie annoncée. */
  cle: string;
}

/** Le temps qu'il fait déjà : pluie, neige, averses, orages. */
function precipitationEnCours(code: number | null | undefined): boolean {
  if (typeof code !== "number") return false;
  return (code >= 51 && code <= 67) || (code >= 71 && code <= 77) || (code >= 80 && code <= 86) || code >= 95;
}

function parties(ms: number, tz: string): { date: string; heure: number } {
  let p: Intl.DateTimeFormatPart[];
  try {
    p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(ms);
  } catch {
    p = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(ms);
  }
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const heure = Number(v("hour"));
  return { date: `${v("year")}-${v("month")}-${v("day")}`, heure: Number.isInteger(heure) && heure >= 0 && heure <= 23 ? heure : 0 };
}

export function meteoJournee(m: Meteo | null, now: number, tz: string): MeteoJournee {
  if (!m) return { donnees: [], cle: "" };
  const t = m.maintenant.temp;
  const temp = typeof t === "number" ? `${Math.round(t)}°` : undefined;
  const cond = conditionMeteo(m.maintenant.code);
  const maintenant = temp ? (cond ? `${temp}, ${cond}` : temp) : cond;
  const donnees: string[] = [];
  const motsMaintenant = [typeof t === "number" ? `${Math.round(t)} °C` : undefined, cond].filter(Boolean);
  if (motsMaintenant.length) donnees.push(`Maintenant : ${motsMaintenant.join(", ")}`);

  const ici = parties(now, tz);
  let aVenir: string | undefined;
  let ligne: string | undefined;
  let cle = "";
  const heures = m.heures.filter((h) => h.t + HEURE_MS > now && h.t < now + FENETRE_PLUIE_MS).sort((a, b) => a.t - b.t);
  const pluvieuse = heures.find((h) => typeof h.pluieProba === "number" && h.pluieProba >= SEUIL_PLUIE);
  if (pluvieuse) {
    const enCours = pluvieuse.t <= now;
    // Il pleut déjà et la pluie continue : le ciel de maintenant le dit, rien de plus.
    if (!(enCours && precipitationEnCours(m.maintenant.code))) {
      const quand = enCours ? "dans l'heure" : `vers ${parties(pluvieuse.t, tz).heure} h`;
      aVenir = `pluie probable ${quand}`;
      ligne = `À venir : ${aVenir} (${pluvieuse.pluieProba} %)`;
      cle = String(pluvieuse.t);
    }
  } else if (ici.heure >= HEURE_DU_SOIR) {
    const demain = parties(now + 24 * HEURE_MS, tz).date;
    const j = m.jours.find((x) => x.date === demain);
    if (j && typeof j.pluieProba === "number" && j.pluieProba >= SEUIL_PLUIE) {
      aVenir = "pluie probable demain";
      ligne = `À venir : ${aVenir} (${j.pluieProba} %)`;
      cle = `demain-${demain}`;
    }
  }
  if (!ligne && heures.length && !pluvieuse) ligne = "À venir : pas de pluie probable dans les 12 prochaines heures";
  if (ligne) donnees.push(ligne);

  const aujourdhui = m.jours.find((x) => x.date === ici.date);
  if (aujourdhui && typeof aujourdhui.min === "number" && typeof aujourdhui.max === "number") {
    donnees.push(`Aujourd'hui : entre ${Math.round(aujourdhui.min)} et ${Math.round(aujourdhui.max)} °C`);
  }
  return { ...(maintenant ? { maintenant } : {}), ...(temp ? { temp } : {}), ...(aVenir ? { aVenir } : {}), donnees, cle };
}
