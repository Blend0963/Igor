/**
 * La parole locale (lot 2) : igor-parole sur la machine IA (Qwen3, serveur compatible OpenAI, outils natifs),
 * réglage `parole_url` (LOCAL_SPEECH_URL), même clé que le modèle local (LOCAL_LLM_KEY).
 *
 * Elle répond à ce qui est dit à voix haute quand le rôle « voix » est local (llm/ia-roles.ts) :
 * - la phrase du modèle local après un ordre et ses lignes >dire, >rep, >libre, >web, >demande (askOnline) ;
 * - le fil d'un appareil dit à la voix (llm/device-ask.ts : téléphone, raccourci Android, mur, autoradio) ;
 * - un fil écrit réglé sur le modèle « Igor local » (/fils/modeles).
 * Si elle ne répond pas dans PAROLE_DELAI_MS, le tour passe au modèle en ligne et la réponse le dit
 * (champ `repli`, jamais une phrase de plus).
 *
 * Aucune adresse en dur : l'adresse de la machine IA n'existe que dans les réglages de l'utilisateur.
 */

import OpenAI from "openai";
import { reglagesIaDepuisEnv, roleEffectif } from "./ia-roles.js";
import { localBaseUrl } from "./local-llm.js";
import { VOUVOIEMENT } from "./vouvoiement.js";

/** L'identifiant proposé dans le choix du modèle d'un fil, et son nom. */
export const PAROLE_ID = "igor-local";
export const PAROLE_NOM = "Igor local";

/** Le délai avant le premier octet de la parole : au-delà, le modèle en ligne répond (repli). */
export const PAROLE_DELAI_MS = 8_000;

/** Qwen3 Instruct : les réglages conseillés pour parler (pas ceux, presque gloutons, des mains). */
export const PAROLE_SAMPLING = { temperature: 0.7, top_p: 0.8, top_k: 20 };

/** Les outils d'information que la parole peut appeler quand elle répond pour le modèle local (sans rien toucher dans la maison). */
export const PAROLE_OUTILS_BREF: ReadonlySet<string> = new Set(["web_search", "actualites", "bourse", "lire_article"]);

/**
 * La parole légère : chaque jeton de la consigne se paie à chaque question (≈ 6 s pour relire 1 000 jetons derrière
 * 20 000), alors la parole ne reçoit pas les outils rares et lourds. Ces demandes se font dans un fil écrit (Mistral).
 */
export const PAROLE_OUTILS_RETIRES: ReadonlySet<string> = new Set([
  "create_automation", "update_automation", "delete_automation", "list_automations", "get_automation_traces",
  "car_navigate", "car_add_stop", "car_find_nearby", "car_trip_status", "car_note_symptom",
  "get_history", "get_statistics", "forget_memory", "notify_when", "list_services",
]);

/**
 * Les demandes qui ont besoin d'un outil retiré à la parole : elles vont directement au modèle en ligne, qui a tout.
 * Reconnues à leurs mots (sans casse ni accents) ; une fausse alerte coûte seulement un passage en ligne.
 */
const DEMANDES_EN_LIGNE: RegExp[] = [
  /\bautomati(sation|ser|que)s?\b|\bautomations?\b|\broutines?\b/,
  /\b(emmene|amene|guide|conduis)[- ]?moi\b|\bitineraire|\bnavigation\b|\bnavigue|\bpour aller\b|\bcomment aller\b|\by aller\b|\btrajet\b|\betape\b/,
  /\bstation[- ]service|\bcarburant\b|\bessence\b|\bgazole\b|\bborne de recharge|\bparking\b|\bsur la route\b|\bpres d'ici\b|\bautour de moi\b|\ba proximite\b/,
  /\bhistorique\b|\bstatistiques?\b|\bcette nuit\b|\bcette semaine\b|\bce mois\b|\bla semaine (derniere|passee)\b|\bhier\b|\bconsommation\b|\bconsomme\b|\bkwh\b|\bcombien d'(electricite|energie)\b/,
  // Un moment noté en voiture (croquis 245) : « la voiture vibre », « note un bruit à l'avant ».
  /\b(voiture|moteur|volant|freins?|boite|embrayage|pedale)\b.{0,80}\b(vibre|tremble|broute|fume|siffle|claque|grince|couine|cale|tire|tousse|ratatouille|a-?coups?|bruits?|perte de puissance|odeur)\b|\bnote\b.{0,80}\b(bruit|vibration|odeur|a-?coups?)\b/,
  /\boublie\b|\boublier\b/,
  /\b(previens|dis|alerte|avertis)[- ]moi (quand|des que|si)\b/,
  // 0.96.1 : trajets, distances et horaires (outils `trajet` et `horaires`), tant que la parole n'y est pas entraînée.
  /\bdistance\b|\bkilometres?\b|\bcombien de temps (pour|jusqu|d'ici|en (voiture|train|transports?|metro|velo)|a pied)|\bligne ([a-z]|[a-z]?\d{1,3}[a-z]?)\b|\brer [a-e]\b|\bhoraires?\b|\bprochains? (train|bus|rer|metro|tram|passages?|departs?)\b|\bquand passe\b/,
];

/** Vrai si la demande a besoin du modèle en ligne (un outil que la parole n'a pas). */
export function demandeEnLigne(message: string | undefined): boolean {
  const m = (message ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’]/g, "'");
  return DEMANDES_EN_LIGNE.some((r) => r.test(m));
}

