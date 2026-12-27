// La page « Bourse », en lecture : les valeurs suivies, une courbe, les titres de presse (texte seul, aucun lien),
// le portefeuille. Suivre ou ne plus suivre une valeur. Aucun ordre, aucun achat : Igor ne fait que montrer.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, NS = "http://www.w3.org/2000/svg";
  var PERIODES = { jour: "1 j", "3jours": "3 j", semaine: "1 sem", mois: "1 mois", "6mois": "6 mois", an: "1 an", "5ans": "5 ans" };
  var dom = {}, etat = { valeurs: [], favoris: [], choisie: null, periode: "mois", serie: null, actus: [], portefeuille: null };

  function pct(v) { return el("span", v === null || v === undefined ? "" : v >= 0 ? "haut chif" : "bas chif", v === null || v === undefined ? "–" : (v >= 0 ? "+" : "") + I.nombre(v, 2) + " %"); }
  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.sous = el("p");
    dom.cherche = I.champ("text", "", "Suivre une valeur (nom ou symbole)"); dom.cherche.maxLength = 40;
    dom.cherche.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && dom.cherche.value.trim()) chercher(dom.cherche.value.trim()); });
    page.appendChild(el("div", "tete", null, [el("div", null, null, [el("h1", null, "Bourse"), dom.sous]), el("div", "outils", null, [dom.cherche])]));
    dom.tuiles = el("div", "tuiles"); dom.resultats = el("div", "filtres"); dom.bas = el("div", "deux");
    page.appendChild(dom.resultats); page.appendChild(dom.tuiles); page.appendChild(dom.bas);
    dom.pret = true;
  }
  function charger() {
    I.demander("bourse_portefeuille").then(function (r) { if (r.ok) { etat.portefeuille = r.portefeuille; dessinerBas(); } });
    return I.demander("bourse").then(function (r) {
      if (!r.ok) return;
      etat.valeurs = r.valeurs || []; etat.favoris = r.favoris || [];
      dom.sous.textContent = "En lecture : " + etat.valeurs.length + " valeur" + (etat.valeurs.length > 1 ? "s" : "") + " suivie" + (etat.valeurs.length > 1 ? "s" : "") + (r.introuvables && r.introuvables.length ? " · introuvable : " + r.introuvables.join(", ") : "");
      if (!etat.choisie || !etat.valeurs.some(function (v) { return v.nom === etat.choisie; })) etat.choisie = etat.valeurs.length ? etat.valeurs[0].nom : null;
      dessiner(); if (etat.choisie) serie();
    });
  }
  function dessiner() {
    var t = I.vider(dom.tuiles);
    if (!etat.valeurs.length) t.appendChild(el("div", "rien", "Aucune valeur suivie. Cherchez-en une ci-dessus."));
    etat.valeurs.forEach(function (v) {
      var b = el("button", "tuile" + (v.nom === etat.choisie ? " on" : ""), null, [el("b", null, v.nom), el("strong", null, I.nombre(v.cours, 2) + " " + v.devise), el("i", null, null, [pct(v.variation), document.createTextNode(v.ouvert ? " · ouvert" : " · fermé")])]);
      b.type = "button";
      b.addEventListener("click", function () { etat.choisie = v.nom; etat.serie = null; etat.actus = []; dessiner(); serie(); });
      t.appendChild(b);
    });
    dessinerBas();
  }
  function serie() {
    var nom = etat.choisie;
    I.demander("bourse_serie", { nom: nom, periode: etat.periode }).then(function (r) { if (r.ok && etat.choisie === nom) { etat.serie = r.serie; dessinerBas(); } });
    I.demander("bourse_actus", { nom: nom }).then(function (r) { if (r.ok && etat.choisie === nom) { etat.actus = r.actus || []; dessinerBas(); } });
  }
  function courbe(points) {
    var s = document.createElementNS(NS, "svg"), W = 600, H = 190;
    s.setAttribute("viewBox", "0 0 " + W + " " + H); s.setAttribute("preserveAspectRatio", "none"); s.setAttribute("class", "courbe");
    var cs = points.map(function (p) { return p.c; }), mn = Math.min.apply(null, cs), mx = Math.max.apply(null, cs), e = mx - mn || 1, t0 = points[0].t, dt = points[points.length - 1].t - t0 || 1;
    [0.25, 0.5, 0.75].forEach(function (f) { var l = document.createElementNS(NS, "line"); l.setAttribute("x1", 0); l.setAttribute("x2", W); l.setAttribute("y1", H * f); l.setAttribute("y2", H * f); s.appendChild(l); });
    var p = document.createElementNS(NS, "path");
    p.setAttribute("d", points.map(function (x, i) { return (i ? "L" : "M") + ((x.t - t0) / dt * W).toFixed(1) + " " + (8 + (1 - (x.c - mn) / e) * (H - 16)).toFixed(1); }).join(""));
    s.appendChild(p);
    return s;
  }
  function dessinerBas() {
    if (!dom.bas) return;
    var b = I.vider(dom.bas), g = el("div", "detail"), d = el("div", "agenda-cote");
    if (etat.choisie) {
      var filtres = el("div", "filtres");
      Object.keys(PERIODES).forEach(function (k) { filtres.appendChild(I.bouton(PERIODES[k], k === etat.periode ? "on" : "", function () { etat.periode = k; etat.serie = null; dessinerBas(); serie(); })); });
      filtres.appendChild(el("span", "pousse"));
      filtres.appendChild(I.deuxTemps(I.bouton("Ne plus suivre", "plat"), "Ne plus suivre ?", function () {
        I.demander("bourse_suivre", { valeurs: etat.favoris.filter(function (n) { return n !== etat.choisie; }) }).then(function (r) { if (!r.ok) return I.erreur(r); etat.choisie = null; charger(); });
      }));
      var carte = el("div", "carte");
      carte.appendChild(el("div", "et", etat.choisie + (etat.serie && etat.serie.symbole ? " · " + etat.serie.symbole : "")));
      if (etat.serie && etat.serie.points.length > 1) carte.appendChild(courbe(etat.serie.points)); else carte.appendChild(el("div", "rien", etat.serie ? "Pas de cours sur cette période." : "…"));
      g.appendChild(filtres); g.appendChild(carte);
      var actus = el("div", "defile");
      etat.actus.forEach(function (a) { actus.appendChild(el("div", "article", null, [el("b", null, a.titre), el("i", null, [a.source, a.quand].filter(Boolean).join(" · "))])); });
      g.appendChild(actus);
    }
    var p = etat.portefeuille;
    d.appendChild(el("div", "et", "Portefeuille (lecture)"));
    if (p && p.lignes.length) {
      var t = el("div", "defile creux table"); t.classList.add("porte");
      if (p.total) t.appendChild(el("div", "rang", null, [el("b", null, "Total"), el("span", "v", I.nombre(p.total.valeur, 2) + " " + p.devise), pct(p.total.plusValuePct)]));
      p.lignes.forEach(function (l) { t.appendChild(el("div", "rang", null, [el("b", null, l.valeur), el("span", "v", I.nombre(l.valeurActuelle, 2) + " " + l.devise), pct(l.plusValuePct)])); });
      d.appendChild(t);
      d.appendChild(el("div", "mini", "Le portefeuille se remplit sur le site. D'ici, rien ne l'écrit."));
    } else d.appendChild(el("div", "rien", "Aucun portefeuille renseigné sur le site."));
    b.appendChild(g); b.appendChild(d);
  }
  function chercher(q) {
    I.demander("bourse_chercher", { q: q }).then(function (r) {
      var z = I.vider(dom.resultats);
      if (!r.ok) return I.erreur(r);
      if (!r.resultats.length) return I.dire("Aucune valeur de ce nom.", "ko");
      r.resultats.forEach(function (x) {
        z.appendChild(I.bouton("+ " + x.valeur + (x.nom ? " · " + x.nom : "") + (x.place ? " (" + x.place + ")" : ""), "", function () {
          if (etat.favoris.indexOf(x.valeur) >= 0) return I.dire("Déjà suivie.");
          if (etat.favoris.length >= 8) return I.dire("Huit valeurs au plus.", "ko");
          I.demander("bourse_suivre", { valeurs: etat.favoris.concat([x.valeur]) }).then(function (s) { if (!s.ok) return I.erreur(s); I.vider(dom.resultats); dom.cherche.value = ""; etat.choisie = x.valeur; charger(); });
        }));
      });
      z.appendChild(I.bouton("Fermer", "plat", function () { I.vider(dom.resultats); }));
    });
  }
  I.page({ charger: function () { if (!dom.pret) construire(); charger(); }, chercher: function () { dom.cherche.focus(); }, nouveau: function () { dom.cherche.focus(); } });
})();
