// Homelab, l'onglet « Règles » : quel réseau peut joindre lequel, et ce que le pare-feu a refusé. Un doute se dit : « Non connu ».
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat;
  var MOTS = { tout: "Autorisé, tous les ports", partie: "Autorisé en partie", bloque: "Bloqué", inconnu: "Règles non lues" }, COURTS = { tout: "autorisé", partie: "en partie", bloque: "bloqué", inconnu: "non connu" }, CLASSES = { tout: "tout", partie: "lim", bloque: "", inconnu: "flou" };
  function matrice() { var m = etat.matrice; return m && m.etat === "ok" && H.liste(m.zones).length ? m : null; }
  function nom(id) { var z = id === "internet" ? null : H.trouver(matrice().zones, function (x) { return x.id === id; }); return z ? z.nom : "Internet"; }
  function laCase(de, vers) { return H.trouver(matrice().cases, function (c) { return c.de === de && c.vers === vers; }) || { etat: "inconnu", detail: [], refus: 0 }; }

  function tableau(m) {
    var distants = {}, tete = el("tr", null, null, [el("th")]), corps = el("tbody"), flou = false, refus = false;
    H.liste(etat.h.zones).forEach(function (z) { if (z.distant) distants[z.id] = true; });
    var cols = m.zones.filter(function (z) { return !distants[z.id] && z.distant !== true; }).concat([{ id: "internet", nom: "Internet" }]);
    cols.forEach(function (c) { var th = el("th", null, null, [el("span", null, c.nom)]); th.scope = "col"; th.dataset.vers = c.id; tete.appendChild(th); });
    m.zones.forEach(function (z) {
      var th = el("th", null, z.nom), tr = el("tr", null, null, [th]); th.scope = "row"; th.dataset.de = z.id;
      cols.forEach(function (c) {
        if (c.id === z.id) return void tr.appendChild(el("td", "soi"));
        var x = laCase(z.id, c.id), id = "r:" + z.id + ">" + c.id, b = H.clic(el("button", [CLASSES[x.etat] || "", x.refus ? "refus" : "", etat.choix === id ? "on" : ""].filter(Boolean).join(" "), x.refus ? H.fr(x.refus, 0) : x.etat === "inconnu" ? "?" : ""), function () { H.choisir(id); });
        flou = flou || x.etat === "inconnu"; refus = refus || x.refus > 0;
        b.dataset.de = z.id; b.dataset.vers = c.id; b.setAttribute("aria-label", z.nom + " vers " + c.nom + " : " + (COURTS[x.etat] || COURTS.inconnu) + (x.refus ? ", " + H.pluriel(x.refus, "connexion refusée") : ""));
        tr.appendChild(el("td", null, null, [H.cle(b, id)]));
      });
      corps.appendChild(tr);
    });
    var legende = [["tout", "Autorisé"], ["lim", "En partie"], ["", "Bloqué"], flou ? ["flou", "Non connu"] : null, refus ? ["refus", "Connexions refusées, 24 heures"] : null].filter(Boolean);
    return [H.cle(el("div", "mw", null, [el("table", null, null, [el("thead", null, null, [tete]), corps])]), "mw"), el("div", "lgm", null, legende.map(function (x) { return el("span", null, null, [el("i", x[0]), document.createTextNode(x[1])]); }))];
  }

  // Ce que le pare-feu a refusé, et ce qu'on y allume : les fiches de droite.
  function opnsense() { var e = H.routeurElement(); return e ? H.boutonWeb(e, "OPNsense") : null; }
  H.ficheRefus = function () {
    var r = etat.r, l = r ? H.liste(r.refuses) : [];
    return H.tete("Connexions refusées").concat(H.corps(l.length ? l.map(function (x) { return H.l(x.de + " vers " + x.vers, H.liste(x.ports).concat(H.liste(x.regles)).join(", "), H.fr(x.fois, 0), "amb"); }) : [el("p", "dx", !r ? "Chargement" : r.etat === "ok" ? "Aucune connexion refusée" : r.etat === "nonlu" ? "Connexions non lues" : "OPNsense hors ligne")], [opnsense(), H.b("Voir les règles", function () { H.choisir("regles"); }, "", "regles")]));
  };
  H.ficheRegles = function () {
    var l = [], r = etat.r ? H.liste(etat.r.regles) : [];
    ["Règles", "Redirections", "Services", "Autres réglages"].forEach(function (g) {
      var x = H.liste(etat.h.parefeu).filter(function (p) { return p.groupe === g; });
      if (x.length) l = l.concat(H.st(g), x.map(function (p) { return H.bascule(p.nom, p); }));
    });
    if (r.length) l.push(H.st("Règles d'automatisation"));
    r.forEach(function (x) { var non = /block|reject/.test(x.action); l.push(H.l(x.nom, [x.interface, x.de + " vers " + x.vers, [x.protocole, x.port].filter(Boolean).join(" ")].filter(Boolean).join(", "), !x.active ? "Arrêtée" : non ? "Bloque" : "Autorise", !x.active ? "" : non ? "rge" : "vert")); });
    return H.tete("Règles du pare-feu").concat(H.corps(l.length ? l : [el("p", "dx", etat.r ? "Aucune règle à montrer" : "Chargement")], [opnsense(), H.b("Voir les connexions refusées", function () { H.choisir("refus"); }, "", "refus")]));
  };
  H.vues.regles = {
    dessiner: function () {
      var m = matrice();
      if (m) return [H.cle(H.carte("mat", [H.tt("Règles entre réseaux")].concat(tableau(m))), "mat")];
      return [H.cle(H.carte("attente", !etat.matrice ? [el("div", null, "Chargement")] : [el("h3", null, "Règles non lues"), el("div", null, etat.matrice.etat === "nonlu" ? "La dernière lecture a échoué." : "OPNsense ne donne pas encore ses règles à Igor."), H.gst([H.b("Voir les règles", function () { H.choisir("regles"); }, "", "vr"), H.b("Voir les connexions refusées", function () { H.choisir("refus"); }, "", "vx")])]), "sans")];
    },
    fiche: function (id) {
      if (!matrice()) return null;
      var i = id.indexOf(">"), de = id.slice(0, i), vers = id.slice(i + 1), c = laCase(de, vers), l = H.liste(c.detail).map(function (t) { return H.long(t, "exception"); }), zones = {};
      if (c.refus) l.push(H.l("Connexions refusées", "24 heures", H.fr(c.refus, 0), "amb"));
      // Les connexions refusées dont on connaît les deux bouts.
      H.liste(etat.h.elements).forEach(function (e) { zones["$" + e.nom] = e.zone; });
      var vues = etat.r ? H.liste(etat.r.refuses).filter(function (x) { return zones["$" + x.de] === de && (vers === "internet" ? !zones["$" + x.vers] : zones["$" + x.vers] === vers); }) : [];
      if (vues.length) l = l.concat(H.st(vues.length > 1 ? "Dernières connexions refusées" : "Dernière connexion refusée"), vues.slice(0, 10).map(function (x) { var p = H.liste(x.ports); return H.l(x.de, "vers " + x.vers + (p.length ? ", " + (/^\d/.test(p[0]) ? "port " : "") + p.join(", ") : ""), H.num(x.a) !== null ? H.heure(x.a) : x.fois > 1 ? H.fr(x.fois, 0) + " fois" : ""); }));
      return H.tete(nom(de) + " vers " + nom(vers), MOTS[c.etat] || MOTS.inconnu).concat(H.corps(l, [H.b("Ouvrir les règles", function () { H.choisir("regles"); }, "cl2", "or")]));
    },
  };
})();
