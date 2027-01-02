/* La colonne de gauche de l'administration (croquis 249), et ce que ses pages partagent. Tout passe par textContent. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var DESSINS = {
    etat: "M3 12h4l2.500-6 4 12 2.500-6h5",
    appareils: "M7 3h10v18H7zM11 18h2",
    cles: "M12 15a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM11 12l8-8M16 7l3 3",
    reglages: "M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
    maj: "M12 16V5M7.500 9.500L12 5l4.500 4.500M5 20h14",
    journaux: "M6 4h12v16H6zM9 9h6M9 13h6M9 17h3",
    maison: "M4 11l8-7 8 7v9h-5v-5H9v5H4z",
    tablette: "M3 5h18v14H3z", voiture: "M4 15l2-6h12l2 6v4H4zM7 19v2M17 19v2M4 15h16", ordinateur: "M5 6h14v10H5zM2 20h20",
    mur: "M4 5h16v11H4zM9 20h6",
    attention: "M12 4l9 16H3zM12 10v4M12 17v.5",
  };
  var PAGES = [["etat", "État", "/site/"], ["appareils", "Appareils", "/site/appareils"], ["cles", "Clés des services", "/site/cles"],
    ["reglages", "Réglages", "/site/reglages"], ["maj", "Mises à jour", "/site/maj"], ["journaux", "Journaux", "/site/journaux"]];

  function el(tag, cls, parent, texte) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (texte != null) n.textContent = texte;
    if (parent) parent.appendChild(n);
    return n;
  }
  function dessin(nom, parent) {
    var s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
    p.setAttribute("d", DESSINS[nom] || DESSINS.appareils);
    s.appendChild(p); parent.appendChild(s);
    return s;
  }
  function api(methode, chemin, corps) {
    var o = { method: methode, credentials: "same-origin", headers: { "X-Igor-Site": "1" } };
    if (corps !== undefined) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(corps); }
    return fetch("/site/api" + chemin, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (r.ok) return b;
        var e = new Error(r.status === 403 ? "Page réservée à l'administration" : typeof b.error === "string" && b.error ? b.error.charAt(0).toUpperCase() + b.error.slice(1) : "Demande refusée (" + r.status + ")");
        e.status = r.status;
        throw e;
      });
    }, function () { throw new Error("Igor hors ligne"); });
  }
  /** Une ligne : dessin, nom, détail, et un bouton (ou un lien quand `action` est une adresse). */
  function ligne(parent, icone, nom, detail, bouton, action) {
    var l = el("div", "adm-li", parent); dessin(icone, l);
    var t = el("div", "", l); el("b", "", t, nom); if (detail) el("small", "", t, detail);
    if (bouton) {
      var b = el(typeof action === "string" ? "a" : "button", "adm-b", l, bouton);
      if (typeof action === "string") b.href = action; else { b.type = "button"; b.addEventListener("click", function () { action(b); }); }
    }
    return l;
  }
  function carte(parent, titre, compte) {
    var c = el("section", "adm-ca", parent), h = el("h2", "", c); el("span", "", h, titre); if (compte != null) el("span", "", h, compte);
    return c;
  }
  function duree(ms) {
    var m = Math.max(0, Math.round(ms / 60000));
    if (m < 60) return m + " min";
    var h = Math.round(m / 60);
    return h < 48 ? h + " h" : Math.round(h / 24) + " jours";
  }
  window.Admin = { el: el, dessin: dessin, api: api, ligne: ligne, carte: carte, duree: duree };

  var page = document.body.getAttribute("data-page");
  var nav = el("nav", "adm-nav"); nav.setAttribute("aria-label", "Administration");
  var lo = el("div", "adm-lo", nav); el("s", "", lo); var tt = el("div", "", lo, "Igor"); el("small", "", tt, "Administration");
  PAGES.forEach(function (p) {
    var a = el("a", p[0] === page ? "on" : "", nav); a.href = p[2]; dessin(p[0], a); el("span", "", a, p[1]);
    if (p[0] === page) a.setAttribute("aria-current", "page");
  });
  el("div", "adm-pied", nav, "Réseau de la maison seulement");
  document.body.appendChild(nav);
  var ici = nav.querySelector(".on"); if (ici && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = ici.offsetLeft - 60;
  if (page === "appareils" && location.hash === "#ajouter") window.addEventListener("load", function () { var c = document.getElementById("name"); if (c) c.focus(); });
  // La page de réglages sert aussi aux clés : son titre suit l'adresse.
  document.addEventListener("DOMContentLoaded", function () {
    if (page !== "cles" && page !== "reglages") return;
    var h = document.querySelector("main h1"), nom = page === "cles" ? "Clés des services" : "Réglages";
    if (h) h.textContent = nom;
    document.title = "Igor · " + nom;
  });
})();
