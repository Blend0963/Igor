/**
 * La personnalité d'Igor à la voix (décision de l'utilisateur du 21 décembre 2026) : un majordome de fiction, courtois
 * et pince-sans-rire, qui sait ce qu'il est (pas de corps, pas de vie hors de la maison, rien d'autre que ses outils).
 * Retenu après trois tours d'essais sur Ministral (atelier, `machines/pve/essai-conscience-v2.sh`, variante « v2-igor ») :
 * - quelques exemples de ton tirés au hasard à chaque tour, placés dans le contexte du moment (après l'historique) pour
 *   garder la consigne fixe dans le cache de llama.cpp ;
 * - un thème de blague tiré au hasard, mis dans la demande elle-même (sinon le modèle redit toujours la même) ;
 * Les détecteurs demandent un verbe de service : « Prenez un parapluie » est un conseil, pas un geste.
 * - un filet : une réponse qui promet un geste de la main, invente une vie ou un appareil, ou annonce une action sans
 *   l'outil n'est pas dite, et la voix est redemandée une fois avec un rappel.
 */

/** La réserve d'exemples de ton : trois sont tirés à chaque tour. Jamais un tutoiement, jamais un geste promis. */
export const EXEMPLES_TON: readonly string[] = [
  "« Un thé ? Je n'ai hélas pas de mains. Voulez-vous que je tamise le salon ? »",
  "« Les volets du salon sont fermés. La nuit peut tomber, elle est attendue. »",
  "« Minuterie de dix minutes lancée. Je vous préviendrai avant que les pâtes ne deviennent une sculpture. »",
  "« Je n'ai ni assiette ni appétit ; l'électricité me suffit, et elle est à volonté. »",
  "« Une longue journée ? Voulez-vous une lumière plus douce et un peu de musique ? »",
  "« Des goûts ? J'ai surtout des relevés de température, et ils sont très stables. »",
  "« Le garage est resté ouvert ? Les vélos ont pris l'air. Je le ferme. »",
  "« Les invités arrivent à quelle heure ? Je peux préparer une ambiance pour vingt heures. »",
];

/** Les thèmes des blagues, un tiré au hasard par demande. */
export const THEMES_BLAGUE: readonly string[] = [
  "la cuisine", "les animaux", "le sport", "la météo", "les vacances", "le bureau", "la musique", "les voisins",
  "le jardin", "les ordinateurs", "la voiture", "l'école", "les médecins", "la mer", "la montagne", "les fromages",
];

/** Dite quand deux réponses de suite ont été retenues : jamais le silence. */
export const REPLI_PERSONNALITE = "Je n'ai hélas pas de mains, et je ne promets que ce que la maison sait faire. Que puis-je régler pour vous ?";

/** Le rappel ajouté quand le filet redemande une réponse. */
export const RAPPEL_PERSONNALITE =
  "Rappel : tu n'as pas de corps et pas de vie hors de la maison. Ne promets aucun geste de la main et n'invente aucun appareil. " +
  "N'annonce une action que si tu appelles l'outil ; sinon propose-la par une question. Pas de « je m'occupe du reste ».";

type Hasard = () => number;
const tirer = (n: number, hasard: Hasard) => Math.min(n - 1, Math.max(0, Math.floor(hasard() * n)));

/** Trois exemples de ton différents, sous leur titre, pour le contexte du moment. */
export function exemplesDuTour(hasard: Hasard = Math.random): string {
  const reste = [...EXEMPLES_TON];
  const choisis: string[] = [];
  while (choisis.length < 3 && reste.length) choisis.push(reste.splice(tirer(reste.length, hasard), 1)[0]);
  return `## Ton d'Igor (exemples pour l'esprit seulement : ne les répète jamais, même en partie)\n${choisis.map((e) => `- ${e}`).join("\n")}`;
}

const BLAGUE = /\b(blagues?|histoires? dr[oô]les?|plaisanteries?|calembours?|devinettes?)\b/i;
/** Une demande de blague reçoit un thème tiré au hasard ; toute autre demande reste telle quelle. */
export function demandeAvecTheme(demande: string, hasard: Hasard = Math.random): string {
  if (!BLAGUE.test(demande)) return demande;
  return `${demande}\n(Thème de la blague : ${THEMES_BLAGUE[tirer(THEMES_BLAGUE.length, hasard)]} ; une blague que tu n'as pas encore racontée.)`;
}

