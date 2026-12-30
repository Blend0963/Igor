// Homelab, l'onglet « Machines » : le serveur Proxmox, son stockage, sa sauvegarde, et ce qu'il porte.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat;
  var GENRES = { machines: "Machines", sauvegardes: "Sauvegardes", iso: "Images ISO", autre: "Autre" }, TEINTES = ["recu", "envoye", "violet", "vert3", "bleu2", "or2", "violet2", "gris3"];

  function aInconnu() { return H.sansServeur().length > 0 || !!H.proxmoxInconnu(); }
  // `tous` : avec le groupe des machines dont le serveur n'est pas connu, s'il y en a.
  H.choixServeur = function (tous) { var l = H.serveurs().map(function (s) { return [s.id, s.nom]; }), inconnu = tous && aInconnu(); if (inconnu) l.push([H.INCONNU, "Serveur inconnu"]); return l.length > 1 ? H.segments(l, inconnu && etat.serveur === H.INCONNU ? H.INCONNU : H.serveur().id, function (id) { etat.serveur = id; etat.choix = null; H.dessiner(); }, "fl") : null; };

  // Une barre partagée : chaque part a sa bulle, et sa légende. `total` : ce que la barre entière vaut, s'il est connu.
  H.partagee = function (parts, total) {
    parts = parts.filter(function (p) { return p.octets > 0; });
    var somme = parts.reduce(function (s, p) { return s + p.octets; }, 0), entier = Math.max(total || 0, somme);
    return { parts: parts, barre: el("div", "segm", null, parts.map(function (p) {
      var b = el("button"), dit = p.nom + " : " + H.octets(p.octets);
      b.type = "button"; b.dataset.t = dit; b.setAttribute("aria-label", dit); b.style.setProperty("--c", "var(--" + p.teinte + ")");
      if (total) b.style.width = (100 * p.octets / entier).toFixed(2) + "%"; else b.style.flex = p.octets + " 1 0px";
      return H.cle(b, "p:" + p.nom);
    }).concat(entier > somme ? [el("span", "lib")] : [])) };
  };
  function stockage(p, inconnu) {
    var g = !inconnu && H.serveurs().length < 2 ? etat.h.stockage : null, l = p ? H.liste(p.stockages) : [], parts, utilise, total;
    if (g && (H.num(g.utilise) !== null || H.liste(g.parts).length)) {
      parts = H.liste(g.parts).map(function (x) { return { nom: x.nom || GENRES[x.genre] || GENRES.autre, octets: H.num(x.octets) }; });
      total = H.num(g.total); utilise = H.num(g.utilise);
    } else {
      parts = l.map(function (x) { return { nom: x.nom, octets: H.num(x.utilise) }; });
      total = l.length && l.every(function (x) { return H.num(x.total) !== null; }) ? l.reduce(function (n, x) { return n + x.total; }, 0) : null;
    }
    parts = parts.filter(function (x) { return x.octets > 0; }).sort(function (a, b) { return b.octets - a.octets; });
    // Au-delà de six, la légende ne tient plus dans la carte : les plus petites parts sont réunies.
    if (parts.length > 6) parts = parts.slice(0, 5).concat({ nom: "Autres", octets: parts.slice(5).reduce(function (n, x) { return n + x.octets; }, 0) });
    if (utilise === null || utilise === undefined) utilise = parts.reduce(function (n, x) { return n + x.octets; }, 0);
    if (!utilise) return null;
    if (!parts.length) parts = [{ nom: "Utilisé", octets: utilise }];
    parts.forEach(function (x, i) { x.teinte = TEINTES[i % TEINTES.length]; });
    var b = H.partagee(parts, total);
    return H.cle(H.carte("", [H.tt("Stockage", el("small", "chif", H.octets(utilise) + (total ? " sur " + H.octets(total) : ""))), b.barre, H.legende(b.parts.map(function (x) { return [x.teinte, x.nom, H.octets(x.octets)]; }))]), "stockage");
  }
  function sauvegarde(p) {
    var x = H.sauvegardeDe(p), t = x ? H.num(x.quand) : null, d = x ? H.num(x.duree) : null;
    if (!x) return null;
    var rate = x.ok === false;
    return H.cle(H.carte("", [H.tt("Dernière sauvegarde"), el("div", "gd" + (rate ? " rge" : ""), rate ? "Échouée" : t === null ? "Réussie" : H.nuit(t)), t === null ? null : el("small", "dx", (rate ? H.nuit(t) + " à " : "") + H.heure(t) + (d ? ", en " + H.duree(d) : ""))]), "sauvegarde");
  }
  function carteServeur(s) {
    var d = H.duree(s.depuis), j = [H.jg("Processeur", s.cpu), H.jg("Mémoire", s.memoire), H.jg("Disque", s.disque)].filter(Boolean);
    return H.cle(H.clic(el("button", "carte", null, [H.tt("Serveur " + s.nom, d ? el("small", null, d) : null), j.length ? el("div", "gros", null, j) : el("div", "gd", H.ETATS[s.etat] || "")]), function () { H.choisir(s.id); }), "serveur");
  }

  // La petite courbe d'une heure ; 60 % en haut, ou plus si la machine a dépassé.
  function spark(p) {
    if (p.length < 2) return el("span");
    return H.svg("svg", { viewBox: "0 0 120 26", preserveAspectRatio: "none", "aria-hidden": "true" }, [H.svg("path", { d: H.trait(p, 120, 24, Math.max.apply(null, [60].concat(p.map(function (x) { return x.v; })))), fill: "none", stroke: "rgb(var(--recu))", "stroke-width": "1.6", "vector-effect": "non-scaling-stroke" })]);
  }
  H.sousMachine = function (e) { var n = H.conteneursDe(e.id).length; return n ? H.pluriel(n, "conteneur") : e.systeme || e.adresse || ""; };
  function rang(e) {
    var on = H.marche(e), m = H.num(e.memoire), t = H.num(e.memoireTotale), dit = H.nouveau(e.id) ? ["Nouveau", "amb"] : e.etat === "alerte" ? ["À voir", "amb"] : e.etat === "on" ? ["", ""] : [H.ETATS[e.etat] || "", "dx"], point = el("i");
    point.style.setProperty("--c", e.etat === "alerte" ? "var(--envoye)" : on ? "var(--vert3)" : "110,106,99");
    return H.cle(H.clic(el("button", "tr li2" + (etat.choix === e.id ? " on" : ""), null, [el("span", "nm", null, [point, el("span", null, null, [el("b", null, e.nom), el("small", null, H.sousMachine(e))])]),
      el("span", "cp", null, [on ? spark(H.courbe(e.id)) : el("span"), el("span", "num", on ? H.pct(e.cpu) : "")]),
      el("span", "me num", null, on && m !== null ? [document.createTextNode(H.pct(m) + (t ? " de " + H.memoire(t) : "")), el("u", null, null, [H.barre(m)])] : on && t ? [document.createTextNode(H.memoire(t))] : []),
      el("span", "num", on ? H.mbits(H.debit(e.debit).total) : ""), el("span", "num " + dit[1], dit[0])]), function () {
      H.choisir(e.id);
      // Une machine que le terminal connaît s'ouvre dessous ; une autre referme le volet.
      if (!H.term) return;
      if (etat.choix && H.term.sait && H.term.sait(e)) H.term.ouvrirPour(e); else if (H.term.voletOuvert && H.term.fermer) { H.term.fermer(); H.dessiner(); }
    }), "m:" + e.id);
  }
  H.vues.machines = {
    dessiner: function () {
      var inconnu = etat.serveur === H.INCONNU && aInconnu(), s = inconnu ? null : H.serveur(), p = inconnu ? H.proxmoxInconnu() : H.proxmox(s), l = inconnu ? H.sansServeur() : s ? H.machines(s.id) : H.liste(etat.h.elements).filter(function (e) { return e.type === "vm" || (e.type === "ct" && e.lxc); });
      l = l.filter(function (e) { return e.type !== "hote"; });
      var cartes = [s ? carteServeur(s) : null, stockage(p, inconnu), sauvegarde(p)].filter(Boolean), courbes = l.some(function (e) { return H.courbe(e.id).length > 1; }), debits = l.some(function (e) { return H.debit(e.debit).total !== null; });
      return [cartes.length ? H.cle(el("div", "r4", null, cartes), "r4") : null, H.cle(H.carte("tab", [H.choixServeur(true), el("div", "tr en", null, ["Machine", courbes ? "Processeur, une heure" : "Processeur", "Mémoire", debits ? "Réseau" : "", ""].map(function (t) { return el("span", null, t); })),
        H.cle(el("div", "lst", null, l.length ? l.map(rang) : [el("p", "dx", s ? "Aucune machine sur " + s.nom : inconnu ? "Aucune machine sans serveur" : "Aucune machine : Proxmox n'est pas dans Home Assistant")]), "lst")]), "tab")];
    },
  };
})();
