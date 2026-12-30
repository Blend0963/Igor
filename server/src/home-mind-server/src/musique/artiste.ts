/**
 * La page d'un artiste (croquis 240) : ses meilleurs titres, ses albums, ses singles, ses apparitions, sa présentation, les artistes proches.
 *
 * L'intégration de Home Assistant ne donne que les albums. Le reste vient de la liste publique de Deezer (api.deezer.com, sans
 * compte ni clé, comme les épisodes) : seul le numéro de l'artiste part. Les apparitions n'y ont pas de liste : ce sont, parmi ses
 * cent titres les plus écoutés, ceux d'un autre artiste. La présentation vient de Wikipédia en français : seul le nom part.
 */
import { lireSur, type Resultat } from "../site/lecture/fetch-sur.js";
import type { Contenus } from "./contenus.js";
import { imageDuWeb, type ElementMusique, type MusicAssistant } from "./ma.js";
import { mots } from "./premier.js";

export interface PageArtiste {
  uri: string; nom: string; image?: string;
  meilleurs: ElementMusique[]; albums: ElementMusique[]; singles: ElementMusique[]; apparitions: ElementMusique[]; proches: ElementMusique[];
  /** Hors de Deezer : Music Assistant lit encore ses albums. */
  encours?: true;
  /** Une partie a manqué : la page se redemande bientôt. */
  incomplete?: true;
}
export type LireJson = (url: string) => Promise<Resultat>;

const ARTISTE_DEEZER = /^(deezer(?:--[A-Za-z0-9_-]{1,40})?):\/\/artist\/(\d{1,20})$/;
export const MEILLEURS_MAX = 50;
const APPARITIONS_MAX = 30, PROCHES_MAX = 20, GARDES_MAX = 60;
const PAGE_MS = 6 * 3600_000, TEXTE_MS = 24 * 3600_000;
/** Une présentation introuvable : redemandée plus tôt ; ce qui a manqué par une panne, bien plus tôt. */
const VIDE_MS = 3600_000, PANNE_MS = 90_000;
export const TEXTE_MAX = 4000;

