import { estMoment } from "./voiture-moment.js";
import { sectionMaison, sectionMaisonParole } from "./maison-adresse.js";
import { demandeDeSilence } from "./silence.js";
import { demandeAvecTheme, exemplesDuTour, GardeParole, RAPPEL_PERSONNALITE, REPLI_PERSONNALITE } from "./personnalite.js";
import { appelRepete, CONSIGNE_PAROLE_ENTRAINEE, contexteParole, demandeAvecContexte, finMuette, historiqueAlterne, outilsCourts, paroleEntrainee, raisonDeBascule, sansBalises } from "./parole-entrainee.js";
import { choisirParole, clientParole, outilsParole, PAROLE_HISTORIQUE, consigneParole, delaiDepasse, PAROLE_DELAI_MS, ligneTemps, ligneConsigne, ligneLecture, sourceDemandee, rechaufferParole, raisonDeRepli, type RaisonEnLigne, retenirParole, modeleEnLigne, PAROLE_OUTILS_BREF, PAROLE_SAMPLING, paroleModele, paroleUrl } from "./parole-locale.js";
import OpenAI from "openai";
import type { Config } from "../config.js";
import type { IMemoryStore } from "../memory/interface.js";
import type { IConversationStore } from "../memory/types.js";
import { HomeAssistantClient } from "../ha/client.js";
import { DeviceScanner } from "../ha/device-scanner.js";
import { TopologyScanner } from "../ha/topology-scanner.js";
import { formatScriptSection } from "../ha/script-catalog.js";
import { buildSystemPromptText, formatDateTimeWithOffset } from "./prompts.js";
import { toolsForMode, toOpenAITools } from "./tool-definitions.js";
import { getPhoneAccess, isPhoneTool, missingPhonePreview, phoneArgsForLog, phoneReads, phoneToolsFor, phoneTraceDetail, toolsAfterPhoneRead, withPhoneTools } from "./phone-tools.js";
import { filterTools, type TurnPolicy } from "./tool-policy.js";
import { creerCompositeur, outilsPieces, situationEcran } from "./pieces-outils.js";
import { outilsMusique } from "./musique-outil.js";
import { outilsSon } from "./son-outil.js";
import { outilsDiscussion } from "./discussion-outil.js";
import { outilsMur } from "./mur-outils.js";
import { murDistantOffert } from "../site/mur/commande-distante.js";
import { isSanteOutil, outilsSante } from "./sante-outils.js";
import { isNotesOutil, NOTES_LECTURES, outilsNotes } from "./notes-outils.js";
import { isAgendaOutil, outilsAgenda } from "./agenda-outils.js";
import { isMontreRentrer, outilsMontreRentrer } from "./montre-rentrer-outil.js";
import { isOutilPc, outilsPc } from "./pc-outils.js";
import { isAutoradioDeezer, outilsAutoradioDeezer } from "./autoradio-deezer-outil.js";
import { isMusiquesReconnues, outilsMusiquesReconnues } from "./musiques-reconnues-outil.js";
import { listFromEnv, mistralKey } from "./mistral-platform.js";
import { isActionCommand, isSimpleRequest, mayBeOrder, selectThreadReasoning } from "./model-router.js";
import { formatLiveState } from "./live-state.js";
import { askIsOrder } from "./order-check.js";
import { BRIEFING_HISTORY, BRIEFING_THREAD_ID, leanMode, SPOKEN_LENGTH_REMINDER, spokenSentenceCap } from "./lean.js";
import type { TraceStep } from "./interface.js";
import type { VoiceJournal } from "../memory/voice-journal.js";
import { ADDRESSEE_INSTRUCTIONS, addresseeQuestion, checkAddressee, needsAddresseeCheck } from "./addressee-check.js";
import { SpokenGuard } from "./runaway.js";
import { RECENT_FILE_MESSAGES, shortenAttachedFiles } from "../files/extract.js";
import { randomUUID } from "node:crypto";
import { handleToolCall, extractAndStoreFacts, type ToolContext } from "./tool-handler.js";
import { withTokenCap } from "./token-cap.js";
import { withReasoningEffort, type ReasoningEffort } from "./reasoning-effort.js";
import { describeLongBatch } from "./long-task.js";
import { recallSemantically, rememberSemantically } from "./semantic-recall.js";
import { DEFAULT_MESSAGE_CAP, isThreadId, RECALL_LIMIT, resolveMemoryScope, porteeDuTour } from "../memory/memory-scope.js";
import { withPromptCacheKey } from "./prompt-cache-key.js";
import {
  createLocalClient,
  DONE_TIMEOUT_MS,
  GENERAL_UNAVAILABLE,
  LOCAL_OUTPUT_CAP,
  LOCAL_HISTORY,
  LOCAL_PROMPT_HISTORY,
  LOCAL_SAMPLING,
  LOCAL_UNAVAILABLE,
  ONLINE_SPOKEN_STYLE,
  PREWARM_EVERY_MS,
  SHARE_MEMORY,
  shareMemory,
} from "./local-llm.js";
import {
  buildLocalPrompt,
  localDate,
  LOCAL_TOOL_DEFS,
  needsWord,
  ONLINE_BRIEF_INSTRUCTIONS,
  onlineBrief,
  readLocalTag,
  SHARE_MEMORY_DEF,
  type LocalTag,
} from "./local-protocol.js";
import { actionSentence, needsLocalFollowUp, type DoneCall } from "./action-sentence.js";
import { OpenAIFactExtractor } from "../memory/openai-extractor.js";
import type { TurnLog } from "../train/turn-log.js";
import {
  readUsage,
  describeUsage,
  spentBudgetOnReasoning,
  WRITTEN_OUTPUT_CAP,
  VOICE_OUTPUT_CAP,
  TRUNCATION_NOTICE,
  VOICE_TRUNCATION_NOTICE,
  type TokenUsage,
  UsageTally,
} from "./usage.js";
import { toStreamEvents } from "./interface.js";
import { FiltreBalises } from "./balises-techniques.js";
import type {
  ChatRequest,
  ChatResponse,
  ChatStreamEvents,
  ChatError,
  StreamCallback,
  IChatEngine,
  IFactExtractor,
} from "./interface.js";

type FunctionToolCall = OpenAI.ChatCompletionMessageFunctionToolCall;

/** The tools of one conversation style, read once per request (env can change in tests). */
function openAIToolsFor(mode: "voice" | "text" | "thread", turn: TurnPolicy = {}): OpenAI.ChatCompletionTool[] {
  return toOpenAITools(
    filterTools(
      toolsForMode(mode, {
        enabled: Boolean(mistralKey()),
        libraryIds: listFromEnv(process.env.MISTRAL_LIBRARY_IDS),
        connectors: listFromEnv(process.env.MISTRAL_CONNECTORS),
      }),
      turn
    )
  );
}

/** The tools a local Assist turn gets, as the engine sends them (train/local-dataset.ts trains on them). */
export function localToolList(withMemory: boolean): OpenAI.ChatCompletionTool[] {
  return withMemory ? [...LOCAL_TOOL_DEFS, SHARE_MEMORY_DEF] : LOCAL_TOOL_DEFS;
}

/** Output ceiling of a thread turn that reasons first: the thinking is billed from it too. */
export const THREAD_REASONING_OUTPUT_CAP = 16384;
/** How many times a thread reply that hit the output cap is continued. */
export const THREAD_CONTINUATIONS = 3;
const CONTINUE_INSTRUCTION =
  "Your previous message was cut off by the length limit. Continue it exactly where it stopped " +
  "(mid-sentence, mid-table or mid-code-block if needed), without repeating anything and without any introduction.";

/** True when a content part is a reasoning block (Mistral's "thinking" chunks). */
function isThinkingPart(content: unknown): boolean {
  return Array.isArray(content) && content.some(
    (part) => typeof part === "object" && part !== null && (part as { type?: unknown }).type === "thinking"
  );
}

/** Links of `attachments` the answer does not already contain, as a block to append. */
export function missingAttachments(text: string, attachments: string[] | undefined): string {
  const missing = [...new Set(attachments ?? [])].filter((md) => {
    const link = md.slice(md.lastIndexOf("(") + 1, -1);
    return !text.includes(link);
  });
  return missing.length ? `\n\n${missing.join("\n\n")}` : "";
}

/**
 * Hard cap on tool round-trips per user message. A model that loops (repeatedly
 * re-searching entities, retrying a tool it misreads as failing) otherwise burns
 * the user's OpenRouter allowance until HA's 120s client timeout cuts it off,
 * with nothing to show for it. On the last iteration we re-ask with tool calling
 * disabled so the user still gets a written answer instead of silence.
 * Chat panel threads are exempt (no client timeout there, and the runaway
 * guards in runaway.ts / usage.ts cover a real loop): they run unlimited rounds.
 */
const MAX_TOOL_ITERATIONS = 8;
/**
 * A provider-specific field some OpenAI-compatible endpoints attach to a tool
 * call and require back, unchanged, on the next turn. It is not in the OpenAI
 * schema, so the SDK types do not know it.
 */
function extraContentOf(tc: object): unknown {
  return (tc as { extra_content?: unknown }).extra_content;
}

/** Convert provider text blocks to plain text without stringifying objects. */
function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.map((part: unknown) => {
    if (typeof part === "string") return part;
    if (typeof part === "object" && part !== null && "text" in part &&
        typeof part.text === "string") {
      return part.text;
    }
    return "";
  }).join("");
}

function historyTimestamp(createdAt: Date | string | undefined): string {
  if (!createdAt) return "";
  const date = typeof createdAt === "string" ? new Date(createdAt) : createdAt;
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const hhmm = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  return sameDay ? hhmm : `${date.getDate()} ${date.toLocaleString("en-US", { month: "short" })}, ${hhmm}`;
}

export class OpenAIChatEngine implements IChatEngine {
  private client: OpenAI;
  /** The local model's real requests, for its training (train/turn-log.ts); unset = not kept. */
  private turnLog?: TurnLog;
  private journal?: VoiceJournal;

  setTurnLog(log: TurnLog): void {
    this.turnLog = log;
  }

  /** Where spoken exchanges are kept for the wall tablet's history. */
  setJournal(journal: VoiceJournal): void {
    this.journal = journal;
  }


  /** The house's own model (llm/local-llm.ts), for Assist; unset = none. */
  private local?: { client: OpenAI; model: string; extractor: IFactExtractor };
  /** The last spoken Assist request on the local model, replayed by the prewarm. */
  private lastVoice?: Pick<ChatRequest, "userId" | "conversationId" | "customPrompt" | "language">;
  /** Local Assist requests being answered: the prewarm waits for none. */
  private localInFlight = 0;
  private prewarming = false;
  /** Stops a prewarm under way, so that a request never waits behind one. */
  private prewarmAbort?: AbortController;
  private memory: IMemoryStore;
  private conversations: IConversationStore;
  private extractor: IFactExtractor;
  private ha: HomeAssistantClient;
  private scanner: DeviceScanner;
  private topology: TopologyScanner;
  private config: Config;