/** Les messages d'historique donnés à la parole (20 ailleurs). */
/**
 * Les questions dont la réponse se lit dans une source d'Igor : la parole (un petit modèle) répondrait sinon de
 * mémoire, et inventerait. Son premier appel n'a alors que cet outil, et doit l'appeler.
 * Même normalisation que `demandeEnLigne` (minuscules, sans accents, apostrophes droites).
 */
const SOURCES_DEMANDEES: ReadonlyArray<readonly [string, RegExp]> = [
  ["web_search", /\b(cherche|recherche|regarde|trouve)[a-z]* (sur|dans) (internet|le web|google|le net)\b|\bsur internet\b/],
  ["bourse", /\bbourse\b|\bcac ?40\b|\bnasdaq\b|\bdow jones\b|\bdax\b|\bbitcoin\b|\bcours (de l'or|du petrole|de l'action|du bitcoin)\b/],
  ["actualites", /\bactu(alite|alites|s)?\b|\b(les )?(infos|informations|nouvelles|titres) (du jour|de ce (matin|midi|soir)|d'aujourd'hui|de la journee)\b|^(et )?(les )?infos\b|\bflash info\b|\ba la une\b|\bgros titres\b|\bquoi de neuf dans le monde\b|\bce qui se passe (dans le monde|en france)\b|\bdepeches?\b/],
];

/** L'outil d'une source d'Igor que la question demande (`actualites`, `bourse`, `web_search`), ou undefined. */
export function sourceDemandee(message: string | undefined): string | undefined {
  if (!message) return undefined;
  const t = message.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'");
  return SOURCES_DEMANDEES.find(([, re]) => re.test(t))?.[0];
}

export const PAROLE_HISTORIQUE = 6;

/** Les outils d'un tour, sans ceux que la parole ne reçoit pas. */
export function outilsParole<T extends { type: string; function?: { name: string } }>(outils: T[]): T[] {
  return outils.filter((t) => !(t.type === "function" && t.function && PAROLE_OUTILS_RETIRES.has(t.function.name)));
}

/** Le nom de modèle envoyé : llama-server l'ignore ; réglable par LOCAL_SPEECH_MODEL pour un autre serveur. */
export function paroleModele(env: NodeJS.ProcessEnv = process.env): string {
  return (env.LOCAL_SPEECH_MODEL ?? "").trim() || "igor-parole";
}

/** L'adresse réglée, ou undefined. */
export function paroleUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const url = (env.LOCAL_SPEECH_URL ?? "").trim();
  return /^https?:\/\//i.test(url) ? url : undefined;
}

/**
 * La consigne de la parole, ajoutée à celle d'Igor : sobre, vouvoiement, et jamais de rôle de majordome
 * (en essai, le petit modèle s'est mis à dire « Monsieur », « Madame »).
 */
export function consigneParole(dit: boolean): string {
  return [
    "Tu es Igor, l'assistant de la maison. Tu parles simplement, comme une personne de confiance, d'égal à égal.",
    "Tu n'es ni un majordome ni un domestique : n'appelle jamais la personne « Monsieur », « Madame », « Mademoiselle », « Maître » ni d'aucun autre titre, et ne prends jamais un ton de serviteur ou de cérémonie.",
    dit
      ? "Ta réponse est dite à voix haute : des phrases courtes, faciles à dire, en texte brut, sans liste, sans titre, sans emoji ni mise en forme ; pas d'introduction ni de proposition d'aide à la fin."
      : "Tes réponses sont claires et directes, sans introduction ni proposition d'aide à la fin.",
    "Si tu ne sais pas, dis-le en une phrase ; n'invente rien.",
    "L'actualité, la bourse et ce qui se passe dans le monde ne se disent jamais de mémoire : lis-les avec l'outil ; s'il ne rend rien, dis que tu n'as pas pu les lire.",
    "Les automatisations, le guidage de la voiture, l'historique des capteurs et l'oubli d'un souvenir ne se font pas d'ici : dis-le en une phrase et propose de le demander dans un fil écrit.",
    VOUVOIEMENT,
  ].join("\n");
}

