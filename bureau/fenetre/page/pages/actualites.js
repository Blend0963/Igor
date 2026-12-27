// La page « Actualités » : les titres par thème, en texte. Aucun lien ne s'ouvre d'ici (la fenêtre n'a ni réseau ni
// droit de lancer un navigateur) : l'article se lit sur le téléphone ou le site.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, dom = {}, etat = { themes: [], choisi: null };
  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.filtres = el("div", "filtres"); dom.liste = el("div", "defile creux pousse");
    page.appendChild(el("div", "tete", null, [el("div", null, null, [el("h1", null, "Actualités"), el("p", null, "Les titres choisis par Igor. Les articles se lisent sur le téléphone ou le site.")]),
      el("div", "outils", null, [I.bouton("Relire", "", charger, "ok")])]));
    page.appendChild(dom.filtres); page.appendChild(dom.liste);
    dom.pret = true;
  }
  function charger() {
    return I.demander("actualites").then(function (r) {
      if (!r.ok) return;
      etat.themes = r.themes || [];
      if (!etat.themes.some(function (t) { return t.id === etat.choisi; })) etat.choisi = etat.themes.length ? etat.themes[0].id : null;
      dessiner();
    });
  }
  function dessiner() {
    var f = I.vider(dom.filtres), l = I.vider(dom.liste);
    etat.themes.forEach(function (t) { f.appendChild(I.bouton(t.nom, t.id === etat.choisi ? "on" : "", function () { etat.choisi = t.id; dessiner(); })); });
    var theme = etat.themes.filter(function (t) { return t.id === etat.choisi; })[0];
    if (!theme) return l.appendChild(el("div", "rien", "Aucune actualité pour le moment."));
    theme.titres.forEach(function (a) { l.appendChild(el("div", "article lisible", null, [el("b", null, a.titre), el("i", null, [a.source, a.quand].filter(Boolean).join(" · "))])); });
  }
  I.page({ charger: function () { if (!dom.pret) construire(); charger(); } });
})();
