/**
 * Le moteur des « moments » du widget vivant (contrat § 4.3 de la conception « météo et widgets »
 * du 11 décembre 2026, dans l'atelier). Igor dit en une phrase ce qui se passe, pour chaque personne
 * qui a un téléphone d'Igor (`owner` des appareils actifs `phone: "tout"`).
 *
 * Les sources : les lignes du réglage `widget_sources` (sources.ts ; entités lues par le client borné
 * par l'exposition à Assist), la veille de la maison (`findIssues` : porte ouverte, serrure, alarme →
 * `securite` ; sinon urgent → `alerte`, warn → `savoir` ; sujet `maison`), la vigilance de la maison
 * (jaune → `savoir`, orange/rouge → `alerte`, sujet `meteo`), le prochain rendez-vous de la personne
 * dans les 3 h (`savoir`, sujet `agenda`) et toujours un moment `journee` (météo de la maison et
 * heure du prochain rendez-vous du jour). Jamais le titre d'un rendez-vous : le widget se lit sans
 * déverrouiller le téléphone. Tri : securite > alerte > savoir > loisirs > journee, puis le plus
 * récent ; 5 au plus. Une situation tient au moins 2 min après son apparition (pas de clignotement).
 *
 * La phrase : pour le moment en tête seulement, quand sa situation change, un appel au modèle rapide
 * (`createOneShot`) avec les données délimitées (phrase.ts) ; 80 par personne et par 24 h, dépense
 * notée (sorte « titres ») ; sinon, et pour les autres moments, la phrase toute faite.
 *
 * L'événement `moment` (données exactement `{v: 1, a, liste}`) part aux téléphones de la personne à
 * chaque changement et à l'ouverture de leur flux. Recalcul toutes les 60 s et 5 s après un
 * `state_changed` d'une entité listée. Rien sur disque ; le journal dit « moment changé (niveau,
 * sujet) », jamais la phrase, l'entité ni la personne.
 */
import { createHash } from "node:crypto";
import type { Device } from "../devices.js";
import type { Role } from "../roles.js";
import type { DeviceMessages, Outgoing } from "../device-messages.js";
import { cleanText } from "../device-messages.js";
import type { HaEvents } from "../ha-events.js";
import type { EntityState } from "../../ha/client.js";
import type { Occurrence } from "../../agenda/agenda.js";
import type { OneShot } from "../../llm/one-shot.js";
import { noterDepense, type Depense } from "../../llm/depenses.js";
import { PhraseQuota } from "../../llm/phrase.js";
import { findIssues } from "../../jobs/house-watch.js";
import { avant } from "../montre-meteo.js";
import type { Meteo } from "../meteo/contrat.js";
import { conditionMeteo } from "../meteo/mots.js";
import { lireSources, remplie, type SourceLigne } from "./sources.js";
import { CONSIGNE_MOMENT, demandeMoment, motDans, nettoyerPhrase, PHRASE_MAX } from "./phrase.js";

export const NIVEAUX = ["securite", "alerte", "savoir", "loisirs", "journee"] as const;
export type Niveau = (typeof NIVEAUX)[number];
export const TENUE_MS = 120_000;
export const TOUR_MS = 60_000;
export const APRES_CHANGEMENT_MS = 5_000;
export const PHRASES_PAR_JOUR = 80;
export const LISTE_MAX = 5;
export const AGENDA_FENETRE_MS = 3 * 3_600_000;
const PHRASE_DELAI_MS = 15_000;
const METEO_GARDE_MS = 5 * 60_000;
const METEO_GARDE_ECHEC_MS = 60_000;
const SOURCE_MAX = 40;
const LABEL_MAX = 24;

export interface Action { label: string; ouvre: string }
export interface Moment { id: string; niveau: Niveau; sujet: string; phrase: string; mot: string | null; source: string; depuis: number; actions: Action[] }
export interface Paquet { v: 1; a: number; liste: Moment[] }

