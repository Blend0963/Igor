/**
 * Les choix de la personne pour l'onglet Maison du mur (0.90.2) : masquer une tuile, la renommer, montrer ou non sa
 * ligne d'état. Un seul réglage pour toute la maison, `mur_maison_perso` (un fichier JSON du dossier de données) :
 * { [entity_id]: { nom?, masque?, ligne? } }. Rien ici ne nomme une entité de la maison.
 */
import fs from "node:fs";
import path from "node:path";

export interface ChoixTuile { nom?: string; masque?: boolean; ligne?: boolean }
export type PersoMaison = Record<string, ChoixTuile>;

export const FICHIER_PERSO = "mur_maison_perso.json";
export const MAX_PERSO = 500;
export const NOM_MAX = 40;
const ENTITE = /^[a-z0-9_]+\.[a-z0-9_]+$/;
const CONTROLE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/** Le réglage validé strictement, ou undefined s'il est refusé (clé inconnue, type faux, nom trop long, trop d'entrées). */
export function validerPerso(x: unknown): PersoMaison | undefined {
  if (!x || typeof x !== "object" || Array.isArray(x)) return undefined;
  const cles = Object.keys(x);
  if (cles.length > MAX_PERSO) return undefined;
  const out: PersoMaison = {};
  for (const id of cles) {
    if (!ENTITE.test(id) || id.length > 120) return undefined;
    const c = (x as Record<string, unknown>)[id];
    if (!c || typeof c !== "object" || Array.isArray(c)) return undefined;
    const choix: ChoixTuile = {};
    for (const [k, v] of Object.entries(c)) {
      if (k === "nom") {
        if (typeof v !== "string") return undefined;
        const n = v.trim();
        if (n.length < 1 || n.length > NOM_MAX || CONTROLE.test(n)) return undefined;
        choix.nom = n;
      } else if (k === "masque" || k === "ligne") {
        if (typeof v !== "boolean") return undefined;
        choix[k] = v;
      } else return undefined;
    }
    if (Object.keys(choix).length) out[id] = choix;
  }
  return out;
}

export interface MemoirePerso { lire: () => PersoMaison; ecrire: (p: PersoMaison) => void }

/** Le réglage gardé dans un fichier (écriture par renommage) ; sans dossier, en mémoire. */
export function memoirePerso(dataDir: string | undefined): MemoirePerso {
  let garde: PersoMaison | undefined;
  const fichier = dataDir ? path.join(dataDir, FICHIER_PERSO) : undefined;
  return {
    lire: () => {
      if (garde) return garde;
      let p: PersoMaison = {};
      if (fichier) { try { p = validerPerso(JSON.parse(fs.readFileSync(fichier, "utf8"))) ?? {}; } catch { /* absent ou abîmé */ } }
      return (garde = p);
    },
    ecrire: (p) => {
      garde = p;
      if (!fichier) return;
      const tmp = `${fichier}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(p), { mode: 0o600 });
      fs.renameSync(tmp, fichier);
    },
  };
}

const ISO = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/;
export const estDateIso = (s: string): boolean => ISO.test(s);

/** « il y a 2 h » : une date ISO dite en clair ; undefined si ce n'en est pas une. */
export function ilYa(iso: string, maintenant: number): string | undefined {
  if (!ISO.test(iso)) return undefined;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return undefined;
  const s = Math.max(0, Math.round((maintenant - t) / 1000));
  if (s < 60) return "à l'instant";
  const m = Math.round(s / 60);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  const j = Math.round(h / 24);
  return `il y a ${j} ${j > 1 ? "jours" : "jour"}`;
}
