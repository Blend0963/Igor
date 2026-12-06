/**
 * « L'autoradio est en ligne », pour le téléphone de son propriétaire.
 *
 * L'autoradio démarre avec la voiture (le contact mis) et ouvre aussitôt son flux
 * `GET /site/app/evenements`. Le téléphone posé sur son socle s'en sert pour se connecter en
 * Bluetooth à la voiture avant même que le moteur tourne (l'événement `voiture`, site/voiture-marche.ts,
 * ne vient qu'avec le régime). Quand le premier flux d'un appareil dont le rôle a `vehicle` s'ouvre,
 * ou que son dernier flux se ferme, le site pousse un événement `autoradio` de données exactement
 * `{"enLigne": true|false, "a": <ms>}` (`a` : l'heure du site où l'état a changé) :
 *
 *  - aux appareils dont le rôle a `phone: "tout"` (les téléphones d'Igor), actifs, dont `owner` est
 *    renseigné et égal à celui de l'autoradio, lui aussi renseigné ; à personne d'autre ;
 *  - au changement (deux autoradios du même propriétaire : en ligne tant que l'un l'est), et à
 *    l'ouverture du flux d'un tel téléphone (l'état connu ; rien si aucun autoradio de ce
 *    propriétaire n'a ouvert de flux depuis que le site tourne).
 *
 * Le signe de vie : une coupure brutale (contact coupé, l'autoradio s'éteint sans fermer sa connexion) laisse le
 * flux « ouvert » côté site jusqu'à ce que TCP abandonne (~15 min) : les signaux de vie que le site écrit
 * (`: \n\n` toutes les 25 s) partent sans erreur dans le tampon du système, et derrière un relais (proxy) la
 * connexion du site ne tombe même jamais. Une écriture réussie ne prouve donc rien. Ce qui prouve que l'autoradio
 * est là, c'est ce qu'il envoie : l'ouverture de son flux et toute demande signée (mesures de la voiture, état,
 * position…), que le registre des appareils note (`lastSeenAt`). Sans rien de cela depuis [SIGNE_DE_VIE_MS] (90 s),
 * l'autoradio compte hors ligne, même son flux encore ouvert ; regardé toutes les [REGARDE_MS] (15 s) tant qu'un
 * flux d'autoradio est ouvert. Un nouveau signe de vie (le flux rouvert après la coupure, qui ne passe pas par
 * l'ouverture puisque l'ancien n'est pas fermé) le remet en ligne au regard suivant.
 *
 * Limite : un autoradio en ligne qui n'envoie rien (ni lecture de la voiture, ni changement d'état) passe aussi hors
 * ligne après 90 s ; il redevient en ligne à sa demande suivante.
 *
 * En mémoire seulement ; le journal dit « en ligne » / « hors ligne », jamais le propriétaire ni l'appareil.
 */
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { DeviceMessages, Outgoing } from "./device-messages.js";

export interface AutoradioEnLigneOptions {
  roles: readonly Role[];
  devices: { list(): Device[] };
  messages: Pick<DeviceMessages, "push" | "onOpening" | "onStreams">;
  now?: () => number;
  log?: (line: string) => void;
}

interface Etat { enLigne: boolean; a: number }

/** Sans signe de vie de l'autoradio (ouverture du flux, demande signée) depuis 90 s : hors ligne. */
export const SIGNE_DE_VIE_MS = 90_000;
/** Le signe de vie regardé toutes les 15 s, tant qu'un flux d'autoradio est ouvert. */
export const REGARDE_MS = 15_000;

export class AutoradioEnLigne {
  /** Par propriétaire : l'état et l'heure de son changement. */
  private etats = new Map<string, Etat>();
  /** Les autoradios dont un flux est ouvert, et leur propriétaire (retenu à l'ouverture : l'appareil peut être retiré avant la fermeture). */
  private ouverts = new Map<string, { owner: string; depuis: number }>();
  private minuterie: ReturnType<typeof setInterval> | undefined;
  private readonly now: () => number;
  private readonly log: (line: string) => void;

