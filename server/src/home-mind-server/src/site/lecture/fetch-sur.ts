/**
 * Aller chercher une page (ou une image) du web pour le mur, sans jamais ouvrir un passage vers la maison
 * (croquis 130, conception § 8 « Mode lecture et relais »).
 *
 *  - https seulement, port 443, sans identifiant dans l'adresse ;
 *  - le nom est résolu ici, et TOUTES ses adresses doivent être publiques (refus du privé, du bouclage, du
 *    lien-local, du partagé, du multidiffusion, des noms locaux .lan/.local/.internal/.home.arpa) ; la connexion
 *    part vers l'adresse vérifiée (pas de seconde résolution : pas de rebinding) ;
 *  - chaque redirection est revérifiée de même, 3 au plus ;
 *  - 10 s en tout, 2 Mo (une image : 1 Mo), le type attendu seulement (HTML, ou une image matricielle) ;
 *  - aucun cookie envoyé ni gardé, aucun en-tête de la maison (un agent générique).
 * Ne lève jamais : rend `{ok: false, raison}` avec une raison de la liste fermée.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

export const DELAI_MS = 10_000;
export const HTML_MAX = 2 * 1024 * 1024;
export const IMAGE_MAX = 1024 * 1024;
export const REDIRECTIONS_MAX = 3;

export type Raison = "adresse" | "privee" | "dns" | "type" | "taille" | "delai" | "injoignable" | "statut" | "redirections";

export type Resultat =
  | { ok: true; url: string; type: string; corps: Buffer }
  | { ok: false; raison: Raison };

const NOMS_LOCAUX = /(^|\.)(localhost|lan|local|internal|home\.arpa|localdomain|intranet|corp|home)$/i;

function v4Prive(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

/** Vrai pour une adresse qu'on ne joint jamais depuis le relais (privée, bouclage, lien-local, réservée…). */
export function adressePrivee(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return v4Prive(ip);
  if (v !== 6) return true;
  const s = ip.toLowerCase();
  const mappe = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s) ?? /^64:ff9b::(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (mappe) return v4Prive(mappe[1]);
  if (s === "::" || s === "::1" || s.startsWith("::ffff:")) return true;
  const groupes = s.split(":");
  const premier = parseInt(groupes[0] || "0", 16);
  const second = parseInt(groupes[1] || "0", 16);
  return (premier & 0xfe00) === 0xfc00 // fc00::/7, unique local
    || (premier & 0xffc0) === 0xfe80 // fe80::/10, lien-local
    || (premier & 0xffc0) === 0xfec0 // fec0::/10, site-local (ancien)
    || (premier & 0xff00) === 0xff00 // multidiffusion
    || premier === 0x2002 // 2002::/16, 6to4 : une adresse v4 quelconque dedans
    || (premier === 0x2001 && (second === 0 || second === 0xdb8)) // 2001::/32 Teredo, 2001:db8::/32 documentation
    || (premier === 0x64 && second === 0xff9b) // 64:ff9b::/96 et 64:ff9b:1::/48, NAT64
    || premier === 0;
}

/**
 * Les hôtes de la maison, qui ne se lisent ni ne s'ouvrent jamais par le relais même quand ils sont publics :
 * l'hôte public du site (SITE_PUBLIC_HOST) et Home Assistant (HA_URL, HA_EXTERNAL_URL), lus dans la configuration.
 */
export function hotesMaison(env: NodeJS.ProcessEnv = process.env): string[] {
  const hotes = new Set<string>();
  const site = (env.SITE_PUBLIC_HOST ?? "").trim().toLowerCase();
  if (site) hotes.add(site.replace(/:\d+$/, "").replace(/\.$/, ""));
  for (const brut of [env.HA_URL, env.HA_EXTERNAL_URL]) {
    try { if (brut) hotes.add(new URL(brut).hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase()); } catch { /* illisible : rien */ }
  }
  return [...hotes].filter(Boolean);
}

/** Les adresses de la maison (ses hôtes résolus), gardées 5 minutes ; une résolution ratée ne protège pas moins (l'hôte reste refusé par son nom). */
const cacheMaison = new Map<string, { t: number; adresses: string[] }>();
async function adressesMaison(hotes: string[], resoudre: Resoudre): Promise<Set<string>> {
  const out = new Set<string>();
  const t = Date.now();
  for (const h of hotes) {
    if (isIP(h)) { out.add(h.toLowerCase()); continue; }
    const c = cacheMaison.get(h);
    let adresses = c && t - c.t < 300_000 && resoudre === resoudreParDefaut ? c.adresses : undefined;
    if (!adresses) {
      adresses = await resoudre(h).catch(() => [] as string[]);
      if (resoudre === resoudreParDefaut) cacheMaison.set(h, { t, adresses });
    }
    for (const a of adresses) out.add(a.toLowerCase());
  }
  return out;
}

