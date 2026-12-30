// Homelab, la recherche du croquis 237 : tout ce qui s'ouvre ou se commande, au même endroit. La touche Entrée va à la première
// réponse ; si c'est une commande, elle la montre seulement, et un second appui la lance.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat, VIDE = 7, PLEIN = 20;

  function lieux() {
    var h = etat.h, l = [];
    function ajoute(titre, sous, plus, onglet, id) { l.push({ titre: titre, sous: sous, plus: plus, faire: function () { H.montrer(onglet, id); } }); }
    H.liste(h.elements).forEach(function (e) { if (!H.docker(e)) { var z = H.zone(e.zone), m = e.type !== "appareil" && e.type !== "reseau"; ajoute(e.nom, m ? (e.type === "hote" ? "Serveur" : "Machine") : z ? z.nom : "Appareil", [e.adresse, e.mac, e.fabricant, z ? z.nom : ""].join(" "), m ? "machines" : "reseau", e.id); } });
    H.conteneurs().forEach(function (c) { var m = H.element(c.hote); ajoute(c.nom, "Conteneur" + (m ? " de " + m.nom : ""), c.pile || "", "conteneurs", c.id); });
    H.zones().forEach(function (z) { ajoute(z.nom, z.numero ? "Réseau, VLAN " + z.numero : "Réseau", "", "reseau", "z:" + z.id); });
    H.sorties().forEach(function (s) { ajoute(H.nomSortie(s), "Sortie vers Internet", "", "reseau", s.cle); });
    if (H.routeur()) ajoute(H.routeur().nom, "Routeur et pare-feu", "", "reseau", "opn");
    if (H.adguard()) ajoute("AdGuard", "DNS", "", "dns", null);
    if (H.liste(h.parefeu).length) ajoute("Règles du pare-feu", "OPNsense", H.liste(h.parefeu).map(function (p) { return p.nom; }).join(" "), "regles", "regles");
    ajoute("Connexions refusées", "OPNsense", "", "regles", "refus");
    return l;
  }
  function commandes() {
    var h = etat.h, l = [];
    function ajoute(titre, sous, faire) { l.push({ titre: titre, sous: sous || "Commande", commande: true, faire: faire }); }
    function actions(liste, nom) { H.liste(liste).forEach(function (a) { if (a.genre === "bascule") ajoute((a.actif ? "Désactiver " : "Activer ") + nom, a.nom, function () { H.agir(a, a.actif ? "off" : "on"); }); else ajoute(a.nom + " " + nom, "", function () { H.agir(a); }); }); }
    H.liste(h.nouveaux).forEach(function (id) { var e = H.element(id); if (e) ajoute("Enregistrer " + e.nom, "", function () { H.enregistrer([id], "n" + id); }); });
    H.liste(h.elements).forEach(function (e) { if (!H.conteneur(e.id)) actions(e.actions, e.nom); });
    H.conteneurs().forEach(function (c) { actions(c.actions, c.nom); if (c.majDispo) ajoute("Mettre à jour " + c.nom, "", function () { H.maj([c.id], "m" + c.id); }); });
    if (H.aJour().length > 1) ajoute("Tout mettre à jour", H.pluriel(H.aJour().length, "conteneur"), H.toutMaj);
    H.liste(h.piles).forEach(function (p) { actions(p.actions, "la pile " + p.nom); });
    H.liste((H.routeur() || {}).services).forEach(function (s) { if (s.ref) ajoute("Relancer " + s.nom, "Service du routeur", function () { H.agir({ ref: s.ref, nom: s.nom }); }); });
    if (h.tunnel && !h.tunnel.encours) ajoute("Relancer le tunnel", "", function () { H.envoyer("homelab_agir", { ref: h.tunnel.ref }, h.tunnel.ref, "Relance du tunnel demandée"); });
    H.liste(h.docker).forEach(function (d) { if (d.nettoyer) actions([d.nettoyer], (H.element(d.hote) || { nom: "" }).nom); });
    H.zones().forEach(function (z) { if (z.coupure) ajoute((z.coupe ? "Rétablir" : "Couper") + " Internet pour " + z.nom, "", function () { H.envoyer("homelab_agir", { ref: z.coupure.ref, sens: z.coupe ? "off" : "on" }, z.coupure.ref, z.coupe ? "Internet rétabli" : "Internet coupé"); }); });
    var p = h.dnsReglages && h.dnsReglages.pause;
    if (p && p.possible) [5, 30].forEach(function (m) { ajoute("Suspendre AdGuard " + m + " min", "", function () { H.envoyer("homelab_pause", { minutes: m }, "pause" + m, "Protection suspendue " + m + " min"); }); });
    H.liste(h.parefeu).forEach(function (x) { ajoute((x.actif ? "Désactiver " : "Activer ") + x.nom, x.groupe, function () { H.agir(x, x.actif ? "off" : "on"); }); });
    return l;
  }
  function domaines(q) {
    var vus = {}, l = [], d = etat.d, tous = d ? H.liste(d.resume && d.resume.domaines).map(function (x) { return x.nom; }).concat(H.liste(d.requetes).map(function (x) { return x.domaine; })) : [];
    function ajoute(x, titre) { l.push({ titre: titre, sous: "Requêtes DNS", faire: function () { etat.qd = x; H.montrer("dns"); } }); }
    tous.forEach(function (x) { var k = "$" + x; if (!vus[k] && H.contient(q, [x])) { vus[k] = true; ajoute(x, x); } });
    if (H.adguard() && /^[a-z0-9.-]{3,100}$/i.test(q)) ajoute(q, "Requêtes vers " + q);
    return l;
  }
  function trouver(q) {
    function garde(l) { return l.filter(function (x) { return H.contient(q, [x.titre, x.sous || "", x.plus || ""]); }); }
    var sien = H.term && H.term.rechercher ? H.liste(H.term.rechercher(q)).map(function (x) { return { titre: x.titre || x.nom, sous: x.sous, faire: x.faire || x.action }; }) : [];
    if (!etat.h) return sien;
    if (!q) return sien.concat(lieux()).slice(0, VIDE);
    var n = H.net(q), l = garde(lieux()).concat(sien, q.length > 1 ? garde(commandes()) : [], q.length > 1 ? domaines(q) : []);
    // Ce qui commence par ce qu'on écrit passe devant.
    return l.map(function (x, i) { return [x, (H.net(x.titre).indexOf(n) === 0 ? 0 : 1000) + i]; }).sort(function (a, b) { return a[1] - b[1]; }).slice(0, PLEIN).map(function (x) { return x[0]; });
  }

  H.recherche = function () {
    var deja = document.getElementById("rq");
    if (deja) { deja.focus(); deja.select(); return; }
    var q = el("input"), r = el("div", "lst");
    q.id = "rq"; r.id = "rr"; q.type = "text"; q.placeholder = "Rechercher"; q.autocomplete = "off"; q.spellcheck = false; q.maxLength = 100; q.setAttribute("aria-label", "Rechercher");
    function dessiner() {
      var l = trouver(q.value.trim());
      I.vider(r); r.scrollTop = 0;
      l.forEach(function (x) { var n = H.l(x.titre, x.sous, "", "", function () { H.fermerDialogue(); x.faire(); }); if (x.commande) n.dataset.commande = "1"; r.appendChild(n); });
      if (!l.length) r.appendChild(el("p", "dx", "Aucun résultat"));
      H.bords();
    }
    q.oninput = dessiner;
    var boite = el("div", "rech", null, [q, r]);
    boite.onkeydown = function (ev) {
      var l = [q].concat(Array.prototype.slice.call(r.querySelectorAll("button"))), i = l.indexOf(document.activeElement);
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); l[Math.max(0, Math.min(l.length - 1, i + (ev.key === "ArrowDown" ? 1 : -1)))].focus(); }
      if (ev.key === "Enter" && ev.target === q && l[1]) { ev.preventDefault(); if (l[1].dataset.commande) l[1].focus(); else l[1].click(); }
    };
    H.dialogue(boite, { nom: "Rechercher", focus: q }); dessiner();
    if (!etat.d) I.demander("homelab_dns", {}).then(function (x) { if (x.ok && !etat.d) { etat.d = x; if (document.contains(q)) dessiner(); } });
  };
})();
