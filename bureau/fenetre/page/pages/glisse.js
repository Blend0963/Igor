// FABRIQUÉ par bureau/fenetre/assembler.mjs à partir de page/glisse.js : ne pas modifier à la main.
// Le choix d'une rangée d'onglets glisse d'une place à l'autre, dans toutes les fenêtres d'Igor. La source est ici ;
// bureau/fenetre/assembler.mjs en pose la copie dans pages/ et explorer/ (chaque fenêtre ne sert que son dossier).
// Aucune page n'a rien à demander : on regarde quel bouton porte « on ». La matière du choix est son `::before` (les
// feuilles de style) ; c'est elle qui part de l'ancienne place. Une rangée refaite à neuf se reconnaît à ses mots.
(function () {
  "use strict";
  var GLISSENT = ".seg:not(.glisse), #echelles, .ongs, .mu-sections", PARAISSENT = "#familles, .modes", TOUT = GLISSENT + ", " + PARAISSENT;
  var vus = new WeakMap(), parMots = {}, calme = window.matchMedia("(prefers-reduced-motion: reduce)");
  function cle(b) { return b.dataset.cle || b.dataset.s || b.textContent; }
  function suivre(rangee) {
    var tous = Array.prototype.filter.call(rangee.children, function (b) { return b.nodeName === "BUTTON"; }), on = tous.filter(function (b) { return b.classList.contains("on"); });
    var mots = (rangee.id || rangee.className) + "|" + tous.map(cle).join("|"), ici = on.length === 1 ? cle(on[0]) : null, avant = vus.has(rangee) ? vus.get(rangee) : parMots[mots];
    vus.set(rangee, ici); parMots[mots] = ici;
    if (ici === null || avant === undefined || avant === ici || calme.matches || !on[0].animate || !on[0].offsetWidth) return;
    var b = on[0], a = tous.filter(function (x) { return cle(x) === avant; })[0];
    if (rangee.matches(PARAISSENT)) b.animate({ opacity: [0, 1] }, { duration: 240, easing: "ease-out", pseudoElement: "::before" });
    else if (a) b.animate([{ left: a.offsetLeft - b.offsetLeft + "px", top: a.offsetTop - b.offsetTop + "px", width: a.offsetWidth + "px", height: a.offsetHeight + "px" },
      { left: "0px", top: "0px", width: b.offsetWidth + "px", height: b.offsetHeight + "px" }], { duration: 340, easing: "cubic-bezier(.2, .9, .25, 1)", pseudoElement: "::before" });
  }
  new MutationObserver(function (faits) {
    var rangees = new Set();
    faits.forEach(function (f) {
      var r = f.target.closest && f.target.closest(TOUT);
      if (r) rangees.add(r);
      Array.prototype.forEach.call(f.addedNodes, function (n) { if (n.nodeType === 1) { if (n.matches(TOUT)) rangees.add(n); n.querySelectorAll(TOUT).forEach(function (x) { rangees.add(x); }); } });
    });
    rangees.forEach(function (r) { if (r.isConnected) suivre(r); });
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
})();
