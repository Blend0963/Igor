/**
 * Le réglage « Widget d'Igor » (`widget_sources`, contrat § 4.3), lu ligne par ligne :
 *
 *   entité [condition] [: alerte|savoir|loisirs] [# sujet]
 *
 * condition : `> n`, `< n`, `= état`, `!= état` ; absente, l'entité compte quand elle est « active »
 * (`on`, `open`, `playing`, `home`… ; pas `off`, `idle`, `standby`, `unavailable`, `unknown`).
 * Importance par défaut `savoir` (`loisirs` pour un `media_player`) ; sujet : un mot de 20
 * caractères au plus, par défaut `homelab` si l'id contient « homelab », `loisirs` pour un
 * `media_player`, sinon `maison`. Les lignes vides et celles qui commencent par `#` sont sautées ;
 * une ligne fausse est ignorée et son numéro rendu (le journal le dit). Pur.
 */
export const IMPORTANCES = ["alerte", "savoir", "loisirs"] as const;
export type Importance = (typeof IMPORTANCES)[number];
export const MAX_SOURCES = 40;

export interface Condition { op: ">" | "<" | "=" | "!="; valeur: number | string }
export interface SourceLigne { ligne: number; entite: string; condition?: Condition; importance: Importance; sujet: string }

const LIGNE = /^([a-z0-9_]+\.[a-z0-9_]+)(?:\s*(!=|=|>|<)\s*([^:#]*?))?\s*(?::\s*([a-z]+))?\s*(?:#\s*(.*?))?$/;
const SUJET = /^[\p{L}\p{N}_-]{1,20}$/u;
const NOMBRE = /^-?\d+(\.\d+)?$/;

/** Les états qui ne sont jamais « actifs ». */
const INACTIFS = new Set(["off", "idle", "standby", "unavailable", "unknown", "", "closed", "not_home", "paused", "none"]);

export function estActive(etat: string): boolean {
  return !INACTIFS.has(etat.trim().toLowerCase());
}

/** La condition de la ligne est-elle remplie par cet état ? Un état indisponible ne remplit jamais. */
export function remplie(s: SourceLigne, etat: string): boolean {
  const e = etat.trim().toLowerCase();
  if (e === "unavailable" || e === "unknown") return false;
  const c = s.condition;
  if (!c) return estActive(e);
  if (c.op === ">" || c.op === "<") {
    if (!NOMBRE.test(e)) return false;
    const x = Number(e);
    return c.op === ">" ? x > (c.valeur as number) : x < (c.valeur as number);
  }
  const v = String(c.valeur).toLowerCase();
  return c.op === "=" ? e === v : e !== v;
}

export function lireSources(texte: unknown): { sources: SourceLigne[]; invalides: number[] } {
  const sources: SourceLigne[] = [], invalides: number[] = [];
  if (typeof texte !== "string") return { sources, invalides };
  const lignes = texte.slice(0, 8000).split(/\r?\n/);
  lignes.forEach((brute, i) => {
    const l = brute.trim();
    if (!l || l.startsWith("#")) return;
    const m = LIGNE.exec(l);
    if (!m || sources.length >= MAX_SOURCES) {
      if (!m) invalides.push(i + 1);
      return;
    }
    const [, entite, op, valeurBrute, importance, sujetBrut] = m;
    const domaine = entite.split(".")[0];
    let condition: Condition | undefined;
    if (op) {
      const valeur = (valeurBrute ?? "").trim();
      if (!valeur || valeur.length > 60) return void invalides.push(i + 1);
      if (op === ">" || op === "<") {
        if (!NOMBRE.test(valeur)) return void invalides.push(i + 1);
        condition = { op, valeur: Number(valeur) };
      } else condition = { op: op as "=" | "!=", valeur };
    }
    if (importance !== undefined && !(IMPORTANCES as readonly string[]).includes(importance)) return void invalides.push(i + 1);
    let sujet: string;
    if (sujetBrut !== undefined) {
      const s = sujetBrut.trim().toLowerCase();
      if (!SUJET.test(s)) return void invalides.push(i + 1);
      sujet = s;
    } else sujet = entite.includes("homelab") ? "homelab" : domaine === "media_player" ? "loisirs" : "maison";
    sources.push({
      ligne: i + 1, entite, ...(condition ? { condition } : {}),
      importance: (importance as Importance | undefined) ?? (domaine === "media_player" ? "loisirs" : "savoir"),
      sujet,
    });
  });
  return { sources, invalides };
}
