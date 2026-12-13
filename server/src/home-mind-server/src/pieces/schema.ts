/**
 * Les pièces d'Igor : le format commun d'une réponse composée (contrat v1, docs/pieces-igor.md).
 *
 *   Composition = { v: 1, phrase ≤ 300, pieces: PieceIgor[] (3 au mur, 6 ailleurs), suite: Bouton[] ≤ 4, question?: id }
 *   PieceIgor   = { id: "p" + 10, type, sorte: native|composee|question, titre? ≤ 60, ref, donnees, boutons? ≤ 4, vit_jusqua?, cout? }
 *   Bouton      = { id, libelle ≤ 40, genre: action|demande|local|ouvrir, jeton?, texte? ≤ 200, cible? }
 *
 * `ref` est écrit par le modèle et relu ici, type par type (zod strict) ; `donnees` n'est écrit que par le
 * serveur (les résolveurs, pieces/resolveurs.ts). Un texte est toujours nettoyé (balises, invisibles) : les
 * écrans l'insèrent en texte, jamais en HTML. L'ancien nom `carte` est relu comme `vignette`.
 */
import { z } from "zod";

export const VERSION_PIECES = 1 as const;

/** Les types de la v1 : tous déclarés ; ceux qui n'ont pas encore de résolveur rendent « pas encore disponible ». */
export const TYPES_PIECES = [
  "meteo", "minuteur", "calculatrice", "tableau", "texte", "camera", "homelab", "graphique",
  "vignette", "explorer", "passages", "appareils", "commandes", "question", "formulaire", "graphique-valeurs",
  "musique", "bibliotheque", "enceintes", "morceau", "agenda", "taches", "courses", "page", "suivi", "recette",
] as const;
export type TypePiece = (typeof TYPES_PIECES)[number];

export const SORTES = ["native", "composee", "question"] as const;
export type Sorte = (typeof SORTES)[number];

export const GENRES_BOUTON = ["action", "demande", "local", "ouvrir"] as const;
export type GenreBouton = (typeof GENRES_BOUTON)[number];

export const ECRANS = ["mur", "fil", "telephone", "tablette"] as const;
export type Ecran = (typeof ECRANS)[number];

export const BORNES = {
  piecesMur: 3,
  piecesAilleurs: 6,
  suite: 4,
  boutonsParPiece: 4,
  phrase: 300,
  titre: 60,
  libelle: 40,
  texteDemande: 200,
  choixMin: 2,
  choixMax: 6,
  champs: 4,
  corps: 1500,
  lignes: 50,
  colonnes: 8,
  etapes: 30,
} as const;

/** La sorte d'un type : l'étiquette verte (native), turquoise (composée) ou ambre (question). */
export function sorteDe(type: TypePiece): Sorte {
  if (type === "question") return "question";
  if (["texte", "tableau", "graphique-valeurs", "formulaire", "recette", "suivi"].includes(type)) return "composee";
  return "native";
}

// Contrôles, formats (bidi, largeur nulle), séparateurs de ligne : jamais dans un texte d'une pièce.
const INVISIBLES = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\u2028\u2029\uFEFF]/g;

/** Un texte sûr à poser en `textContent` : sans balise ni invisible, espaces simples (les retours à la ligne gardés si `lignes`). */
export function propre(s: string, max: number, lignes = false): string {
  let t = s.replace(/<[^>]*>/g, "").replace(INVISIBLES, lignes ? " " : " ");
  t = lignes ? t.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n") : t.replace(/\s+/g, " ");
  return [...t.trim()].slice(0, max).join("").trim();
}

const texte = (max: number, lignes = false) => z.string().max(max * 4).transform((s) => propre(s, max, lignes));
const texteRempli = (max: number, lignes = false) => texte(max, lignes).pipe(z.string().min(1));

/** Les caractères de dessin (flèches, traits de boîte, formes) : une pièce qui en est faite n'est pas un texte. */
const DESSIN = /[←-⇿─-◿]/gu;

