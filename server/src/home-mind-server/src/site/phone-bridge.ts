/**
 * Igor and his phone: a question sent, an answer waited for.
 *
 *  - ask(): an action of the closed list (site/phone-actions.ts) goes to a
 *    phone of Igor (role `phone: "tout"`) as an `action` event on its open
 *    stream. Nothing is queued nor written: without an open stream the
 *    question fails at once (`hors_ligne`). The event lives 20 s; the site
 *    waits 15 s, then answers `delai`. The arguments are checked before
 *    anything is sent, and an action whose capability the phone does not
 *    announce is refused (`refuse`) before it is sent.
 *  - answer(): the phone's answer (POST /site/app/reponse, 64 KB at most) is
 *    taken once, from the device asked only, for a question still waiting;
 *    its result is checked against the action's shape (else `echec`).
 *  - Triggers (car, charger, home Wi-Fi, home): the last state is kept and
 *    told on (`onTrigger`: Home Assistant's binary sensors, site/phone-presence.ts).
 *    `voiture` goes stale: after 10 minutes without news of the phone (a trigger,
 *    its state, its position, its call or media state) it reads as off.
 *  - The phone's call and media state goes, as a `telephone` event, to the
 *    devices with `phone: "telecommande"` (the head unit) when the phone lets
 *    itself be driven (capability `telecommande`); the last one is given at
 *    the opening of their stream when it is less than 10 minutes old.
 *  - Its messages (`messages`, site/phone-messages.ts) go only to a head unit whose `owner` is set and
 *    equal to the phone's, while the phone is in the car (trigger `voiture`, fresh); any other head
 *    unit gets the same state without them. In memory only, never logged.
 *
 * The journal names actions and devices, never arguments, results nor coordinates.
 */

import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import { cleanText, parseOrder, type DeviceMessages, type Outgoing, type Position, type Posted } from "./device-messages.js";
import { MESSAGES_AUTORADIO_MAX, messagesSchema } from "./phone-messages.js";
import { ACTIONS, DECLENCHEURS, ERREURS, isAction, type ActionName, type Capacite, type Declencheur, type PhoneError } from "./phone-actions.js";

export const ANSWER_WAIT = 15_000;
export const ACTION_LIFE = 20_000;
export const TRIGGER_EVERY = 2_000;
export const PHONE_STATE_EVERY = 1_000;
export const PHONE_STATE_FRESH = 10 * 60_000;
/**
 * « Téléphone à bord » : le déclencheur `voiture` actif ne vaut que tant que le téléphone donne de
 * ses nouvelles (un déclencheur, son état, sa position, son appel ou sa musique). Au-delà de 10 min
 * de silence, il vaut « hors de la voiture » : il ne déplace plus « la voiture » dans igor-geo, ne
 * reçoit plus le relais du guidage ni les gestes du trajet en priorité.
 */
export const PHONE_ABORD_MS = 10 * 60_000;
/** The largest answer a phone may give (POST /site/app/reponse has the same limit). */
export const ANSWER_MAX_BYTES = 64 * 1024;
const DAY = 86_400_000;
const DEVICE_ID = /^[0-9a-f]{24}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * L'appel du téléphone tel que le site le suit (bloc `appel` de `POST /site/app/telephone`) : `depuis`, l'heure du
 * site où cet état a commencé. Sans nouvelles, une sonnerie vaut « aucun » après 2 min, un appel en cours après 4 h.
 */
export interface AppelTelephone { etat: "aucun" | "sonne" | "en_cours"; numero?: string; nom?: string; depuis: number }
export const SONNE_SANS_NOUVELLES_MS = 2 * 60_000;
export const EN_COURS_SANS_NOUVELLES_MS = 4 * 3_600_000;

export type PhoneAnswer = { ok: true; resultat: Record<string, unknown> } | { ok: false; erreur: PhoneError; message?: string };

/** Where a phone is and what it said of itself: the last position kept and the state reported. */
export interface PhonePlace {
  position?: Position & { receivedAt: number };
  state?: ReturnType<DeviceMessages["reported"]>;
}

