/**
 * Le mot d'Igor sur la montre (croquis 145 B et C, 19 décembre 2026) : deux phrases au plus, sur le matin (la nuit
 * et la journée qui commence), une séance, ou la semaine. **Tout part des mesures de la montre** : le contexte ne
 * contient que ce qu'elle a mesuré (Body Battery, VFC, pouls au repos, sommeil, Training Effect, récupération…),
 * jamais un chiffre recalculé par Igor pour remplacer le sien, ni une position, un lieu, un nom donné à une séance
 * ou un prénom.
 *
 * Un seul appel au modèle (`OneShot`, sans outil, sans mémoire) par sujet et par jour, ou par séance ; le mot est
 * gardé dans le carnet de la personne (table `mots`, effacée avec lui). Sans modèle, ou sans aucune mesure :
 * `texte: null`, l'écran ne montre pas la carte. Le journal ne dit jamais le mot.
 */
import type { OneShot } from "../llm/one-shot.js";
import { VOUVOIEMENT } from "../llm/vouvoiement.js";
import type { CarnetMontre, JourLu, SeanceLue } from "./montre-carnet.js";
import { dateLocale, decalerDate, type ResumeJour, type ResumeNuit } from "./montre-calculs.js";
import type { JourMontreLu } from "./montre-carnet.js";

export const SUJETS_MOT = ["matin", "seance", "semaine"] as const;
export type SujetMot = (typeof SUJETS_MOT)[number];
export const MOT_MAX = 300;

/** Ce que le contexte du matin lit d'un jour (un `JourLu` convient). */
export type ResumeMatin = ResumeJour & Pick<JourMontreLu, "forme" | "vfc">;

export const CONSIGNE_MOT = [
  "Tu es Igor, l'assistant de la maison. Tu écris un mot court sur les mesures de la montre de la personne.",
  "Les DONNEES viennent de sa montre : ne cite que ces nombres-là, n'en invente aucun, n'en recalcule aucun.",
  "Au plus deux phrases, en français, simples et bienveillantes ; un conseil concret si les mesures le justifient.",
  "Jamais de diagnostic médical ni de mot de maladie ; en cas de doute, ne rien affirmer.",
  "Pas de salutation, pas de liste, pas de guillemets, pas d'emoji.",
  VOUVOIEMENT,
].join("\n");

const STATUT_VFC: Record<string, string> = { equilibre: "équilibrée", desequilibre: "déséquilibrée", bas: "basse", faible: "faible", aucun: "sans statut" };
const NOM_SPORT: Record<string, string> = { course: "course", trail: "trail", marche: "marche", randonnee: "randonnée", velo: "vélo", vtt: "VTT", natation: "natation", salle: "salle", autre: "activité" };

const duree = (min: number) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
const km = (m: number) => `${(m / 1000).toFixed(1).replace(".", ",")} km`;
const allure = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")} /km`;

function lignesNuit(n: ResumeNuit | null): string[] {
  if (!n) return [];
  return [`Sommeil : ${duree(n.dureeMin)}${n.score !== null ? `, score ${n.score}` : ""}, profond ${n.profondMin} min, paradoxal ${n.paradoxalMin} min, éveil ${n.eveilMin} min`];
}

export function contexteMatin(j: ResumeMatin | null, nuit: ResumeNuit | null): string {
  const l: string[] = [...lignesNuit(nuit)];
  if (j) {
    if (j.energieFin !== null) l.push(`Body Battery : ${j.energieFin} maintenant${j.energieMax !== null ? `, ${j.energieMax} au plus haut` : ""}`);
    if (j.vfc?.moyenneNuitMs) l.push(`VFC de la nuit : ${j.vfc.moyenneNuitMs} ms${j.vfc.statut ? `, ${STATUT_VFC[j.vfc.statut] ?? j.vfc.statut}` : ""}`);
    if (j.repos !== null) l.push(`Pouls au repos : ${j.repos} bpm`);
    if (j.stressMoy !== null) l.push(`Stress moyen : ${j.stressMoy}`);
    if (j.forme?.recuperationH) l.push(`Récupération conseillée par la montre : ${j.forme.recuperationH} h`);
    if (j.spo2Moy !== null) l.push(`Oxygène moyen : ${j.spo2Moy} %`);
  }
  return l.join("\n");
}

function lignesSeance(s: SeanceLue): string[] {
  const l = [`${NOM_SPORT[s.sport] ?? "activité"}, ${Math.round(s.dureeS / 60)} min${s.distanceM ? `, ${km(s.distanceM)}` : ""}${s.dPlus ? `, D+ ${Math.round(s.dPlus)} m` : ""}`];
  if (s.allureMoyS && (s.sport === "course" || s.sport === "trail")) l.push(`Allure moyenne : ${allure(s.allureMoyS)}`);
  if (s.poulsMoy !== null) l.push(`Pouls moyen : ${s.poulsMoy} bpm${s.poulsMax !== null ? `, max ${s.poulsMax}` : ""}`);
  if (s.teAerobie != null) l.push(`Training Effect aérobie : ${s.teAerobie}`);
  if (s.teAnaerobie != null) l.push(`Training Effect anaérobie : ${s.teAnaerobie}`);
  if (s.recuperationH != null) l.push(`Récupération conseillée par la montre : ${s.recuperationH} h`);
  if (s.vo2max != null) l.push(`VO2max estimée par la montre : ${s.vo2max}`);
  return l;
}

