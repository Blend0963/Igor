/**
 * Les dépenses d'Igor, notées là où elles naissent (page « Coûts », contrat K6) : une conversation,
 * un titre de fil, l'extraction de la mémoire, la lecture d'un document (OCR), une recherche web de
 * Mistral, la voix (transcription, synthèse).
 *
 * Ce module ne dépend de rien : chaque appel au modèle dit ce qu'il a coûté par `noterDepense`, et
 * le compteur (site/couts.ts), posé au démarrage par `setPuitsDepenses`, l'écrit et le chiffre.
 * Sans compteur posé (les essais, un démarrage sans site), rien ne se passe. `avecContexteDepense`
 * donne la porte et la personne aux appels faits plus bas (l'extracteur ne les connaît pas).
 * Noter une dépense ne fait jamais échouer ce qui la cause.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export const SORTES = ["conversation", "titres", "memoire", "ocr", "recherche", "voix"] as const;
export type SorteDepense = (typeof SORTES)[number];
/** Les portes d'entrée de la page Coûts. */
export const PORTES_COUTS = ["site", "voix", "assist", "telephone", "autoradio", "pc", "taches"] as const;
export type PorteCouts = (typeof PORTES_COUTS)[number];

export interface Depense {
  sorte: SorteDepense;
  porte?: PorteCouts;
  personne?: string;
  modele?: string;
  appels?: number;
  /** Jetons envoyés (dont `cache`, déjà en cache), jetons reçus. */
  entree?: number;
  cache?: number;
  sortie?: number;
  /** OCR : pages lues. */
  pages?: number;
  /** Recherche web : recherches faites. */
  recherches?: number;
  /** Transcription : secondes d'audio (quand le fournisseur les dit). */
  secondes?: number;
  /** Synthèse : caractères dits. */
  caracteres?: number;
}

type Puits = (d: Depense) => void;
let puits: Puits | undefined;
const contexte = new AsyncLocalStorage<{ porte?: PorteCouts; personne?: string }>();

export function setPuitsDepenses(p: Puits | undefined): void {
  puits = p;
}

export function noterDepense(d: Depense): void {
  if (!puits) return;
  const ctx = contexte.getStore();
  try {
    puits({ ...d, porte: d.porte ?? ctx?.porte, personne: d.personne ?? ctx?.personne });
  } catch {
    console.warn("[couts] une dépense n'a pas pu être notée");
  }
}

/** Fait `fn` en donnant la porte et la personne aux dépenses notées dedans. */
export function avecContexteDepense<T>(ctx: { porte?: PorteCouts; personne?: string }, fn: () => T): T {
  return contexte.run(ctx, fn);
}

/** La porte d'une conversation, pour les coûts. */
export function porteCouts(conversationId: string | undefined, isVoice?: boolean): PorteCouts {
  if (!conversationId || conversationId === "assist") return isVoice ? "voix" : "assist";
  if (conversationId === "mado-thread:scheduled-tasks" || conversationId === "mado-thread:morning-briefing") return "taches";
  if (conversationId.startsWith("mado-thread:app-")) return "telephone";
  if (conversationId.startsWith("mado-thread:") || conversationId.startsWith("site-")) return "site";
  return isVoice ? "voix" : "assist";
}

/** Les jetons d'une réponse (OpenAI, Mistral ou Anthropic), sans inventer de zéro. */
export function jetonsDe(usage: unknown): { entree?: number; cache?: number; sortie?: number } {
  if (!usage || typeof usage !== "object") return {};
  const u = usage as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
  const details = (u.prompt_tokens_details && typeof u.prompt_tokens_details === "object" ? u.prompt_tokens_details : {}) as Record<string, unknown>;
  const entree = n(u.prompt_tokens) ?? n(u.input_tokens);
  const sortie = n(u.completion_tokens) ?? n(u.output_tokens);
  const cache = n(details.cached_tokens) ?? n(u.cache_read_input_tokens);
  return { ...(entree !== undefined ? { entree } : {}), ...(cache !== undefined ? { cache } : {}), ...(sortie !== undefined ? { sortie } : {}) };
}

/** Une réponse d'Igor (`ChatResponse.usage`) en dépense : le modèle, les appels et les jetons. */
export function jetonsDeTour(usage: { model?: string; calls?: number; promptTokens?: number; cachedTokens?: number; completionTokens?: number }): Pick<Depense, "modele" | "appels" | "entree" | "cache" | "sortie"> {
  return { modele: usage.model, appels: usage.calls, entree: usage.promptTokens, cache: usage.cachedTokens, sortie: usage.completionTokens };
}
