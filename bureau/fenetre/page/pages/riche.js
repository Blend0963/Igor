// Le texte riche d'un fil ou d'une note, construit NŒUD PAR NŒUD : titres, listes, cases, code, gras, italique.
// Jamais innerHTML. Un lien s'AFFICHE (son texte, puis son adresse entre parenthèses) et ne s'ouvre pas : aucun
// élément <a> n'est créé. Une image n'est jamais chargée : on écrit « [image : …] ». Aucun style ne vient des données.
(function () {
  "use strict";
  var el = window.Igor.el;
  var INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(!\[[^\]\n]*\]\([^)\n]*\))|(\[[^\]\n]+\]\([^)\n]*\))|(\*[^*\s][^*\n]*\*)/g;

  function enLigne(parent, texte) {
    var dernier = 0, m;
    INLINE.lastIndex = 0;
    while ((m = INLINE.exec(texte))) {
      if (m.index > dernier) parent.appendChild(document.createTextNode(texte.slice(dernier, m.index)));
      var t = m[0];
      if (m[1]) parent.appendChild(el("code", null, t.slice(1, -1)));
      else if (m[2]) parent.appendChild(el("strong", null, t.slice(2, -2)));
      else if (m[3]) parent.appendChild(el("span", "lien", "[image : " + (t.slice(2, t.indexOf("](")) || "sans légende") + "]"));
      else if (m[4]) { var c = t.indexOf("]("); parent.appendChild(el("span", "lien", t.slice(1, c) + " (" + t.slice(c + 2, -1) + ")")); }
      else parent.appendChild(el("em", null, t.slice(1, -1)));
      dernier = m.index + t.length;
    }
    if (dernier < texte.length) parent.appendChild(document.createTextNode(texte.slice(dernier)));
    return parent;
  }

  // `options.cocher(numéro de ligne, cochée)` : rend les cases d'une liste cliquables (les notes) ; sinon elles sont inertes.
  function riche(texte, options) {
    var racine = document.createDocumentFragment(), lignes = String(texte || "").split("\n").slice(0, 4000), i = 0, liste = null, para = null;
    function fermer() { liste = null; para = null; }
    for (; i < lignes.length; i++) {
      var l = lignes[i], m;
      if (/^\s*```/.test(l)) {
        var code = [];
        for (i++; i < lignes.length && !/^\s*```/.test(lignes[i]); i++) code.push(lignes[i]);
        racine.appendChild(el("pre", null, code.join("\n")));
        fermer();
      } else if ((m = /^(#{1,4})\s+(.*)$/.exec(l))) {
        racine.appendChild(enLigne(el("h" + (m[1].length + 1)), m[2]));
        fermer();
      } else if ((m = /^\s*[-*]\s+\[( |x|X)\]\s?(.*)$/.exec(l))) {
        if (!liste || liste.tagName !== "UL") { liste = el("ul", "cases"); racine.appendChild(liste); para = null; }
        var coche = m[1] !== " ", li = el("li", coche ? "fait" : ""), boite = el(options && options.cocher ? "button" : "span", "case" + (coche ? " on" : ""));
        if (options && options.cocher) { boite.type = "button"; boite.setAttribute("aria-label", coche ? "Décocher" : "Cocher"); (function (n, c) { boite.addEventListener("click", function () { options.cocher(n, !c); }); })(i, coche); }
        li.appendChild(boite); li.appendChild(enLigne(el("span"), m[2]));
        liste.appendChild(li);
      } else if ((m = /^\s*(?:[-*•]|(\d{1,3})[.)])\s+(.*)$/.exec(l))) {
        var sorte = m[1] ? "OL" : "UL";
        if (!liste || liste.tagName !== sorte || liste.className === "cases") { liste = el(sorte.toLowerCase()); racine.appendChild(liste); para = null; }
        liste.appendChild(enLigne(el("li"), m[2]));
      } else if (!l.trim()) {
        fermer();
      } else {
        if (!para) { para = el("p"); racine.appendChild(para); liste = null; } else para.appendChild(document.createElement("br"));
        enLigne(para, l);
      }
    }
    return racine;
  }
  window.Igor.riche = riche;
})();
