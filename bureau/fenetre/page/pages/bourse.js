// La page « Bourse », en lecture : les valeurs suivies, une courbe, les titres de presse (texte seul, aucun lien),
// le portefeuille. Suivre ou ne plus suivre une valeur. Aucun ordre, aucun achat : Igor ne fait que montrer.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, NS = "http://www.w3.org/2000/svg";
  var PERIODES = [["jour", "1 j"], ["3jours", "3 j"], ["semaine", "1 sem"], ["mois", "1 mois"], ["6mois", "6 mois"], ["an", "1 an"], ["5ans", "5 ans"]];
  var dom = {}, etat = { valeurs: [], favoris: [], introuvables: [], choisie: null, periode: "mois", serie: null, actus: [], portefeuille: null, ajout: false, trouvees: null, panne: false };

  function pct(v) { return v === null || v === undefined ? "–" : (v >= 0 ? "+" : "−") + I.nombre(Math.abs(v), 2) + " %"; }
  function sens(v) { return v === null || v === undefined ? "" : v >= 0 ? "vert" : "rge"; }
  function prix(v, devise) { return I.nombre(v, 2) + (devise === "EUR" ? " €" : devise === "USD" ? " $" : devise && devise !== "PTS" ? " " + devise : ""); }
  // Un fonds non coté : le jour de sa dernière valeur, à la place d'une variation qu'il n'a pas.
  function dateFonds(v) { return v.valeur_du ? "au " + v.valeur_du.split("-").reverse().join("/") : ""; }
  // Une valeur suivie par un code (fonds) s'affiche par son nom ; le réglage, lui, garde le code.
  function nomDe(cle) { var v = etat.valeurs.filter(function (x) { return x.nom === cle || x.symbole === cle; })[0]; return v ? v.nom : cle; }
  function valeur() { return etat.valeurs.filter(function (v) { return v.nom === etat.choisie; })[0] || null; }

  function construire() {
    var page = I.vider(document.getElementById("page"));
    I.tete("Bourse", [I.bouton("Suivre une valeur", "or", ajouter, "plus")]);
    dom.valeurs = I.carte(null, null, "valeurs"); dom.trace = I.carte(null, null, "trace"); dom.porte = I.carte(null, null, "portefeuille"); dom.actus = I.carte(null, null, "presse");
    page.appendChild(el("div", "grille g-bourse", null, [dom.valeurs, dom.trace, dom.porte, dom.actus]));
    dom.pret = true;
  }
  function charger() {
    I.demander("bourse_portefeuille").then(function (r) { if (r.ok) { etat.portefeuille = r.portefeuille; dessinerPorte(); } });
    return I.demander("bourse").then(function (r) {
      etat.panne = !r.ok;
      if (!r.ok) { if (!etat.valeurs.length) dessiner(); return; }
      etat.valeurs = r.valeurs || []; etat.favoris = r.favoris || []; etat.introuvables = r.introuvables || [];
      if (etat.choisie) etat.choisie = nomDe(etat.choisie);
      if (!valeur()) { etat.choisie = etat.valeurs.length ? etat.valeurs[0].nom : null; etat.serie = null; etat.actus = []; }
      dessiner(); if (etat.choisie) serie();
    });
  }
  function dessiner() { dessinerValeurs(); dessinerTrace(); dessinerPorte(); dessinerActus(); }
  function serie() {
    var nom = etat.choisie, periode = etat.periode;
    I.demander("bourse_serie", { nom: nom, periode: periode }).then(function (r) { if (r.ok && etat.choisie === nom && etat.periode === periode) { etat.serie = r.serie; dessinerTrace(); } });
    I.demander("bourse_actus", { nom: nom }).then(function (r) { if (r.ok && etat.choisie === nom) { etat.actus = r.actus || []; dessinerActus(); } });
  }

  function dessinerValeurs() {
    var c = I.vider(dom.valeurs), l = el("div", "defile");
    if (etat.ajout) {
      var fermer = I.bouton("", "", fermerAjout, "fermer"); fermer.title = "Fermer";
      c.appendChild(I.entete("Suivre une valeur", [el("div", "act", null, [fermer])]));
      var boite = I.recherche(function () {}); boite.champ.maxLength = 40; boite.champ.value = etat.mot || "";
      boite.champ.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && boite.champ.value.trim()) chercher(boite.champ.value.trim()); });
      c.appendChild(boite);
      if (etat.trouvees && !etat.trouvees.length) l.appendChild(I.rien("Aucun résultat"));
      (etat.trouvees || []).forEach(function (x) {
        l.appendChild(I.ligne({ nom: x.nom || x.valeur, sous: [x.nom && x.nom !== x.valeur ? x.valeur : "", x.place].filter(Boolean).join(" · "), droite: I.ic("plus"), classe: "sel trouvee", action: function () { suivre(x.valeur); } }));
      });
      c.appendChild(l);
      boite.champ.focus();
      return;
    }
    c.appendChild(I.entete("Valeurs"));
    if (!etat.valeurs.length && !etat.introuvables.length) l.appendChild(I.rien(etat.panne ? "Cours indisponibles" : "Aucune valeur suivie"));
    etat.valeurs.forEach(function (v) {
      var b = I.ligne({ nom: v.nom, sous: [prix(v.cours, v.devise), dateFonds(v)].filter(Boolean).join(" · "), droite: v.valeur_du ? null : el("span", "d " + sens(v.variation), pct(v.variation)), classe: "sel valeur", choisie: v.nom === etat.choisie, action: function () { etat.choisie = v.nom; etat.serie = null; etat.actus = []; dessiner(); serie(); } });
      b.title = v.valeur_du ? "Fonds" : v.ouvert ? "Marché ouvert" : "Marché fermé";
      l.appendChild(b);
    });
    etat.introuvables.forEach(function (n) { l.appendChild(I.ligne({ nom: n, sous: "Cours indisponible", classe: "sel" })); });
    c.appendChild(l);
  }
  function courbe(points) {
    var s = document.createElementNS(NS, "svg"), W = 1000, H = 400;
    s.setAttribute("viewBox", "0 0 " + W + " " + H); s.setAttribute("preserveAspectRatio", "none"); s.setAttribute("class", "courbe"); s.setAttribute("aria-hidden", "true");
    var cs = points.map(function (p) { return p.c; }), mn = Math.min.apply(null, cs), mx = Math.max.apply(null, cs), e = mx - mn || 1, t0 = points[0].t, dt = points[points.length - 1].t - t0 || 1;
    var p = document.createElementNS(NS, "path");
    p.setAttribute("d", points.map(function (x, i) { return (i ? "L" : "M") + ((x.t - t0) / dt * W).toFixed(1) + " " + (12 + (1 - (x.c - mn) / e) * (H - 24)).toFixed(1); }).join(""));
    s.appendChild(p);
    return s;
  }
  function dessinerTrace() {
    var c = I.vider(dom.trace), v = valeur();
    if (!v) { c.appendChild(el("div", "seul", null, [I.rien(etat.panne || etat.introuvables.length ? "Cours indisponibles" : "Aucune valeur suivie")])); return; }
    var periodes = I.segments(PERIODES, etat.periode, function (k) { etat.periode = k; etat.serie = null; dessinerTrace(); serie(); });
    periodes.classList.add("periodes"); periodes.setAttribute("aria-label", "Période");
    var retirer = I.deuxTemps(I.bouton("", "", null, "corbeille"), "Ne plus suivre ?", function () {
      I.demander("bourse_suivre", { valeurs: etat.favoris.filter(function (n) { return n !== v.nom && n !== v.symbole; }) }).then(function (r) { if (!r.ok) return I.erreur(r); etat.choisie = null; charger(); });
    });
    retirer.title = "Ne plus suivre";
    var t = el("div", null, null, [el("b", null, v.nom), el("div", "gros", prix(v.cours, v.devise), v.valeur_du ? [] : [el("em", sens(v.variation), pct(v.variation))]), v.valeur_du ? el("div", null, dateFonds(v)) : null]);
    t.firstChild.title = v.symbole || "";
    var tete = I.entete(t, [el("div", "act", null, [periodes, retirer])]); tete.classList.add("cours");
    c.appendChild(tete);
    if (etat.serie && etat.serie.points.length > 1) c.appendChild(courbe(etat.serie.points)); else c.appendChild(el("div", "seul", null, [I.rien(etat.serie ? "Aucun cours" : "Chargement…")]));
  }
  function dessinerPorte() {
    var c = I.vider(dom.porte), p = etat.portefeuille, l = el("div", "defile");
    c.appendChild(I.entete("Portefeuille"));
    function rang(nom, v, devise, plus) { return I.ligne({ nom: nom, classe: "nu avoir", droite: el("span", "d", null, [el("em", sens(plus), plus === null || plus === undefined ? "" : pct(plus)), el("span", null, prix(v, devise))]) }); }
    if (p && p.lignes.length) {
      if (p.total) l.appendChild(rang("Total", p.total.valeur, p.devise, p.total.plusValuePct));
      p.lignes.forEach(function (x) { l.appendChild(rang(nomDe(x.valeur), x.valeurActuelle, x.devise, x.plusValuePct)); });
    } else l.appendChild(I.rien("Aucune part indiquée"));
    c.appendChild(l);
  }
  function dessinerActus() {
    var c = I.vider(dom.actus), l = el("div", "defile");
    c.appendChild(I.entete("Actualités"));
    if (!etat.actus.length) l.appendChild(I.rien("Aucune actualité"));
    etat.actus.forEach(function (a) { l.appendChild(I.ligne({ nom: a.titre, sous: a.source || " ", droite: a.quand ? a.quand.replace(/^il y a /, "") : null, classe: "titre-presse" })); });
    c.appendChild(l);
  }

  function ajouter() { etat.ajout = true; etat.trouvees = null; etat.mot = ""; dessinerValeurs(); }
  function fermerAjout() { etat.ajout = false; dessinerValeurs(); }
  function chercher(q) {
    I.demander("bourse_chercher", { q: q }).then(function (r) { if (!r.ok) return I.erreur(r); etat.mot = q; etat.trouvees = r.resultats || []; dessinerValeurs(); });
  }
  function suivre(nom) {
    if (etat.favoris.indexOf(nom) >= 0) return I.dire("Valeur déjà suivie");
    if (etat.favoris.length >= 8) return I.dire("Huit valeurs au maximum", "ko");
    I.demander("bourse_suivre", { valeurs: etat.favoris.concat([nom]) }).then(function (r) { if (!r.ok) return I.erreur(r); etat.ajout = false; etat.choisie = nom; charger(); });
  }
  I.page({ charger: function () { if (!dom.pret) construire(); charger(); }, chercher: ajouter, nouveau: ajouter, fermer: function () { if (etat.ajout) fermerAjout(); } });
})();
