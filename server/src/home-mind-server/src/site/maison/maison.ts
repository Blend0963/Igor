/**
 * La maison qui écoute (plan du 21 décembre 2026, partie « cœur ») : l'état commun que se partagent le mur, l'oreille
 * et le téléphone, en un seul objet monté par site/mur-branchement.ts.
 *
 *  - l'ARRÊT (C1) : les tours en cours du mur et de l'oreille (arret.ts), l'ordre `arreter` à l'oreille, la réponse
 *    du mur fermée ;
 *  - les ORDRES à l'oreille (C2, ordres-oreille.ts) sur le canal du mode discussion, en attente longue ;
 *  - la SOURDINE (C3, sourdine.ts) : bouton, voix, clé ; ordre `sourdine` à l'oreille, notification `sourdine` ;
 *  - le MODE INVITÉ (C4, invite.ts) : ordre `invite` à l'oreille, notification `invite` ;
 *  - le LOCUTEUR (C6, memory/qui-parle.ts) : la note est TOUJOURS journalisée ; le mur ne voit `locuteur` et `seul`
 *    que réglage `reconnaissance_voix` en marche ; les sessions d'invité (session-invite.ts) effacées après 20 min.
 * La sourdine et le mode invité sont gardés dans `maison-ecoute.json` (mode 600), relus au démarrage.
 */
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { EtatDiscussion } from "../mur/discussion.js";
import { etatCle, type LireEtat } from "../mur-types.js";
import { OrdresOreille } from "./ordres-oreille.js";
import { ToursEnCours } from "./arret.js";
import { Sourdine, type CauseSourdine, type DureeSourdine, type EtatSourdine } from "./sourdine.js";
import { ModeInvite, type ParQui, type ReglageInvite } from "./invite.js";
import { SessionsInvite, type MagasinSessions } from "./session-invite.js";
import { REGLAGES_LOCUTEUR_DEFAUT, quiParle, type EtatLocuteur, type ReglagesLocuteur, type Verdict } from "../../memory/qui-parle.js";

/** « Seul » : aucune autre voix depuis 30 min (croquis 167, M4). */
export const SEUL_MS = 30 * 60_000;
/** Le locuteur reste montré au mur 2 min après la phrase. */
export const LOCUTEUR_MONTRE_MS = 2 * 60_000;
export const TIC_MS = 15_000;
export const FICHIER_MAISON_ECOUTE = "maison-ecoute.json";

export type TypeNotification = "alarme" | "sourdine" | "invite";

export interface MaisonOptions {
  discussion: EtatDiscussion;
  /** Une notification typée aux téléphones du propriétaire (DeviceMessages.notifierMaison). */
  notifier?: (type: TypeNotification, titre: string, texte: string, extra: Record<string, unknown>) => void;
  /** L'état d'une entité (la clé de la maison). */
  readState: LireEtat;
  /** Un réglage du cœur (le magasin), ou undefined : le défaut. */
  reglage?: (cle: string) => unknown;
  /** Le prénom montré quand la voix est reconnue (B2). */
  nomProprietaire?: () => string | undefined;
  fuseau?: () => string;
  /** « Tais-toi » au mur : la réponse affichée se ferme (site/mur/ecoute.ts). */
  taire?: () => void;
  /** L'écoute demandée au doigt sur le mur (site/mur/ecoute.ts) : redemandée, ou abandonnée. */
  ecoute?: { redemander: () => void; annuler: () => void };
  fichier?: string;
  now?: () => number;
  log?: (ligne: string) => void;
}

const nombre = (v: unknown, defaut: number): number => (typeof v === "number" && Number.isFinite(v) && v >= -1 && v <= 1 ? v : defaut);
const CAUSE_DITE: Record<CauseSourdine, string> = { bouton: "au bouton", voix: "à la voix", cle: "la clé est retirée" };

export class MaisonEcoute {
  readonly ordres: OrdresOreille;
  readonly tours = new ToursEnCours();
  readonly sourdine: Sourdine;
  readonly invite: ModeInvite;
  readonly sessions: SessionsInvite;
  private dernierLocuteur?: { etat: EtatLocuteur; a: number };
  private derniereAutreVoix?: number;
  private dernierReconnu?: number;
  private readonly now: () => number;
  private readonly log: (ligne: string) => void;
  private minuterie?: ReturnType<typeof setInterval>;

