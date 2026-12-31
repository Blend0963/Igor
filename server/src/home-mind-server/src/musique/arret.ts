/**
 * L'arrêt programmé : une pause partout, à une heure ou à la fin du titre. La maison s'éteint en fondu, comme « Bonne
 * nuit » ; un appareil se met en pause. Tenu en mémoire : un redémarrage d'Igor l'annule.
 */
import type { EtatLecteur, Lecteur } from "./lecteur.js";
import type { MusicAssistant } from "./ma.js";

export type Arret = { a: number } | { fin: true };
const RESTE_MS = 400;
const REGARD_MS = 15_000;
/** Home Assistant muet : on réessaie, puis on abandonne plutôt que d'annoncer un arrêt qui ne viendra pas. */
export const REESSAI_MS = 10_000;
const ESSAIS = 30;
/** Un titre déplacé met quelques secondes à repartir. */
const DEPART_MS = 25_000;

export class ArretProgramme {
  private vu?: Arret;
  private titre?: { lecteur: string; nom?: string; depart: number };
  private minuteur?: ReturnType<typeof setTimeout>;
  private readonly now: () => number;
  constructor(private readonly d: { ma: MusicAssistant; lecteur: Lecteur; log: (l: string) => void; now?: () => number; reessaiMs?: number }) { this.now = d.now ?? Date.now; }

  get etat(): Arret | undefined { return this.vu; }

  dans(minutes: number): void {
    this.annule();
    this.vu = { a: this.now() + minutes * 60_000 };
    this.arme(minutes * 60_000, () => this.eteint());
  }

  finDuTitre(e: EtatLecteur): void {
    this.annule();
    this.vu = { fin: true };
    this.titre = { lecteur: e.lecteur, ...(e.titre ? { nom: e.titre } : {}), depart: 0 };
    this.arme(this.reste(e), () => this.regarde());
  }

  /** La musique vient de passer sur ce lecteur : la fin du titre se guette là. */
  deplace(vers: string): void {
    if (this.titre) { this.titre.lecteur = vers; this.titre.depart = this.now() + DEPART_MS; }
  }

  annule(): void { clearTimeout(this.minuteur); this.vu = undefined; this.titre = undefined; }

  private arme(ms: number, f: () => Promise<void>, essais = ESSAIS): void {
    const marque = this.vu;
    clearTimeout(this.minuteur);
    this.minuteur = setTimeout(() => {
      f().catch(() => {
        if (this.vu !== marque) return;
        if (essais > 0) return this.arme(this.d.reessaiMs ?? REESSAI_MS, f, essais - 1);
        this.annule();
        this.d.log("[musique] arrêt programmé abandonné : Home Assistant ne répond pas");
      });
    }, ms);
    this.minuteur.unref?.();
  }

  private reste(e: EtatLecteur): number { return e.duree ? Math.min(REGARD_MS, Math.max(0, (e.duree - (e.position ?? 0)) * 1000 - RESTE_MS)) : REGARD_MS; }

  /** Avancé, reculé ou en pause, le titre est regardé de nouveau ; parti sur une autre enceinte, il y est suivi. */
  private async regarde(): Promise<void> {
    const marque = this.vu, t = this.titre;
    if (!marque || !t) return;
    let ici = (await this.d.lecteur.lire(t.lecteur, false)).etat;
    if (ici.etat !== "lecture" || ici.titre !== t.nom) {
      const ailleurs = (await this.d.lecteur.quiJoue(true)).find((x) => x.lecteur !== t.lecteur && !!t.nom && x.titre === t.nom);
      if (ailleurs) { ici = ailleurs; t.lecteur = ailleurs.lecteur; }
    }
    if (this.vu !== marque) return;
    // Au repos, le titre est fini ou laissé là : rien à attendre, sinon la musique de ce soir s'arrêterait à son premier titre.
    const encore = ici.titre === t.nom && ((ici.etat === "pause" && !ici.repos) || (ici.etat === "lecture" && (!ici.duree || ici.duree - (ici.position ?? 0) > 1)));
    if (encore) return this.arme(ici.etat === "pause" ? REGARD_MS : this.reste(ici), () => this.regarde());
    if (this.now() < t.depart) return this.arme(2_000, () => this.regarde());
    await this.eteint(false);
  }

  private async eteint(fondu = true): Promise<void> {
    const marque = this.vu;
    const tous = (await this.d.lecteur.quiJoue(true)).map((e) => e.lecteur);
    const maison = fondu ? new Set((await this.d.lecteur.quiJoue()).map((e) => e.lecteur)) : new Set<string>();
    const ailleurs = tous.filter((l) => !maison.has(l));
    if (this.vu !== marque) return;
    await Promise.all([ailleurs.length ? this.d.ma.service("media_player", "media_pause", ailleurs) : undefined, maison.size ? this.d.lecteur.bonneNuit("media_pause") : undefined]);
    if (this.vu === marque) this.annule();
    this.d.log("[musique] arrêt programmé");
  }
}
