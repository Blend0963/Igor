/**
 * Les musiques reconnues (conception « musiques reconnues » du 11 décembre 2026 dans l'atelier, contrat
 * figé) : le carnet, par personne, des reconnaissances RÉUSSIES de « C'est quoi cette chanson ? ».
 *
 * Un petit fichier SQLite `reconnues.db` à côté de la base (mode 600), ou en mémoire. Une ligne :
 *   {id: uuid, a: ms, titre ≤ 120, artiste ≤ 80, album ≤ 120 | null, dureeS: entier | null,
 *    deezer: chiffres ≤ 20 | null, appareil: "telephone" | "voiture" | "maison", fois ≥ 1}
 *
 *  - Même titre et même artiste (sans casse ni accents) dans les 10 min qui suivent la dernière fois :
 *    la ligne existante prend `fois + 1` et la nouvelle heure.
 *  - Plus vieux que 2 ans : effacé (`purger`, chaque jour) ; au-delà de 2 000 par personne : les plus
 *    anciens partent.
 *  - Jamais l'audio, la position ni la question ; jamais Home Assistant, le mur, la tablette ni la
 *    mémoire longue. Écrit seulement par musique/service.ts après une réponse « trouvée » (`rangeurReconnues`).
 *  - Les heures d'une personne sont strictement croissantes (au besoin avancées d'1 ms) : la page
 *    suivante (`avant`) ne perd jamais une ligne.
 */
import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { z } from "zod";

export const APPAREILS_MUSIQUE = ["telephone", "voiture", "maison"] as const;
export type AppareilMusique = (typeof APPAREILS_MUSIQUE)[number];

export const DOUBLON_MS = 10 * 60_000;
export const CONSERVATION_MS = 2 * 365 * 86_400_000;
export const RECONNUES_PAR_PERSONNE = 2000;
export const PAGE_MAX = 100;
export const PAGE_DEFAUT = 50;
export const TITRE_MAX = 120;
export const ARTISTE_MAX = 80;
export const ALBUM_MAX = 120;

const longueur = (max: number) => (v: string) => [...v].length <= max;
const morceauSchema = z.object({
  titre: z.string().min(1).refine(longueur(TITRE_MAX)),
  artiste: z.string().refine(longueur(ARTISTE_MAX)),
  album: z.string().min(1).refine(longueur(ALBUM_MAX)).nullable(),
  dureeS: z.number().int().min(1).max(86_400).nullable(),
  deezer: z.string().regex(/^[0-9]{1,20}$/).nullable(),
}).strict();

/** Ce que la reconnaissance donne à ranger (déjà nettoyé par musique/phrase.ts). */
export type Morceau = z.infer<typeof morceauSchema>;

export interface Reconnue extends Morceau {
  id: string;
  a: number;
  appareil: AppareilMusique;
  fois: number;
}

export interface Recherche {
  /** Seulement celles d'avant cette heure (ms), exclue. */
  avant?: number;
  /** Seulement celles de cette heure (ms) ou après. */
  depuis?: number;
  /** 1 à 100 (50 par défaut). */
  n?: number;
  /** Des mots du titre, de l'artiste ou de l'album (sans casse ni accents). */
  q?: string;
  appareil?: AppareilMusique;
}

