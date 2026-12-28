// Les graphes, tableaux et questions d'Igor : la lecture (depuis le texte) et le dessin (sur un canevas), SANS page ni
// réseau. Le même fichier sert à la fenêtre des conversations (page web) et au volet (QML, surcouche/services/graphe.js) :
// les deux copies sont identiques, un essai le vérifie (tests/test_graphe.py). Donc : JavaScript simple, aucune variable
// de la page, et seulement ce que les deux canevas savent faire.
// Un graphe : { titre, genre: line|area|bar|stacked|pie, unite, reperes: [texte], series: [{ nom, valeurs: [nombre|null] }] }

var GENRES = ["line", "area", "bar", "stacked", "pie"];
// Ordre fixe, vérifié pour les daltoniens sur le fond des cartes ; la légende nomme toujours les séries.
var TEINTES = ["#c98500", "#199e70", "#e66767", "#3987e5", "#d55181", "#9085e9"];
var POINTS = 200, SERIES = 6;

function court(v, n) { var t = typeof v === "string" ? v : typeof v === "number" && isFinite(v) ? String(v) : ""; t = t.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g, " "); return t.length > n ? t.slice(0, n - 1) + "…" : t; }
function estNombre(v) { return typeof v === "number" && isFinite(v) && Math.abs(v) < 1e15; }

// Le bloc ```chart d'une réponse, ou null si ce n'en est pas un.
function lireGraphe(texte) {
  var b, reperes, series;
  if (texte.length > 20000) return null;
  try { b = JSON.parse(texte); } catch (e) { return null; }
  if (!b || typeof b !== "object" || !Array.isArray(b.labels) || !Array.isArray(b.series)) return null;
  reperes = b.labels.slice(0, POINTS).map(function (x) { return court(x, 60); });
  series = b.series.slice(0, SERIES).filter(function (s) { return s && Array.isArray(s.data); }).map(function (s) {
    return { nom: court(s.name, 40), valeurs: reperes.map(function (_, i) { return estNombre(s.data[i]) ? s.data[i] : null; }) };
  }).filter(function (s) { return s.valeurs.some(function (v) { return v !== null; }); });
  if (!reperes.length || !series.length) return null;
  return { titre: court(b.title, 80), genre: GENRES.indexOf(b.type) >= 0 ? b.type : "bar", unite: court(b.unit, 12), reperes: reperes, series: series };
}

// Le bloc ```sondage d'une réponse : { question, choix: [{ texte, detail }], multiple }, ou null.
function lireSondage(texte) {
  var b, choix;
  if (texte.length > 8000) return null;
  try { b = JSON.parse(texte); } catch (e) { return null; }
  if (!b || typeof b !== "object" || !Array.isArray(b.choix)) return null;
  choix = b.choix.slice(0, 6).map(function (c) { return c && typeof c === "object" ? { texte: court(c.texte, 60), detail: court(c.detail, 80) } : { texte: court(c, 60), detail: "" }; })
    .filter(function (c) { return c.texte.trim(); });
  var question = court(b.question, 200);
  return question.trim() && choix.length >= 2 ? { question: question, choix: choix, multiple: b.multiple === true } : null;
}

// « | a | b | » : les cases d'une ligne de tableau (« \| » est une barre écrite), ou null.
function cellules(ligne) {
  var t = ligne.trim(), r = [], c = "", i;
  if (t.indexOf("|") < 0) return null;
  if (t.charAt(0) === "|") t = t.slice(1);
  if (t.charAt(t.length - 1) === "|" && t.charAt(t.length - 2) !== "\\") t = t.slice(0, -1);
  for (i = 0; i < t.length; i++) {
    if (t.charAt(i) === "\\" && t.charAt(i + 1) === "|") { c += "|"; i++; } else if (t.charAt(i) === "|") { r.push(c.trim()); c = ""; } else c += t.charAt(i);
  }
  r.push(c.trim());
  return r.slice(0, 12);
}
// La ligne « |---|:--:| » sous l'en-tête.
function filet(ligne) { var c = cellules(ligne); return !!c && c.every(function (x) { return /^:?-{1,60}:?$/.test(x); }); }
// Une case qui n'est qu'un nombre se range à droite.
function chiffree(texte) { return texte.length < 24 && /^[-+−]?\d[\d\s.,]*\s*(%|€|°C?|[a-zA-Z/²³]{1,5})?$/.test(texte); }

