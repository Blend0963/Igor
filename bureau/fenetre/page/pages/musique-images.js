// Les images de la page « Musique » : elles arrivent par le pont, en octets (jamais une adresse), et sont dessinées dans un
// canvas. Rien n'est gardé hors de la mémoire de la page. Deux demandes à la fois au plus : les gestes gardent leur place.
//   toile(demande, côté, classe) : un canvas ; peindre(boite) : demande et peint ceux qui attendent ; couleur(canvas) : [r, v, b].
window.IgorPochettes = function (I) {
  "use strict";
  var GENRES = ["image/jpeg", "image/png", "image/webp"], GARDEES = 120, garde = new Map(), attente = [], partis = 0;
  function suivant() {
    if (partis >= 2 || !attente.length) return;
    var x = attente.shift(); partis++;
    I.demander("musique_image", x.d).then(function (r) { partis--; x.ok(r); suivant(); });
  }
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
  function peindre(boite) {
    boite.querySelectorAll("canvas[data-demande]").forEach(function (c) {
      var cle = c.dataset.demande;
      if (c.demandee === cle) return;
      c.demandee = cle;
      if (garde.has(cle)) { dessiner(c, garde.get(cle)); return; }
      demander(JSON.parse(cle)).then(lire).then(function (b) {
        if (!b) return;
        if (garde.has(cle)) garde.get(cle).close();
        garde.set(cle, b);
        if (garde.size > GARDEES) { var vieille = garde.keys().next().value; garde.get(vieille).close(); garde.delete(vieille); }
        if (c.dataset.demande === cle) dessiner(c, b);
      });
    });
  }
  // La page change de liste : les images qui attendaient leur tour ne partent plus.
  function lacher() { attente.splice(0).forEach(function (x) { x.ok(null); }); }
  // La couleur vive de la pochette, ramenée à une clarté moyenne : elle teinte le halo, jamais un texte.
  function couleur(c) {
    var p = document.createElement("canvas"), x = p.getContext("2d", { willReadFrequently: true }), t = [0, 0, 0], poids = 0, d, i;
    p.width = p.height = 12; x.drawImage(c, 0, 0, 12, 12); d = x.getImageData(0, 0, 12, 12).data;
    for (i = 0; i < d.length; i += 4) {
      var haut = Math.max(d[i], d[i + 1], d[i + 2]), bas = Math.min(d[i], d[i + 1], d[i + 2]), v = Math.pow((haut - bas) / 255, 2) * (haut / 255) + .002;
      t[0] += d[i] * v; t[1] += d[i + 1] * v; t[2] += d[i + 2] * v; poids += v;
    }
    t = t.map(function (n) { return n / poids; });
    var k = 165 / Math.max(60, t[0], t[1], t[2]);
    return t.map(function (n) { return Math.round(Math.min(255, n * k)); });
  }
  return { toile: toile, peindre: peindre, lacher: lacher, couleur: couleur };
};