  constructor(
    config: Config,
    memory: IMemoryStore,
    conversations: IConversationStore,
    extractor: IFactExtractor,
    ha: HomeAssistantClient,
    scanner: DeviceScanner,
    topology: TopologyScanner
  ) {
    this.config = config;
    this.client = new OpenAI({
      apiKey: config.openaiApiKey,
      baseURL: config.openaiBaseUrl,
      defaultHeaders: {
        "HTTP-Referer": "https://github.com/Blend0963/MaDo",
        "X-OpenRouter-Title": "Igor",
        "X-OpenRouter-Categories": "personal-agent",
      },
    });
    if (config.localLlmUrl) {
      const client = createLocalClient(config.localLlmUrl, config.localLlmKey);
      this.local = {
        client,
        model: config.localLlmModel,
        extractor: new OpenAIFactExtractor(config.localLlmKey || "none", config.localLlmModel, client.baseURL, "json_object", config.openaiMaxTokens),
      };
      // Until a first spoken request says who speaks, the configured voice
      // persona already gives the long, stable start of the prompt.
      const persona = [config.customPrompt, config.customPromptVoice].map((p) => p?.trim()).filter(Boolean).join("\n\n");
      this.lastVoice = { userId: "default", customPrompt: persona || undefined };
      if (config.localLlmPrewarm) {
        setInterval(() => void this.prewarm(), PREWARM_EVERY_MS).unref();
        setTimeout(() => void this.prewarm(), 5_000).unref();
      }
    }
    this.memory = memory;
    this.conversations = conversations;
    this.extractor = extractor;
    this.ha = ha;
    this.scanner = scanner;
    this.topology = topology;
  }

  async chat(
    request: ChatRequest,
    streamArg?: StreamCallback | ChatStreamEvents
  ): Promise<ChatResponse> {
    // « Tais-toi », « chut », « stop » dit à voix haute (0.96.0, llm/silence.ts) : Igor se tait, sans modèle ni réponse.
    const dit = request.isVoice === true && (!isThreadId(request.conversationId) || request.spoken === true);
    if (dit && !request.prewarm && demandeDeSilence(request.message)) {
      console.log("[voix] demande de silence : rien n'est répondu");
      return { response: "", toolsUsed: [], factsLearned: 0 };
    }
    const local = this.local && !request.prewarm && !isThreadId(request.conversationId) && !request.images?.length && !request.situation && !request.pieces;
    if (!local) return this.runChat(request, streamArg);
    this.localInFlight++;
    // The card serves one request at a time: a prewarm under way would make
    // this one wait for it.
    this.prewarmAbort?.abort();
    try {
      return await this.runChat(request, streamArg);
    } finally {
      this.localInFlight--;
      if (request.isVoice && !request.unattended) {
        this.lastVoice = { userId: request.userId, conversationId: request.conversationId, customPrompt: request.customPrompt, language: request.language };
      }
      // The history just changed: read the next prompt now, after the memory
      // extraction this turn queued on the same card.
      void this.prewarm();
    }
  }

  /**
   * Has the local model read the next spoken request's prompt, minus the
   * person's words, so that a request only has those left to read. Skipped
   * while a request is being answered, and never two at once.
   */
  private async prewarm(): Promise<void> {
    if (!this.local || !this.config.localLlmPrewarm || !this.lastVoice || this.prewarming || this.localInFlight > 0) return;
    this.prewarming = true;
    const controller = new AbortController();
    this.prewarmAbort = controller;
    try {
      await this.runChat({ ...this.lastVoice, message: "", isVoice: true, prewarm: true, signal: controller.signal });
    } catch (error) {
      if (this.config.logLevel === "debug") console.debug(`[prewarm] ${error instanceof Error ? error.message : error}`);
    } finally {
      this.prewarming = false;
      if (this.prewarmAbort === controller) this.prewarmAbort = undefined;
    }
  }

