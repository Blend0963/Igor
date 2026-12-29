/**
 * « Tout ce qu'a le téléphone » sur le mur (conception « le mur complet », 13 décembre 2026, lot L4).
 *
 * Clé présente, le mur a tout ce qu'a le propriétaire : Santé, Sport, Météo, Agenda, Notes, Fils, Mémoire,
 * Rappels, Coûts, Réglages d'Igor. On ne redessine rien : les pages du site (public/site/*.html) sont servies
 * au mur par SA porte, adaptées au portrait par une feuille de style, et leurs appels d'API passent par le
 * montage du propriétaire, sous la même porte. Deux routeurs :
 *
 *   GET /site/app/mur/onglets/<page>          la page du site (fils, memoire, rappels, couts, agenda, notes,
 *                                              sante, sport, reglages), ses adresses réécrites pour le mur
 *   GET /site/app/mur/onglets/<fichier>       un fichier de ces pages (liste fermée : js, css, json, svg),
 *                                              réécrit de même ; plus la feuille du mur `mur-onglets.css`
 *   /site/app/mur/api/moi/*                    l'API du site (router.ts `siteApiRoutes`, avec les routes du
 *                                              cœur et de la montre) pour le PROPRIÉTAIRE de l'appareil du mur,
 *                                              seulement pour les chemins de `CHEMINS_MOI`
 *
 * Règle (décidée) : clé présente (`res.locals.murDevice` posé et `murVerrouille` exactement faux) ; clé retirée,
 * chaque adresse ci-dessus est refusée (403), quoi que dise le reste. La porte du mur (mur-router.ts) a déjà
 * vérifié le cookie, l'appareil actif et son rôle `wall` ; ici, la personne est le propriétaire (`owner`) de
 * l'appareil (sans propriétaire : 403), avec un rôle de personne construit à partir du rôle du mur
 * (`roleDuProprietaire`) : jamais un rôle d'appareil ; ses lectures et ses appels de services restent ceux du
 * rôle du mur (services, entités protégées), y compris dans les Fils. Réglages, Mémoire, Coûts et Fils ne
 * s'ouvrent que si le propriétaire de l'appareil du mur EST le propriétaire d'Igor et que ce réglage est posé
 * (403 sinon) ; l'appairage de Home Assistant et le redémarrage du cœur sont refusés au mur (403) dans tous
 * les cas. Les routes du site font ensuite leurs propres vérifications, les mêmes que sur le site
 * (`X-Igor-Site` sur les gestes…) ;
 * les secrets des Réglages restent en écriture seule (aucune route ne les relit). Rien ici ne lit les en-têtes
 * du portail. Limite assumée : clé en place, quelqu'un devant le mur voit tout.
 */
import path from "node:path";
import { readFile } from "node:fs/promises";
import { Router, type NextFunction, type Request, type Response } from "express";
import type { Identity, Role } from "../roles.js";
import { SITE_PAGE_CSP } from "../page.js";

/** Les pages du site servies au mur, par onglet : le nom de la page est celui de son fichier HTML. */
export const PAGES_ONGLETS = ["fils", "memoire", "rappels", "couts", "agenda", "notes", "sante", "sport", "reglages", "journaux"] as const;
/** La feuille du mur, qui adapte les pages au portrait (servie avec elles). */
export const FEUILLE_MUR = "mur-onglets.css";
/** Les fichiers de ces pages, et rien d'autre (aucun chemin, aucune autre extension). */
export const FICHIERS_ONGLETS = [
  "favicon.svg", "coeur.css", "coeur-icones.js", "coeur.js",
  "fils.js", "memoire.js", "rappels.js", "couts.js", "journaux.js",
  "agenda.css", "agenda.js", "notes.css", "notes-titre.js", "notes.js",
  "sante.css", "sante.js", "activites.js", "activites.json", "sport.css", "sport-calculs.js", "sport-carte.js", "sport.js",
  "reglages-coeur.js", "reglages-modeles.js", "reglages-mur.js", "reglages-overpass.js", "reglages-interphone.js", FEUILLE_MUR,
] as const;
/** Les pages qui dessinent une carte (Mapbox) : la politique de la carte, comme sur le site (index.ts). */
const PAGES_CARTE = new Set(["sport"]);

/**
 * Les chemins de l'API du propriétaire servis au mur (sous /api/moi), sans casse, décodés : ceux qu'appellent
 * les pages ci-dessus. Tout le reste (Igor, la phrase, le lieu, l'éditeur, les appareils, la boîte, la musique,
 * les états, les services…) répond 404 : la toile a déjà sa propre API, inchangée.
 */
