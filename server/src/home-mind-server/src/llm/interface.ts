import type { DeviceReach } from "./device-turn.js";
import type { ThreadMemory } from "../memory/memory-scope.js";
/**
 * LLM Interface
 *
 * Provider-agnostic interfaces for chat and fact extraction.
 * Concrete implementations (Anthropic, OpenAI, etc.) implement these.
 */

import type { ExtractedFact, Fact } from "../memory/types.js";
import type { DemandePieces } from "../pieces/demande.js";
import type { Composition } from "../pieces/schema.js";

// Chat types (LLM-agnostic)
export interface ChatRequest {
  message: string;
  userId: string;
  conversationId?: string;
  isVoice?: boolean;
  customPrompt?: string;
  /** Optional images (data URLs or https URLs) for vision-capable models. */
  images?: string[];
  /**
   * The caller's UI language (e.g. "sl", "en-US"). Used only as a tie-breaker
   * in the system prompt when the user's own words don't indicate a language.
   */
  language?: string;
  /** Where the person is right now (« in the car »): added to the prompt; the request goes to the online model. */
  situation?: string;
  /** The panel's model picker: overrides the main model and the fast-model routing. */
  model?: string;
  /** The panel's thinking picker: overrides the configured reasoning effort. */
  reasoning?: "none" | "low" | "medium" | "high";
  /** Aborts the reply (the panel's stop button); what was written is kept. */
  signal?: AbortSignal;
  /**
   * Nobody is there to answer: a scheduled task, the morning briefing, an AI
   * Task request. Tools that need a person's confirmation are withheld
   * (llm/tool-policy.ts).
   */
  unattended?: boolean;
  /**
   * Asked by a paired device (a phone, a head unit), which did not pass the
   * portal: the turn has a short list of tools, reaches only what the
   * device's own role reaches, and writes no memory (llm/device-turn.ts).
   */
  fromDevice?: DeviceReach;
  /** The paired device that asks (site/devices.ts), if any: the phone tools aim at it when it is a phone of Igor. */
  deviceId?: string;
  /**
   * L7 : ce tour d'appareil vient du téléphone personnel (`phone: "tout"`, llm/device-ask.ts), le seul appareil à qui
   * `mur_afficher` peut être offert (site/mur/commande-distante.ts `murDistantOffert`).
   */
  murDistant?: boolean;
  /**
   * The asking device can listen to the music around it and recognise it (a signed device whose role
   * talks: site/app-router.ts /igor/ask). Only then is `ecouter_musique` offered (llm/musique-outil.ts).
   */
  /**
   * La voix de la maison (llm/discussion-outil.ts) : un tour de l'appareil de rôle `oreille` (askFromDevice) ou
   * d'Assist dit (api/routes.ts). Seulement alors `mode_discussion` est offert, une oreille présente.
   */
  discussion?: boolean;
  /**
   * Un tour d'invité (site/maison/ : le mode invité, ou une voix non reconnue à la maison) : seulement les outils sûrs
   * de la maison (llm/tool-policy.ts INVITE_TOOLS), aucun fait lu ni appris, aucune donnée personnelle.
   */
  invite?: boolean;
  /**
   * C7 : un tour dit du propriétaire depuis un appareil (téléphone, autoradio, voix reconnue) dans la mémoire commune :
   * il apprend comme Assist (selon `memoire_apprentissage`), même quand l'appareil n'est pas administrateur.
   */
  memoireCommune?: boolean;
  /**
   * C7 : la porte du tour (la voix de la maison, le téléphone, l'autoradio), pour l'origine des faits appris
   * (memory/origine.ts) : dans la conversation commune, l'identifiant ne la dit plus.
   */
  porte?: "voix" | "telephone" | "autoradio" | "pc";
  /** Le tour est demandé par un PC (rôle `bureau`), même administrateur : il lit la serrure, ne la commande jamais (llm/serrure-pc.ts). */
  sansSerrure?: boolean;
  ecouteMusique?: boolean;
  /**
   * The person whose phone may guide the car (llm/voiture-outils.ts): set by askFromDevice for a head unit
   * (`vehicle`) or a `phone: "tout"` device with an owner. Only then may a device turn use the car's tools.
   */
  voiturePour?: string;
  /**
   * The person whose watch's health log this turn may read (llm/sante-outils.ts): set by askFromDevice
   * for a `phone: "tout"` device, and by a site thread of the signed-in person. Used only when equal to
   * `userId`; never set for Assist, EAR, a wall, a tablet, a car or a scheduled task.
   */
  santePour?: string;
  /**
   * The person whose notes this turn may reach (llm/notes-outils.ts): set like `santePour` (their
   * `phone: "tout"` phone, their own site thread). Used only when equal to `userId`.
   */
  notesPour?: string;
  /**
   * The turn may set the house's sound (llm/son-outil.ts, `TurnPolicy.son`): set by Assist/EAR and the owner's
   * panel (api/routes.ts), a site thread or `/igor/ask` of a person whose role has `son` or who is the owner,
   * a device whose effective role has `son` (llm/device-ask.ts). Unset: refused.
   */
  son?: boolean;
  /**
   * The panel's mode switch: a "code" thread gets the developer persona and
   * the code tools (sandbox, run_code, connectors); a classic Igor thread
   * (codeMode === false) never gets them (llm/tool-policy.ts).
   */
  codeMode?: boolean;
  /**
   * Have the local model read this request's prompt ahead of time, without
   * the person's words, and answer nothing (llm/local-llm.ts): nothing is
   * stored, nothing is learned.
   */
  prewarm?: boolean;
  /**
   * The memory of this thread, chosen thread by thread on the site (site/fils.ts):
   * overrides THREAD_MEMORY for a `mado-thread:` conversation. Ignored for Assist.
   */
  threadMemory?: ThreadMemory;
  /**
   * Said aloud in a device's own thread (the phone's voice assistant, the head unit's « Parler »):
   * the thread keeps its own history, but the answer takes the voice's style (short, no
   * formatting, no table), like the house's voice. Goes with isVoice.
   */
  spoken?: boolean;
  /**
   * Le tour a un écran qui dessine des pièces (llm/pieces-outils.ts) : posé par la porte qui a lu l'en-tête
   * `X-Igor-Pieces` (le mur, le fil du site, `/igor/ask`). Absent : aucun outil de pièce, aucune composition.
   */
  pieces?: DemandePieces;
}

