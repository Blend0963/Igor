/**
 * La musique baisse quand on parle à Igor (conception du 12 décembre 2026 § 6.4) : la voix du satellite n'est pas
 * un lecteur de Music Assistant, donc c'est Igor qui baisse puis remet le volume.
 *
 * - `debut()` : la demande vocale arrive au cœur (api/routes.ts, porte de Home Assistant, après la transcription :
 *   le cœur ne sait pas quand la personne commence à parler) ; chaque lecteur de Music Assistant qui joue passe à
 *   30 % de son volume (le volume d'avant est gardé).
 * - `fin(reponse)` : la réponse est partie ; le volume revient après la durée estimée de la phrase dite
 *   (1 s + 65 ms par caractère, 30 s au plus).
 * - `annonce(texte)` : une annonce de la maison (rappels.ts), les deux à la suite.
 * Filet : quoi qu'il arrive, le volume revient 60 s après `debut()`. Une panne de Home Assistant ne gêne jamais
 * la voix (tout est attrapé). Un volume touché par quelqu'un pendant la baisse n'est pas écrasé.
 * Essayé avec Home Assistant simulé seulement.
 */
import type { Lecteur } from "./lecteur.js";
import type { MusicAssistant } from "./ma.js";

export const PART_BAISSE = 0.3;
export const FILET_MS = 60_000;
export const DUREE_MAX_MS = 30_000;

export const dureeDite = (texte: string): number => Math.min(DUREE_MAX_MS, 1000 + texte.length * 65);

type Minuterie = (f: () => void, ms: number) => { annuler: () => void };
const minuterieParDefaut: Minuterie = (f, ms) => {
  const t = setTimeout(f, ms);
  t.unref?.();
  return { annuler: () => clearTimeout(t) };
};

export class BaisseMusique {
  /** lecteur → volume d'avant (0..100) et volume baissé posé. */
  private baisses = new Map<string, { avant: number; pose: number }>();
  private filet?: { annuler: () => void };
  private retour?: { annuler: () => void };
  private enCours?: Promise<void>;

  constructor(private readonly ma: MusicAssistant, private readonly lecteur: Lecteur, private readonly minuterie: Minuterie = minuterieParDefaut) {}

  get baissee(): boolean {
    return this.baisses.size > 0;
  }

  debut(): Promise<void> {
    this.retour?.annuler();
    this.retour = undefined;
    this.filet?.annuler();
    this.filet = this.minuterie(() => void this.remettre(), FILET_MS);
    if (this.baisses.size) return Promise.resolve();
    this.enCours = (async () => {
      try {
        for (const e of await this.lecteur.quiJoue()) {
          if (e.volume === undefined || e.volume <= 0) continue;
          const pose = Math.max(1, Math.round(e.volume * PART_BAISSE));
          this.baisses.set(e.lecteur, { avant: e.volume, pose });
          await this.ma.service("media_player", "volume_set", [e.lecteur], { volume_level: pose / 100 }).catch(() => {});
        }
      } catch { /* Home Assistant ne répond pas : rien n'est baissé */ }
    })();
    return this.enCours;
  }

  fin(reponse = ""): void {
    this.retour?.annuler();
    this.retour = this.minuterie(() => void this.remettre(), dureeDite(reponse));
  }

  async annonce(texte: string): Promise<void> {
    await this.debut();
    this.fin(texte);
  }

  async remettre(): Promise<void> {
    await this.enCours;
    this.filet?.annuler();
    this.retour?.annuler();
    this.filet = this.retour = undefined;
    const baisses = [...this.baisses];
    this.baisses.clear();
    if (!baisses.length) return;
    let etats: Map<string, number | undefined>;
    try {
      etats = new Map((await this.ma.lecteurs()).map((e) => [e.entity_id, typeof e.attributes?.volume_level === "number" ? Math.round((e.attributes.volume_level as number) * 100) : undefined]));
    } catch { etats = new Map(); }
    for (const [lecteur, b] of baisses) {
      const maintenant = etats.get(lecteur);
      // Quelqu'un a changé le volume pendant la baisse : on le laisse.
      if (maintenant !== undefined && Math.abs(maintenant - b.pose) > 2) continue;
      await this.ma.service("media_player", "volume_set", [lecteur], { volume_level: b.avant / 100 }).catch(() => {});
    }
  }
}
