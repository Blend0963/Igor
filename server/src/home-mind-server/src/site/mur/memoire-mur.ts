/**
 * Ce que le mur retient de ce qu'on lui répond : les « Plus tard » (jusqu'à quand un moment reste de côté), les
 * « Non » donnés aux propositions (deux en 7 jours coupent le sujet 7 jours), les sujets coupés dans « Réglages
 * d'Igor », le compteur du jour. Fichier inscriptible du cœur, `mur-propositions.json` (mode 600), écrit de façon
 * atomique (fichier temporaire, puis renommage). Un fichier absent ou cassé donne une mémoire vide, jamais une
 * erreur. Les clés qu'il ne connaît pas sont gardées à la réécriture. Il garde aussi le réglage des passages de chaque
 * mur (`passages: {appareil → {arret, ligne?, sens?, avant?}}`), avec le réglage d'avant pour « Annuler » ; un fichier
 * sans ce champ veut dire aucun réglage.
 * Il garde enfin les transports favoris du téléphone (`favoris`, favoris-transports.ts) : des arrêts publics.
 * Le journal ne dit rien de ce qui est gardé.
 *
 * Un seul mur, une seule instance : la mémoire est commune à tous les murs (un « Plus tard » ou un « Non » vaut
 * pour la maison) et doit rester UN objet partagé (mur-branchement.ts) : deux instances sur le même fichier
 * s'écraseraient l'une l'autre. La tâche des passages et la page des réglages reçoivent cette instance.
 */
import fs from "node:fs";
import path from "node:path";
import { lireFavoris, type FavoriTransport } from "./favoris-transports.js";

export const FICHIER_PROPOSITIONS = "mur-propositions.json";
export const SILENCE_MS = 7 * 86_400_000;
export const NON_MAX = 2;
/** Les sujets qu'aucun « Non » ne coupe : on ne les coupe que dans « Réglages d'Igor » (une serrure ou une porte oubliée). */
export const SUJETS_JAMAIS_TUS = new Set<string>(["securite"]);
/** Au plus tant de moments mis de côté et de « Non » gardés. */
const GARDES_MAX = 200;
export const SUJETS_PROPOSITIONS = ["depart", "securite", "chauffage", "homelab", "muette"] as const;
const SUJETS = new Set<string>(SUJETS_PROPOSITIONS);
/** Les bornes du réglage des passages : textes, nombre de murs. */
export const ARRET_MAX = 80;
export const LIGNE_MAX = 20;
export const SENS_MAX = 80;
const MURS_MAX = 20;
const APPAREIL_MAX = 100;

/** L'arrêt (par son nom), la ligne et le sens que ce mur montre : jamais une coordonnée. */
export interface ReglagePassages {
  arret: string;
  ligne?: string;
  sens?: string;
}
/** Le réglage gardé : `avant` est celui qu'« Annuler » remet (`null` : aucun réglage, l'arrêt le plus proche). */
type PassagesGardes = Partial<ReglagePassages> & { avant?: ReglagePassages | null };

const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const nombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const texteBorne = (x: unknown, n: number): string => (typeof x === "string" ? x.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n) : "");

/** Un réglage relu champ par champ (les textes bornés) ; undefined s'il n'a pas d'arrêt. */
function lireReglage(x: unknown): ReglagePassages | undefined {
  if (!objet(x)) return undefined;
  const arret = texteBorne(x.arret, ARRET_MAX);
  if (!arret) return undefined;
  const ligne = texteBorne(x.ligne, LIGNE_MAX), sens = texteBorne(x.sens, SENS_MAX);
  return { arret, ...(ligne ? { ligne } : {}), ...(sens ? { sens } : {}) };
}
const memeReglage = (a: ReglagePassages | undefined, b: ReglagePassages | undefined): boolean => !!a && !!b && a.arret === b.arret && a.ligne === b.ligne && a.sens === b.sens;