  constructor(private readonly o: MaisonOptions) {
    this.now = o.now ?? Date.now;
    this.log = o.log ?? (() => {});
    this.ordres = new OrdresOreille(o.discussion, this.now);
    this.sessions = new SessionsInvite({ now: this.now });
    const garde = this.lireFichier();
    this.sourdine = new Sourdine({
      now: this.now,
      ...(o.fuseau ? { fuseau: o.fuseau } : {}),
      depart: garde.sourdine ?? null,
      surChangement: (e) => this.sourdineChangee(e),
    });
    this.invite = new ModeInvite({ now: this.now, depart: garde.invite ?? null, surChangement: (a) => this.inviteChange(a) });
    // Au retour de l'oreille (et à son premier rapport après le démarrage du cœur), l'état gardé lui est reposé.
    this.ordres.surRetour(() => {
      if (this.sourdine.lire()) this.ordres.poser({ type: "sourdine", active: true });
      if (this.invite.actif()) this.ordres.poser({ type: "invite", actif: true });
    });
  }

  /** L'arrêt (le mur : Stop ou un toucher sur sa zone ; l'oreille : un mot d'arrêt). Rend le nombre de tours annulés. */
  arreter(source: "mur" | "oreille"): number {
    const n = this.tours.annuler();
    this.ordres.poser({ type: "arreter" });
    try { this.o.taire?.(); } catch { /* le mur ferme sa réponse à la prochaine lecture */ }
    this.log(`[maison] arrêt demandé (${source === "mur" ? "le mur" : "l'oreille"}), ${n} tour(s) annulé(s)`);
    return n;
  }

  /**
   * « Demander à Igor » touché sur le mur : l'oreille prend la phrase qui suit, sans le nom. Le mur n'a pas de micro ;
   * il ne montre « Igor écoute » que quand l'oreille le dit (POST /site/app/igor/ecoute). `actif` faux : on renonce
   * (le clavier est demandé), sans toucher à rien d'autre. Rend pourquoi c'est impossible, ou null.
   */
  ecouter(actif: boolean): "sourdine" | "invite" | "sans_oreille" | null {
    if (actif) {
      if (this.sourdine.lire()) return "sourdine";
      if (this.invite.actif()) return "invite";
      if (!this.o.discussion.presente()) return "sans_oreille";
    }
    if (actif) this.o.ecoute?.redemander(); else this.o.ecoute?.annuler();
    this.ordres.poser({ type: "ecouter", actif });
    this.log(`[maison] écoute ${actif ? "demandée" : "abandonnée"} au mur`);
    return null;
  }

  reglerSourdine(active: boolean, duree: DureeSourdine | undefined, cause: CauseSourdine): EtatSourdine | null {
    return this.sourdine.regler(active, { cause, ...(duree ? { duree } : {}) });
  }

  /** Les options d'un tour du mur : en mode invité, sa propre session (effacée après 20 min), jamais celle du mur. */
  optionsTourMur(appareil: string, signal: AbortSignal): { signal: AbortSignal; invite?: true; conversationId?: string } {
    return this.invite.actif() ? { signal, invite: true, conversationId: this.sessions.pour(appareil) } : { signal };
  }

  reglerInvite(actif: boolean, par: ParQui): ReglageInvite {
    return this.invite.regler(actif, par);
  }

  reglagesLocuteur(): ReglagesLocuteur {
    const r = this.o.reglage ?? (() => undefined);
    const d = REGLAGES_LOCUTEUR_DEFAUT;
    return {
      actif: r("reconnaissance_voix") === true,
      seuilHaut: nombre(r("locuteur_seuil_haut"), d.seuilHaut),
      seuilBas: nombre(r("locuteur_seuil_bas"), d.seuilBas),
      seuilOrdres: nombre(r("locuteur_seuil_ordres"), d.seuilOrdres),
    };
  }

  ordresSansNom(): boolean {
    return this.o.reglage?.("ordres_sans_nom") === true;
  }

  /**
   * La mesure de l'oreille pour une phrase : le verdict (memory/qui-parle.ts). La note est TOUJOURS journalisée (la
   * semaine d'observation), jamais la phrase.
   */
  noterLocuteur(appareil: string, locuteur: unknown): Verdict {
    const r = this.reglagesLocuteur();
    const v = quiParle({ oreille: true }, locuteur, r);
    const t = this.now();
    this.log(`[maison] locuteur ${appareil} : ${v.score !== undefined ? `note ${v.score.toFixed(2)}` : "sans note"}, ${v.etat ?? "inconnu"}${r.actif ? "" : " (observation)"}`);
    if (r.actif) {
      const etat = v.etat ?? "inconnu";
      this.dernierLocuteur = { etat, a: t };
      if (etat === "reconnu") this.dernierReconnu = t;
      else this.derniereAutreVoix = t;
    }
    return v;
  }