/** What the AI's tools (llm/phone-tools.ts) use of the phone. */
export interface PhoneAccess {
  /** The asking device when it is a phone of Igor, else the active phone of Igor seen last. */
  target(askingDeviceId?: string): { id: string; name: string; owner?: string } | undefined;
  /** The capabilities this phone announces (closed list). */
  capacites(deviceId: string): string[];
  ask(deviceId: string, nom: string, args: Record<string, unknown>): Promise<PhoneAnswer>;
  /** A link (https) or a text, by the orders' queue (2 minutes). */
  order(deviceId: string, o: { kind: "lien" | "texte"; value: string }): boolean;
  where(deviceId: string): PhonePlace;
}

export interface PhoneBridgeOptions {
  roles: readonly Role[];
  devices: { list(): Device[] };
  messages: DeviceMessages;
  now?: () => number;
  log?: (line: string) => void;
  /** How long an answer is waited for (15 s). */
  waitMs?: number;
  /** A trigger changed: told on (Home Assistant); must neither wait nor throw. */
  onTrigger?: (device: Device, nom: Declencheur, actif: boolean) => void;
}

const answerSchema = z.discriminatedUnion("ok", [
  z.object({ id: z.string().regex(UUID), ok: z.literal(true), resultat: z.record(z.string(), z.unknown()) }).strict(),
  z.object({ id: z.string().regex(UUID), ok: z.literal(false), erreur: z.string().max(60), message: z.string().max(1000).nullish() }).strict(),
]);
const triggerSchema = z.object({ nom: z.enum(DECLENCHEURS), actif: z.boolean(), at: z.number().finite() }).strict();
const short = (max: number) => z.string().max(max).optional();
const phoneStateSchema = z.object({
  appel: z.object({ etat: z.enum(["aucun", "sonne", "en_cours"]), numero: short(40), nom: short(100) }).strict().optional(),
  media: z.object({ application: short(100), titre: short(200), artiste: short(200), lecture: z.boolean() }).strict().optional(),
  messages: messagesSchema.optional(),
  /** Croquis 144 : posé sur le socle (charge sans fil) ; faux : relié en Bluetooth seulement. */
  socle: z.boolean().optional(),
}).strict();

/** The phone writes null for what it does not know: dropped, so that « absent » has one form. */
function dropNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(dropNulls);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null).map(([k, v]) => [k, dropNulls(v)]));
  return value;
}

interface Waiting { deviceId: string; nom: ActionName; done: (a: PhoneAnswer) => void; timer: ReturnType<typeof setTimeout> }

export class PhoneBridge implements PhoneAccess {
  private waiting = new Map<string, Waiting>();
  private triggerStates = new Map<string, Map<Declencheur, { actif: boolean; at: number }>>();
  private triggerTimes = new Map<string, number>();
  /** When each phone last posted a trigger (the site's clock). */
  private triggerNews = new Map<string, number>();
  private phoneStates = new Map<string, { data: Record<string, unknown>; receivedAt: number }>();
  /**
   * Quand chaque téléphone a donné un état qui le dit dans la voiture (des messages, ou une musique) : un état
   * d'appel seul (hors de la voiture, l'application n'envoie que lui, avec une musique vide) n'est pas une nouvelle
   * de la voiture et ne rafraîchit jamais le déclencheur `voiture`.
   */
  private carNews = new Map<string, number>();
  /** L'appel de chaque téléphone (en mémoire ; jamais journalisé) et qui l'écoute (site/appel/). */
  private appels = new Map<string, AppelTelephone & { recuA: number }>();
  private ecouteursAppel: ((device: Device, appel: AppelTelephone) => void)[] = [];
  /** Les téléphones dont un flux est ouvert : ceux qui peuvent recevoir une action tout de suite. */
  private ouverts = new Set<string>();
  private readonly now: () => number;
  private readonly log: (line: string) => void;

  constructor(private readonly options: PhoneBridgeOptions) {
    this.now = options.now ?? Date.now;
    this.log = options.log ?? ((line) => console.log(line));
    options.messages.onOpening((device) => this.atOpening(device));
    // A revoked device: what was kept of it goes with its messages.
    options.messages.onForget?.((deviceId) => this.forget(deviceId));
    options.messages.onStreams?.((deviceId, open) => { if (open) this.ouverts.add(deviceId); else this.ouverts.delete(deviceId); });
  }

