/**
 * La porte de Home Assistant (contrat K1).
 *
 * Home Assistant a son propre jeton, borné à une liste fermée de routes (`HA_SCOPE`) ;
 * il l'obtient une seule fois par un code d'appairage que le propriétaire fabrique sur le
 * site (site/ha-link-routes.ts) :
 *
 *   POST /api/ha/pair  { code }  (sans jeton) → 200 { token } | 403 | 429
 *   GET  /api/auth/check         → 200 { porte: "ha" | "complet" } ; 401 sans jeton valable
 *
 * Ce que le cœur garde : l'empreinte SHA-256 du jeton dans `ha-link.json`
 * (`{ empreinte, lieA, par }`, mode 600), jamais le jeton ; le code vivant n'existe qu'en
 * mémoire, lui aussi par son empreinte. Les comparaisons se font à temps constant.
 * Code : 8 caractères de `CODE_ALPHABET`, 10 min, usage unique, un seul vivant ; 5 erreurs
 * l'invalident. Essais : 5 en 10 min par adresse (puis 429 pour elle seule), et 100 en 10 min
 * toutes adresses confondues ferment la porte 15 min (une machine seule ne bloque plus
 * l'appairage de tout le monde).
 * Le journal dit ce qui s'est passé, jamais le code ni le jeton.
 *
 * Une seule mémoire : une demande de Home Assistant sur /api/chat* est rangée chez la
 * personne que donne `resolvePerson` (memory/person.ts) ; sans propriétaire réglé, 503.
 * Son identifiant de conversation devient `ha:<personne>:<id>` (`haConversationId`) : Home
 * Assistant ne peut pas nommer la conversation d'une autre personne ni d'une autre porte.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { resolvePerson, type SettingsReader } from "../memory/person.js";
import { THREAD_PREFIX } from "../memory/memory-scope.js";

/** Les routes permises au jeton de Home Assistant : méthode + chemin exacts. */
export const HA_SCOPE: ReadonlySet<string> = new Set([
  "GET /api/health",
  "GET /api/auth/check",
  "POST /api/chat",
  "POST /api/chat/stream",
  "POST /api/stt",
  "POST /api/tts",
  "POST /api/phrase",
  // La reconnaissance musicale de l'oreille EAR, relayée par la vue nives /api/nives/musique.
  "POST /api/musique",
  "GET /api/journal",
  "POST /api/security",
]);

export const HA_SCOPE_REFUSAL = { error: "route non permise à Home Assistant" } as const;

/**
 * La route est-elle permise au jeton de Home Assistant ? Liste fermée : la requête est
 * coupée de sa partie « ?… », un « / » final est retiré, la casse du chemin ignorée (le
 * routeur d'Express l'ignore aussi) ; tout le reste (`%`, `..`, une autre méthode) est refusé.
 */
