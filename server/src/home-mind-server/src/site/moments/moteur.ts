/**
 * Le moteur des « moments » du widget vivant, v2 (conception « widget vivant v2 » du 11 décembre 2026,
 * dans l'atelier ; v1 : « météo et widgets », § 4.3). Igor dit en une phrase ce qui se passe, pour
 * chaque personne qui a un téléphone d'Igor (`owner` des appareils actifs `phone: "tout"`), et, en
 * dessous, la météo de l'heure et quatre cases au plus.
 *
 * Sans réglage : Igor regarde ce qu'il a le droit de voir, les entités exposées à Assist (client borné) :
 * le repérage par type (`reperage.ts`), l'apprentissage du normal des capteurs numériques
 * (`normal.ts`, `moments-normal.json` mode 600), la veille de la maison (`findIssues` : porte ouverte,
 * serrure, alarme → `securite` ; sinon urgent → `alerte`, warn → `savoir` ; elle gagne sur le repérage
 * pour une même entité), la vigilance de la maison (jaune → `savoir`, orange/rouge → `alerte`), le
 * prochain rendez-vous de la personne dans les 3 h (`savoir`) et toujours un moment `journee`.
 * Jamais le titre d'un rendez-vous, jamais la santé. Tri : securite > alerte > savoir > loisirs >
 * journee, puis le plus récent ; 5 au plus ; une situation tient au moins 2 min après son apparition.
 *
 * La phrase : pour le moment en tête seulement, quand sa situation change, et, sans changement, une
 * nouvelle toutes les 20 min entre 7 h et 23 h (heure de la maison) ; un appel au modèle rapide
 * (`createOneShot`) avec les données délimitées (phrase.ts) ; 80 par personne et par 24 h, dépense
 * notée (sorte « titres ») ; sinon la phrase toute faite.
 *
 * Le résumé du téléphone (`resume.ts`) ne vaut que pour l'appareil qui l'a envoyé : sa météo (position
 * grossière), ses cases batterie et messages, et pas de case rendez-vous quand un widget Agenda est posé.
 * Au modèle, seulement « N messages de Prénom », et seulement quand ce téléphone est le seul de la
 * personne (la phrase part à tous ses téléphones).
 *
 * L'événement `moment` (contrat v2 de `cases.ts`) part à chaque téléphone de la personne quand SON
 * paquet change, et à l'ouverture de son flux. Recalcul toutes les 60 s et 5 s après un `state_changed`
 * d'une entité regardée. Le journal dit « moment changé (niveau, sujet) » et « résumé reçu », jamais la
 * phrase, l'entité, la personne ni une valeur.
 */
import { chmodSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import type { Device } from "../devices.js";
import type { Role } from "../roles.js";
import type { DeviceMessages, Outgoing } from "../device-messages.js";
import type { HaEvents } from "../ha-events.js";
import type { EntityState } from "../../ha/client.js";
import type { Occurrence } from "../../agenda/agenda.js";
import type { OneShot } from "../../llm/one-shot.js";
import { noterDepense, type Depense } from "../../llm/depenses.js";
import { PhraseQuota } from "../../llm/phrase.js";
import { findIssues } from "../../jobs/house-watch.js";
import { avant } from "../montre-meteo.js";
import type { Meteo } from "../meteo/contrat.js";
import type { Position } from "../meteo/service.js";
import { CONSIGNE_MOMENT, demandeMoment, motDans, nettoyerPhrase, PHRASE_MAX } from "./phrase.js";
import { hache, net, reperer, SuiviAppareils } from "./reperage.js";
import { Normal } from "./normal.js";
import { meteoJournee } from "./meteo-journee.js";
import { choisirCases, meteo2, type Case, type CaseCandidate, type Meteo2 } from "./cases.js";
import { ligneMessages, phraseMessages, prenomNet, ResumesTelephone, type Resume } from "./resume.js";

export const NIVEAUX = ["securite", "alerte", "savoir", "loisirs", "journee"] as const;
export type Niveau = (typeof NIVEAUX)[number];
export const TENUE_MS = 120_000;
export const TOUR_MS = 60_000;
export const APRES_CHANGEMENT_MS = 5_000;
export const PHRASES_PAR_JOUR = 80;
export const LISTE_MAX = 5;
export const AGENDA_FENETRE_MS = 3 * 3_600_000;
export const RENOUVELLEMENT_MS = 20 * 60_000;
export const JOUR_DEBUT_H = 7;
export const JOUR_FIN_H = 23;
const PHRASE_DELAI_MS = 15_000;
const METEO_GARDE_MS = 5 * 60_000;
const METEO_GARDE_ECHEC_MS = 60_000;
const NORMAL_ECRITURE_MS = 10 * 60_000;
/** `moments-normal.json` plus gros que ça (2 000 capteurs en font moins d'1 Mo) : ignoré. */
export const NORMAL_FICHIER_MAX = 4 * 1024 * 1024;
const PREFIXE_MESSAGES = "Messages reçus sur le téléphone : ";
const SOURCE_MAX = 40;
const LABEL_MAX = 24;

export interface Action { label: string; ouvre: string }
export interface Moment { id: string; niveau: Niveau; sujet: string; phrase: string; mot: string | null; source: string; depuis: number; actions: Action[] }
export interface Paquet { v: 2; a: number; liste: Moment[]; meteo: Meteo2 | null; cases: Case[] }

/** Une situation avant tri : sa phrase toute faite, son mot, ce qui irait au modèle, sa clé. */
export interface Candidat { id: string; niveau: Niveau; sujet: string; phrase: string; mot: string | null; source: string; actions: Action[]; donnees: string[]; cle: string }

export interface MomentsOptions {
  roles: readonly Role[];
  devices: { list(): Device[] };
  messages: Pick<DeviceMessages, "push" | "onOpening">;
  /** Home Assistant, borné par l'exposition à Assist. */
  ha?: { getEntities(): Promise<EntityState[]> };
  events?: HaEvents;
  meteoMaison?: () => Promise<Meteo | null>;
  /** La météo d'une position grossière (arrondie au centième par le service). */
  meteoIci?: (p: Position) => Promise<Meteo | null>;
  agenda?: { occurrences(personne: string, de: number, a: number): Occurrence[] };
  fuseau?: () => string;
  oneShot?: OneShot;
  noter?: (d: Depense) => void;
  /** `moments-normal.json` (mode 600) ; sans lui, l'apprentissage reste en mémoire. */
  fichierNormal?: string;
  now?: () => number;
  log?: (l: string) => void;
}

interface Suivi { depuis: number; vu: number; c: Candidat }
/** `messages` : la ligne du résumé du téléphone donnée au modèle, si la phrase la dit. */
interface PhraseTete { cle: string; texte?: string; mot: string | null; a: number; messages?: string }
interface EtatAppareil { paquet?: Paquet; apparus: Map<string, number> }
interface EtatPersonne {
  suivis: Map<string, Suivi>;
  tete?: string;
  phrase?: PhraseTete;
  liste?: Moment[];
  cases?: CaseCandidate[];
  appareils: Map<string, EtatAppareil>;
}
interface Maison { candidats: Candidat[]; meteo: Meteo | null; cases: CaseCandidate[] }

const RANG: Record<Niveau, number> = { securite: 0, alerte: 1, savoir: 2, loisirs: 3, journee: 4 };
const DEMANDER: Action[] = [{ label: "Demander à Igor", ouvre: "demander" }];
const nombre = (x: number) => (Number.isInteger(x) ? String(x) : String(Math.round(x * 10) / 10)).replace(".", ",");

/** L'heure locale « HH:MM », et le jour « AAAA-MM-JJ », dans le fuseau donné. */
function heureLocale(ms: number, tz: string): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(ms);
  } catch {
    return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(ms);
  }
}
function partiesLocales(ms: number, tz: string): { jour: string; ecoule: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(ms);
  } catch {
    parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(ms);
  }
  const v = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const jour = `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}-${parts.find((p) => p.type === "day")?.value}`;
  return { jour, ecoule: ((v("hour") * 60 + v("minute")) * 60 + v("second")) * 1000 + (ms % 1000) };
}

export class Moments {
  private readonly now: () => number;
  private readonly log: (l: string) => void;
  private readonly quota: PhraseQuota;
  private readonly personnes = new Map<string, EtatPersonne>();
  /** Les résumés des téléphones (en mémoire, 2 h). */
  readonly resumes: ResumesTelephone;
  /** Ce que la veille a déjà vu fonctionner (findIssues). */
  private readonly vusDisponibles = new Set<string>();
  private readonly suiviAppareils = new SuiviAppareils();
  private readonly normal: Normal;
  private normalEcrit = 0;
  private meteo?: { a: number; m: Meteo | null };
  private readonly meteosIci = new Map<string, { a: number; m: Meteo | null }>();
  private entites = new Set<string>();
  private desabonner?: () => void;
  private minuteur?: ReturnType<typeof setInterval>;
  private relance?: ReturnType<typeof setTimeout>;
  private occupe = false;
  private encore = false;

  constructor(private readonly o: MomentsOptions) {
    this.now = o.now ?? Date.now;
    this.log = o.log ?? ((l) => console.log(l));
    this.quota = new PhraseQuota(this.now, PHRASES_PAR_JOUR, PHRASES_PAR_JOUR);
    this.resumes = new ResumesTelephone(this.now);
    this.normal = new Normal(this.lireNormal());
    this.normalEcrit = this.now();
    o.messages.onOpening((d) => this.aLOuverture(d));
  }

