/**
 * L'identifiant de l'intégration Music Assistant dans Home Assistant, trouvé par Igor quand le réglage
 * `musique_entree` est vide (conception du mur complet, L1). Le réglage garde toujours la priorité (ma.ts).
 *
 * Lu par le websocket du site (le même chemin que le registre du mur, site/mur/registre.ts) :
 * `{type: "config_entries/get", domain: "music_assistant"}` → la liste des entrées de configuration de ce domaine.
 * (L'API REST `GET /api/config/config_entries/entry?domain=…` existe aussi dans Home Assistant, mais la passerelle du
 * site n'a pas de lecture REST générique : le websocket suffit.) Les deux demandent un jeton administrateur.
 *
 * On garde l'entrée chargée (`state: "loaded"`) dont l'identifiant a la forme attendue ; plusieurs : la première.
 * Gardée 10 min ; un échec est réessayé après 1 min et laisse la dernière entrée connue. Ne lève jamais.
 * Le journal dit « trouvé », « absent » ou « illisible », jamais l'identifiant.
 * NON ESSAYÉ contre un vrai Home Assistant : le websocket est simulé dans les essais.
 */
export const ENTREE_FRAIS_MS = 600_000;
export const ENTREE_REESSAI_MS = 60_000;
const ENTREE = /^[A-Za-z0-9_-]{6,64}$/;

type Demander = (commande: { type: string; domain: string }) => Promise<unknown>;
export type EtatDetection = "inconnu" | "trouvee" | "absente" | "erreur";

export class DetecteurEntreeMusique {
  private derniere?: string;
  private luA = -Infinity;
  private essayeA = -Infinity;
  private enCours?: Promise<void>;
  etat: EtatDetection = "inconnu";

  constructor(private readonly demander: Demander, private readonly now: () => number = Date.now, private readonly log: (l: string) => void = () => {}) {}

  /** L'identifiant trouvé (peut-être aucun). */
  async entree(): Promise<string | undefined> {
    const t = this.now();
    const frais = this.etat === "trouvee" || this.etat === "absente" ? t - this.luA < ENTREE_FRAIS_MS : false;
    if (!frais && t - this.essayeA >= (this.etat === "erreur" ? ENTREE_REESSAI_MS : 0) && !this.enCours) {
      this.essayeA = t;
      this.enCours = this.lire().finally(() => { this.enCours = undefined; });
    }
    if (this.enCours) await this.enCours;
    return this.derniere;
  }

  private async lire(): Promise<void> {
    const avant = this.etat;
    let liste: unknown;
    try {
      liste = await this.demander({ type: "config_entries/get", domain: "music_assistant" });
    } catch {
      this.etat = "erreur";
      if (avant !== "erreur") this.log("[musique] Music Assistant : Home Assistant illisible (entrées de configuration)");
      return;
    }
    const entrees = Array.isArray(liste) ? liste : [];
    const ok = entrees.filter((e): e is Record<string, unknown> => !!e && typeof e === "object" && !Array.isArray(e))
      .filter((e) => e.domain === "music_assistant" && e.state === "loaded" && typeof e.entry_id === "string" && ENTREE.test(e.entry_id));
    const trouvee = ok[0]?.entry_id as string | undefined;
    this.luA = this.now();
    this.derniere = trouvee;
    this.etat = trouvee ? "trouvee" : "absente";
    if (this.etat !== avant) this.log(trouvee ? `[musique] Music Assistant trouvé dans Home Assistant${ok.length > 1 ? ` (${ok.length} entrées, la première gardée)` : ""}` : "[musique] Music Assistant absent ou non chargé dans Home Assistant");
  }
}