  private async runChat(
    request: ChatRequest,
    streamArg?: StreamCallback | ChatStreamEvents
  ): Promise<ChatResponse> {
    const events = toStreamEvents(streamArg);
    const onChunk = events.onChunk;
    const { message, userId, conversationId, isVoice = false, customPrompt, language } = request;
    // Assist (every device) shares one conversation and one fact bucket per
    // user; a panel thread ("mado-thread:") is sealed off with its own
    // history, facts and recall. See memory/memory-scope.ts.
    const scope = porteeDuTour(resolveMemoryScope(userId, conversationId, request.threadMemory ?? this.config.threadMemory), request.invite === true);
    const effectiveConversationId = scope.conversationId;
    // A thread written to (the site, the panel): Markdown, any length. A device's thread said aloud
    // (request.spoken) keeps its history but is answered in the voice's style.
    const written = scope.isThread && request.spoken !== true;
    const toolsUsed: string[] = [];
    let announced = false;
    const turnId = randomUUID(); // nonce for this turn — powers the automation confirmation gate
    // ONE shared context for the whole turn — forget_memory writes
    // suppressExtraction back onto it, so per-call literals would drop the flag.
    // Le carnet de la montre : seulement pour la personne du tour elle-même (llm/sante-outils.ts).
    const santePour = request.santePour && request.santePour === userId && !request.unattended && !request.fromDevice ? request.santePour : undefined;
    // Les notes : seulement pour la personne du tour elle-même (llm/notes-outils.ts).
    const notesPour = request.notesPour && request.notesPour === userId && !request.unattended && !request.fromDevice ? request.notesPour : undefined;
    const toolCtx: ToolContext = {
      conversationId: effectiveConversationId,
      turnId,
      userId: scope.factBucket,
      memory: this.memory,
      ownerId: userId,
      isThread: scope.isThread,
      unattended: request.unattended === true,
      fromDevice: request.fromDevice,
      codeMode: request.codeMode,
      noLongTermMemory: !scope.facts,
      actions: [],
      deviceId: request.deviceId,
      userMessage: message,
      ecouteMusique: request.ecouteMusique === true,
      ...(request.voiturePour ? { voiturePour: request.voiturePour } : {}),
      ...(santePour ? { santePour } : {}),
      ...(notesPour ? { notesPour } : {}),
      ...(request.son === true ? { son: true } : {}),
      ...(request.discussion === true ? { discussion: true } : {}),
      ...(request.invite === true ? { invite: true } : {}),
      ...(request.depuisPc === true ? { depuisPc: true } : {}),
    };
    // Un tour avec écran : ses pièces sont composées pendant le tour (llm/pieces-outils.ts).
    const compositeur = creerCompositeur(request, { etatsDeSecours: () => this.ha.getEntities() });
    if (compositeur) toolCtx.compositeur = compositeur;
    if (request.pieces?.ecran === "mur" && request.pieces.acteur.porte === "mur" && request.pieces.acteur.appareil) toolCtx.murAppareil = request.pieces.acteur.appareil;
    // L7 : commander le mur d'ailleurs (llm/mur-outils.ts) ; les conditions sont relues à l'exécution.
    if (murDistantOffert(request)) toolCtx.murDistant = true;
    // Something private was read this turn (the phone, the watch's health log): kept out of memory and
    // journals, and nothing leaves the house afterwards (llm/phone-tools.ts, llm/sante-outils.ts).
    let lecturePrivee = false;

    // Assist on the house's own model, when there is one (llm/local-llm.ts).
    // Images need a model that sees; none of the local ones does yet.
    // In the car (request.situation), the online model: it reads any wording of a destination.
    const local = this.local && !scope.isThread && !request.images?.length && !request.situation && !request.pieces ? this.local : undefined;
    // La parole locale (llm/parole-locale.ts) : ce qui est dit à voix haute quand le rôle « voix » est local, ou un fil
    // « Igor local ». Avec le modèle local (les mains), elle répond pour lui (askOnline) ; sinon elle mène le tour.
    const choixParole = { modeleDemande: request.model, dit: !written && (isVoice || request.spoken === true), images: Boolean(request.images?.length), prewarm: request.prewarm };
    const usageParole = choisirParole({ ...choixParole, message });
    // Elle aurait répondu, mais la demande a besoin d'un outil qu'elle n'a pas : en ligne, et la réponse le dit.
    const aiguille = !usageParole && !local && Boolean(choisirParole(choixParole));
    const parole = usageParole ? { client: clientParole(paroleUrl()!, this.config.localLlmKey), model: paroleModele() } : undefined;
    let paroleTour = local ? undefined : parole;
    // La parole n'a pas répondu à temps : le modèle en ligne a pris le tour (la réponse le dit, champ `repli`).
    let repli = false;
    // Pourquoi le tour est passé en ligne (ligne `[temps]`, raison=) : la demande, ou la panne de la parole.
    let raisonEnLigne: RaisonEnLigne | undefined = aiguille ? "demande_lourde" : undefined;
    // Qui a dit la réponse : la maison (les mains seules, la parole) ou le modèle en ligne.
    let reponduLocal = false;

    // 0. A spoken sentence that names Igor after its opening may only talk
    // about it ("c'est Igor qui a éteint"): a small call decides, alongside
    // the memory loading below, before the main model is ever called.
    const addresseeStart = Date.now();
    const addressee =
      isVoice && !scope.isThread && !request.unattended && needsAddresseeCheck(message)
        ? checkAddressee((signal) => this.askAddressee(message, signal), request.signal)
        : undefined;
    let addresseeMs: number | undefined;

    // 1-3. Everything the prompt needs, read at once: none of these reads
    // depends on another, and run one after the other they cost a second
    // before the model was even called. In lean mode (llm/lean.ts) some are
    // skipped altogether.
    const lean = leanMode();
    const startedAt = Date.now();
    const timing: Record<string, number> = {};
    const timed = <T>(name: string, work: () => Promise<T> | T): Promise<T> =>
      Promise.resolve()
        .then(work)
        .finally(() => {
          timing[name] = Date.now() - startedAt;
        });
    // Lean: Assist reads its whole stored conversation instead of searching
    // it by meaning, and the morning briefing only its last messages.
    const historyWindow = local
      ? LOCAL_HISTORY
      : paroleTour
      ? Math.min(PAROLE_HISTORIQUE, scope.historyWindow)
      : !lean
      ? scope.historyWindow
      : effectiveConversationId === BRIEFING_THREAD_ID
        ? BRIEFING_HISTORY
        : scope.isThread
          ? scope.historyWindow
          : DEFAULT_MESSAGE_CAP;
    // Recall embeds the message on Mistral: not for a local request.
    const useRecall = (!lean || scope.isThread) && !local;
    const [facts, , scripts, storedHistory, recalled, liveStates] = await Promise.all([
      scope.facts
        ? timed("memory", () =>
            // Lean: by tag only; Shodh's proactive search took ≈ 420 ms.
            this.memory.getFactsWithinTokenLimit(scope.factBucket, this.config.memoryTokenLimit, lean ? undefined : message)
          )
        : [],
      timed("house", () => Promise.all([this.scanner.refreshIfStale(), this.topology.refreshIfStale()])),
      // The scripts it may run, with their fields: not in any entity's state.
      timed("scripts", () => this.ha.listScripts()).catch(() => []),
      timed("history", () => this.conversations.getConversationHistory(effectiveConversationId, historyWindow, userId)),
      useRecall
        ? timed("recall", () =>
            recallSemantically(this.config, this.conversations, userId, message, RECALL_LIMIT + historyWindow, scope.recall)
          )
        : [],
      // What is on or open right now (llm/live-state.ts).
      timed("live", () => this.ha.getEntities()).catch((error) => {
        console.warn(`[live-state] could not read the states: ${error instanceof Error ? error.message : error}`);
        return undefined;
      }),
    ]);
    const factContents = facts.map((f) => f.content);
    if (this.config.logLevel === "debug") {
      const approxTokens = Math.ceil(factContents.join(" ").length / 4);
      console.debug(
        `[recall] bucket=${scope.factBucket} factCount=${factContents.length} tokens=${approxTokens}`
      );
    }

    const scriptSection = formatScriptSection(scripts);
    // A local model fine-tuned on the house knows its rooms and lights; the
    // scripts' fields it still reads (train/local-dataset.ts builds the same).
    const tuned = Boolean(local) && this.config.localLlmTuned === true;
    // A device's turn is told nothing of the house beyond what its role reads: no map, no cheat sheet, no scripts.
    const deviceCheatSheet = request.fromDevice ? undefined : [this.scanner.hasProfiles() && !tuned ? this.scanner.formatCheatSheet() : undefined, scriptSection]
      .filter(Boolean)
      .join("\n\n") || undefined;
    const homeLayout = this.topology.hasLayout() && !tuned && !request.fromDevice ? this.topology.formatSection() : undefined;
    // The local model gets its own technical prompt (llm/local-protocol.ts),
    // never the persona: Igor is played by the online model, which speaks.
    const localPrompt = local
      ? buildLocalPrompt({ rules: this.config.localLlmPrompt, layout: homeLayout, cheatSheet: deviceCheatSheet, facts: factContents, withMemory: scope.facts, date: localDate(new Date()) })
      : undefined;
    const systemPrompt = localPrompt
      ? ""
      : buildSystemPromptText(factContents, written ? "thread" : isVoice, paroleTour ? [customPrompt?.trim(), consigneParole(!written)].filter(Boolean).join("\n\n") : customPrompt, deviceCheatSheet, homeLayout, language, this.config.ttsVoiceGender, scope.facts) +
        (request.situation ? `\n\n## Right now\n${request.situation}` : "") +
        (compositeur && situationEcran(request) ? `\n\n## The screen\n${situationEcran(request)}` : "");

    // Split the system prompt for prefix caching (#66 follow-up).
    //
    // Providers with automatic prompt caching (Mistral, OpenAI, OpenRouter)
    // reuse the longest UNCHANGED request prefix. buildSystemPromptText is
    // already ordered volatile-last, but that only helped inside the single
    // system message: it sat first in the payload, and its volatile tail
    // (timestamps) changed every turn — so the remembered facts, the semantic
    // recall and the whole conversation history after it never hit the
    // cache.
    //
    // Splitting at the "## Current Context:" marker fixes both ends:
    //   - messages[0] holds only the stable part — identity, instructions,
    //     home layout, device cheat sheet — which does not change between
    //     turns;
    //   - the volatile remainder (timestamps, remembered facts, semantic
    //     recall) becomes a second system message placed AFTER the history
    //     and immediately BEFORE the current user message, so it reads as
    //     "what is true right now" while the stable prefix AND the
    //     append-only history stay inside the cached region.
    // If the marker is ever missing (prompt format change), everything
    // falls back to the single-message shape, unchanged.
    const CACHE_MARKER = "\n\n## Current Context:";
    const markerIndex = systemPrompt.indexOf(CACHE_MARKER);
    const stableSystemPrompt = localPrompt ? localPrompt.stable : markerIndex === -1 ? systemPrompt : systemPrompt.slice(0, markerIndex);
    let volatileSystemPrompt = localPrompt ? localPrompt.volatile : markerIndex === -1 ? "" : systemPrompt.slice(markerIndex + 2);
    const messages: OpenAI.ChatCompletionMessageParam[] = [
      { role: "system", content: stableSystemPrompt },
    ];

    // A thread id is chosen by the caller, so only this user's own turns in
    // it are history; another user's thread under the same id stays theirs.
    const history = storedHistory.filter((msg) => msg.userId === userId);
    // The local model reads only the last exchange (the online one, which
    // answers, gets more): history is what it has to read again each time.
    const historyForModel = local ? history.slice(-LOCAL_PROMPT_HISTORY) : history;
    historyForModel.forEach((msg, index) => {
      // Files attached long ago keep only an excerpt (see files/extract.ts).
      const old = index < historyForModel.length - RECENT_FILE_MESSAGES;
      // Only the user's turns carry the time marker. Stamping the
      // assistant's own past replies taught the model to open its answers
      // with a recited "[09:12]" — it imitates its own history entries —
      // and an unstamped reply right after a stamped user turn is dated
      // already.
      const stamp = msg.role === "user" ? historyTimestamp(msg.createdAt) : "";
      // La voix entraînée a appris des historiques sans heure (train/parole-dataset.ts).
      const prefix = stamp && !(paroleTour && paroleEntrainee()) ? `[${stamp}] ` : "";
      const content = old ? shortenAttachedFiles(msg.content) : msg.content;
      messages.push({ role: msg.role, content: `${prefix}${content}` });
    });

    // Distant history, strictly by semantic similarity, never by keywords or
    // recency; what the history above already holds is not sent twice.
    const inHistory = new Set(history.map((msg) => msg.id));
    const semanticMessages = recalled
      .filter((msg) => !inHistory.has(msg.id))
      .slice(0, RECALL_LIMIT);
    if (semanticMessages.length > 0) {
      const semanticContext = "## Semantically relevant past conversations\n" +
        "These are retrieved by meaning similarity. They are past memories, NOT the present state of the home.\n" +
        "Never assume a device is still in a remembered state: always verify the current state via get_state or search_entities before acting.\n" +
        "The [time] markers on each entry say WHEN it was said; they are metadata, never part of the message itself — never copy them or start a reply with a timestamp.\n" +
        semanticMessages.map((msg) => {
          const t = historyTimestamp(msg.createdAt);
          return (t ? `[${t}] ` : "") + `[${msg.role}] ${msg.content.slice(0, 700)}`;
        }).join("\n");
      // Appended to the VOLATILE message, so the stable prefix above stays
      // cacheable.
      volatileSystemPrompt = volatileSystemPrompt
        ? `${volatileSystemPrompt}\n\n${semanticContext}`
        : semanticContext;
    }

    // What is on or open right now, read from Home Assistant (llm/live-state.ts).
    // Volatile, so it joins the message after the history.
    // Not for the local model: the list changes all the time, so it had to be
    // read again at every request and every minute (≈ 650 tokens, 8-12 s on
    // its card); it reads a state with get_state when a request needs it.
    const reach = request.fromDevice;
    const live = liveStates && !local ? formatLiveState(reach ? liveStates.filter((st) => reach.mayRead(st.entity_id)) : liveStates) : undefined;
    if (live) volatileSystemPrompt = volatileSystemPrompt ? `${volatileSystemPrompt}\n\n${live}` : live;

    // A spoken reply is short: said last, right before the person's words.
    const sentenceCap = isVoice && !written ? spokenSentenceCap(message) : undefined;
    if (sentenceCap !== undefined && !local) {
      volatileSystemPrompt = volatileSystemPrompt ? `${volatileSystemPrompt}\n\n${SPOKEN_LENGTH_REMINDER}` : SPOKEN_LENGTH_REMINDER;
    }

    // The volatile context goes after the history, right before the current
    // user message: everything before it is stable or append-only, so the
    // provider can cache it. Mid-conversation system messages are valid on
    // the OpenAI-compatible API (Mistral, OpenAI, OpenRouter and Ollama all
    // accept them), and models read them as current context.
    if (volatileSystemPrompt) {
      messages.push({ role: "system", content: volatileSystemPrompt });
    }
    // La voix entraînée (llm/parole-entrainee.ts) reçoit exactement ce qu'elle a vu à l'entraînement : la consigne
    // courte, le contexte du moment (date et souvenirs) et, plus bas, les outils raccourcis. Repliée en ligne, le tour
    // retrouve la consigne complète (`consigneComplete`).
    const entrainee = Boolean(paroleTour) && paroleEntrainee();
    const consigneComplete = entrainee ? { stable: stableSystemPrompt, volatile: volatileSystemPrompt } : undefined;
    // Depuis 0.96.0, une forme que tous les gabarits acceptent (Ministral : un seul message système, en premier, puis
    // personne et Igor en alternance) : l'historique alterné, et le contexte en tête de la demande (demandeAvecContexte).
    let contexteEntraine: string | undefined;
    if (entrainee) {
      const echanges = messages.slice(1).filter((m): m is { role: "user" | "assistant"; content: string } => (m.role === "user" || m.role === "assistant") && typeof m.content === "string");
      messages.length = 0;
      messages.push({ role: "system", content: CONSIGNE_PAROLE_ENTRAINEE }, ...historiqueAlterne(echanges));
      contexteEntraine = contexteParole({ maintenant: new Date(), fuseau: process.env.TZ || undefined, souvenirs: factContents, maison: sectionMaisonParole(), exemples: exemplesDuTour() });
    }

    const promptMode = written ? "thread" : isVoice ? "voice" : "text";
    const turnPolicy: TurnPolicy = { unattended: request.unattended === true, noMemory: !scope.facts, codeMode: request.codeMode, fromDevice: !!request.fromDevice, ecouteMusique: request.ecouteMusique === true, sante: !!santePour, notes: !!notesPour, agenda: !!notesPour, rentrer: !!notesPour, son: request.son === true, voiture: !!request.voiturePour, discussion: request.discussion === true, invite: request.invite === true };
    // The phone's tools: those its announced capacities allow, none without a phone (llm/phone-tools.ts).
    const allTools = withPhoneTools(
      // « C'est quoi cette chanson ? », comprise par l'IA : seulement au tour d'un appareil qui écoute.
      [...openAIToolsFor(promptMode, turnPolicy), ...toOpenAITools(outilsMusique(turnPolicy)), ...toOpenAITools(outilsSante(turnPolicy)), ...toOpenAITools(outilsNotes(turnPolicy)), ...toOpenAITools(outilsAgenda(turnPolicy)), ...toOpenAITools(outilsMontreRentrer(turnPolicy)), ...toOpenAITools(outilsPc(turnPolicy, notesPour)), ...toOpenAITools(outilsAutoradioDeezer(turnPolicy)), ...toOpenAITools(outilsMusiquesReconnues(turnPolicy)), ...toOpenAITools(outilsSon(turnPolicy)), ...toOpenAITools(outilsDiscussion(turnPolicy)), ...toOpenAITools(outilsMur(request, turnPolicy)), ...(compositeur ? toOpenAITools(outilsPieces(request, turnPolicy)) : [])],
      filterTools(phoneToolsFor(getPhoneAccess(), request.deviceId, userId), turnPolicy),
      (t) => (t.type === "function" ? t.function.name : ""),
      toOpenAITools
    );
    // The local model also hands the online one the memories a reply needs.
    const allowed = new Set(allTools.map((t) => (t.type === "function" ? t.function.name : "")));
    // La parole locale reçoit une consigne légère (llm/parole-locale.ts) ; repliée en ligne, le tour retrouve tout.
    let tools = local ? localToolList(scope.facts).filter((t) => t.type !== "function" || allowed.has(t.function.name) || t.function.name === SHARE_MEMORY) : paroleTour ? (entrainee ? outilsCourts(outilsParole(allTools)) : outilsParole(allTools)) : allTools;
    if (paroleTour && !request.prewarm) {
      console.log(ligneConsigne({ stable: entrainee ? CONSIGNE_PAROLE_ENTRAINEE : stableSystemPrompt, personnalite: entrainee ? undefined : customPrompt, maison: entrainee ? undefined : homeLayout, lumieres: entrainee ? undefined : deviceCheatSheet, outils: tools, historique: historyForModel.map((m) => m.content), contexte: entrainee ? contexteEntraine : volatileSystemPrompt }));
    }
    // A turn that may read the watch's health log (offered, called, or `santePour` set) is kept out of the
    // training data and the tablet's journal, like one that read the phone (llm/sante-outils.ts).
    const santeEnJeu = (): boolean =>
      !!santePour || tools.some((t) => t.type === "function" && isSanteOutil(t.function.name)) || toolsUsed.some(isSanteOutil) ||
      toolsUsed.some(isNotesOutil) || toolsUsed.some(isMusiquesReconnues);

    if (request.prewarm) {
      // Everything a spoken request sends before the person's words, read
      // now; a placeholder stands for the words, which the template needs.
      if (local) {
        const startedAt = Date.now();
        const response = await local.client.chat.completions.create(
          {
            model: local.model,
            messages: [...messages, { role: "user", content: "…" }],
            tools,
            max_tokens: 1,
          },
          request.signal ? { signal: request.signal } : undefined
        );
        const t = (response as { timings?: { prompt_n?: number; cache_n?: number } }).timings;
        if (t?.prompt_n) console.log(`[prewarm] read ${t.prompt_n} new tokens (${t.cache_n ?? 0} from cache) in ${Date.now() - startedAt}ms`);
      }
      return { response: "", toolsUsed: [], factsLearned: 0 };
    }

    // 4. Add current user message (multimodal when images are present)
    if (request.images && request.images.length > 0) {
      messages.push({
        role: "user",
        content: [
          { type: "text", text: message },
          ...request.images.map((url) => this.imagePart(url)),
        ],
      });
    } else {
      messages.push({ role: "user", content: contexteEntraine ? demandeAvecContexte(contexteEntraine, demandeAvecTheme(message)) : message });
    }
    const iDemande = messages.length - 1;

    if (addressee) {
      const verdict = await addressee;
      addresseeMs = Date.now() - addresseeStart;
      if (!verdict.forMe) {
        // Not said to Igor: nothing answered, spoken or kept.
        const usage = new UsageTally();
        usage.add(verdict.usage);
        console.log(`[addressee] not for Igor, main model not called: ${message.slice(0, 80)}`);
        return { response: "", toolsUsed, factsLearned: 0, notForMe: true, usage: { model: this.addresseeModel(), ...usage.totals() } };
      }
    }

    // Persist only the text to conversation history (images are ephemeral to this turn).
    let userMessageId: string | undefined;
    if (effectiveConversationId) {
      const messageId = this.conversations.storeMessage(effectiveConversationId, userId, "user", message);
      userMessageId = messageId;
      // Only recall reads these vectors: none in lean Assist, and a thread
      // needs this one only from its next turn on, so it is not waited for.
      if (!lean && !local) await rememberSemantically(this.config, this.conversations, messageId, message);
      else if (scope.isThread) void rememberSemantically(this.config, this.conversations, messageId, message);
    }

    // 5. Stream and handle tool call loop
    const modelStartedAt = Date.now();
    let firstTextAt = 0;
    events.onTurn?.();
    // One prompt-cache key per conversation style and memory bucket: those
    // decide the opening of the prompt, which is what the cache stores.
    const cacheKey = `igor:${promptMode}:${scope.factBucket}`;
    const turnUsage = new UsageTally();
    // A thread reasons first (Mistral Large 4's hybrid mode, THREAD_REASONING);
    // spoken answers never do: thinking only adds silence and output tokens.
    // A plain command or a quick state question goes to FAST_MODEL when one
    // is set (llm/model-router.ts), without reasoning; everything else stays
    // on the main model.
    // A model or thinking level picked in the panel wins over both.
    const fastModel =
      !local && !paroleTour && !lean && !request.model && this.config.fastModel && isSimpleRequest({ message, hasImages: Boolean(request.images?.length) })
        ? this.config.fastModel
        : undefined;
    // The model a failed call falls back to: none for the local one.
    const mainModel = local?.model ?? this.config.llmModel;
    let model = local ? local.model : paroleTour ? paroleTour.model : modeleEnLigne(request.model) ?? fastModel ?? this.config.llmModel;
    // An explicit reasoning level chosen in the panel wins. Otherwise,
    // threadReasoning is the ceiling and ordinary chat adapts down to avoid
    // paying for deep reasoning on greetings and straightforward questions.
    const threadEffort = written
      ? selectThreadReasoning(message, this.config.threadReasoning)
      : undefined;
    // The local server runs with thinking off (ear/tools/llm/install.sh).
    let effort = local || paroleTour ? undefined : request.reasoning
      ?? (fastModel
        ? "none"
        : written
          ? threadEffort
          : this.config.reasoningEffort ?? (isVoice ? "none" : undefined));
    if (fastModel) console.log(`[route] fast model ${fastModel} for: ${message.slice(0, 60)}`);
    if (local) {
      // What the local model has to read, part by part (≈ 3.5 characters a
      // token in French): the parts that make a request slow.
      const tok = (text: string | undefined) => Math.round((text?.length ?? 0) / 3.5);
      const historyText = history.map((m) => m.content).join("\n");
      console.log(
        `[route] local model ${local.model} for: ${message.slice(0, 60)}\n` +
          `[prompt] ≈ tokens: instructions+persona=${tok(stableSystemPrompt) - tok(homeLayout) - tok(deviceCheatSheet)} ` +
          `layout=${tok(homeLayout)} devices+scripts=${tok(deviceCheatSheet)} tools=${tok(JSON.stringify(tools))} ` +
          `history=${tok(historyText)} (${history.length} messages) live=${tok(live)} context=${tok(volatileSystemPrompt) - tok(live)}`
      );
    }
    let thinkingShown = false;
    // The text of the model turn being streamed, kept for the stop button:
    // what was already written stays in the thread.
    let turnText = "";
    const signal = request.signal;
    // An order's first answer is held back until it is known to have acted:
    // one that claims "c'est éteint" without calling a tool is thrown away
    // and asked again (below), and must not have been spoken already.
    // An order in words the verb list does not know is recognised by a model,
    // asked in parallel with the first answer so that it adds no wait when
    // the answer called a tool anyway (llm/order-check.ts).
    const knownOrder = isActionCommand(message);
    const lastReply = [...history].reverse().find((msg) => msg.role === "assistant")?.content;
    const orderCheck =
      !lean && !knownOrder && !request.images?.length && mayBeOrder(message)
        ? askIsOrder(local?.client ?? this.client, local?.model ?? this.config.fastModel ?? this.config.llmModel, message, lastReply, signal).catch((error) => {
            if (!signal?.aborted) console.warn(`[route] order check failed (${error instanceof Error ? error.message : error})`);
            return { order: false, usage: undefined };
          })
        : undefined;
    // The local model never speaks (the online one answers), so nothing of
    // it is held back or retried.
    let holding = !local && (knownOrder || orderCheck !== undefined);
    let held = "";
    // A "no" that comes in while the answer is still streaming lets it through
    // at once: only orders are held back.
    void orderCheck?.then((verdict) => {
      turnUsage.add(verdict.usage);
      if (!verdict.order && holding && !knownOrder) {
        holding = false;
        if (held) onChunk?.(held);
        held = "";
      }
    });
    // La garde de la personnalité (llm/personnalite.ts) : à la voix locale, seules partent des phrases finies et
    // saines ; recréée à chaque appel du modèle.
    let garde: GardeParole | undefined;
    let relancePersonnalite = false;
    const sink = (chunk: string) => {
      // La voix entraînée ne dit jamais une balise d'outil écrite en clair (sansBalises).
      if (paroleTour && contexteEntraine !== undefined) chunk = sansBalises(chunk);
      if (garde) chunk = garde.pousser(chunk);
      emettre(chunk);
    };
    const emettre = (chunk: string) => {
      if (!chunk) return;
      turnText += chunk;
      if (local) return;
      if (!firstTextAt && chunk.trim()) firstTextAt = Date.now();
      if (holding) held += chunk;
      else onChunk?.(chunk);
    };
    // What the online model says for the local one.
    const speak = (chunk: string) => {
      if (!firstTextAt && chunk.trim()) firstTextAt = Date.now();
      onChunk?.(chunk);
    };
    // The wall tablet's journal of a local turn: each step, on what, how long, where.
    const trace: TraceStep[] = [];
    let localModelMs = 0;
    // La parole rend le tour au modèle en ligne (son délai dépassé, ou la bascule de la voix entraînée) : toute la
    // consigne et tous les outils reviennent ; ce qu'elle a déjà fait reste dans les messages.
    // Les appels déjà faits dans ce tour : le même une deuxième fois, la voix entraînée passe la main (appelRepete).
    const appelsVus = new Set<string>();
    const versEnLigne = (): void => {
      paroleTour = undefined;
      tools = allTools;
      repli = true;
      if (consigneComplete) {
        // La demande retrouve ses mots seuls, et le contexte complet revient juste avant elle, comme pour tout tour en ligne.
        messages[0] = { role: "system", content: consigneComplete.stable };
        if (contexteEntraine && messages[iDemande]?.role === "user") {
          messages[iDemande] = { role: "user", content: message };
          if (consigneComplete.volatile) messages.splice(iDemande, 0, { role: "system", content: consigneComplete.volatile });
        }
        contexteEntraine = undefined;
      }
      model = this.config.llmModel;
      effort = written ? threadEffort : this.config.reasoningEffort ?? (isVoice ? "none" : undefined);
    };
    const call = async (forceAnswer: boolean, toolChoice?: "required") => {
      turnText = "";
      const callStart = Date.now();
      // Once the phone was read: no sending, no web, no lasting task for the rest of the turn (llm/phone-tools.ts).
      const outilsDe = () => (lecturePrivee || toolCtx.lecturePrivee ? toolsAfterPhoneRead(tools, (t) => (t.type === "function" ? t.function.name : "")) : tools);
      const callTools = outilsDe();
      const once = () =>
        this.streamCompletion(messages, isVoice, sink, forceAnswer, conversationId || effectiveConversationId, cacheKey, {
          // Read at each call: a fallback online gets the whole tool list back.
          tools: outilsDe(),
          effort,
          model,
          client: local?.client ?? paroleTour?.client,
          parole: Boolean(paroleTour),
          signal,
          toolChoice,
          isThread: written,
          maxSentences: local ? undefined : sentenceCap,
          onThinking: () => {
            if (thinkingShown) return;
            thinkingShown = true;
            events.onStatus?.("Réflexion…");
          },
        });
      // La personnalité de la voix locale : une réponse sans outil qui promet un geste, invente une vie ou annonce une
      // action non faite n'est pas dite ; la parole est redemandée une fois avec le rappel (décision du 21 décembre 2026).
      const garde_ = async (): Promise<Awaited<ReturnType<typeof once>>> => {
        garde = paroleTour && !written && !local ? new GardeParole() : undefined;
        const g = garde;
        let answer: Awaited<ReturnType<typeof once>>;
        try {
          answer = await once();
        } finally {
          garde = undefined;
        }
        if (!g || signal?.aborted) return g ? { ...answer, text: g.dit } : answer;
        // Une action annoncée après un outil déjà appelé dans ce tour a été faite : elle se dit.
        const fin = g.fin(answer.toolCalls.length > 0 || toolsUsed.length > 0);
        emettre(fin.aDire);
        if (!fin.bloque || answer.toolCalls.length > 0 || !paroleTour) return { ...answer, text: g.dit };
        // Un début déjà dit : la réponse s'arrête là (une relance le répéterait).
        if (g.dit.trim()) return { ...answer, text: g.dit };
        // Un ordre retenu : la reprise des ordres redemande déjà avec un outil obligatoire.
        if (fin.motif === "affirme" && holding) return { ...answer, text: "" };
        if (relancePersonnalite) {
          emettre(REPLI_PERSONNALITE);
          return { ...answer, text: REPLI_PERSONNALITE };
        }
        relancePersonnalite = true;
        console.log(`[parole] personnalité : réponse retenue (${fin.motif}), redemandée avec le rappel`);
        messages.push({ role: "assistant", content: answer.text }, { role: "user", content: RAPPEL_PERSONNALITE });
        let second: Awaited<ReturnType<typeof once>>;
        const g2 = new GardeParole();
        try {
          garde = g2;
          second = await once();
        } finally {
          garde = undefined;
          messages.splice(messages.length - 2, 2);
        }
        if (signal?.aborted) return { ...second, text: g2.dit };
        const fin2 = g2.fin(second.toolCalls.length > 0 || toolsUsed.length > 0);
        emettre(fin2.aDire);
        if (fin2.bloque && !g2.dit.trim() && !second.toolCalls.length) {
          emettre(REPLI_PERSONNALITE);
          return { ...second, text: REPLI_PERSONNALITE };
        }
        return { ...second, text: g2.dit };
      };
      try {
        const answer = await garde_();
        if (paroleTour) retenirParole(conversationId || effectiveConversationId || "assist", { client: paroleTour.client, modele: paroleTour.model, messages: [...messages], tools: callTools });
        if (local) localModelMs += Date.now() - callStart;
        return answer;
      } catch (error) {
        if (local) localModelMs += Date.now() - callStart;
        // A fast model that is misspelled or unavailable must not cost the
        // user an answer: fall back to the main model for the rest of the turn.
        if (local || (model === this.config.llmModel && !paroleTour) || signal?.aborted) throw error;
        if (paroleTour) {
          // Too slow on a long first reading: let it read the same request in the background, so the next one is fast.
          if (delaiDepasse(error)) {
            const demande = { client: paroleTour.client, modele: paroleTour.model, messages: [...messages], tools: callTools };
            retenirParole(conversationId || effectiveConversationId || "assist", demande);
            void rechaufferParole(demande);
          }
          raisonEnLigne = raisonDeRepli(error);
          versEnLigne();
        }
        console.warn(`[route] ${model} failed (${error instanceof Error ? error.message : error}); using ${this.config.llmModel}`);
        model = this.config.llmModel;
        effort = written ? threadEffort : this.config.reasoningEffort ?? (isVoice ? "none" : undefined);
        turnText = "";
        return once();
      }
    };
    let interrupted = false;
    let localDown = false;
    // What the local model did this turn, and the plain sentence for it when known.
    const localDone: DoneCall[] = [];
    // Ce que la voix entraînée a fait dans ce tour (sa fin muette : llm/parole-entrainee.ts, finMuette).
    const paroleFaits: DoneCall[] = [];
    let plainSentence: string | undefined;
    // The local model's line for the voice (llm/local-protocol.ts), from its last pass.
    let localTag: ReturnType<typeof readLocalTag>;
    // An order carried out without a word: not an empty answer.
    let localSilent = false;
    // What a silent order did, kept in the conversation though never said: the
    // next turn (and the online model reading the last exchanges) must see the
    // order answered, not a request left hanging that it then calls failed.
    let silentRecord = "";
    let result: Awaited<ReturnType<typeof call>>;
    try {
      // Une question d'actualités, de bourse ou de recherche : la parole n'a d'abord que cet outil, et doit l'appeler
      // (sinon elle répond de mémoire et invente). Repliée en ligne, le tour a retrouvé tous ses outils.
      const source = paroleTour ? sourceDemandee(message) : undefined;
      const outilsTour = tools;
      const seulOutil = source ? tools.filter((t) => t.type === "function" && t.function.name === source) : [];
      if (seulOutil.length) {
        tools = seulOutil;
        console.log(`[parole] lecture obligée : ${source}`);
      }
      try {
        result = await call(false, seulOutil.length ? "required" : undefined);
      } finally {
        if (seulOutil.length && tools === seulOutil) tools = outilsTour;
      }
      turnUsage.add(result.usage);
      if (holding) {
        holding = false;
        let order = knownOrder;
        if (result.toolCalls.length === 0 && !order && orderCheck) {
          order = (await orderCheck).order;
        }
        if (result.toolCalls.length === 0 && order) {
          // "C'est fait" without doing it: small models do this on plain
          // commands. Ask again on the main model, which must call a tool.
          console.warn(`[route] ${model} answered a command without acting; asking ${mainModel} with a required tool call`);
          const firstModel = model;
          const first = result;
          model = mainModel;
          try {
            result = await call(false, "required");
            turnUsage.add(result.usage);
          } catch (error) {
            if (signal?.aborted) throw error;
            // An endpoint that refuses tool_choice "required": keep the first answer.
            console.warn(`[route] retry failed (${error instanceof Error ? error.message : error}); keeping the first answer`);
            model = firstModel;
            result = first;
            if (held) onChunk?.(held);
          }
        } else if (held) {
          onChunk?.(held);
        }
        held = "";
      }

      let iterations = 0;
      // Run whatever tool calls arrived, whatever the finish_reason says: some
      // OpenAI-compatible endpoints report "stop" on a turn that calls tools.
      while (result.toolCalls.length > 0) {
        if (signal?.aborted) throw new Error("aborted");
        iterations++;
        if (local) localTag = readLocalTag(result.text) ?? localTag;

        // Add assistant message with tool calls
        messages.push({
          role: "assistant",
          content: result.text || null,
          tool_calls: result.toolCalls,
        });

        // The batch is known and nothing has run yet: this is the one moment to
        // warn the person waiting that it will take a while. If the model wrote
        // a sentence of its own before the calls, that sentence has already been
        // streamed and is the warning; otherwise the server's own goes out.
        if (!announced) {
          const heads = describeLongBatch(
            result.toolCalls.map((tc) => ({ name: tc.function.name, args: parseArgs(tc) }))
          );
          if (heads) {
            announced = true;
            if (result.text.trim() === "") events.onStatus?.(heads);
          }
        }

        // A private read anywhere in the batch (the phone, the health log) withholds sending for the
        // whole batch: calls run in parallel, so one listed before the read must not slip through.
        if (result.toolCalls.some((tc) => isSanteOutil(tc.function.name) || NOTES_LECTURES.has(tc.function.name) || isMusiquesReconnues(tc.function.name) || phoneReads(tc.function.name, parseArgs(tc)))) lecturePrivee = toolCtx.lecturePrivee = true;

        // Execute all tool calls in parallel
        const done: DoneCall[] = [];
        const toolPromises = result.toolCalls.map(async (tc: FunctionToolCall) => {
          toolsUsed.push(tc.function.name);

          // Cheap models sometimes emit truncated or non-JSON arguments. Hand that
          // back as a tool error the model can recover from — throwing here would
          // reject the whole Promise.all and fail the user's request outright.
          let args: Record<string, unknown>;
          try {
            args = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
          } catch {
            console.warn(
              `[tool] ${tc.function.name} got unparseable arguments: ${tc.function.arguments}`
            );
            return {
              role: "tool" as const,
              tool_call_id: tc.id,
              content: JSON.stringify({
                error:
                  `Arguments for ${tc.function.name} were not valid JSON and could not be read. ` +
                  `Call the tool again with valid JSON arguments.`,
              }),
            };
          }

          const toolStart = Date.now();
          const toolResult = local && tc.function.name === SHARE_MEMORY
            ? shareMemory(args.facts, factContents)
            : await handleToolCall(this.ha, tc.function.name, args, toolCtx);
          if (local && tc.function.name !== SHARE_MEMORY) {
            const failed = Boolean(toolResult && typeof toolResult === "object" && "error" in (toolResult as object));
            trace.push({ step: "ha", detail: traceDetail(tc.function.name, args) + (failed ? " · échec" : ""), ms: Date.now() - toolStart, where: "local" });
          }
          done.push({ name: tc.function.name, input: args, result: toolResult });
          const failed =
            toolResult && typeof toolResult === "object" && "error" in (toolResult as object);
          events.onTool?.({
            name: tc.function.name,
            args,
            ms: Date.now() - toolStart,
            ...(failed ? { error: true } : {}),
            ...(isPhoneTool(tc.function.name) ? {} : { result: JSON.stringify(toolResult).slice(0, 2000) }),
          });
          return {
            role: "tool" as const,
            tool_call_id: tc.id,
            // Compact: indentation is whitespace the model reads and is billed
            // for, on every later call of the loop.
            content: JSON.stringify(toolResult),
          };
        });

        const toolResults = await Promise.all(toolPromises);
        messages.push(...toolResults);

        if (!local) paroleFaits.push(...done);
        // La voix entraînée bute (un appareil introuvable, un outil en échec) : le modèle en ligne reprend le tour
        // tout de suite, avec ce qui est déjà fait, avant qu'elle n'ait rien dit (décision du 16 décembre 2026).
        if (!local && paroleTour && entrainee && this.config.llmModel) {
          const raison = raisonDeBascule(done) ?? appelRepete(done, appelsVus);
          if (raison) {
            console.log(`[parole] bascule en ligne : ${raison}`);
            raisonEnLigne = "bascule";
            versEnLigne();
          }
        }
        // A plain order on the local model: Home Assistant said what changed.
        // The online model words it as Igor from that alone ("Lumière salon
        // allumée."), with no second pass on the local one; the plain
        // sentence is said if it does not answer in time.
        if (local) {
          localDone.push(...done);
          // The local model reads results again only when a second action
          // depends on them; otherwise (a web search, a state, a contact, an
          // order) they go straight to the online model, which answers.
          if (done.length === result.toolCalls.length && !needsLocalFollowUp(done, Boolean(readLocalTag(result.text)))) {
            plainSentence = actionSentence(done);
            result = { text: "", finishReason: "stop", toolCalls: [], usage: undefined };
            break;
          }
        }

        // Continue streaming. Voice gets a hard cap: on the final allowed
        // iteration, disable tool calling so the model has to answer in words
        // rather than loop again. A chat panel thread runs unlimited rounds.
        const forceAnswer = (!written || !!request.fromDevice) && iterations >= MAX_TOOL_ITERATIONS;
        if (forceAnswer) {
          console.warn(
            `[llm] tool loop hit ${MAX_TOOL_ITERATIONS} iterations — forcing a final answer`
          );
        }
        events.onTurn?.();
        result = await call(forceAnswer);
        turnUsage.add(result.usage);
        if (forceAnswer) break;
      }
      // The local model acts and reads, then its line says whether Igor
      // speaks and why (llm/local-protocol.ts). The online model, which plays
      // Igor, gets only a terse brief: the tag, what was done and read, the
      // person's words, and the last exchanges; never the home's layout,
      // live state, memory or contacts beyond what the brief carries.
      if (local) {
        localTag = readLocalTag(result.text) ?? localTag;
        // A failure or a confirmation to ask is always said. Without a line:
        // a known order is done, a read is answered, anything else is talk.
        let tag: LocalTag = needsWord(localDone) ?? localTag?.tag ?? (localDone.length ? (plainSentence ? "silence" : "rep") : "libre");
        // "-" with nothing done means the person asked something: Igor answers.
        if (tag === "silence" && localDone.length === 0) tag = "libre";
        // Kept on the house's disk to train the local model on real requests (train/turn-log.ts);
        // never a turn that read the phone or may read the health log: its words and answer are the owner's alone.
        if (!lecturePrivee && !toolCtx.lecturePrivee && !santeEnJeu()) this.turnLog?.record({
          words: message,
          history: history
            .slice(-LOCAL_PROMPT_HISTORY)
            .filter((m) => m.role === "user" || m.role === "assistant")
            .map((m) => ({ role: m.role as "user" | "assistant", content: m.content, ...(m.role === "user" && historyTimestamp(m.createdAt) ? { time: historyTimestamp(m.createdAt) } : {}) })),
          calls: localDone.map((d) => ({ name: d.name, args: phoneArgsForLog(d.name, d.input), ok: !needsWord([d]) })),
          line: tag === "silence" ? "-" : `>${tag}`,
          passes: iterations,
        });
        const orderReply = this.config.localOrderReply ?? "silent";
        if (tag === "silence" && orderReply === "online") tag = "dire";
        if (tag === "silence") {
          const said = orderReply === "sentence" && plainSentence ? plainSentence : "";
          console.log(`[route] done locally, nothing for ${this.config.llmModel}${said ? `; said: ${said}` : ""}`);
          if (said) speak(said);
          reponduLocal = true;
          localSilent = !said;
          if (localSilent) silentRecord = plainSentence ?? "C'est fait.";
          trace.push({ step: "en ligne", detail: said ? "rien envoyé · phrase dite sur place" : "rien envoyé · ligne « - »", where: "none" });
          result = { text: said, finishReason: "stop", toolCalls: [], usage: undefined };
        } else {
          const brief = onlineBrief(tag, localTag?.note, localDone, message);
          console.log(`[route] local → ${this.config.llmModel}: ${lecturePrivee || santeEnJeu() ? `>${tag} (lecture privée : non journalisé)` : brief.replace(/\n/g, " | ").slice(0, 400)}`);
          const onlineStart = Date.now();
          const reply = await this.askOnline({
            instructions: ONLINE_BRIEF_INSTRUCTIONS,
            content: [
              ...history.slice(-LOCAL_HISTORY).map((m) => ({ role: m.role, content: m.content }) as OpenAI.ChatCompletionMessageParam),
              { role: "user", content: brief },
            ],
            persona: this.onlinePersona(customPrompt),
            isVoice,
            maxSentences: sentenceCap,
            onChunk: speak,
            signal,
            fallback: plainSentence ?? GENERAL_UNAVAILABLE,
            timeoutMs: tag === "dire" && plainSentence ? DONE_TIMEOUT_MS : undefined,
            toolCtx,
            ...(parole ? { parole } : {}),
          });
          turnUsage.add(reply.usage);
          if (reply.repli) {
            repli = true;
            raisonEnLigne ??= "delai";
          }
          if (reply.parole) reponduLocal = true;
          trace.push(reply.parole
            ? { step: "parole", detail: `${parole!.model} · ligne « >${tag} »`, ms: Date.now() - onlineStart, where: "local" }
            : { step: "mistral", detail: `${this.answerModel(isVoice)} · ligne « >${tag} »${reply.repli ? " · repli" : ""}`, ms: Date.now() - onlineStart, where: "online" });
          result = { text: reply.text, finishReason: "stop", toolCalls: [], usage: undefined };
        }
      }
      // A thread reply that reached the output cap goes on by itself, as one
      // message: a long table or text must not stop halfway.
      for (let more = 0; written && more < THREAD_CONTINUATIONS; more++) {
        if (result.finishReason !== "length" || result.toolCalls.length || !result.text.trim()) break;
        const sofar = result.text;
        console.log(`[llm] thread reply hit the output cap after ${sofar.length} characters; continuing (${more + 1}/${THREAD_CONTINUATIONS})`);
        messages.push({ role: "assistant", content: sofar }, { role: "user", content: CONTINUE_INSTRUCTION });
        const next = await call(true);
        turnUsage.add(next.usage);
        result = { ...next, text: sofar + next.text };
      }
    } catch (error) {
      if (!signal?.aborted && !local) throw error;
      if (!signal?.aborted) {
        // The local model did not answer. Never the cloud model instead: that
        // is the point of having one.
        console.warn(`[llm] local model ${local!.model} did not answer (${error instanceof Error ? error.message : error})`);
        localDown = true;
        reponduLocal = true;
        result = { text: LOCAL_UNAVAILABLE, finishReason: "stop", toolCalls: [], usage: undefined };
        onChunk?.(LOCAL_UNAVAILABLE);
      } else {
        // Stopped by the user: keep what this turn had written.
        interrupted = true;
        result = { text: turnText, finishReason: null, toolCalls: [], usage: undefined };
        console.log(`[llm] stopped by the user after ${turnText.length} characters`);
      }
    }

    // The always-on microphone sent a sentence that talked about Igor, not to
    // it, and the model said so (NOT_FOR_ME): no answer at all, and nothing
    // of it kept, so the room's conversation does not become Igor's.
    if (result.silent && result.toolCalls.length === 0 && !interrupted) {
      if (effectiveConversationId && userMessageId) {
        await this.conversations.deleteMessagesFrom?.(effectiveConversationId, userId, userMessageId);
      }
      console.log(`[usage] ${promptMode} ${turnUsage.describe()} not addressed, silent model=${model}`);
      return { response: "", toolsUsed, factsLearned: 0, notForMe: true, usage: { model, ...turnUsage.totals() } };
    }

    // Files the tools produced (charts, images) that the answer does not
    // show yet go after it, streamed like the rest, and stored with it.
    // La voix entraînée qui n'a rien dit (0.94.2) : un ordre bien fait se tait, la puce suffit ; un échec, une
    // confirmation ou un silence sans rien fait se disent toujours.
    if (!local && paroleTour && entrainee && !interrupted && sansBalises(result.text).trim() === "") {
      const fin = finMuette(paroleFaits, actionSentence(paroleFaits), Boolean(toolCtx.actions?.length));
      if (fin.silence) {
        localSilent = true;
        silentRecord = fin.trace;
        console.log(`[parole] ordre fait, rien à dire`);
      } else {
        speak(fin.phrase);
        result = { ...result, text: fin.phrase };
      }
    }
    // Only in a thread: a spoken answer would read the link out loud.
    const extraMedia = scope.isThread && !interrupted ? missingAttachments(result.text, toolCtx.attachments) : "";
    if (extraMedia) onChunk?.(extraMedia);
    // A phone action waiting for a yes: its exact preview is always in the answer (llm/phone-tools.ts).
    const extraPreview = interrupted ? "" : missingPhonePreview(result.text + extraMedia, toolCtx.phonePreviews);
    if (extraPreview) onChunk?.(extraPreview);
    const responseText = interrupted
      ? `${result.text.trimEnd()}${result.text.trim() ? "\n\n" : ""}*[Réponse interrompue]*`
      : result.text + extraMedia + extraPreview;

    console.log(`[usage] ${promptMode} ${turnUsage.describe()} tools=${toolsUsed.length} model=${local ? `${local.model} (acts) + ${this.answerModel(isVoice)} (answers)` : model}`);
    console.log(
      `[timing] ${promptMode} ${Object.entries(timing).map(([k, v]) => `${k}=${v}ms`).join(" ")} ` +
        `model_start=${modelStartedAt - startedAt}ms first_text=${firstTextAt ? `${firstTextAt - startedAt}ms` : "none"} ` +
        `total=${Date.now() - startedAt}ms${lean ? " lean" : ""}`
    );
    if (!local && paroleTour) reponduLocal = true;
    const modeleTour: "local" | "en_ligne" = reponduLocal ? "local" : "en_ligne";
    // La mesure du temps (lot 2) : chaque tour dit, pour comparer avant et après le passage en local.
    if (!written && (isVoice || request.spoken === true)) console.log(ligneTemps(modeleTour, Date.now() - startedAt, repli, raisonEnLigne));

    // 6. Store assistant response
    if (effectiveConversationId && (responseText || silentRecord)) {
      const stored = this.conversations.storeMessage(effectiveConversationId, userId, "assistant", responseText || silentRecord);
      if (toolCtx.actions?.length) void this.conversations.setMessageActions?.(stored, toolCtx.actions);
    }

    // 7. Extract and store facts (fire-and-forget). Memories a forget_memory
    // call touched this turn are filtered out of the extraction so they can't
    // be re-learned from the "forget that X" transcript.
    // A device's turn writes no memory: what a stolen phone says must not steer a later turn. Sauf un tour dit du
    // propriétaire dans la mémoire commune (C7, llm/device-ask.ts) ; jamais un tour d'invité.
    // Nor a turn that used the phone: what was read there is never learned (llm/phone-tools.ts).
    if (!interrupted && !localDown && scope.facts && (!request.fromDevice || request.memoireCommune === true) && request.invite !== true && !toolsUsed.some((t) => isPhoneTool(t) || t === "find_contact" || isSanteOutil(t) || isNotesOutil(t) || isAgendaOutil(t) || isMontreRentrer(t) || isOutilPc(t) || isAutoradioDeezer(t) || isMusiquesReconnues(t) || estMoment(t))) {
      extractAndStoreFacts(
        this.memory,
        local?.extractor ?? this.extractor,
        scope.factBucket,
        message,
        responseText,
        toolCtx.forgetTargets,
        // D'où vient le tour : l'origine des faits appris (page « Mémoire », memory/origine.ts).
        { conversationId: effectiveConversationId, isVoice: request.isVoice, messageId: userMessageId, ...(request.porte ? { porte: request.porte } : {}) }
      ).catch((err) => console.error("Fact extraction failed:", err));
    }

    // 8. If the model produced no usable response, attach a structured error
    // so the HA integration can surface a useful hint instead of the generic
    // "I received your request but got no response." fallback. The `finish_reason`
    // from the final stream tells us which diagnostic applies.
    // An order carried out without a word (the local model's "-") is not an empty answer.
    const error = responseText === "" && result.toolCalls.length === 0 && !localSilent
      ? this.classifyEmptyResponse(result.finishReason, result.usage)
      : undefined;

    // A reply that ran out of room but did write something is the *common* case,
    // and it used to be delivered silently: the integration returns the text
    // whenever there is any, so `error` never reached the reader and a sentence
    // stopping in the middle looked like the assistant's own choice. Say so in
    // the reply itself, which is the only channel every caller shares.
    const truncated = result.finishReason === "length" && responseText !== "";
    const response = truncated
      ? responseText + (isVoice ? VOICE_TRUNCATION_NOTICE : TRUNCATION_NOTICE)
      : responseText;

    // Les pièces du tour (llm/pieces-outils.ts) : une composition relue, ou rien.
    const composition = compositeur && !interrupted ? await compositeur.finir(response).catch(() => undefined) : undefined;

    // Un tour d'invité (site/maison/) : sa phrase reste au journal de la voix (décision de l'utilisateur), sous `invite`,
    // qu'il soit répondu par le modèle local ou en ligne ; sa conversation, elle, est effacée 20 min après.
    if (((local && trace.length) || request.invite === true) && !interrupted) {
      this.journal?.record({
        user: request.invite === true ? "invite" : userId,
        words: message,
        answer: lecturePrivee || toolCtx.lecturePrivee || santeEnJeu() ? "(réponse avec une lecture privée, téléphone ou carnet de santé : non gardée)" : response,
        ...(localSilent && response === "" ? { silent: true } : {}),
        done: (toolCtx.actions ?? []).map((a) => a.label),
        trace: local && trace.length ? this.fullTrace(trace, local.model, localModelMs, addresseeMs) : [],
      });
    }

    return {
      response,
      toolsUsed,
      ...(toolCtx.actions?.length ? { actions: toolCtx.actions } : {}),
      factsLearned: 0,
      ...(error && !interrupted ? { error } : {}),
      usage: { model, ...turnUsage.totals() },
      ...(interrupted ? { interrupted: true } : {}),
      ...(localSilent && response === "" ? { silent: true } : {}),
      ...(local && trace.length ? { trace: this.fullTrace(trace, local.model, localModelMs, addresseeMs) } : {}),
      ...(composition ? { composition } : {}),
      modele: modeleTour,
      ...(repli ? { repli: true } : {}),
      ...(aiguille ? { aiguille: true } : {}),
    };
  }

