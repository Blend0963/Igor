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
  const premier = parseInt(s.split(":")[0] || "0", 16);
  return (premier & 0xfe00) === 0xfc00 || (premier & 0xffc0) === 0xfe80 || (premier & 0xff00) === 0xff00 || premier === 0x2001 && s.startsWith("2001:db8") || premier === 0;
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
export type Transport = (url: URL, adresse: string, signal: AbortSignal) => Promise<{ status: number; headers: { get(n: string): string | null }; body: AsyncIterable<Uint8Array> | null }>;

const resoudreParDefaut: Resoudre = async (hote) => (await lookup(hote, { all: true, verbatim: true })).map((a) => a.address);

/** La connexion par undici, vers l'adresse déjà vérifiée (le nom reste celui de la page, pour TLS et Host). */
const transportParDefaut: Transport = async (url, adresse, signal) => {
  const famille = isIP(adresse) === 6 ? 6 : 4;
  const agent = new Agent({ connect: { lookup: (_h: string, _o: unknown, cb: (e: Error | null, a: string, f: number) => void) => cb(null, adresse, famille) } as never });
  const r = await undiciFetch(url, {
    redirect: "manual", signal, dispatcher: agent,
    headers: { "User-Agent": "Mozilla/5.0 (compatible; lecture)", Accept: "text/html,application/xhtml+xml,image/*;q=0.8", "Accept-Language": "fr,en;q=0.5" },
  });
  return { status: r.status, headers: r.headers, body: r.body as AsyncIterable<Uint8Array> | null };
};

const TYPES_IMAGE = /^image\/(jpeg|png|webp|gif|avif)$/;

export async function lireSur(brut: string, o: { genre: "html" | "image"; resoudre?: Resoudre; transport?: Transport; delaiMs?: number } ): Promise<Resultat> {
  const resoudre = o.resoudre ?? resoudreParDefaut;
  const transport = o.transport ?? transportParDefaut;
  const max = o.genre === "html" ? HTML_MAX : IMAGE_MAX;
  const ctrl = new AbortController();
  const minuterie = setTimeout(() => ctrl.abort(), o.delaiMs ?? DELAI_MS);
  try {
    let url = adresseAcceptable(brut);
    if (!url) return { ok: false, raison: "adresse" };
    for (let saut = 0; saut <= REDIRECTIONS_MAX; saut++) {
      const hote = url.hostname.replace(/^\[|\]$/g, "");
      let adresses: string[];
      try { adresses = isIP(hote) ? [hote] : await resoudre(hote); } catch { return { ok: false, raison: ctrl.signal.aborted ? "delai" : "dns" }; }
      if (!adresses.length) return { ok: false, raison: "dns" };
      if (adresses.some(adressePrivee)) return { ok: false, raison: "privee" };
      let r;
      try { r = await transport(url, adresses[0], ctrl.signal); } catch { return { ok: false, raison: ctrl.signal.aborted ? "delai" : "injoignable" }; }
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
      const bon = o.genre === "html" ? type === "text/html" || type === "application/xhtml+xml" : TYPES_IMAGE.test(type);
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
  }
}
