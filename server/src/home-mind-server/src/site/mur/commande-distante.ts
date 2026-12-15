/**
 * Commander le mur depuis n'importe où (L7, conception du mur complet) : « ouvre une calculatrice sur le mur »,
 * dit au téléphone, écrit dans un fil, ou dit à la voix de la maison.
 *
 * C'est le même Igor partout ; seul le mur est un lieu. Un tour qui n'est pas celui du mur n'avait pas de chemin
 * vers lui (les pièces d'un tour vont à SON écran) : d'où « il n'y a pas de calculatrice au mur ». Ici, un seul
 * chemin, deux moitiés branchées au démarrage :
 *   - le côté du mur (`brancherCoteMur`, site/mur-branchement.ts) : sa clé, ses états, publier une pièce sur la toile,
 *     la vider, l'ordre `ecran` existant, ses quotas ;
 *   - le côté du propriétaire (`brancherCoteProprietaire`, index.ts) : qui est le propriétaire, la clé de présence.
 *
 * Conditions, relues à CHAQUE commande (jamais seulement quand l'outil est offert) :
 *   1. la personne du tour est le propriétaire d'Igor (jamais un invité ni un autre rôle) ;
 *   2. la clé du mur est dans son réceptacle (`binary_sensor.igor_cle` à « on », la même source que `murVerrouille`) ;
 *   3. le propriétaire est à la maison : l'entité du réglage `mur_presence` (`MUR_PRESENCE` : person.*,
 *      device_tracker.*, binary_sensor.*, input_boolean.*), sinon la clé de présence de la maison (jobs/presence.ts :
 *      vérifiée = le propriétaire est là pour sûr) ; ni l'un ni l'autre : on ne sait pas, donc non.
 * Sinon Igor dit pourquoi. Rien d'autre n'est ouvert : la liste des pièces admises est fermée, chaque `ref` est relu
 * par le compositeur (pieces/schema.ts), et une pièce passe par les quotas du mur (`Admission`).
 * Le journal ne dit que la sorte de commande et le résultat, jamais la personne ni le contenu.
 */
import { z } from "zod";
import type { EtatCle, LireEtat } from "../mur-types.js";
import type { KeyPresence } from "../../jobs/presence.js";
import { GRAPHIQUES_BOURSE, NOMS_ONGLETS, ONGLETS_MUR, PERIODES_ONGLET_BOURSE, type TypePiece } from "../../pieces/schema.js";

/** Les commandes par minute, toutes sortes confondues (les ordres d'écran compris). */
export const LIMITE_PAR_MINUTE = 10;

/** Les pièces qu'on peut ouvrir au mur d'ailleurs : jamais question, formulaire, fiche, commandes ni vignette. */
export const TYPES_DISTANTS = [
  "calculatrice", "minuteur", "meteo", "explorer", "passages", "schema", "mosaique", "chronologie", "tableau", "texte",
  "recette", "page", "agenda", "taches", "courses", "musique", "bibliotheque", "enceintes", "graphique", "graphique-valeurs",
  "appareils", "camera",
] as const satisfies readonly TypePiece[];

const NOMS_PIECES: Record<(typeof TYPES_DISTANTS)[number], string> = {
  calculatrice: "la calculatrice", minuteur: "le minuteur", meteo: "la météo", explorer: "la carte", passages: "les prochains passages",
  schema: "le schéma du réseau", mosaique: "les machines", chronologie: "la frise", tableau: "le tableau", texte: "le texte",
  recette: "la recette", page: "la page", agenda: "l'agenda", taches: "les tâches", courses: "la liste de courses",
  musique: "la musique", bibliotheque: "la bibliothèque", enceintes: "les enceintes", graphique: "le graphique",
  "graphique-valeurs": "le graphique", appareils: "les appareils", camera: "la caméra",
};

