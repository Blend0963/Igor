/**
 * Le mode discussion de l'oreille, vu du cœur (conception du 21 décembre 2026 dans l'atelier, croquis 160).
 *
 * Deux choses seulement, en mémoire :
 *  - l'ORDRE en attente pour l'oreille : ouvrir ou fermer la discussion. Il vient d'Igor (l'outil
 *    `mode_discussion`, llm/discussion-outil.ts : la personne veut bavarder ou conclut) ou du mur (l'appui long
 *    sur « Demander à Igor », puis « Finir la discussion »). Un seul à la fois, le dernier gagne ; périmé après
 *    `ORDRE_MS` s'il n'a pas été pris ;
 *  - l'ÉTAT que l'oreille rapporte (`POST /site/app/igor/discussion`, toutes les 2 s environ) : en discussion ou
 *    non, le temps de silence qui reste, et pourquoi la dernière s'est finie. Le mur ne montre que cet état-là
 *    (jamais le doigt) ; une oreille muette depuis `PRESENTE_MS` est absente.
 *
 * Aucune phrase, aucun texte entendu ici : rien que des booléens et des durées.
 */
export type SourceOrdre = "igor" | "mur";
export type FinDiscussion = "voix" | "silence" | "mur";

export interface OrdreDiscussion {
  id: number;
  actif: boolean;
  source: SourceOrdre;
}

export interface RapportOreille {
  actif: boolean;
  /** Secondes de silence avant la fin (0 hors discussion). */
  resteS: number;
  /** Pourquoi la dernière discussion s'est finie. */
  fin?: FinDiscussion;
  /** L'id du dernier ordre pris par l'oreille. */
  vu?: number;
}

export interface EtatDiscussionMur {
  /** Une oreille a parlé au cœur depuis moins de `PRESENTE_MS`. */
  presente: boolean;
  actif: boolean;
  /** Fin prévue (ms), seulement en discussion. */
  jusqua?: number;
  /** La dernière fin, sa cause et son heure : le mur dit pourquoi pendant 4 s. */
  fin?: { raison: FinDiscussion; a: number };
}

export const ORDRE_MS = 15_000;
export const PRESENTE_MS = 20_000;
export const RESTE_MAX_S = 300;

export class EtatDiscussion {
  private ordre?: OrdreDiscussion & { a: number };
  /** Dernier id donné. Les ids suivent l'horloge (ms) : après un redémarrage du cœur, un ordre neuf passe encore le
   *  `vu` que l'oreille a gardé (un compteur reparti de 0 serait ignoré par elle jusqu'à rattraper son `vu`). */
  private n = 0;
  private rapport?: { actif: boolean; jusqua: number; a: number };
  private derniereFin?: { raison: FinDiscussion; a: number };
  /** Ceux qu'un ordre neuf réveille (l'attente longue de l'oreille, site/maison/ordres-oreille.ts). */
  private readonly reveils = new Set<() => void>();

  constructor(private readonly now: () => number = Date.now) {}

  /**
   * Un id neuf, croissant, suivant l'horloge : partagé avec les autres ordres de l'oreille (arrêt, sourdine,
   * invité), pour qu'un seul `vu` les acquitte tous.
   */
  prochainId(): number {
    this.n = Math.max(this.n + 1, Math.floor(this.now()));
    return this.n;
  }

  /** Un ordre pour l'oreille (rend son id). */
  demander(actif: boolean, source: SourceOrdre): number {
    const id = this.prochainId();
    this.ordre = { id, actif, source, a: this.now() };
    for (const r of [...this.reveils]) r();
    return id;
  }

  /** Appelé à chaque ordre neuf ; rend de quoi se désabonner. */
  surOrdre(reveil: () => void): () => void {
    this.reveils.add(reveil);
    return () => { this.reveils.delete(reveil); };
  }

  /** L'oreille attend en ligne (attente longue) : elle reste « présente » sans changer son état rapporté. */
  vivant(): void {
    if (this.rapport) this.rapport = { ...this.rapport, a: this.now() };
  }

  /** L'ordre de discussion pas encore pris (id > vu), ou null : sans changer le rapport. */
  ordreEnAttente(vu?: number): OrdreDiscussion | null {
    const o = this.ordreFrais();
    if (!o || (vu !== undefined && vu >= o.id)) return null;
    return { id: o.id, actif: o.actif, source: o.source };
  }

  /** L'oreille rapporte son état ; rend l'ordre qu'elle n'a pas encore pris, ou null. */
  rapporter(r: RapportOreille): OrdreDiscussion | null {
    const t = this.now();
    const avant = this.rapport && this.rapport.actif && t <= this.rapport.jusqua;
    const reste = Math.max(0, Math.min(RESTE_MAX_S, r.resteS));
    this.rapport = { actif: r.actif && reste > 0, jusqua: t + reste * 1000, a: t };
    if (avant && !this.rapport.actif) this.derniereFin = { raison: r.fin ?? "voix", a: t };
    if (this.ordre && r.vu !== undefined && r.vu >= this.ordre.id) this.ordre = undefined;
    const o = this.ordreFrais();
    return o ? { id: o.id, actif: o.actif, source: o.source } : null;
  }

  /** Une oreille est là (elle a parlé il y a moins de `PRESENTE_MS`). */
  presente(): boolean {
    return !!this.rapport && this.now() - this.rapport.a <= PRESENTE_MS;
  }

  /** Ce que le mur montre. */
  lire(): EtatDiscussionMur {
    const t = this.now();
    const presente = this.presente();
    const r = this.rapport;
    const actif = presente && !!r && r.actif && t <= r.jusqua;
    return {
      presente,
      actif,
      ...(actif ? { jusqua: r!.jusqua } : {}),
      ...(this.derniereFin ? { fin: this.derniereFin } : {}),
    };
  }

  private ordreFrais(): (OrdreDiscussion & { a: number }) | undefined {
    if (this.ordre && this.now() - this.ordre.a > ORDRE_MS) this.ordre = undefined;
    return this.ordre;
  }
}
