/**
 * Les Récents du mur (croquis 126) : les compositions des 30 derniers jours, rouvertes sans rappeler Mistral.
 *
 * On garde le PLAN, jamais les données ni les jetons : la question (pour « Refaire avec Igor »), la phrase, et
 * pour chaque pièce son type, sa référence et son titre. Rouvrir relit les données (les résolveurs, avec des
 * jetons neufs pour CE mur) ; une pièce qui ne se résout plus est laissée de côté.
 *
 * Fichier `mur-recents.json` (mode 600, `.tmp` puis renommage) à côté des données du site, par mur :
 * 60 entrées au plus, 6 épingles au plus (vers l'accueil), 30 jours (les épinglées restent). Une fenêtre jetée à la
 * corbeille y entre avec `oublier_a` : un jour plus tard, elle est oubliée (un ancien fichier sans ce champ se lit tel quel).
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { TYPES_PIECES, type TypePiece } from "../../pieces/schema.js";


export const RECENTS_MAX = 60;
export const EPINGLES_MAX = 6;
export const RECENTS_JOURS = 30;
/** Une fenêtre jetée à la corbeille est oubliée au bout d'un jour. */
export const CORBEILLE_MS = 86_400_000;
export const FICHIER_RECENTS = "mur-recents.json";

export interface PieceGardee {
  type: TypePiece;
  ref: Record<string, unknown>;
  titre?: string;
}

/** Ce qu'on garde d'un plan : sa phrase et ses pièces (un PlanToile en est un). */
export interface PlanGarde {
  phrase: string;
  pieces: ReadonlyArray<{ type: TypePiece; ref?: Record<string, unknown>; titre?: string }>;
}

export interface Recent {
  id: string;
  a: number;
  question: string;
  phrase: string;
  pieces: PieceGardee[];
  epingle: boolean;
  /** Jetée à la corbeille : oubliée à cette date (ms). Absent : gardée les 30 jours. */
  oublier_a?: number;
  /** Les pièces (par rang dans `pieces`) dont la fenêtre est jetée : les rangs restent stables, rouvrir les laisse de côté. */
  jetees?: number[];
  /** Pour chaque pièce gardée, son rang dans le plan publié (la page parle de ce rang) ; absent d'un ancien fichier : 0, 1, 2… */
  rangs: number[];
}

/** Les types qui n'ont pas de sens rouverts (une question ou un formulaire du moment, des commandes passées). */
const NON_ROUVRABLES = new Set<string>(["question", "formulaire", "commandes"]);
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const texte = (x: unknown, n: number): string => (typeof x === "string" ? x.slice(0, n) : "");

function lireRecent(x: unknown): Recent | undefined {
  if (!objet(x) || typeof x.id !== "string" || !/^[0-9a-f-]{36}$/.test(x.id) || typeof x.a !== "number" || !Array.isArray(x.pieces)) return undefined;
  const pieces: PieceGardee[] = [];
  const rangs: number[] = [];
  for (const [i, p] of x.pieces.slice(0, 3).entries()) {
    if (!objet(p) || !(TYPES_PIECES as readonly string[]).includes(String(p.type)) || !objet(p.ref)) continue;
    pieces.push({ type: p.type as TypePiece, ref: p.ref, ...(typeof p.titre === "string" ? { titre: p.titre.slice(0, 80) } : {}) });
    const rang = Array.isArray(x.rangs) ? x.rangs[i] : undefined;
    rangs.push(typeof rang === "number" && Number.isInteger(rang) && rang >= 0 ? rang : i);
  }
  const jetees = Array.isArray(x.jetees) ? [...new Set(x.jetees.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < pieces.length))].sort((a, b) => a - b) : [];
  return { id: x.id, a: x.a, question: texte(x.question, 500), phrase: texte(x.phrase, 300), pieces, rangs, epingle: x.epingle === true, ...(typeof x.oublier_a === "number" && Number.isFinite(x.oublier_a) ? { oublier_a: x.oublier_a } : {}), ...(jetees.length ? { jetees } : {}) };
}

