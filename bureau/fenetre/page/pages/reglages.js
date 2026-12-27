// La page « Réglages d'Igor », EN LECTURE : ce qui est réglé, famille par famille. Aucun champ de saisie ici : un
// réglage se change sur le site d'Igor. Clés et jetons : seulement « présente » ou « absente », jamais une valeur.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, dom = {}, etat = { r: null, cles: [], famille: null };
  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.sous = el("p", null, "En lecture. Les réglages se changent sur le site d'Igor.");
    page.appendChild(el("div", "tete", null, [el("div", null, null, [el("h1", null, "Réglages d'Igor"), dom.sous])]));
    page.appendChild(el("div", "note-fixe creux", null, [I.ic("reglages"), el("span", null, "Les clés et les jetons ne s'affichent nulle part et ne se saisissent pas ici : on voit seulement s'ils sont présents.")]));
    dom.liste = el("div", "defile"); dom.detail = el("div", "detail");
    page.appendChild(el("div", "deux", null, [el("div", "liste", null, [dom.liste]), dom.detail]));
    dom.pret = true;
  }
  function charger() {
    I.demander("reglages_cles").then(function (r) { if (r.ok) { etat.cles = r.cles || []; if (etat.r) dessiner(); } });
    return I.demander("reglages").then(function (r) { if (r.ok) { etat.r = r; if (etat.famille === null) etat.famille = r.familles.length ? r.familles[0].nom : "\u0000cles"; dessiner(); } });
  }
  function etatCle(present) { return el("span", "puce " + (present ? "ve" : ""), present ? "Présente" : "Absente"); }
  function dessiner() {
    var l = I.vider(dom.liste), d = I.vider(dom.detail), r = etat.r;
    if (r.redemarrageAttendu) dom.sous.textContent = "En lecture. Un redémarrage d'Igor est attendu pour appliquer un réglage.";
    r.familles.concat([{ nom: "\u0000cles", libelle: "Clés et jetons" }]).forEach(function (f) {
      var nom = f.libelle || f.nom, b = el("button", "lg" + (etat.famille === f.nom ? " on" : ""), null, [el("div", "h", null, [el("b", null, nom), el("em", null, String(f.valeurs ? f.valeurs.length : r.secrets.length + etat.cles.length))])]);
      b.type = "button"; b.addEventListener("click", function () { etat.famille = f.nom; dessiner(); });
      l.appendChild(b);
    });
    var t = el("div", "defile creux table"); t.classList.add("porte");
    if (etat.famille === "\u0000cles") {
      r.secrets.forEach(function (s) { t.appendChild(el("div", "rang", null, [el("b", null, s.libelle), etatCle(s.present)])); });
      etat.cles.forEach(function (k) { t.appendChild(el("div", "rang", null, [el("b", null, k.nom + (k.groupe ? " · " + k.groupe : "")), etatCle(k.present)])); });
      if (!t.firstChild) t.appendChild(el("div", "rien", "Aucune clé déclarée."));
    } else {
      var f = r.familles.filter(function (x) { return x.nom === etat.famille; })[0];
      (f ? f.valeurs : []).forEach(function (v) { t.appendChild(el("div", "rang", null, [el("b", null, v.libelle), v.redemarrage ? el("span", "puce", "Redémarrage") : null, el("span", "v lisible", v.valeur === "" ? "–" : v.valeur)])); });
    }
    d.appendChild(t);
  }
  I.page({ charger: function () { if (!dom.pret) construire(); charger(); } });
})();
