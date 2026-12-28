// La page « Réglages », EN LECTURE : ce qui est réglé, famille par famille. Aucun champ de saisie ici : un réglage se
// change sur le site d'Igor. Clés et jetons : seulement « Présente » ou « Absente », jamais une valeur.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, dom = {}, etat = { r: null, cles: [], famille: null }, CLES = "\u0000cles";
  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.redemarrage = el("span", "dim redemarrage", "Redémarrage d'Igor requis"); dom.redemarrage.hidden = true;
    I.tete("Réglages", [dom.redemarrage]);
    var gauche = I.carte(null, null, "familles"); dom.liste = el("div", "defile"); gauche.appendChild(dom.liste);
    dom.detail = I.carte(null, null, "detail");
    page.appendChild(el("div", "grille g-menu", null, [gauche, dom.detail]));
    dom.pret = true;
  }
  function charger() {
    I.demander("reglages_cles").then(function (r) { if (r.ok) { etat.cles = r.cles || []; if (etat.r) dessiner(); } });
    return I.demander("reglages").then(function (r) { if (r.ok) { etat.r = r; if (etat.famille === null) etat.famille = r.familles.length ? r.familles[0].nom : CLES; dessiner(); } });
  }
  function cle(nom, groupe, present) { return I.ligne({ nom: nom, sous: groupe || null, droite: el("span", "d" + (present ? " vert" : ""), present ? "Présente" : "Absente"), classe: "nu cle" }); }
  function dessiner() {
    var l = I.vider(dom.liste), d = I.vider(dom.detail), r = etat.r, z = el("div", "defile");
    dom.redemarrage.hidden = !r.redemarrageAttendu;
    r.familles.map(function (f) { return [f.nom, f.nom]; }).concat([[CLES, "Clés"]]).forEach(function (f) {
      l.appendChild(I.ligne({ nom: f[1], classe: "sel nu", choisie: etat.famille === f[0], action: function () { etat.famille = f[0]; dessiner(); } }));
    });
    if (etat.famille === CLES) {
      d.appendChild(I.entete("Clés", [el("span", null, "Les clés ne s'affichent jamais ici.")]));
      r.secrets.forEach(function (s) { z.appendChild(cle(s.libelle, "", s.present)); });
      etat.cles.forEach(function (k) { z.appendChild(cle(k.nom, k.groupe, k.present)); });
      if (!z.firstChild) z.appendChild(I.rien("Aucune clé"));
    } else {
      var f = r.familles.filter(function (x) { return x.nom === etat.famille; })[0];
      d.appendChild(I.entete(f ? f.nom : "Réglages", [el("span", null, "Lecture seule")]));
      (f ? f.valeurs : []).forEach(function (v) { z.appendChild(I.ligne({ nom: v.libelle, sous: v.redemarrage ? "Redémarrage requis" : null, droite: el("span", "d lisible", v.valeur === "" ? "–" : v.valeur), classe: "nu reglage" })); });
    }
    d.appendChild(z);
  }
  I.page({ charger: function () { if (!dom.pret) construire(); charger(); } });
})();