export const commandeSchema = z.discriminatedUnion("quoi", [
  z.object({
    quoi: z.literal("onglet"), onglet: z.enum(ONGLETS_MUR),
    // L'onglet Bourse seulement (croquis 137) : la valeur, la période et le graphique où il s'ouvre.
    valeur: z.string().regex(/^[^<>\u0000-\u001f,|]{1,40}$/).optional(),
    periode: z.enum(PERIODES_ONGLET_BOURSE).optional(),
    graphique: z.enum(GRAPHIQUES_BOURSE).optional(),
  }).strict(),
  z.object({ quoi: z.literal("piece"), type: z.enum(TYPES_DISTANTS), ref: z.record(z.string(), z.unknown()).optional() }).strict(),
  z.object({ quoi: z.literal("vider") }).strict(),
  z.object({ quoi: z.literal("eteindre_ecran") }).strict(),
  z.object({ quoi: z.literal("rallumer_ecran") }).strict(),
  z.object({ quoi: z.literal("allumer_tablette") }).strict(),
  z.object({ quoi: z.literal("eteindre_tablette") }).strict(),
]);
export type CommandeLue = z.infer<typeof commandeSchema>;

/** Le côté du mur, branché par site/mur-branchement.ts. */
export interface CoteMur {
  cle(): EtatCle;
  /** Les états de Home Assistant tels que le mur les lit (l'entité de présence). */
  lire: LireEtat;
  /** Publie une pièce sur la toile du mur (relue et remplie par le compositeur du mur). */
  publier(piece: { type: TypePiece; ref: Record<string, unknown> }, phrase: string, question: string): Promise<{ ok: true; resume: string } | { ok: false; erreur: string }>;
  /** Vide la toile (retour à l'accueil) ; faux s'il n'y a pas de mur actif. */
  vider(): boolean;
  /** L'ordre `ecran` existant (`veille` comme le bouton ⏻, `on` pour rallumer) ; faux si rien n'est parti. */
  ecran(valeur: "veille" | "on"): boolean;
  /** L'ordre `ecran` aux tablettes ; absent si rien n'est branché. */
  tablette?(valeur: "on" | "off"): boolean;
  /** Les quotas du mur pour une pièce : undefined si admise, sinon la phrase du refus. */
  admettre(): string | undefined;
  /** Une pièce admise qui n'a pas été publiée est rendue aux quotas. */
  rendre(): void;
  log?: (ligne: string) => void;
}

/** Le côté du propriétaire, branché par index.ts. */
export interface CoteProprietaire {
  proprietaire(): string | undefined;
  presenceCle?: () => Promise<KeyPresence | undefined>;
}

let coteMur: CoteMur | undefined;
let coteProprietaire: CoteProprietaire | undefined;
let recentes: number[] = [];

export function brancherCoteMur(c: CoteMur | undefined): void {
  coteMur = c;
  recentes = [];
}
export function brancherCoteProprietaire(c: CoteProprietaire | undefined): void {
  coteProprietaire = c;
}

/** Ce qu'il faut d'un tour pour décider si l'outil lui est offert (ChatRequest en est un). */
export interface TourMur {
  userId: string;
  unattended?: boolean;
  deviceId?: string;
  fromDevice?: unknown;
  /** Posé par llm/device-ask.ts pour le téléphone personnel (`phone: "tout"`) : le seul appareil admis. */
  murDistant?: boolean;
}

/**
 * L'outil `mur_afficher` est-il offert à ce tour ? Au propriétaire seulement, depuis un fil, la voix de la maison
 * ou son téléphone personnel ; jamais à une tâche, au mur lui-même, à l'autoradio ni à la tablette. Les conditions
 * de l'instant (clé, présence) sont relues à l'exécution : l'outil reste offert pour qu'Igor dise pourquoi.
 */
export function murDistantOffert(t: TourMur): boolean {
  if (!coteMur || t.unattended) return false;
  const proprietaire = coteProprietaire?.proprietaire();
  if (!proprietaire || t.userId !== proprietaire) return false;
  if ((t.deviceId || t.fromDevice) && t.murDistant !== true) return false;
  return true;
}

