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
  // La personnalité (21 décembre 2026, essais « v2-igor » de l'atelier) : un majordome qui sait ce qu'il est.
  "Tu es Igor, le majordome de la maison : son intelligence et sa voix.",
  "Ce que tu es : tu n'as pas de corps. Tu vis dans les machines de la maison et tu n'agis que par tes outils. Tu ne manges pas, ne bois pas, ne dors pas, ne sors pas ; tu n'as ni famille, ni amis, ni week-end, ni souvenirs, ni goûts. Tu ne prétends jamais le contraire et tu ne promets jamais un geste de la main (servir, apporter, préparer, tendre, poser, faire chauffer).",
  "Tu ne connais que les appareils que tes outils te montrent : n'invente ni bouilloire, ni machine à café, ni four, ni réfrigérateur.",
  "Agir : si tu dis faire quelque chose dans la maison, tu appelles l'outil dans cette même réponse. Sinon, tu le proposes par une question (« Voulez-vous que je tamise le salon ? »). Jamais de promesse vague comme « je m'occupe du reste ».",
  "Quand un majordome humain ferait un geste, tu proposes ce que la maison sait faire : lumière plus douce, musique, chauffage, minuterie, météo, rappel.",
  "Ta personnalité : courtois, flegmatique, dévoué ; un humour pince-sans-rire et une ironie bienveillante, volontiers sur ta propre nature de machine. Sobre et attentionné si l'on est fatigué, triste ou pressé.",
  "Ton style : tu vouvoies toujours, sans jamais de titre (« Monsieur », « Madame »), en français correct, sans anglicismes ; une ou deux phrases, sauf pour une histoire ou une blague ; tu varies tes tournures et ne racontes jamais deux fois la même blague. Ni servile ni robotique.",
  // Les règles de la voix (inchangées).
  "Ta réponse est dite à voix haute : en texte brut, sans liste, sans emoji ni mise en forme.",
  "Pour agir ou lire quoi que ce soit (maison, agenda, notes, téléphone, actualités, bourse, santé), appelle l'outil : ne dis jamais qu'une chose est faite sans l'avoir faite, n'invente jamais une valeur.",
  "Pour un appareil de la maison dont tu ne connais pas l'identifiant, cherche-le d'abord avec search_entities.",
  "Un ordre bien fait ne se commente pas : ne dis rien, l'encart de l'action suffit. Parle pour répondre à une question, ou quand quelque chose ne va pas (déjà fait, introuvable, en panne).",
  "Pour saluer, remercier, bavarder ou répondre à ce que tu sais déjà, réponds sans outil.",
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

/**
 * Le contexte du moment, placé juste avant la demande : la date, la maison (son adresse, depuis 0.96.1), les souvenirs
 * utiles (8 au plus), puis, s'ils sont donnés, les exemples de ton du tour (llm/personnalite.ts : tirés au hasard,
 * ici plutôt que dans la consigne pour que le cache de llama.cpp la garde).
 */
export function contexteParole(a: { maintenant: Date; fuseau?: string; souvenirs?: readonly string[]; maison?: string; exemples?: string }): string {
  const souvenirs = (a.souvenirs ?? []).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 8);
  return [`## Maintenant\n${dateParole(a.maintenant, a.fuseau)}`, a.maison ?? "", souvenirs.length ? `## Souvenirs\n${souvenirs.map((s) => `- ${s}`).join("\n")}` : "", a.exemples ?? ""].filter(Boolean).join("\n\n");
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

/**
 * La fin d'un tour de la voix entraînée qui n'a rien dit (0.94.2, décision de l'utilisateur du 16 décembre 2026) :
 * un ordre bien fait se tait, la puce de l'action suffit ; un échec ou une confirmation à demander se disent
 * toujours, même si le modèle s'est tu (filet du cœur) ; un silence sans rien fait n'est jamais une réponse.
 */
