/**
 * L'origine d'un fait et les faits oubliés (contrat K4, page « Mémoire »).
 *
 * Shodh ne garde d'un fait que son texte, sa catégorie, sa confiance et ses dates : d'où il
 * vient (la porte, le fil, l'heure, la phrase de la personne, le message d'origine) est écrit
 * ici, à côté, dans `memoire-origine.db` (sqlite), à la création du fait par l'extracteur
 * (llm/tool-handler.ts `extractAndStoreFacts`) ou par la page.
 *
 * Les faits oubliés (par le nettoyage automatique, jobs/memory-cleanup.ts, ou par la personne
 * depuis la page) sont gardés OUBLIES_JOURS jours, avec leur origine, pour pouvoir être rendus.
 * Rien de ceci ne quitte le serveur autrement que par les routes du propriétaire.
 */
import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";

export const PORTES = ["assist", "voix", "site", "telephone", "autoradio", "pc"] as const;
export type Porte = (typeof PORTES)[number];
/** La phrase d'origine gardée : 500 caractères au plus. */
export const PHRASE_MAX = 500;
/** Ce qui est oublié se rend pendant 30 jours. */
export const OUBLIES_JOURS = 30;
const JOUR = 86_400_000;

export interface Origine {
  porte: Porte;
  /** L'identifiant du fil (K3), sans le préfixe `mado-thread:`. */
  filId?: string;
  /** L'heure où le fait a été appris (ms). */
  a: number;
  phrase?: string;
  /** Le message d'origine dans la conversation (pour l'effacer avec le fait). */
  messageId?: string;
  /** La conversation du message d'origine (identifiant complet). */
  conversationId?: string;
  /** Appris à la demande (« retiens que… ») plutôt que deviné. */
  demande?: boolean;
  /** Corrigé par la personne depuis la page. */
  corrige?: boolean;
  /** Ajouté à la main sur la page (pas appris dans une conversation). */
  main?: boolean;
}

export type RaisonOubli = "nettoyage" | "vous";

export interface FaitOublie {
  id: string;
  texte: string;
  categorie: string;
  confiance: number;
  oublieA: number;
  raison: RaisonOubli;
  origine?: Origine;
}

const THREAD = "mado-thread:";

/**
 * La porte d'une conversation : un fil du site, l'application, la page d'Igor, la voix ou Assist.
 * `porte` : celle que le tour a dite lui-même (C7, mémoire commune : la voix de la maison, le téléphone ou l'autoradio
 * écrivent tous dans `mado-user:`, l'identifiant ne suffit plus à les distinguer) ; elle l'emporte.
 */
export function porteDeConversation(conversationId: string | undefined, isVoice: boolean | undefined, porte?: Porte): { porte: Porte; filId?: string } {
  if (porte && (PORTES as readonly string[]).includes(porte)) return { porte };
  if (conversationId?.startsWith(`${THREAD}app-`)) return { porte: "telephone" };
  if (conversationId?.startsWith(THREAD)) return { porte: "site", filId: conversationId.slice(THREAD.length) };
  if (conversationId?.startsWith("site-")) return { porte: "site" };
  return { porte: isVoice ? "voix" : "assist" };
}

interface LigneOrigine {
  fait_id: string; personne: string; porte: string; fil_id: string | null; conversation_id: string | null;
  message_id: string | null; a: number; phrase: string | null; demande: number; corrige: number; main: number;
}
interface LigneOubli {
  id: string; personne: string; texte: string; categorie: string; confiance: number; oublie_a: number; raison: string; origine: string | null;
}

function versOrigine(l: LigneOrigine): Origine {
  return {
    porte: l.porte as Porte,
    ...(l.fil_id ? { filId: l.fil_id } : {}),
    a: l.a,
    ...(l.phrase ? { phrase: l.phrase } : {}),
    ...(l.message_id ? { messageId: l.message_id } : {}),
    ...(l.conversation_id ? { conversationId: l.conversation_id } : {}),
    ...(l.demande ? { demande: true } : {}),
    ...(l.corrige ? { corrige: true } : {}),
    ...(l.main ? { main: true } : {}),
  };
}

export class OrigineFaits {
  private db: Database.Database;
  private readonly now: () => number;

