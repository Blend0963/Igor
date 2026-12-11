/**
 * La santé et le sport, pour Igor (lot G d'Igor Connect) : deux outils qui LISENT le carnet de la
 * montre d'une personne (site/montre-carnet.ts), jamais n'y écrivent.
 *
 *   lire_sante({de?, a?, quoi?})       les jours (pas, repos, cœur, stress, énergie, et depuis la 0.79.0 les cumuls :
 *                                      distance, montée, minutes d'intensité, température), la forme (énergie, stress,
 *                                      VO2max, charge, récupération, VFC de la nuit), les nuits, ou `quoi:"montre"` :
 *                                      l'état de la montre (batterie, en charge, dernière synchronisation, micrologiciel)
 *                                      et, par jour, la recharge solaire et la batterie
 *   lire_activites({de?, a?, sport?})  les séances lancées à la main (résumés, avec leur type : nom français du
 *                                      catalogue site/activites.ts et nom du profil de la montre), les records, et
 *                                      à part (`detectees`, 10 au plus) les activités que la montre a détectées seule ;
 *                                      chaque séance porte aussi (0.79.0) Training Effect, VO2max, récupération,
 *                                      puissance, longueurs et étapes d'un multisport (sport, minutes, km)
 *
 * Offerts SEULEMENT quand le tour porte `ChatRequest.santePour` égal à la personne du tour :
 *  - le tour d'un téléphone `phone: "tout"` de son propriétaire (askFromDevice, index.ts) ;
 *  - un fil du site de la personne connectée (site/fils.ts, `Personne.sante`).
 * Jamais pour Assist, EAR, le mur, la tablette, l'autoradio, une tâche planifiée : refusés deux fois,
 * absents de la liste envoyée au modèle et refusés par le gestionnaire (llm/tool-policy.ts).
 *
 * Un tour qui en appelle un n'extrait aucun souvenir (les deux moteurs) : une mesure de santé ne va
 * jamais dans la mémoire longue. Le résultat fait 2 000 caractères au plus, jamais un flux de points ;
 * le journal ne dit que le nom de l'outil et la taille du résultat.
 */
import type { ToolDefinition } from "./tool-definitions.js";
import { toolRefusal, type TurnPolicy } from "./tool-policy.js";
import type { Carnets } from "../site/montre-carnet.js";
import { DATE, SPORTS } from "../site/montre-contrat.js";
import { dateLocale, decalerDate, ecartJours, records } from "../site/montre-calculs.js";
import { sportDe, typeActivite } from "../site/activites.js";

/** Les activités détectées par la montre rendues au plus (les plus récentes). */
export const DETECTEES_MAX = 10;

export const LIRE_SANTE = "lire_sante";
export const LIRE_ACTIVITES = "lire_activites";
export const SANTE_OUTILS: ReadonlySet<string> = new Set([LIRE_SANTE, LIRE_ACTIVITES]);
export const isSanteOutil = (name: string): boolean => SANTE_OUTILS.has(name);

/** Le plus long résultat rendu au modèle. */
export const SANTE_RESULTAT_MAX = 2000;
/** La plus longue période lue d'un coup. */
export const SANTE_JOURS_MAX = 31;
const QUOI = ["jour", "sommeil", "coeur", "forme", "montre"] as const;

const periode = {
  de: { type: "string", description: "First day, YYYY-MM-DD (local). Default: 6 days before `a`." },
  a: { type: "string", description: "Last day, YYYY-MM-DD (local). Default: today." },
};

export const LIRE_SANTE_TOOL: ToolDefinition = {
  name: LIRE_SANTE,
  description:
    "Read the asking person's own health log from their watch (at most 31 days): daily steps, distance, climb, intensity minutes, " +
    "watch temperature (quoi \"jour\"), heart rate, SpO2, breathing (quoi \"coeur\"), body energy, stress, VO2max, training load, " +
    "recovery time and overnight HRV (quoi \"forme\"), nights of sleep with their phases and score (quoi \"sommeil\"), or the watch " +
    "itself: battery, charging, last sync, firmware, solar charging per day (quoi \"montre\"). " +
    "Use it only when the person asks about their own health, sleep, steps or form. Never store these values as memories.",
  parameters: {
    type: "object",
    properties: { ...periode, quoi: { type: "string", enum: [...QUOI], description: "What to read. Default \"jour\"." } },
    required: [],
  },
};

export const LIRE_ACTIVITES_TOOL: ToolDefinition = {
  name: LIRE_ACTIVITES,
  description:
    "Read the asking person's own workouts recorded by their watch (at most 31 days): activity type (French name, and the watch " +
    "profile's name), date, duration, distance, climb, heart rate, pace, Training Effect (0-5), VO2max, recovery hours, power, pool " +
    "lengths, multisport legs, best times, weather, and their personal records. " +
    "Workouts (`seances`) were started by hand on the watch; `detectees` are only activities the watch noticed by itself " +
    "(walks, runs, no workout started): never present those as workouts. Use it only when the person asks about their own sport.",
  parameters: {
    type: "object",
    properties: { ...periode, sport: { type: "string", enum: [...SPORTS], description: "Only this sport." } },
    required: [],
  },
};

