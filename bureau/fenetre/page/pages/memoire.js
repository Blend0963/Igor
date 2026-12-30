// La page « Mémoire » : ce qu'Igor sait, par catégorie ; chercher, ajouter, modifier, supprimer (cela se rattrape :
// « Oubliés », puis « Restaurer »), et tout effacer : le mot se tape dans la fenêtre du service d'Igor, jamais ici.
(function () {
  "use strict";
  var I = window.Igor, el = I.el;
  var CATEGORIES = [["identity", "Identité"], ["preference", "Préférences"], ["baseline", "Habitudes"], ["device", "Appareils"], ["pattern", "Observations"], ["correction", "Corrections"]];
  var ORIGINES = { site: "site", telephone: "téléphone", mur: "mur", voix: "voix", bureau: "ordinateur", autoradio: "voiture", tablette: "tablette", montre: "montre", oreille: "voix" };
  var OUBLIES = "\u0000oublies";
  var dom = {}, etat = { q: "", categorie: "", faits: [], oublies: [], ouvert: null };      // `ouvert` : l'identifiant du souvenir modifié, ou « nouveau »

  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.cherche = I.recherche(function (v) { clearTimeout(dom.t); dom.t = setTimeout(function () { etat.q = v; charger(); }, 300); });
    I.tete("Mémoire", [dom.cherche, I.bouton("Ajouter", "or", nouveau, "plus")]);
    var gauche = I.carte(null, null, "categories");
    dom.categories = el("div", "defile"); dom.liste = el("div", "defile");
    gauche.appendChild(dom.categories);
    gauche.appendChild(el("div", "pied", null, [I.bouton("Tout effacer", "danger large", toutEffacer, "corbeille")]));
    var droite = I.carte(null); droite.appendChild(dom.liste);
    page.appendChild(el("div", "grille g-menu", null, [gauche, droite]));
    dom.pret = true;
  }
  function toutEffacer() {
    I.demander("memoire_effacer").then(function (r) {
      if (!r.ok) return I.erreur(r);
      if (!r.nombre) return I.dire("Aucun souvenir");
      I.dire("Confirmation demandée : " + r.nombre + " souvenir" + (r.nombre > 1 ? "s" : ""));
      I.demander("memoire_effacer_confirmer").then(function (c) { if (!c.ok) return I.erreur(c); I.dire("Mémoire effacée", "bon"); charger(); });
    });
  }

  function charger() {
    return I.demander("memoire", etat.q ? { q: etat.q } : {}).then(function (r) {
      if (!r.ok) return;
      etat.faits = r.faits || []; etat.oublies = r.oublies || [];
      dessiner();
    });
  }
  function nomDe(c) { return (CATEGORIES.filter(function (x) { return x[0] === c; })[0] || [c, c])[1]; }
  function rangDe(f) { var i = CATEGORIES.findIndex(function (c) { return c[0] === f.categorie; }); return i < 0 ? 99 : i; }

  function dessiner() {
    // Une saisie ouverte est gardée telle quelle (son texte, le curseur) quand la liste se redessine : une recherche, par exemple.
    if (dom.saisie && dom.saisie.pour !== etat.ouvert) dom.saisie = null;
    var tenu = dom.saisie && dom.saisie.boite.contains(document.activeElement) ? document.activeElement : null, neuve = !dom.saisie;
    var g = I.vider(dom.categories), l = I.vider(dom.liste);
    [["", "Tout", etat.faits.length]].concat(CATEGORIES.map(function (c) { return [c[0], c[1], etat.faits.filter(function (f) { return f.categorie === c[0]; }).length]; }), [[OUBLIES, "Oubliés", etat.oublies.length]]).forEach(function (c) {
      g.appendChild(I.ligne({ nom: c[1], droite: String(c[2]), classe: "sel nu", choisie: etat.categorie === c[0], action: function () { etat.categorie = c[0]; etat.ouvert = null; dessiner(); } }));
    });
    if (etat.ouvert === "nouveau") l.appendChild(gardee(null));
    if (etat.categorie === OUBLIES) {
      if (!etat.oublies.length) l.appendChild(I.rien("Aucun souvenir"));
      etat.oublies.forEach(function (f) {
        l.appendChild(I.ligne({ nom: f.texte, sous: I.ilYA(f.a), classe: "grand long souvenir oubli", droite: I.bouton("Restaurer", "", function () {
          I.demander("memoire_rendre", { id: f.id }).then(function (r) { if (!r.ok) return I.erreur(r); I.dire("Souvenir restauré", "bon"); charger(); });
        }) }));
      });
      return;
    }
    var vus = etat.faits.filter(function (f) { return !etat.categorie || f.categorie === etat.categorie; }).sort(function (a, b) { return rangDe(a) - rangDe(b); });
    if (!vus.length && etat.ouvert !== "nouveau") l.appendChild(I.rien(etat.q ? "Aucun résultat" : "Aucun souvenir"));
    vus.forEach(function (f) { l.appendChild(etat.ouvert === f.id ? gardee(f) : souvenir(f)); });
    if (tenu && tenu.isConnected) tenu.focus();
    else if (neuve && dom.saisie) dom.saisie.boite.querySelector("input").focus();
  }
  function souvenir(f) {
    var modifier = I.bouton("", "", function () { etat.ouvert = f.id; dessiner(); }, "crayon"), supprimer = I.deuxTemps(I.bouton("", "", null, "corbeille"), "Supprimer ?", function () {
      I.demander("memoire_oublier", { id: f.id }).then(function (r) { if (!r.ok) return I.erreur(r); I.dire("Souvenir supprimé", "bon"); charger(); });
    });
    modifier.title = "Modifier"; supprimer.title = "Supprimer";
    var l = I.ligne({ nom: f.texte, sous: nomDe(f.categorie) + (f.porte && ORIGINES[f.porte] ? " · " + ORIGINES[f.porte] : ""), classe: "grand long souvenir", droite: el("div", "act", null, [modifier, supprimer]) });
    l.title = I.ilYA(f.a); l.querySelector("b").classList.add("lisible");
    return l;
  }
  function gardee(f) { if (!dom.saisie) dom.saisie = { pour: etat.ouvert, boite: saisie(f) }; return dom.saisie.boite; }
  // Le même champ pour ajouter et pour modifier : le texte, sa catégorie, Enregistrer.
  function saisie(f) {
    var c = I.champ("text", "", "Souvenir"), s = I.liste(CATEGORIES, f ? f.categorie : CATEGORIES.some(function (x) { return x[0] === etat.categorie; }) ? etat.categorie : "preference");
    c.value = f ? f.texte : ""; c.maxLength = 500; c.setAttribute("aria-label", "Souvenir");
    function fermer() { etat.ouvert = null; dessiner(); }
    var enregistrer = I.unique(function () {
      var t = c.value.trim();
      if (!f) {
        if (t.length < 2) return c.focus();
        return I.demander("memoire_ajouter", { texte: t, categorie: s.value }).then(function (r) { if (!r.ok) return I.erreur(r); I.dire("Souvenir ajouté", "bon"); etat.ouvert = null; charger(); });
      }
      var a = { id: f.id };
      if (t.length >= 2 && t !== f.texte) a.texte = t;
      if (s.value !== f.categorie) a.categorie = s.value;
      etat.ouvert = null;
      if (!a.texte && !a.categorie) return dessiner();
      return I.demander("memoire_corriger", a).then(function (r) { if (!r.ok) I.erreur(r); else I.dire("Souvenir modifié", "bon"); charger(); });
    });
    c.addEventListener("keydown", function (ev) { if (ev.key === "Enter") enregistrer(); if (ev.key === "Escape") { ev.stopPropagation(); fermer(); } });
    return el("div", "form saisir", null, [c, el("div", "act", null, [el("span", "choix", null, [s, I.ic("droite")]), I.bouton("Annuler", "", fermer), I.bouton("Enregistrer", "or", enregistrer)])]);
  }
  function nouveau() { if (etat.categorie === OUBLIES) etat.categorie = ""; etat.ouvert = "nouveau"; dessiner(); }

  I.page({
    occupee: function () { return !!etat.ouvert; },
    charger: function () { if (!dom.pret) construire(); if (!etat.ouvert) charger(); },
    nouveau: nouveau,
    chercher: function () { dom.cherche.champ.focus(); dom.cherche.champ.select(); },
    fermer: function () { if (etat.ouvert) { etat.ouvert = null; dessiner(); } },
  });
})();