  constructor(private readonly options: AutoradioEnLigneOptions) {
    this.now = options.now ?? Date.now;
    this.log = options.log ?? ((line) => console.log(line));
    options.messages.onOpening((device) => this.aLOuverture(device));
    options.messages.onStreams((id, ouvert) => this.flux(id, ouvert));
  }

  private roleDe(device: Device): Role | undefined {
    return this.options.roles.find((r) => r.device && r.name === device.role);
  }

  private flux(deviceId: string, ouvert: boolean): void {
    if (ouvert) {
      const d = this.options.devices.list().find((x) => x.id === deviceId);
      if (!d || d.state !== "active" || !d.owner || !this.roleDe(d)?.vehicle) return;
      this.ouverts.set(deviceId, { owner: d.owner, depuis: this.now() });
      this.minute();
      this.change(d.owner);
    } else {
      const o = this.ouverts.get(deviceId);
      if (o === undefined) return;
      this.ouverts.delete(deviceId);
      this.minute();
      this.change(o.owner);
    }
  }

  /** La minuterie du signe de vie : seulement tant qu'un flux d'autoradio est ouvert. */
  private minute(): void {
    if (this.ouverts.size && !this.minuterie) {
      this.minuterie = setInterval(() => this.regarde(), REGARDE_MS);
      this.minuterie.unref?.();
    } else if (!this.ouverts.size && this.minuterie) {
      clearInterval(this.minuterie);
      this.minuterie = undefined;
    }
  }

  private regarde(): void {
    try {
      for (const owner of new Set([...this.ouverts.values()].map((o) => o.owner))) this.change(owner);
    } catch {
      // Le registre illisible un instant : on regardera au tour suivant.
    }
  }

  /** Un flux ouvert dont l'autoradio a donné signe de vie depuis moins de 90 s (ouverture, ou demande signée). */
  private vivant(deviceId: string, depuis: number, maintenant: number, vus: Map<string, number>): boolean {
    return maintenant - Math.max(depuis, vus.get(deviceId) ?? 0) < SIGNE_DE_VIE_MS;
  }

  private change(owner: string): void {
    const maintenant = this.now();
    const vus = new Map(this.options.devices.list().map((d) => [d.id, d.lastSeenAt ?? 0]));
    const enLigne = [...this.ouverts].some(([id, o]) => o.owner === owner && this.vivant(id, o.depuis, maintenant, vus));
    const avant = this.etats.get(owner);
    if (avant?.enLigne === enLigne) return;
    const e = { enLigne, a: maintenant };
    this.etats.set(owner, e);
    this.log(`[autoradio] ${enLigne ? "en ligne" : "hors ligne"}`);
    for (const d of this.telephonesDe(owner)) this.options.messages.push(d.id, { event: "autoradio", data: { ...e } });
  }

  /** Les téléphones d'Igor actifs de ce propriétaire (jamais sans propriétaire). */
  private telephonesDe(owner: string): Device[] {
    return this.options.devices.list().filter((d) => d.state === "active" && d.owner === owner && this.roleDe(d)?.phone === "tout");
  }

  /** L'état de l'autoradio de ce propriétaire (pour les essais et le reste du site). */
  etat(owner: string | undefined): Etat | undefined {
    const e = owner ? this.etats.get(owner) : undefined;
    return e ? { ...e } : undefined;
  }

  /** Le flux d'un téléphone d'Igor s'ouvre : l'état connu de l'autoradio de son propriétaire. */
  private aLOuverture(device: Device): Outgoing[] {
    if (!device.owner || this.roleDe(device)?.phone !== "tout") return [];
    const e = this.etats.get(device.owner);
    return e ? [{ event: "autoradio", data: { ...e } }] : [];
  }
}
