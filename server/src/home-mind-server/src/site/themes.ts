/**
 * Le thème de carte (croquis 75), côté site : le même format et la même
 * vérification stricte que `igor_geo/themes.py`, pour refuser un import dangereux
 * AVANT de le relayer à igor-geo (qui garde, versionne et traduit). Le site ne
 * stocke rien lui-même : il garde-fou et relaie (`/site/geo/themes…`).
 *
 * Un thème ne contient QUE des couleurs (#hex ou rgb()/rgba()), des nombres
 * bornés et deux polices connues (Barlow, Rubik), en deux variantes réglées à la
 * main (« nuit », « jour »), sur deux bases (« igor », « standard »). Aucune URL,
 * aucun script, aucune expression : la seule surface d'attaque est la valeur
 * d'une couleur, vérifiée par une liste fermée. Les couches inconnues (clés qu'une
 * version future ajouterait) sont ignorées en le disant ; toute section inconnue
 * est refusée.
 *
 * Module pur (aucun express, aucun réseau) : il se teste seul.
 */

export const THEME_V = 1;
export const NOM_MAX = 60;
export const VARIANTES = ["nuit", "jour"] as const;
export type Variante = (typeof VARIANTES)[number];
/** L'usage d'un thème (facultatif) : ce que la carte allume avec lui (Randonnée : sentiers, relief, courbes). */
export const USAGES = ["conduite", "ville", "randonnee", "transports"] as const;
export type Usage = (typeof USAGES)[number];

export const FOND_COULEURS = new Set([
  "bg", "earth", "water", "water2", "park", "grass", "wood", "field", "sand",
  "urban", "bld", "bld2", "hw", "hwcase", "hwfar", "major", "minor", "path",
  "case", "rail", "city", "cityhalo", "region", "quarter", "wlabel", "glabel",
  "halo", "border",
]);
export const OVERLAY_COULEURS = new Set(["trace", "trace_case", "position", "position_halo", "radar", "pin"]);
export const COULEURS_IGOR = new Set([...FOND_COULEURS, ...OVERLAY_COULEURS]);

export const TAILLES_FOND: Record<string, [number, number]> = {
  batiments_opacite: [0.3, 1.0], batiments_hauteur: [0.0, 3.0],
  nom_ville: [8, 32], nom_quartier: [6, 24], nom_eau: [6, 24], nom_region: [8, 40], halo_px: [0, 4],
};
export const TAILLES_OVERLAY: Record<string, [number, number]> = {
  trace_px: [2, 16], position_px: [6, 40], radar_px: [6, 40],
};
export const TAILLES_IGOR: Record<string, [number, number]> = { ...TAILLES_FOND, ...TAILLES_OVERLAY };

const FAMILLES = new Set(["barlow", "rubik"]);
const GRAISSES = new Set([300, 400, 500, 600, 700]);
const POLICES_SLOTS = new Set(["noms_villes", "noms_quartiers", "noms_eau", "noms_vert", "noms_region"]);

const STANDARD_ENUMS: Record<string, readonly string[]> = {
  lightPreset: ["dawn", "day", "dusk", "night"],
  theme: ["default", "faded", "monochrome"],
};
const STANDARD_BOOLS = new Set([
  "show3dObjects", "showPlaceLabels", "showRoadLabels",
  "showPointOfInterestLabels", "showTransitLabels", "showPedestrianRoads",
]);
const STANDARD_COULEURS = new Set([
  "colorMotorways", "colorRoads", "colorTrunks", "colorPlaceLabels",
  "colorRoadLabels", "colorWater", "colorGreenspace", "colorAdminBoundaries",
  "colorBuildingHighlight", "colorBuildingSelect",
]);

const COULEUR_RE = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGBA_RE = /^rgba?\(([^()]{1,64})\)$/;

export class ThemeRefused extends Error {}

export interface Police { famille: string; graisse: number; }
export interface Theme {
  v: number;
  nom: string;
  base: "igor" | "standard";
  variantes: Record<Variante, Record<string, unknown>>;
  usage?: Usage;
}

