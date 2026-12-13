/**
 * La toile du mur (croquis 89, plan du 12 décembre 2026, T6).
 *
 * Igor n'y dessine rien : il choisit et assemble des pièces natives déjà écrites.
 * - Niveau 1 : des demandes simples reconnues par des règles écrites (`reconnaitre`), sans
 *   modèle, gratuites (choix C3 ; le modèle local pourra remplacer cette fonction).
 * - Niveau 2 : un petit plan JSON écrit par le modèle (`TOILE_SYSTEM`), relu pièce par pièce
 *   (`parsePlan`) : une pièce fausse est retirée sans jeter les autres, au plus 3 pièces et
 *   50 lignes, aucun HTML, seulement des cartes du catalogue du rôle et des entités qu'il lit.
 * - `PlafondToile` : un nombre de compositions par jour (choix C4), remis à zéro à minuit,
 *   heure de Paris.
 * Tout texte venu du modèle est aussi inséré par la page en `textContent`, jamais en HTML.
 */
import { z } from "zod";
import type { SceneCard } from "./scene.js";
import { VOUVOIEMENT } from "../llm/vouvoiement.js";

export const PIECES = ["carte", "meteo", "calculatrice", "minuteur", "homelab", "camera", "tableau", "graphique", "texte"] as const;

export const MAX_PIECES = 3;
export const MAX_LIGNES = 50;
export const MAX_COLONNES = 8;
export const MAX_PHRASE = 300;
export const MAX_CORPS = 1500;
export const MAX_ECRAN = 1200;
/** Le coût estimé d'une composition (choix C4) : une estimation, pas une mesure. */
export const CENTIMES_PAR_COMPOSITION = 0.2;

/** Ce que la calculatrice accepte : chiffres, espaces, opérateurs, parenthèses, virgule et point. */
export const EXPRESSION = /^[0-9 +\-x×*/÷%(),.]{1,80}$/;
const ENTITE = /^[a-z_]+\.[a-z0-9_]+$/;

/** Retire les balises, les caractères de contrôle et les espaces en trop. */
function net(s: string): string {
  return s
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F​-‏‪-‮⁦-⁩]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

const texte = (max: number) => z.string().transform((s) => net(s).slice(0, max));
const texteRempli = (max: number) => texte(max).pipe(z.string().min(1));
const coupe = (n: number) => (v: unknown) => (Array.isArray(v) ? v.slice(0, n) : v);
const cellule = z.union([texte(200), z.number().finite()]);

export const pieceSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("carte"), id: z.string().regex(/^c\d{1,3}$/) }),
  z.object({ type: z.literal("meteo") }),
  z.object({ type: z.literal("calculatrice"), expression: z.string().regex(EXPRESSION).optional() }),
  z.object({ type: z.literal("minuteur"), secondes: z.number().int().min(1).max(86400), nom: texteRempli(40).optional() }),
  z.object({ type: z.literal("homelab") }),
  z.object({ type: z.literal("camera"), entite: z.string().max(120).regex(/^camera\.[a-z0-9_]+$/) }),
  z.object({
    type: z.literal("tableau"),
    titre: texte(120),
    colonnes: z.array(texte(60)).min(1).max(MAX_COLONNES),
    lignes: z.preprocess(coupe(MAX_LIGNES), z.array(z.preprocess(coupe(MAX_COLONNES), z.array(cellule)))),
  }),
  z.object({ type: z.literal("graphique"), entites: z.array(z.string().max(120).regex(ENTITE)).min(1).max(4), heures: z.number().int().min(1).max(8760) }),
  z.object({ type: z.literal("texte"), titre: texteRempli(120).optional(), corps: texteRempli(MAX_CORPS) }),
]);

export type Piece = z.infer<typeof pieceSchema>;

export interface Plan {
  phrase: string;
  pieces: Piece[];
  niveau: 1 | 2;
  raison: string;
}

export const RAISON_NIVEAU1 = "reconnu sans le modèle";
export const RAISON_NIVEAU2 = "composé par Igor";
export const RAISON_PLAFOND = "plafond du jour atteint";
export const RAISON_ILLISIBLE = "composition illisible";