export const CHEMINS_MOI = /^\/(me|fils|memoire|rappels|couts|journaux|notes|agenda|meteo|montre|reglages|modeles-ia)(\/|$)|^\/(igor\/(stt|tts)|pieces\/agir|bourse\/portefeuille)\/?$/i;
/** Les pages que le rôle de personne du mur ouvre (« appareils » : le droit des Réglages d'Igor, comme sur le site). */
const PAGES_DU_PROPRIETAIRE = ["fils", "memoire", "rappels", "couts", "agenda", "notes", "sante", "sport", "journaux"];
/** « appareils » (le droit des Réglages d'Igor) : seulement si l'appareil du mur est celui du propriétaire d'Igor. */
const PAGE_REGLAGES = "appareils";
/** Ce que seul le propriétaire d'Igor (réglage `proprietaire` posé, et c'est lui) ouvre au mur : Réglages (avec les Modèles d'IA), Mémoire, Coûts, Fils (avec leur dictée, leur voix et leurs boutons ⚡). */
export const CHEMINS_DU_PROPRIETAIRE = /^\/((reglages|modeles-ia|memoire|couts|journaux|fils)(\/|$)|igor\/(stt|tts)\/?$|pieces\/agir\/?$|bourse\/portefeuille\/?$)/i;
/**
 * Lus seulement (croquis 193, page Bourse) : le portefeuille se regarde au mur, clé présente, par le propriétaire d'Igor ;
 * il ne s'écrit que depuis l'application et le site.
 */
export const CHEMINS_LUS_SEULEMENT = /^\/bourse\/portefeuille\/?$/i;
/** Jamais au mur, même pour le propriétaire : l'appairage de Home Assistant et l'arrêt du cœur. */
export const CHEMINS_JAMAIS_AU_MUR = /^\/reglages\/(ha|coeur\/redemarrer)(\/|$)/i;

const BASE_MUR = "/site/app/mur";
const PAGES = new Set<string>(PAGES_ONGLETS);
const FICHIERS = new Set<string>(FICHIERS_ONGLETS);

/**
 * Les adresses d'une page du site (ou de l'un de ses fichiers), réécrites pour le mur : l'API vers celle du
 * propriétaire (/site/app/mur/api/moi), la carte vers celle du mur, les cartes d'Igor vers le paquet du mur,
 * une page ou un fichier connus vers /site/app/mur/onglets/… ; toute autre adresse du site reste telle quelle
 * (elle mène au portier, que le mur ne passe pas : la feuille du mur cache ces liens). Un seul passage : une
 * adresse déjà réécrite ne l'est pas deux fois.
 */
export function adapterAuMur(texte: string): string {
  return texte.replace(/\/site\/(api(?![A-Za-z0-9_-])|geo\/|nives_static\/igor-wall\.js|nives_static\/fonts\/|[a-z0-9-]+(?:\.(?:js|css|json|svg))?(?![A-Za-z0-9_.-]))/g, (tout: string, quoi: string) => {
    if (quoi === "api") return `${BASE_MUR}/api/moi`;
    if (quoi === "geo/") return `${BASE_MUR}/api/geo/`;
    if (quoi === "nives_static/igor-wall.js") return `${BASE_MUR}/cartes.js`;
    if (quoi === "nives_static/fonts/") return `${BASE_MUR}/fonts/`;
    if (PAGES.has(quoi) || FICHIERS.has(quoi)) return `${BASE_MUR}/onglets/${quoi}`;
    return tout;
  });
}

/** La page HTML adaptée : ses adresses, puis la feuille du mur en dernier (elle l'emporte sur celles de la page). */
export function pageDuMur(html: string): string {
  const adaptee = adapterAuMur(html).replace(/<html(\s|>)/i, '<html class="mur" data-mur="1"$1');
  const feuille = `<link rel="stylesheet" href="${BASE_MUR}/onglets/${FEUILLE_MUR}">`;
  return /<\/head>/i.test(adaptee) ? adaptee.replace(/<\/head>/i, `${feuille}\n</head>`) : feuille + adaptee;
}

/** Le rôle de personne du mur, clé présente : celui du mur, sans rien d'un appareil, avec les pages du propriétaire. */
export function roleDuProprietaire(mur: Role, proprietaireDIgor = false): Role {
  return {
    ...mur,
    device: false, admin: false, wall: undefined, key_locked: undefined, views: undefined,
    phone: "none", vehicle: false, disarm: false, notify: false, sendPosition: false, positions: [],
    groups: [], users: [], edit: [],
    pages: [...new Set([...mur.pages, ...PAGES_DU_PROPRIETAIRE, ...(proprietaireDIgor ? [PAGE_REGLAGES] : [])])],
  };
}

/** Le propriétaire de l'appareil du mur est le propriétaire d'Igor (réglage `proprietaire` posé, et c'est lui). */
export const estProprietaireDIgor = (proprietaireDeLAppareil: string | undefined, igor: string | undefined): boolean =>
  typeof igor === "string" && igor !== "" && !!proprietaireDeLAppareil && igor === proprietaireDeLAppareil;

const ouvert = (res: Response): boolean => typeof res.locals.murDevice === "string" && res.locals.murDevice !== "" && res.locals.murVerrouille === false;

const PAGE_FERMEE = '<!doctype html>\n<html lang="fr"><head><meta charset="utf-8"><title>Igor</title></head><body><p>La clé n\'est pas dans son réceptacle.</p></body></html>\n';

