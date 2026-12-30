/**
 * Le niveau 1 de la musique (sans modèle, gratuit) : « mets du jazz », « mets mon Flow », « pause », « suivant »,
 * « c'est quoi ce morceau ? », « bonne nuit » (fondu puis arrêt, seulement quand de la musique joue), « ma
 * musique », « les enceintes ». Quand une recherche donne plusieurs réponses : « Lequel ? » (une pièce question),
 * et la phrase suivante du même mur, dans la minute (« le deuxième », « 2 », un nom), joue le choix.
 * NON ESSAYÉ contre un vrai Music Assistant.
 */
import { normaliser, RAISON_NIVEAU1 } from "../site/toile.js";
import { versPieceIgor, type PlanToile } from "../site/toile-pieces.js";
import type { PieceIgor } from "../pieces/schema.js";
import { ErreurMusique, type ElementMusique, type MusicAssistant } from "./ma.js";
import type { Commande, Lecteur } from "./lecteur.js";

export const CHOIX_MS = 60_000;

const nettoyer = (q: string): string => normaliser(q).replace(/[!?.,;:]+/g, " ").replace(/\s+/g, " ").trim().replace(/^(igor )+/, "").replace(/( igor)+$/, "").replace(/ s'il te plait$| s'il vous plait$/, "").trim();

