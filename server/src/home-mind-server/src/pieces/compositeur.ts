/**
 * Le compositeur d'un tour (conception de la toile, § 3.2) : il reçoit les appels des outils de pièces
 * (`montrer`, `demander_choix`, `proposer`, `remplir_formulaire`, llm/pieces-outils.ts), relit chaque `ref`,
 * fait remplir `donnees` par le résolveur du type, et rend à la fin du tour la `Composition` (pieces/schema.ts).
 * Le modèle ne reçoit que des résumés courts. Un seul compositeur par tour, créé par le moteur.
 */
import { randomBytes } from "node:crypto";
import {
  BORNES, boutonSchema, lireComposition, lireRef, maxPieces, pieceIgorSchema, sorteDe, TYPES_PIECES,
  type Bouton, type Composition, type Ecran, type PieceIgor, type TypePiece,
} from "./schema.js";
import { resoudre, type BoutonResolu, type ContexteResolution, type LigneCommande } from "./resolveurs.js";
import "./resolveurs-base.js";
import { blocsDuTexte, phraseDuTexte } from "./blocs.js";

export const DUREE_BOUTONS_MS = 2 * 60_000;
export const DUREE_QUESTION_MS = 60_000;

const ALNUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
function aleatoire(n: number): string {
  const b = randomBytes(n);
  let s = "";
  for (let i = 0; i < n; i++) s += ALNUM[b[i] % ALNUM.length];
  return s;
}
export const nouvelIdPiece = (): string => `p${aleatoire(10)}`;
const nouvelIdBouton = (): string => `b${aleatoire(8)}`;

export type Retour = { ok: true; message: string } | { error: string };

/** Les outils qu'un bouton ⚡ peut porter : `call_service`, `regler_son`, et ceux enregistrés (musique…). */
const OUTILS_ACTION = new Set(["call_service", "regler_son"]);
export function enregistrerOutilAction(nom: string): void {
  OUTILS_ACTION.add(nom);
}
export const estOutilAction = (nom: string): boolean => OUTILS_ACTION.has(nom);

/**
 * Ce qu'un bouton ⚡ proposé par le modèle fera vraiment, écrit par le serveur d'après l'outil et ses arguments : le
 * libellé, lui, est du modèle. L'écran du PC le montre au survol. Jamais plus de 200 caractères.
 */
export function ditAction(outil: string, args: Record<string, unknown>): string {
  const un = (v: unknown): string => (Array.isArray(v) ? v.map(un).join(", ") : v && typeof v === "object" ? JSON.stringify(v) : String(v ?? ""));
  const { domain, service, entity_id, ...reste } = args;
  const quoi = outil === "call_service" ? `${un(domain)}.${un(service)}${entity_id !== undefined ? ` : ${un(entity_id)}` : ""}` : outil;
  const plus = Object.entries(outil === "call_service" ? reste : args).filter(([, v]) => v !== undefined).map(([k, v]) => `${k} ${un(v)}`).join(", ");
  const s = `${quoi}${plus ? ` (${plus})` : ""}`.replace(/[\p{C}\s]+/gu, " ").trim();
  return s.length > 200 ? `${s.slice(0, 199)}…` : s;
}

export interface OptionsCompositeur {
  ecran: Ecran;
  /** Les types que l'écran sait dessiner (en-tête X-Igor-Pieces). */
  types: readonly TypePiece[];
  contexte: ContexteResolution;
  /** Pourquoi cette action ⚡ serait refusée à ce tour (la politique du tour, au moment de la proposition), ou undefined. */
  refusAction?: (outil: string, args: Record<string, unknown>) => string | undefined;
  /** Appelé après chaque pièce gardée (un remplacement compris) ; une exception est avalée. */
  surPiece?: (p: PieceIgor) => void;
}

export class Compositeur {
  readonly pieces: PieceIgor[] = [];
  readonly suite: Bouton[] = [];
  question?: string;
  readonly commandes: LigneCommande[] = [];

  constructor(readonly o: OptionsCompositeur) {
    // Les commandes du tour sont celles que ce compositeur a notées.
    this.o.contexte = { ...o.contexte, commandes: () => this.commandes };
  }

  get ecran(): Ecran {
    return this.o.ecran;
  }

  permis(type: string): type is TypePiece {
    return (TYPES_PIECES as readonly string[]).includes(type) && this.o.types.includes(type as TypePiece);
  }