  /** Drops what is kept of a device (its triggers, their news, its last state). */
  forget(deviceId: string): void {
    this.triggerStates.delete(deviceId);
    this.triggerNews.delete(deviceId);
    this.phoneStates.delete(deviceId);
    this.carNews.delete(deviceId);
    this.appels.delete(deviceId);
    for (const key of [...this.triggerTimes.keys()]) if (key.startsWith(`${deviceId}:`)) this.triggerTimes.delete(key);
  }

  private roleOf(device: Device): Role | undefined {
    return this.options.roles.find((r) => r.device && r.name === device.role);
  }

  private active(): Device[] {
    return this.options.devices.list().filter((d) => d.state === "active");
  }

  /** An active device whose role has this `phone` level. */
  private deviceWith(deviceId: string, level: "tout" | "telecommande"): Device | undefined {
    const d = DEVICE_ID.test(deviceId) ? this.active().find((x) => x.id === deviceId) : undefined;
    return d && this.roleOf(d)?.phone === level ? d : undefined;
  }

  target(askingDeviceId?: string): { id: string; name: string; owner?: string } | undefined {
    const phones = this.active().filter((d) => this.roleOf(d)?.phone === "tout");
    const chosen = phones.find((d) => d.id === askingDeviceId)
      ?? phones.sort((a, b) => (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0) || b.createdAt - a.createdAt)[0];
    return chosen ? { id: chosen.id, name: chosen.name, ...(chosen.owner ? { owner: chosen.owner } : {}) } : undefined;
  }

  /**
   * The phone of this owner, for what must stay between a person's own devices (the trip, driven
   * from the head unit): the one that says it is in the car first, then the one seen last.
   * Undefined without an owner: a device nobody answers for has no phone of its own.
   */
  phoneOf(owner: string | undefined): { id: string; name: string } | undefined {
    if (!owner) return undefined;
    const inCar = (d: Device) => (this.triggers(d.id).voiture?.actif === true ? 1 : 0);
    const chosen = this.active().filter((d) => d.owner === owner && this.roleOf(d)?.phone === "tout")
      .sort((a, b) => inCar(b) - inCar(a) || (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0) || b.createdAt - a.createdAt)[0];
    return chosen ? { id: chosen.id, name: chosen.name } : undefined;
  }

  capacites(deviceId: string): Capacite[] {
    if (!this.deviceWith(deviceId, "tout")) return [];
    return this.options.messages.reported(deviceId).capacites ?? [];
  }

  /** `attenteMs` : une attente propre à cette question (la position fraîche : 25 s) ; sinon celle du pont (15 s). */
  ask(deviceId: string, nom: string, args: Record<string, unknown>, attenteMs?: number): Promise<PhoneAnswer> {
    if (!isAction(nom)) return Promise.resolve({ ok: false, erreur: "invalide", message: "action inconnue" });
    const device = this.deviceWith(deviceId, "tout");
    if (!device) return Promise.resolve({ ok: false, erreur: "refuse", message: "cet appareil n'est pas un téléphone d'Igor" });
    const action = ACTIONS[nom];
    const parsed = action.arguments.safeParse(args ?? {});
    if (!parsed.success) return Promise.resolve({ ok: false, erreur: "invalide", message: "arguments mal formés" });
    if (action.capacite && !this.capacites(deviceId).includes(action.capacite)) {
      this.log(`[phone] ${deviceId}: ${nom} refused (capability « ${action.capacite} » not announced)`);
      return Promise.resolve({ ok: false, erreur: "refuse", message: `capacité « ${action.capacite} » éteinte sur le téléphone` });
    }
    const id = randomUUID();
    const at = this.now();
    return new Promise<PhoneAnswer>((resolve) => {
      const done = (a: PhoneAnswer) => {
        this.log(`[phone] ${deviceId}: ${nom} → ${a.ok ? "ok" : a.erreur}`);
        resolve(a);
      };
      const timer = setTimeout(() => {
        if (this.waiting.get(id)?.timer !== timer) return;
        this.waiting.delete(id);
        done({ ok: false, erreur: "delai" });
      }, attenteMs ?? this.options.waitMs ?? ANSWER_WAIT);
      timer.unref?.();
      this.waiting.set(id, { deviceId, nom, done, timer });
      const sent = this.options.messages.push(deviceId, { event: "action", data: { id, nom, arguments: parsed.data as Record<string, unknown>, at, expire: at + Math.max(ACTION_LIFE, attenteMs ?? 0) } });
      if (!sent) {
        clearTimeout(timer);
        this.waiting.delete(id);
        done({ ok: false, erreur: "hors_ligne" });
      }
    });
  }