/** Les pages du site pour le mur (monté sous /site/app/mur/onglets, après la vérification de la session). */
export function createOngletsMurRouter(o: { dossier: string; log?: (l: string) => void }): Router {
  const log = o.log ?? (() => {});
  const router = Router();
  router.use((req: Request, res: Response, next: NextFunction) => {
    if (ouvert(res)) return next();
    log(`[mur] ${String(res.locals.murDevice ?? "?")}: page refusée (clé retirée)`);
    res.status(403).type("html").send(PAGE_FERMEE);
  });
  router.get("/:nom", async (req: Request, res: Response) => {
    const nom = String(req.params.nom ?? "");
    const page = PAGES.has(nom);
    if (!page && !FICHIERS.has(nom)) return void res.status(404).json({ error: "not found" });
    const fichier = path.join(o.dossier, page ? `${nom}.html` : nom);
    let texte: string;
    try {
      texte = await readFile(fichier, "utf8");
    } catch {
      return void res.status(404).json({ error: "not found" });
    }
    const ext = page ? ".html" : path.extname(nom);
    if (page && PAGES_CARTE.has(nom)) res.setHeader("Content-Security-Policy", SITE_PAGE_CSP);
    res.setHeader("Referrer-Policy", "no-referrer");
    res.type(ext === ".svg" ? "image/svg+xml" : ext);
    res.send(page ? pageDuMur(texte) : ext === ".svg" ? texte : adapterAuMur(texte));
  });
  return router;
}

type Personne = Request & { who?: Identity; role?: Role; deMur?: boolean };

/**
 * L'API du propriétaire pour le mur (monté sous /api/moi, derrière le verrou de la porte du mur) : la clé
 * revérifiée, la personne (le propriétaire de l'appareil du mur), son rôle de personne, la liste des chemins,
 * puis `api` (siteApiRoutes avec le cœur et la montre). Rien ne passe au reste de l'API du mur.
 */
export function moiDuMur(o: {
  api: Router;
  /** Le propriétaire et le nom de l'appareil actif `appareil`, ou undefined. */
  proprietaireDe: (appareil: string) => { owner: string; name: string } | undefined;
  /** Le propriétaire d'Igor (réglage `proprietaire`), ou undefined tant qu'il n'est pas posé. */
  proprietaire: () => string | undefined;
  log?: (l: string) => void;
}): Router {
  const log = o.log ?? (() => {});
  const router = Router();
  router.use((req: Personne, res: Response, next: NextFunction) => {
    if (!ouvert(res)) return void res.status(403).json({ error: "verrouille" });
    let chemin = req.path;
    try { chemin = decodeURIComponent(chemin); } catch { return void res.status(404).json({ error: "not found" }); }
    if (!CHEMINS_MOI.test(req.path) || !CHEMINS_MOI.test(chemin)) return void res.status(404).json({ error: "not found" });
    const appareil = String(res.locals.murDevice);
    const p = o.proprietaireDe(appareil);
    if (!p || !p.owner || !req.role) {
      log(`[mur] ${appareil}: pages du propriétaire refusées (appareil sans propriétaire)`);
      return void res.status(403).json({ error: "ce mur n'a pas de propriétaire" });
    }
    if (CHEMINS_JAMAIS_AU_MUR.test(req.path) || CHEMINS_JAMAIS_AU_MUR.test(chemin)) {
      log(`[mur] ${appareil}: ${req.method} /${chemin.split("/").slice(1, 3).join("/")} refusé (appairage et arrêt hors du mur)`);
      return void res.status(403).json({ error: "l'appairage de Home Assistant et le redémarrage se font hors du mur" });
    }
    const igor = o.proprietaire();
    const proprietaireDIgor = estProprietaireDIgor(p.owner, igor);
    if (!proprietaireDIgor && (CHEMINS_DU_PROPRIETAIRE.test(req.path) || CHEMINS_DU_PROPRIETAIRE.test(chemin))) {
      log(`[mur] ${appareil}: /${chemin.split("/")[1] ?? ""} refusé (le propriétaire de ce mur n'est pas celui d'Igor, ou Igor n'en a pas)`);
      return void res.status(403).json({ error: "réservé au propriétaire d'Igor" });
    }
    if (req.method !== "GET" && (CHEMINS_LUS_SEULEMENT.test(req.path) || CHEMINS_LUS_SEULEMENT.test(chemin))) {
      log(`[mur] ${appareil}: ${req.method} /${chemin.split("/")[1] ?? ""} refusé (lu seulement au mur)`);
      return void res.status(405).json({ error: "lecture seulement au mur" });
    }
    req.who = { user: p.owner, groups: [], name: p.owner };
    req.role = roleDuProprietaire(req.role, proprietaireDIgor);
    (req as Personne).deMur = true;
    if (req.method !== "GET" && req.method !== "HEAD") log(`[mur] ${appareil}: ${req.method} /${chemin.split("/")[1] ?? ""} pour le propriétaire`);
    o.api(req, res, (err?: unknown) => {
      if (err) return next(err);
      if (!res.headersSent) res.status(404).json({ error: "not found" });
    });
  });
  return router;
}
