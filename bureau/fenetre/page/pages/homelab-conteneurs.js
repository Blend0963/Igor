// Homelab, l'onglet « Conteneurs » : ce que Portainer dit de Docker, machine par machine, et les mises à jour.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat;
  var FILTRES = [["tous", "Tous", function () { return true; }], ["maj", "À mettre à jour", function (c) { return c.majDispo; }], ["voir", "À surveiller", function (c) { return c.etat !== "on" && c.etat !== "inconnu"; }]];
  function nomHote(id) { var e = H.element(id); return e ? e.nom : "Autres"; }

  // Portainer lui-même est un conteneur : sa page web est celle de la machine qui le porte.
  function portainer() { var c = H.trouver(H.conteneurs(), function (x) { return /^portainer(-ce|-ee)?$/i.test(x.nom); }); return c ? H.boutonWeb(H.element(c.hote), "Portainer", 9443) : null; }
  function espace() {
    var d = H.liste(etat.h.docker), net = d.filter(function (x) { return x.nettoyer; });
    function somme(cle) { return d.reduce(function (s, x) { return s + (H.num(x[cle]) || 0); }, 0); }
    var b = H.partagee([{ nom: "Images", teinte: "recu", octets: somme("imagesOctets") }, { nom: "Volumes", teinte: "envoye", octets: somme("volumesOctets") }]);
    if (!b.parts.length && !net.length) return null;
    var dits = b.parts.length ? H.partage(b.parts.map(function (p) { return p.octets; })) : [], total = b.parts.reduce(function (s, p) { return s + p.octets; }, 0);
    return H.cle(H.carte("", [H.tt("Espace de Docker", total ? el("small", "chif", H.octets(total)) : null), b.parts.length ? b.barre : null, b.parts.length ? H.legende(b.parts.map(function (p, i) { return [p.teinte, p.nom, dits[i]]; })) : null,
      net.length ? H.gst([net.length === 1 ? H.b("Supprimer les images inutilisées", function () { H.agir(net[0].nettoyer); }, "", net[0].nettoyer.ref) : H.b("Supprimer les images inutilisées", function () { choisirHote(net); }, "", "net")]) : null]), "espace");
  }
  function choisirHote(net) {
    H.dialogue(el("div", null, null, [el("h3", null, "Images inutilisées"), el("p", null, "Les conteneurs et leurs données restent en place."), el("div", "lst", null, net.map(function (x) { return H.l(nomHote(x.hote), "", "Supprimer", "rge", function () { H.fermerDialogue(); H.agir(x.nettoyer); }); })), H.gst([H.b("Annuler", H.fermerDialogue)])]), { nom: "Images inutilisées" });
  }
  H.memoireCt = function (c) { return H.num(c.memoireMo) === null ? "" : H.octets(c.memoireMo * 1e6); };
  function rang(c) {
    var e = H.etatCt(c), on = H.marche(c), point = el("i");
    point.style.setProperty("--c", c.etat === "alerte" ? "var(--rouge3)" : on ? "var(--vert3)" : "110,106,99");
    return H.cle(H.clic(el("button", "tr li2" + (etat.choix === c.id ? " on" : ""), null, [el("span", "nm", null, [point, el("span", null, null, [el("b", null, c.nom), el("small", null, c.pile && c.pile !== c.nom ? c.pile : "")])]), el("span", "v " + e[1], e[0]), el("span", "num", on ? H.pct(c.cpu) : ""), el("span", "num", on ? H.memoireCt(c) : "")]), function () { H.choisir(c.id); }), "c:" + c.id);
  }
  H.toutMaj = function () { return H.maj(H.aJour().map(function (c) { return c.id; }), "maj"); };
  H.vues.conteneurs = {
    dessiner: function () {
      var tous = H.conteneurs(), marche = tous.filter(H.marche).length, maj = H.aJour().length, f = H.trouver(FILTRES, function (x) { return x[0] === etat.conteneurs; }) || FILTRES[0], l = tous.filter(f[2]), hotes = [], rangs = [];
      l.forEach(function (c) { if (hotes.indexOf(c.hote) < 0) hotes.push(c.hote); });
      hotes.forEach(function (h) {
        rangs.push(H.cle(el("div", "gm", null, [el("b", null, nomHote(h)), H.boutonTerminal(H.element(h), "pt", "gm")]), "g:" + h));
        l.forEach(function (c) { if (c.hote === h) rangs.push(rang(c)); });
      });
      if (!rangs.length) rangs = [el("p", "dx", tous.length ? "Aucun conteneur" : "Aucun conteneur : Portainer n'est pas dans Home Assistant")];
      return [H.cle(el("div", "r4", null, [H.cle(H.carte("", [H.tt("Conteneurs", tous.length ? el("small", null, "Portainer") : null), el("div", "gd", null, [document.createTextNode(tous.length ? marche + " " : "Aucun"), tous.length ? el("small", "dx", "en marche sur " + tous.length) : null]), H.gst([portainer()])]), "nombre"), espace(),
        tous.length ? H.cle(H.carte("", [H.tt("Mises à jour"), el("div", "gd", maj || "Aucune"), maj ? H.gst([H.b("Tout mettre à jour", H.toutMaj, "", "maj")]) : null]), "maj") : null]), "r4"),
        H.cle(H.carte("tab ctn", [H.segments(FILTRES, f[0], function (v) { etat.conteneurs = v; H.dessiner(); var d = H.dom.gauche.querySelector(".lst"); if (d) d.scrollTop = 0; }, "fl"), H.cle(el("div", "lst", null, rangs), "lst")]), "tab")];
    },
  };
})();