  private classifyEmptyResponse(
    finishReason: string | null,
    usage?: TokenUsage
  ): ChatError {
    if (finishReason === "length") {
      // The output cap covers hidden reasoning as well as the visible answer, so
      // a reasoning-heavy turn can exhaust it without writing a single word.
      // That needs different advice from a prompt being too large, and the two
      // are only distinguishable from the reported token counts. This used to be
      // decided by which spelling of the cap parameter the model accepted, which
      // told us nothing on providers that accept both.
      const hint = spentBudgetOnReasoning(usage)
        ? "Igor ran out of room before it could write the answer. The model " +
          "spent this turn's budget working the problem out and had none left " +
          "for the reply. A shorter time range, or fewer sensors in one " +
          "question, will usually get it through."
        : "Igor ran out of room before it could finish the answer. A shorter " +
          "time range, or fewer sensors in one question, will usually get it " +
          "through.";
      return { code: "MAX_TOKENS_TRUNCATED", hint };
    }
    if (finishReason === "content_filter") {
      return {
        code: "CONTENT_FILTERED",
        hint:
          "The provider blocked the response (content filter). " +
          "If this happens on benign smart-home commands, try a different model.",
      };
    }
    return {
      code: "EMPTY_CONTENT",
      hint:
        "The model returned no text and no tool calls. " +
        "If you're routing through an OpenAI-compatible shim/proxy, verify it streams " +
        "OpenAI-format SSE chunks. For local models, ensure the model emits a final " +
        "answer rather than just thinking. For the fact extractor specifically, set " +
        "OPENAI_RESPONSE_FORMAT=json_object on picky providers (e.g. some Ollama models).",
    };
  }


