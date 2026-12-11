/**
 * L'apprentissage du normal (conception « widget vivant v2 » du 11 décembre 2026, dans l'atelier) :
 * pour chaque capteur numérique exposé (`sensor` avec une unité et un état numérique), une moyenne et
 * une variance exponentielles (demi-vie 3,5 jours), un échantillon toutes les 5 min au plus.
 *
 *   - rien n'est signalé avant 24 h d'historique du capteur ;
 *   - écart > 3σ ET au-delà du seuil minimal de l'unité (°C : 5, W : 50, % : 10, autres : 10 % de la
 *     moyenne) → savoir ; > 4,5σ (et le seuil) → alerte ;
 *   - bornes de bon sens sans historique : la température d'une machine (id ou nom avec
 *     cpu|gpu|nvme|disk|homelab|serveur) au-delà de 85 °C → alerte.
 *
 * Jamais : une entité restaurée, de santé, l'appareil d'une personne (`appareilPersonnel`), une pile (la table des piles s'en charge), un compteur
 * qui ne fait que monter (`state_class` total / total_increasing). L'écart se mesure contre l'état
 * appris AVANT d'y mêler la valeur. Pur, sauf l'horloge donnée ; l'état s'exporte en JSON (le moteur
 * l'écrit dans `moments-normal.json`, mode 600).
 */
import type { EntityState } from "../../ha/client.js";
import { appareilPersonnel, BORNE_MACHINE_C, classeDe, MACHINE, restauree, sante } from "./sources.js";

export const DEMI_VIE_MS = 3.5 * 86_400_000;
export const ECHANTILLON_MS = 5 * 60_000;
export const HISTORIQUE_MIN_MS = 24 * 3_600_000;
export const SIGMA_SAVOIR = 3;
export const SIGMA_ALERTE = 4.5;
export const COURBE_MAX = 12;
export const COURBE_PAS_MS = 3_600_000;
export const CAPTEURS_MAX = 2_000;
const OUBLI_MS = 14 * 86_400_000;

/**
 * `m` : la moyenne pondérée ; `q` : la somme pondérée des carrés des écarts (variance = q / p) ; `p` : le
 * poids total. Chaque échantillon pèse 1, les anciens perdent la moitié de leur poids en 3,5 jours
 * (moyenne et variance exponentielles sans biais de départ, formule de West).
 */
export interface Stat { m: number; q: number; p: number; debut: number; dernier: number; courbe: number[]; courbeA: number }
/** L'écart-type appris (corrigé du biais de départ). */
export function sigmaDe(s: Stat): number {
  return s.p > 0 ? Math.sqrt(Math.max(0, s.q) / s.p) : 0;
}

export interface Ecart {
  entite: string;
  nom: string;
  unite: string;
  valeur: number;
  normal: number;
  niveau: "savoir" | "alerte";
  raison: "ecart" | "borne";
  courbe: number[];
  min: number;
  max: number;
  machine: boolean;
}

const arrondi = (x: number) => Math.round(x * 100) / 100;

/** La valeur et l'unité d'un capteur qui s'apprend, sinon undefined. */
export function capteurNumerique(e: EntityState): { valeur: number; unite: string } | undefined {
  if (!e || typeof e.entity_id !== "string" || !e.entity_id.startsWith("sensor.")) return undefined;
  const unite = e.attributes?.unit_of_measurement;
  if (typeof unite !== "string" || !unite.trim() || restauree(e) || sante(e) || appareilPersonnel(e)) return undefined;
  if (classeDe(e) === "battery") return undefined;
  const sc = e.attributes?.state_class;
  if (sc === "total" || sc === "total_increasing") return undefined;
  const s = String(e.state ?? "").trim();
  if (!/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(s)) return undefined;
  const valeur = Number(s);
  return Number.isFinite(valeur) ? { valeur, unite: unite.trim() } : undefined;
}

/** Le seuil minimal d'écart pour une unité (en valeur absolue). */
export function seuilMinimal(unite: string, moyenne: number): number {
  const u = unite.trim();
  if (u === "°C") return 5;
  if (u === "W") return 50;
  if (u === "%") return 10;
  return Math.abs(moyenne) * 0.1;
}

function estTemperature(e: EntityState, unite: string): boolean {
  return unite === "°C" || classeDe(e) === "temperature";
}

export function estMachine(e: EntityState): boolean {
  const nom = typeof e.attributes?.friendly_name === "string" ? e.attributes.friendly_name : "";
  return MACHINE.test(e.entity_id) || MACHINE.test(nom);
}

export class Normal {
  private readonly stats = new Map<string, Stat>();
  /** Vrai quand l'état a changé depuis le dernier export. */
  change = false;