  /** Toutes les 60 s ; un premier tour peu après le démarrage. */
  demarrer(): void {
    if (this.minuteur) return;
    this.minuteur = setInterval(() => void this.tourner(), TOUR_MS);
    this.minuteur.unref?.();
    const premier = setTimeout(() => void this.tourner(), 15_000);
    premier.unref?.();
  }

  arreter(): void {
    if (this.minuteur) clearInterval(this.minuteur);
    if (this.relance) clearTimeout(this.relance);
    this.minuteur = undefined;
    this.relance = undefined;
    this.desabonner?.();
    this.desabonner = undefined;
    this.ecrireNormal(true);
  }

  /** Un recalcul 5 s après (plusieurs changements rapprochés n'en font qu'un). */
  bientot(): void {
    if (this.relance) return;
    this.relance = setTimeout(() => {
      this.relance = undefined;
      void this.tourner();
    }, APRES_CHANGEMENT_MS);
    this.relance.unref?.();
  }

  /** Le résumé d'un téléphone d'Igor (la route l'a vérifié) ; le journal dit seulement « résumé reçu ». */
  recevoirResume(d: Device, r: Resume): void {
    if (!d.owner || this.roleDe(d)?.phone !== "tout") return;
    this.resumes.poser(d.id, d.owner, r);
    this.log("[moments] résumé reçu");
    this.bientot();
  }

  private roleDe(d: Device): Role | undefined {
    return this.o.roles.find((r) => r.device && r.name === d.role);
  }

  private telephonesDe(owner: string): Device[] {
    return this.o.devices.list().filter((d) => d.state === "active" && d.owner === owner && this.roleDe(d)?.phone === "tout");
  }

  private lesPersonnes(): string[] {
    const out: string[] = [];
    for (const d of this.o.devices.list()) {
      if (d.state === "active" && d.owner && this.roleDe(d)?.phone === "tout" && !out.includes(d.owner)) out.push(d.owner);
    }
    return out;
  }

  private fuseau(): string {
    return this.o.fuseau?.() ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  }

  /** Un tour : la maison une fois, puis chaque personne ; ce qui change part aux téléphones. */
  async tourner(): Promise<void> {
    if (this.occupe) {
      this.encore = true;
      return;
    }
    this.occupe = true;
    try {
      const personnes = this.lesPersonnes();
      for (const p of [...this.personnes.keys()]) if (!personnes.includes(p)) this.personnes.delete(p);
      this.resumes.balayer(new Set(personnes.flatMap((p) => this.telephonesDe(p).map((d) => d.id))));
      const maison = await this.laMaison();
      if (!personnes.length) return;
      for (const p of personnes) {
        try {
          await this.calculer(p, maison, true);
        } catch {
          this.log("[moments] un calcul a échoué");
        }
      }
    } finally {
      this.occupe = false;
      if (this.encore) {
        this.encore = false;
        void this.tourner();
      }
    }
  }

  /**
   * Le paquet d'un téléphone (calculé à la demande s'il n'existe pas encore). Pour quelqu'un qui n'a
   * pas de téléphone d'Igor : calculé sans rien garder et sans phrase du modèle (aucun quota pris).
   */
  async pour(personne: string, appareil?: string): Promise<Paquet> {
    const e = this.personnes.get(personne);
    const deja = appareil ? e?.appareils.get(appareil)?.paquet : undefined;
    if (deja) return deja;
    const maison = await this.laMaison();
    const garder = this.lesPersonnes().includes(personne);
    return this.calculer(personne, maison, false, garder, appareil);
  }

  /**
   * La phrase de tête pour l'accueil du mur (`GET /toile/phrase`) : celle que le moteur a déjà calculée pour
   * cette personne (la même que le widget du téléphone), lue sans rien recalculer ni appeler le modèle ; sans
   * elle, la phrase toute faite (`pour` n'appelle le modèle que pour une personne qui a un téléphone d'Igor,
   * dans son plafond, et la garde 20 min). Rien sans personne. Le mur peut donc la relire toutes les 10 min.
   */
  async phraseMur(personne: string | undefined): Promise<{ phrase: string; mot: string | null } | undefined> {
    if (!personne) return undefined;
    const tete = this.personnes.get(personne)?.liste?.[0] ?? (await this.pour(personne)).liste[0];
    return tete?.phrase ? { phrase: tete.phrase, mot: tete.mot } : undefined;
  }