  /** Ceiling on one reply; see WRITTEN_OUTPUT_CAP for why it is what it is. */
  private maxOutputTokens(isVoice: boolean, reasoningThread = false): number {
    if (this.config.maxOutputTokens) return this.config.maxOutputTokens;
    if (isVoice) return VOICE_OUTPUT_CAP;
    return reasoningThread ? THREAD_REASONING_OUTPUT_CAP : WRITTEN_OUTPUT_CAP;
  }

  /** True when the endpoint is OpenRouter, where its own request fields apply. */
  private isOpenRouter(): boolean {
    return /openrouter\.ai/i.test(this.config.openaiBaseUrl ?? "");
  }

  /**
   * One image of a user message. OpenAI's shape is an object with a `detail`
   * hint ("low" keeps routine camera snapshots cheap). Mistral documents
   * `image_url` as a plain string and rejects fields it does not know, so it
   * gets the URL (or data URL) alone.
   */
  private imagePart(url: string): OpenAI.ChatCompletionContentPartImage {
    if (this.isMistral()) {
      return { type: "image_url", image_url: url } as unknown as OpenAI.ChatCompletionContentPartImage;
    }
    return { type: "image_url", image_url: { url, detail: "low" } };
  }

  /** The small model that tells a sentence said to Igor from one about it. */
  private addresseeModel(): string {
    return this.config.extractionModel ?? this.config.fastModel ?? this.config.llmModel;
  }