export function haScopeAllows(method: string, path: string): boolean {
  if (typeof method !== "string" || typeof path !== "string") return false;
  let p = path.split(/[?#]/, 1)[0].toLowerCase();
  if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  return HA_SCOPE.has(`${method.toUpperCase()} ${p}`);
}

export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 8;
export const CODE_TTL_MS = 10 * 60_000;
export const CODE_MAX_ERRORS = 5;
/** Essais en 10 min, toutes adresses confondues, avant de fermer la porte 15 min. */
export const PAIR_MAX_TRIES = 100;
/** Essais en 10 min par adresse (au-delà : 429 pour elle seule, rien n'est fermé). */
export const PAIR_MAX_TRIES_PER_ADDRESS = 5;
export const PAIR_WINDOW_MS = 10 * 60_000;
export const PAIR_BLOCK_MS = 15 * 60_000;

const sha256 = (text: string): Buffer => createHash("sha256").update(text, "utf8").digest();
const HEX64 = /^[0-9a-f]{64}$/;

export type PairResult = { status: 200; token: string } | { status: 403 | 429; error: string };

export interface HaLinkStatus {
  lie: boolean;
  lieA?: number;
  vuA?: number;
}

export interface HaLinkOptions {
  /** `ha-link.json` (dans le dossier des données) ; sans lui, en mémoire seulement. */
  file?: string;
  now?: () => number;
  log?: (line: string) => void;
}

interface Saved {
  empreinte: string;
  lieA: number;
  par: string;
}

export class HaLink {
  private readonly file?: string;
  private readonly now: () => number;
  private readonly log: (line: string) => void;
  private saved?: Saved;
  private hash?: Buffer;
  private seenAt?: number;
  private code?: { hash: Buffer; expire: number; errors: number; par: string };
  private tries: number[] = [];
  private triesByAddress = new Map<string, number[]>();
  private blockedUntil = 0;

  constructor(options: HaLinkOptions = {}) {
    this.file = options.file;
    this.now = options.now ?? Date.now;
    this.log = options.log ?? ((line) => console.log(line));
    this.load();
  }

  private load(): void {
    if (!this.file || !existsSync(this.file)) return;
    try {
      const data = JSON.parse(readFileSync(this.file, "utf8")) as Partial<Saved>;
      if (typeof data.empreinte !== "string" || !HEX64.test(data.empreinte) || typeof data.lieA !== "number") throw new Error("forme");
      this.saved = { empreinte: data.empreinte, lieA: data.lieA, par: typeof data.par === "string" ? data.par.slice(0, 64) : "" };
      this.hash = Buffer.from(data.empreinte, "hex");
    } catch {
      // Illisible : Home Assistant n'est pas lié (rien n'est ouvert) ; un nouvel appairage le réécrira.
      this.log("[ha] ha-link.json illisible : Home Assistant n'est pas lié, refaites l'appairage");
    }
  }

  private write(): void {
    if (!this.file) return;
    if (!this.saved) {
      rmSync(this.file, { force: true });
      return;
    }
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.saved), { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, this.file);
  }

  /** Un nouveau code (le précédent ne vaut plus rien). `par` : qui l'a demandé (pour le journal). */
  newCode(par: string): { code: string; expire: number } {
    let raw = "";
    for (let i = 0; i < CODE_LENGTH; i++) raw += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    const expire = this.now() + CODE_TTL_MS;
    this.code = { hash: sha256(raw), expire, errors: 0, par: par.slice(0, 64) };
    this.log(`[ha] code d'appairage fabriqué par ${this.code.par} (10 min)`);
    return { code: `${raw.slice(0, 4)}-${raw.slice(4)}`, expire };
  }

  /**
   * Home Assistant présente un code, depuis `adresse` (celle de la connexion).
   *
   * Compromis assumé : les 5 erreurs qui invalident le code comptent toutes adresses confondues.
   * Quelqu'un sur le réseau peut donc, en 5 essais faux, faire tomber le code vivant (le
   * propriétaire en refait un sur le site) ; mais personne ne peut deviner un code en en essayant
   * beaucoup, depuis une adresse ou depuis plusieurs. La sécurité passe avant ce confort.
   */
  pair(input: unknown, adresse = "?"): PairResult {
    const now = this.now();
    const tooMany: PairResult = { status: 429, error: "trop d'essais : réessayez plus tard" };
    if (this.blockedUntil > now) return tooMany;
    this.tries = this.tries.filter((at) => now - at < PAIR_WINDOW_MS);
    if (this.tries.length >= PAIR_MAX_TRIES) {
      this.blockedUntil = now + PAIR_BLOCK_MS;
      this.tries = [];
      this.triesByAddress.clear();
      this.code = undefined;
      this.log("[ha] trop d'essais d'appairage : la porte est fermée 15 min");
      return tooMany;
    }
    const key = String(adresse).slice(0, 64);
    if (this.triesByAddress.size > 10_000) this.triesByAddress.clear();
    const mine = (this.triesByAddress.get(key) ?? []).filter((at) => now - at < PAIR_WINDOW_MS);
    if (mine.length >= PAIR_MAX_TRIES_PER_ADDRESS) {
      this.triesByAddress.set(key, mine);
      this.log("[ha] trop d'essais d'appairage depuis une même adresse : refusés 10 min");
      return tooMany;
    }
    mine.push(now);
    this.triesByAddress.set(key, mine);
    this.tries.push(now);
    const refused: PairResult = { status: 403, error: "code d'appairage refusé" };
    const live = this.code;
    if (live && live.expire <= now) this.code = undefined;
    const normalized = typeof input === "string" ? input.toUpperCase().replace(/[\s-]/g, "") : "";
    if (!this.code) {
      this.log("[ha] essai d'appairage sans code valable");
      return refused;
    }
    const code = this.code;
    // Toujours la même comparaison (empreintes de 32 octets), quel que soit ce qui a été envoyé.
    const ok = timingSafeEqual(sha256(normalized), code.hash) && normalized.length === CODE_LENGTH;
    if (!ok) {
      code.errors++;
      if (code.errors >= CODE_MAX_ERRORS) {
        this.code = undefined;
        this.log(`[ha] code d'appairage faux (${code.errors}) : le code est invalidé`);
      } else {
        this.log(`[ha] code d'appairage faux (${code.errors}/${CODE_MAX_ERRORS})`);
      }
      return refused;
    }
    this.code = undefined;
    const token = randomBytes(32).toString("hex");
    const empreinte = createHash("sha256").update(token, "utf8").digest("hex");
    const previous = Boolean(this.saved);
    this.saved = { empreinte, lieA: now, par: code.par };
    this.hash = Buffer.from(empreinte, "hex");
    this.seenAt = undefined;
    this.write();
    this.log(`[ha] Home Assistant appairé (code de ${code.par})${previous ? " : l'ancien jeton ne vaut plus" : ""}`);
    return { status: 200, token };
  }

  /** Le jeton présenté est-il celui de Home Assistant ? (empreinte, temps constant) */
  check(token: string): boolean {
    if (!this.hash || typeof token !== "string") return false;
    const ok = timingSafeEqual(sha256(token), this.hash);
    if (ok) this.seenAt = this.now();
    return ok;
  }

  /**
   * Ce que le cœur et l'intégration savent tous deux sans se le redire : l'empreinte du jeton. Elle signe un ordre que
   * l'intégration ne doit accepter que du cœur (`nives.dns_rule`, site/homelab/dns.ts). Jamais journalisée ni affichée.
   */
  cleDeSignature(): string | undefined {
    return this.saved?.empreinte;
  }

  status(): HaLinkStatus {
    if (!this.saved) return { lie: false };
    return { lie: true, lieA: this.saved.lieA, ...(this.seenAt !== undefined ? { vuA: this.seenAt } : {}) };
  }

  /** Délie : l'empreinte est effacée. Rend false si rien n'était lié. */
  unlink(par: string): boolean {
    const was = Boolean(this.saved);
    this.saved = undefined;
    this.hash = undefined;
    this.seenAt = undefined;
    this.write();
    if (was) this.log(`[ha] Home Assistant délié par ${par.slice(0, 64)}`);
    return was;
  }
}

export interface HaLinkDeps {
  link: HaLink;
  /** L'appairage est déjà monté par `mountHaPair`, avant les parseurs de /api (index.ts). */
  sansAppairage?: boolean;
  /** Lecture des réglages du cœur (magasin du lot R) : `proprietaire`, `ha_personnes`. */
  getSetting: SettingsReader;
  log?: (line: string) => void;
}

/** Ce que le middleware d'authentification a reconnu (api/auth.ts). */
export function porteOf(res: Response): "ha" | "complet" {
  return res.locals?.porte === "ha" ? "ha" : "complet";
}

/** Longueur gardée de l'identifiant de conversation envoyé par Home Assistant. */
export const HA_CONVERSATION_ID_MAX = 64;

/**
 * L'identifiant de conversation d'une demande de Home Assistant, rangé sous sa porte et sa
 * personne : `ha:<personne>:<identifiant nettoyé>`. Home Assistant choisit cet identifiant ;
 * sans préfixe, une demande rangée chez « bob » pourrait nommer `mado-user:<propriétaire>` ou
 * `site-<propriétaire>` et passer pour une conversation d'une autre personne ou d'une autre porte.
 * Assist garde son comportement : le moteur range toute conversation qui n'est pas un fil dans
 * `mado-user:<personne>` (memory/memory-scope.ts), calculé par le serveur pour la bonne personne.
 * Un fil (`mado-thread:`), un texte vide ou absent → null (pas de conversation) ; autre chose
 * qu'un texte est laissé tel quel (la validation de /api/chat le refuse).
 */
export function haConversationId(person: string, conversationId: unknown): unknown {
  if (conversationId === undefined || conversationId === null) return conversationId ?? null;
  if (typeof conversationId !== "string") return conversationId;
  if (!conversationId || conversationId.startsWith(THREAD_PREFIX)) return null;
  const propre = conversationId.replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, HA_CONVERSATION_ID_MAX);
  return `ha:${person}:${propre}`;
}

