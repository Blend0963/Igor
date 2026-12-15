/**
 * La réponse dite phrase par phrase (lot 2) : le texte arrive en morceaux ; dès qu'une phrase est complète,
 * elle part seule (événement `phrase` du flux /api/chat/stream) pour que la synthèse commence pendant que
 * la suite s'écrit. Le texte reste aussi envoyé morceau par morceau (`chunk`), comme avant.
 *
 * Une phrase finit sur . ! ? … (suivis d'un guillemet ou d'une parenthèse éventuels) puis un blanc, ou sur un
 * retour à la ligne. Pas après une initiale ni une abréviation courante (« M. Martin », « J. Dupont »).
 */

const ABREVIATIONS = new Set(["m", "mm", "mme", "mlle", "dr", "st", "ste", "etc", "av", "bd", "n", "no", "p", "cf", "vs"]);

/** La fin de la première phrase complète de `texte` (index après son dernier caractère), ou -1. */
export function finDePhrase(texte: string): number {
  const re = /[.!?…]+(?:[ \u00a0\u202f]?[»”")\]])*(?=\s)|\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texte))) {
    const fin = m.index + m[0].length;
    if (m[0] === "\n") {
      if (texte.slice(0, m.index).trim()) return fin;
      continue;
    }
    if (m[0].startsWith(".")) {
      const mot = /([\p{L}]+)$/u.exec(texte.slice(0, m.index))?.[1] ?? "";
      if (mot.length === 1 || ABREVIATIONS.has(mot.toLowerCase())) continue;
    }
    return fin;
  }
  return -1;
}

export class DecoupePhrases {
  private reste = "";
  constructor(private readonly emettre: (phrase: string) => void) {}

  /** Un morceau de la réponse : chaque phrase devenue complète part aussitôt. */
  pousser(morceau: string): void {
    this.reste += morceau;
    for (let fin = finDePhrase(this.reste); fin >= 0; fin = finDePhrase(this.reste)) {
      const phrase = this.reste.slice(0, fin).trim();
      this.reste = this.reste.slice(fin);
      if (phrase) this.emettre(phrase);
    }
  }

  /** La fin de la réponse (ou d'un message du tour) : ce qui reste part comme dernière phrase. */
  finir(): void {
    const phrase = this.reste.trim();
    this.reste = "";
    if (phrase) this.emettre(phrase);
  }
}
