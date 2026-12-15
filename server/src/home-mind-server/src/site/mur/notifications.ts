/**
 * Les notifications sur le mur (lot L8 du « mur complet », 0.90.0) : la cloche de la barre du bas et son panneau.
 * Montée dans `api` de mur-router.ts, donc atteinte même verrouillé : chaque route vérifie elle-même le rôle
 * effectif (`wall`, donc la clé en place), l'appareil et la clé (`binary_sensor.igor_cle` à "on"), sinon 403.
 * Clé retirée : rien, pas même un compte.
 *
 *   GET  /notifications               → { notifications: [{ jeton, source, titre, texte, a, ouvre?, ouvrir?, images? }], maison, telephone }
 *        telephone : { nonLus, liste: [{ id, app, de, texte, a, repondre }] } (le téléphone du propriétaire du mur) ou null.
 *        source : "maison" (les notifications persistantes de Home Assistant, lues par son WebSocket,
 *        `persistent_notification/get`), "igor" (ce qu'Igor a envoyé aux appareils du propriétaire du mur :
 *        rappels, alertes de l'agenda, veille de la maison, mises à jour…), "autres" (ce que l'extérieur a fait
 *        envoyer par l'API `POST /api/devices/notify` : automatisations, scripts). Les plus récentes d'abord,
 *        NOTIFICATIONS_MAX au plus. `ouvre` : "notes" | "agenda" | "maj" (l'écran du mur que toucher ouvre ; « maj » : « N mises à jour », qui porte aussi
 *        `ouvrir: "maj"`), rien d'autre. `images` : [{ id }], des identifiants opaques (1 h, liés à ce mur), jamais un chemin.
 *   GET  /toile/notifications/image/:id → l'image, prise dans Home Assistant par le site avec son jeton (notif-images.ts) :
 *        `image/*` seulement, 5 Mo au plus, jamais une adresse extérieure ; 404 sinon.
 *        `maison` : "ok" | "injoignable" | "absente" (pas de WebSocket de Home Assistant).
 *   POST /notifications/effacer       { jeton } → { ok: true } : Home Assistant `persistent_notification.dismiss`
 *        (jamais `dismiss_all`) ; une notification d'Igor quitte le journal du mur (le téléphone garde la sienne).
 *   POST /notifications/tout-effacer  { jetons } → { effacees } : chacune par son jeton, une par une (le second
 *        toucher est demandé par la page).
 *
 * Aucun identifiant de Home Assistant ne va à la page : seulement un jeton opaque (128 bits), lié à CE mur, qui vit
 * 10 minutes (renouvelé à chaque lecture). Titres et textes nettoyés et bornés (`nettoyerNotification`) : ni
 * caractère de contrôle, ni image, ni lien relatif de Home Assistant, ni adresse interne, ni longue suite de
 * caractères qui pourrait être un jeton. Le journal du cœur ne dit jamais un titre ni un texte.
 * Le journal des notifications d'Igor est en mémoire seulement (24 h, NOTIFICATIONS_MAX) : un redémarrage le vide.
 */
import { randomBytes, randomUUID } from "node:crypto";
import express, { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { Role } from "../roles.js";
import type { Device } from "../devices.js";
import type { NotePartie } from "../device-messages.js";
import { cleanText } from "../device-messages.js";
import { etatCle, type LireEtat } from "../mur-types.js";
import type { HaGate } from "../router.js";
import type { HaAsk } from "../ha-ws.js";
import { extraireImages, ImagesNotifications, type LecteurImage } from "./notif-images.js";

export const NOTIFICATIONS_MAX = 50;
export const JOURNAL_DUREE_MS = 24 * 3_600_000;
export const TITRE_MAX = 100;
export const TEXTE_MAX = 600;
export const JETON_DUREE_MS = 10 * 60_000;
const JETONS_MAX = 5_000;
const LECTURE_HA_MS = 10_000;
export const GESTES_PAR_MINUTE = 60;
const JETON = /^[A-Za-z0-9_-]{22}$/;

export type SourceNotification = "maison" | "igor" | "autres";

// ----- le nettoyage -----
const INTERNE = "(adresse interne)";
const IPV4_PRIVEE = /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3}|0\.0\.0\.0)$/;
const SUFFIXE_LOCAL = /\.(local|lan|home|internal|home\.arpa|localdomain)$/i;

