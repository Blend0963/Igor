/**
 * La porte du mur (/site/app/mur) : la seule partie du site qu'un NAVIGATEUR atteint sans le
 * portail (plan du mur, T3 et T4 ; conception de l'ordinateur du mur, §3). Le mur n'a aucun mot de passe :
 * son agent (signé, comme le téléphone) demande un lien à usage unique, le kiosque l'ouvre et
 * reçoit un cookie de 15 min que la page renouvelle (site/mur-session.ts).
 *
 *   POST /jeton        SIGNÉ (le même middleware que la porte des applications, app-signature.ts),
 *                      appareil d'un rôle `wall` → { url: "/site/app/mur/ouvrir?j=<jeton>" }
 *   POST /api/vivant   SIGNÉ, appareil `wall` → { muette_ms: ms depuis la dernière demande de la page | null,
 *                      session: l'appareil a-t-il un cookie encore valable }
 *                      (le chien de garde de l'agent : une page bloquée sur « Reconnexion… » se tait ; sans session,
 *                      l'agent relance le navigateur tout de suite)
 *   POST /api/page     SIGNÉ, appareil `wall`, {ouverte:false} → { ok } : la fenêtre web du mur s'est fermée
 *   GET  /ouvrir?j=    pose le cookie `igor_mur` puis 302 vers /site/app/mur/ ; sinon 403 et une
 *                      page « Le mur se reconnecte » (site/mur/reconnexion.ts) qui ne dit rien de plus ; le journal dit la raison (inconnu ou expiré)
 *   Avec le cookie seulement (Path=/site/app/mur : jamais envoyé ailleurs, jamais lu ailleurs) :
 *   POST /renouveler   un nouveau cookie, l'ancien tombe
 *   GET  /             la page de la toile
 *   GET  /cartes.js    le paquet de cartes (le même fichier que /site/nives_static/igor-wall.js)
 *   GET  /site-hass.js le remplaçant de Home Assistant pour les cartes (public/site/site-hass.js)
 *   /api/*             les routeurs `api` (la toile) puis, clé ouverte, l'API du site (router.ts
 *                      `siteApiRoutes`), avec `req.role` = le rôle effectif
 *
 * À CHAQUE demande : le cookie, puis l'appareil encore actif, puis son rôle (toujours `wall`),
 * puis le rôle effectif selon la clé (key-gate.ts). Rien ici ne lit les en-têtes du portail
 * (Remote-User…) ; un rôle verrouillé n'atteint pas l'API du site (403).
 * À monter AVANT la porte des applications (/site/app), qui refuserait tout ce qui n'est pas signé.
 */
import path from "node:path";
import { raw, Router, type NextFunction, type Request, type Response } from "express";
import type { DeviceRegistry } from "./devices.js";
import type { Identity, Role } from "./roles.js";
import { SESSION_MS, type SessionsMur } from "./mur-session.js";
import { etatCle, roleEffectif, type LireEtat } from "./key-gate.js";
import { clientBehindProxy, signedHeadersPresent, verifySigned, type Signed } from "./app-signature.js";
import { SITE_PAGE_CSP } from "./page.js";
import { RECONNEXION, RECONNEXION_CSP } from "./mur/reconnexion.js";

export const COOKIE_MUR = "igor_mur";
export const CHEMIN_MUR = "/site/app/mur";

export interface MurOptions {
  registry: DeviceRegistry;
  sessions: SessionsMur;
  roles: readonly Role[];
  /** L'état d'une entité de Home Assistant (la clé) : undefined, ou une panne, verrouille. */
  readState: LireEtat;
  /** L'API du site (router.ts `siteApiRoutes`), qui suppose `req.role` posé. */
  siteApi: Router;
  /** Le chemin du fichier HTML de la toile (public/site/mur-toile.html). */
  page: string;
  /** Le chemin du paquet de cartes (igor-wall.js). */
  cartes: string;
  /** Le nom public du site, tel que les appareils le signent. */
  host: string;
  /** Des routeurs montés sous /api après l'identité (la toile), atteints même verrouillé. */
  api?: Router[];
  /** Les pages du site adaptées au mur (mur/onglets.ts), sous /onglets : elles revérifient la clé elles-mêmes. */
  onglets?: Router;
  /** L'agent dit que la fenêtre web du mur s'est fermée (POST /api/page {ouverte:false}, signé) : le site oublie la page de cet appareil. */
  pageFermee?: (deviceId: string) => void;
  /** Les adresses du mandataire : quand elles sont données, personne d'autre n'a de réponse. */
  trustedProxies?: readonly string[];
  log?: (line: string) => void;
}

type Mur = Signed & { who?: Identity };

/** La toile : la politique des pages du site, plus ses fenêtres d'onglets (les pages du site, même origine, L4). */
export const TOILE_CSP = `${SITE_PAGE_CSP}; frame-src 'self'`;
const MAX_AGE = Math.round(SESSION_MS / 1000);

