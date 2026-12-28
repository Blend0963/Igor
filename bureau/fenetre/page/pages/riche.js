// Le texte riche d'un fil ou d'une note, construit NŒUD PAR NŒUD : titres, listes, cases, code, gras, italique.
// Jamais innerHTML. Un lien s'AFFICHE (son texte, puis son adresse entre parenthèses) et ne s'ouvre pas : aucun
// élément <a> n'est créé. Une image n'est jamais chargée : on écrit « [image : …] ». Aucun style ne vient des données.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, G = I.graphe;
  var TEXTE_MAX = 200000;     // au-delà, le texte est coupé (et la page le dit) : rien de ce que le service rend n'en approche

  // Le texte d'une ligne, lu UNE fois de gauche à droite (linéaire : aucun motif qui revient en arrière). Pour chaque
  // signe de fin cherché (` * ] )), la dernière position trouvée est gardée : une longue suite de « [ » sans « ] » ne
  // fait pas relire la ligne à chaque crochet. Mêmes règles qu'avant : `code`, **gras**, ![image](…), [lien](…), *italique*.
  function enLigne(parent, texte) {
    var n = texte.length, i = 0, dernier = 0, vus = {};
    function prochain(signe, depuis) {
      var v = vus[signe];
      if (v !== undefined && (v === -1 || v >= depuis)) return v;
      return (vus[signe] = texte.indexOf(signe, depuis));
    }
    function poser(debut, fin, noeud) {
      if (debut > dernier) parent.appendChild(document.createTextNode(texte.slice(dernier, debut)));
      parent.appendChild(noeud);
      dernier = i = fin;
    }
    while (i < n) {
      var c = texte.charCodeAt(i), f, k;
      if (c === 96) {                                                     // `code`
        f = prochain("`", i + 1);
        if (f > i + 1) { poser(i, f + 1, el("code", null, texte.slice(i + 1, f))); continue; }
      } else if (c === 42) {                                              // **gras** puis *italique*
        if (texte.charCodeAt(i + 1) === 42) {
          f = prochain("*", i + 2);
          if (f > i + 2 && texte.charCodeAt(f + 1) === 42) { poser(i, f + 2, el("strong", null, texte.slice(i + 2, f))); continue; }
        }
        if (i + 1 < n && texte.charCodeAt(i + 1) !== 42 && !/\s/.test(texte.charAt(i + 1))) {
          f = prochain("*", i + 1);
          if (f > i) { poser(i, f + 1, el("em", null, texte.slice(i + 1, f))); continue; }
        }
      } else if (c === 33 && texte.charCodeAt(i + 1) === 91) {            // ![image](adresse) : jamais chargée
        k = prochain("]", i + 2);
        if (k >= 0 && texte.charCodeAt(k + 1) === 40) {
          f = prochain(")", k + 2);
          if (f >= 0) { poser(i, f + 1, el("span", "lien", "[image : " + (texte.slice(i + 2, k) || "sans légende") + "]")); continue; }
        }
      } else if (c === 91) {                                              // [lien](adresse) : affiché, jamais cliquable
        k = prochain("]", i + 1);
        if (k > i + 1 && texte.charCodeAt(k + 1) === 40) {
          f = prochain(")", k + 2);
          if (f >= 0) { poser(i, f + 1, el("span", "lien", texte.slice(i + 1, k) + " (" + texte.slice(k + 2, f) + ")")); continue; }
        }
      }
      i++;
    }
    if (dernier < n) parent.appendChild(document.createTextNode(texte.slice(dernier)));
    return parent;
  }

  // `options.gestes` : ce que presser une réponse ou un bouton déclenche (blocs.js) ; `options.enCours` : le texte arrive encore.
  // `options.cocher(numéro de ligne, cochée)` : rend les cases d'une liste cliquables (les notes) ; sinon elles sont inertes.
  function riche(texte, options) {
    var entier = String(texte || ""), coupe = entier.length > TEXTE_MAX;
    var racine = document.createDocumentFragment(), lignes = (coupe ? entier.slice(0, TEXTE_MAX) : entier).split("\n").slice(0, 4000), i = 0, liste = null, para = null;
    function fermer() { liste = null; para = null; }
    for (; i < lignes.length; i++) {
      var l = lignes[i], m;
      if (/^\s*```/.test(l)) {
        var code = [], sorte = l.trim().slice(3).trim().toLowerCase(), bloc = null, lu;
        for (i++; i < lignes.length && !/^\s*```/.test(lignes[i]); i++) code.push(lignes[i]);
        // Un graphe ou une question écrits par Igor ; pas encore fini d'arriver : on le dit ; illisible : le texte tel quel.
        if (sorte === "chart" || sorte === "sondage") {
          if (i >= lignes.length && !coupe && options && options.enCours) bloc = el("div", "mini", sorte === "chart" ? "Graphe en préparation" : "Question en préparation");
          else if ((lu = sorte === "chart" ? G.lireGraphe(code.join("\n")) : G.lireSondage(code.join("\n")))) bloc = sorte === "chart" ? I.blocs.graphe(lu) : I.blocs.question(lu, options && options.gestes);
        }
        racine.appendChild(bloc || el("pre", null, code.join("\n")));
        fermer();
      } else if (l.indexOf("|") >= 0 && i + 1 < lignes.length && lignes[i + 1].indexOf("-") >= 0 && G.filet(lignes[i + 1]) && G.cellules(l).length === G.cellules(lignes[i + 1]).length) {
        var tete = G.cellules(l), rangs = [];
        for (i += 2; i < lignes.length && lignes[i].indexOf("|") >= 0 && rangs.length < 200; i++) rangs.push(G.cellules(lignes[i]));
        i--;
        racine.appendChild(I.blocs.tableau(tete, rangs, enLigne));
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
    if (coupe) racine.appendChild(el("div", "mini", "(texte trop long : coupé ici)"));
    return racine;
  }
  riche.enLigne = enLigne;
  window.Igor.riche = riche;
})();
