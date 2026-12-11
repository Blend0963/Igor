/**
 * L'agenda d'Igor (demande 11, conception « calendrier » de l'atelier) : les calendriers de chaque
 * personne et leurs événements, gardés dans une base SQLite (`agenda.db`, à côté des autres données
 * du cœur). Aucun Home Assistant dans la boucle.
 *
 *  - Chaque personne a un calendrier local « Maison » (créé à la première lecture) ; les calendriers
 *    Nextcloud sont des miroirs que la synchronisation CalDAV (agenda/caldav.ts) crée et remplit.
 *  - Un événement garde son texte iCalendar d'origine (`ics`) : on n'en réécrit que les champs
 *    changés (agenda/ical.ts), le reste (participants, champs inconnus) repart tel quel.
 *  - Les occurrences d'une série sont calculées à la lecture (agenda/recurrence.ts) ; une occurrence
 *    se désigne par « <id>_<début en ms> ».
 *  - Un changement dans un calendrier Nextcloud marque l'événement « à envoyer » (ou « à supprimer ») :
 *    la synchronisation le pousse ; la lecture continue sans réseau.
 *
 * Chacun ne voit que les siens : un identifiant d'autrui ne se distingue pas d'un inconnu.
 */
import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import { ecrireIcs, lireIcs, modifierIcs, retirerException, type EvenementLu } from "./ical.js";
import { lireRegle, occurrences as deplier, regleSimple, type RepetitionSimple } from "./recurrence.js";
import { lireLocale, versUtc } from "./temps.js";
import { utcIcs } from "./ical.js";

export class AgendaErreur extends Error {}

export type SorteCalendrier = "local" | "nextcloud";
export type EtatSync = "ok" | "a_envoyer" | "a_supprimer";
export type Portee = "celle_ci" | "suivantes" | "serie";

export interface Calendrier {
  id: string;
  personne: string;
  nom: string;
  couleur: string;
  sorte: SorteCalendrier;
  /** Le chemin CalDAV du calendrier (Nextcloud), jamais une adresse complète. */
  href?: string;
  /** Igor peut-il y écrire (droit de Nextcloud ET choix de la personne) ? */
  ecriture: boolean;
  montre: boolean;
  defaut: boolean;
  ctag?: string;
  synctoken?: string;
}

export interface Evenement {
  id: string;
  personne: string;
  calendrier: string;
  uid: string;
  href?: string;
  etag?: string;
  ics: string;
  etat: EtatSync;
  modifieLe: number;
  /** Créé par Igor pendant une conversation : pour « annule » juste après. */
  origine?: { conversation?: string; a: number };
}

export interface Occurrence {
  /** « <id> » pour un événement simple, « <id>_<début> » pour une occurrence de série. */
  id: string;
  evenement: string;
  calendrier: string;
  titre: string;
  debut: number;
  fin: number;
  journee: boolean;
  lieu?: string;
  notes?: string;
  alerteMin?: number;
  recurrent: boolean;
  /** Pas encore envoyé à Nextcloud. */
  enAttente: boolean;
  lectureSeule: boolean;
}

export interface Entree {
  titre: string;
  /** Heure locale de la maison, « YYYY-MM-DDTHH:MM » ou « YYYY-MM-DD ». */
  debut: string;
  fin?: string;
  journee?: boolean;
  lieu?: string;
  notes?: string;
  calendrier?: string;
  repetition?: RepetitionSimple;
  alerteMin?: number;
}

export interface Changement {
  titre?: string;
  debut?: string;
  fin?: string;
  lieu?: string;
  notes?: string;
  alerteMin?: number | null;
}

export interface AgendaOptions {
  chemin: string;
  fuseau: () => string;
  now?: () => number;
  maxParCalendrier?: number;
}

export const TITRE_MAX = 200;
export const LIEU_MAX = 200;
export const NOTES_MAX = 2000;
export const CALENDRIERS_MAX = 30;
/** Une version écartée par un conflit avec Nextcloud est gardée 30 jours. */
export const CONFLIT_GARDE_MS = 30 * 86_400_000;
const SANS_FIN = 8.64e15;
const COULEURS = ["#B48CE0", "#59D0E0", "#E2A94A", "#5CC28F", "#E07A5F", "#9A948A"];
export const COULEUR = /^#[0-9A-Fa-f]{6}$/;

// eslint-disable-next-line no-control-regex
const net = (v: string, max: number) => v.replace(/[\u0000-\u0009\u000B-\u001F\u007F\u2028\u2029]/g, "").trim().slice(0, max);
export const plier = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

