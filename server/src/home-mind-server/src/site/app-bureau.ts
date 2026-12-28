/**
 * Le PC, appareil d'Igor (conception « Igor sur le PC », lot 1) : ce qu'un appareil au rôle `bureau` demande au
 * site, et ce que le site garde de lui. Le rôle n'est ni administrateur ni téléphone d'Igor (site/roles.ts).
 *
 * Sur la porte des appareils (requêtes signées, `appBureauRoutes`), rôle `bureau` exigé (403 sinon) :
 *
 *   GET  /bureau/telephone            { joignable, position: {lat, lon, accuracy, at} | null, batterie, enCharge,
 *                                       sonnerie: "normal" | "vibreur" | "silencieux" | null, vuA, sonne, attente }
 *   POST /bureau/telephone/position   {} → { etat: "fraiche" | "ancienne" | "hors_ligne", position | null }
 *                                       (action `position` demandée au téléphone, 25 s ; au plus une fois par 5 s
 *                                       et 60 par heure, 429 au-delà ; un téléphone dont le rôle n'a pas
 *                                       `sendPosition` n'est jamais interrogé : « ancienne », position null)
 *   POST /bureau/telephone/sonner     {} → { etat: "sonne" | "injoignable" } (accusé attendu 8 s ; sans accusé,
 *                                       l'ordre est retiré de la file : aucune sonnerie tardive) ; 429 au-delà de
 *                                       10 par minute ou de 30 par heure
 *   POST /bureau/telephone/silence    {} → { ok: true } (ordre `silence`, un seul en file ; une sonnerie encore en
 *                                       file est retirée) ; 429 au-delà de 10 par minute
 *   POST /bureau/telephone/attente    { active } → { attente } : « sonner dès qu'il revient », 24 h, une par
 *                                       propriétaire, exécutée à l'ouverture du flux d'un téléphone du propriétaire, puis
 *                                       effacée ; 429 au-delà de 10 par minute ou de 30 par heure
 *   POST /bureau/etat                 { presence, maison, batterie?, enCharge?, visio, piece?, machine? } strict
 *                                       → { ok: true } ; 429 sous 2 s ; périmé après 180 s sans nouvelles ; `piece` :
 *                                       lettres, chiffres, espaces, tirets et apostrophes seulement (400 sinon)
 *   GET|POST /bureau/concentration    { active, duree?: 60 | 120 } → { active, jusqua } ; sans durée : 12 h au plus
 *                                       (`jusqua` est alors l'heure de ce plafond, jamais null) ; 429 au-delà de 4
 *                                       activations par minute ou de 12 par heure (l'arrêt passe toujours)
 *
 * Et, demandé par un téléphone d'Igor (`phone: "tout"`, 403 sinon) pour lui-même :
 *
 *   POST /sonnerie/finie              {} → { ok: true } : « Je l'ai » a été touché, `sonne` retombe tout de suite
 *
 * La pièce, la recherche dans la maison et l'action (`/bureau/piece`, `/bureau/maison/…`) : app-bureau-maison.ts ;
 * la transcription de la voix (`/bureau/voix`) : app-bureau-voix.ts. Même refus de rôle, posé ici.
 *
 * Sur la porte du navigateur (`siteBureauRoutes`, identité du portail, `X-Igor-Site: 1` pour les écritures) : les
 * mêmes gestes « téléphone », et `GET|POST /bureau/concentration`, pour la personne connectée : l'arrêt de la
 * concentration existe ainsi hors du PC.
 *
 * Les règles :
 *  - le téléphone visé est TOUJOURS `phoneOf(propriétaire du demandeur)` : jamais « le dernier téléphone vu »,
 *    jamais celui d'un autre ; sans propriétaire ou sans téléphone, 404 `aucun_telephone` ;
 *  - la concentration tient par propriétaire. Pendant elle, seules les notifications SÛREMENT ordinaires
 *    (venues de l'API avec la sorte `colis`, `message` ou `conseil`) vers les appareils du même propriétaire
 *    sont gardées, puis rendues à la fin. Tout le reste part tout de suite : alarme, ouverture, sonnette, alerte,
 *    les notes sans sorte, les rappels, la veille de la maison (`notifyRoles`) et `notifierMaison` ;
 *  - une clé de PC volée ne tient pas la concentration en cachette ni sans fin : 12 h au plus par activation ; finie
 *    d'elle-même dès que la personne n'a plus de PC actif (retrait compris) ; aucune note gardée plus de 12 h, même
 *    relancée (rendue avant de périmer) ; à l'activation depuis le PC, les téléphones de la personne reçoivent
 *    « Concentration activée depuis le PC » (redit au bout d'une heure si elle est tenue par des relances) ;
 *  - rien ici ne modifie la machine : le seul ordre qui l'atteint hors de la concentration est `verrouiller` ;
 *  - le journal nomme l'appareil et le geste, jamais une position, une pièce ni un texte.
 *
 * L'attente est gardée dans un fichier (mode 600 : le propriétaire et l'heure de fin, rien d'autre) ; l'état du
 * bureau, la concentration et la dernière position fraîche ne vivent qu'en mémoire.
 */

import { chmodSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import type { Request, Response, Router } from "express";
import { json } from "express";
import { z } from "zod";
import type { Device } from "./devices.js";
import type { Role, Identity } from "./roles.js";
import { cleanText, type DeviceMessages, type Sonnerie } from "./device-messages.js";
import type { PhoneBridge } from "./phone-bridge.js";
import type { SorteIgor } from "./igor-autoradio.js";

/** « Sonner dès qu'il revient » : gardée 24 h. */
export const ATTENTE_MS = 24 * 3_600_000;
/** L'état du bureau sans nouvelles : périmé. */
export const ETAT_PERIME_MS = 180_000;
export const ETAT_TOUTES_LES_MS = 2_000;
/** L'accusé de « sonner » et la réponse de « position ». */
export const SONNER_ATTENTE_MS = 8_000;
export const POSITION_ATTENTE_MS = 25_000;
/** Le téléphone n'est pas interrogé plus d'une fois par 5 s. */
export const POSITION_TOUTES_LES_MS = 5_000;
/** La sonnerie du téléphone dure 2 minutes : au-delà, `sonne` retombe. */
export const SONNERIE_MS = 120_000;
export const SONNER_PAR_MINUTE = 10;
export const SONNER_PAR_HEURE = 30;
export const SILENCE_PAR_MINUTE = 10;
export const ATTENTE_PAR_MINUTE = 10;
export const ATTENTE_PAR_HEURE = 30;
export const POSITION_PAR_HEURE = 60;
export const CONCENTRATION_PAR_MINUTE = 4;
export const CONCENTRATION_PAR_HEURE = 12;
/** Une concentration « jusqu'à l'arrêt » ne dure pas plus, et aucune note n'est gardée plus longtemps. */
export const CONCENTRATION_MAX_MS = 12 * 3_600_000;
/** « Concentration activée depuis le PC » n'est pas redit aux téléphones avant, tant qu'elle reste active. */
export const CONCENTRATION_REDITE_MS = 3_600_000;
export const PIECE_MAX = 40;
/**
 * La pièce arrive au modèle (outil `pc_etat`) : un nom de pièce et rien d'autre. Lettres (accents compris),
 * chiffres, espaces, tirets et apostrophes ; ni ponctuation, ni saut de ligne, ni caractère invisible.
 */
export const PIECE = /^[\p{L}\p{M}\p{N} '’-]*$/u;
/** Les seules sortes de notification gardées pendant la concentration : ce qui est sûrement ordinaire. */
export const SORTES_ORDINAIRES: readonly SorteIgor[] = ["colis", "message", "conseil"];

const nombre = z.number().finite().min(0).max(1e15);
const etatSchema = z.object({
  presence: z.enum(["actif", "verrouille", "veille"]),
  maison: z.boolean(),
  batterie: z.number().finite().min(0).max(100).optional(),
  enCharge: z.boolean().optional(),
  visio: z.boolean(),
  piece: z.string().refine((v) => Array.from(v).length <= PIECE_MAX && PIECE.test(v)).optional(),
  machine: z.object({ disqueLibre: nombre.nullable(), disqueTotal: nombre.nullable(), majs: z.number().int().min(0).max(100_000).nullable(), instantane: nombre.nullable() }).strict().optional(),
}).strict();
const attenteSchema = z.object({ active: z.boolean() }).strict();
const concentrationSchema = z.object({ active: z.boolean(), duree: z.union([z.literal(60), z.literal(120)]).optional() }).strict();
const videSchema = z.object({}).strict();

export type EtatBureau = z.infer<typeof etatSchema>;
export interface PositionTelephone { lat: number; lon: number; accuracy: number; at: number }
export interface LectureTelephone {
  joignable: boolean; position: PositionTelephone | null; batterie: number | null; enCharge: boolean | null;
  sonnerie: Sonnerie | null; vuA: number | null; sonne: boolean; attente: boolean;
}
export interface ReponsePosition { etat: "fraiche" | "ancienne" | "hors_ligne"; position: PositionTelephone | null }
export interface Concentration { active: boolean; jusqua: number | null }
/** L'état gardé d'un PC, pour l'outil `pc_etat` : `perime` quand il n'a rien dit depuis 180 s. */
export type EtatGarde = EtatBureau & { nom: string; recuA: number; perime: boolean };

export interface BureauOptions {
  roles: readonly Role[];
  devices: { list(): Device[] };
  messages: DeviceMessages;
  phone: PhoneBridge;
  /** Où l'attente est gardée (mode 600). Sans lui, en mémoire seulement. */
  file?: string;
  now?: () => number;
  log?: (line: string) => void;
  sonnerAttenteMs?: number;
  positionAttenteMs?: number;
}

export class Bureau {
  private attentes = new Map<string, number>();
  private etats = new Map<string, { etat: EtatBureau; recuA: number }>();
  private concentrations = new Map<string, Concentration>();
  /** Par téléphone : jusqu'à quand il sonne (estimé : le site ne sait pas qu'on a touché « Je l'ai »). */
  private sonneries = new Map<string, number>();
  /** Les téléphones qui ont dit « fini » depuis le dernier ordre de sonner. */
  private finies = new Set<string>();
  private fraiches = new Map<string, PositionTelephone>();
  private demandes = new Map<string, { a: number; reponse: Promise<ReponsePosition> }>();
  /** Les quotas, par geste et par propriétaire : les heures des gestes de la dernière heure. */
  private gestes = new Map<string, number[]>();
  /** Par propriétaire : quand ses téléphones ont été prévenus de la concentration pour la dernière fois. */
  private prevenus = new Map<string, number>();
  private minuterie: ReturnType<typeof setInterval> | undefined;
  private readonly now: () => number;
  private readonly log: (line: string) => void;

  constructor(private readonly o: BureauOptions) {
    this.now = o.now ?? Date.now;
    this.log = o.log ?? ((line) => console.log(line));
    this.lire();
    o.messages.onStreams((deviceId, open) => { if (open) this.fluxOuvert(deviceId); });
    o.messages.onForget((deviceId) => {
      this.etats.delete(deviceId); this.sonneries.delete(deviceId); this.fraiches.delete(deviceId); this.demandes.delete(deviceId);
      // Un PC retiré : la concentration de qui n'a plus de PC finit tout de suite (ses notes sont rendues).
      this.tic();
    });
    o.messages.retenirSi((device, note) => this.garde(device, note.sorte));
  }

  /** La minuterie de la fin des concentrations à durée (sans elle, la fin se voit à la prochaine lecture). */
  demarrer(): void {
    if (this.minuterie) return;
    this.minuterie = setInterval(() => this.tic(), 15_000);
    this.minuterie.unref?.();
  }

  arreter(): void {
    if (this.minuterie) clearInterval(this.minuterie);
    this.minuterie = undefined;
  }

  /**
   * Finit les concentrations dont l'heure est passée ou dont la personne n'a plus de PC actif (et rend leurs
   * messages) ; rend aussi toute note gardée depuis 12 h, même si la concentration a été relancée entre-temps.
   */
  tic(): void {
    for (const owner of [...this.concentrations.keys()]) this.concentration(owner);
    const rendus = this.o.messages.rendreAnciens(CONCENTRATION_MAX_MS);
    if (rendus) this.log(`[bureau] concentration : ${rendus} message(s) gardé(s) depuis 12 h, rendu(s)`);
    const t = this.now();
    for (const [cle, heures] of this.gestes) if (!heures.some((a) => t - a < 3_600_000 && t >= a)) this.gestes.delete(cle);
    for (const [owner, a] of this.prevenus) if (!this.concentrations.has(owner) && (t - a >= CONCENTRATION_REDITE_MS || t < a)) this.prevenus.delete(owner);
  }

  /**
   * Un geste de plus pour cette personne, s'il reste dans ses plafonds (par minute, par heure) ; faux sinon, et rien
   * n'est compté. Sert aussi aux quotas par PC de la maison et de la voix (app-bureau-maison.ts, app-bureau-voix.ts).
   */
  permis(geste: string, owner: string, parMinute: number, parHeure: number): boolean {
    const cle = `${geste}\n${owner}`;
    const t = this.now();
    const heure = (this.gestes.get(cle) ?? []).filter((a) => t - a < 3_600_000 && t >= a);
    if (heure.length >= parHeure || heure.filter((a) => t - a < 60_000).length >= parMinute) {
      this.gestes.set(cle, heure);
      return false;
    }
    this.gestes.set(cle, [...heure, t]);
    return true;
  }

  private roleDe(device: Device): Role | undefined {
    return this.o.roles.find((r) => r.device && r.name === device.role);
  }

  private actifs(): Device[] {
    return this.o.devices.list().filter((d) => d.state === "active");
  }

  /** Les PC actifs (rôle `bureau`) de cette personne. */
  private pcDe(owner: string): Device[] {
    return owner ? this.actifs().filter((d) => d.owner === owner && !!this.roleDe(d)?.bureau) : [];
  }

  aUnPc(owner: string | undefined): boolean {
    return !!owner && this.pcDe(owner).length > 0;
  }

  /** Le téléphone de cette personne, ou rien : jamais celui d'un autre. */
  private tel(owner: string | undefined): { id: string } | undefined {
    return owner ? this.o.phone.phoneOf(owner) : undefined;
  }

  /** Vrai : le rôle de ce téléphone envoie sa position (`sendPosition`). Sinon, on ne la demande ni ne la rend jamais. */
  private donnePosition(telId: string): boolean {
    const d = this.actifs().find((x) => x.id === telId);
    return !!d && this.roleDe(d)?.sendPosition === true;
  }

  // ── Le téléphone ────────────────────────────────────────────────────────────────────────────────

  private dernierePosition(telId: string): PositionTelephone | null {
    const p = this.o.phone.where(telId).position;
    const gardee: PositionTelephone | null = p ? { lat: p.lat, lon: p.lon, accuracy: p.accuracy, at: p.at } : null;
    const fraiche = this.fraiches.get(telId) ?? null;
    if (gardee && fraiche) return fraiche.at >= gardee.at ? fraiche : gardee;
    return fraiche ?? gardee;
  }

  private attenteDe(owner: string): boolean {
    const fin = this.attentes.get(owner);
    if (fin === undefined) return false;
    if (this.now() < fin) return true;
    this.attentes.delete(owner);
    this.ecrire();
    return false;
  }

  /** Ce qu'on sait du téléphone de cette personne ; undefined sans téléphone. */
  telephone(owner: string | undefined): LectureTelephone | undefined {
    const tel = this.tel(owner);
    if (!owner || !tel) return undefined;
    const etat = this.o.messages.reported(tel.id);
    const appareil = this.actifs().find((d) => d.id === tel.id);
    const vus = [appareil?.lastSeenAt, etat.stateAt, etat.positionAt].filter((v): v is number => typeof v === "number");
    const fin = this.sonneries.get(tel.id);
    return {
      joignable: this.o.phone.joignable(tel.id),
      position: this.donnePosition(tel.id) ? this.dernierePosition(tel.id) : null,
      batterie: etat.battery ?? null,
      enCharge: etat.charging ?? null,
      sonnerie: etat.ringer ?? null,
      vuA: vus.length ? Math.max(...vus) : null,
      sonne: fin !== undefined && this.now() < fin,
      attente: this.attenteDe(owner),
    };
  }

  /**
   * Une position fraîche demandée au téléphone ; undefined sans téléphone, « trop » au-delà de 60 demandes par
   * heure. Un téléphone dont le rôle n'envoie pas sa position n'est pas interrogé : « ancienne », sans position.
   */
  position(owner: string | undefined): Promise<ReponsePosition> | "trop" | undefined {
    const tel = this.tel(owner);
    if (!owner || !tel) return undefined;
    if (!this.donnePosition(tel.id)) return Promise.resolve({ etat: "ancienne", position: null });
    const avant = this.demandes.get(tel.id);
    const t = this.now();
    if (avant && t - avant.a < POSITION_TOUTES_LES_MS && t >= avant.a) return avant.reponse;
    if (!this.permis("position", owner, POSITION_PAR_HEURE, POSITION_PAR_HEURE)) return "trop";
    const reponse = this.demanderPosition(tel.id);
    this.demandes.set(tel.id, { a: t, reponse });
    return reponse;
  }

  private async demanderPosition(telId: string): Promise<ReponsePosition> {
    if (!this.o.phone.joignable(telId)) return { etat: "hors_ligne", position: this.dernierePosition(telId) };
    const r = await this.o.phone.ask(telId, "position", {}, this.o.positionAttenteMs ?? POSITION_ATTENTE_MS).catch(() => ({ ok: false as const, erreur: "echec" as const }));
    if (!r.ok) return { etat: r.erreur === "hors_ligne" ? "hors_ligne" : "ancienne", position: this.dernierePosition(telId) };
    const { lat, lon, accuracy, at, fraiche } = r.resultat as { lat?: number; lon?: number; accuracy?: number; at?: number; fraiche?: boolean };
    if (fraiche !== true) return { etat: "ancienne", position: this.dernierePosition(telId) };
    if (typeof lat === "number" && typeof lon === "number" && typeof accuracy === "number") {
      const maintenant = this.now();
      this.fraiches.set(telId, { lat, lon, accuracy, at: typeof at === "number" && Math.abs(at - maintenant) <= 86_400_000 ? at : maintenant });
    }
    return { etat: "fraiche", position: this.dernierePosition(telId) };
  }

  private async sonnerSur(telId: string): Promise<"sonne" | "injoignable"> {
    this.finies.delete(telId);
    const suivi = this.o.messages.ordreSuivi(telId, { kind: "sonner", value: null }, this.o.sonnerAttenteMs ?? SONNER_ATTENTE_MS);
    if (!suivi) return "injoignable";
    if ((await suivi.resultat) === "accuse") {
      // « Je l'ai » a pu arriver avant l'accusé : il a sonné, mais c'est déjà fini.
      if (!this.finies.delete(telId)) this.sonneries.set(telId, this.now() + SONNERIE_MS);
      return "sonne";
    }
    // Sans accusé : l'ordre resterait rejouable 2 minutes. Retiré : le téléphone ne sonnera pas en revenant.
    this.o.messages.retirerOrdres(telId, "sonner", suivi.id);
    return "injoignable";
  }

  /** Fait sonner le téléphone de cette personne ; undefined sans téléphone, « trop » au-delà de 10 par minute ou de 30 par heure. */
  async sonner(owner: string | undefined): Promise<"sonne" | "injoignable" | "trop" | undefined> {
    const tel = this.tel(owner);
    if (!owner || !tel) return undefined;
    if (!this.permis("sonner", owner, SONNER_PAR_MINUTE, SONNER_PAR_HEURE)) return "trop";
    const etat = await this.sonnerSur(tel.id);
    if (etat === "sonne" && this.attentes.delete(owner)) this.ecrire();
    return etat;
  }

  /** Arrête la sonnerie ; faux sans téléphone, « trop » au-delà de 10 par minute. Un seul « silence » en file par téléphone. */
  silence(owner: string | undefined): boolean | "trop" {
    const tel = this.tel(owner);
    if (!owner || !tel) return false;
    if (!this.permis("silence", owner, SILENCE_PAR_MINUTE, SILENCE_PAR_MINUTE * 60)) return "trop";
    this.o.messages.retirerOrdres(tel.id, "sonner");
    this.o.messages.retirerOrdres(tel.id, "silence");
    this.o.messages.order(tel.id, { kind: "silence", value: null });
    this.sonneries.delete(tel.id);
    return true;
  }

  /** Le téléphone dit lui-même que sa sonnerie est finie (« Je l'ai ») : la sienne, jamais celle d'un autre. */
  sonnerieFinie(telId: string): void {
    this.finies.add(telId);
    this.sonneries.delete(telId);
  }

  /** Pose ou retire « sonner dès qu'il revient » ; undefined sans téléphone, « trop » au-delà de 10 par minute ou de 30 par heure. */
  regleAttente(owner: string | undefined, active: boolean): boolean | "trop" | undefined {
    if (!owner || !this.tel(owner)) return undefined;
    if (!this.permis("attente", owner, ATTENTE_PAR_MINUTE, ATTENTE_PAR_HEURE)) return "trop";
    if (active) this.attentes.set(owner, this.now() + ATTENTE_MS);
    else this.attentes.delete(owner);
    this.ecrire();
    return active;
  }

  /** Le flux d'un appareil s'ouvre : si c'est un téléphone d'Igor dont le propriétaire attend, il sonne, une fois. */
  private fluxOuvert(deviceId: string): void {
    if (!this.attentes.size) return;
    const d = this.actifs().find((x) => x.id === deviceId);
    if (!d?.owner || this.roleDe(d)?.phone !== "tout" || !this.attenteDe(d.owner)) return;
    this.attentes.delete(d.owner);
    this.ecrire();
    this.log(`[bureau] ${d.id}: le téléphone revient, sonner (attente)`);
    void this.sonnerSur(d.id).catch(() => undefined);
  }

  // ── L'état du bureau ────────────────────────────────────────────────────────────────────────────

  etat(device: Device, body: unknown): "ok" | "too soon" | "bad request" {
    const parsed = etatSchema.safeParse(body);
    if (!parsed.success) return "bad request";
    const t = this.now();
    const avant = this.etats.get(device.id);
    if (avant && t - avant.recuA < ETAT_TOUTES_LES_MS && t >= avant.recuA) return "too soon";
    const { piece, ...reste } = parsed.data;
    const nette = piece === undefined ? "" : cleanText(piece, PIECE_MAX, false);
    this.etats.set(device.id, { etat: { ...reste, ...(nette ? { piece: nette } : {}) }, recuA: t });
    return "ok";
  }

  /** La pièce que CE PC a déclarée dans son dernier état, ou rien. */
  pieceDe(deviceId: string): string | undefined {
    return this.etats.get(deviceId)?.etat.piece;
  }

  /** L'état gardé des PC de cette personne (aucun de ceux d'un autre). */
  etatsDe(owner: string | undefined): EtatGarde[] {
    if (!owner) return [];
    const t = this.now();
    return this.pcDe(owner).flatMap((d) => {
      const e = this.etats.get(d.id);
      return e ? [{ ...e.etat, nom: d.name, recuA: e.recuA, perime: t - e.recuA >= ETAT_PERIME_MS }] : [];
    });
  }

  /** L'ordre `verrouiller` aux PC de cette personne (file habituelle, 2 minutes) ; le nombre de PC. */
  verrouiller(owner: string | undefined): number {
    if (!owner) return 0;
    let n = 0;
    for (const d of this.pcDe(owner)) n += this.o.messages.order(d.id, { kind: "verrouiller", value: null }) ?? 0;
    if (n) this.log(`[bureau] verrouiller : ${n} PC`);
    return n;
  }

  // ── La concentration ────────────────────────────────────────────────────────────────────────────

  /**
   * La concentration de cette personne. Elle finit ici (messages rendus, PC prévenus) quand son heure est passée,
   * ou dès que la personne n'a plus de PC actif : une clé retirée ne laisse rien derrière elle.
   */
  concentration(owner: string | undefined): Concentration {
    const c = owner ? this.concentrations.get(owner) : undefined;
    if (!owner || !c) return { active: false, jusqua: null };
    if (c.jusqua === null || this.now() >= c.jusqua || !this.aUnPc(owner)) return this.finir(owner);
    return { ...c };
  }

  /**
   * Met ou arrête la concentration. Sans durée : 12 h au plus (`jusqua` dit ce plafond). « trop » au-delà de 4
   * activations par minute ou de 12 par heure ; l'arrêt passe toujours. Sans PC actif, rien n'est mis.
   * `depuisLePc` : les téléphones de la personne sont prévenus (pas quand elle le fait elle-même au navigateur).
   */
  regleConcentration(owner: string, active: boolean, duree?: 60 | 120, depuisLePc = true): Concentration | "trop" {
    if (!active) return this.finir(owner);
    if (!this.aUnPc(owner)) return this.finir(owner);
    if (!this.permis("concentration", owner, CONCENTRATION_PAR_MINUTE, CONCENTRATION_PAR_HEURE)) return "trop";
    const t = this.now();
    const dejaActive = this.concentration(owner).active;
    const c: Concentration = { active: true, jusqua: t + (duree ? duree * 60_000 : CONCENTRATION_MAX_MS) };
    this.concentrations.set(owner, c);
    this.direAuxPc(owner, c);
    this.log(`[bureau] concentration mise (${duree ? `${duree} min` : "12 h au plus"})`);
    const dit = this.prevenus.get(owner);
    if (depuisLePc && (!dejaActive || dit === undefined || t - dit >= CONCENTRATION_REDITE_MS || t < dit)) {
      this.prevenus.set(owner, t);
      this.prevenirTelephones(owner);
    }
    return { ...c };
  }

  /** Une notification discrète aux téléphones d'Igor de cette personne : jamais gardée, jamais vers un autre. */
  private prevenirTelephones(owner: string): void {
    let n = 0;
    for (const d of this.actifs()) {
      if (d.owner !== owner || this.roleDe(d)?.phone !== "tout") continue;
      n += this.o.messages.notify(d.id, "Igor", "Concentration activée depuis le PC") ?? 0;
    }
    if (n) this.log(`[bureau] concentration : ${n} téléphone(s) prévenu(s)`);
  }

  private finir(owner: string): Concentration {
    const fin: Concentration = { active: false, jusqua: null };
    if (!this.concentrations.delete(owner)) return fin;
    this.direAuxPc(owner, fin);
    const rendus = this.o.messages.rendre(this.actifs().filter((d) => d.owner === owner).map((d) => d.id));
    this.log(`[bureau] concentration finie : ${rendus} message(s) rendu(s)`);
    return fin;
  }

  private direAuxPc(owner: string, c: Concentration): void {
    for (const d of this.pcDe(owner)) this.o.messages.order(d.id, { kind: "concentration", value: { active: c.active, jusqua: c.jusqua } });
  }

  /** Vrai : cette notification attend la fin de la concentration du propriétaire de l'appareil. */
  private garde(device: Device, sorte: SorteIgor | undefined): boolean {
    if (!device.owner || !sorte || !SORTES_ORDINAIRES.includes(sorte)) return false;
    return this.concentration(device.owner).active;
  }

  // ── Le fichier ──────────────────────────────────────────────────────────────────────────────────

  private lire(): void {
    const file = this.o.file;
    if (!file || !existsSync(file)) return;
    try {
      const lu = JSON.parse(readFileSync(file, "utf8")) as { attentes?: Record<string, unknown> };
      for (const [owner, fin] of Object.entries(lu.attentes ?? {})) {
        if (owner && typeof fin === "number" && Number.isFinite(fin) && fin > this.now() && fin - this.now() <= ATTENTE_MS) this.attentes.set(owner, fin);
      }
    } catch {
      this.log("[bureau] bureau.json illisible : aucune attente reprise");
    }
  }

  private ecrire(): void {
    const file = this.o.file;
    if (!file) return;
    try {
      const tmp = `${file}.tmp`;
      rmSync(tmp, { force: true });
      writeFileSync(tmp, JSON.stringify({ attentes: Object.fromEntries(this.attentes) }), { mode: 0o600 });
      renameSync(tmp, file);
      chmodSync(file, 0o600);
    } catch {
      this.log("[bureau] bureau.json non écrit");
    }
  }
}

// ── Les routes ────────────────────────────────────────────────────────────────────────────────────

const AUCUN = { error: "aucun_telephone" };
const TROP = { error: "too many requests" };

/** Les gestes « téléphone », communs aux deux portes : `qui` rend le propriétaire, `corps` le corps lu. */
function gestesTelephone(router: Router, bureau: Bureau, p: {
  qui: (req: Request) => string | undefined;
  corps: (req: Request) => unknown;
  /** Avant tout geste : faux quand la réponse est déjà partie (rôle refusé, en-tête manquant). */
  permis: (req: Request, res: Response, ecriture: boolean) => boolean;
  dit: (req: Request, geste: string) => void;
}): void {
  const vide = (req: Request, res: Response): boolean => {
    if (videSchema.safeParse(p.corps(req) ?? {}).success) return true;
    res.status(400).json({ error: "bad request" });
    return false;
  };

  router.get("/bureau/telephone", (req: Request, res: Response) => {
    if (!p.permis(req, res, false)) return;
    const lu = bureau.telephone(p.qui(req));
    if (!lu) { res.status(404).json(AUCUN); return; }
    res.json(lu);
  });

  router.post("/bureau/telephone/position", async (req: Request, res: Response) => {
    if (!p.permis(req, res, true) || !vide(req, res)) return;
    const demande = bureau.position(p.qui(req));
    if (!demande) { res.status(404).json(AUCUN); return; }
    if (demande === "trop") { res.status(429).json(TROP); return; }
    const r = await demande;
    p.dit(req, `position ${r.etat}`);
    res.json(r);
  });

  router.post("/bureau/telephone/sonner", async (req: Request, res: Response) => {
    if (!p.permis(req, res, true) || !vide(req, res)) return;
    const etat = await bureau.sonner(p.qui(req));
    if (!etat) { res.status(404).json(AUCUN); return; }
    if (etat === "trop") { res.status(429).json(TROP); return; }
    p.dit(req, `sonner ${etat}`);
    res.json({ etat });
  });

  router.post("/bureau/telephone/silence", (req: Request, res: Response) => {
    if (!p.permis(req, res, true) || !vide(req, res)) return;
    const fait = bureau.silence(p.qui(req));
    if (!fait) { res.status(404).json(AUCUN); return; }
    if (fait === "trop") { res.status(429).json(TROP); return; }
    p.dit(req, "silence");
    res.json({ ok: true });
  });

  router.post("/bureau/telephone/attente", (req: Request, res: Response) => {
    if (!p.permis(req, res, true)) return;
    const parsed = attenteSchema.safeParse(p.corps(req));
    if (!parsed.success) { res.status(400).json({ error: "bad request" }); return; }
    const attente = bureau.regleAttente(p.qui(req), parsed.data.active);
    if (attente === undefined) { res.status(404).json(AUCUN); return; }
    if (attente === "trop") { res.status(429).json(TROP); return; }
    p.dit(req, `attente ${attente ? "posée" : "retirée"}`);
    res.json({ attente });
  });
}

export interface AppBureauOptions {
  bureau?: Bureau;
  bodyOf: (req: Request) => Record<string, unknown> | undefined;
  log: (line: string) => void;
}

/** La porte des appareils (site/app-router.ts), une fois la signature vérifiée. */
export function appBureauRoutes(router: Router, options: AppBureauOptions): void {
  const bureau = options.bureau;
  const who = (req: Request) => req as Request & { device: Device; role: Role };
  // Sans bureau branché, ou pour un rôle sans `bureau` : rien n'existe ici.
  const permis = (req: Request, res: Response): boolean => {
    const { device, role } = who(req);
    if (bureau && role.bureau) return true;
    options.log(`[app] ${device.id} (${role.name}): REFUSÉ au bureau (rôle sans « bureau »)`);
    res.status(403).json({ error: "not allowed" });
    return false;
  };
  router.use("/bureau", (req: Request, res: Response, next) => { if (permis(req, res)) next(); });
  if (!bureau) return;

  // Le seul geste du téléphone lui-même : un téléphone d'Igor, pour sa propre sonnerie (l'appareil est celui de la signature).
  router.post("/sonnerie/finie", (req: Request, res: Response) => {
    const { device, role } = who(req);
    if (role.phone !== "tout") {
      options.log(`[app] ${device.id} (${role.name}): REFUSÉ sonnerie/finie (pas un téléphone d'Igor)`);
      res.status(403).json({ error: "not allowed" });
      return;
    }
    if (!videSchema.safeParse(options.bodyOf(req) ?? {}).success) { res.status(400).json({ error: "bad request" }); return; }
    bureau.sonnerieFinie(device.id);
    res.json({ ok: true });
  });

  gestesTelephone(router, bureau, {
    qui: (req) => who(req).device.owner,
    corps: (req) => options.bodyOf(req),
    permis: () => true,
    dit: (req, geste) => options.log(`[app] ${who(req).device.id} (bureau): ${geste}`),
  });

  router.post("/bureau/etat", (req: Request, res: Response) => {
    const r = bureau.etat(who(req).device, options.bodyOf(req));
    if (r === "ok") res.json({ ok: true });
    else res.status(r === "too soon" ? 429 : 400).json({ error: r });
  });

  router.get("/bureau/concentration", (req: Request, res: Response) => {
    res.json(bureau.concentration(who(req).device.owner));
  });

  router.post("/bureau/concentration", (req: Request, res: Response) => {
    const { device } = who(req);
    const parsed = concentrationSchema.safeParse(options.bodyOf(req));
    if (!parsed.success) { res.status(400).json({ error: "bad request" }); return; }
    // La concentration est celle d'une personne : un PC dont personne ne répond n'en a pas.
    if (!device.owner) { res.status(403).json({ error: "not allowed" }); return; }
    const c = bureau.regleConcentration(device.owner, parsed.data.active, parsed.data.duree);
    if (c === "trop") { res.status(429).json(TROP); return; }
    res.json(c);
  });
}

export interface SiteBureauOptions {
  bureau?: Bureau;
  log: (line: string) => void;
}

/**
 * La porte du navigateur (site/router.ts), une fois l'identité du portail posée (`req.who`) : les gestes
 * « téléphone » pour la personne connectée, sur SON téléphone, et SA concentration (lue, arrêtée, mise) : le moyen
 * de l'arrêter hors du PC. Les écritures exigent `X-Igor-Site: 1`.
 */
export function siteBureauRoutes(router: Router, options: SiteBureauOptions): void {
  const bureau = options.bureau;
  if (!bureau) return;
  const qui = (req: Request) => (req as Request & { who?: Identity }).who?.user;
  router.use("/bureau/telephone", json({ limit: "1kb" }));
  router.use("/bureau/concentration", json({ limit: "1kb" }));
  router.get("/bureau/concentration", (req: Request, res: Response) => {
    res.json(bureau.concentration(qui(req)));
  });
  router.post("/bureau/concentration", (req: Request, res: Response) => {
    if (req.headers["x-igor-site"] !== "1") { res.status(400).json({ error: "missing X-Igor-Site" }); return; }
    const parsed = concentrationSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "bad request" }); return; }
    const owner = qui(req);
    if (!owner) { res.status(403).json({ error: "not allowed" }); return; }
    // La personne le fait elle-même, connectée au portail : ses téléphones n'ont pas à en être prévenus.
    const c = bureau.regleConcentration(owner, parsed.data.active, parsed.data.duree, false);
    if (c === "trop") { res.status(429).json(TROP); return; }
    options.log(`[site] ${owner}: concentration ${c.active ? "mise" : "arrêtée"}`);
    res.json(c);
  });
  gestesTelephone(router, bureau, {
    qui,
    corps: (req) => req.body as unknown,
    permis: (req, res, ecriture) => {
      if (!ecriture || req.headers["x-igor-site"] === "1") return true;
      res.status(400).json({ error: "missing X-Igor-Site" });
      return false;
    },
    dit: (req, geste) => options.log(`[site] ${qui(req) ?? "?"}: téléphone, ${geste}`),
  });
}
