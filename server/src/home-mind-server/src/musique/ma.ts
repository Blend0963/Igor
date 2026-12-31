/**
 * Music Assistant, moteur invisible de la musique d'Igor (croquis 132, conception du 12 décembre 2026 § 6.1).
 *
 * Igor ne montre jamais l'interface de Music Assistant : il passe par les services de Home Assistant, avec le
 * jeton du site, côté serveur.
 *
 *   music_assistant.search        {config_entry_id, name, media_type?, limit}       → {tracks, albums, artists, playlists, radio}
 *   music_assistant.get_library   {config_entry_id, media_type, favorite?, search?, limit, order_by?} → {items}
 *   music_assistant.play_media    cible un lecteur ; {media_id, media_type?, enqueue?: play|next|add|replace, radio_mode?}
 *   music_assistant.get_queue     cible un lecteur → {<lecteur>: {items?, current_item, next_item, shuffle_enabled, repeat_mode…}}
 *   media_player.browse_media     cible un lecteur ; {media_content_type, media_content_id} → {<lecteur>: {title, children}}
 *   media_player.*                pause, suivant, volume, aléatoire, répétition, join/unjoin (les groupes)
 *
 * Les réglages : `musique_lecteur` (MUSIQUE_LECTEUR, le lecteur par défaut, l'enceinte du salon aujourd'hui) et
 * `musique_entree` (MUSIQUE_ENTREE, l'identifiant de l'intégration Music Assistant dans Home Assistant, exigé par
 * `search` et `get_library`). Tout est lu défensivement : une forme inattendue devient « rien », jamais une panne.
 * Une adresse d'image (pochette) reste sur le serveur (musique/images.ts) : elle ne va jamais au navigateur.
 *
 * NON ESSAYÉ contre un vrai Music Assistant ni Deezer (M0 de la conception) : les formes viennent de la
 * documentation des services ; les essais simulent Home Assistant.
 */
import type { EtatHa } from "../pieces/resolveurs.js";
import { adresseAcceptable } from "../site/lecture/fetch-sur.js";
import { ENCOURS, patienter } from "./patience.js";

export interface PorteHaMusique {
  call(domain: string, service: string, entityIds: string[], data: Record<string, unknown>, wantResponse?: boolean, delaiMs?: number): Promise<unknown>;
  states(): Promise<EtatHa[]>;
  picture?(path: string): Promise<{ type: string; body: Buffer }>;
}

export const LECTEUR = /^media_player\.[a-z0-9_]{1,80}$/;
const ENTREE = /^[A-Za-z0-9_-]{6,64}$/;

export interface ReglageMusique {
  lecteur?: string;
  entree?: string;
}

/** Les réglages du moment (relus à chaque appel : un changement dans « Réglages d'Igor » vaut tout de suite). */
export function reglageMusique(env: NodeJS.ProcessEnv = process.env): ReglageMusique {
  const lecteur = (env.MUSIQUE_LECTEUR ?? "").trim();
  const entree = (env.MUSIQUE_ENTREE ?? "").trim();
  return { ...(LECTEUR.test(lecteur) ? { lecteur } : {}), ...(ENTREE.test(entree) ? { entree } : {}) };
}

export const TYPES_MEDIA = ["track", "album", "artist", "playlist", "radio", "podcast"] as const;
/** Un épisode de podcast se joue, mais ni la recherche ni la bibliothèque n'en rendent. */
export const TYPES_JOUABLES = [...TYPES_MEDIA, "podcast_episode"] as const;
export type TypeMedia = (typeof TYPES_JOUABLES)[number];

/** Un élément de la musique, tel qu'Igor le garde (l'image reste ici). */
export interface ElementMusique {
  uri: string;
  type: TypeMedia;
  nom: string;
  artiste?: string;
  album?: string;
  duree?: number;
  image?: string;
  /** L'image à prendre si la première manque ou ne vient pas. */
  secours?: string;
  /** Le jour d'un épisode (AAAA-MM-JJ). */
  date?: string;
  /** L'année d'un album (page d'un artiste). */
  annee?: string;
  favori?: boolean;
  /** Un podcast proposé, pas encore suivi. */
  propose?: boolean;
}

