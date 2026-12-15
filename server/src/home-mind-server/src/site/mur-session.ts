/**
 * La session courte du navigateur du mur (plan du mur, T3 ; conception de l'ordinateur du mur, §3).
 *
 * L'agent du mur (signé, comme le téléphone) demande un LIEN : un jeton de 32 octets
 * aléatoires, valable 60 s, à usage unique. Le kiosque l'ouvre ; le site pose alors un
 * COOKIE de 32 octets aléatoires, valable 15 min, que la page renouvelle tant qu'elle vit
 * (l'ancien tombe). Rien de durable dans le navigateur, aucun mot de passe sur le mur.
 *
 * En mémoire seulement (un redémarrage du site oblige le kiosque à redemander un lien).
 * Ni le jeton ni le cookie ne sont gardés en clair : seulement leur empreinte SHA-256, et
 * c'est l'empreinte de ce qui est présenté qu'on cherche ; une comparaison qui fuirait le
 * temps ne dirait donc rien du secret lui-même. Deux espaces séparés : un jeton n'est
 * jamais un cookie. Peu d'entrées par appareil : la mémoire reste bornée.
 */
import { createHash, randomBytes } from "node:crypto";

export const JETON_MS = 60_000;
export const SESSION_MS = 15 * 60_000;
/** Après un renouvellement, l'ancien cookie vaut encore une minute (les demandes déjà parties). */
export const GRACE_MS = 60_000;
/** Par appareil : au-delà, les plus anciens tombent. */
const JETONS_PAR_APPAREIL = 3;
const SESSIONS_PAR_APPAREIL = 4;
/** Les empreintes expirées gardées pour le journal, par espace. */
const PERIMES_MAX = 200;
/** 32 octets en base64url sans « = ». */
const FORME = /^[A-Za-z0-9_-]{43}$/;

interface Entree {
  deviceId: string;
  expire: number;
  /** Déjà renouvelé : vaut encore pendant la grâce, mais ne se renouvelle plus. */
  remplace?: boolean;
}

const empreinte = (secret: string) => createHash("sha256").update(secret, "utf8").digest("hex");
const nouveau = () => randomBytes(32).toString("base64url");

export class SessionsMur {
  private readonly now: () => number;
  private readonly jetons = new Map<string, Entree>();
  private readonly cookies = new Map<string, Entree>();
  /** Par appareil : l'heure de la dernière demande de la page avec un cookie valable (le chien de garde de l'agent). */
  private readonly vues = new Map<string, number>();
  /** Les empreintes qui viennent d'expirer (bornées) : pour dire « expiré » plutôt que « inconnu » dans le journal. */
  private readonly perimes = { jetons: new Set<string>(), cookies: new Set<string>() };

  constructor(o: { now?: () => number } = {}) {
    this.now = o.now ?? (() => Date.now());
  }

  /** Un jeton à usage unique, valable 60 s, pour l'appareil (déjà vérifié par la signature). */
  lien(deviceId: string): string {
    const jeton = nouveau();
    this.ranger(this.jetons, empreinte(jeton), deviceId, JETON_MS, JETONS_PAR_APPAREIL);
    return jeton;
  }

  /** Dépense le jeton : un cookie de 15 min, ou undefined (mauvais, usé ou expiré). */
  ouvrir(jeton: string): { cookie: string; deviceId: string } | undefined {
    const e = this.prendre(this.jetons, jeton);
    if (!e) return undefined;
    return { cookie: this.session(e.deviceId), deviceId: e.deviceId };
  }

  /** L'appareil de ce cookie, ou undefined. */
  qui(cookie: string): string | undefined {
    if (typeof cookie !== "string" || !FORME.test(cookie)) return undefined;
    this.balayer();
    const deviceId = this.cookies.get(empreinte(cookie))?.deviceId;
    if (deviceId) this.vues.set(deviceId, this.now());
    return deviceId;
  }