export type UsageParole = "voix" | "fil";

/**
 * Quand la parole sert un tour, d'après la demande et les réglages ; undefined : comme avant.
 * - « fil » : un fil réglé sur « Igor local » (et une adresse réglée) ;
 * - « voix » : un tour dit à voix haute (pas un fil écrit), sans image (la parole ne voit pas), rôle voix local.
 */
export function choisirParole(a: { modeleDemande?: string; dit: boolean; images: boolean; prewarm?: boolean; message?: string; env?: NodeJS.ProcessEnv }): UsageParole | undefined {
  const env = a.env ?? process.env;
  if (a.prewarm || a.images || !paroleUrl(env) || demandeEnLigne(a.message)) return undefined;
  if (a.modeleDemande === PAROLE_ID) return "fil";
  if (a.modeleDemande) return undefined;
  if (a.dit && roleEffectif(reglagesIaDepuisEnv(env), "voix") === "local") return "voix";
  return undefined;
}

/** Le modèle demandé, pour le modèle en ligne : « igor-local » n'en est pas un. */
export function modeleEnLigne(modeleDemande: string | undefined): string | undefined {
  return modeleDemande === PAROLE_ID ? undefined : modeleDemande;
}

let cache: { cle: string; client: OpenAI } | undefined;

/** Le client de la parole (un par adresse et clé) : aucun nouvel essai, un délai court avant le premier octet. */
export function clientParole(url: string, cle: string | undefined): OpenAI {
  const k = `${url}\n${cle ?? ""}`;
  if (cache?.cle === k) return cache.client;
  const client = new OpenAI({ apiKey: cle || "none", baseURL: localBaseUrl(url), timeout: PAROLE_DELAI_MS, maxRetries: 0 });
  cache = { cle: k, client };
  return client;
}

/** La ligne du journal qui compare les temps avant et après le passage en local. */
export function ligneTemps(modele: "local" | "en_ligne", ms: number, repli = false, raison?: RaisonEnLigne): string {
  return `[temps] voix modele=${modele} ms=${Math.max(0, Math.round(ms))}${repli ? " repli=en_ligne" : ""}${raison && modele === "en_ligne" ? ` raison=${raison}` : ""}`;
}

/** Jetons estimés d'un texte (≈ 3,5 caractères par jeton en français). */
function jetons(t: string | undefined): number {
  return Math.round((t?.length ?? 0) / 3.5);
}

/**
 * La taille de la consigne de la parole, partie par partie (jetons estimés) : pour savoir quoi raccourcir.
 * `consignes` est le reste de la partie stable (instructions d'Igor), sans la personnalité, la maison ni les lumières.
 */
export function ligneConsigne(p: { stable: string; personnalite?: string; maison?: string; lumieres?: string; outils: unknown[]; historique: string[]; contexte?: string }): string {
  const stable = jetons(p.stable);
  const personnalite = jetons(p.personnalite);
  const maison = jetons(p.maison);
  const lumieres = jetons(p.lumieres);
  const outils = jetons(JSON.stringify(p.outils));
  const historique = jetons(p.historique.join("\n"));
  const contexte = jetons(p.contexte);
  const consignes = Math.max(0, stable - personnalite - maison - lumieres);
  const total = stable + outils + historique + contexte;
  return `[parole] consigne ≈ ${total} jetons : consignes ${consignes}, personnalité ${personnalite}, maison ${maison}, lumières ${lumieres}, outils ${outils} (${p.outils.length}), historique ${historique} (${p.historique.length} messages), contexte ${contexte}`;
}

/** Ce que llama.cpp dit avoir lu et écrit pour un appel (`timings` du dernier morceau du flux), ou null. */
export function ligneLecture(timings: unknown): string | null {
  if (!timings || typeof timings !== "object") return null;
  const t = timings as Record<string, unknown>;
  const n = (k: string) => (typeof t[k] === "number" && Number.isFinite(t[k]) ? (t[k] as number) : undefined);
  const lus = n("prompt_n"), lusMs = n("prompt_ms"), ecrits = n("predicted_n"), ecritsMs = n("predicted_ms"), cache = n("cache_n");
  if (lus === undefined || lusMs === undefined) return null;
  const s = (ms: number | undefined) => ((ms ?? 0) / 1000).toFixed(1);
  return `[parole] lu ${lus} jetons en ${s(lusMs)} s (${cache ?? 0} en cache), écrit ${ecrits ?? 0} en ${s(ecritsMs)} s`;
}

/** Le délai d'un réchauffage : le temps de lire une longue consigne une première fois (≈ 70 s pour 20 000 jetons). */
export const RECHAUFFAGE_DELAI_MS = 180_000;

let rechauffageEnCours = false;

