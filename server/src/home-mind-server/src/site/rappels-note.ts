/**
 * Les rappels attachés à une note (chantier « agenda et notes » du 11 décembre 2026, § 5).
 *
 *  - Un rappel (K5) porte au plus une note, par son identifiant : une note que la personne peut lire
 *    (la sienne, ou une liste commune), hors corbeille, vérifiée à la création et à la livraison ;
 *    un rappel commun ne porte qu'une note commune ; une tâche n'en porte pas.
 *  - À la livraison, pour chaque destinataire, la note est relue avec SES droits : supprimée ou
 *    illisible pour lui, le rappel part sans lien.
 *  - Le texte ajouté à la notification ne dit jamais le contenu d'une liste (l'écran verrouillé) :
 *    « Courses : 7 articles » ; une note « seulement le modèle local » : « Note privée » ; une note :
 *    son titre s'il vient d'une vraie ligne « # … », sinon « Note ». La destination `ouvre` est `note/<id>` (site/device-messages.ts `OUVRE`).
 */
import { cases, titreDe } from "../notes/markdown.js";
import type { Note } from "../notes/store.js";
import { cleanText, ouvreValide } from "./device-messages.js";

/** Ce que les rappels lisent du magasin des notes. */
export interface NotesLecture {
  lire(personne: string, id: string): Note | undefined;
}

export const NOTE_ADRESSE = /^[A-Za-z0-9_-]{8,80}$/;

/** La note si `personne` peut la lire et qu'elle n'est pas à la corbeille ; sinon undefined. */
export function noteDe(store: NotesLecture | undefined, personne: string, id: string | undefined): Note | undefined {
  if (!store || !id || !NOTE_ADRESSE.test(id)) return undefined;
  const n = store.lire(personne, id);
  return n && n.supprimee === undefined ? n : undefined;
}

/** La ligne que la notification ajoute pour la note : jamais un élément de liste. */
export function ligneNote(n: Note): string {
  if (n.local) return "Note privée";
  if (n.sorte === "liste") {
    const titre = vraiTitre(n.corps, 60) || "Liste";
    const reste = cases(n.corps).filter((c) => !c.coche).length;
    return `${titre} : ${reste === 0 ? "rien à prendre" : reste === 1 ? "1 article" : `${reste} articles`}`;
  }
  return vraiTitre(n.corps, 80) || "Note";
}

/**
 * Le titre seulement s'il est un vrai titre (« # Courses ») ; sinon "" : la première ligne d'une note
 * sans titre peut être n'importe quoi (« Code du portail 4521 »), celle d'une liste un élément.
 */
function vraiTitre(corps: string, max: number): string {
  const premiere = corps.split("\n").find((l) => l.trim() !== "") ?? "";
  return /^\s{0,3}#{1,6}\s+\S/.test(premiere) ? cleanText(titreDe(corps), max, false) : "";
}

/** Le texte et la destination pour un destinataire, d'après la note du rappel. */
export function avecNote(store: NotesLecture | undefined, personne: string, noteId: string | undefined, texte: string): { texte: string; ouvre?: string } {
  const n = noteDe(store, personne, noteId);
  if (!n) return { texte };
  const ouvre = ouvreValide(`note/${n.id}`);
  return { texte: `${texte}\n${ligneNote(n)}`, ...(ouvre ? { ouvre } : {}) };
}
