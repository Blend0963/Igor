/**
 * L'écran Homelab du mur (lot L2 du « mur complet », 0.90.0) : ce que les cartes du site (réseau, DNS, le monde,
 * les plus actifs, Proxmox, Docker) lisent, servi au mur sous sa porte (`/site/app/mur/api/homelab/…`).
 * Montée dans `api` de mur-router.ts, donc atteinte même verrouillé : chaque route vérifie elle-même le rôle
 * effectif (`wall`, donc la clé en place) et la clé (`binary_sensor.igor_cle` à "on"), sinon 403.
 *
 *   POST /homelab/lire      { service, data } → { resultat } : les mêmes lectures que le site (app-read.ts,
 *                           READ_SERVICES) mais seulement les trois dont les cartes du Homelab ont besoin :
 *                           nives.net_map, nives.dns_log, nives.dns_map. Lecture seule, données bornées comme au site.
 *   GET  /homelab/registre  → { entities, devices } : les registres de Home Assistant que les cartes Proxmox et
 *                           Docker lisent dans `hass.entities` et `hass.devices` (plateformes `proxmoxve` et
 *                           `portainer` seulement), réduits à ce que le rôle lit (comme /states).
 *   GET  /homelab/monde     le fond de carte du monde (igor-world.json, livré avec les cartes), sans rien de secret.
 *
 * Ce que le site montre au propriétaire (adresses et MAC du réseau, noms des requêtes DNS) vient tel quel : le mur
 * clé en place est celui du propriétaire (conception du mur complet, « Règle d'accès »). Rien d'écrit, aucune
 * commande ; le journal ne dit que le service lu et l'appareil.
 */
import { createReadStream, existsSync } from "node:fs";
import express, { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { Role } from "../roles.js";
import { canRead } from "../roles.js";
import { etatCle, type LireEtat } from "../mur-types.js";
import type { HaGate } from "../router.js";
import type { HaAsk } from "../ha-ws.js";

/** Les lectures permises au mur : un sous-ensemble de READ_SERVICES (site/app-read.ts), avec les mêmes bornes. */
const limite = (max: number) => z.number().int().min(1).max(max).optional();
export const LECTURES_HOMELAB = {
  "nives.net_map": z.strictObject({}),
  "nives.dns_log": z.strictObject({ limit: limite(500), blocked_only: z.boolean().optional(), search: z.string().max(100).optional() }),
  "nives.dns_map": z.strictObject({ minutes: limite(120) }),
} as const;
type Lecture = keyof typeof LECTURES_HOMELAB;

/** Les plateformes dont les cartes lisent le registre : jamais d'autre entité que celles d'une carte du Homelab. */
export const PLATEFORMES_HOMELAB = ["proxmoxve", "portainer"] as const;
const PLATEFORME = new Set<string>(PLATEFORMES_HOMELAB);
const ID = /^[a-z_]+\.[a-z0-9_]+$/;
/** Chaque appareil du mur lit au plus 60 fois par minute, toutes ces routes ensemble (les cartes rafraîchissent, ne bouclent pas). */
export const LECTURES_PAR_MINUTE = 60;
const REGISTRE_TTL_MS = 60_000;

export interface HomelabDeps {
  ha: Pick<HaGate, "call">;
  /** Le WebSocket de Home Assistant (registres) ; sans lui, /homelab/registre rend 503. */
  ask?: HaAsk;
  readState: LireEtat;
  /** Le chemin d'igor-world.json ; absent ou introuvable : 404. */
  monde?: string;
  now?: () => number;
  log?: (ligne: string) => void;
}

interface Registres {
  entities: Map<string, { platform: string; device_id: string; translation_key?: string }>;
  devices: Map<string, { name: string; name_by_user?: string }>;
}

type AvecRole = Request & { role?: Role };
const estMur = (role: Role | undefined): role is Role => !!role && (role as { wall?: boolean }).wall === true;
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const texte = (x: unknown, n: number): string => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n) : "");

