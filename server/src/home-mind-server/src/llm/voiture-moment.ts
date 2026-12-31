/**
 * « Igor, la voiture vibre en accélérant » (croquis 245, planche E) : l'outil `car_note_symptom` range ce que la
 * personne signale à l'heure où elle le dit ; les mesures de cet instant sont dans le relevé du trajet. Offert à
 * l'autoradio et au téléphone de la personne seulement (TurnPolicy.voiture). Rien n'est journalisé.
 */
export interface MomentsDeps {
  /** Range le texte, et le montre à l'autoradio de la personne. */
  noter(owner: string, texte: string): void;
}
let deps: MomentsDeps | undefined;
export function brancherMoments(d: MomentsDeps | undefined): void { deps = d; }

const MAX = 160;

/** Son texte ne va ni au journal, ni dans les faits appris. */
export const estMoment = (outil: string): boolean => outil === "car_note_symptom";

export function executerMoment(owner: string | undefined, input: Record<string, unknown>): { noted: true } | { error: string } {
  if (!deps || !owner) return { error: "This can only be noted from the car or the person's own phone: nothing was noted." };
  const texte = typeof input.text === "string" ? Array.from(input.text.replace(/[\u0000-\u001F\u007F-\u009F]+/g, " ").trim()).slice(0, MAX).join("").trim() : "";
  if (!texte) return { error: "Pass text: what the driver noticed, in a few words." };
  try { deps.noter(owner, texte); } catch { return { error: "It could not be saved: nothing was noted." }; }
  return { noted: true };
}