  private aLOuverture(d: Device): Outgoing[] {
    if (!d.owner || this.roleDe(d)?.phone !== "tout") return [];
    const p = this.personnes.get(d.owner)?.appareils.get(d.id)?.paquet;
    if (!p) {
      this.bientot();
      return [];
    }
    return [{ event: "moment", data: p as unknown as Record<string, unknown> }];
  }

  // ---- L'apprentissage, sur disque ----

  private lireNormal(): unknown {
    const f = this.o.fichierNormal;
    if (!f || !existsSync(f)) return undefined;
    try {
      if (statSync(f).size > NORMAL_FICHIER_MAX) {
        this.log("[moments] moments-normal.json trop gros : l'apprentissage repart de zéro");
        return undefined;
      }
      return JSON.parse(readFileSync(f, "utf8")) as unknown;
    } catch {
      this.log("[moments] moments-normal.json illisible : l'apprentissage repart de zéro");
      return undefined;
    }
  }

  private ecrireNormal(force = false): void {
    const f = this.o.fichierNormal;
    if (!f || !this.normal.change) return;
    const t = this.now();
    if (!force && t - this.normalEcrit < NORMAL_ECRITURE_MS && t >= this.normalEcrit) return;
    try {
      const tmp = `${f}.tmp`;
      writeFileSync(tmp, JSON.stringify(this.normal.exporter()), { mode: 0o600 });
      chmodSync(tmp, 0o600);
      renameSync(tmp, f);
      this.normalEcrit = t;
    } catch {
      this.log("[moments] apprentissage non écrit (écriture impossible)");
    }
  }

  // ---- Les sources de la maison (une fois par tour) ----

  private async meteoDeLaMaison(): Promise<Meteo | null> {
    const t = this.now();
    if (this.meteo && t - this.meteo.a < (this.meteo.m ? METEO_GARDE_MS : METEO_GARDE_ECHEC_MS) && t >= this.meteo.a) return this.meteo.m;
    let m: Meteo | null = null;
    try {
      m = this.o.meteoMaison ? ((await avant(this.o.meteoMaison(), 8_000)) ?? null) : null;
    } catch {
      m = null;
    }
    this.meteo = { a: t, m };
    return m;
  }

  /** La météo d'une position grossière, gardée 5 min par carreau. */
  private async meteoIci(p: Position): Promise<Meteo | null> {
    if (!this.o.meteoIci) return null;
    const t = this.now();
    const cle = `${p.lat},${p.lon}`;
    const g = this.meteosIci.get(cle);
    if (g && t - g.a < (g.m ? METEO_GARDE_MS : METEO_GARDE_ECHEC_MS) && t >= g.a) return g.m;
    let m: Meteo | null = null;
    try {
      m = (await avant(this.o.meteoIci(p), 8_000)) ?? null;
    } catch {
      m = null;
    }
    for (const [k, v] of this.meteosIci) if (t - v.a >= METEO_GARDE_MS || t < v.a) this.meteosIci.delete(k);
    if (this.meteosIci.size < 50) this.meteosIci.set(cle, { a: t, m });
    return m;
  }

  private ecouter(entites: Set<string>): void {
    this.entites = entites;
    if (!this.o.events) return;
    if (entites.size && !this.desabonner) {
      this.desabonner = this.o.events.subscribe((s) => { if (this.entites.has(s.entity_id)) this.bientot(); }, () => this.bientot());
    } else if (!entites.size && this.desabonner) {
      this.desabonner();
      this.desabonner = undefined;
    }
  }