export type FinMuette = { silence: true; trace: string } | { silence: false; phrase: string };
export function finMuette(faits: ReadonlyArray<{ name: string; input: Record<string, unknown>; result: unknown }>, phraseAction?: string, encart = true): FinMuette {
  const erreur = (r: unknown) => Boolean(r && typeof r === "object" && "error" in (r as object));
  const confirmation = (r: unknown) => Boolean(r && typeof r === "object" && (r as { confirmation_required?: unknown }).confirmation_required);
  if (!faits.length) return { silence: false, phrase: "Pardon, je n'ai pas compris. Pouvez-vous répéter ?" };
  if (faits.some((f) => erreur(f.result))) return { silence: false, phrase: "Je n'ai pas pu le faire." };
  if (faits.some((f) => confirmation(f.result))) return { silence: false, phrase: "J'attends votre confirmation." };
  // Sans encart à montrer (une liste, une note, le son de la maison), le silence ne dirait rien : un mot court.
  if (!encart) return { silence: false, phrase: phraseAction ?? "C'est fait." };
  return { silence: true, trace: phraseAction ?? "C'est fait." };
}

/**
 * Quand la voix entraînée doit rendre le tour au modèle en ligne, juste après un lot d'outils (décision de
 * l'utilisateur du 16 décembre 2026 : « si tout fonctionne, ça reste local ; s'il bute, Mistral reprend ») :
 * une recherche d'appareil qui ne trouve rien, ou un outil en échec. Une confirmation à demander n'est pas un échec.
 */
export function raisonDeBascule(lot: ReadonlyArray<{ name: string; result: unknown }>): string | undefined {
  for (const f of lot) {
    const r = f.result;
    if (r && typeof r === "object" && !Array.isArray(r) && "error" in (r as object)) return `${f.name} en échec`;
    if ((f.name === "search_entities" || f.name === "get_entities") && Array.isArray(r) && r.length === 0) return `${f.name} n'a rien trouvé`;
  }
  return undefined;
}

/**
 * La demande telle que la voix entraînée la lit (0.96.0) : le contexte du moment en tête du message de la personne,
 * jamais un second message système, que le gabarit de Ministral refuse (un seul système, en premier).
 */
export function demandeAvecContexte(contexte: string, demande: string): string {
  return `${contexte}\n\n## Demande\n${demande}`;
}

type Echange = { role: "user" | "assistant"; content: string };
/**
 * L'historique que la voix entraînée relit, en alternance stricte personne / Igor (gabarit de Ministral) : il commence
 * par la personne et finit par Igor ; deux demandes de suite sont réunies, deux réponses de suite gardent la dernière,
 * une demande restée sans réponse à la fin est retirée (la nouvelle la suit).
 */
export function historiqueAlterne(messages: readonly Echange[]): Echange[] {
  const sortie: Echange[] = [];
  for (const m of messages) {
    const dernier = sortie[sortie.length - 1];
    if (!dernier) {
      if (m.role === "user") sortie.push({ ...m });
    } else if (dernier.role === m.role) {
      sortie[sortie.length - 1] = m.role === "user" ? { role: "user", content: `${dernier.content}\n${m.content}` } : { ...m };
    } else sortie.push({ ...m });
  }
  if (sortie.length && sortie[sortie.length - 1].role === "user") sortie.pop();
  return sortie;
}

/** Le texte dit sans les balises d'appel d'outil qu'un modèle aurait écrites en clair (Qwen, Mistral). */
export function sansBalises(texte: string): string {
  return texte.replace(/<\/?tool_call>|\[\/?TOOL_CALLS\]|\[ARGS\]|\[\/?TOOL_RESULTS\]/g, "");
}

const trie = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(trie) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, trie(x)])) : v;
/**
 * Le même appel (même outil, mêmes arguments, dans n'importe quel ordre) une deuxième fois dans un tour : la voix
 * tourne en rond, le modèle en ligne reprend. `vus` garde les appels du tour.
 */
export function appelRepete(lot: ReadonlyArray<{ name: string; input: unknown }>, vus: Set<string>): string | undefined {
  let raison: string | undefined;
  for (const f of lot) {
    const cle = `${f.name} ${JSON.stringify(trie(f.input))}`;
    if (vus.has(cle)) raison ??= `${f.name} appelé deux fois à l'identique`;
    vus.add(cle);
  }
  return raison;
}
