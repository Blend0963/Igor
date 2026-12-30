/**
 * L'arrêt programmé : une pause partout, à une heure ou à la fin du titre. La maison s'éteint en fondu, comme « Bonne
 * nuit » ; un appareil se met en pause. Tenu en mémoire : un redémarrage d'Igor l'annule.
 */
import type { EtatLecteur, Lecteur } from "./lecteur.js";
import type { MusicAssistant } from "./ma.js";

export type Arret = { a: number } | { fin: true };
const RESTE_MS = 400;

export class ArretProgramme {
  private vu?: Arret;
  private minuteur?: ReturnType<typeof setTimeout>;
  constructor(private readonly d: { ma: MusicAssistant; lecteur: Lecteur; log: (l: string) => void; now?: () => number }) {}

  get etat(): Arret | undefined { return this.vu; }

  dans(minutes: number): void {
    this.annule();
    this.vu = { a: (this.d.now ?? Date.now)() + minutes * 60_000 };
    this.arme(minutes * 60_000, () => this.eteint());
  }

  finDuTitre(e: EtatLecteur): void {
    this.annule();
    this.vu = { fin: true };
    this.suit(e);
  }

  annule(): void { clearTimeout(this.minuteur); this.vu = undefined; }

  private arme(ms: number, f: () => Promise<void>): void {
    this.minuteur = setTimeout(() => { f().catch(() => this.d.log("[musique] arrêt programmé impossible")).finally(() => {}); }, ms);
    this.minuteur.unref?.();
  }

  /** Attend la fin de ce titre ; avancé, reculé ou mis en pause, il est regardé de nouveau. Un autre titre : c'était la fin. */
  private suit(e: EtatLecteur): void {
    const reste = e.duree ? Math.max(0, (e.duree - (e.position ?? 0)) * 1000 - RESTE_MS) : 15_000;
    const marque = this.vu;
    this.arme(Math.min(reste, 15_000), async () => {
      const ici = (await this.d.lecteur.lire(e.lecteur, false)).etat;
      if (this.vu !== marque) return;
      if (ici.etat === "pause") return this.suit({ ...ici, duree: undefined });
      if (ici.etat === "lecture" && ici.titre === e.titre && (reste > 15_000 || !ici.duree || ici.duree - (ici.position ?? 0) > 2)) return this.suit(ici);
      await this.eteint(false);
    });
  }

  private async eteint(fondu = true): Promise<void> {
    this.vu = undefined;
    const tous = (await this.d.lecteur.quiJoue(true)).map((e) => e.lecteur);
    const maison = new Set((await this.d.lecteur.quiJoue()).map((e) => e.lecteur));
    const ailleurs = fondu ? tous.filter((l) => !maison.has(l)) : tous;
    await Promise.all([ailleurs.length ? this.d.ma.service("media_player", "media_pause", ailleurs) : undefined, fondu && maison.size ? this.d.lecteur.bonneNuit("media_pause") : undefined]);
    this.d.log("[musique] arrêt programmé");
  }
}