  private async laMaison(): Promise<Maison> {
    const out: Candidat[] = [];
    const cases: CaseCandidate[] = [];
    const t = this.now();
    let etats: EntityState[] | undefined;
    try {
      etats = this.o.ha ? await avant(this.o.ha.getEntities(), 5_000) : undefined;
    } catch {
      etats = undefined; // la maison se tait quand Home Assistant ne répond pas
    }
    if (Array.isArray(etats)) {
      // Jamais une entité restaurée (orpheline), même pour la veille.
      etats = etats.filter((x) => x && x.attributes?.restored !== true);
      // La veille et le repérage sur une même entité : le plus fort des deux reste.
      const veille = new Map<string, { c: Candidat; garde: boolean }>();
      try {
        for (const f of findIssues(etats, new Date(t), this.vusDisponibles)) {
          if (f.level === "info") continue;
          const entite = f.key.slice(f.key.indexOf(":") + 1);
          const securite = /^(alarm|open|lock):/.test(f.key);
          const niveau: Niveau = securite ? "securite" : f.level === "urgent" ? "alerte" : "savoir";
          const id = `veille-${hache(f.key)}`;
          veille.set(entite, { garde: true, c: {
            id, niveau, sujet: "maison", phrase: net(f.text, PHRASE_MAX), mot: null, source: "Veille de la maison",
            actions: DEMANDER, donnees: ["Sujet : maison", `Veille de la maison : ${f.text}`], cle: `${id}|${niveau}`,
          } });
        }
      } catch {
        // une veille qui échoue ne retire rien au reste
      }
      /** Vrai si la veille dit déjà aussi fort ou plus fort pour ces entités ; sinon la veille se tait pour elles. */
      const couvert = (entites: readonly string[], niveau: Niveau): boolean => {
        const v = entites.map((id) => veille.get(id)).filter((x): x is { c: Candidat; garde: boolean } => !!x);
        if (!v.length || v.length < entites.length) return false;
        if (v.every((x) => RANG[x.c.niveau] <= RANG[niveau])) return true;
        for (const x of v) x.garde = false;
        return false;
      };

      const finis = this.suiviAppareils.observer(etats, t);
      const rep = reperer(etats, t, finis);
      this.ecouter(rep.ecoutees);
      for (const x of rep.trouves) {
        if (x.entites.length && x.sorte !== "piles" && couvert(x.entites, x.niveau)) continue;
        out.push({
          id: x.id, niveau: x.niveau, sujet: x.sujet, phrase: x.phrase, mot: x.mot, source: x.nom,
          actions: DEMANDER, donnees: x.donnees, cle: x.cle,
        });
        if (x.sorte === "media" && x.media) {
          cases.push({ rang: 7, peutEtreLarge: true, c: { id: x.id, type: "media", ton: "loisirs", titre: x.media.appli, texte: x.media.texte, ouvre: null, ...(x.media.avancement !== undefined ? { avancement: x.media.avancement } : {}) } });
        } else if (x.sorte === "appareil") {
          cases.push({ rang: 5, peutEtreLarge: false, c: { id: x.id, type: "appareil", ton: "savoir", titre: x.nom, texte: "Terminé", ouvre: null } });
        }
      }
      if (rep.piles) cases.push({ rang: 10, peutEtreLarge: false, c: { id: "piles", type: "piles", ton: "savoir", titre: "Piles", texte: rep.piles > 1 ? `${rep.piles} piles faibles` : "1 pile faible", ouvre: null } });
      if (rep.capteursOuverture) {
        cases.push(rep.ouvertes
          ? { rang: 9, peutEtreLarge: false, c: { id: "maison", type: "maison", ton: "savoir", titre: "Maison", texte: `${rep.ouvertes} ouverture${rep.ouvertes > 1 ? "s" : ""}`, ouvre: null } }
          : { rang: 12, peutEtreLarge: false, c: { id: "maison", type: "maison", ton: "calme", titre: "Maison", texte: "Tout fermé", ouvre: null } });
      }

      const ecarts = this.normal.apprendre(etats, t);
      this.ecrireNormal();
      ecarts.forEach((x, i) => {
        const id = `normal-${hache(x.entite)}`;
        const nom = net(x.nom, SOURCE_MAX) || "Capteur";
        const u = x.unite;
        const valeur = `${nombre(x.valeur)} ${u}`;
        const habitude = x.raison === "borne" ? `au-delà de ${nombre(x.normal)} ${u}` : `d'habitude ${nombre(x.normal)} ${u}`;
        if (!couvert([x.entite], x.niveau)) {
          out.push({
            id, niveau: x.niveau, sujet: x.machine ? "homelab" : "maison", phrase: net(`${nom} : ${valeur} (${habitude})`, PHRASE_MAX),
            mot: valeur, source: nom, actions: DEMANDER,
            donnees: [`Sujet : ${x.machine ? "homelab" : "maison"}`, `${nom} : ${valeur}, ${habitude}`], cle: `${id}|${x.niveau}`,
          });
        }
        if (i === 0) {
          cases.push({
            rang: x.niveau === "alerte" ? 1 : 4, peutEtreLarge: true,
            c: { id, type: "jauge", ton: x.niveau, titre: nom, texte: `${valeur} · ${x.raison === "borne" ? "trop" : `normal ${nombre(x.normal)}`}`, ouvre: "conversation",
              jauge: { valeur: x.valeur, normal: x.normal, unite: u, min: x.min, max: x.max, courbe: x.courbe } },
          });
        }
      });
      for (const x of veille.values()) if (x.garde) out.push(x.c);
    }
    const meteo = await this.meteoDeLaMaison();
    const v = meteo?.vigilance;
    if (v && v.couleur !== "verte") {
      const niveau: Niveau = v.couleur === "jaune" ? "savoir" : "alerte";
      const risques = v.risques.filter((r) => r.couleur !== "verte").map((r) => r.nom);
      out.push({
        id: "vigilance", niveau, sujet: "meteo",
        phrase: net(`Vigilance ${v.couleur}${risques.length ? ` : ${risques.join(", ")}` : ""}`, PHRASE_MAX),
        mot: v.couleur, source: v.source === "ha" ? "Météo-France (Home Assistant)" : "Météo-France",
        actions: [{ label: "Météo", ouvre: "meteo" }],
        donnees: ["Sujet : météo", `Vigilance météo ${v.couleur} pour la maison`, ...(risques.length ? [`Phénomènes : ${risques.join(", ")}`] : [])],
        cle: `vigilance|${v.couleur}|${risques.join(",")}`,
      });
      cases.push({ rang: niveau === "alerte" ? 0 : 3, peutEtreLarge: false, c: { id: "vigilance", type: "vigilance", ton: niveau, titre: `Vigilance ${v.couleur}`, texte: risques.join(", ") || "Météo-France", ouvre: "meteo" } });
    }
    return { candidats: out, meteo, cases };
  }