/** Une situation avant tri : sa phrase toute faite, son mot, ce qui irait au modèle, sa clé. */
export interface Candidat { id: string; niveau: Niveau; sujet: string; phrase: string; mot: string | null; source: string; actions: Action[]; donnees: string[]; cle: string }

export interface MomentsOptions {
  roles: readonly Role[];
  devices: { list(): Device[] };
  messages: Pick<DeviceMessages, "push" | "onOpening">;
  /** Le réglage `widget_sources` (lu à chaud). */
  reglage: () => unknown;
  /** Home Assistant, borné par l'exposition à Assist. */
  ha?: { getState(id: string): Promise<EntityState>; getEntities(): Promise<EntityState[]> };
  events?: HaEvents;
  meteoMaison?: () => Promise<Meteo | null>;
  agenda?: { occurrences(personne: string, de: number, a: number): Occurrence[] };
  fuseau?: () => string;
  oneShot?: OneShot;
  noter?: (d: Depense) => void;
  now?: () => number;
  log?: (l: string) => void;
}

interface Suivi { depuis: number; vu: number; c: Candidat }
interface EtatPersonne { suivis: Map<string, Suivi>; paquet?: Paquet; tete?: string; phrase?: { cle: string; texte?: string; mot: string | null } }

const RANG: Record<Niveau, number> = { securite: 0, alerte: 1, savoir: 2, loisirs: 3, journee: 4 };
const hache = (x: string) => createHash("sha256").update(x).digest("hex").slice(0, 12);
const net = (s: string, max: number) => cleanText(s.slice(0, max * 8), max, false);

const ETATS_FR: Record<string, string> = {
  on: "allumé", off: "éteint", open: "ouvert", closed: "fermé", playing: "en lecture", paused: "en pause",
  home: "présent", not_home: "absent", heat: "chauffe", cool: "refroidit", cleaning: "en nettoyage",
  locked: "verrouillé", unlocked: "déverrouillé", detected: "détecté", running: "en marche",
};

function nomDe(e: EntityState): string {
  const f = e.attributes?.friendly_name;
  return net(typeof f === "string" && f.trim() ? f : e.entity_id.split(".")[1] ?? e.entity_id, SOURCE_MAX) || "Entité";
}