const texte = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const URI = /^[a-z][a-z0-9_+.-]{1,40}:\/\/[^\s]{1,300}$/i;

/**
 * L'adresse publique d'une image. L'intégration de Home Assistant enrobe parfois celle de Deezer dans une adresse de la maison
 * (`http://…/imageproxy?path=…`, encodée deux fois) : la vraie en est sortie. Une image seulement en http est demandée en https.
 */
export function imagePublique(brut: string): string | undefined {
  if (brut.startsWith("/api/")) return brut;
  let u: URL;
  try {
    u = new URL(brut.trim());
    if (/\/imageproxy\/?$/.test(u.pathname)) u = new URL(decodeURIComponent(u.searchParams.get("path") ?? ""));
  } catch { return undefined; }
  if (u.protocol === "http:") {
    if (u.port) return undefined;
    u.protocol = "https:";
  }
  return adresseAcceptable(u.toString())?.toString();
}

/** Une image donnée par un service du web : jamais un chemin de Home Assistant, qu'Igor lirait avec son jeton. */
export function imageDuWeb(v: unknown): string | undefined {
  const a = typeof v === "string" ? imagePublique(v) : undefined;
  return a?.startsWith("https://") ? a : undefined;
}

/** L'image publique d'un album, d'un artiste ou d'une playlist de Deezer, d'après son seul numéro. */
function secoursDe(uri: unknown): string | undefined {
  const m = typeof uri === "string" ? /^deezer(?:--[A-Za-z0-9_-]{1,40})?:\/\/(album|artist|playlist)\/(\d{1,20})$/.exec(uri) : null;
  return m ? `https://api.deezer.com/${m[1]}/${m[2]}/image?size=big` : undefined;
}

function imageDe(o: Record<string, unknown>, depuisAlbum = true): string | undefined {
  const brute = imagePropre(o);
  const propre = brute && imagePublique(brute);
  if (propre) return propre;
  // 0.90.2 : un titre n'a souvent pas d'image à lui (Music Assistant la porte par son album) : on prend celle de l'album.
  if (depuisAlbum && o.album && typeof o.album === "object") return imageDe(o.album as Record<string, unknown>, false);
  return undefined;
}

function imagePropre(o: Record<string, unknown>): string | undefined {
  const brut = o.image;
  if (typeof brut === "string" && brut) return brut.slice(0, 2000);
  if (brut && typeof brut === "object") {
    const p = (brut as Record<string, unknown>).path ?? (brut as Record<string, unknown>).url;
    if (typeof p === "string" && p) return p.slice(0, 2000);
  }
  const meta = o.metadata && typeof o.metadata === "object" ? (o.metadata as Record<string, unknown>) : undefined;
  const images = Array.isArray(meta?.images) ? meta!.images : [];
  for (const i of images) {
    const p = i && typeof i === "object" ? (i as Record<string, unknown>).path : undefined;
    if (typeof p === "string" && p) return p.slice(0, 2000);
  }
  return undefined;
}

function nomArtiste(o: Record<string, unknown>): string | undefined {
  const a = o.artists;
  if (Array.isArray(a)) {
    const noms = a.map((x) => (x && typeof x === "object" ? texte((x as Record<string, unknown>).name, 80) : texte(x, 80))).filter(Boolean);
    if (noms.length) return noms.slice(0, 3).join(", ");
  }
  const s = texte(o.artist, 120);
  return s || undefined;
}

