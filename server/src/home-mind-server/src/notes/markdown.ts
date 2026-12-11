/**
 * Les notes d'Igor en Markdown (conception « notes » du 10 décembre 2026, croquis 92) : ce qui se
 * calcule sur le texte seul, sans magasin ni réseau.
 *
 *  - le titre d'une note, ses cases à cocher (`- [ ]` / `- [x]`, hors blocs de code) ;
 *  - la liste de courses : une note de sorte « liste », même Markdown, un titre `## Rayon` par rayon.
 *    Ses changements sont des OPÉRATIONS (`ajoute`, `coche`, `decoche`, `retire`, `vide_panier`) qui
 *    reconnaissent un élément par sa clé (sans casse, accents, articles, quantité ni pluriel simple) :
 *    rejouées dans n'importe quel ordre, celles de deux appareils hors ligne gardent tout ;
 *  - la dictée d'une liste (« deux litres de lait, des œufs et du pain ») ;
 *  - la lecture à voix haute (le Markdown changé en phrases).
 */

export const TITRE_MAX = 80;
/** Le plus long texte d'un élément de liste, et de sa quantité. */
export const ELEMENT_MAX = 120;
export const QUANTITE_MAX = 30;

const CASE = /^(\s*)([-*+]) \[( |x|X)\] (.*)$/;
const CLOTURE = /^\s*(```|~~~)/;
const TITRE = /^(#{1,6})\s+(.*)$/;

/** Les lignes, et pour chacune : est-elle dans un bloc de code ? */
function lignesDe(corps: string): { lignes: string[]; code: boolean[] } {
  const lignes = corps.split("\n");
  const code: boolean[] = [];
  let dedans = false;
  for (const l of lignes) {
    if (CLOTURE.test(l)) {
      code.push(true);
      dedans = !dedans;
    } else code.push(dedans);
  }
  return { lignes, code };
}

/** Le texte sans les marques en ligne de Markdown (gras, italique, code, liens). */
export function sansMarques(s: string): string {
  return s
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|\*|_|`|~~)/g, "")
    .trim();
}

/** Le titre : le premier « # … », sinon la première ligne non vide, sans marques ; 80 caractères au plus. */
export function titreDe(corps: string): string {
  const { lignes, code } = lignesDe(corps);
  const i = lignes.findIndex((l, n) => l.trim() !== "" && !code[n]);
  if (i < 0) return "";
  let l = lignes[i].trim();
  const t = TITRE.exec(l);
  if (t) l = t[2];
  else l = l.replace(/^([-*+] \[( |x|X)\] |[-*+] |> |\d+\. )/, "");
  return sansMarques(l).slice(0, TITRE_MAX);
}

/**
 * Le titre CHOISI (conception « titre des notes » du 11 décembre 2026, § 1) : la première ligne non vide
 * (hors bloc de code), quand c'est un titre de niveau 1 « # … » ; sinon "".
 */
export function titreChoisi(corps: string): string {
  const { lignes, code } = lignesDe(corps);
  const i = lignes.findIndex((l, n) => l.trim() !== "" && !code[n]);
  if (i < 0) return "";
  const t = /^#\s+(.*)$/.exec(lignes[i].trim());
  return t ? sansMarques(t[1]).slice(0, TITRE_MAX) : "";
}

/**
 * Le titre AFFICHÉ, une seule règle (même conception, § 2) : le titre choisi, sinon celui d'Igor
 * (`titre_ia`), sinon la première ligne (`titreDe`), sinon « Note ».
 */
export function titreAffiche(corps: string, titreIa: string | null | undefined): string {
  return titreChoisi(corps) || (titreIa ?? "").trim().slice(0, TITRE_MAX) || titreDe(corps) || "Note";
}

