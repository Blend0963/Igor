/**
 * « Tais-toi », « chut », « stop » (0.96.0) : la phrase ENTIÈRE demande à Igor de se taire. Le cœur ne répond rien,
 * sans appeler de modèle (aucun « Bien sûr. »). Une phrase qui demande autre chose en plus (« stop le volet »,
 * « tais-toi et allume la cuisine », « arrête la musique ») n'est pas concernée : elle va au modèle comme avant.
 */
const POLITESSES = /\b(igor|dis|ecoute|ecoutez|hey|he|eh|ok|okay|bon|allez|s il te plait|s il vous plait|stp|svp|maintenant|merci|un peu|deja|c est bon)\b/g;

const SILENCES = new Set([
  "tais toi", "taisez vous", "chut", "stop", "silence", "ca suffit", "tu peux te taire", "vous pouvez vous taire",
  "arrete de parler", "arretez de parler", "ferme la", "la ferme", "laisse tomber", "laissez tomber", "tais toi stop", "stop stop", "chut chut",
]);

function plier(texte: string): string {
  return texte
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’\-]/g, " ")
    .replace(/[^a-z ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function demandeDeSilence(texte: string): boolean {
  const plie = plier(texte);
  if (!plie) return false;
  const reste = plie.replace(POLITESSES, " ").replace(/\s+/g, " ").trim();
  return SILENCES.has(reste);
}
