/**
 * Le portefeuille de la Bourse (croquis 145 E, 19 décembre 2026) : des parts × un prix unitaire d'achat, par
 * valeur suivie. Réservé au propriétaire d'Igor (et aux administrateurs) : jamais à Home Assistant, à la
 * mémoire longue ni au journal (qui dit « portefeuille enregistré », jamais une valeur).
 * Au mur (croquis 193), il se lit seulement, clé présente et par le propriétaire d'Igor (mur/onglets.ts) ; jamais écrit de là.
 *
 * Gardé dans `bourse-portefeuille.json` (mode 600, `.tmp` puis renommage) à côté des données du site, et non dans
 * un réglage : un réglage passe dans l'environnement et la page « Réglages d'Igor ».
 *
 * Le total ne compte que les lignes dont le cours est connu et dans la devise principale (celle de la première
 * ligne cotée) ; les autres sont comptées dans `manquantes` (« sans 1 valeur »). Aucun arrondi ici.
 */
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export const LIGNES_MAX = 8;
export const PARTS_MAX = 1e9;
export const PRIX_MAX = 1e7;

export type LignePortefeuille = { valeur: string; parts: number; prixUnitaire: number };
export type CoursValeur = { cours: number; devise: string; variation: number | null };

export interface LigneCalculee extends LignePortefeuille {
  investi: number;
  valeurActuelle: number | null;
  plusValue: number | null;
  plusValuePct: number | null;
  jourPct: number | null;
  devise: string | null;
}
export interface Portefeuille {
  lignes: LigneCalculee[];
  total: { investi: number; valeur: number; plusValue: number; plusValuePct: number; jourPct: number | null } | null;
  manquantes: number;
  devise: string;
}

const nombre = (v: unknown, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max ? v : null;

/** La liste envoyée, lue strictement ; null si une seule ligne est fausse. */
export function portefeuilleValide(v: unknown, favoris: readonly string[]): LignePortefeuille[] | null {
  if (!Array.isArray(v) || v.length > LIGNES_MAX) return null;
  const vues = new Set<string>();
  const out: LignePortefeuille[] = [];
  for (const l of v) {
    if (!l || typeof l !== "object" || Array.isArray(l)) return null;
    const o = l as Record<string, unknown>;
    if (Object.keys(o).some((k) => !["valeur", "parts", "prixUnitaire"].includes(k))) return null;
    const valeur = typeof o.valeur === "string" ? o.valeur : "";
    const parts = nombre(o.parts, PARTS_MAX);
    const prixUnitaire = nombre(o.prixUnitaire, PRIX_MAX);
    if (!favoris.includes(valeur) || vues.has(valeur) || parts === null || prixUnitaire === null) return null;
    vues.add(valeur);
    out.push({ valeur, parts, prixUnitaire });
  }
  return out;
}

export function calculerPortefeuille(lignes: readonly LignePortefeuille[], cours: ReadonlyMap<string, CoursValeur>): Portefeuille {
  const devise = lignes.map((l) => cours.get(l.valeur)?.devise).find((d): d is string => !!d) ?? "EUR";
  let investi = 0, valeur = 0, hier = 0, sansVariation = false, comptees = 0, manquantes = 0;
  const calc = lignes.map((l): LigneCalculee => {
    const inv = l.parts * l.prixUnitaire;
    const c = cours.get(l.valeur);
    if (!c || !Number.isFinite(c.cours) || c.cours <= 0) {
      manquantes++;
      return { ...l, investi: inv, valeurActuelle: null, plusValue: null, plusValuePct: null, jourPct: null, devise: null };
    }
    const val = l.parts * c.cours;
    if (c.devise === devise) {
      comptees++;
      investi += inv;
      valeur += val;
      if (c.variation === null) sansVariation = true;
      else hier += val / (1 + c.variation / 100);
    } else manquantes++;
    return { ...l, investi: inv, valeurActuelle: val, plusValue: val - inv, plusValuePct: ((val - inv) / inv) * 100, jourPct: c.variation, devise: c.devise };
  });
  const total = comptees
    ? { investi, valeur, plusValue: valeur - investi, plusValuePct: ((valeur - investi) / investi) * 100, jourPct: sansVariation || hier <= 0 ? null : ((valeur - hier) / hier) * 100 }
    : null;
  return { lignes: calc, total, manquantes, devise };
}

/** Le fichier du portefeuille (un seul : celui du propriétaire d'Igor). */
export class PortefeuilleFichier {
  constructor(private readonly fichier: string) {}

  lire(): LignePortefeuille[] {
    if (!existsSync(this.fichier)) return [];
    try {
      const o = JSON.parse(readFileSync(this.fichier, "utf8")) as { v?: unknown; lignes?: unknown };
      if (o.v !== 1 || !Array.isArray(o.lignes)) return [];
      return portefeuilleValide(o.lignes, o.lignes.map((l) => (l as { valeur?: unknown })?.valeur).filter((x): x is string => typeof x === "string")) ?? [];
    } catch {
      return [];
    }
  }

  ecrire(lignes: LignePortefeuille[]): void {
    const tmp = `${this.fichier}.tmp`;
    writeFileSync(tmp, JSON.stringify({ v: 1, lignes }), { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, this.fichier);
  }
}
