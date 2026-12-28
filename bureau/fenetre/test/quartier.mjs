// Un quartier INVENTÉ, dans la forme que rend le service (igor_bureau/fond.py) : pour les essais et les captures.
export function quartier(rayon, avecNoms) {
  let graine = 7; const hasard = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  const f = { rayon, eau: [], vert: [], bati: [], routes: [] }, pas = 90, n = Math.ceil(rayon / pas);
  const tourne = (x, y) => [Math.round(x * .94 - y * .34 + 12 * Math.sin(y / 170)), Math.round(x * .34 + y * .94 + 12 * Math.sin(x / 210))];
  const rue = (c, points, nom) => f.routes.push({ c, p: points.flatMap(([x, y]) => tourne(x, y)), ...(avecNoms && nom ? { n: nom } : {}) });
  const NOMS = ["Rue des Inventions", "Avenue Imaginaire", "Rue du Banc d'essai", "Allée Fictive", "Rue Sans Nom", "Boulevard Supposé"];
  for (let i = -n; i <= n; i++) {
    const large = i % 4 === 0 ? 1 : 2, l = []; for (let y = -rayon; y <= rayon; y += 45) l.push([i * pas + 30, y]);
    rue(large, l, NOMS[(i + 60) % 6]); rue(large, l.map(([x, y]) => [y, x + 15]), NOMS[(i + 63) % 6] + " prolongée");
  }
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const x0 = i * pas + 38, y0 = j * pas + 53;
    if ((i + 2 * j + 70) % 9 === 0) { f.vert.push([[[x0, y0], [x0 + 74, y0], [x0 + 74, y0 + 74], [x0, y0 + 74]].flatMap(([x, y]) => tourne(x, y))]); continue; }
    for (let k = 0; k < 9; k++) { if (k === 4) continue; const x = x0 + (k % 3) * 25 + 2, y = y0 + Math.floor(k / 3) * 25 + 2, l = 14 + 8 * hasard(), h = 14 + 8 * hasard(); f.bati.push([[[x, y], [x + l, y], [x + l, y + h], [x, y + h]].flatMap(([a, b]) => tourne(a, b))]); }
  }
  const rive = []; for (let x = -rayon; x <= rayon; x += 40) rive.push([x, 230 + 30 * Math.sin(x / 120)]);
  f.eau.push([[...rive, ...rive.slice().reverse().map(([x, y]) => [x, y + 70])].flatMap(([x, y]) => [Math.round(x), Math.round(y)])]);
  return f;
}