  private bouton(b: BoutonResolu): Bouton | undefined {
    const r = boutonSchema.safeParse({ id: nouvelIdBouton(), ...b });
    return r.success ? r.data : undefined;
  }

  /** Pose une pièce (ou remplace celle dont l'id est `remplace`) ; la pièce est relue en entier avant d'être gardée. */
  private poser(p: Omit<PieceIgor, "id"> & { id?: string }, remplace?: unknown): Retour {
    const id = typeof remplace === "string" && /^p[A-Za-z0-9]{10}$/.test(remplace) ? remplace : nouvelIdPiece();
    const lu = pieceIgorSchema.safeParse({ ...p, id });
    if (!lu.success) return { error: "This piece could not be built (bad content): answer in text instead." };
    const i = this.pieces.findIndex((x) => x.id === id);
    if (i >= 0) this.pieces[i] = lu.data;
    else {
      if (this.pieces.length >= maxPieces(this.o.ecran)) return { error: `The screen already holds ${maxPieces(this.o.ecran)} pieces: replace one (remplace: its id) or answer in text.` };
      this.pieces.push(lu.data);
    }
    try { this.o.surPiece?.(lu.data); } catch { /* le plan en cours ne gêne jamais le tour */ }
    return { ok: true, message: id };
  }

  /** `montrer {type, ref, remplace?}`. */
  async montrer(input: Record<string, unknown>): Promise<Retour> {
    const demande = typeof input.type === "string" ? input.type.trim().toLowerCase().replace(/^carte$/, "vignette") : "";
    if (!this.permis(demande)) return { error: `This screen does not show pieces of type « ${demande || "?"} »: answer in text.` };
    let type: TypePiece = demande;
    let ref = lireRef(type, input.ref ?? {});
    // L'ancien nom `homelab` devient une mosaïque des machines (comme `carte` devient `vignette`).
    if (type === "homelab" && ref) {
      type = ref.type as TypePiece;
      ref = ref.ref as Record<string, unknown>;
    }
    if (!ref) return { error: `Bad ref for « ${type} »: check its fields (and never draw a map or a plan with characters).` };
    const r = await resoudre(type, ref, this.o.contexte);
    if (!r.ok) return { error: `${r.erreur} Answer in text instead.` };
    const boutons = (r.boutons ?? []).map((b) => this.bouton(b)).filter((b): b is Bouton => !!b).slice(0, BORNES.boutonsParPiece);
    const now = this.o.contexte.now();
    const pose = this.poser({
      type, sorte: sorteDe(type), ref, donnees: r.donnees,
      ...(r.titre ? { titre: r.titre } : {}),
      ...(boutons.length ? { boutons } : {}),
      ...(boutons.some((b) => b.genre === "action") ? { vit_jusqua: now + DUREE_BOUTONS_MS } : {}),
      cout: { niveau: 2, centimes: 0 },
    }, input.remplace);
    if ("error" in pose) return pose;
    return { ok: true, message: `${r.resume} — shown as piece ${pose.message}. Do not repeat its values at length: one short sentence is enough.` };
  }

  /** `demander_choix {question, choix[], multiple?}` : la pièce question (une seule par tour). */
  async demanderChoix(input: Record<string, unknown>): Promise<Retour> {
    if (!this.permis("question")) return { error: "This screen does not show questions: ask in text." };
    const choix = Array.isArray(input.choix) ? input.choix.map((c) => (typeof c === "string" ? { texte: c } : c)) : [];
    const ref = lireRef("question", { question: input.question, choix, ...(input.multiple === true ? { multiple: true } : {}) });
    if (!ref) return { error: `A question needs a text and ${BORNES.choixMin} to ${BORNES.choixMax} short choices.` };
    const pose = this.poser({ type: "question", sorte: "question", ref, donnees: {}, vit_jusqua: this.o.contexte.now() + DUREE_QUESTION_MS }, this.question);
    if ("error" in pose) return pose;
    this.question = pose.message;
    return { ok: true, message: `question shown (${pose.message}); the answer comes as the person's next message. Stop here and wait.` };
  }

  /** `remplir_formulaire {titre?, champs, action?}`. */
  async remplirFormulaire(input: Record<string, unknown>): Promise<Retour> {
    if (!this.permis("formulaire")) return { error: "This screen does not show forms: ask in text." };
    const ref = lireRef("formulaire", { ...(input.titre !== undefined ? { titre: input.titre } : {}), champs: input.champs, ...(input.action !== undefined ? { action: input.action } : {}) });
    if (!ref) return { error: `A form has 1 to ${BORNES.champs} fields (nom, libelle, genre choix|nombre|tuiles, options for choix and tuiles).` };
    const pose = this.poser({ type: "formulaire", sorte: "composee", ref, donnees: {}, ...(ref.titre ? { titre: String(ref.titre) } : {}) }, input.remplace);
    if ("error" in pose) return pose;
    return { ok: true, message: `form shown (${pose.message}); nothing runs until the person sends it.` };
  }

