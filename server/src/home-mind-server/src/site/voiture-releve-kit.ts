/** Pour les essais : un relevé inventé de vingt minutes (site/voiture-releve.ts). */
import { gzipSync } from "node:zlib";

export const T0 = Date.UTC(2026, 10, 12, 9), J = 86_400_000;
const ecarts = (l: Array<number | null>, k = 1) => { let x = 0; return { k, d: l.map((v) => { if (v === null) return null; const y = Math.round(v * k), e = y - x; x = y; return e; }) }; };
export const releve = (o: { id?: number; n?: number; col?: Record<string, Array<number | null>>; codes?: unknown[]; serie?: string } = {}) => {
  const n = o.n ?? 1200, l = (f: (i: number) => number | null) => Array.from({ length: n }, (_, i) => f(i));
  const col = o.col ?? {
    "0D": l((i) => (i < 30 ? 0 : i < 300 ? 50 : 110)), "0C": l((i) => (i < 30 ? 800 : 2000)), "05": l((i) => Math.min(88, 20 + i / 6)),
    "0B": l((i) => (i < 30 ? 99 : i === 700 ? 231 : 150)), "100": l((i) => (i % 10 ? null : 14.1)), "10": l((i) => (i === 700 ? 118.4 : 30)),
  };
  return { v: 1, id: o.id ?? T0, debut: o.id ?? T0, pas: 1000, n, col: Object.fromEntries(Object.entries(col).map(([p, v]) => [p, ecarts(v, p === "100" || p === "10" ? 10 : 1)])), codes: o.codes ?? [], ...(o.serie ? { serie: o.serie } : {}) };
};
export const gz = (x: unknown) => gzipSync(JSON.stringify(x)).toString("base64");
