// La page « Actualités » : les titres par thème, en texte. Aucun lien ne s'ouvre d'ici (la fenêtre n'a ni réseau ni
// droit de lancer un navigateur).
(function () {
  "use strict";
  var I = window.Igor, el = I.el, dom = {}, etat = { themes: [], choisi: null };
  function construire() {
    var page = I.vider(document.getElementById("page")), relire = I.bouton("", "", charger, "relancer");
    relire.title = "Actualiser";
    dom.themes = el("div"); dom.liste = el("div", "grille g-titres");
    I.tete("Actualités", [dom.themes, relire]);
    page.appendChild(dom.liste);
    dom.pret = true;
  }
  function charger() {
    return I.demander("actualites").then(function (r) {
      if (!r.ok) return;
      etat.themes = r.themes || [];
      if (!etat.themes.some(function (t) { return t.id === etat.choisi; })) etat.choisi = etat.themes.length ? etat.themes[0].id : null;
      var s = I.segments(etat.themes.map(function (t) { return [t.id, t.nom]; }), etat.choisi, function (v) { etat.choisi = v; dessiner(); });
      s.classList.add("themes"); s.setAttribute("aria-label", "Thème"); s.hidden = !etat.themes.length;
      dom.themes.replaceWith(s); dom.themes = s;
      dessiner();
    });
  }
  function dessiner() {
    var l = I.vider(dom.liste), theme = etat.themes.filter(function (t) { return t.id === etat.choisi; })[0];
    if (!theme || !theme.titres.length) return l.appendChild(I.rien("Aucune actualité"));
    theme.titres.forEach(function (a) {
      l.appendChild(el("section", "carte article lisible", null, [el("h3", null, a.titre), el("span", null, [a.source, (a.quand || "").replace(/^il y a /, "")].filter(Boolean).join(" · "))]));
    });
    l.scrollTop = 0;
  }
  I.page({ charger: function () { if (!dom.pret) construire(); charger(); } });
})();