  /** Depuis combien de ms la page de cet appareil n'a rien demandé avec un cookie valable ; null : jamais vue
   *  depuis le démarrage du site. Lu par l'agent du mur (signé) : une page bloquée sur « Reconnexion… » se tait. */
  muetteDepuis(deviceId: string): number | null {
    const t = this.vues.get(deviceId);
    return t === undefined ? null : Math.max(0, this.now() - t);
  }

  /** Pourquoi ce lien est refusé, pour le journal seulement : « expiré » s'il a vécu puis expiré, sinon « inconnu » (faux, déjà servi). */
  raisonLien(jeton: string): "inconnu" | "expiré" {
    this.balayer();
    return typeof jeton === "string" && FORME.test(jeton) && this.perimes.jetons.has(empreinte(jeton)) ? "expiré" : "inconnu";
  }

  /** Pourquoi ce cookie est refusé, pour le journal seulement (voir `raisonLien`). */
  raisonCookie(cookie: string): "inconnu" | "expiré" {
    this.balayer();
    return typeof cookie === "string" && FORME.test(cookie) && this.perimes.cookies.has(empreinte(cookie)) ? "expiré" : "inconnu";
  }

  /** Cet appareil a-t-il un cookie encore valable ? (dit par /api/vivant : sans session, l'agent relance le navigateur) */
  aUneSession(deviceId: string): boolean {
    this.balayer();
    for (const e of this.cookies.values()) if (e.deviceId === deviceId) return true;
    return false;
  }

  /** Un nouveau cookie de 15 min ; l'ancien vaut encore `GRACE_MS` (0.94.1 : avant, il tombait tout de suite, et une
   *  demande de la page partie avec lui juste avant le renouvellement était refusée : le mur se croyait déconnecté). */
  renouveler(cookie: string): string | undefined {
    if (typeof cookie !== "string" || !FORME.test(cookie)) return undefined;
    this.balayer();
    const e = this.cookies.get(empreinte(cookie));
    if (!e || e.remplace) return undefined;
    e.remplace = true;
    e.expire = Math.min(e.expire, this.now() + GRACE_MS);
    return this.session(e.deviceId);
  }

  /** Tout ce qui est ouvert pour cet appareil tombe (il est retiré). */
  oublier(deviceId: string): void {
    for (const m of [this.jetons, this.cookies]) for (const [k, e] of m) if (e.deviceId === deviceId) m.delete(k);
    this.vues.delete(deviceId);
  }

  private session(deviceId: string): string {
    const cookie = nouveau();
    this.ranger(this.cookies, empreinte(cookie), deviceId, SESSION_MS, SESSIONS_PAR_APPAREIL);
    return cookie;
  }

  /** Retire et rend l'entrée encore valable de ce secret. */
  private prendre(m: Map<string, Entree>, secret: string): Entree | undefined {
    if (typeof secret !== "string" || !FORME.test(secret)) return undefined;
    this.balayer();
    const k = empreinte(secret);
    const e = m.get(k);
    if (!e) return undefined;
    m.delete(k);
    return e;
  }

  private ranger(m: Map<string, Entree>, k: string, deviceId: string, duree: number, max: number): void {
    this.balayer();
    const siens = [...m].filter(([, e]) => e.deviceId === deviceId);
    // Une Map garde l'ordre d'arrivée : les premiers sont les plus anciens.
    for (const [old] of siens.slice(0, Math.max(0, siens.length - max + 1))) m.delete(old);
    m.set(k, { deviceId, expire: this.now() + duree });
  }

  private balayer(): void {
    const t = this.now();
    for (const [m, p] of [[this.jetons, this.perimes.jetons], [this.cookies, this.perimes.cookies]] as const) {
      for (const [k, e] of m) {
        if (e.expire > t) continue;
        m.delete(k);
        p.add(k);
        if (p.size > PERIMES_MAX) p.delete(p.values().next().value as string);
      }
    }
  }
}