/**
 * L'adresse, si elle est publique de bout en bout : acceptable (https, 443, nom non local), toutes ses adresses
 * résolues publiques, et ni un hôte ni une adresse de la maison. Rend la raison du refus sinon. Pour ce qui
 * s'ouvre ailleurs que dans le relais (le vrai navigateur du mur, le téléphone).
 *
 * Pour /pages/ouvrir, c'est une défense en profondeur : le navigateur du mur résout le nom lui-même (un nom qui
 * change d'adresse entre cette vérification et l'ouverture n'est pas arrêté ici) ; ce qui protège d'abord, c'est
 * que l'adresse soit https, sur le port 443, et ni un nom local ni une adresse privée écrite en clair.
 */
export async function verifierPublique(brut: string, o: { resoudre?: Resoudre; env?: NodeJS.ProcessEnv } = {}): Promise<{ ok: true; url: URL } | { ok: false; raison: Raison }> {
  const url = adresseAcceptable(brut);
  if (!url) {
    // Une adresse privée écrite en clair, ou un nom local : « privee », pour que l'écran le dise.
    let hote = "";
    try { hote = new URL(brut).hostname.replace(/^\[|\]$/g, ""); } catch { /* illisible */ }
    return { ok: false, raison: hote && ((isIP(hote) && adressePrivee(hote)) || NOMS_LOCAUX.test(hote) || !hote.includes(".")) ? "privee" : "adresse" };
  }
  const resoudre = o.resoudre ?? resoudreParDefaut;
  // Sans le point final (« igor.exemple.fr. » est le même hôte) avant de comparer à la maison.
  const hote = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  const maison = hotesMaison(o.env);
  if (maison.includes(hote)) return { ok: false, raison: "privee" };
  let adresses: string[];
  try { adresses = isIP(hote) ? [hote] : await resoudre(hote); } catch { return { ok: false, raison: "dns" }; }
  if (!adresses.length) return { ok: false, raison: "dns" };
  if (adresses.some(adressePrivee)) return { ok: false, raison: "privee" };
  if (maison.length) {
    const siennes = await adressesMaison(maison, resoudre);
    if (adresses.some((a) => siennes.has(a.toLowerCase()))) return { ok: false, raison: "privee" };
  }
  return { ok: true, url };
}

/** L'adresse lue, si elle est acceptable pour le relais (https, port 443, sans identifiant, nom non local). */
export function adresseAcceptable(brut: string): URL | undefined {
  if (typeof brut !== "string" || brut.length > 2000 || /[\s\u0000-\u001f\u007f]/.test(brut)) return undefined;
  let u: URL;
  try { u = new URL(brut); } catch { return undefined; }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return undefined;
  const hote = u.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!hote || NOMS_LOCAUX.test(hote) || (!hote.includes(".") && !isIP(hote))) return undefined;
  if (isIP(hote) && adressePrivee(hote)) return undefined;
  u.hash = "";
  return u;
}

export type Resoudre = (hote: string) => Promise<string[]>;
export type Transport = (url: URL, adresse: string, signal: AbortSignal, accept?: string) => Promise<{ status: number; headers: { get(n: string): string | null }; body: AsyncIterable<Uint8Array> | null; fermer?: () => void }>;

const resoudreParDefaut: Resoudre = async (hote) => (await lookup(hote, { all: true, verbatim: true })).map((a) => a.address);

type RappelLookup = (e: Error | null, a: string | Array<{ address: string; family: number }>, f?: number) => void;

/**
 * La résolution d'un agent : toujours l'adresse déjà vérifiée. `net.connect` de Node 22 (autoSelectFamily) la demande
 * avec `{all: true}` et attend alors un tableau ; sans, une adresse et sa famille.
 */
export function lookupFixe(adresse: string, famille: 4 | 6): (h: string, o: { all?: boolean } | undefined, cb: RappelLookup) => void {
  return (_h, o, cb) => (o?.all ? cb(null, [{ address: adresse, family: famille }]) : cb(null, adresse, famille));
}

/** Un agent undici qui ne joint que cette adresse (le nom reste celui de la page, pour TLS et Host). À fermer après usage. */
export function agentVers(adresse: string): Agent {
  return new Agent({ connect: { lookup: lookupFixe(adresse, isIP(adresse) === 6 ? 6 : 4) } as never });
}

/** La connexion par undici, vers l'adresse déjà vérifiée ; l'agent de la requête est fermé par `fermer`. */
const transportParDefaut: Transport = async (url, adresse, signal, accept = ACCEPT_PAR_GENRE.html) => {
  const agent = agentVers(adresse);
  try {
    const r = await undiciFetch(url, {
      redirect: "manual", signal, dispatcher: agent,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; lecture)", Accept: accept, "Accept-Language": "fr,en;q=0.5" },
    });
    return { status: r.status, headers: r.headers, body: r.body as AsyncIterable<Uint8Array> | null, fermer: () => void agent.destroy().catch(() => {}) };
  } catch (e) {
    void agent.destroy().catch(() => {});
    throw e;
  }
};

