/**
 * Le relevé d'un trajet (croquis 245 ; conception `architecture/2026-12-31-voiture-et-garage.md` dans l'atelier) : le
 * format que l'autoradio envoie, le résumé qu'on en tire, et ce qui dérive d'un trajet à l'autre. Pur : ni réseau, ni
 * disque. Même format que `ReleveVoiture.kt` dans l'application.
 */
import { gunzipSync } from "node:zlib";
import { z } from "zod";

export const RELEVE_PAS_MS = 1000;
export const RELEVE_LIGNES_MAX = 43_200;
const OUVERT_MAX = 6 * 1024 * 1024;
const CONTROLE = /[\u0000-\u001F\u007F-\u009F]/;

const heure = z.number().int().min(1).max(1e13);
const pid = z.string().regex(/^[0-9A-F]{2,4}$/);
const codeSchema = z.object({
  a: heure, code: z.string().regex(/^[PCBU][0-9A-F]{4}$/), description: z.string().max(200).refine((s) => !CONTROLE.test(s)), attente: z.boolean(),
  figee: z.record(pid, z.number().min(-1e6).max(1e6)).refine((f) => Object.keys(f).length <= 16).optional(),
}).strict();
const colonne = z.object({ k: z.number().int().min(1).max(1000), d: z.array(z.number().int().min(-1e7).max(1e7).nullable()).max(RELEVE_LIGNES_MAX) }).strict();
const schema = z.object({
  v: z.literal(1), id: heure, debut: heure, pas: z.literal(RELEVE_PAS_MS), n: z.number().int().min(1).max(RELEVE_LIGNES_MAX),
  col: z.record(pid, colonne).refine((c) => Object.keys(c).length <= 16),
  codes: z.array(codeSchema).max(40), serie: z.string().regex(/^[A-HJ-NPR-Z0-9]{17}$/).optional(),
}).strict().refine((r) => Object.values(r.col).every((c) => c.d.length === r.n));

export type CodeVu = z.infer<typeof codeSchema>;
export interface Releve { id: number; debut: number; n: number; col: Record<string, Array<number | null>>; codes: CodeVu[]; serie?: string }

/** Le relevé envoyé (gzip en base64), lu strictement ; undefined s'il est faux, démesuré ou d'un autre trajet. */
export function lireReleve(id: number, gz: string): Releve | undefined {
  try {
    const r = schema.safeParse(JSON.parse(gunzipSync(Buffer.from(gz, "base64"), { maxOutputLength: OUVERT_MAX }).toString("utf8")));
    if (!r.success || r.data.id !== id) return undefined;
    const col: Releve["col"] = {};
    for (const [p, c] of Object.entries(r.data.col)) {
      let x = 0;
      col[p] = c.d.map((e) => (e === null ? null : (x += e) / c.k));
    }
    return { id, debut: r.data.debut, n: r.data.n, col, codes: r.data.codes, ...(r.data.serie ? { serie: r.data.serie } : {}) };
  } catch { return undefined; }
}

export interface ResumeReleve {
  /** Minutes jusqu'à 80 °C, départ à froid seulement. */
  montee: number | null;
  eauMax: number | null;
  /** Tension moteur tournant. */
  charge: number | null;
  /** Bar au-dessus de l'air extérieur, et le régime à cet instant. */
  turboMax: number | null;
  turboRegime: number | null;
  airMax: number | null;
  /** Minutes au-dessus de 60 km/h, moteur chaud. */
  fap: number | null;
}

const arrondi = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;
const centile = (l: number[], q: number): number => { const t = [...l].sort((a, b) => a - b); return t[Math.min(t.length - 1, Math.floor(q * t.length))]; };
const CHAUD = 80, FROID = 40, AIR_KPA = 101;

