/**
 * Le magasin des notes (conception « notes » du 10 décembre 2026, § 3 et 4) : un petit fichier SQLite
 * `notes.db` à côté de la base, ou en mémoire.
 *
 *  - Une note appartient à une personne (`proprietaire`) ; une note `commune` (la liste de courses de
 *    la maison) se lit et se modifie par chacun, mais seul son auteur change l'accès d'Igor, le
 *    partage, ou la supprime. Une note d'un autre ne se distingue pas d'une note inconnue.
 *  - `igor` (« fermee » par défaut, « lecture », « ajout ») et `local` sont seulement GARDÉS ici :
 *    c'est llm/notes-outils.ts qui les fait respecter.
 *  - Chaque changement accepté fait une version (+1) ; les 20 dernières sont gardées (fusion à trois,
 *    « Annuler ce qu'Igor a ajouté »). La corbeille garde 30 jours.
 *  - Envoyer un texte avec sa version de départ : accepté si rien n'a changé depuis, sinon fusionné
 *    ligne par ligne (notes/fusion.ts), sinon votre texte devient une copie signalée : rien ne se perd.
 *  - Créer avec un identifiant déjà connu rend la note existante : la file d'un téléphone hors ligne
 *    peut être rejouée sans doublon.
 *  - Le titre affiché suit une seule règle (notes/markdown.ts `titreAffiche`) : le « # … » de tête, sinon
 *    le titre choisi par Igor (`titre_ia`, notes/titre-ia.ts), sinon la première ligne, sinon « Note ».
 *    Le titre d'Igor ne touche jamais au texte : pas de version, seulement `modifiee` (pour les téléphones).
 */
import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { appliquerOps, cases, titreAffiche, titreDe, uneLigne, type OpListe, type ResultatOps } from "./markdown.js";
import { fusionner } from "./fusion.js";

export const CORPS_MAX = 100 * 1024;
export const NOTES_PAR_PERSONNE = 2000;
export const ELEMENTS_MAX = 500;
export const OPERATIONS_MAX = 200;
export const VERSIONS_GARDEES = 20;
export const CORBEILLE_MS = 30 * 24 * 3600 * 1000;
export const ETIQUETTES_MAX = 5;
export const ETIQUETTE_LONGUEUR = 30;
export const ID_NOTE = /^[A-Za-z0-9_-]{8,80}$/;

export const NIVEAUX_IGOR = ["fermee", "lecture", "ajout"] as const;
export type NiveauIgor = (typeof NIVEAUX_IGOR)[number];
export type SorteNote = "note" | "liste";
/** Qui a fait le changement (le journal et l'écran le disent, jamais le texte). */
export type Par = "site" | "telephone" | "igor";

export interface Note {
  id: string;
  proprietaire: string;
  commune: boolean;
  sorte: SorteNote;
  titre: string;
  corps: string;
  etiquettes: string[];
  epinglee: boolean;
  igor: NiveauIgor;
  local: boolean;
  version: number;
  cree: number;
  modifiee: number;
  par: Par;
  /** Une copie faite par un conflit (à montrer en ambre). */
  conflit: boolean;
  supprimee?: number;
}

export type CodeErreur =
  | "inconnue" | "trop_longue" | "trop_de_notes" | "identifiant_pris" | "reserve_a_l_auteur"
  | "pas_une_liste" | "trop_d_elements" | "trop_d_operations" | "version_inconnue" | "mal_formee";

export class ErreurNotes extends Error {
  constructor(readonly code: CodeErreur) {
    super(code);
  }
}

export interface Creation {
  id?: string;
  corps: string;
  sorte?: SorteNote;
  etiquettes?: string[];
  epinglee?: boolean;
  commune?: boolean;
  igor?: NiveauIgor;
  local?: boolean;
}

export interface Reglage {
  etiquettes?: string[];
  epinglee?: boolean;
  igor?: NiveauIgor;
  local?: boolean;
  commune?: boolean;
}

export interface Envoi {
  note: Note;
  fusion: "aucune" | "fusionnee" | "copie";
  copie?: Note;
}

