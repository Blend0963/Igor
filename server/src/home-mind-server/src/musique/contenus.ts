/**
 * Ce que contient une playlist, un album, un artiste ou un podcast, page par page (0.135.0).
 *
 * Une longue playlist est lue en entier par Music Assistant avant toute réponse, parfois bien plus de huit secondes : la
 * lecture continue ici, l'écran reçoit `encours` et redemande. Le résultat sert ensuite dix minutes.
 *
 * Les épisodes d'un podcast : l'intégration de Home Assistant ne les donne pas. Pour un podcast de Deezer, la liste publique
 * (api.deezer.com, sans compte ni clé) la remplace ; seul le numéro du podcast part. Un autre podcast
 * (bibliothèque, iTunes…) est cherché chez Deezer par son nom ; introuvable, il se joue en entier.
 */
import { lireSur, type Resultat } from "../site/lecture/fetch-sur.js";
import { imageDuWeb, uriMusique, type ElementMusique, type MusicAssistant, type TypeOuvrable } from "./ma.js";
import { memePodcast, PodcastsPublics } from "./podcasts.js";
import { ENCOURS, patienter, PATIENCE_MS } from "./patience.js";

export const PAGE_CONTENU = 200;
/** Deezer rend cent épisodes au plus à la fois. */
export const PAGE_EPISODES = 100;
const GARDE_MS = 10 * 60_000;
const GARDES_MAX = 20;
/** Après un échec, l'erreur est dite aux demandes qui attendaient, puis une nouvelle lecture est possible. */
const ECHEC_MS = 3_000;

export interface PageContenu { titre: string; elements: ElementMusique[]; total: number; encours?: true }
export type LireJson = (url: string) => Promise<Resultat>;
export class SansEpisodes extends Error {}

const PODCAST_DEEZER = /^(deezer(?:--[A-Za-z0-9_-]{1,40})?):\/\/podcast\/(\d{1,20})$/;
const ligne = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");

/** Une page d'épisodes de Deezer ; undefined si la réponse n'en est pas une. */
export function lireEpisodes(brut: string, fournisseur: string): { elements: ElementMusique[]; total: number; lus: number } | undefined {
  let o: Record<string, unknown>;
  try { o = JSON.parse(brut) as Record<string, unknown>; } catch { return undefined; }
  if (!o || typeof o !== "object" || !Array.isArray(o.data)) return undefined;
  const elements: ElementMusique[] = [];
  for (const x of o.data.slice(0, PAGE_EPISODES) as Record<string, unknown>[]) {
    const id = x && (typeof x.id === "number" || typeof x.id === "string") ? String(x.id) : "", nom = ligne(x?.title, 200);
    if (!/^\d{1,20}$/.test(id) || !nom) continue;
    const date = typeof x.release_date === "string" ? /^(20\d\d-[01]\d-[0-3]\d)\b/.exec(x.release_date)?.[1] : undefined;
    const image = imageDuWeb(x.picture);
    const duree = typeof x.duration === "number" && x.duration > 0 ? Math.round(x.duration) : undefined;
    elements.push({ uri: `${fournisseur}://podcast_episode/${id}`, type: "podcast_episode", nom, ...(duree ? { duree } : {}), ...(image ? { image } : {}), ...(date ? { date } : {}) });
  }
  const lus = Math.min(o.data.length, PAGE_EPISODES);
  return { elements, lus, total: typeof o.total === "number" && o.total >= lus && o.total < 100_000 ? Math.floor(o.total) : lus };
}

interface Garde { a: number; fait: Promise<PageContenu>; echec?: number }

export class Contenus {
  private readonly gardes = new Map<string, Garde>();
  private readonly numeros = new Map<string, { a: number; vrai: string }>();
  /** Le nom des podcasts montrés : leur adresse ne le dit pas. */
  private readonly noms = new Map<string, string>();
  readonly publics: PodcastsPublics;
  constructor(private readonly ma: MusicAssistant, private readonly o: { lireJson?: LireJson; now?: () => number; patienceMs?: number } = {}) { this.publics = new PodcastsPublics(o); }

  montres(l: readonly ElementMusique[]): void {
    for (const e of l) { this.noms.delete(e.uri); this.noms.set(e.uri, e.nom); }
    while (this.noms.size > 500) this.noms.delete(this.noms.keys().next().value as string);
  }