export function resumeReleve(r: Releve): ResumeReleve {
  const c = (p: string) => r.col[p] ?? [];
  const eau = c("05"), vit = c("0D"), reg = c("0C"), col = c("0B"), volts = c("100"), air = c("10");
  const lus = (l: Array<number | null>): number[] => l.filter((v): v is number => v !== null);
  const maxi = (l: Array<number | null>): number | null => l.reduce<number | null>((m, v) => (v !== null && (m === null || v > m) ? v : m), null);
  const premier = eau.find((v) => v !== null) ?? null;
  const chaud = eau.findIndex((v) => v !== null && v >= CHAUD);
  // La pression de l'air extérieur : celle du collecteur au ralenti, à l'arrêt.
  const ralenti = lus(col.filter((_, i) => vit[i] === 0 && (reg[i] ?? 0) >= 500 && (reg[i] ?? 0) < 1000));
  const dehors = ralenti.length ? centile(ralenti, 0.5) : AIR_KPA;
  const base = dehors >= 80 && dehors <= 105 ? dehors : AIR_KPA;
  const haut = maxi(col);
  const ou = haut === null ? -1 : col.indexOf(haut);
  const charges = lus(volts.filter((_, i) => (reg[i] ?? 0) >= 1000));
  let t = 0;
  const connu = lus(vit).length > 0 && lus(eau).length > 0;
  for (let i = 0; i < r.n; i++) if ((vit[i] ?? 0) > 60 && (eau[i] ?? 0) >= CHAUD) t++;
  const eauMax = maxi(eau), airMax = maxi(air);
  return {
    montee: premier !== null && premier < FROID && chaud >= 0 ? Math.max(1, Math.round((chaud * RELEVE_PAS_MS) / 60_000)) : null,
    eauMax, charge: charges.length ? arrondi(centile(charges, 0.5), 1) : null,
    turboMax: haut === null ? null : arrondi(Math.max(0, haut - base) / 100, 2),
    turboRegime: ou < 0 || reg[ou] == null ? null : Math.round(reg[ou]! / 50) * 50,
    airMax: airMax === null ? null : arrondi(airMax, 1), fap: connu ? Math.floor((t * RELEVE_PAS_MS) / 60_000) : null,
  };
}

export type CleTendance = "demarrage" | "charge" | "montee" | "turbo" | "air";
export interface Point { a: number; v: number }
export interface Tendance { cle: CleTendance; etat: "stable" | "surveiller" | "peu"; ecart: number | null; reference: number | null; valeurs: Point[] }

const JOUR = 86_400_000;
/** Assez de trajets, et assez de temps, pour comparer : sinon rien n'est affirmé. */
const TRAJETS_MIN = 10, ANCIEN_MS = 14 * JOUR, RECENTS = 5, REFERENCE_MAX = 20, RENDUS = 40;
/** Quand signaler : [écart, valeur récente, valeur d'avant]. Des seuils larges : une mesure isolée n'alerte pas. */
const ALERTE: Record<CleTendance, (e: number, v: number, avant: number) => boolean> = {
  demarrage: (e, v) => e <= -0.5 || v < 9.6,
  charge: (e, v) => e <= -0.4 || v < 13.3 || v > 15,
  montee: (e, _v, avant) => e >= 4 && e >= avant * 0.4,
  turbo: (e) => e <= -0.2,
  air: (e, _v, avant) => e <= -avant * 0.15,
};

/** La même mesure d'un trajet à l'autre : les derniers comparés aux plus anciens de l'année. */
export function tendance(cle: CleTendance, points: Point[]): Tendance {
  const l = [...points].sort((x, y) => x.a - y.a);
  const fin = l[l.length - 1]?.a ?? 0;
  const an = l.filter((p) => p.a >= fin - 365 * JOUR);
  const vide: Tendance = { cle, etat: "peu", ecart: null, reference: null, valeurs: an.slice(-RENDUS) };
  // Le turbo et le débit d'air dépendent du pied : on compare les plus hautes valeurs, pas les courantes.
  const plafond = cle === "turbo" || cle === "air";
  const recents = an.slice(-(plafond ? 8 : RECENTS));
  const avant = an.slice(0, -recents.length || undefined).filter((p) => p.a <= fin - ANCIEN_MS).slice(0, REFERENCE_MAX);
  if (an.length < TRAJETS_MIN || avant.length < RECENTS) return vide;
  const q = plafond ? 0.8 : 0.5;
  const v = centile(recents.map((p) => p.v), q), r = centile(avant.map((p) => p.v), q), e = v - r;
  return { ...vide, etat: ALERTE[cle](arrondi(e, 2), v, r) ? "surveiller" : "stable", ecart: arrondi(e, cle === "turbo" ? 2 : 1), reference: avant[Math.floor(avant.length / 2)].a };
}
