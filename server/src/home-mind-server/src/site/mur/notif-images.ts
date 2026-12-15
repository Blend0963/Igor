/**
 * Les images des notifications du mur (croquis 136, planche 6) : une notification de Home Assistant qui porte une
 * image (Markdown `![…](…)`, `<img src="…">`, ou le chemin nu `/api/image_proxy/…`) la montre au mur, sans que la page
 * ne connaisse jamais l'adresse de Home Assistant ni son jeton.
 *
 *  - `extraireImages` sépare le texte des images : le texte n'a plus ni balise, ni chaîne illisible (base64, chemin) ;
 *    seuls les chemins de Home Assistant sont gardés, jamais une adresse extérieure ni un chemin avec « .. ».
 *  - `ImagesNotifications` donne à chaque chemin un identifiant opaque et aléatoire, lié à CE mur, valable 1 h
 *    (en mémoire, borné) : la page n'a que `GET /toile/notifications/image/:id`.
 *  - `lecteurImageHa` va chercher l'image dans Home Assistant avec le jeton du site : sans redirection, délai court,
 *    `image/*` seulement, 5 Mo au plus.
 */
import { randomBytes } from "node:crypto";

export const IMAGE_MAX_OCTETS = 5 * 1024 * 1024;
export const IMAGE_DUREE_MS = 3_600_000;
export const IMAGE_DELAI_MS = 5_000;
export const IMAGES_PAR_NOTIFICATION = 4;
const IDS_MAX = 2_000;
const ID = /^[A-Za-z0-9_-]{22}$/;