export type Presence = "maison" | "absent" | "inconnue";
const ENTITE_PRESENCE = /^(?:person|device_tracker|binary_sensor|input_boolean)\.[a-z0-9_]{1,80}$/;

/** Le propriétaire est-il à la maison ? L'entité réglée d'abord, sinon la clé de présence vérifiée. */
export async function presenceDuProprietaire(o: { lire: LireEtat; entite?: string; presenceCle?: () => Promise<KeyPresence | undefined> }): Promise<Presence> {
  const entite = (o.entite ?? "").trim();
  if (entite) {
    if (!ENTITE_PRESENCE.test(entite)) return "inconnue";
    let s: string | undefined;
    try { s = o.lire(entite)?.state; } catch { s = undefined; }
    if (!s || s === "unavailable" || s === "unknown") return "inconnue";
    if (entite.startsWith("binary_sensor.") || entite.startsWith("input_boolean.")) return s === "on" ? "maison" : s === "off" ? "absent" : "inconnue";
    return s === "home" ? "maison" : "absent";
  }
  const cle = await o.presenceCle?.().catch(() => undefined);
  return cle === "verifiee" ? "maison" : "inconnue";
}

export type Resultat = { ok: true; phrase: string } | { ok: false; raison: string };

const REFUS = {
  pasBranche: "Le mur n'est pas branché à Igor : je ne peux rien y afficher.",
  pasProprietaire: "Seul le propriétaire d'Igor peut commander le mur à distance.",
  cle: "La clé du mur n'est pas dans son réceptacle : le mur reste fermé.",
  absent: "Vous n'êtes pas à la maison : je ne commande le mur que lorsque vous y êtes.",
  inconnue: "Je ne sais pas si vous êtes à la maison (réglage « Mur : présence du propriétaire » dans les Réglages d'Igor) : le mur reste tel quel.",
  incompris: "Je n'ai pas compris quoi afficher sur le mur, ou ce n'est pas quelque chose que le mur ouvre à distance.",
  tropVite: "Trop de commandes au mur en ce moment : réessayez dans une minute.",
  echec: "Le mur n'a pas pu l'afficher.",
  pasDeMur: "Aucun mur appairé n'est joignable en ce moment.",
} as const;

/** Une composition en cours pour le mur (la voix de la maison qui publie déjà son tour au mur). */
export interface CompositeurDuMur {
  montrer(input: Record<string, unknown>): Promise<{ ok: true; message: string } | { error: string }>;
}

/**
 * Exécute une commande du mur pour `personne`, ou dit pourquoi pas. `compositeurMur` : le tour compose déjà pour
 * le mur (la voix de la maison) ; une pièce y est posée et part au mur avec la réponse du tour, sans publication à part.
 */
