  // ----- l'onglet « Bourse » du mur (0.94.0, croquis 137) -----
  // La page du croquis 193 : ce qu'on possède (ou la valeur choisie) en grand, sa courbe que le doigt remonte, les périodes,
  // puis les valeurs. Le site donne les valeurs suivies (GET /toile/bourse → { valeurs: [{ nom, symbole, cours, devise,
  // variation_pct, ouvert, mini }], introuvables, graphique, note }), la série de l'une d'elles (GET /toile/bourse/serie?nom=
  // &periode= → { points: [{ t, o, h, l, c }], cours, devise, variation_pct, ouvert }) et le portefeuille du propriétaire d'Igor
  // (GET /moi/bourse/portefeuille : lu seulement, jamais écrit d'ici ; refusé ou vide, la page montre les valeurs suivies).
  // La courbe du portefeuille : les parts d'aujourd'hui aux cours passés. La voix peut ouvrir la page sur une valeur, une
  // période et un graphique (la pièce `onglet` : donnees.valeur, periode, graphique). Sans la clé, le site répond 403. Des
  // cours indicatifs : la note de Yahoo reste en bas. Tout texte par textContent.
  // Les sept périodes (croquis 138) ; le cœur les redonne dans `periodes`, ceci sert en attendant sa réponse.
  var TOILE_BOURSE_PERIODES = [["jour", "24 h"], ["3jours", "3 jours"], ["semaine", "1 semaine"], ["mois", "1 mois"], ["6mois", "6 mois"], ["an", "1 an"], ["5ans", "5 ans"]];
  // Le mot de chaque période sur le segment, et dans « + 1,2 % sur un mois ».
  var TOILE_BOURSE_MOTS = { jour: ["Jour", "aujourd'hui"], "3jours": ["3 jours", "sur trois jours"], semaine: ["Semaine", "sur une semaine"], mois: ["Mois", "sur un mois"], "6mois": ["6 mois", "sur six mois"], an: ["Année", "sur un an"], "5ans": ["5 ans", "sur cinq ans"] };
  var TOILE_BOURSE_FAVORIS_MAX = 8;
  // Ce que vaut une bougie : l'intervalle des cours lus chez Yahoo (ouverture, plus haut, plus bas, clôture réels),
  // le même que PERIODES_BOURSE du cœur (sources/bourse-serie.ts).
  var TOILE_BOURSE_UNITE = { jour: "5 min", "3jours": "15 min", semaine: "30 min", mois: "1 jour", "6mois": "1 jour", an: "1 semaine", "5ans": "1 semaine" };
  var TOILE_BOURSE_GRAPHIQUES = [["courbe", "Courbe"], ["bougies", "Bougies"]];
  var TOILE_BOURSE_MS = 60000;
  var TOILE_BOURSE_CSS = [
    // Le haut : le nom, la valeur en grand, la variation ; la courbe sur toute la largeur ; les périodes.
    ".bourse-mur .ob-tete { position: absolute; left: 48px; right: 48px; top: 170px; } .bourse-mur .ob-nom { font-size: 28px; line-height: 34px; color: #a29c92; } .bourse-mur .ob-val { font-size: 128px; line-height: 1.1; letter-spacing: -.035em; white-space: nowrap; } .bourse-mur .ob-val.long { font-size: 104px; line-height: 141px; } .bourse-mur .ob-var { font-size: 30px; line-height: 36px; }",
    ".bourse-mur .hausse { color: rgb(" + OBJET_VERT + "); } .bourse-mur .baisse { color: rgb(" + OBJET_BAISSE + "); } .bourse-mur .neutre { color: #a29c92; }",
    ".bourse-mur .courbe { position: absolute; left: 0; top: 430px; width: 1080px; height: 480px; touch-action: pan-y; } .bourse-mur .b-lit { position: absolute; left: 48px; right: 48px; top: 640px; text-align: center; font-size: 26px; color: #a29c92; } .bourse-mur .seg { position: absolute; left: 48px; right: 48px; top: 930px; }",
    // Les lignes : le nom et les parts, la petite courbe, la valeur, la variation.
    ".bourse-mur .b-carte > h3 { display: flex; justify-content: space-between; gap: 20px; } .bourse-mur .b-carte > h3 span { text-transform: none; letter-spacing: 0; font-size: 21px; font-weight: 400; }",
    ".bourse-mur .b-ligne { display: flex; align-items: center; gap: 24px; height: 92px; width: calc(100% + 28px); margin: 0 -14px; padding: 0 14px; text-align: left; color: #ece7de; background: transparent; border: 0; border-radius: 24px; box-shadow: none; } .bourse-mur .b-ligne.choisi { background: rgba(255,255,255,.05); }",
    ".bourse-mur .b-ligne svg { flex: none; width: 150px; height: 44px; } .bourse-mur .b-ligne .val { flex: none; width: 160px; text-align: right; font-size: 29px; white-space: nowrap; } .bourse-mur .b-ligne .var { flex: none; width: 112px; text-align: right; font-size: 24px; white-space: nowrap; }",
    ".bourse-mur .b-detail .g { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px 40px; } .bourse-mur .b-detail .g div { display: flex; justify-content: space-between; align-items: baseline; gap: 16px; font-size: 24px; color: #a29c92; } .bourse-mur .b-detail .g b { font-size: 29px; color: #ece7de; " + MATIERE.num + " } .bourse-mur .b-detail .g b.hausse { color: rgb(" + OBJET_VERT + "); } .bourse-mur .b-detail .g b.baisse { color: rgb(" + OBJET_BAISSE + "); }",
    ".bourse-mur .b-note, .bourse-mur .b-vide { color: var(--t-dim); font-size: 22px; line-height: 1.35; } .bourse-mur .b-note { padding: 0 6px; }",
    // « Mes valeurs » (croquis 138) : les favoris, à glisser par ≡ ou retirer par ✕ ; la recherche ; les plus suivis.
    ".bourse-mur .b-mes { padding: 28px 32px; display: flex; flex-direction: column; gap: 16px; " + MATIERE.carte + " }",
    ".bourse-mur .b-mes h3 { " + TOILE_TITRE_PANNEAU + " display: flex; justify-content: space-between; }",
    ".bourse-mur .b-mes h3 span { color: var(--t-dim); font-size: 26px; }",
    ".bourse-mur .b-fav { display: flex; align-items: center; gap: 18px; min-height: 88px; padding: 0 12px; border-radius: var(--t-r-bloc); font-size: 30px; touch-action: none; " + MATIERE.bouton + " }",
    ".bourse-mur .b-fav.tenu { outline: 2px solid var(--t-fg); }",
    ".bourse-mur .b-fav .poignee { width: 64px; height: 76px; display: grid; place-items: center; color: var(--t-dim); font-size: 34px; cursor: grab; }",
    ".bourse-mur .b-fav .nom, .bourse-mur .b-res .nom { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".bourse-mur .b-fav button, .bourse-mur .b-res button { width: 76px; height: 76px; border-radius: 38px; display: grid; place-items: center; font-size: 30px; padding: 0; " + MATIERE.rond + " }",
    ".bourse-mur .b-cherche { font-family: inherit; height: 84px; border-radius: var(--t-r-bloc); font-size: 28px; padding: 0 26px; resize: none; line-height: 82px; outline: 0; " + MATIERE.champ + " } .bourse-mur .b-cherche::placeholder { color: var(--t-mute); }",
    ".bourse-mur .b-res { display: flex; align-items: center; gap: 18px; min-height: 84px; font-size: 28px; }",
    ".bourse-mur .b-res .det { color: var(--t-dim); font-size: 22px; }",
    ".bourse-mur .b-suivis { display: flex; flex-wrap: wrap; gap: 12px; }",
    ".bourse-mur .b-suivis button { height: 64px; padding: 0 24px; border-radius: 32px; font-size: 23px; font-weight: 500; " + MATIERE.puce + " color: var(--t-fg); }",
    ".bourse-mur .b-suivis button:disabled, .bourse-mur .b-res button:disabled { opacity: .35; }",
    ".bourse-mur .b-msg { color: var(--t-dim); font-size: 24px; }"
  ].join("\n");
  var TOILE_BOURSE_SVG = "http://www.w3.org/2000/svg";
  function toileBourseSvg(tag, attrs, parent) {
    var n = document.createElementNS(TOILE_BOURSE_SVG, tag);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, String(attrs[k]));
    if (parent) parent.appendChild(n);
    return n;
  }
  function toileBourseNombre(v, devise, rond) {
    var n = Number(v);
    if (!isFinite(n)) return "—";
    var d = rond || Math.abs(n) >= 1000 ? 0 : Math.abs(n) >= 10 ? 2 : 4;
    var s = n.toLocaleString("fr-FR", { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
    return devise && devise !== "?" ? s + " " + (devise === "EUR" ? "€" : devise === "USD" ? "$" : devise) : s;
  }
  function toileBourseVariation(v) {
    var n = Number(v);
    if (v === null || v === undefined || !isFinite(n)) return { texte: "", classe: "neutre" };
    return { texte: (n > 0 ? "+ " : n < 0 ? "− " : "") + Math.abs(n).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " %", classe: n > 0 ? "hausse" : n < 0 ? "baisse" : "neutre" };
  }
  // Les points d'une courbe dans un cadre l × h (marge m), ou "" s'il y en a moins de deux.
  function toileBourseTrace(valeurs, l, h, m) {
    var v = (valeurs || []).filter(function (x) { return isFinite(Number(x)); }).map(Number);
    if (v.length < 2) return "";
    var min = Math.min.apply(null, v), max = Math.max.apply(null, v), e = max - min || 1;
    return v.map(function (x, i) { return (m + (i * (l - 2 * m)) / (v.length - 1)).toFixed(1) + "," + (m + (h - 2 * m) * (1 - (x - min) / e)).toFixed(1); }).join(" ");
  }
  function toileBourseCouleur(classe) { return "rgb(" + (classe === "baisse" ? OBJET_BAISSE : classe === "hausse" ? OBJET_VERT : OBJET_GRIS) + ")"; }
  function toileBourseMini(valeurs, classe, parent) {
    var s = toileBourseSvg("svg", { viewBox: "0 0 150 44", "aria-hidden": "true" }, parent);
    var p = toileBourseTrace(valeurs, 150, 44, 4);
    if (p) toileBourseSvg("polyline", { points: p, fill: "none", stroke: toileBourseCouleur(classe), "stroke-width": 3.5, "stroke-linejoin": "round" }, s);
    return s;
  }
  // Le grand graphique (croquis 193), 1080 × 480 bord à bord : la courbe des clôtures et son voile, ou les bougies (ouverture,
  // plus haut, plus bas, clôture), et le repère que le doigt déplace. Rend { placer(i) }, ou null s'il n'y a pas deux points.
  function toileBourseGrand(p, graphique, classe, parent) {
    var L = 1080, H = 480;
    var s = toileBourseSvg("svg", { viewBox: "0 0 " + L + " " + H, "class": "courbe" }, parent);
    if (p.length < 2) return null;
    var bougies = graphique === "bougies", bas = function (x) { return bougies ? x.l : x.c; }, haut = function (x) { return bougies ? x.h : x.c; };
    var min = Math.min.apply(null, p.map(bas)), max = Math.max.apply(null, p.map(haut)), e = max - min || 1;
    var pas = bougies ? (L - 40) / p.length : L / (p.length - 1), X = function (i) { return bougies ? 20 + pas * (i + .5) : i * pas; }, Y = function (v) { return 400 - (v - min) / e * 320; };
    if (bougies) {
      var larg = Math.max(2, Math.min(24, pas * .6));
      p.forEach(function (x, i) {
        var coul = toileBourseCouleur(x.c >= x.o ? "hausse" : "baisse"), h = Y(Math.max(x.o, x.c));
        toileBourseSvg("line", { x1: X(i), x2: X(i), y1: Y(x.h), y2: Y(x.l), stroke: coul, "stroke-width": 2 }, s);
        toileBourseSvg("rect", { x: X(i) - larg / 2, y: h, width: larg, height: Math.max(2, Y(Math.min(x.o, x.c)) - h), fill: coul, rx: 2 }, s);
      });
    } else {
      var trace = p.map(function (x, i) { return X(i).toFixed(1) + " " + Y(x.c).toFixed(1); }).join("L"), c = toileBourseCouleur(classe);
      var g = toileBourseSvg("linearGradient", { id: "bourse-g", x1: 0, x2: 0, y1: 0, y2: 1 }, toileBourseSvg("defs", {}, s));
      toileBourseSvg("stop", { offset: 0, "stop-color": c, "stop-opacity": .34 }, g); toileBourseSvg("stop", { offset: 1, "stop-color": c, "stop-opacity": 0 }, g);
      toileBourseSvg("path", { d: "M0 480L" + trace + "L1080 480Z", fill: "url(#bourse-g)" }, s);
      toileBourseSvg("path", { d: "M" + trace, fill: "none", stroke: c, "stroke-width": 5, "stroke-linejoin": "round" }, s);
    }
    var rep = toileBourseSvg("g", {}, s);
    toileBourseSvg("path", { d: "M0 0V480", stroke: "rgba(236,231,222,.35)", "stroke-width": 2 }, rep);
    var rond = toileBourseSvg("circle", { r: 17, fill: "#ece7de" }, rep);
    return { el: s, placer: function (i) { rep.setAttribute("transform", "translate(" + Math.max(20, Math.min(1060, X(i))) + " 0)"); rond.setAttribute("cy", Y(p[i].c)); } };
  }
  function toileBoursePoints(j) {
    return (j && Array.isArray(j.points) ? j.points : []).map(function (x) { return x && { t: Number(x.t), o: Number(x.o), h: Number(x.h), l: Number(x.l), c: Number(x.c) }; })
      .filter(function (x) { return x && [x.t, x.o, x.h, x.l, x.c].every(isFinite); });
  }
  // La courbe d'un portefeuille : les parts d'aujourd'hui aux cours passés. Les séries n'ont pas les mêmes heures : à chaque
  // instant de la plus fournie, chaque ligne vaut son dernier cours connu ; avant le premier de l'une d'elles, rien n'est dessiné.
  function toileBourseSomme(lignes) {
    if (!lignes.length || lignes.some(function (l) { return l.points.length < 2; })) return [];
    var axe = lignes.reduce(function (a, l) { return l.points.length > a.points.length ? l : a; }).points, k = lignes.map(function () { return 0; }), debut = Math.max.apply(null, lignes.map(function (l) { return l.points[0].t; }));
    return axe.filter(function (x) { return x.t >= debut; }).map(function (x) {
      var v = 0;
      lignes.forEach(function (l, i) { while (k[i] + 1 < l.points.length && l.points[k[i] + 1].t <= x.t) k[i]++; v += l.parts * l.points[k[i]].c; });
      return { t: x.t, o: v, h: v, l: v, c: v };
    });
  }
  // « il y a 3 jours », « il y a 2 h ».
  function toileBourseQuand(t, fin) {
    var min = Math.round((fin - t) / 60000), h = Math.round(min / 60), j = Math.round(min / 1440);
    if (min < 60) return "il y a " + min + " min";
    if (h < 24) return "il y a " + h + " h";
    if (j < 60) return "il y a " + j + (j > 1 ? " jours" : " jour");
    if (j < 730) return "il y a " + Math.round(j / 30.4) + " mois";
    return "il y a " + Math.round(j / 365) + " ans";
  }
  // Une somme d'argent : sans centimes au-delà de cent ; une différence, avec son signe ; des parts, telles quelles.
  function toileBourseSomme2(v, devise) { return toileBourseNombre(v, devise, Math.abs(v) >= 100); }
  function toileBourseSigne(v, devise) { return (v > 0 ? "+ " : v < 0 ? "− " : "") + toileBourseSomme2(Math.abs(v), devise); }
  function toileBourseParts(n) { return Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 6 }); }
  // Dessine l'onglet dans `corps`. `choix` : { valeur?, periode?, graphique? } (la voix).
  function toileBourseDessiner(corps, toile, choix) {
    choix = choix || {};
    var page = toileObjet(corps, "Bourse", 1040, "58,116,84"), racine = page.el, etatTx = page.etat;
    racine.classList.add("bourse-mur");
    // `choisie` : une valeur ; null : le portefeuille, quand il y en a un.
    var etat = { valeurs: [], note: "", periode: "mois", graphique: "courbe", choisie: null, series: {}, erreur: false, lue: 0, portefeuille: null,
      periodes: TOILE_BOURSE_PERIODES, favoris: [], plusSuivis: [], edition: false, resultats: [], recherche: "", msg: "" };
    if (TOILE_BOURSE_PERIODES.some(function (x) { return x[0] === choix.periode; })) etat.periode = choix.periode;
    var minuterieRecherche = null, champ = null, zoneRes = null;
    var graphiqueVoulu = TOILE_BOURSE_GRAPHIQUES.some(function (x) { return x[0] === choix.graphique; }) ? choix.graphique : null;
    var valeurVoulue = typeof choix.valeur === "string" && choix.valeur ? choix.valeur : null;
    var minuterie = null, grand = null, points = [], doigt = null, tour = 0, garde = {};
    var tete = el("div", "ob-tete", page.haut), tNom = el("div", "ob-nom", tete), tVal = el("div", "ob-val num", tete), tVar = el("div", "ob-var", tete);
    var glisser = mouvementSelecteur(), zone = el("div", "", page.haut), seg = el("div", "seg", page.haut), detail = toileObjetCarte(page.bas, "Ma ligne", "b-detail"), carte = toileObjetCarte(page.bas, "", "b-carte");
    var tuiles = el("div", "g3", page.bas), zoneMes = el("div", "", page.bas), note = el("div", "b-note", page.bas);
    var tSuivre = toileObjetTuile(tuiles, "plus", "Suivre", "une valeur", OBJET_GRIS, "b-suivre", function () { etat.edition = !etat.edition; etat.msg = ""; dessiner(); if (etat.edition) toileObjetVoir(zoneMes); });
    var tGenre = toileObjetTuile(tuiles, "courbe", "Bougies", "", OBJET_VERT, "b-genre", function () { etat.graphique = etat.graphique === "bougies" ? "courbe" : "bougies"; dessinerHaut(); });
    function lignesP() { return (etat.portefeuille && etat.portefeuille.lignes) || []; }
    // Une ligne du portefeuille porte la valeur gardée (« AI.PA », un code FR…), un cours porte le nom affiché et le symbole.
    function valeurDe(nom) { return etat.valeurs.filter(function (v) { return v.nom === nom; })[0] || etat.valeurs.filter(function (v) { return v.symbole === nom; })[0] || null; }
    function ligneDe(nom) { var v = valeurDe(nom); return lignesP().filter(function (l) { return l.valeur === nom || (v && (l.valeur === v.nom || l.valeur === v.symbole)); })[0] || null; }
    // Les lignes du portefeuille qui comptent dans son total : cotées, dans sa devise.
    function comptees() { return lignesP().filter(function (l) { return typeof l.valeurActuelle === "number" && l.devise === etat.portefeuille.devise; }); }
    function lireSeries() {
      var noms = etat.choisie ? [etat.choisie] : comptees().map(function (l) { return l.valeur; }), periode = etat.periode, n = ++tour;
      etat.erreur = false;
      if (!noms.length) return;
      Promise.all(noms.map(function (nom) {
        // Une série lue depuis moins d'une minute sert encore : changer de période et revenir ne relit rien.
        var g = garde[nom + "|" + periode];
        if (g && Date.now() - g.t < TOILE_BOURSE_MS - 5000) return [nom, g.j];
        return toile.demander_(toile.api + "/toile/bourse/serie?nom=" + encodeURIComponent(nom) + "&periode=" + periode).then(function (x) { return x.ok ? x.json() : null; }).catch(function () { return null; }).then(function (j) { if (j) garde[nom + "|" + periode] = { t: Date.now(), j: j }; return [nom, j]; });
      })).then(function (r) {
        if (!racine.isConnected || n !== tour) return;
        etat.series = {};
        r.forEach(function (x) { if (x[1] && Array.isArray(x[1].points)) etat.series[x[0]] = x[1]; else etat.erreur = true; });
        etat.series.periode = periode;
        dessinerHaut();
      });
    }
    // ----- le haut : la valeur, la courbe, le doigt -----
    function ecrire(i) {
      var fin = points.length - 1, l = etat.choisie ? ligneDe(etat.choisie) : null, v = etat.choisie ? valeurDe(etat.choisie) : null, s = etat.choisie ? etat.series[etat.choisie] : null;
      var devise = etat.choisie ? (s ? s.devise : v && v.devise) : etat.portefeuille && etat.portefeuille.devise;
      var t = i != null && i < fin ? points[i].c : etat.choisie ? (s ? s.cours : v && v.cours) : etat.portefeuille ? etat.portefeuille.total.valeur : null;
      tNom.textContent = etat.choisie ? (s && s.nom) || etat.choisie : "Mon portefeuille";
      tVal.textContent = t == null ? "" : etat.choisie ? toileBourseNombre(t, devise) : toileBourseSomme2(t, devise);
      tVal.classList.toggle("long", tVal.textContent.length > 11);
      if (i != null && i < fin) { tVar.className = "ob-var neutre"; tVar.textContent = toileBourseQuand(points[i].t, points[fin].t); return; }
      var pct = variation(), va = toileBourseVariation(pct);
      tVar.className = "ob-var " + va.classe; tVar.textContent = va.texte ? va.texte + " " + ((TOILE_BOURSE_MOTS[etat.periode] || [])[1] || "") : "";
    }
    // Le jour : depuis la clôture d'hier (le site le calcule) ; les autres périodes d'un portefeuille : du premier au dernier point.
    function variation() {
      if (etat.choisie) { var s = etat.series[etat.choisie], v = valeurDe(etat.choisie); return s ? s.variation_pct : etat.periode === "jour" && v ? v.variation_pct : null; }
      if (etat.periode === "jour") return etat.portefeuille && etat.portefeuille.total.jourPct;
      return points.length > 1 && points[0].c > 0 ? (points[points.length - 1].c - points[0].c) / points[0].c * 100 : null;
    }
    function dessinerHaut() {
      if (doigt && doigt.tient()) return;
      var pret = etat.series.periode === etat.periode;
      points = !pret ? [] : etat.choisie ? toileBoursePoints(etat.series[etat.choisie]) : toileBourseSomme(comptees().map(function (l) { return { parts: l.parts, points: toileBoursePoints(etat.series[l.valeur]) }; }));
      zone.replaceChildren(); grand = null; doigt = null;
      ecrire(null);
      grand = toileBourseGrand(points, etat.choisie ? etat.graphique : "courbe", toileBourseVariation(variation()).classe, zone);
      if (grand) {
        grand.placer(points.length - 1);
        var lire = function (v) { var i = Math.round(v * (points.length - 1)); grand.placer(i); ecrire(i); }, rendre = function () { grand.placer(points.length - 1); ecrire(null); };
        doigt = toileGlisser(grand.el, lire, rendre, rendre);
      } else el("div", "b-lit", zone, !pret && !etat.erreur ? "Lecture des cours…" : etat.choisie ? "Les cours de cette valeur ne sont pas disponibles." : "La courbe du portefeuille n'est pas disponible.");
      // Le marché, et la fraîcheur : l'heure du dernier cours reçu.
      var noms = etat.choisie ? [etat.choisie] : comptees().map(function (l) { return l.valeur; }), ouvert = noms.some(function (n) { var x = etat.series[n] || valeurDe(n); return !!(x && x.ouvert); });
      var der = points.length ? points[points.length - 1].t : null, d = der ? new Date(der) : null, meme = d && d.toDateString() === new Date().toDateString();
      var au = etat.choisie && ((etat.series[etat.choisie] || valeurDe(etat.choisie) || {}).valeur_du || "").split("-");
      // Un fonds non coté n'a pas de marché : le jour de sa dernière valeur.
      etatTx.textContent = !noms.length ? "" : au && au.length === 3 ? "Valeur du " + Number(au[2]) + " " + TOILE_MOIS[Number(au[1]) - 1] + " " + au[0] : (ouvert ? "Marché ouvert" : "Marché fermé") + (d ? " · " + (meme ? "" : d.getDate() + " " + TOILE_MOIS[d.getMonth()] + " ") + (meme || etat.periode === "jour" || etat.periode === "3jours" ? hhmm(d) : "") : "").replace(/ · $/, "").trimEnd();
      seg.replaceChildren();
      etat.periodes.forEach(function (x) {
        var b = el("button", x[0] === etat.periode ? "choisi" : "", seg, (TOILE_BOURSE_MOTS[x[0]] || [x[1]])[0]); b.type = "button"; b.setAttribute("aria-pressed", x[0] === etat.periode ? "true" : "false");
        b.addEventListener("click", function () { if (x[0] === etat.periode) return; etat.periode = x[0]; dessinerHaut(); lireSeries(); });
        if (x[0] === etat.periode) glisser(seg, b, x[0]);
      });
      var bo = etat.graphique === "bougies";
      tGenre.el.hidden = !etat.choisie; tGenre.el.classList.toggle("on", bo); tGenre.titre.textContent = bo ? "Courbe" : "Bougies";
      tGenre.sous.textContent = bo ? "une bougie = " + (TOILE_BOURSE_UNITE[etat.periode] || "") : "hauts et bas";
      // Le détail de ce qui est montré : la ligne possédée, et les bornes de la période.
      while (detail.children[1]) detail.children[1].remove();
      var l = etat.choisie && ligneDe(etat.choisie), g = el("div", "g", detail), dire = function (t, v, c) { var x = el("div", "", g, t); el("b", c || "", x, v); };
      detail.firstChild.textContent = l ? "Ma ligne" : "Sur la période";
      if (l) {
        dire("Parts", toileBourseParts(l.parts)); dire("Prix de revient", toileBourseNombre(l.prixUnitaire, l.devise));
        dire("Investi", toileBourseSomme2(l.investi, l.devise)); if (typeof l.valeurActuelle === "number") dire("Valeur", toileBourseSomme2(l.valeurActuelle, l.devise));
        if (typeof l.plusValue === "number") { var va = toileBourseVariation(l.plusValuePct); dire("Plus-value", toileBourseSigne(l.plusValue, l.devise), va.classe); dire("soit", va.texte, va.classe); }
      }
      if (etat.choisie && points.length > 1) {
        dire("Plus bas", toileBourseNombre(Math.min.apply(null, points.map(function (x) { return x.l; })), "")); dire("Plus haut", toileBourseNombre(Math.max.apply(null, points.map(function (x) { return x.h; })), ""));
      }
      detail.hidden = !g.children.length;
    }
    function choisir(nom) { etat.choisie = nom; etat.series = {}; dessiner(); lireSeries(); corps.scrollTo({ top: 0, behavior: mouvementReduit() ? "auto" : "smooth" }); }
    // ----- les valeurs : celles qu'on possède d'abord, puis celles qu'on suit -----
    function dessinerListe() {
      while (carte.children[1]) carte.children[1].remove();
      var h = carte.firstChild, p = etat.portefeuille; h.textContent = "Mes valeurs";
      if (p) {
        var va = toileBourseVariation(p.total.plusValuePct), x = el("span", "", h, "investi " + toileBourseSomme2(p.total.investi, p.devise) + " · ");
        el("em", va.classe, x, toileBourseSigne(p.total.plusValue, p.devise) + " (" + va.texte + ")").style.fontStyle = "normal";
        if (p.manquantes) x.appendChild(document.createTextNode(" · sans " + p.manquantes + (p.manquantes > 1 ? " valeurs" : " valeur")));
      }
      var liste = el("div", "b-liste", carte), choisie = function (x) { return !!etat.choisie && (x.nom === etat.choisie || !!(x.v && (x.v.nom === etat.choisie || x.v.symbole === etat.choisie))); };
      lignesP().map(function (l) { return { nom: l.valeur, l: l, v: valeurDe(l.valeur) }; }).concat(etat.valeurs.filter(function (v) { return !ligneDe(v.nom); }).map(function (v) { return { nom: v.nom, v: v }; })).forEach(function (x) {
        var b = el("button", "b-ligne" + (choisie(x) ? " choisi" : ""), liste); b.type = "button";
        var t = el("span", "tx", b); el("b", "", t, x.v ? x.v.nom : x.nom);
        if (x.l) el("i", "", t, toileBourseParts(x.l.parts) + (x.l.parts > 1 ? " parts" : " part") + " · revient à " + toileBourseNombre(x.l.prixUnitaire, x.l.devise)); else if (p) el("i", "", t, "suivie");
        var va = toileBourseVariation(x.v ? x.v.variation_pct : x.l && x.l.jourPct);
        if (x.v) toileBourseMini(x.v.mini, va.classe, b);
        el("span", "val num", b, x.l ? (typeof x.l.valeurActuelle === "number" ? toileBourseSomme2(x.l.valeurActuelle, x.l.devise) : "—") : toileBourseNombre(x.v.cours, x.v.devise));
        el("span", "var " + va.classe, b, va.texte);
        // Touchée encore : retour au portefeuille.
        b.addEventListener("click", function () { if (!choisie(x)) choisir(x.nom); else if (p) choisir(null); });
      });
      carte.hidden = !liste.children.length;
    }
    function dessiner() {
      page.haut.hidden = !etat.choisie && !etat.portefeuille; page.haut.style.display = page.haut.hidden ? "none" : "";
      if (page.haut.hidden) page.bas.style.paddingTop = "180px"; else page.bas.style.paddingTop = "";
      if (!page.haut.hidden) dessinerHaut(); else { detail.hidden = true; tGenre.el.hidden = true; }
      dessinerListe();
      tSuivre.el.classList.toggle("on", etat.edition);
      zoneMes.replaceChildren(); if (etat.edition) dessinerMes();
      note.textContent = etat.note + (etat.portefeuille && !etat.choisie && etat.note ? " La courbe suppose les parts d'aujourd'hui." : "");
    }
    function vide(t) { page.haut.style.display = "none"; page.bas.replaceChildren(); page.bas.style.paddingTop = "180px"; el("div", "b-vide ob-vide", page.bas, t); }
    // ----- « Mes valeurs » : chaque changement s'écrit tout de suite (PUT /toile/bourse/valeurs) -----
    function enregistrer(liste) {
      var avant = etat.favoris.slice();
      etat.favoris = liste; etat.msg = ""; dessiner();
      toile.demander_(toile.api + "/toile/bourse/valeurs", { method: "PUT", headers: { "Content-Type": "application/json", "X-Igor-Site": "1" }, body: JSON.stringify({ valeurs: liste }) }).then(function (x) {
        if (x.ok) { relire(); return; }
        etat.favoris = avant;
        etat.msg = x.status === 403 ? "Seul le mur du propriétaire d'Igor change les valeurs suivies." : "Les valeurs n'ont pas pu être enregistrées.";
        if (racine.isConnected) dessiner();
      }, function () { etat.favoris = avant; etat.msg = "Les valeurs n'ont pas pu être enregistrées."; if (racine.isConnected) dessiner(); });
    }
    function ajouter(v) {
      if (etat.favoris.length >= TOILE_BOURSE_FAVORIS_MAX || etat.favoris.indexOf(v) >= 0) return;
      enregistrer(etat.favoris.concat([v]));
    }
    function chercher(q) {
      etat.recherche = q;
      if (!q) { etat.resultats = []; etat.msg = ""; dessinerResultats(); return; }
      toile.demander_(toile.api + "/toile/bourse/chercher?q=" + encodeURIComponent(q.slice(0, 40))).then(function (x) {
        return x.ok ? x.json() : { resultats: [], panne: true };
      }).then(function (j) {
        if (!racine.isConnected || q !== etat.recherche) return;
        etat.resultats = Array.isArray(j.resultats) ? j.resultats.filter(function (r) { return r && typeof r.valeur === "string"; }).slice(0, 6) : [];
        etat.msg = j.panne ? "La recherche ne répond pas pour l'instant." : (etat.resultats.length ? "" : "Rien trouvé pour « " + q + " ».");
        dessinerResultats();
      }, function () { etat.msg = "La recherche ne répond pas pour l'instant."; if (racine.isConnected) dessinerResultats(); });
    }
    function nomDe(v) {
      for (var i = 0; i < etat.valeurs.length; i++) if (etat.valeurs[i].symbole === v || etat.valeurs[i].nom === v) return etat.valeurs[i].nom;
      return v;
    }
    function dessinerMes() {
      var b = el("div", "b-mes", zoneMes);
      var h = el("h3", "", b, "Mes valeurs");
      el("span", "", h, etat.favoris.length + " / " + TOILE_BOURSE_FAVORIS_MAX);
      var liste = el("div", "", b);
      liste.style.cssText = "display:flex;flex-direction:column;gap:10px";
      etat.favoris.forEach(function (v, i) {
        var l = el("div", "b-fav", liste);
        var p = el("span", "poignee", l, "≡");
        el("span", "nom", l, nomDe(v));
        var x = el("button", "", l); x.type = "button"; toileTrait("croix", x); x.setAttribute("aria-label", "Retirer " + nomDe(v));
        x.addEventListener("click", function () { enregistrer(etat.favoris.filter(function (_, k) { return k !== i; })); });
        // Glisser par la poignée : la ligne prend la place de celle qu'elle survole ; au lâcher, l'ordre s'écrit.
        p.addEventListener("pointerdown", function (ev) {
          ev.preventDefault();
          var lignes = Array.prototype.slice.call(liste.children), depart = i, cible = i;
          l.classList.add("tenu");
          try { p.setPointerCapture(ev.pointerId); } catch (e) { /* rien */ }
          function bouge(e) {
            for (var k = 0; k < lignes.length; k++) {
              var r = lignes[k].getBoundingClientRect();
              if (e.clientY >= r.top && e.clientY <= r.bottom) { cible = k; break; }
            }
            lignes.forEach(function (n, k) { n.style.transform = k === depart ? "translateY(" + ((cible - depart) * (l.offsetHeight + 10)) + "px)" : ""; });
          }
          function lache() {
            p.removeEventListener("pointermove", bouge); p.removeEventListener("pointerup", lache); p.removeEventListener("pointercancel", lache);
            l.classList.remove("tenu");
            if (cible === depart) { lignes.forEach(function (n) { n.style.transform = ""; }); return; }
            var n = etat.favoris.slice(), m = n.splice(depart, 1)[0];
            n.splice(cible, 0, m);
            enregistrer(n);
          }
          p.addEventListener("pointermove", bouge); p.addEventListener("pointerup", lache); p.addEventListener("pointercancel", lache);
        });
      });
      if (!etat.favoris.length) el("div", "b-msg", liste, "Aucune valeur suivie : cherchez-en une, ou touchez une des plus suivies.");
      champ = el("textarea", "b-cherche", b);
      champ.setAttribute("inputmode", "none"); champ.setAttribute("rows", "1"); champ.setAttribute("maxlength", "40");
      champ.setAttribute("aria-label", "Chercher une valeur");
      champ.placeholder = "Chercher : un nom (« air liquide », « apple », « or »)";
      champ.value = etat.recherche;
      champ.addEventListener("pointerdown", function () { if (typeof ouvrirClavier === "function") ouvrirClavier(champ); });
      var lancer = function () {
        if (minuterieRecherche) clearTimeout(minuterieRecherche);
        var q = String(champ.value || "").trim();
        minuterieRecherche = setTimeout(function () { chercher(q); }, 450);
      };
      champ.addEventListener("clavier-change", lancer);
      champ.addEventListener("input", lancer);
      champ.addEventListener("valider", function () { chercher(String(champ.value || "").trim()); });
      zoneRes = el("div", "", b);
      zoneRes.style.cssText = "display:flex;flex-direction:column;gap:14px";
      dessinerResultats();
    }
    // Seulement la zone sous le champ : le champ (et le clavier qui lui est attaché) reste en place pendant la saisie.
    function dessinerResultats() {
      if (!zoneRes || !zoneRes.isConnected) return;
      zoneRes.replaceChildren();
      var b = zoneRes, plein = etat.favoris.length >= TOILE_BOURSE_FAVORIS_MAX;
      etat.resultats.forEach(function (r) {
        var l = el("div", "b-res", b);
        var n = el("span", "nom", l, r.nom || r.valeur);
        var det = [r.place, r.type].filter(function (x) { return x; }).join(" · ");
        if (det) { el("br", "", n); el("span", "det", n, det); }
        var dedans = etat.favoris.indexOf(r.valeur) >= 0;
        var plus = el("button", "", l); plus.type = "button"; toileTrait(dedans ? "coche" : "plus", plus);
        plus.disabled = dedans || plein;
        plus.addEventListener("click", function () { ajouter(r.valeur); });
      });
      if (etat.plusSuivis.length) {
        el("div", "b-msg", b, "Les plus suivies");
        var s = el("div", "b-suivis", b);
        etat.plusSuivis.forEach(function (v) {
          var bt = el("button", "", s, v); bt.type = "button";
          bt.disabled = plein || etat.favoris.indexOf(v) >= 0;
          bt.addEventListener("click", function () { ajouter(v); });
        });
      }
      if (etat.msg) el("div", "b-msg", b, etat.msg);
    }
    // Le portefeuille : refusé, absent ou vide, la page s'en passe sans le dire (elle montre les valeurs suivies).
    function lirePortefeuille() {
      return toile.demander_(toile.api + "/moi/bourse/portefeuille").then(function (x) { return x.ok ? x.json() : null; }).then(function (j) {
        var p = j && j.portefeuille;
        return p && Array.isArray(p.lignes) && p.lignes.length && p.total && typeof p.total.valeur === "number" ? p : null;
      }).catch(function () { return null; });
    }
    function relire() {
      if (!racine.isConnected) { if (minuterie) clearInterval(minuterie); return; }
      Promise.all([toile.demander_(toile.api + "/toile/bourse").then(function (x) {
        if (x.status === 403) { if (minuterie) clearInterval(minuterie); vide("Mettez la clé pour voir la bourse."); return null; }
        return x.ok ? x.json() : { valeurs: [], panne: true };
      }), lirePortefeuille()]).then(function (r) {
        var j = r[0];
        if (!j || !racine.isConnected) return;
        etat.valeurs = Array.isArray(j.valeurs) ? j.valeurs.filter(function (v) { return v && typeof v.nom === "string"; }).slice(0, 8) : [];
        etat.note = typeof j.note === "string" ? j.note : "";
        etat.portefeuille = r[1];
        if (Array.isArray(j.favoris)) etat.favoris = j.favoris.filter(function (v) { return typeof v === "string"; }).slice(0, TOILE_BOURSE_FAVORIS_MAX);
        if (Array.isArray(j.plus_suivis)) etat.plusSuivis = j.plus_suivis.filter(function (v) { return typeof v === "string"; }).slice(0, 20);
        if (Array.isArray(j.periodes) && j.periodes.length) etat.periodes = j.periodes.filter(function (p) { return Array.isArray(p) && typeof p[0] === "string" && typeof p[1] === "string"; });
        if (!etat.lue) { etat.graphique = graphiqueVoulu || (j.graphique === "bougies" ? "bougies" : "courbe"); etat.choisie = valeurVoulue; }
        // Une valeur choisie qui a quitté la liste, ou pas de portefeuille : la première valeur suivie.
        if (!etat.choisie && !etat.portefeuille && etat.valeurs.length) etat.choisie = etat.valeurs[0].nom;
        if (!etat.valeurs.length && !etat.choisie && !etat.portefeuille && j.panne) { vide("La bourse ne répond pas pour l'instant."); return; }
        if (!etat.valeurs.length && !etat.choisie && !etat.portefeuille) etat.edition = true;
        etat.lue += 1;
        if (etat.edition && champ && champ.isConnected && String(champ.value || "").trim()) return;
        dessiner();
        lireSeries();
      }, function () { if (racine.isConnected) vide("La bourse ne répond pas pour l'instant."); });
    }
    page.haut.style.display = "none"; detail.hidden = carte.hidden = true; tGenre.el.hidden = true; tuiles.style.display = "none"; etatTx.textContent = "Lecture des cours…";
    var premierDessin = dessiner; dessiner = function () { tuiles.style.display = ""; premierDessin(); };
    relire();
    minuterie = setInterval(relire, TOILE_BOURSE_MS);
  }