export class RecentsMur {
  private parMur = new Map<string, Recent[]>();
  /** Le fichier existe mais ne se lit pas : on le met de côté (`.casse`) avant d'écrire par-dessus. */
  private aMettreDeCote = false;

  constructor(private readonly o: { fichier?: string; now?: () => number; log?: (l: string) => void } = {}) {
    if (o.fichier) {
      try {
        const brut = JSON.parse(fs.readFileSync(o.fichier, "utf8")) as unknown;
        if (objet(brut)) {
          for (const [mur, liste] of Object.entries(brut)) {
            if (!/^[A-Za-z0-9_-]{1,64}$/.test(mur) || !Array.isArray(liste)) continue;
            this.parMur.set(mur, liste.map(lireRecent).filter((r): r is Recent => !!r).slice(0, RECENTS_MAX));
          }
        }
        else this.aMettreDeCote = true;
      } catch (e) {
        // Absent : on repart de rien. Illisible ou cassé : de même, mais l'ancien fichier est gardé avant la première écriture.
        if ((e as NodeJS.ErrnoException)?.code !== "ENOENT") this.aMettreDeCote = true;
      }
    }
  }

  private get now(): number {
    return (this.o.now ?? Date.now)();
  }

  private ecrire(): void {
    if (!this.o.fichier) return;
    try {
      const tmp = `${this.o.fichier}.tmp`;
      if (this.aMettreDeCote) {
        this.aMettreDeCote = false;
        try { fs.renameSync(this.o.fichier, `${this.o.fichier}.casse`); } catch { /* déjà parti */ }
      }
      fs.mkdirSync(path.dirname(this.o.fichier), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.parMur)), { mode: 0o600 });
      fs.renameSync(tmp, this.o.fichier);
    } catch {
      this.o.log?.("[mur] récents : écriture impossible");
    }
  }

  private balayer(mur: string): Recent[] {
    const limite = this.now - RECENTS_JOURS * 86_400_000;
    const maintenant = this.now;
    // Une épinglée reste ; une jetée s'oublie à sa date ; les autres au bout de 30 jours.
    const l = (this.parMur.get(mur) ?? []).filter((r) => r.epingle || ((r.oublier_a === undefined || r.oublier_a > maintenant) && r.a >= limite));
    this.parMur.set(mur, l);
    return l;
  }

  /** Note un plan publié par ce mur ; un plan sans pièce rouvrable n'est pas gardé. */
  ajouter(mur: string, question: string, plan: PlanGarde, oublierA?: number): Recent | undefined {
    const gardees = plan.pieces.map((p, rang) => ({ p, rang })).filter(({ p }) => !NON_ROUVRABLES.has(p.type)).slice(0, 3);
    const rangs = gardees.map((g) => g.rang);
    const pieces: PieceGardee[] = gardees
      .map(({ p }) => p)
      .map((p) => ({ type: p.type, ref: JSON.parse(JSON.stringify(p.ref ?? {})) as Record<string, unknown>, ...(p.titre ? { titre: p.titre.slice(0, 80) } : {}) }));
    if (!pieces.length) return undefined;
    const l = this.balayer(mur);
    const r: Recent = { id: randomUUID(), a: this.now, question: question.trim().slice(0, 500), phrase: plan.phrase.slice(0, 300), pieces, rangs, epingle: false };
    // La même question rouverte ou redemandée remplace l'ancienne (son épingle gardée).
    const avant = l.findIndex((x) => x.question && x.question.toLowerCase() === r.question.toLowerCase());
    if (avant >= 0) {
      r.epingle = l[avant].epingle;
      l.splice(avant, 1);
    }
    // Une épinglée jetée reste épinglée : aucun oubli.
    if (oublierA !== undefined && !r.epingle) r.oublier_a = oublierA;
    l.unshift(r);
    // Au-delà du plafond, les plus anciennes non épinglées partent.
    while (l.length > RECENTS_MAX) {
      const i = l.map((x) => x.epingle).lastIndexOf(false);
      if (i < 0) break;
      l.splice(i, 1);
    }
    this.ecrire();
    return r;
  }

  /**
   * Un plan que la page décrit et qui n'est pas encore gardé : il entre dans les Récents, oublié un jour après `now`
   * (une épinglée de même question garde son épingle et n'est pas oubliée). Rien de rouvrable : rien de gardé.
   */
  jeter(mur: string, question: string, plan: PlanGarde, now: number = this.now): Recent | undefined {
    return this.ajouter(mur, question, plan, now + CORBEILLE_MS);
  }

  /**
   * Une fenêtre part à la corbeille : l'oubli se pose sur l'élément EN PLACE (même id, même date), un jour après `now`,
   * sans jamais reculer un oubli déjà posé : une jetée rejouée ne change rien. Avec `piece`, cette pièce est retirée du
   * plan gardé, et l'élément n'est oublié que quand toutes sont jetées. Une épinglée n'est jamais touchée.
   * Faux si l'élément est inconnu pour ce mur.
   */
  jeterElement(mur: string, id: string, now: number = this.now, piece?: number): boolean {
    const r = this.balayer(mur).find((x) => x.id === id);
    if (!r) return false;
    if (r.epingle) return true;
    if (piece !== undefined) {
      // `piece` est le rang dans le plan publié : traduit en indice gardé. Un rang non gardé (question…), absent ou déjà jeté : rien ne change.
      const i = r.rangs.indexOf(piece);
      if (i < 0 || r.jetees?.includes(i)) return true;
      r.jetees = [...(r.jetees ?? []), i].sort((a, b) => a - b);
      if (r.jetees.length >= r.pieces.length) r.oublier_a = Math.min(r.oublier_a ?? Infinity, now + CORBEILLE_MS);
    } else {
      // Le plan entier : toutes ses fenêtres sont jetées.
      r.jetees = r.pieces.map((_, i) => i);
      r.oublier_a = Math.min(r.oublier_a ?? Infinity, now + CORBEILLE_MS);
    }
    this.ecrire();
    return true;
  }

  liste(mur: string): Recent[] {
    // Un Récent dont toutes les fenêtres sont jetées n'apparaît plus (il s'oublie dans la journée).
    return this.balayer(mur).filter((r) => !toutJete(r)).map((r) => ({ ...r, pieces: r.pieces.map((p) => ({ ...p })), rangs: [...r.rangs] }));
  }

  lire(mur: string, id: string): Recent | undefined {
    return this.balayer(mur).find((r) => r.id === id);
  }

  /** Épingle (vers l'accueil) ou retire l'épingle ; false si inconnue ou plafond atteint. */
  epingler(mur: string, id: string, oui: boolean): boolean {
    const l = this.balayer(mur);
    const r = l.find((x) => x.id === id);
    if (!r) return false;
    if (oui && !r.epingle && l.filter((x) => x.epingle).length >= EPINGLES_MAX) return false;
    r.epingle = oui;
    // Épinglée, une fenêtre jetée n'est plus à oublier.
    if (oui) {
      delete r.oublier_a;
      delete r.jetees;
    }
    this.ecrire();
    return true;
  }

  oublier(mur: string, id: string): boolean {
    const l = this.balayer(mur);
    const i = l.findIndex((x) => x.id === id);
    if (i < 0) return false;
    l.splice(i, 1);
    this.ecrire();
    return true;
  }

  epingles(mur: string): Recent[] {
    return this.liste(mur).filter((r) => r.epingle);
  }
}

/** Les pièces d'un Récent qui ne sont pas jetées (ce que la page montre et ce que rouvrir recompose). */
const toutJete = (r: Recent): boolean => r.pieces.length > 0 && (r.jetees?.length ?? 0) >= r.pieces.length;

export const piecesVivantes = (r: Recent): PieceGardee[] => r.pieces.filter((_, i) => !r.jetees?.includes(i));

export const fichierRecents = (dataDir: string): string => path.join(dataDir, FICHIER_RECENTS);
