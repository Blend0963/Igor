/**
 * La répartition exacte d'un jeu de la voix : combien d'exemples sans outil, avec outil, muets (ordre bien fait),
 * par famille et par premier outil. Écrite à côté du jeu (repartition.txt) et donnée à l'utilisateur.
 */
import type { ExempleParole } from "./parole-outillage.js";

const pct = (k: number, n: number): string => `${((100 * k) / n).toFixed(1).replace(".", ",")} %`;

export interface Comptes { total: number; sansOutil: number; avecOutil: number; muets: number; parles: number; familles: Map<string, number>; premiers: Map<string, number> }
export function compter(jeu: readonly ExempleParole[]): Comptes {
  const familles = new Map<string, number>(), premiers = new Map<string, number>();
  let sansOutil = 0, muets = 0;
  for (const e of jeu) {
    familles.set(e.famille, (familles.get(e.famille) ?? 0) + 1);
    const demande = e.messages.map((m) => m.role).lastIndexOf("user");
    const premier = e.messages.slice(demande).find((m) => m.tool_calls)?.tool_calls?.[0]?.function.name;
    if (!premier) sansOutil++;
    premiers.set(premier ?? "(aucun : réponse directe)", (premiers.get(premier ?? "(aucun : réponse directe)") ?? 0) + 1);
    if (e.messages[e.messages.length - 1].content === "") muets++;
  }
  return { total: jeu.length, sansOutil, avecOutil: jeu.length - sansOutil, muets, parles: jeu.length - muets, familles, premiers };
}

export function repartition(jeu: readonly ExempleParole[]): string {
  const c = compter(jeu);
  const tri = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `  ${k.padEnd(34)} ${String(v).padStart(5)}  ${pct(v, c.total)}`).join("\n");
  return [
    `Exemples : ${c.total}`,
    `Sans outil (réponse directe)      : ${c.sansOutil}  ${pct(c.sansOutil, c.total)}`,
    `Avec au moins un outil            : ${c.avecOutil}  ${pct(c.avecOutil, c.total)}`,
    `  dont ordre bien fait, muet      : ${c.muets}  ${pct(c.muets, c.total)}`,
    `  dont avec une phrase            : ${c.avecOutil - c.muets}  ${pct(c.avecOutil - c.muets, c.total)}`,
    "",
    "Premier geste du tour :",
    tri(c.premiers),
    "",
    "Familles :",
    tri(c.familles),
    "",
  ].join("\n");
}