  async lire(lecteur: string, uri: string, type: TypeOuvrable | "podcast", depuis = 0): Promise<PageContenu> {
    // Une page de podcast est une demande à part ; une playlist est lue d'un coup, puis découpée.
    const cle = type === "podcast" ? `${uri}#${depuis}` : uri, now = (this.o.now ?? Date.now)();
    let g = this.gardes.get(cle);
    if (!g || now - g.a > GARDE_MS || (g.echec !== undefined && now - g.echec > ECHEC_MS)) {
      const neuf: Garde = { a: now, fait: type === "podcast" ? this.episodes(uri, depuis, now) : this.tout(lecteur, uri, type) };
      neuf.fait.catch(() => { neuf.echec = (this.o.now ?? Date.now)(); });
      g = neuf;
      this.gardes.delete(cle);
      this.gardes.set(cle, g);
      while (this.gardes.size > GARDES_MAX) this.gardes.delete(this.gardes.keys().next().value as string);
    }
    const r = await patienter(g.fait, this.o.patienceMs ?? PATIENCE_MS);
    if (r === ENCOURS) return { titre: "", elements: [], total: 0, encours: true };
    return type === "podcast" ? r : { ...r, elements: r.elements.slice(depuis, depuis + PAGE_CONTENU) };
  }

  private async tout(lecteur: string, uri: string, type: TypeOuvrable): Promise<PageContenu> {
    const c = await this.ma.contenu(lecteur, uri, type);
    if (!c) throw new Error("contenu illisible");
    // Le même tri que pour jouer : un élément qu'Igor ne saurait pas jouer n'est pas montré.
    const elements = c.elements.filter((e) => uriMusique(e.uri));
    return { titre: c.titre, elements, total: elements.length };
  }

  private async episodes(uri: string, depuis: number, now: number): Promise<PageContenu> {
    const m = PODCAST_DEEZER.exec(uri) ?? PODCAST_DEEZER.exec(await this.connu(uri, now));
    if (!m) throw new SansEpisodes();
    const lire = this.o.lireJson ?? ((url: string) => lireSur(url, { genre: "json" }));
    const r = await lire(`https://api.deezer.com/podcast/${m[2]}/episodes?limit=${PAGE_EPISODES}&index=${depuis}`);
    const p = r.ok ? lireEpisodes(r.corps.toString("utf8"), m[1]) : undefined;
    if (!p) throw new Error("épisodes illisibles");
    // La dernière page dit le compte exact : un épisode illisible laisserait sinon une suite sans fin.
    return { titre: "", elements: p.elements, total: p.lus < PAGE_EPISODES ? depuis + p.elements.length : p.total };
  }

  /** Le numéro trouvé sert aux pages suivantes ; un échec se redemande. */
  private async connu(uri: string, now: number): Promise<string> {
    const g = this.numeros.get(uri);
    if (g && now - g.a < GARDE_MS) return g.vrai;
    const vrai = await this.chezDeezer(uri);
    if (vrai) this.numeros.set(uri, { a: now, vrai });
    while (this.numeros.size > GARDES_MAX) this.numeros.delete(this.numeros.keys().next().value as string);
    return vrai;
  }

  /** Un podcast de la bibliothèque ou d'une autre source ne dit pas son numéro chez Deezer : celui du même nom, trouvé par la recherche. */
  private async chezDeezer(uri: string): Promise<string> {
    const nom = this.noms.get(uri) ?? (uri.startsWith("library://") ? (await this.ma.bibliotheque("podcast", { limite: 50 })).find((e) => e.uri === uri)?.nom : undefined);
    if (!nom) return "";
    const parmi = (l: ElementMusique[]) => { const d = l.filter((e) => PODCAST_DEEZER.test(e.uri)); return (d.find((e) => e.nom === nom) ?? d.find((e) => memePodcast(e.nom, nom)))?.uri; };
    // Celui de Music Assistant d'abord : son adresse dit le bon compte. Une panne là ne cache pas la liste publique.
    return parmi((await this.ma.chercher(nom, { types: ["podcast"], limite: 10 }).catch(() => ({ podcasts: [] as ElementMusique[] }))).podcasts) ?? parmi(await this.publics.chercher(nom)) ?? "";
  }
}
