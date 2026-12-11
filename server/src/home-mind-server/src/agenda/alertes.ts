/**
 * Les alertes de l'agenda envoyées par Igor (chantier « agenda et notes » du 11 décembre 2026, § 4) :
 * à l'heure de l'alerte d'une occurrence (`alerteMin`, lu dans le VALARM), Igor prévient la personne
 * par le chemin des rappels (site/rappels.ts `livrerAlerteAgenda` : ses téléphones, son autoradio).
 *
 *  - Chaque occurrence d'une série compte ; une seule fois par occurrence (table `alertes_envoyees`
 *    d'`agenda.db`, clé « identifiant d'occurrence @ instant de l'alerte ») ;
 *  - rattrapage de RATTRAPAGE_MS au plus, et jamais pour une occurrence commencée avant le démarrage
 *    du cœur : pas de rafale après une panne ;
 *  - réglage par personne « Alertes de l'agenda par Igor » (`Agenda.alertesActives`, allumé par défaut) ;
 *  - le texte (titre, lieu) est une donnée venue peut-être de Nextcloud : jamais interprété, nettoyé
 *    (contrôles, invisibles) et coupé (titre 80, texte 240) ;
 *  - au plus ALERTES_PAR_TOUR alertes par personne et par tour (un calendrier importé en masse ne
 *    fait pas de rafale) ; au-delà, une seule notification « Et N autres rendez-vous », sans titres,
 *    et les occurrences résumées sont marquées envoyées ;
 *  - le journal dit « alerte d'agenda envoyée », jamais un titre ni un lieu.
 */
import type { Agenda, Occurrence } from "./agenda.js";
import { cleanText, ouvreValide } from "../site/device-messages.js";

export const RATTRAPAGE_MS = 10 * 60_000;
export const TOUR_MS = 30_000;
/** L'alerte la plus lointaine qu'un événement peut avoir (agenda-routes : 40 320 min, 28 jours). */
export const ALERTE_MAX_MS = 40_320 * 60_000;
export const ALERTE_TITRE_MAX = 80;
export const ALERTE_TEXTE_MAX = 240;
/** Les alertes envoyées une à une, par personne et par tour ; les suivantes sont résumées. */
export const ALERTES_PAR_TOUR = 5;

export interface AlerteAgenda {
  /** Le titre de la notification (« Rendez-vous dans 15 min »). */
  titre: string;
  /** Le titre de l'événement, et son lieu s'il y en a un. */
  texte: string;
  /** `agenda/<id d'occurrence>` (contrat `ouvre`). */
  ouvre?: string;
}

export interface AlertesDeps {
  agenda: Agenda;
  /** Livre l'alerte à la personne ; vrai si elle est partie (une erreur : réessayée au tour suivant). */
  livrer: (personne: string, alerte: AlerteAgenda) => Promise<boolean> | boolean;
  now?: () => number;
  log: (line: string) => void;
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

/** Le jour (AAAA-MM-JJ), le jour de semaine, l'heure et la minute d'un instant, à la maison. */
function aLaMaison(ms: number, tz: string): { jour: string; js: number; j: number; m: number; hhmm: string } {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(ms)) p[x.type] = x.value;
  const jour = `${p.year}-${p.month}-${p.day}`;
  return { jour, js: new Date(`${jour}T00:00:00Z`).getUTCDay(), j: Number(p.day), m: Number(p.month) - 1, hhmm: `${String(Number(p.hour) % 24).padStart(2, "0")}:${p.minute}` };
}

const ecartJours = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Le titre de la notification : quand commence l'occurrence, vu de `maintenant`. */
export function titreAlerte(o: Pick<Occurrence, "debut" | "journee"> & Partial<Occurrence>, maintenant: number, tz: string): string {
  const ici = aLaMaison(maintenant, tz);
  const la = aLaMaison(o.debut, tz);
  const jours = ecartJours(ici.jour, la.jour);
  const date = `${JOURS[la.js]} ${la.j} ${MOIS[la.m]}`;
  if (o.journee) {
    if (jours <= 0) return "Aujourd'hui : toute la journée";
    if (jours === 1) return "Demain : toute la journée";
    return `Le ${date} : toute la journée`;
  }
  const min = Math.round((o.debut - maintenant) / 60_000);
  if (min <= 0) return "Rendez-vous maintenant";
  if (min < 60) return `Rendez-vous dans ${min} min`;
  if (jours === 0) {
    const h = Math.floor(min / 60);
    const r = min % 60;
    return `Rendez-vous dans ${h} h${r ? ` ${String(r).padStart(2, "0")}` : ""}`;
  }
  if (jours === 1) return `Rendez-vous demain à ${la.hhmm}`;
  return `Rendez-vous ${date} à ${la.hhmm}`;
}

