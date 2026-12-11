/**
 * The paired devices through Igor's API (behind API_TOKEN, like every /api
 * route): what Home Assistant or a script may send them.
 *
 *   POST /api/devices/notify     { to, title, text, sorte?, de? } → { ok, sent }
 *                                sorte (SORTES_IGOR) and de (a first name, for sorte « message ») only
 *                                shape what the owners' head units get (site/igor-autoradio.ts)
 *   POST /api/devices/order      { to, kind, value? } → { ok, sent }  (jamais « rentrer » : 400)
 *   GET  /api/devices/positions  → { positions: [{ device, name, role, lat, lon, accuracy, speed, bearing, altitude, at, receivedAt }] }
 *
 * `to` is a device role's name, a device's id, or "all"; only active devices
 * receive. A `to` that names nothing answers 404. The bodies are checked
 * strictly (no other field); texts are cleaned and cut by
 * site/device-messages.ts. The journal says what was sent and to whom,
 * never a text nor a position.
 */

import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { ORDER_KINDS, ORDRES_PERSONNELS, parseOrder, type DeviceMessages } from "../site/device-messages.js";
import { SORTES_IGOR } from "../site/igor-autoradio.js";

const to = z.string().min(1).max(64);
const notifySchema = z.object({
  to, title: z.string().max(2000), text: z.string().min(1).max(20_000), sorte: z.enum(SORTES_IGOR).optional(), de: z.string().max(200).optional(),
}).strict();
// « rentrer » vise une personne (le cœur l'envoie lui-même à ses téléphones) : jamais par cette API.
const orderSchema = z.object({ to, kind: z.enum(ORDER_KINDS).refine((k) => !ORDRES_PERSONNELS.has(k)), value: z.unknown().optional() }).strict();

export interface DevicesApiOptions {
  messages: DeviceMessages;
  log?: (line: string) => void;
}

/** Safe to write in the journal: a role's name or an id, nothing else. */
const shown = (value: string) => value.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "?";

export function createDevicesApiRouter(options: DevicesApiOptions): Router {
  const log = options.log ?? ((line: string) => console.log(line));
  const router = Router();

  router.post("/notify", (req: Request, res: Response) => {
    const parsed = notifySchema.safeParse(req.body);
    if (!parsed.success || !parsed.data.text.trim()) { res.status(400).json({ error: "bad request" }); return; }
    const { sorte, de } = parsed.data;
    const sent = options.messages.notify(parsed.data.to, parsed.data.title, parsed.data.text, { ...(sorte ? { sorte } : {}), ...(de !== undefined ? { de } : {}) });
    if (sent === undefined) { res.status(404).json({ error: "no such device or role" }); return; }
    log(`[devices] notification to ${shown(parsed.data.to)}: ${sent} device(s)`);
    res.json({ ok: true, sent });
  });

  router.post("/order", (req: Request, res: Response) => {
    const parsed = orderSchema.safeParse(req.body);
    const order = parsed.success ? parseOrder({ kind: parsed.data.kind, ...(parsed.data.value === undefined ? {} : { value: parsed.data.value }) }) : undefined;
    if (!parsed.success || !order) { res.status(400).json({ error: "bad request" }); return; }
    const sent = options.messages.order(parsed.data.to, order);
    if (sent === undefined) { res.status(404).json({ error: "no such device or role" }); return; }
    log(`[devices] order ${order.kind} to ${shown(parsed.data.to)}: ${sent} device(s)`);
    res.json({ ok: true, sent });
  });

  router.get("/positions", (_req: Request, res: Response) => {
    res.json({ positions: options.messages.positions() });
  });

  return router;
}
