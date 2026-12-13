/**
 * La toile du mur parle le format des pièces d'Igor (contrat v1, pieces/schema.ts, docs/pieces-igor.md).
 *
 * - `reconnaitreToile` : le niveau 1 (règles écrites, sans modèle) de site/toile.ts, plus deux règles :
 *   « carte », « plan », « autour de » ouvrent `explorer` centré sur la maison (sauf carte bancaire, grise,
 *   vitale, SIM, de crédit, de fidélité, « plan de la maison », « plan de travail ») ; la météo est celle de
 *   la maison (`{lieu: "maison"}`), le serveur la remplit.
 * - `versPieceIgor` : une pièce de l'ancien plan plat (`{type: "carte", id}`…) en PieceIgor (`carte` devient
 *   `vignette`) ; les pièces du niveau 1 et de la composition par la voix passent par là.
 * - `PlanToile` : ce qui est publié sur la toile et rendu au mur : la composition v1 (phrase, pièces, suite,
 *   question) avec le niveau et la raison.
 */
import { nouvelIdPiece } from "../pieces/compositeur.js";
import { resoudre, type ContexteResolution } from "../pieces/resolveurs.js";
import { lireComposition, pieceIgorSchema, sorteDe, type Bouton, type Composition, type PieceIgor, type TypePiece } from "../pieces/schema.js";
import { MAX_CORPS, MAX_PHRASE, normaliser, reconnaitre, RAISON_NIVEAU1, type Piece, type Plan } from "./toile.js";
import type { SceneCard } from "./scene.js";
import { DELAI_GEO, REFUS_GEO, reconnaitreTrajet, type RefItineraire } from "../pieces/itineraire.js";

export interface PlanToile {
  v: 1;
  phrase: string;
  pieces: PieceIgor[];
  suite: Bouton[];
  question?: string;
  niveau: 1 | 2;
  raison: string;
  /** B2 : l'écran à ouvrir (« je travaille » ouvre le Bureau, « j'ai fini » revient à la maison). */
  ecran?: "bureau" | "maison";
}

/** Une pièce de l'ancien plan plat, en PieceIgor (sans données : le résolveur les remplit). */
export function versPieceIgor(p: Piece | { type: "explorer"; centre?: unknown; itineraire?: RefItineraire }): PieceIgor | undefined {
  const { type, ...reste } = p as { type: string } & Record<string, unknown>;
  const t = (type === "carte" ? "vignette" : type) as TypePiece;
  const itineraire = (p as { itineraire?: RefItineraire }).itineraire;
  const ref = t === "meteo" ? { lieu: "maison" } : t === "explorer" ? { centre: "maison", ...(itineraire ? { itineraire } : {}) } : reste;
  const r = pieceIgorSchema.safeParse({ id: nouvelIdPiece(), type: t, sorte: sorteDe(t), ref, donnees: {}, cout: { niveau: 1, centimes: 0 } });
  return r.success ? r.data : undefined;
}