type O = Record<string, unknown>;
const objet = (v: unknown): O | undefined => (v && typeof v === "object" && !Array.isArray(v) ? (v as O) : undefined);
const ligne = (v: unknown, n = 160): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const numero = (v: unknown): string => (/^\d{1,20}$/.test(String(v ?? "")) ? String(v) : "");
/** Deezer donne une adresse sans numéro (« /artist//500x500… ») quand il n'a pas d'image : une silhouette grise. */
const image = (v: unknown): string | undefined => (typeof v === "string" && !/\/images\/[a-z]+\/\//.test(v) ? imageDuWeb(v) : undefined);

function lireJsonObjet(r: Resultat): O | undefined {
  if (!r.ok) return undefined;
  try { return objet(JSON.parse(r.corps.toString("utf8"))); } catch { return undefined; }
}
const liste = (o: O | undefined): O[] => (Array.isArray(o?.data) ? (o!.data as unknown[]).slice(0, 100).map(objet).filter((x): x is O => !!x) : []);

export function lireTitres(o: O | undefined, f: string, id: string): { meilleurs: ElementMusique[]; apparitions: ElementMusique[] } {
  const meilleurs: ElementMusique[] = [], apparitions = new Map<string, ElementMusique>(), vus = new Set<string>();
  for (const t of liste(o)) {
    const n = numero(t.id), nom = ligne(t.title), a = objet(t.artist), al = objet(t.album);
    if (!n || !nom) continue;
    const artiste = ligne(a?.name, 80), album = ligne(al?.title), pochette = image(al?.cover_big ?? al?.cover_medium), duree = Number(t.duration);
    const cle = `${mots(nom)}|${mots(artiste)}`;
    if (!vus.has(cle) && meilleurs.length < MEILLEURS_MAX) {
      vus.add(cle);
      meilleurs.push({ uri: `${f}://track/${n}`, type: "track", nom, ...(artiste ? { artiste } : {}), ...(album ? { album } : {}), ...(duree > 0 ? { duree: Math.round(duree) } : {}), ...(pochette ? { image: pochette } : {}) });
    }
    const na = numero(al?.id), autre = numero(a?.id);
    if (na && album && autre && autre !== id && !apparitions.has(na) && apparitions.size < APPARITIONS_MAX) {
      apparitions.set(na, { uri: `${f}://album/${na}`, type: "album", nom: album, ...(artiste ? { artiste } : {}), ...(pochette ? { image: pochette } : {}) });
    }
  }
  return { meilleurs, apparitions: [...apparitions.values()] };
}

export function lireAlbums(o: O | undefined, f: string, artiste: string): { albums: ElementMusique[]; singles: ElementMusique[] } {
  const albums: { d: string; e: ElementMusique }[] = [], singles: typeof albums = [], vus = new Set<string>();
  for (const a of liste(o)) {
    const n = numero(a.id), nom = ligne(a.title);
    if (!n || !nom) continue;
    const court = a.record_type === "single" || a.record_type === "ep", cle = `${court}|${mots(nom)}`;
    if (vus.has(cle)) continue; // la version explicite et l'autre, la réédition du même nom
    vus.add(cle);
    const d = typeof a.release_date === "string" && /^(19|20)\d\d-\d\d-\d\d$/.test(a.release_date) ? a.release_date : "", pochette = image(a.cover_big ?? a.cover_medium);
    (court ? singles : albums).push({ d, e: { uri: `${f}://album/${n}`, type: "album", nom, artiste, ...(d ? { annee: d.slice(0, 4) } : {}), ...(pochette ? { image: pochette } : {}) } });
  }
  const ranger = (l: typeof albums) => l.sort((x, y) => (x.d < y.d ? 1 : x.d > y.d ? -1 : 0)).map((x) => x.e);
  return { albums: ranger(albums), singles: ranger(singles) };
}

export function lireArtistes(o: O | undefined, f: string): ElementMusique[] {
  return liste(o).flatMap((a): ElementMusique[] => {
    const n = numero(a.id), nom = ligne(a.name, 120), i = image(a.picture_big ?? a.picture_medium);
    return n && nom ? [{ uri: `${f}://artist/${n}`, type: "artist", nom, ...(i ? { image: i } : {}) }] : [];
  }).slice(0, PROCHES_MAX);
}

/** Ce qui dit qu'une page parle d'un artiste : des mots entiers, dans sa précision, sa description ou sa première phrase. */
const MUSIQUE = /(?<!\p{L})(chant(eur|euse|eurs|euses|re|res)|(auteure?|autrice)[- ]compositr?\p{L}+|musicien(ne)?s?|musical(e|es)?|musiques?|rapp\p{L}+|slameu\p{L}+|(groupe|duo|trio|quatuor|collectif|ensemble)( \p{L}+){0,2} de (rock|pop|rap|hip[- ]hop|metal|métal|punk|jazz|reggae|électro|chanson|folk|funk|soul|blues|house|techno)\p{L}*|(compositeur|compositrice|guitariste|pianiste|violoniste|batteur|batteuse|bassiste|saxophoniste|trompettiste|disc[- ]jockey|dj)s?|singer|band)(?!\p{L})/iu;

/** Le texte de Wikipédia sur cet artiste, ou undefined au moindre doute : un homonyme serait pire que rien. */
export function lirePresentation(o: O | undefined, nom: string): string | undefined {
  const pages = objet(o?.query)?.pages, q = mots(nom);
  if (!Array.isArray(pages) || !q) return undefined;
  const bonnes = (pages as unknown[]).map(objet).filter((p): p is O => !!p).flatMap((p) => {
    const titre = typeof p.title === "string" && p.title.length <= 200 ? p.title : "", texte = typeof p.extract === "string" ? p.extract.trim() : "";
    const precision = /\(([^)]*)\)\s*$/.exec(titre)?.[1] ?? "";
    if (texte.length < 60 || mots(titre) !== q && mots(titre.replace(/\s*\([^)]*\)\s*$/, "")) !== q || objet(p.pageprops)?.disambiguation !== undefined) return [];
    if (!MUSIQUE.test(`${precision} ${ligne(p.description, 200)} ${/^[^\n]{0,350}?[a-zà-ÿ0-9)»]\.(?=\s)/i.exec(texte)?.[0] ?? texte.slice(0, 350).split("\n")[0]}`.normalize("NFC"))) return [];
    return [{ texte, rang: (MUSIQUE.test(precision) ? 0 : 100) + (typeof p.index === "number" ? p.index : 50) }];
  }).sort((a, b) => a.rang - b.rang);
  if (!bonnes.length) return undefined;
  const texte = bonnes[0].texte.replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g, " ").replace(/[^\S\n]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
  return texte.length <= TEXTE_MAX ? texte : `${texte.slice(0, TEXTE_MAX).replace(/\s+\S*$/, "")}…`;
}

/** Une réponse gardée, et une seule demande à la fois pour la même chose ; un échec n'est pas gardé. */
class Garde<T> {
  private readonly m = new Map<string, { jusqua: number; fait: Promise<T> }>();
  constructor(private readonly now: () => number, private readonly duree: (v: T) => number) {}
  lire(cle: string, faire: () => Promise<T>): Promise<T> {
    const g = this.m.get(cle);
    if (g && this.now() < g.jusqua) return g.fait;
    const neuf = { jusqua: Infinity, fait: faire() };
    this.m.delete(cle); this.m.set(cle, neuf);
    neuf.fait.then((v) => { neuf.jusqua = this.now() + this.duree(v); }, () => { if (this.m.get(cle) === neuf) this.m.delete(cle); });
    while (this.m.size > GARDES_MAX) this.m.delete(this.m.keys().next().value as string);
    return neuf.fait;
  }
}