const TYPES_IMAGE = /^image\/(jpeg|png|webp|gif|avif)$/;

/** Les genres lus : une page, une image, ou (sources d'Igor) un flux RSS/Atom (ou la page d'un fil) et du JSON. */
export type Genre = "html" | "image" | "flux" | "json";
/**
 * Ce qu'on annonce accepter, selon le genre (0.94.2) : Yahoo Finance refuse une demande de JSON qui annonce
 * n'accepter que des pages web (la Bourse « ne répond pas »).
 */
export const ACCEPT_PAR_GENRE: Readonly<Record<Genre, string>> = {
  html: "text/html,application/xhtml+xml,image/*;q=0.8",
  image: "image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.9",
  flux: "application/rss+xml,application/atom+xml,application/xml;q=0.9,text/xml;q=0.9,text/html;q=0.8",
  json: "application/json,text/json;q=0.9,text/plain;q=0.5",
};
const FLUX_TYPES = /^(text\/html|application\/xhtml\+xml|text\/xml|application\/xml|application\/(rss|atom|rdf)\+xml)$/;
const JSON_TYPES = /^(application\/json|text\/json|application\/[a-z.+-]+\+json|text\/plain)$/;

export async function lireSur(brut: string, o: { genre: Genre; resoudre?: Resoudre; transport?: Transport; delaiMs?: number; env?: NodeJS.ProcessEnv } ): Promise<Resultat> {
  const resoudre = o.resoudre ?? resoudreParDefaut;
  const transport = o.transport ?? transportParDefaut;
  const max = o.genre === "image" ? IMAGE_MAX : HTML_MAX;
  const ctrl = new AbortController();
  const minuterie = setTimeout(() => ctrl.abort(), o.delaiMs ?? DELAI_MS);
  const aFermer: Array<() => void> = [];
  const maison = hotesMaison(o.env);
  try {
    let url = adresseAcceptable(brut);
    if (!url) return { ok: false, raison: "adresse" };
    for (let saut = 0; saut <= REDIRECTIONS_MAX; saut++) {
      const hote = url.hostname.replace(/^\[|\]$/g, "");
      let adresses: string[];
      try { adresses = isIP(hote) ? [hote] : await resoudre(hote); } catch { return { ok: false, raison: ctrl.signal.aborted ? "delai" : "dns" }; }
      if (!adresses.length) return { ok: false, raison: "dns" };
      if (adresses.some(adressePrivee)) return { ok: false, raison: "privee" };
      // La maison elle-même (l'hôte public du site, Home Assistant) : jamais, même publique.
      if (maison.length) {
        if (maison.includes(hote.replace(/\.$/, "").toLowerCase())) return { ok: false, raison: "privee" };
        const siennes = await adressesMaison(maison, resoudre);
        if (adresses.some((a) => siennes.has(a.toLowerCase()))) return { ok: false, raison: "privee" };
      }
      let r;
      try { r = await transport(url, adresses[0], ctrl.signal, ACCEPT_PAR_GENRE[o.genre]); } catch { return { ok: false, raison: ctrl.signal.aborted ? "delai" : "injoignable" }; }
      if (r.fermer) aFermer.push(r.fermer);
      if ([301, 302, 303, 307, 308].includes(r.status)) {
        const vers = r.headers.get("location");
        let suivant: URL | undefined;
        try { suivant = vers ? adresseAcceptable(new URL(vers, url).toString()) : undefined; } catch { suivant = undefined; }
        if (!suivant) return { ok: false, raison: "adresse" };
        url = suivant;
        continue;
      }
      if (r.status < 200 || r.status >= 300) return { ok: false, raison: "statut" };
      const type = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      const bon = o.genre === "html" ? type === "text/html" || type === "application/xhtml+xml"
        : o.genre === "flux" ? FLUX_TYPES.test(type)
        : o.genre === "json" ? JSON_TYPES.test(type)
        : TYPES_IMAGE.test(type);
      if (!bon) return { ok: false, raison: "type" };
      const annonce = Number(r.headers.get("content-length") ?? "0");
      if (annonce > max) return { ok: false, raison: "taille" };
      const morceaux: Buffer[] = [];
      let total = 0;
      try {
        for await (const m of r.body ?? []) {
          total += m.length;
          if (total > max) { ctrl.abort(); return { ok: false, raison: "taille" }; }
          morceaux.push(Buffer.from(m));
        }
      } catch { return { ok: false, raison: ctrl.signal.aborted ? "delai" : "injoignable" }; }
      return { ok: true, url: url.toString(), type, corps: Buffer.concat(morceaux) };
    }
    return { ok: false, raison: "redirections" };
  } finally {
    clearTimeout(minuterie);
    for (const f of aFermer) f();
  }
}
