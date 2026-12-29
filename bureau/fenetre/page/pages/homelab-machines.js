// Homelab, l'onglet « Machines » : un serveur, ses stockages, sa dernière sauvegarde, puis tout ce qui est branché, par genre.
// Les conteneurs de Docker ont leur onglet.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat, dom = H.dom;

  function carteServeur(e) {
    var c = I.carte(e.nom, [el("span", e.etat === "on" ? "vert" : e.etat === "alerte" ? "rge" : "", H.ETATS[e.etat])]);
    if (e.cpu !== null) c.appendChild(H.barre("Processeur", e.cpu, 100, H.pct(e.cpu)));
    if (e.memoire !== null) c.appendChild(H.barre("Mémoire", e.memoire, 100, H.pct(e.memoire)));
    return e.cpu === null && e.memoire === null ? null : c;
  }
  function carteStockages(l) {
    if (!l.length) return null;
    var c = I.carte("Stockage"), b = el("div", "defile");
    l.slice().sort(function (x, y) { return y.utilise / y.total - x.utilise / x.total; }).forEach(function (s) { var n = H.barre(s.nom, s.utilise, s.total, H.octets(s.utilise) + " sur " + H.octets(s.total)); if (s.utilise / s.total >= 0.9) n.classList.add("pleine"); b.appendChild(n); });
    c.appendChild(b); c.classList.add("stock");
    return c;
  }
  function carteSauvegarde(s) {
    if (!s || (s.quand === null && s.ok === null)) return null;
    var c = I.carte("Dernière sauvegarde"), q = s.quand === null ? "" : I.quand(s.quand).split(", ");
    if (q) { c.appendChild(el("div", "gros2", q[0])); c.appendChild(el("div", "dim", q[1])); }
    if (s.ok !== null) c.appendChild(el("div", s.ok ? "vert" : "rge", s.ok ? "Réussie" : "En échec"));
    return c;
  }
  function rang(e) {
    var z = H.zone(e.zone), n = H.conteneurs().filter(function (c) { return c.hote === e.id; }).length, neuf = H.nouveau(e.id), rouge = e.etat === "alerte";
    var b = el("button", "tr li sel" + (e.id === etat.choix ? " on" : "") + (H.marche(e) || e.etat === "inconnu" ? "" : " eteinte"), null, [
      el("span", "nm", null, [el("i", "point" + (e.etat === "on" ? " la" : rouge ? " ko" : "")), el("span", "g", null, [el("b", null, e.nom), n || z ? el("span", null, n ? H.pluriel(n, "conteneur") : z.nom) : null])]),
      el("span", "me", null, e.cpu === null ? [] : [H.jauge(e.cpu, 100), el("span", "chif", H.pct(e.cpu))]),
      el("span", "me", null, e.memoire === null ? [] : [H.jauge(e.memoire, 100), el("span", "chif", H.pct(e.memoire))]),
      el("span", "d" + (neuf ? " ambre" : rouge ? " rge" : e.etat === "on" ? " vert" : ""), neuf ? "Nouveau" : H.ETATS[e.etat])]);
    b.type = "button"; b.addEventListener("click", function () { H.choisir(e.id); });
    return H.cle(b, "e" + e.id);
  }
  // Un seul serveur : des stockages que Home Assistant n'attribue à personne sont les siens.
  function p0(h) { return H.trouver(h.proxmox || [], function (x) { return !x.hote; }); }
  H.vues.machines = {
    construire: function (gauche) {
      gauche.appendChild(dom.serveurs = el("div", "choix-serveur"));
      gauche.appendChild(dom.haut = el("div", "haut3"));
      var c = I.carte(null, null, "tab");
      c.appendChild(el("div", "tr en", null, [el("span", null, "Machine"), el("span", null, "Processeur"), el("span", null, "Mémoire"), el("span", null, "État")]));
      c.appendChild(dom.liste = el("div", "defile")); gauche.appendChild(c);
    },
    dessiner: function () {
      var h = etat.h, s = H.serveur(), p = s && H.trouver(h.proxmox || [], function (x) { return x.hote === s.id; }) || (H.serveurs().length < 2 && p0(h)) || null;
      H.poserServeurs(dom.serveurs, true);
      I.vider(dom.haut);
      [s ? carteServeur(s) : null, p ? carteStockages(p.stockages) : null, p ? carteSauvegarde(p.sauvegarde) : null].forEach(function (c) { if (c) dom.haut.appendChild(c); });
      dom.haut.hidden = !dom.haut.firstChild;
      H.remplir(dom.liste, function (b) {
        H.TYPES.forEach(function (t) {
          var l = h.elements.filter(function (e) { return e.type === t[0] && !H.docker(e); });
          if (!l.length) return;
          b.appendChild(el("div", "sous", t[1])); l.forEach(function (e) { b.appendChild(rang(e)); });
        });
        if (!b.firstChild) b.appendChild(I.rien("Aucune machine"));
      });
    },
  };
})();