/** La longueur du texte sans marques (titres, puces, cases, citations, gras, liens) : le seuil du titre d'Igor. */
export function longueurTexte(corps: string): number {
  return corps
    .split("\n")
    .map((l) => sansMarques(l.trim().replace(/^(#{1,6}\s+|[-*+] \[( |x|X)\] |[-*+] |>\s?|\d+\. |```|~~~)/, "")))
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim().length;
}

export interface Case {
  ligne: number;
  coche: boolean;
  texte: string;
}

/** Les cases à cocher de la note, avec leur numéro de ligne (0 = la première). */
export function cases(corps: string): Case[] {
  const { lignes, code } = lignesDe(corps);
  const r: Case[] = [];
  lignes.forEach((l, n) => {
    const m = code[n] ? null : CASE.exec(l);
    if (m) r.push({ ligne: n, coche: m[3] !== " ", texte: m[4].trim() });
  });
  return r;
}

/** Coche ou décoche la case de la ligne donnée ; une ligne qui n'est pas une case lève une erreur. */
export function basculer(corps: string, ligne: number, coche: boolean): string {
  const { lignes, code } = lignesDe(corps);
  const m = Number.isInteger(ligne) && ligne >= 0 && ligne < lignes.length && !code[ligne] ? CASE.exec(lignes[ligne]) : null;
  if (!m) throw new Error("pas une case à cocher");
  lignes[ligne] = `${m[1]}${m[2]} [${coche ? "x" : " "}] ${m[4]}`;
  return lignes.join("\n");
}

/** Sans casse ni accents (œ et æ compris). */
export function plier(s: string): string {
  return s.replace(/œ/gi, "oe").replace(/æ/gi, "ae").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const ARTICLES = /^(?:(?:du|de la|des|le|la|les|un|une)\s+|(?:de l|l|d)['’]\s*)/i;
const NOMBRES: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12 };

/** La clé d'un élément : sans casse, accents, articles, quantité, parenthèses ni pluriel simple. */
export function cle(texte: string): string {
  let s = plier(texte).replace(/\([^)]*\)/g, " ").replace(/[’]/g, "'").trim();
  s = s.replace(/^(\d+(?:[.,]\d+)?|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze)\s+(?:(?:litres?|l|kilos?|kg|grammes?|g|paquets?|boites?|bouteilles?|pots?|tranches?)\s+)?(?:de\s+|d')?/, "");
  s = s.replace(ARTICLES, "");
  return s
    .replace(/[^a-z0-9' -]/g, " ")
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((m) => (m.length > 3 && /[sx]$/.test(m) ? m.slice(0, -1) : m))
    .join(" ");
}

/** Les rayons, devinés par une petite table de mots (à corriger par la personne). L'ordre compte : plusieurs mots d'abord. */
const RAYONS: Array<[string, string[]]> = [
  ["Fruits et légumes", ["pomme de terre", "haricot vert", "tomate", "pomme", "poire", "banane", "salade", "carotte", "oignon", "ail", "courgette", "poireau", "citron", "orange", "fraise", "raisin", "avocat", "concombre", "champignon", "epinard", "aubergine", "poivron", "kiwi", "clementine", "persil", "melon"]],
  ["Frais", ["creme fraiche", "lait", "beurre", "yaourt", "fromage", "creme", "oeuf", "jambon", "emmental", "comte", "mozzarella", "lardon", "saumon", "camembert", "chevre", "compote"]],
  ["Boulangerie", ["pain", "baguette", "brioche", "croissant", "biscotte"]],
  ["Boucherie et poisson", ["poulet", "boeuf", "steak", "viande", "porc", "saucisse", "poisson", "dinde", "veau", "agneau", "cabillaud", "thon"]],
  ["Épicerie", ["huile d'olive", "pate", "riz", "farine", "sucre", "sel", "poivre", "huile", "vinaigre", "cafe", "the", "chocolat", "confiture", "biscuit", "cereale", "conserve", "moutarde", "sauce", "lentille", "miel", "epice", "semoule", "levure", "mayonnaise", "ketchup"]],
  ["Boissons", ["eau", "jus", "vin", "biere", "soda", "sirop"]],
  ["Surgelés", ["surgele", "glace", "frite"]],
  ["Maison", ["liquide vaisselle", "papier toilette", "sac poubelle", "essuie tout", "eponge", "lessive", "savon", "dentifrice", "shampoing", "mouchoir", "ampoule", "pile", "adoucissant"]],
];
export const RAYON_DIVERS = "Divers";

export function rayonDe(texte: string): string {
  const k = ` ${cle(texte)} `;
  for (const [rayon, mots] of RAYONS) {
    if (mots.some((m) => k.includes(` ${cle(m)} `))) return rayon;
  }
  return RAYON_DIVERS;
}

/** Une ligne d'un seul tenant : sans retours, contrôles ni caractères invisibles, espaces réduits. */
export function uneLigne(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, " ").replace(/\s+/g, " ").trim();
}

const majuscule = (s: string) => (s ? s[0].toLocaleUpperCase("fr") + s.slice(1) : s);

export interface ElementDit {
  texte: string;
  quantite?: string;
}

const UNITES: Array<[RegExp, string]> = [[/^(litres?|l)$/i, "L"], [/^(kilos?|kg)$/i, "kg"], [/^(grammes?|g)$/i, "g"]];

/** Une phrase dictée pour une liste : coupée aux « et », virgules, points-virgules et retours ; articles retirés ; quantité gardée. */
export function decouperDictee(phrase: string): ElementDit[] {
  const r: ElementDit[] = [];
  for (const morceau of phrase.split(/\s*(?:,|;|\n|\bet\b)\s*/i)) {
    let s = uneLigne(morceau.replace(/[.!?]+$/, ""));
    if (!s) continue;
    let quantite: string | undefined;
    const q = /^(\d+(?:[.,]\d+)?|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze)\s+(?:(litres?|l|kilos?|kg|grammes?|g|paquets?|boîtes?|boites?|bouteilles?|pots?|tranches?)\s+)?(?:de\s+|d['’])?(.+)$/i.exec(s);
    if (q) {
      const nombre = /^\d/.test(q[1]) ? q[1].replace(",", ".") : String(NOMBRES[q[1].toLowerCase()]);
      const unite = q[2];
      if (unite) {
        const u = UNITES.find(([re]) => re.test(unite));
        quantite = `${nombre} ${u ? u[1] : unite.toLowerCase()}`;
        s = q[3];
      } else if (!/^une?$/i.test(q[1])) {
        quantite = `×${nombre}`;
        s = q[3];
      }
    }
    s = s.replace(ARTICLES, "").trim();
    if (!s) continue;
    r.push(quantite ? { texte: majuscule(s), quantite } : { texte: majuscule(s) });
  }
  return r;
}

export type OpListe =
  | { op: "ajoute"; texte: string; quantite?: string }
  | { op: "coche" | "decoche" | "retire"; texte: string }
  | { op: "vide_panier" };

export interface ResultatOps {
  corps: string;
  /** Les éléments nouveaux, tels qu'écrits. */
  ajoutes: string[];
  /** Les éléments demandés qui y étaient déjà (décochés, quantité mise à jour). */
  deja: string[];
  /** Les textes à cocher, décocher ou retirer qui ne correspondent à aucun élément. */
  inconnus: string[];
  /** Les textes refusés (vides ou trop longs). */
  refuses: string[];
}

const texteSansQuantite = (t: string) => t.replace(/\s*\([^)]*\)\s*$/, "").trim();

/** Applique des opérations de liste, dans l'ordre. */
export function appliquerOps(corps: string, ops: readonly OpListe[]): ResultatOps {
  const { lignes: brutes } = lignesDe(corps);
  const lignes = [...brutes];
  while (lignes.length && lignes[lignes.length - 1].trim() === "") lignes.pop();
  const r: ResultatOps = { corps, ajoutes: [], deja: [], inconnus: [], refuses: [] };

  const trouver = (k: string): number => {
    const { code } = lignesDe(lignes.join("\n"));
    return lignes.findIndex((l, n) => {
      const m = code[n] ? null : CASE.exec(l);
      return !!m && cle(m[4]) === k;
    });
  };
  const ecrire = (n: number, coche: boolean, texte?: string) => {
    const m = CASE.exec(lignes[n])!;
    lignes[n] = `${m[1]}${m[2]} [${coche ? "x" : " "}] ${texte ?? m[4]}`;
  };

  for (const op of ops) {
    if (op.op === "vide_panier") {
      const { code } = lignesDe(lignes.join("\n"));
      for (let n = lignes.length - 1; n >= 0; n--) {
        const m = code[n] ? null : CASE.exec(lignes[n]);
        if (m && m[3] !== " ") lignes.splice(n, 1);
      }
      continue;
    }
    const t = majuscule(uneLigne(op.texte).replace(ARTICLES, ""));
    if (!t || t.length > ELEMENT_MAX || !cle(t)) {
      r.refuses.push(op.texte.slice(0, 40));
      continue;
    }
    const k = cle(t);
    const n = trouver(k);
    if (op.op === "ajoute") {
      const q = op.quantite ? uneLigne(op.quantite).replace(/[()]/g, "").slice(0, QUANTITE_MAX) : "";
      if (n >= 0) {
        const actuel = CASE.exec(lignes[n])![4];
        const texte = q ? `${texteSansQuantite(actuel)} (${q})` : actuel;
        ecrire(n, false, texte);
        r.deja.push(texte);
        continue;
      }
      const texte = q ? `${texteSansQuantite(t)} (${q})` : t;
      const ligne = `- [ ] ${texte}`;
      const rayon = rayonDe(t);
      const titre = lignes.findIndex((l) => {
        const m = /^##\s+(.*)$/.exec(l);
        return !!m && cle(m[1]) === cle(rayon);
      });
      if (titre >= 0) {
        let fin = titre + 1;
        while (fin < lignes.length && !TITRE.test(lignes[fin])) fin++;
        let dernier = fin - 1;
        while (dernier > titre && lignes[dernier].trim() === "") dernier--;
        lignes.splice(dernier + 1, 0, ligne);
      } else {
        lignes.push("", `## ${rayon}`, ligne);
      }
      r.ajoutes.push(texte);
      continue;
    }
    if (n < 0) {
      r.inconnus.push(op.texte.slice(0, ELEMENT_MAX));
      continue;
    }
    if (op.op === "retire") lignes.splice(n, 1);
    else ecrire(n, op.op === "coche");
  }
  r.corps = lignes.join("\n") + "\n";
  return r;
}

/** La note en phrases, pour la lecture à voix haute : une entrée par titre, paragraphe, case ou puce ; le code n'est pas lu. */
export function versParole(corps: string): string[] {
  const { lignes, code } = lignesDe(corps);
  const r: string[] = [];
  let paragraphe: string[] = [];
  const point = (s: string) => (/[.!?…:]$/.test(s) ? s : `${s}.`);
  const fermer = () => {
    const s = sansMarques(paragraphe.join(" "));
    if (s) r.push(point(s));
    paragraphe = [];
  };
  lignes.forEach((l, n) => {
    if (code[n]) {
      fermer();
      return;
    }
    const t = l.trim();
    if (!t) return fermer();
    const titre = TITRE.exec(t);
    const c = CASE.exec(l);
    const puce = /^\s*(?:[-*+]|\d+\.)\s+(.*)$/.exec(l);
    if (titre || c || puce) {
      fermer();
      const s = sansMarques(titre ? titre[2] : c ? c[4] : puce![1]);
      if (s) r.push(c ? `${c[3] !== " " ? "Fait" : "À faire"} : ${point(s)}` : point(s));
      return;
    }
    paragraphe.push(t.replace(/^>\s*/, ""));
  });
  fermer();
  return r;
}
