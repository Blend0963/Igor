/**
 * Ce que l'intégration OPNsense de Home Assistant (hass-opnsense) dit du routeur, retrouvé par le nom que l'intégration
 * donne à ses entités, sinon par leur identifiant : elle n'a pas de clé de traduction, et un identifiant garde l'ancien
 * nom d'une interface renommée. Pur.
 */
import type { EntiteHa, EtatLu, Sources } from "../mur/machines-modele.js";

const MUET = new Set(["unavailable", "unknown", ""]);
const nu = (x: string): string => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
type Lisible = (id: string) => boolean;
export interface EntiteLue { e: EntiteHa; st: EtatLu }

/** Les entités d'OPNsense que ce rôle lit et qui disent quelque chose. */
export function entitesOpnsense(s: Pick<Sources, "registres" | "etat">, lisible: Lisible): EntiteLue[] {
  return (s.registres?.entites ?? []).flatMap((e) => {
    const st = e.plateforme === "opnsense" && lisible(e.id) ? s.etat(e.id) : undefined;
    return st && !MUET.has(st.state.toLowerCase()) ? [{ e, st }] : [];
  });
}
/** La première dont le nom correspond, sinon la première dont l'identifiant correspond. */
export function chercher(l: readonly EntiteLue[], nom: RegExp, id: RegExp): EntiteLue | undefined {
  return l.find((x) => x.e.nom !== undefined && nom.test(x.e.nom)) ?? l.find((x) => id.test(x.e.id));
}

const PREFIXES: Record<string, number> = { "": 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12, ki: 1024, Ki: 1024, Mi: 1024 ** 2, Gi: 1024 ** 3, Ti: 1024 ** 4 };
/** Ce par quoi multiplier une valeur dans cette unité pour avoir des Mbit/s ; undefined : ce n'est pas un débit. */
export function versMbits(unite: unknown): number | undefined {
  const m = /^((?:[kKMGT]i?)?)(bit|B)\/s$/.exec(String(unite ?? "")), p = m ? PREFIXES[m[1]] : undefined;
  return m && p !== undefined ? (p * (m[2] === "B" ? 8 : 1)) / 1e6 : undefined;
}

export interface LigneTrafic { key: string; name: string; in: number; out: number }
export interface DebitHa extends LigneTrafic { entites: { in: string; out: string } }
/** Le débit de chaque interface en Mbit/s, vu du routeur comme `net_map.traffic` ; seulement si les deux sens sont connus. */
export function debitsHa(l: readonly EntiteLue[]): DebitHa[] {
  const par = new Map<string, { key: string; name: string; in?: [number, string]; out?: [number, string] }>();
  for (const { e, st } of l) {
    if (!e.id.startsWith("sensor.")) continue;
    const parNom = /Interface (.+) Traffic (In|Out) Rate$/i.exec(e.nom ?? ""), parId = /_interface_(.+?)_(?:(in|out)bytes_kilobytes_per_second|traffic_(in|out)_rate)(?:_\d+)?$/.exec(e.id);
    const facteur = versMbits(st.attributes?.unit_of_measurement), v = Number(st.state), sens = (parNom?.[2] ?? parId?.[2] ?? parId?.[3])?.toLowerCase() as "in" | "out" | undefined;
    if (!sens || facteur === undefined || !Number.isFinite(v) || v < 0) continue;
    const name = parNom?.[1] ?? parId![1], brut = st.attributes?.interface, key = typeof brut === "string" && brut ? brut.slice(0, 40) : nu(name);
    const x = par.get(key) ?? { key, name: name.slice(0, 60) };
    x[sens] ??= [v * facteur, e.id];
    par.set(key, x);
  }
  return [...par.values()].flatMap((x) => (x.in && x.out ? [{ key: x.key, name: x.name, in: x.in[0], out: x.out[0], entites: { in: x.in[1], out: x.out[1] } }] : []));
}