/** Sans accents ni casse, apostrophes droites, espaces simples. */
export function normaliser(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function duree(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return [h ? `${h} h` : "", m ? `${m} min` : "", r ? `${r} s` : ""].filter(Boolean).join(" ");
}

const UNITES: Array<[RegExp, number]> = [
  [/^(heures?|h)$/, 3600],
  [/^(minutes?|min|mn)$/, 60],
  [/^(secondes?|sec|s)$/, 1],
];

function nomDuMinuteur(question: string): string | undefined {
  const o = question.normalize("NFC").toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
  const avant = /minuteur (?!de\b|d'|pour\b)(\p{L}[\p{L}' -]*?) (?:de |d')?\d/u.exec(o);
  const apres = /\bpour (?:le |la |les |l'|un |une |des |du )?(\p{L}[\p{L}' -]{0,38}?)\s*[?.!]*$/u.exec(o);
  const nom = net((avant?.[1] ?? apres?.[1] ?? "").trim()).slice(0, 40);
  return nom || undefined;
}

function niveau1(phrase: string, piece: Piece): Plan {
  return { phrase, pieces: [piece], niveau: 1, raison: RAISON_NIVEAU1 };
}

/**
 * Le niveau 1 : des règles écrites, sans accents ni casse. `cameras` : les caméras que le
 * rôle lit (« la caméra » n'est reconnue que s'il n'y en a qu'une). Une demande longue ou
 * composée (« … et … ») va au niveau 2.
 */
export function reconnaitre(question: string, cameras: readonly string[] = []): Plan | undefined {
  const n = normaliser(question);
  if (!n || n.length > 120 || /\bet\b/.test(n)) return undefined;

  if (/\bminuteu?r\b|\bminuterie\b/.test(n)) {
    let secondes = 0;
    for (const m of n.matchAll(/(\d+(?:[.,]\d+)?) ?(heures?|h|minutes?|min|mn|secondes?|sec|s)\b/g)) {
      const facteur = UNITES.find(([re]) => re.test(m[2]))?.[1] ?? 0;
      secondes += Number(m[1].replace(",", ".")) * facteur;
    }
    secondes = Math.round(secondes);
    if (secondes < 1 || secondes > 86400) return undefined;
    const nom = nomDuMinuteur(question);
    return niveau1(`Voici le minuteur de ${duree(secondes)}${nom ? ` (« ${nom} »)` : ""}.`, { type: "minuteur", secondes, ...(nom ? { nom } : {}) });
  }

  const calcul = /\bcombien (?:font|fait|ca fait) (.+)$/.exec(n);
  if (calcul) {
    const expression = calcul[1].replace(/[?=!]+$/, "").trim();
    if (!EXPRESSION.test(expression) || !/\d/.test(expression)) return undefined;
    return niveau1("Voici le calcul.", { type: "calculatrice", expression });
  }
  if (/\bcalculatrice\b|\bcalculette\b/.test(n)) return niveau1("Voici la calculatrice.", { type: "calculatrice" });

  if (/\bmeteo\b/.test(n) || /\bquel temps\b(?! (?:de|pour|faut|met|il faut)\b)/.test(n)) return niveau1("Voici la météo.", { type: "meteo" });

  if (/\bhome ?lab\b|\bles machines\b|\bles serveurs\b/.test(n)) return niveau1("Voici le home lab.", { type: "homelab" });

  if (/\bcameras?\b/.test(n)) {
    if (cameras.length !== 1) return undefined;
    return niveau1("Voici la caméra.", { type: "camera", entite: cameras[0] });
  }
  return undefined;
}

export const TOILE_SYSTEM = [
  "Tu composes l'écran du mur de la maison pendant qu'Igor, l'assistant, répond.",
  "On te donne la demande, la réponse d'Igor, le résumé de l'écran actuel et la liste des cartes disponibles (un identifiant, puis ce que la carte montre).",
  'Réponds uniquement par un objet JSON : {"phrase": "…", "pieces": [ … ]}.',
  `phrase : une phrase courte (${MAX_PHRASE} caractères au plus) qui dit ce que montre l'écran.`,
  `Au plus ${MAX_PIECES} pièces, la plus utile d'abord. Les types permis, et rien d'autre :`,
  '- carte : {"type":"carte","id":"c3"}, une carte de la liste ;',
  '- meteo : {"type":"meteo"} ;',
  '- calculatrice : {"type":"calculatrice","expression":"1450 x 12"}, expression facultative, chiffres et opérateurs seulement ;',
  '- minuteur : {"type":"minuteur","secondes":600,"nom":"gratin"} ;',
  '- homelab : {"type":"homelab"}, les machines de la maison ;',
  '- camera : {"type":"camera","entite":"camera.x"} ;',
  `- tableau : {"type":"tableau","titre":"…","colonnes":["…"],"lignes":[["…",1]]}, ${MAX_COLONNES} colonnes et ${MAX_LIGNES} lignes au plus ;`,
  '- graphique : {"type":"graphique","entites":["sensor.x"],"heures":24}, 4 entités au plus ;',
  `- texte : {"type":"texte","titre":"…","corps":"…"}, ${MAX_CORPS} caractères au plus.`,
  "N'invente jamais un chiffre ni une donnée de la maison : les mesures viennent des entités, par une carte ou un graphique ; un tableau ou un texte ne reprend que ce que dit la réponse d'Igor.",
  "Aucune balise HTML, aucun lien, aucun script.",
  'Si rien d\'utile n\'est à montrer, réponds {"phrase": "…", "pieces": []}.',
  VOUVOIEMENT,
].join("\n");

