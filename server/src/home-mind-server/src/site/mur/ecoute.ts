/**
 * La conversation vocale vue du mur (l'oreille d'Igor parle au cœur sans Home Assistant).
 *
 * Un seul état, pour tous les murs : l'oreille entend « Igor » (`ecouter`), puis envoie la phrase
 * (`demander`), puis le tour finit par une réponse (`finir`, le plan est alors déjà publié) ou un
 * échec (`echec`). `GET /toile/etat` le rend dans `vocal` : la page du mur ouvre alors LA page d'une
 * demande écrite, avec la phrase entendue (aucun écran de plus). Chaque tour porte un `id` croissant :
 * la page ne le traite qu'une fois. L'écoute expire seule au bout de 20 s, un tour au bout de 3 min.
 */
export type PhaseVocale = "ecoute" | "demande" | "fin" | "echec" | "silence";

export interface EtatVocal {
  id: number;
  phase: PhaseVocale;
  demande?: string;
}

export const ECOUTE_MS = 20_000;
export const TOUR_VOCAL_MS = 180_000;
/** Une fin ou un échec se lit encore 30 s : le temps que chaque mur l'apprenne. */
export const FIN_MS = 30_000;

/** Juste après un arrêt (Stop, ×, « tais-toi »), une écoute annoncée ne rouvre pas la zone du mur : l'oreille d'avant
 * la 0.102.1 redisait « j'écoute » en abandonnant son écoute (retours du 21 décembre 2026). */
export const SOURD_APRES_ARRET_MS = 2_500;

/**
 * Ce que l'oreille sait vraiment et dit au mur (0.103.0, croquis 171) : `entend`, une voix est détectée pendant
 * qu'elle attend un ordre ; `dit`, la réponse d'Igor sort des enceintes. Deux booléens, rien du son. Chacun retombe
 * seul si le signal de fin se perd ; sans aucun signal depuis 10 min, l'oreille est tenue pour ancienne et le mur
 * garde sa durée estimée.
 */
export interface VoixOreille {
  entend: boolean;
  dit: boolean;
}
export const ENTEND_MS = 10_000;
export const DIT_MS = 150_000;
export const VOIX_CONNUE_MS = 600_000;

export class EcouteMur {
  private etat?: EtatVocal & { a: number };
  private n = 0;
  private signal?: { entend: number | null; dit: number | null; a: number };

  constructor(private readonly now: () => number = Date.now) {}

  /** « Igor » a été entendu : le mur passe en écoute. Sans effet pendant un tour qui répond, ni juste après un arrêt. */
  ecouter(): void {
    const e = this.lire();
    if (e && e.phase === "demande") return;
    if (this.etat?.phase === "silence" && this.now() - this.etat.a < SOURD_APRES_ARRET_MS) return;
    this.etat = { id: ++this.n, phase: "ecoute", a: this.now() };
  }

  /** Le bouton du mur demande l'écoute : juste après un arrêt, elle doit quand même se voir. */
  redemander(): void {
    if (this.etat?.phase === "silence") this.etat = undefined;
  }

  /** La phrase entendue : le tour commence (le même id que l'écoute qui vient de passer, sinon un nouveau). */
  demander(texte: string): void {
    const e = this.lire();
    this.etat = { id: e && e.phase === "ecoute" ? e.id : ++this.n, phase: "demande", demande: texte.slice(0, 500), a: this.now() };
  }

  finir(): void {
    if (this.etat?.phase === "demande") this.etat = { ...this.etat, phase: "fin", a: this.now() };
  }

  echec(): void {
    if (this.etat?.phase === "demande") this.etat = { ...this.etat, phase: "echec", a: this.now() };
  }

  /** « Tais-toi » (0.96.0, llm/silence.ts) : le mur ferme la réponse d'Igor qu'il montre, sans ouvrir de page. */
  taire(): void {
    this.etat = { id: ++this.n, phase: "silence", a: this.now() };
    if (this.signal) this.signal = { entend: null, dit: null, a: this.signal.a };
  }

  /** L'oreille signale ce qui a changé (un champ absent ne change pas). */
  signaler(s: { entend?: boolean; dit?: boolean }): void {
    const t = this.now();
    const avant = this.signal ?? { entend: null, dit: null, a: t };
    this.signal = {
      entend: s.entend === undefined ? avant.entend : s.entend ? t : null,
      dit: s.dit === undefined ? avant.dit : s.dit ? t : null,
      a: t,
    };
  }

  /** Les deux signaux du moment, ou undefined si l'oreille n'en envoie pas. */
  voix(): VoixOreille | undefined {
    const s = this.signal;
    if (!s) return undefined;
    const t = this.now();
    if (t - s.a > VOIX_CONNUE_MS) {
      this.signal = undefined;
      return undefined;
    }
    return { entend: s.entend !== null && t - s.entend <= ENTEND_MS, dit: s.dit !== null && t - s.dit <= DIT_MS };
  }

  /** Une écoute qui n'est suivie de rien (faux départ) s'arrête. */
  annuler(): void {
    if (this.etat?.phase === "ecoute") this.etat = undefined;
  }

  lire(): EtatVocal | undefined {
    const e = this.etat;
    if (!e) return undefined;
    const limite = e.phase === "ecoute" ? ECOUTE_MS : e.phase === "demande" ? TOUR_VOCAL_MS : FIN_MS;
    if (this.now() - e.a > limite) {
      this.etat = undefined;
      return undefined;
    }
    const { a: _a, ...sans } = e;
    return sans;
  }
}