/**
 * Une demande de Home Assistant sur /api/chat* : rangée chez sa personne (une seule mémoire),
 * sans fil, sans modèle ni mode Code (réservés au propriétaire, sur le site).
 */
export function haPersonMiddleware(getSetting: SettingsReader) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (porteOf(res) !== "ha" || req.method !== "POST") return next();
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== "object" || Array.isArray(body)) return next();
    const person = resolvePerson(typeof body.userId === "string" ? body.userId : undefined, getSetting);
    if (!person) {
      res.status(503).json({ error: "propriétaire d'Igor non réglé" });
      return;
    }
    body.userId = person;
    body.conversationId = haConversationId(person, body.conversationId);
    delete body.codeMode;
    delete body.model;
    delete body.reasoning;
    next();
  };
}

/** Le corps de `POST /api/ha/pair` : `{ code }`, rien de plus. */
export const PAIR_BODY_LIMIT = "1kb";
const PAIR_BODY_BYTES = 1024;

/**
 * `POST /api/ha/pair` (sans jeton), avec son propre parseur d'1 ko. À monter AVANT les
 * parseurs de /api (`express.json` 1 Mo, 80 Mo pour /api/chat) : sinon un inconnu leur ferait
 * lire jusqu'à 1 Mo avant d'arriver ici. Un corps annoncé trop gros → 413 sans être lu.
 */