function estNombre(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}
function estObjet(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function verifierCouleur(v: unknown, quoi: string): string {
  if (typeof v !== "string" || v.length > 64) throw new ThemeRefused(`${quoi} : une couleur doit être un texte court`);
  const s = v.trim();
  if (COULEUR_RE.test(s)) return s;
  const m = RGBA_RE.exec(s);
  if (m) {
    const parts = m[1].split(",").map((p) => p.trim());
    if (parts.length === 3 || parts.length === 4) {
      const nums = parts.map((p) => Number(p));
      if (nums.every((n) => Number.isFinite(n))) {
        const rgbOk = nums.slice(0, 3).every((n) => n >= 0 && n <= 255);
        const aOk = nums.length === 3 || (nums[3] >= 0 && nums[3] <= 1);
        if (rgbOk && aOk) return s;
      }
    }
  }
  throw new ThemeRefused(`${quoi} : couleur non reconnue (seuls #hex et rgb()/rgba() sont acceptés)`);
}

export function verifierNombre(v: unknown, bornes: [number, number], quoi: string): number {
  if (!estNombre(v)) throw new ThemeRefused(`${quoi} : un nombre est attendu`);
  const [lo, hi] = bornes;
  if (v < lo || v > hi) throw new ThemeRefused(`${quoi} : hors bornes (${lo} à ${hi})`);
  return Math.round(v * 1e4) / 1e4;
}

function verifierPolice(v: unknown, quoi: string): Police {
  if (!estObjet(v)) throw new ThemeRefused(`${quoi} : une police s'écrit {famille, graisse}`);
  for (const k of Object.keys(v)) if (k !== "famille" && k !== "graisse") throw new ThemeRefused(`${quoi} : police refusée`);
  const fam = v.famille;
  if (typeof fam !== "string" || !FAMILLES.has(fam)) throw new ThemeRefused(`${quoi} : famille inconnue (barlow ou rubik)`);
  const gr = v.graisse ?? 400;
  if (typeof gr !== "number" || !GRAISSES.has(gr)) throw new ThemeRefused(`${quoi} : graisse hors de la liste (300 à 700)`);
  return { famille: fam, graisse: gr };
}

function texteUneLigne(v: unknown, most: number, quoi: string): string {
  if (typeof v !== "string") throw new ThemeRefused(`${quoi} : un texte est attendu`);
  const s = v.split(/\s+/).filter(Boolean).join(" ");
  const invisible = [...s].some((ch) => {
    const n = ch.codePointAt(0)!;
    return n < 0x20 || (n >= 0x7f && n <= 0x9f) || n === 0x2028 || n === 0x2029;
  });
  if (!s || s.length > most || invisible) throw new ThemeRefused(`${quoi} : texte refusé`);
  return s;
}

function couleurs(brut: unknown, permis: Set<string>, quoi: string, notices: string[]): Record<string, string> {
  if (!estObjet(brut)) throw new ThemeRefused(`${quoi} : les couleurs forment un objet`);
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(brut)) {
    if (!permis.has(k)) { notices.push(`couche de couleur inconnue ignorée : ${quoi}.${k}`); continue; }
    out[k] = verifierCouleur(val, `${quoi}.${k}`);
  }
  return out;
}

function tailles(brut: unknown, permis: Record<string, [number, number]>, quoi: string, notices: string[]): Record<string, number> {
  if (!estObjet(brut)) throw new ThemeRefused(`${quoi} : les tailles forment un objet`);
  const out: Record<string, number> = {};
  for (const [k, val] of Object.entries(brut)) {
    if (!(k in permis)) { notices.push(`taille inconnue ignorée : ${quoi}.${k}`); continue; }
    out[k] = verifierNombre(val, permis[k], `${quoi}.${k}`);
  }
  return out;
}

function polices(brut: unknown, quoi: string, notices: string[]): Record<string, Police> {
  if (!estObjet(brut)) throw new ThemeRefused(`${quoi} : les polices forment un objet`);
  const out: Record<string, Police> = {};
  for (const [k, val] of Object.entries(brut)) {
    if (!POLICES_SLOTS.has(k)) { notices.push(`police inconnue ignorée : ${quoi}.${k}`); continue; }
    out[k] = verifierPolice(val, `${quoi}.${k}`);
  }
  return out;
}

function standard(brut: unknown, quoi: string, notices: string[]): Record<string, unknown> {
  if (!estObjet(brut)) throw new ThemeRefused(`${quoi} : les propriétés de Standard forment un objet`);
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(brut)) {
    if (k in STANDARD_ENUMS) {
      if (typeof val !== "string" || !STANDARD_ENUMS[k].includes(val)) throw new ThemeRefused(`${quoi}.${k} : valeur hors de la liste`);
      out[k] = val;
    } else if (STANDARD_BOOLS.has(k)) {
      if (typeof val !== "boolean") throw new ThemeRefused(`${quoi}.${k} : vrai ou faux`);
      out[k] = val;
    } else if (STANDARD_COULEURS.has(k)) {
      out[k] = verifierCouleur(val, `${quoi}.${k}`);
    } else {
      notices.push(`propriété Standard inconnue ignorée : ${quoi}.${k}`);
    }
  }
  return out;
}

