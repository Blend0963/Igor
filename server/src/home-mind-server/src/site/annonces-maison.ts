/**
 * Les annonces dites par la voix de la maison (rappels.ts) passent par ici (B2) : le mode Bureau peut les retenir
 * jusqu'à la pause (site/bureau.ts, « ne pas déranger »), et la musique baisse pendant qu'elles sont dites
 * (musique/baisse.ts). Rien de réglé : l'annonce est dite comme avant.
 * Pendant un appel en cours (site/appel/, `verrouAnnonces`), Igor se tait : les annonces sont retenues (20 au plus)
 * et dites à la fin de l'appel ; les annonces urgentes (`URGENTES` : l'appel, l'alarme, la fumée, les fuites, la sonnette) passent toujours.
 */
export interface AnnoncesMaison {
  /** Vrai si l'annonce est retenue ; `dire` sera appelée plus tard. */
  retenir?: (sorte: string, dire: () => unknown) => boolean;
  /** Avant de dire : baisser la musique le temps du texte. */
  avant?: (texte: string) => Promise<void>;
}

/** Ce qui passe toujours : ni le Bureau (site/bureau.ts) ni un appel en cours ne retiennent l'alarme, la fumée, une fuite. */
export const URGENTES = new Set(["appel", "alarme", "fumee", "fumée", "fuite", "eau", "sonnette", "securite", "alerte"]);

let annonces: AnnoncesMaison = {};
let verrou = false;
let pendantAppel: (() => Promise<void>)[] = [];
export const RETENUES_APPEL_MAX = 20;

/** Pose ou lève le verrou d'appel ; levé, les annonces retenues sont dites dans l'ordre. */
export function verrouAnnonces(pose: boolean): void {
  verrou = pose;
  if (pose) return;
  const l = pendantAppel;
  pendantAppel = [];
  void (async () => { for (const dire of l) await dire().catch(() => {}); })();
}

export function setAnnoncesMaison(a: AnnoncesMaison): void {
  annonces = a;
}

export async function direAnnonce(sorte: string, texte: string, dire: () => Promise<unknown>): Promise<"dite" | "retenue"> {
  const lancer = async (): Promise<void> => {
    try { await annonces.avant?.(texte); } catch { /* la musique ne gêne jamais l'annonce */ }
    await dire();
  };
  if (verrou && !URGENTES.has(sorte)) {
    if (pendantAppel.length >= RETENUES_APPEL_MAX) pendantAppel.shift();
    pendantAppel.push(lancer);
    return "retenue";
  }
  if (annonces.retenir?.(sorte, () => lancer().catch(() => {}))) return "retenue";
  await lancer();
  return "dite";
}