function hoteInterne(hote: string): boolean {
  const h = hote.replace(/^\[|\]$/g, "").toLowerCase();
  if (!h || h === "localhost" || !h.includes(".")) return true;
  if (h.includes(":")) return true; // IPv6 écrite telle quelle : jamais montrée
  return IPV4_PRIVEE.test(h) || SUFFIXE_LOCAL.test(h);
}

/** Un texte de notification prêt pour le mur : sûr, sans adresse interne, `max` caractères au plus (lignes gardées). */
export function nettoyerNotification(texte: unknown, max: number): string {
  return nettoyerAvecImages(texte, max).texte;
}

/**
 * Comme `nettoyerNotification`, et les images en plus : leurs chemins de Home Assistant (notif-images.ts), seuls
 * gardés ; le texte n'a plus ni balise, ni donnée en base64, ni chemin d'image. Le mur ne les voit que par un
 * identifiant opaque (`GET /toile/notifications/image/:id`).
 */
export function nettoyerAvecImages(texte: unknown, max: number): { texte: string; images: string[] } {
  // Coupé AVANT les expressions régulières : leur coût suit la longueur de l'entrée. Plus large pour les images (leurs
  // données en base64 s'étendent sur des milliers de caractères) ; le texte final reste borné à `max`.
  const brut = typeof texte === "string" ? texte.slice(0, Math.max(max * 4, 400) + 60_000) : "";
  const { texte: sansImages, chemins } = extraireImages(brut);
  // Les images retirées laissent des blancs : un seul espace, rien en bout de ligne.
  let s = sansImages.slice(0, Math.max(max * 4, 400)).replace(/[ \t]{2,}/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n");
  // Les liens Markdown : leur libellé seul (les liens relatifs de Home Assistant ne mènent nulle part ici).
  s = s.replace(/\[([^\]]{0,200})\]\(([^)\s]{0,2000})\)/g, (_t, libelle: string) => libelle);
  // Les adresses web : gardées vers un hôte public, retirées vers la maison.
  s = s.replace(/\b[a-z][a-z0-9+.-]{1,10}:\/\/[^\s<>()"'`]+/gi, (url) => {
    try {
      const u = new URL(url);
      if (u.username || u.password) return INTERNE;
      return hoteInterne(u.hostname) ? INTERNE : url;
    } catch {
      return INTERNE;
    }
  });
  // Les adresses privées et les noms locaux écrits seuls.
  s = s.replace(/\b(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3})(:\d{1,5})?\b/g, INTERNE);
  s = s.replace(/\b[a-z0-9](?:[a-z0-9-]{0,62})(?:\.[a-z0-9-]{1,63}){0,8}\.(?:local|lan|internal|home\.arpa|localdomain)\b(:\d{1,5})?/gi, INTERNE);
  // Une longue suite de lettres et chiffres (un jeton, une clé, un identifiant de webhook) : masquée.
  s = s.replace(/[A-Za-z0-9_-]{32,}/g, "(masqué)");
  return { texte: cleanText(s, max, true), images: chemins };
}

export type OuvreDuMur = "notes" | "agenda" | "maj";

function ouvreDuMur(ouvre: string | undefined): OuvreDuMur | undefined {
  if (!ouvre) return undefined;
  if (ouvre === "maj") return "maj";
  if (ouvre.startsWith("note/")) return "notes";
  if (ouvre.startsWith("agenda/")) return "agenda";
  return undefined;
}

