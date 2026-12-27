// La page « Mémoire » : ce qu'Igor sait, par catégorie ; chercher, ajouter, corriger, oublier (cela se rattrape :
// « rendre »), et tout effacer : le mot se tape dans la fenêtre du service d'Igor, jamais dans cette page.
(function () {
  "use strict";
  var I = window.Igor, el = I.el;
  var CATEGORIES = [["identity", "Qui vous êtes"], ["preference", "Vos préférences"], ["baseline", "Vos habitudes"], ["device", "Vos appareils"], ["pattern", "Ce qu'Igor a remarqué"], ["correction", "Vos corrections"]];
  var PORTES = { site: "le site", telephone: "le téléphone", mur: "le mur", voix: "la voix", bureau: "ce PC", autoradio: "la voiture", tablette: "la tablette", montre: "la montre", oreille: "la voix" };
  var dom = {}, etat = { q: "", categorie: "", faits: [], oublies: [], corrige: null, voirOublies: false };

  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.sous = el("p", null, "");
    dom.cherche = I.champ("text", "", "Chercher dans la mémoire");
    dom.cherche.addEventListener("input", function () { clearTimeout(dom.t); dom.t = setTimeout(function () { etat.q = dom.cherche.value.trim(); charger(); }, 300); });
    dom.filtres = el("div", "filtres");
    dom.liste = el("div", "defile creux");
    dom.ajout = I.champ("text", "", "Un souvenir à ajouter (par exemple : « Je préfère le thé au café »)"); dom.ajout.maxLength = 500;
    dom.categorie = I.champ("select");
    CATEGORIES.forEach(function (c) { dom.categorie.appendChild(I.option(c[0], c[1])); });
    dom.categorie.value = "preference";
    dom.ajout.addEventListener("keydown", function (ev) { if (ev.key === "Enter") ajouter(); });
    var effacer = I.bouton("Tout effacer…", "danger", function () {
      I.demander("memoire_effacer").then(function (r) {
        if (!r.ok) return I.erreur(r);
        if (!r.nombre) return I.dire("La mémoire est déjà vide.");
        I.dire(r.nombre + " souvenir" + (r.nombre > 1 ? "s" : "") + " : confirmez dans la fenêtre qui s'ouvre.");
        I.demander("memoire_effacer_confirmer").then(function (c) { if (!c.ok) return I.erreur(c); I.dire("Mémoire effacée (" + c.efface + ").", "bon"); charger(); });
      });
    }, "corbeille");
    page.appendChild(el("div", "tete", null, [el("div", null, null, [el("h1", null, "Mémoire"), dom.sous]), el("div", "outils", null, [effacer])]));
    page.appendChild(el("div", "pied", null, [dom.cherche, dom.filtres]));
    dom.cherche.classList.add("pousse");
    page.appendChild(dom.liste);
    dom.liste.classList.add("pousse");
    page.appendChild(el("div", "pied", null, [dom.ajout, dom.categorie, I.bouton("Ajouter", "fort", ajouter, "plus")]));
    dom.ajout.classList.add("pousse");
    dom.pret = true;
  }

  function charger() {
    var a = {};
    if (etat.q) a.q = etat.q;
    if (etat.categorie) a.categorie = etat.categorie;
    return I.demander("memoire", a).then(function (r) {
      if (!r.ok) return;
      etat.faits = r.faits || []; etat.oublies = r.oublies || [];
      dom.sous.textContent = etat.faits.length + " souvenir" + (etat.faits.length > 1 ? "s" : "") + (r.apprentissage === "auto" ? " · Igor apprend aussi de lui-même" : " · Igor ne retient que ce que vous lui dites de retenir");
      dessiner();
    });
  }
  function nomDe(c) { return (CATEGORIES.filter(function (x) { return x[0] === c; })[0] || [c, c])[1]; }

  function dessiner() {
    I.vider(dom.filtres);
    [["", "Tout"]].concat(CATEGORIES).forEach(function (c) {
      dom.filtres.appendChild(I.bouton(c[1], etat.categorie === c[0] && !etat.voirOublies ? "on" : "", function () { etat.categorie = c[0]; etat.voirOublies = false; charger(); }));
    });
    if (etat.oublies.length || etat.voirOublies) dom.filtres.appendChild(I.bouton("Oubliés (" + etat.oublies.length + ")", etat.voirOublies ? "on" : "", function () { etat.voirOublies = !etat.voirOublies; dessiner(); }));
    var l = I.vider(dom.liste);
    if (etat.voirOublies) {
      if (!etat.oublies.length) l.appendChild(el("div", "rien", "Rien d'oublié récemment."));
      etat.oublies.forEach(function (f) {
        l.appendChild(el("div", "souvenir oubli", null, [el("span", null, f.texte), el("em", null, I.ilYA(f.a)), I.bouton("Rendre", "", function () {
          I.demander("memoire_rendre", { id: f.id }).then(function (r) { if (!r.ok) return I.erreur(r); I.dire("Souvenir rendu.", "bon"); charger(); });
        })]));
      });
      return;
    }
    if (!etat.faits.length) l.appendChild(el("div", "rien", etat.q ? "Aucun souvenir ne contient cela." : "Igor ne sait encore rien ici."));
    var groupe = null;
    etat.faits.slice().sort(function (a, b) { return CATEGORIES.findIndex(function (c) { return c[0] === a.categorie; }) - CATEGORIES.findIndex(function (c) { return c[0] === b.categorie; }); }).forEach(function (f) {
      if (f.categorie !== groupe && !etat.categorie) { groupe = f.categorie; l.appendChild(el("div", "et", nomDe(groupe))).classList.add("entete"); }
      l.appendChild(etat.corrige === f.id ? ligneCorrigee(f) : ligne(f));
    });
  }
  function ligne(f) {
    var oublier = I.deuxTemps(I.bouton("Oublier", "plat"), "Oublier ?", function () {
      I.demander("memoire_oublier", { id: f.id }).then(function (r) { if (!r.ok) return I.erreur(r); I.dire("Oublié. « Oubliés » permet de le rendre.", "bon"); charger(); });
    });
    return el("div", "souvenir", null, [el("span", "lisible", f.texte), el("em", null, (f.porte && PORTES[f.porte] ? "par " + PORTES[f.porte] + " · " : "") + I.ilYA(f.a)),
      I.bouton("", "plat", function () { etat.corrige = f.id; dessiner(); }, "crayon"), oublier]);
  }
  function ligneCorrigee(f) {
    var c = I.champ("text"), s = I.champ("select");
    c.value = f.texte; c.maxLength = 500;
    CATEGORIES.forEach(function (x) { s.appendChild(I.option(x[0], x[1])); });
    s.value = f.categorie;
    function garder() {
      var t = c.value.trim(), a = { id: f.id };
      if (t.length >= 2 && t !== f.texte) a.texte = t;
      if (s.value !== f.categorie) a.categorie = s.value;
      etat.corrige = null;
      if (!a.texte && !a.categorie) return dessiner();
      I.demander("memoire_corriger", a).then(function (r) { if (!r.ok) I.erreur(r); else I.dire("Corrigé.", "bon"); charger(); });
    }
    c.addEventListener("keydown", function (ev) { if (ev.key === "Enter") garder(); if (ev.key === "Escape") { ev.stopPropagation(); etat.corrige = null; dessiner(); } });
    setTimeout(function () { c.focus(); }, 0);
    return el("div", "souvenir", null, [c, s, I.bouton("Garder", "fort", garder, "ok"), I.bouton("Annuler", "plat", function () { etat.corrige = null; dessiner(); })]);
  }
  function ajouter() {
    var t = dom.ajout.value.trim();
    if (t.length < 2) return dom.ajout.focus();
    I.demander("memoire_ajouter", { texte: t, categorie: dom.categorie.value }).then(function (r) {
      if (!r.ok) return I.erreur(r);
      dom.ajout.value = ""; I.dire("Igor s'en souviendra.", "bon"); charger();
    });
  }

  I.page({
    charger: function () { if (!dom.pret) construire(); charger(); },
    nouveau: function () { dom.ajout.focus(); },
    chercher: function () { dom.cherche.focus(); dom.cherche.select(); },
    fermer: function () { if (etat.corrige) { etat.corrige = null; dessiner(); } },
  });
})();
