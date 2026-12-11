/**
 * La fusion à trois d'une note libre (conception « notes », § 4) : la version de départ d'un appareil,
 * la sienne, et celle du cœur, ligne par ligne (l'algorithme de diff3 : des lignes « stables », présentes
 * dans les trois, et entre elles des morceaux). Un morceau changé d'un seul côté est pris ; changé pareil
 * des deux côtés aussi ; changé autrement des deux côtés : conflit, et l'appelant garde une copie (rien
 * ne se perd). Au-delà de `FUSION_CASES_MAX` comparaisons, conflit plutôt qu'une fusion approximative.
 */

/** Le plus grand produit (lignes × lignes) comparé ; au-delà, conflit. */
export const FUSION_CASES_MAX = 4_000_000;

export type Fusion = { ok: true; texte: string } | { ok: false };

/** Pour chaque ligne de `a`, l'indice de la ligne de `b` qui lui correspond dans une plus longue sous-suite commune, ou -1. */
function correspondances(a: string[], b: string[]): Int32Array {
  const n = a.length, m = b.length;
  const t = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i * (m + 1) + j] = a[i] === b[j] ? t[(i + 1) * (m + 1) + j + 1] + 1 : Math.max(t[(i + 1) * (m + 1) + j], t[i * (m + 1) + j + 1]);
    }
  }
  const r = new Int32Array(n).fill(-1);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      r[i] = j;
      i++;
      j++;
    } else if (t[(i + 1) * (m + 1) + j] >= t[i * (m + 1) + j + 1]) i++;
    else j++;
  }
  return r;
}

const egaux = (x: string[], y: string[]) => x.length === y.length && x.every((v, i) => v === y[i]);

export function fusionner(base: string, mien: string, sien: string): Fusion {
  if (mien === sien) return { ok: true, texte: mien };
  if (mien === base) return { ok: true, texte: sien };
  if (sien === base) return { ok: true, texte: mien };
  const o = base.split("\n"), a = mien.split("\n"), b = sien.split("\n");
  if (o.length * Math.max(a.length, b.length) > FUSION_CASES_MAX) return { ok: false };
  const ma = correspondances(o, a), mb = correspondances(o, b);
  const sortie: string[] = [];
  let io = 0, ia = 0, ib = 0;
  while (true) {
    // La prochaine ligne de départ présente des deux côtés.
    let s = io;
    while (s < o.length && !(ma[s] >= ia && mb[s] >= ib)) s++;
    if (s === io && s < o.length && ma[s] === ia && mb[s] === ib) {
      sortie.push(o[s]);
      io++;
      ia++;
      ib++;
      continue;
    }
    const fo = s, fa = s < o.length ? ma[s] : a.length, fb = s < o.length ? mb[s] : b.length;
    const co = o.slice(io, fo), ca = a.slice(ia, fa), cb = b.slice(ib, fb);
    if (egaux(ca, co)) sortie.push(...cb);
    else if (egaux(cb, co) || egaux(ca, cb)) sortie.push(...ca);
    else return { ok: false };
    if (s >= o.length) break;
    io = fo;
    ia = fa;
    ib = fb;
  }
  return { ok: true, texte: sortie.join("\n") };
}
