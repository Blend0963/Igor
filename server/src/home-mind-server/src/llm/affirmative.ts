/**
 * Is the person's message a yes? For the confirmations that act on the
 * owner's phone (a call, an SMS, an answer to a notification: llm/phone-tools.ts),
 * any next message used to count as the yes. Now only a short message that
 * starts with an agreement does: never a no, a wait, a question, a « but »,
 * nor a long message that goes on to ask something else.
 */

/** Agreements a yes may start with (lowercase, straight apostrophes, no accents on « a »). */
const YES = [
  "oui", "ouais", "ouai", "yes", "ok", "okay", "d'accord", "dac", "vas-y", "vas y", "allez-y", "allez y", "go",
  "c'est bon", "c'est ca", "ca marche", "ca roule", "parfait", "exactement", "bien sur", "tout a fait", "absolument", "carrement",
  "fais-le", "fais le", "faites-le", "faites le", "affirmatif", "je veux bien", "confirmer", "c'est d'accord",
  "envoie", "envoies", "envoyez", "appelle", "appelez", "reponds", "repondez", "confirme", "confirmez", "je confirme", "valide", "je valide",
];

/** Words that turn any yes into a no, a wait or a change. */
const NOT_YES = /\b(non|nan|attends?|attendez|annule[rz]?|stop|arrete[sz]?|pas encore|surtout pas|mais|plutot|change[rz]?|modifie[rz]?|corrige[rz]?|sauf)\b/;

/** What may follow the agreement: a few words (« vas-y », « merci », « s'il te plaît »), not a new request. */
const MAX_REST = 40;

function normalized(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function isAffirmative(message: string | undefined): boolean {
  if (typeof message !== "string") return false;
  // « Igor, oui » ; et la réponse à une question posée sur le mur (pieces/question-attente.ts), qui cite la question.
  const t = normalized(message.replace(/\s*\(ma réponse à votre question « [\s\S]*»\)\s*$/, "")).replace(/^igor[\s,.!:-]+/, "");
  if (!t || t.includes("?") || NOT_YES.test(t)) return false;
  for (const yes of YES) {
    if (t === yes || (t.startsWith(yes) && /^[\s,.!;:-]/.test(t.slice(yes.length)))) {
      return t.slice(yes.length).replace(/^[\s,.!;:-]+/, "").length <= MAX_REST;
    }
  }
  return false;
}