  constructor(path = ":memory:", now: () => number = Date.now) {
    this.now = now;
    this.db = new Database(path);
    if (path !== ":memory:") this.db.pragma("journal_mode = WAL");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS origine (
        fait_id TEXT PRIMARY KEY,
        personne TEXT NOT NULL,
        porte TEXT NOT NULL,
        fil_id TEXT,
        conversation_id TEXT,
        message_id TEXT,
        a INTEGER NOT NULL,
        phrase TEXT,
        demande INTEGER NOT NULL DEFAULT 0,
        corrige INTEGER NOT NULL DEFAULT 0,
        main INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_origine_personne ON origine(personne);
      CREATE TABLE IF NOT EXISTS oublies (
        id TEXT PRIMARY KEY,
        personne TEXT NOT NULL,
        texte TEXT NOT NULL,
        categorie TEXT NOT NULL,
        confiance REAL NOT NULL,
        oublie_a INTEGER NOT NULL,
        raison TEXT NOT NULL,
        origine TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_oublies_personne ON oublies(personne, oublie_a);
    `);
  }

  /** L'heure du magasin (ms). */
  maintenant(): number {
    return this.now();
  }

  /** Écrit l'origine d'un fait qui vient d'être créé. */
  noter(personne: string, faitId: string, o: Origine): void {
    if (!(PORTES as readonly string[]).includes(o.porte)) throw new Error(`porte inconnue : ${String(o.porte)}`);
    this.db
      .prepare(
        `INSERT OR REPLACE INTO origine (fait_id, personne, porte, fil_id, conversation_id, message_id, a, phrase, demande, corrige, main)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        faitId, personne, o.porte, o.filId ?? null, o.conversationId ?? null, o.messageId ?? null,
        Math.floor(o.a), o.phrase ? o.phrase.slice(0, PHRASE_MAX) : null, o.demande ? 1 : 0, o.corrige ? 1 : 0, o.main ? 1 : 0
      );
  }

  lire(faitId: string): Origine | undefined {
    const l = this.db.prepare(`SELECT * FROM origine WHERE fait_id = ?`).get(faitId) as LigneOrigine | undefined;
    return l ? versOrigine(l) : undefined;
  }

  /** Toutes les origines connues d'une personne, par identifiant de fait. */
  toutes(personne: string): Map<string, Origine> {
    const lignes = this.db.prepare(`SELECT * FROM origine WHERE personne = ?`).all(personne) as LigneOrigine[];
    return new Map(lignes.map((l) => [l.fait_id, versOrigine(l)]));
  }

  /** Le fait corrigé a un nouvel identifiant : l'origine le suit, marquée « corrigé par vous ». */
  deplacer(ancien: string, nouveau: string): void {
    this.db.prepare(`UPDATE origine SET fait_id = ?, corrige = 1 WHERE fait_id = ?`).run(nouveau, ancien);
  }

  effacer(faitId: string): void {
    this.db.prepare(`DELETE FROM origine WHERE fait_id = ?`).run(faitId);
  }

  /**
   * Un fait vient d'être effacé de Shodh : il est gardé ici, avec son origine (sans la phrase
   * quand le message d'origine a été effacé aussi). Rend l'identifiant de l'oubli.
   */
  oublier(
    personne: string,
    fait: { id: string; content: string; category: string; confidence: number },
    raison: RaisonOubli,
    options: { sansPhrase?: boolean } = {}
  ): string {
    const origine = this.lire(fait.id);
    if (origine && options.sansPhrase) {
      delete origine.phrase;
      delete origine.messageId;
    }
    const id = randomUUID();
    this.db
      .prepare(`INSERT INTO oublies (id, personne, texte, categorie, confiance, oublie_a, raison, origine) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id, personne, fait.content, fait.category, fait.confidence, this.now(), raison, origine ? JSON.stringify(origine) : null);
    this.effacer(fait.id);
    return id;
  }

  /** Ce qui a été oublié ces 30 derniers jours, le plus récent d'abord. */
  oublies(personne: string): Array<{ id: string; texte: string; oublieA: number; raison: RaisonOubli }> {
    const depuis = this.now() - OUBLIES_JOURS * JOUR;
    return (
      this.db
        .prepare(`SELECT id, texte, oublie_a, raison FROM oublies WHERE personne = ? AND oublie_a >= ? ORDER BY oublie_a DESC`)
        .all(personne, depuis) as Array<{ id: string; texte: string; oublie_a: number; raison: string }>
    ).map((l) => ({ id: l.id, texte: l.texte, oublieA: l.oublie_a, raison: l.raison as RaisonOubli }));
  }

  /** Reprend un fait oublié (de cette personne, encore dans les 30 jours) : il quitte la liste. */
  rendre(personne: string, id: string): FaitOublie | undefined {
    const l = this.db.prepare(`SELECT * FROM oublies WHERE id = ? AND personne = ? AND oublie_a >= ?`).get(id, personne, this.now() - OUBLIES_JOURS * JOUR) as
      | LigneOubli
      | undefined;
    if (!l) return undefined;
    this.db.prepare(`DELETE FROM oublies WHERE id = ?`).run(id);
    let origine: Origine | undefined;
    try {
      origine = l.origine ? (JSON.parse(l.origine) as Origine) : undefined;
    } catch {
      origine = undefined;
    }
    return { id: l.id, texte: l.texte, categorie: l.categorie, confiance: l.confiance, oublieA: l.oublie_a, raison: l.raison as RaisonOubli, ...(origine ? { origine } : {}) };
  }

  /** Les oubliés de plus de 30 jours partent pour de bon. */
  purger(): number {
    return this.db.prepare(`DELETE FROM oublies WHERE oublie_a < ?`).run(this.now() - OUBLIES_JOURS * JOUR).changes;
  }

  compterOublies(): number {
    return (this.db.prepare(`SELECT COUNT(*) n FROM oublies`).get() as { n: number }).n;
  }

  /** « Tout effacer » : les origines et les oubliés de la personne partent aussi. */
  effacerTout(personne: string): void {
    this.db.prepare(`DELETE FROM origine WHERE personne = ?`).run(personne);
    this.db.prepare(`DELETE FROM oublies WHERE personne = ?`).run(personne);
  }

  close(): void {
    this.db.close();
  }
}

/** L'instance partagée, posée au démarrage (index.ts) : l'extracteur et le nettoyage y écrivent. */
let partagee: OrigineFaits | undefined;
export function setOrigineFaits(o: OrigineFaits | undefined): void {
  partagee = o;
}
export function getOrigineFaits(): OrigineFaits | undefined {
  return partagee;
}
