/*
 * Les types d'activité de la montre, pour les pages Santé et Sport : le catalogue /site/activites.json
 * (le même fichier, octet pour octet, que celui de l'application ; site/activites.ts côté serveur) donne
 * à chaque clé un nom français et un pictogramme dessiné pour Igor (un tracé au trait sur une grille de
 * 24). Une clé inconnue, ou un catalogue qui ne se charge pas, donne le repli « Activité ».
 * Les tracés viennent du fichier du site, jamais d'une réponse de l'API ; aucun HTML n'est fabriqué.
 */
(function () {
  "use strict";
  var SVG = "http://www.w3.org/2000/svg";
  var REPLI = { cle: "autre", nom: "Activité", picto: "activite", sport: "autre", groupe: "sport" };
  var cat = { repli: "autre", types: [REPLI], pictos: { activite: "M3 12h4l2-5 4 10 2-5h6" } };
  var parCle = { autre: REPLI };
  // Les mots du contrat d'avant le catalogue (une séance gardée par un site d'avant).
  var DU_SPORT = { course: "course", trail: "trail", marche: "marche", randonnee: "randonnee", velo: "velo", vtt: "vtt", natation: "natation", salle: "musculation", autre: "autre" };

  var pret = fetch("/site/activites.json", { credentials: "same-origin" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (c) {
      if (!c || !Array.isArray(c.types) || !c.pictos) return;
      cat = c; parCle = {};
      c.types.forEach(function (t) { parCle[t.cle] = t; });
    })
    .catch(function () { /* le repli suffit */ });

  /** Le type d'une séance (sa clé `activite`, sinon son mot du contrat) ou d'une clé. */
  function type(x) {
    var cle = typeof x === "string" ? x : x && (x.activite || DU_SPORT[x.sport]);
    return (cle && parCle[cle]) || parCle[cat.repli] || REPLI;
  }
  /** Le pictogramme d'un type, en SVG au trait (couleur du texte autour). */
  function picto(x, size, parent) {
    var t = type(x);
    var s = document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("width", size || 18);
    s.setAttribute("height", size || 18);
    s.setAttribute("class", "i picto");
    s.setAttribute("aria-hidden", "true");
    var p = document.createElementNS(SVG, "path");
    p.setAttribute("d", cat.pictos[t.picto] || cat.pictos.activite || REPLI_PICTO);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "1.8");
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
    s.appendChild(p);
    if (parent) parent.appendChild(s);
    return s;
  }
  var REPLI_PICTO = "M3 12h4l2-5 4 10 2-5h6";
  /** L'aperçu santé n'est pas une séance de sport. */
  function sante(x) { return type(x).groupe === "sante"; }

  window.Activites = { pret: pret, type: type, picto: picto, sante: sante };
})();