function ecrire(v, unite) {
  if (v === null || v === undefined) return "–";
  var a = Math.abs(v), t = (a >= 1000 ? Math.round(v) : Math.round(v * 100) / 100).toString().split(".");
  t[0] = t[0].replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
  return t.join(",") + (unite ? (unite.charAt(0) === "°" ? "" : "\u00a0") + unite : "");
}

// De beaux paliers pour l'axe : 1, 2 ou 5 fois une puissance de dix.
function paliers(bas, haut, combien) {
  if (bas === haut) { if (bas > 0) bas = 0; else if (haut < 0) haut = 0; else haut = 1; }
  var brut = (haut - bas) / combien, p = Math.pow(10, Math.floor(Math.log(brut) / Math.LN10)), m = brut / p;
  var pas = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p, r = [], k, d = Math.floor(bas / pas + 1e-9), f = Math.ceil(haut / pas - 1e-9);
  for (k = d; k <= f; k++) r.push(Math.round(k * pas / p * 1000) / 1000 * p);
  return r;
}

function etendue(g) {
  var bas = Infinity, haut = -Infinity;
  if (g.genre === "stacked") g.reperes.forEach(function (_, i) {
    var plus = 0, moins = 0;
    g.series.forEach(function (s) { var v = s.valeurs[i] || 0; if (v > 0) plus += v; else moins += v; });
    bas = Math.min(bas, moins); haut = Math.max(haut, plus);
  });
  else g.series.forEach(function (s) { s.valeurs.forEach(function (v) { if (v !== null) { bas = Math.min(bas, v); haut = Math.max(haut, v); } }); });
  // Une barre ou une aire se mesure depuis zéro ; une courbe, non.
  return g.genre === "line" ? [bas, haut] : [Math.min(0, bas), Math.max(0, haut)];
}

// Une barre du zéro (y0) à sa valeur (y1), le bout arrondi du côté de la valeur seulement.
function barre(c, x, l, y0, y1, rond) {
  var r = rond ? Math.min(4, l / 2, Math.abs(y1 - y0)) : 0, s = y1 < y0 ? 1 : -1;
  c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1 + s * r);
  c.quadraticCurveTo(x, y1, x + r, y1); c.lineTo(x + l - r, y1); c.quadraticCurveTo(x + l, y1, x + l, y1 + s * r);
  c.lineTo(x + l, y0); c.closePath(); c.fill();
}

// Un camembert : les parts positives de la première série.
function parts(g) { return g.series[0].valeurs.map(function (v) { return v !== null && v > 0 ? v : 0; }); }
// Ce que nomme la légende : les parts d'un camembert (six teintes, le reste regroupé), sinon les séries.
function legende(g, i) {
  if (g.genre === "pie") {
    var p = parts(g), total = p.reduce(function (a, b) { return a + b; }, 0) || 1, r = [], reste = 0;
    p.forEach(function (v, k) { if (k < SERIES - 1 || p.length <= SERIES) r.push({ nom: g.reperes[k], teinte: TEINTES[k], v: v }); else reste += v; });
    if (p.length > SERIES) r.push({ nom: "Autres", teinte: TEINTES[SERIES - 1], v: reste });
    return r.map(function (x) { return { nom: x.nom, teinte: x.teinte, part: x.v / total, valeur: ecrire(x.v, g.unite) + " · " + Math.round(100 * x.v / total) + "\u00a0%" }; });
  }
  return g.series.map(function (s, k) { return { nom: s.nom || (g.series.length > 1 ? "Série " + (k + 1) : ""), teinte: TEINTES[k], valeur: i >= 0 ? ecrire(s.valeurs[i], g.unite) : "" }; });
}

