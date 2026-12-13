/**
 * Les annonces dites par la voix de la maison (rappels.ts) passent par ici (B2) : le mode Bureau peut les retenir
 * jusqu'à la pause (site/bureau.ts, « ne pas déranger »), et la musique baisse pendant qu'elles sont dites
 * (musique/baisse.ts). Rien de réglé : l'annonce est dite comme avant.
 */
export interface AnnoncesMaison {
  /** Vrai si l'annonce est retenue ; `dire` sera appelée plus tard. */
  retenir?: (sorte: string, dire: () => unknown) => boolean;
  /** Avant de dire : baisser la musique le temps du texte. */
  avant?: (texte: string) => Promise<void>;
}

let annonces: AnnoncesMaison = {};

export function setAnnoncesMaison(a: AnnoncesMaison): void {
  annonces = a;
}

export async function direAnnonce(sorte: string, texte: string, dire: () => Promise<unknown>): Promise<"dite" | "retenue"> {
  const lancer = async (): Promise<void> => {
    try { await annonces.avant?.(texte); } catch { /* la musique ne gêne jamais l'annonce */ }
    await dire();
  };
  if (annonces.retenir?.(sorte, () => lancer().catch(() => {}))) return "retenue";
  await lancer();
  return "dite";
}