interface LigneCal { id: string; personne: string; nom: string; couleur: string; sorte: string; href: string | null; ecriture: number; montre: number; defaut: number; ctag: string | null; synctoken: string | null }
interface LigneEv { id: string; personne: string; calendrier: string; uid: string; href: string | null; etag: string | null; ics: string; etat: string; modifie_le: number; origine: string | null }

export class Agenda {
  private readonly db: Database.Database;
  /** Le fuseau de la maison (réglage `fuseau`, sinon Home Assistant, sinon le système). */
  readonly fuseau: () => string;
  private readonly now: () => number;
  /** Les événements d'un calendrier, au plus. */
  readonly max: number;
  /** Appelé quand un changement attend Nextcloud (la synchronisation part alors dans quelques secondes). */
  quandAEnvoyer?: () => void;
  /** Les événements lus, par identifiant et date de modification (une lecture iCalendar coûte). */
  private readonly lus = new Map<string, { m: number; ics: string; lu: EvenementLu | undefined }>();

  constructor(o: AgendaOptions) {
    this.db = new Database(o.chemin);
    this.db.pragma("journal_mode = WAL");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS calendriers (id TEXT PRIMARY KEY, personne TEXT NOT NULL, nom TEXT NOT NULL, couleur TEXT NOT NULL,
        sorte TEXT NOT NULL, href TEXT, ecriture INTEGER NOT NULL, montre INTEGER NOT NULL, defaut INTEGER NOT NULL, ctag TEXT, synctoken TEXT);
      CREATE INDEX IF NOT EXISTS calendriers_personne ON calendriers(personne);
      CREATE TABLE IF NOT EXISTS evenements (id TEXT PRIMARY KEY, personne TEXT NOT NULL, calendrier TEXT NOT NULL, uid TEXT NOT NULL,
        href TEXT, etag TEXT, ics TEXT NOT NULL, etat TEXT NOT NULL, modifie_le INTEGER NOT NULL, origine TEXT, debut INTEGER NOT NULL, fin_max INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS evenements_fenetre ON evenements(personne, debut, fin_max);
      CREATE INDEX IF NOT EXISTS evenements_calendrier ON evenements(calendrier);
      CREATE TABLE IF NOT EXISTS conflits (id TEXT PRIMARY KEY, personne TEXT NOT NULL, calendrier TEXT NOT NULL, ics TEXT NOT NULL, a INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS preferences (personne TEXT PRIMARY KEY, alertes INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS alertes_envoyees (cle TEXT PRIMARY KEY, a INTEGER NOT NULL);
    `);
    this.fuseau = o.fuseau;
    this.now = o.now ?? Date.now;
    this.max = o.maxParCalendrier ?? 5000;
  }

  close(): void {
    this.db.close();
  }

  // ---------- les alertes envoyées par Igor (agenda/alertes.ts) ----------

  /** « Alertes de l'agenda par Igor » : allumé par défaut, un réglage par personne. */
  alertesActives(personne: string): boolean {
    const l = this.db.prepare("SELECT alertes FROM preferences WHERE personne = ?").get(personne) as { alertes: number } | undefined;
    return l ? !!l.alertes : true;
  }

  reglerAlertes(personne: string, actives: boolean): void {
    this.db.prepare("INSERT INTO preferences (personne, alertes) VALUES (?, ?) ON CONFLICT(personne) DO UPDATE SET alertes = excluded.alertes").run(personne, actives ? 1 : 0);
  }

  /** Les personnes qui ont au moins un événement. */
  personnes(): string[] {
    return (this.db.prepare("SELECT DISTINCT personne FROM evenements").all() as Array<{ personne: string }>).map((r) => r.personne);
  }

  /** Une alerte déjà envoyée (clé : identifiant d'occurrence et instant de l'alerte). */
  alerteEnvoyee(cle: string): boolean {
    return !!this.db.prepare("SELECT 1 FROM alertes_envoyees WHERE cle = ?").get(cle);
  }

  noterAlerte(cle: string, a: number): void {
    this.db.prepare("INSERT OR IGNORE INTO alertes_envoyees (cle, a) VALUES (?, ?)").run(cle, a);
  }

  /** Oublie les alertes envoyées avant `avant` (elles ne peuvent plus revenir : hors du rattrapage). */
  oublierAlertes(avant: number): void {
    this.db.prepare("DELETE FROM alertes_envoyees WHERE a < ?").run(avant);
  }

  // ---------- calendriers ----------

  private versCal(l: LigneCal): Calendrier {
    return {
      id: l.id, personne: l.personne, nom: l.nom, couleur: l.couleur, sorte: l.sorte as SorteCalendrier,
      ...(l.href ? { href: l.href } : {}), ecriture: !!l.ecriture, montre: !!l.montre, defaut: !!l.defaut,
      ...(l.ctag ? { ctag: l.ctag } : {}), ...(l.synctoken ? { synctoken: l.synctoken } : {}),
    };
  }

  /** Les calendriers de la personne (le local « Maison » est créé au besoin). */
  calendriers(personne: string): Calendrier[] {
    let lignes = this.db.prepare("SELECT * FROM calendriers WHERE personne = ? ORDER BY sorte DESC, nom").all(personne) as LigneCal[];
    if (!lignes.some((l) => l.sorte === "local")) {
      this.db.prepare("INSERT INTO calendriers (id, personne, nom, couleur, sorte, href, ecriture, montre, defaut) VALUES (?, ?, 'Maison', ?, 'local', NULL, 1, 1, ?)")
        .run(randomUUID(), personne, COULEURS[0], lignes.some((l) => l.defaut) ? 0 : 1);
      lignes = this.db.prepare("SELECT * FROM calendriers WHERE personne = ? ORDER BY sorte DESC, nom").all(personne) as LigneCal[];
    }
    return lignes.map((l) => this.versCal(l));
  }

  calendrier(personne: string, id: string): Calendrier | undefined {
    const l = this.db.prepare("SELECT * FROM calendriers WHERE id = ? AND personne = ?").get(id, personne) as LigneCal | undefined;
    return l && this.versCal(l);
  }

  /** Toutes les personnes qui ont un calendrier Nextcloud (pour la synchronisation). */
  personnesNextcloud(): string[] {
    return (this.db.prepare("SELECT DISTINCT personne FROM calendriers WHERE sorte = 'nextcloud'").all() as Array<{ personne: string }>).map((r) => r.personne);
  }

  creerCalendrier(personne: string, c: { nom: string; couleur?: string; sorte: SorteCalendrier; href?: string; ecriture: boolean }): Calendrier {
    const existants = this.calendriers(personne);
    if (existants.length >= CALENDRIERS_MAX) throw new AgendaErreur(`${CALENDRIERS_MAX} calendriers au plus`);
    const id = randomUUID();
    const couleur = c.couleur && COULEUR.test(c.couleur) ? c.couleur : COULEURS[existants.length % COULEURS.length];
    this.db.prepare("INSERT INTO calendriers (id, personne, nom, couleur, sorte, href, ecriture, montre, defaut) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0)")
      .run(id, personne, net(c.nom, 80) || "Calendrier", couleur, c.sorte, c.href ?? null, c.ecriture ? 1 : 0);
    return this.calendrier(personne, id)!;
  }

  reglerCalendrier(personne: string, id: string, r: { nom?: string; couleur?: string; montre?: boolean; ecriture?: boolean; defaut?: boolean; ctag?: string | null; synctoken?: string | null }): Calendrier {
    const c = this.calendrier(personne, id);
    if (!c) throw new AgendaErreur("calendrier inconnu");
    const tx = this.db.transaction(() => {
      if (r.nom !== undefined) this.db.prepare("UPDATE calendriers SET nom = ? WHERE id = ?").run(net(r.nom, 80) || c.nom, id);
      if (r.couleur !== undefined && COULEUR.test(r.couleur)) this.db.prepare("UPDATE calendriers SET couleur = ? WHERE id = ?").run(r.couleur, id);
      if (r.montre !== undefined) this.db.prepare("UPDATE calendriers SET montre = ? WHERE id = ?").run(r.montre ? 1 : 0, id);
      if (r.ecriture !== undefined) this.db.prepare("UPDATE calendriers SET ecriture = ? WHERE id = ?").run(r.ecriture ? 1 : 0, id);
      if (r.ctag !== undefined) this.db.prepare("UPDATE calendriers SET ctag = ? WHERE id = ?").run(r.ctag, id);
      if (r.synctoken !== undefined) this.db.prepare("UPDATE calendriers SET synctoken = ? WHERE id = ?").run(r.synctoken, id);
      if (r.defaut) {
        this.db.prepare("UPDATE calendriers SET defaut = 0 WHERE personne = ?").run(personne);
        this.db.prepare("UPDATE calendriers SET defaut = 1 WHERE id = ?").run(id);
      }
    });
    tx();
    return this.calendrier(personne, id)!;
  }

  /** Retire un calendrier et ses événements (un calendrier disparu de Nextcloud, un compte retiré). */
  retirerCalendrier(personne: string, id: string): void {
    const c = this.calendrier(personne, id);
    if (!c) return;
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM evenements WHERE calendrier = ?").run(id);
      this.db.prepare("DELETE FROM calendriers WHERE id = ?").run(id);
      if (c.defaut) {
        const local = this.calendriers(personne).find((x) => x.sorte === "local");
        if (local) this.db.prepare("UPDATE calendriers SET defaut = 1 WHERE id = ?").run(local.id);
      }
    })();
  }

  private calendrierDefaut(personne: string): Calendrier {
    const c = this.calendriers(personne);
    return c.find((x) => x.defaut && x.ecriture) ?? c.find((x) => x.sorte === "local")!;
  }

  // ---------- événements ----------

  private versEv(l: LigneEv): Evenement {
    let origine: Evenement["origine"];
    try {
      origine = l.origine ? JSON.parse(l.origine) : undefined;
    } catch {
      origine = undefined;
    }
    return {
      id: l.id, personne: l.personne, calendrier: l.calendrier, uid: l.uid, ...(l.href ? { href: l.href } : {}), ...(l.etag ? { etag: l.etag } : {}),
      ics: l.ics, etat: l.etat as EtatSync, modifieLe: l.modifie_le, ...(origine ? { origine } : {}),
    };
  }

  /** Le contenu lu d'un événement (gardé tant qu'il ne change pas). */
  lu(e: Pick<Evenement, "id" | "ics" | "modifieLe">): EvenementLu | undefined {
    const c = this.lus.get(e.id);
    if (c && c.m === e.modifieLe && c.ics === e.ics) return c.lu;
    const lu = lireIcs(e.ics, this.fuseau());
    if (this.lus.size > 20_000) this.lus.clear();
    this.lus.set(e.id, { m: e.modifieLe, ics: e.ics, lu });
    return lu;
  }

  private bornes(lu: EvenementLu): { debut: number; finMax: number } {
    let finMax = lu.fin;
    if (lu.rrule) {
      const r = lireRegle(lu.rrule, lu.tz);
      finMax = r ? (r.until !== undefined ? r.until + (lu.fin - lu.debut) : r.count !== undefined ? SANS_FIN : SANS_FIN) : lu.fin;
    }
    for (const x of lu.exceptions) finMax = Math.max(finMax, x.fin);
    return { debut: Math.min(lu.debut, ...lu.exceptions.map((x) => x.debut)), finMax };
  }

  /** Écrit (ou remplace) un événement ; `etat` « ok » pour ce qui vient de Nextcloud. */
  ecrire(e: Omit<Evenement, "modifieLe"> & { modifieLe?: number }): Evenement {
    const lu = lireIcs(e.ics, this.fuseau());
    if (!lu) throw new AgendaErreur("événement illisible");
    const { debut, finMax } = this.bornes(lu);
    const m = e.modifieLe ?? this.now();
    this.db.prepare(`INSERT INTO evenements (id, personne, calendrier, uid, href, etag, ics, etat, modifie_le, origine, debut, fin_max)
      VALUES (@id, @personne, @calendrier, @uid, @href, @etag, @ics, @etat, @m, @origine, @debut, @finMax)
      ON CONFLICT(id) DO UPDATE SET calendrier = @calendrier, uid = @uid, href = @href, etag = @etag, ics = @ics, etat = @etat, modifie_le = @m, origine = @origine, debut = @debut, fin_max = @finMax`)
      .run({ id: e.id, personne: e.personne, calendrier: e.calendrier, uid: e.uid, href: e.href ?? null, etag: e.etag ?? null, ics: e.ics, etat: e.etat, m, origine: e.origine ? JSON.stringify(e.origine) : null, debut, finMax });
    if (e.etat !== "ok") this.quandAEnvoyer?.();
    return { ...e, modifieLe: m };
  }

  evenement(personne: string, id: string): Evenement | undefined {
    const l = this.db.prepare("SELECT * FROM evenements WHERE id = ? AND personne = ?").get(id, personne) as LigneEv | undefined;
    return l && this.versEv(l);
  }

  /** Les événements d'un calendrier (synchronisation), sans les lire. */
  evenementsDe(calendrier: string): Evenement[] {
    return (this.db.prepare("SELECT * FROM evenements WHERE calendrier = ?").all(calendrier) as LigneEv[]).map((l) => this.versEv(l));
  }

  /** Ce que la synchronisation doit pousser vers Nextcloud. */
  aEnvoyer(calendrier: string): Evenement[] {
    return (this.db.prepare("SELECT * FROM evenements WHERE calendrier = ? AND etat != 'ok' ORDER BY modifie_le").all(calendrier) as LigneEv[]).map((l) => this.versEv(l));
  }

  /** Retire pour de bon (suppression confirmée par Nextcloud, ou disparue de Nextcloud). */
  effacer(id: string): void {
    this.db.prepare("DELETE FROM evenements WHERE id = ?").run(id);
    this.lus.delete(id);
  }

  /**
   * Un conflit avec Nextcloud : Nextcloud gagne, la version d'Igor est gardée 30 jours (choix
   * provisoire de la conception) pour qu'on puisse la retrouver. Les plus vieilles partent d'elles-mêmes.
   */
  garderConflit(e: Evenement): void {
    const t = this.now();
    this.db.prepare("DELETE FROM conflits WHERE a < ?").run(t - CONFLIT_GARDE_MS);
    this.db.prepare("INSERT INTO conflits (id, personne, calendrier, ics, a) VALUES (?, ?, ?, ?, ?)").run(randomUUID(), e.personne, e.calendrier, e.ics, t);
  }

  /** Les versions d'Igor écartées par un conflit (30 jours), les plus récentes d'abord. */
  conflits(personne: string): Array<{ id: string; calendrier: string; titre: string; a: number }> {
    const lignes = this.db.prepare("SELECT * FROM conflits WHERE personne = ? AND a >= ? ORDER BY a DESC").all(personne, this.now() - CONFLIT_GARDE_MS) as Array<{ id: string; calendrier: string; ics: string; a: number }>;
    return lignes.map((l) => ({ id: l.id, calendrier: l.calendrier, titre: lireIcs(l.ics, this.fuseau())?.titre ?? "?", a: l.a }));
  }

  /** Les occurrences des calendriers montrés de la personne qui touchent [de, a[, triées. */
  occurrences(personne: string, de: number, a: number, o: { calendrier?: string; tous?: boolean } = {}): Occurrence[] {
    const cals = new Map(this.calendriers(personne).map((c) => [c.id, c]));
    const lignes = this.db.prepare("SELECT * FROM evenements WHERE personne = ? AND etat != 'a_supprimer' AND debut < ? AND fin_max > ?")
      .all(personne, Number.isFinite(a) ? a : SANS_FIN, Number.isFinite(de) ? de : -SANS_FIN) as LigneEv[];
    const out: Occurrence[] = [];
    for (const l of lignes) {
      const cal = cals.get(l.calendrier);
      if (!cal || (o.calendrier ? cal.id !== o.calendrier : !o.tous && !cal.montre)) continue;
      out.push(...this.deplierEv(this.versEv(l), cal, de, a));
    }
    return out.sort((x, y) => x.debut - y.debut || x.titre.localeCompare(y.titre));
  }

  private deplierEv(e: Evenement, cal: Calendrier, de: number, a: number): Occurrence[] {
    const lu = this.lu(e);
    if (!lu) return [];
    const duree = lu.fin - lu.debut;
    const base = (id: string, d: Partial<Occurrence>): Occurrence => ({
      id, evenement: e.id, calendrier: cal.id, titre: lu.titre, debut: lu.debut, fin: lu.fin, journee: lu.journee,
      ...(lu.lieu ? { lieu: lu.lieu } : {}), ...(lu.notes ? { notes: lu.notes } : {}), ...(lu.alerteMin !== undefined ? { alerteMin: lu.alerteMin } : {}),
      recurrent: !!lu.rrule, enAttente: e.etat !== "ok", lectureSeule: !cal.ecriture, ...d,
    });
    if (!lu.rrule) return lu.debut < a && lu.fin > de ? [base(e.id, {})] : [];
    const remplacees = new Map(lu.exceptions.map((x) => [x.recurrenceId, x]));
    const out: Occurrence[] = [];
    for (const t of deplier({ debut: lu.debut, rrule: lu.rrule, exdates: lu.exdates, tz: lu.tz, journee: lu.journee, duree }, de, a)) {
      if (remplacees.has(t)) continue;
      out.push(base(`${e.id}_${t}`, { debut: t, fin: t + duree }));
    }
    for (const x of lu.exceptions) {
      if (x.annulee || lu.exdates.includes(x.recurrenceId) || !(x.debut < a && x.fin > de)) continue;
      out.push(base(`${e.id}_${x.recurrenceId}`, { titre: x.titre, debut: x.debut, fin: x.fin, journee: x.journee, lieu: x.lieu, notes: x.notes }));
    }
    return out;
  }

  /** L'événement et l'occurrence que désigne un identifiant, s'ils sont à la personne. */
  trouver(personne: string, occId: string): { evenement: Evenement; calendrier: Calendrier; lu: EvenementLu; occurrence?: number } | undefined {
    const m = /^([0-9a-f-]{36})(?:_(-?\d{1,16}))?$/.exec(occId);
    if (!m) return undefined;
    const e = this.evenement(personne, m[1]);
    if (!e || e.etat === "a_supprimer") return undefined;
    const cal = this.calendrier(personne, e.calendrier);
    const lu = this.lu(e);
    if (!cal || !lu) return undefined;
    if (m[2] === undefined) return { evenement: e, calendrier: cal, lu };
    const t = Number(m[2]);
    const existe = lu.exceptions.some((x) => x.recurrenceId === t) || deplier({ debut: lu.debut, rrule: lu.rrule, exdates: lu.exdates, tz: lu.tz }, t, t + 1).includes(t);
    return existe ? { evenement: e, calendrier: cal, lu, occurrence: t } : undefined;
  }

  /** Les occurrences qui contiennent ces mots (titre, lieu, notes), accents ignorés. */
  chercher(personne: string, texte: string, de: number, a: number): Occurrence[] {
    const mots = plier(texte).split(/[^a-z0-9]+/).filter((x) => x.length > 1);
    if (!mots.length) return [];
    return this.occurrences(personne, de, a).filter((o) => {
      const tout = plier(`${o.titre} ${o.lieu ?? ""} ${o.notes ?? ""}`);
      return mots.every((m) => tout.includes(m));
    });
  }

  // ---------- écrire ----------

  private instant(texte: string | undefined, quoi: string): number {
    const l = texte !== undefined ? lireLocale(texte) : undefined;
    if (!l) throw new AgendaErreur(`« ${quoi} » : une date YYYY-MM-DDTHH:MM (ou YYYY-MM-DD) attendue`);
    return versUtc(l, this.fuseau());
  }

  private texteOk(v: string | undefined, max: number, quoi: string, requis = false): string | undefined {
    if (v === undefined) return undefined;
    if (typeof v !== "string") throw new AgendaErreur(`« ${quoi} » : un texte attendu`);
    const n = net(v, max);
    if (requis && !n) throw new AgendaErreur(`« ${quoi} » ne peut pas être vide`);
    return n;
  }

  private ecrivable(personne: string, id: string | undefined): Calendrier {
    const cal = id ? this.calendrier(personne, id) : this.calendrierDefaut(personne);
    if (!cal) throw new AgendaErreur("calendrier inconnu");
    if (!cal.ecriture) throw new AgendaErreur(`le calendrier « ${cal.nom} » est en lecture seule`);
    const n = (this.db.prepare("SELECT COUNT(*) AS n FROM evenements WHERE calendrier = ?").get(cal.id) as { n: number }).n;
    if (n >= this.max) throw new AgendaErreur(`le calendrier « ${cal.nom} » est plein (${this.max} événements)`);
    return cal;
  }

  private nouveau(personne: string, cal: Calendrier, donnees: Omit<EvenementLu, "uid" | "exceptions" | "tz"> & { tz?: string }, origine?: Evenement["origine"]): Evenement {
    const id = randomUUID();
    const uid = `${randomUUID()}@igor`;
    const ics = ecrireIcs({ ...donnees, uid, tz: donnees.tz ?? this.fuseau() }, this.now());
    return this.ecrire({
      id, personne, calendrier: cal.id, uid, ...(cal.sorte === "nextcloud" && cal.href ? { href: `${cal.href.replace(/\/?$/, "/")}${encodeURIComponent(uid)}.ics` } : {}),
      ics, etat: cal.sorte === "nextcloud" ? "a_envoyer" : "ok", ...(origine ? { origine } : {}),
    });
  }

  private occurrenceDe(personne: string, e: Evenement, t?: number): Occurrence {
    const cal = this.calendrier(personne, e.calendrier)!;
    const lu = this.lu(e)!;
    const toutes = this.deplierEv(e, cal, t ?? lu.debut, (t ?? lu.debut) + 1);
    return toutes.find((o) => o.debut === (t ?? lu.debut)) ?? toutes[0] ?? {
      id: e.id, evenement: e.id, calendrier: cal.id, titre: lu.titre, debut: lu.debut, fin: lu.fin, journee: lu.journee, recurrent: !!lu.rrule, enAttente: e.etat !== "ok", lectureSeule: !cal.ecriture,
    };
  }

  /** Ajoute un événement ; `origine` : la conversation d'Igor qui l'a créé. */
  ajouter(personne: string, x: Entree, origine?: { conversation?: string }): Occurrence {
    const titre = this.texteOk(x.titre, TITRE_MAX, "titre", true)!;
    const journee = x.journee === true || (/^\d{4}-\d{2}-\d{2}$/.test(String(x.debut ?? "").trim()) && x.fin === undefined && x.journee !== false);
    const debut = this.instant(journee ? String(x.debut).slice(0, 10) : x.debut, "debut");
    let fin = x.fin !== undefined ? this.instant(journee ? String(x.fin).slice(0, 10) : x.fin, "fin") : journee ? this.instant(String(x.debut).slice(0, 10), "debut") : debut + 3_600_000;
    if (journee) fin = x.fin !== undefined ? this.lendemain(fin) : this.lendemain(debut);
    if (fin <= debut) throw new AgendaErreur("« fin » doit venir après « debut »");
    if (fin - debut > 366 * 86_400_000) throw new AgendaErreur("un événement dure un an au plus");
    const cal = this.ecrivable(personne, x.calendrier);
    const alerteMin = x.alerteMin === undefined ? undefined : Math.max(0, Math.min(40_320, Math.round(Number(x.alerteMin) || 0)));
    const e = this.nouveau(personne, cal, {
      titre, debut, fin, journee, lieu: this.texteOk(x.lieu, LIEU_MAX, "lieu") || undefined, notes: this.texteOk(x.notes, NOTES_MAX, "notes") || undefined,
      ...(x.repetition ? { rrule: regleSimple(x.repetition, debut, this.fuseau()) } : {}), exdates: [], ...(alerteMin !== undefined ? { alerteMin } : {}),
    }, { ...(origine?.conversation ? { conversation: origine.conversation } : {}), a: this.now() });
    return this.occurrenceDe(personne, e);
  }

  /** Minuit du lendemain d'une date (journée entière, fin exclusive). */
  private lendemain(minuit: number): number {
    return this.instantJour(minuit, 1);
  }

  private instantJour(minuit: number, n: number): number {
    const d = new Date(minuit + 12 * 3_600_000);
    const tz = this.fuseau();
    const l = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
    const [a, m, j] = l.split("-").map(Number);
    const s = new Date(Date.UTC(a, m - 1, j + n));
    return versUtc({ a: s.getUTCFullYear(), m: s.getUTCMonth() + 1, j: s.getUTCDate(), h: 0, mi: 0 }, tz);
  }

  private marquer(e: Evenement, cal: Calendrier, ics: string): Evenement {
    return this.ecrire({ ...e, ics, etat: cal.sorte === "nextcloud" ? "a_envoyer" : "ok" });
  }

  /** Change une occurrence, la suite de la série, ou toute la série. */
  modifier(personne: string, occId: string, c: Changement, portee: Portee = "serie"): Occurrence {
    const f = this.trouver(personne, occId);
    if (!f) throw new AgendaErreur("événement inconnu");
    if (!f.calendrier.ecriture) throw new AgendaErreur(`le calendrier « ${f.calendrier.nom} » est en lecture seule`);
    const { lu, evenement: e, calendrier: cal } = f;
    const titre = this.texteOk(c.titre, TITRE_MAX, "titre", true);
    const lieu = this.texteOk(c.lieu, LIEU_MAX, "lieu");
    const notes = this.texteOk(c.notes, NOTES_MAX, "notes");
    const t = f.occurrence ?? lu.debut;
    const exception = lu.exceptions.find((x) => x.recurrenceId === t);
    const debutOcc = exception?.debut ?? t;
    const finOcc = exception?.fin ?? t + (lu.fin - lu.debut);
    const nDebut = c.debut !== undefined ? this.instant(lu.journee ? c.debut.slice(0, 10) : c.debut, "debut") : debutOcc;
    let nFin = c.fin !== undefined ? this.instant(lu.journee ? c.fin.slice(0, 10) : c.fin, "fin") : nDebut + (finOcc - debutOcc);
    if (lu.journee && c.fin !== undefined) nFin = this.lendemain(nFin);
    if (nFin <= nDebut) throw new AgendaErreur("« fin » doit venir après « debut »");
    const alerte = c.alerteMin === null ? null : c.alerteMin === undefined ? undefined : Math.max(0, Math.min(40_320, Math.round(Number(c.alerteMin) || 0)));
    const champs = {
      ...(titre !== undefined ? { titre } : {}), ...(lieu !== undefined ? { lieu } : {}), ...(notes !== undefined ? { notes } : {}),
      ...(alerte !== undefined ? { alerteMin: alerte } : {}),
    };
    const temps = c.debut !== undefined || c.fin !== undefined;

    if (!lu.rrule || portee === "serie" || (portee === "suivantes" && t === lu.debut)) {
      const decale = temps ? { debut: lu.debut + (nDebut - debutOcc), fin: lu.debut + (nDebut - debutOcc) + (nFin - nDebut) } : {};
      const ics = modifierIcs(e.ics, { ...champs, ...decale }, this.fuseau(), this.now());
      const apres = this.marquer(e, cal, ics);
      return this.occurrenceDe(personne, apres, lu.rrule && f.occurrence !== undefined ? f.occurrence + (temps ? nDebut - debutOcc : 0) : undefined);
    }
    const nouveauxChamps = {
      titre: titre ?? exception?.titre ?? lu.titre, debut: nDebut, fin: nFin, journee: lu.journee, tz: lu.tz,
      lieu: (lieu ?? exception?.lieu ?? lu.lieu) || undefined, notes: (notes ?? exception?.notes ?? lu.notes) || undefined,
      ...(alerte !== undefined ? (alerte === null ? {} : { alerteMin: alerte }) : lu.alerteMin !== undefined ? { alerteMin: lu.alerteMin } : {}),
      exdates: [] as number[],
    };
    if (portee === "celle_ci") {
      // L'occurrence quitte la série (date exclue) et devient un événement à part.
      let ics = modifierIcs(e.ics, { exdates: [...lu.exdates, t] }, this.fuseau(), this.now());
      if (exception) ics = retirerException(ics, t, this.fuseau());
      this.marquer(e, cal, ics);
      const neuf = this.nouveau(personne, cal, nouveauxChamps, e.origine);
      return this.occurrenceDe(personne, neuf);
    }
    // « suivantes » : la série s'arrête avant cette occurrence ; une nouvelle part d'ici.
    const ics = modifierIcs(e.ics, { rrule: this.coupee(lu.rrule, t) }, this.fuseau(), this.now());
    this.marquer(e, cal, ics);
    const decalage = nDebut - debutOcc;
    const neuf = this.nouveau(personne, cal, {
      ...nouveauxChamps, debut: t + decalage, fin: t + decalage + (nFin - nDebut),
      rrule: this.sansCompte(lu.rrule), exdates: lu.exdates.filter((x) => x > t).map((x) => x + decalage),
    }, e.origine);
    return this.occurrenceDe(personne, neuf, t + decalage);
  }

  /** La règle arrêtée juste avant `t` (UNTIL à t − 1 s, COUNT retiré). */
  private coupee(rrule: string, t: number): string {
    return [...rrule.split(";").filter((p) => !/^(UNTIL|COUNT)=/i.test(p)), `UNTIL=${utcIcs(t - 1000)}`].join(";");
  }

  /** La règle sans COUNT (la suite d'une série coupée garde son UNTIL s'il y en a un). */
  private sansCompte(rrule: string): string {
    return rrule.split(";").filter((p) => !/^COUNT=/i.test(p)).join(";");
  }

  /** Supprime une occurrence, la suite, ou toute la série. */
  supprimer(personne: string, occId: string, portee: Portee = "serie"): void {
    const f = this.trouver(personne, occId);
    if (!f) throw new AgendaErreur("événement inconnu");
    if (!f.calendrier.ecriture) throw new AgendaErreur(`le calendrier « ${f.calendrier.nom} » est en lecture seule`);
    const { lu, evenement: e, calendrier: cal } = f;
    const t = f.occurrence ?? lu.debut;
    if (!lu.rrule || portee === "serie" || (portee === "suivantes" && t === lu.debut)) {
      if (cal.sorte === "nextcloud" && e.etag) this.ecrire({ ...e, etat: "a_supprimer" });
      else this.effacer(e.id);
      return;
    }
    if (portee === "celle_ci") {
      let ics = modifierIcs(e.ics, { exdates: [...lu.exdates, t] }, this.fuseau(), this.now());
      if (lu.exceptions.some((x) => x.recurrenceId === t)) ics = retirerException(ics, t, this.fuseau());
      this.marquer(e, cal, ics);
      return;
    }
    this.marquer(e, cal, modifierIcs(e.ics, { rrule: this.coupee(lu.rrule, t) }, this.fuseau(), this.now()));
  }
}
