/**
 * Ce que l'appel entrant (appel.ts) fait dans la maison, avec ce qui existe déjà :
 *
 *  - `pauseMaison` : les lecteurs de Music Assistant qui jouent passent en pause (b2-branchement.ts `musique`), et le
 *    volume de la télé de la machine du son (`igor-sound`, son/client.ts, cible `tele`) passe à 0. Rend de quoi tout
 *    remettre : la lecture des mêmes lecteurs, le volume d'avant de la télé (sauf si quelqu'un l'a changé entre-temps).
 *    Le général n'est jamais touché : l'annonce de l'appel y passe. Une panne ne gêne jamais l'appel.
 *  - `annonceAppel` : la phrase dite par la voix d'Igor sur le lecteur de la maison (`maison_voix`, `tts.speak`), par
 *    le chemin des annonces (site/annonces-maison.ts, sorte « appel », qui passe même pendant le Bureau).
 */
import { direAnnonce } from "../annonces-maison.js";
import type { EtatSon } from "../../son/client.js";

const ENTITE = /^[a-z_]+\.[a-z0-9_]+$/;

export interface PauseDeps {
  musique?: { pauser(): Promise<string[]>; reprendre(lecteurs: string[]): Promise<void> };
  son?: () => { etat(): Promise<EtatSon>; volume(cible: "tele", valeur: number): Promise<EtatSon> } | undefined;
  log?: (l: string) => void;
}

export function pauseMaison(d: PauseDeps): () => Promise<() => Promise<void>> {
  const log = d.log ?? (() => {});
  return async () => {
    let lecteurs: string[] = [];
    try { lecteurs = (await d.musique?.pauser()) ?? []; } catch { log("[appel] la musique n'a pas pu être mise en pause"); }
    let tele: number | undefined;
    const client = (() => { try { return d.son?.(); } catch { return undefined; } })();
    if (client) {
      try {
        const e = await client.etat();
        if (typeof e.tele.volume === "number" && e.tele.volume > 0) {
          tele = e.tele.volume;
          await client.volume("tele", 0);
        }
      } catch { log("[appel] le son de la télé n'a pas pu être coupé"); }
    }
    return async () => {
      if (lecteurs.length) {
        try { await d.musique?.reprendre(lecteurs); } catch { log("[appel] la musique n'a pas pu reprendre"); }
      }
      if (tele !== undefined && client) {
        try {
          const e = await client.etat();
          // Quelqu'un a remonté la télé pendant l'appel : on la laisse.
          if (e.tele.volume === 0) await client.volume("tele", tele);
        } catch { log("[appel] le son de la télé n'a pas pu être remis"); }
      }
    };
  };
}

export interface AnnonceDeps {
  ha: { call(domain: string, service: string, entities: string[], data: Record<string, unknown>): Promise<unknown> };
  /** Le réglage `maison_voix` (le `media_player.*`). */
  lecteur: () => string | undefined;
  /** L'entité de synthèse de la voix d'Igor (`tts.*`). */
  tts: () => string | undefined;
}

export function annonceAppel(d: AnnonceDeps): (texte: string) => Promise<unknown> {
  return async (texte) => {
    const lecteur = d.lecteur();
    const tts = d.tts();
    if (!lecteur || !ENTITE.test(lecteur) || !tts || !ENTITE.test(tts)) return undefined;
    return direAnnonce("appel", texte, () => d.ha.call("tts", "speak", [tts], { media_player_entity_id: lecteur, message: texte }));
  };
}