/** Un élément lu d'une réponse de Music Assistant, ou undefined s'il n'a ni adresse ni nom. */
export function lireElement(brut: unknown, typeParDefaut?: TypeMedia): ElementMusique | undefined {
  if (!brut || typeof brut !== "object") return undefined;
  const o = brut as Record<string, unknown>;
  const uri = typeof o.uri === "string" && URI.test(o.uri) ? o.uri : typeof o.media_id === "string" && URI.test(o.media_id) ? o.media_id : "";
  const nom = texte(o.name ?? o.title, 120);
  const t = typeof o.media_type === "string" ? o.media_type.toLowerCase() : typeParDefaut;
  const type = (TYPES_JOUABLES as readonly string[]).includes(String(t)) ? (t as TypeMedia) : undefined;
  if (!uri || !nom || !type) return undefined;
  const album = o.album && typeof o.album === "object" ? texte((o.album as Record<string, unknown>).name, 120) : texte(o.album, 120);
  const duree = typeof o.duration === "number" && Number.isFinite(o.duration) && o.duration > 0 ? Math.round(o.duration) : undefined;
  const artiste = nomArtiste(o);
  const image = imageDe(o);
  const secours = secoursDe(uri) ?? secoursDe(o.album && typeof o.album === "object" ? (o.album as Record<string, unknown>).uri : undefined);
  return {
    uri, type, nom,
    ...(artiste ? { artiste } : {}),
    ...(album ? { album } : {}),
    ...(duree ? { duree } : {}),
    ...(image ? { image } : {}),
    ...(secours && secours !== image ? { secours } : {}),
    ...(o.favorite === true ? { favori: true } : {}),
  };
}

export interface ResultatsRecherche {
  titres: ElementMusique[];
  albums: ElementMusique[];
  artistes: ElementMusique[];
  playlists: ElementMusique[];
  radios: ElementMusique[];
  podcasts: ElementMusique[];
}

export const vides = (): ResultatsRecherche => ({ titres: [], albums: [], artistes: [], playlists: [], radios: [], podcasts: [] });

/** Les résultats d'un `music_assistant.search` (la réponse peut venir à plat ou sous une clé). */
export function lireRecherche(brut: unknown, n = 8): ResultatsRecherche {
  const o = brut && typeof brut === "object" ? (brut as Record<string, unknown>) : {};
  const liste = (cles: string[], type: TypeMedia) => {
    for (const k of cles) {
      if (Array.isArray(o[k])) return (o[k] as unknown[]).map((x) => lireElement(x, type)).filter((x): x is ElementMusique => !!x).slice(0, n);
    }
    return [];
  };
  return {
    titres: liste(["tracks", "track"], "track"),
    albums: liste(["albums", "album"], "album"),
    artistes: liste(["artists", "artist"], "artist"),
    playlists: liste(["playlists", "playlist"], "playlist"),
    radios: liste(["radio", "radios"], "radio"),
    podcasts: liste(["podcasts", "podcast"], "podcast"),
  };
}

export interface FileMusique {
  aleatoire: boolean;
  repetition: "off" | "one" | "all";
  courant?: ElementMusique;
  suivants: ElementMusique[];
  total: number;
}

/** La file d'un lecteur (`music_assistant.get_queue`), ou undefined. */
export function lireFile(brut: unknown, lecteur: string, n = 24): FileMusique | undefined {
  const tout = brut && typeof brut === "object" ? (brut as Record<string, unknown>) : undefined;
  const q = tout && tout[lecteur] && typeof tout[lecteur] === "object" ? (tout[lecteur] as Record<string, unknown>) : tout;
  if (!q || typeof q !== "object") return undefined;
  const elementDe = (x: unknown): ElementMusique | undefined => {
    if (!x || typeof x !== "object") return undefined;
    const it = x as Record<string, unknown>;
    return lireElement(it.media_item ?? it, "track") ?? lireElement({ ...it, uri: it.uri ?? (it.queue_item_id ? `mass://queue/${String(it.queue_item_id).slice(0, 60)}` : undefined), media_type: "track" });
  };
  const courant = elementDe(q.current_item);
  const items = Array.isArray(q.items) ? q.items : [];
  const suivants = (items.length ? items.map(elementDe) : [elementDe(q.next_item)]).filter((x): x is ElementMusique => !!x);
  const indexCourant = typeof q.current_index === "number" ? q.current_index : -1;
  const apres = items.length && indexCourant >= 0 ? suivants.slice(indexCourant + 1) : suivants.filter((s) => s.uri !== courant?.uri);
  const rep = String(q.repeat_mode ?? "off");
  return {
    aleatoire: q.shuffle_enabled === true,
    repetition: rep === "one" || rep === "all" ? rep : "off",
    ...(courant ? { courant } : {}),
    suivants: apres.slice(0, n),
    total: typeof q.items === "number" ? q.items : Math.max(apres.length, items.length),
  };
}