function valeurDe(e: EntityState): string {
  const brut = String(e.state ?? "").trim();
  const u = e.attributes?.unit_of_measurement;
  const etat = ETATS_FR[brut.toLowerCase()] ?? brut;
  return net(typeof u === "string" && u && u.length <= 10 ? `${etat} ${u}` : etat, 40);
}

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
  /** Ce que la veille a déjà vu fonctionner (findIssues). */
  private readonly vusDisponibles = new Set<string>();
  private meteo?: { a: number; m: Meteo | null };
  private texteLu?: string;
  private lignesSignalees = new Set<number>();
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
      if (!personnes.length) {
        this.ecouter(new Set());
        return;
      }
      const commun = await this.candidatsDeLaMaison();
      for (const p of personnes) {
        try {
          await this.calculer(p, commun, true);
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
   * Le paquet d'une personne (calculé à la demande s'il n'existe pas encore). Pour quelqu'un qui n'a
   * pas de téléphone d'Igor : calculé sans rien garder et sans phrase du modèle (aucun quota pris).
   */
  async pour(personne: string): Promise<Paquet> {
    const e = this.personnes.get(personne);
    if (e?.paquet) return e.paquet;
    const commun = await this.candidatsDeLaMaison();
    return this.calculer(personne, commun, false, this.lesPersonnes().includes(personne));
  }

  private aLOuverture(d: Device): Outgoing[] {
    if (!d.owner || this.roleDe(d)?.phone !== "tout") return [];
    const p = this.personnes.get(d.owner)?.paquet;
    if (!p) {
      this.bientot();
      return [];
    }
    return [{ event: "moment", data: p as unknown as Record<string, unknown> }];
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

  private lireReglage(): SourceLigne[] {
    const texte = this.o.reglage();
    const lu = lireSources(texte);
    const brut = typeof texte === "string" ? texte : "";
    if (brut !== this.texteLu) {
      this.texteLu = brut;
      this.lignesSignalees = new Set();
      if (lu.invalides.length) this.log(`[moments] widget_sources : lignes ignorées : ${lu.invalides.join(", ")}`);
    }
    return lu.sources;
  }

  private async candidatsDeLaMaison(): Promise<{ candidats: Candidat[]; meteo: Meteo | null }> {
    const out: Candidat[] = [];
    const sources = this.lireReglage();
    this.ecouter(new Set(sources.map((s) => s.entite)));
    const ha = this.o.ha;
    if (ha) {
      const lus = await Promise.all(sources.map(async (s) => {
        try {
          return await avant(ha.getState(s.entite), 5_000);
        } catch {
          return undefined;
        }
      }));
      sources.forEach((s, i) => {
        const e = lus[i];
        if (!e || typeof e.state !== "string") {
          if (!this.lignesSignalees.has(s.ligne)) {
            this.lignesSignalees.add(s.ligne);
            this.log(`[moments] widget_sources : ligne ${s.ligne} illisible (entité absente ou non exposée à Assist)`);
          }
          return;
        }
        if (!remplie(s, e.state)) return;
        const nom = nomDe(e), valeur = valeurDe(e);
        const id = `entite-${hache(s.entite)}`;
        const numerique = s.condition?.op === ">" || s.condition?.op === "<";
        out.push({
          id, niveau: s.importance, sujet: s.sujet, phrase: net(`${nom} : ${valeur}`, PHRASE_MAX), mot: valeur || null, source: nom,
          actions: [{ label: "Demander à Igor", ouvre: "demander" }],
          donnees: [`Sujet : ${s.sujet}`, `${nom} : ${valeur}`],
          cle: `${id}|${s.importance}|${numerique ? "" : e.state}`,
        });
      });
      try {
        const etats = await avant(ha.getEntities(), 5_000);
        if (etats) {
          for (const f of findIssues(etats, new Date(this.now()), this.vusDisponibles)) {
            if (f.level === "info") continue;
            const securite = /^(alarm|open|lock):/.test(f.key);
            const niveau: Niveau = securite ? "securite" : f.level === "urgent" ? "alerte" : "savoir";
            const id = `veille-${hache(f.key)}`;
            out.push({
              id, niveau, sujet: "maison", phrase: net(f.text, PHRASE_MAX), mot: null, source: "Veille de la maison",
              actions: [{ label: "Demander à Igor", ouvre: "demander" }],
              donnees: ["Sujet : maison", `Veille de la maison : ${f.text}`], cle: `${id}|${niveau}`,
            });
          }
        }
      } catch {
        // La veille se tait quand Home Assistant ne répond pas.
      }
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
    }
    return { candidats: out, meteo };
  }

  // ---- Une personne ----

  private candidatsDe(personne: string, meteo: Meteo | null): Candidat[] {
    const out: Candidat[] = [];
    const t = this.now();
    const tz = this.o.fuseau?.() ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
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
    const temp = meteo?.maintenant.temp;
    const cond = conditionMeteo(meteo?.maintenant.code);
    const tempTexte = typeof temp === "number" ? `${Math.round(temp)}°` : undefined;
    const partMeteo = tempTexte ? (cond ? `${tempTexte}, ${cond}` : tempTexte) : cond;
    const hRdv = rdv ? heureLocale(rdv.debut, tz) : undefined;
    // Jamais le titre : le widget se lit sans déverrouiller le téléphone.
    const partRdv = rdv ? `prochain rendez-vous à ${hRdv}` : undefined;
    const phrase = [partMeteo, partRdv].filter(Boolean).join(" · ") || "Rien de particulier pour l'instant.";
    const j0 = meteo?.jours[0];
    const donnees = ["Sujet : la journée"];
    if (meteo) {
      const bouts = [tempTexte ? `${tempTexte}C` : undefined, cond, j0?.min !== null && j0?.min !== undefined && j0?.max !== null && j0?.max !== undefined ? `entre ${Math.round(j0.min)} et ${Math.round(j0.max)} °C aujourd'hui` : undefined, typeof j0?.pluieProba === "number" ? `pluie ${j0.pluieProba} %` : undefined].filter(Boolean);
      donnees.push(`Météo de la maison : ${bouts.join(", ")}`);
    }
    donnees.push(rdv ? `Prochain rendez-vous aujourd'hui à ${hRdv}` : "Pas d'autre rendez-vous aujourd'hui");
    out.push({
      id: "journee", niveau: "journee", sujet: "journee", phrase: net(phrase, PHRASE_MAX), mot: tempTexte ?? hRdv ?? null, source: "Igor",
      actions: [{ label: "Météo", ouvre: "meteo" }, { label: "Agenda", ouvre: "agenda" }],
      donnees, cle: `journee|${jour}|${meteo?.maintenant.code ?? ""}|${typeof temp === "number" ? Math.round(temp / 3) : ""}|${rdv?.id ?? ""}`,
    });
    return out;
  }

  private async calculer(personne: string, commun: { candidats: Candidat[]; meteo: Meteo | null }, pousser: boolean, garder = true): Promise<Paquet> {
    const t = this.now();
    const e: EtatPersonne = (garder ? this.personnes.get(personne) : undefined) ?? { suivis: new Map<string, Suivi>() };
    if (garder) this.personnes.set(personne, e);
    const candidats = [...commun.candidats, ...this.candidatsDe(personne, commun.meteo)];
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
    if (tete && garder && e.phrase?.cle !== tete.cle) e.phrase = await this.phraser(personne, tete);
    const liste: Moment[] = tries.map((s, i) => {
      const c = s.c;
      const duModele = i === 0 && e.phrase?.cle === c.cle && e.phrase.texte ? e.phrase : undefined;
      const phrase = duModele ? duModele.texte! : c.phrase;
      return {
        id: c.id, niveau: c.niveau, sujet: net(c.sujet, 20), phrase, mot: duModele ? duModele.mot : motDans(phrase, c.mot),
        source: net(c.source, SOURCE_MAX), depuis: s.depuis, actions: c.actions.slice(0, 2).map((a) => ({ label: net(a.label, LABEL_MAX), ouvre: a.ouvre })),
      };
    });
    if (!e.paquet || JSON.stringify(e.paquet.liste) !== JSON.stringify(liste)) {
      e.paquet = { v: 1, a: t, liste };
      const cleTete = liste[0] ? `${liste[0].id}|${liste[0].niveau}` : "";
      if (cleTete !== e.tete) {
        e.tete = cleTete;
        if (liste[0] && garder) this.log(`[moments] moment changé (${liste[0].niveau}, ${liste[0].sujet})`);
      }
      if (pousser) for (const d of this.telephonesDe(personne)) this.o.messages.push(d.id, { event: "moment", data: { ...e.paquet } as unknown as Record<string, unknown> });
    }
    return e.paquet;
  }

  /** La phrase du modèle pour la tête, dans le plafond de la personne ; sinon rien (la phrase toute faite). */
  private async phraser(personne: string, c: Candidat): Promise<{ cle: string; texte?: string; mot: string | null }> {
    const oneShot = this.o.oneShot;
    if (!oneShot || !this.quota.take(`moments:${personne}`)) return { cle: c.cle, mot: null };
    let brut: string | undefined;
    try {
      brut = await avant(oneShot(CONSIGNE_MOMENT, demandeMoment(c.donnees), 80), PHRASE_DELAI_MS);
    } catch {
      brut = undefined;
    }
    if (typeof brut === "string") (this.o.noter ?? noterDepense)({ sorte: "titres", porte: "telephone", personne, appels: 1 });
    const texte = nettoyerPhrase(brut);
    return texte ? { cle: c.cle, texte, mot: motDans(texte, c.mot) } : { cle: c.cle, mot: null };
  }
}