/** Vrai pour un texte fait surtout de caractères de dessin, ou qui porte un bloc de code (un plan ou une carte dessinés). */
export function estUnDessin(s: string): boolean {
  if (/```/.test(s)) return true;
  const n = (s.match(DESSIN) ?? []).length;
  const visibles = s.replace(/\s/g, "").length;
  return n >= 12 || (visibles > 0 && n / visibles > 0.15);
}

export const ENTITE = /^[a-z_]+\.[a-z0-9_]+$/;
const entite = z.string().max(120).regex(ENTITE);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const coupe = (n: number) => (v: unknown) => (Array.isArray(v) ? v.slice(0, n) : v);
const cellule = z.union([texte(200), z.number().finite()]);
/** Ce que la calculatrice accepte : chiffres, espaces, opérateurs, parenthèses, virgule et point. */
export const EXPRESSION = /^[0-9 +\-x×*/÷%(),.]{1,80}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const LIEU_METEO = z.union([z.literal("maison"), z.string().regex(/^zone\.[a-z0-9_]{1,60}$/), z.string().regex(UUID)]);

/** Le schéma de `ref`, type par type (strict : une clé inconnue refuse la pièce). */
export const REFS = {
  meteo: z.object({ lieu: LIEU_METEO.default("maison"), quand: z.union([z.enum(["maintenant", "demain"]), z.string().regex(DATE)]).optional() }).strict(),
  minuteur: z.object({ secondes: z.number().int().min(1).max(86400), nom: texteRempli(40).optional() }).strict(),
  calculatrice: z.object({ expression: z.string().regex(EXPRESSION).optional() }).strict(),
  tableau: z.object({
    titre: texte(120),
    colonnes: z.array(texte(60)).min(1).max(BORNES.colonnes),
    lignes: z.preprocess(coupe(BORNES.lignes), z.array(z.preprocess(coupe(BORNES.colonnes), z.array(cellule)))),
  }).strict(),
  texte: z.object({ titre: texteRempli(120).optional(), corps: texteRempli(BORNES.corps, true) }).strict(),
  camera: z.object({ entite: z.string().max(120).regex(/^camera\.[a-z0-9_]+$/) }).strict(),
  homelab: z.object({}).strict(),
  graphique: z.object({ entites: z.array(entite).min(1).max(4), heures: z.number().int().min(1).max(8760) }).strict(),
  vignette: z.object({ id: z.string().regex(/^c\d{1,3}$/) }).strict(),
  explorer: z.object({
    centre: z.union([z.literal("maison"), z.object({ recherche: texteRempli(100) }).strict(), z.object({ lieu: z.string().regex(/^[A-Za-z0-9_:.-]{1,80}$/) }).strict()]).default("maison"),
    calque: z.literal("transports").optional(),
  }).strict(),
  passages: z.object({ arret: z.union([z.literal("habituel"), z.string().regex(/^[A-Za-z0-9_:.-]{1,80}$/)]).default("habituel") }).strict(),
  appareils: z.object({
    piece: z.string().regex(/^[a-z0-9_]{1,60}$/).optional(),
    type: z.enum(["light", "cover", "media_player", "switch", "climate", "fan", "lock", "alarm_control_panel", "vacuum", "button", "scene"]).optional(),
    entites: z.array(entite).min(1).max(12).optional(),
  }).strict(),
  commandes: z.object({}).strict(),
  question: z.object({
    question: texteRempli(200),
    choix: z.array(z.object({ texte: texteRempli(60), detail: texte(80).optional(), valeur: texte(60).optional() }).strict()).min(BORNES.choixMin).max(BORNES.choixMax),
    multiple: z.boolean().optional(),
  }).strict(),
  formulaire: z.object({
    titre: texteRempli(60).optional(),
    champs: z.array(z.object({
      nom: z.string().regex(/^[a-z0-9_]{1,30}$/),
      libelle: texteRempli(60),
      genre: z.enum(["choix", "nombre", "tuiles"]),
      options: z.array(texteRempli(40)).min(2).max(8).optional(),
      min: z.number().finite().optional(),
      max: z.number().finite().optional(),
      pas: z.number().finite().positive().optional(),
      valeur: z.union([texte(40), z.number().finite()]).optional(),
    }).strict()).min(1).max(BORNES.champs),
    action: texteRempli(BORNES.libelle).optional(),
  }).strict(),
  "graphique-valeurs": z.object({
    type: z.enum(["line", "area", "bar", "stacked", "pie"]).default("bar"),
    title: texte(80).optional(),
    unit: texte(12).optional(),
    labels: z.preprocess(coupe(200), z.array(texte(40)).min(1)),
    series: z.preprocess(coupe(6), z.array(z.object({ name: texte(40).default(""), data: z.preprocess(coupe(200), z.array(z.number().finite().nullable())) }).strict()).min(1)),
  }).strict(),
  musique: z.object({ lecteur: z.string().regex(/^media_player\.[a-z0-9_]+$/).optional() }).strict(),
  bibliotheque: z.object({ onglet: z.enum(["pour-vous", "playlists", "favoris", "recents", "albums", "radios", "reconnues"]).optional(), recherche: texte(100).optional() }).strict(),
  enceintes: z.object({}).strict(),
  morceau: z.object({ reconnue: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(), deezer: z.string().regex(/^\d{1,15}$/).optional() }).strict(),
  agenda: z.object({ jour: z.union([z.enum(["aujourdhui", "demain"]), z.string().regex(DATE)]).optional() }).strict(),
  taches: z.object({ liste: texte(60).optional() }).strict(),
  courses: z.object({ liste: texte(60).optional() }).strict(),
  page: z.object({ url: z.string().max(2000).url().refine((u) => u.startsWith("https://"), "https seulement") }).strict(),
  suivi: z.object({ gabarit: texteRempli(500, true) }).strict(),
  recette: z.object({ titre: texteRempli(60).optional(), etapes: z.array(texteRempli(300)).min(1).max(BORNES.etapes) }).strict(),
} satisfies Record<TypePiece, z.ZodType>;

/** Le `ref` d'un type, relu ; undefined s'il est faux. Une pièce texte ou tableau faite de dessin est refusée. */
export function lireRef(type: TypePiece, ref: unknown): Record<string, unknown> | undefined {
  const r = REFS[type].safeParse(ref ?? {});
  if (!r.success) return undefined;
  const v = r.data as Record<string, unknown>;
  if (type === "texte" && estUnDessin(String(v.corps ?? ""))) return undefined;
  if (type === "tableau" && estUnDessin(JSON.stringify(v.lignes ?? []))) return undefined;
  return v;
}

const ID_PIECE = /^p[A-Za-z0-9]{10}$/;
const ID_BOUTON = /^b[A-Za-z0-9]{1,16}$/;
/** Un jeton d'action : 128 bits en base64url (22 caractères). */
export const JETON = /^[A-Za-z0-9_-]{22}$/;

const cibleSchema = z.record(z.string().regex(/^[a-z_]{1,20}$/), z.union([texte(200), z.number().finite(), z.boolean()]))
  .refine((o) => Object.keys(o).length <= 6, "6 clés au plus");

export const boutonSchema = z.object({
  id: z.string().regex(ID_BOUTON),
  libelle: texteRempli(BORNES.libelle),
  genre: z.enum(GENRES_BOUTON),
  jeton: z.string().regex(JETON).optional(),
  texte: texteRempli(BORNES.texteDemande).optional(),
  cible: cibleSchema.optional(),
}).strict().refine((b) => (b.genre === "action" ? !!b.jeton : true) && (b.genre === "demande" ? !!b.texte : true), "un ⚡ porte un jeton, un ✦ un texte");
export type Bouton = z.output<typeof boutonSchema>;

/** L'ancien nom `carte` (le plan de la toile avant la v1) est relu comme `vignette`. */
const typeLu = z.preprocess((t) => (t === "carte" ? "vignette" : t), z.enum(TYPES_PIECES));

export const pieceIgorSchema = z.object({
  id: z.string().regex(ID_PIECE),
  type: typeLu,
  sorte: z.enum(SORTES),
  titre: texteRempli(BORNES.titre).optional(),
  ref: z.record(z.string(), z.unknown()),
  donnees: z.record(z.string(), z.unknown()),
  boutons: z.array(boutonSchema).max(BORNES.boutonsParPiece).optional(),
  vit_jusqua: z.number().int().min(0).max(1e13).optional(),
  cout: z.object({ niveau: z.union([z.literal(1), z.literal(2)]), centimes: z.number().finite().min(0).max(1000) }).strict().optional(),
}).strict().superRefine((p, ctx) => {
  if (!lireRef(p.type, p.ref)) ctx.addIssue({ code: "custom", message: `ref invalide pour ${p.type}` });
});
export type PieceIgor = z.output<typeof pieceIgorSchema>;

export const compositionSchema = z.object({
  v: z.literal(VERSION_PIECES),
  phrase: texte(BORNES.phrase),
  pieces: z.array(pieceIgorSchema).max(BORNES.piecesAilleurs),
  suite: z.array(boutonSchema).max(BORNES.suite).default([]),
  question: z.string().regex(ID_PIECE).optional(),
}).strict().superRefine((c, ctx) => {
  if (c.question && !c.pieces.some((p) => p.id === c.question && p.type === "question")) ctx.addIssue({ code: "custom", message: "question : l'id d'une pièce question de la composition" });
});
export type Composition = z.output<typeof compositionSchema>;

/** Le nombre de pièces permis sur un écran. */
export const maxPieces = (ecran: Ecran | undefined): number => (ecran === "mur" ? BORNES.piecesMur : BORNES.piecesAilleurs);

/** Une composition relue pour un écran (le mur n'en garde que 3), ou undefined. */
export function lireComposition(brute: unknown, ecran?: Ecran): Composition | undefined {
  const r = compositionSchema.safeParse(brute);
  if (!r.success) return undefined;
  const c = r.data;
  const n = maxPieces(ecran);
  if (c.pieces.length <= n) return c;
  const pieces = c.pieces.slice(0, n);
  return { ...c, pieces, ...(c.question && pieces.some((p) => p.id === c.question) ? {} : { question: undefined }) };
}

/** Les types qu'un écran annonce (`X-Igor-Pieces: meteo,question,…`), connus seulement, 40 au plus. */
export function lireTypesAnnonces(entete: unknown): TypePiece[] {
  if (typeof entete !== "string" || entete.length > 1000) return [];
  const vus = new Set<TypePiece>();
  for (const brut of entete.split(",").slice(0, 40)) {
    const t = brut.trim().toLowerCase() === "carte" ? "vignette" : brut.trim().toLowerCase();
    if ((TYPES_PIECES as readonly string[]).includes(t)) vus.add(t as TypePiece);
  }
  return [...vus];
}
