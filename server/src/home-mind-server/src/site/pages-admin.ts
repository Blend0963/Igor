/**
 * Le site d'Igor, réduit à l'administration (croquis 249, validé le 2 janvier 2027) : six pages (État, Appareils, Clés des
 * services, Réglages, Mises à jour, Journaux), et rien d'autre dans un navigateur. Monté devant tout `/site` :
 *
 *   /site/app/…            les applications, le mur et le PC : jamais touchés, ils ont leur propre porte signée
 *   hors de la maison      403 : l'adresse du client (écrite par le mandataire de confiance) doit être privée, tunnel
 *                          compris ; `SITE_ADMIN_PARTOUT=1` lève cette règle, sans ôter la connexion du portail
 *   /site/, /site/<page>   la page, avec la colonne de gauche (admin.css, admin.js) ajoutée à l'envoi
 *   /site/<fichier>        seulement les fichiers de ces pages
 *   /site/api/<chemin>     seulement ce que ces pages appellent ; les droits restent vérifiés par site/router.ts
 *   tout le reste          404 : tableaux, fils, notes, agenda, carte, éditeur…
 *
 * Les fichiers des anciennes pages restent sur le disque : le mur les sert par sa porte (site/mur/onglets.ts).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { static as fichiers, Router, type NextFunction, type Request, type Response } from "express";
import { clientBehindProxy } from "./app-signature.js";

/** Adresse de la page → son fichier, et la classe qui dit laquelle c'est (admin.css, admin.js). */
export const PAGES_ADMIN: Readonly<Record<string, { fichier: string; page: string }>> = {
  "/": { fichier: "etat.html", page: "etat" },
  "/appareils": { fichier: "appareils.html", page: "appareils" },
  "/appareils.html": { fichier: "appareils.html", page: "appareils" },
  // Une seule page de réglages sur le disque (le mur s'en sert) : chaque adresse n'en montre que sa part.
  "/cles": { fichier: "reglages.html", page: "cles" },
  "/reglages": { fichier: "reglages.html", page: "reglages" },
  "/maj": { fichier: "maj.html", page: "maj" },
  "/journaux": { fichier: "journaux.html", page: "journaux" },
};
export const FICHIERS_ADMIN: ReadonlySet<string> = new Set([
  "favicon.svg", "admin.css", "admin.js", "etat.js", "maj.js", "coeur.css", "coeur-icones.js", "coeur.js", "journaux.js",
  "reglages-coeur.js", "reglages-modeles.js", "reglages-mur.js", "reglages-overpass.js", "reglages-interphone.js",
]);
export const API_ADMIN = /^\/api\/(me|devices|reglages|journaux|modeles-ia|interphone|etat|maj)(\/|$)/;
const POLICE = /^\/nives_static\/fonts\/[a-z0-9-]+\.woff2$/;

/** Une adresse de la maison : réseaux privés, tunnel compris. */
export function adressePrivee(ip: string | undefined): boolean {
  if (!ip) return false;
  const a = ip.toLowerCase().startsWith("::ffff:") ? ip.slice(7) : ip;
  const q = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a);
  if (q) {
    const [x, y, z, w] = q.slice(1).map(Number);
    if ([x, y, z, w].some((n) => n > 255)) return false;
    return x === 10 || x === 127 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168);
  }
  return a === "::1" || /^(f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):[0-9a-f:]+$/i.test(a);
}

export interface PagesAdminOptions { publicDir: string; cardsDir: string; version: string; trustedProxies: readonly string[]; partout?: boolean }

const message = (titre: string, texte: string, lien: boolean): string =>
  `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Igor</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#272727;color:#ece7de;font-family:Barlow,system-ui,sans-serif"><div style="text-align:center;padding:24px"><h1 style="font-weight:300">${titre}</h1><p style="color:#a9a398">${texte}</p>${lien ? '<p><a style="color:#e2a94a" href="/site/">Administration d\'Igor</a></p>' : ""}</div></body></html>`;

export function pagesAdmin(o: PagesAdminOptions): Router {
  const router = Router({ caseSensitive: true });
  const dossier = path.join(o.publicDir, "site");
  const v = encodeURIComponent(o.version);
  const rend = (fichier: string, page: string): string => readFileSync(path.join(dossier, fichier), "utf8")
    .replace("</head>", `<link rel="stylesheet" href="/site/admin.css?v=${v}">\n</head>`)
    .replace("<body>", `<body class="adm p-${page}" data-page="${page}">\n<script src="/site/admin.js?v=${v}"></script>`);

  router.use((req: Request, res: Response, next: NextFunction) => {
    if (/^\/app(\/|$)/.test(req.path)) return next("router");
    const client = clientBehindProxy(req, o.trustedProxies) ?? req.socket.remoteAddress;
    if (o.partout || adressePrivee(client)) return next();
    res.setHeader("Cache-Control", "no-store");
    if (req.path.startsWith("/api/")) return void res.status(403).json({ error: "réseau de la maison seulement" });
    res.status(403).type("html").send(message("Réseau de la maison seulement", "L'administration d'Igor s'ouvre depuis la maison ou par le tunnel.", false));
  });
  // Les routes de l'administration suivent, dans index.ts (createSiteRouter).
  router.use((req: Request, res: Response, next: NextFunction) => (API_ADMIN.test(req.path) ? next("router") : next()));

  router.get(Object.keys(PAGES_ADMIN), (req: Request, res: Response) => {
    const p = PAGES_ADMIN[req.path === "/" ? "/" : req.path.replace(/\/$/, "")];
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send(rend(p.fichier, p.page));
  });
  const servir = fichiers(dossier, { index: false, etag: false, lastModified: false, setHeaders: (res) => res.setHeader("Cache-Control", "no-store") });
  router.use((req: Request, res: Response, next: NextFunction) => (FICHIERS_ADMIN.has(req.path.slice(1)) ? servir(req, res, next) : next()));
  const polices = fichiers(path.join(o.cardsDir, "fonts"), { index: false, maxAge: "7d" });
  router.use("/nives_static/fonts", (req: Request, res: Response, next: NextFunction) => (POLICE.test(`/nives_static/fonts${req.path}`) ? polices(req, res, next) : next()));

  router.use((req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.path.startsWith("/api/") || req.method !== "GET") return void res.status(404).json({ error: "not found" });
    res.status(404).type("html").send(message("Page absente", "Ce site ne sert plus qu'à l'administration.", true));
  });
  return router;
}
