/**
 * Le relais des images (pochettes de la musique, images du mode lecture) : le navigateur ne reçoit jamais une
 * adresse d'image, seulement un identifiant que le serveur a lui-même donné (`garder`). Une pochette de Home
 * Assistant (`/api/media_player_proxy/…`, qui porte un jeton) est lue avec le jeton du site ; une image du web,
 * par le lecteur sûr (fetch-sur.ts : https, adresses publiques seulement, 1 Mo, image matricielle).
 * 1 000 identifiants gardés (les plus anciens partent), 40 images en cache 10 min.
 */
import { createHash } from "node:crypto";
import { lireSur, type Resoudre, type Transport } from "./fetch-sur.js";

export const IDS_MAX = 1000;
export const CACHE_MAX = 40;
export const CACHE_MS = 10 * 60_000;
export const ID_IMAGE = /^[A-Za-z0-9_-]{16}$/;

/** De Home Assistant, seulement les pochettes : une page lue ou une réponse ne fait jamais relayer autre chose de son API. */
const HA_IMAGE = /^\/api\/(media_player_proxy|image_proxy)\//;

export interface Image { type: string; corps: Buffer }

export class RelaisImages {
  private readonly ids = new Map<string, string>();
  private readonly cache = new Map<string, { a: number; image: Image }>();
  constructor(private readonly o: { picture?: (path: string) => Promise<{ type: string; body: Buffer }>; resoudre?: Resoudre; transport?: Transport; now?: () => number } = {}) {}

  /** L'identifiant d'une adresse (le même pour la même adresse), ou undefined si elle n'est ni une image de Home Assistant ni https. */
  garder(adresse: string | undefined): string | undefined {
    if (!adresse || adresse.length > 2000) return undefined;
    if (!(HA_IMAGE.test(adresse) && !adresse.includes("..")) && !adresse.startsWith("https://")) return undefined;
    const id = createHash("sha256").update(adresse).digest("base64url").slice(0, 16);
    this.ids.delete(id);
    this.ids.set(id, adresse);
    while (this.ids.size > IDS_MAX) this.ids.delete(this.ids.keys().next().value as string);
    return id;
  }

  connu(id: string): boolean { return this.ids.has(id); }

  async servir(id: string): Promise<Image | undefined> {
    if (!ID_IMAGE.test(id)) return undefined;
    const adresse = this.ids.get(id);
    if (!adresse) return undefined;
    const now = (this.o.now ?? Date.now)();
    const c = this.cache.get(id);
    if (c && now - c.a < CACHE_MS) return c.image;
    let image: Image | undefined;
    if (adresse.startsWith("/api/")) {
      if (!this.o.picture) return undefined;
      try {
        const p = await this.o.picture(adresse);
        if (/^image\/(jpeg|png|webp|gif|avif)$/.test(p.type.split(";")[0].trim()) && p.body.length <= 1024 * 1024) image = { type: p.type.split(";")[0].trim(), corps: p.body };
      } catch { return undefined; }
    } else {
      const r = await lireSur(adresse, { genre: "image", resoudre: this.o.resoudre, transport: this.o.transport });
      if (r.ok) image = { type: r.type, corps: r.corps };
    }
    if (!image) return undefined;
    this.cache.set(id, { a: now, image });
    while (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value as string);
    return image;
  }
}
