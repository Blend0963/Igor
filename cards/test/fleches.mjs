#!/usr/bin/env node
// Les essais des flèches et des voies d'Igor (croquis 78), sans navigateur ni dépendance : node cards/test/fleches.mjs
//
//  1. Les outils partagés (cards/src/shared/fleches.js) : liste fermée des pictogrammes (les mêmes noms que le relais
//     du site et que l'application), dessins dans leur grille, aucun texte reçu dans un SVG, barre des voies jamais
//     plus large que sa place jusqu'à 12 voies.
//  2. La panne de la 0.60.1 : laneSvg, laneEncode et laneDecode appelées par la carte mais supprimées. Dans le
//     fichier livré, toute fonction des familles lane…, fleche…, gps…, car… appelée doit y être définie.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const source = readFileSync(join(here, "..", "src", "shared", "fleches.js"), "utf8");
const F = vm.runInNewContext(source + "\n;({ FLECHES_NOUVEAUX, FLECHES_ANCIENS, flecheLire, flecheCode, flecheSvg, laneEncode, laneDecode, laneBarre, laneSvg })", {});

let n = 0;
function essai(nom, f) {
  try { f(); n += 1; } catch (e) { console.error("ÉCHEC : " + nom + "\n" + (e && e.stack || e)); process.exitCode = 1; }
}

// Les nombres d'un tracé SVG (les drapeaux des arcs compris : 0 ou 1, dans la grille de toute façon).
const nombres = (d) => (d.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
const textes = (svg) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

essai("les pictogrammes : les mêmes noms que le relais du site, les anciens toujours lus", () => {
  const ts = readFileSync(join(root, "server", "src", "home-mind-server", "src", "site", "guidage-relais.ts"), "utf8");
  const igor = /PICTOS_IGOR = \[([^\]]*)\]/.exec(ts)[1].match(/"([^"]+)"/g).map((s) => s.slice(1, -1));
  assert.deepEqual([...F.FLECHES_NOUVEAUX], igor);
  assert.equal(F.FLECHES_NOUVEAUX.length, 23);
  for (const p of F.FLECHES_NOUVEAUX) assert.equal(F.flecheLire(p).nom, p);
  for (const [ancien, nouveau] of Object.entries(F.FLECHES_ANCIENS)) {
    assert.equal(F.flecheLire(ancien).nom, nouveau, ancien);
    assert.equal(F.flecheLire("mdi:" + ancien).nom, nouveau, ancien);
  }
  assert.deepEqual({ ...F.flecheLire("rond-point:3:45") }, { nom: "rond-point", rang: 3, angle: 45 });
  assert.deepEqual({ ...F.flecheLire("igor:etape:2") }, { nom: "etape", rang: 2, angle: null });
  assert.deepEqual({ ...F.flecheLire("rond-point:0:-90") }, { nom: "rond-point", rang: null, angle: -90 });
  assert.deepEqual({ ...F.flecheLire("rond-point:13:400") }, { nom: "rond-point", rang: null, angle: null });
});

essai("ce qui n'est pas une manœuvre n'est rien (et reste une icône de Home Assistant)", () => {
  for (const c of ["mdi:map-search", "", null, undefined, "<script>", "tout-droit\"", "tout-droit;x", "javascript:alert(1)", "rond-point:3:45:1",
    "Rond-point", "tout_droit", "constructor", "__proto__", "hasOwnProperty", "toString", "tout-droit ", "rond-point:3:4500"]) {
    assert.equal(F.flecheLire(c), null, String(c));
    assert.equal(F.flecheSvg(c), "", String(c));
  }
});

essai("flecheCode : le contraire de flecheLire", () => {
  assert.equal(F.flecheCode("sortie-droite"), "sortie-droite");
  assert.equal(F.flecheCode("rond-point", 3, 44.6), "rond-point:3:45");
  assert.equal(F.flecheCode("rond-point", null, -90), "rond-point:0:-90");
  assert.equal(F.flecheCode("etape", 2), "etape:2");
  assert.equal(F.flecheCode("mdi:arrow-right-top"), "tourner-droite");
  assert.equal(F.flecheCode("n'importe quoi", 99, 9999), "tout-droit");
  for (const [r, a] of [[3, 45], [null, -90], [12, 360], [1, null]]) {
    const l = F.flecheLire(F.flecheCode("rond-point", r, a));
    assert.equal(l.rang, r); assert.equal(l.angle, a);
  }
});

