/**
 * Les paroles d'un titre, demandées à LRCLIB (service public, sans compte) : Home Assistant ne donne pas celles de Music
 * Assistant. Ne sortent d'Igor que le titre, l'artiste, l'album et la durée, et seulement quand les paroles sont ouvertes.
 * Gardées en mémoire, jamais au journal. Réglage `musique_paroles` pour l'éteindre.
 */
export interface LigneParoles { ms?: number; texte: string }
export interface Paroles { lignes: LigneParoles[]; synchro: boolean }
export interface TitreCherche { titre: string; artiste: string; album?: string; duree?: number }

const BASE = "https://lrclib.net/api";
const DELAI_MS = 8_000;
const OCTETS_MAX = 512 * 1024;
const LIGNES_MAX = 400;
const GARDEES = 200;
/** Un même titre existe en plusieurs versions : au-delà de cet écart, les paroles se décaleraient. */
const ECART_S = 3;

const net = (t: string) => t.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);

/** Le format LRC : « [mm:ss.xx] texte », parfois plusieurs temps pour une même ligne. */
export function lireLrc(brut: string): LigneParoles[] {
  const lignes: LigneParoles[] = [];
  for (const l of brut.split(/\r?\n/)) {
    const temps = [...l.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!temps.length) continue;
    const texte = net(l.slice(temps.at(-1)!.index + temps.at(-1)![0].length));
    for (const t of temps) lignes.push({ ms: (Number(t[1]) * 60 + Number(t[2])) * 1000 + Math.round(Number(`0.${t[3] ?? 0}`) * 1000), texte });
  }
  return lignes.sort((a, b) => a.ms! - b.ms!).slice(0, LIGNES_MAX);
}

function lire(o: unknown): Paroles | undefined {
  if (!o || typeof o !== "object") return undefined;
  const r = o as Record<string, unknown>;
  const synchro = typeof r.syncedLyrics === "string" ? lireLrc(r.syncedLyrics) : [];
  if (synchro.some((l) => l.texte)) return { lignes: synchro, synchro: true };
  const simples = typeof r.plainLyrics === "string" ? r.plainLyrics.split(/\r?\n/).slice(0, LIGNES_MAX).map((t) => ({ texte: net(t) })) : [];
  return simples.some((l) => l.texte) ? { lignes: simples, synchro: false } : undefined;
}

export class ChercheurParoles {
  private readonly vues = new Map<string, Promise<Paroles | undefined>>();
  constructor(private readonly o: { fetch?: typeof fetch; env?: NodeJS.ProcessEnv } = {}) {}

  get actif(): boolean { return (this.o.env ?? process.env).MUSIQUE_PAROLES !== "off"; }

  /** undefined : ce titre n'a pas de paroles. Lève une erreur si LRCLIB ne répond pas (redemandé la fois suivante). */
  async de(t: TitreCherche): Promise<Paroles | undefined> {
    if (!this.actif || !t.titre || !t.artiste) return undefined;
    const cle = JSON.stringify([t.titre, t.artiste, t.album ?? "", t.duree ?? 0]);
    let p = this.vues.get(cle);
    if (!p) {
      p = this.cherche(t);
      this.vues.set(cle, p);
      p.catch(() => { if (this.vues.get(cle) === p) this.vues.delete(cle); });
      if (this.vues.size > GARDEES) this.vues.delete(this.vues.keys().next().value as string);
    }
    return p;
  }

  private async cherche(t: TitreCherche): Promise<Paroles | undefined> {
    let exact: Paroles | undefined, echec: unknown;
    if (t.album && t.duree) {
      try { exact = lire(await this.demande("get", { track_name: t.titre, artist_name: t.artiste, album_name: t.album, duration: String(t.duree) })); } catch (e) { echec = e; }
      if (exact?.synchro) return exact;
    }
    let l: unknown;
    try { l = await this.demande("search", { track_name: t.titre, artist_name: t.artiste }); } catch (e) { if (exact) return exact; throw e; }
    const proches = (Array.isArray(l) ? l : []).filter((x) => !t.duree || Math.abs(Number((x as { duration?: unknown })?.duration) - t.duree) <= ECART_S).map(lire).filter((x): x is Paroles => !!x);
    const trouve = proches.find((x) => x.synchro) ?? exact ?? proches[0];
    // Une demande sur deux en échec, et rien trouvé : à redemander, plutôt que « sans paroles ».
    if (!trouve && echec) throw echec;
    return trouve;
  }

  private async demande(quoi: "get" | "search", params: Record<string, string>): Promise<unknown> {
    const r = await (this.o.fetch ?? fetch)(`${BASE}/${quoi}?${new URLSearchParams(params)}`, { headers: { accept: "application/json", "user-agent": "Igor" }, redirect: "error", signal: AbortSignal.timeout(DELAI_MS) });
    if (r.status === 404) { await r.body?.cancel(); return undefined; }
    if (!r.ok || !r.body) throw new Error("LRCLIB indisponible");
    const morceaux: Uint8Array[] = [];
    let n = 0;
    for await (const m of r.body as unknown as AsyncIterable<Uint8Array>) {
      if ((n += m.length) > OCTETS_MAX) throw new Error("réponse trop longue");
      morceaux.push(m);
    }
    return JSON.parse(Buffer.concat(morceaux).toString("utf8"));
  }
}
