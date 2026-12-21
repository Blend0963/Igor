/**
 * « Igor, désactive-toi », « mets-toi en sourdine » (croquis 167, S4) : la sourdine à la voix, sans modèle. L'oreille
 * ferme son micro à l'ordre `sourdine` du cœur ; aucun réveil à la voix (le bouton du mur ou le téléphone rouvrent).
 */
const sansAccents = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const PHRASE_SOURDINE = "Je me mets en sourdine. Le bouton du micro, au mur ou sur le téléphone, me rouvre.";

export function demandeDeSourdine(texte: string): boolean {
  const t = sansAccents(texte).replace(/[^a-z]+/g, " ").replace(/\s+/g, " ").trim().replace(/^igor /, "");
  return /^(desactive toi|desactivez vous|mets toi en sourdine|mettez vous en sourdine|passe en sourdine|coupe ton micro|ferme ton micro)( s il te plait| s il vous plait| igor)?$/.test(t);
}

/** Le prénom montré (mur, insigne B2) depuis le nom d'utilisateur du propriétaire : « corentin.x » → « Corentin ». */
export function prenomAffiche(utilisateur: string | undefined): string | undefined {
  const t = (utilisateur ?? "").trim().split(/[._@\s]/)[0] ?? "";
  if (!t) return undefined;
  return t.split("-").map((m) => (m ? m[0].toLocaleUpperCase("fr") + m.slice(1) : m)).join("-");
}