essai("chaque dessin tient dans sa grille de 48, le seul texte est un nombre", () => {
  const codes = [...F.FLECHES_NOUVEAUX, ...Object.keys(F.FLECHES_ANCIENS)];
  for (let r = 1; r <= 12; r++) for (const a of [null, -170, -90, -45, 0, 30, 90, 135, 180, 360]) codes.push(F.flecheCode("rond-point", r, a));
  for (let r = 1; r <= 12; r++) codes.push("etape:" + r);
  for (const c of codes) for (const taille of [22, 48]) {
    const svg = F.flecheSvg(c, { taille });
    assert.ok(svg.startsWith('<svg class="fleche" viewBox="0 0 48 48"'), c);
    for (const m of svg.matchAll(/ d="([^"]*)"/g)) for (const v of nombres(m[1])) assert.ok(v >= -0.5 && v <= 48.5, c + " : " + v);
    // La pastille du rond-point est la seule à déborder de la grille (au coin haut-droit).
    for (const m of svg.replace(/<circle class="pastille"[^>]*>/g, "").matchAll(/ c[xy]="([^"]*)"/g)) assert.ok(Number(m[1]) >= 0 && Number(m[1]) <= 48, c);
    for (const t of textes(svg)) assert.match(t, /^\d{1,2}$/, c);
    assert.ok(!/on\w+=|<script|javascript:/i.test(svg), c);
  }
  // « À gauche » est le miroir de « à droite ».
  assert.match(F.flecheSvg("tourner-gauche"), /matrix\(-1 0 0 1 48 0\)/);
  assert.doesNotMatch(F.flecheSvg("tourner-droite"), /matrix/);
  // Le numéro du rond-point dans sa pastille, en grand comme en petit.
  assert.deepEqual(textes(F.flecheSvg("rond-point:4:90")), ["4"]);
  assert.deepEqual(textes(F.flecheSvg("rond-point:4:90", { taille: 22 })), ["4"]);
});

essai("la couleur : seulement une couleur du code ou « currentColor », jamais un texte reçu", () => {
  assert.match(F.flecheSvg("tout-droit", { couleur: "#E2A94A" }), /fill:#E2A94A/);
  const svg = F.flecheSvg("tout-droit", { couleur: "red;}</style><script>", fond: "\"><script>" });
  assert.ok(!svg.includes("<script>") && !svg.includes("red;"));
  assert.match(svg, /fill:currentColor/);
  // L'arrivée est verte, l'étape violette, quelle que soit la couleur demandée.
  assert.match(F.flecheSvg("arrivee-droite", { couleur: "#E2A94A" }), /fill:#5CC28F/);
  assert.match(F.flecheSvg("etape:2"), /fill:#B48CE0/);
});

essai("le code des voies : toutes les lettres, le sens à suivre, 12 voies au plus, rien d'autre", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(F.laneDecode("ls*l,s,sr,ul*u,sd*s"))),
    [{ dirs: ["l", "s"], go: "l" }, { dirs: ["s"], go: "" }, { dirs: ["s", "r"], go: "" }, { dirs: ["u", "l"], go: "u" }, { dirs: ["s", "d"], go: "s" }]);
  assert.deepEqual(JSON.parse(JSON.stringify(F.laneDecode("s*r"))), [{ dirs: ["s", "r"], go: "r" }]);
  assert.deepEqual(JSON.parse(JSON.stringify(F.laneDecode("<img src=x onerror=alert(1)>"))), [{ dirs: ["s", "r", "c", "a", "l"], go: "" }]);
  assert.deepEqual(JSON.parse(JSON.stringify(F.laneDecode("xyz*q"))), [{ dirs: ["s"], go: "" }]);
  assert.equal(F.laneDecode(Array(20).fill("s").join(",")).length, 12);
  assert.equal(F.laneDecode("").length, 0); assert.equal(F.laneDecode(null).length, 0);
  const tt = [{ dirs: ["STRAIGHT"], follow: "" }, { dirs: ["STRAIGHT", "RIGHT"], follow: "RIGHT" }, { dirs: ["LEFT_U_TURN"], follow: "" }];
  assert.equal(F.laneEncode(tt), "s,sr*r,u");
  assert.equal(F.laneEncode(Array(15).fill({ dirs: ["STRAIGHT"] })).split(",").length, 12);
  assert.equal(F.laneSvg(F.laneDecode("<script>")).includes("<script"), false);
});