// Où tombent les choses, pour une taille donnée (sert au dessin et à savoir quel repère est sous la souris).
function cadre(g, L, H) {
  var e = etendue(g), y = paliers(e[0], e[1], Math.max(2, Math.floor(H / 48))), long = 0;
  y.forEach(function (v) { long = Math.max(long, ecrire(v, "").length); });
  var gauche = Math.min(L * 0.3, 12 + long * 7), pleine = g.genre === "line" || g.genre === "area", n = g.reperes.length;
  var k = { gauche: gauche, droite: L - 8, haut: 8, bas: H - 24, y: y, min: y[0], max: y[y.length - 1], pleine: pleine, n: n };
  k.pas = pleine ? (n > 1 ? (k.droite - gauche - 8) / (n - 1) : 0) : (k.droite - gauche) / n;
  k.x = function (i) { return pleine ? (n > 1 ? gauche + 4 + i * k.pas : (gauche + k.droite) / 2) : gauche + (i + 0.5) * k.pas; };
  k.h = function (v) { return k.bas - (v - k.min) / (k.max - k.min) * (k.bas - k.haut); };
  return k;
}
function sous(g, L, H, x) {
  if (g.genre === "pie" || x < 0 || x > L) return -1;
  var k = cadre(g, L, H);
  if (x < k.gauche - 4) return -1;
  return Math.max(0, Math.min(k.n - 1, k.pleine ? (k.pas ? Math.round((x - k.gauche - 4) / k.pas) : 0) : Math.floor((x - k.gauche) / k.pas)));
}