export class MemoireMur {
  private plusTardJusqua = new Map<string, number>();
  private nons = new Map<string, number[]>();
  private coupesJusqua = new Map<string, number>();
  private coupes = new Set<string>();
  private compteur = true;
  private reglesPassages = new Map<string, PassagesGardes>();
  private favorisTransports: FavoriTransport[] = [];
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
    const { plusTard, non, coupesJusqua, coupes, compteurVisible, passages, favoris, ...reste } = brut;
    this.autres = reste;
    this.favorisTransports = lireFavoris(favoris) ?? [];
    if (objet(plusTard)) for (const [id, t] of Object.entries(plusTard)) if (nombre(t) && id.length <= 100) this.plusTardJusqua.set(id, t);
    if (objet(non)) for (const [s, l] of Object.entries(non)) if (SUJETS.has(s) && Array.isArray(l)) this.nons.set(s, l.filter(nombre).slice(-NON_MAX));
    if (objet(coupesJusqua)) for (const [s, t] of Object.entries(coupesJusqua)) if (SUJETS.has(s) && !SUJETS_JAMAIS_TUS.has(s) && nombre(t)) this.coupesJusqua.set(s, t);
    if (Array.isArray(coupes)) for (const s of coupes) if (typeof s === "string" && SUJETS.has(s)) this.coupes.add(s);
    if (typeof compteurVisible === "boolean") this.compteur = compteurVisible;
    if (objet(passages)) {
      for (const [appareil, v] of Object.entries(passages).slice(0, MURS_MAX)) {
        if (!appareil || appareil.length > APPAREIL_MAX || !objet(v)) continue;
        const courant = lireReglage(v);
        const avant = v.avant === null ? null : lireReglage(v.avant);
        if (!courant && !avant) continue;
        this.reglesPassages.set(appareil, { ...(courant ?? {}), ...(avant !== undefined ? { avant } : {}) });
      }
    }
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
        passages: Object.fromEntries(this.reglesPassages),
        favoris: this.favorisTransports,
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

  /** Un « Non » à une proposition de ce sujet ; le deuxième en 7 jours le coupe 7 jours (jamais `securite`). */
  non(sujet: string, now: number): void {
    // Un mur de passage (clé posée) ne fait pas taire la sécurité de toute la maison (M-6).
    if (!SUJETS.has(sujet) || SUJETS_JAMAIS_TUS.has(sujet)) return;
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

  /** Les sujets en silence après deux « Non » (jusqu'à quand, en ms), sans ceux dont le silence est fini. */
  silences(now: number = Date.now()): Record<string, number> {
    const r: Record<string, number> = {};
    for (const s of SUJETS_PROPOSITIONS) {
      const t = this.coupesJusqua.get(s);
      if (t !== undefined && now < t) r[s] = t;
    }
    return r;
  }

  /** Lève le silence des « Non » d'un sujet (sans toucher à « coupé dans les réglages »). */
  reactiver(sujet: string): void {
    if (!SUJETS.has(sujet)) return;
    const avait = this.coupesJusqua.delete(sujet) || this.nons.delete(sujet);
    if (avait) this.ecrire();
  }

  get compteurVisible(): boolean {
    return this.compteur;
  }

  set compteurVisible(oui: boolean) {
    this.compteur = oui;
    this.ecrire();
  }

  /** Les transports favoris du téléphone, dans l'ordre où il les a envoyés. */
  get favoris(): readonly FavoriTransport[] {
    return this.favorisTransports;
  }

  /** La liste entière du téléphone remplace la précédente ; la même ne réécrit rien. */
  reglerFavoris(l: FavoriTransport[]): void {
    if (JSON.stringify(l) === JSON.stringify(this.favorisTransports)) return;
    this.favorisTransports = l;
    this.ecrire();
  }

  /** Le réglage des passages de ce mur, ou undefined (l'arrêt le plus proche). */
  passages(appareil: string): ReglagePassages | undefined {
    const v = this.reglesPassages.get(appareil);
    return v?.arret ? { arret: v.arret, ...(v.ligne ? { ligne: v.ligne } : {}), ...(v.sens ? { sens: v.sens } : {}) } : undefined;
  }

  /** Y a-t-il un réglage d'avant à remettre ? */
  passagesAnnulable(appareil: string): boolean {
    return this.reglesPassages.get(appareil)?.avant !== undefined;
  }

  /** Garde le réglage de ce mur (undefined : le retirer) ; l'ancien devient le « avant » d'« Annuler ». Redire le même réglage ne change rien. */
  reglerPassages(appareil: string, r: ReglagePassages | undefined): void {
    if (!appareil || appareil.length > APPAREIL_MAX) return;
    const nouveau = r === undefined ? undefined : lireReglage(r);
    if (r !== undefined && !nouveau) return;
    const ancien = this.passages(appareil);
    if (memeReglage(ancien, nouveau)) return;
    if (!ancien && !nouveau) return;
    this.reglesPassages.delete(appareil);
    this.reglesPassages.set(appareil, { ...(nouveau ?? {}), avant: ancien ?? null });
    while (this.reglesPassages.size > MURS_MAX) {
      const premier = this.reglesPassages.keys().next().value;
      if (premier === undefined) break;
      this.reglesPassages.delete(premier);
    }
    this.ecrire();
  }

  /** Remet le réglage d'avant (ou l'arrêt le plus proche) ; faux s'il n'y avait rien à annuler. */
  annulerPassages(appareil: string): boolean {
    const v = this.reglesPassages.get(appareil);
    if (!v || v.avant === undefined) return false;
    if (v.avant) this.reglesPassages.set(appareil, { ...v.avant });
    else this.reglesPassages.delete(appareil);
    this.ecrire();
    return true;
  }
}
