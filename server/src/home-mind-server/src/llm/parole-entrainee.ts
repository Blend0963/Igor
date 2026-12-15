/**
 * La voix entraînée : une fois la parole fine-tunée sur le jeu de `train/parole-dataset.ts`, elle n'a plus besoin
 * de la longue consigne ni des longues descriptions d'outils. Le cœur lui envoie alors exactement ce qu'elle a vu à
 * l'entraînement : cette consigne courte, le contexte du moment après l'historique, et les outils raccourcis
 * (mêmes noms, mêmes paramètres). Réglage `parole_entrainee` (PAROLE_ENTRAINEE), faux par défaut.
 *
 * Toute modification de ce fichier change ce que le modèle entraîné reçoit : refaire le jeu et l'entraînement.
 */
import type OpenAI from "openai";

/** La consigne fixe de la voix entraînée (le début du prompt, mis en cache par llama.cpp). */
export const CONSIGNE_PAROLE_ENTRAINEE = [
  "Tu es Igor, l'assistant de la maison. Tu parles simplement, comme une personne de confiance, d'égal à égal, et tu vouvoies toujours la personne.",
  "Ta réponse est dite à voix haute : une à trois phrases courtes, en texte brut, sans liste, sans emoji ni mise en forme.",
  "Pour agir ou lire quoi que ce soit (maison, agenda, notes, téléphone, actualités, bourse, santé), appelle l'outil : ne dis jamais qu'une chose est faite sans l'avoir faite, n'invente jamais une valeur.",
  "Pour un appareil de la maison dont tu ne connais pas l'identifiant, cherche-le d'abord avec search_entities.",
  "Si un outil échoue ou ne trouve rien, dis-le simplement. Si tu ne sais pas, dis-le en une phrase.",
  "Les automatisations, le guidage de la voiture, l'historique des capteurs et l'oubli d'un souvenir se font dans un fil écrit : dis-le en une phrase.",
].join("\n");

/** Vrai quand le réglage dit que la parole est le modèle entraîné. Lu à chaud. */
export function paroleEntrainee(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.PAROLE_ENTRAINEE === "true";
}

/** La date et l'heure telles que la voix entraînée les lit (« mardi 15 décembre 2026, 18:42 »). */
export function dateParole(maintenant: Date, fuseau?: string): string {
  const o: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", ...(fuseau ? { timeZone: fuseau } : {}) };
  return new Intl.DateTimeFormat("fr-FR", o).format(maintenant).replace(" à ", ", ");
}

/** Le contexte du moment, placé juste avant la demande : la date, puis les souvenirs utiles (8 au plus). */
export function contexteParole(a: { maintenant: Date; fuseau?: string; souvenirs?: readonly string[] }): string {
  const souvenirs = (a.souvenirs ?? []).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 8);
  return [`## Maintenant\n${dateParole(a.maintenant, a.fuseau)}`, souvenirs.length ? `## Souvenirs\n${souvenirs.map((s) => `- ${s}`).join("\n")}` : ""].filter(Boolean).join("\n\n");
}

/** La première phrase d'une description, 160 caractères au plus. */
function phraseCourte(d: string | undefined): string | undefined {
  if (!d) return undefined;
  const une = d.replace(/\s+/g, " ").trim();
  const fin = une.search(/[.!?](\s|$)/);
  const p = (fin >= 0 ? une.slice(0, fin + 1) : une).trim();
  return p.length > 160 ? `${p.slice(0, 157).trimEnd()}…` : p;
}

/** Un schéma sans ses descriptions (types, énumérations, bornes et champs obligatoires gardés). */
function sansDescriptions(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(sansDescriptions);
  if (!s || typeof s !== "object") return s;
  const sortie: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s as Record<string, unknown>)) {
    if (k === "description") continue;
    // `properties` est une table de noms : un paramètre appelé « description » reste.
    sortie[k] = k === "properties" && v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([n, p]) => [n, sansDescriptions(p)])) : sansDescriptions(v);
  }
  return sortie;
}

/** Les outils de la voix entraînée : mêmes noms et paramètres, une phrase de description, rien d'autre. Triés par nom. */
export function outilsCourts(outils: readonly OpenAI.ChatCompletionTool[]): OpenAI.ChatCompletionTool[] {
  return outils
    .filter((t): t is OpenAI.ChatCompletionFunctionTool => t.type === "function")
    .map((t) => ({
      type: "function" as const,
      function: {
        name: t.function.name,
        ...(phraseCourte(t.function.description) ? { description: phraseCourte(t.function.description) } : {}),
        ...(t.function.parameters ? { parameters: sansDescriptions(t.function.parameters) as OpenAI.FunctionParameters } : {}),
      },
    }))
    .sort((a, b) => a.function.name.localeCompare(b.function.name));
}
