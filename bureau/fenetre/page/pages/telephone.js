// La page « Téléphone » : son état, le faire sonner, arrêter la sonnerie, « Sonner à son retour », et sa position :
// les coordonnées, et le quartier peint ici (fond.js) d'après des formes que le service rend. Rien n'est chargé.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, dom = {}, tel = null, position = null, cherche = false, sonneDepuis = 0, fond = null, fondA = 0, fondVoulu = 0, peindre = null;

  function construire() {
    var page = I.vider(document.getElementById("page"));
    I.tete("Téléphone");
    dom.corps = el("div", "grille g-cote");
    page.appendChild(dom.corps);
    dom.pret = true;
  }
  function charger() {
    return I.demander("telephone").then(function (r) {
      if (!r.ok) { if (r.erreur === "aucun_telephone") { tel = null; dessiner(); } return; }
      tel = r.telephone;
      if (tel && tel.position && (!position || (tel.position.at || 0) > (position.at || 0))) position = tel.position;
      dessiner();
    });
  }
  // Le quartier de CETTE position : redemandé quand elle change, montré seulement s'il est bien le sien.
  function lireFond() {
    if (!position || !position.at || fondVoulu === position.at) return;
    var a = fondVoulu = position.at;
    I.demander("telephone_fond").then(function (r) {
      if (!r.ok) { setTimeout(function () { if (fondVoulu === a) fondVoulu = 0; }, 60000); return; }
      fond = window.IgorFond.propre(r.fond); fondA = r.a;
      dessiner();
    });
  }
  function ligne(nom, valeur) { return I.ligne({ nom: nom, droite: valeur, classe: "nu" }); }
  function lieu() {
    var c = I.carte("Position", position && position.at ? [el("span", null, I.ilYA(position.at))] : null, "lieu");
    if (!position) { c.appendChild(el("div", "seul", null, [I.rien("Aucune position")])); return c; }
    if (fond && fondA === position.at) {
      var toile = document.createElement("canvas"), boite = el("div", "quartier", null, [toile, el("i"), el("div", "coordonnees lisible", position.lat.toFixed(5) + ", " + position.lon.toFixed(5)), el("small", null, "© OpenStreetMap")]);
      c.appendChild(boite);
      peindre = function () { window.IgorFond.peindre(toile, fond, { metres: 900, noms: true, precision: position.accuracy }); };
      return c;
    }
    c.appendChild(el("div", "seul", null, [el("div", "ici", null, [el("i")]), el("div", "gros lisible", position.lat.toFixed(5) + ", " + position.lon.toFixed(5)), position.at ? el("span", "dim", I.quand(position.at)) : null]));
    return c;
  }
  function dessiner() {
    var c = I.vider(dom.corps); peindre = null;
    c.classList.toggle("g-cote", !!tel);
    if (!tel) { c.appendChild(el("div", "seul", null, [el("b", null, "Aucun téléphone appairé"), I.bouton("Réessayer", "", charger)])); return; }
    var etat = I.carte(tel.joignable ? "Joignable" : "Hors ligne", [el("i", "point" + (tel.joignable ? " la" : ""))], "etat-tel"), p = position;
    etat.appendChild(ligne("Batterie", tel.batterie === null ? "–" : Math.round(tel.batterie) + " %" + (tel.enCharge ? " · En charge" : "")));
    etat.appendChild(ligne("Sonnerie", { normal: "Normale", vibrate: "Vibreur", silent: "Silencieux" }[tel.sonnerie] || tel.sonnerie || "–"));
    etat.appendChild(ligne("Vu", tel.vuA ? I.ilYA(tel.vuA) : "–"));
    etat.appendChild(ligne("Précision", p && p.accuracy !== null && p.accuracy !== undefined ? Math.round(p.accuracy) + " m" : "–"));
    var sonne = tel.sonne || Date.now() - sonneDepuis < 120000;       // demandé d'ici : le service met un moment à le savoir
    var pile = el("div", "pile", null, [etat, sonne ? I.bouton("Arrêter la sonnerie", "or large haute", function () {
      I.demander("silence").then(function (r) { if (!r.ok) return I.erreur(r); sonneDepuis = 0; I.dire("Sonnerie arrêtée", "bon"); charger(); });
    }, "stop") : I.bouton("Faire sonner", "or large haute", function () {
      I.demander("sonner").then(function (r) { if (!r.ok) return I.erreur(r); var oui = r.etat === "sonne"; if (oui) sonneDepuis = Date.now(); I.dire(oui ? "Sonnerie en cours" : "Téléphone hors ligne", oui ? "bon" : "ko"); charger(); });
    }, "rappels")]);
    var actualiser = I.bouton(cherche ? "Actualisation…" : "Actualiser la position", "large haute", function () {
      if (cherche) return;
      cherche = true; dessiner();
      I.demander("telephone", { position: true }).then(function (r) {
        cherche = false;
        if (!r.ok) { I.erreur(r); return dessiner(); }
        if (r.position && r.position.position) position = r.position.position;
        I.dire({ fraiche: "Position actualisée", ancienne: "Dernière position connue", hors_ligne: "Téléphone hors ligne" }[r.position && r.position.etat] || "Aucune position", r.position && r.position.etat === "fraiche" ? "bon" : "ko");
        dessiner();
      });
    }, "relancer");
    actualiser.disabled = cherche;
    pile.appendChild(actualiser);
    var retour = I.carte(null);
    retour.appendChild(I.ligne({ nom: "Sonner à son retour", classe: "nu", droite: I.interrupteur(!!tel.attente, "Sonner à son retour", function (v) {
      I.demander("attente", { active: v }).then(function (r) { if (!r.ok) I.erreur(r); else if (v) I.dire("Sonnerie programmée", "bon"); charger(); });
    }) }));
    pile.appendChild(retour);
    c.appendChild(lieu()); c.appendChild(pile);
    if (peindre) peindre();
    lireFond();
  }
  window.addEventListener("resize", function () { if (peindre) peindre(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (peindre) peindre(); });
  I.page({ charger: function () { if (!dom.pret) construire(); charger(); } });
  setInterval(function () { if (dom.pret && tel && !document.hidden) charger(); }, 15000);
})();
