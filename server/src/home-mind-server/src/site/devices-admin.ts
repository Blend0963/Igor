/**
 * The owner's side of paired devices, on the people's router: behind the
 * portal, for the roles that have the page "appareils" and no other.
 *
 *   GET  /devices               the devices (never a key) and the roles a device may be given
 *   POST /devices/code          { role, name } → a pairing code (shown once, never logged)
 *   POST /devices/:id/confirm   the fingerprint was compared: the device may act
 *   POST /devices/:id/unlock    gives back the alarm's code after three wrong ones
 *   POST /devices/:id/revoke    the device is refused from its next request on (what was kept for it goes)
 *   POST /devices/:id/essai     a test notification to an active device (site/device-messages.ts)
 *
 * The list also carries what each active device reported (`reported`:
 * battery, charging, screen, and when its last position came, never where).
 *
 * The device's own side (claiming a code, signed requests) is not here: it
 * does not pass through the portal (site/app-router.ts).
 */

import { json, type Request, type Response, type Router } from "express";
import type { DeviceRegistry } from "./devices.js";
import type { DeviceMessages } from "./device-messages.js";
import type { Identity, Role } from "./roles.js";

type Asked = Request & { who?: Identity; role?: Role };

const WRONG_DISARM = 3;
const DEVICE_ID = /^[0-9a-f]{24}$/;
export const TEST_TITLE = "Essai d'Igor";
export const TEST_TEXT = "Ceci est une notification d'essai envoyée depuis la page « Appareils » du site. Si vous la voyez, la connexion permanente fonctionne.";

/** The devices as the owner sees them (never a key), with what each active one reported. Shared with site/app-devices.ts. */
export function deviceRows(registry: DeviceRegistry, messages?: DeviceMessages) {
  return registry.list().map((d) => ({
    id: d.id, name: d.name, role: d.role, fingerprint: d.fingerprint, state: d.state, createdAt: d.createdAt,
    lastSeenAt: d.lastSeenAt, lastSeenIp: d.lastSeenIp, locked: (d.wrongDisarm ?? 0) >= WRONG_DISARM,
    ...(messages && d.state === "active" ? { reported: messages.reported(d.id) } : {}),
  }));
}

/** A pairing code for a device role, the name cleaned; undefined when the name or the role will not do. */
export function pairingCode(registry: DeviceRegistry, roles: readonly Role[], role: unknown, name: unknown): { code: string; expiresAt: number } | undefined {
  const r = typeof role === "string" ? role : "";
  const n = typeof name === "string" ? name.replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 60) : "";
  if (!n || !roles.some((x) => x.device && x.name === r)) return undefined;
  return registry.createCode(r, n);
}

/** Confirms, unlocks or revokes a known device (what was kept for a revoked one goes); false when there is nothing to do. */
export function actOnDevice(registry: DeviceRegistry, messages: DeviceMessages | undefined, verb: "confirm" | "unlock" | "revoke", id: string, owner?: string): boolean {
  if (!DEVICE_ID.test(id) || !registry.list().some((d) => d.id === id)) return false;
  if (verb === "confirm") return registry.confirm(id, owner);
  if (verb === "revoke") {
    const done = registry.revoke(id);
    if (done) messages?.forget(id);
    return done;
  }
  registry.unlockDisarm(id);
  return true;
}

/** A test notification to an active device; false when there is none by this id. */
export function testNotification(messages: DeviceMessages | undefined, id: string): boolean {
  return !!messages && DEVICE_ID.test(id) && !!messages.notify(id, TEST_TITLE, TEST_TEXT);
}

export function deviceAdminRoutes(router: Router, registry: DeviceRegistry | undefined, roles: readonly Role[], log: (line: string) => void, messages?: DeviceMessages): void {
  const guard = (req: Asked, res: Response, post: boolean): boolean => {
    if (!registry) { res.status(404).json({ error: "no devices here" }); return false; }
    if (!req.role?.pages.includes("appareils") || req.role.device) { res.status(403).json({ error: "not allowed" }); return false; }
    // A page of the site sets this header itself; another site's form cannot.
    if (post && req.headers["x-igor-site"] !== "1") { res.status(400).json({ error: "missing X-Igor-Site" }); return false; }
    return true;
  };
  router.get("/devices", (req: Asked, res: Response) => {
    if (!guard(req, res, false)) return;
    res.json({
      roles: roles.filter((r) => r.device).map((r) => r.name),
      devices: deviceRows(registry!, messages),
      messages: !!messages,
    });
  });

  router.post("/devices/code", json({ limit: "4kb" }), (req: Asked, res: Response) => {
    if (!guard(req, res, true)) return;
    const body = (req.body ?? {}) as { role?: unknown; name?: unknown };
    try {
      const made = pairingCode(registry!, roles, body.role, body.name);
      if (!made) { res.status(400).json({ error: "a name and a device role are needed" }); return; }
      log(`[site] ${req.who!.user}: devices code for role ${String(body.role)}`);
      res.json(made);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : "failed" });
    }
  });

  const act = (verb: "confirm" | "unlock" | "revoke") =>
    router.post(`/devices/:id/${verb}`, json({ limit: "1kb" }), (req: Asked, res: Response) => {
      if (!guard(req, res, true)) return;
      const id = String(req.params.id ?? "");
      const done = actOnDevice(registry!, messages, verb, id, req.who!.user);
      if (!done) { res.status(404).json({ error: "no such device, or nothing to do" }); return; }
      log(`[site] ${req.who!.user}: devices ${verb} ${id}`);
      res.json({ ok: true });
    });
  act("confirm"); act("unlock"); act("revoke");

  router.post("/devices/:id/essai", json({ limit: "1kb" }), (req: Asked, res: Response) => {
    if (!guard(req, res, true)) return;
    const id = String(req.params.id ?? "");
    if (!testNotification(messages, id)) { res.status(404).json({ error: "no such active device" }); return; }
    log(`[site] ${req.who!.user}: devices test notification to ${id}`);
    res.json({ ok: true });
  });
}