/** Les outils, pour ce tour, ou rien. */
export function outilsSante(turn: TurnPolicy): ToolDefinition[] {
  return [LIRE_SANTE_TOOL, LIRE_ACTIVITES_TOOL].filter((t) => !toolRefusal(t.name, turn));
}

export interface SanteAcces {
  carnets: Carnets;
  fuseau?: () => string;
  now?: () => number;
}
let acces: SanteAcces | undefined;

/** Branché par index.ts avec les carnets du site ; sans lui, les outils disent que la montre n'est pas réglée. */
export function setSanteAccess(a: SanteAcces | undefined): void {
  acces = a;
}

type Resultat = { success: true; [k: string]: unknown } | { error: string };

/** La période demandée, ou un message d'erreur pour le modèle. */
function periodeDe(input: Record<string, unknown>, aujourdhui: string): { de: string; a: string } | string {
  const a = typeof input.a === "string" && input.a ? input.a : aujourdhui;
  const de = typeof input.de === "string" && input.de ? input.de : decalerDate(a, -6);
  if (!DATE.test(de) || !DATE.test(a)) return "Dates must be YYYY-MM-DD.";
  const n = ecartJours(de, a);
  if (n < 0) return "`de` must not be after `a`.";
  if (n >= SANTE_JOURS_MAX) return `At most ${SANTE_JOURS_MAX} days at a time: ask for a shorter period.`;
  return { de, a };
}

const arrondi = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
const sans = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));

/** Garde les dernières lignes qui tiennent dans la borne (les plus récentes comptent le plus). */
function borne(entete: Record<string, unknown>, cle: string, lignes: unknown[]): Resultat {
  let garde = lignes.slice();
  let coupe = 0;
  for (;;) {
    const r = { success: true as const, ...entete, [cle]: garde, ...(coupe ? { omis: coupe, note: "older entries left out: ask for a shorter period" } : {}) };
    if (JSON.stringify(r).length <= SANTE_RESULTAT_MAX || garde.length === 0) return r;
    garde = garde.slice(1);
    coupe++;
  }
}