  // ---- Une personne ----

  private candidatsDe(personne: string, meteo: Meteo | null, garder: boolean): { candidats: Candidat[]; cases: CaseCandidate[] } {
    const out: Candidat[] = [];
    const cases: CaseCandidate[] = [];
    const t = this.now();
    const tz = this.fuseau();
    const { jour, ecoule } = partiesLocales(t, tz);
    let occurrences: Occurrence[] = [];
    try {
      occurrences = this.o.agenda ? this.o.agenda.occurrences(personne, t, t + Math.max(AGENDA_FENETRE_MS, 86_400_000 - ecoule)) : [];
    } catch {
      occurrences = [];
    }
    const aVenir = occurrences.filter((x) => !x.journee && x.debut >= t).sort((a, b) => a.debut - b.debut);
    const finDuJour = t + 86_400_000 - ecoule;
    const proche = aVenir.find((x) => x.debut < t + AGENDA_FENETRE_MS);
    if (proche) {
      const h = heureLocale(proche.debut, tz), min = Math.max(0, Math.round((proche.debut - t) / 60_000));
      const id = `agenda-${hache(proche.id)}`;
      out.push({
        id, niveau: "savoir", sujet: "agenda", phrase: `Rendez-vous à ${h}`, mot: h, source: "Agenda",
        actions: [{ label: "Agenda", ouvre: "agenda" }],
        donnees: ["Sujet : agenda", `Un rendez-vous à ${h}, dans ${min} min`], cle: `${id}|${proche.debut}`,
      });
    }
    const rdv = aVenir.find((x) => x.debut < finDuJour);
    const hRdv = rdv ? heureLocale(rdv.debut, tz) : undefined;
    if (rdv && hRdv) {
      // Jamais le titre : l'heure seulement.
      const min = Math.max(0, Math.round((rdv.debut - t) / 60_000));
      cases.push({ rang: 6, peutEtreLarge: false, c: { id: "rdv", type: "rdv", ton: min <= 60 ? "savoir" : "calme", titre: "Rendez-vous", texte: min <= 60 ? `dans ${min} min · ${hRdv}` : `à ${hRdv}`, ouvre: "agenda" } });
    }
    // La météo en deux temps : maintenant (température, ciel), puis ce qui arrive (pluie probable et son heure).
    const mj = meteoJournee(meteo, t, tz);
    const tempTexte = mj.temp;
    const partMeteo = mj.maintenant ? (mj.aVenir ? `${mj.maintenant} ; ${mj.aVenir}` : mj.maintenant) : mj.aVenir ? mj.aVenir.charAt(0).toUpperCase() + mj.aVenir.slice(1) : undefined;
    const partRdv = rdv ? `prochain rendez-vous à ${hRdv}` : undefined;
    const phrase = [partMeteo, partRdv].filter(Boolean).join(" · ") || "Rien de particulier pour l'instant.";
    const donnees = ["Sujet : la journée", ...(mj.donnees.length ? ["Météo de la maison :", ...mj.donnees] : [])];
    donnees.push(rdv ? `Prochain rendez-vous aujourd'hui à ${hRdv}` : "Pas d'autre rendez-vous aujourd'hui");
    // Les messages du téléphone : « N messages de Prénom », seulement si ce téléphone est le seul de la
    // personne (la phrase part à tous ses téléphones) ; jamais l'application ni un texte.
    if (garder) {
      const tels = this.telephonesDe(personne);
      const r = tels.length === 1 ? this.resumes.de(tels[0].id, personne) : undefined;
      if (r?.messages.length) donnees.push(`${PREFIXE_MESSAGES}${phraseMessages(r).join(", ")}`);
    }
    out.push({
      id: "journee", niveau: "journee", sujet: "journee", phrase: net(phrase, PHRASE_MAX), mot: tempTexte ?? hRdv ?? null, source: "Igor",
      actions: [{ label: "Météo", ouvre: "meteo" }, { label: "Agenda", ouvre: "agenda" }],
      donnees, cle: `journee|${jour}|${meteo?.maintenant.code ?? ""}|${typeof meteo?.maintenant.temp === "number" ? Math.round(meteo.maintenant.temp / 3) : ""}|${mj.cle}|${rdv?.id ?? ""}`,
    });
    return { candidats: out, cases };
  }

