/**
 * Les outils des pièces d'Igor (conception de la toile, § 3.2) : la composition se fait PENDANT le tour, en un
 * seul appel au modèle, au lieu d'un second appel « plan JSON ».
 *
 *   montrer {type, ref, remplace?}         pose ou modifie une pièce ; le serveur relit `ref` et remplit `donnees`
 *   demander_choix {question, choix, multiple?}   la pièce question (« Laquelle ? »)
 *   proposer {boutons: [{libelle, outil, arguments} | {libelle, demande}]}   les boutons de suite (⚡ ou ✦)
 *   remplir_formulaire {titre?, champs, action?}  un formulaire ; rien ne part avant « Composer »
 *
 * Offerts seulement à un tour qui a un écran (`ChatRequest.pieces`, posé par la porte qui a lu l'en-tête
 * `X-Igor-Pieces`), jamais à une tâche planifiée (`unattended`), et seulement pour les types annoncés.
 * Le modèle ne reçoit que des résumés courts (pieces/compositeur.ts).
 */
import type { ToolDefinition } from "./tool-definitions.js";
import type { ChatRequest } from "./interface.js";
import { Compositeur } from "../pieces/compositeur.js";
import { contexteDuTour } from "../pieces/demande.js";
import type { EtatHa } from "../pieces/resolveurs.js";
import { BORNES, TYPES_PIECES } from "../pieces/schema.js";
import { toolRefusal, type TurnPolicy } from "./tool-policy.js";
import { deviceToolRefusal, protegeesActuelles, updateRefusal } from "./device-turn.js";

export const OUTILS_PIECES = ["montrer", "demander_choix", "proposer", "remplir_formulaire"] as const;
export const isOutilPieces = (name: string): boolean => (OUTILS_PIECES as readonly string[]).includes(name);

const REFS_COURTS: Record<string, string> = {
  meteo: '{"lieu": "maison" (default) | "zone.<id>", "quand"?: "maintenant"|"demain"|"AAAA-MM-JJ"}: the place is fixed by the server, never pick a weather entity',
  explorer: '{"centre": "maison" | {"recherche": "boulangerie"} | {"lieu": "<id>"}, "calque"?: "transports", "itineraire"?: {"de": "maison" | {"recherche": "gare de Lyon"}, "a": {"recherche": "Porte d\'Orléans"} | {"lieu": "<id>"}, "mode"?: "transports"|"voiture"|"pied"}}: the real map (never draw a map or a plan with characters); "itineraire" shows a route computed by the server (walk, lines, minutes): if it says several places match, ask the person which one with a question piece',
  appareils: '{"piece"?: "<area_id>", "type"?: "light"|"cover"|"media_player"|"switch"|"climate"|"fan"|…, "entites"?: ["light.x"]}',
  vignette: '{"id": "c3"}: a card of this screen\'s catalogue',
  minuteur: '{"secondes": 600, "nom"?: "gratin"}',
  calculatrice: '{"expression"?: "1450 x 12"}',
  tableau: '{"titre": "…", "colonnes": ["…"], "lignes": [["…", 1]]}: only values said by tools or the person',
  texte: '{"titre"?: "…", "corps": "…"}: plain text, never a drawing',
  camera: '{"entite": "camera.x"}',
  homelab: "{}: same as mosaique with the machines of the house",
  schema: '{"source": "homelab.schema", "filtre"?: {"vlan"?: "<id>", "etat"?: "allume"|"eteint"|"muet"}}: network diagram by VLAN, one box per machine',
  mosaique: '{"source": "homelab.machines", "filtre"?: {"vlan"?: "<id>", "etat"?: "allume"|"eteint"|"muet"}}: one tile per machine, with its state',
  chronologie: '{"source": "agenda", "jours"?: 1..31} | {"source": "entite", "entite": "sensor.x", "jours"?: 1..31}: a timeline of the agenda or of the state changes of one entity',
  graphique: '{"entites": ["sensor.x"], "heures": 24}: the history of entities',
  "graphique-valeurs": '{"type": "line"|"bar"|"area"|"stacked"|"pie", "title"?, "unit"?, "labels": [...], "series": [{"name", "data": [...]}]}: real values from tools only',
  commandes: "{} (built by the server from this turn's call_service)",
  recette: '{"titre"?: "…", "etapes": ["…"]}',
  // B2 : la musique et la vie de la maison (musique/pieces.ts, pieces/resolveurs-vie.ts).
  musique: '{"lecteur"?: "media_player.x"}: what plays and the queue (the house player by default)',
  bibliotheque: '{"onglet"?: "pour-vous"|"playlists"|"favoris"|"recents"|"albums"|"radios"|"reconnues", "recherche"?: "…"}',
  enceintes: "{}: the speakers and their groups",
  morceau: '{"reconnue": "<id of a recognised song>"} | {"deezer": "<digits>"}: one song, with Play at home / Add to queue',
  agenda: '{"jour"?: "aujourdhui"|"demain"|"AAAA-MM-JJ"}: the person\'s agenda of that day',
  taches: '{"liste"?: "Travail"}: a to-do list of the person\'s notes',
  courses: '{"liste"?: "Courses"}: the shopping list',
  page: '{"url": "https://…"}: a web page to open',
  // L7 : un onglet du mur en grande fenêtre (contrat des onglets ; la page l'ouvre elle-même).
  onglet: '{"onglet": "maison"|"homelab"|"explorer"|"musique"|"meteo"|"agenda"|"notes"|"rappels"|"fils"|"memoire"|"sante"|"sport"|"couts"|"reglages"|"pages"}: opens that tab of the wall in a big window',
  suivi: '{"gabarit": "Libellé : {taches:Liste}\\nÉchéance : {agenda:mot}\\nReste : {reste:Liste}"}: a follow-up board, written once, filled by the server from notes, lists and agenda',
};

