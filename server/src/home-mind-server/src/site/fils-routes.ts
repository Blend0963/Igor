/**
 * Les routes des fils (contrat K3), les mêmes pour les deux portes :
 *
 *   GET    /fils?q=&n=50          la liste de vos fils (recherche dans les titres et les messages)
 *   POST   /fils                  { titre?, mode?, memoire?, projet? } → { id }
 *   GET    /fils/:id              le fil, ses messages (étapes, pièces), `enCours` et le texte `partiel`
 *   PATCH  /fils/:id              { titre?, epingle?, memoire?, projet?, modele?, effort? } ; titre null ou vide : Igor choisit → { ok, titre? }
 *   DELETE /fils/:id              → 204 (messages, mémoire propre au fil, fiche)
 *   POST   /fils/:id/message      { texte, images? } → text/event-stream (`data: {type…}`)
 *   POST   /fils/:id/arreter      → 204
 *   POST   /fils/:id/tronquer     { messageId } : modifier le dernier message, régénérer
 *   GET    /fils/:id/export?format=md|pdf|docx
 *   GET    /fils/:id/media/:mid   un fichier produit par un outil, cité dans ce fil
 *   GET    /fils/modeles          les modèles proposables (propriétaire)
 *   GET|POST /fils/projets, PATCH|DELETE /fils/projets/:pid
 *
 * Porte « site » (site/router.ts, derrière le portier) : la personne est
 * `req.who.user` ; il faut la page `fils` dans le rôle (pas un rôle d'appareil),
 * `talk` pour écrire, et `X-Igor-Site: 1` sur toute écriture.
 * Porte « app » (site/app-router.ts, requête signée) : un appareil dont le rôle
 * est `admin`, et que quelqu'un a confirmé ; la personne est ce propriétaire.
 * Le PC (rôle `bureau`, décision du 26 décembre 2026) entre aussi, pour son
 * propriétaire : les mêmes fils que son téléphone, les mêmes routes. Son tour
 * reste celui d'un appareil (`Personne.portee` : la portée de son rôle, relue à
 * chaque requête) ; sans portée calculable, il n'entre pas.
 * Le corps y est lu tel que le routeur l'a gardé (octets bruts, signés).
 */
import { json, type NextFunction, type Request, type Response, type Router } from "express";
import type { Role } from "./roles.js";
import type { Identity } from "./roles.js";
import { Fils, FilsErreur, type Personne } from "./fils.js";
import { appareilPersonnel, canCall, canRead } from "./roles.js";
import type { Device } from "./devices.js";
import type { DemandePieces } from "../pieces/demande.js";
import type { DeviceReach } from "../llm/device-turn.js";
import { demandeDeLAppareil, demandeDuSite } from "../pieces/portes.js";

/** Ce qu'aucun bouton ne lance (router.ts NEVER) : la porte des fils n'est ouverte qu'aux appareils administrateurs. */
const JAMAIS = /^(hassio\.|homeassistant\.(stop|restart|reload_all|reload_core_config|set_location)$|shell_command\.|python_script\.|pyscript\.|recorder\.|backup\.|system_log\.|logger\.|persistent_notification\.dismiss_all$)/;

/** Le plus gros corps : 4 images de 8 Mo en tout, en base64, et le texte. */
export const FILS_MAX_BODY = 12 * 1024 * 1024;
const HEARTBEAT_MS = 15_000;

type Porte = "site" | "app";
type Asked = Request & { who?: Identity; role?: Role; device?: { id: string; owner?: string }; personne?: Personne };

/**
 * `reachOf` (porte « app » seulement) : la portée d'un rôle d'appareil, celle de `/states`, `/service` et `/igor/ask`
 * (site/app-router.ts `deviceReach`). Sans elle, un PC n'entre pas dans les fils.
 */