type Ligne = {
  id: string; proprietaire: string; commune: number; sorte: string; corps: string; etiquettes: string; epinglee: number;
  igor: string; local: number; version: number; cree: number; modifiee: number; par: string; conflit: number; supprimee: number | null;
  titre_ia?: string | null; titre_ia_longueur?: number | null;
};

const PAR_DIT: Record<Par, string> = { site: "site", telephone: "téléphone", igor: "Igor" };

/** Les étiquettes nettoyées : une ligne, 30 caractères, sans doublon, 5 au plus. */
export function nettoyerEtiquettes(e: readonly string[] | undefined): string[] {
  const vues = new Set<string>();
  const r: string[] = [];
  for (const x of e ?? []) {
    const t = uneLigne(String(x)).slice(0, ETIQUETTE_LONGUEUR);
    const k = t.toLocaleLowerCase("fr");
    if (!t || vues.has(k)) continue;
    vues.add(k);
    r.push(t);
    if (r.length >= ETIQUETTES_MAX) break;
  }
  return r;
}

export class NotesStore {
  private readonly db: Database.Database;
  private readonly now: () => number;
  private readonly fuseau?: string;
  /**
   * Appelé après une création ou un changement de texte (le titre d'Igor, notes/titre-ia.ts, branché par
   * coeur.ts). Ne doit rien attendre ; une exception y est avalée.
   */
  quandTexteChange?: (note: Note) => void;

