// Mettre à jour sans reconstruire. Une zone redessinée (toutes les 5 s, et après chaque geste) garde ses éléments : seuls
// changent ce qui a changé, et les transitions peuvent se jouer (l'interrupteur glisse, la tuile s'allume). Avant, tout
// était retiré puis recréé : rien ne pouvait s'animer, et un élément pressé disparaissait sous le doigt.
//   IgorFondre.enfants(boite, faire) : `faire(nouvelle)` remplit une boîte neuve, puis `boite` prend ses enfants.
//   Un élément se reconnaît à sa balise et à `data-cle` (sinon à sa première classe) ; `data-entier` : remplacé d'un bloc.
//   Les gestes se posent par `onclick` et `oncontextmenu` (des fonctions, jamais du texte) : eux seuls sont repris.
//   IgorFondre.pave(rangee) : le pavé clair qui glisse sous le choix d'une rangée d'onglets.
window.IgorFondre = (function () {
  "use strict";
  var GESTES = ["onclick", "oncontextmenu"];
  function cle(n) { return n.nodeType !== 1 ? "#" + n.nodeType : n.dataset && n.dataset.cle ? n.tagName + "=" + n.dataset.cle : n.tagName + "." + String(n.getAttribute("class") || "").split(" ")[0]; }
  function fondre(vieux, neuf) {
    if (vieux.nodeType !== 1) { if (vieux.nodeValue !== neuf.nodeValue) vieux.nodeValue = neuf.nodeValue; return; }
    var i, a;
    for (i = vieux.attributes.length - 1; i >= 0; i--) { a = vieux.attributes[i]; if (a.name !== "style" && !neuf.hasAttribute(a.name)) vieux.removeAttribute(a.name); }
    for (i = 0; i < neuf.attributes.length; i++) { a = neuf.attributes[i]; if (a.name !== "style" && vieux.getAttribute(a.name) !== a.value) vieux.setAttribute(a.name, a.value); }
    GESTES.forEach(function (g) { vieux[g] = neuf[g]; });
    ranger(vieux, neuf);
  }
  function ranger(boite, neuve) {
    var libres = {}, place = boite.firstChild, n, k;
    for (n = boite.firstChild; n; n = n.nextSibling) (libres[cle(n)] = libres[cle(n)] || []).push(n);
    Array.prototype.slice.call(neuve.childNodes).forEach(function (x) {
      k = cle(x);
      var garde = libres[k] && libres[k].shift();
      if (garde && !(x.nodeType === 1 && x.dataset && "entier" in x.dataset) && !(x.namespaceURI && /svg$/.test(x.namespaceURI) && !garde.isEqualNode(x))) fondre(garde, x);
      else { if (garde) { if (garde === place) place = garde.nextSibling; garde.remove(); } garde = x; }
      if (garde === place) place = place.nextSibling; else boite.insertBefore(garde, place);
    });
    Object.keys(libres).forEach(function (c) { libres[c].forEach(function (reste) { reste.remove(); }); });
  }
  function enfants(boite, faire) { var neuve = boite.cloneNode(false); faire(neuve); ranger(boite, neuve); }

  // Le pavé suit le bouton choisi : il glisse quand le choix change, il se pose sans glisser quand la rangée change de taille.
  function pave(rangee) {
    var p = document.createElement("i"), vu = "";
    p.className = "pave"; p.setAttribute("aria-hidden", "true"); rangee.classList.add("glisse"); rangee.insertBefore(p, rangee.firstChild);
    function poser(glisser) {
      var on = rangee.querySelector("button.on");
      p.hidden = !on || !on.offsetWidth;
      if (p.hidden) { vu = ""; return; }
      var la = on.offsetLeft + " " + on.offsetWidth;
      if (la === vu) return;
      p.classList.toggle("net", !glisser || vu === "");
      p.style.width = on.offsetWidth + "px"; p.style.transform = "translateX(" + on.offsetLeft + "px)"; vu = la;
    }
    new ResizeObserver(function () { poser(false); }).observe(rangee);
    return poser;
  }
  return { enfants: enfants, pave: pave };
})();
