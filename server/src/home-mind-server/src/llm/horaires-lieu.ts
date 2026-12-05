/**
 * Les horaires d'un lieu (l'étiquette `opening_hours` d'OpenStreetMap), lus côté
 * serveur pour le lieu touché (llm/phrase-lieu.ts) : ouvert, ferme bientôt, fermé,
 * ouvre à.
 *
 * Un sous-ensemble simple et sûr, volontairement : des jours (`Mo-Fr`, `Sa,Su`),
 * des plages (`08:00-12:00,14:00-19:00`, qui peuvent passer minuit), `24/7`, `off`
 * ou `closed`. Une règle plus loin l'emporte sur les jours qu'elle nomme ; un jour
 * que personne ne nomme est fermé. Tout le reste (jours fériés `PH`, vacances `SH`,
 * mois, semaines, lever du soleil, commentaires, « sur rendez-vous »…) : undefined,
 * et Igor ne dit rien plutôt que faux.
 */

/** Les plages de chaque jour (lundi = 0), en minutes ; la fin peut passer minuit (> 1440). */
export type Semaine = Array<Array<[number, number]>>;

const JOURS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const JOURS_FR = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const JOUR = "(?:Mo|Tu|We|Th|Fr|Sa|Su)";
const REGLE = new RegExp(`^(?:(${JOUR}(?:\\s*-\\s*${JOUR})?(?:\\s*,\\s*${JOUR}(?:\\s*-\\s*${JOUR})?)*)\\s+)?(\\S.*)$`);
const PLAGE = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/;
/** Ferme dans moins de tant de minutes : « ferme bientôt ». */
export const FERME_BIENTOT_MIN = 45;

export function lireHoraires(texte: unknown): Semaine | undefined {
  if (typeof texte !== "string") return undefined;
  const s = texte.trim();
  if (!s || s.length > 300) return undefined;
  if (s === "24/7") return JOURS.map(() => [[0, 1440]] as Array<[number, number]>);
  const semaine: Array<Array<[number, number]> | undefined> = JOURS.map(() => undefined);
  for (const brut of s.split(";")) {
    const regle = brut.trim();
    if (!regle) continue;
    const m = REGLE.exec(regle);
    if (!m) return undefined;
    const jours: number[] = [];
    if (!m[1]) jours.push(0, 1, 2, 3, 4, 5, 6);
    else {
      for (const part of m[1].split(",")) {
        const [a, b] = part.split("-").map((x) => JOURS.indexOf(x.trim()));
        if (a < 0 || (b !== undefined && b < 0)) return undefined;
        for (let i = a, n = 0; n < 7; i = (i + 1) % 7, n++) {
          jours.push(i);
          if (i === (b ?? a)) break;
        }
      }
    }
    const reste = m[2].trim();
    let plages: Array<[number, number]>;
    if (/^(off|closed)$/i.test(reste)) plages = [];
    else if (reste === "24/7") plages = [[0, 1440]];
    else {
      plages = [];
      for (const part of reste.split(",")) {
        const t = PLAGE.exec(part.trim());
        if (!t) return undefined;
        const de = Number(t[1]) * 60 + Number(t[2]);
        let a = Number(t[3]) * 60 + Number(t[4]);
        if (Number(t[2]) > 59 || Number(t[4]) > 59 || de >= 1440 || a > 1440) return undefined;
        if (a <= de) a += 1440;
        plages.push([de, a]);
      }
      plages.sort((x, y) => x[0] - y[0]);
    }
    for (const j of jours) semaine[j] = plages;
  }
  if (semaine.every((j) => j === undefined)) return undefined;
  return semaine.map((j) => j ?? []);
}

export interface EtatHoraires {
  ouvert: boolean;
  /** Ouvert : dans combien de minutes il ferme ; absent s'il ne ferme pas dans les deux jours (24 h/24). */
  fermeDans?: number;
  /** Fermé : dans combien de minutes il ouvre ; absent s'il n'ouvre pas dans la semaine. */
  ouvreDans?: number;
}

/** L'état à `minute` (0-1439) du jour `jour` (lundi = 0). */
export function etatHoraires(semaine: Semaine, jour: number, minute: number): EtatHoraires {
  // Tout sur une ligne du temps qui part d'hier 0 h : hier, aujourd'hui et les sept jours suivants.
  const plages: Array<[number, number]> = [];
  for (let d = -1; d <= 7; d++) for (const [de, a] of semaine[(((jour + d) % 7) + 7) % 7]) plages.push([de + d * 1440, a + d * 1440]);
  plages.sort((x, y) => x[0] - y[0]);
  const dedans = plages.find(([de, a]) => de <= minute && minute < a);
  if (dedans) {
    // Une plage qui en touche une autre (minuit, « 00:00-24:00 ») continue.
    let fin = dedans[1];
    for (const [de, a] of plages) if (de <= fin && a > fin) fin = a;
    return fin - minute > 2 * 1440 ? { ouvert: true } : { ouvert: true, fermeDans: fin - minute };
  }
  const suivante = plages.find(([de]) => de > minute);
  return suivante ? { ouvert: false, ouvreDans: suivante[0] - minute } : { ouvert: false };
}

/** « 19 h 30 », « 9 h ». */
export function heureFr(minute: number): string {
  const m = ((minute % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
}

/** Le jour (lundi = 0) et la minute du jour, dans ce fuseau ; undefined si le fuseau n'est pas connu. */
export function jourEtMinute(date: Date, timeZone: string): { jour: number; minute: number } | undefined {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    const jour = JOURS.indexOf(get("weekday").slice(0, 2));
    const minute = Number(get("hour")) * 60 + Number(get("minute"));
    return jour < 0 || !Number.isFinite(minute) ? undefined : { jour, minute };
  } catch {
    return undefined;
  }
}

/** Le fait en une ligne, ou rien quand les horaires ne sont pas compris. */
export function faitHoraires(texte: unknown, date: Date, timeZone: string): string | undefined {
  const semaine = lireHoraires(texte);
  const ou = semaine && jourEtMinute(date, timeZone);
  if (!semaine || !ou) return undefined;
  const e = etatHoraires(semaine, ou.jour, ou.minute);
  if (e.ouvert) {
    if (e.fermeDans === undefined) return "Ouvert en continu, jour et nuit.";
    const a = heureFr(ou.minute + e.fermeDans);
    return e.fermeDans < FERME_BIENTOT_MIN ? `Ferme bientôt : dans ${e.fermeDans} min (à ${a}).` : `Ouvert en ce moment, jusqu'à ${a}.`;
  }
  if (e.ouvreDans === undefined) return "Fermé en ce moment.";
  const quand = ou.minute + e.ouvreDans;
  const dansJours = Math.floor(quand / 1440);
  const jour = dansJours === 0 ? "" : dansJours === 1 ? "demain " : `${JOURS_FR[(ou.jour + dansJours) % 7]} `;
  return `Fermé en ce moment ; ouvre ${jour}à ${heureFr(quand)}.`;
}
