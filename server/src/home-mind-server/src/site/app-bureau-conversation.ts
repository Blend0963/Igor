/**
 * La conversation générale, relue par le PC administrateur (`GET /site/app/bureau/conversation`) : ce que son
 * propriétaire et Igor se sont dit, où que ce soit.
 *
 * Trois sources, toutes à SON nom (`userId`), en lecture seule :
 *  - la conversation commune `mado-user:<propriétaire>` : son téléphone, son autoradio, ce PC, sa voix reconnue à la maison ;
 *  - le fil de chaque mur dont il répond (`ou: "mur"`) : ce qui est écrit au mur n'entre pas dans la commune ;
 *  - le fil de chaque oreille dont il répond (`ou: "maison"`) : une voix, quand la reconnaissance est arrêtée.
 *
 * Jamais une session d'invité (scellée, memory/memory-scope.ts INVITE_PREFIX : aucun de ces identifiants n'y mène), jamais
 * l'appareil d'une autre personne, jamais un fil nommé. Refusé à un PC borné, comme la mémoire commune elle-même
 * (roles.ts `appareilPersonnel`). Le journal ne garde que le refus, jamais un texte.
 */
import type { Request, Response, Router } from "express";
import type { ConversationMessage, IConversationStore } from "../memory/types.js";
import type { Device } from "./devices.js";
import { appareilPersonnel, type Role } from "./roles.js";

export const CONVERSATION_MESSAGES = 30;
export const CONVERSATION_TEXTE_MAX = 8000;

export interface MessageConversation {
  role: "user" | "assistant";
  texte: string;
  a: number;
  ou?: "mur" | "maison";
}

export interface AppBureauConversationOptions {
  conversations?: Pick<IConversationStore, "getConversationHistory">;
  devices: { list(): Device[] };
  roles: readonly Role[];
  log: (line: string) => void;
}

/** À brancher après `appBureauRoutes` : c'est lui qui refuse (403) tout rôle sans `bureau`. */
export function appBureauConversationRoutes(router: Router, options: AppBureauConversationOptions): void {
  router.get("/bureau/conversation", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const { device, role } = req as Request & { device: Device; role: Role };
    const owner = device.owner;
    if (!owner || !role.bureau || !role.talk || !appareilPersonnel(role)) {
      options.log(`[app] ${device.id} (${role.name}): REFUSÉ, conversation (réservée au PC administrateur)`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    if (!options.conversations) { res.status(503).json({ error: "unavailable" }); return; }
    const store = options.conversations;
    const lire = async (conversation: string, ou?: "mur" | "maison"): Promise<MessageConversation[]> =>
      (await store.getConversationHistory(conversation, CONVERSATION_MESSAGES, owner))
        .filter((m: ConversationMessage) => m.userId === owner && m.content?.trim())
        .map((m: ConversationMessage) => ({ role: m.role, texte: m.content.slice(0, CONVERSATION_TEXTE_MAX), a: new Date(m.createdAt).getTime(), ...(ou ? { ou } : {}) }));
    try {
      const lots = [lire(`mado-user:${owner}`)];
      for (const d of options.devices.list()) {
        if (d.state !== "active" || d.owner !== owner) continue;
        const r = options.roles.find((x) => x.device && x.name === d.role);
        const ou = r?.wall === true ? "mur" as const : r?.oreille === true ? "maison" as const : undefined;
        if (ou) lots.push(lire(`mado-thread:app-${d.id}`, ou));
      }
      // Le tri est stable : à la même heure, chaque conversation garde son ordre.
      const messages = (await Promise.all(lots)).flat().sort((x, y) => x.a - y.a).slice(-CONVERSATION_MESSAGES);
      res.json({ messages });
    } catch {
      options.log(`[app] ${device.id} (${role.name}): conversation illisible`);
      res.status(503).json({ error: "unavailable" });
    }
  });
}
