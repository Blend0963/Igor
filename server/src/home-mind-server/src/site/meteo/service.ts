/**
 * La météo d'un lieu pour le site (contrat § 4.2) : igor-geo `GET /geo/weather/complete` au niveau
 * « site », position arrondie au centième avant de partir ; la maison lue dans `zone.home` de Home
 * Assistant ; pour la maison, la vigilance du capteur d'alerte de Home Assistant quand igor-geo n'en
 * a pas. Partagée par les routes (`routes.ts`) et le moteur des moments (`../moments/`).
 * Ne lève jamais : une panne rend null (ou une position undefined).
 */
import type { GeoRelay } from "../geo-relay.js";
import { lireLieuxTrouves, lireMeteo, type LieuTrouve, type Meteo } from "./contrat.js";
import { vigilanceDeHa } from "./vigilance-ha.js";

export interface Position { lat: number; lon: number }
interface Etat { entity_id: string; state: string; attributes: Record<string, unknown> }

export interface ServiceMeteoOptions {
  geo?: Pick<GeoRelay, "internal" | "enabled">;
  /** Les états de Home Assistant (la passerelle du site). */
  etats: () => Promise<Etat[]>;
}

export const centieme = (x: number) => Math.round(x * 100) / 100;

/** La distance en mètres entre deux positions (haversine). */
export function distanceM(a: Position, b: Position): number {
  const r = 6_371_000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
}

const QUI = "site:meteo";

export class ServiceMeteo {
  constructor(private readonly o: ServiceMeteoOptions) {}

  get pret(): boolean {
    return !!this.o.geo?.enabled;
  }

  /** La position de la maison (`zone.home`), ou undefined. */
  async maison(): Promise<Position | undefined> {
    try {
      const z = (await this.o.etats()).find((x) => x?.entity_id === "zone.home");
      const lat = z?.attributes?.latitude, lon = z?.attributes?.longitude;
      return typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : undefined;
    } catch {
      return undefined;
    }
  }

  /** La météo à cette position (arrondie au centième ici, quoi qu'on donne), ou null. */
  async pour(p: Position): Promise<Meteo | null> {
    const geo = this.o.geo;
    if (!geo?.enabled) return null;
    try {
      const r = await geo.internal("GET", `/geo/weather/complete?lat=${centieme(p.lat)}&lon=${centieme(p.lon)}`, QUI);
      return lireMeteo(r.status, r.body);
    } catch {
      return null;
    }
  }

  /** La météo de la maison, avec la vigilance de Home Assistant en secours ; `position` undefined : maison inconnue. */
  async deLaMaison(): Promise<{ position?: Position; meteo: Meteo | null }> {
    const position = await this.maison();
    if (!position) return { meteo: null };
    const meteo = await this.pour(position);
    if (meteo && !meteo.vigilance) {
      try {
        meteo.vigilance = vigilanceDeHa(await this.o.etats());
      } catch {
        meteo.vigilance = null;
      }
    }
    return { position, meteo };
  }

  /** Les lieux qui répondent à `q` (déjà vérifiée), ou null. */
  async chercher(q: string): Promise<LieuTrouve[] | null> {
    const geo = this.o.geo;
    if (!geo?.enabled) return null;
    try {
      const r = await geo.internal("GET", `/geo/weather/lieux?q=${encodeURIComponent(q).replace(/\./g, "%2E")}`, QUI);
      return lireLieuxTrouves(r.status, r.body);
    } catch {
      return null;
    }
  }
}
