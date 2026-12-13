/**
 * La table des transitions du mur : pour chaque entité, son état et depuis quand il dure. Tenue par le cœur à
 * chaque lecture des états et toutes les 30 s (site/mur-branchement.ts), elle sert « En ce moment » (une sonnette
 * depuis 1 min, une machine arrêtée depuis 10 min) et les propositions (une entité muette depuis 30 min).
 *
 * `last_changed` de Home Assistant fait foi quand il existe. Sans lui, la première lecture d'une entité ne dit rien
 * (on ne sait pas depuis quand : `depuis` rend undefined, donc aucun moment faux au démarrage) ; ensuite, l'heure du
 * premier changement vu. En mémoire seulement.
 */
import type { EtatHa } from "../../pieces/resolveurs.js";

interface Ligne {
  state: string;
  depuis?: number;
  /** Le début de l'état, non borné : `last_changed` tel que Home Assistant le donne, sinon l'heure du changement vu. Stable d'un relevé à l'autre. */
  origine?: number;
  /** L'état d'avant, quand on a vu la transition (jamais deviné au premier relevé). */
  avant?: string;
}

export class Transitions {
  private readonly table = new Map<string, Ligne>();

  noter(etats: readonly EtatHa[], now: number): void {
    const vus = new Set<string>();
    for (const e of etats) {
      vus.add(e.entity_id);
      const lc = typeof e.last_changed === "string" ? Date.parse(e.last_changed) : Number.NaN;
      const avant = this.table.get(e.entity_id);
      const changement = !!avant && avant.state !== e.state;
      const precedent = changement ? avant.state : avant?.avant;
      if (Number.isFinite(lc)) this.table.set(e.entity_id, { state: e.state, depuis: Math.min(lc, now), origine: lc, ...(precedent !== undefined ? { avant: precedent } : {}) });
      else if (!avant) this.table.set(e.entity_id, { state: e.state });
      else if (changement) this.table.set(e.entity_id, { state: e.state, depuis: now, origine: now, avant: avant.state });
    }
    // Une entité qui n'est plus lue est oubliée : la table ne grossit pas.
    for (const id of this.table.keys()) if (!vus.has(id)) this.table.delete(id);
  }

  /** Depuis quand cette entité est dans son état (ms), ou undefined quand on ne le sait pas. */
  depuis(id: string): number | undefined {
    return this.table.get(id)?.depuis;
  }

  /**
   * Une valeur stable pour fabriquer des identifiants : jamais bornée à l'heure du cœur (un décalage d'horloge avec
   * Home Assistant la ferait changer à chaque relevé). Pour les durées, `depuis`.
   */
  origine(id: string): number | undefined {
    return this.table.get(id)?.origine;
  }

  /** L'état d'avant le dernier changement vu, ou undefined (jamais vu changer : au démarrage, on ne devine pas). */
  avant(id: string): string | undefined {
    return this.table.get(id)?.avant;
  }

  get taille(): number {
    return this.table.size;
  }
}
