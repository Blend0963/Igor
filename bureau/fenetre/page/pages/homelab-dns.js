// Homelab, l'onglet « DNS » : AdGuard, ses requêtes par heure, qui demande quoi ; autoriser ou bloquer un domaine.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat;
  var DOMAINE = /^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?)+$/;
  function bloquees(n) { return H.fr(n, 0) + (n > 1 ? " bloquées" : " bloquée"); }
  H.requetes = function (a) { return a.requetes === null ? "" : H.pluriel(a.requetes, "requête") + (a.part === null ? "" : ", " + H.fr(a.part, 0) + " % bloquées"); };

  // Les requêtes heure par heure, quand le cœur d'Igor les donne : { t, requetes, bloquees }.
  function parHeure() { var s = etat.d && etat.d.resume, a = etat.h && etat.h.adguard; return H.liste(s && s.parHeure || a && a.parHeure).filter(function (x) { return H.num(x.requetes) !== null && H.num(x.bloquees) !== null; }).slice(-24); }
  function histogramme() {
    var l = parHeure();
    if (l.length < 2) return null;
    var maxi = Math.max.apply(null, l.map(function (x) { return x.requetes; })) || 1, a = H.adguard() || {}, somme = function (cle) { return l.reduce(function (s, x) { return s + x[cle]; }, 0); }, heure = function (t) { return new Date(t).getHours() + " h"; };
    // Un axe rond : la plus haute barre n'en touche pas le bord.
    var pas = Math.pow(10, Math.floor(Math.log(maxi) / Math.LN10)) / 2, M = Math.ceil(maxi * 1.02 / pas) * pas, n = H.un(a.requetes, somme("requetes")), b = H.un(a.bloquees, somme("bloquees"));
    return H.cle(H.carte("hist", [H.tt("Requêtes par heure", H.legende([["recu", "Répondues", H.fr(n - b, 0)], ["rouge3", "Bloquées", H.fr(b, 0)]])),
      el("div", "bars", null, l.map(function (x) { var u = el("i"), v = el("i"), d = el("div", null, null, [u, v]); u.style.height = 100 * x.bloquees / M + "%"; v.style.height = 100 * (x.requetes - x.bloquees) / M + "%"; d.dataset.t = heure(x.t) + " : " + H.fr(x.requetes - x.bloquees, 0) + " répondues, " + bloquees(x.bloquees); return H.cle(d, "h" + x.t); })),
      el("div", "axe", null, [0, 0.25, 0.5, 0.75, 1].map(function (f) { return el("span", null, heure(l[Math.min(l.length - 1, Math.round(f * l.length))].t)); }))]), "hist");
  }
  function appareil(x, maxi) {
    var ok = el("i"), b = H.num(x.bloquees), non = b > 0 ? el("i") : null;
    ok.style.width = 100 * (x.total - (b || 0)) / maxi + "%"; if (non) non.style.width = 100 * b / maxi + "%";
    var n = H.l(x.nom, el("div", "mb", null, [ok, non]), H.fr(x.total, 0));
    n.dataset.t = x.nom + " : " + H.pluriel(x.total, "requête") + (b === null ? "" : ", " + bloquees(b));
    return H.cle(n, "a:" + x.nom);
  }
  function rang(x) {
    var fait = etat.domaines[x.domaine], bloquee = fait === undefined ? x.etat === "bloquee" : !fait, cle = "d" + x.domaine;
    var b = etat.h && etat.h.dnsReglages && DOMAINE.test(x.domaine) ? H.b(bloquee ? "Autoriser" : "Bloquer", function () {
      H.envoyer("homelab_domaine", { domaine: x.domaine, autoriser: bloquee }, cle, x.domaine + (bloquee ? " : autorisé" : " : bloqué")).then(function (r) { if (r.ok) { etat.domaines[x.domaine] = bloquee; H.dessiner(); } });
    }, "pt", cle) : null;
    var n = H.l(x.domaine, x.client || "", el("span", "v" + (bloquee ? " rge" : ""), bloquee ? "Bloquée" : ""));
    if (b) n.appendChild(b);
    n.dataset.t = [x.domaine, x.a ? H.heure(x.a) : "", x.type, x.etat === "bloquee" ? x.regle : x.reponse, H.ms(x.ms)].filter(Boolean).join(" · ");
    return H.cle(n, "q:" + x.domaine);
  }
  // Un domaine n'est montré qu'une fois : sa dernière requête.
  function dernieres(l) { var vus = {}; return H.liste(l).filter(function (x) { var k = "$" + x.domaine, neuf = !vus[k]; vus[k] = true; return neuf; }); }
  // Pourquoi la liste est vide. Une lecture manquée ne dit pas qu'il n'y a pas de serveur DNS.
  function vide(d) {
    if (!d) return "Chargement";
    if (d.etat === "ok") return "Aucune requête";
    if (d.etat === "nonlu") return "Requêtes non lues";
    return etat.h && !etat.h.adguard && !etat.h.dnsReglages ? "Aucun serveur DNS chez Igor" : "Serveur DNS hors ligne";
  }
  H.vues.dns = {
    dessiner: function () {
      var d = etat.d, s = d && d.resume, clients = s ? H.liste(s.clients).filter(function (x) { return H.num(x.total) !== null; }).slice(0, 40) : [], maxi = Math.max.apply(null, [1].concat(clients.map(function (x) { return x.total; }))), l = d ? dernieres(d.requetes) : [], efface = null;
      if (etat.qd) { efface = H.cle(H.clic(el("button", "x", null, [H.ic("croix")]), function () { etat.qd = ""; H.dessiner(); H.charger(); }), "efface"); efface.setAttribute("aria-label", "Voir toutes les requêtes"); }
      return [histogramme(), H.cle(el("div", "r2", null, [
        H.cle(H.carte("", [H.tt("Appareils", clients.length ? H.legende([["rouge3", "Bloquées"]]) : null), H.cle(el("div", "lst", null, clients.length ? clients.map(function (x) { return appareil(x, maxi); }) : [el("p", "dx", vide(d))]), "lst")]), "appareils"),
        H.cle(H.carte("", [H.tt(etat.qd ? "Requêtes : " + etat.qd : "Dernières requêtes", efface), H.cle(el("div", "lst", null, l.length ? l.map(rang) : [el("p", "dx", d && d.etat === "ok" && etat.qd ? "Aucun résultat" : vide(d))]), "lst2")]), "requetes")]), "r2")];
    },
  };
})();
