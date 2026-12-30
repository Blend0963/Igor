/**
 * Ce que l'historique de Home Assistant ajoute à la page Homelab :
 *  - la courbe du processeur de chaque élément sur une heure, et celle du délai et du débit de chaque sortie ;
 *  - le débit de chaque machine : Proxmox compte des octets, un débit est la différence de deux relevés datés ;
 *  - le trafic du mois : vnStat, sinon les compteurs des interfaces dans les statistiques, avec la date où ils commencent.
 *
 * Seules les entités que le rôle lit sont demandées. Sans historique, tout est absent : rien n'est estimé.
 */
import type { HaAsk } from "../ha-ws.js";
import type { ElementModele } from "../mur/machines-modele.js";
import type { Debit } from "../mur/schema-reseau.js";
import { chiffre, lisible, liste, objet, octets, trouver } from "./commandes.js";
import { chercher, entitesOpnsense, versMbits } from "./interfaces.js";
import type { Mois, PasserelleLue } from "./routeur.js";
import { CPU, ENVOYE, RECU, type Entites, type Lecteur } from "./serveurs.js";

export interface Point { t: number; v: number }
export interface Courbes { courbes: Record<string, Point[]>; passerelles: Record<string, { delai?: Point[]; debit?: Point[] }> }
type Releve = [t: number, v: number | null];

const HEURE = 3600_000, PAS = 2 * 60_000, FENETRE = 5 * 60_000, ENTITES_MAX = 240, SERIES = 60;
const rond = (x: number, n = 10): number => Math.round(x * n) / n;

/** Les états datés de chaque entité ; le premier est celui d'avant le début, daté du début. Muet : null. */
async function historique(ask: HaAsk, ids: readonly string[], debut: number, fin: number): Promise<Map<string, Releve[]>> {
  const r = new Map<string, Releve[]>();
  if (!ids.length) return r;
  const [lu] = await ask([{ type: "history/history_during_period", start_time: new Date(debut).toISOString(), end_time: new Date(fin).toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false }]);
  if (!objet(lu)) throw new Error("historique refusé");
  for (const id of ids) {
    const l: Releve[] = [];
    for (const x of liste(lu[id]).slice(0, 5000)) {
      // La forme courte : des secondes ; la longue : une date.
      const t = typeof x.lu === "number" ? x.lu * 1000 : typeof x.lc === "number" ? x.lc * 1000 : Date.parse(String(x.last_updated ?? x.last_changed ?? "")), brut = String(x.s ?? x.state ?? "").trim(), v = brut === "" ? NaN : Number(brut);
      if (Number.isFinite(t)) l.push([Math.max(debut, t), Number.isFinite(v) && v >= 0 ? v : null]);
    }
    r.set(id, l.sort((a, b) => a[0] - b[0]));
  }
  return r;
}

/** La moyenne de chaque pas, pesée par le temps ; un pas sans valeur connue n'a pas de point. */
export function courbeDe(l: readonly Releve[], debut: number, fin: number, facteur = 1): Point[] {
  const points: Point[] = [];
  let i = 0;
  for (let a = debut; a < fin; a += PAS) {
    const b = Math.min(fin, a + PAS);
    let somme = 0, temps = 0;
    while (i > 0 && l[i][0] > a) i--;
    for (let j = i; j < l.length && l[j][0] < b; j++) {
      const de = Math.max(a, l[j][0]), jusqua = Math.min(b, l[j + 1]?.[0] ?? fin), v = l[j][1];
      if (jusqua > de && v !== null) { somme += v * (jusqua - de); temps += jusqua - de; }
      i = j;
    }
    if (temps) points.push({ t: b, v: rond((somme / temps) * facteur) });
  }
  return points;
}

/** Des Mbit/s, entre le premier et le dernier relevé de la fenêtre ; undefined si le compteur a reculé ou s'il manque un relevé. */
export function debitDuCompteur(l: readonly Releve[], debut: number, maintenant: number, octetsParUnite: number): number | undefined {
  // Avant le début, l'heure vraie du relevé n'est pas connue ; après un trou ou une remise à zéro, on repart de là.
  let depart = -1;
  for (let i = 0; i < l.length; i++) { const v = l[i][1]; if (v === null) depart = -1; else if (depart < 0 || v < (l[i - 1]?.[1] ?? v)) depart = l[i][0] > debut || l.length === 1 ? i : -1; }
  const fin = l.at(-1);
  if (depart < 0 || !fin || fin[1] === null) return undefined;
  // Un seul relevé, plus vieux que la fenêtre : le compteur n'a pas bougé.
  if (l.length === 1) return l[0][0] <= debut ? 0 : undefined;
  const [t, v] = l[depart], ecart = Math.max(0, ...l.slice(depart + 1).map((x, i) => x[0] - l[depart + i][0]));
  // Home Assistant n'inscrit que ce qui change : resté muet bien plus longtemps que d'habitude, le compteur ne bouge plus.
  const jusqua = maintenant - fin[0] > 2 * ecart ? maintenant : fin[0];
  return fin[0] > t ? rond(((fin[1] - v!) * octetsParUnite * 8) / ((jusqua - t) / 1000) / 1e6, 100) : undefined;
}

