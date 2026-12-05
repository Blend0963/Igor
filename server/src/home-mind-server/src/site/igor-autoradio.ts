/**
 * Igor sur la route : les messages de la maison et les notifications utiles, vers l'autoradio.
 *
 * Le site pousse, dans le flux déjà ouvert `GET /site/app/evenements`, un événement `igor` de données
 * exactement `{ id, a, sorte, titre, texte, urgence, expire }` :
 *   - id      : un uuid (l'autoradio s'en sert pour ne pas dire deux fois la même chose) ;
 *   - a       : l'heure du site (ms) ; expire : l'heure (ms) après laquelle le message ne vaut plus rien ;
 *   - sorte   : liste fermée SORTES_IGOR ; urgence : liste fermée URGENCES_IGOR ;
 *   - titre   : 80 caractères au plus ; texte : 240 au plus (peut être vide).
 * C'est l'autoradio qui décide du moment et de la forme (voix ou écrit, discrétion, nuit) : le site
 * ne fait que choisir à qui, borner et relayer.
 *
 *  - Qui reçoit : les appareils actifs dont le rôle a `phone: "telecommande"` (l'autoradio), dont
 *    `owner` est renseigné et égal au propriétaire visé. Jamais sans propriétaire.
 *  - D'où : ce qui part vers le téléphone d'un propriétaire (`DeviceMessages.notify` /
 *    `notifyRoles` : rappels, tâches, veille de la maison, `POST /api/devices/notify`) part aussi,
 *    une fois par propriétaire, vers son autoradio (`depuisNotification`) ; ou directement
 *    `pousser(owner, demande)`.
 *  - Un message d'un tiers (sorte `message`) ne porte que « Message de <prénom> » : jamais son titre
 *    ni son texte.
 *  - En mémoire seulement : les derniers messages non périmés de chaque propriétaire (IGOR_GARDES)
 *    sont donnés à l'ouverture du flux de son autoradio, jamais écrits sur disque.
 *  - Débit borné : IGOR_PAR_MINUTE messages par minute et par propriétaire ; au-delà, retenus. Les
 *    alertes (urgence « alerte ») ont leur propre réserve, IGOR_ALERTES_PAR_MINUTE.
 *  - Une notification sans sorte dite (l'API sans `sorte`) ne porte que son titre : texte vide.
 *    `notifyRoles` (les notifications d'Igor) dit « maison » et garde son texte.
 *  - Le journal ne dit jamais ni titre, ni texte, ni propriétaire.
 */
import { randomUUID } from "node:crypto";
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import { cleanText, type DeviceMessages, type Outgoing } from "./device-messages.js";

export const SORTES_IGOR = ["alarme", "ouverture", "colis", "sonnette", "message", "maison", "conseil", "alerte"] as const;
export type SorteIgor = (typeof SORTES_IGOR)[number];
export const URGENCES_IGOR = ["info", "conseil", "alerte"] as const;
export type UrgenceIgor = (typeof URGENCES_IGOR)[number];