// ----- le journal des notifications d'Igor -----
interface EntreeJournal {
  id: string;
  a: number;
  titre: string;
  texte: string;
  ouvre?: OuvreDuMur;
  images: readonly string[];
  source: "igor" | "autres";
  proprietaires: readonly string[];
  appareils: readonly string[];
}

/** Ce qu'Igor a envoyé aux appareils, pour le mur : en mémoire, 24 h, NOTIFICATIONS_MAX au plus. */
export class JournalNotifications {
  private entrees: EntreeJournal[] = [];

  constructor(private readonly now: () => number = Date.now) {}

  ajouter(e: { titre: string; texte: string; ouvre?: string; source: "igor" | "autres"; proprietaires: readonly string[]; appareils: readonly string[] }): void {
    const ouvre = ouvreDuMur(e.ouvre);
    const net = nettoyerAvecImages(e.texte, TEXTE_MAX);
    this.entrees.push({
      id: randomUUID(), a: this.now(),
      titre: nettoyerNotification(e.titre, TITRE_MAX) || "Igor",
      texte: net.texte,
      images: net.images,
      ...(ouvre ? { ouvre } : {}),
      source: e.source,
      proprietaires: [...new Set(e.proprietaires)].slice(0, 20),
      appareils: [...new Set(e.appareils)].slice(0, 50),
    });
    this.balayer();
    if (this.entrees.length > NOTIFICATIONS_MAX) this.entrees = this.entrees.slice(-NOTIFICATIONS_MAX);
  }

  /** Celles que voit ce mur : envoyées à un appareil de son propriétaire, ou à lui-même. Les plus récentes d'abord. */
  lister(proprietaire: string | undefined, appareil: string): EntreeJournal[] {
    this.balayer();
    return this.entrees
      .filter((e) => (proprietaire !== undefined && e.proprietaires.includes(proprietaire)) || e.appareils.includes(appareil))
      .reverse();
  }

  /** Retire celles qui ouvrent cet écran (la notification « N mises à jour » est remplacée, jamais répétée). */
  oterOuvre(ouvre: OuvreDuMur): void {
    this.entrees = this.entrees.filter((e) => e.ouvre !== ouvre);
  }

  oter(id: string): boolean {
    const n = this.entrees.length;
    this.entrees = this.entrees.filter((e) => e.id !== id);
    return this.entrees.length < n;
  }

  private balayer(): void {
    const t = this.now();
    this.entrees = this.entrees.filter((e) => t - e.a < JOURNAL_DUREE_MS && e.a <= t + 60_000);
  }
}

// ----- les jetons -----
/** Pour reconnaître le même message : sans casse, accents, ponctuation ni espaces en trop. */
const pli = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/**
 * Un rappel d'Igor part aussi en notification persistante de Home Assistant (« maison ») : la même chose dans deux
 * groupes. La copie « maison » est retirée quand une notification d'Igor dit le même texte (ou le même titre et le
 * même texte) à 15 min près ; celle d'Igor reste (elle sait ouvrir la note ou l'agenda).
 */
export function sansDoublons<T extends { source: string; titre: string; texte: string; a: number }>(lignes: readonly T[]): T[] {
  const igor = lignes.filter((l) => l.source !== "maison").map((l) => ({ t: pli(l.titre), x: pli(l.texte), a: l.a }));
  return lignes.filter((l) => {
    if (l.source !== "maison") return true;
    const t = pli(l.titre), x = pli(l.texte);
    return !igor.some((i) => Math.abs(i.a - l.a) <= 15 * 60_000 && ((x.length >= 4 && (i.x === x || i.t === x)) || (!x && t === i.t) || (t === i.t && x === i.x)));
  });
}

interface Cible { appareil: string; source: "maison" | "igor"; id: string; expire: number }

class JetonsNotifications {
  private parJeton = new Map<string, Cible>();
  private parCible = new Map<string, string>();

  constructor(private readonly now: () => number) {}