  constructor(o: { chemin?: string; now?: () => number; fuseau?: string } = {}) {
    this.now = o.now ?? Date.now;
    this.fuseau = o.fuseau;
    this.db = new Database(o.chemin ?? ":memory:");
    this.db.pragma("journal_mode = WAL");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY, proprietaire TEXT NOT NULL, commune INTEGER NOT NULL DEFAULT 0,
        sorte TEXT NOT NULL, corps TEXT NOT NULL, etiquettes TEXT NOT NULL DEFAULT '[]',
        epinglee INTEGER NOT NULL DEFAULT 0, igor TEXT NOT NULL DEFAULT 'fermee', local INTEGER NOT NULL DEFAULT 0,
        version INTEGER NOT NULL, cree INTEGER NOT NULL, modifiee INTEGER NOT NULL, par TEXT NOT NULL,
        conflit INTEGER NOT NULL DEFAULT 0, supprimee INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_notes_proprietaire ON notes(proprietaire);
      CREATE TABLE IF NOT EXISTS versions (
        note TEXT NOT NULL, version INTEGER NOT NULL, corps TEXT NOT NULL, modifiee INTEGER NOT NULL, par TEXT NOT NULL,
        PRIMARY KEY (note, version)
      );
    `);
    // Le titre d'Igor (11 décembre 2026) : deux colonnes ajoutées à une base d'avant, si elles manquent.
    const colonnes = new Set((this.db.prepare("PRAGMA table_info(notes)").all() as Array<{ name: string }>).map((c) => c.name));
    if (!colonnes.has("titre_ia")) this.db.exec("ALTER TABLE notes ADD COLUMN titre_ia TEXT");
    if (!colonnes.has("titre_ia_longueur")) this.db.exec("ALTER TABLE notes ADD COLUMN titre_ia_longueur INTEGER");
  }

  private prevenir(n: Note): void {
    try {
      this.quandTexteChange?.(n);
    } catch {
      /* le titre d'Igor ne fait jamais échouer un envoi */
    }
  }

  fermer(): void {
    this.db.close();
  }

  private versNote(l: Ligne): Note {
    let etiquettes: string[] = [];
    try {
      const v: unknown = JSON.parse(l.etiquettes);
      if (Array.isArray(v)) etiquettes = v.filter((x): x is string => typeof x === "string");
    } catch {
      etiquettes = [];
    }
    return {
      id: l.id, proprietaire: l.proprietaire, commune: !!l.commune, sorte: l.sorte === "liste" ? "liste" : "note",
      titre: titreAffiche(l.corps, l.titre_ia), corps: l.corps, etiquettes, epinglee: !!l.epinglee,
      igor: (NIVEAUX_IGOR as readonly string[]).includes(l.igor) ? (l.igor as NiveauIgor) : "fermee",
      local: !!l.local, version: l.version, cree: l.cree, modifiee: l.modifiee,
      par: (l.par in PAR_DIT ? l.par : "site") as Par, conflit: !!l.conflit,
      ...(l.supprimee != null ? { supprimee: l.supprimee } : {}),
    };
  }

  private ligne(id: string): Ligne | undefined {
    return this.db.prepare("SELECT * FROM notes WHERE id = ?").get(id) as Ligne | undefined;
  }

  /** La note, si la personne peut la voir (la sienne ou une commune), corbeille comprise. */
  lire(personne: string, id: string): Note | undefined {
    if (!ID_NOTE.test(id)) return undefined;
    const l = this.ligne(id);
    if (!l || (l.proprietaire !== personne && !l.commune)) return undefined;
    return this.versNote(l);
  }

  private exiger(personne: string, id: string, vivante = true): Note {
    const n = this.lire(personne, id);
    if (!n || (vivante && n.supprimee !== undefined)) throw new ErreurNotes("inconnue");
    return n;
  }

  /**
   * Les notes de la personne et les communes, hors corbeille, épinglées puis récentes. Avec `depuis` (ms) :
   * celles changées depuis, corbeille comprise (pour la copie d'un téléphone).
   */
  lister(personne: string, depuis?: number): Note[] {
    const lignes = (depuis === undefined
      ? this.db.prepare("SELECT * FROM notes WHERE (proprietaire = ? OR commune = 1) AND supprimee IS NULL ORDER BY epinglee DESC, modifiee DESC").all(personne)
      : this.db.prepare("SELECT * FROM notes WHERE (proprietaire = ? OR commune = 1) AND (modifiee > ? OR supprimee > ?) ORDER BY modifiee DESC").all(personne, depuis, depuis)) as Ligne[];
    return lignes.map((l) => this.versNote(l));
  }

  private verifierCorps(corps: string, sorte: SorteNote): void {
    if (typeof corps !== "string") throw new ErreurNotes("mal_formee");
    if (Buffer.byteLength(corps, "utf8") > CORPS_MAX) throw new ErreurNotes("trop_longue");
    if (sorte === "liste" && cases(corps).length > ELEMENTS_MAX) throw new ErreurNotes("trop_d_elements");
  }

  private garderVersion(id: string, version: number, corps: string, par: Par, t: number): void {
    this.db.prepare("INSERT OR REPLACE INTO versions (note, version, corps, modifiee, par) VALUES (?, ?, ?, ?, ?)").run(id, version, corps, t, par);
    this.db.prepare("DELETE FROM versions WHERE note = ? AND version <= ?").run(id, version - VERSIONS_GARDEES);
  }

  creer(personne: string, c: Creation, par: Par): { note: Note; deja: boolean } {
    const sorte: SorteNote = c.sorte === "liste" ? "liste" : "note";
    const corps = String(c.corps ?? "").replace(/\r\n?/g, "\n");
    if (c.id !== undefined) {
      if (!ID_NOTE.test(c.id)) throw new ErreurNotes("mal_formee");
      const l = this.ligne(c.id);
      if (l) {
        if (l.proprietaire !== personne) throw new ErreurNotes("identifiant_pris");
        return { note: this.versNote(l), deja: true };
      }
    }
    this.verifierCorps(corps, sorte);
    const nombre = (this.db.prepare("SELECT COUNT(*) AS n FROM notes WHERE proprietaire = ?").get(personne) as { n: number }).n;
    if (nombre >= NOTES_PAR_PERSONNE) throw new ErreurNotes("trop_de_notes");
    const id = c.id ?? randomUUID();
    const t = this.now();
    this.db
      .prepare("INSERT INTO notes (id, proprietaire, commune, sorte, corps, etiquettes, epinglee, igor, local, version, cree, modifiee, par) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)")
      .run(id, personne, c.commune ? 1 : 0, sorte, corps, JSON.stringify(nettoyerEtiquettes(c.etiquettes)), c.epinglee ? 1 : 0,
        c.igor && NIVEAUX_IGOR.includes(c.igor) ? c.igor : "fermee", c.local ? 1 : 0, t, t, par);
    this.garderVersion(id, 1, corps, par, t);
    const note = this.versNote(this.ligne(id)!);
    this.prevenir(note);
    return { note, deja: false };
  }

  private ecrireCorps(n: Note, corps: string, par: Par): Note {
    if (corps === n.corps) return n;
    this.verifierCorps(corps, n.sorte);
    const t = this.now();
    const v = n.version + 1;
    this.db.prepare("UPDATE notes SET corps = ?, version = ?, modifiee = ?, par = ? WHERE id = ?").run(corps, v, t, par, n.id);
    this.garderVersion(n.id, v, corps, par, t);
    const note = this.versNote(this.ligne(n.id)!);
    this.prevenir(note);
    return note;
  }

  /** Le titre d'Igor gardé pour une note, et la longueur du texte qu'il a lu (notes/titre-ia.ts). */
  titreIaDe(id: string): { titre?: string; longueur?: number } | undefined {
    const l = this.ligne(id);
    if (!l) return undefined;
    return { titre: l.titre_ia ?? undefined, longueur: l.titre_ia_longueur ?? undefined };
  }

  /**
   * Range le titre choisi par Igor : ni le texte ni `version` ne changent ; `modifiee` avance (au moins
   * d'une milliseconde) pour que les téléphones le reçoivent. Rien pour une note inconnue ou à la corbeille.
   */
  poserTitreIa(id: string, titre: string, longueur: number): Note | undefined {
    const l = this.ligne(id);
    if (!l || l.supprimee != null) return undefined;
    const t = Math.max(this.now(), l.modifiee + 1);
    this.db.prepare("UPDATE notes SET titre_ia = ?, titre_ia_longueur = ?, modifiee = ? WHERE id = ?").run(titre, Math.max(0, Math.round(longueur)), t, id);
    return this.versNote(this.ligne(id)!);
  }

  private dateCourte(t: number): string {
    const p = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, ...(this.fuseau ? { timeZone: this.fuseau } : {}) }).formatToParts(t);
    const v = (k: string) => p.find((x) => x.type === k)?.value ?? "";
    return `${v("day")} ${v("month")} ${v("hour")}:${v("minute")}`;
  }

  /** Envoie le texte entier d'une note, écrit à partir de la version `base`. */
  envoyer(personne: string, id: string, corps: string, base: number, par: Par): Envoi {
    const n = this.exiger(personne, id);
    const texte = String(corps ?? "").replace(/\r\n?/g, "\n");
    if (!Number.isInteger(base) || base < 1) throw new ErreurNotes("mal_formee");
    if (base === n.version) return { note: this.ecrireCorps(n, texte, par), fusion: "aucune" };
    const depart = this.db.prepare("SELECT corps FROM versions WHERE note = ? AND version = ?").get(id, base) as { corps: string } | undefined;
    const f = depart ? fusionner(depart.corps, texte, n.corps) : { ok: false as const };
    if (f.ok) return { note: this.ecrireCorps(n, f.texte, par), fusion: f.texte === n.corps ? "aucune" : "fusionnee" };
    // Conflit : la version du cœur reste ; la vôtre devient une copie, titre marqué.
    const marque = `(conflit, ${PAR_DIT[par]}, ${this.dateCourte(this.now())})`;
    const lignes = texte.split("\n");
    const i = lignes.findIndex((l) => /^#\s+/.test(l));
    if (i >= 0) lignes[i] = `${lignes[i].trimEnd()} ${marque}`;
    else lignes.unshift(`# ${titreDe(texte) || "Note"} ${marque}`, "");
    const copie = this.creer(personne, { corps: lignes.join("\n"), sorte: n.sorte, etiquettes: n.etiquettes, igor: n.igor, local: n.local }, par).note;
    this.db.prepare("UPDATE notes SET conflit = 1 WHERE id = ?").run(copie.id);
    return { note: n, fusion: "copie", copie: this.versNote(this.ligne(copie.id)!) };
  }