  private async calculer(personne: string, maison: Maison, pousser: boolean, garder = true, appareil?: string): Promise<Paquet> {
    const t = this.now();
    const tz = this.fuseau();
    const e: EtatPersonne = (garder ? this.personnes.get(personne) : undefined) ?? { suivis: new Map<string, Suivi>(), appareils: new Map() };
    if (garder) this.personnes.set(personne, e);
    const siens = this.candidatsDe(personne, maison.meteo, garder);
    const candidats = [...maison.candidats, ...siens.candidats];
    const vus = new Set<string>();
    for (const c of candidats) {
      if (vus.has(c.id)) continue;
      vus.add(c.id);
      const s = e.suivis.get(c.id);
      if (s) { s.c = c; s.vu = t; } else e.suivis.set(c.id, { depuis: t, vu: t, c });
    }
    // La tenue : une situation disparue reste jusqu'à 2 min après son apparition.
    for (const [id, s] of e.suivis) if (!vus.has(id) && (t - s.depuis >= TENUE_MS || t < s.depuis)) e.suivis.delete(id);
    const tries = [...e.suivis.values()].sort((a, b) => RANG[a.c.niveau] - RANG[b.c.niveau] || b.depuis - a.depuis || a.c.id.localeCompare(b.c.id)).slice(0, LISTE_MAX);

    const tete = tries[0]?.c;
    if (tete && garder) {
      const heure = Math.floor(partiesLocales(t, tz).ecoule / 3_600_000);
      const leJour = heure >= JOUR_DEBUT_H && heure < JOUR_FIN_H;
      // Une phrase qui dit les messages du téléphone ne survit pas au résumé (2 h, ou un autre résumé),
      // même la nuit : la phrase toute faite jusqu'au prochain renouvellement.
      if (e.phrase?.messages && !(e.phrase.cle === tete.cle && tete.donnees.includes(e.phrase.messages))) {
        e.phrase = { cle: e.phrase.cle, mot: null, a: e.phrase.a };
      }
      const idPhrase = e.phrase?.cle.split("|")[0];
      if (e.phrase?.cle !== tete.cle && idPhrase === tete.id && tete.id.startsWith("media-") && t - e.phrase!.a < RENOUVELLEMENT_MS && t >= e.phrase!.a) {
        // Un titre de média qui change (une chanson toutes les 3 min) ne relance pas le modèle :
        // la phrase toute faite jusqu'au renouvellement (20 min après la dernière phrase du modèle).
        e.phrase = { cle: tete.cle, mot: null, a: e.phrase!.a };
      } else if (e.phrase?.cle !== tete.cle) e.phrase = await this.phraser(personne, tete);
      else if (leJour && (t - e.phrase.a >= RENOUVELLEMENT_MS || t < e.phrase.a)) e.phrase = await this.phraser(personne, tete, e.phrase);
    }
    const liste: Moment[] = tries.map((s, i) => {
      const c = s.c;
      const duModele = i === 0 && e.phrase?.cle === c.cle && e.phrase.texte ? e.phrase : undefined;
      const phrase = duModele ? duModele.texte! : c.phrase;
      return {
        id: c.id, niveau: c.niveau, sujet: net(c.sujet, 20), phrase, mot: duModele ? duModele.mot : motDans(phrase, c.mot),
        source: net(c.source, SOURCE_MAX), depuis: s.depuis, actions: c.actions.slice(0, 2).map((a) => ({ label: net(a.label, LABEL_MAX), ouvre: a.ouvre })),
      };
    });
    e.liste = liste;
    e.cases = [...maison.cases, ...siens.cases];
    const cleTete = liste[0] ? `${liste[0].id}|${liste[0].niveau}` : "";
    if (cleTete !== e.tete) {
      e.tete = cleTete;
      if (liste[0] && garder) this.log(`[moments] moment changé (${liste[0].niveau}, ${liste[0].sujet})`);
    }

    let rendu: Paquet | undefined;
    if (garder) {
      const tels = this.telephonesDe(personne);
      for (const id of [...e.appareils.keys()]) if (!tels.some((d) => d.id === id)) e.appareils.delete(id);
      for (const d of tels) {
        const p = await this.paquetAppareil(e, personne, maison, d.id, t, tz);
        if (p.change && pousser) this.o.messages.push(d.id, { event: "moment", data: { ...p.paquet } as unknown as Record<string, unknown> });
        if (d.id === appareil) rendu = p.paquet;
      }
    }
    if (rendu) return rendu;
    // Une personne sans téléphone d'Igor, ou un appareil qui n'en est pas un : rien de son résumé.
    return (await this.paquetAppareil({ ...e, appareils: new Map() }, personne, maison, undefined, t, tz)).paquet;
  }