export function createHomelabRouter(d: HomelabDeps): Router {
  const router = Router();
  const now = d.now ?? Date.now;
  const log = d.log ?? (() => {});

  const garde = (req: AvecRole, res: Response): { role: Role; appareil: string } | undefined => {
    const role = req.role;
    const appareil = typeof res.locals.murDevice === "string" ? (res.locals.murDevice as string) : "";
    if (!estMur(role) || !appareil || res.locals.murVerrouille === true || etatCle(d.readState) !== "on") {
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    return { role, appareil };
  };

  router.use("/homelab", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  // Le débit : un appareil, une minute glissante.
  const lectures = new Map<string, number[]>();
  const trop = (appareil: string, res: Response): boolean => {
    const t = now();
    const recentes = (lectures.get(appareil) ?? []).filter((a) => t - a < 60_000 && a <= t);
    if (recentes.length >= LECTURES_PAR_MINUTE) {
      lectures.set(appareil, recentes);
      res.status(429).json({ error: "too many requests" });
      return true;
    }
    recentes.push(t);
    lectures.set(appareil, recentes);
    return false;
  };

  router.post("/homelab/lire", express.json({ limit: "2kb" }), async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const corps = objet(req.body) ? req.body : undefined;
    if (req.headers["x-igor-site"] !== "1" || !corps) { res.status(400).json({ error: "bad request" }); return; }
    const service = typeof corps.service === "string" ? corps.service : "";
    if (!Object.hasOwn(LECTURES_HOMELAB, service)) {
      log(`[mur] ${g.appareil}: REFUSED to read ${/^[a-z_]+\.[a-z0-9_]+$/.test(service) ? service : "(no service)"} at the homelab`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    const data = LECTURES_HOMELAB[service as Lecture].safeParse(corps.data === undefined ? {} : corps.data);
    if (!data.success) { res.status(400).json({ error: "bad request" }); return; }
    if (trop(g.appareil, res)) return;
    try {
      const reponse = await d.ha.call("nives", service.slice("nives.".length), [], data.data as Record<string, unknown>, true);
      res.json({ resultat: reponse ?? null });
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  // Les registres, lus une fois par minute pour tous : chaque réponse est coupée à ce que le rôle lit.
  let registres: { at: number; valeur: Promise<Registres> } | undefined;
  const lireRegistres = async (ask: HaAsk): Promise<Registres> => {
    const [entites, appareils] = await ask([{ type: "config/entity_registry/list" }, { type: "config/device_registry/list" }]);
    if (!Array.isArray(entites) || !Array.isArray(appareils)) throw new Error("registres illisibles");
    const devices = new Map<string, { name: string; name_by_user?: string }>();
    for (const a of appareils) {
      if (!objet(a) || typeof a.id !== "string") continue;
      const name = texte(a.name, 120), par = texte(a.name_by_user, 120);
      if (name || par) devices.set(a.id, { name, ...(par ? { name_by_user: par } : {}) });
    }
    const entities: Registres["entities"] = new Map();
    for (const e of entites) {
      if (!objet(e) || typeof e.entity_id !== "string" || !ID.test(e.entity_id) || e.disabled_by) continue;
      const plateforme = typeof e.platform === "string" ? e.platform : "";
      if (!PLATEFORME.has(plateforme) || typeof e.device_id !== "string" || !e.device_id) continue;
      const cle = texte(e.translation_key, 80);
      entities.set(e.entity_id, { platform: plateforme, device_id: e.device_id, ...(cle ? { translation_key: cle } : {}) });
    }
    return { entities, devices };
  };

  router.get("/homelab/registre", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    if (!d.ask) { res.status(503).json({ error: "unavailable" }); return; }
    if (trop(g.appareil, res)) return;
    const t = now();
    if (!registres || t - registres.at >= REGISTRE_TTL_MS) {
      const valeur = lireRegistres(d.ask);
      registres = { at: t, valeur };
      // Une lecture ratée n'est pas gardée : la demande suivante recommence.
      valeur.catch(() => { if (registres?.valeur === valeur) registres = undefined; });
    }
    try {
      const lu = await registres.valeur;
      const entities: Record<string, unknown> = {};
      const devices: Record<string, unknown> = {};
      // Aucun identifiant de Home Assistant ne va à la page : des numéros locaux à la réponse (d0, d1…).
      const numeros = new Map<string, string>();
      for (const [id, e] of lu.entities) {
        if (!canRead(g.role, id)) continue;
        let n = numeros.get(e.device_id);
        if (!n) { n = `d${numeros.size}`; numeros.set(e.device_id, n); }
        entities[id] = { ...e, device_id: n };
        const a = lu.devices.get(e.device_id);
        if (a) devices[n] = a;
      }
      res.json({ entities, devices });
    } catch {
      res.status(502).json({ error: "home assistant unavailable" });
    }
  });

  router.get("/homelab/monde", (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    if (!d.monde || !existsSync(d.monde)) { res.status(404).json({ error: "not found" }); return; }
    res.setHeader("Content-Type", "application/json");
    res.setHeader("X-Content-Type-Options", "nosniff");
    createReadStream(d.monde).on("error", () => { if (!res.headersSent) res.status(404).json({ error: "not found" }); else res.end(); }).pipe(res);
  });

  return router;
}
