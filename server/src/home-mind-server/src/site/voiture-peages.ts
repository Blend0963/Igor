/**
 * Les péages d'un trajet (croquis 244), sans rien saisir ni exporter. Deux sources, réunies à la lecture :
 *  - les prix **estimés** des gares passées, donnés avec la part du téléphone (HERE, sur le chemin parcouru) ;
 *  - les sommes **payées**, lues par le téléphone dans la notification du badge de télépéage. Une notification peut
 *    arriver bien après la barrière, avant ou après la part du trajet : rien ne dépend de leur ordre.
 * Une somme payée prend la place de l'estimation de sa gare ; jamais les deux.
 */
import { z } from "zod";
import { texteNet } from "./phone-actions.js";

const MIN = 60_000;
/** Ce qu'une notification peut avoir d'avance (horloges) ou de retard sur la barrière, pour être « la même ». */
const AVANCE_MS = 5 * MIN;
const PROCHE_MS = 45 * MIN;
/** Plus tard que cela, seule une somme presque identique est encore reconnue, trois jours au plus. */
const TARD_MS = 3 * 86_400_000;
export const PEAGES_MAX = 50;

const eur = z.number().finite().gt(0).max(1000);
const heure = z.number().int().min(0).max(1e13);
const nom = z.string().max(60).transform(texteNet).optional();
export const peageSchema = z.object({ eur, a: heure, nom }).strict();
export const peagesSchema = z.array(peageSchema).max(PEAGES_MAX);
export const paiementSchema = z.object({ v: z.literal(1), id: z.string().regex(/^[0-9a-f]{32}$/), eur: eur.max(300), a: heure, nom }).strict();
export const coutSchema = z.object({ v: z.literal(1), debut: heure, peages: z.array(peageSchema.extend({ paye: z.boolean() }).strict()).max(PEAGES_MAX) }).strict();

export interface Peage { nom: string | null; eur: number; a: number; paye: boolean }
export interface Paiement { id: string; eur: number; a: number; nom: string | null }
export interface TrajetAPayer { debut: number; fin: number; estimes: Peage[] }

const centimes = (x: number) => Math.round(x * 100) / 100;

/**
 * Les péages de chaque trajet, une fois les paiements placés, et les paiements d'aucun trajet. Un paiement sert une
 * fois : d'abord à la gare la plus proche dans le temps au prix voisin, puis (notification tardive) à la gare du même
 * prix, à défaut d'un prix voisin (HERE donne le tarif le moins cher), enfin au trajet pendant lequel il tombe, comme une gare que l'estimation n'avait pas vue.
 */
export function reunis(trajets: TrajetAPayer[], paiements: Paiement[]): { peages: Peage[][]; seuls: Paiement[]; places: string[][] } {
  const places: string[][] = trajets.map(() => []);
  const peages = trajets.map((t) => t.estimes.map((p) => ({ ...p })));
  let reste = [...paiements].sort((a, b) => a.a - b.a);
  const passe = (convient: (p: Paiement, g: Peage) => boolean) => {
    reste = reste.filter((p) => {
      let mieux: Peage | undefined, ou = -1;
      peages.forEach((l, i) => { for (const g of l) if (!g.paye && convient(p, g) && (!mieux || Math.abs(p.a - g.a) < Math.abs(p.a - mieux.a))) { mieux = g; ou = i; } });
      if (!mieux) return true;
      Object.assign(mieux, { eur: p.eur, paye: true, nom: mieux.nom ?? p.nom });
      places[ou].push(p.id);
      return false;
    });
  };
  const retard = (p: Paiement, g: Peage) => p.a - g.a;
  const voisin = (p: Paiement, g: Peage) => Math.abs(p.eur - g.eur) <= Math.max(1, g.eur * 0.4);
  passe((p, g) => retard(p, g) >= -AVANCE_MS && retard(p, g) <= PROCHE_MS && voisin(p, g));
  passe((p, g) => retard(p, g) >= -AVANCE_MS && retard(p, g) <= TARD_MS && Math.abs(p.eur - g.eur) <= Math.max(0.05, g.eur * 0.03));
  passe((p, g) => retard(p, g) >= -AVANCE_MS && retard(p, g) <= TARD_MS && voisin(p, g));
  reste = reste.filter((p) => {
    const i = trajets.findIndex((t) => p.a >= t.debut - AVANCE_MS && p.a <= t.fin + AVANCE_MS);
    if (i < 0) return true;
    peages[i].push({ nom: p.nom, eur: p.eur, a: p.a, paye: true });
    peages[i].sort((a, b) => a.a - b.a);
    places[i].push(p.id);
    return false;
  });
  return { peages, seuls: reste, places };
}

export const total = (l: Array<{ eur: number }>): number => centimes(l.reduce((s, p) => s + p.eur, 0));

export const COUT_MS = 15 * MIN;
/** Le trajet en cours, du téléphone à l'autoradio de la même personne : en mémoire, un quart d'heure sans nouvelle au plus. */
export class CoutEnCours {
  private readonly m = new Map<string, { debut: number; peages: Peage[]; vu: number }>();
  constructor(private readonly now: () => number = Date.now) {}
  recoit(owner: string, x: z.infer<typeof coutSchema>): void {
    this.m.set(owner, { debut: x.debut, peages: x.peages.map((p) => ({ nom: p.nom ?? null, eur: p.eur, a: p.a, paye: p.paye })), vu: this.now() });
  }
  vue(owner: string): { debut: number; peages: Peage[] } | null {
    const v = this.m.get(owner);
    if (!v) return null;
    if (this.now() - v.vu >= COUT_MS || this.now() < v.vu) { this.m.delete(owner); return null; }
    return { debut: v.debut, peages: v.peages };
  }
}
