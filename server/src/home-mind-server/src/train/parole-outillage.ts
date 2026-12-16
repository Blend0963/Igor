/**
 * L'outillage commun du jeu de la voix (train/parole-dataset.ts et ses familles) : hasard reproductible, maison
 * inventée, dates, et la fabrique d'un exemple à la forme exacte du moteur.
 */
import type OpenAI from "openai";
import { CONSIGNE_PAROLE_ENTRAINEE, contexteParole, demandeAvecContexte } from "../llm/parole-entrainee.js";

export interface MessageEntrainement {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  tool_calls?: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
}
export interface ExempleParole {
  famille: string;
  messages: MessageEntrainement[];
}

// ---------------------------------------------------------------- hasard reproductible

export type Hasard = () => number;
export function hasard(graine: number): Hasard {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const un = <T,>(h: Hasard, l: readonly T[]): T => l[Math.floor(h() * l.length)];
export const entre = (h: Hasard, a: number, b: number): number => a + Math.floor(h() * (b - a + 1));
export const parfois = (h: Hasard, p: number): boolean => h() < p;
export const majuscule = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export function plusieurs<T>(h: Hasard, l: readonly T[], n: number): T[] {
  const copie = [...l];
  const sortie: T[] = [];
  while (sortie.length < n && copie.length) sortie.push(copie.splice(Math.floor(h() * copie.length), 1)[0]);
  return sortie;
}

// ---------------------------------------------------------------- la maison inventée

export interface Piece { nom: string; slug: string; le: string; du: string; dans: string }
export const PIECES: Piece[] = [
  { nom: "salon", slug: "salon", le: "le salon", du: "du salon", dans: "dans le salon" },
  { nom: "cuisine", slug: "cuisine", le: "la cuisine", du: "de la cuisine", dans: "dans la cuisine" },
  { nom: "chambre", slug: "chambre", le: "la chambre", du: "de la chambre", dans: "dans la chambre" },
  { nom: "chambre d'amis", slug: "chambre_amis", le: "la chambre d'amis", du: "de la chambre d'amis", dans: "dans la chambre d'amis" },
  { nom: "chambre des enfants", slug: "chambre_enfants", le: "la chambre des enfants", du: "de la chambre des enfants", dans: "dans la chambre des enfants" },
  { nom: "bureau", slug: "bureau", le: "le bureau", du: "du bureau", dans: "dans le bureau" },
  { nom: "salle de bain", slug: "salle_de_bain", le: "la salle de bain", du: "de la salle de bain", dans: "dans la salle de bain" },
  { nom: "entrée", slug: "entree", le: "l'entrée", du: "de l'entrée", dans: "dans l'entrée" },
  { nom: "couloir", slug: "couloir", le: "le couloir", du: "du couloir", dans: "dans le couloir" },
  { nom: "salle à manger", slug: "salle_a_manger", le: "la salle à manger", du: "de la salle à manger", dans: "dans la salle à manger" },
  { nom: "garage", slug: "garage", le: "le garage", du: "du garage", dans: "dans le garage" },
  { nom: "jardin", slug: "jardin", le: "le jardin", du: "du jardin", dans: "dans le jardin" },
  { nom: "terrasse", slug: "terrasse", le: "la terrasse", du: "de la terrasse", dans: "sur la terrasse" },
  { nom: "cellier", slug: "cellier", le: "le cellier", du: "du cellier", dans: "dans le cellier" },
  { nom: "mezzanine", slug: "mezzanine", le: "la mezzanine", du: "de la mezzanine", dans: "dans la mezzanine" },
];
export const SORTES_LUMIERE = [
  { id: "plafonnier", nom: "Plafonnier", le: "le plafonnier", f: false, pl: false }, { id: "lampe", nom: "Lampe", le: "la lampe", f: true, pl: false },
  { id: "lampadaire", nom: "Lampadaire", le: "le lampadaire", f: false, pl: false }, { id: "ruban", nom: "Ruban LED", le: "le ruban LED", f: false, pl: false },
  { id: "spots", nom: "Spots", le: "les spots", f: false, pl: true }, { id: "suspension", nom: "Suspension", le: "la suspension", f: true, pl: false },
  { id: "applique", nom: "Applique", le: "l'applique", f: true, pl: false },
];

export interface Etat { entity_id: string; state: string; name: string; attributes?: Record<string, unknown> }
/** Une lumière, avec de quoi en parler : « le plafonnier du salon », « est allumé ». */
export interface Lumiere extends Etat { dit: string; accord: string }
export function lumieres(h: Hasard, p: Piece, n: number, etat: "on" | "off" | "mixte"): Lumiere[] {
  return plusieurs(h, SORTES_LUMIERE, n).map((s) => {
    const allumee = etat === "mixte" ? parfois(h, 0.5) : etat === "on";
    return {
      entity_id: `light.${p.slug}_${s.id}`,
      state: allumee ? "on" : "off",
      name: `${s.nom} ${p.du}`,
      dit: `${s.le} ${p.du}`,
      accord: s.pl ? "sont allumés" : s.f ? "est allumée" : "est allumé",
      attributes: allumee ? { brightness: entre(h, 60, 255), color_mode: un(h, ["color_temp", "rgbw", "brightness"]) } : { supported_color_modes: [un(h, ["color_temp", "rgbw", "brightness"])] },
    };
  });
}
export const json = (v: unknown): string => JSON.stringify(v, (k, x) => (k === "dit" || k === "accord" ? undefined : x));

// ---------------------------------------------------------------- dates du moment

export const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
export const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export interface Moment { d: Date; heure: number; minute: number }
export function moment(h: Hasard): Moment {
  const d = new Date(Date.UTC(entre(h, 2026, 2027), entre(h, 0, 11), entre(h, 1, 28), entre(h, 6, 23), entre(h, 0, 59)));
  return { d, heure: d.getUTCHours(), minute: d.getUTCMinutes() };
}
export const pad = (n: number): string => String(n).padStart(2, "0");
export const jourIso = (d: Date): string => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const plusJours = (d: Date, n: number): Date => new Date(d.getTime() + n * 86_400_000);
export const heureDite = (h: number, m: number): string => (m === 0 ? `${h} h` : `${h} h ${pad(m)}`);
export const jourDit = (d: Date): string => `${JOURS[d.getUTCDay()]} ${d.getUTCDate() === 1 ? "1er" : d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`;
/** Le prochain jour de la semaine `j` (0 = dimanche) strictement après `d`. */
export function prochain(d: Date, j: number): Date {
  const n = ((j - d.getUTCDay() + 7) % 7) || 7;
  return plusJours(d, n);
}

// ---------------------------------------------------------------- fabrique d'un exemple

export const SOUVENIRS = [
  "La personne préfère une lumière chaude le soir.", "Le chat de la maison s'appelle Moka.", "La personne fait du vélo le dimanche matin.",
  "La personne se lève vers 7 h en semaine.", "La personne n'aime pas les réponses longues.", "La personne travaille à domicile le mercredi.",
  "La personne aime le jazz.", "La personne est végétarienne.", "La voiture est une citadine électrique.", "La personne a un potager.",
];

/** Comme on parle vraiment : « Igor, … », « Dis-moi, … », parfois sans majuscule ni ponctuation (la transcription). */
export function tournure(h: Hasard, demande: string): string {
  const debut = un(h, ["", "", "", "", "Igor, ", "Dis Igor, ", "Igor ", "Euh, ", "Dis-moi, ", "Est-ce que tu peux… ", "Hé Igor, "]);
  let d = debut && !debut.endsWith("… ") ? demande.charAt(0).toLowerCase() + demande.slice(1) : demande;
  if (debut.endsWith("… ")) d = demande;
  if (parfois(h, 0.25)) d = d.replace(/[ ?!.]+$/, "");
  if (parfois(h, 0.15)) d = d.toLowerCase();
  return `${debut}${d}`;
}

export interface Etape { appels: Array<{ nom: string; args: Record<string, unknown>; resultat: unknown }> }
export class Fabrique {
  private n = 0;
  constructor(private readonly h: Hasard) {}
  private id(): string {
    this.n++;
    let s = "";
    for (let i = 0; i < 9; i++) s += un(this.h, [..."abcdefghijklmnopqrstuvwxyz0123456789"]);
    return `call_${s}`;
  }
  /** Un tour complet : historique éventuel, demande, appels d'outils, réponse dite. */
  tour(famille: string, m: Moment, demande: string, etapes: Etape[], reponse: string, historique: Array<[string, string]> = []): ExempleParole {
    const h = this.h;
    const souvenirs = parfois(h, 0.35) ? plusieurs(h, SOUVENIRS, entre(h, 1, 3)) : [];
    const messages: MessageEntrainement[] = [{ role: "system", content: CONSIGNE_PAROLE_ENTRAINEE }];
    for (const [q, r] of historique) messages.push({ role: "user", content: q }, { role: "assistant", content: r });
    // Le contexte du moment ouvre la demande (0.96.0, demandeAvecContexte) : un seul message système, en premier.
    messages.push({ role: "user", content: demandeAvecContexte(contexteParole({ maintenant: m.d, fuseau: "UTC", souvenirs }), tournure(h, demande)) });
    for (const e of etapes) {
      const appels = e.appels.map((a) => ({ ...a, id: this.id() }));
      messages.push({ role: "assistant", content: "", tool_calls: appels.map((a) => ({ id: a.id, type: "function" as const, function: { name: a.nom, arguments: json(a.args) } })) });
      for (const a of appels) messages.push({ role: "tool", tool_call_id: a.id, content: typeof a.resultat === "string" ? a.resultat : json(a.resultat) });
    }
    messages.push({ role: "assistant", content: reponse });
    return { famille, messages };
  }
}

export type Famille = (h: Hasard, f: Fabrique, m: Moment) => ExempleParole;
/**
 * La fin d'un ordre bien fait (décision de l'utilisateur du 16 décembre 2026) : rien n'est dit, l'encart de
 * l'action suffit (llm/parole-entrainee.ts, finMuette). Seulement pour les outils qui posent un encart.
 */
export const MUET = "";
