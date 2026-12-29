// Homelab, l'onglet « DNS » : AdGuard, ses réglages, qui demande quoi ; autoriser ou bloquer un domaine.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat, dom = H.dom, CHERCHE_MS = 350;
  var DOMAINE = /^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?)+$/;

  function double(x, maxi) {
    var j = el("div", "jauge deux2", null, [["recu", x.total - x.bloquees], ["bloque", x.bloquees]].map(function (y) {
      if (y[1] <= 0) return null;
      var i = el("i", y[0]); i.style.width = 100 * y[1] / maxi + "%"; return i;
    }));
    var l = I.ligne({ nom: x.nom, sous: j, droite: el("span", "d chif", I.nombre(x.total, 0)), classe: "bi" });
    l.title = x.nom + " : " + H.pluriel(x.total, "requête") + ", " + H.pluriel(x.bloquees, "bloquée");
    return l;
  }
  function classement(b, liste) { liste.slice(0, 20).forEach(function (x) { b.appendChild(double(x, liste[0].total || 1)); }); }
  function rang(x) {
    var fait = etat.domaines[x.domaine], bloquee = fait === undefined ? x.etat === "bloquee" : !fait, cle = "d" + x.domaine;
    var b = etat.h && etat.h.dnsReglages && DOMAINE.test(x.domaine) ? H.bouton(bloquee ? "Autoriser" : "Bloquer", "court", cle, function () {
      H.envoyer("homelab_domaine", { domaine: x.domaine, autoriser: bloquee }, cle, x.domaine + (bloquee ? " : autorisé" : " : bloqué")).then(function (r) { if (r.ok) { etat.domaines[x.domaine] = bloquee; H.dessiner(); } });
    }) : null;
    var dit = bloquee ? el("span", "d rge", "Bloquée") : fait ? el("span", "d vert", "Autorisée") : x.etat === "reecrite" ? el("span", "d", "Réécrite") : x.cache ? el("span", "d", "En cache") : x.ms === null ? null : el("span", "d", I.nombre(x.ms, 0) + " ms");
    var n = I.ligne({ nom: x.domaine, sous: [x.a ? I.heure(x.a) : "", x.client, x.type, x.etat === "bloquee" ? x.regle : x.reponse].filter(Boolean).join(" · "), droite: el("span", "fin", null, [dit, b]) });
    n.title = x.domaine;
    return n;
  }
  H.vues.dns = {
    construire: function (gauche) {
      var t = null, c = I.recherche(function (q) { etat.qd = q; clearTimeout(t); t = setTimeout(H.charger, CHERCHE_MS); }); c.champ.value = etat.qd; c.champ.maxLength = 100;
      dom.champ = c.champ;
      var cote = el("div", "cote"), a = I.carte("Appareils", [H.legende([["bloque", "Bloquées"]])], "reste"), d = I.carte("Domaines bloqués", null, "reste");
      a.appendChild(dom.clients = el("div", "defile")); d.appendChild(dom.bloques = el("div", "defile")); cote.appendChild(a); cote.appendChild(d);
      var q = I.carte(I.segments([[false, "Toutes"], [true, "Bloquées"]], etat.bloquees, function (v) { etat.bloquees = v; dom.liste.scrollTop = 0; H.charger(); }), [c], "avec-outils");
      q.appendChild(dom.liste = el("div", "defile"));
      gauche.appendChild(el("div", "deux-cartes", null, [cote, q]));
    },
    dessiner: function () {
      var d = etat.d, s = d && d.resume, vide = d ? (d.etat === "injoignable" ? "Serveur DNS hors ligne" : "Aucune requête") : "Chargement";
      H.remplir(dom.clients, function (b) { if (s) classement(b, s.clients); if (!b.firstChild) b.appendChild(I.rien(vide)); });
      H.remplir(dom.bloques, function (b) { if (s) classement(b, s.domaines); if (!b.firstChild) b.appendChild(I.rien(d && d.etat === "ok" ? "Aucun domaine" : vide)); });
      H.remplir(dom.liste, function (b) {
        if (d) d.requetes.forEach(function (x) { b.appendChild(rang(x)); });
        if (!b.firstChild) b.appendChild(I.rien(d && d.etat === "ok" && etat.qd ? "Aucun résultat" : vide));
      });
    },
    // Sans choix, la colonne de droite est celle d'AdGuard.
    accueil: function () {
      var s = etat.d && etat.d.resume, g = etat.h && etat.h.dnsReglages, l = [], gestes = [], pause = g && g.pause, suspendu = pause && pause.jusqua && pause.jusqua > Date.now();
      if (g && g.protection) l.push(H.bascule(g.protection.nom, g.protection));
      if (g) g.reglages.forEach(function (a) { l.push(a.genre === "bascule" ? H.bascule(a.nom, a) : el("div", "gestes", null, [H.boutonAction(a)])); });
      if (s && s.total) {
        l.push(H.info("Requêtes bloquées", H.pct(100 * s.bloquees / s.total), "part")); l.push(H.info("Requêtes en cache", H.pct(100 * s.cache / s.total)));
        if (s.depuis) l.push(H.info("Depuis", I.heure(s.depuis)));
      }
      function suspendre(m, mot) { return H.bouton(mot, "", "pause" + m, function () { H.envoyer("homelab_pause", { minutes: m }, "pause" + m, m ? "Protection suspendue " + m + " min" : "Protection rétablie"); }); }
      if (suspendu) gestes = [suspendre(0, "Reprendre")]; else if (pause && pause.possible) gestes = [suspendre(5, "Suspendre 5 min"), suspendre(30, "Suspendre 30 min")];
      return H.fiche("AdGuard", suspendu ? "Suspendu jusqu'à " + I.heure(pause.jusqua) : s ? H.pluriel(s.total, "requête") + ", " + H.pluriel(s.bloquees, "bloquée") : null, l, gestes);
    },
  };
})();
