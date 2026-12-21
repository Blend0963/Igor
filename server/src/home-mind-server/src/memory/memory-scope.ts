/**
 * Where one chat request reads and writes memory.
 *
 * Conversation is always per world; long-term facts are shared by default.
 *
 * - **Assist** (voice satellites, the phone, the laptop, any Home Assistant
 *   conversation): one durable conversation per Igor user and one long-term
 *   fact bucket keyed by the user id, shared by every device.
 * - **A panel thread** (`mado-thread:<id>`): a chat-app conversation with its
 *   own history, its own long-term facts and its own semantic recall. It sees
 *   nothing of Assist or of the other threads, and nothing it learns reaches
 *   them.
 *
 * Messages keep the real user id in the conversation store (ownership checks
 * and the known-users list depend on it), so a thread's fact bucket never
 * shows up as a "known user" and is never merged into the shared memory.
 */

export const THREAD_PREFIX = "mado-thread:";

/**
 * Messages one thread keeps. Other transient conversations roll at 20, which
 * would make a thread forget its own beginning after ten exchanges; the model
 * still sees only the latest turns, and recalls the rest semantically.
 */
export const THREAD_MESSAGE_CAP = 500;
export const DEFAULT_MESSAGE_CAP = 20;

/**
 * Past messages sent to the model with each request. Every one of them is
 * re-sent on every model call of every tool loop, so the window is a direct
 * multiplier on cost. Assist turns are short commands and answers, where six
 * exchanges are plenty of context; a thread is a working conversation and
 * keeps ten. Older messages still come back through semantic recall when
 * they are relevant.
 */
export const HISTORY_WINDOW = { assist: 12, thread: 20 } as const;

/** Distant messages recalled by meaning, besides the history window. */
export const RECALL_LIMIT = 4;

/** Which stored messages semantic recall may draw from. */
export interface RecallScope {
  /** Only messages of this conversation. */
  conversationId?: string;
  /** Never messages whose conversation id starts with this. */
  excludeConversationPrefix?: string;
}

export interface MemoryScope {
  /** The conversation the turn's history is read from and stored in. */
  conversationId: string;
  /** The long-term fact bucket (Shodh user id) for recall, extraction and forget_memory. */
  factBucket: string;
  /** False for a thread with thread_memory "off": no fact is read, learned or forgotten. */
  facts: boolean;
  /** What semantic recall may search. */
  recall: RecallScope;
  isThread: boolean;
  /** How many past messages go to the model with each request. */
  historyWindow: number;
}

export function isThreadId(conversationId: string | undefined): conversationId is string {
  return typeof conversationId === "string" && conversationId.startsWith(THREAD_PREFIX);
}

/**
 * The long-term fact bucket of one thread.
 *
 * Shodh accepts only alphanumerics, `-`, `_`, `@` and `.` in a user_id and
 * answers 400 to anything else, which fails the whole chat request. Thread ids
 * carry a `:` ("mado-thread:<uuid>"), so every other character becomes `.`;
 * the uuid keeps two threads apart.
 */
export function threadFactBucket(userId: string, conversationId: string): string {
  return `${userId}@${conversationId}`.replace(/[^A-Za-z0-9\-_@.]/g, ".");
}

/**
 * Where a thread keeps its long-term facts.
 * - shared (default): the user's own bucket, the one Assist reads and writes.
 *   What was learned by voice is known in every thread and the other way
 *   round; only the conversation itself (history, semantic recall) stays the
 *   thread's own.
 * - isolated: a bucket per thread, so a thread neither sees nor feeds what
 *   Assist and the other threads remember.
 * - off: a thread has no long-term memory at all, only its own conversation;
 *   what is remembered belongs to Assist (the voice) alone.
 */
export type ThreadMemory = "shared" | "isolated" | "off";

/**
 * La session d'un invité à la maison (site/maison/session-invite.ts) : une conversation à part, au nom du
 * propriétaire pour le stockage, sans aucun fait lu ni appris, rappel limité à elle, effacée 20 min après son
 * dernier message. Sous le préfixe des fils : le rappel d'Assist l'exclut déjà, et aucun autre fil ne la voit.
 */
export const INVITE_PREFIX = `${THREAD_PREFIX}invite-`;

export function conversationInvite(appareil: string, debut: number): string {
  return `${INVITE_PREFIX}${appareil.replace(/[^A-Za-z0-9]/g, "")}-${Math.floor(debut)}`;
}

/** Un tour d'invité (ChatRequest.invite) ne lit ni n'apprend aucun fait, quelle que soit sa conversation. */
export function porteeDuTour(scope: MemoryScope, invite: boolean): MemoryScope {
  return invite ? { ...scope, facts: false } : scope;
}

export function resolveMemoryScope(
  userId: string,
  conversationId?: string,
  threadMemory: ThreadMemory = "shared"
): MemoryScope {
  if (conversationId?.startsWith(INVITE_PREFIX)) {
    return { conversationId, factBucket: userId, facts: false, recall: { conversationId }, isThread: true, historyWindow: HISTORY_WINDOW.assist };
  }
  if (isThreadId(conversationId)) {
    return {
      conversationId,
      factBucket: threadMemory === "isolated" ? threadFactBucket(userId, conversationId) : userId,
      facts: threadMemory !== "off",
      recall: { conversationId },
      isThread: true,
      historyWindow: HISTORY_WINDOW.thread,
    };
  }
  // Home Assistant sends its own conversation ids (a new one per chat log);
  // those must not fragment the one conversation Assist shares across devices.
  return {
    conversationId: `mado-user:${userId}`,
    factBucket: userId,
    facts: true,
    recall: { excludeConversationPrefix: THREAD_PREFIX },
    isThread: false,
    historyWindow: HISTORY_WINDOW.assist,
  };
}

/** Whether a stored message falls inside a recall scope. */
export function inRecallScope(conversationId: string, scope?: RecallScope): boolean {
  if (!scope) return true;
  if (scope.conversationId !== undefined && conversationId !== scope.conversationId) return false;
  if (scope.excludeConversationPrefix && conversationId.startsWith(scope.excludeConversationPrefix)) {
    return false;
  }
  return true;
}
