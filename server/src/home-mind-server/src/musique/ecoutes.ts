/**
 * L'historique d'écoute de la maison (conception § 6.5) : les morceaux joués par les lecteurs de Music Assistant,
 * gardés à partir de 30 s d'écoute, dans `ecoutes.db` (mode 600, à côté de `reconnues.db`).
 *
 * On garde : titre, artiste, album, numéro Deezer, lecteur, heure. Jamais la position. 2 ans, 20 000 lignes.
 * **Jamais envoyé en entier à un modèle** : `habitudes()` rend des agrégats (les 5 artistes du mois, le nombre de
 * morceaux) en 400 caractères au plus. Home Assistant ne donne pas le genre : il n'y en a pas (dit plutôt qu'inventé).
 * Le journal ne dit jamais un titre ni un artiste.
 */
import Database from "better-sqlite3";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import type { EtatLecteur } from "./lecteur.js";

export const ECOUTE_MIN_S = 30;
export const ECOUTES_CONSERVATION_MS = 2 * 365 * 86_400_000;
export const ECOUTES_MAX = 20_000;
export const HABITUDES_MAX = 400;

export interface Ecoute {
  a: number;
  titre: string;
  artiste: string | null;
  album: string | null;
  deezer: string | null;
  lecteur: string;
}

export class EcoutesStore {
  private readonly db: Database.Database;
  constructor(o: { chemin?: string; now?: () => number } = {}, private readonly now: () => number = o.now ?? Date.now) {
    const chemin = o.chemin;
    if (chemin && chemin !== ":memory:") {
      if (!existsSync(chemin)) writeFileSync(chemin, "", { mode: 0o600 });
      chmodSync(chemin, 0o600);
    }
    this.db = new Database(chemin ?? ":memory:");
    this.db.pragma("journal_mode = WAL");
    this.db.exec(`CREATE TABLE IF NOT EXISTS ecoutes (
      a INTEGER NOT NULL, titre TEXT NOT NULL, artiste TEXT, album TEXT, deezer TEXT, lecteur TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_ecoutes_a ON ecoutes(a);`);
  }

  fermer(): void { this.db.close(); }

  ranger(e: Omit<Ecoute, "a">): void {
    const titre = e.titre.slice(0, 120);
    if (!titre) return;
    this.db.prepare("INSERT INTO ecoutes (a, titre, artiste, album, deezer, lecteur) VALUES (?, ?, ?, ?, ?, ?)")
      .run(this.now(), titre, e.artiste?.slice(0, 120) ?? null, e.album?.slice(0, 120) ?? null, e.deezer && /^\d{1,15}$/.test(e.deezer) ? e.deezer : null, e.lecteur.slice(0, 120));
    this.db.prepare("DELETE FROM ecoutes WHERE rowid NOT IN (SELECT rowid FROM ecoutes ORDER BY a DESC LIMIT ?)").run(ECOUTES_MAX);
  }

  recentes(n = 20): Ecoute[] {
    return this.db.prepare("SELECT * FROM ecoutes ORDER BY a DESC LIMIT ?").all(Math.min(100, Math.max(1, n))) as Ecoute[];
  }

  compte(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM ecoutes").get() as { n: number }).n;
  }

  purger(): number {
    return this.db.prepare("DELETE FROM ecoutes WHERE a < ?").run(this.now() - ECOUTES_CONSERVATION_MS).changes;
  }

  /** Les titres de Deezer les plus écoutés de la période, au moins [fois] fois ; [avant] : plus du tout depuis. */
  preferes(o: { depuis?: number; avant?: number; fois?: number; n?: number } = {}): { deezer: string; titre: string; artiste: string | null; n: number }[] {
    return this.db.prepare(`SELECT deezer, MAX(titre) AS titre, MAX(artiste) AS artiste, COUNT(*) AS n FROM ecoutes
      WHERE deezer IS NOT NULL AND a >= ? GROUP BY deezer HAVING n >= ? AND MAX(a) < ? ORDER BY n DESC, MAX(a) DESC LIMIT ?`)
      .all(o.depuis ?? 0, o.fois ?? 1, o.avant ?? Number.MAX_SAFE_INTEGER, Math.min(100, o.n ?? 30)) as { deezer: string; titre: string; artiste: string | null; n: number }[];
  }

  /** Les habitudes des 30 derniers jours, en agrégats (400 caractères au plus) : jamais la liste des morceaux. */
  habitudes(): string {
    const depuis = this.now() - 30 * 86_400_000;
    const n = (this.db.prepare("SELECT COUNT(*) AS n FROM ecoutes WHERE a >= ?").get(depuis) as { n: number }).n;
    if (!n) return "Aucune écoute gardée ce mois-ci.";
    const artistes = this.db.prepare("SELECT artiste, COUNT(*) AS n FROM ecoutes WHERE a >= ? AND artiste IS NOT NULL GROUP BY artiste ORDER BY n DESC LIMIT 5").all(depuis) as Array<{ artiste: string; n: number }>;
    const texte = `${n} morceau(x) écouté(s) ce mois-ci à la maison.${artistes.length ? ` Artistes les plus écoutés : ${artistes.map((a) => `${a.artiste} (${a.n})`).join(", ")}.` : ""} Genres : inconnus (Home Assistant ne les donne pas).`;
    return texte.length > HABITUDES_MAX ? `${texte.slice(0, HABITUDES_MAX - 1)}…` : texte;
  }
}

/**
 * Le suivi des écoutes : nourri par l'état des lecteurs (toutes les 15 s, `observer`), il range un morceau une
 * seule fois, quand il a joué 30 s (lu à la position ou au temps passé à jouer).
 */
export class SuiviEcoutes {
  private readonly vus = new Map<string, { cle: string; depuis: number; range: boolean }>();
  constructor(private readonly store: () => EcoutesStore | undefined, private readonly now: () => number = Date.now) {}

  observer(etats: readonly EtatLecteur[]): void {
    const t = this.now();
    for (const e of etats) {
      if (e.etat !== "lecture" || !e.titre) continue;
      const cle = `${e.titre}\u0000${e.artiste ?? ""}`;
      let v = this.vus.get(e.lecteur);
      if (!v || v.cle !== cle) { v = { cle, depuis: t, range: false }; this.vus.set(e.lecteur, v); }
      const ecoute = Math.max((t - v.depuis) / 1000, e.position ?? 0);
      if (!v.range && ecoute >= ECOUTE_MIN_S) {
        v.range = true;
        try {
          this.store()?.ranger({ titre: e.titre, artiste: e.artiste ?? null, album: e.album ?? null, deezer: e.deezer ?? null, lecteur: e.lecteur });
        } catch { /* une écoute perdue ne gêne rien */ }
      }
    }
  }
}
