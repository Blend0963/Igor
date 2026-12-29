// Les images de la fenêtre « Maison » : la caméra, les pochettes. Elles arrivent par le pont, en octets (jamais une adresse),
// et sont dessinées dans un canvas ; rien n'est gardé hors de la mémoire, tout s'efface avec `vider`.
//   A.images.toile(demande, l, h, classe) : un canvas à peindre ; A.images.peindre(boite) : demande et peint ceux qui attendent.
//   A.images.file(demande) : le pont, deux demandes à la fois au plus (les gestes gardent toujours de la place) ; les états
//   passent avant les images (`lente`). A.images.lacher() : onglet quitté, les images qui attendaient leur tour ne partent plus.
window.IgorImages = function (A) {
  "use strict";
  var GENRES = ["image/jpeg", "image/png", "image/webp"], GARDEES = 60, garde = new Map(), attente = [], partis = 0, tour = 0;
  function suivant() {
    if (partis >= 2 || !attente.length) return;
    var x = attente.shift(), t = tour; partis++;
    A.demander(x.d).then(function (r) { partis--; x.ok(t === tour ? r : { ok: false, erreur: "verrouille" }); suivant(); });
  }
  function file(d, lente) {
    return new Promise(function (ok) {
      var x = { d: d, ok: ok, lente: !!lente }, i = lente ? -1 : attente.findIndex(function (y) { return y.lente; });
      if (i < 0) attente.push(x); else attente.splice(i, 0, x);
      suivant();
    });
  }
  function lacher() { attente.splice(0).forEach(function (x) { x.ok({ ok: false, erreur: "annule" }); }); }
  // Les octets deviennent une image, ou rien : `createImageBitmap` refuse ce qui n'en est pas une.
  function lire(r) {
    if (!r || r.ok !== true || GENRES.indexOf(r.type) < 0 || typeof r.image !== "string" || r.image.length > 1500000) return Promise.resolve(null);
    var t = tour, octets;
    try { var s = atob(r.image), i; octets = new Uint8Array(s.length); for (i = 0; i < s.length; i++) octets[i] = s.charCodeAt(i); } catch (e) { return Promise.resolve(null); }
    return createImageBitmap(new Blob([octets], { type: r.type })).then(function (b) { if (t === tour) return b; b.close(); return null; }, function () { return null; });
  }
  // `entiere` : toute l'image, avec des bords s'il le faut (la caméra) ; sinon elle remplit (une pochette).
  function dessiner(c, b, entiere) {
    var x = c.getContext("2d"), k = Math[entiere ? "min" : "max"](c.width / b.width, c.height / b.height), l = b.width * k, h = b.height * k;
    x.clearRect(0, 0, c.width, c.height); x.imageSmoothingQuality = "high"; x.drawImage(b, (c.width - l) / 2, (c.height - h) / 2, l, h);
  }
  function toile(demande, l, h, classe) {
    var c = document.createElement("canvas");
    c.className = classe || ""; c.width = l; c.height = h; c.setAttribute("aria-hidden", "true");
    if (demande) c.dataset.demande = c.dataset.cle = JSON.stringify(demande);
    return c;
  }
  function peindre(boite) {
    boite.querySelectorAll("canvas[data-demande]").forEach(function (c) {
      var cle = c.dataset.demande;
      if (c.peinte === cle) return;
      c.peinte = cle;
      if (garde.has(cle)) { if (garde.get(cle)) dessiner(c, garde.get(cle)); return; }
      file(JSON.parse(cle), true).then(function (r) { if (r.erreur === "annule" && c.peinte === cle) c.peinte = null; return lire(r); }).then(function (b) {
        // Refusée ou manquante : demandée de nouveau à la prochaine ouverture seulement, pas à chaque dessin.
        if (!b) return;
        garde.set(cle, b);
        if (garde.size > GARDEES) { var vieille = garde.keys().next().value; garde.get(vieille).close(); garde.delete(vieille); }
        if (c.dataset.demande === cle) dessiner(c, b);
      });
    });
  }
  function vider() { tour++; attente.splice(0).forEach(function (x) { x.ok({ ok: false, erreur: "verrouille" }); }); garde.forEach(function (b) { b.close(); }); garde.clear(); }
  return { file: file, lire: lire, dessiner: dessiner, toile: toile, peindre: peindre, lacher: lacher, vider: vider };
};
