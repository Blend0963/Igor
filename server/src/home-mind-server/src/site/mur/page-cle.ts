/**
 * La clé retirée ferme la fenêtre web du mur (croquis 136) : quand l'état de la clé n'est plus « on » (retirée, ou
 * Home Assistant muet) deux passages de suite, le site envoie l'ordre `fermer_page` à chaque mur actif et oublie leur
 * page. Un seul ordre par retrait : il faut que la clé soit revenue à « on » pour qu'un nouveau retrait compte. Deux
 * passages (10 s) évitent qu'un trou passager de Home Assistant ferme la page de quelqu'un qui lit.
 */
import { etatCle, type LireEtat } from "../mur-types.js";

export const CLE_TOUTES_LES_MS = 5_000;

export interface SurveillanceCle {
  /** Un passage (le minuteur l'appelle ; les essais aussi). */
  tic(): void;
  arreter(): void;
}

export function surveillerCle(o: {
  readState: LireEtat;
  /** Les identifiants des murs actifs. */
  murs: () => string[];
  /** L'ordre `fermer_page` à ce mur. */
  fermer: (appareil: string) => number;
  /** Oublie la page retenue pour ce mur. */
  oublier: (appareil: string) => void;
  log?: (ligne: string) => void;
  /** Sans minuteur (les essais appellent `tic`). */
  minuteur?: boolean;
}): SurveillanceCle {
  let absente = 0;
  let ferme = false;
  const tic = (): void => {
    if (etatCle(o.readState) === "on") {
      absente = 0;
      ferme = false;
      return;
    }
    absente++;
    if (absente < 2 || ferme) return;
    ferme = true;
    let n = 0;
    for (const id of o.murs()) {
      n += o.fermer(id);
      o.oublier(id);
    }
    o.log?.(`[mur] clé retirée : fermeture des pages web (${n})`);
  };
  const minuterie = o.minuteur === false ? undefined : setInterval(tic, CLE_TOUTES_LES_MS);
  minuterie?.unref?.();
  return { tic, arreter: () => { if (minuterie) clearInterval(minuterie); } };
}