const COMMANDES: Array<[RegExp, Commande, string]> = [
  [/^(pause|mets? (la musique )?en pause|stop(pe)? la musique|arrete la musique|coupe la musique)$/, "pause", "Pause."],
  [/^(reprends?( la musique)?|remets? la musique|relance la musique)$/, "lecture", "C'est reparti."],
  [/^(suivant|(chanson|morceau|titre) suivante?|passe( au suivant| a la suivante)?|la suivante|le suivant)$/, "suivant", "Suivant."],
  [/^(precedente?|(chanson|morceau|titre) precedente?|reviens? en arriere)$/, "precedent", "Précédent."],
];
const QUOI = /(c'?est quoi|qu'?est[- ]ce que c'?est|quel est|quelle est) (ce|cette|le|la) (morceau|chanson|musique|titre)|qu'?est[- ]ce qui (joue|passe)|c'?est quoi qui (joue|passe)/;
const METS = /^(?:mets|joue|lance|ecouter?)(?: moi| nous)? (du |de la |de l'|des |le |la |les |l'|un peu de |mon |ma |mes )?(.{2,60})$/;
const ORDINAUX = ["premier|premiere|un|1", "deuxieme|second|seconde|deux|2", "troisieme|trois|3", "quatrieme|quatre|4"];

const plan = (phrase: string, pieces: Array<PieceIgor | undefined> = [], question?: string): PlanToile => {
  const p = pieces.filter((x): x is PieceIgor => !!x);
  return { v: 1, phrase, pieces: p, suite: [], niveau: 1, raison: RAISON_NIVEAU1, ...(question ? { question } : {}) };
};
const piece = (type: string, ref: Record<string, unknown> = {}): PieceIgor | undefined => versPieceIgor({ type, ...ref } as never);

export class PhrasesMusique {
  private choix = new Map<string, { a: number; elements: ElementMusique[] }>();
  constructor(private readonly ma: MusicAssistant, private readonly lecteur: Lecteur, private readonly now: () => number = Date.now) {}

  private async jouer(e: ElementMusique): Promise<PlanToile> {
    const lecteur = await this.lecteur.parDefaut();
    if (!lecteur) return plan("La musique n'est pas réglée.");
    await this.ma.lancer(lecteur, { media: e.uri, type: e.type, enqueue: "play" });
    return plan(`Je mets ${e.nom}${e.artiste && e.type !== "artist" ? `, de ${e.artiste}` : ""}.`, [piece("musique")]);
  }

  /**
   * Le plan de la phrase, ou undefined si elle n'est pas pour la musique. Sans le droit `son` du rôle (par défaut),
   * aucune phrase d'action (jouer, pause, suivant, bonne nuit, le choix de « Lequel ? ») : elle passe à Igor, dont
   * les outils de son suivent le même droit. Seules les lectures (ce qui joue, la bibliothèque) restent.
   */
  async reconnaitre(question: string, appareil = "mur", o: { son?: boolean } = {}): Promise<PlanToile | undefined> {
    try {
      return await this.essayer(nettoyer(question), appareil, o.son === true);
    } catch (e) {
      return plan(e instanceof ErreurMusique && e.code === "non_reglee" ? "La musique n'est pas réglée : Igor n'a pas trouvé Music Assistant dans Home Assistant." : e instanceof ErreurMusique && e.code === "encours" ? "Music Assistant prépare encore la liste précédente." : "La musique ne répond pas.");
    }
  }

  private async essayer(q: string, appareil: string, son: boolean): Promise<PlanToile | undefined> {
    // La réponse à « Lequel ? ».
    const attente = this.choix.get(appareil);
    if (son && attente && this.now() - attente.a < CHOIX_MS) {
      const i = ORDINAUX.findIndex((o) => new RegExp(`^(le |la |l')?(${o})( choix)?$`).test(q));
      const choisi = i >= 0 ? attente.elements[i] : attente.elements.find((e) => q.length >= 3 && normaliser(e.nom).includes(q));
      if (choisi) { this.choix.delete(appareil); return this.jouer(choisi); }
    }
    for (const [re, c, phrase] of COMMANDES) {
      if (!re.test(q)) continue;
      if (!son) return undefined;
      const lecteur = await this.lecteur.parDefaut();
      if (!lecteur) return plan("La musique n'est pas réglée : Igor n'a pas trouvé Music Assistant dans Home Assistant.");
      await this.lecteur.commande(lecteur, c);
      return plan(phrase, [piece("musique")]);
    }
    if (QUOI.test(q)) {
      const lecteur = await this.lecteur.parDefaut();
      const e = lecteur ? (await this.lecteur.lire(lecteur, false)).etat : undefined;
      if (!e || e.etat !== "lecture" || !e.titre) return plan("Rien ne joue sur les enceintes d'Igor.");
      return plan(`C'est ${e.titre}${e.artiste ? `, de ${e.artiste}` : ""}.`, [piece("musique")]);
    }
    if (/^bonne nuit$/.test(q)) {
      if (!son) return undefined;
      const joue = await this.lecteur.quiJoue();
      if (!joue.length) return undefined;
      void this.lecteur.bonneNuit().catch(() => {});
      return plan("Bonne nuit. J'arrête la musique en douceur.");
    }
    if (/^(ma musique|ma bibliotheque|la bibliotheque|bibliotheque|musique)$/.test(q)) return plan("Votre musique.", [piece("musique"), piece("bibliotheque")]);
    if (/^(les )?enceintes$|^sur quelles? enceintes?/.test(q)) return plan("Les enceintes.", [piece("enceintes")]);
    const m = METS.exec(q);
    if (!son) return undefined;
    if (!m || /^(la )?musique$|en pause$/.test(m[2])) return m && /^(la )?musique$/.test(m[2]) ? this.essayer("reprends", appareil, son) : undefined;
    const article = (m[1] ?? "").trim();
    const nom = m[2].trim();
    const r = await this.ma.chercher(nom, { limite: 5 });
    const possessif = /^(mon|ma|mes)$/.test(article);
    const genre = /^(du|de la|de l'|des|un peu de)$/.test(article);
    const ordre = possessif ? [r.playlists, r.radios, r.albums, r.artistes, r.titres] : genre ? [r.playlists, r.radios, r.artistes, r.albums, r.titres] : [r.artistes, r.albums, r.titres, r.playlists, r.radios];
    const tous = ordre.flat();
    if (!tous.length) return plan(`Je ne trouve pas « ${nom} ».`);
    const exact = tous.find((e) => normaliser(e.nom) === nom);
    if (exact || genre) return this.jouer(exact ?? tous[0]);
    const candidats = tous.filter((e, i) => tous.findIndex((x) => normaliser(x.nom) === normaliser(e.nom) && x.type === e.type) === i).slice(0, 4);
    if (candidats.length === 1) return this.jouer(candidats[0]);
    this.choix.set(appareil, { a: this.now(), elements: candidats });
    const TYPES: Record<string, string> = { track: "titre", album: "album", artist: "artiste", playlist: "playlist", radio: "radio" };
    const qp = piece("question", { question: "Lequel ?", choix: candidats.map((e) => ({ texte: e.nom.slice(0, 60), detail: [TYPES[e.type], e.artiste].filter(Boolean).join(" · ").slice(0, 80) })) });
    return plan("Lequel ?", [qp], qp?.id);
  }
}