/** Ce qui s'ouvre : une playlist ou un album (ses titres), un artiste (ses albums). */
export const TYPES_OUVRABLES = ["playlist", "album", "artist"] as const;
export type TypeOuvrable = (typeof TYPES_OUVRABLES)[number];
export interface ContenuMusique { titre: string; elements: ElementMusique[] }
/** Au-delà, la liste est coupée : Music Assistant ne la donne que d'un bloc. */
export const CONTENU_MAX = 5_000;

/**
 * Le contenu d'une playlist, d'un album ou d'un artiste (`media_player.browse_media`), ou undefined. L'intégration écrit
 * chaque enfant « Artiste - Titre » en un seul mot : il est coupé au premier « - ». Elle ne donne pas les durées.
 */
export function lireContenu(brut: unknown, lecteur: string): ContenuMusique | undefined {
  const objet = (v: unknown): Record<string, unknown> | undefined => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
  const tout = objet(brut);
  const o = objet(tout?.[lecteur]) ?? tout;
  if (!o || !Array.isArray(o.children)) return undefined;
  const elements: ElementMusique[] = [];
  for (const x of o.children.slice(0, CONTENU_MAX)) {
    const e = objet(x);
    const entier = texte(e?.title, 200), coupe = entier.indexOf(" - ");
    // `media_content_type` vaut « music » pour tous : le genre se lit dans l'adresse.
    const genre = typeof e?.media_content_id === "string" ? /^[^:]+:\/\/([a-z]+)\//i.exec(e.media_content_id)?.[1] : undefined;
    const lu = e && lireElement({
      uri: e.media_content_id, media_type: genre, image: e.thumbnail,
      ...(coupe > 0 && entier.slice(coupe + 3).trim() ? { artist: entier.slice(0, coupe), name: entier.slice(coupe + 3) } : { name: entier }),
    });
    if (lu) elements.push(lu);
  }
  return { titre: texte(o.title, 120), elements };
}

/**
 * Ce que Music Assistant peut jouer d'ici : `fournisseur://genre/identifiant`, la forme de ses propres éléments. Jamais une
 * adresse du réseau ni un fichier, même portés par un fournisseur (`builtin://radio/http://…`) : il irait les chercher.
 */
export function uriMusique(uri: string): boolean {
  const m = /^([a-z][a-z0-9_+.-]{1,40}):\/\/(artist|album|track|playlist|radio|podcast|podcast_episode|audiobook)\/([^\s\\]{1,250})$/i.exec(uri);
  if (!m || /^(https?|ftps?|file|rtsps?|rtmps?|smb|nfs|data)$/i.test(m[1])) return false;
  let reste = m[3];
  for (let i = 0; i < 3; i++) { try { reste = decodeURIComponent(reste); } catch { break; } }
  return !/:\/|:%2f|^\/|(^|\/)\.\.(\/|$)/i.test(reste);
}

/** Un lecteur de Music Assistant (ses attributs le disent), ou le lecteur réglé. */
export function estLecteurMusique(e: EtatHa, reglage: ReglageMusique = reglageMusique()): boolean {
  if (!LECTEUR.test(e.entity_id)) return false;
  if (reglage.lecteur === e.entity_id) return true;
  const a = e.attributes ?? {};
  return "mass_player_type" in a || "mass_player_id" in a || a.app_id === "music_assistant";
}

/** Ce qu'il faut faire quand Igor n'a pas trouvé Music Assistant (dit aussi par l'interface). */
export const NON_REGLEE = "Igor n'a pas trouvé Music Assistant dans Home Assistant : vérifiez que l'intégration Music Assistant y est installée et chargée, ou saisissez son identifiant (« Musique : identifiant de Music Assistant ») dans les Réglages d'Igor.";

export class ErreurMusique extends Error {
  constructor(readonly code: "non_reglee" | "injoignable" | "refuse" | "encours", message: string) {
    super(message);
  }
}

