/**
 * What the site sends to the paired devices besides the house's states, and
 * what they tell it back (the contract of the permanent connection).
 *
 *  - Messages (notifications) and orders (screen, brightness, home, ring,
 *    open a page) wait in a queue per device until it acknowledges them:
 *    given again when its stream opens, notifications for 24 hours, orders
 *    for 2 minutes (an old « screen on » must not land in the night). 200 at
 *    most per device, the oldest forgotten.
 *  - Positions: a role with `sendPosition` posts its own (once every 5 s at
 *    most); it goes to the devices whose role lists the sender's role in
 *    `positions`, never back to the sender. The last one is given at the
 *    opening when it is less than 10 minutes old.
 *  - States: battery, charging, screen, shown on the owner's page; a phone
 *    of Igor adds the capabilities and triggers it announces (closed lists,
 *    unknown names dropped: site/phone-actions.ts).
 *
 * Only ACTIVE devices take part: a pending, removed or unknown device gets
 * nothing, sends nothing, and loses what was kept for it. Everything is kept
 * in one file (mode 600, written whole then renamed). The journal never
 * receives a notification's text nor a coordinate.
 */

import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { z } from "zod";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { NoteIgor, SorteIgor } from "./igor-autoradio.js";
import { CAPACITES, DECLENCHEURS, HIDDEN, type Capacite, type Declencheur } from "./phone-actions.js";

export const NOTIFICATION_TTL = 24 * 3_600_000;
export const ORDER_TTL = 2 * 60_000;
/** Le tracé du retour à la maison (Igor Connect) : la tablette le montre 5 minutes, il n'attend pas plus. */
export const RETOUR_TTL = 5 * 60_000;
export const RETOUR_POINTS_MAX = 300;
/** Le rôle des tablettes (maj-site.sh le nomme ainsi), seul à recevoir le retour à la maison. */
export const ROLE_TABLETTE = "tablette";
export const POSITION_FRESH = 10 * 60_000;
export const POSITION_EVERY = 5_000;
export const STATE_EVERY = 2_000;
export const QUEUE_MAX = 200;
/**
 * Les ordres en file en même temps, par appareil, comptés à part des notifications : un ordre ne chasse jamais
 * une notification de la file (une rafale de « silence » ou de « sonner » viderait sinon ce qui attend le téléphone).
 */
export const ORDRES_MAX = 20;
/** Les ordres dont on attend l'accusé en même temps (au-delà, `ordreSuivi` ne fait rien). */
export const ACCUSES_MAX = 100;
export const TITLE_MAX = 80;
/** Un moment noté en voiture. */
const MOMENT_MAX = 160;
export const TEXT_MAX = 1000;
const DAY = 86_400_000;
const DEVICE_ID = /^[0-9a-f]{24}$/;
/**
 * Où mène une notification touchée (contrat figé avec l'application, server/CLAUDE.md) : `note/<uuid>`,
 * `agenda/<uuid>` ou `agenda/<uuid>_<début en ms>` (une occurrence de série), ou un panneau de l'application
 * (0.95.0) : `panneau/maj|appareils|meteo|reveil|bourse`. Rien d'autre ne part.
 */
export const PANNEAUX = ["maj", "appareils", "meteo", "reveil", "bourse"] as const;
export const OUVRE = /^(?:panneau\/(?:maj|appareils|meteo|reveil|bourse)|note\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|agenda\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:_[0-9]{1,15})?)$/;

/** La destination si elle est de la forme exacte (jamais de suffixe pour une note), sinon undefined. */
export function ouvreValide(value: unknown): string | undefined {
  if (typeof value !== "string" || !OUVRE.test(value)) return undefined;
  if (value.startsWith("note/") && value.includes("_")) return undefined;
  return value;
}
const SAVE_LATER_MS = 30_000;


/** Plain text, cleaned: no control character, lines kept only where asked, at most `max` characters (an ellipsis when cut). */
export function cleanText(value: string, max: number, keepLines: boolean): string {
  let s = value.replace(/\r\n?/g, "\n").replace(/\t/g, " ");
  s = keepLines ? s.replace(/\n{3,}/g, "\n\n") : s.replace(/\n+/g, " ");
  const chars = Array.from(s.replace(HIDDEN, "").trim());
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : chars.join("");
}

