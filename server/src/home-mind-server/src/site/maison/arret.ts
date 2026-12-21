/**
 * L'arrêt d'Igor (croquis 165, planche B ; plan du lot « la maison qui écoute », C1) : les tours d'Igor en cours
 * demandés par le mur et par l'oreille, chacun avec son AbortController, pour que `POST /toile/arreter` (le mur)
 * et `POST /site/app/igor/arreter` (l'oreille, un mot d'arrêt) annulent la génération en cours.
 *
 * Un signal abattu par l'arrêt porte la raison `ArretDemande` (estArret) : la toile répond alors 409 `arrete`
 * au lieu de publier une réponse coupée.
 */
export class ArretDemande extends Error {
  constructor() {
    super("arrêt demandé");
    this.name = "ArretDemande";
  }
}

/** Vrai si ce signal a été abattu par un arrêt demandé (pas par un délai ni un tour plus neuf). */
export function estArret(signal: AbortSignal | undefined): boolean {
  return !!signal?.aborted && signal.reason instanceof ArretDemande;
}

export interface TourSuivi {
  signal: AbortSignal;
  finir(): void;
}

export class ToursEnCours {
  private readonly tours = new Map<string, AbortController>();

  /** Un tour commence pour cet appareil ; un tour plus ancien du même appareil est abandonné. */
  commencer(appareil: string): TourSuivi {
    this.tours.get(appareil)?.abort();
    const c = new AbortController();
    this.tours.set(appareil, c);
    return {
      signal: c.signal,
      finir: () => {
        if (this.tours.get(appareil) === c) this.tours.delete(appareil);
      },
    };
  }

  /** Annule les tours en cours (tous, ou ceux de ces appareils) ; rend leur nombre. */
  annuler(appareils?: readonly string[]): number {
    let n = 0;
    for (const [id, c] of [...this.tours]) {
      if (appareils && !appareils.includes(id)) continue;
      c.abort(new ArretDemande());
      this.tours.delete(id);
      n++;
    }
    return n;
  }
}
