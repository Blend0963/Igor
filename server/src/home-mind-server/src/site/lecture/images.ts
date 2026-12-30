/**
 * Le relais des images (pochettes de la musique, images du mode lecture) : le navigateur ne reçoit jamais une
 * adresse d'image, seulement un identifiant que le serveur a lui-même donné (`garder`). Une pochette de Home
 * Assistant (`/api/media_player_proxy/…`, qui porte un jeton) est lue avec le jeton du site ; une image du web,
 * par le lecteur sûr (fetch-sur.ts : https, adresses publiques seulement, 1 Mo, image matricielle).
 * 3 000 identifiants gardés (les plus anciens partent).
 *
 * Les pochettes de la musique (0.129.0) : demandées en 500 points à Deezer, une seule fois même si plusieurs appareils les
 * veulent ensemble, gardées en mémoire (48 Mo) et sur le disque (`garderPochette` seulement : une image d'un article lu n'y
 * va jamais). L'identifiant est l'empreinte de l'adresse : le disque répond aussi après un redémarrage.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { lireSur, type Raison, type Resoudre, type Transport } from "./fetch-sur.js";

export const IDS_MAX = 3000;
/** En mémoire : autant d'images qu'il en tient dans ce poids. */
export const CACHE_OCTETS = 48 * 1024 * 1024;
export const CACHE_MS = 24 * 3600_000;
/** Une image de Home Assistant sans version dans son adresse peut changer. */
export const CACHE_HA_MS = 10 * 60_000;
export const ECHEC_MS = 120_000;
/** Une coupure, une lenteur : l'image est là, elle se redemande presque aussitôt. */
export const PASSAGER_MS = 2_500;
const PASSAGERS: readonly Raison[] = ["dns", "delai", "injoignable"];
const JOURNAL_MS = 3600_000;
/** Pochettes sur le disque (≈ 50 Ko chacune). */
export const DISQUE_MAX = 3000;
/** Pochettes préparées en même temps. */
const ENSEMBLE = 6;
/** Des minuscules seulement : la garde des appareils (site/app-router.ts) refuse tout chemin avec une majuscule, et l'image avec lui. */
export const ID_IMAGE = /^[0-9a-f]{16}$/;

