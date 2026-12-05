/**
 * « La voiture est en marche », pour le téléphone de son propriétaire.
 *
 * Quand un autoradio envoie des mesures (`POST /site/app/voiture/mesures`, site/app-voiture.ts) avec
 * un régime (PID `0C`) d'au moins 300 tr/min, la voiture de son propriétaire est en marche ; elle ne
 * l'est plus 60 s après la dernière mesure de ce genre (minuterie). Le site pousse alors, dans le
 * flux `GET /site/app/evenements`, un événement `voiture` de données exactement
 * `{"marche": true|false, "a": <ms>}` (`a` : l'heure du site où l'état a changé) :
 *
 *  - aux appareils dont le rôle a `phone: "tout"` (les téléphones d'Igor), actifs, dont `owner` est
 *    renseigné et égal à celui de l'autoradio, lui aussi renseigné ; à personne d'autre ;
 *  - au changement, et à l'ouverture du flux d'un tel téléphone (l'état connu, avec l'heure de son
 *    changement ; rien si le site n'a reçu aucune mesure de régime de cette voiture depuis qu'il tourne).
 *
 * Rien n'est écrit sur disque, rien d'autre ne part : ni position, ni mesure. Le journal ne dit rien
 * de plus que les lignes de la voiture.
 */
import type { Device } from "./devices.js";
import type { Role } from "./roles.js";
import type { DeviceMessages, Outgoing } from "./device-messages.js";

/** Le régime à partir duquel le moteur tourne (comme le début d'un trajet d'obd2mqtt). */
export const MARCHE_REGIME = 300;
/** Plus en marche 60 s après la dernière mesure de régime. */
export const MARCHE_ARRET_MS = 60_000;

export interface VoitureMarcheOptions {
  roles: readonly Role[];
  devices: { list(): Device[] };
  messages: Pick<DeviceMessages, "push" | "onOpening">;
  now?: () => number;
}

interface Etat { marche: boolean; a: number; derniere: number; minuteur?: ReturnType<typeof setTimeout> }

export class VoitureMarche {
  /** Par propriétaire, en mémoire seulement. */
  private etats = new Map<string, Etat>();
  private readonly now: () => number;

  constructor(private readonly options: VoitureMarcheOptions) {
    this.now = options.now ?? Date.now;
    options.messages.onOpening((device) => this.aLOuverture(device));
  }

  private roleDe(device: Device): Role | undefined {
    return this.options.roles.find((r) => r.device && r.name === device.role);
  }

  /** Les téléphones d'Igor actifs de ce propriétaire (jamais sans propriétaire). */
  private telephonesDe(owner: string): Device[] {
    return this.options.devices.list().filter((d) => d.state === "active" && d.owner === owner && this.roleDe(d)?.phone === "tout");
  }

  private dit(owner: string, e: Etat): void {
    const data = { marche: e.marche, a: e.a };
    for (const d of this.telephonesDe(owner)) this.options.messages.push(d.id, { event: "voiture", data: { ...data } });
  }

  /** Des mesures acceptées d'un autoradio : seul le régime compte, rien n'en est gardé. */
  mesure(autoradio: Device, pids: Record<string, number>): void {
    const owner = autoradio.owner;
    const regime = pids["0C"];
    if (!owner || typeof regime !== "number" || !Number.isFinite(regime) || regime < MARCHE_REGIME) return;
    const t = this.now();
    const e = this.etats.get(owner) ?? { marche: false, a: t, derniere: t };
    e.derniere = t;
    if (e.minuteur) clearTimeout(e.minuteur);
    e.minuteur = setTimeout(() => this.arrete(owner), MARCHE_ARRET_MS);
    e.minuteur.unref?.();
    this.etats.set(owner, e);
    if (!e.marche) {
      e.marche = true;
      e.a = t;
      this.dit(owner, e);
    }
  }

  private arrete(owner: string): void {
    const e = this.etats.get(owner);
    if (!e?.marche) return;
    const t = this.now();
    // Une horloge du site qui aurait reculé ne laisse pas la voiture « en marche » pour toujours.
    if (t - e.derniere < MARCHE_ARRET_MS && t >= e.derniere) {
      e.minuteur = setTimeout(() => this.arrete(owner), MARCHE_ARRET_MS - (t - e.derniere));
      e.minuteur.unref?.();
      return;
    }
    e.minuteur = undefined;
    e.marche = false;
    e.a = t;
    this.dit(owner, e);
  }

  /** L'état de la voiture de ce propriétaire (pour les essais et le reste du site). */
  etat(owner: string | undefined): { marche: boolean; a: number } | undefined {
    const e = owner ? this.etats.get(owner) : undefined;
    return e ? { marche: e.marche, a: e.a } : undefined;
  }

  /** Le flux d'un téléphone d'Igor s'ouvre : l'état de la voiture de son propriétaire. */
  private aLOuverture(device: Device): Outgoing[] {
    if (!device.owner || this.roleDe(device)?.phone !== "tout") return [];
    const e = this.etats.get(device.owner);
    return e ? [{ event: "voiture", data: { marche: e.marche, a: e.a } }] : [];
  }
}