  /** The phone's answer: "inconnu" when no question of this device waits under this id. */
  answer(deviceId: string, body: unknown): "ok" | "inconnu" | "bad request" {
    let size: number;
    try {
      size = Buffer.byteLength(JSON.stringify(body) ?? "");
    } catch {
      return "bad request";
    }
    if (size > ANSWER_MAX_BYTES) return "bad request";
    const parsed = answerSchema.safeParse(body);
    if (!parsed.success) return "bad request";
    const a = parsed.data;
    const w = this.waiting.get(a.id);
    if (!w || w.deviceId !== deviceId) return "inconnu";
    this.waiting.delete(a.id);
    clearTimeout(w.timer);
    if (a.ok) {
      const result = ACTIONS[w.nom].resultat.safeParse(dropNulls(a.resultat));
      if (!result.success) {
        w.done({ ok: false, erreur: "echec", message: "réponse du téléphone mal formée" });
        return "bad request";
      }
      w.done({ ok: true, resultat: result.data as Record<string, unknown> });
      return "ok";
    }
    const erreur: PhoneError = (ERREURS as readonly string[]).includes(a.erreur) ? (a.erreur as PhoneError) : "echec";
    const message = a.message ? cleanText(a.message, 200, false) : "";
    w.done({ ok: false, erreur, ...(message ? { message } : {}) });
    return "ok";
  }

  order(deviceId: string, o: { kind: "lien" | "texte"; value: string }): boolean {
    if (!this.deviceWith(deviceId, "tout") || (o?.kind !== "lien" && o?.kind !== "texte")) return false;
    const checked = parseOrder({ kind: o.kind, value: o.value });
    return !!checked && this.options.messages.order(deviceId, checked) === 1;
  }

  where(deviceId: string): PhonePlace {
    const out: PhonePlace = {};
    const p = this.options.messages.positions().find((x) => x.device === deviceId);
    if (p) out.position = { lat: p.lat, lon: p.lon, accuracy: p.accuracy, speed: p.speed, bearing: p.bearing, altitude: p.altitude, at: p.at, receivedAt: p.receivedAt };
    const state = this.options.messages.reported(deviceId);
    if (Object.keys(state).length) out.state = state;
    return out;
  }

  /** A trigger posted by a phone of Igor (once every 2 s per name). */
  trigger(deviceId: string, body: unknown): Posted {
    const device = this.deviceWith(deviceId, "tout");
    if (!device) return "not allowed";
    const parsed = triggerSchema.safeParse(body);
    if (!parsed.success) return "bad request";
    const { nom, actif, at } = parsed.data;
    const now = this.now();
    const key = `${deviceId}:${nom}`;
    const last = this.triggerTimes.get(key);
    if (last !== undefined && now - last < TRIGGER_EVERY && now >= last) return "too soon";
    this.triggerTimes.set(key, now);
    this.triggerNews.set(deviceId, now);
    const states = this.triggerStates.get(deviceId) ?? new Map();
    states.set(nom, { actif, at: Math.abs(at - now) > DAY ? now : at });
    this.triggerStates.set(deviceId, states);
    this.log(`[phone] ${deviceId}: trigger ${nom} ${actif ? "on" : "off"}`);
    try {
      this.options.onTrigger?.(device, nom, actif);
    } catch {
      this.log(`[phone] ${deviceId}: trigger ${nom} not told on`);
    }
    return "ok";
  }

