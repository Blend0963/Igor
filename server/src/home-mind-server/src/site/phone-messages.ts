/**
 * Les messages du téléphone (WhatsApp, SMS…), pour que l'autoradio les lise à voix haute : le bloc
 * facultatif `messages` de `POST /site/app/telephone`.
 *
 *   { nonLus: 0..99, liste: [≤ 30 plus récents { id: uuid propre au téléphone (jamais la clé d'Android),
 *     app: ≤ 40, de: ≤ 60, texte: ≤ 500, a: ms, repondre: booléen }] }
 *
 * Schéma strict (clé inconnue et null refusés) ; les textes sont nettoyés comme ceux du guidage
 * (`cleanText` : contrôles, invisibles et marques bidi retirés, retours à la ligne en espaces) puis
 * coupés à leur borne ; au-delà de quatre fois la borne, le bloc est refusé.
 *
 * Vie privée : ce texte ne vit qu'en mémoire (le dernier état du téléphone, dans `PhoneBridge`), n'est
 * jamais écrit, jamais journalisé, jamais donné à un tour d'Igor, au navigateur ni à Home Assistant ;
 * il ne va qu'à l'autoradio du même propriétaire, téléphone dans la voiture (site/phone-bridge.ts), et au mur de ce
 * propriétaire, clé posée (site/mur/notifications.ts).
 */

import { z } from "zod";
import { cleanText } from "./device-messages.js";

/** Les plus récents, au plus (le mur les montre tous, clé posée). */
export const MESSAGES_LISTE_MAX = 30;
/** Ce que l'autoradio en reçoit : les 5 premiers (site/phone-bridge.ts, `stateFor`). */
export const MESSAGES_AUTORADIO_MAX = 5;
export const MESSAGES_NON_LUS_MAX = 99;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Un texte nettoyé et coupé à [max] ; refusé au-delà de 4 × [max] avant nettoyage. */
const net = (max: number) => z.string().max(4 * max).transform((v) => cleanText(v, max, false));

const messageSchema = z.object({
  id: z.string().regex(UUID),
  app: net(40).refine((v) => v.length >= 1, "an application's name"),
  de: net(60),
  texte: net(500),
  a: z.number().int().min(0).max(9_999_999_999_999),
  repondre: z.boolean(),
}).strict();

export const messagesSchema = z.object({
  nonLus: z.number().int().min(0).max(MESSAGES_NON_LUS_MAX),
  liste: z.array(messageSchema).max(MESSAGES_LISTE_MAX),
}).strict();

export type MessagesTelephone = z.infer<typeof messagesSchema>;

/** Le bloc lu, ou undefined s'il n'a pas la forme du contrat. */
export function lireMessages(value: unknown): MessagesTelephone | undefined {
  const r = messagesSchema.safeParse(value);
  return r.success ? r.data : undefined;
}