export const IGOR_TITRE = 80;
export const IGOR_TEXTE = 240;
/** Un prénom : des lettres, espaces, traits d'union, apostrophes ; 40 caractères au plus. */
const PRENOM = /^\p{L}[\p{L}'’ -]{0,39}$/u;
/** La péremption la plus lointaine : 24 h. */
export const IGOR_EXPIRE_MAX = 24 * 3_600_000;
/** Les messages gardés par propriétaire, pour l'ouverture du flux. */
export const IGOR_GARDES = 20;
/** Le débit, par propriétaire. */
export const IGOR_PAR_MINUTE = 10;
/** Les alertes ont leur propre réserve, jamais prise par les messages ordinaires. */
export const IGOR_ALERTES_PAR_MINUTE = 10;
const MINUTE = 60_000;

/** La durée de vie par sorte, quand on ne la donne pas. */
export const EXPIRE_PAR_SORTE: Record<SorteIgor, number> = {
  alarme: 30 * MINUTE, ouverture: 30 * MINUTE, colis: 120 * MINUTE, sonnette: 5 * MINUTE,
  message: 120 * MINUTE, maison: 60 * MINUTE, conseil: 15 * MINUTE, alerte: 30 * MINUTE,
};
/** L'urgence par sorte, quand on ne la donne pas. */
export const URGENCE_PAR_SORTE: Record<SorteIgor, UrgenceIgor> = {
  alarme: "alerte", alerte: "alerte", ouverture: "conseil", conseil: "conseil",
  colis: "info", sonnette: "info", message: "info", maison: "info",
};

export interface DemandeIgor {
  sorte: SorteIgor;
  titre?: string;
  texte?: string;
  urgence?: UrgenceIgor;
  /** L'heure de péremption (ms) ; par défaut selon la sorte, bornée à 24 h. */
  expire?: number;
  /** Sorte `message` : le prénom de l'auteur (rien d'autre n'en part). */
  de?: string;
}

export interface MessageIgor {
  id: string;
  a: number;
  sorte: SorteIgor;
  titre: string;
  texte: string;
  urgence: UrgenceIgor;
  expire: number;
}

/** Ce que DeviceMessages dit d'une notification partie (site/device-messages.ts). */
export interface NoteIgor { title: string; text: string; sorte?: SorteIgor; de?: string }

/** Le message prêt, nettoyé et borné ; undefined pour une sorte, une urgence ou une péremption hors des règles. */
export function messageIgor(demande: DemandeIgor, now: number): MessageIgor | undefined {
  const { sorte } = demande;
  if (!(SORTES_IGOR as readonly string[]).includes(sorte)) return undefined;
  if (demande.urgence !== undefined && !(URGENCES_IGOR as readonly string[]).includes(demande.urgence)) return undefined;
  let expire = now + EXPIRE_PAR_SORTE[sorte];
  if (demande.expire !== undefined) {
    if (typeof demande.expire !== "number" || !Number.isFinite(demande.expire) || demande.expire <= now) return undefined;
    expire = Math.min(Math.floor(demande.expire), now + IGOR_EXPIRE_MAX);
  }
  let titre: string;
  let texte: string;
  if (sorte === "message") {
    // Le message d'un tiers : ni son titre ni son texte, seulement qui l'envoie.
    const de = typeof demande.de === "string" ? cleanText(demande.de, 60, false) : "";
    titre = PRENOM.test(de) ? `Message de ${de}` : "Message d'un proche";
    texte = "";
  } else {
    titre = cleanText(String(demande.titre ?? ""), IGOR_TITRE, false) || "Igor";
    texte = cleanText(String(demande.texte ?? ""), IGOR_TEXTE, false);
  }
  return { id: randomUUID(), a: now, sorte, titre, texte, urgence: demande.urgence ?? URGENCE_PAR_SORTE[sorte], expire };
}

export interface IgorAutoradioOptions {
  roles: readonly Role[];
  devices: { list(): Device[] };
  messages: Pick<DeviceMessages, "push" | "onOpening">;
  now?: () => number;
  log?: (line: string) => void;
}

export class IgorAutoradio {
  /** Par propriétaire : les derniers messages, en mémoire seulement. */
  private gardes = new Map<string, MessageIgor[]>();
  /** Par propriétaire (et à part pour les alertes) : les heures des derniers envois (le débit). */
  private envois = new Map<string, number[]>();
  private alertes = new Map<string, number[]>();
  private retenusDepuis = 0;
  private dernierMot = Number.NEGATIVE_INFINITY;
  private readonly now: () => number;
  private readonly log: (line: string) => void;

  constructor(private readonly options: IgorAutoradioOptions) {
    this.now = options.now ?? Date.now;
    this.log = options.log ?? ((line) => console.log(line));
    options.messages.onOpening((device) => this.aLOuverture(device));
  }

  private roleDe(device: Device): Role | undefined {
    return this.options.roles.find((r) => r.device && r.name === device.role);
  }

  private autoradiosDe(owner: string): Device[] {
    return this.options.devices.list().filter((d) => d.state === "active" && d.owner === owner && this.roleDe(d)?.phone === "telecommande");
  }

  /**
   * Un message pour l'autoradio de ce propriétaire : le nombre d'autoradios dont le flux ouvert l'a
   * reçu (0 : aucun flux ouvert, aucun autoradio, propriétaire absent, demande refusée ou débit atteint).
   */
  pousser(owner: string | undefined, demande: DemandeIgor): number {
    if (!owner) return 0;
    const now = this.now();
    const message = messageIgor(demande, now);
    if (!message) return 0;
    const autoradios = this.autoradiosDe(owner);
    if (!autoradios.length) return 0;
    const alerte = message.urgence === "alerte";
    const fenetres = alerte ? this.alertes : this.envois;
    const recents = (fenetres.get(owner) ?? []).filter((t) => now - t < MINUTE && t <= now);
    if (recents.length >= (alerte ? IGOR_ALERTES_PAR_MINUTE : IGOR_PAR_MINUTE)) {
      this.retenu(now);
      return 0;
    }
    recents.push(now);
    fenetres.set(owner, recents);
    const gardes = this.frais(owner, now);
    gardes.push(message);
    this.gardes.set(owner, gardes.slice(-IGOR_GARDES));
    let recu = 0;
    for (const d of autoradios) if (this.options.messages.push(d.id, { event: "igor", data: { ...message } })) recu += 1;
    return recu;
  }

  /**
   * Une notification vient de partir vers ces appareils : pour chaque propriétaire d'un téléphone
   * d'Igor (`phone: "tout"`) parmi eux, la même chose, filtrée, vers son autoradio (une fois).
   */
  depuisNotification(destinataires: Device[], note: NoteIgor): number {
    const owners = new Set<string>();
    for (const d of destinataires) if (d.owner && this.roleDe(d)?.phone === "tout") owners.add(d.owner);
    let recu = 0;
    for (const owner of owners) {
      // Sans sorte dite (l'API sans `sorte`), on ne sait pas qui a écrit : le titre seul part,
      // jamais un texte qui pourrait être celui d'une personne.
      recu += this.pousser(owner, { sorte: note.sorte ?? "maison", titre: note.title, texte: note.sorte ? note.text : "", ...(note.de !== undefined ? { de: note.de } : {}) });
    }
    return recu;
  }

  private frais(owner: string, now: number): MessageIgor[] {
    return (this.gardes.get(owner) ?? []).filter((m) => m.expire > now);
  }

  private retenu(now: number): void {
    this.retenusDepuis += 1;
    if (now - this.dernierMot < MINUTE) return;
    this.dernierMot = now;
    this.log(`[igor] débit atteint : ${this.retenusDepuis} message(s) pour l'autoradio retenu(s)`);
    this.retenusDepuis = 0;
  }

  /** Le flux d'un autoradio s'ouvre : les messages de son propriétaire encore valables. */
  private aLOuverture(device: Device): Outgoing[] {
    if (!device.owner || this.roleDe(device)?.phone !== "telecommande") return [];
    const now = this.now();
    const gardes = this.frais(device.owner, now);
    if (gardes.length) this.gardes.set(device.owner, gardes);
    else this.gardes.delete(device.owner);
    return gardes.map((m) => ({ event: "igor", data: { ...m } }));
  }
}
