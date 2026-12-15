/**
 * Le moteur qui a répondu (croquis 136, planche 6) : pour que le mur dise « parole locale » ou « Mistral (la parole
 * locale n'a pas su) » d'après ce que le tour a VRAIMENT utilisé, jamais d'après ce qu'on espérait.
 *
 * Ce que le tour sait (llm/interface.ts ChatResponse) : `modele` (« local » : la maison a répondu, parole locale ou
 * modèle local ; « en_ligne » : le modèle en ligne), `repli` (la parole locale n'a pas répondu à temps), `aiguille`
 * (la demande avait besoin d'un outil que la parole n'a pas) et le nom du modèle en ligne (`usage.model`). Rien de
 * plus n'est inventé : sans ces champs, `qui: "autre"` et un libellé neutre.
 */
export type QuiRepond = "parole" | "mistral" | "autre";
export interface Moteur {
  qui: QuiRepond;
  /** Le texte affiché par le mur, tel quel. */
  libelle: string;
}

/** Ce que le tour a dit de lui-même. */
export interface MoteurDuTour {
  modele?: "local" | "en_ligne";
  repli?: boolean;
  aiguille?: boolean;
  /** Le nom du modèle en ligne qui a répondu (`usage.model`). */
  nomModele?: string;
}

/** Les modèles de Mistral AI (leurs noms commencent par ces mots). */
const MISTRAL = /^(?:[a-z]+\/)?(?:mistral|ministral|magistral|codestral|pixtral|devstral|open-mistral|open-mixtral|mixtral)/i;

/** Les réponses sans modèle : les règles écrites du niveau 1 (minuteur, calcul, carte…). */
export const MOTEUR_REGLES: Moteur = { qui: "autre", libelle: "règle écrite d'Igor (sans modèle)" };
/** Rien n'a été dit sur le moteur. */
export const MOTEUR_INCONNU: Moteur = { qui: "autre", libelle: "Igor" };

export function moteurDuTour(t: MoteurDuTour | undefined): Moteur {
  if (!t || (t.modele !== "local" && t.modele !== "en_ligne")) return MOTEUR_INCONNU;
  if (t.modele === "local") return { qui: "parole", libelle: "parole locale" };
  const nom = (t.nomModele ?? "").trim();
  const mistral = MISTRAL.test(nom);
  // Le fournisseur n'est dit que s'il est connu : « modèle en ligne » sinon.
  const base = mistral ? "Mistral" : "modèle en ligne";
  const raison = t.repli ? " (la parole locale n'a pas su)" : t.aiguille ? " (la parole locale n'a pas l'outil demandé)" : "";
  return { qui: mistral ? "mistral" : "autre", libelle: `${base}${raison}` };
}