  /** `proposer {boutons: [{libelle, outil, arguments} | {libelle, demande}]}` : les boutons de suite (4 au plus). */
  async proposer(input: Record<string, unknown>): Promise<Retour> {
    const liste = Array.isArray(input.boutons) ? input.boutons.slice(0, 8) : [];
    const refus: string[] = [];
    for (const brut of liste) {
      if (this.suite.length >= BORNES.suite) break;
      const b = brut && typeof brut === "object" ? (brut as Record<string, unknown>) : {};
      const libelle = typeof b.libelle === "string" ? b.libelle : "";
      if (typeof b.demande === "string") {
        const bt = this.bouton({ libelle, genre: "demande", texte: b.demande });
        if (bt) this.suite.push(bt); else refus.push(libelle || "?");
        continue;
      }
      const outil = typeof b.outil === "string" ? b.outil : "";
      const args = b.arguments && typeof b.arguments === "object" && !Array.isArray(b.arguments) ? (b.arguments as Record<string, unknown>) : {};
      if (!estOutilAction(outil) || outil === "annuler" || this.o.refusAction?.(outil, args)) { refus.push(libelle || outil || "?"); continue; }
      const jeton = this.o.contexte.jeton?.({ libelle, outil, arguments: args });
      const bt = jeton ? this.bouton({ libelle, genre: "action", jeton, texte: ditAction(outil, args) }) : undefined;
      if (bt) this.suite.push(bt); else refus.push(libelle || outil);
    }
    if (!this.suite.length && refus.length) return { error: `No button was accepted (${refus.slice(0, 4).join(", ")}): a ⚡ button only takes call_service or regler_son with arguments this screen may run.` };
    return { ok: true, message: `${this.suite.length} button(s) shown${refus.length ? `, refused: ${refus.slice(0, 4).join(", ")}` : ""}.` };
  }

  /**
   * Un bouton ⚡ posé par le serveur lui-même (pas par le modèle) : la confirmation d'une action lourde qu'un tour
   * d'appareil n'exécute pas (llm/tool-handler.ts). Le refus du tour est relu ici aussi. Vrai quand il est posé.
   */
  proposerAction(libelle: string, outil: string, args: Record<string, unknown>): boolean {
    if (this.suite.length >= BORNES.suite || !estOutilAction(outil) || this.o.refusAction?.(outil, args)) return false;
    const jeton = this.o.contexte.jeton?.({ libelle, outil, arguments: args });
    const bt = jeton ? this.bouton({ libelle, genre: "action", jeton }) : undefined;
    if (!bt) return false;
    this.suite.push(bt);
    return true;
  }

  /** Noté par le gestionnaire de `call_service` (pièce `commandes`). */
  noterCommande(l: LigneCommande): void {
    if (this.commandes.length < 24) this.commandes.push(l);
  }

  /**
   * La composition du tour, ou undefined quand rien n'est à montrer (le texte suffit). Les blocs chart et
   * sondage du texte deviennent aussi des pièces ; les commandes du tour, une pièce `commandes`.
   */
  async finir(texte: string): Promise<Composition | undefined> {
    for (const bloc of blocsDuTexte(texte)) {
      if (!this.permis(bloc.type) || this.pieces.length >= maxPieces(this.o.ecran)) continue;
      if (bloc.type === "question" && this.question) continue;
      const pose = this.poser({ type: bloc.type, sorte: sorteDe(bloc.type), ref: bloc.ref, donnees: {} });
      if ("ok" in pose && bloc.type === "question") this.question = pose.message;
    }
    if (this.commandes.length && this.permis("commandes") && !this.pieces.some((p) => p.type === "commandes")) await this.montrer({ type: "commandes", ref: {} });
    if (!this.pieces.length && !this.suite.length) return undefined;
    return lireComposition({
      v: 1,
      phrase: phraseDuTexte(texte),
      pieces: this.pieces,
      suite: this.suite,
      ...(this.question && this.pieces.some((p) => p.id === this.question) ? { question: this.question } : {}),
    }, this.o.ecran);
  }
}
