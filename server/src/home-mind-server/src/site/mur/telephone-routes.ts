/**
 * Le téléphone du propriétaire, piloté depuis le mur (0.90.6, la maison en kit mains-libres, conception du
 * 14 décembre 2026 dans l'atelier). Montées comme la cloche (mur/notifications.ts) dans `api` de la porte du mur :
 * chaque route revérifie le rôle effectif (`wall`), l'appareil et la clé (`binary_sensor.igor_cle` à "on"), sinon
 * 403. Toujours le téléphone du PROPRIÉTAIRE du mur (`phoneOf(owner)`), jamais un autre ; sans propriétaire ou sans
 * téléphone, `telephone: null` (lecture) ou 409 `pas de téléphone` (geste).
 *
 *   GET  /telephone                       → { telephone: null | { joignable, capacites: { appels, contacts, journal,
 *                                             messages }, appel: { etat, nom?, numero?, depuis? }, igor: { attend, muet } } }
 *   POST /telephone/appeler   { numero }  → { ok: true } : `appeler` avec `hautParleur: true`
 *   POST /telephone/repondre              → `appel_repondre` avec `hautParleur: true`
 *   POST /telephone/raccrocher            → `appel_raccrocher`
 *   GET  /telephone/contacts?q=           → { contacts } (`contacts_chercher`)
 *   GET  /telephone/journal               → { appels } (`appels_journal`, 20)
 *   POST /telephone/message/repondre { id, texte } → `message_repondre`
 *   POST /telephone/message/lu       { id }        → `message_lu`
 *
 * Gestes : `X-Igor-Site: 1` et corps JSON strict (400). Une erreur du téléphone : 502 `{ ok: false, erreur }` (les mots
 * fermés de site/phone-actions.ts) ; arguments refusés par le contrat : 400. Quotas par appareil, minute glissante :
 * 90 lectures de l'état (la toile l'interroge toutes les 2 s), 30 gestes et recherches. Rien n'est gardé ; le journal
 * dit l'action et son résultat, jamais un numéro, un nom, un contact ni un texte.
 */