essai("la barre des voies ne dépasse jamais sa place, jusqu'à 12 voies ; les conseillées sont toujours montrées", () => {
  for (let k = 1; k <= 12; k++) for (const place of [100, 160, 224, 349, 600]) for (const cm of [undefined, 24]) {
    const code = Array.from({ length: k }, (_, i) => (i === k - 1 ? "sr*r" : i === k - 2 ? "s*s" : "s")).join(",");
    const lanes = F.laneDecode(code), B = F.laneBarre(lanes, place, cm), svg = F.laneSvg(lanes, { place, caseMax: cm });
    assert.ok(B.largeur <= place + 1e-6, k + " voies dans " + place + " : " + B.largeur);
    assert.ok(B.w >= 20 && B.w <= (cm || 40), "case " + B.w);
    assert.equal(B.avant + B.voies.length + B.apres, k);
    assert.ok(B.voies.some((l) => l.go), k + " voies dans " + place + " : aucune conseillée montrée");
    assert.equal(Number(/width="([\d.]+)"/.exec(svg)[1]), Math.round(B.largeur * 100) / 100);
    for (const t of textes(svg)) assert.match(t, /^(‹ \d+|\d+ ›)$/);
  }
  assert.equal(F.laneBarre(F.laneDecode("s,s,sr*r"), 224).w, 40);
  assert.equal(F.laneBarre(F.laneDecode("s,s,sr*r"), 224).h, 48);
  assert.equal(F.laneBarre(F.laneDecode("l,s,s,sr*r,r*r"), 224).w, 40);
  assert.equal(F.laneBarre(F.laneDecode("s,s,sr*r"), 224, 24).w, 24);
  assert.equal(F.laneSvg([]), "");
});

// Les points d'une forme pleine (rien que des droites, voir flecheForme) ; la tête : coin, pointe, coin.
const pts = (d) => d.slice(1, -1).split("L").map((q) => q.split(" ").map(Number));
const tete = (d) => { const p = pts(d), m = (p.length - 3) / 2; return [p[m], p[m + 1], p[m + 2]]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mil = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const chemins = (svg) => [...svg.matchAll(/<path d="(M[^"]*Z)" style="fill:/g)].map((m) => m[1]);

essai("croquis 85 : une flèche est une seule forme fermée et opaque, tête 13 × 19, trait 6,5", () => {
  for (const c of ["tout-droit", "leger-droite", "tourner-gauche", "fort-droite", "demi-tour", "sortie-droite", "insertion-gauche", "fourche-droite", "fin-de-voie", "peage", "depart"]) {
    const svg = F.flecheSvg(c), d = chemins(svg).filter((x) => !/C/.test(x));
    assert.equal(d.length, 1, c);
    assert.equal((d[0].match(/M/g) || []).length, 1, c);
    assert.ok(!/[QCAHV]/.test(d[0]), c);
    const [g, p, dr] = tete(d[0]);
    assert.ok(Math.abs(dist(g, dr) - 19) < 0.05, c + " : largeur " + dist(g, dr));
    assert.ok(Math.abs(dist(p, mil(g, dr)) - 13) < 0.05, c + " : longueur " + dist(p, mil(g, dr)));
    const q = pts(d[0]);
    assert.ok(Math.abs(dist(q[0], q[q.length - 1]) - 6.5) < 0.05, c + " : trait");
    for (const [x, y] of q) assert.ok(x >= 0 && x <= 48 && y >= 0 && y <= 48, c);
    assert.ok(!/opacity/.test(svg), c);
  }
});

