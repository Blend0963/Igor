/**
 * La page web ouverte sur le mur (croquis 136) : le site retient, par appareil, la page qu'il a envoyée à la fenêtre
 * web du mur (`POST /toile/pages/ouvrir`), pour que la barre du mur montre sa pastille (« Résumer », « Au
 * téléphone », ×) et sache la fermer. En mémoire seulement : le mur le redit à chaque redémarrage de l'agent
 * (`POST /site/app/mur/api/page {ouverte:false}`), et au bout de 8 h une page oubliée est tenue pour fermée.
 *
 * Jamais l'adresse d'une page d'administration (réglages du serveur) : seulement son nom.
 */
export const PAGE_DUREE_MS = 8 * 3_600_000;
const APPAREILS_MAX = 50;

export interface PageRetenue {
  url?: string;
  site: string;
  depuis: number;
}

/** Ce que rend `GET /toile/pages/etat`. */
export interface EtatPage {
  ouverte: boolean;
  url?: string;
  site?: string;
}

/** Le nom du site à montrer : l'hôte sans « www. », 80 caractères au plus. */
export function siteDe(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").slice(0, 80);
  } catch {
    return "";
  }
}

export class PageOuverte {
  private readonly pages = new Map<string, PageRetenue>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Retient la page ouverte par cet appareil ; `nom` : une page d'administration (son nom, jamais son adresse). */
  retenir(appareil: string, url: string, nom?: string): void {
    this.pages.delete(appareil);
    if (this.pages.size >= APPAREILS_MAX) this.pages.delete(this.pages.keys().next().value as string);
    this.pages.set(appareil, { ...(nom ? {} : { url }), site: nom ?? siteDe(url), depuis: this.now() });
  }

  lire(appareil: string): EtatPage {
    const p = this.pages.get(appareil);
    if (!p || this.now() - p.depuis >= PAGE_DUREE_MS) {
      this.pages.delete(appareil);
      return { ouverte: false };
    }
    return { ouverte: true, ...(p.url ? { url: p.url } : {}), ...(p.site ? { site: p.site } : {}) };
  }

  /** Oublie la page de cet appareil ; vrai s'il y en avait une. */
  oublier(appareil: string): boolean {
    return this.pages.delete(appareil);
  }

  /** Les appareils qui ont une page ouverte. */
  appareils(): string[] {
    return [...this.pages.keys()].filter((a) => this.lire(a).ouverte);
  }
}