export interface Source { m: { elements: ElementModele[] }; par: ReadonlyMap<string, Entites>; passerelles: readonly PasserelleLue[]; d: Lecteur }
export interface Historiques {
  courbes(x: Source): Promise<Courbes>;
  debits(x: Source): Promise<Map<string, Debit>>;
  mois(x: Source): Promise<Mois | undefined>;
}

/** Une seule mémoire par page : les courbes une minute, les débits trente secondes, le mois dix minutes, par ensemble d'entités demandées. */
export function creerHistoriques(ask: HaAsk | undefined, now: () => number): Historiques {
  const garde = new Map<string, { a: number; vie: number; r: Promise<unknown> }>();
  const memoire = <T>(cle: string, vie: number, faire: () => Promise<T>): Promise<T> => {
    const t = now(), la = garde.get(cle);
    if (la && t >= la.a && t - la.a < la.vie) return la.r as Promise<T>;
    for (const [k, x] of garde) if (t - x.a >= x.vie || t < x.a) garde.delete(k);
    if (garde.size >= 30) garde.delete(garde.keys().next().value!);
    const r = faire(), x = { a: t, vie, r };
    garde.set(cle, x);
    // Une panne ne se garde pas longtemps, mais assez pour ne pas insister.
    r.catch(() => { x.vie = Math.min(vie, 15_000); });
    return r;
  };
  const vivant = (e: ElementModele): boolean => e.etat === "on" || e.etat === "alerte";

  return {
    async courbes({ m, par, passerelles, d }) {
      if (!ask) return { courbes: {}, passerelles: {} };
      const elements = m.elements.flatMap((e) => {
        const x = par.get(e.id), id = x && (lisible(d, trouver(x.pve, CPU[0], CPU[1])?.id) ? trouver(x.pve, CPU[0], CPU[1])!.id : lisible(d, trouver(x.docker, CPU[0], CPU[1])?.id) ? trouver(x.docker, CPU[0], CPU[1])!.id : undefined);
        return id && vivant(e) ? [{ id: e.id, cpu: id }] : [];
      }).slice(0, SERIES);
      const sorties = passerelles.map((p) => ({ id: p.vue.id, ...p.capteurs }));
      const ids = [...new Set([...elements.map((x) => x.cpu), ...sorties.flatMap((x) => [x.delai, x.debit?.in, x.debit?.out])].filter((x): x is string => !!x))].slice(0, ENTITES_MAX);
      return memoire(`courbes ${JSON.stringify([elements, sorties])}`, 60_000, async () => {
        // Calé sur le pas : les points ne glissent pas d'une lecture à l'autre.
        const fin = now(), debut = Math.floor((fin - HEURE) / PAS) * PAS, h = await historique(ask, ids, debut, fin), r: Courbes = { courbes: {}, passerelles: {} };
        for (const x of elements) { const c = courbeDe(h.get(x.cpu) ?? [], debut, fin); if (c.length) r.courbes[x.id] = c; }
        for (const x of sorties) {
          const de = (id: string | undefined): Point[] => { const f = id ? versMbits(lisible(d, id)?.attributes?.unit_of_measurement) : undefined; return id && f !== undefined ? courbeDe(h.get(id) ?? [], debut, fin, f) : []; };
          const delai = x.delai ? courbeDe(h.get(x.delai) ?? [], debut, fin) : [], envoye = new Map(de(x.debit?.out).map((p) => [p.t, p.v]));
          const debit = de(x.debit?.in).flatMap((p) => (envoye.has(p.t) ? [{ t: p.t, v: rond(p.v + envoye.get(p.t)!) }] : []));
          if (delai.length || debit.length) r.passerelles[x.id] = { ...(delai.length ? { delai } : {}), ...(debit.length ? { debit } : {}) };
        }
        return r;
      });
    },

    async debits({ m, par, d }) {
      if (!ask) return new Map();
      const compteurs = m.elements.flatMap((e) => {
        const x = vivant(e) ? par.get(e.id)?.pve : undefined, recu = x && trouver(x, RECU[0], RECU[1])?.id, envoye = x && trouver(x, ENVOYE[0], ENVOYE[1])?.id;
        const par1 = (id: string | undefined): number | undefined => { const st = lisible(d, id); return st && octets({ state: "1", attributes: st.attributes }); };
        const u = par1(recu), v = par1(envoye);
        return recu && envoye && u && v ? [{ id: e.id, recu, envoye, u, v }] : [];
      }).slice(0, ENTITES_MAX / 2);
      if (!compteurs.length) return new Map();
      return memoire(`debits ${JSON.stringify(compteurs)}`, 30_000, async () => {
        const fin = now(), debut = fin - FENETRE, h = await historique(ask, compteurs.flatMap((x) => [x.recu, x.envoye]), debut, fin);
        return new Map(compteurs.flatMap((x): [string, Debit][] => {
          const recu = debitDuCompteur(h.get(x.recu) ?? [], debut, fin, x.u), envoye = debitDuCompteur(h.get(x.envoye) ?? [], debut, fin, x.v);
          return recu !== undefined && envoye !== undefined ? [[x.id, { recu, envoye }]] : [];
        }));
      });
    },

    async mois({ passerelles, d }) {
      // Le tunnel passe déjà par les autres sorties.
      const noms = passerelles.filter((p) => p.vue.genre !== "tunnel").map((p) => p.interfaceHa), l = entitesOpnsense(d.s, (id) => d.reach.mayRead(id));
      if (!noms.length || noms.some((x) => !x)) return undefined;
      const exact = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), fin = (x: string): string => x.toLowerCase().replace(/[^a-z0-9]+/g, "_");
      const vnstat = noms.map((n) => {
        const a = chercher(l, new RegExp(`vnStat: ${exact(n!)}: This Month$`, "i"), new RegExp(`_vnstat_${fin(n!)}_this_month(_\\d+)?$`))?.st.attributes;
        return typeof a?.rx_bytes === "number" && typeof a.tx_bytes === "number" ? { recu: a.rx_bytes, envoye: a.tx_bytes } : undefined;
      });
      if (vnstat.every((x) => x)) return { recu: vnstat.reduce((s, x) => s + x!.recu, 0), envoye: vnstat.reduce((s, x) => s + x!.envoye, 0) };
      const totaux = noms.map((n) => {
        const de = (sens: "In" | "Out"): string | undefined => { const x = chercher(l, new RegExp(`Interface ${exact(n!)} Traffic ${sens} Total$`, "i"), new RegExp(`_interface_${fin(n!)}_(${sens.toLowerCase()}bytes|traffic_${sens.toLowerCase()}_total)(_\\d+)?$`)); return x && chiffre(x.st) !== undefined ? x.e.id : undefined; };
        return { recu: de("In"), envoye: de("Out") };
      });
      // Une sortie sans compteur : la somme serait fausse.
      if (!ask || totaux.some((x) => !x.recu || !x.envoye)) return undefined;
      const ids = totaux.flatMap((x) => [x.recu!, x.envoye!]);
      return memoire(`mois ${JSON.stringify(ids)}`, 10 * 60_000, async () => {
        const t = now(), jour = new Date(t), debut = new Date(jour.getFullYear(), jour.getMonth(), 1).getTime();
        const [r] = await ask([{ type: "recorder/statistics_during_period", start_time: new Date(debut).toISOString(), end_time: new Date(t).toISOString(), statistic_ids: ids, period: "hour", types: ["change"], units: { information: "B" } }]);
        if (!objet(r)) return undefined;
        let depuis = debut;
        const sommes = ids.map((id) => {
          const x = liste(r[id]).filter((y) => typeof y.change === "number" && Number.isFinite(y.change) && y.change >= 0);
          if (!x.length) return undefined;
          const premier = typeof x[0].start === "number" ? x[0].start : Date.parse(String(x[0].start));
          if (Number.isFinite(premier)) depuis = Math.max(depuis, premier);
          return x.reduce((s, y) => s + (y.change as number), 0);
        });
        if (sommes.some((x) => x === undefined)) return undefined;
        const somme = (reste: number): number => Math.round(sommes.reduce<number>((s, x, i) => (i % 2 === reste ? s + x! : s), 0));
        return { recu: somme(0), envoye: somme(1), ...(depuis > debut + 2 * HEURE ? { depuis } : {}) };
      });
    },
  };
}