essai("croquis 85 : le numéro du rond-point n'est jamais sous le trait", () => {
  for (const taille of [22, 48]) for (let r = 1; r <= 9; r++) for (const a of [null, -170, -135, -90, -45, 0, 20, 30, 45, 60, 90, 135, 170, 180]) {
    const svg = F.flecheSvg(F.flecheCode("rond-point", r, a), { taille });
    const c = [...svg.matchAll(/<circle class="pastille" cx="([^"]*)" cy="([^"]*)" r="([^"]*)" style/g)][0];
    assert.ok(c, r + " " + a);
    const cx = Number(c[1]), cy = Number(c[2]), R = Number(c[3]);
    for (const d of chemins(svg)) for (const q of pts(d)) assert.ok(dist(q, [cx, cy]) > R + 2, taille + " " + r + " " + a + " : " + q);
    // La pastille est peinte après la flèche (par-dessus).
    assert.ok(svg.lastIndexOf("pastille") > svg.lastIndexOf("<path"), r + " " + a);
  }
});

essai("croquis 85 : les voies, formes pleines 8 × 14 dans 32 × 36, vrai bras horizontal, couleurs opaques", () => {
  const svg = F.laneSvg(F.laneDecode("l,s,sr*r,r*r"), { place: 224 });
  assert.ok(!/opacity/.test(svg));
  assert.match(svg, /fill="#2B3C3D"/);
  assert.match(svg, /fill:#77716A/);
  const d = chemins(svg);
  assert.equal(d.length, 1 + 1 + 2 + 1);
  for (const x of d) {
    const [g, p, dr] = tete(x);
    assert.ok(Math.abs(dist(g, dr) - 14) < 0.05 && Math.abs(dist(p, mil(g, dr)) - 8) < 0.05);
    for (const [px, py] of pts(x)) assert.ok(px >= 0 && px <= 32 && py >= 0 && py <= 36);
  }
  // « À droite » : la tête regarde à droite, loin du trait montant (x = 16).
  const r = chemins(F.laneSvg(F.laneDecode("r*r"), { place: 224 }))[0], [g, p, dr] = tete(r);
  assert.ok(Math.abs(g[0] - dr[0]) < 0.05 && Math.abs(p[1] - mil(g, dr)[1]) < 0.05 && p[0] - 16 >= 14);
});

essai("la panne de la 0.60.1 : toute fonction lane…, fleche…, gps…, car… appelée est définie dans le fichier livré", () => {
  // Sans les lignes de commentaire ; une méthode (« carCheck(force) { ») n'est pas une fonction libre.
  const wall = readFileSync(join(root, "nives", "rootfs", "opt", "nives", "frontend", "igor-wall.js"), "utf8").replace(/^\s*\/\/.*$/gm, "");
  const methode = (f) => new RegExp("^" + f + "\\s*\\([\\w$,\\s]*\\)\\s*\\{");
  const appelees = new Set([...wall.matchAll(/(?<![\w.$])((?:lane|fleche|gps|car)[A-Z]\w*)\s*\(/g)]
    .filter((m) => !methode(m[1]).test(wall.slice(m.index, m.index + 200))).map((m) => m[1]));
  const manquent = [...appelees].filter((f) => !new RegExp("(?:function\\s+" + f + "\\s*\\(|(?:var|let|const)\\s+(?:[\\w$]+\\s*=[^;]*?,\\s*)*" + f + "\\s*=|[,{]\\s*" + f + "\\s*=)").test(wall));
  assert.deepEqual(manquent, []);
  for (const f of ["laneSvg", "laneEncode", "laneDecode", "flecheSvg", "flechePose"]) assert.ok(appelees.has(f), f + " n'est plus appelée : l'essai ne garde plus rien");
});

if (!process.exitCode) console.log("fleches.mjs : " + n + " essais réussis.");