  /** Le jeton de cette notification pour ce mur : le même tant qu'il vit, prolongé à chaque lecture. */
  pour(appareil: string, source: "maison" | "igor", id: string): string {
    const t = this.now();
    const cle = `${appareil}\n${source}\n${id}`;
    const ancien = this.parCible.get(cle);
    const c = ancien ? this.parJeton.get(ancien) : undefined;
    if (ancien && c && c.expire > t) {
      c.expire = t + JETON_DUREE_MS;
      return ancien;
    }
    for (const [j, x] of this.parJeton) if (x.expire <= t) this.oter(j);
    while (this.parJeton.size >= JETONS_MAX) {
      const premier = this.parJeton.keys().next().value;
      if (premier === undefined) break;
      this.oter(premier);
    }
    const jeton = randomBytes(16).toString("base64url");
    this.parJeton.set(jeton, { appareil, source, id, expire: t + JETON_DUREE_MS });
    this.parCible.set(cle, jeton);
    return jeton;
  }

  lire(jeton: string, appareil: string): Cible | undefined {
    const c = this.parJeton.get(jeton);
    if (!c) return undefined;
    if (c.expire <= this.now()) { this.oter(jeton); return undefined; }
    return c.appareil === appareil ? c : undefined;
  }

  oter(jeton: string): void {
    const c = this.parJeton.get(jeton);
    if (!c) return;
    this.parJeton.delete(jeton);
    this.parCible.delete(`${c.appareil}\n${c.source}\n${c.id}`);
  }
}

// ----- la route -----
export interface NotificationsMurDeps {
  /** Home Assistant pour `persistent_notification.dismiss`. */
  ha?: Pick<HaGate, "call">;
  /** Le WebSocket de Home Assistant (`persistent_notification/get`) ; sans lui, rien de la maison. */
  ask?: HaAsk;
  /** Les messages aux appareils : le journal s'y abonne (chaque notification partie). */
  messages?: { onEveryNotification(listener: (devices: Device[], note: NotePartie) => void): void };
  devices: { list(): Device[] };
  journal?: JournalNotifications;
  /** Va chercher une image dans Home Assistant (notif-images.ts `lecteurImageHa`) ; sans lui, les images ne sont pas montrées. */
  imageHa?: LecteurImage;
  /**
   * Les notifications du téléphone du propriétaire du mur (le bloc `messages` de `POST /site/app/telephone`,
   * site/phone-bridge.ts), en mémoire seulement ; données au mur clé présente (la garde de la route).
   */
  telephone?: { messagesDe(owner: string): { nonLus: number; liste: { id: string; app: string; de: string; texte: string; a: number; repondre: boolean }[] } | undefined };
  readState: LireEtat;
  now?: () => number;
  log?: (ligne: string) => void;
}

interface Persistante { id: string; titre: string; texte: string; a: number; images: string[] }

type AvecRole = Request & { role?: Role };
const estMur = (role: Role | undefined): role is Role => !!role && (role as { wall?: boolean }).wall === true;
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const UN = z.strictObject({ jeton: z.string().regex(JETON) });
const TOUS = z.strictObject({ jetons: z.array(z.string().regex(JETON)).min(1).max(NOTIFICATIONS_MAX) });