/** The tokens one request spent, for the cost counter. */
export interface RequestUsage {
  model: string;
  calls: number;
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
}

/**
 * Structured failure information emitted when chat produces no usable
 * response (no text and no tool call). The HA integration surfaces
 * `hint` to the user instead of the generic "I received your request but
 * got no response." fallback, so failures are diagnosable from HA Assist
 * without needing server logs.
 */
export interface ChatError {
  code:
    | "EMPTY_CONTENT"
    | "MAX_TOKENS_TRUNCATED"
    | "CONTENT_FILTERED";
  hint: string;
}

/** One step of a local turn: which part worked, on what, how long, and
 *  whether it stayed in the house ("local"), went online, or was skipped. */
export interface TraceStep {
  step: string;
  detail: string;
  ms?: number;
  where: "local" | "online" | "none";
}

export interface ChatResponse {
  response: string;
  toolsUsed: string[];
  factsLearned: number;
  error?: ChatError;
  usage?: RequestUsage;
  /** Stopped by the user before the end. */
  interrupted?: boolean;
  /** What the turn really changed in the house (llm/action-chips.ts). */
  actions?: Array<{ kind: string; label: string }>;
  /** A sentence from the always-on microphone that was not said to Igor:
   *  no answer is given, nothing is spoken or shown. */
  notForMe?: boolean;
  /** What a local turn did, step by step, for the wall tablet's journal. */
  trace?: TraceStep[];
  /** An order carried out without a word (the local model's "-"): the empty
   *  reply is the answer, not a failure, and nothing is spoken. */
  silent?: boolean;
  /** Les pièces composées pendant le tour (pieces/schema.ts), pour un tour avec écran seulement. */
  composition?: Composition;
  /** Qui a dit la réponse (lot 2, mesure du temps) : la maison (modèle local, parole locale) ou le modèle en ligne. */
  modele?: "local" | "en_ligne";
  /** La parole locale n'a pas répondu à temps : le modèle en ligne l'a fait. */
  repli?: boolean;
  /** La demande avait besoin d'un outil que la parole locale n'a pas : envoyée directement au modèle en ligne. */
  aiguille?: boolean;
}

export type StreamCallback = (chunk: string) => void;

/**
 * What a caller can watch while a reply is produced. A bare `onChunk`
 * function is the historical form and is still accepted everywhere a
 * ChatStreamEvents is; `toStreamEvents` normalizes the two.
 */
export interface ChatStreamEvents {
  /** Text of the reply as the model writes it, every turn included. */
  onChunk?: StreamCallback;
  /**
   * A new assistant message begins: one per model turn. The text before a
   * batch of tool calls and the answer after it are different messages, and a
   * caller that renders them needs the seam.
   */
  onTurn?: () => void;
  /**
   * The server's own heads-up, sent before a batch of tools that will take a
   * while when the model wrote nothing of its own first. Not part of the
   * reply and never stored; a caller may show it and move on.
   */
  onStatus?: (text: string) => void;
  /**
   * A tool call finished: name, arguments, duration and (truncated) result.
   * Lets a caller show what the model actually ran, Vibe Code style.
   */
  onTool?: (event: {
    name: string;
    args: Record<string, unknown>;
    ms: number;
    error?: boolean;
    result?: string;
  }) => void;
}

export function toStreamEvents(
  arg: StreamCallback | ChatStreamEvents | undefined
): ChatStreamEvents {
  if (!arg) return {};
  return typeof arg === "function" ? { onChunk: arg } : arg;
}

// Provider interfaces
export interface IChatEngine {
  chat(request: ChatRequest, events?: StreamCallback | ChatStreamEvents): Promise<ChatResponse>;
}

export interface IFactExtractor {
  extract(
    userMessage: string,
    assistantResponse: string,
    existingFacts?: Fact[]
  ): Promise<ExtractedFact[]>;
}

