/**
 * L'outil d'Igor `regler_passages_mur` (mur autonome, § 5.6) : régler en le demandant les passages que le mur affiche.
 *
 *   regler_passages_mur({ligne?: ≤ 20, arret?: ≤ 80, sens?: ≤ 80, retirer?: bool})
 *
 * Offert seulement à une demande du mur (`request.pieces.ecran === "mur"`, acteur `mur` avec son appareil), jamais à
 * un tour sans personne. Il passe par `reglerPassagesMur` (site/mur/passages.ts), le même code que la règle de niveau 1
 * (pieces/passages-ligne.ts) : il cherche, parmi les arrêts proches déjà lus, celui qui dessert la ligne ; sinon il
 * ne garde rien et le dit. Rien de la maison n'est touché ; aucune coordonnée n'est rendue ni journalisée.
 */
import { z } from "zod";
import type { ToolDefinition } from "./tool-definitions.js";
import type { ChatRequest } from "./interface.js";
import type { Compositeur } from "../pieces/compositeur.js";
import { toolRefusal, type TurnPolicy } from "./tool-policy.js";
import { ARRET_MAX, LIGNE_MAX, SENS_MAX } from "../site/mur/memoire-mur.js";
import { reglerPassagesMur } from "../site/mur/passages.js";
import { commanderMur, murDistantOffert, TYPES_DISTANTS, type CompositeurDuMur } from "../site/mur/commande-distante.js";
import { ONGLETS_MUR, PERIODES_ONGLET_BOURSE } from "../pieces/schema.js";

export const REGLER_PASSAGES_MUR = "regler_passages_mur";
export const isReglerPassagesMur = (name: string): boolean => name === REGLER_PASSAGES_MUR;

export const REGLER_PASSAGES_MUR_DEF: ToolDefinition = {
  name: REGLER_PASSAGES_MUR,
  description:
    "Set which public-transport departures the wall's home screen shows (« mets-moi la ligne J », « les prochains arrêts de la ligne 91 vers Bastille », « remets l'arrêt habituel »). " +
    "Give `ligne` (the line, as said), and optionally `arret` (a stop name) and `sens` (a direction). The server looks among the stops near the house for one that serves the line; " +
    "if none does, nothing is kept and the answer says so. `retirer: true` goes back to the nearest stop. Reply with the short sentence it returns.",
  parameters: {
    type: "object",
    properties: {
      ligne: { type: "string", maxLength: LIGNE_MAX, description: "The line, e.g. J, 91, T3a." },
      arret: { type: "string", maxLength: ARRET_MAX, description: "A stop name, if the person gave one." },
      sens: { type: "string", maxLength: SENS_MAX, description: "A direction, if the person gave one." },
      retirer: { type: "boolean", description: "Go back to the nearest stop." },
    },
    required: [],
  },
};

/**
 * L'outil `mur_afficher` (L7, site/mur/commande-distante.ts) : commander le mur d'ailleurs (le téléphone, un fil, la
 * voix de la maison). Offert au propriétaire seulement ; à l'exécution, le serveur relit qu'il est à la maison et que
 * la clé du mur est en place, et rend sinon la raison, à dire telle quelle.
 */
export const MUR_AFFICHER = "mur_afficher";
export const isMurAfficher = (name: string): boolean => name === MUR_AFFICHER;