function sansAutresCles(brut: unknown, permis: string[], quoi: string): Record<string, unknown> {
  if (!estObjet(brut)) throw new ThemeRefused(`${quoi} : un objet est attendu`);
  for (const k of Object.keys(brut)) if (!permis.includes(k)) throw new ThemeRefused(`${quoi} : clé inconnue (${k})`);
  return brut;
}

function varianteIgor(brut: unknown, quoi: string, notices: string[]): Record<string, unknown> {
  const o = sansAutresCles(brut, ["couleurs", "tailles", "polices"], quoi);
  return {
    couleurs: couleurs(o.couleurs ?? {}, COULEURS_IGOR, `${quoi}.couleurs`, notices),
    tailles: tailles(o.tailles ?? {}, TAILLES_IGOR, `${quoi}.tailles`, notices),
    polices: polices(o.polices ?? {}, `${quoi}.polices`, notices),
  };
}

function varianteStandard(brut: unknown, quoi: string, notices: string[]): Record<string, unknown> {
  const o = sansAutresCles(brut, ["standard", "igor"], quoi);
  const igor = sansAutresCles(o.igor ?? {}, ["couleurs", "tailles"], `${quoi}.igor`);
  return {
    standard: standard(o.standard ?? {}, `${quoi}.standard`, notices),
    igor: {
      couleurs: couleurs(igor.couleurs ?? {}, OVERLAY_COULEURS, `${quoi}.igor.couleurs`, notices),
      tailles: tailles(igor.tailles ?? {}, TAILLES_OVERLAY, `${quoi}.igor.tailles`, notices),
    },
  };
}

/** Le thème vérifié (nettoyé) et la liste des couches ignorées ; ThemeRefused sinon. */
export function verifierTheme(brut: unknown): { theme: Theme; notices: string[] } {
  const notices: string[] = [];
  const o = sansAutresCles(brut, ["v", "nom", "base", "variantes", "usage"], "thème");
  if (o.v !== THEME_V) throw new ThemeRefused("thème refusé : version du format inconnue");
  if (o.base !== "igor" && o.base !== "standard") throw new ThemeRefused("thème refusé : base inconnue (igor ou standard)");
  const nom = texteUneLigne(o.nom, NOM_MAX, "nom");
  const variantes = o.variantes;
  if (!estObjet(variantes) || Object.keys(variantes).sort().join(",") !== "jour,nuit") {
    throw new ThemeRefused("thème refusé : il faut exactement deux variantes (nuit, jour)");
  }
  const une = o.base === "igor" ? varianteIgor : varianteStandard;
  const out: Record<Variante, Record<string, unknown>> = {
    nuit: une(variantes.nuit, "variantes.nuit", notices),
    jour: une(variantes.jour, "variantes.jour", notices),
  };
  const theme: Theme = { v: THEME_V, nom, base: o.base, variantes: out };
  if ("usage" in o) {
    if (typeof o.usage !== "string" || !(USAGES as readonly string[]).includes(o.usage)) {
      throw new ThemeRefused("thème refusé : usage inconnu (conduite, ville, randonnee ou transports)");
    }
    theme.usage = o.usage as Usage;
  }
  return { theme, notices };
}

/** Garde au plus `max` versions, la plus récente d'abord (côté site : avant de relayer). */
export function bornerVersions<T>(versions: T[], max = 10): T[] {
  return versions.slice(0, max);
}

