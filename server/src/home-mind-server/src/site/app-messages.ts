/**
 * What a paired device tells the site on its door (site/app-router.ts), once
 * its signature is checked:
 *
 *   POST /recu      { ids: [uuid…] } (100 at most): acknowledges ITS messages and orders
 *   POST /position  { lat, lon, accuracy, speed?, bearing?, altitude?, at }: 403 unless its role has
 *                   `sendPosition`, 429 more than once every 5 s
 *   POST /etat      { battery?, charging?, screen? }: shown on the owner's page, 429 more than once every 2 s
 *
 * The rules and the keeping are in site/device-messages.ts. The journal says
 * who was refused, never a coordinate.
 */

import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { Device } from "./devices.js";
import { parsePosition, type DeviceMessages, type Position, type Posted } from "./device-messages.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ackSchema = z.object({ ids: z.array(z.string().regex(UUID)).max(100) }).strict();

export interface AppMessageOptions {
  messages?: DeviceMessages;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  log: (line: string) => void;
  now?: () => number;
  /** A position taken: told on (igor-geo); must neither wait nor throw. */
  onPosition?: (device: Device, position: Position) => void;
}

const STATUS: Record<Exclude<Posted, "ok">, number> = { "not allowed": 403, "too soon": 429, "bad request": 400 };

export function appMessageRoutes(router: Router, options: AppMessageOptions): void {
  const deviceOf = (req: Request) => (req as Request & { device?: Device }).device!;
  const answer = (res: Response, posted: Posted) => {
    if (posted === "ok") res.json({ ok: true });
    else res.status(STATUS[posted]).json({ error: posted });
  };

  router.post("/recu", (req: Request, res: Response) => {
    if (!options.messages) { res.status(404).json({ error: "not found" }); return; }
    const parsed = ackSchema.safeParse(options.bodyOf(req));
    if (!parsed.success) { res.status(400).json({ error: "bad request" }); return; }
    res.json({ ok: true, removed: options.messages.ack(deviceOf(req).id, parsed.data.ids) });
  });

  router.post("/position", (req: Request, res: Response) => {
    if (!options.messages) { res.status(404).json({ error: "not found" }); return; }
    const d = deviceOf(req);
    const posted = options.messages.postPosition(d.id, options.bodyOf(req));
    if (posted === "not allowed") options.log(`[app] ${d.id} (${d.role}): REFUSED a position (role that sends none)`);
    if (posted === "ok" && options.onPosition) {
      const position = parsePosition(options.bodyOf(req), (options.now ?? Date.now)());
      if (position) {
        try {
          options.onPosition(d, position);
        } catch {
          options.log(`[app] ${d.id} (${d.role}): position not told on`);
        }
      }
    }
    answer(res, posted);
  });

  router.post("/etat", (req: Request, res: Response) => {
    if (!options.messages) { res.status(404).json({ error: "not found" }); return; }
    answer(res, options.messages.postState(deviceOf(req).id, options.bodyOf(req)));
  });
}