export function createNotificationsMurRouter(d: NotificationsMurDeps): Router {
  const router = Router();
  const now = d.now ?? Date.now;
  const log = d.log ?? (() => {});
  const journal = d.journal ?? new JournalNotifications(now);
  const jetons = new JetonsNotifications(now);
  const images = new ImagesNotifications(now);

  d.messages?.onEveryNotification((devices, note) => {
    journal.ajouter({
      titre: note.title, texte: note.text, ...(note.ouvre ? { ouvre: note.ouvre } : {}),
      source: note.deLApi ? "autres" : "igor",
      proprietaires: devices.map((x) => x.owner).filter((o): o is string => typeof o === "string" && !!o),
      appareils: devices.map((x) => x.id),
    });
  });

  const garde = (req: AvecRole, res: Response): { appareil: string } | undefined => {
    const appareil = typeof res.locals.murDevice === "string" ? (res.locals.murDevice as string) : "";
    if (!estMur(req.role) || !appareil || res.locals.murVerrouille === true || etatCle(d.readState) !== "on") {
      res.status(403).json({ error: "not allowed" });
      return undefined;
    }
    return { appareil };
  };

  // Le débit des gestes et des lectures : un appareil, une minute glissante.
  const coups = new Map<string, number[]>();
  const trop = (appareil: string, res: Response): boolean => {
    const t = now();
    const recents = (coups.get(appareil) ?? []).filter((a) => t - a < 60_000 && a <= t);
    if (recents.length >= GESTES_PAR_MINUTE) {
      coups.set(appareil, recents);
      res.status(429).json({ error: "too many requests" });
      return true;
    }
    recents.push(t);
    coups.set(appareil, recents);
    return false;
  };

  // Les notifications persistantes de Home Assistant : une lecture pour tous, gardée 10 s.
  let lecture: { at: number; valeur: Promise<Persistante[]> } | undefined;
  const persistantes = (): Promise<Persistante[]> | undefined => {
    if (!d.ask) return undefined;
    const t = now();
    if (lecture && t - lecture.at < LECTURE_HA_MS && lecture.at <= t) return lecture.valeur;
    const ask = d.ask;
    const valeur = (async () => {
      const [liste] = await ask([{ type: "persistent_notification/get" }]);
      if (!Array.isArray(liste)) throw new Error("illisible");
      const out: Persistante[] = [];
      for (const n of liste.slice(0, NOTIFICATIONS_MAX * 2)) {
        if (!objet(n) || typeof n.notification_id !== "string" || !n.notification_id || n.notification_id.length > 255) continue;
        const a = typeof n.created_at === "string" ? Date.parse(n.created_at) : NaN;
        const net = nettoyerAvecImages(n.message, TEXTE_MAX);
        out.push({
          id: n.notification_id,
          titre: nettoyerNotification(n.title, TITRE_MAX) || "Home Assistant",
          texte: net.texte,
          images: net.images,
          a: Number.isFinite(a) ? a : 0,
        });
      }
      return out;
    })();
    lecture = { at: t, valeur };
    valeur.catch(() => { if (lecture?.valeur === valeur) lecture = undefined; });
    return valeur;
  };

  router.use("/notifications", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  router.get("/notifications", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    if (trop(g.appareil, res)) return;
    const proprietaire = d.devices.list().find((x) => x.id === g.appareil && x.state === "active")?.owner;
    let maison: "ok" | "injoignable" | "absente" = "absente";
    const lignes: { jeton: string; source: SourceNotification; titre: string; texte: string; a: number; ouvre?: string; ouvrir?: string; images?: { id: string }[] }[] = [];
    // Les images : un identifiant opaque par chemin, valable 1 h, pour CE mur ; jamais le chemin ni l'adresse de Home Assistant.
    const idsImages = (chemins: readonly string[]): { images?: { id: string }[] } => (d.imageHa && chemins.length ? { images: chemins.map((c) => ({ id: images.pour(g.appareil, c) })) } : {});
    const p = persistantes();
    if (p) {
      try {
        for (const n of await p) lignes.push({ jeton: jetons.pour(g.appareil, "maison", n.id), source: "maison", titre: n.titre, texte: n.texte, a: n.a, ...idsImages(n.images) });
        maison = "ok";
      } catch {
        maison = "injoignable";
      }
    }
    for (const e of journal.lister(proprietaire, g.appareil)) {
      lignes.push({ jeton: jetons.pour(g.appareil, "igor", e.id), source: e.source, titre: e.titre, texte: e.texte, a: e.a, ...(e.ouvre ? { ouvre: e.ouvre, ...(e.ouvre === "maj" ? { ouvrir: "maj" } : {}) } : {}), ...idsImages(e.images) });
    }
    lignes.sort((x, y) => y.a - x.a);
    // L'id (l'uuid propre au téléphone, jamais la clé d'Android) sert à y répondre ou à le marquer lu
    // (mur/telephone-routes.ts) ; rien d'autre que l'application, l'expéditeur, le texte, l'heure et « répondre ».
    const m = proprietaire ? d.telephone?.messagesDe(proprietaire) : undefined;
    const telephone = m ? { nonLus: m.nonLus, liste: m.liste.map((x) => ({ id: x.id, app: x.app, de: x.de, texte: x.texte, a: x.a, repondre: x.repondre === true })) } : null;
    res.json({ notifications: sansDoublons(lignes).slice(0, NOTIFICATIONS_MAX), maison, telephone });
  });

  // L'image d'une notification : prise dans Home Assistant par le site, avec son jeton. Seul `image/*`, 5 Mo au plus.
  router.get("/toile/notifications/image/:id", async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    if (!d.imageHa) { res.status(404).json({ error: "not found" }); return; }
    if (trop(g.appareil, res)) return;
    const chemin = images.lire(String(req.params.id ?? ""), g.appareil);
    if (!chemin) { res.status(404).json({ error: "not found" }); return; }
    const img = await d.imageHa(chemin);
    if (!img) { res.status(404).json({ error: "not found" }); return; }
    res.setHeader("Content-Type", img.type);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, max-age=600");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.end(img.corps);
  });

  /** Efface ce que vise un jeton ; "inconnu" (expiré, d'un autre mur), "echec" (Home Assistant), sinon "ok". */
  const effacer = async (jeton: string, appareil: string): Promise<"ok" | "inconnu" | "echec"> => {
    const c = jetons.lire(jeton, appareil);
    if (!c) return "inconnu";
    if (c.source === "igor") {
      journal.oter(c.id);
      jetons.oter(jeton);
      return "ok";
    }
    if (!d.ha) return "echec";
    try {
      await d.ha.call("persistent_notification", "dismiss", [], { notification_id: c.id });
      jetons.oter(jeton);
      lecture = undefined;
      return "ok";
    } catch {
      return "echec";
    }
  };

  const corps = (req: Request, res: Response): Record<string, unknown> | undefined => {
    if (req.headers["x-igor-site"] !== "1" || !objet(req.body)) { res.status(400).json({ error: "bad request" }); return undefined; }
    return req.body;
  };

  router.post("/notifications/effacer", express.json({ limit: "1kb" }), async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const b = corps(req, res);
    if (!b) return;
    const v = UN.safeParse(b);
    if (!v.success) { res.status(400).json({ error: "bad request" }); return; }
    if (trop(g.appareil, res)) return;
    const r = await effacer(v.data.jeton, g.appareil);
    if (r === "inconnu") { res.status(404).json({ error: "not found" }); return; }
    if (r === "echec") { log(`[mur] ${g.appareil}: une notification n'a pas pu être effacée`); res.status(502).json({ error: "home assistant unavailable" }); return; }
    log(`[mur] ${g.appareil}: une notification effacée`);
    res.json({ ok: true });
  });

  router.post("/notifications/tout-effacer", express.json({ limit: "4kb" }), async (req: AvecRole, res: Response) => {
    const g = garde(req, res);
    if (!g) return;
    const b = corps(req, res);
    if (!b) return;
    const v = TOUS.safeParse(b);
    if (!v.success) { res.status(400).json({ error: "bad request" }); return; }
    if (trop(g.appareil, res)) return;
    let n = 0, echecs = 0;
    for (const j of new Set(v.data.jetons)) {
      const r = await effacer(j, g.appareil);
      if (r === "ok") n++;
      else if (r === "echec") echecs++;
    }
    log(`[mur] ${g.appareil}: ${n} notification(s) effacée(s)${echecs ? `, ${echecs} en échec` : ""}`);
    if (echecs && !n) { res.status(502).json({ error: "home assistant unavailable" }); return; }
    res.json({ effacees: n });
  });

  return router;
}
