/**
 * La question en attente d'un écran (conception de la toile, § 3.2) : quand Igor a posé une pièce `question`
 * (« Laquelle ? »), la phrase suivante de la même personne sur le même écran, pendant 1 minute, peut y
 * répondre sans être reprise du début : « la troisième », « oui », le nom d'un choix (un lieu, une pièce).
 * La reconnaissance se fait par des règles écrites (niveau 1, sans modèle) ; la réponse comprise part à Igor
 * comme le message de la personne, avec la question rappelée.
 */
export const DUREE_ATTENTE_MS = 60_000;
const ECRANS_MAX = 500;

export interface QuestionPosee {
  question: string;
  choix: string[];
  multiple?: boolean;
}

const plie = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

const ORDINAUX: Array<[RegExp, number]> = [
  [/\b(premiere?|1(?:ere?|er)?|un|une)\b/, 0],
  [/\b(deuxieme|seconde?|2(?:e|eme)?|deux)\b/, 1],
  [/\b(troisieme|3(?:e|eme)?|trois)\b/, 2],
  [/\b(quatrieme|4(?:e|eme)?|quatre)\b/, 3],
  [/\b(cinquieme|5(?:e|eme)?|cinq)\b/, 4],
  [/\b(sixieme|6(?:e|eme)?|six)\b/, 5],
];
const OUI = /^(oui|ouais|d'accord|ok|okay|vas y|allez y|c'est ca|exactement|bien sur|volontiers)$/;
const NON = /^(non|pas du tout|surtout pas|non merci|annule|laisse tomber)$/;
const DERNIER = /\b(derniere?)\b/;

/** Le choix que la phrase désigne, ou undefined (ce n'est pas une réponse : un tour ordinaire). */
export function choixDesigne(phrase: string, q: QuestionPosee): string | undefined {
  const n = plie(phrase);
  if (!n || n.length > 80) return undefined;
  // Un choix nommé : la phrase est le choix, ou « le salon » pour « Salon ».
  const nommes = q.choix.filter((c) => {
    const pc = plie(c);
    return pc && (n === pc || n.replace(/^(le|la|les|l'|du|de la|au|a la|chez)\s*/, "") === pc || (pc.length >= 4 && n.includes(pc)));
  });
  if (nommes.length === 1) return nommes[0];
  if (DERNIER.test(n) && /^(la|le|l'|celle|celui)?\s*(derniere?)/.test(n)) return q.choix[q.choix.length - 1];
  const court = n.replace(/^(la|le|l'|celle|celui|c'est|plutot|prends|prenez|choisis|choisissez)\s+/, "").replace(/\s+(la|le)$/, "");
  if (court.split(" ").length <= 3) {
    for (const [re, i] of ORDINAUX) if (re.test(court) && i < q.choix.length) return q.choix[i];
  }
  const oui = q.choix.find((c) => /^oui\b/i.test(plie(c)));
  const non = q.choix.find((c) => /^non\b/i.test(plie(c)));
  if (OUI.test(n)) return oui;
  if (NON.test(n)) return non;
  return undefined;
}

/** Les questions en attente, une par écran (appareil ou personne), 1 minute. */
export class QuestionsEnAttente {
  private readonly attente = new Map<string, QuestionPosee & { expire: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  poser(ecran: string, q: QuestionPosee): void {
    if (this.attente.size >= ECRANS_MAX) this.attente.delete(this.attente.keys().next().value as string);
    this.attente.set(ecran, { ...q, choix: q.choix.slice(0, 6), expire: this.now() + DUREE_ATTENTE_MS });
  }

  oublier(ecran: string): void {
    this.attente.delete(ecran);
  }

  /**
   * La phrase à envoyer à Igor si elle répond à la question en attente (consommée, sauf `garder` : l'appelant
   * l'oublie lui-même une fois le tour accepté, `oublier`), sinon undefined.
   */
  repondre(ecran: string, phrase: string, o: { garder?: boolean } = {}): string | undefined {
    const q = this.attente.get(ecran);
    if (!q) return undefined;
    if (q.expire <= this.now()) {
      this.attente.delete(ecran);
      return undefined;
    }
    const choix = choixDesigne(phrase, q);
    if (!choix) return undefined;
    if (!o.garder) this.attente.delete(ecran);
    return `${choix} (ma réponse à votre question « ${q.question.slice(0, 200)} »)`;
  }
}
