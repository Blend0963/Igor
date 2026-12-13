/**
 * « La maison en chiffres » (accueil du mur, 0.90.0) : GET /toile/chiffres, mur clé présente seulement (la garde de
 * ecrans.ts). Rend, pour ce que le rôle du mur lit :
 *   - la puissance instantanée du compteur (capteur `device_class: power`, en W ou kW) et sa courbe sur 24 h
 *     (≤ 300 points, lus dans l'historique de Home Assistant du cœur, déjà borné à 500 relevés) ;
 *   - l'énergie et le coût d'aujourd'hui, de la semaine et du mois quand des capteurs `energy` / monétaires le disent
 *     (compteurs de période, reconnus à leur nom : « jour », « semaine », « mois », today/week/month…) ;
 *   - la température et l'humidité intérieures par pièce : seulement les capteurs rattachés à une pièce, jamais les
 *     disques, batteries, processeurs, cartes graphiques ni la météo. Aucun : la liste est vide.
 * Lecture seule, aucun jeton. Une courbe absente (pas d'historique) n'empêche pas les chiffres.
 */
import type { Request, Response, Router } from "express";
import type { Role } from "../roles.js";
import type { EtatHa } from "../../pieces/resolveurs.js";
import type { PieceHa } from "./maison.js";
import { piecesAcces } from "../../pieces/demande.js";

export const CHIFFRES_POINTS = 300;
export const CHIFFRES_DUREE_MS = 24 * 3_600_000;
/** Les capteurs de l'intérieur à écarter : machines et météo, jamais une pièce. */
const PAS_INTERIEUR = /(disk|disque|nvme|ssd|hdd|batter|cpu|gpu|processeur|proc_|chipset|weather|meteo|météo|exterieur|extérieur|outdoor|forecast|prevision)/i;
const PERIODES: readonly [Periode, RegExp][] = [
  ["jour", /(jour|today|daily|quotidien)/i],
  ["semaine", /(semaine|week|hebdo)/i],
  ["mois", /(mois|month|mensuel)/i],
];
type Periode = "jour" | "semaine" | "mois";

export interface DepsChiffres {
  garde: (req: Request, res: Response) => { role: Role; appareil: string } | undefined;
  portee: (role: Role) => Promise<{ lisible: (id: string) => boolean }>;
  etats: () => Promise<readonly EtatHa[]>;
  pieces: () => readonly PieceHa[];
  /** Les changements d'état d'une entité (pieces/demande.ts : piecesAcces().historique) ; absent : pas de courbe. */
  historique?: (id: string, de: number, a: number) => Promise<{ a: number; etat: string }[]>;
  now?: () => number;
}

export interface Chiffres {
  puissance?: { nom: string; valeur: number; unite: "W"; points: [number, number][] };
  energie: Partial<Record<Periode, { kwh?: number; eur?: number }>>;
  interieur: { piece: string; temperature?: number; humidite?: number }[];
}

const nombre = (s: string): number | undefined => {
  const n = Number(s);
  return s.trim() !== "" && Number.isFinite(n) ? n : undefined;
};
const attr = (e: EtatHa, k: string): string => String(e.attributes?.[k] ?? "");
const nomDe = (e: EtatHa): string => (attr(e, "friendly_name") || e.entity_id).slice(0, 60);
const texte = (e: EtatHa): string => `${e.entity_id} ${attr(e, "friendly_name")}`;
const watts = (v: number, unite: string): number | undefined => (unite === "W" ? v : unite === "kW" ? v * 1000 : undefined);

/** Garde au plus `max` points, régulièrement espacés dans la liste (le dernier toujours). */
export function reduire<T>(points: readonly T[], max = CHIFFRES_POINTS): T[] {
  if (points.length <= max) return points.slice();
  const pas = points.length / max;
  const out: T[] = [];
  for (let i = 0; i < max - 1; i++) out.push(points[Math.floor(i * pas)]!);
  out.push(points[points.length - 1]!);
  return out;
}

