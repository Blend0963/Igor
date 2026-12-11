/**
 * Le résumé du téléphone (conception « widget vivant v2 » du 11 décembre 2026, dans l'atelier) :
 *
 *   {v: 1, batterie: 0..100, enCharge: bool, casque: bool, agendaPose: bool,
 *    messages: [{app ≤ 30, de ≤ 40, n: 1..99}] ≤ 5, position?: {lat, lon}}
 *
 * Lu strictement (zod), position arrondie au centième ici. Gardé en mémoire seulement, par appareil,
 * oublié après 2 h ; jamais journalisé, jamais en mémoire longue, jamais à Home Assistant ni à un autre
 * appareil. Vers le modèle de la phrase, seulement « N messages de Prénom » (`phraseMessages`), jamais
 * l'application ni un texte.
 */
import { z } from "zod";
import { centieme } from "../meteo/service.js";

export const RESUME_GARDE_MS = 2 * 3_600_000;
export const RESUME_CORPS_MAX = 4096;
export const RESUME_PAR_MINUTE = 12;

const entier = (min: number, max: number) => z.number().int().min(min).max(max);
export const resumeSchema = z.object({
  v: z.literal(1),
  batterie: entier(0, 100),
  enCharge: z.boolean(),
  casque: z.boolean(),
  agendaPose: z.boolean(),
  messages: z.array(z.object({ app: z.string().max(30), de: z.string().max(40), n: entier(1, 99) }).strict()).max(5),
  position: z.object({
    lat: z.number().finite().min(-90).max(90).transform(centieme),
    lon: z.number().finite().min(-180).max(180).transform(centieme),
  }).strict().optional(),
}).strict();
export type Resume = z.output<typeof resumeSchema>;

/**
 * Un prénom : des lettres, des espaces, des traits d'union, trois mots au plus (le nom d'affichage
 * est choisi par l'expéditeur : pas une phrase) ; sinon undefined (« un proche »).
 */
export function prenomNet(de: string): string | undefined {
  const p = de.normalize("NFC").replace(/\s+/g, " ").trim();
  return p.length >= 1 && p.length <= 40 && /^[\p{L}]+(?:-[\p{L}]+)*(?: [\p{L}]+(?:-[\p{L}]+)*){0,2}$/u.test(p) ? p : undefined;
}

/** « 3 messages de Léa », « 1 message d'un proche ». */
export function ligneMessages(m: { de: string; n: number }): string {
  const p = prenomNet(m.de);
  return `${m.n} message${m.n > 1 ? "s" : ""} ${p ? `de ${p}` : "d'un proche"}`;
}

export function phraseMessages(r: Resume): string[] {
  return r.messages.map(ligneMessages);
}

interface Garde { owner: string; r: Resume; recu: number }

export class ResumesTelephone {
  private readonly parAppareil = new Map<string, Garde>();
  constructor(private readonly now: () => number = Date.now) {}

  poser(appareil: string, owner: string, r: Resume): void {
    this.parAppareil.set(appareil, { owner, r, recu: this.now() });
  }

  /** Le résumé de l'appareil s'il a moins de 2 h et le même propriétaire. */
  de(appareil: string, owner?: string): Resume | undefined {
    const g = this.parAppareil.get(appareil);
    if (!g) return undefined;
    const t = this.now();
    if (t - g.recu >= RESUME_GARDE_MS || t < g.recu || (owner !== undefined && g.owner !== owner)) {
      this.parAppareil.delete(appareil);
      return undefined;
    }
    return g.r;
  }

  /** Oublie ce qui a plus de 2 h, et les appareils qui ne sont plus là. */
  balayer(actifs: ReadonlySet<string>): void {
    const t = this.now();
    for (const [id, g] of this.parAppareil) if (!actifs.has(id) || t - g.recu >= RESUME_GARDE_MS || t < g.recu) this.parAppareil.delete(id);
  }

  taille(): number {
    return this.parAppareil.size;
  }
}