  private async askAddressee(
    message: string,
    signal: AbortSignal,
    local?: { client: OpenAI; model: string }
  ): Promise<{ text: string; usage?: TokenUsage }> {
    const response = await (local?.client ?? this.client).chat.completions.create(
      {
        model: local?.model ?? this.addresseeModel(),
        temperature: 0,
        max_tokens: 16,
        // JSON mode (Mistral, llama.cpp): the reply can only be the verdict.
        ...(local || this.isMistral() ? { response_format: { type: "json_object" as const } } : {}),
        messages: [
          { role: "system", content: ADDRESSEE_INSTRUCTIONS },
          { role: "user", content: addresseeQuestion(message) },
        ],
      },
      { signal }
    );
    return { text: response.choices[0]?.message?.content ?? "", usage: readUsage(response.usage) };
  }

  /**
   * The main (online) model's spoken reply for the local model, from Igor's
   * persona and the messages given (the person's words, the last exchanges,
   * what was done or read), never the home's layout, live state, memory or
   * contact list. Streamed as the reply. Never throws but on a stop: past
   * `timeoutMs`, or on a failure before any word, `fallback` is said instead.
   */
  private async askOnline(opts: {
    instructions: string;
    /** One message from the person, or the exchanges ending with it. */
    content: string | OpenAI.ChatCompletionMessageParam[];
    persona: string | undefined;
    isVoice: boolean;
    maxSentences: number | undefined;
    onChunk: StreamCallback | undefined;
    signal: AbortSignal | undefined;
    fallback: string;
    timeoutMs?: number;
    /** For the web search the online model may run. */
    toolCtx?: ToolContext;
    /** La parole locale (llm/parole-locale.ts) : elle répond d'abord ; muette à temps, le modèle en ligne (repli). */
    parole?: { client: OpenAI; model: string };
  }): Promise<{ text: string; usage?: TokenUsage; parole?: true; repli?: true }> {
    const { isVoice, signal, fallback, parole } = opts;
    const model = parole ? parole.model : this.answerModel(isVoice);
    // Without today's date it took "cette année" for the year it was trained
    // in, and searched the web for the wrong one.
    const now = `Date et heure actuelles : ${formatDateTimeWithOffset().display}.`;
    const system = [opts.persona?.trim(), parole ? consigneParole(true) : "", opts.instructions, sectionMaison(), now].filter(Boolean).join("\n\n");
    const controller = new AbortController();
    let expired = false;
    const stop = () => controller.abort();
    signal?.addEventListener("abort", stop, { once: true });
    let timer = opts.timeoutMs ? setTimeout(() => { expired = true; stop(); }, opts.timeoutMs) : undefined;
    let text = "";
    const say = (chunk: string) => {
      text += chunk;
      opts.onChunk?.(chunk);
    };
    const usage = new UsageTally();
    // It searches the web itself when its own knowledge is not enough (news,
    // anything recent): only the query leaves, as with any web search.
    // Never once the turn read the phone: the brief carries what was read.
    // La parole a aussi les sources d'Igor (actualités, bourse, lecture d'un article), comme un tour d'appareil.
    const allowed: ReadonlySet<string> = parole ? PAROLE_OUTILS_BREF : new Set(["web_search"]);
    const webTools = (parole || process.env.MISTRAL_API_KEY) && !opts.toolCtx?.lecturePrivee
      ? openAIToolsFor("voice").filter((t) => t.type === "function" && allowed.has(t.function.name))
      : [];
    const messages: OpenAI.ChatCompletionMessageParam[] = [
      { role: "system", content: system },
      ...(typeof opts.content === "string" ? [{ role: "user" as const, content: opts.content }] : opts.content),
    ];
    const ask = (noTools: boolean) =>
      this.streamCompletion(messages, isVoice, say, noTools, undefined, undefined, {
        // Kept on the follow-up call too (the history holds the search call);
        // noTools forbids a second search.
        tools: webTools,
        effort: parole ? undefined : "none",
        model,
        ...(parole ? { client: parole.client, parole: true } : {}),
        signal: controller.signal,
        maxSentences: opts.maxSentences,
      });
    try {
      let result = await ask(false);
      usage.add(result.usage);
      if (result.toolCalls.length && !text.trim()) {
        // A search takes its time: the plain sentence no longer replaces it.
        if (timer) clearTimeout(timer);
        timer = undefined;
        messages.push({ role: "assistant", content: result.text || null, tool_calls: result.toolCalls });
        for (const tc of result.toolCalls) {
          const found = allowed.has(tc.function.name) && opts.toolCtx
            ? await handleToolCall(this.ha, tc.function.name, parseArgs(tc), opts.toolCtx)
            : { error: `Only ${[...allowed].join(", ")} available here.` };
          console.log(`[route] ${model} called ${tc.function.name}: ${String(parseArgs(tc).query ?? "").slice(0, 80)}`);
          messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(found) });
        }
        result = await ask(true);
        usage.add(result.usage);
      }
      if (text.trim()) return { text, usage: usage.totals(), ...(parole ? { parole: true as const } : {}) };
      throw new Error("empty reply");
    } catch (error) {
      if (signal?.aborted) throw error;
      console.warn(`[route] ${model} did not answer for the local model (${error instanceof Error ? error.message : error})`);
      if (text) return { text, ...(parole ? { parole: true as const } : {}) };
      if (parole && !expired) {
        // La parole est muette : le modèle en ligne répond, et la réponse le dit (champ, pas une phrase).
        if (timer) clearTimeout(timer);
        timer = undefined;
        const online = await this.askOnline({ ...opts, parole: undefined });
        return { ...online, repli: true };
      }
      opts.onChunk?.(fallback);
      return { text: fallback };
    } finally {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
    }
  }

  /** The journal as the tablet shows it: the addressee check and the local
   *  model's own time first, then its calls and the route it chose. */
  private fullTrace(steps: TraceStep[], localModel: string, modelMs: number, addresseeMs?: number): TraceStep[] {
    const head: TraceStep[] = [];
    if (addresseeMs !== undefined) head.push({ step: "destinataire", detail: `${this.addresseeModel()} · pour Igor`, ms: addresseeMs, where: "online" });
    head.push({ step: "local", detail: localModel, ms: modelMs, where: "local" });
    return [...head, ...steps].slice(0, 12);
  }

  /** The online model that words the local model's replies: a faster one
   *  for spoken replies when voice_reply_model is set, else the main one. */
  private answerModel(isVoice: boolean): string {
    return (isVoice && this.config.voiceReplyModel) || this.config.llmModel;
  }

  /**
   * The persona the online model gets for the local model's replies: the
   * owner's common one (custom_prompt) and a line of spoken style, not the
   * voice part, whose rules are for acting, which the local model does.
   */
  private onlinePersona(requestPersona: string | undefined): string | undefined {
    const common = this.config.customPrompt?.trim() || requestPersona?.trim();
    return common ? `${common}\n\n${ONLINE_SPOKEN_STYLE}` : ONLINE_SPOKEN_STYLE;
  }

  /** Mistral rejects stream_options on its OpenAI-compatible chat endpoint. */
  private isMistral(): boolean {
    return /api\.mistral\.ai/i.test(this.config.openaiBaseUrl ?? "");
  }

  private async streamCompletion(
    messages: OpenAI.ChatCompletionMessageParam[],
    isVoice: boolean,
    onChunk?: StreamCallback,
    disableTools = false,
    sessionId?: string,
    cacheKey?: string,
    opts: {
      tools?: OpenAI.ChatCompletionTool[];
      effort?: ReasoningEffort;
      model?: string;
      /** Another endpoint than the configured one (the local model). */
      client?: OpenAI;
      /** That endpoint is the local speech model (llm/parole-locale.ts): it answers, so no tool-call cap. */
      parole?: boolean;
      signal?: AbortSignal;
      isThread?: boolean;
      /** Spoken replies: the most whole sentences read out (llm/lean.ts). */
      maxSentences?: number;
      onThinking?: () => void;
      /** "required": the model must call a tool on this call. */
      toolChoice?: "required";
    } = {}
  ): Promise<{
    text: string;
    finishReason: string | null;
    toolCalls: FunctionToolCall[];
    usage?: TokenUsage;
    /** The model answered NOT_FOR_ME: the sentence was not said to it. */
    silent?: boolean;
  }> {
    const effort = "effort" in opts ? opts.effort : this.config.reasoningEffort ?? (isVoice ? "none" : undefined);
    const model = opts.model ?? this.config.llmModel;
    // The local model writes tool calls, not answers: a small cap keeps a
    // model that starts talking from costing seconds.
    const cap = opts.client && !opts.parole ? LOCAL_OUTPUT_CAP : this.maxOutputTokens(isVoice, Boolean(opts.isThread));
    const tools = opts.tools ?? openAIToolsFor(isVoice ? "voice" : "text");
    const startedAt = Date.now();
    const client = opts.client ?? this.client;
    const mistral = /api\.mistral\.ai/i.test(client.baseURL);
    // The local speech model must say its first word in time: llama.cpp answers the headers at once, then reads the
    // whole prompt (about a minute the first time), so the client's own delay never fires. Silent too long: abandon,
    // the caller falls back online and lets it finish reading in the background (llm/parole-locale.ts).
    const premierMot = opts.parole ? new AbortController() : undefined;
    let minuterie = premierMot ? setTimeout(() => premierMot.abort(), PAROLE_DELAI_MS) : undefined;
    const arreter = () => {
      if (minuterie) clearTimeout(minuterie);
      minuterie = undefined;
    };
    const muette = (e: unknown) => (premierMot?.signal.aborted && !opts.signal?.aborted ? new Error("parole: timed out before the first word") : e);
    const callSignal = premierMot ? (opts.signal ? AbortSignal.any([opts.signal, premierMot.signal]) : premierMot.signal) : opts.signal;
    const stream = await withTokenCap(model, cap, (capParam) =>
      withReasoningEffort(
        model,
        // Chosen by chat(): high in a thread by default, none for voice, the
        // configured REASONING_EFFORT otherwise. A model that refuses the
        // parameter stops getting it.
        effort,
        (reasoning) =>
          withPromptCacheKey(model, cacheKey, (cache) =>
          client.chat.completions.create({
            model: model,
            ...(opts.client ? (opts.parole ? PAROLE_SAMPLING : LOCAL_SAMPLING) : {}),
            ...capParam,
            ...reasoning,
            ...cache,
            messages,
            ...(tools.length ? { tools } : {}),
            // Keep the tool list in the request (history already references it) but
            // stop the model from issuing more calls.
            ...(disableTools ? { tool_choice: "none" as const } : opts.toolChoice ? { tool_choice: opts.toolChoice } : {}),
            stream: true,
            // Ask for the token breakdown. Without this a streamed call reports no
            // usage at all, which is why a cap being spent entirely on reasoning
            // looked identical to a prompt being too large.
            ...(!mistral ? { stream_options: { include_usage: true } } : {}),
            // OpenRouter only: a stable session id pins the follow-up turns of one
            // conversation to the provider endpoint that already holds the warm
            // prompt cache, instead of re-balancing every turn. Other endpoints
            // reject unknown fields, so it is not sent to them.
            ...(!opts.client && this.isOpenRouter() && sessionId ? { session_id: sessionId } : {}),
          } as OpenAI.ChatCompletionCreateParamsStreaming, callSignal ? { signal: callSignal } : undefined), client.baseURL),
        client.baseURL
      )
    ).catch((e: unknown) => {
      arreter();
      throw muette(e);
    });

    let text = "";
    let finishReason: string | null = null;
    // Guard every reply. Spoken mode additionally strips emoji and separators;
    // written mode preserves both while still stopping repeated sentences.
    const spoken = new SpokenGuard(isVoice, !leanMode(), opts.maxSentences);
    // 0.94.2 : un appel d'outil ou une réflexion écrits en texte par un modèle local ne sont jamais dits ni affichés.
    const balises = new FiltreBalises();
    let usage: TokenUsage | undefined;
    // OpenRouter names the provider that served the request on every chunk.
    // Which one it was is the difference between a 1 s and a 3 s first token.
    let provider: string | undefined;

    // Tool calls in arrival order. OpenAI streams one call over several deltas
    // that share an `index`; other OpenAI-compatible endpoints send each call
    // whole, with its own `id` and no `index`. A delta continues the call its
    // index points at (or, without an index, the latest one) unless it carries
    // a different id, which always opens a new call.
    const calls: { id: string; name: string; arguments: string; extraContent?: unknown }[] = [];
    const callAtIndex = new Map<number, number>();

    try {
      for await (const chunk of stream) {
      // The usage chunk arrives last and carries no choices, so read it before
      // the guard below skips it.
      if (chunk.usage) usage = readUsage(chunk.usage);
      // llama.cpp joint au dernier morceau ce qu'il a lu et écrit : la parole le dit au journal.
      if (opts.parole) {
        const lecture = ligneLecture((chunk as { timings?: unknown }).timings);
        if (lecture) console.log(lecture);
      }
      if (minuterie && chunk.choices[0]?.delta && Object.keys(chunk.choices[0].delta).some((k) => k !== "role")) arreter();
      const served = (chunk as { provider?: unknown }).provider;
      if (typeof served === "string" && served) provider = served;

      const choice = chunk.choices[0];
      if (!choice) continue;

      // Provider APIs may return text as content blocks rather than a string.
      // Normalize each delta before storing or forwarding it to Home Assistant/TTS.
      if (opts.onThinking && isThinkingPart(choice.delta?.content)) opts.onThinking();
      const raw = balises.push(contentToText(choice.delta?.content));
      const chunkText = spoken.push(raw);
      if (chunkText) {
        text += chunkText;
        if (onChunk) {
          onChunk(chunkText);
        }
      }
      if (spoken.stopped) {
        // Stop consuming the provider stream as soon as repetition is detected.
        if (spoken.silent) console.log(`[llm] ${model}: not said to Igor, no answer`);
        else if (spoken.reason === "length") console.log(`[llm] ${model}: spoken reply ended after ${opts.maxSentences} sentences`);
        else console.warn(`[llm] ${model} response cut after repeated text (mode=${isVoice ? "voice" : "text"}, reason=${spoken.reason})`);
        finishReason = "stop";
        break;
      }

      // Accumulate tool call deltas
      if (choice.delta?.tool_calls) {
        for (const tc of choice.delta.tool_calls) {
          const at = tc.index === undefined ? calls.length - 1 : callAtIndex.get(tc.index);
          const existing = at === undefined ? undefined : calls[at];
          const isOtherCall = Boolean(existing && tc.id && existing.id && tc.id !== existing.id);
          if (existing && !isOtherCall) {
            // Append to existing tool call's arguments
            if (tc.function?.arguments) {
              existing.arguments += tc.function.arguments;
            }
            existing.extraContent ??= extraContentOf(tc);
          } else {
            calls.push({
              id: tc.id ?? "",
              name: tc.function?.name ?? "",
              arguments: tc.function?.arguments ?? "",
              extraContent: extraContentOf(tc),
            });
            if (tc.index !== undefined) callAtIndex.set(tc.index, calls.length - 1);
          }
        }
      }

      if (choice.finish_reason) {
        finishReason = choice.finish_reason;
      }
      }
    } catch (error) {
      // If the user presses Stop mid-sentence, the guard's buffer has not been
      // emitted yet. Flush that partial text so the existing interrupted-reply
      // path can preserve it; on a normal stream we still wait for sentence ends.
      if (opts.signal?.aborted) {
        const partial = spoken.flush();
        if (partial) {
          text += partial;
          onChunk?.(partial);
        }
      }
      arreter();
      throw muette(error);
    }
    arreter();
    // The SDK's stream ends quietly when its signal aborts, without an error: a silent speech model must still fail.
    if (premierMot?.signal.aborted && !opts.signal?.aborted) throw muette(new Error("aborted"));

    const finBalises = balises.fin();
    const avantFin = finBalises ? spoken.push(finBalises) : "";
    if (avantFin) {
      text += avantFin;
      onChunk?.(avantFin);
    }
    const rest = spoken.flush();
    if (rest) {
      text += rest;
      onChunk?.(rest);
    }

    // Convert accumulated tool calls to the expected format
    const toolCalls: FunctionToolCall[] = [];
    for (const tc of calls) {
      toolCalls.push({
        id: tc.id,
        type: "function" as const,
        function: {
          name: tc.name,
          arguments: tc.arguments,
        },
        // Handed back untouched in the assistant message; absent when not sent.
        ...(tc.extraContent !== undefined ? { extra_content: tc.extraContent } : {}),
      });
    }

    // A cap that runs out is worth a line in the log whatever it interrupted.
    // It cuts tool-call arguments mid-JSON as readily as it cuts an answer, and
    // that case leaves no trace at all in the reply the user sees.
    if (finishReason === "length") {
      console.warn(
        `[llm] output cap reached: cap=${cap} ${describeUsage(usage)} ` +
          `visible_chars=${text.length} tool_calls=${toolCalls.length} ` +
          `model=${model}${provider ? ` provider=${provider}` : ""}`
      );
    } else if (this.config.logLevel === "debug") {
      // Knowing what a *successful* turn cost is what tells you how close the
      // ceiling is. Reading usage only from failures shows the cases that
      // already went wrong and nothing about the margin on the rest.
      console.log(
        `[llm] turn ok: cap=${cap} ${describeUsage(usage)} ` +
          `finish=${finishReason ?? "none"} tool_calls=${toolCalls.length} ` +
          `ms=${Date.now() - startedAt}${provider ? ` provider=${provider}` : ""}`
      );
    }

    return { text, finishReason, toolCalls, usage, ...(spoken.silent ? { silent: true } : {}) };
  }
}

/** Tool-call arguments as an object; `{}` when they are not valid JSON. */
function parseArgs(tc: FunctionToolCall): Record<string, unknown> {
  try {
    const parsed = tc.function.arguments ? JSON.parse(tc.function.arguments) : {};
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

/** A tool call in a few words for the tablet's journal: "light.turn_on light.salon". */
export function traceDetail(name: string, args: Record<string, unknown>): string {
  if (isPhoneTool(name)) return phoneTraceDetail(name, args);
  const target = (v: unknown) => (Array.isArray(v) ? v.join(",") : typeof v === "string" ? v : "");
  if (name === "call_service") {
    const service = `${String(args.domain ?? "")}.${String(args.service ?? "")}`;
    const data = args.data && typeof args.data === "object" ? (args.data as Record<string, unknown>) : {};
    const what = target(args.entity_id) || target(data.entity_id) || Object.values(data).filter((v) => typeof v === "string" || typeof v === "number").slice(0, 2).join(" ");
    return `${service}${what ? ` ${what}` : ""}`.slice(0, 120);
  }
  const what = target(args.entity_id) || (typeof args.query === "string" ? `« ${args.query} »` : "");
  return `${name}${what ? ` ${what}` : ""}`.slice(0, 120);
}