/** L'alerte d'une occurrence, nettoyée et coupée. */
export function alerteDe(o: Occurrence, maintenant: number, tz: string): AlerteAgenda {
  const titre = cleanText(o.titre ?? "", ALERTE_TITRE_MAX, false) || "Événement";
  const lieu = o.lieu ? cleanText(o.lieu, ALERTE_TEXTE_MAX, false) : "";
  const texte = cleanText(lieu ? `${titre} · ${lieu}` : titre, ALERTE_TEXTE_MAX, false);
  const ouvre = ouvreValide(`agenda/${o.id}`);
  return { titre: titreAlerte(o, maintenant, tz), texte, ...(ouvre ? { ouvre } : {}) };
}

export class AlertesAgenda {
  /** Le démarrage du cœur : une occurrence commencée avant n'est jamais annoncée. */
  demarreA: number;
  private readonly now: () => number;
  private timer?: ReturnType<typeof setInterval>;
  private enCours = false;

  constructor(private readonly deps: AlertesDeps) {
    this.now = deps.now ?? Date.now;
    this.demarreA = this.now();
  }

  demarrer(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tourner().catch(() => undefined), TOUR_MS);
    this.timer.unref?.();
  }

  arreter(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** Un tour : envoie les alertes dues ; rend leur nombre. */
  async tourner(): Promise<number> {
    if (this.enCours) return 0;
    this.enCours = true;
    let n = 0;
    try {
      const { agenda } = this.deps;
      const t = this.now();
      agenda.oublierAlertes(t - 2 * 86_400_000);
      const tz = agenda.fuseau();
      for (const personne of agenda.personnes()) {
        if (!agenda.alertesActives(personne)) continue;
        // Tous les calendriers : cacher un calendrier dans la vue ne fait pas perdre ses alertes.
        const dues: Array<{ o: Occurrence; cle: string; alerteA: number }> = [];
        for (const o of agenda.occurrences(personne, t - RATTRAPAGE_MS, t + ALERTE_MAX_MS + 1, { tous: true })) {
          if (o.alerteMin === undefined || o.debut < t - RATTRAPAGE_MS || o.debut < this.demarreA) continue;
          const alerteA = o.debut - o.alerteMin * 60_000;
          if (alerteA > t || alerteA <= t - RATTRAPAGE_MS) continue;
          const cle = `${o.id}@${alerteA}`;
          if (agenda.alerteEnvoyee(cle)) continue;
          dues.push({ o, cle, alerteA });
        }
        for (const { o, cle, alerteA } of dues.slice(0, ALERTES_PAR_TOUR)) {
          try {
            if (await this.deps.livrer(personne, alerteDe(o, t, tz))) {
              agenda.noterAlerte(cle, alerteA);
              n += 1;
              this.deps.log(`[agenda] alerte d'agenda envoyée (${personne})`);
            }
          } catch {
            this.deps.log("[agenda] une alerte d'agenda n'a pas pu partir : nouvel essai au prochain tour");
          }
        }
        const reste = dues.slice(ALERTES_PAR_TOUR);
        if (reste.length) {
          try {
            const texte = reste.length === 1 ? "Et 1 autre rendez-vous" : `Et ${reste.length} autres rendez-vous`;
            if (await this.deps.livrer(personne, { titre: "Agenda", texte })) {
              for (const r of reste) agenda.noterAlerte(r.cle, r.alerteA);
              n += 1;
              this.deps.log(`[agenda] ${reste.length} alertes d'agenda résumées en une (${personne})`);
            }
          } catch {
            this.deps.log("[agenda] le résumé des alertes d'agenda n'a pas pu partir : nouvel essai au prochain tour");
          }
        }
      }
    } finally {
      this.enCours = false;
    }
    return n;
  }
}