  /** The last news of a phone (site's clock): a trigger, its state, its position, its call or media state. */
  private lastNews(deviceId: string): number {
    const reported = this.options.messages.reported(deviceId);
    return Math.max(this.triggerNews.get(deviceId) ?? -Infinity, this.carNews.get(deviceId) ?? -Infinity, reported.stateAt ?? -Infinity, reported.positionAt ?? -Infinity);
  }

  /** The last state of each trigger of a phone; `voiture` reads as off after 10 minutes without news of it. */
  triggers(deviceId: string): Partial<Record<Declencheur, { actif: boolean; at: number }>> {
    const out: Partial<Record<Declencheur, { actif: boolean; at: number }>> = Object.fromEntries(this.triggerStates.get(deviceId) ?? []);
    const car = out.voiture;
    if (car?.actif) {
      const age = this.now() - this.lastNews(deviceId);
      if (!(age < PHONE_ABORD_MS)) out.voiture = { actif: false, at: car.at };
    }
    return out;
  }

  /** The phone's call and media (once a second): to the head units when the phone lets itself be driven. */
  postPhoneState(deviceId: string, body: unknown): Posted {
    if (!this.deviceWith(deviceId, "tout")) return "not allowed";
    const parsed = phoneStateSchema.safeParse(body);
    if (!parsed.success) return "bad request";
    const now = this.now();
    const last = this.phoneStates.get(deviceId);
    if (last && now - last.receivedAt < PHONE_STATE_EVERY && now >= last.receivedAt) return "too soon";
    const data = parsed.data as Record<string, unknown>;
    this.phoneStates.set(deviceId, { data, receivedAt: now });
    const m = parsed.data.media;
    if (parsed.data.messages || (m && (m.lecture || m.application || m.titre || m.artiste))) this.carNews.set(deviceId, now);
    if (parsed.data.appel) this.suivreAppel(deviceId, parsed.data.appel, now);
    // `{}` : l'application dit qu'elle n'a plus rien à montrer (sortie de la voiture, ou la fin d'un appel hors de
    // la voiture déjà dite) ; un appel encore suivi finit.
    else if (!parsed.data.media && !parsed.data.messages && this.appelDe(deviceId)?.etat !== undefined && this.appelDe(deviceId)?.etat !== "aucun") this.suivreAppel(deviceId, { etat: "aucun" }, now);
    for (const d of this.active()) if (d.id !== deviceId && this.roleOf(d)?.phone === "telecommande") {
      const vu = this.stateFor(deviceId, data, d);
      if (vu) this.options.messages.push(d.id, { event: "telephone", data: vu });
    }
    return "ok";
  }

  /**
   * L'état du téléphone tel qu'un autoradio le reçoit : ses messages seulement si l'autoradio a le
   * même propriétaire (renseigné) que le téléphone, et que le téléphone est dans la voiture.
   *
   * Sans la capacité « télécommande », l'autoradio du même propriétaire apprend seulement que le téléphone est là (ou parti) :
   * ni appel, ni musique, ni messages. Un autre autoradio, rien (undefined).
   */
  private stateFor(phoneId: string, data: Record<string, unknown>, car: Device): Record<string, unknown> | undefined {
    const phone = this.active().find((x) => x.id === phoneId);
    const sameOwner = !!phone?.owner && !!car.owner && phone.owner === car.owner;
    if (!this.capacites(phoneId).includes("telecommande")) {
      if (!sameOwner) return undefined;
      return data.media ? { appel: { etat: "aucun" }, media: { lecture: false }, ...("socle" in data ? { socle: data.socle } : {}) } : {};
    }
    if (!("messages" in data)) return data;
    if (sameOwner && this.triggers(phoneId).voiture?.actif === true) {
      // Le téléphone peut en envoyer 30 (pour le mur) : l'autoradio n'en reçoit que les premiers.
      const m = data.messages as { nonLus: number; liste: unknown[] };
      return m.liste.length > MESSAGES_AUTORADIO_MAX ? { ...data, messages: { ...m, liste: m.liste.slice(0, MESSAGES_AUTORADIO_MAX) } } : data;
    }
    const { messages: _retires, ...rest } = data;
    return rest;
  }