/** Les définitions des quatre outils, pour les types que cet écran dessine. */
export function definitionsPieces(types: readonly string[]): ToolDefinition[] {
  const connus = types.filter((t) => (TYPES_PIECES as readonly string[]).includes(t));
  const lignes = connus.filter((t) => REFS_COURTS[t]).map((t) => `- ${t}: ${REFS_COURTS[t]}`);
  const defs: ToolDefinition[] = [];
  if (connus.length) {
    defs.push({
      name: "montrer",
      description:
        "Show a piece on the person's screen, next to your answer. The server reads the data itself (never write a value of the house in a piece). " +
        "To change a piece already on screen (« et demain ? »), give its id in `remplace`. Types and their `ref`:\n" + lignes.join("\n") +
        "\nIt returns a short summary: answer in one or two sentences, do not repeat what the piece shows.",
      parameters: {
        type: "object",
        properties: {
          type: { type: "string", enum: connus },
          ref: { type: "object", description: "What designates the data (see the list)." },
          remplace: { type: "string", description: "The id (p…) of a piece on screen to replace." },
        },
        required: ["type", "ref"],
      },
    });
  }
  if (connus.includes("question")) {
    defs.push({
      name: "demander_choix",
      description: `Ask the person to pick among ${BORNES.choixMin} to ${BORNES.choixMax} short options (« Laquelle ? »), as big buttons. Only when there really are several candidates; never for a single one. Then stop and wait for the answer.`,
      parameters: {
        type: "object",
        properties: {
          question: { type: "string" },
          choix: { type: "array", items: { type: "object", properties: { texte: { type: "string" }, detail: { type: "string" } }, required: ["texte"] } },
          multiple: { type: "boolean" },
        },
        required: ["question", "choix"],
      },
    });
  }
  if (connus.includes("formulaire")) {
    defs.push({
      name: "remplir_formulaire",
      description: "Show a small form (1 to 4 fields: choix, nombre with min/max, tuiles) with prefilled values; nothing runs until the person sends it, as their next message.",
      parameters: {
        type: "object",
        properties: {
          titre: { type: "string" },
          champs: { type: "array", items: { type: "object" } },
          action: { type: "string", description: "The send button's label (« Composer »)." },
        },
        required: ["champs"],
      },
    });
  }
  defs.push({
    name: "proposer",
    description:
      "Offer up to 4 follow-up buttons under your answer. A ⚡ button runs a tool when touched (outil \"call_service\" with {domain, service, entity_id: [...], data?}, or \"regler_son\"), only if this screen may do it; " +
      "a ✦ button ({libelle, demande}) sends a sentence back to you as the person's message. Labels: 40 characters at most.",
    parameters: {
      type: "object",
      properties: {
        boutons: {
          type: "array",
          items: {
            type: "object",
            properties: { libelle: { type: "string" }, outil: { type: "string" }, arguments: { type: "object" }, demande: { type: "string" } },
            required: ["libelle"],
          },
        },
      },
      required: ["boutons"],
    },
  });
  return defs;
}

