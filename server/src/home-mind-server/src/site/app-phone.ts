/**
 * The phone's routes on the devices' door (site/app-router.ts), once the
 * signature is checked. The rules are in site/phone-bridge.ts.
 *
 *   POST /reponse      { id, ok: true, resultat } | { id, ok: false, erreur, message? }: the answer to an
 *                      `action`, from the device asked only, once (404 « inconnu » otherwise); 64 KB at most
 *   POST /declencheur  { nom, actif, at }: a phone of Igor only (403), once every 2 s per name (429)
 *   POST /telephone    { appel?, media?, messages? }: a phone of Igor only, once a second; given to the head units
 *                      (messages: same owner, phone in the car only, site/phone-messages.ts)
 *   POST /telecommande { nom, arguments }: a head unit (`phone: "telecommande"`) drives the owner's
 *                      phone with a short list → { ok, resultat | erreur }, only while the phone says it is
 *                      in the car (trigger « voiture » on): never to listen to a room by a call.
 *                      Les gestes du trajet (`trajet_aller`, `trajet_etape`, `trajet_choisir`,
 *                      `trajet_arreter`, `trajet_carte`, `trajet_ouvrir`) et des messages (`message_repondre`, `message_lu`) ne vont qu'au
 *                      téléphone du MÊME propriétaire que l'autoradio
 */

import type { Request, Response, Router } from "express";
import { z } from "zod";
import type { Device } from "./devices.js";
import type { Posted } from "./device-messages.js";
import type { Role } from "./roles.js";
import type { PhoneBridge } from "./phone-bridge.js";
import { PROPRIETAIRE_ACTIONS, REMOTE_ACTIONS } from "./phone-actions.js";

export interface AppPhoneOptions {
  phone?: PhoneBridge;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  log: (line: string) => void;
  now?: () => number;
}

const STATUS: Record<Exclude<Posted, "ok">, number> = { "not allowed": 403, "too soon": 429, "bad request": 400 };
const remoteSchema = z.object({ nom: z.string().max(40), arguments: z.record(z.string(), z.unknown()).default({}) }).strict();
/** What a head unit may ask per minute: a person's gestures, not a loop. */
const REMOTE_PER_MINUTE = 30;

export function appPhoneRoutes(router: Router, options: AppPhoneOptions): void {
  const now = options.now ?? Date.now;
  const who = (req: Request) => req as Request & { device: Device; role: Role };
  const answer = (res: Response, posted: Posted) => {
    if (posted === "ok") res.json({ ok: true });
    else res.status(STATUS[posted]).json({ error: posted });
  };
  const missing = (res: Response): boolean => {
    if (options.phone) return false;
    res.status(404).json({ error: "not found" });
    return true;
  };

  router.post("/reponse", (req: Request, res: Response) => {
    if (missing(res)) return;
    const said = options.phone!.answer(who(req).device.id, options.bodyOf(req));
    if (said === "ok") res.json({ ok: true });
    else if (said === "inconnu") res.status(404).json({ error: "inconnu" });
    else res.status(400).json({ error: "bad request" });
  });

  router.post("/declencheur", (req: Request, res: Response) => {
    if (missing(res)) return;
    const { device } = who(req);
    const posted = options.phone!.trigger(device.id, options.bodyOf(req));
    if (posted === "not allowed") options.log(`[app] ${device.id} (${device.role}): REFUSED a trigger (not a phone of Igor)`);
    answer(res, posted);
  });

  router.post("/telephone", (req: Request, res: Response) => {
    if (missing(res)) return;
    answer(res, options.phone!.postPhoneState(who(req).device.id, options.bodyOf(req)));
  });

  const remoteTimes = new Map<string, number[]>();
  router.post("/telecommande", async (req: Request, res: Response) => {
    if (missing(res)) return;
    const { device, role } = who(req);
    if (role.phone !== "telecommande") {
      options.log(`[app] ${device.id} (${role.name}): REFUSED the remote control (role without it)`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const parsed = remoteSchema.safeParse(options.bodyOf(req));
    if (!parsed.success) { res.status(400).json({ error: "bad request" }); return; }
    const { nom, arguments: args } = parsed.data;
    if (!(REMOTE_ACTIONS as readonly string[]).includes(nom)) {
      options.log(`[app] ${device.id} (${role.name}): REFUSED ${nom.replace(/[^a-z_]/g, "").slice(0, 40)} from the remote control (not in its list)`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const t = now();
    const recent = (remoteTimes.get(device.id) ?? []).filter((at) => t - at < 60_000);
    if (recent.length >= REMOTE_PER_MINUTE) { res.status(429).json({ error: "too many requests" }); return; }
    remoteTimes.set(device.id, [...recent, t]);
    const bridge = options.phone!;
    // Le trajet dit où va la personne, un message est à elle : au téléphone du même propriétaire que l'autoradio, ou à personne.
    const target = (PROPRIETAIRE_ACTIONS as readonly string[]).includes(nom) ? bridge.phoneOf(device.owner) : bridge.target(device.id);
    if (!target) { res.json({ ok: false, erreur: "hors_ligne" }); return; }
    if (!bridge.capacites(target.id).includes("telecommande")) { res.json({ ok: false, erreur: "refuse" }); return; }
    if (bridge.triggers(target.id).voiture?.actif !== true) {
      options.log(`[app] ${device.id} (${role.name}): REFUSED ${nom} from the remote control (the phone is not in the car)`);
      res.json({ ok: false, erreur: "refuse", message: "Le téléphone n'est pas dans la voiture (déclencheur « voiture » éteint)." });
      return;
    }
    res.json(await bridge.ask(target.id, nom, args));
  });
}