export function mountHaPair(app: Express, link: HaLink): void {
  // Le parseur d'Express lit (et jette) tout un corps trop gros avant de répondre : la taille
  // annoncée est donc vérifiée d'abord, et la connexion fermée sans rien lire. Home Assistant
  // (aiohttp, `json=`) annonce toujours la sienne ; un corps sans taille annoncée est refusé.
  const refuserGros = (req: Request, res: Response, next: NextFunction): void => {
    const annonce = Number(req.headers["content-length"]);
    if (req.headers["transfer-encoding"] === undefined && Number.isFinite(annonce) && annonce <= PAIR_BODY_BYTES) return next();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Connection", "close");
    res.status(413).json({ error: "trop gros" });
  };
  app.post("/api/ha/pair", refuserGros, express.json({ limit: PAIR_BODY_LIMIT }), (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const code = (req.body as { code?: unknown } | undefined)?.code;
    // L'adresse de la connexion (jamais un X-Forwarded-For écrit par le client).
    const raw = req.socket?.remoteAddress ?? "?";
    const r = link.pair(code, raw.startsWith("::ffff:") ? raw.slice(7) : raw);
    if (r.status === 200) res.json({ token: r.token });
    else res.status(r.status).json({ error: r.error });
  });
  // Un corps refusé par le parseur (trop gros, illisible) : une réponse courte, sans détail.
  app.use("/api/ha/pair", (err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (!err) return next();
    const status = (err as { status?: number }).status === 413 ? 413 : 400;
    res.setHeader("Cache-Control", "no-store");
    res.status(status).json({ error: status === 413 ? "trop gros" : "requête illisible" });
  });
}

/**
 * Monte la porte de Home Assistant : `POST /api/ha/pair` (sauf `sansAppairage`), `GET
 * /api/auth/check` et la traduction des personnes sur /api/chat*. À appeler après
 * `express.json` de /api et avant le routeur de /api (api/routes.ts) ; l'authentification doit
 * avoir reçu `haLink: deps.link`. index.ts monte l'appairage plus tôt, par `mountHaPair`.
 */
export function mountHaLink(app: Express, deps: HaLinkDeps): void {
  if (!deps.sansAppairage) mountHaPair(app, deps.link);
  app.get("/api/auth/check", (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ porte: porteOf(res) });
  });
  app.use("/api/chat", haPersonMiddleware(deps.getSetting));
}