/** Les outils de pièces de ce tour (aucun sans écran, sans type annoncé, ou pour un tour sans personne). */
export function outilsPieces(request: ChatRequest, turn: TurnPolicy): ToolDefinition[] {
  if (!request.pieces || request.unattended || turn.unattended || !request.pieces.types.length) return [];
  return definitionsPieces(request.pieces.types).filter((d) => !toolRefusal(d.name, turn));
}

/** Le compositeur du tour, ou undefined (pas d'écran, tâche planifiée). */
export function creerCompositeur(request: ChatRequest, o: { etatsDeSecours?: () => Promise<EtatHa[]>; protegees?: ReadonlySet<string> } = {}): Compositeur | undefined {
  const d = request.pieces;
  if (!d || request.unattended || !d.types.length) return undefined;
  const contexte = contexteDuTour(d, { lisible: request.fromDevice ? (id) => request.fromDevice!.mayRead(id) : undefined, etatsDeSecours: o.etatsDeSecours });
  return new Compositeur({
    ecran: d.ecran,
    types: d.types,
    contexte,
    ...(d.surPiece ? { surPiece: d.surPiece } : {}),
    // La politique du tour au moment de la proposition : celle d'un appareil, les mises à jour, l'outil lui-même.
    refusAction: (outil, args) =>
      updateRefusal(outil, args) ??
      (request.fromDevice ? deviceToolRefusal(outil, args, request.fromDevice, o.protegees ?? protegeesActuelles()) : undefined) ??
      toolRefusal(outil, { fromDevice: !!request.fromDevice, son: request.son === true }),
  });
}

/** Le gestionnaire des quatre outils ; sans compositeur (pas d'écran) : un refus. */
export async function executerOutilPieces(name: string, input: Record<string, unknown>, compositeur: Compositeur | undefined): Promise<{ success: true; message: string } | { error: string }> {
  if (!compositeur) return { error: "This conversation has no screen: answer in text." };
  const r = name === "montrer" ? await compositeur.montrer(input)
    : name === "demander_choix" ? await compositeur.demanderChoix(input)
    : name === "remplir_formulaire" ? await compositeur.remplirFormulaire(input)
    : name === "proposer" ? await compositeur.proposer(input)
    : { error: "Unknown piece tool." };
  return "error" in r ? r : { success: true, message: r.message };
}

/** La situation à ajouter au prompt d'un tour avec écran : ce qui est déjà montré, et la règle de l'écran. */
export function situationEcran(request: ChatRequest): string | undefined {
  const d = request.pieces;
  if (!d || !d.types.length) return undefined;
  const ecran = d.resumeEcran ? `\nWhat the screen shows now (piece ids in it):\n${d.resumeEcran.slice(0, 1200)}` : "";
  return `The person sees a screen (${d.ecran}). Show useful things with the piece tools (montrer, demander_choix, proposer${d.types.includes("formulaire") ? ", remplir_formulaire" : ""}) instead of long text; your answer is said and shown above the pieces, so keep it short.${ecran}`;
}
