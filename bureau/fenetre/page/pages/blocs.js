// Les blocs d'une réponse d'Igor : tableau, graphe, liste, étapes, question, boutons. Construits nœud par nœud, comme le
// texte riche : jamais innerHTML, ni lien, ni image. Sert au texte (riche.js) et aux compositions (fils.js).
// gestes : { envoyer(phrase), agir(jeton, bouton) } ; sans eux (une note, par exemple), rien ne se presse.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, G = I.graphe;

  function tableau(colonnes, lignes, poser) {
    var droite = colonnes.map(function (_, c) { return lignes.some(function (l) { return l[c]; }) && lignes.every(function (l) { return !l[c] || G.chiffree(l[c]); }); });
    function rang(cases, balise) { return el("tr", null, null, colonnes.map(function (_, c) { var t = el(balise, droite[c] ? "n" : ""); poser(t, cases[c] || ""); return t; })); }
    return el("div", "tableau", null, [el("table", null, null, [el("thead", null, null, [rang(colonnes, "th")]), el("tbody", null, null, lignes.map(function (l) { return rang(l, "td"); }))])]);
  }
  function brut(noeud, texte) { noeud.textContent = texte; }

  function graphe(g) {
    var rond = g.genre === "pie", toile = el("canvas"), leg = el("div", "legende"), quoi = el("span", "quoi"), montre = -1, corps, table = null;
    toile.setAttribute("role", "img");
    toile.setAttribute("aria-label", (g.titre || "Graphe") + " : " + G.legende(g, g.reperes.length - 1).map(function (x) { return [x.nom, x.valeur].filter(Boolean).join(" "); }).join(", "));
    function legender() {
      var l = G.legende(g, montre); I.vider(leg);
      quoi.textContent = montre >= 0 ? g.reperes[montre] : rond ? "" : g.unite;
      leg.appendChild(quoi);
      l.forEach(function (x) {
        if (!x.nom && !x.valeur) return;
        var p = el("i"); p.style.background = x.teinte;
        leg.appendChild(el("span", null, null, [l.length > 1 || rond ? p : null, x.nom ? el("span", null, x.nom) : null, x.valeur ? el("b", null, x.valeur) : null]));
      });
    }
    function peindre() {
      var L = toile.clientWidth, H = toile.clientHeight, e = window.devicePixelRatio || 1, c = toile.getContext("2d");
      if (!L || !H) return;
      if (toile.width !== Math.round(L * e) || toile.height !== Math.round(H * e)) { toile.width = Math.round(L * e); toile.height = Math.round(H * e); }
      c.setTransform(e, 0, 0, e, 0, 0);
      G.dessiner(c, L, H, g, { texte: "#b5afa5", grille: "#565550", police: "Barlow" }, montre);
    }
    function montrer(i) { if (i !== montre) { montre = i; legender(); peindre(); } }
    toile.addEventListener("pointermove", function (ev) { montrer(G.sous(g, toile.clientWidth, toile.clientHeight, ev.offsetX)); });
    toile.addEventListener("pointerleave", function () { montrer(-1); });
    var valeurs = I.bouton("Afficher les valeurs", "petit", function () {
      if (table) { table.remove(); table = null; corps.hidden = false; peindre(); } else {
        table = tableau([""].concat(g.series.map(function (s, k) { return s.nom || (g.series.length > 1 ? "Série " + (k + 1) : "Valeur"); })), g.reperes.map(function (r, i) { return [r].concat(g.series.map(function (s) { return G.ecrire(s.valeurs[i], g.unite); })); }), brut);
        corps.hidden = true; corps.after(table);
      }
      valeurs.classList.toggle("on", !!table); valeurs.setAttribute("aria-pressed", String(!!table));
    });
    corps = el("div", rond ? "corps rond" : "corps", null, rond ? [toile, leg] : [leg, toile]);
    legender();
    new ResizeObserver(peindre).observe(toile);        // dessine aussi à la première pose, quand la taille est connue
    document.fonts.load("12px Barlow").then(peindre, peindre);      // les chiffres des axes attendent leur police
    return el("div", "bloc graphe", null, [el("div", "titre", null, [el("b", null, g.titre || ""), valeurs]), corps]);
  }

  function question(q, gestes) {
    var choisis = [], b = el("div", "bloc question", null, [el("b", null, q.question)]), rang = el("div", "choix"), envoi;
    function partir(texte) { b.classList.add("fait"); Array.prototype.forEach.call(b.querySelectorAll("button"), function (x) { x.disabled = true; }); gestes.envoyer(texte); }
    if (!gestes || !gestes.envoyer) { rang = el("ul", null, null, q.choix.map(function (c) { return el("li", null, c.texte + (c.detail ? " (" + c.detail + ")" : "")); })); b.appendChild(rang); return b; }
    q.choix.forEach(function (c) {
      var x = I.bouton(c.texte, "", function () {
        if (!gestes.libre()) return;
        if (!q.multiple) { x.classList.add("on"); partir(c.texte); return; }
        var k = choisis.indexOf(c.texte);
        if (k < 0) choisis.push(c.texte); else choisis.splice(k, 1);
        x.classList.toggle("on", k < 0); x.setAttribute("aria-pressed", String(k < 0)); envoi.disabled = !choisis.length;
      });
      if (c.detail) x.appendChild(el("em", null, c.detail));
      rang.appendChild(x);
    });
    b.appendChild(rang);
    if (q.multiple) { envoi = I.bouton("Répondre", "or", function () { if (gestes.libre()) partir(choisis.join(", ")); }); envoi.disabled = true; b.appendChild(envoi); }
    return b;
  }

  function boutons(liste, gestes) {
    if (!liste || !liste.length || !gestes) return null;
    return el("div", "suite", null, liste.map(function (x) {
      var b = I.bouton(x.libelle, "", function () { if (x.jeton) gestes.agir(x.jeton, b); else if (gestes.libre()) gestes.envoyer(x.texte); });
      if (x.texte) b.title = x.texte;      // la phrase envoyée, ou ce que le site fera : le libellé, lui, vient du modèle
      return b;
    }));
  }
  function rang(x, gestes) {
    var d = el("span", "d" + (x.actif === true ? " vif" : ""), x.etat), l;
    l = I.ligne({ nom: x.nom, sous: x.detail, droite: d, action: x.jeton && gestes ? function () { gestes.agir(x.jeton, l); } : null });
    return l;
  }
  function un(b, gestes) {
    var e;
    if (b.t === "tableau") e = el("div", "bloc", null, [b.titre ? el("b", null, b.titre) : null, tableau(b.colonnes, b.lignes, brut)]);
    else if (b.t === "graphe") e = graphe(b);
    else if (b.t === "texte") e = el("div", "bloc", null, [b.titre ? el("b", null, b.titre) : null, el("div", null, null, [I.riche(b.corps)])]);
    else if (b.t === "lignes") e = el("div", "bloc", null, [b.titre ? el("b", null, b.titre) : null, b.grand ? el("strong", "grand", b.grand) : null, b.sous ? el("span", "mini", b.sous) : null].concat(b.lignes.map(function (x) { return rang(x, gestes); })));
    else if (b.t === "etapes") e = el("div", "bloc", null, [b.titre ? el("b", null, b.titre) : null, el("ol", null, null, b.etapes.map(function (x) { return el("li", null, x); }))]);
    else if (b.t === "question") e = question(b, gestes);
    else return null;                       // un bloc que cette page ne connaît pas : rien, le texte reste
    var s = boutons(b.boutons, gestes);
    if (s) e.appendChild(s);
    return e;
  }
  function composition(c, gestes) {
    return el("div", "blocs riche", null, c.blocs.map(function (b) { return un(b, gestes); }).concat([boutons(c.suite, gestes)]));
  }
  I.blocs = { tableau: tableau, graphe: graphe, question: question, composition: composition };
})();