/** Le gestionnaire : `personne` est `ToolContext.santePour`, déjà vérifié par la politique du tour. */
export function lireSanteOuActivites(name: string, input: Record<string, unknown>, personne: string | undefined): Resultat {
  if (!personne) return { error: "The watch's health log is only read for the person asking, in their own conversation." };
  if (!acces) return { error: "The watch is not set up on Igor's site." };
  const tz = acces.fuseau?.() ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const p = periodeDe(input, dateLocale((acces.now ?? Date.now)(), tz));
  if (typeof p === "string") return { error: p };
  let carnet;
  try {
    carnet = acces.carnets.pour(personne);
  } catch {
    return { error: "The watch's health log cannot be read." };
  }

  if (name === LIRE_SANTE) {
    const quoi = typeof input.quoi === "string" && (QUOI as readonly string[]).includes(input.quoi) ? input.quoi : "jour";
    const { jours, nuits } = carnet.lireResume(p.de, p.a);
    if (quoi === "sommeil") {
      const lignes = nuits.map((n) => sans({
        nuit: dateLocale(n.fin, tz), coucher: heure(n.debut, tz), lever: heure(n.fin, tz), dureeMin: n.dureeMin, score: n.score,
        profondMin: n.profondMin, legerMin: n.legerMin, paradoxalMin: n.paradoxalMin, eveilMin: n.eveilMin,
      }));
      return borne({ ...p, quoi }, "nuits", lignes);
    }
    if (quoi === "montre") {
      // L'état de la montre (pas une mesure de santé, mais aussi personnel) et, par jour, solaire et batterie.
      const e = carnet.lireEtat();
      const montre = e ? sans({
        batterie: e.batterie, enCharge: e.enCharge, derniereSynchro: e.derniereSynchro != null ? `${dateLocale(e.derniereSynchro, tz)} ${heure(e.derniereSynchro, tz)}` : null,
        micrologiciel: e.micrologiciel, nom: e.nom,
      }) : null;
      const lignes = jours.filter((j) => j.solaireMoy != null || j.batterieFin != null).map((j) => sans({
        date: j.date, solaireMoy: arrondi(j.solaireMoy), solaireGainMin: j.solaireGainS != null ? arrondi(j.solaireGainS / 60) : null,
        batterieMin: j.batterieMin, batterieFin: j.batterieFin,
      }));
      return borne({ ...p, quoi, montre }, "jours", lignes);
    }
    const lignes = jours.map((j) => {
      const base = { date: j.date };
      if (quoi === "coeur") return sans({ ...base, repos: j.repos, bpmMin: j.bpmMin, bpmMoy: arrondi(j.bpmMoy), bpmMax: j.bpmMax, spo2Moy: arrondi(j.spo2Moy), spo2Min: j.spo2Min, respirationMoy: arrondi(j.respirationMoy, 1), vfcNuitMs: j.vfc?.moyenneNuitMs });
      if (quoi === "forme") return sans({
        ...base, energieMin: j.energieMin, energieMax: j.energieMax, energieFin: j.energieFin, stressMoy: arrondi(j.stressMoy), repos: j.repos,
        vo2max: arrondi(j.forme?.vo2max, 1), vo2maxVelo: arrondi(j.forme?.vo2maxVelo, 1), ageForme: j.forme?.ageForme,
        chargeAigue: j.forme?.chargeAigue, chargeChronique: j.forme?.chargeChronique, recuperationH: j.forme?.recuperationH,
        vfcNuitMs: j.vfc?.moyenneNuitMs, vfcStatut: j.vfc?.statut,
      });
      const intensite = j.minutesModerees != null || j.minutesSoutenues != null ? (j.minutesModerees ?? 0) + (j.minutesSoutenues ?? 0) : null;
      return sans({
        ...base, pas: j.pas, calories: j.calories, repos: j.repos, stressMoy: arrondi(j.stressMoy), energieFin: j.energieFin,
        km: j.distanceM != null ? arrondi(j.distanceM / 1000, 2) : null, montee: arrondi(j.montee), descente: arrondi(j.descente),
        minutesIntensite: intensite, tempMin: arrondi(j.tempMin), tempMax: arrondi(j.tempMax),
      });
    });
    return borne({ ...p, quoi }, "jours", lignes);
  }

  // lire_activites
  const sport = typeof input.sport === "string" && (SPORTS as readonly string[]).includes(input.sport) ? input.sport : undefined;
  const debut = Date.parse(`${decalerDate(p.de, -1)}T00:00:00Z`);
  const fin = Date.parse(`${decalerDate(p.a, 2)}T00:00:00Z`);
  const lues = carnet.lireSeances(fin, 200).filter((s) => {
    const d = dateLocale(s.debut, tz);
    return s.debut >= debut && d >= p.de && d <= p.a && (!sport || s.sport === sport);
  }).reverse();
  const lignes = lues.map((s) => sans({
    date: dateLocale(s.debut, tz), heure: heure(s.debut, tz), type: typeActivite(s.activite).nom,
    profil: s.nomProfil && s.nomProfil.toLowerCase() !== typeActivite(s.activite).nom.toLowerCase() ? s.nomProfil : null,
    nom: s.nom, sport: s.sport, dureeMin: arrondi(s.dureeS / 60),
    km: s.distanceM != null ? arrondi(s.distanceM / 1000, 2) : null, dPlus: arrondi(s.dPlus), poulsMoy: s.poulsMoy, poulsMax: s.poulsMax,
    allureMinKm: s.allureMoyS ? `${Math.floor(s.allureMoyS / 60)}:${String(Math.round(s.allureMoyS % 60)).padStart(2, "0")}` : null,
    calories: s.calories, meteo: s.meteo ? sans({ temp: arrondi(s.meteo.temp), condition: s.meteo.condition }) : null,
    teAerobie: arrondi(s.teAerobie, 1), teAnaerobie: arrondi(s.teAnaerobie, 1), vo2max: arrondi(s.vo2max, 1), recuperationH: s.recuperationH,
    puissanceMoy: s.puissanceMoy, puissanceMax: s.puissanceMax, longueurs: s.longueurs,
    etapes: s.etapes?.length ? s.etapes.slice(0, 10).map((e) => sans({ sport: e.sport, dureeMin: arrondi(e.dureeS / 60), km: e.distanceM != null ? arrondi(e.distanceM / 1000, 2) : null })) : null,
  }));
  const rec = records(carnet.resumes()).filter((r) => !sport || r.sport === sport).map((r) => sans({
    sport: r.sport,
    plusLongKm: r.distanceM ? arrondi(r.distanceM.valeur / 1000, 2) : null,
    km1: r.temps["1000"]?.valeur ?? null, km5: r.temps["5000"]?.valeur ?? null, km10: r.temps["10000"]?.valeur ?? null,
  }));
  const detectees = carnet.lireDetections(p.de, p.a).detections
    .filter((d) => !sport || sportDe(d.type) === sport)
    .slice(-DETECTEES_MAX)
    .map((d) => ({ date: dateLocale(d.debut, tz), heure: heure(d.debut, tz), type: typeActivite(d.type).nom, dureeMin: Math.round(d.dureeS / 60) }));
  return borne({ ...p, ...(sport ? { sport } : {}), records: rec.slice(0, 4), tempsEnSecondes: "km1/km5/km10", ...(detectees.length ? { detectees } : {}) }, "seances", lignes);
}

function heure(ms: number, tz: string): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
  } catch {
    return "";
  }
}
