/**
 * Le mode invité (croquis 170, G2a ; plan du lot « la maison qui écoute », C4). Activable au mur et au téléphone,
 * désactivable SEULEMENT au téléphone du propriétaire (l'empreinte y est demandée par l'application). Pas de rappel.
 * En mode invité : « Igor » est obligatoire pour tous (l'ordre `invite` à l'oreille), et un tour dit à la maison
 * (l'oreille, le mur) n'a aucune donnée personnelle ni aucun outil personnel, seulement les outils sûrs de la maison
 * (llm/tool-policy.ts, `invite`).
 */
export type ParQui = "mur" | "telephone";
export type ReglageInvite = { ok: true; actif: boolean } | { ok: false; erreur: "seul_le_telephone" };

export interface ModeInviteOptions {
  now?: () => number;
  surChangement?: (actif: boolean) => void;
  depart?: { actif: boolean; depuis?: number } | null;
}

export class ModeInvite {
  private etat: { actif: boolean; depuis?: number };

  constructor(private readonly o: ModeInviteOptions = {}) {
    const d = o.depart;
    this.etat = d && d.actif === true ? { actif: true, ...(typeof d.depuis === "number" ? { depuis: d.depuis } : {}) } : { actif: false };
  }

  actif(): boolean {
    return this.etat.actif;
  }

  exporter(): { actif: boolean; depuis?: number } {
    return { ...this.etat };
  }

  regler(actif: boolean, par: ParQui): ReglageInvite {
    if (!actif && par !== "telephone") return { ok: false, erreur: "seul_le_telephone" };
    if (actif !== this.etat.actif) {
      this.etat = actif ? { actif: true, depuis: (this.o.now ?? Date.now)() } : { actif: false };
      try { this.o.surChangement?.(actif); } catch { /* l'état reste */ }
    }
    return { ok: true, actif: this.etat.actif };
  }
}