  constructor(depuis?: unknown) {
    if (!depuis || typeof depuis !== "object") return;
    const capteurs = (depuis as { capteurs?: unknown }).capteurs;
    if (!capteurs || typeof capteurs !== "object") return;
    for (const [id, s] of Object.entries(capteurs as Record<string, unknown>)) {
      if (this.stats.size >= CAPTEURS_MAX || !/^sensor\.[a-z0-9_]{1,200}$/.test(id) || !s || typeof s !== "object") continue;
      const o = s as Record<string, unknown>;
      const nb = (x: unknown) => typeof x === "number" && Number.isFinite(x);
      if (!nb(o.m) || !nb(o.q) || !nb(o.p) || !nb(o.debut) || !nb(o.dernier) || (o.q as number) < 0 || (o.p as number) <= 0) continue;
      const courbe = Array.isArray(o.courbe) ? o.courbe.filter((x): x is number => nb(x)).slice(-COURBE_MAX) : [];
      this.stats.set(id, { m: o.m as number, q: o.q as number, p: o.p as number, debut: o.debut as number, dernier: o.dernier as number, courbe, courbeA: nb(o.courbeA) ? (o.courbeA as number) : 0 });
    }
  }

  stat(id: string): Stat | undefined {
    const s = this.stats.get(id);
    return s ? { ...s, courbe: [...s.courbe] } : undefined;
  }

  exporter(): { v: 1; capteurs: Record<string, Stat> } {
    const capteurs: Record<string, Stat> = {};
    for (const [id, s] of this.stats) capteurs[id] = s;
    this.change = false;
    return { v: 1, capteurs };
  }

  /**
   * Un tour : chaque capteur est jugé contre ce qui est appris, puis appris (5 min au plus souvent).
   * Rend les écarts, les plus forts d'abord.
   */
  apprendre(etats: readonly EntityState[], now: number): Ecart[] {
    const ecarts: Array<Ecart & { force: number }> = [];
    for (const e of etats) {
      const c = capteurNumerique(e);
      if (!c) continue;
      const s = this.stats.get(e.entity_id);
      const nom = typeof e.attributes?.friendly_name === "string" && e.attributes.friendly_name.trim() ? e.attributes.friendly_name : e.entity_id.split(".")[1];
      const machine = estMachine(e);
      let ecart: (Ecart & { force: number }) | undefined;
      if (s && now - s.debut >= HISTORIQUE_MIN_MS) {
        const sigma = Math.max(sigmaDe(s), 1e-9);
        const d = Math.abs(c.valeur - s.m);
        const z = d / sigma;
        if (z > SIGMA_SAVOIR && d > seuilMinimal(c.unite, s.m)) {
          ecart = this.ecart(e.entity_id, nom, c, s.m, z > SIGMA_ALERTE ? "alerte" : "savoir", "ecart", s, machine, z);
        }
      }
      if (estTemperature(e, c.unite) && machine && c.valeur > BORNE_MACHINE_C && ecart?.niveau !== "alerte") {
        ecart = this.ecart(e.entity_id, nom, c, s ? s.m : BORNE_MACHINE_C, "alerte", "borne", s, machine, 1000);
      }
      if (ecart) ecarts.push(ecart);
      this.echantillon(e.entity_id, c.valeur, now);
    }
    this.oublier(now);
    return ecarts.sort((a, b) => b.force - a.force).map(({ force: _f, ...x }) => x);
  }

  private ecart(entite: string, nom: string, c: { valeur: number; unite: string }, normal: number, niveau: "savoir" | "alerte", raison: "ecart" | "borne", s: Stat | undefined, machine: boolean, force: number): Ecart & { force: number } {
    const courbe = [...(s?.courbe ?? []).slice(-(COURBE_MAX - 1)), c.valeur].map(arrondi);
    const tout = [...courbe, normal];
    return {
      entite, nom, unite: c.unite.slice(0, 6), valeur: arrondi(c.valeur), normal: arrondi(normal), niveau, raison,
      courbe, min: arrondi(Math.min(...tout)), max: arrondi(Math.max(...tout)), machine, force,
    };
  }

  private echantillon(id: string, x: number, now: number): void {
    const s = this.stats.get(id);
    if (!s) {
      if (this.stats.size >= CAPTEURS_MAX) return;
      this.stats.set(id, { m: x, q: 0, p: 1, debut: now, dernier: now, courbe: [arrondi(x)], courbeA: now });
      this.change = true;
      return;
    }
    if (now < s.dernier) { s.dernier = now; return; }
    if (now - s.dernier < ECHANTILLON_MS) return;
    const f = Math.pow(2, -(now - s.dernier) / DEMI_VIE_MS);
    s.p = f * s.p + 1;
    s.q *= f;
    const d = x - s.m;
    s.m += d / s.p;
    s.q += d * (x - s.m);
    s.dernier = now;
    if (now - s.courbeA >= COURBE_PAS_MS) {
      s.courbe = [...s.courbe, arrondi(x)].slice(-COURBE_MAX);
      s.courbeA = now;
    }
    this.change = true;
  }

  private oublier(now: number): void {
    for (const [id, s] of this.stats) if (now - s.dernier > OUBLI_MS) { this.stats.delete(id); this.change = true; }
  }
}