// c : le contexte 2D ; L, H : la taille ; encre : { texte, grille, police } ; montre : le repère sous la souris, ou -1.
function dessiner(c, L, H, g, encre, montre) {
  c.clearRect(0, 0, L, H);
  if (g.genre === "pie") return camembert(c, L, H, g);
  var k = cadre(g, L, H), i, dernier = -Infinity, S = g.series.length;
  c.lineWidth = 1; c.font = "12px " + encre.police; c.textBaseline = "middle"; c.textAlign = "right";
  k.y.forEach(function (v) {
    var y = Math.round(k.h(v)) + 0.5;
    c.strokeStyle = encre.grille; c.globalAlpha = Math.abs(v) < 1e-12 ? 1 : 0.55; c.beginPath(); c.moveTo(k.gauche, y); c.lineTo(k.droite, y); c.stroke();
    c.globalAlpha = 1; c.fillStyle = encre.texte; c.fillText(ecrire(v, ""), k.gauche - 6, y);
  });
  // Les repères du bas : autant qu'il en tient sans se toucher, jamais penchés.
  c.textAlign = "center";
  for (i = 0; i < k.n; i++) {
    var place = Math.max(56, k.pleine ? 0 : k.pas - 6), mot = g.reperes[i], l = c.measureText(mot).width;
    while (l > place && mot.length > 2) { mot = mot.slice(0, -2) + "…"; l = c.measureText(mot).width; }
    var x = Math.max(l / 2, Math.min(L - l / 2, k.x(i)));
    if (x - l / 2 >= dernier + 8) { c.fillText(mot, x, H - 9); dernier = x + l / 2; }
  }
  if (montre >= 0) {
    c.fillStyle = encre.grille; c.globalAlpha = k.pleine ? 1 : 0.35;
    if (k.pleine) c.fillRect(Math.round(k.x(montre)), k.haut, 1, k.bas - k.haut); else c.fillRect(k.gauche + montre * k.pas, k.haut, k.pas, k.bas - k.haut);
    c.globalAlpha = 1;
  }
  if (g.genre === "stacked") {
    var large = Math.max(1, Math.min(24, k.pas * 0.7));
    for (i = 0; i < k.n; i++) {
      var plus = 0, moins = 0, hautS = -1, basS = -1;
      g.series.forEach(function (s, j) { if (s.valeurs[i] > 0) hautS = j; if (s.valeurs[i] < 0) basS = j; });
      g.series.forEach(function (s, j) {
        var v = s.valeurs[i]; if (!v) return;
        var d = v > 0 ? plus : moins, a = k.h(d), b = k.h(d + v);
        if (d !== 0) a += v > 0 ? -Math.min(2, Math.abs(b - a) / 2) : Math.min(2, Math.abs(b - a) / 2);    // 2 points entre deux morceaux
        c.fillStyle = TEINTES[j]; barre(c, k.x(i) - large / 2, large, a, b, j === (v > 0 ? hautS : basS));
        if (v > 0) plus += v; else moins += v;
      });
    }
  } else if (g.genre === "bar") {
    var un = Math.max(1, Math.min(24, (k.pas * 0.75 - 2 * (S - 1)) / S)), tout = un * S + 2 * (S - 1);
    g.series.forEach(function (s, j) {
      c.fillStyle = TEINTES[j];
      s.valeurs.forEach(function (v, n) { if (v) barre(c, k.x(n) - tout / 2 + j * (un + 2), un, k.h(0), k.h(v), true); });
    });
  } else {
    // Un trou dans les valeurs coupe la courbe : rien n'est inventé. Les aires d'abord, les lignes par-dessus toutes.
    var traces = g.series.map(function (s) {
      var bouts = [], b = null;
      s.valeurs.forEach(function (v, n) { if (v === null) b = null; else { if (!b) bouts.push(b = []); b.push([k.x(n), k.h(v)]); } });
      return bouts;
    });
    if (g.genre === "area") traces.forEach(function (bouts, j) {
      c.fillStyle = TEINTES[j]; c.globalAlpha = 0.12;
      bouts.forEach(function (p) { if (p.length > 1) { ligne(c, p); c.lineTo(p[p.length - 1][0], k.h(0)); c.lineTo(p[0][0], k.h(0)); c.closePath(); c.fill(); } });
      c.globalAlpha = 1;
    });
    c.lineWidth = 2; c.lineJoin = "round"; c.lineCap = "round";
    traces.forEach(function (bouts, j) {
      var v = montre >= 0 ? g.series[j].valeurs[montre] : null;
      c.strokeStyle = c.fillStyle = TEINTES[j];
      bouts.forEach(function (p) { if (p.length > 1) { ligne(c, p); c.stroke(); } else point(c, p[0][0], p[0][1]); });
      if (v !== null) point(c, k.x(montre), k.h(v));
    });
  }
}
function ligne(c, p) { c.beginPath(); c.moveTo(p[0][0], p[0][1]); for (var q = 1; q < p.length; q++) c.lineTo(p[q][0], p[q][1]); }
function point(c, x, y) { c.beginPath(); c.arc(x, y, 4, 0, 2 * Math.PI); c.fill(); }
function camembert(c, L, H, g) {
  var r = Math.min(L, H) / 2 - 4, a = -Math.PI / 2, l = legende(g, -1).filter(function (p) { return p.part > 0; });
  l.forEach(function (p) {
    var ecart = l.length > 1 ? Math.min(1 / r, p.part * Math.PI / 2) : 0, b = a + p.part * 2 * Math.PI;     // 2 points entre deux parts
    c.beginPath(); c.arc(L / 2, H / 2, r, a + ecart, b - ecart, false); c.arc(L / 2, H / 2, r * 0.58, b - ecart, a + ecart, true); c.closePath();
    c.fillStyle = p.teinte; c.fill(); a = b;
  });
}

if (typeof window !== "undefined" && window.Igor) window.Igor.graphe = { lireGraphe: lireGraphe, lireSondage: lireSondage, cellules: cellules, filet: filet, chiffree: chiffree, ecrire: ecrire, legende: legende, sous: sous, dessiner: dessiner };