/** « carte », « plan », « autour de » : la carte d'Igor (explorer), jamais une carte de paiement ni un plan de travail. */
const CARTE = /\b(carte|plan|autour de (?:moi|nous|la maison|chez nous|d'ici)|autour d'ici|a proximite|aux alentours)\b/;
const PAS_LA_CARTE = /\bcartes? (?:bancaires?|grises?|vitales?|sim|de credit|de fidelite|d'identite|cadeaux?|postales?|memoire|mere|graphiques?|reseau|son|wifi)\b|\bplan (?:de (?:la )?maison|de travail|du salon|de la cuisine|d'action|de table|b)\b|\b(?:plan|carte) (?:de|d')? ?(?:l'etage|la cave)\b|\bcarte (?:du mur|de la toile|c\d+)\b/;

export function demandeDeCarte(question: string): boolean {
  const n = normaliser(question);
  if (!n || n.length > 120 || /\bet\b/.test(n)) return false;
  return CARTE.test(n) && !PAS_LA_CARTE.test(n);
}

/** Le niveau 1 de la toile, au format des pièces. */
export function reconnaitreToile(question: string, cameras: readonly string[] = []): PlanToile | undefined {
  const plan = reconnaitre(question, cameras);
  if (plan) return depuisPlat(plan);
  // Le trajet (« mon trajet de chez moi jusqu'à… ») : la pièce explorer avec son itinéraire, que `remplir` calcule.
  const trajet = reconnaitreTrajet(question);
  if (trajet) {
    const p = versPieceIgor({ type: "explorer", itineraire: trajet });
    const but = "recherche" in trajet.a ? trajet.a.recherche : "ce lieu";
    return p ? { v: 1, phrase: `Voici le trajet jusqu'à ${but}.`.slice(0, MAX_PHRASE), pieces: [p], suite: [], niveau: 1, raison: RAISON_NIVEAU1 } : undefined;
  }
  if (demandeDeCarte(question)) {
    const p = versPieceIgor({ type: "explorer" });
    return p ? { v: 1, phrase: "Voici la carte autour de la maison.", pieces: [p], suite: [], niveau: 1, raison: RAISON_NIVEAU1 } : undefined;
  }
  return undefined;
}

/**
 * Le plan d'une demande de passages réglée (niveau 1) : l'écran passages si le réglage est gardé (le résolveur le
 * remplit avec le réglage de ce mur), sinon une pièce texte avec la phrase de l'outil.
 */
export function planPassages(phrase: string, regle: boolean): PlanToile {
  const p = regle ? versPieceIgor({ type: "passages" } as unknown as Piece) : versPieceIgor({ type: "texte", corps: phrase } as Piece);
  return { v: 1, phrase: phrase.slice(0, MAX_PHRASE), pieces: p ? [p] : [], suite: [], niveau: 1, raison: RAISON_NIVEAU1 };
}

/** Un plan de l'ancien format (niveau 1, voix) au format des pièces. */
export function depuisPlat(plan: Plan): PlanToile {
  const pieces = plan.pieces.map((p) => versPieceIgor(p)).filter((p): p is PieceIgor => !!p);
  return { v: 1, phrase: plan.phrase, pieces, suite: [], niveau: plan.niveau, raison: plan.raison };
}

/** La composition d'un tour d'Igor (pieces/compositeur.ts) en plan de la toile. */
export function depuisComposition(c: Composition, reponse: string, raison: string): PlanToile {
  const lue = lireComposition(c, "mur") ?? { v: 1 as const, phrase: "", pieces: [], suite: [] };
  return { v: 1, phrase: lue.phrase || reponse.trim().slice(0, MAX_PHRASE), pieces: lue.pieces, suite: lue.suite, ...(lue.question ? { question: lue.question } : {}), niveau: 2, raison };
}

/** Le texte seul : la réponse en une pièce texte (pas de dessin), ou rien. */
export function texteSeulToile(reponse: string, raison: string, phrase?: string): PlanToile {
  const corps = reponse.trim().slice(0, MAX_CORPS);
  const p = corps ? versPieceIgor({ type: "texte", corps } as Piece) : undefined;
  return { v: 1, phrase: (phrase ?? reponse).trim().slice(0, MAX_PHRASE), pieces: p ? [p] : [], suite: [], niveau: 2, raison };
}

/**
 * Remplit les pièces du niveau 1 (météo de la maison, explorer…) par leurs résolveurs ; une pièce qui échoue garde ses
 * données vides. Un trajet qui échoue n'est jamais une carte vide : la pièce est retirée et la phrase dit pourquoi
 * (avec, si plusieurs lieux conviennent, leurs noms).
 */
export async function remplir(plan: PlanToile, ctx: ContexteResolution): Promise<PlanToile> {
  let echec: string | undefined;
  const pieces = (await Promise.all(plan.pieces.map(async (p): Promise<PieceIgor | undefined> => {
    if (Object.keys(p.donnees).length) return p;
    const r = await resoudre(p.type, p.ref, ctx);
    if (!r.ok) {
      // Jamais une carte de passages vide : sans arrêt lisible, la pièce est retirée (la phrase reste).
      if (p.type === "passages") return undefined;
      if (p.type === "explorer" && p.ref.itineraire) {
        // Un trajet refusé au rôle ou resté sans réponse : une pièce texte, jamais une carte vide.
        if (r.erreur === REFUS_GEO || r.erreur === DELAI_GEO) {
          echec ??= r.erreur;
          return versPieceIgor({ type: "texte", corps: r.erreur } as Piece);
        }
        let dit = r.erreur.replace(/ Ask the person[^]*$/, "");
        if (/^Plusieurs lieux/.test(dit)) dit += " Dites-moi lequel.";
        echec ??= dit;
        return undefined;
      }
      return p;
    }
    return { ...p, donnees: r.donnees, ...(r.titre ? { titre: r.titre.slice(0, 60) } : {}) };
  }))).filter((p): p is PieceIgor => !!p);
  return { ...plan, pieces, ...(echec ? { phrase: echec.slice(0, MAX_PHRASE) } : {}) };
}

/**
 * Le plan tel qu'il part à un rôle : chaque vignette relue dans le catalogue du rôle (sa config mise à jour,
 * une vignette disparue retirée).
 */
export function pourLeRole(plan: PlanToile, cartes: readonly SceneCard[]): PlanToile {
  const pieces: PieceIgor[] = [];
  for (const p of plan.pieces) {
    if (p.type !== "vignette") pieces.push(p);
    else {
      const c = cartes.find((x) => x.id === p.ref.id);
      if (c) pieces.push({ ...p, donnees: { ...p.donnees, config: c.config } });
    }
  }
  return { ...plan, pieces, ...(plan.question && !pieces.some((p) => p.id === plan.question) ? { question: undefined } : {}) };
}
