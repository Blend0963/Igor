/**
 * Les journaux du cœur, pour la page « Journaux » du site, du mur et du téléphone (chantier du
 * 17 décembre 2026) : chaque ligne écrite sur la console est aussi gardée en mémoire, rangée par
 * catégorie (le mot entre crochets en tête, `[voiture]`, sinon le mot avant les deux-points, `Site:`,
 * sinon « autre »), les 100 dernières par catégorie, 60 catégories au plus.
 *
 * Les lignes d'Igor ne portent déjà ni clé, ni jeton, ni texte de conversation ; par prudence, un
 * jeton `Bearer …` et toute suite de 32 caractères ou plus qui ressemble à une clé sont masqués
 * avant d'être gardés. Rien n'est écrit sur disque : un redémarrage repart de zéro.
 */
import { format } from "node:util";

export const LIGNES_PAR_CATEGORIE = 100;
const CATEGORIES_MAX = 60;
const LIGNE_MAX = 1000;

export type Niveau = "info" | "warn" | "error";
export interface Ligne { a: number; niveau: Niveau; texte: string }

const CROCHETS = /^\[([A-Za-z][A-Za-z0-9-]{0,19})\]/;
const PREFIXE = /^([A-Z][A-Za-z-]{1,15}):\s/;

export function categorieDe(texte: string): string {
  const m = CROCHETS.exec(texte) ?? PREFIXE.exec(texte);
  return m ? m[1].toLowerCase() : "autre";
}

export function masquer(texte: string): string {
  return texte
    .replace(/(Bearer\s+)\S+/gi, "$1•••")
    .replace(/[A-Za-z0-9_\-+/=]{32,}/g, "•••");
}

type Console = Record<"log" | "info" | "warn" | "error", (...a: unknown[]) => void>;

export class TamponJournal {
  private par = new Map<string, Ligne[]>();

  constructor(private readonly now: () => number = Date.now) {}

  ajouter(niveau: Niveau, brut: string): void {
    const texte = masquer(String(brut).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")).slice(0, LIGNE_MAX);
    let cat = categorieDe(texte);
    if (!this.par.has(cat) && this.par.size >= CATEGORIES_MAX) cat = "autre";
    const l = this.par.get(cat) ?? [];
    l.push({ a: this.now(), niveau, texte });
    if (l.length > LIGNES_PAR_CATEGORIE) l.splice(0, l.length - LIGNES_PAR_CATEGORIE);
    this.par.set(cat, l);
  }

  /** Les catégories, par nom : nombre de lignes gardées, heure de la dernière, avertissements et erreurs. */
  categories(): Array<{ nom: string; n: number; derniere: number; alertes: number }> {
    return [...this.par.entries()]
      .map(([nom, l]) => ({ nom, n: l.length, derniere: l[l.length - 1]?.a ?? 0, alertes: l.filter((x) => x.niveau !== "info").length }))
      .sort((x, y) => x.nom.localeCompare(y.nom));
  }

  /** Les dernières lignes, toutes catégories, de la plus récente à la plus ancienne ; `alertes` : avertissements et erreurs seulement. */
  recentes(n: number, alertes = false): Ligne[] {
    return [...this.par.values()].flat().filter((l) => !alertes || l.niveau !== "info").sort((x, y) => y.a - x.a).slice(0, n).map((l) => ({ ...l }));
  }

  lignes(categorie: string): Ligne[] {
    return (this.par.get(categorie) ?? []).map((l) => ({ ...l }));
  }

  /** Garde aussi tout ce que la console écrit (elle écrit toujours comme avant). */
  capturer(c: Console = console as unknown as Console): void {
    for (const nom of ["log", "info", "warn", "error"] as const) {
      const avant = c[nom].bind(c);
      const niveau: Niveau = nom === "warn" ? "warn" : nom === "error" ? "error" : "info";
      c[nom] = (...a: unknown[]) => {
        avant(...a);
        try { this.ajouter(niveau, format(...a)); } catch { /* le journal ne fait jamais tomber Igor */ }
      };
    }
  }
}

/** Le tampon du cœur, capturé au démarrage (index.ts). */
export const journalDuCoeur = new TamponJournal();
