/**
 * The owner's page of devices, from the application (site/app-router.ts),
 * for a signed device whose role has `admin` (the owner's phone) and no other:
 *
 *   GET  /appareils                 { roles: [{nom, admin}], appareils: [{id, nom, role, empreinte, etat, cree, vu, verrouille, rapporte?, capacites?}] }
 *   POST /appareils/code            { nom, role } → { code, expire } (never logged)
 *   POST /appareils/confirmer       { id }: the owner noted is the administrator device's own
 *   POST /appareils/deverrouiller   { id }: never the asking device itself (409)
 *   POST /appareils/revoquer        { id }: never the asking device itself nor the last active administrator (409)
 *   POST /appareils/essai           { id }: a test notification
 *
 * The same rules as the site's page (site/devices-admin.ts), whose helpers these are,
 * with two more: a role with `admin` (or `phone: "tout"`) is never given a code
 * nor confirmed from here (that stays on the site's page, behind the portal: a
 * stolen phone must not make another administrator), and every gesture made
 * here is told to the owner on Home Assistant's board (never a code).
 */

import type { Request, Response, Router } from "express";
import type { Device, DeviceRegistry } from "./devices.js";
import type { DeviceMessages } from "./device-messages.js";
import type { Role } from "./roles.js";
import { actOnDevice, deviceRows, pairingCode, testNotification } from "./devices-admin.js";

export interface AppDevicesOptions {
  devices: DeviceRegistry;
  roles: readonly Role[];
  messages?: DeviceMessages;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  log: (line: string) => void;
  /** Tells the owner on Home Assistant's board (app-router.ts's `tell`). */
  tell?: (message: string) => void;
}

const DEVICE_ID = /^[0-9a-f]{24}$/;

export function appDeviceRoutes(router: Router, options: AppDevicesOptions): void {
  const { devices: registry, roles, messages, log } = options;
  const isAdmin = (d: Device) => !!roles.find((r) => r.device && r.name === d.role)?.admin;
  const tell = options.tell ?? (() => {});
  /** A role only the site's page gives: an administrator, or a phone of Igor. */
  const siteOnly = (name: unknown) => {
    const r = roles.find((x) => x.device && x.name === name);
    return !!r && (r.admin || r.phone === "tout");
  };
  const ADMIN_ROLES = "admin roles are paired from the site";
  /** The asking device, when its role has admin; else answered 403. */
  const admin = (req: Request, res: Response): Device | undefined => {
    const signed = req as Request & { device?: Device; role?: Role };
    if (signed.role?.admin && signed.device) return signed.device;
    log(`[app] ${signed.device?.id ?? "?"} (${signed.role?.name ?? "?"}): REFUSED the devices' page (not admin)`);
    res.status(403).json({ error: "not allowed" });
    return undefined;
  };
  const idOf = (req: Request, res: Response): string | undefined => {
    const id = options.bodyOf(req)?.id;
    if (typeof id === "string" && DEVICE_ID.test(id)) return id;
    res.status(400).json({ error: "bad request" });
    return undefined;
  };

  router.get("/appareils", (req: Request, res: Response) => {
    if (!admin(req, res)) return;
    res.json({
      roles: roles.filter((r) => r.device).map((r) => ({ nom: r.name, admin: r.admin })),
      appareils: deviceRows(registry, messages).map((d) => ({
        id: d.id, nom: d.name, role: d.role, empreinte: d.fingerprint, etat: d.state, cree: d.createdAt, vu: d.lastSeenAt ?? null, verrouille: d.locked,
        ...(d.reported ? { rapporte: d.reported } : {}),
        ...(d.reported?.capacites ? { capacites: d.reported.capacites } : {}),
      })),
    });
  });

  router.post("/appareils/code", (req: Request, res: Response) => {
    const me = admin(req, res);
    if (!me) return;
    const body = options.bodyOf(req) ?? {};
    if (siteOnly(body.role)) {
      log(`[app] ${me.id}: REFUSED a devices code for the administrator role ${String(body.role)}`);
      res.status(403).json({ error: ADMIN_ROLES });
      return;
    }
    try {
      const made = pairingCode(registry, roles, body.role, body.nom);
      if (!made) { res.status(400).json({ error: "un nom et un rôle d'appareil sont nécessaires" }); return; }
      log(`[app] ${me.id}: devices code for role ${String(body.role)}`);
      tell(`L'appareil « ${me.name} » a créé un code d'appairage pour le rôle ${String(body.role)} depuis l'application.`);
      res.json({ code: made.code, expire: made.expiresAt });
    } catch {
      res.status(500).json({ error: "failed" });
    }
  });

  const act = (path: string, verb: "confirm" | "unlock" | "revoke") =>
    router.post(`/appareils/${path}`, (req: Request, res: Response) => {
      const me = admin(req, res);
      if (!me) return;
      const id = idOf(req, res);
      if (!id) return;
      const target = registry.list().find((d) => d.id === id);
      if (verb === "unlock" && id === me.id) { res.status(409).json({ error: "un appareil ne se déverrouille pas lui-même" }); return; }
      if (verb === "confirm" && target && siteOnly(target.role)) {
        log(`[app] ${me.id}: REFUSED to confirm ${id}, of an administrator role`);
        res.status(403).json({ error: ADMIN_ROLES });
        return;
      }
      if (verb === "revoke") {
        if (id === me.id) { res.status(409).json({ error: "un appareil ne se révoque pas lui-même" }); return; }
        if (target?.state === "active" && isAdmin(target) && !registry.list().some((d) => d.id !== id && d.state === "active" && isAdmin(d))) {
          res.status(409).json({ error: "c'est le dernier administrateur actif" });
          return;
        }
      }
      if (!actOnDevice(registry, messages, verb, id, me.owner)) { res.status(404).json({ error: "no such device, or nothing to do" }); return; }
      log(`[app] ${me.id}: devices ${verb} ${id}`);
      const done = verb === "confirm" ? "a confirmé l'appareil" : verb === "unlock" ? "a déverrouillé le désarmement de l'appareil" : "a révoqué l'appareil";
      tell(`L'appareil « ${me.name} » ${done} « ${target?.name ?? id} » depuis l'application.`);
      res.json({ ok: true });
    });
  act("confirmer", "confirm");
  act("deverrouiller", "unlock");
  act("revoquer", "revoke");

  router.post("/appareils/essai", (req: Request, res: Response) => {
    const me = admin(req, res);
    if (!me) return;
    const id = idOf(req, res);
    if (!id) return;
    if (!testNotification(messages, id)) { res.status(404).json({ error: "no such active device" }); return; }
    log(`[app] ${me.id}: devices test notification to ${id}`);
    res.json({ ok: true });
  });
}