export const MUR_AFFICHER_DEF: ToolDefinition = {
  name: MUR_AFFICHER,
  description:
    "Control the house's wall screen (the big touch screen at home) from wherever the person talks to you: this phone, a thread or the house's voice. " +
    "Use it whenever they ask for something « sur le mur » / « au mur »: « ouvre une calculatrice sur le mur » → {quoi: \"piece\", type: \"calculatrice\"}; " +
    "« affiche la météo sur le mur » → {quoi: \"onglet\", onglet: \"meteo\"}; « montre-moi la bourse » → {quoi: \"onglet\", onglet: \"bourse\"}; « montre le CAC 40 sur un mois en bougies » → {quoi: \"onglet\", onglet: \"bourse\", valeur: \"CAC 40\", periode: \"mois\", graphique: \"bougies\"} (valeur: a name or a Yahoo symbol; periode jour (24 h)|3jours|semaine|mois|6mois|an|5ans; graphique courbe|bougies; only for the bourse tab); « vide le mur » → {quoi: \"vider\"}; « éteins l'écran du mur » → {quoi: \"eteindre_ecran\"}; « rallume l'écran du mur » / « allume le mur » / « réveille le mur » → {quoi: \"rallumer_ecran\"} (it really switches the wall's screen back on); « allume la tablette » / « éteins la tablette » → {quoi: \"allumer_tablette\"} / {quoi: \"eteindre_tablette\"}. " +
    "A piece takes the same `ref` as the piece tool (page {url}, calculatrice {expression?}, minuteur {secondes, nom?}, explorer {itineraire…}, passages {arret: \"habituel\"}, " +
    "schema/mosaique {source}, tableau {titre, colonnes, lignes}, texte {titre?, corps}). Only for Igor's owner, only while they are at home and the wall's key is in its holder: " +
    "the server checks and otherwise returns why, which you say plainly (never claim the wall has no such thing). Reply with the short sentence it returns.",
  parameters: {
    type: "object",
    properties: {
      quoi: { type: "string", enum: ["onglet", "piece", "vider", "eteindre_ecran", "rallumer_ecran", "allumer_tablette", "eteindre_tablette"], description: "What to do on the wall." },
      onglet: { type: "string", enum: [...ONGLETS_MUR], description: "For quoi=onglet: the wall's tab to open." },
      valeur: { type: "string", description: "For onglet=bourse only: the stock, index or commodity to show (e.g. « CAC 40 », « Air Liquide »)." },
      periode: { type: "string", enum: [...PERIODES_ONGLET_BOURSE], description: "For onglet=bourse only: the chart's period." },
      graphique: { type: "string", enum: ["courbe", "bougies"], description: "For onglet=bourse only: a line or candlesticks." },
      type: { type: "string", enum: [...TYPES_DISTANTS], description: "For quoi=piece: the piece to show." },
      ref: { type: "object", description: "For quoi=piece: the piece's ref, as for the piece tool (often {})." },
    },
    required: ["quoi"],
  },
};

/** Les outils du mur pour ce tour : les passages pour une demande du mur, `mur_afficher` pour le propriétaire d'ailleurs. */
export function outilsMur(request: ChatRequest, turn: TurnPolicy): ToolDefinition[] {
  const defs: ToolDefinition[] = [];
  const p = request.pieces;
  if (p && p.ecran === "mur" && p.acteur.porte === "mur" && p.acteur.appareil && !request.unattended && !turn.unattended && !toolRefusal(REGLER_PASSAGES_MUR, turn)) defs.push(REGLER_PASSAGES_MUR_DEF);
  if (!turn.unattended && murDistantOffert(request) && !toolRefusal(MUR_AFFICHER, turn)) defs.push(MUR_AFFICHER_DEF);
  return defs;
}

/**
 * Exécute `mur_afficher` : seulement si l'outil était offert à ce tour (`murDistant`, posé par les moteurs), pour la
 * personne du tour. Un tour de la voix qui compose déjà pour le mur y pose la pièce (elle part avec la réponse).
 */
export async function executerMurAfficher(
  input: Record<string, unknown>,
  ctx: { murDistant?: boolean; ownerId?: string; compositeur?: { ecran?: string } & CompositeurDuMur },
): Promise<{ success: true; message: string } | { error: string }> {
  if (!ctx.murDistant) return { error: "The wall cannot be controlled from this conversation: nothing was shown. Say so plainly." };
  const compositeurMur = ctx.compositeur?.ecran === "mur" ? ctx.compositeur : undefined;
  const r = await commanderMur(input, ctx.ownerId, compositeurMur ? { compositeurMur } : {});
  return r.ok
    ? { success: true, message: `${r.phrase} Reply with this sentence, nothing more.` }
    : { error: `${r.raison} Nothing was shown on the wall: say this to the person plainly and do not try another way.` };
}

const argsSchema = z.object({
  ligne: z.string().max(LIGNE_MAX).optional(),
  arret: z.string().max(ARRET_MAX).optional(),
  sens: z.string().max(SENS_MAX).optional(),
  retirer: z.boolean().optional(),
}).strict();

/** Règle les passages du mur de ce tour ; montre l'écran passages si le réglage est gardé. */
export async function executerReglerPassagesMur(input: Record<string, unknown>, appareil: string | undefined, compositeur: Compositeur | undefined): Promise<{ success: true; message: string } | { error: string }> {
  if (!appareil) return { error: "This request does not come from the wall: its passages cannot be set here." };
  const a = argsSchema.safeParse(input);
  if (!a.success) return { error: `Invalid arguments: ligne ${LIGNE_MAX}, arret ${ARRET_MAX} and sens ${SENS_MAX} characters at most, retirer true or false.` };
  const r = await reglerPassagesMur(appareil, a.data).catch(() => undefined);
  if (!r) return { error: "The passages could not be set." };
  if (r.regle && compositeur) await compositeur.montrer({ type: "passages", ref: { arret: "habituel" } }).catch(() => undefined);
  return { success: true, message: r.phrase };
}