/** Music Assistant résout les titres un par un, et attend le départ du son : bien plus que les huit secondes d'un geste. */
const LONG_MS = 60_000;
/** Lire une playlist de plusieurs milliers de titres, page par page, chez Deezer. */
const LIRE_MS = 90_000;
/** Une recherche interroge tous les fournisseurs : la plus lente (les radios du monde) décide. */
const CHERCHER_MS = 15_000;

/** Ce qui se prépare titre par titre ; un titre ou une radio partent aussitôt. */
const LISTES: readonly (TypeMedia | undefined)[] = ["playlist", "album", "artist", "podcast"];

export class MusicAssistant {
  /** Les lecteurs pour lesquels une liste se prépare, toutes portes confondues. */
  private readonly preparent = new Set<string>();

  /**
   * `detecter` : l'identifiant de l'intégration trouvé dans Home Assistant (entree-auto.ts), quand le réglage
   * `musique_entree` est vide ; le réglage garde la priorité.
   */
  constructor(private readonly ha: PorteHaMusique, private readonly env: NodeJS.ProcessEnv = process.env, private readonly detecter?: () => Promise<string | undefined>) {}

  get reglage(): ReglageMusique {
    return reglageMusique(this.env);
  }

  /**
   * Les lecteurs de Music Assistant de la maison (le réglé d'abord). Une enceinte « unavailable » est laissée de
   * côté : c'est souvent un lecteur disparu que Home Assistant garde (fournisseur retiré, Snapcast → Squeezelite).
   */
  async lecteurs(): Promise<EtatHa[]> {
    const r = this.reglage;
    const tous = (await this.ha.states()).filter((e) => estLecteurMusique(e, r) && e.state !== "unavailable");
    return tous.sort((a, b) => (a.entity_id === r.lecteur ? -1 : b.entity_id === r.lecteur ? 1 : a.entity_id.localeCompare(b.entity_id)));
  }

  async etat(lecteur: string): Promise<EtatHa | undefined> {
    return (await this.ha.states()).find((e) => e.entity_id === lecteur);
  }

  private async entree(): Promise<string> {
    const reglee = this.reglage.entree;
    if (reglee) return reglee;
    const trouvee = this.detecter ? await this.detecter().catch(() => undefined) : undefined;
    if (trouvee) return trouvee;
    throw new ErreurMusique("non_reglee", NON_REGLEE);
  }

  private async appeler(domain: string, service: string, ids: string[], data: Record<string, unknown>, reponse = false, delaiMs?: number): Promise<unknown> {
    try {
      return await (delaiMs ? this.ha.call(domain, service, ids, data, reponse, delaiMs) : this.ha.call(domain, service, ids, data, reponse));
    } catch (e) {
      throw new ErreurMusique("injoignable", e instanceof Error ? e.message : "Home Assistant ne répond pas");
    }
  }

  async chercher(nom: string, o: { types?: TypeMedia[]; limite?: number } = {}): Promise<ResultatsRecherche> {
    const q = texte(nom, 100);
    if (!q) return vides();
    const r = await this.appeler("music_assistant", "search", [], {
      config_entry_id: await this.entree(), name: q, limit: Math.min(25, Math.max(1, o.limite ?? 8)),
      ...(o.types?.length ? { media_type: o.types } : {}),
    }, true, CHERCHER_MS);
    return lireRecherche(r, o.limite ?? 8);
  }

  async bibliotheque(type: TypeMedia, o: { favori?: boolean; recherche?: string; limite?: number; ordre?: string } = {}): Promise<ElementMusique[]> {
    const r = await this.appeler("music_assistant", "get_library", [], {
      config_entry_id: await this.entree(), media_type: type, limit: Math.min(50, Math.max(1, o.limite ?? 24)),
      ...(o.favori ? { favorite: true } : {}),
      ...(o.recherche ? { search: texte(o.recherche, 100) } : {}),
      ...(o.ordre ? { order_by: o.ordre } : {}),
    }, true);
    const items = r && typeof r === "object" && Array.isArray((r as Record<string, unknown>).items) ? ((r as Record<string, unknown>).items as unknown[]) : Array.isArray(r) ? r : [];
    return items.map((x) => lireElement(x, type)).filter((x): x is ElementMusique => !!x);
  }