export function mountFils(router: Router, fils: Fils, porte: Porte, log: (line: string) => void = (l) => console.log(l), proprietaire?: () => string | undefined, reachOf?: (role: Role) => Promise<DeviceReach>): void {
  if (porte === "site") router.use("/fils", json({ limit: FILS_MAX_BODY }));

  const bodyOf = (req: Request): Record<string, unknown> => {
    let b: unknown = req.body;
    if (Buffer.isBuffer(b)) {
      try {
        b = b.length ? JSON.parse(b.toString("utf8")) : {};
      } catch {
        throw new FilsErreur(400, "requête invalide");
      }
    }
    if (b === undefined) return {};
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new FilsErreur(400, "requête invalide");
    return b as Record<string, unknown>;
  };

  // Qui demande, et ce qu'il peut : établi une fois pour toutes les routes des fils.
  router.use("/fils", async (req: Asked, res: Response, next: NextFunction) => {
    const role = req.role;
    if (porte === "site") {
      if (!req.who || !role || role.device || !role.pages.includes("fils")) return void res.status(403).json({ error: "votre rôle n'ouvre pas les fils" });
      if (req.method !== "GET" && req.headers["x-igor-site"] !== "1") return void res.status(400).json({ error: "missing X-Igor-Site" });
      req.personne = { user: req.who.user, parler: role.talk, sante: true, notes: true, son: role.son };
    } else {
      const owner = req.device?.owner;
      // Le PC sans `admin` : ni administrateur ni téléphone, mais les fils de son propriétaire lui sont ouverts, avec sa
      // portée. Le PC administrateur passe plus bas, comme le téléphone (tour entier, Igor Code compris).
      const pc = !!role && role.device && role.bureau && !role.admin;
      if (!role || !(role.admin || (pc && reachOf)) || !owner) {
        log(`[fils] appareil ${req.device?.id ?? "?"} : refusé (ni administrateur ni PC, ou sans propriétaire)`);
        return void res.status(403).json({ error: "not allowed" });
      }
      if (pc) {
        // Ni carnet de la montre, ni notes, ni son : ce que la relecture de sécurité a fermé au PC le reste dans un fil.
        let portee: DeviceReach;
        try {
          portee = await reachOf!(role);
        } catch {
          log(`[fils] appareil ${req.device?.id ?? "?"} : refusé (portée du rôle illisible)`);
          return void res.status(403).json({ error: "not allowed" });
        }
        req.personne = { user: owner, parler: role.talk, sante: false, notes: false, son: false, portee };
        return next();
      }
      // Le carnet de la montre : seulement depuis l'appareil personnel de la personne (son téléphone `phone: "tout"`, son PC administrateur), jamais le mur par la porte des applications. (Par la porte « site », le mur du propriétaire d'Igor passe aussi par /moi : site/mur/onglets.ts.)
      req.personne = { user: owner, parler: role.talk, sante: appareilPersonnel(role), notes: appareilPersonnel(role), son: role.son };
    }
    next();
  });

  /**
   * Les pièces d'Igor d'un message (llm/pieces-outils.ts) : seulement si la page annonce ce qu'elle dessine
   * (X-Igor-Pieces). Site : la personne et son rôle ; application : l'appareil administrateur de son propriétaire.
   */
  const demandePieces = (req: Asked): DemandePieces | undefined => {
    const entete = req.headers["x-igor-pieces"];
    if (!entete || !req.role) return undefined;
    // Le propriétaire d'Igor a le son pour ses boutons ⚡, comme partout ailleurs sur le site.
    if (porte === "site") return req.who ? demandeDuSite({ entete, personne: req.who.user, role: req.role, proprietaire: proprietaire?.() }) : undefined;
    const role = req.role;
    const d = req.device as Device | undefined;
    if (!d || !d.owner) return undefined;
    // Le PC : les pièces lisent et proposent ce que son rôle atteint, rien de plus.
    if (req.personne?.portee) return demandeDeLAppareil({ entete, device: d, role, reach: req.personne.portee });
    return demandeDeLAppareil({ entete, device: d, role, reach: { mayCall: (s, ids) => !JAMAIS.test(s) && canCall(role, s, ids), mayRead: (e) => canRead(role, e) } });
  };

  const handle = (work: (p: Personne, req: Request, res: Response) => Promise<unknown> | unknown, status = 200) =>
    async (req: Asked, res: Response) => {
      try {
        const out = await work(req.personne!, req, res);
        if (res.headersSent) return;
        if (status === 204) res.status(204).end();
        else res.status(status).json(out);
      } catch (error) {
        if (res.headersSent) return;
        if (error instanceof FilsErreur) res.status(error.status).json({ error: error.message });
        else {
          log(`[fils] erreur : ${error instanceof Error ? error.message.slice(0, 200) : "?"}`);
          res.status(500).json({ error: "erreur du serveur" });
        }
      }
    };
  const id = (req: Request) => String(req.params.id ?? "");

  router.get("/fils", handle((p, req) => fils.liste(p, typeof req.query.q === "string" ? req.query.q : "", Number(req.query.n ?? 50))));
  router.post("/fils", handle((p, req) => fils.creer(p, bodyOf(req))));
  router.get("/fils/modeles", handle((p) => fils.modeles(p)));
  router.get("/fils/projets", handle((p) => fils.projets(p)));
  router.post("/fils/projets", handle((p, req) => fils.creerProjet(p, bodyOf(req))));
  router.patch("/fils/projets/:pid", handle((p, req) => { fils.modifierProjet(p, String(req.params.pid), bodyOf(req)); return { ok: true }; }));
  router.delete("/fils/projets/:pid", handle((p, req) => fils.supprimerProjet(p, String(req.params.pid)), 204));
  router.get("/fils/:id", handle((p, req) => fils.lire(p, id(req))));
  router.patch("/fils/:id", handle((p, req) => fils.modifier(p, id(req), bodyOf(req))));
  router.delete("/fils/:id", handle((p, req) => fils.supprimer(p, id(req)), 204));
  router.post("/fils/:id/arreter", handle((p, req) => fils.arreter(p, id(req)), 204));
  router.post("/fils/:id/tronquer", handle((p, req) => fils.tronquer(p, id(req), bodyOf(req))));
  router.get("/fils/:id/export", handle(async (p, req, res) => {
    const file = await fils.exporter(p, id(req), String(req.query.format ?? "md"));
    res.setHeader("Content-Type", file.type);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(file.nom)}`);
    res.send(file.donnees);
  }));

  router.get("/fils/:id/media/:mid", handle(async (p, req, res) => {
    const file = await fils.media(p, id(req), String(req.params.mid ?? ""));
    res.setHeader("Content-Type", file.mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cache-Control", "private, max-age=86400");
    if (!file.inline) res.setHeader("Content-Disposition", "attachment");
    res.send(file.data);
  }));

  router.post("/fils/:id/message", handle(async (p, req, res) => {
    const envoi = fils.verifier(p, id(req), bodyOf(req));
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    // Une page qui part ne coupe pas la réponse : Igor la finit et la range (comme le panneau).
    let open = true;
    res.on("close", () => { open = false; });
    const beat = setInterval(() => { if (open) res.write(": ping\n\n"); }, HEARTBEAT_MS);
    try {
      await fils.envoyer(p, id(req), envoi, (e) => { if (open) res.write(`data: ${JSON.stringify(e)}\n\n`); }, demandePieces(req as Asked));
    } finally {
      clearInterval(beat);
      res.end();
    }
  }));
}