/** Sans accents ni casse, espaces resserrés : pour comparer et chercher. */
export function plier(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

interface Ligne {
  id: string; personne: string; a: number; titre: string; artiste: string; album: string | null;
  duree_s: number | null; deezer: string | null; appareil: AppareilMusique; fois: number;
}

const versReconnue = (l: Ligne): Reconnue => ({
  id: l.id, a: l.a, titre: l.titre, artiste: l.artiste, album: l.album, dureeS: l.duree_s, deezer: l.deezer, appareil: l.appareil, fois: l.fois,
});

export class ReconnuesStore {
  private readonly db: Database.Database;
  private readonly now: () => number;

  constructor(o: { chemin?: string; now?: () => number } = {}) {
    this.now = o.now ?? Date.now;
    const chemin = o.chemin;
    // Le fichier naît en mode 600 (SQLite donne au journal WAL les droits du fichier) ; un ancien est resserré.
    if (chemin && chemin !== ":memory:") {
      if (!existsSync(chemin)) writeFileSync(chemin, "", { mode: 0o600 });
      chmodSync(chemin, 0o600);
    }
    this.db = new Database(chemin ?? ":memory:");
    this.db.pragma("journal_mode = WAL");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS reconnues (
        id TEXT PRIMARY KEY, personne TEXT NOT NULL, a INTEGER NOT NULL,
        titre TEXT NOT NULL, artiste TEXT NOT NULL, album TEXT, duree_s INTEGER, deezer TEXT,
        appareil TEXT NOT NULL, fois INTEGER NOT NULL DEFAULT 1,
        cle TEXT NOT NULL, recherche TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_reconnues_personne ON reconnues(personne, a);
    `);
  }

  fermer(): void {
    this.db.close();
  }

  /** Range un morceau reconnu pour `personne` (dédoublonné sur 10 min) ; jette s'il sort du contrat. */
  ranger(personne: string, morceau: Morceau, appareil: AppareilMusique): Reconnue {
    if (typeof personne !== "string" || !personne) throw new Error("personne manquante");
    if (!(APPAREILS_MUSIQUE as readonly string[]).includes(appareil)) throw new Error("appareil inconnu");
    const m = morceauSchema.parse(morceau);
    const cle = `${plier(m.titre)}\u0000${plier(m.artiste)}`;
    return this.db.transaction((): Reconnue => {
      const derniere = (this.db.prepare("SELECT MAX(a) AS a FROM reconnues WHERE personne = ?").get(personne) as { a: number | null }).a;
      const t = Math.max(this.now(), derniere === null ? 0 : derniere + 1);
      const meme = this.db.prepare("SELECT * FROM reconnues WHERE personne = ? AND cle = ? AND a >= ? ORDER BY a DESC LIMIT 1").get(personne, cle, t - DOUBLON_MS) as Ligne | undefined;
      if (meme) {
        this.db.prepare("UPDATE reconnues SET fois = fois + 1, a = ? WHERE id = ?").run(t, meme.id);
        return versReconnue({ ...meme, a: t, fois: meme.fois + 1 });
      }
      const id = randomUUID();
      this.db.prepare(`INSERT INTO reconnues (id, personne, a, titre, artiste, album, duree_s, deezer, appareil, fois, cle, recherche)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`).run(id, personne, t, m.titre, m.artiste, m.album, m.dureeS, m.deezer, appareil, cle, plier(`${m.titre} ${m.artiste} ${m.album ?? ""}`));
      // Au-delà de 2 000 : les plus anciens partent.
      this.db.prepare(`DELETE FROM reconnues WHERE personne = ? AND id NOT IN (
        SELECT id FROM reconnues WHERE personne = ? ORDER BY a DESC LIMIT ?)`).run(personne, personne, RECONNUES_PAR_PERSONNE);
      return { id, a: t, ...m, appareil, fois: 1 };
    })();
  }

  /** Les siennes, plus récentes d'abord ; `suite` : l'heure à donner comme `avant` pour la page suivante, ou null. */
  lister(personne: string, r: Recherche = {}): { reconnues: Reconnue[]; suite: number | null } {
    const n = Math.min(PAGE_MAX, Math.max(1, Math.floor(r.n ?? PAGE_DEFAUT)));
    const conditions = ["personne = ?"];
    const valeurs: unknown[] = [personne];
    if (r.avant !== undefined) { conditions.push("a < ?"); valeurs.push(r.avant); }
    if (r.depuis !== undefined) { conditions.push("a >= ?"); valeurs.push(r.depuis); }
    if (r.appareil) { conditions.push("appareil = ?"); valeurs.push(r.appareil); }
    const q = r.q ? plier(r.q) : "";
    if (q) { conditions.push("instr(recherche, ?) > 0"); valeurs.push(q); }
    const lignes = this.db.prepare(`SELECT * FROM reconnues WHERE ${conditions.join(" AND ")} ORDER BY a DESC LIMIT ?`).all(...valeurs, n + 1) as Ligne[];
    const page = lignes.slice(0, n).map(versReconnue);
    return { reconnues: page, suite: lignes.length > n ? page[page.length - 1].a : null };
  }

  compte(personne: string): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM reconnues WHERE personne = ?").get(personne) as { n: number }).n;
  }

  /** La sienne, ou undefined (celle d'un autre comme une inconnue). */
  lire(personne: string, id: string): Reconnue | undefined {
    const l = this.db.prepare("SELECT * FROM reconnues WHERE personne = ? AND id = ?").get(personne, id) as Ligne | undefined;
    return l ? versReconnue(l) : undefined;
  }

  /** Vrai si la ligne était à elle et qu'elle est partie. */
  supprimer(personne: string, id: string): boolean {
    return this.db.prepare("DELETE FROM reconnues WHERE personne = ? AND id = ?").run(personne, id).changes > 0;
  }

  /** Efface toutes les siennes ; rend combien. */
  effacerTout(personne: string): number {
    return this.db.prepare("DELETE FROM reconnues WHERE personne = ?").run(personne).changes;
  }

  /** Efface ce qui a plus de 2 ans ; rend combien. */
  purger(): number {
    return this.db.prepare("DELETE FROM reconnues WHERE a < ?").run(this.now() - CONSERVATION_MS).changes;
  }
}

/** Ce que musique/service.ts appelle après une réponse « trouvée » : la ligne rangée, ou undefined. */
export type RangerReconnue = (personne: string, morceau: Morceau, appareil: AppareilMusique) => { id: string } | undefined;

/**
 * Le rangement branché par le cœur : le magasin (s'il est là), puis l'événement `reconnues` `{a}` aux
 * téléphones de la personne (`annoncer`, DeviceMessages.reconnues). Une erreur de l'annonce n'empêche
 * rien ; le journal ne dit jamais le titre ni l'artiste.
 */
export function rangeurReconnues(o: { store: () => ReconnuesStore | undefined; annoncer?: (personne: string, a: number) => void; log: (line: string) => void }): RangerReconnue {
  return (personne, morceau, appareil) => {
    const store = o.store();
    if (!store) return undefined;
    const r = store.ranger(personne, morceau, appareil);
    try {
      o.annoncer?.(personne, r.a);
    } catch {
      o.log("[musique] annonce des reconnues impossible");
    }
    return { id: r.id };
  };
}
