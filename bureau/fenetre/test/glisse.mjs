// Le choix qui glisse (page/glisse.js), essayé dans Chromium avec les VRAIES feuilles de style des trois dossiers de page et des
// rangées inventées : la matière part de l'ancienne place, finit pile sous le nouveau choix, aussi quand la rangée est refaite.
//   node bureau/fenetre/test/glisse.mjs
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright"), PAGE = join(dirname(fileURLToPath(import.meta.url)), "..", "page");
let rate = 0, passe = 0;
const check = (quoi, ok, detail) => { if (ok) passe++; else rate++; console.log((ok ? "  ok   " : "  RATÉ ") + quoi + (ok ? "" : "  →  " + JSON.stringify(detail))); };
const navigateur = await chromium.launch();
const CAS = [["les pages, une rangée d'onglets", ["pages/commun.css"], "", "class='seg'"], ["Maison, une rangée d'onglets", ["style.css"], "", "class='seg'"],
  ["le terminal, ses onglets", ["pages/commun.css", "pages/homelab.css", "pages/homelab-terminal.css"], "hT", "class='ongs'"],
  ["Musique, ses sections", ["pages/commun.css", "pages/musique.css"], "mu", "class='mu-sections'"], ["Explorer, l'échelle", ["explorer/explorer.css"], "", "id='echelles'"],
  ["Explorer, les trajets", ["explorer/explorer.css"], "", "class='modes'", true], ["Explorer, les familles", ["explorer/explorer.css"], "", "id='familles' style='--k: 226, 169, 74'", true]];
async function monter(css, autour, rangee, calme) {
  const page = await (await navigateur.newContext({ reducedMotion: calme ? "reduce" : "no-preference" })).newPage();
  const boutons = (i) => ["Un", "Deuxième", "Trois"].map((t, k) => `<button class="${rangee.includes("mu-") ? "mu-s " : ""}${k === i ? "on" : ""}">${t}</button>`).join("");
  await page.setContent(`<body><div class="${autour}" style="padding:40px;width:700px;height:300px;position:relative"><div ${rangee}>${boutons(0)}</div></div></body>`);
  for (const f of css) await page.addStyleTag({ path: join(PAGE, f) });
  await page.addScriptTag({ path: join(PAGE, "glisse.js") });
  await page.evaluate(() => { window.R = () => document.querySelector(".seg, .ongs, .mu-sections, #echelles, .modes, #familles"); R().classList.add("vue"); });
  await page.waitForTimeout(50);
  return page;
}
// La place de la matière du choix, dans la rangée, image par image.
const suivre = (page, geste) => page.evaluate(async (g) => {
  const r = R(), l = [], lire = () => { const on = R().querySelector(".on"), s = getComputedStyle(on, "::before"); return { x: on.offsetLeft + parseFloat(s.left), y: on.offsetTop + parseFloat(s.top), l: parseFloat(s.width), o: parseFloat(s.opacity), fond: s.backgroundImage + s.backgroundColor, bout: [on.offsetLeft, on.offsetTop, on.offsetWidth] }; };
  const depart = lire(), b = r.querySelectorAll("button");
  if (g === "refaite") { const n = r.cloneNode(true); n.children[0].classList.remove("on"); n.children[2].classList.add("on"); r.replaceWith(n); } else { b[0].classList.remove("on"); b[2].classList.add("on"); }
  for (const t0 = performance.now(); performance.now() - t0 < 600;) { await new Promise(requestAnimationFrame); l.push(lire()); }
  return { depart, l, fin: l.at(-1) };
}, geste);
for (const [nom, css, autour, rangee, parait] of CAS) for (const geste of ["choix", "refaite"]) {
  const page = await monter(css, autour, rangee), t = await suivre(page, geste), v = rangee.includes("sections") ? "y" : "x";
  const entre = parait ? t.l.some((p) => p.o > 0 && p.o < 1) : t.l.some((p) => p[v] > t.depart[v] + 2 && p[v] < t.fin[v] - 2);
  check(`${nom} (${geste === "choix" ? "le choix change" : "la rangée est refaite"}) : ${parait ? "le choix paraît en fondu" : "le choix glisse"} et finit sous son mot`,
    entre && t.fin.o === 1 && t.fin.x === t.fin.bout[0] && t.fin.y === t.fin.bout[1] && Math.abs(t.fin.l - t.fin.bout[2]) < 1 && t.fin.fond !== "nonergba(0, 0, 0, 0)", { depart: t.depart, un: t.l[4], fin: t.fin });
  await page.close();
}
const calme = await monter(["pages/commun.css"], "", "class='seg'", true), t = await suivre(calme, "choix");
check("animations réduites : le choix change d'un coup", t.l.every((p) => p.x === t.fin.x), t.l.slice(0, 5));
const multiple = await monter(["pages/commun.css"], "", "class='seg'");
check("plusieurs choix à la fois : rien ne glisse", await multiple.evaluate(async () => { R().children[2].classList.add("on"); await new Promise(requestAnimationFrame); return document.getAnimations().filter((a) => a.effect.pseudoElement).length === 0; }));
await navigateur.close();
console.log(rate ? "\n" + rate + " essai(s) RATÉ(S)." : "\nTout passe : " + passe + " essais.");
process.exit(rate ? 1 : 0);
