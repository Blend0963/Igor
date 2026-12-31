/**
 * Les playlists gardées par Igor (`playlists.json`, mode 600) : l'intégration de Home Assistant ne sait pas ajouter un titre à
 * une playlist de Music Assistant ni de Deezer. Elles se montrent parmi les autres (`igor://playlist/…`) et se jouent partout ;
 * l'application de Deezer ne les connaît pas.
 */
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { fichier, type Fichier } from "../site/homelab/fichier.js";
import type { ElementMusique } from "./ma.js";

export const PLAYLISTS_MAX = 50;
export const TITRES_MAX = 500;
/** En tout : le fichier reste loin de sa taille permise. */
export const TOTAL_MAX = 10_000;
const titreSchema = z.object({
  uri: z.string().min(3).max(300), nom: z.string().min(1).max(200), artiste: z.string().max(200).optional(), duree: z.number().int().positive().optional(), image: z.string().max(2000).optional(),
}).strict();
const listeSchema = z.array(z.object({ id: z.string().regex(/^[a-z0-9]{12}$/), nom: z.string().min(1).max(100), titres: z.array(titreSchema).max(TITRES_MAX) }).strict()).max(PLAYLISTS_MAX);
export type TitrePlaylist = z.infer<typeof titreSchema>;
type Playlist = z.infer<typeof listeSchema>[number];

/** Le numéro d'une playlist d'Igor, lu dans son adresse. */
export const numeroPlaylist = (uri: string): string | undefined => /^igor:\/\/playlist\/([a-z0-9]{12})$/.exec(uri)?.[1];

export class PlaylistsStore {
  private readonly f: Fichier<Playlist[]>;
  constructor(dataDir: string | undefined) { this.f = fichier(dataDir, "playlists.json", listeSchema); }

  private lues(): Playlist[] {
    const l = this.f.lire();
    if (l === "abime") throw new Error("playlists.json illisible");
    return l ?? [];
  }
  private change(id: string, f: (p: Playlist) => Playlist): void { this.f.ecrire(this.lues().map((p) => (p.id === id ? f(p) : p))); }

  lister(): ElementMusique[] {
    return this.lues().map((p) => { const image = p.titres.find((t) => t.image)?.image; return { uri: `igor://playlist/${p.id}`, type: "playlist" as const, nom: p.nom, ...(image ? { image } : {}) }; });
  }

  lire(id: string): { nom: string; titres: ElementMusique[] } | undefined {
    const p = this.lues().find((x) => x.id === id);
    return p && { nom: p.nom, titres: p.titres.map((t) => ({ ...t, type: "track" as const })) };
  }

  /** L'adresse de la nouvelle playlist ; undefined : il y en a déjà trop. */
  creer(nom: string, titre?: TitrePlaylist): string | undefined {
    const l = this.lues();
    if (l.length >= PLAYLISTS_MAX) return undefined;
    const id = randomBytes(6).toString("hex");
    this.f.ecrire([{ id, nom, titres: titre ? [titre] : [] }, ...l]);
    return `igor://playlist/${id}`;
  }

  /** `deja` : ce titre y était. */
  ajouter(id: string, t: TitrePlaylist): "ok" | "deja" | "pleine" | "absente" {
    const l = this.lues(), p = l.find((x) => x.id === id);
    if (!p) return "absente";
    if (p.titres.some((x) => x.uri === t.uri)) return "deja";
    if (p.titres.length >= TITRES_MAX || l.reduce((n, x) => n + x.titres.length, 0) >= TOTAL_MAX) return "pleine";
    this.change(id, (x) => ({ ...x, titres: [...x.titres, t] }));
    return "ok";
  }

  retirer(id: string, uri: string): void { this.change(id, (p) => ({ ...p, titres: p.titres.filter((t) => t.uri !== uri) })); }
  supprimer(id: string): void { this.f.ecrire(this.lues().filter((p) => p.id !== id)); }
}