  /** Les champs ajoutés à `GET /toile/etat` (contrat du plan). */
  etatMur(): { proprietaire: string | null; sourdine: EtatSourdine | null; invite: boolean; seul: boolean | null; locuteur: { nom: string | null; etat: EtatLocuteur } | null } {
    const r = this.reglagesLocuteur();
    const t = this.now();
    const l = r.actif && this.dernierLocuteur && t - this.dernierLocuteur.a <= LOCUTEUR_MONTRE_MS ? this.dernierLocuteur : undefined;
    const sourdine = this.sourdine.lire();
    const invite = this.invite.actif();
    let seul: boolean | null = null;
    if (r.actif && this.ordresSansNom()) {
      const autre = this.derniereAutreVoix !== undefined && t - this.derniereAutreVoix < SEUL_MS;
      const moi = this.dernierReconnu !== undefined && t - this.dernierReconnu < SEUL_MS;
      seul = moi && !autre && !invite && !sourdine;
    }
    return { proprietaire: this.o.nomProprietaire?.() ?? null, sourdine, invite, seul, locuteur: l ? { nom: l.etat === "reconnu" ? this.o.nomProprietaire?.() ?? null : null, etat: l.etat } : null };
  }

  /** Les champs lus par l'application du téléphone (`GET /site/app/igor/maison`, `GET /site/app/me`). */
  etatTelephone(): { sourdine: EtatSourdine | null; invite: boolean } {
    return { sourdine: this.sourdine.lire(), invite: this.invite.actif() };
  }

  /** La minuterie : fin des sourdines à durée, la clé, l'effacement des sessions d'invité. */
  tic(magasin?: MagasinSessions, personne?: string): void {
    this.sourdine.tic(etatCle(this.o.readState));
    if (magasin && personne) void this.sessions.purger(magasin, personne).then((n) => { if (n) this.log(`[maison] ${n} session(s) d'invité effacée(s)`); }).catch(() => this.log("[maison] effacement des sessions d'invité en échec"));
  }

  demarrer(magasin?: () => MagasinSessions | undefined, personne?: () => string | undefined): void {
    if (this.minuterie) return;
    this.minuterie = setInterval(() => this.tic(magasin?.(), personne?.()), TIC_MS);
    this.minuterie.unref?.();
  }

  arreterMinuterie(): void {
    if (this.minuterie) clearInterval(this.minuterie);
    this.minuterie = undefined;
  }

  private sourdineChangee(e: EtatSourdine | null): void {
    this.ordres.poser({ type: "sourdine", active: !!e });
    this.log(`[maison] sourdine ${e ? `mise (${e.cause})` : "levée"}`);
    this.notifier("sourdine", e ? "Igor est en sourdine" : "Igor vous écoute de nouveau", e ? `Le micro de la maison est fermé (${CAUSE_DITE[e.cause]}).` : "Le micro de la maison est rouvert.", { active: !!e, jusqu_a: e?.jusqu_a ?? null, cause: e?.cause ?? null });
    this.ecrire();
  }

  private inviteChange(actif: boolean): void {
    this.ordres.poser({ type: "invite", actif });
    this.log(`[maison] mode invité ${actif ? "ouvert" : "fermé"}`);
    this.notifier("invite", actif ? "Mode invité" : "Mode maison", actif ? "Igor ne parle plus de rien de personnel et attend son nom." : "Igor est de nouveau à vous.", { actif });
    this.ecrire();
  }

  private notifier(type: TypeNotification, titre: string, texte: string, extra: Record<string, unknown>): void {
    try { this.o.notifier?.(type, titre, texte, extra); } catch { this.log("[maison] notification au téléphone en échec"); }
  }

  private lireFichier(): { sourdine?: EtatSourdine | null; invite?: { actif: boolean; depuis?: number } } {
    const f = this.o.fichier;
    if (!f || !existsSync(f)) return {};
    try {
      const v = JSON.parse(readFileSync(f, "utf8")) as Record<string, unknown>;
      return v && typeof v === "object" ? (v as { sourdine?: EtatSourdine | null; invite?: { actif: boolean } }) : {};
    } catch {
      this.log("[maison] maison-ecoute.json illisible : sourdine et mode invité repartent arrêtés");
      return {};
    }
  }

  private ecrire(): void {
    const f = this.o.fichier;
    // Appelé depuis les constructeurs des états : ils peuvent ne pas exister encore.
    if (!f || !this.sourdine || !this.invite) return;
    try {
      const tmp = `${f}.tmp`;
      writeFileSync(tmp, JSON.stringify({ sourdine: this.sourdine.exporter(), invite: this.invite.exporter() }), { mode: 0o600 });
      renameSync(tmp, f);
      chmodSync(f, 0o600);
    } catch (e) {
      this.log(`[maison] maison-ecoute.json non écrit : ${e instanceof Error ? e.message : "erreur"}`);
    }
  }
}
