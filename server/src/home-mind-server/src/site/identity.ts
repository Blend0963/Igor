/**
 * Who is asking, as the portal in front (Authelia, behind the reverse proxy)
 * says it: Remote-User and Remote-Groups.
 *
 * Those headers are believed ONLY when the request comes from the proxy's own
 * address. Anyone else on the network could write them himself; from any
 * other peer they are ignored and the request has no identity. The site never
 * sees a password: checking who someone is belongs to the portal alone.
 */
import type { Request } from "express";
import type { Identity } from "./roles.js";

const USER = /^[A-Za-z0-9._@-]{1,64}$/;

function peer(req: Request): string | undefined {
  const address = req.socket?.remoteAddress;
  return address?.startsWith("::ffff:") ? address.slice(7) : address;
}

function header(req: Request, name: string): string | undefined {
  const value = req.headers[name];
  // A header sent twice is a list: never guess which one the portal meant.
  return typeof value === "string" ? value : undefined;
}

export function identityOf(req: Request, trustedProxies: readonly string[]): Identity | undefined {
  const from = peer(req);
  if (!from || !trustedProxies.includes(from)) return undefined;
  const user = header(req, "remote-user")?.trim();
  if (!user || !USER.test(user)) return undefined;
  const groups = (header(req, "remote-groups") ?? "")
    .split(",")
    .map((g) => g.trim())
    .filter((g) => USER.test(g));
  const name = header(req, "remote-name")?.trim().slice(0, 80) || undefined;
  return { user, groups, name };
}
