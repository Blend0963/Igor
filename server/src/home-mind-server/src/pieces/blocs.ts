/**
 * Les blocs ```chart et ```sondage du texte d'Igor (croquis 77) restent acceptés dans le texte, pour les anciens
 * clients ; le serveur les recopie aussi en pièces (`graphique-valeurs` et `question`). Ici : la lecture des blocs
 * et la phrase dite (le texte sans code ni mise en forme, 300 caractères au plus).
 */
import { BORNES, lireRef, propre } from "./schema.js";

const FENCE = /```([^\n`]*)\n?([\s\S]*?)(?:```|$)/g;

export interface BlocLu {
  type: "graphique-valeurs" | "question";
  ref: Record<string, unknown>;
}

/** Les blocs chart et sondage valides du texte, dans l'ordre (6 au plus). */
export function blocsDuTexte(texte: string): BlocLu[] {
  const out: BlocLu[] = [];
  FENCE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = FENCE.exec(texte)) !== null && out.length < BORNES.piecesAilleurs) {
    if (m[0] === "") { FENCE.lastIndex++; continue; }
    const lang = m[1].trim().toLowerCase();
    if (lang !== "chart" && lang !== "sondage") continue;
    let brut: unknown;
    try { brut = JSON.parse(m[2]); } catch { continue; }
    if (!brut || typeof brut !== "object") continue;
    if (lang === "chart") {
      const o = brut as Record<string, unknown>;
      const ref = lireRef("graphique-valeurs", { type: o.type, title: o.title, unit: o.unit, labels: o.labels, series: o.series });
      if (ref) out.push({ type: "graphique-valeurs", ref });
    } else {
      const o = brut as { question?: unknown; choix?: unknown; multiple?: unknown };
      const choix = Array.isArray(o.choix) ? o.choix.filter((c): c is string => typeof c === "string").map((c) => ({ texte: propre(c, 60) })).filter((c) => c.texte) : [];
      // Un sondage de plus de 6 choix reste en texte : une pièce question n'en porte que 6.
      if (choix.length > BORNES.choixMax) continue;
      const ref = lireRef("question", { question: o.question, choix, ...(o.multiple === true ? { multiple: true } : {}) });
      if (ref) out.push({ type: "question", ref });
    }
  }
  return out;
}

/** La phrase d'une réponse : sans blocs de code, liens, tableaux ni marques Markdown, 300 caractères au plus. */
export function phraseDuTexte(texte: string): string {
  const t = texte
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .split("\n")
    .filter((l) => !/^\s*\|/.test(l))
    .join(" ")
    .replace(/[*_#>`~]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length <= BORNES.phrase) return propre(t, BORNES.phrase);
  const coupe = t.slice(0, BORNES.phrase);
  const fin = Math.max(coupe.lastIndexOf(". "), coupe.lastIndexOf(" ! "), coupe.lastIndexOf(" ? "));
  return propre(fin > 80 ? coupe.slice(0, fin + 1) : `${coupe.slice(0, BORNES.phrase - 1)}…`, BORNES.phrase);
}
