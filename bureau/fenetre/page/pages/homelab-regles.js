// Homelab, l'onglet « Règles » : qui peut joindre qui, les connexions refusées, les réglages du pare-feu. Un doute se dit : « Inconnu ».
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat, dom = H.dom;
  var MOTS = { tout: "Autorisé", partie: "Autorisé en partie", bloque: "Bloqué", inconnu: "Inconnu" };
  function aMatrice() { return !!etat.matrice && etat.matrice.etat === "ok" && etat.matrice.zones.length > 0; }
  function vue() { return etat.regle === "refuses" || etat.regle === "reglages" ? etat.regle : aMatrice() ? "reseaux" : etat.regle === "" && etat.matrice === null ? "reseaux" : "refuses"; }
  function nom(id) { var z = id === "internet" ? null : H.trouver(etat.matrice.zones, function (x) { return x.id === id; }); return z ? z.nom : "Internet"; }
  function laCase(de, vers) { return H.trouver(etat.matrice.cases, function (c) { return c.de === de && c.vers === vers; }) || { de: de, vers: vers, etat: "inconnu", detail: [], refus: 0 }; }

  function matrice() {
    var m = etat.matrice, cols = m.zones.concat([{ id: "internet", nom: "Internet" }]), t = el("table"), tete = el("tr", null, null, [el("th")]), corps = el("tbody"), hauts = {};
    cols.forEach(function (c) { var th = el("th", null, null, [el("span", null, c.nom)]); th.scope = "col"; hauts[c.id] = th; tete.appendChild(th); });
    m.zones.forEach(function (z) {
      var th = el("th", null, z.nom), tr = el("tr", null, null, [th]); th.scope = "row";
      cols.forEach(function (c) {
        if (c.id === z.id) { tr.appendChild(el("td", "soi")); return; }
        var x = laCase(z.id, c.id), id = "r:" + z.id + ">" + c.id, dit = z.nom + " vers " + c.nom + " : " + MOTS[x.etat].toLowerCase() + (x.refus ? ", " + H.pluriel(x.refus, "connexion refusée") : "");
        var b = el("button", x.etat + (x.refus ? " refus" : "") + (etat.choix === id ? " on" : ""), x.refus ? I.nombre(x.refus, 0) : x.etat === "inconnu" ? "?" : "");
        b.type = "button"; b.title = dit; b.setAttribute("aria-label", dit); H.cle(b, id);
        b.addEventListener("click", function () { H.choisir(id); });
        function vise(oui) { th.classList.toggle("vu", oui); hauts[c.id].classList.toggle("vu", oui); }
        b.addEventListener("pointerenter", function () { vise(true); }); b.addEventListener("pointerleave", function () { vise(false); });
        b.addEventListener("focus", function () { vise(true); }); b.addEventListener("blur", function () { vise(false); });
        tr.appendChild(el("td", null, null, [b]));
      });
      corps.appendChild(tr);
    });
    t.appendChild(el("thead", null, null, [tete])); t.appendChild(corps);
    return t;
  }
  function refuses(b) {
    var r = etat.r;
    if (!r) { b.appendChild(I.rien("Chargement")); return; }
    var l = r.refuses.filter(function (x) { return H.contient(etat.q, [x.de, x.vers].concat(x.ports, x.regles)); });
    l.forEach(function (x) { b.appendChild(ligneRefus(x)); });
    if (!l.length) b.appendChild(I.rien(etat.q ? "Aucun résultat" : r.etat === "ok" ? "Aucune connexion refusée" : "OPNsense hors ligne"));
  }
  function ligneRefus(x) { return I.ligne({ nom: x.de + " vers " + x.vers, sous: x.ports.concat(x.regles).join(" · ") || null, droite: el("span", "d ambre", I.nombre(x.fois, 0) + " fois") }); }
  function reglages(b) {
    var h = etat.h, r = etat.r;
    ["Règles", "Redirections", "Services", "Autres réglages"].forEach(function (g) {
      var l = h.parefeu.filter(function (x) { return x.groupe === g && H.contient(etat.q, [x.nom]); });
      if (!l.length) return;
      b.appendChild(el("div", "sous", g)); l.forEach(function (x) { b.appendChild(H.bascule(x.nom, x)); });
    });
    var l = r ? r.regles.filter(function (x) { return H.contient(etat.q, [x.nom, x.de, x.vers, x.interface, x.port]); }) : [];
    if (l.length) b.appendChild(el("div", "sous", "Règles d'automatisation"));
    l.forEach(function (x) {
      var bloque = /block|reject/.test(x.action);
      b.appendChild(I.ligne({ nom: x.nom, sous: [x.interface, x.de + " vers " + x.vers, [x.protocole, x.port].filter(Boolean).join(" ")].filter(Boolean).join(" · "), droite: el("span", "d" + (!x.active ? "" : bloque ? " rge" : " vert"), !x.active ? "Désactivée" : bloque ? "Bloque" : "Autorise") }));
    });
    if (!b.firstChild) b.appendChild(I.rien(etat.q ? "Aucun résultat" : "Aucune règle"));
  }

  function construire(gauche) {
    var v = vue(), choix = [["refuses", "Refusées"], ["reglages", "Réglages"]], c = I.recherche(function (q) { etat.q = q; H.dessiner(); });
    if (aMatrice() || etat.matrice === null) choix.unshift(["reseaux", "Entre réseaux"]);
    c.champ.value = etat.q; c.hidden = v === "reseaux";
    I.vider(gauche); dom.regle = v; dom.avecMatrice = aMatrice(); dom.vuMatrice = null; dom.champ = v === "reseaux" ? null : c.champ;
    var carte = I.carte(I.segments(choix, v, function (x) { etat.regle = x; etat.q = ""; H.dessiner(); }), [c], "avec-outils mat");
    carte.appendChild(dom.liste = el("div", v === "reseaux" ? "mw" : "defile"));
    if (v === "reseaux") carte.appendChild(el("div", "lgm", null, [["tout", "Autorisé"], ["partie", "En partie"], ["bloque", "Bloqué"], ["inconnu", "Inconnu"], ["refus", "Connexions refusées"]].map(function (x) { return el("span", null, null, [el("i", x[0], x[0] === "inconnu" ? "?" : ""), document.createTextNode(x[1])]); })));
    gauche.appendChild(carte);
  }
  H.vues.regles = {
    construire: construire,
    dessiner: function () {
      if (dom.regle !== vue() || dom.avecMatrice !== aMatrice()) construire(dom.gauche);
      if (dom.regle !== "reseaux") return H.remplir(dom.liste, dom.regle === "refuses" ? refuses : reglages);
      if (!aMatrice()) { I.vider(dom.liste).appendChild(I.rien("Chargement")); return; }
      var x = dom.liste.scrollLeft, y = dom.liste.scrollTop;
      I.vider(dom.liste).appendChild(matrice()); dom.liste.scrollLeft = x; dom.liste.scrollTop = y;
    },
    fiche: function (id) {
      if (!aMatrice()) return null;
      var i = id.indexOf(">"), de = id.slice(0, i), vers = id.slice(i + 1), c = laCase(de, vers), l = [];
      c.detail.forEach(function (t) { l.push(I.ligne({ nom: t, classe: "long nu" })); });
      if (c.refus) l.push(H.info("Connexions refusées", I.nombre(c.refus, 0), "ambre"));
      // Les connexions refusées dont on connaît les deux bouts.
      var zones = {}; etat.h.elements.forEach(function (e) { zones[e.nom] = e.zone; });
      var vues = etat.r ? etat.r.refuses.filter(function (x) { return zones[x.de] === de && zones[x.vers] === vers; }) : [];
      if (vues.length) { l.push(el("div", "sous", "Appareils refusés")); vues.slice(0, 10).forEach(function (x) { l.push(ligneRefus(x)); }); }
      return H.fiche(nom(de) + " vers " + nom(vers), MOTS[c.etat], l, [H.cle(I.bouton("Voir les connexions refusées", "clair", function () { etat.regle = "refuses"; H.choisir(null); }), "vr")]);
    },
  };
})();