  /** Des opérations de liste (notes/markdown.ts) ; « ajoute » seulement sur une liste. */
  operations(personne: string, id: string, ops: readonly OpListe[], par: Par): { note: Note; resultat: ResultatOps } {
    if (!Array.isArray(ops)) throw new ErreurNotes("mal_formee");
    if (ops.length > OPERATIONS_MAX) throw new ErreurNotes("trop_d_operations");
    const n = this.exiger(personne, id);
    if (n.sorte !== "liste" && ops.some((o) => o.op === "ajoute")) throw new ErreurNotes("pas_une_liste");
    const resultat = appliquerOps(n.corps, ops);
    return { note: this.ecrireCorps(n, resultat.corps, par), resultat };
  }

  /** Ajoute des lignes à la fin d'une note (l'outil `notes_ajouter`). */
  ajouterLignes(personne: string, id: string, lignes: readonly string[], par: Par): Note {
    const n = this.exiger(personne, id);
    const propres = lignes.map((l) => uneLigne(l)).filter(Boolean);
    if (!propres.length) return n;
    return this.ecrireCorps(n, `${n.corps.replace(/\s+$/, "")}\n${propres.join("\n")}\n`, par);
  }

  regler(personne: string, id: string, r: Reglage, _par: Par): Note {
    const n = this.exiger(personne, id);
    const auteur = n.proprietaire === personne;
    if (!auteur && (r.igor !== undefined || r.local !== undefined || r.commune !== undefined)) throw new ErreurNotes("reserve_a_l_auteur");
    if (r.igor !== undefined && !NIVEAUX_IGOR.includes(r.igor)) throw new ErreurNotes("mal_formee");
    const v = {
      etiquettes: r.etiquettes !== undefined ? JSON.stringify(nettoyerEtiquettes(r.etiquettes)) : JSON.stringify(n.etiquettes),
      epinglee: (r.epinglee ?? n.epinglee) ? 1 : 0,
      igor: r.igor ?? n.igor,
      local: (r.local ?? n.local) ? 1 : 0,
      commune: (r.commune ?? n.commune) ? 1 : 0,
    };
    this.db.prepare("UPDATE notes SET etiquettes = ?, epinglee = ?, igor = ?, local = ?, commune = ?, modifiee = ? WHERE id = ?").run(v.etiquettes, v.epinglee, v.igor, v.local, v.commune, this.now(), id);
    // Fermée à Igor : son titre s'efface, le titre redevient la première ligne.
    if (v.igor === "fermee") this.db.prepare("UPDATE notes SET titre_ia = NULL, titre_ia_longueur = NULL WHERE id = ?").run(id);
    return this.versNote(this.ligne(id)!);
  }