export function contexteSeance(s: SeanceLue, semaine: SeanceLue[]): string {
  const l = ["La séance :", ...lignesSeance(s)];
  if (semaine.length) {
    const dist = semaine.reduce((a, x) => a + (x.distanceM ?? 0), 0);
    l.push(`Sur 7 jours : ${semaine.length} séance${semaine.length > 1 ? "s" : ""}${dist ? `, ${km(dist)}` : ""}`);
  }
  return l.join("\n");
}

export function contexteSemaine(jours: ResumeMatin[], nuits: ResumeNuit[], seances: SeanceLue[]): string {
  const l: string[] = [];
  const dist = seances.reduce((a, x) => a + (x.distanceM ?? 0), 0);
  if (seances.length) l.push(`${seances.length} séance${seances.length > 1 ? "s" : ""}${dist ? `, ${km(dist)}` : ""}, ${Math.round(seances.reduce((a, x) => a + x.dureeS, 0) / 60)} min en tout`);
  if (nuits.length) l.push(`Sommeil moyen : ${duree(Math.round(nuits.reduce((a, n) => a + n.dureeMin, 0) / nuits.length))} sur ${nuits.length} nuit${nuits.length > 1 ? "s" : ""}`);
  const pas = jours.map((j) => j.pas).filter((x): x is number => x !== null);
  if (pas.length) l.push(`Pas par jour : ${Math.round(pas.reduce((a, b) => a + b, 0) / pas.length)} en moyenne`);
  const repos = jours.map((j) => j.repos).filter((x): x is number => x !== null);
  if (repos.length) l.push(`Pouls au repos : de ${Math.min(...repos)} à ${Math.max(...repos)} bpm`);
  const bb = jours.map((j) => j.energieMax).filter((x): x is number => x !== null);
  if (bb.length) l.push(`Body Battery au plus haut : ${Math.round(bb.reduce((a, b) => a + b, 0) / bb.length)} en moyenne`);
  return l.join("\n");
}

/** La réponse du modèle, gardée lisible : contrôles et guillemets retirés, 300 caractères au plus. */
export function nettoyerMot(t: string): string {
  // eslint-disable-next-line no-control-regex
  let s = t.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/^[«"“\s]+|[»"”\s]+$/g, "").trim();
  if (s.length > MOT_MAX) s = `${s.slice(0, MOT_MAX - 1).replace(/\s+\S*$/, "")}…`;
  return s;
}

export interface MotRendu { texte: string | null; sources: string[]; date: string }

export class MotsIgor {
  constructor(private readonly o: { oneShot?: OneShot; now?: () => number; fuseau?: () => string; log?: (l: string) => void }) {}

  private table(c: CarnetMontre): void {
    c.base.exec("CREATE TABLE IF NOT EXISTS mots (cle TEXT PRIMARY KEY, texte TEXT NOT NULL, cree INTEGER NOT NULL)");
  }

  /** undefined : séance inconnue. */
  async mot(c: CarnetMontre, sujet: SujetMot, id?: string): Promise<MotRendu | undefined> {
    const now = (this.o.now ?? Date.now)();
    const tz = this.o.fuseau?.() ?? "UTC";
    const date = dateLocale(now, tz);
    let contexte = "";
    let cle = `${sujet}:${date}`;
    if (sujet === "matin") {
      const { jours, nuits } = c.lireResume(decalerDate(date, -1), date);
      const jour = (jours.find((j) => j.date === date) ?? jours.at(-1) ?? null) as JourLu | null;
      contexte = contexteMatin(jour, nuits.at(-1) ?? null);
    } else if (sujet === "seance") {
      const s = id ? c.lireSeance(id) : c.lireSeances(now + 1, 1)[0];
      if (!s) return id ? undefined : { texte: null, sources: [], date };
      cle = `seance:${s.id}`;
      const semaine = c.lireSeances(s.debut + 1, 50).filter((x) => x.debut > s.debut - 7 * 86_400_000);
      contexte = contexteSeance(s, semaine);
    } else {
      const de = decalerDate(date, -6);
      const { jours, nuits } = c.lireResume(de, date);
      const seances = c.lireSeances(now + 1, 50).filter((x) => x.debut > now - 7 * 86_400_000);
      contexte = contexteSemaine(jours, nuits, seances);
    }
    const sources = contexte ? ["montre"] : [];
    this.table(c);
    const garde = c.base.prepare("SELECT texte FROM mots WHERE cle = ?").get(cle) as { texte: string } | undefined;
    if (garde) return { texte: garde.texte, sources, date };
    if (!contexte || !this.o.oneShot) return { texte: null, sources, date };
    const donnees = contexte.replace(/<<<|>>>/g, "");
    const r = await this.o.oneShot(CONSIGNE_MOT, `<<<DONNEES\n${donnees}\nDONNEES>>>`, 200).catch(() => undefined);
    const texte = r ? nettoyerMot(r) : "";
    if (!texte) return { texte: null, sources, date };
    c.base.prepare("INSERT OR REPLACE INTO mots (cle, texte, cree) VALUES (?, ?, ?)").run(cle, texte, now);
    c.base.prepare("DELETE FROM mots WHERE cree < ?").run(now - 400 * 86_400_000);
    this.o.log?.(`[montre] mot d'Igor (${sujet}) écrit`);
    return { texte, sources, date };
  }
}
