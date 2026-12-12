/**
 * La signature des appareils, en middlewares partagés par la porte des applications
 * (app-router.ts) et par la porte du mur (mur-router.ts, `POST /jeton`) : une seule
 * vérification, jamais recopiée.
 *
 *  - `pairUnderProxy` : l'adresse du client, seulement derrière le mandataire de confiance.
 *  - `signedHeadersPresent` : avant de lire un corps, les quatre en-têtes bien formés et un
 *    appareil actif ; sinon 401 « refused », connexion fermée.
 *  - `verifySigned` : la vraie vérification (devices.ts `verify`) sur le corps déjà lu en
 *    octets, puis le rôle de l'appareil, recalculé selon la clé (key-gate.ts).
 *
 * Aucun de ces middlewares ne lit les en-têtes du portail (Remote-User…).
 */
import { createHash } from "node:crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { Device, DeviceRegistry } from "./devices.js";
import type { Role } from "./roles.js";
import { etatCle, roleEffectif, type LireEtat } from "./key-gate.js";

export type Signed = Request & { device?: Device; role?: Role; ip_?: string };

/** La forme des en-têtes de signature (devices.ts : 12 octets en hex, ms, nonce, ECDSA en base64). */
export const SIGNED_HEADER = {
  device: /^[0-9a-f]{24}$/,
  time: /^\d{1,16}$/,
  nonce: /^[A-Za-z0-9_-]{8,64}$/,
  signature: /^[A-Za-z0-9+/]{16,1024}={0,2}$/,
};

const IP = /^[0-9a-fA-F.:]{3,45}$/;

export function single(req: Request, name: string): string {
  const value = req.headers[name];
  return typeof value === "string" ? value : "";
}

/**
 * L'adresse du client quand la demande vient du mandataire de confiance, sinon undefined.
 * Le mandataire écrit l'adresse du client en dernier : ce qu'un client a écrit avant n'est pas cru.
 */
export function clientBehindProxy(req: Request, trustedProxies: readonly string[]): string | undefined {
  const address = req.socket?.remoteAddress;
  const peer = address?.startsWith("::ffff:") ? address.slice(7) : address;
  if (!peer || !trustedProxies.includes(peer)) return undefined;
  const forwarded = single(req, "x-forwarded-for").split(",").pop()!.trim();
  return IP.test(forwarded) ? forwarded : peer;
}

/** Les quatre en-têtes bien formés et un appareil actif ; sinon 401, sans lire le corps. */
export function signedHeadersPresent(devices: Pick<DeviceRegistry, "isActive">): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const device = single(req, "x-igor-device");
    const ok =
      SIGNED_HEADER.device.test(device) &&
      SIGNED_HEADER.time.test(single(req, "x-igor-time")) &&
      SIGNED_HEADER.nonce.test(single(req, "x-igor-nonce")) &&
      SIGNED_HEADER.signature.test(single(req, "x-igor-signature")) &&
      (devices.isActive?.(device) ?? true);
    if (ok) return next();
    res.setHeader("Connection", "close");
    res.status(401).json({ error: "refused" });
  };
}

export interface VerifyOptions {
  devices: DeviceRegistry;
  roles: readonly Role[];
  /** Le nom public du site, tel que les appareils le signent. Jamais pris dans la demande. */
  host: string;
  /** L'état de la clé ; absent : clé inconnue, donc un rôle `key_locked` est verrouillé. */
  readState?: LireEtat;
  log: (line: string) => void;
}

const SANS_ETAT: LireEtat = () => undefined;

/**
 * La vérification de la signature sur le corps déjà lu (un Buffer dans `req.body`), puis
 * `req.device` et `req.role` (le rôle effectif selon la clé). 401 sinon ; 403 sans rôle.
 */
export function verifySigned(o: VerifyOptions): RequestHandler {
  return (req: Signed, res: Response, next: NextFunction) => {
    const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const verified = o.devices.verify(
      {
        deviceId: single(req, "x-igor-device"),
        method: req.method,
        host: o.host,
        url: req.originalUrl,
        time: Number(single(req, "x-igor-time") || NaN),
        nonce: single(req, "x-igor-nonce"),
        bodyHash: createHash("sha256").update(body).digest("hex"),
        signature: single(req, "x-igor-signature"),
      },
      req.ip_,
    );
    if (!verified.ok) {
      if (verified.error === "clock") {
        res.status(401).json({ error: "clock", serverTime: verified.serverTime });
        return;
      }
      if (verified.error === "replayed") o.log(`[app] ${req.ip_}: a request played twice (${single(req, "x-igor-device").slice(0, 24).replace(/[^0-9a-f]/g, "")})`);
      res.status(401).json({ error: verified.error === "replayed" ? "replayed" : "refused" });
      return;
    }
    const role = o.roles.find((r) => r.device && r.name === verified.device.role);
    if (!role) {
      res.status(403).json({ error: "no role" });
      return;
    }
    req.device = verified.device;
    req.role = roleEffectif(role, o.roles, etatCle(o.readState ?? SANS_ETAT));
    next();
  };
}