  supprimer(personne: string, id: string): void {
    const n = this.exiger(personne, id);
    if (n.proprietaire !== personne) throw new ErreurNotes("reserve_a_l_auteur");
    this.db.prepare("UPDATE notes SET supprimee = ? WHERE id = ?").run(this.now(), id);
  }

  restaurer(personne: string, id: string): Note {
    const n = this.exiger(personne, id, false);
    if (n.proprietaire !== personne) throw new ErreurNotes("reserve_a_l_auteur");
    this.db.prepare("UPDATE notes SET supprimee = NULL, modifiee = ? WHERE id = ?").run(this.now(), id);
    return this.versNote(this.ligne(id)!);
  }

  versions(personne: string, id: string): Array<{ version: number; modifiee: number; par: Par }> {
    this.exiger(personne, id, false);
    return (this.db.prepare("SELECT version, modifiee, par FROM versions WHERE note = ? ORDER BY version DESC").all(id) as Array<{ version: number; modifiee: number; par: Par }>);
  }

  /** Remet le texte d'une version gardée (une nouvelle version : rien ne se perd). */
  revenir(personne: string, id: string, version: number, par: Par): Note {
    const n = this.exiger(personne, id);
    const v = this.db.prepare("SELECT corps FROM versions WHERE note = ? AND version = ?").get(id, version) as { corps: string } | undefined;
    if (!v) throw new ErreurNotes("version_inconnue");
    return this.ecrireCorps(n, v.corps, par);
  }

  /** Vide la corbeille de plus de 30 jours. */
  purger(): number {
    const limite = this.now() - CORBEILLE_MS;
    const ids = (this.db.prepare("SELECT id FROM notes WHERE supprimee IS NOT NULL AND supprimee < ?").all(limite) as Array<{ id: string }>).map((r) => r.id);
    for (const id of ids) {
      this.db.prepare("DELETE FROM versions WHERE note = ?").run(id);
      this.db.prepare("DELETE FROM notes WHERE id = ?").run(id);
    }
    return ids.length;
  }
}
