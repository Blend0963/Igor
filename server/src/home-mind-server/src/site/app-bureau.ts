/**
 * Le PC, appareil d'Igor (conception « Igor sur le PC », lot 1) : ce qu'un appareil au rôle `bureau` demande au
 * site, et ce que le site garde de lui. Le rôle n'est ni administrateur ni téléphone d'Igor (site/roles.ts).
 *
 * Sur la porte des appareils (requêtes signées, `appBureauRoutes`), rôle `bureau` exigé (403 sinon) :
 *
 *   GET  /bureau/telephone            { joignable, position: {lat, lon, accuracy, at} | null, batterie, enCharge,
 *                                       sonnerie: "normal" | "vibreur" | "silencieux" | null, vuA, sonne, attente }
 *   POST /bureau/telephone/position   {} → { etat: "fraiche" | "ancienne" | "hors_ligne", position | null }
 *                                       (action `position` demandée au téléphone, 25 s ; au plus une fois par 5 s)
 *   POST /bureau/telephone/sonner     {} → { etat: "sonne" | "injoignable" } (accusé attendu 8 s ; sans accusé,
 *                                       l'ordre est retiré de la file : aucune sonnerie tardive) ; 429 au-delà de 10 par minute
 *   POST /bureau/telephone/silence    {} → { ok: true } (ordre `silence` ; une sonnerie encore en file est retirée)
 *   POST /bureau/telephone/attente    { active } → { attente } : « sonner dès qu'il revient », 24 h, une par
 *                                       propriétaire, exécutée à l'ouverture du flux d'un téléphone du propriétaire, puis effacée
 *   POST /bureau/etat                 { presence, maison, batterie?, enCharge?, visio, piece?, machine? } strict
 *                                       → { ok: true } ; 429 sous 2 s ; périmé après 180 s sans nouvelles
 *   GET|POST /bureau/concentration    { active, duree?: 60 | 120 } → { active, jusqua }
 *
 * Sur la porte du navigateur (`siteBureauRoutes`, identité du portail, `X-Igor-Site: 1` pour les écritures) : les
 * mêmes gestes « téléphone », pour la personne connectée.
 *
 * Les règles :
 *  - le téléphone visé est TOUJOURS `phoneOf(propriétaire du demandeur)` : jamais « le dernier téléphone vu »,
 *    jamais celui d'un autre ; sans propriétaire ou sans téléphone, 404 `aucun_telephone` ;
 *  - la concentration tient par propriétaire. Pendant elle, seules les notifications SÛREMENT ordinaires
 *    (venues de l'API avec la sorte `colis`, `message` ou `conseil`) vers les appareils du même propriétaire
 *    sont gardées, puis rendues à la fin. Tout le reste part tout de suite : alarme, ouverture, sonnette, alerte,
 *    les notes sans sorte, les rappels, la veille de la maison (`notifyRoles`) et `notifierMaison` ;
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
export const PIECE_MAX = 40;
/** Les seules sortes de notification gardées pendant la concentration : ce qui est sûrement ordinaire. */
export const SORTES_ORDINAIRES: readonly SorteIgor[] = ["colis", "message", "conseil"];