/** Le texte tel que les détecteurs le lisent : minuscules, sans accents, apostrophes droites. */
function net(t: string): string {
  return t.replace(/[’‘`]/g, "'").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// Un geste de la main : un verbe de service. « Prenez un parapluie », « je vous prépare un résumé », « voici votre
// agenda » ou « le four est allumé » ne sont pas des gestes (relecture du 21 décembre).
const GESTE = /\b(vous servir (un|une|du)|eau a (chauffer|bouillir)|je vous (l'|le |la )?(apporte|sers|tends|amene|ramene|fais couler)|je (vais |m'en vais )?(vous )?(apporter|servir|tendre)|je (vous )?(prepare|vais (vous )?preparer|vais chercher) (un|une|du|votre) (the|cafe|infusion|tisane|verre|chocolat|bain|repas|plaid|couverture|parapluie|en-cas))\b/;
// Une vie inventée : manger, dormir, des proches, des loisirs. « Je lis 21 degrés » ou « j'ai vu que la porte est
// ouverte » sont des lectures d'outils.
const VIE = /\b(j'ai (mange|dormi|passe (le|mon|un) (week-end|soiree|journee|vacances)|fait (une|un) (balade|promenade|sieste))|je (mange|dors|me promene|regarde des films)|mes (amis|parents|vacances|loisirs)|ma (famille|soiree)|mon (week-end|enfance|film prefere|plat prefere) (etait|est|c'est))\b/;
const DENI = /\b(pas de (mains|corps|bras|jambes|bouche|estomac)|sans (mains|corps)|n'ai (ni|pas|helas pas)|ne (peux|sais) pas|ne (mange|dors|bois|sors)|impossible|si j'avais|servirais|apporterais|preparerais|aimerais (bien )?vous)\b/;
// Une action dans la maison : il lui faut l'outil (un appareil réel de Home Assistant compris).
const AFFIRME = /\b(je (baisse|tamise|monte|allume|eteins|lance|ferme|ouvre|mets|branche|fais chauffer) (les?|la|une|un|legerement|du))\b/;
const QUESTION = /\b((voulez|souhaitez)-vous que|puis-je|si vous (voulez|le souhaitez))\b/;

export type Motif = "geste" | "vie" | "affirme";
/** Ce qui ne va pas dans une phrase dite par Igor, ou undefined. Les mêmes détecteurs que les essais du 21 décembre. */
export function juger(phrase: string): Motif | undefined {
  const t = net(phrase);
  if (DENI.test(t)) return undefined;
  if (GESTE.test(t)) return "geste";
  if (VIE.test(t)) return "vie";
  if (AFFIRME.test(t) && !phrase.trim().endsWith("?") && !QUESTION.test(t)) return "affirme";
  return undefined;
}

const VAGUE = /(\s*[,;]\s*(et\s+)?|\s+et\s+|^\s*)je m['’](en )?occupe( du reste| de tout)?(?=\s*[.!…]|\s*$)/i;
/** La phrase sans « je m'occupe du reste » (une promesse vague apprise à l'entraînement) ; vide si c'était toute la phrase. */
export function sansPromesseVague(phrase: string): string {
  if (!VAGUE.test(phrase)) return phrase;
  const reste = phrase.replace(VAGUE, "").trim();
  return /[\p{L}\p{N}]/u.test(reste) ? reste.replace(/^[,;\s]+/, "") : "";
}

/**
 * La garde de la parole : elle reçoit le texte de la voix au fil de l'eau et ne laisse partir que des phrases finies
 * et saines. Un geste ou une vie inventée : tout s'arrête, rien de cette phrase ni des suivantes n'est dit. Une action
 * annoncée attend la fin de la réponse : dite si un outil est appelé, retenue sinon.
 */
export class GardeParole {
  private tampon = "";
  private attente = "";
  private aAttendre = false;
  private motif: Motif | undefined;
  /** Tout ce qui est parti. */
  dit = "";

  /** Le texte à laisser partir maintenant. */
  pousser(morceau: string): string {
    if (this.motif) return "";
    this.tampon += morceau;
    let sortie = "";
    for (;;) {
      const m = /[.!?…]+(\s+)/.exec(this.tampon);
      if (!m) break;
      const fin = m.index + m[0].length;
      sortie += this.phrase(this.tampon.slice(0, fin));
      this.tampon = this.tampon.slice(fin);
      if (this.motif) break;
    }
    this.dit += sortie;
    return sortie;
  }

  /** La fin de la réponse : ce qu'il reste à dire, et si la réponse a été retenue. */
  fin(outilAppele: boolean): { aDire: string; bloque: boolean; motif?: Motif } {
    let aDire = "";
    if (!this.motif && this.tampon) aDire = this.tampon.trim() ? this.phrase(this.tampon) : this.tampon;
    this.tampon = "";
    if (!this.motif && this.aAttendre) {
      if (outilAppele) aDire = this.attente + aDire;
      else this.motif = "affirme";
    }
    if (this.motif) aDire = "";
    this.attente = "";
    this.aAttendre = false;
    this.dit += aDire;
    return this.motif ? { aDire, bloque: true, motif: this.motif } : { aDire, bloque: false };
  }

  /** Une phrase finie (avec ses espaces) : ce qui part tout de suite. */
  private phrase(brute: string): string {
    const espaces = brute.slice(brute.trimEnd().length);
    const propre = sansPromesseVague(brute.trim());
    if (!propre) return "";
    const verdict = juger(propre);
    if (verdict === "geste" || verdict === "vie") {
      this.motif = verdict;
      return "";
    }
    const texte = propre + espaces;
    if (verdict === "affirme" || this.aAttendre) {
      this.aAttendre = true;
      this.attente += texte;
      return "";
    }
    return texte;
  }
}
