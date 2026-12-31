/**
 * Les stations de radio favorites de la maison : une liste gardée par Igor (`stations.json`, mode 600), parce que
 * l'intégration de Home Assistant ne sait pas ajouter une station quelconque aux favoris de Music Assistant.
 * Les podcasts suivis se gardent de même (`podcasts.json`). Une station : son adresse dans Music Assistant (`radiobrowser://radio/…`, `deezer…://radio/…`), son nom, l'adresse
 * publique de son image (jamais donnée à un écran).
 */
import { z } from "zod";
import { fichier, type Fichier } from "../site/homelab/fichier.js";
import type { ElementMusique } from "./ma.js";

export const STATIONS_MAX = 100;
const stationSchema = z.object({ uri: z.string().min(3).max(300), nom: z.string().min(1).max(200), image: z.string().max(2000).optional() }).strict();
const listeSchema = z.array(stationSchema).max(STATIONS_MAX);
type Station = z.infer<typeof stationSchema>;

export class StationsStore {
  private readonly f: Fichier<Station[]>;
  constructor(dataDir: string | undefined, private readonly nom = "stations.json", private readonly type: "radio" | "podcast" = "radio") { this.f = fichier(dataDir, nom, listeSchema); }

  private lues(): Station[] {
    const l = this.f.lire();
    if (l === "abime") throw new Error(`${this.nom} illisible`);
    return l ?? [];
  }

  lister(): ElementMusique[] { return this.lues().map((s) => ({ ...s, type: this.type })); }

  /** La dernière ajoutée d'abord ; déjà là : son nom et son image à jour, à sa place. Faux : la liste est pleine. */
  ajouter(s: Station): boolean {
    const l = this.lues(), i = l.findIndex((x) => x.uri === s.uri);
    if (i < 0 && l.length >= STATIONS_MAX) return false;
    this.f.ecrire(i < 0 ? [s, ...l] : l.map((x, n) => (n === i ? { ...x, ...s } : x)));
    return true;
  }

  retirer(uri: string): void {
    const l = this.lues();
    if (l.some((x) => x.uri === uri)) this.f.ecrire(l.filter((x) => x.uri !== uri));
  }
}
