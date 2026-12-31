/**
 * Les podcasts, quand Music Assistant n'en a pas à montrer : sa bibliothèque ne contient que ceux suivis chez Deezer. La liste
 * publique de Deezer (sans compte ni clé) donne les plus écoutés et complète la recherche. Seuls les mots cherchés partent.
 */
import { lireSur } from "../site/lecture/fetch-sur.js";
import type { LireJson } from "./contenus.js";
import { imageDuWeb, type ElementMusique } from "./ma.js";

const GARDE_MS = 6 * 3_600_000;
const ligne = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");

export function lirePodcasts(brut: string, n: number): ElementMusique[] {
  let o: { data?: unknown };
  try { o = JSON.parse(brut) as { data?: unknown }; } catch { return []; }
  if (!Array.isArray(o?.data)) return [];
  return (o.data as Record<string, unknown>[]).flatMap((x) => {
    const id = x && (typeof x.id === "number" || typeof x.id === "string") ? String(x.id) : "", nom = ligne(x?.title, 120), image = imageDuWeb(x?.picture_big) ?? imageDuWeb(x?.picture_medium);
    return /^\d{1,20}$/.test(id) && nom ? [{ uri: `deezer://podcast/${id}`, type: "podcast" as const, nom, ...(image ? { image } : {}) }] : [];
  }).slice(0, n);
}

/** Deux noms du même podcast : ni la casse, ni les accents, ni la ponctuation ne comptent ; l'un peut continuer l'autre (« … - RTL »). */
export function memePodcast(a: string, b: string): boolean {
  const n = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const [x, y] = [n(a), n(b)].sort((p, q) => p.length - q.length);
  return x !== "" && (x === y || (x.length >= 6 && y.startsWith(`${x} `)));
}

export class PodcastsPublics {
  private gardes?: { a: number; l: ElementMusique[] };
  constructor(private readonly o: { lireJson?: LireJson; now?: () => number } = {}) {}
  private async lire(url: string, n: number): Promise<ElementMusique[]> {
    const r = await (this.o.lireJson ?? ((u: string) => lireSur(u, { genre: "json" })))(url);
    return r.ok ? lirePodcasts(r.corps.toString("utf8"), n) : [];
  }
  /** Les plus écoutés ; la dernière liste lue sert si Deezer ne répond plus. */
  async populaires(): Promise<ElementMusique[]> {
    const now = (this.o.now ?? Date.now)();
    if (this.gardes && now - this.gardes.a < GARDE_MS) return this.gardes.l;
    const l = await this.lire("https://api.deezer.com/chart/0/podcasts?limit=30", 30).catch(() => []);
    if (l.length) this.gardes = { a: now, l };
    return l.length ? l : this.gardes?.l ?? [];
  }
  chercher(q: string, n = 10): Promise<ElementMusique[]> { return this.lire(`https://api.deezer.com/search/podcast?q=${encodeURIComponent(q.slice(0, 100))}&limit=${n}`, n).catch(() => []); }
}