  /** Ce que contient une playlist, un album ou un artiste ; Music Assistant le lit à travers un de ses lecteurs. */
  async contenu(lecteur: string, uri: string, type: TypeOuvrable): Promise<ContenuMusique | undefined> {
    if (!LECTEUR.test(lecteur)) throw new ErreurMusique("refuse", "lecteur invalide");
    return lireContenu(await this.appeler("media_player", "browse_media", [lecteur], { media_content_type: type, media_content_id: uri }, true, LIRE_MS), lecteur);
  }

  /** Joue (ou met dans la file) : une adresse de Music Assistant (`deezer://track/1`…) ou une recherche (« jazz »). */
  async jouer(lecteur: string, o: { media: string; type?: TypeMedia; enqueue?: "play" | "next" | "add" | "replace" | "replace_next"; radio?: boolean }): Promise<void> {
    if (!LECTEUR.test(lecteur)) throw new ErreurMusique("refuse", "lecteur invalide");
    const media = texte(o.media, 300);
    if (!media) throw new ErreurMusique("refuse", "rien à jouer");
    await this.appeler("music_assistant", "play_media", [lecteur], {
      media_id: media,
      ...(o.type ? { media_type: o.type } : {}),
      ...(o.enqueue ? { enqueue: o.enqueue } : {}),
      ...(o.radio ? { radio_mode: true } : {}),
    }, false, LONG_MS);
  }

