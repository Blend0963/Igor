/** Le débit des sorties vers Internet sur 24 heures, tel que Home Assistant l'a enregistré (statistiques d'OPNsense). Rien d'autre : sans elles, « absent ». */
import type { HaAsk } from "../ha-ws.js";
import { lisible, liste, objet, type Droits } from "./commandes.js";

export interface Trafic { points: { t: number; recu: number; envoye: number }[]; etat: "ok" | "absent" }
export const POINTS_MAX = 288;
const JOUR = 24 * 3600_000, ABSENT: Trafic = { points: [], etat: "absent" };
const slug = (x: unknown): string => String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const DEBIT = /^([kKMGT]?i?)(bit|B)\/s$/;

/** Les capteurs de débit de chaque sortie : ce que l'interface reçoit entre dans la maison. Le tunnel passe déjà par elles. */
export function capteursDeSortie(d: Pick<Droits, "s" | "reach">): { recu: string; envoye: string }[] {
  const carte = objet(d.s.carte) ? d.s.carte : {}, noms = new Map(liste(carte.traffic).map((t) => [slug(t.key), slug(t.name)]));
  const portes = liste(carte.gateways).filter((g) => g.genre !== "tunnel").map((g) => slug(g.key)).filter(Boolean);
  const cles = portes.length ? [...new Set(portes)] : [[...noms].find(([k, n]) => /^wan/.test(k) || /^wan/.test(n))?.[0] ?? "wan"];
  const ids = (d.s.registres?.entites ?? []).filter((e) => e.plateforme === "opnsense" && e.id.startsWith("sensor.") && DEBIT.test(String(lisible(d, e.id)?.attributes?.unit_of_measurement ?? ""))).map((e) => e.id);
  const trouver = (cle: string, sens: "in" | "out"): string | undefined => {
    for (const nom of [noms.get(cle), cle]) { const fins = [`_interface_${nom}_${sens}bytes_kilobytes_per_second`, `_interface_${nom}_traffic_${sens}_rate`, `_${nom}_traffic_${sens}_rate`]; const id = nom && ids.find((x) => fins.some((f) => x.endsWith(f))); if (id) return id; }
    return undefined;
  };
  const l = cles.map((k) => ({ recu: trouver(k, "in"), envoye: trouver(k, "out") }));
  // Une sortie sans capteur : le total serait faux, il n'est pas dit.
  return l.every((x) => x.recu && x.envoye) ? (l as { recu: string; envoye: string }[]) : [];
}

export async function traficDe(d: Pick<Droits, "s" | "reach">, ask: HaAsk | undefined, now: number): Promise<Trafic> {
  const sorties = capteursDeSortie(d);
  if (!ask || !sorties.length) return ABSENT;
  const ids = sorties.flatMap((x) => [x.recu, x.envoye]);
  const [r] = await ask([{ type: "recorder/statistics_during_period", start_time: new Date(now - JOUR).toISOString(), end_time: new Date(now).toISOString(), statistic_ids: ids, period: "5minute", types: ["mean"], units: { data_rate: "Mbit/s" } }]);
  if (!objet(r)) return ABSENT;
  const series = ids.map((id) => {
    const m = new Map<number, number>();
    for (const x of liste(r[id])) { const t = typeof x.start === "number" ? x.start : Date.parse(String(x.start)); if (Number.isFinite(t) && typeof x.mean === "number" && Number.isFinite(x.mean) && x.mean >= 0) m.set(t, x.mean); }
    return m;
  });
  const rond = (x: number): number => Math.round(x * 100) / 100, points: Trafic["points"] = [];
  // Un instant n'est gardé que si chaque sortie a ses deux valeurs.
  for (const t of [...series[0].keys()].sort((a, b) => a - b)) {
    if (!series.every((m) => m.has(t))) continue;
    const somme = (reste: number): number => rond(series.reduce((n, m, i) => (i % 2 === reste ? n + m.get(t)! : n), 0));
    points.push({ t, recu: somme(0), envoye: somme(1) });
  }
  return points.length ? { points: points.slice(-POINTS_MAX), etat: "ok" } : ABSENT;
}