/** A web address a phone may open: https only, no credentials, no space nor control character. */
function isHttpsLink(value: string): boolean {
  if (/[\s\u0000-\u001F\u007F-\u009F]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Comment rentrer à la maison (l'ordre « rentrer ») : à pied ou à vélo. */
export const MODES_RENTRER = ["pied", "velo"] as const;
export type ModeRentrer = (typeof MODES_RENTRER)[number];

/** B2 (musique) : ce que l'autoradio fait de Deezer quand Igor le lui demande (l'ordre « deezer »). */
export const GESTES_DEEZER = ["lecture", "pause", "suivant", "precedent", "chercher"] as const;
export type GesteDeezer = (typeof GESTES_DEEZER)[number];
export const DEEZER_TEXTE_MAX = 120;

/** L3 (mur complet) : « Au téléphone » depuis l'Explorer du mur, le mode présélectionné du trajet. */
export const MODES_DESTINATION = ["car", "transit", "pedestrian", "bicycle"] as const;
export type ModeDestination = (typeof MODES_DESTINATION)[number];
export const DESTINATION_NOM_MAX = 120;

const PAGE = /^(conversation|tableau\/[a-z0-9-]{1,64}(\/[a-z0-9-]{1,64})?)$/;
const none = z.null().optional().transform(() => null);
const orderSchema = z.discriminatedUnion("kind", [
  // « veille » : éteint sans dire « la maison dort » (le bouton du mur) ; le toucher rallume pour de bon.
  z.object({ kind: z.literal("ecran"), value: z.enum(["on", "off", "veille"]) }).strict(),
  z.object({ kind: z.literal("luminosite"), value: z.number().int().min(0).max(100) }).strict(),
  z.object({ kind: z.literal("accueil"), value: none }).strict(),
  z.object({ kind: z.literal("sonner"), value: none }).strict(),
  // « Retrouver mon téléphone » (site/app-bureau.ts) : arrête la sonnerie. Un ordre à part : une ancienne
  // application l'ignore au lieu de sonner. Pas dans ORDER_KINDS : jamais par l'API externe.
  z.object({ kind: z.literal("silence"), value: none }).strict(),
  // « Déplacer » la musique vers le téléphone (musique/partout.ts) : qu'il se tienne prêt à jouer. Ne part que par
  // `enceinte()`, aux téléphones du propriétaire ; pas dans ORDER_KINDS.
  z.object({ kind: z.literal("enceinte"), value: none }).strict(),
  // Le PC (rôle `bureau`) : verrouiller la session, le début et la fin de la concentration. Ne partent qu'aux
  // appareils `bureau` (`order()` les retient pour tout autre) ; pas dans ORDER_KINDS.
  z.object({ kind: z.literal("verrouiller"), value: none }).strict(),
  z.object({ kind: z.literal("concentration"), value: z.object({ active: z.boolean(), jusqua: z.number().finite().min(0).nullable() }).strict() }).strict(),
  z.object({ kind: z.literal("ouvrir"), value: z.string().regex(PAGE) }).strict(),
  // Shown by the phone in a notification, with « Ouvrir » or « Copier ».
  z.object({ kind: z.literal("lien"), value: z.string().max(2000).refine(isHttpsLink) }).strict(),
  // Le mur : ferme la fenêtre web ouverte par « lien » (croquis 136). Ne part que par le site (la toile du mur,
  // la clé retirée) ; pas dans ORDER_KINDS, donc jamais par l'API externe.
  z.object({ kind: z.literal("fermer_page"), value: none }).strict(),
  // La voiture (l'autoradio) : effacer ou relire les défauts. Ne part qu'aux rôles `vehicle`.
  z.object({ kind: z.literal("obd"), value: z.enum(["effacer", "relire"]) }).strict(),
  // Un moment noté à la voix en voiture (croquis 245), montré par l'autoradio. Ne part que par `moment()`, aux
  // autoradios du propriétaire ; pas dans ORDER_KINDS.
  z.object({ kind: z.literal("moment"), value: z.string().refine((v) => Array.from(v).length <= MOMENT_MAX * 4).transform((v) => cleanText(v, MOMENT_MAX, false)).refine((v) => v.length > 0) }).strict(),
  z.object({ kind: z.literal("texte"), value: z.string().refine((v) => Array.from(v).length <= TEXT_MAX).transform((v) => cleanText(v, TEXT_MAX, true)).refine((v) => v.length > 0) }).strict(),
  // « Rentrer » (la montre) : le téléphone calcule le chemin de la maison et l'envoie à la montre.
  // Ne part que par `rentrer()`, aux téléphones `phone: "tout"` du propriétaire ; jamais par `order()`.
  z.object({ kind: z.literal("rentrer"), value: z.enum(MODES_RENTRER) }).strict(),
  // B2 : Deezer sur l'autoradio (`deezer()`, aux autoradios du propriétaire ; jamais par `order()`).
  // `texte` (ce qu'il faut chercher) seulement, et obligatoirement, avec « chercher ».
  z.object({
    kind: z.literal("deezer"), value: z.enum(GESTES_DEEZER),
    texte: z.string().refine((v) => Array.from(v).length <= DEEZER_TEXTE_MAX * 4).transform((v) => cleanText(v, DEEZER_TEXTE_MAX, false)).optional(),
  }).strict(),
  // L3 : un lieu et son mode, ouverts dans Explorer sur le téléphone (rien ne se lance sans l'utilisateur).
  // Ne part que par `destination()`, aux téléphones `phone: "tout"` du propriétaire ; jamais par `order()`.
  z.object({
    kind: z.literal("destination"), value: z.enum(MODES_DESTINATION),
    nom: z.string().refine((v) => Array.from(v).length <= DESTINATION_NOM_MAX * 4).transform((v) => cleanText(v, DESTINATION_NOM_MAX, false)).refine((v) => v.length > 0),
    lat: z.number().finite().min(-90).max(90),
    lon: z.number().finite().min(-180).max(180),
  }).strict(),
]).refine((o) => o.kind !== "deezer" || (o.value === "chercher") === !!o.texte);
export type Order = z.infer<typeof orderSchema>;
export const ORDER_KINDS = ["ecran", "luminosite", "accueil", "sonner", "ouvrir", "lien", "texte", "obd", "rentrer", "deezer", "destination"] as const;
/** Les ordres que seul le site envoie lui-même, à une personne précise : jamais par `order()` ni par l'API. */
export const ORDRES_PERSONNELS: ReadonlySet<string> = new Set(["rentrer", "deezer", "destination", "enceinte", "moment"]);
/** Les ordres du PC : seulement aux appareils dont le rôle a `bureau`. */
export const ORDRES_BUREAU: ReadonlySet<string> = new Set(["verrouiller", "concentration"]);
/** Le mode de sonnerie qu'un téléphone dit de lui (`POST /site/app/etat`, champ `ringer`). */
export const SONNERIES = ["normal", "vibreur", "silencieux"] as const;
export type Sonnerie = (typeof SONNERIES)[number];

/** An order of the closed list, or undefined. */
export function parseOrder(value: unknown): Order | undefined {
  const parsed = orderSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

const finite = (min: number, max: number) => z.number().finite().min(min).max(max);
const positionSchema = z.object({
  lat: finite(-90, 90),
  lon: finite(-180, 180),
  accuracy: finite(0, 100_000),
  speed: finite(0, 200).nullable().optional(),
  bearing: finite(0, 360).nullable().optional(),
  altitude: finite(-1000, 20_000).nullable().optional(),
  at: z.number().finite(),
}).strict();

export interface Position { lat: number; lon: number; accuracy: number; speed: number | null; bearing: number | null; altitude: number | null; at: number }

/** A position within its bounds; a time more than a day away from now becomes now. */
export function parsePosition(value: unknown, now: number): Position | undefined {
  const parsed = positionSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const p = parsed.data;
  return { lat: p.lat, lon: p.lon, accuracy: p.accuracy, speed: p.speed ?? null, bearing: p.bearing ?? null, altitude: p.altitude ?? null, at: Math.abs(p.at - now) > DAY ? now : p.at };
}

const stateSchema = z.object({
  battery: finite(0, 100).optional(),
  charging: z.boolean().optional(),
  screen: z.enum(["on", "off"]).optional(),
  ringer: z.enum(SONNERIES).optional(),
  /** What a phone of Igor announces it does / tells (site/phone-bridge.ts): unknown names are dropped. */
  capacites: z.array(z.string().max(40)).max(40).transform((l) => [...new Set(l)].filter((c): c is Capacite => (CAPACITES as readonly string[]).includes(c))).optional(),
  declencheurs: z.array(z.string().max(40)).max(40).transform((l) => [...new Set(l)].filter((c): c is Declencheur => (DECLENCHEURS as readonly string[]).includes(c))).optional(),
}).strict();

export interface ReportedState { battery?: number; charging?: boolean; screen?: "on" | "off"; ringer?: Sonnerie; capacites?: Capacite[]; declencheurs?: Declencheur[]; at: number }

/** One event for a device's stream. */
export interface Outgoing { event: "message" | "ordre" | "position" | "action" | "telephone" | "guidage" | "voiture" | "igor" | "autoradio" | "moment" | "cle_degradee" | "reconnues"; data: Record<string, unknown> }

/** What a notification may say of itself, beyond its title and text (site/igor-autoradio.ts: the head unit). */
export interface NotificationExtra { sorte?: SorteIgor; de?: string }

interface Entry { id: string; event: "message" | "ordre"; at: number; data: Record<string, unknown> }
interface Kept extends Position { receivedAt: number }

export interface DeviceMessagesOptions {
  roles: readonly Role[];
  /** The paired devices (site/devices.ts): only the active ones take part. */
  devices: { list(): Device[] };
  /** Where everything is kept (mode 600). Without it, in memory only. */
  file?: string;
  now?: () => number;
  log?: (line: string) => void;
}

/** Ce que la retenue sait d'une notification : sa sorte quand l'API l'a donnée. Rien d'autre (ni titre, ni texte). */
export interface NoteRetenable { sorte?: SorteIgor }

export type Posted = "ok" | "not allowed" | "too soon" | "bad request";

/**
 * Ce que DeviceMessages dit de CHAQUE notification partie (notify et notifyRoles) : titre et texte déjà nettoyés,
 * `ouvre` validé, et `deLApi` (vrai : `POST /api/devices/notify`, l'extérieur). Pour les notifications du mur.
 */
export interface NotePartie { title: string; text: string; ouvre?: string; deLApi: boolean }

export class DeviceMessages {
  private queues = new Map<string, Entry[]>();
  /** Les ordres dont on attend l'accusé (`ordreSuivi`), par identifiant d'ordre ; jamais gardés sur disque. */
  private accuses = new Map<string, { device: string; fait: () => void }>();
  private positionsOf = new Map<string, Kept>();
  private states = new Map<string, ReportedState>();
  private stateTimes = new Map<string, number>();
  private listeners = new Map<string, Set<(o: Outgoing) => void>>();
  private openings: Array<(device: Device) => Outgoing[]> = [];
  /** Ceux qui veulent savoir quand le premier flux d'un appareil s'ouvre et quand le dernier se ferme. */
  private streamWatchers: Array<(deviceId: string, open: boolean) => void> = [];
  private notified: Array<(devices: Device[], note: NoteIgor) => void> = [];
  private toutesNotes: Array<(devices: Device[], note: NotePartie) => void> = [];
  private forgotten: Array<(deviceId: string) => void> = [];
  /** La concentration (site/app-bureau.ts) : qui dit si une notification est gardée, et celles qui le sont (par identifiant). */
  private retenue: ((device: Device, note: NoteRetenable) => boolean) | undefined;
  private retenus = new Map<string, string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly now: () => number;
  private readonly log: (line: string) => void;

  constructor(private readonly options: DeviceMessagesOptions) {
    this.now = options.now ?? Date.now;
    this.log = options.log ?? ((line) => console.log(line));
    const file = options.file;
    if (file && existsSync(file)) {
      try {
        const stored = JSON.parse(readFileSync(file, "utf8")) as { queues?: Record<string, Entry[]>; positions?: Record<string, Kept>; states?: Record<string, ReportedState> };
        for (const [id, entries] of Object.entries(stored.queues ?? {})) {
          if (!DEVICE_ID.test(id) || !Array.isArray(entries)) continue;
          const good = entries.filter((e) => e && typeof e.id === "string" && (e.event === "message" || e.event === "ordre") && Number.isFinite(e.at) && e.data && typeof e.data === "object");
          if (good.length) this.queues.set(id, good.slice(-QUEUE_MAX));
        }
        for (const [id, p] of Object.entries(stored.positions ?? {})) {
          const back = DEVICE_ID.test(id) ? parsePosition({ lat: p?.lat, lon: p?.lon, accuracy: p?.accuracy, speed: p?.speed, bearing: p?.bearing, altitude: p?.altitude, at: p?.at }, this.now()) : undefined;
          if (back && Number.isFinite(p.receivedAt)) this.positionsOf.set(id, { ...back, receivedAt: p.receivedAt });
        }
        for (const [id, s] of Object.entries(stored.states ?? {})) {
          const { at, ...rest } = s ?? ({} as ReportedState);
          const back = stateSchema.safeParse(rest);
          if (DEVICE_ID.test(id) && back.success && Number.isFinite(at)) this.states.set(id, { ...back.data, at });
        }
      } catch {
        // Kept things only: losing them loses no right. The next write puts a sound file back.
        this.log("[devices] device-messages.json could not be read: starting empty");
      }
    }
  }

  private active(): Device[] {
    return this.options.devices.list().filter((d) => d.state === "active");
  }

  private activeDevice(deviceId: string): Device | undefined {
    return this.active().find((d) => d.id === deviceId);
  }

  private roleOf(device: Device): Role | undefined {
    return this.options.roles.find((r) => r.device && r.name === device.role);
  }

  /** What is kept for a device no longer active goes; what is too old goes. */
  private sweep(): void {
    const active = new Set(this.active().map((d) => d.id));
    const now = this.now();
    for (const id of [...this.queues.keys(), ...this.positionsOf.keys(), ...this.states.keys()]) if (!active.has(id)) this.drop(id);
    for (const [id, entries] of this.queues) {
      const left = entries.filter((e) => now - e.at < ttlOf(e));
      if (left.length) this.queues.set(id, left);
      else this.queues.delete(id);
    }
    for (const [id, deviceId] of this.retenus) if (!this.queues.get(deviceId)?.some((e) => e.id === id)) this.retenus.delete(id);
  }

  private drop(deviceId: string): void {
    this.queues.delete(deviceId);
    for (const [id, d] of this.retenus) if (d === deviceId) this.retenus.delete(id);
    this.positionsOf.delete(deviceId);
    this.states.delete(deviceId);
    this.stateTimes.delete(deviceId);
  }

  /**
   * States and positions come every few seconds: kept in memory at once,
   * written at most every SAVE_LATER_MS (or with the next message, or flush()).
   */
  private saveLater(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = undefined; this.save(); }, SAVE_LATER_MS);
    this.timer.unref?.();
  }

  /** Writes now what waits (at shutdown). */
  flush(): void {
    if (this.timer) this.save();
  }

  private save(): void {
    if (this.timer) { clearTimeout(this.timer); this.timer = undefined; }
    this.sweep();
    const file = this.options.file;
    if (!file) return;
    try {
      const tmp = `${file}.tmp`;
      rmSync(tmp, { force: true });
      // Le tracé du retour à la maison ne vit qu'en mémoire (5 minutes) : jamais écrit sur le disque.
      const queues = Object.fromEntries([...this.queues].map(([id, q]) => [id, q.filter((e) => e.data.kind !== "retour")]));
      writeFileSync(tmp, JSON.stringify({ queues, positions: Object.fromEntries(this.positionsOf), states: Object.fromEntries(this.states) }), { mode: 0o600 });
      renameSync(tmp, file);
      chmodSync(file, 0o600);
    } catch (error) {
      this.log(`[devices] device-messages.json not written: ${error instanceof Error ? error.message : "error"}`);
    }
  }

  /** Told when a device's first stream opens (true) and its last one closes (false) (site/autoradio-en-ligne.ts). */
  onStreams(watch: (deviceId: string, open: boolean) => void): void {
    this.streamWatchers.push(watch);
  }

  private streamsChanged(deviceId: string, open: boolean): void {
    for (const watch of this.streamWatchers) {
      try {
        watch(deviceId, open);
      } catch {
        // A watcher's failure is never in the way of the stream.
      }
    }
  }

  /**
   * Sends an event to a device's open streams, kept nowhere (site/phone-bridge.ts uses it
   * for what must not wait in a queue). False when no stream of the device is open.
   */
  push(deviceId: string, out: Outgoing): boolean {
    const listeners = this.listeners.get(deviceId);
    if (!listeners?.size) return false;
    for (const listener of listeners) {
      try {
        listener(out);
      } catch {
        // A stream that fails to write is closed by its own side.
      }
    }
    return true;
  }

  /** Something else to give an active device when its stream opens, after what waits here (the phone's state). */
  onOpening(give: (device: Device) => Outgoing[]): void {
    this.openings.push(give);
  }

  /**
   * The active devices `to` names: "all", a device's id, or a device role's
   * name. Undefined when it names nothing (an unknown id, a removed device).
   * Un appareil garde le rôle de son appairage (« tablette ») même quand la clé retirée lui donne celui de
   * son `key_locked` (« tablette-verrouillee ») : il est nommé par l'un comme par l'autre.
   */
  recipients(to: string): Device[] | undefined {
    const active = this.active();
    if (to === "all") return active;
    if (DEVICE_ID.test(to)) {
      const one = active.find((d) => d.id === to);
      return one ? [one] : undefined;
    }
    if (!this.options.roles.some((r) => r.device && r.name === to)) return undefined;
    return active.filter((d) => d.role === to || this.roleOf(d)?.key_locked === to);
  }

  private enqueue(devices: Device[], event: "message" | "ordre", data: Record<string, unknown>, gardes?: ReadonlySet<string>): string[] {
    const at = this.now();
    const ids: string[] = [];
    for (const d of devices) {
      const entry: Entry = { id: randomUUID(), event, at, data: { ...data, at } };
      const queue = this.queues.get(d.id) ?? [];
      queue.push(entry);
      // Chacun son plafond : le plus ancien de la même sorte part, jamais une notification pour un ordre.
      const plafond = event === "ordre" ? ORDRES_MAX : QUEUE_MAX;
      while (queue.filter((e) => e.event === event).length > plafond) {
        const [parti] = queue.splice(queue.findIndex((e) => e.event === event), 1);
        // Une note gardée (concentration) que d'autres chassent est rendue tout de suite plutôt que perdue.
        if (this.retenus.delete(parti.id)) this.push(d.id, { event: parti.event, data: { id: parti.id, ...parti.data } });
      }
      this.queues.set(d.id, queue);
      // Gardée (concentration) : en file comme les autres, mais ni poussée ni rendue à l'ouverture avant `rendre()`.
      if (gardes?.has(d.id)) this.retenus.set(entry.id, d.id);
      else this.push(d.id, { event, data: { id: entry.id, ...entry.data } });
      ids.push(entry.id);
    }
    this.save();
    return ids;
  }

  /**
   * Un ordre pour UN appareil actif, dont on attend l'accusé de réception (l'appareil acquitte par `POST /recu`,
   * `ack`). `resultat` vaut « accuse » dès l'acquittement, « sans_accuse » après `delaiMs` ; l'ordre reste alors en
   * file (rejoué à l'ouverture du flux s'il a moins de 2 minutes). undefined si l'appareil n'est pas actif ou si
   * l'ordre est invalide ou personnel : rien n'est parti.
   */
  ordreSuivi(deviceId: string, order: Order, delaiMs: number): { id: string; resultat: Promise<"accuse" | "sans_accuse"> } | undefined {
    const checked = parseOrder(order);
    const device = this.activeDevice(deviceId);
    if (!checked || !device || ORDRES_PERSONNELS.has(checked.kind) || this.accuses.size >= ACCUSES_MAX) return undefined;
    if (ORDRES_BUREAU.has(checked.kind) && !this.roleOf(device)?.bureau) return undefined;
    const [id] = this.enqueue([device], "ordre", { kind: checked.kind, value: checked.value });
    const resultat = new Promise<"accuse" | "sans_accuse">((resolve) => {
      const fin = setTimeout(() => { this.accuses.delete(id); resolve("sans_accuse"); }, delaiMs);
      fin.unref?.();
      this.accuses.set(id, { device: deviceId, fait: () => { clearTimeout(fin); this.accuses.delete(id); resolve("accuse"); } });
    });
    return { id, resultat };
  }

  /**
   * Retire de la file d'un appareil ses ordres de cette sorte encore en attente (un seul avec `id`) : un « sonner »
   * resté sans accusé ne doit pas sonner à la reconnexion. Rend le nombre d'ordres retirés.
   */
  retirerOrdres(deviceId: string, kind: Order["kind"], id?: string): number {
    const queue = this.queues.get(deviceId);
    if (!queue) return 0;
    const left = queue.filter((e) => !(e.event === "ordre" && e.data.kind === kind && (id === undefined || e.id === id)));
    const removed = queue.length - left.length;
    if (!removed) return 0;
    if (left.length) this.queues.set(deviceId, left);
    else this.queues.delete(deviceId);
    this.save();
    return removed;
  }

  /**
   * La concentration (site/app-bureau.ts) : `garde` dit, pour chaque appareil d'une notification venue de l'API
   * (`notify` avec `extra`), si elle attend. Elle reste en file (24 h, écrite comme les autres) sans être poussée
   * ni donnée à l'ouverture, jusqu'à `rendre()`. Seul `notify()` avec une sorte demande : ni `notifyRoles`, ni
   * `notifierMaison`, ni les notes du site sans sorte ne sont jamais gardées. Les marques ne vivent qu'en
   * mémoire : après un redémarrage, tout ce qui attendait est donné à l'ouverture du flux.
   */
  retenirSi(garde: ((device: Device, note: NoteRetenable) => boolean) | undefined): void {
    this.retenue = garde;
  }

  /** Rend ce qui était gardé pour ces appareils : poussé aux flux ouverts, donné à l'ouverture sinon. Le nombre rendu. */
  rendre(deviceIds: readonly string[]): number {
    const pour = new Set(deviceIds);
    let n = 0;
    for (const [id, deviceId] of [...this.retenus]) {
      if (!pour.has(deviceId)) continue;
      this.retenus.delete(id);
      const entry = this.queues.get(deviceId)?.find((e) => e.id === id);
      if (!entry || this.now() - entry.at >= ttlOf(entry)) continue;
      this.push(deviceId, { event: entry.event, data: { id: entry.id, ...entry.data } });
      n++;
    }
    return n;
  }

  /**
   * Rend ce qui est gardé depuis `ageMs` ou plus, quel que soit l'appareil : une concentration relancée sans fin ne
   * laisse jamais une note périmer dans la file (24 h) sans avoir été montrée. Le nombre rendu.
   */
  rendreAnciens(ageMs: number): number {
    const t = this.now();
    let n = 0;
    for (const [id, deviceId] of [...this.retenus]) {
      const entry = this.queues.get(deviceId)?.find((e) => e.id === id);
      if (entry && t - entry.at < ageMs && t >= entry.at) continue;
      this.retenus.delete(id);
      if (!entry || t - entry.at >= ttlOf(entry)) continue;
      this.push(deviceId, { event: entry.event, data: { id: entry.id, ...entry.data } });
      n++;
    }
    return n;
  }

  private gardesParmi(devices: Device[], note: NoteRetenable): Set<string> | undefined {
    const garde = this.retenue;
    if (!garde) return undefined;
    const out = new Set<string>();
    for (const d of devices) {
      try {
        if (garde(d, note)) out.add(d.id);
      } catch {
        // Une retenue qui échoue ne garde rien : la notification part.
      }
    }
    return out.size ? out : undefined;
  }

  /**
   * Told of every notification given to devices (notify, notifyRoles), after it was queued: the
   * head unit's `igor` event (site/igor-autoradio.ts). A listener that fails never fails the sending.
   */
  onNotification(listener: (devices: Device[], note: NoteIgor) => void): void {
    this.notified.push(listener);
  }

  /** Told of every notification queued for devices (notify and notifyRoles); a listener that fails never fails the sending. */
  onEveryNotification(listener: (devices: Device[], note: NotePartie) => void): void {
    this.toutesNotes.push(listener);
  }

  private tellEvery(devices: Device[], note: NotePartie): void {
    if (!devices.length) return;
    for (const listener of this.toutesNotes) {
      try {
        listener(devices, { ...note });
      } catch {
        this.log("[devices] a notification could not be journaled");
      }
    }
  }

  private tellNotified(devices: Device[], title: string, text: string, extra?: NotificationExtra): void {
    if (!devices.length) return;
    const note: NoteIgor = { title, text, ...(extra?.sorte !== undefined ? { sorte: extra.sorte } : {}), ...(extra?.de !== undefined ? { de: extra.de } : {}) };
    for (const listener of this.notified) {
      try {
        listener(devices, { ...note });
      } catch {
        this.log("[devices] a notification could not be given to a head unit");
      }
    }
  }

  /**
   * A notification to `to`; the number of devices it goes to, undefined when `to` names nothing.
   * With `extra` (the API, `POST /api/devices/notify`), the owners' head units are told too
   * (onNotification); without it (the site's own notes to one device: updates, the test), never.
   * `ouvre` (rappels, alertes de l'agenda) : la destination, gardée seulement si `ouvreValide`.
   */
  notify(to: string, title: string, text: string, extra?: NotificationExtra, ouvre?: string): number | undefined {
    const devices = this.recipients(to);
    if (!devices) return undefined;
    // `ouvre` : la note ou l'événement que toucher la notification ouvre ; une forme inexacte ne part pas.
    const dest = ouvreValide(ouvre);
    const message = { kind: "notification", title: cleanText(title, TITLE_MAX, false) || "Igor", text: cleanText(text, TEXT_MAX, true), ...(dest ? { ouvre: dest } : {}) };
    if (devices.length) this.enqueue(devices, "message", message, extra?.sorte ? this.gardesParmi(devices, { sorte: extra.sorte }) : undefined);
    this.tellEvery(devices, { title: message.title, text: message.text, ...(dest ? { ouvre: dest } : {}), deLApi: !!extra });
    if (extra) this.tellNotified(devices, title, text, extra);
    return devices.length;
  }

  /** Igor's own notifications, to the devices whose role has `notify`. */
  notifyRoles(title: string, text: string, extra?: NotificationExtra): number {
    const roles = new Set(this.options.roles.filter((r) => r.device && r.notify).map((r) => r.name));
    const devices = this.active().filter((d) => roles.has(d.role));
    const propre = { title: cleanText(title, TITLE_MAX, false) || "Igor", text: cleanText(text, TEXT_MAX, true) };
    if (devices.length) this.enqueue(devices, "message", { kind: "notification", ...propre });
    this.tellEvery(devices, { ...propre, deLApi: false });
    // Les notifications d'Igor lui-même : « maison », texte gardé (site/igor-autoradio.ts).
    this.tellNotified(devices, title, text, { ...extra, sorte: extra?.sorte ?? "maison" });
    return devices.length;
  }

  /** An order (already checked by parseOrder) to `to`; the number of devices, undefined when `to` names nothing. */
  order(to: string, order: Order): number | undefined {
    const checked = parseOrder(order);
    const named = this.recipients(to);
    if (!named || !checked) return undefined;
    // « rentrer » vise une personne, pas un rôle ni un appareil : seulement par `rentrer()`.
    if (ORDRES_PERSONNELS.has(checked.kind)) return 0;
    // « obd » n'a de sens que pour la voiture : jamais dans la file d'un téléphone ou d'une tablette.
    // « verrouiller » et « concentration » : seulement pour un PC (rôle `bureau`).
    const devices = checked.kind === "obd" ? named.filter((d) => this.options.roles.some((r) => r.device && r.vehicle && r.name === d.role))
      : ORDRES_BUREAU.has(checked.kind) ? named.filter((d) => !!this.roleOf(d)?.bureau) : named;
    if (devices.length) this.enqueue(devices, "ordre", { kind: checked.kind, value: checked.value });
    return devices.length;
  }

  /**
   * « Rentrer » (llm/montre-rentrer-outil.ts) : l'ordre `{kind: "rentrer", value: "pied" | "velo"}`, par la
   * file habituelle (rejoué à l'ouverture moins de 2 minutes), aux seuls appareils actifs dont le rôle a
   * `phone: "tout"` et dont `owner` est renseigné et égal à `owner`. Rend le nombre de téléphones ; un mode
   * hors de la liste ou une personne vide : 0, rien ne part.
   */
  rentrer(owner: string, mode: ModeRentrer): number {
    const checked = parseOrder({ kind: "rentrer", value: mode });
    if (!checked || typeof owner !== "string" || !owner) return 0;
    const devices = this.active().filter((d) => !!d.owner && d.owner === owner && this.roleOf(d)?.phone === "tout");
    if (devices.length) this.enqueue(devices, "ordre", { kind: checked.kind, value: checked.value });
    return devices.length;
  }

  /** La musique va venir : l'ordre `{kind: "enceinte"}` aux téléphones actifs de `owner` ; rend leur nombre. */
  enceinte(owner: string): number {
    if (!owner) return 0;
    const devices = this.active().filter((d) => !!d.owner && d.owner === owner && this.roleOf(d)?.phone === "tout");
    if (devices.length) this.enqueue(devices, "ordre", { kind: "enceinte", value: null });
    return devices.length;
  }

  /**
   * B2 (llm/autoradio-deezer-outil.ts) : l'ordre `{kind: "deezer", value, texte?}`, par la file habituelle
   * (rejoué moins de 2 minutes), aux seuls autoradios actifs (rôle d'appareil `vehicle`) dont `owner` est
   * renseigné et égal à `owner`. Rend le nombre d'autoradios ; un ordre invalide ou une personne vide : 0.
   */
  deezer(owner: string, value: GesteDeezer, texte?: string): number {
    const checked = parseOrder({ kind: "deezer", value, ...(texte !== undefined ? { texte } : {}) });
    if (!checked || checked.kind !== "deezer" || typeof owner !== "string" || !owner) return 0;
    const devices = this.active().filter((d) => !!d.owner && d.owner === owner && !!this.roleOf(d)?.vehicle && !!this.roleOf(d)?.device);
    if (devices.length) this.enqueue(devices, "ordre", { kind: "deezer", value: checked.value, ...(checked.texte ? { texte: checked.texte } : {}) });
    return devices.length;
  }

  /** Un moment noté (llm/voiture-moment.ts), aux autoradios de cette personne ; leur nombre. */
  moment(owner: string, texte: string): number {
    const checked = parseOrder({ kind: "moment", value: texte });
    if (!checked || checked.kind !== "moment" || !owner) return 0;
    const devices = this.active().filter((d) => d.owner === owner && !!this.roleOf(d)?.vehicle && !!this.roleOf(d)?.device);
    if (devices.length) this.enqueue(devices, "ordre", { kind: "moment", value: checked.value });
    return devices.length;
  }

  /**
   * L3 (« Au téléphone » de l'Explorer du mur) : l'ordre `{kind: "destination", value, nom, lat, lon}`, par la
   * file habituelle (rejoué moins de 2 minutes), aux seuls appareils actifs dont le rôle a `phone: "tout"` et dont
   * `owner` est renseigné et égal à `owner`. Coordonnées arrondies à 5 décimales, nom nettoyé (120 caractères).
   * Rend le nombre de téléphones ; un ordre invalide ou une personne vide : 0, rien ne part.
   */
  destination(owner: string, d: { value: ModeDestination; nom: string; lat: number; lon: number }): number {
    const r5 = (x: unknown): unknown => (typeof x === "number" && Number.isFinite(x) ? Math.round(x * 1e5) / 1e5 : x);
    const checked = parseOrder({ kind: "destination", value: d?.value, nom: d?.nom, lat: r5(d?.lat), lon: r5(d?.lon) });
    if (!checked || checked.kind !== "destination" || typeof owner !== "string" || !owner) return 0;
    const devices = this.active().filter((x) => !!x.owner && x.owner === owner && this.roleOf(x)?.phone === "tout");
    if (devices.length) this.enqueue(devices, "ordre", { kind: "destination", value: checked.value, nom: checked.nom, lat: checked.lat, lon: checked.lon });
    return devices.length;
  }

  /**
   * Le lot « la maison qui écoute » (site/maison/) : une notification typée aux seuls téléphones actifs
   * (`phone: "tout"`) du propriétaire, par la file habituelle (24 h). Données : `{kind: "notification", type,
   * title, text, …extra}` ; `type` : `alarme` (extra `{titre, heure, photos, alarme}` : priorité maximale, son
   * d'alarme ; une notification qui porte le même `alarme` remplace la précédente), `sourdine` (extra
   * `{active, jusqu_a, cause}`), `invite` (extra `{actif}`). Un ancien téléphone la montre comme une notification
   * ordinaire (titre et texte). Rend le nombre de téléphones.
   */
  notifierMaison(owner: string, type: "alarme" | "sourdine" | "invite", title: string, text: string, extra: Record<string, unknown> = {}): number {
    if (typeof owner !== "string" || !owner) return 0;
    const devices = this.active().filter((d) => !!d.owner && d.owner === owner && this.roleOf(d)?.phone === "tout");
    const propre = { title: cleanText(title, TITLE_MAX, false) || "Igor", text: cleanText(text, TEXT_MAX, true) };
    if (devices.length) this.enqueue(devices, "message", { kind: "notification", type, ...propre, ...extra, ...(type === "alarme" ? { priorite: "max" } : {}) });
    return devices.length;
  }

  /**
   * Les musiques reconnues (musique/reconnues.ts) : l'événement `reconnues` avec exactement `{a}` (l'heure
   * de la ligne rangée), poussé sans file aux flux ouverts des appareils actifs dont le rôle a
   * `phone: "tout"` et dont `owner` est renseigné et égal à `owner`, pour rafraîchir leur carte. Rien
   * d'autre ne part (ni titre, ni artiste) ; un téléphone hors ligne relit la liste à l'ouverture.
   * Rend le nombre de téléphones atteints.
   */
  reconnues(owner: string, a: number): number {
    if (typeof owner !== "string" || !owner || !Number.isFinite(a)) return 0;
    let n = 0;
    for (const d of this.active()) {
      if (d.owner !== owner || this.roleOf(d)?.phone !== "tout") continue;
      if (this.push(d.id, { event: "reconnues", data: { a } })) n++;
    }
    return n;
  }

  /**
   * Le retour à la maison (site/montre-retour.ts) : `{kind: "retour", points}` en message, aux seuls
   * appareils actifs du rôle `tablette` (rôle d'appareil, ni administrateur, ni voiture, ni téléphone) ;
   * jamais à un téléphone ni à l'autoradio. Aucun autre champ que ceux de la file (`id`, `at`) ; gardé
   * RETOUR_TTL. Un tracé hors de sa forme (1 à 300 points [lat, lon] finis et bornés) ne part nulle part.
   * Rend le nombre de tablettes.
   */
  retour(points: ReadonlyArray<readonly [number, number]>): number {
    const bons = Array.isArray(points) && points.length >= 1 && points.length <= RETOUR_POINTS_MAX && points.every((p) =>
      Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && typeof p[1] === "number"
      && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
    if (!bons) return 0;
    const role = this.options.roles.find((r) => r.device && r.name === ROLE_TABLETTE);
    if (!role || role.admin || role.vehicle || role.phone !== "none") return 0;
    const devices = this.active().filter((d) => d.role === ROLE_TABLETTE);
    if (devices.length) this.enqueue(devices, "message", { kind: "retour", points: points.map(([a, o]) => [a, o]) });
    return devices.length;
  }

  /** What a device's stream gives at its opening: unacknowledged messages and orders still fresh, then the positions it receives. */
  pending(deviceId: string): Outgoing[] {
    this.sweep();
    const device = this.activeDevice(deviceId);
    if (!device) return [];
    const out: Outgoing[] = (this.queues.get(deviceId) ?? []).filter((e) => !this.retenus.has(e.id)).map((e) => ({ event: e.event, data: { id: e.id, ...e.data } }));
    const now = this.now();
    for (const sender of this.sendersTo(device)) {
      const p = this.positionsOf.get(sender.id);
      if (p && now - p.receivedAt < POSITION_FRESH && now - p.at < POSITION_FRESH) out.push({ event: "position", data: positionData(sender, p) });
    }
    for (const give of this.openings) {
      try {
        out.push(...give(device));
      } catch {
        // What another part gives is never in the way of the stream.
      }
    }
    return out;
  }

  /** The active devices whose position this one receives (never itself). */
  private sendersTo(device: Device): Device[] {
    const from = new Set(this.roleOf(device)?.positions ?? []);
    return this.active().filter((d) => d.id !== device.id && from.has(d.role));
  }

  /** A device acknowledges ITS messages; the number forgotten. */
  ack(deviceId: string, ids: readonly string[]): number {
    const queue = this.queues.get(deviceId);
    if (!queue || !this.activeDevice(deviceId)) return 0;
    const gone = new Set(ids);
    for (const id of ids) {
      const attente = this.accuses.get(id);
      if (attente && attente.device === deviceId) attente.fait();
    }
    const left = queue.filter((e) => !gone.has(e.id));
    const removed = queue.length - left.length;
    if (!removed) return 0;
    if (left.length) this.queues.set(deviceId, left);
    else this.queues.delete(deviceId);
    this.save();
    return removed;
  }

  /** Listens to what is sent to a device from now on; returns how to stop. */
  subscribe(deviceId: string, listener: (o: Outgoing) => void): () => void {
    const set = this.listeners.get(deviceId) ?? new Set();
    const first = !set.size;
    set.add(listener);
    this.listeners.set(deviceId, set);
    if (first) this.streamsChanged(deviceId, true);
    let gone = false;
    return () => {
      if (gone) return;
      gone = true;
      set.delete(listener);
      if (!set.size && this.listeners.get(deviceId) === set) {
        this.listeners.delete(deviceId);
        this.streamsChanged(deviceId, false);
      }
    };
  }

  /** A device's own position. */
  postPosition(deviceId: string, body: unknown): Posted {
    const device = this.activeDevice(deviceId);
    if (!device || !this.roleOf(device)?.sendPosition) return "not allowed";
    const now = this.now();
    const position = parsePosition(body, now);
    if (!position) return "bad request";
    const last = this.positionsOf.get(deviceId);
    if (last && now - last.receivedAt < POSITION_EVERY && now >= last.receivedAt) return "too soon";
    const kept: Kept = { ...position, receivedAt: now };
    this.positionsOf.set(deviceId, kept);
    this.saveLater();
    for (const d of this.active()) {
      if (d.id === deviceId) continue;
      if (this.roleOf(d)?.positions.includes(device.role)) this.push(d.id, { event: "position", data: positionData(device, kept) });
    }
    return "ok";
  }

  /** A device's battery, charging and screen. */
  postState(deviceId: string, body: unknown): Posted {
    if (!this.activeDevice(deviceId)) return "not allowed";
    const now = this.now();
    const parsed = stateSchema.safeParse(body);
    if (!parsed.success) return "bad request";
    const last = this.stateTimes.get(deviceId);
    if (last !== undefined && now - last < STATE_EVERY && now >= last) return "too soon";
    this.stateTimes.set(deviceId, now);
    this.states.set(deviceId, { ...this.states.get(deviceId), ...parsed.data, at: now });
    this.saveLater();
    return "ok";
  }

  /** What the owner's page shows of a device: its state, and when its position came (never the position). */
  reported(deviceId: string): { battery?: number; charging?: boolean; screen?: "on" | "off"; ringer?: Sonnerie; capacites?: Capacite[]; declencheurs?: Declencheur[]; stateAt?: number; positionAt?: number } {
    if (!this.activeDevice(deviceId)) return {};
    const s = this.states.get(deviceId);
    const p = this.positionsOf.get(deviceId);
    const out: ReturnType<DeviceMessages["reported"]> = {};
    if (s) {
      if (s.battery !== undefined) out.battery = s.battery;
      if (s.charging !== undefined) out.charging = s.charging;
      if (s.screen !== undefined) out.screen = s.screen;
      if (s.ringer !== undefined) out.ringer = s.ringer;
      if (s.capacites !== undefined) out.capacites = [...s.capacites];
      if (s.declencheurs !== undefined) out.declencheurs = [...s.declencheurs];
      out.stateAt = s.at;
    }
    if (p) out.positionAt = p.receivedAt;
    return out;
  }

  /** The last position of every active device that sends one (Igor's API). */
  positions(): Array<{ device: string; name: string; role: string; receivedAt: number } & Position> {
    return this.active().flatMap((d) => {
      const p = this.positionsOf.get(d.id);
      return p ? [{ device: d.id, name: d.name, role: d.role, lat: p.lat, lon: p.lon, accuracy: p.accuracy, speed: p.speed, bearing: p.bearing, altitude: p.altitude, at: p.at, receivedAt: p.receivedAt }] : [];
    });
  }

  /** A device removed: everything kept for it goes. */
  forget(deviceId: string): void {
    this.drop(deviceId);
    this.save();
    for (const listener of this.forgotten) {
      try {
        listener(deviceId);
      } catch {
        this.log("[devices] a revoked device could not be forgotten everywhere");
      }
    }
  }

  /** Told when a revoked device is forgotten (site/phone-bridge.ts drops what it kept of it). */
  onForget(listener: (deviceId: string) => void): void {
    this.forgotten.push(listener);
  }
}

function ttlOf(e: Entry): number {
  if (e.event === "ordre") return ORDER_TTL;
  return e.data.kind === "retour" ? RETOUR_TTL : NOTIFICATION_TTL;
}

function positionData(from: Device, p: Position): Record<string, unknown> {
  return { from: from.name, lat: p.lat, lon: p.lon, accuracy: p.accuracy, speed: p.speed, bearing: p.bearing, altitude: p.altitude, at: p.at };
}