  /**
   * Les messages du téléphone de `owner` (le plus récent état frais d'un téléphone actif `phone: "tout"`
   * dont `owner` est le même), pour le mur de ce propriétaire (site/mur/notifications.ts). En mémoire seulement.
   */
  messagesDe(owner: string): { nonLus: number; liste: { id: string; app: string; de: string; texte: string; a: number; repondre: boolean }[] } | undefined {
    if (!owner) return undefined;
    const now = this.now();
    let best: { data: Record<string, unknown>; receivedAt: number } | undefined;
    for (const d of this.active()) {
      if (d.owner !== owner || this.roleOf(d)?.phone !== "tout") continue;
      const s = this.phoneStates.get(d.id);
      if (!s || now - s.receivedAt >= PHONE_STATE_FRESH || !s.data.messages) continue;
      if (!best || s.receivedAt > best.receivedAt) best = s;
    }
    return best?.data.messages as { nonLus: number; liste: { id: string; app: string; de: string; texte: string; a: number; repondre: boolean }[] } | undefined;
  }

  /** L'état d'appel reçu : gardé, puis dit à qui l'écoute (sans attendre, sans lever). */
  private suivreAppel(deviceId: string, appel: { etat: AppelTelephone["etat"]; numero?: string | undefined; nom?: string | undefined }, now: number): void {
    const avant = this.appelDe(deviceId);
    const nom = appel.nom ? cleanText(appel.nom, 100, false) : "";
    const numero = appel.numero ? cleanText(appel.numero, 40, false) : "";
    const a: AppelTelephone = {
      etat: appel.etat, ...(numero ? { numero } : {}), ...(nom ? { nom } : {}),
      depuis: avant && avant.etat === appel.etat ? avant.depuis : now,
    };
    this.appels.set(deviceId, { ...a, recuA: now });
    const device = this.active().find((x) => x.id === deviceId);
    if (!device) return;
    for (const f of this.ecouteursAppel) {
      try { f(device, a); } catch { /* un écouteur ne gêne jamais le téléphone */ }
    }
  }

  /** Écoute chaque état d'appel reçu d'un téléphone d'Igor (site/appel/). */
  surAppel(f: (device: Device, appel: AppelTelephone) => void): void {
    this.ecouteursAppel.push(f);
  }

  /** L'appel de ce téléphone ; « aucun » sans nouvelles depuis trop longtemps (2 min en sonnerie, 4 h en cours). */
  appelDe(deviceId: string): AppelTelephone | undefined {
    const a = this.appels.get(deviceId);
    if (!a) return undefined;
    const age = this.now() - a.recuA;
    const { recuA, ...appel } = a;
    if ((a.etat === "sonne" && age >= SONNE_SANS_NOUVELLES_MS) || (a.etat === "en_cours" && age >= EN_COURS_SANS_NOUVELLES_MS)) return { etat: "aucun", depuis: recuA };
    return appel;
  }

  /** Vrai quand un flux de ce téléphone est ouvert : une action lui parvient tout de suite. */
  joignable(deviceId: string): boolean {
    return this.ouverts.has(deviceId) && !!this.deviceWith(deviceId, "tout");
  }

  /** A head unit's stream opens: the freshest state of a phone that lets itself be driven. */
  private atOpening(device: Device): Outgoing[] {
    if (this.roleOf(device)?.phone !== "telecommande") return [];
    const now = this.now();
    let best: { vu: Record<string, unknown>; receivedAt: number } | undefined;
    for (const [id, s] of this.phoneStates) {
      if (now - s.receivedAt >= PHONE_STATE_FRESH || !this.deviceWith(id, "tout")) continue;
      const vu = this.stateFor(id, s.data, device);
      if (vu && (!best || s.receivedAt > best.receivedAt)) best = { vu, receivedAt: s.receivedAt };
    }
    return best ? [{ event: "telephone", data: best.vu }] : [];
  }
}