/**
 * Pourquoi un tour dit à voix haute est passé au modèle en ligne (ligne `[temps]`, `raison=`) :
 * `delai` (pas un mot en 8 s), `injoignable` (serveur de la parole éteint ou hors réseau), `erreur` (autre panne),
 * `demande_lourde` (un outil retiré à la parole : automatisations, voiture, historique…), `bascule` (la voix
 * entraînée a rendu la main : balises, appel répété).
 */
export type RaisonEnLigne = "delai" | "injoignable" | "erreur" | "demande_lourde" | "bascule";

/** La raison d'une panne de la parole. */
export function raisonDeRepli(e: unknown): RaisonEnLigne {
  if (delaiDepasse(e)) return "delai";
  if (e instanceof Error && (e.name === "APIConnectionError" || /ECONNREFUSED|EHOSTUNREACH|ENOTFOUND|connection/i.test(e.message))) return "injoignable";
  return "erreur";
}

/** Vrai pour une parole qui n'a pas répondu à temps (et seulement cela : une erreur de taille ne se réchauffe pas). */
export function delaiDepasse(e: unknown): boolean {
  return e instanceof Error && (e.name === "APIConnectionTimeoutError" || /timed? ?out/i.test(e.message));
}

/**
 * Après un repli pour délai dépassé : fait lire la même demande à la parole, sans attendre, avec un long délai et
 * un seul jeton de réponse. Le serveur (llama.cpp) garde ce qu'il a lu : la consigne et les outils, qui ne changent
 * pas d'une question à l'autre, ne sont plus relus, et la question suivante répond en local, vite.
 * Un seul à la fois ; ne jette jamais ; rien du contenu n'est gardé ni journalisé.
 */
export function rechaufferParole(
  a: { client: Pick<OpenAI, "chat">; modele: string; messages: OpenAI.ChatCompletionMessageParam[]; tools?: OpenAI.ChatCompletionTool[] },
  log: (ligne: string) => void = (l) => console.log(l)
): Promise<boolean> {
  if (rechauffageEnCours) return Promise.resolve(false);
  rechauffageEnCours = true;
  const debut = Date.now();
  // Started after the fallback's own call (a timer, not a microtask): the online answer never waits for it.
  return new Promise<void>((r) => setTimeout(r, 0))
    .then(() => a.client.chat.completions.create(
      { model: a.modele, messages: a.messages, ...(a.tools?.length ? { tools: a.tools } : {}), max_tokens: 1, stream: false },
      { timeout: RECHAUFFAGE_DELAI_MS, maxRetries: 0 }
    ))
    .then(() => {
      // Déjà en mémoire, c'est l'affaire d'un instant : rien à dire.
      const s = Math.round((Date.now() - debut) / 1000);
      if (s >= 2) log(`[parole] réchauffée en ${s} s`);
      return true;
    })
    .catch((e: unknown) => {
      log(`[parole] réchauffage échoué (${e instanceof Error ? e.name : "erreur"})`);
      return false;
    })
    .finally(() => {
      rechauffageEnCours = false;
    });
}

type DemandeParole = Parameters<typeof rechaufferParole>[0];

/** L'entretien : toutes les 10 min, relire les dernières demandes (une par conversation, 3 au plus). */
export const ENTRETIEN_MS = 10 * 60_000;
const PAROLES_GARDEES = 3;
const dernieres = new Map<string, DemandeParole>();
let entretien: ReturnType<typeof setInterval> | undefined;

/**
 * Garde la dernière demande faite à la parole pour une conversation (en mémoire seulement). Toutes les 10 min,
 * elles sont relues une à une : si la consigne est encore en mémoire chez llama.cpp, c'est l'affaire d'un instant
 * et la carte graphique ne travaille pas ; si elle a été perdue (redémarrage, une autre consigne à sa place), elle
 * est relue avant que la personne ne pose sa question.
 */
export function retenirParole(cle: string, demande: DemandeParole): void {
  dernieres.delete(cle);
  dernieres.set(cle, demande);
  while (dernieres.size > PAROLES_GARDEES) dernieres.delete(dernieres.keys().next().value as string);
  if (!entretien) {
    entretien = setInterval(() => void entretenirParole(), ENTRETIEN_MS);
    entretien.unref?.();
  }
}

/** Relit les demandes gardées, l'une après l'autre. */
export async function entretenirParole(log?: (ligne: string) => void): Promise<number> {
  let faites = 0;
  for (const d of [...dernieres.values()]) if (await rechaufferParole(d, log)) faites++;
  return faites;
}

/** Pour les essais. */
export function oublierRechauffage(): void {
  rechauffageEnCours = false;
  dernieres.clear();
  if (entretien) clearInterval(entretien);
  entretien = undefined;
}
