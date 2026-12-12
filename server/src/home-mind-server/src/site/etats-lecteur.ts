/**
 * Un lecteur SYNCHRONE des états de Home Assistant (`LireEtat`, mur-types.ts), pour ce qui
 * décide à chaque demande sans attendre : la clé du mur (key-gate.ts) et la maison éteinte.
 *
 * Tous les états sont relus toutes les 10 s par la passerelle du site (`HaGate.states`), et
 * tenus à jour entre deux lectures par les changements en direct (`HaEvents`) quand ils sont
 * donnés. Une panne n'ouvre jamais : tant que rien n'a été lu, ou si la dernière lecture
 * réussie a plus de 30 s, le lecteur ne rend RIEN (la clé est alors « inconnu », verrouillé).
 */
import type { LireEtat } from "./mur-types.js";
import type { HaEvents } from "./ha-events.js";
import type { SiteState } from "./router.js";

export const RELECTURE_MS = 10_000;
export const PERIME_MS = 30_000;

export interface LecteurEtats {
  lire: LireEtat;
  arreter(): void;
}

export function creerLecteurEtats(o: { states: () => Promise<SiteState[]>; events?: HaEvents; now?: () => number; log?: (l: string) => void }): LecteurEtats {
  const now = o.now ?? (() => Date.now());
  let etats = new Map<string, string>();
  let lu = -Infinity;
  let arrete = false;
  let enCours = false;

  const relire = async () => {
    if (enCours || arrete) return;
    enCours = true;
    try {
      const liste = await o.states();
      if (arrete) return;
      etats = new Map(liste.filter((s) => s && typeof s.entity_id === "string" && typeof s.state === "string").map((s) => [s.entity_id, s.state]));
      lu = now();
    } catch {
      o.log?.("[etats] Home Assistant injoignable");
    } finally {
      enCours = false;
    }
  };
  void relire();
  const minuterie = setInterval(() => void relire(), RELECTURE_MS);
  minuterie.unref?.();
  const desabonner = o.events?.subscribe(
    (s) => { if (typeof s?.entity_id === "string" && typeof s.state === "string") etats.set(s.entity_id, s.state); },
    () => void relire(),
  );

  return {
    lire: (id) => {
      if (now() - lu > PERIME_MS) return undefined;
      const state = etats.get(id);
      return state === undefined ? undefined : { state };
    },
    arreter: () => {
      arrete = true;
      clearInterval(minuterie);
      desabonner?.();
    },
  };
}
