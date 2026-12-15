  // ----- l'onglet « Bourse » du mur (0.94.0, croquis 137) -----
  // Le site donne les valeurs suivies (GET /toile/bourse → { valeurs: [{ nom, symbole, cours, devise, variation_pct,
  // ouvert, mini }], introuvables, graphique, note }) et la série de l'une d'elles (GET /toile/bourse/serie?nom=&periode=
  // → { points: [{ t, o, h, l, c }], cours, devise, variation_pct, ouvert }). En haut, la valeur choisie en grand
  // (courbe ou bougies, Jour · Semaine · Mois · An) ; dessous, la liste avec sa petite courbe du jour. La voix peut
  // l'ouvrir sur une valeur, une période et un graphique (la pièce `onglet` : donnees.valeur, periode, graphique).
  // Sans la clé, le site répond 403. Des cours indicatifs : la note de Yahoo reste en bas. Tout texte par textContent.
  var TOILE_BOURSE_PERIODES = [["jour", "Jour"], ["semaine", "Semaine"], ["mois", "Mois"], ["an", "An"]];
  var TOILE_BOURSE_GRAPHIQUES = [["courbe", "Courbe"], ["bougies", "Bougies"]];
  var TOILE_BOURSE_MS = 60000;
  var TOILE_BOURSE_CSS = [
    ".bourse-mur { height: 100%; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; padding: 24px 40px 96px; display: flex; flex-direction: column; gap: 22px; }",
    ".bourse-mur .b-puces { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }",
    ".bourse-mur .b-puces .sep { width: 24px; }",
    ".bourse-mur .b-puces button { height: 72px; padding: 0 28px; border-radius: 36px; font-size: 26px; background: var(--t-card2); color: var(--t-dim); border: 1px solid var(--t-line); }",
    ".bourse-mur .b-puces button.choisi { color: var(--t-fg); border: 2px solid var(--t-fg); }",
    ".bourse-mur .b-grand { background: var(--t-card); border: 1px solid var(--t-line); border-radius: 28px; padding: 24px 28px; display: flex; flex-direction: column; gap: 10px; }",
    ".bourse-mur .b-titre { display: flex; align-items: baseline; gap: 18px; flex-wrap: wrap; }",
    ".bourse-mur .b-titre b { font-size: 38px; font-weight: 500; }",
    ".bourse-mur .b-titre .cours { font: 500 44px var(--t-num); }",
    ".bourse-mur .b-titre span:not(.cours) { font: 500 30px var(--t-num); }",
    ".bourse-mur .hausse { color: var(--t-green); } .bourse-mur .baisse { color: var(--t-red); } .bourse-mur .neutre { color: var(--t-dim); }",
    ".bourse-mur .b-etat { font-size: 22px; color: var(--t-dim); }",
    ".bourse-mur .b-grand svg { width: 100%; height: 520px; display: block; }",
    ".bourse-mur .b-axe { display: flex; justify-content: space-between; font-size: 20px; color: var(--t-dim); }",
    ".bourse-mur .b-liste { display: flex; flex-direction: column; gap: 12px; }",
    ".bourse-mur .b-ligne { display: flex; align-items: center; gap: 20px; min-height: 112px; padding: 12px 24px; border-radius: 26px; background: var(--t-card); border: 1px solid var(--t-line); color: var(--t-fg); text-align: left; width: 100%; }",
    ".bourse-mur .b-ligne.choisi { border: 2px solid var(--t-fg); }",
    ".bourse-mur .b-ligne .nom { flex: 1; min-width: 0; font-size: 30px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".bourse-mur .b-ligne svg { flex: none; width: 200px; height: 64px; }",
    ".bourse-mur .b-ligne .val { flex: none; min-width: 210px; text-align: right; display: flex; flex-direction: column; font: 500 28px var(--t-num); }",
    ".bourse-mur .b-ligne .val span { font-size: 22px; }",
    ".bourse-mur .b-note, .bourse-mur .b-vide { color: var(--t-dim); font-size: 22px; line-height: 1.35; }",
    ".bourse-mur .b-vide { font-size: 30px; padding: 40px 6px; }"
  ].join("\n");
  var TOILE_BOURSE_SVG = "http://www.w3.org/2000/svg";
  function toileBourseSvg(tag, attrs, parent) {
    var n = document.createElementNS(TOILE_BOURSE_SVG, tag);
    for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, String(attrs[k]));
    if (parent) parent.appendChild(n);
    return n;
  }
  function toileBourseNombre(v, devise) {
    var n = Number(v);
    if (!isFinite(n)) return "—";
    var d = Math.abs(n) >= 1000 ? 0 : Math.abs(n) >= 10 ? 2 : 4;
    var s = n.toLocaleString("fr-FR", { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
    return devise && devise !== "?" ? s + " " + (devise === "EUR" ? "€" : devise === "USD" ? "$" : devise) : s;
  }
  function toileBourseVariation(v) {
    var n = Number(v);
    if (v === null || v === undefined || !isFinite(n)) return { texte: "", classe: "neutre" };
    return { texte: (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " %", classe: n > 0 ? "hausse" : n < 0 ? "baisse" : "neutre" };
  }
  // Les points d'une courbe dans un cadre l × h (marge m), ou "" s'il y en a moins de deux.
  function toileBourseTrace(valeurs, l, h, m) {
    var v = (valeurs || []).filter(function (x) { return isFinite(Number(x)); }).map(Number);
    if (v.length < 2) return "";
    var min = Math.min.apply(null, v), max = Math.max.apply(null, v), e = max - min || 1;
    return v.map(function (x, i) { return (m + (i * (l - 2 * m)) / (v.length - 1)).toFixed(1) + "," + (m + (h - 2 * m) * (1 - (x - min) / e)).toFixed(1); }).join(" ");
  }
  function toileBourseMini(valeurs, classe, parent) {
    var s = toileBourseSvg("svg", { viewBox: "0 0 200 64", "aria-hidden": "true", preserveAspectRatio: "none" }, parent);
    var p = toileBourseTrace(valeurs, 200, 64, 4);
    if (p) toileBourseSvg("polyline", { points: p, fill: "none", stroke: classe === "baisse" ? "var(--t-red)" : classe === "hausse" ? "var(--t-green)" : "var(--t-dim)", "stroke-width": 3, "stroke-linejoin": "round" }, s);
    return s;
  }
  // Le grand graphique : courbe des clôtures, ou bougies (ouverture, plus haut, plus bas, clôture).
  function toileBourseGrand(points, graphique, classe, parent) {
    var L = 1000, H = 520, M = 12;
    var s = toileBourseSvg("svg", { viewBox: "0 0 " + L + " " + H, "aria-hidden": "true", preserveAspectRatio: "none" }, parent);
    var p = (points || []).filter(function (x) { return x && [x.o, x.h, x.l, x.c].every(function (n) { return isFinite(Number(n)); }); });
    if (p.length < 2) return { min: null, max: null };
    var min = Math.min.apply(null, p.map(function (x) { return Number(x.l); })), max = Math.max.apply(null, p.map(function (x) { return Number(x.h); }));
    var e = max - min || 1;
    var y = function (v) { return M + (H - 2 * M) * (1 - (Number(v) - min) / e); };
    for (var g = 1; g < 4; g++) toileBourseSvg("line", { x1: 0, x2: L, y1: (H * g) / 4, y2: (H * g) / 4, stroke: "var(--t-line)", "stroke-width": 1 }, s);
    if (graphique === "bougies") {
      var pas = (L - 2 * M) / p.length, larg = Math.max(2, Math.min(24, pas * 0.6));
      p.forEach(function (x, i) {
        var cx = M + pas * (i + 0.5), monte = Number(x.c) >= Number(x.o), coul = monte ? "var(--t-green)" : "var(--t-red)";
        toileBourseSvg("line", { x1: cx, x2: cx, y1: y(x.h), y2: y(x.l), stroke: coul, "stroke-width": 2 }, s);
        var haut = y(Math.max(Number(x.o), Number(x.c))), bas = y(Math.min(Number(x.o), Number(x.c)));
        toileBourseSvg("rect", { x: cx - larg / 2, y: haut, width: larg, height: Math.max(2, bas - haut), fill: coul, rx: 2 }, s);
      });
    } else {
      var trace = p.map(function (x, i) { return (M + (i * (L - 2 * M)) / (p.length - 1)).toFixed(1) + "," + y(x.c).toFixed(1); }).join(" ");
      var coul2 = classe === "baisse" ? "var(--t-red)" : classe === "hausse" ? "var(--t-green)" : "var(--t-fg)";
      toileBourseSvg("polygon", { points: M + "," + (H - M) + " " + trace + " " + (L - M) + "," + (H - M), fill: coul2, opacity: 0.08 }, s);
      toileBourseSvg("polyline", { points: trace, fill: "none", stroke: coul2, "stroke-width": 4, "stroke-linejoin": "round" }, s);
    }
    return { min: min, max: max };
  }
  // Dessine l'onglet dans `corps`. `choix` : { valeur?, periode?, graphique? } (la voix).
  function toileBourseDessiner(corps, toile, choix) {
    choix = choix || {};
    var racine = el("div", "bourse-mur", corps);
    var etat = { valeurs: [], note: "", periode: "jour", graphique: "courbe", choisie: null, serie: null, lue: 0 };
    if (TOILE_BOURSE_PERIODES.some(function (x) { return x[0] === choix.periode; })) etat.periode = choix.periode;
    var graphiqueVoulu = TOILE_BOURSE_GRAPHIQUES.some(function (x) { return x[0] === choix.graphique; }) ? choix.graphique : null;
    if (typeof choix.valeur === "string" && choix.valeur) etat.choisie = choix.valeur;
    var minuterie = null;
    function lireSerie() {
      if (!etat.choisie) return;
      var nom = etat.choisie, periode = etat.periode;
      toile.demander_(toile.api + "/toile/bourse/serie?nom=" + encodeURIComponent(nom) + "&periode=" + periode).then(function (x) {
        return x.ok ? x.json() : null;
      }).then(function (j) {
        if (!racine.isConnected || nom !== etat.choisie || periode !== etat.periode) return;
        etat.serie = j && Array.isArray(j.points) ? j : { erreur: true };
        dessiner();
      }, function () { etat.serie = { erreur: true }; if (racine.isConnected) dessiner(); });
    }
    function puces(parent, liste, courant, quand) {
      liste.forEach(function (x) {
        var b = el("button", x[0] === courant ? "choisi" : "", parent, x[1]); b.type = "button";
        b.addEventListener("click", function () { quand(x[0]); });
      });
    }
    function dessiner() {
      racine.replaceChildren();
      var haut = el("div", "b-puces", racine);
      puces(haut, TOILE_BOURSE_PERIODES, etat.periode, function (p) { etat.periode = p; etat.serie = null; dessiner(); lireSerie(); });
      el("span", "sep", haut);
      puces(haut, TOILE_BOURSE_GRAPHIQUES, etat.graphique, function (g) { etat.graphique = g; dessiner(); });
      var grand = el("div", "b-grand", racine);
      var ligne = null;
      for (var i = 0; i < etat.valeurs.length; i++) if (etat.valeurs[i].nom === etat.choisie) ligne = etat.valeurs[i];
      var s = etat.serie && !etat.serie.erreur ? etat.serie : null;
      var titre = el("div", "b-titre", grand);
      el("b", "", titre, (s && s.nom) || etat.choisie || "");
      var vari = toileBourseVariation(s ? s.variation_pct : ligne && ligne.variation_pct);
      el("span", "cours", titre, toileBourseNombre(s ? s.cours : ligne && ligne.cours, s ? s.devise : ligne && ligne.devise));
      el("span", vari.classe, titre, vari.texte);
      var ouvert = s ? s.ouvert : ligne && ligne.ouvert;
      el("div", "b-etat", grand, (ouvert ? "Marché ouvert" : "Marché fermé") + (etat.periode === "jour" ? " · depuis la clôture d'hier" : " · sur la période"));
      if (etat.serie && etat.serie.erreur) el("div", "b-vide", grand, "Les cours de cette valeur ne sont pas disponibles.");
      else if (!s) el("div", "b-vide", grand, "Lecture des cours…");
      else {
        var bornes = toileBourseGrand(s.points, etat.graphique, vari.classe, grand);
        var axe = el("div", "b-axe", grand);
        el("span", "", axe, bornes.min === null ? "" : "plus bas " + toileBourseNombre(bornes.min, ""));
        el("span", "", axe, bornes.max === null ? "" : "plus haut " + toileBourseNombre(bornes.max, ""));
      }
      var liste = el("div", "b-liste", racine);
      etat.valeurs.forEach(function (v) {
        var b = el("button", "b-ligne" + (v.nom === etat.choisie ? " choisi" : ""), liste); b.type = "button";
        el("span", "nom", b, v.nom);
        var va = toileBourseVariation(v.variation_pct);
        toileBourseMini(v.mini, va.classe, b);
        var val = el("span", "val", b, toileBourseNombre(v.cours, v.devise));
        el("span", va.classe, val, va.texte);
        b.addEventListener("click", function () { if (v.nom === etat.choisie) return; etat.choisie = v.nom; etat.serie = null; dessiner(); lireSerie(); });
      });
      if (etat.note) el("div", "b-note", racine, etat.note);
    }
    function relire() {
      if (!racine.isConnected) { if (minuterie) clearInterval(minuterie); return; }
      toile.demander_(toile.api + "/toile/bourse").then(function (x) {
        if (x.status === 403) { if (minuterie) clearInterval(minuterie); racine.replaceChildren(); el("div", "b-vide", racine, "Mettez la clé pour voir la bourse."); return null; }
        return x.ok ? x.json() : { valeurs: [], panne: true };
      }).then(function (j) {
        if (!j || !racine.isConnected) return;
        etat.valeurs = Array.isArray(j.valeurs) ? j.valeurs.filter(function (v) { return v && typeof v.nom === "string"; }).slice(0, 8) : [];
        etat.note = typeof j.note === "string" ? j.note : "";
        if (!etat.lue) {
          etat.graphique = graphiqueVoulu || (j.graphique === "bougies" ? "bougies" : "courbe");
          if (!etat.choisie && etat.valeurs.length) etat.choisie = etat.valeurs[0].nom;
        }
        if (!etat.valeurs.length && !etat.choisie) { racine.replaceChildren(); el("div", "b-vide", racine, j.panne ? "La bourse ne répond pas pour l'instant." : "Aucune valeur suivie : ajoutez-en dans les Réglages d'Igor (Bourse)."); return; }
        etat.lue += 1;
        dessiner();
        lireSerie();
      }, function () { if (racine.isConnected) { racine.replaceChildren(); el("div", "b-vide", racine, "La bourse ne répond pas pour l'instant."); } });
    }
    relire();
    minuterie = setInterval(relire, TOILE_BOURSE_MS);
  }