/** Choisit les capteurs à montrer parmi ce que le mur lit (pur, essayé seul). */
export function choisirCapteurs(etats: readonly EtatHa[], pieces: readonly PieceHa[], lisible: (id: string) => boolean): { puissance?: EtatHa; energie: Partial<Record<Periode, { kwh?: EtatHa; eur?: EtatHa }>>; interieur: { piece: string; temperature?: EtatHa; humidite?: EtatHa }[] } {
  const vus = etats.filter((e) => e.entity_id.startsWith("sensor.") && lisible(e.entity_id) && nombre(e.state) !== undefined);
  // La puissance : celle du compteur (son nom le dit), sinon la plus forte (la maison entière plutôt qu'une prise).
  const puissances = vus.filter((e) => attr(e, "device_class") === "power" && watts(1, attr(e, "unit_of_measurement")) !== undefined);
  const compteur = puissances.filter((e) => /(compteur|linky|teleinfo|maison|total|reseau|réseau|grid|house|home)/i.test(texte(e)));
  const parValeur = (a: EtatHa, b: EtatHa) => (watts(nombre(b.state)!, attr(b, "unit_of_measurement"))! - watts(nombre(a.state)!, attr(a, "unit_of_measurement"))!);
  const puissance = (compteur.length ? compteur : puissances).slice().sort(parValeur)[0];
  const energie: Partial<Record<Periode, { kwh?: EtatHa; eur?: EtatHa }>> = {};
  for (const [p, motif] of PERIODES) {
    const kwh = vus.find((e) => attr(e, "device_class") === "energy" && attr(e, "unit_of_measurement") === "kWh" && motif.test(texte(e)));
    const eur = vus.find((e) => attr(e, "device_class") === "monetary" && /€|EUR/i.test(attr(e, "unit_of_measurement")) && motif.test(texte(e)));
    if (kwh || eur) energie[p] = { ...(kwh ? { kwh } : {}), ...(eur ? { eur } : {}) };
  }
  const parId = new Map(vus.map((e) => [e.entity_id, e]));
  const interieur: { piece: string; temperature?: EtatHa; humidite?: EtatHa }[] = [];
  for (const p of pieces) {
    const dans = p.entites.map((id) => parId.get(id)).filter((e): e is EtatHa => !!e && !PAS_INTERIEUR.test(texte(e)));
    const temperature = dans.find((e) => attr(e, "device_class") === "temperature" && /°C/.test(attr(e, "unit_of_measurement")));
    const humidite = dans.find((e) => attr(e, "device_class") === "humidity" && attr(e, "unit_of_measurement") === "%");
    if (temperature || humidite) interieur.push({ piece: p.nom.slice(0, 40), ...(temperature ? { temperature } : {}), ...(humidite ? { humidite } : {}) });
  }
  return { ...(puissance ? { puissance } : {}), energie, interieur: interieur.slice(0, 8) };
}

const arrondi = (n: number, d = 1): number => Math.round(n * 10 ** d) / 10 ** d;

export async function lireChiffres(etats: readonly EtatHa[], pieces: readonly PieceHa[], lisible: (id: string) => boolean, historique: DepsChiffres["historique"], now: number): Promise<Chiffres> {
  const c = choisirCapteurs(etats, pieces, lisible);
  const out: Chiffres = { energie: {}, interieur: [] };
  if (c.puissance) {
    const unite = attr(c.puissance, "unit_of_measurement");
    let points: [number, number][] = [];
    if (historique) {
      const lu = await historique(c.puissance.entity_id, now - CHIFFRES_DUREE_MS, now).catch(() => []);
      points = reduire(lu.flatMap((h) => {
        const v = nombre(h.etat);
        const w = v === undefined ? undefined : watts(v, unite);
        return w === undefined || h.a < now - CHIFFRES_DUREE_MS ? [] : [[h.a, Math.round(w)] as [number, number]];
      }));
    }
    out.puissance = { nom: nomDe(c.puissance), valeur: Math.round(watts(nombre(c.puissance.state)!, unite)!), unite: "W", points };
  }
  for (const [p, x] of Object.entries(c.energie) as [Periode, { kwh?: EtatHa; eur?: EtatHa }][]) {
    out.energie[p] = { ...(x.kwh ? { kwh: arrondi(nombre(x.kwh.state)!) } : {}), ...(x.eur ? { eur: arrondi(nombre(x.eur.state)!, 2) } : {}) };
  }
  out.interieur = c.interieur.map((i) => ({ piece: i.piece, ...(i.temperature ? { temperature: arrondi(nombre(i.temperature.state)!) } : {}), ...(i.humidite ? { humidite: Math.round(nombre(i.humidite.state)!) } : {}) }));
  return out;
}

export function monterChiffres(router: Router, d: DepsChiffres): void {
  router.get("/toile/chiffres", async (req: Request, res: Response) => {
    const g = d.garde(req, res);
    if (!g) return;
    try {
      const p = await d.portee(g.role);
      res.json(await lireChiffres(await d.etats(), d.pieces(), p.lisible, d.historique ?? piecesAcces().historique, (d.now ?? Date.now)()));
    } catch {
      res.status(502).json({ error: "maison injoignable" });
    }
  });
}