import express, { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { Role } from "../roles.js";
import type { Device } from "../devices.js";
import { etatCle, type LireEtat } from "../mur-types.js";
import type { AppelTelephone, PhoneAnswer } from "../phone-bridge.js";

export const LECTURES_PAR_MINUTE = 90;
export const GESTES_PAR_MINUTE = 30;

export interface TelephoneMurDeps {
  telephone: {
    phoneOf(owner: string | undefined): { id: string; name: string } | undefined;
    capacites(deviceId: string): string[];
    joignable(deviceId: string): boolean;
    appelDe(deviceId: string): AppelTelephone | undefined;
    ask(deviceId: string, nom: string, args: Record<string, unknown>): Promise<PhoneAnswer>;
  };
  /** Ce que fait Igor de l'appel (site/appel/) : il attend « oui / non » à la voix, ou il se tait. */
  appel?: { pourMur(phoneId: string): { attend: boolean; muet: boolean } };
  devices: { list(): Device[] };
  readState: LireEtat;
  now?: () => number;
  log?: (ligne: string) => void;
}

type AvecRole = Request & { role?: Role };
const estMur = (role: Role | undefined): role is Role => !!role && (role as { wall?: boolean }).wall === true;
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const APPELER = z.strictObject({ numero: z.string().min(1).max(40) });
const VIDE = z.strictObject({});
const REPONDRE_MESSAGE = z.strictObject({ id: z.string().regex(UUID), texte: z.string().min(1).max(2000) });
const LU = z.strictObject({ id: z.string().regex(UUID) });
const RECHERCHE = z.string().trim().min(1).max(60);

export function createTelephoneMurRouter(d: TelephoneMurDeps): Router {
  const router = Router();
  const now = d.now ?? Date.now;
  const log = d.log ?? (() => {});

  /** Le mur (clé présente) et le téléphone de son propriétaire, s'il en a un. */
  const garde = (req: AvecRole, res: Response): { appareil: string; tel?: { id: string } } | undefined => {
    const appareil = typeof res.locals.murDevice === "string" ? (res.locals.murDevice as string) : "";
    if (!estMur(req.role) || !appareil || res.locals.murVerrouille === true || etatCle(d.readState) !== "on") {
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    const proprietaire = d.devices.list().find((x) => x.id === appareil && x.state === "active")?.owner;
    const tel = proprietaire ? d.telephone.phoneOf(proprietaire) : undefined;
    return { appareil, ...(tel ? { tel: { id: tel.id } } : {}) };
  };

  const fenetres = new Map<string, number[]>();
  const trop = (cle: string, max: number, res: Response): boolean => {
    const t = now();
    const recents = (fenetres.get(cle) ?? []).filter((a) => t - a < 60_000 && a <= t);
    if (recents.length >= max) {
      fenetres.set(cle, recents);
      res.status(429).json({ error: "too many requests" });
      return true;
    }
    recents.push(t);
    fenetres.set(cle, recents);
    return false;
  };

  router.use("/telephone", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  router.get("/telephone", (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    if (trop(`l:${g.appareil}`, LECTURES_PAR_MINUTE, res)) return;
    if (!g.tel) { res.json({ telephone: null }); return; }
    const caps = d.telephone.capacites(g.tel.id);
    const a = d.telephone.appelDe(g.tel.id);
    const appel = a && a.etat !== "aucun"
      ? { etat: a.etat, ...(a.nom ? { nom: a.nom } : {}), ...(a.numero ? { numero: a.numero } : {}), depuis: a.depuis }
      : { etat: "aucun" as const };
    res.json({
      telephone: {
        joignable: d.telephone.joignable(g.tel.id),
        capacites: { appels: caps.includes("appels"), contacts: caps.includes("contacts"), journal: caps.includes("journal_appels"), messages: caps.includes("notifications") },
        appel,
        igor: d.appel?.pourMur(g.tel.id) ?? { attend: false, muet: false },
      },
    });
  });

  /** Envoie une action au téléphone du propriétaire et répond pour la page. */
  const agir = async (res: Response, g: { appareil: string; tel?: { id: string } }, nom: string, args: Record<string, unknown>, rendre?: (r: Record<string, unknown>) => Record<string, unknown>) => {
    if (!g.tel) { res.status(409).json({ ok: false, erreur: "pas de téléphone" }); return; }
    if (trop(`g:${g.appareil}`, GESTES_PAR_MINUTE, res)) return;
    let r: PhoneAnswer;
    try {
      r = await d.telephone.ask(g.tel.id, nom, args);
    } catch {
      r = { ok: false, erreur: "echec" };
    }
    log(`[mur] ${g.appareil}: téléphone ${nom} → ${r.ok ? "ok" : r.erreur}`);
    if (r.ok) { res.json({ ok: true, ...(rendre ? rendre(r.resultat) : {}) }); return; }
    res.status(r.erreur === "invalide" ? 400 : 502).json({ ok: false, erreur: r.erreur });
  };

  /** Le corps d'un geste : `X-Igor-Site: 1`, un objet qui suit le schéma ; sinon 400. */
  const corps = <T>(req: Request, res: Response, schema: z.ZodType<T>): T | undefined => {
    const b: unknown = req.body ?? {};
    if (req.headers["x-igor-site"] !== "1" || !objet(b)) { res.status(400).json({ error: "bad request" }); return undefined; }
    const v = schema.safeParse(b);
    if (!v.success) { res.status(400).json({ error: "bad request" }); return undefined; }
    return v.data;
  };
  const json = express.json({ limit: "4kb" });

  router.post("/telephone/appeler", json, async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const b = corps(req, res, APPELER);
    if (!b) return;
    await agir(res, g, "appeler", { numero: b.numero, hautParleur: true });
  });

  router.post("/telephone/repondre", json, async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    if (!corps(req, res, VIDE)) return;
    await agir(res, g, "appel_repondre", { hautParleur: true });
  });

  router.post("/telephone/raccrocher", json, async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    if (!corps(req, res, VIDE)) return;
    await agir(res, g, "appel_raccrocher", {});
  });

  router.get("/telephone/contacts", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const q = RECHERCHE.safeParse(req.query.q);
    if (!q.success || Object.keys(req.query).some((k) => k !== "q")) { res.status(400).json({ error: "bad request" }); return; }
    await agir(res, g, "contacts_chercher", { requete: q.data }, (r) => ({ contacts: r.contacts ?? [] }));
  });

  router.get("/telephone/journal", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    if (Object.keys(req.query).length) { res.status(400).json({ error: "bad request" }); return; }
    await agir(res, g, "appels_journal", { limite: 20 }, (r) => ({ appels: r.appels ?? [] }));
  });

  router.post("/telephone/message/repondre", json, async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const b = corps(req, res, REPONDRE_MESSAGE);
    if (!b) return;
    await agir(res, g, "message_repondre", { id: b.id, texte: b.texte });
  });

  router.post("/telephone/message/lu", json, async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const b = corps(req, res, LU);
    if (!b) return;
    await agir(res, g, "message_lu", { id: b.id });
  });

  return router;
}