/** De Home Assistant, seulement les pochettes : une page lue ou une réponse ne fait jamais relayer autre chose de son API. */
const HA_IMAGE = /^\/api\/(media_player_proxy|image_proxy)\/[^?#%\\]*(\?|$)/;

export interface Image { type: string; corps: Buffer }

/** Une pochette de Deezer en 500 points au plus (elle en fait jusqu'à 1 900) : cinq fois moins lourde, assez pour tous les écrans. */
export function adresseReduite(adresse: string): string {
  const m = /^(https:\/\/[a-z0-9-]+\.dzcdn\.net\/images\/[a-z]+\/[^/?#]*\/)(\d{2,4})x\2(-[^/]*)$/i.exec(adresse);
  return m && Number(m[2]) > 500 ? `${m[1]}500x500${m[3]}` : adresse;
}

/** Le type d'après les premiers octets : un fichier du disque n'est servi que s'il est une image. */
function typeDe(b: Buffer): string | undefined {
  if (b.length < 12) return undefined;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 4).toString("latin1") === "\x89PNG") return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (b.subarray(0, 4).toString("latin1") === "GIF8") return "image/gif";
  if (/^ftypavi[fs]$/.test(b.subarray(4, 12).toString("latin1"))) return "image/avif";
  return undefined;
}

export class RelaisImages {
  private readonly ids = new Map<string, string>();
  private readonly cache = new Map<string, { a: number; image: Image }>();
  private octets = 0;
  private readonly durables = new Set<string>();
  private readonly enCours = new Map<string, Promise<Image | undefined>>();
  /** Jusqu'à quand une image qui a manqué n'est pas redemandée. */
  private readonly echecs = new Map<string, number>();
  private readonly secours = new Map<string, string>();
  private readonly dits = new Map<string, number>();
  private readonly aPreparer: string[] = [];
  private prepares = 0;
  private surDisque?: number;
  constructor(private readonly o: { picture?: (path: string) => Promise<{ type: string; body: Buffer }>; resoudre?: Resoudre; transport?: Transport; now?: () => number; dossier?: string; disqueMax?: number; log?: (l: string) => void } = {}) {}

  /** L'identifiant d'une adresse (le même pour la même adresse), ou undefined si elle n'est ni une image de Home Assistant ni https. */
  garder(adresse: string | undefined): string | undefined {
    if (!adresse || adresse.length > 2000) return undefined;
    if (!(HA_IMAGE.test(adresse) && !adresse.split("?")[0].includes("..")) && !adresse.startsWith("https://")) return undefined;
    const id = createHash("sha256").update(adresse).digest("hex").slice(0, 16);
    this.ids.delete(id);
    this.ids.set(id, adresse);
    while (this.ids.size > IDS_MAX) {
      const vieux = this.ids.keys().next().value as string;
      this.ids.delete(vieux); this.durables.delete(vieux); this.secours.delete(vieux);
    }
    return id;
  }

  /** Comme `garder`, pour une pochette de la musique : elle reste aussi sur le disque. [secours] : l'adresse prise si la première manque. */
  garderPochette(adresse: string | undefined, secours?: string): string | undefined {
    const premier = this.garder(adresse);
    const id = premier ?? this.garder(secours);
    if (!id) return undefined;
    if (premier && secours && secours !== adresse) this.secours.set(id, secours);
    if (!this.ids.get(id)!.startsWith("/api/")) this.durables.add(id);
    return id;
  }

  /** Va chercher d'avance ce que l'écran va demander ; personne n'attend, un échec ne se voit pas. */
  preparer(ids: ReadonlyArray<string | undefined>): void {
    for (const id of ids) if (id && this.ids.has(id) && !this.cache.has(id) && !this.enCours.has(id) && !this.aPreparer.includes(id) && this.aPreparer.length < 100) this.aPreparer.push(id);
    while (this.prepares < ENSEMBLE && this.aPreparer.length) {
      this.prepares++;
      void this.servir(this.aPreparer.shift()!).catch(() => undefined).finally(() => { this.prepares--; this.preparer([]); });
    }
  }

  connu(id: string): boolean { return this.ids.has(id); }

  /** L'adresse publique d'une image déjà donnée, pour la garder ; jamais une adresse de Home Assistant (elle porte un jeton). */
  publique(id: string): string | undefined {
    const a = this.ids.get(id);
    return a && !a.startsWith("/api/") ? a : undefined;
  }

  async servir(id: string): Promise<Image | undefined> {
    if (!ID_IMAGE.test(id)) return undefined;
    const now = (this.o.now ?? Date.now)();
    const adresse = this.ids.get(id);
    const c = this.cache.get(id);
    if (c && now - c.a < (adresse?.startsWith("/api/") && !adresse.includes("cache=") ? CACHE_HA_MS : CACHE_MS)) {
      this.cache.delete(id); this.cache.set(id, c); // la dernière servie part la dernière
      return c.image;
    }
    const deja = this.enCours.get(id);
    if (deja) return deja;
    const image = this.duDisque(id);
    if (image) { this.retenir(id, image, now); return image; }
    if (!adresse || now < (this.echecs.get(id) ?? -Infinity)) return undefined;
    const p = this.chercher(adresse, this.secours.get(id), this.durables.has(id)).then((i) => {
      if (typeof i === "string") {
        this.echecs.set(id, (this.o.now ?? Date.now)() + (PASSAGERS.includes(i) ? PASSAGER_MS : ECHEC_MS));
        while (this.echecs.size > IDS_MAX) this.echecs.delete(this.echecs.keys().next().value as string);
        return undefined;
      }
      this.echecs.delete(id);
      this.retenir(id, i, now);
      if (this.durables.has(id)) this.auDisque(id, i);
      return i;
    }).finally(() => this.enCours.delete(id));
    this.enCours.set(id, p);
    return p;
  }

  /** L'image, ou pourquoi elle manque (la raison de la première adresse, sauf si une autre n'a échoué que pour un instant). */
  private async chercher(adresse: string, secours?: string, pochette = false): Promise<Image | Raison> {
    if (adresse.startsWith("/api/")) {
      if (!this.o.picture) return "adresse";
      try {
        const p = await this.o.picture(adresse);
        const type = p.type.split(";")[0].trim();
        return /^image\/(jpeg|png|webp|gif|avif)$/.test(type) && p.body.length <= 1024 * 1024 ? { type, corps: p.body } : "type";
      } catch { return "statut"; }
    }
    let raison: Raison | undefined;
    for (const a of new Set([adresseReduite(adresse), adresse, ...(secours ? [secours] : [])])) {
      const r = await lireSur(a, { genre: "image", resoudre: this.o.resoudre, transport: this.o.transport });
      if (r.ok) return { type: r.type, corps: r.corps };
      if (pochette) this.dit(a, r.raison);
      if (!raison || PASSAGERS.includes(r.raison)) raison = r.raison;
    }
    return raison!;
  }

  /** De quoi comprendre une image absente : son hôte et la raison, pour les pochettes seulement, une fois par heure ; jamais l'adresse. */
  private dit(adresse: string, raison: Raison): void {
    if (!this.o.log) return;
    let hote = "?";
    try { hote = new URL(adresse).hostname; } catch { /* l'hôte reste inconnu */ }
    const cle = `${hote} : ${raison}`, now = (this.o.now ?? Date.now)();
    if (now - (this.dits.get(cle) ?? -Infinity) < JOURNAL_MS) return;
    if (this.dits.size >= 200) this.dits.clear();
    this.dits.set(cle, now);
    this.o.log(`[images] ${cle}`);
  }

  private retenir(id: string, image: Image, a: number): void {
    this.octets += image.corps.length - (this.cache.get(id)?.image.corps.length ?? 0);
    this.cache.delete(id);
    this.cache.set(id, { a, image });
    while (this.octets > CACHE_OCTETS && this.cache.size > 1) {
      const [vieux, v] = this.cache.entries().next().value as [string, { image: Image }];
      this.cache.delete(vieux);
      this.octets -= v.image.corps.length;
    }
  }

  private duDisque(id: string): Image | undefined {
    if (!this.o.dossier) return undefined;
    try {
      const corps = readFileSync(path.join(this.o.dossier, id));
      const type = typeDe(corps);
      return type ? { type, corps } : undefined;
    } catch { return undefined; }
  }

  /** Un disque plein ou refusé ne prive personne de l'image : elle est déjà en mémoire. */
  private auDisque(id: string, image: Image): void {
    const d = this.o.dossier;
    if (!d || !typeDe(image.corps)) return;
    try {
      mkdirSync(d, { recursive: true, mode: 0o700 });
      const f = path.join(d, id), max = this.o.disqueMax ?? DISQUE_MAX;
      writeFileSync(`${f}.tmp`, image.corps, { mode: 0o600 });
      renameSync(`${f}.tmp`, f);
      this.surDisque = (this.surDisque ?? readdirSync(d).length - 1) + 1;
      if (this.surDisque <= max) return;
      const tous = readdirSync(d).map((n) => ({ n, t: statSync(path.join(d, n)).mtimeMs })).sort((a, b) => a.t - b.t);
      const partent = tous.slice(0, tous.length - Math.floor(max * 0.9));
      for (const x of partent) rmSync(path.join(d, x.n), { force: true });
      this.surDisque = tous.length - partent.length;
    } catch { this.surDisque = undefined; }
  }
}