  /**
   * Un mix : des titres proches, sans fin, que Music Assistant demande au service de musique. D'un titre, il commence par
   * lui (le mix seul le mêlerait aux autres) ; s'il joue déjà, il continue et seule la suite change.
   */
  async mix(lecteur: string, media: string, type?: TypeMedia): Promise<void> {
    if ((type ?? /^[^:]+:\/\/([a-z_]+)\//i.exec(media)?.[1]?.toLowerCase()) !== "track") return this.jouer(lecteur, { media, type, enqueue: "replace", radio: true });
    const joue = (await this.etat(lecteur))?.state === "playing" && (await this.file(lecteur).catch(() => undefined))?.courant?.uri === media;
    if (!joue) await this.jouer(lecteur, { media, type: "track", enqueue: "replace" });
    await this.jouer(lecteur, { media, type: "track", enqueue: "replace_next", radio: true });
  }

  /** Jouer sans attendre la fin d'une longue liste : `encours` quand Music Assistant la prépare encore, un échec tardif au journal. */
  async lancer(lecteur: string, o: Parameters<MusicAssistant["jouer"]>[1] & { mix?: boolean }, log: (l: string) => void = () => {}, patienceMs?: number): Promise<{ encours?: true }> {
    const seule = o.mix || LISTES.includes(o.type ?? (/^[^:]+:\/\/([a-z_]+)\//i.exec(o.media)?.[1]?.toLowerCase() as TypeMedia | undefined));
    const fait = seule ? this.preparer(lecteur, () => (o.mix ? this.mix(lecteur, o.media, o.type) : this.jouer(lecteur, o))) : this.libre(lecteur, () => this.jouer(lecteur, o));
    let tard = false;
    fait.catch((e: unknown) => { if (tard) log(`[musique] liste refusée par Music Assistant (${e instanceof Error ? e.message : "?"})`); });
    tard = (await patienter(fait, patienceMs)) === ENCOURS;
    return tard ? { encours: true } : {};
  }

  /** De même, pour des titres donnés un par un. */
  async lancerListe(lecteur: string, uris: readonly string[], enqueue: "next" | "add" | "replace", log: (l: string) => void = () => {}, patienceMs?: number): Promise<{ encours?: true }> {
    const fait = this.preparer(lecteur, () => this.jouerListe(lecteur, uris, enqueue));
    let tard = false;
    fait.catch(() => { if (tard) log("[musique] liste refusée par Music Assistant"); });
    tard = (await patienter(fait, patienceMs)) === ENCOURS;
    return tard ? { encours: true } : {};
  }

  /** Une seule liste à la fois par lecteur : la plus lente finirait par remplacer la dernière demandée. */
  async preparer<T>(lecteur: string, f: () => Promise<T>): Promise<T> {
    return this.libre(lecteur, async () => {
      this.preparent.add(lecteur);
      try { return await f(); } finally { this.preparent.delete(lecteur); }
    });
  }

  private async libre<T>(lecteur: string, f: () => Promise<T>): Promise<T> {
    if (this.preparent.has(lecteur)) throw new ErreurMusique("encours", "Music Assistant prépare déjà une liste");
    return f();
  }

  /** Les titres aimés depuis Igor : la file de Music Assistant ne le redit pas toujours tout de suite. */
  private readonly aimes = new Set<string>();
  aime(uri: string): void { this.aimes.add(uri); if (this.aimes.size > 500) this.aimes.delete(this.aimes.values().next().value as string); }
  estAime(e: ElementMusique): boolean { return e.favori === true || this.aimes.has(e.uri); }

  async file(lecteur: string): Promise<FileMusique | undefined> {
    try {
      return lireFile(await this.ha.call("music_assistant", "get_queue", [lecteur], {}, true), lecteur);
    } catch {
      return undefined; // une version de Music Assistant sans get_queue : la pièce montre ce qui joue, sans la file
    }
  }

  /** Déplace la file (et sa position) d'un lecteur à l'autre. */
  async deplacer(vers: string, de: string, lecture = true): Promise<void> {
    if (!LECTEUR.test(vers) || !LECTEUR.test(de)) throw new ErreurMusique("refuse", "lecteur invalide");
    await this.appeler("music_assistant", "transfer_queue", [vers], { source_player: de, auto_play: lecture }, false, LONG_MS);
  }

  /** Plusieurs titres d'un coup : à la place de la file, ou de sa suite. */
  async jouerListe(lecteur: string, uris: readonly string[], enqueue: "play" | "next" | "add" | "replace" | "replace_next"): Promise<void> {
    if (!LECTEUR.test(lecteur) || !uris.length) throw new ErreurMusique("refuse", "liste invalide");
    await this.appeler("music_assistant", "play_media", [lecteur], { media_id: [...uris], enqueue }, false, LONG_MS);
  }

  /** Ce qui joue et toute la suite, [max] titres au plus. `complet` faux : un Home Assistant qui ne donne que le suivant, ou trop de titres. */
  async suite(lecteur: string, max = 200): Promise<{ courant?: ElementMusique; suivants: ElementMusique[]; reste: number; complet: boolean; aleatoire: boolean }> {
    const brut = (r: unknown) => { const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {}; return (o[lecteur] && typeof o[lecteur] === "object" ? o[lecteur] : o) as Record<string, unknown>; };
    const tete = await this.appeler("music_assistant", "get_queue", [lecteur], {}, true);
    const q = brut(tete), f = lireFile(tete, lecteur);
    const base = { ...(f?.courant ? { courant: f.courant } : {}), aleatoire: f?.aleatoire ?? false };
    const ici = typeof q.current_index === "number" ? q.current_index : -1;
    const reste = typeof q.items === "number" ? Math.max(0, q.items - ici - 1) : f?.suivants.length ?? 0;
    if (!reste) return { ...base, suivants: [], reste: 0, complet: true };
    try {
      const l = brut(await this.ha.call("music_assistant", "get_queue", [lecteur], { limit: Math.min(max, reste), offset: ici + 1 }, true)).queue_items;
      if (!Array.isArray(l)) throw new Error("sans la suite");
      const lus = l.map((x) => { const o = x && typeof x === "object" ? (x as Record<string, unknown>) : {}; return lireElement(o.media_item, "track"); });
      const suivants = lus.filter((x): x is ElementMusique => !!x);
      return { ...base, suivants, reste, complet: suivants.length === reste };
    } catch {
      return { ...base, suivants: f?.suivants ?? [], reste, complet: false };
    }
  }

  async service(domain: "media_player", service: string, lecteurs: string[], data: Record<string, unknown> = {}): Promise<void> {
    await this.appeler(domain, service, lecteurs, data);
  }
}