export class Artistes {
  private readonly pages: Garde<PageArtiste>;
  private readonly tops: Garde<O>;
  private readonly textes: Garde<string | undefined>;
  private readonly numeros: Garde<string>;
  private readonly lireJson: LireJson;
  constructor(private readonly ma: MusicAssistant, private readonly contenus: Contenus, o: { lireJson?: LireJson; now?: () => number } = {}) {
    const now = o.now ?? Date.now;
    this.lireJson = o.lireJson ?? ((url) => lireSur(url, { genre: "json" }));
    this.pages = new Garde(now, (p) => (p.incomplete ? PANNE_MS : PAGE_MS));
    this.tops = new Garde(now, () => PAGE_MS);
    this.textes = new Garde(now, (t) => (t ? TEXTE_MS : VIDE_MS));
    this.numeros = new Garde(now, (u) => (u ? TEXTE_MS : PANNE_MS));
  }

  async page(lecteur: string, uri: string, nom: string): Promise<PageArtiste> {
    const m = ARTISTE_DEEZER.exec(await this.chezDeezer(uri, nom));
    if (m) {
      const p = await this.pages.lire(`${m[1]}|${m[2]}`, () => this.deDeezer(m[1], m[2])).catch(() => undefined);
      if (p) return { ...p, uri, nom: p.nom || nom };
    }
    // Hors de Deezer, ou Deezer absent : ses albums, par Music Assistant.
    const c = await this.contenus.lire(lecteur, uri, "artist");
    return { uri, nom: nom || c.titre, meilleurs: [], singles: [], apparitions: [], proches: [], albums: c.elements.filter((e) => e.type === "album"), ...(c.encours ? { encours: true as const } : {}) };
  }

  /** Ses cinq meilleurs titres, pour la recherche ; aucun si Deezer ne le connaît pas. */
  async meilleurs(uri: string, nom: string): Promise<ElementMusique[]> {
    const m = ARTISTE_DEEZER.exec(await this.chezDeezer(uri, nom));
    return m ? lireTitres(await this.top(m[2]), m[1], m[2]).meilleurs.slice(0, 5) : [];
  }

  async presentation(nom: string): Promise<string | undefined> {
    const q = mots(nom);
    if (!q) return undefined;
    return this.textes.lire(q, async () => {
      const u = new URL("https://fr.wikipedia.org/w/api.php");
      for (const [k, v] of Object.entries({ action: "query", format: "json", formatversion: "2", generator: "search", gsrsearch: `${q} musique`, gsrlimit: "6", prop: "extracts|description|pageprops", ppprop: "disambiguation", exintro: "1", explaintext: "1", exlimit: "6" })) u.searchParams.set(k, v);
      const o = lireJsonObjet(await this.lireJson(u.toString()));
      if (!o || o.error) throw new Error("Wikipédia illisible");
      return lirePresentation(o, nom);
    });
  }

  private async deezer(chemin: string): Promise<O> {
    const o = lireJsonObjet(await this.lireJson(`https://api.deezer.com/${chemin}`));
    if (!o || o.error) throw new Error("Deezer illisible");
    return o;
  }

  private top(id: string): Promise<O> { return this.tops.lire(id, () => this.deezer(`artist/${id}/top?limit=100`)); }

  private async deDeezer(f: string, id: string): Promise<PageArtiste> {
    // Les titres et les albums font la page ; sans les proches ou le portrait, elle vaut encore.
    const [qui, top, albums, proches] = await Promise.all([
      this.deezer(`artist/${id}`).catch(() => undefined), this.top(id), this.deezer(`artist/${id}/albums?limit=100`), this.deezer(`artist/${id}/related?limit=${PROCHES_MAX}`).catch(() => undefined),
    ]);
    const nom = ligne(qui?.name, 120), portrait = image(qui?.picture_xl ?? qui?.picture_big);
    return { uri: `${f}://artist/${id}`, nom, ...(portrait ? { image: portrait } : {}), ...lireTitres(top, f, id), ...lireAlbums(albums, f, nom), proches: lireArtistes(proches, f), ...(qui && proches ? {} : { incomplete: true as const }) };
  }

  /** Un artiste de la bibliothèque ne dit pas son numéro chez Deezer : celui du même nom, trouvé par la recherche. */
  private async chezDeezer(uri: string, nom: string): Promise<string> {
    if (!uri.startsWith("library://")) return uri;
    const q = mots(nom);
    if (!q) return "";
    return this.numeros.lire(uri + "|" + q, async () => (await this.ma.chercher(nom, { types: ["artist"], limite: 10 })).artistes.find((e) => mots(e.nom) === q && ARTISTE_DEEZER.test(e.uri))?.uri ?? "").catch(() => "");
  }
}
