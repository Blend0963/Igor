// Homelab, l'onglet « Conteneurs » : ceux de Docker, par machine ; l'espace qu'ils prennent, les mises à jour.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat, dom = H.dom;
  var FILTRES = [["tous", "Tous"], ["maj", "À mettre à jour"], ["avoir", "À surveiller"]];
  function garde(c) { return etat.conteneurs === "tous" || (etat.conteneurs === "maj" ? c.majDispo : c.etat !== "on"); }

  function carteNombre(l) {
    var c = I.carte("Conteneurs"), n = l.filter(function (x) { return x.etat === "on" || x.etat === "alerte"; }).length;
    c.appendChild(el("div", "gros2", String(n), [el("small", null, "en marche sur " + l.length)]));
    return c;
  }
  function carteEspace(l) {
    l = l.filter(function (d) { return d.imagesOctets !== null || d.volumesOctets !== null || d.nettoyer; });
    if (!l.length) return null;
    function somme(cle) { var connus = l.filter(function (d) { return d[cle] !== null; }); return connus.length ? connus.reduce(function (n, d) { return n + d[cle]; }, 0) : null; }
    var im = somme("imagesOctets"), vo = somme("volumesOctets"), tout = (im || 0) + (vo || 0), c = I.carte("Espace de Docker", tout ? [el("span", null, H.octets(tout))] : null);
    if (tout) {
      var s = el("div", "segm"), parts = [["recu", "Images ", im], ["envoye", "Volumes ", vo]].filter(function (x) { return x[2] !== null; });
      parts.forEach(function (x) { var i = el("i", x[0]); i.style.flexGrow = String(x[2] / tout); s.appendChild(i); });
      c.appendChild(s); c.appendChild(H.legende(parts.map(function (x) { return [x[0], x[1], H.octets(x[2])]; })));
    }
    var nets = l.filter(function (d) { return d.nettoyer; });
    if (nets.length) c.appendChild(el("div", "gestes", null, nets.map(function (d) {
      var hote = nets.length > 1 && H.element(d.hote);
      return H.bouton("Supprimer les images inutilisées" + (hote ? " de " + hote.nom : ""), "", d.nettoyer.ref, function () { H.envoyer("homelab_agir", { ref: d.nettoyer.ref }, d.nettoyer.ref, "Nettoyage demandé"); });
    })));
    return c;
  }
  function carteMaj() {
    if (!etat.h.conteneurs) return null;      // un cœur d'avant la 0.129.0 ne le sait pas
    var l = H.aJour(), c = I.carte("Mises à jour");
    c.appendChild(el("div", "gros2", l.length ? String(l.length) : "Aucune"));
    if (l.length) c.appendChild(el("div", "gestes", null, [H.bouton("Tout mettre à jour", "", "maj", function () { H.maj(l.map(function (x) { return x.id; }), "maj"); })]));
    return c;
  }
  function rang(c) {
    var t = H.etatCt(c), arret = c.etat === "off";
    var b = el("button", "tr li sel" + (c.id === etat.choix ? " on" : "") + (arret ? " eteinte" : ""), null, [
      el("span", "nm", null, [el("i", "point" + (c.etat === "on" ? " la" : c.etat === "alerte" ? " ko" : "")), el("span", "g", null, [el("b", null, c.nom), c.pile && c.pile !== c.nom ? el("span", null, c.pile) : null])]),
      el("span", "d " + t[1], t[0]), el("span", "chif", arret ? "" : H.pct(c.cpu)), el("span", "chif", arret || c.memoireMo === null ? "" : H.octets(c.memoireMo * 1e6))]);
    b.type = "button"; b.addEventListener("click", function () { H.choisir(c.id); });
    return H.cle(b, "c" + c.id);
  }
  H.vues.conteneurs = {
    construire: function (gauche) {
      gauche.appendChild(dom.haut = el("div", "haut3"));
      dom.filtre = I.segments(FILTRES, etat.conteneurs, function (v) { etat.conteneurs = v; dom.liste.scrollTop = 0; H.dessiner(); });
      var c = I.carte(dom.filtre, null, "tab ctn avec-outils"); c.appendChild(dom.liste = el("div", "defile")); gauche.appendChild(c);
    },
    dessiner: function () {
      var l = H.conteneurs(), vus = l.filter(garde), hotes = [];
      I.vider(dom.haut);
      [carteNombre(l), carteEspace(etat.h.docker || []), carteMaj()].forEach(function (c) { if (c) dom.haut.appendChild(c); });
      dom.filtre.hidden = !etat.h.conteneurs;
      vus.forEach(function (c) { if (hotes.indexOf(c.hote) < 0) hotes.push(c.hote); });
      H.remplir(dom.liste, function (b) {
        hotes.forEach(function (id) {
          var e = H.element(id), t = H.aTerminal(e);
          b.appendChild(el("div", "gm", null, [el("span", null, e ? e.nom : "Autres conteneurs"), t ? H.boutonTerminal(t, "clair court") : null]));
          vus.filter(function (c) { return c.hote === id; }).forEach(function (c) { b.appendChild(rang(c)); });
        });
        if (!vus.length) b.appendChild(I.rien("Aucun conteneur"));
      });
    },
  };
})();
