/**
 * La session d'un invité à la maison (conception « mémoire commune » du 21 décembre 2026, § 2 ; plan du lot, C6) :
 * une voix inconnue ou incertaine à l'oreille (réglage `reconnaissance_voix` en marche), ou toute voix en mode
 * invité, parle dans une conversation à part (memory/memory-scope.ts `conversationInvite`) : aucun fait lu ni
 * appris, aucune donnée personnelle, jamais relue par une autre porte, EFFACÉE 20 min après son dernier message
 * (messages et embeddings : la base les efface en cascade). Le journal de la voix garde les phrases, `user: "invite"`.
 */
import { INVITE_PREFIX, conversationInvite } from "../../memory/memory-scope.js";

export const SESSION_INVITE_MS = 20 * 60_000;

/** Ce que la session a besoin du magasin des conversations. */
export interface MagasinSessions {
  listConversations(userId: string): Array<{ conversationId: string; lastMessageAt: Date }> | Promise<Array<{ conversationId: string; lastMessageAt: Date }>>;
  deleteConversation(conversationId: string, userId?: string): number | Promise<number>;
}

export class SessionsInvite {
  private readonly sessions = new Map<string, { id: string; dernier: number }>();
  private readonly now: () => number;

  constructor(o: { now?: () => number } = {}) {
    this.now = o.now ?? Date.now;
  }

  /** La conversation d'invité de cet appareil : la même tant qu'on y parle, une neuve après 20 min de silence. */
  pour(appareil: string): string {
    const t = this.now();
    const s = this.sessions.get(appareil);
    if (s && t - s.dernier < SESSION_INVITE_MS) {
      s.dernier = t;
      return s.id;
    }
    const neuve = { id: conversationInvite(appareil, t), dernier: t };
    this.sessions.set(appareil, neuve);
    return neuve.id;
  }

  /** Efface les sessions d'invité de cette personne dont le dernier message a plus de 20 min ; rend leur nombre. */
  async purger(magasin: MagasinSessions, personne: string): Promise<number> {
    const t = this.now();
    let n = 0;
    for (const c of await magasin.listConversations(personne)) {
      if (!c.conversationId.startsWith(INVITE_PREFIX)) continue;
      const vivante = [...this.sessions.values()].find((s) => s.id === c.conversationId);
      const dernier = Math.max(vivante?.dernier ?? 0, new Date(c.lastMessageAt).getTime() || 0);
      if (t - dernier < SESSION_INVITE_MS) continue;
      await magasin.deleteConversation(c.conversationId, personne);
      for (const [k, s] of this.sessions) if (s.id === c.conversationId) this.sessions.delete(k);
      n++;
    }
    return n;
  }
}
