// La page « Retrouver mon téléphone » : son état, le faire sonner, arrêter la sonnerie, « prévenir à son retour »,
// et sa position EN TEXTE (coordonnées, précision, âge) : aucune carte, aucun fond de carte, rien n'est chargé.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, dom = {}, tel = null, position = null, cherche = false;

  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom.sous = el("p");
    page.appendChild(el("div", "tete", null, [el("div", null, null, [el("h1", null, "Retrouver mon téléphone"), dom.sous])]));
    dom.corps = el("div", "deux");
    page.appendChild(dom.corps);
    dom.pret = true;
  }
  function charger() {
    return I.demander("telephone").then(function (r) {
      if (!r.ok) { if (r.erreur === "aucun_telephone") { tel = null; dessiner(true); } return; }
      tel = r.telephone; if (tel && tel.position) position = position || tel.position;
      dessiner();
    });
  }
  function ligne(nom, valeur, classe) { return el("div", "rang", null, [el("b", null, nom), el("span", "v " + (classe || ""), valeur)]); }
  function dessiner(aucun) {
    var c = I.vider(dom.corps);
    if (aucun || !tel) { dom.sous.textContent = ""; c.appendChild(el("div", "seul", null, [el("b", null, "Aucun téléphone relié"), el("i", null, "Le téléphone s'appaire depuis l'application Igor.")])); return; }
    dom.sous.textContent = tel.joignable ? "Le téléphone répond." : "Le téléphone ne répond pas" + (tel.vuA ? " (vu " + I.ilYA(tel.vuA) + ")." : ".");
    var etat = el("div", "carte pousse table");
    etat.appendChild(ligne("Joignable", tel.joignable ? "oui" : "non", tel.joignable ? "haut" : "bas"));
    etat.appendChild(ligne("Batterie", tel.batterie === null ? "–" : Math.round(tel.batterie) + " %" + (tel.enCharge ? " · en charge" : "")));
    etat.appendChild(ligne("Sonnerie", { normal: "normale", vibrate: "vibreur", silent: "silencieux" }[tel.sonnerie] || tel.sonnerie || "–"));
    etat.appendChild(ligne("Vu pour la dernière fois", tel.vuA ? I.quand(tel.vuA) : "–"));
    var p = position;
    etat.appendChild(ligne("Position", p ? p.lat.toFixed(5) + ", " + p.lon.toFixed(5) : "inconnue"));
    if (p) etat.appendChild(ligne("Précision · âge", (p.accuracy !== null ? "± " + Math.round(p.accuracy) + " m" : "–") + " · " + (p.at ? I.ilYA(p.at) : "–")));
    var gestes = el("div", "agenda-cote");
    gestes.appendChild(I.bouton(tel.sonne ? "Il sonne…" : "Faire sonner", "fort", function () {
      I.demander("sonner").then(function (r) { if (!r.ok) return I.erreur(r); I.dire(r.etat === "sonne" ? "Le téléphone sonne, même en silencieux." : "Le téléphone est injoignable.", r.etat === "sonne" ? "bon" : "ko"); charger(); });
    }, "rappels"));
    gestes.appendChild(I.bouton("Arrêter la sonnerie", "", function () { I.demander("silence").then(function (r) { if (!r.ok) return I.erreur(r); I.dire("Sonnerie arrêtée.", "bon"); charger(); }); }, "stop"));
    gestes.appendChild(I.bouton(cherche ? "Recherche en cours…" : "Demander une position fraîche", "", function (ev, b) {
      if (cherche) return;
      cherche = true; dessiner();
      I.demander("telephone", { position: true }).then(function (r) {
        cherche = false;
        if (!r.ok) { I.erreur(r); return dessiner(); }
        if (r.position && r.position.position) position = r.position.position;
        I.dire({ fraiche: "Position fraîche reçue.", ancienne: "Le téléphone n'a pas répondu : voici sa dernière position connue.", hors_ligne: "Le téléphone est hors ligne." }[r.position && r.position.etat] || "Pas de position.", r.position && r.position.etat === "fraiche" ? "bon" : "ko");
        dessiner();
      });
    }, "chercher"));
    gestes.appendChild(I.bouton(tel.attente ? "Je serai prévenu à son retour" : "Sonner dès qu'il revient", tel.attente ? "on" : "", function () {
      I.demander("attente", { active: !tel.attente }).then(function (r) { if (!r.ok) return I.erreur(r); charger(); });
    }, "ok"));
    gestes.appendChild(el("div", "mini", "La carte reste sur le téléphone et le site : ici, la position est donnée en chiffres."));
    c.appendChild(etat); c.appendChild(gestes);
  }
  I.page({ charger: function () { if (!dom.pret) construire(); charger(); } });
  setInterval(function () { if (dom.pret && tel && !document.hidden) charger(); }, 15000);
})();