  /** Le paquet d'un téléphone : la liste de la personne, sa météo, ses cases. */
  private async paquetAppareil(e: EtatPersonne, personne: string, maison: Maison, appareil: string | undefined, t: number, tz: string): Promise<{ paquet: Paquet; change: boolean }> {
    const r = appareil ? this.resumes.de(appareil, personne) : undefined;
    let meteo: Meteo2 | null = null;
    if (r?.position) {
      const m = await this.meteoIci(r.position);
      if (m) meteo = meteo2(m, "ici", t, tz);
    }
    if (!meteo) meteo = meteo2(maison.meteo, "maison", t, tz);

    const candidates: CaseCandidate[] = (e.cases ?? []).filter((x) => !(r?.agendaPose && x.c.type === "rdv"));
    if (r) {
      const b = r.batterie;
      if (r.enCharge || b < 20) {
        const ton = r.enCharge ? "calme" : b < 10 ? "alerte" : "savoir";
        candidates.push({ rang: !r.enCharge && b < 10 ? 2 : 11, peutEtreLarge: false, c: { id: "batterie", type: "batterie", ton, titre: "Batterie", texte: `${b} %${r.enCharge ? " · en charge" : ""}`, ouvre: null } });
      }
      if (r.messages.length) {
        const total = r.messages.reduce((s, m) => s + m.n, 0);
        const texte = r.messages.length === 1
          ? ligneMessages(r.messages[0])
          : `${total} messages · ${r.messages.map((m) => prenomNet(m.de) ?? "un proche").join(", ")}`;
        candidates.push({ rang: 8, peutEtreLarge: false, c: { id: "messages", type: "messages", ton: "calme", titre: "Messages", texte, ouvre: null } });
      }
    }
    const etat: EtatAppareil = (appareil ? e.appareils.get(appareil) : undefined) ?? { apparus: new Map() };
    if (appareil) e.appareils.set(appareil, etat);
    const cases = choisirCases(candidates, (id) => etat.apparus.get(id) ?? t);
    const presentes = new Set(candidates.map((x) => x.c.id));
    for (const id of [...etat.apparus.keys()]) if (!presentes.has(id)) etat.apparus.delete(id);
    for (const c of candidates) if (!etat.apparus.has(c.c.id)) etat.apparus.set(c.c.id, t);

    const liste = e.liste ?? [];
    const precedent = etat.paquet;
    const memes = precedent && JSON.stringify([precedent.liste, precedent.meteo, precedent.cases]) === JSON.stringify([liste, meteo, cases]);
    if (precedent && memes) return { paquet: precedent, change: false };
    const paquet: Paquet = { v: 2, a: t, liste, meteo, cases };
    etat.paquet = paquet;
    return { paquet, change: true };
  }

  /**
   * La phrase du modèle pour la tête, dans le plafond de la personne ; sinon rien (la phrase toute
   * faite). Un renouvellement qui n'aboutit pas garde la phrase d'avant (réessayé 20 min plus tard).
   */
  private async phraser(personne: string, c: Candidat, avantCelle?: PhraseTete): Promise<PhraseTete> {
    const t = this.now();
    const garde: PhraseTete = avantCelle ? { ...avantCelle, a: t } : { cle: c.cle, mot: null, a: t };
    const oneShot = this.o.oneShot;
    if (!oneShot || !this.quota.take(`moments:${personne}`)) return garde;
    const donnees = avantCelle?.texte ? [...c.donnees, `Phrase précédente, à dire autrement : ${avantCelle.texte}`] : c.donnees;
    let brut: string | undefined;
    try {
      brut = await avant(oneShot(CONSIGNE_MOMENT, demandeMoment(donnees), 80), PHRASE_DELAI_MS);
    } catch {
      brut = undefined;
    }
    if (typeof brut === "string") (this.o.noter ?? noterDepense)({ sorte: "titres", porte: "telephone", personne, appels: 1 });
    const texte = nettoyerPhrase(brut);
    const messages = c.donnees.find((l) => l.startsWith(PREFIXE_MESSAGES));
    return texte ? { cle: c.cle, texte, mot: motDans(texte, c.mot), a: t, ...(messages ? { messages } : {}) } : garde;
  }
}