/** La valeur du cookie `igor_mur`, ou "" (le premier, s'il y en a plusieurs). */
function cookieMur(req: Request): string {
  const header = typeof req.headers.cookie === "string" ? req.headers.cookie : "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === COOKIE_MUR) return part.slice(i + 1).trim();
  }
  return "";
}

function poserCookie(res: Response, cookie: string): void {
  res.setHeader("Set-Cookie", `${COOKIE_MUR}=${cookie}; Path=${CHEMIN_MUR}; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Strict`);
}

function reconnexion(res: Response): void {
  res.status(403);
  res.setHeader("Content-Security-Policy", RECONNEXION_CSP);
  res.setHeader("Referrer-Policy", "no-referrer");
  res.type("html").send(RECONNEXION);
}

export function createMurRouter(opts: MurOptions): Router {
  const log = opts.log ?? ((line: string) => console.log(line));
  const router = Router();
  // Un appareil retiré : ses liens et ses sessions tombent aussitôt (en plus de la vérification à chaque demande).
  opts.registry.quandRetire?.((id) => opts.sessions.oublier(id));

  /** Le rôle d'appareil enregistré pour cet id, seulement s'il est actif et de rôle `wall`. */
  const roleMur = (deviceId: string): { role: Role; name: string } | undefined => {
    if (!opts.registry.isActive(deviceId)) return undefined;
    const d = opts.registry.list().find((x) => x.id === deviceId && x.state === "active");
    const role = d && opts.roles.find((r) => r.device && r.name === d.role);
    return role?.wall ? { role, name: d!.name } : undefined;
  };

  router.use((req: Mur, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (opts.trustedProxies) {
      const client = clientBehindProxy(req, opts.trustedProxies);
      if (!client) {
        res.status(404).end();
        return;
      }
      req.ip_ = client;
    }
    next();
  });

  // L'agent demande un lien : signé, comme toute demande d'un appareil. Même verrouillé (la page
  // montre alors l'écran verrouillé) : c'est le rôle enregistré qui doit être `wall`.
  router.post(
    "/jeton",
    signedHeadersPresent(opts.registry),
    raw({ type: () => true, limit: 1024 }),
    verifySigned({ devices: opts.registry, roles: opts.roles, host: opts.host, readState: opts.readState, log }),
    (req: Mur, res: Response) => {
      const d = req.device!;
      if (!roleMur(d.id)) {
        log(`[mur] ${d.id} (${d.role}): REFUSED a link (not a wall role)`);
        res.status(403).json({ error: "not allowed" });
        return;
      }
      res.json({ url: `${CHEMIN_MUR}/ouvrir?j=${opts.sessions.lien(d.id)}` });
    },
  );

  // Le chien de garde de l'agent (signé, comme /jeton ; sous api/ pour la porte Nginx) : depuis combien de temps la
  // page du kiosque n'a rien demandé avec un cookie valable. Une page restée sur « Reconnexion… » se tait : l'agent
  // fait alors relancer le navigateur. Rien d'autre : ni le cookie, ni l'adresse, ni ce que montre la page.
  router.post(
    "/api/vivant",
    signedHeadersPresent(opts.registry),
    raw({ type: () => true, limit: 1024 }),
    verifySigned({ devices: opts.registry, roles: opts.roles, host: opts.host, readState: opts.readState, log }),
    (req: Mur, res: Response) => {
      const d = req.device!;
      if (!roleMur(d.id)) {
        res.status(403).json({ error: "not allowed" });
        return;
      }
      // `session` : l'appareil a-t-il un cookie encore valable ? Faux, l'agent relance le navigateur tout de suite.
      res.json({ muette_ms: opts.sessions.muetteDepuis(d.id), session: opts.sessions.aUneSession(d.id) });
    },
  );

  // La fenêtre web du mur s'est fermée (geste, ×, plantage) : l'agent le dit (signé, comme /api/vivant). Seul
  // `{ouverte:false}` est compris ; le site oublie la page retenue pour cet appareil. Rien d'autre n'est lu.
  router.post(
    "/api/page",
    signedHeadersPresent(opts.registry),
    raw({ type: () => true, limit: 1024 }),
    verifySigned({ devices: opts.registry, roles: opts.roles, host: opts.host, readState: opts.readState, log }),
    (req: Mur, res: Response) => {
      const d = req.device!;
      if (!roleMur(d.id)) {
        res.status(403).json({ error: "not allowed" });
        return;
      }
      let corps: unknown;
      try {
        corps = JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "");
      } catch {
        corps = undefined;
      }
      const c = corps as { ouverte?: unknown } | null | undefined;
      if (!c || typeof c !== "object" || Object.keys(c).length !== 1 || c.ouverte !== false) {
        res.status(400).json({ error: "bad request" });
        return;
      }
      opts.pageFermee?.(d.id);
      res.json({ ok: true });
    },
  );

  router.get("/ouvrir", (req: Mur, res: Response) => {
    const j = typeof req.query.j === "string" ? req.query.j : "";
    const ouvert = j ? opts.sessions.ouvrir(j) : undefined;
    if (!ouvert || !roleMur(ouvert.deviceId)) {
      if (ouvert) opts.sessions.oublier(ouvert.deviceId);
      // Ni le jeton ni la raison pour le navigateur : la même page pour tout refus. Le journal, lui, dit pourquoi
      // (sans jeton) : un lien inconnu (faux, déjà servi) ou expiré (plus de 60 s) ; sinon l'appareil n'est plus un mur.
      log(`[mur] ${req.ip_ ?? "?"}: a link refused (${ouvert ? "appareil retiré" : opts.sessions.raisonLien(j)})`);
      reconnexion(res);
      return;
    }
    poserCookie(res, ouvert.cookie);
    res.setHeader("Referrer-Policy", "no-referrer");
    res.redirect(302, `${CHEMIN_MUR}/`);
  });

  // Tout le reste : le cookie, l'appareil actif et `wall`, puis le rôle selon la clé, à chaque demande.
  router.use((req: Mur, res: Response, next: NextFunction) => {
    const cookie = cookieMur(req);
    const deviceId = cookie ? opts.sessions.qui(cookie) : undefined;
    const mur = deviceId ? roleMur(deviceId) : undefined;
    if (!deviceId || !mur) {
      if (deviceId) opts.sessions.oublier(deviceId);
      // Un cookie présenté et refusé : pourquoi, sans le cookie. Sans cookie du tout, rien à dire (la page se charge).
      if (cookie) log(`[mur] ${req.ip_ ?? "?"}: cookie refused (${deviceId ? "appareil retiré" : opts.sessions.raisonCookie(cookie)})`);
      if (req.method === "GET" && !req.path.startsWith("/api/") && req.path !== "/api") reconnexion(res);
      else res.status(401).json({ error: "refused" });
      return;
    }
    const cle = etatCle(opts.readState);
    const effectif = roleEffectif(mur.role, opts.roles, cle);
    req.role = effectif;
    // Pas une personne : un nom qui ne peut être celui d'aucun compte du portail.
    req.who = { user: `mur:${deviceId}`, groups: [], name: mur.name };
    res.locals.murDevice = deviceId;
    res.locals.murCookie = cookie;
    // Verrouillé dès que la clé n'est pas exactement « on », même pour un rôle sans key_locked.
    res.locals.murVerrouille = effectif !== mur.role || cle !== "on";
    next();
  });

  router.post("/renouveler", (_req: Mur, res: Response) => {
    const neuf = opts.sessions.renouveler(String(res.locals.murCookie));
    if (!neuf) {
      res.status(401).json({ error: "refused" });
      return;
    }
    poserCookie(res, neuf);
    res.json({ ok: true });
  });

  // Les fichiers livrés avec l'image, envoyés tels quels (sans cache : le cookie les garde).
  const servir = (fichier: string, csp?: string) => (_req: Request, res: Response) => {
    if (csp) res.setHeader("Content-Security-Policy", csp);
    res.sendFile(path.resolve(fichier), { cacheControl: false, lastModified: false, etag: false }, (err) => {
      if (err && !res.headersSent) res.status(404).json({ error: "not found" });
    });
  };
  router.get("/", servir(opts.page, TOILE_CSP));
  router.get("/cartes.js", servir(opts.cartes));
  router.get("/site-hass.js", servir(path.join(path.dirname(opts.page), "site-hass.js")));
  // Les polices d'Igor (Barlow, Rubik), à côté du fichier des cartes : un nom simple, rien d'autre.
  router.get("/fonts/:fichier", (req: Request, res: Response) => {
    const f = String(req.params.fichier ?? "");
    if (!/^[a-z0-9-]{1,80}\.woff2$/.test(f)) { res.status(404).json({ error: "not found" }); return; }
    res.type("font/woff2");
    servir(path.join(path.dirname(opts.cartes), "fonts", f))(req, res);
  });

  // La toile d'abord (même verrouillée : elle ne rend alors que le mode) ; l'API du site seulement clé ouverte.
  const verrou = (_req: Request, res: Response, next: NextFunction) => {
    if (res.locals.murVerrouille) {
      res.status(403).json({ error: "verrouille" });
      return;
    }
    next();
  };
  if (opts.onglets) router.use("/onglets", verrou, opts.onglets);
  router.use("/api", ...(opts.api ?? []), verrou, opts.siteApi);

  router.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "not found" });
  });
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = (err as { status?: number })?.status === 413 ? 413 : 400;
    res.status(status).json({ error: status === 413 ? "too large" : "bad request" });
  });
  return router;
}