export function toileQuestion(question: string, reponse: string, ecran: string, catalogue: readonly SceneCard[]): string {
  return [
    `Demande : ${question.slice(0, 500)}`,
    `Réponse d'Igor : ${reponse.slice(0, 800)}`,
    `Écran : ${ecran.slice(0, MAX_ECRAN) || "(vide)"}`,
    "",
    "Cartes :",
    ...catalogue.map((c) => `${c.id} — ${c.label}`),
  ].join("\n");
}

/** Le premier objet JSON du texte : de la première « { » à l'accolade qui la ferme. */
function premierObjet(t: string): unknown {
  const debut = t.indexOf("{");
  if (debut < 0) return undefined;
  let profondeur = 0;
  let chaine = false;
  let echappe = false;
  for (let i = debut; i < t.length; i++) {
    const c = t[i];
    if (chaine) {
      if (echappe) echappe = false;
      else if (c === "\\") echappe = true;
      else if (c === '"') chaine = false;
      continue;
    }
    if (c === '"') chaine = true;
    else if (c === "{") profondeur++;
    else if (c === "}" && --profondeur === 0) {
      try {
        return JSON.parse(t.slice(debut, i + 1));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** Une pièce valide ET permise au rôle : carte du catalogue, entités lisibles. */
export function pieceValide(brute: unknown, permis: { cartes: readonly SceneCard[]; lisible: (id: string) => boolean }): Piece | undefined {
  const r = pieceSchema.safeParse(brute);
  if (!r.success) return undefined;
  const p = r.data;
  if (p.type === "carte" && !permis.cartes.some((c) => c.id === p.id)) return undefined;
  if (p.type === "camera" && !permis.lisible(p.entite)) return undefined;
  if (p.type === "graphique" && !p.entites.every((e) => permis.lisible(e))) return undefined;
  return p;
}

/** Le plan du modèle, nettoyé ; undefined si le texte ne porte aucun objet JSON lisible. */
export function parsePlan(texteModele: string | undefined, permis: { cartes: readonly SceneCard[]; lisible: (id: string) => boolean }): Plan | undefined {
  const brut = premierObjet(texteModele ?? "");
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return undefined;
  const o = brut as { phrase?: unknown; pieces?: unknown };
  const pieces: Piece[] = [];
  // On ne lit pas plus de 20 pièces, et on en garde 3.
  for (const p of Array.isArray(o.pieces) ? o.pieces.slice(0, 20) : []) {
    const v = pieceValide(p, permis);
    if (v) pieces.push(v);
    if (pieces.length >= MAX_PIECES) break;
  }
  const phrase = typeof o.phrase === "string" ? net(o.phrase).slice(0, MAX_PHRASE) : "";
  return { phrase, pieces, niveau: 2, raison: RAISON_NIVEAU2 };
}

/** La date du jour à Paris (AAAA-MM-JJ). */
function jourDeParis(t: number): string {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
}

/** Le plafond des compositions du jour (niveau 2), remis à zéro à minuit, heure de Paris. */
export class PlafondToile {
  private jour = "";
  private n = 0;

  constructor(
    readonly parJour = 200,
    private readonly now: () => number = Date.now
  ) {}

  private aJour(): void {
    const j = jourDeParis(this.now());
    if (j !== this.jour) {
      this.jour = j;
      this.n = 0;
    }
  }

  /** Prend une composition ; faux si le plafond du jour est atteint. */
  prendre(): boolean {
    this.aJour();
    if (this.n >= this.parJour) return false;
    this.n++;
    return true;
  }

  /** Rend une composition prise pour rien (un autre plafond a refusé ensuite). */
  rendre(): void {
    this.aJour();
    if (this.n > 0) this.n--;
  }

  compte(): number {
    this.aJour();
    return this.n;
  }
}
