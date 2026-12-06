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

export class AutoradioEnLigne {
  /** Par propriétaire : l'état et l'heure de son changement. */
  private etats = new Map<string, Etat>();
  /** Les autoradios dont un flux est ouvert, et leur propriétaire (retenu à l'ouverture : l'appareil peut être retiré avant la fermeture). */
  private ouverts = new Map<string, string>();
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
      this.ouverts.set(deviceId, d.owner);
      this.change(d.owner);
    } else {
      const owner = this.ouverts.get(deviceId);
      if (owner === undefined) return;
      this.ouverts.delete(deviceId);
      this.change(owner);
    }
  }

  private change(owner: string): void {
    const enLigne = [...this.ouverts.values()].includes(owner);
    const avant = this.etats.get(owner);
    if (avant?.enLigne === enLigne) return;
    const e = { enLigne, a: this.now() };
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
