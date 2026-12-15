/**
 * Les outils de référence de la voix : ceux qu'un tour dit du téléphone de la personne (rôle « tout », propriétaire)
 * reçoit quand la parole est locale (`outilsParole` dans llm/parole-locale.ts), construits par les mêmes fonctions
 * que le moteur. Le jeu d'entraînement (train/parole-dataset.ts) n'appelle que ceux-là, sous leurs vrais noms.
 */
import type OpenAI from "openai";
import { toolsForMode, toOpenAITools } from "../llm/tool-definitions.js";
import { filterTools, type TurnPolicy } from "../llm/tool-policy.js";
import { PHONE_TOOL_DEFS } from "../llm/phone-tools.js";
import { outilsMusique } from "../llm/musique-outil.js";
import { outilsSante } from "../llm/sante-outils.js";
import { outilsNotes } from "../llm/notes-outils.js";
import { outilsAgenda, setAgendaAccess, type AgendaAcces } from "../llm/agenda-outils.js";
import { outilsMontreRentrer } from "../llm/montre-rentrer-outil.js";
import { outilsAutoradioDeezer } from "../llm/autoradio-deezer-outil.js";
import { outilsMusiquesReconnues } from "../llm/musiques-reconnues-outil.js";
import { outilsSon } from "../llm/son-outil.js";
import { definitionsPieces } from "../llm/pieces-outils.js";
import { TYPES_PIECES } from "../pieces/schema.js";
import { outilsParole } from "../llm/parole-locale.js";
import { outilsCourts } from "../llm/parole-entrainee.js";

/** Le tour de référence : le téléphone du propriétaire, qui parle, avec un écran. */
const TOUR: TurnPolicy = { ecouteMusique: true, sante: true, notes: true, agenda: true, rentrer: true, son: true };

/** Les outils de la voix, comme le moteur les envoie à la parole (descriptions complètes). */
export function outilsVoixReference(): OpenAI.ChatCompletionTool[] {
  // L'agenda et le son ne se proposent que branchés : une fausse prise suffit pour lire leurs définitions.
  setAgendaAccess({} as AgendaAcces);
  try {
    const defs = [
      ...filterTools(toolsForMode("voice", { enabled: true, libraryIds: [], connectors: [] }), TOUR),
      ...outilsMusique(TOUR), ...outilsSante(TOUR), ...outilsNotes(TOUR), ...outilsAgenda(TOUR), ...outilsMontreRentrer(TOUR),
      ...outilsAutoradioDeezer(TOUR), ...outilsMusiquesReconnues(TOUR),
      ...outilsSon(TOUR, { SON_URL: "http://10.0.0.1", SON_API_TOKEN: "x".repeat(40) }),
      ...definitionsPieces([...TYPES_PIECES]),
      ...filterTools(PHONE_TOOL_DEFS, TOUR),
    ];
    return outilsParole(toOpenAITools(defs));
  } finally {
    setAgendaAccess(undefined);
  }
}

/** Les mêmes, tels que la voix entraînée les reçoit (llm/parole-entrainee.ts). */
export function outilsVoixEntrainee(): OpenAI.ChatCompletionTool[] {
  return outilsCourts(outilsVoixReference());
}
