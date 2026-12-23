/**
 * Les ordres du cœur à l'oreille, en plus de celui du mode discussion (plan du lot « la maison qui écoute »,
 * 21 décembre 2026) : ils passent par le même canal, `POST /site/app/igor/discussion`, qui gagne une ATTENTE
 * LONGUE (`?attendre=<secondes>`, 25 au plus) : la réponse part dès qu'un ordre est en file.
 *
 * Forme exacte d'un ordre rendu dans `ordres` (liste, absente quand vide) :
 *   {id, type: "arreter"}                   couper la voix, abandonner l'écoute, finir relance et discussion ;
 *   {id, type: "sourdine", active: boolean} fermer ou rouvrir le micro à la source ;
 *   {id, type: "invite", actif: boolean}    en mode invité, plus aucune phrase sans le nom ;
 *   {id, type: "ecouter", actif: boolean}   le bouton « Demander à Igor » du mur : la phrase qui suit est pour Igor, sans
 *                                           le nom (23 décembre 2026) ; faux : l'écoute demandée est abandonnée.
 * Les ids suivent ceux de l'ordre de discussion (`EtatDiscussion.prochainId`) ; l'oreille les dédoublonne (son `vu`
 * ne compte que l'ordre de discussion). Chaque ordre est donc DONNÉ UNE FOIS (`prendre`), puis oublié. `arreter`
 * périme après ARRET_MS, `ecouter` après ECOUTER_MS (jamais un micro ouvert bien après le toucher) ; la sourdine et le mode invité sont des états : seul le dernier de chaque sorte attend.
 * Au RETOUR de l'oreille (premier rapport après une absence : elle a pu redémarrer, micro rouvert), `retour()`
 * appelle le rappel (site/maison/maison.ts) qui repose la sourdine et le mode invité en cours.
 * Rien d'entendu ici : des booléens.
 */
import type { EtatDiscussion } from "../mur/discussion.js";

export type OrdreMaison = { type: "arreter" } | { type: "sourdine"; active: boolean } | { type: "invite"; actif: boolean } | { type: "ecouter"; actif: boolean };
export type OrdreOreille = OrdreMaison & { id: number };

export const ARRET_MS = 15_000;
export const ECOUTER_MS = 6_000;
export const ATTENTE_MAX_S = 25;

export class OrdresOreille {
  private file: Array<OrdreOreille & { a: number }> = [];
  private readonly attentes = new Set<() => void>();

  constructor(private readonly discussion: EtatDiscussion, private readonly now: () => number = Date.now) {
    discussion.surOrdre(() => this.reveiller());
  }

  /** Pose un ordre ; rend son id. Une sourdine ou un mode invité remplace le précédent de sa sorte. */
  poser(o: OrdreMaison): number {
    const id = this.discussion.prochainId();
    this.file = this.file.filter((x) => x.type !== o.type || o.type === "arreter");
    this.file.push({ ...o, id, a: this.now() } as OrdreOreille & { a: number });
    this.reveiller();
    return id;
  }

  private retours: Array<() => void> = [];

  /** Les ordres qui attendent (id > vu), du plus ancien au plus récent, sans les donner. */
  enAttente(vu = 0): OrdreOreille[] {
    const t = this.now();
    this.file = this.file.filter((x) => (x.type !== "arreter" || t - x.a <= ARRET_MS) && (x.type !== "ecouter" || t - x.a <= ECOUTER_MS) && x.id > vu);
    return this.file.map(({ a: _a, ...o }) => o as OrdreOreille);
  }

  /** Les ordres qui attendent, DONNÉS : ils ne seront plus rendus. */
  prendre(vu = 0): OrdreOreille[] {
    const l = this.enAttente(vu);
    this.file = [];
    return l;
  }

  /** Le rappel appelé au retour de l'oreille (après une absence). */
  surRetour(f: () => void): void {
    this.retours.push(f);
  }

  /** L'oreille revient (premier rapport après une absence) : l'état gardé lui est reposé. */
  retour(): void {
    for (const f of this.retours) {
      try { f(); } catch { /* un rappel en panne ne coupe pas le canal */ }
    }
  }

  /** Le nombre d'attentes en cours (les essais). */
  enAttenteCount(): number {
    return this.attentes.size;
  }

  /**
   * L'attente longue : rend les ordres en attente dès qu'il y en a, ou dès qu'un ordre de discussion arrive (la
   * liste peut alors être vide : l'appelant relit l'ordre de discussion), ou vide au bout de `ms`, ou à l'abandon.
   */
  attendre(vu: number, ms: number, signal?: AbortSignal): Promise<OrdreOreille[]> {
    if (this.enAttente(vu).length || ms <= 0 || signal?.aborted) return Promise.resolve(this.prendre(vu));
    return new Promise((resolve) => {
      let fini = false;
      const finir = (): void => {
        if (fini) return;
        fini = true;
        clearTimeout(minuterie);
        this.attentes.delete(finir);
        signal?.removeEventListener("abort", finir);
        resolve(this.prendre(vu));
      };
      const minuterie = setTimeout(finir, ms);
      this.attentes.add(finir);
      signal?.addEventListener("abort", finir);
    });
  }

  private reveiller(): void {
    for (const r of [...this.attentes]) r();
  }
}