/** Les seuls chemins que le site va chercher dans Home Assistant. */
const DEBUTS = ["/api/image_proxy/", "/api/camera_proxy/", "/api/image/serve/", "/local/", "/media/"] as const;
const CARACTERES = /^[A-Za-z0-9._~!$&'()*+,;=:@%/-]+$/;
const REQUETE = /^[A-Za-z0-9._~!$&'()*+,;=:@%/?-]{0,300}$/;

/** Le chemin de Home Assistant d'une image, nettoyé, ou undefined (adresse extérieure, `..`, caractère étrange). */
export function cheminImageHa(brut: string): string | undefined {
  const c = brut.trim();
  if (c.length < 3 || c.length > 600 || c.startsWith("//") || !DEBUTS.some((d) => c.startsWith(d))) return undefined;
  const [chemin, ...reste] = c.split("?");
  const requete = reste.join("?");
  if (!CARACTERES.test(chemin) || !REQUETE.test(requete)) return undefined;
  let lu = chemin;
  try {
    // Décodé plusieurs fois : %2e%2e, %252e… ne doivent pas passer.
    for (let i = 0; i < 3; i++) lu = decodeURIComponent(lu);
  } catch {
    return undefined;
  }
  if (lu.split("/").some((p) => p === ".." || p === ".") || /[\\\u0000-\u001f]/.test(lu)) return undefined;
  // Il faut quelque chose après le début (« /local/ » seul ne nomme rien).
  if (chemin.length <= DEBUTS.find((d) => chemin.startsWith(d))!.length) return undefined;
  return reste.length ? `${chemin}?${requete}` : chemin;
}

const DATA_URI = /data:[a-z]+\/[a-z0-9.+-]{1,40};base64,[A-Za-z0-9+/=_\-\r\n]*/gi;

/**
 * Sépare le texte d'une notification de ses images. `texte` : sans image ni donnée en base64 ; `chemins` : les
 * chemins de Home Assistant à montrer (4 au plus, sans doublon). Linéaire : aucune expression à retour arrière.
 */
export function extraireImages(brut: string): { texte: string; chemins: string[] } {
  const chemins: string[] = [];
  const garder = (src: string): void => {
    const c = cheminImageHa(src);
    if (c && !chemins.includes(c) && chemins.length < IMAGES_PAR_NOTIFICATION) chemins.push(c);
  };
  let s = brut;
  // ![alt](src) : l'image entière quitte le texte, quelle que soit la longueur de sa source.
  s = s.replace(/!\[[^\]\n]{0,200}\]\(([^)]*)\)/g, (_t, src: string) => { garder(src.split(/\s+/)[0] ?? ""); return " "; });
  // <img … src="…" …>
  s = s.replace(/<img\b[^>]{0,3000}>/gi, (balise) => {
    const m = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(balise);
    if (m) garder(m[1] ?? m[2] ?? "");
    return " ";
  });
  // Une donnée en base64 restée dans le texte.
  s = s.replace(DATA_URI, " ");
  // Un chemin nu de Home Assistant (jamais celui d'un lien Markdown, déjà réduit à son libellé plus loin : on le lit ici d'abord).
  s = s.replace(/\[([^\]\n]{0,200})\]\((\/(?:api\/image_proxy|api\/camera_proxy|api\/image\/serve|local|media)\/[^)\s]*)\)/g, (_t, libelle: string, chemin: string) => { garder(chemin); return libelle; });
  s = s.replace(/(^|[\s(])(\/(?:api\/image_proxy|api\/camera_proxy|api\/image\/serve|local|media)\/[^\s<>()"'`]+)/g, (_t, avant: string, chemin: string) => { garder(chemin); return avant; });
  return { texte: s, chemins };
}

interface Entree { appareil: string; chemin: string; expire: number }

/** Les identifiants opaques des images : 128 bits au hasard, liés à un mur et à un chemin, 1 h. */
export class ImagesNotifications {
  private readonly parId = new Map<string, Entree>();
  private readonly parCle = new Map<string, string>();

  constructor(private readonly now: () => number = Date.now) {}

  /** L'identifiant de ce chemin pour ce mur : le même tant qu'il vit (sa durée repart), sinon un nouveau. */
  pour(appareil: string, chemin: string): string {
    const t = this.now();
    const cle = `${appareil}\n${chemin}`;
    const ancien = this.parCle.get(cle);
    const e = ancien ? this.parId.get(ancien) : undefined;
    if (ancien && e && e.expire > t) {
      e.expire = t + IMAGE_DUREE_MS;
      return ancien;
    }
    for (const [id, x] of this.parId) if (x.expire <= t) this.oter(id);
    while (this.parId.size >= IDS_MAX) this.oter(this.parId.keys().next().value as string);
    const id = randomBytes(16).toString("base64url");
    this.parId.set(id, { appareil, chemin, expire: t + IMAGE_DUREE_MS });
    this.parCle.set(cle, id);
    return id;
  }

  /** Le chemin de cet identifiant, seulement pour CE mur et tant qu'il vit. */
  lire(id: string, appareil: string): string | undefined {
    if (!ID.test(id)) return undefined;
    const e = this.parId.get(id);
    if (!e) return undefined;
    if (e.expire <= this.now()) { this.oter(id); return undefined; }
    return e.appareil === appareil ? e.chemin : undefined;
  }

  private oter(id: string): void {
    const e = this.parId.get(id);
    if (!e) return;
    this.parId.delete(id);
    this.parCle.delete(`${e.appareil}\n${e.chemin}`);
  }
}

export interface ImageLue { type: string; corps: Buffer }
export type LecteurImage = (chemin: string) => Promise<ImageLue | undefined>;

/**
 * Va chercher une image dans Home Assistant avec le jeton du site. Le chemin a déjà passé `cheminImageHa` (revérifié
 * ici) ; l'adresse de Home Assistant et le jeton ne sortent jamais d'ici. `undefined` : refusée ou injoignable.
 */
export function lecteurImageHa(o: { base: string; jeton: () => string | undefined; fetcher?: typeof fetch; delaiMs?: number; log?: (ligne: string) => void }): LecteurImage {
  const fetcher = o.fetcher ?? fetch;
  return async (chemin) => {
    const sur = cheminImageHa(chemin);
    const jeton = o.jeton();
    if (!sur || !jeton) return undefined;
    try {
      const res = await fetcher(`${o.base.replace(/\/+$/, "")}${sur}`, {
        redirect: "manual", signal: AbortSignal.timeout(o.delaiMs ?? IMAGE_DELAI_MS), headers: { Authorization: `Bearer ${jeton}`, Accept: "image/*" },
      });
      if (!res.ok) return undefined;
      const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      if (!/^image\/[a-z0-9.+-]{1,40}$/.test(type)) return undefined;
      if (Number(res.headers.get("content-length") ?? "0") > IMAGE_MAX_OCTETS) return undefined;
      const lecteur = res.body?.getReader();
      if (!lecteur) return undefined;
      const morceaux: Uint8Array[] = [];
      let n = 0;
      for (;;) {
        const { done, value } = await lecteur.read();
        if (done) break;
        n += value.byteLength;
        if (n > IMAGE_MAX_OCTETS) {
          await lecteur.cancel().catch(() => undefined);
          return undefined;
        }
        morceaux.push(value);
      }
      return n ? { type, corps: Buffer.concat(morceaux) } : undefined;
    } catch {
      o.log?.("[mur] une image de notification n'a pas pu être lue dans Home Assistant");
      return undefined;
    }
  };
}
