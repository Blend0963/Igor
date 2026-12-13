/**
 * Ce que le mur retient de ce qu'on lui répond : les « Plus tard » (jusqu'à quand un moment reste de côté), les
 * « Non » donnés aux propositions (deux en 7 jours coupent le sujet 7 jours), les sujets coupés dans « Réglages
 * d'Igor », le compteur du jour. Fichier inscriptible du cœur, `mur-propositions.json` (mode 600), écrit de façon
 * atomique (fichier temporaire, puis renommage). Un fichier absent ou cassé donne une mémoire vide, jamais une
 * erreur. Les clés qu'il ne connaît pas (le réglage des passages, plus tard) sont gardées à la réécriture.
 * Le journal ne dit rien de ce qui est gardé.
 *
 * Un seul mur, une seule instance : la mémoire est commune à tous les murs (un « Plus tard » ou un « Non » vaut
 * pour la maison) et doit rester UN objet partagé (mur-branchement.ts) : deux instances sur le même fichier
 * s'écraseraient l'une l'autre. La tâche des passages et la page des réglages reçoivent cette instance.
 */
import fs from "node:fs";
import path from "node:path";

export const FICHIER_PROPOSITIONS = "mur-propositions.json";
export const SILENCE_MS = 7 * 86_400_000;
export const NON_MAX = 2;
/** Au plus tant de moments mis de côté et de « Non » gardés. */
const GARDES_MAX = 200;
export const SUJETS_PROPOSITIONS = ["depart", "securite", "chauffage", "homelab", "muette"] as const;
const SUJETS = new Set<string>(SUJETS_PROPOSITIONS);

const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const nombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

export class MemoireMur {
  private plusTardJusqua = new Map<string, number>();
  private nons = new Map<string, number[]>();
  private coupesJusqua = new Map<string, number>();
  private coupes = new Set<string>();
  private compteur = true;
  /** Le reste du fichier (clés d'autres tâches), gardé tel quel. */
  private autres: Record<string, unknown> = {};

  constructor(private readonly fichier?: string, private readonly log: (l: string) => void = () => {}) {
    this.lire();
  }

  private lire(): void {
    if (!this.fichier) return;
    let brut: unknown;
    try {
      brut = JSON.parse(fs.readFileSync(this.fichier, "utf8"));
    } catch {
      return; // absent ou cassé : mémoire vide
    }
    if (!objet(brut)) return;
    const { plusTard, non, coupesJusqua, coupes, compteurVisible, ...reste } = brut;
    this.autres = reste;
    if (objet(plusTard)) for (const [id, t] of Object.entries(plusTard)) if (nombre(t) && id.length <= 100) this.plusTardJusqua.set(id, t);
    if (objet(non)) for (const [s, l] of Object.entries(non)) if (SUJETS.has(s) && Array.isArray(l)) this.nons.set(s, l.filter(nombre).slice(-NON_MAX));
    if (objet(coupesJusqua)) for (const [s, t] of Object.entries(coupesJusqua)) if (SUJETS.has(s) && nombre(t)) this.coupesJusqua.set(s, t);
    if (Array.isArray(coupes)) for (const s of coupes) if (typeof s === "string" && SUJETS.has(s)) this.coupes.add(s);
    if (typeof compteurVisible === "boolean") this.compteur = compteurVisible;
  }

  private ecrire(): void {
    if (!this.fichier) return;
    try {
      const tmp = `${this.fichier}.tmp`;
      fs.mkdirSync(path.dirname(this.fichier), { recursive: true });
      const contenu = {
        ...this.autres,
        plusTard: Object.fromEntries(this.plusTardJusqua),
        non: Object.fromEntries(this.nons),
        coupesJusqua: Object.fromEntries(this.coupesJusqua),
        coupes: [...this.coupes],
        compteurVisible: this.compteur,
      };
      fs.writeFileSync(tmp, JSON.stringify(contenu), { mode: 0o600 });
      fs.renameSync(tmp, this.fichier);
    } catch {
      this.log("[mur] mémoire des propositions : écriture impossible");
    }
  }

  /** Met ce moment de côté jusqu'à `jusqua` (ms). */
  plusTard(id: string, jusqua: number): void {
    if (!id || id.length > 100 || !nombre(jusqua)) return;
    this.plusTardJusqua.delete(id);
    this.plusTardJusqua.set(id, jusqua);
    while (this.plusTardJusqua.size > GARDES_MAX) {
      const premier = this.plusTardJusqua.keys().next().value;
      if (premier === undefined) break;
      this.plusTardJusqua.delete(premier);
    }
    this.ecrire();
  }

  /** Ce moment est-il de côté à cet instant ? */
  masque(id: string, now: number): boolean {
    const t = this.plusTardJusqua.get(id);
    return t !== undefined && now < t;
  }

  /** Un « Non » à une proposition de ce sujet ; le deuxième en 7 jours le coupe 7 jours. */
  non(sujet: string, now: number): void {
    if (!SUJETS.has(sujet)) return;
    const recents = (this.nons.get(sujet) ?? []).filter((t) => now - t < SILENCE_MS);
    recents.push(now);
    if (recents.length >= NON_MAX) {
      this.coupesJusqua.set(sujet, now + SILENCE_MS);
      this.nons.delete(sujet);
    } else {
      this.nons.set(sujet, recents);
    }
    this.ecrire();
  }

  /** Ce sujet est-il coupé (par deux « Non » récents, ou dans les réglages) ? */
  coupe(sujet: string, now: number = Date.now()): boolean {
    if (this.coupes.has(sujet)) return true;
    const t = this.coupesJusqua.get(sujet);
    return t !== undefined && now < t;
  }

  /** Les sujets coupés dans « Réglages d'Igor ». */
  get sujetsCoupes(): ReadonlySet<string> {
    return new Set(this.coupes);
  }

  /** Coupe ou rétablit un sujet (réglage). Rétablir efface aussi le silence des « Non ». */
  coupeSujet(sujet: string, oui: boolean): void {
    if (!SUJETS.has(sujet)) return;
    if (oui) this.coupes.add(sujet);
    else {
      this.coupes.delete(sujet);
      this.coupesJusqua.delete(sujet);
      this.nons.delete(sujet);
    }
    this.ecrire();
  }

  get compteurVisible(): boolean {
    return this.compteur;
  }

  set compteurVisible(oui: boolean) {
    this.compteur = oui;
    this.ecrire();
  }
}