// ----- contrôle de lisibilité (WCAG + OKLab), pour AVERTIR seulement -----
function rgb(c: string): [number, number, number] {
  const m = RGBA_RE.exec(c.trim());
  if (m) { const p = m[1].split(",").map((x) => Number(x.trim())); return [p[0], p[1], p[2]]; }
  let h = c.trim().replace(/^#/, "");
  if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split("").map((ch) => ch + ch).join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function lin(c: number): number { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
function luminance(c: string): number { const [r, g, b] = rgb(c).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }

export function contraste(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b), hi = Math.max(la, lb), lo = Math.min(la, lb);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 1e3) / 1e3;
}
function oklabAB(c: string): [number, number] {
  const [R, G, B] = rgb(c).map(lin);
  const l = 0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B;
  const m = 0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B;
  const s = 0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B;
  const l_ = Math.cbrt(l), m_ = Math.cbrt(m), s_ = Math.cbrt(s);
  return [1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_, 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_];
}
export function ecartTeinte(a: string, b: string): number {
  const [a1, b1] = oklabAB(a), [a2, b2] = oklabAB(b);
  return Math.round(Math.hypot(a1 - a2, b1 - b2) * 1e3) / 1e3;
}

// Trois niveaux, comme la maquette (croquis 75) : 2 « lisible », 1 « limite » (on
// avertit), 0 « illisible en roulant » (on avertit fort). On n'agit jamais.
export const MOTS = ["illisible en roulant", "limite", "lisible"] as const;
function niveauLigne(clarte: number, teinte: number): number {
  if (clarte >= 3 || teinte >= 0.15) return 2;
  if (clarte >= 1.8 || teinte >= 0.08) return 1;
  return 0;
}
function niveauTexte(clarte: number): number { return clarte >= 4.5 ? 2 : clarte >= 3 ? 1 : 0; }

export interface Controle { nom: string; niveau: number; ok: boolean; clarte?: number; teinte?: number; px?: number; seuil: number; par_lisere?: boolean; texte?: boolean; }
export interface ControleVariante { lisible: boolean; niveau: number; mot: string; variante: Variante; controles: Controle[]; limites: string[]; }

function distingue(avant: string, fond: string, seuil: number): Omit<Controle, "nom"> {
  const c = contraste(avant, fond), t = ecartTeinte(avant, fond), n = niveauLigne(c, t);
  return { clarte: c, teinte: t, niveau: n, ok: n === 2, seuil };
}

/** Comme Python : juge le tracé, la position, les noms, les radars ; n'agit jamais, avertit. */
export function controleLisibilite(theme: Theme, variante: Variante): ControleVariante {
  const v = theme.variantes[variante];
  let c: Record<string, string>;
  let tails: Record<string, number>;
  if (theme.base === "igor") {
    c = { ...(v.couleurs as Record<string, string>) };
    tails = { ...(v.tailles as Record<string, number>) };
  } else {
    const igor = v.igor as { couleurs: Record<string, string>; tailles: Record<string, number> };
    const std = v.standard as Record<string, string>;
    c = { ...igor.couleurs };
    tails = { ...igor.tailles };
    if (!("major" in c)) c.major = std.colorRoads ?? "#808080";
    if (!("earth" in c)) c.earth = std.colorGreenspace ?? std.colorWater ?? "#404040";
    if (!("city" in c)) c.city = std.colorPlaceLabels ?? "#ffffff";
    if (!("halo" in c)) c.halo = "#000000";
  }
  const route = c.major ?? c.minor ?? "#808080";
  const sol = c.earth ?? c.bg ?? "#404040";
  const trace = c.trace ?? "#6CC4F5";
  const traceBord = c.trace_case;
  const controles: Controle[] = [];

  const ajoute = (nom: string, avant: string, fond: string, seuil: number): void => {
    let d: Controle = { nom, ...distingue(avant, fond, seuil) };
    if (nom.startsWith("tracé") && traceBord) {
      const d2 = distingue(traceBord, fond, seuil);
      if (d2.niveau > d.niveau) d = { nom, ...d2, par_lisere: true };
    }
    controles.push(d);
  };
  ajoute("tracé / routes", trace, route, 3);
  ajoute("tracé / sol", trace, sol, 3);
  ajoute("position / routes", c.position ?? "#E0372F", route, 3);
  // Les radars sont posés sur le fond : on les juge sur le sol (comme la maquette).
  ajoute("radars", c.radar ?? "#E0372F", sol, 3);
  const halo = c.halo ?? "#000000";
  for (const [nomC, cle, cleHalo] of [["noms des lieux", "city", "cityhalo"], ["noms de l'eau", "wlabel", "halo"], ["noms de la nature", "glabel", "halo"]] as const) {
    if (cle in c) {
      const clarte = contraste(c[cle], c[cleHalo] ?? halo), n = niveauTexte(clarte);
      controles.push({ nom: nomC, clarte, niveau: n, ok: n === 2, seuil: 4.5, texte: true });
    }
  }
  if (typeof tails.trace_px === "number") {
    const n = tails.trace_px >= 6 ? 2 : tails.trace_px >= 4 ? 1 : 0;
    controles.push({ nom: "épaisseur du tracé", niveau: n, ok: n === 2, px: tails.trace_px, seuil: 6 });
  }

  const niveau = controles.reduce((m, co) => Math.min(m, co.niveau), 2);
  const limites = controles.filter((co) => co.niveau < 2).map((co) => co.nom);
  return { lisible: niveau === 2, niveau, mot: MOTS[niveau], variante, controles, limites };
}

export function controleTheme(theme: Theme): { lisible: boolean; niveau: number; mot: string; variantes: Record<Variante, ControleVariante> } {
  const variantes = { nuit: controleLisibilite(theme, "nuit"), jour: controleLisibilite(theme, "jour") };
  const niveau = Math.min(variantes.nuit.niveau, variantes.jour.niveau);
  return { lisible: niveau === 2, niveau, mot: MOTS[niveau], variantes };
}
