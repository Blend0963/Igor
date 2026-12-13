/**
 * Le plan en cours de chaque mur : les pièces que le tour d'Igor compose, annoncées une à une (`surPiece`),
 * relues par la page (`GET /toile/etat`, `en_cours`) pendant qu'Igor répond. Une table par appareil ; chaque
 * demande porte son id : si une seconde demande commence, la première n'ajoute plus rien. Vidé à la
 * publication du plan ou au bout de 3 min.
 */
import type { PieceIgor } from "../../pieces/schema.js";

export const EN_COURS_MS = 180_000;

interface Suivi {
  demande: string;
  pieces: PieceIgor[];
  debut: number;
}

export class EnCoursMur {
  private readonly table = new Map<string, Suivi>();

  constructor(private readonly now: () => number = Date.now) {}

  commencer(appareil: string, demande: string): void {
    this.table.set(appareil, { demande, pieces: [], debut: this.now() });
  }

  /** Ignoré si `demande` n'est plus la demande courante de l'appareil (ou si elle est finie ou périmée). */
  ajouter(appareil: string, demande: string, p: PieceIgor): void {
    const s = this.vivant(appareil);
    if (!s || s.demande !== demande) return;
    const i = s.pieces.findIndex((x) => x.id === p.id);
    if (i >= 0) s.pieces[i] = p;
    else s.pieces.push(p);
  }

  finir(appareil: string): void {
    this.table.delete(appareil);
  }

  /** Ne vide que si `demande` est encore la demande courante (un tour qui échoue ne vide pas le suivant). */
  finirSi(appareil: string, demande: string): void {
    if (this.table.get(appareil)?.demande === demande) this.table.delete(appareil);
  }

  lire(appareil: string): { demande: string; pieces: PieceIgor[] } | undefined {
    const s = this.vivant(appareil);
    return s ? { demande: s.demande, pieces: [...s.pieces] } : undefined;
  }

  private vivant(appareil: string): Suivi | undefined {
    const s = this.table.get(appareil);
    if (s && this.now() - s.debut > EN_COURS_MS) {
      this.table.delete(appareil);
      return undefined;
    }
    return s;
  }
}