const nombre = z.number().finite().min(0).max(1e15);
const etatSchema = z.object({
  presence: z.enum(["actif", "verrouille", "veille"]),
  maison: z.boolean(),
  batterie: z.number().finite().min(0).max(100).optional(),
  enCharge: z.boolean().optional(),
  visio: z.boolean(),
  piece: z.string().refine((v) => Array.from(v).length <= PIECE_MAX).optional(),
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
  private fraiches = new Map<string, PositionTelephone>();
  private demandes = new Map<string, { a: number; reponse: Promise<ReponsePosition> }>();
  private sonnes = new Map<string, number[]>();
  private minuterie: ReturnType<typeof setInterval> | undefined;
  private readonly now: () => number;
  private readonly log: (line: string) => void;

  constructor(private readonly o: BureauOptions) {
    this.now = o.now ?? Date.now;
    this.log = o.log ?? ((line) => console.log(line));
    this.lire();
    o.messages.onStreams((deviceId, open) => { if (open) this.fluxOuvert(deviceId); });
    o.messages.onForget((deviceId) => { this.etats.delete(deviceId); this.sonneries.delete(deviceId); this.fraiches.delete(deviceId); this.demandes.delete(deviceId); });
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

  /** Finit les concentrations dont l'heure est passée (et rend leurs messages). */
  tic(): void {
    for (const owner of [...this.concentrations.keys()]) this.concentration(owner);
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
      position: this.dernierePosition(tel.id),
      batterie: etat.battery ?? null,
      enCharge: etat.charging ?? null,
      sonnerie: etat.ringer ?? null,
      vuA: vus.length ? Math.max(...vus) : null,
      sonne: fin !== undefined && this.now() < fin,
      attente: this.attenteDe(owner),
    };
  }

  /** Une position fraîche demandée au téléphone ; undefined sans téléphone. */
  position(owner: string | undefined): Promise<ReponsePosition> | undefined {
    const tel = this.tel(owner);
    if (!tel) return undefined;
    const avant = this.demandes.get(tel.id);
    const t = this.now();
    if (avant && t - avant.a < POSITION_TOUTES_LES_MS && t >= avant.a) return avant.reponse;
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
    const suivi = this.o.messages.ordreSuivi(telId, { kind: "sonner", value: null }, this.o.sonnerAttenteMs ?? SONNER_ATTENTE_MS);
    if (!suivi) return "injoignable";
    if ((await suivi.resultat) === "accuse") {
      this.sonneries.set(telId, this.now() + SONNERIE_MS);
      return "sonne";
    }
    // Sans accusé : l'ordre resterait rejouable 2 minutes. Retiré : le téléphone ne sonnera pas en revenant.
    this.o.messages.retirerOrdres(telId, "sonner", suivi.id);
    return "injoignable";
  }

  /** Fait sonner le téléphone de cette personne ; undefined sans téléphone, « trop » au-delà de 10 par minute. */
  async sonner(owner: string | undefined): Promise<"sonne" | "injoignable" | "trop" | undefined> {
    const tel = this.tel(owner);
    if (!owner || !tel) return undefined;
    const t = this.now();
    const recents = (this.sonnes.get(owner) ?? []).filter((a) => t - a < 60_000 && t >= a);
    if (recents.length >= SONNER_PAR_MINUTE) return "trop";
    this.sonnes.set(owner, [...recents, t]);
    const etat = await this.sonnerSur(tel.id);
    if (etat === "sonne" && this.attentes.delete(owner)) this.ecrire();
    return etat;
  }

  /** Arrête la sonnerie ; faux sans téléphone. */
  silence(owner: string | undefined): boolean {
    const tel = this.tel(owner);
    if (!tel) return false;
    this.o.messages.retirerOrdres(tel.id, "sonner");
    this.o.messages.order(tel.id, { kind: "silence", value: null });
    this.sonneries.delete(tel.id);
    return true;
  }

  /** Pose ou retire « sonner dès qu'il revient » ; undefined sans téléphone. */
  regleAttente(owner: string | undefined, active: boolean): boolean | undefined {
    if (!owner || !this.tel(owner)) return undefined;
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

  /** La concentration de cette personne ; une durée passée la finit ici (messages rendus, PC prévenus). */
  concentration(owner: string | undefined): Concentration {
    const c = owner ? this.concentrations.get(owner) : undefined;
    if (!owner || !c) return { active: false, jusqua: null };
    if (c.jusqua !== null && this.now() >= c.jusqua) return this.finir(owner);
    return { ...c };
  }

  regleConcentration(owner: string, active: boolean, duree?: 60 | 120): Concentration {
    if (!active) return this.finir(owner);
    const c: Concentration = { active: true, jusqua: duree ? this.now() + duree * 60_000 : null };
    this.concentrations.set(owner, c);
    this.direAuxPc(owner, c);
    this.log(`[bureau] concentration mise (${duree ? `${duree} min` : "jusqu'à l'arrêt"})`);
    return { ...c };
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
    const r = await demande;
    p.dit(req, `position ${r.etat}`);
    res.json(r);
  });

  router.post("/bureau/telephone/sonner", async (req: Request, res: Response) => {
    if (!p.permis(req, res, true) || !vide(req, res)) return;
    const etat = await bureau.sonner(p.qui(req));
    if (!etat) { res.status(404).json(AUCUN); return; }
    if (etat === "trop") { res.status(429).json({ error: "too many requests" }); return; }
    p.dit(req, `sonner ${etat}`);
    res.json({ etat });
  });

  router.post("/bureau/telephone/silence", (req: Request, res: Response) => {
    if (!p.permis(req, res, true) || !vide(req, res)) return;
    if (!bureau.silence(p.qui(req))) { res.status(404).json(AUCUN); return; }
    p.dit(req, "silence");
    res.json({ ok: true });
  });

  router.post("/bureau/telephone/attente", (req: Request, res: Response) => {
    if (!p.permis(req, res, true)) return;
    const parsed = attenteSchema.safeParse(p.corps(req));
    if (!parsed.success) { res.status(400).json({ error: "bad request" }); return; }
    const attente = bureau.regleAttente(p.qui(req), parsed.data.active);
    if (attente === undefined) { res.status(404).json(AUCUN); return; }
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
    res.json(bureau.regleConcentration(device.owner, parsed.data.active, parsed.data.duree));
  });
}

export interface SiteBureauOptions {
  bureau?: Bureau;
  log: (line: string) => void;
}

/**
 * La porte du navigateur (site/router.ts), une fois l'identité du portail posée (`req.who`) : les gestes
 * « téléphone » pour la personne connectée, sur SON téléphone. Les écritures exigent `X-Igor-Site: 1`.
 */
export function siteBureauRoutes(router: Router, options: SiteBureauOptions): void {
  const bureau = options.bureau;
  if (!bureau) return;
  const qui = (req: Request) => (req as Request & { who?: Identity }).who?.user;
  router.use("/bureau/telephone", json({ limit: "1kb" }));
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
