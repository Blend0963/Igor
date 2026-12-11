import type { RecallScope } from "./memory-scope.js";

export type FactCategory =
  | "baseline" // Sensor normal values ("NOx 100ppm is normal")
  | "preference" // User preferences ("prefers 22°C")
  | "identity" // User info ("name is Alex")
  | "device" // Device nicknames ("main light = light.wled_kitchen")
  | "pattern" // Routines ("usually home by 6pm")
  | "correction"; // Corrections ("actually X, not Y")

export interface Fact {
  id: string;
  userId: string;
  content: string;
  category: FactCategory;
  confidence: number;
  createdAt: Date;
  lastUsed: Date;
  useCount: number;
}

export interface ExtractedFact {
  content: string;
  category: FactCategory;
  confidence?: number; // 0.0–1.0, how confident the LLM is this is a lasting fact
  replaces?: string[]; // IDs of existing facts this one supersedes
}

export interface ConversationMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: Date;
  /** What the assistant really changed in that turn (the panel's chips, llm/action-chips.ts). */
  actions?: Array<{ kind: string; label: string }>;
}

export interface ConversationSummary {
  conversationId: string;
  // Sidebar label for the thread: the conversation's first user message,
  // flattened to one line and truncated. Falls back to the last message
  // when no user message is stored, so a summary never renders blank.
  title: string;
  lastMessage: string;
  lastMessageAt: Date;
  messageCount: number;
  /** Marked as a favourite: the panel lists it first. */
  pinned?: boolean;
  /**
   * The thread runs in Igor Code mode (sandbox tools, dev persona). Unlike the
   * panel's own UI mode, this belongs to the thread and is stored server-side,
   * so it follows the thread across clients and restarts.
   */
  codeMode?: boolean;
}

export interface IConversationStore {
  storeMessage(
    conversationId: string,
    userId: string,
    role: "user" | "assistant",
    content: string,
    /** L'heure du message, si ce n'est pas maintenant (les échanges du mode dégradé, site/echanges-degrades.ts). */
    createdAt?: Date
  ): string;
  /** L'historique d'une conversation ; avec `userId`, seulement les messages de cette personne. */
  getConversationHistory(
    conversationId: string,
    limit?: number,
    userId?: string
  ): ConversationMessage[] | Promise<ConversationMessage[]>;
  /** Attaches the turn's action chips to a stored assistant message. */
  setMessageActions?(messageId: string, actions: Array<{ kind: string; label: string }>): void | Promise<void>;
  getRecentMessages(userId: string, hoursOld?: number, limit?: number, excludeConversationId?: string): ConversationMessage[] | Promise<ConversationMessage[]>;
  listConversations(
    userId: string
  ): ConversationSummary[] | Promise<ConversationSummary[]>;
  /**
   * A name the person gave the conversation, shown instead of the title
   * derived from its first message. Kept until the conversation is deleted.
   */
  setConversationTitle?(conversationId: string, userId: string, title: string): void | Promise<void>;
  /** This user's messages containing `query` (case-insensitive), newest first. */
  searchMessages?(userId: string, query: string, limit?: number): ConversationMessage[] | Promise<ConversationMessage[]>;
  /**
   * Deletes one of this user's messages and every later message of the
   * conversation (edit and regenerate in the panel). Returns how many went.
   */
  deleteMessagesFrom?(conversationId: string, userId: string, messageId: string): number | Promise<number>;
  /**
   * Efface UN message de cette personne (le message d'origine d'un fait effacé depuis la page
   * « Mémoire ») ; les suivants restent. Rend le nombre effacé (0 ou 1).
   */
  deleteMessage?(conversationId: string, userId: string, messageId: string): number | Promise<number>;
  /** Marks the conversation as a favourite, or not. Kept until it is deleted. */
  setConversationPinned?(conversationId: string, userId: string, pinned: boolean): void | Promise<void>;
  /**
   * Marks the conversation as an Igor Code thread, or back to classic (null).
   * Kept until the conversation is deleted — this is what makes a code thread
   * stay a code thread on every client, not just the one that created it.
   */
  setConversationMode?(conversationId: string, userId: string, mode: "code" | null): void | Promise<void>;
  /** With `userId`, deletes only that user's messages in the conversation. */
  deleteConversation(conversationId: string, userId?: string): number | Promise<number>;
  getKnownUsers(): string[];
  cleanupOldConversations(hoursOld?: number): number | Promise<number>;
  storeMessageEmbedding?(messageId: string, embedding: number[]): void | Promise<void>;
  searchSimilarMessages?(userId: string, embedding: number[], limit?: number, scope?: RecallScope): ConversationMessage[] | Promise<ConversationMessage[]>;
  getMessagesWithoutEmbeddings?(userId: string, limit?: number, scope?: RecallScope): ConversationMessage[] | Promise<ConversationMessage[]>;
  close(): void;
}
