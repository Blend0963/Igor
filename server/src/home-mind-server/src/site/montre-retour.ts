/**
 * Le retour à la maison sur le mur (Igor Connect, deuxième morceau ; éteint par défaut, réglage
 * `murRetour` du carnet de la personne). Règles pures, sans écriture ni journal :
 *
 *  - `retourMaison(seance, maison, maintenant)` : vrai si la séance a des positions, a fini il y a
 *    moins de 2 h (une fin jusqu'à 10 min dans le futur est tolérée : l'heure de la montre) et que
 *    son dernier point AVEC une position est à moins de 300 m de la maison ;
 *  - `traceRetour(seance)` : le tracé seul, 300 points au plus (le premier et le dernier gardés),
 *    coordonnées arrondies à 5 décimales (≈ 1 m) ;
 *  - `messageRetour(seance)` : `{kind: "retour", points}`, AUCUN autre champ (ni pouls, ni durée,
 *    ni distance, ni nom, ni sport). La file des appareils y ajoute seulement `id` et `at`.
 */
import type { SeanceContrat } from "./montre-contrat.js";

export const RETOUR_FRAIS_MS = 2 * 3_600_000;
export const RETOUR_FUTUR_MS = 10 * 60_000;
export const RETOUR_RAYON_M = 300;
export const RETOUR_POINTS_MAX = 300;

export interface Point { lat: number; lon: number }
export interface MessageRetour { kind: "retour"; points: Array<[number, number]> }

function metres(a: Point, b: Point): number {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Les points de la séance qui ont une position, dans l'ordre. */
function positions(s: SeanceContrat): Array<[number, number]> {
  const { lat, lon } = s.flux;
  const out: Array<[number, number]> = [];
  const n = Math.min(lat.length, lon.length);
  for (let i = 0; i < n; i++) {
    const a = lat[i], o = lon[i];
    if (a != null && o != null && Number.isFinite(a) && Number.isFinite(o)) out.push([a, o]);
  }
  return out;
}

export function retourMaison(s: SeanceContrat, maison: Point | undefined, maintenant: number): boolean {
  if (!maison || !Number.isFinite(maison.lat) || !Number.isFinite(maison.lon)) return false;
  const fin = s.debut + s.dureeS * 1000;
  const ecart = maintenant - fin;
  if (!(ecart < RETOUR_FRAIS_MS) || ecart < -RETOUR_FUTUR_MS) return false;
  const p = positions(s);
  if (!p.length) return false;
  const [lat, lon] = p[p.length - 1];
  return metres({ lat, lon }, maison) < RETOUR_RAYON_M;
}

const cinq = (x: number) => Math.round(x * 1e5) / 1e5;

export function traceRetour(s: SeanceContrat): Array<[number, number]> {
  const p = positions(s);
  const choisis = p.length <= RETOUR_POINTS_MAX
    ? p
    : Array.from({ length: RETOUR_POINTS_MAX }, (_, i) => p[Math.round((i * (p.length - 1)) / (RETOUR_POINTS_MAX - 1))]);
  const out: Array<[number, number]> = [];
  for (const [a, o] of choisis) {
    const pt: [number, number] = [cinq(a), cinq(o)];
    const der = out[out.length - 1];
    if (!der || der[0] !== pt[0] || der[1] !== pt[1]) out.push(pt);
  }
  return out;
}

export function messageRetour(s: SeanceContrat): MessageRetour {
  return { kind: "retour", points: traceRetour(s) };
}
