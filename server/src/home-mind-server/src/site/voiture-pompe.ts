/**
 * À la pompe (croquis 242) : ce que le téléphone et l'autoradio d'une même personne se disent d'un plein en cours.
 *
 *  - `lu` : le montant que le téléphone a lu (notification de paiement, ticket) ou que la personne a tapé, pas
 *    encore noté ; l'autoradio le propose à la place de son estimation.
 *  - `note` : le dernier plein noté, d'où qu'il vienne ; l'autre appareil retire alors sa question.
 *
 * En mémoire seulement, par propriétaire, trois heures au plus : rien n'est écrit, rien n'est journalisé.
 */
import { z } from "zod";
import type { Plein } from "./voiture-plein.js";

export const POMPE_MS = 3 * 3_600_000;
export const MONTANT_MIN = 3;
export const MONTANT_MAX = 300;

export const montantSchema = z.object({ v: z.literal(1), eur: z.number().min(MONTANT_MIN).max(MONTANT_MAX) }).strict();

export interface MontantLu { eur: number; a: number }
export interface PleinNote { litres: number; eur: number | null; a: number; km: number; tel: boolean }

/** Deux relevés du compteur aussi proches, en trois heures : c'est le même plein. */
export const MEME_PLEIN_KM = 5;

export class Pompe {
  private readonly lus = new Map<string, MontantLu>();
  private readonly notes = new Map<string, PleinNote>();
  constructor(private readonly now: () => number = Date.now) {}

  montant(owner: string, eur: number): void { this.lus.set(owner, { eur: Math.round(eur * 100) / 100, a: this.now() }); }

  /** Un plein vient d'être noté : le montant lu a servi. */
  noter(owner: string | undefined, p: Plein, tel: boolean): void {
    if (!owner) return;
    this.lus.delete(owner);
    this.notes.set(owner, { litres: p.litres, eur: p.prix_litre === undefined ? null : Math.round(p.litres * p.prix_litre * 100) / 100, a: this.now(), km: p.km, tel });
  }

  /** Le téléphone a déjà noté ce plein : celui de l'autoradio, gardé hors ligne ou validé au même moment, serait un doublon. */
  dejaDuTelephone(owner: string | undefined, p: Plein): boolean {
    const n = owner ? this.frais(this.notes, owner) : null;
    return !!n?.tel && Math.abs(n.km - p.km) <= MEME_PLEIN_KM;
  }

  vue(owner: string): { montant: MontantLu | null; note: Pick<PleinNote, "litres" | "eur" | "a"> | null } {
    const n = this.frais(this.notes, owner);
    return { montant: this.frais(this.lus, owner), note: n && { litres: n.litres, eur: n.eur, a: n.a } };
  }

  private frais<T extends { a: number }>(m: Map<string, T>, owner: string): T | null {
    const v = m.get(owner);
    if (!v) return null;
    const age = this.now() - v.a;
    if (age >= 0 && age < POMPE_MS) return v;
    m.delete(owner);
    return null;
  }
}
