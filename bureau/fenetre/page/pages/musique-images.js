// Les images de la page « Musique » : elles arrivent par le pont, en octets (jamais une adresse), et sont dessinées dans un
// canvas. Rien n'est gardé hors de la mémoire de la page. Quatre demandes à la fois au plus : les gestes gardent leur place. Une
// image n'est demandée que si elle est à l'écran, ou tout près ; si elle manque, elle est redemandée une fois, un peu plus tard.
//   toile(demande, côté, classe) : un canvas ; peindre(boite) : demande et peint ceux qui attendent ; couleur(canvas) : [r, v, b].
window.IgorPochettes = function (I) {
  "use strict";
  var GENRES = ["image/jpeg", "image/png", "image/webp"], GARDEES = 120, A_LA_FOIS = 4, REDEMANDER_MS = 3000, garde = new Map(), attente = [], partis = 0;
  var LACHEE = { ok: false, erreur: "lachee" };
  function suivant() {
    while (partis < A_LA_FOIS && attente.length) partir(attente.shift());
  }
  function partir(x) { partis++; I.demander("musique_image", x.d).then(function (r) { partis--; x.ok(r); suivant(); }); }
  function demander(d) { return new Promise(function (ok) { attente.push({ d: d, ok: ok }); suivant(); }); }
  function lire(r) {
    if (!r || r.ok !== true || GENRES.indexOf(r.type) < 0 || typeof r.image !== "string" || r.image.length > 1500000) return Promise.resolve(null);
    var octets, i, s;
    try { s = atob(r.image); octets = new Uint8Array(s.length); for (i = 0; i < s.length; i++) octets[i] = s.charCodeAt(i); } catch (e) { return Promise.resolve(null); }
    return createImageBitmap(new Blob([octets], { type: r.type })).catch(function () { return null; });
  }
  function dessiner(c, b) {
    var x = c.getContext("2d"), k = Math.max(c.width / b.width, c.height / b.height), l = b.width * k, h = b.height * k;
    x.clearRect(0, 0, c.width, c.height); x.imageSmoothingQuality = "high"; x.drawImage(b, (c.width - l) / 2, (c.height - h) / 2, l, h);
    c.classList.add("peinte");
    c.dispatchEvent(new Event("peinte"));
  }
  function toile(demande, l, h, classe) {
    var c = I.el("canvas", classe || "");
    c.width = l; c.height = h; c.setAttribute("aria-hidden", "true");
    if (demande) c.dataset.demande = JSON.stringify(demande);
    return c;
  }
  var vues = new IntersectionObserver(function (l) { l.forEach(function (x) { if (x.isIntersecting) { vues.unobserve(x.target); aller(x.target, 0); } }); }, { rootMargin: "300px" });
  function peindre(boite) {
    boite.querySelectorAll("canvas[data-demande]").forEach(function (c) {
      var cle = c.dataset.demande;
      if (c.demandee === cle) return;
      c.demandee = cle;
      if (garde.has(cle)) dessiner(c, garde.get(cle)); else { vues.unobserve(c); vues.observe(c); }
    });
  }
  // `essai` : 1 après un premier échec (le site prépare parfois l'image).
  function aller(c, essai) {
    var cle = c.dataset.demande;
    if (garde.has(cle)) { dessiner(c, garde.get(cle)); return; }
    demander(JSON.parse(cle)).then(function (r) {
      if (r === LACHEE) { c.demandee = ""; if (c.isConnected) peindre(c.parentNode); return; }
      return lire(r).then(function (b) {
        if (!b) { if (!essai) setTimeout(function () { if (c.dataset.demande !== cle) return; if (c.isConnected) aller(c, 1); else c.demandee = ""; }, REDEMANDER_MS); return; }
        if (garde.has(cle)) garde.get(cle).close();
        garde.set(cle, b);
        if (garde.size > GARDEES) { var vieille = garde.keys().next().value; garde.get(vieille).close(); garde.delete(vieille); }
        if (c.dataset.demande === cle) dessiner(c, b);
      });
    });
  }
  // La page change de liste : les images qui attendaient leur tour ne partent plus, sauf celles qui se voient encore (la lecture).
  function lacher() { setTimeout(function () { attente.splice(0).forEach(function (x) { x.ok(LACHEE); }); }, 0); }
  // La couleur vive de la pochette, ramenée à une clarté moyenne : elle teinte le halo, jamais un texte.
  function couleur(c) {
    var o = document.createElement("canvas"), y = o.getContext("2d", { willReadFrequently: true }), d;
    o.width = o.height = 12; y.drawImage(c, 0, 0, 12, 12); d = y.getImageData(0, 0, 12, 12).data;
    // Les teintes voisines se cumulent par douzièmes du cercle ; la plus présente l'emporte, au lieu d'une moyenne qui grise tout.
    var tas = [], i, k;
    for (k = 0; k < 12; k++) tas.push([0, 0, 0, 0]);
    for (i = 0; i + 3 < d.length; i += 4) {
        var r = d[i], v = d[i + 1], b = d[i + 2], haut = Math.max(r, v, b), e = haut - Math.min(r, v, b);
        if (!haut) continue;
        var h = !e ? 0 : haut === r ? ((v - b) / e + 6) % 6 : haut === v ? (b - r) / e + 2 : (r - v) / e + 4;
        var poids = Math.pow(e / haut, 2) * (e / 255) + 0.0005, t = tas[Math.floor(h * 2) % 12];
        t[0] += r * poids; t[1] += v * poids; t[2] += b * poids; t[3] += poids;
    }
    var voisins = function (n) { return [tas[(n + 11) % 12], tas[n], tas[(n + 1) % 12]]; };
    var total = function (n) { return voisins(n).reduce(function (s, x) { return s + x[3]; }, 0); };
    for (k = 0, i = 1; i < 12; i++) if (total(i) > total(k)) k = i;
    var p = total(k) || 1, m = [0, 1, 2].map(function (j) { return voisins(k).reduce(function (s, x) { return s + x[j]; }, 0) / p; }), f = 165 / Math.max(60, m[0], m[1], m[2]);
    return m.map(function (n) { return Math.round(Math.min(255, n * f)); });
  }
  return { toile: toile, peindre: peindre, lacher: lacher, couleur: couleur };
};