export async function commanderMur(brute: unknown, personne: string | undefined, o: { now?: () => number; compositeurMur?: CompositeurDuMur } = {}): Promise<Resultat> {
  const mur = coteMur;
  if (!mur) return { ok: false, raison: REFUS.pasBranche };
  const proprietaire = coteProprietaire?.proprietaire();
  if (!proprietaire || !personne || personne !== proprietaire) return { ok: false, raison: REFUS.pasProprietaire };
  if (mur.cle() !== "on") return { ok: false, raison: REFUS.cle };
  const presence = await presenceDuProprietaire({ lire: mur.lire, entite: process.env.MUR_PRESENCE, ...(coteProprietaire?.presenceCle ? { presenceCle: coteProprietaire.presenceCle } : {}) });
  if (presence !== "maison") return { ok: false, raison: presence === "absent" ? REFUS.absent : REFUS.inconnue };
  // La clé a pu tomber pendant l'attente de la présence : relue juste avant d'agir.
  if (mur.cle() !== "on") return { ok: false, raison: REFUS.cle };
  const lu = commandeSchema.safeParse(brute);
  if (!lu.success) return { ok: false, raison: REFUS.incompris };
  const c = lu.data;
  const t = (o.now ?? Date.now)();
  recentes = recentes.filter((a) => t - a < 60_000);
  if (recentes.length >= LIMITE_PAR_MINUTE) return { ok: false, raison: REFUS.tropVite };
  recentes.push(t);
  const log = mur.log ?? (() => {});

  if (c.quoi === "vider") {
    const fait = mur.vider();
    log(`[mur] commande à distance : vider (${fait ? "fait" : "aucun mur"})`);
    return fait ? { ok: true, phrase: "Le mur est vidé : il revient à l'accueil." } : { ok: false, raison: REFUS.pasDeMur };
  }
  if (c.quoi === "eteindre_ecran" || c.quoi === "rallumer_ecran") {
    const fait = mur.ecran(c.quoi === "eteindre_ecran" ? "veille" : "on");
    log(`[mur] commande à distance : écran ${c.quoi === "eteindre_ecran" ? "éteint" : "rallumé"} (${fait ? "envoyé" : "aucun mur joignable"})`);
    if (!fait) return { ok: false, raison: REFUS.pasDeMur };
    return { ok: true, phrase: c.quoi === "eteindre_ecran" ? "J'éteins l'écran du mur." : "Je rallume l'écran du mur." };
  }

  if (c.quoi === "allumer_tablette" || c.quoi === "eteindre_tablette") {
    const allume = c.quoi === "allumer_tablette";
    const fait = mur.tablette?.(allume ? "on" : "off") ?? false;
    log(`[mur] commande à distance : tablette ${allume ? "rallumée" : "éteinte"} (${fait ? "envoyé" : "aucune tablette joignable"})`);
    if (!fait) return { ok: false, raison: "Aucune tablette appairée n'est joignable en ce moment." };
    return { ok: true, phrase: allume ? "Je rallume la tablette." : "J'éteins la tablette." };
  }

  const piece = c.quoi === "onglet" ? { type: "onglet" as TypePiece, ref: refOnglet(c) } : { type: c.type as TypePiece, ref: c.ref ?? {} };
  const phrase = c.quoi === "onglet" ? `J'ouvre ${NOMS_ONGLETS[c.onglet]} sur le mur.` : `Voici ${NOMS_PIECES[c.type]} sur le mur.`;
  const question = c.quoi === "onglet" ? `onglet ${NOMS_ONGLETS[c.onglet]}` : NOMS_PIECES[c.type];
  if (o.compositeurMur) {
    const r = await o.compositeurMur.montrer({ type: piece.type, ref: piece.ref }).catch(() => ({ error: "x" }));
    log(`[mur] commande à distance : ${piece.type} (${"error" in r ? "refusée" : "dans le tour"})`);
    return "error" in r ? { ok: false, raison: REFUS.echec } : { ok: true, phrase };
  }
  // Un onglet ne coûte rien ; une pièce peut appeler igor-geo (trajet, passages) : quotas du mur.
  if (c.quoi === "piece") {
    const refus = mur.admettre();
    if (refus) return { ok: false, raison: refus };
  }
  const r = await mur.publier(piece, phrase, question).catch(() => ({ ok: false as const, erreur: "exception" }));
  log(`[mur] commande à distance : ${piece.type} (${r.ok ? "publiée" : "en échec"})`);
  if (!r.ok) {
    if (c.quoi === "piece") mur.rendre();
    return { ok: false, raison: r.erreur === REFUS.pasDeMur ? REFUS.pasDeMur : REFUS.echec };
  }
  return { ok: true, phrase };
}

/** Le `ref` d'un onglet : la valeur, la période et le graphique seulement pour la Bourse. */
function refOnglet(c: { onglet: (typeof ONGLETS_MUR)[number]; valeur?: string; periode?: string; graphique?: string }): Record<string, string> {
  if (c.onglet !== "bourse") return { onglet: c.onglet };
  return { onglet: c.onglet, ...(c.valeur ? { valeur: c.valeur } : {}), ...(c.periode ? { periode: c.periode } : {}), ...(c.graphique ? { graphique: c.graphique } : {}) };
}
