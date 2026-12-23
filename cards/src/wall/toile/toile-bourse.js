  // ----- l'onglet « Bourse » du mur (0.94.0, croquis 137) -----
  // Le site donne les valeurs suivies (GET /toile/bourse → { valeurs: [{ nom, symbole, cours, devise, variation_pct,
  // ouvert, mini }], introuvables, graphique, note }) et la série de l'une d'elles (GET /toile/bourse/serie?nom=&periode=
  // → { points: [{ t, o, h, l, c }], cours, devise, variation_pct, ouvert }). En haut, la valeur choisie en grand
  // (courbe ou bougies, Jour · Semaine · Mois · An) ; dessous, la liste avec sa petite courbe du jour. La voix peut
  // l'ouvrir sur une valeur, une période et un graphique (la pièce `onglet` : donnees.valeur, periode, graphique).
  // Sans la clé, le site répond 403. Des cours indicatifs : la note de Yahoo reste en bas. Tout texte par textContent.
  // Les sept périodes (croquis 138) ; le cœur les redonne dans `periodes`, ceci sert en attendant sa réponse.
  var TOILE_BOURSE_PERIODES = [["jour", "24 h"], ["3jours", "3 jours"], ["semaine", "1 semaine"], ["mois", "1 mois"], ["6mois", "6 mois"], ["an", "1 an"], ["5ans", "5 ans"]];
  var TOILE_BOURSE_FAVORIS_MAX = 8;
  // Ce que vaut une bougie : l'intervalle des cours lus chez Yahoo (ouverture, plus haut, plus bas, clôture réels),
  // le même que PERIODES_BOURSE du cœur (sources/bourse-serie.ts).
  var TOILE_BOURSE_UNITE = { jour: "5 min", "3jours": "15 min", semaine: "30 min", mois: "1 jour", "6mois": "1 jour", an: "1 semaine", "5ans": "1 semaine" };
  var TOILE_BOURSE_GRAPHIQUES = [["courbe", "Courbe"], ["bougies", "Bougies"]];
  var TOILE_BOURSE_MS = 60000;
  var TOILE_BOURSE_CSS = [
    // La matière (croquis 175, déduite de la Maison et de l'accueil : non dessinée) : les périodes et le genre de
    // graphique sont des puces (celle qui est choisie pleine et claire), la valeur en grand une carte en relief, chaque
    // valeur de la liste une tuile (celle qui est montrée est enfoncée, comme une machine ouverte de la Maison),
    // « Mes valeurs » une carte dont les lignes sont des boutons en relief et la recherche un champ en creux.
    ".bourse-mur { height: 100%; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; padding: 20px 48px 96px; display: flex; flex-direction: column; gap: 28px; }",
    ".bourse-mur .b-puces { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }",
    ".bourse-mur .b-puces .sep { width: 24px; }",
    ".bourse-mur .b-puces button { height: 72px; padding: 0 28px; border-radius: 36px; font-size: 25px; font-weight: 500; " + MATIERE.puce + " }",
    ".bourse-mur .b-puces button.choisi { " + MATIERE.choisi + " }",
    ".bourse-mur .b-grand { padding: 28px 32px; display: flex; flex-direction: column; gap: 10px; " + MATIERE.carte + " }",
    ".bourse-mur .b-titre { display: flex; align-items: baseline; gap: 18px; flex-wrap: wrap; }",
    ".bourse-mur .b-titre b { font: 300 46px/1.2 var(--t-font); }",
    ".bourse-mur .b-titre .cours { font: 300 56px var(--t-num); font-feature-settings: 'tnum'; }",
    ".bourse-mur .b-titre span:not(.cours) { font: 500 30px var(--t-num); }",
    ".bourse-mur .hausse { color: var(--t-green); } .bourse-mur .baisse { color: var(--t-red); } .bourse-mur .neutre { color: var(--t-dim); }",
    ".bourse-mur .b-etat { font-size: 22px; color: var(--t-dim); }",
    ".bourse-mur .b-grand svg { width: 100%; height: 520px; display: block; }",
    ".bourse-mur .b-axe { display: flex; justify-content: space-between; font-size: 20px; color: var(--t-dim); }",
    ".bourse-mur .b-liste { display: flex; flex-direction: column; gap: 20px; }",
    ".bourse-mur .b-ligne { display: flex; align-items: center; gap: 20px; min-height: 112px; padding: 12px 26px; text-align: left; width: 100%; " + MATIERE.tuile + " color: var(--t-fg); }",
    ".bourse-mur .b-ligne.choisi { " + MATIERE.creux + " }",
    ".bourse-mur .b-ligne .nom { flex: 1; min-width: 0; font-size: 30px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".bourse-mur .b-ligne svg { flex: none; width: 200px; height: 64px; }",
    ".bourse-mur .b-ligne .val { flex: none; min-width: 210px; text-align: right; display: flex; flex-direction: column; font: 500 28px var(--t-num); }",
    ".bourse-mur .b-ligne .val span { font-size: 22px; }",
    ".bourse-mur .b-note, .bourse-mur .b-vide { color: var(--t-dim); font-size: 22px; line-height: 1.35; }",
    ".bourse-mur .b-vide { font-size: 30px; padding: 40px 6px; }",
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
    var etat = { valeurs: [], note: "", periode: "jour", graphique: "courbe", choisie: null, serie: null, lue: 0,
      periodes: TOILE_BOURSE_PERIODES, favoris: [], plusSuivis: [], edition: false, resultats: [], recherche: "", msg: "" };
    if (TOILE_BOURSE_PERIODES.some(function (x) { return x[0] === choix.periode; })) etat.periode = choix.periode;
    var minuterieRecherche = null, champ = null, zoneRes = null;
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
      puces(haut, etat.periodes, etat.periode, function (p) { etat.periode = p; etat.serie = null; dessiner(); lireSerie(); });
      el("span", "sep", haut);
      puces(haut, TOILE_BOURSE_GRAPHIQUES, etat.graphique, function (g) { etat.graphique = g; dessiner(); });
      el("span", "sep", haut);
      var mes = el("button", etat.edition ? "choisi" : "", haut, "Mes valeurs"); mes.type = "button";
      mes.addEventListener("click", function () { etat.edition = !etat.edition; etat.msg = ""; dessiner(); });
      if (etat.edition) dessinerMes();
      if (!etat.choisie) return;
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
      el("div", "b-etat", grand, (ouvert ? "Marché ouvert" : "Marché fermé") + (etat.periode === "jour" ? " · depuis la clôture d'hier" : " · sur la période")
        + (etat.graphique === "bougies" && TOILE_BOURSE_UNITE[etat.periode] ? " · une bougie = " + TOILE_BOURSE_UNITE[etat.periode] : ""));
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
      var b = el("div", "b-mes", racine);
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
    function relire() {
      if (!racine.isConnected) { if (minuterie) clearInterval(minuterie); return; }
      toile.demander_(toile.api + "/toile/bourse").then(function (x) {
        if (x.status === 403) { if (minuterie) clearInterval(minuterie); racine.replaceChildren(); el("div", "b-vide", racine, "Mettez la clé pour voir la bourse."); return null; }
        return x.ok ? x.json() : { valeurs: [], panne: true };
      }).then(function (j) {
        if (!j || !racine.isConnected) return;
        etat.valeurs = Array.isArray(j.valeurs) ? j.valeurs.filter(function (v) { return v && typeof v.nom === "string"; }).slice(0, 8) : [];
        etat.note = typeof j.note === "string" ? j.note : "";
        if (Array.isArray(j.favoris)) etat.favoris = j.favoris.filter(function (v) { return typeof v === "string"; }).slice(0, TOILE_BOURSE_FAVORIS_MAX);
        if (Array.isArray(j.plus_suivis)) etat.plusSuivis = j.plus_suivis.filter(function (v) { return typeof v === "string"; }).slice(0, 20);
        if (Array.isArray(j.periodes) && j.periodes.length) etat.periodes = j.periodes.filter(function (p) { return Array.isArray(p) && typeof p[0] === "string" && typeof p[1] === "string"; });
        if (!etat.lue) {
          etat.graphique = graphiqueVoulu || (j.graphique === "bougies" ? "bougies" : "courbe");
          if (!etat.choisie && etat.valeurs.length) etat.choisie = etat.valeurs[0].nom;
        }
        if (!etat.valeurs.length && !etat.choisie && j.panne) { racine.replaceChildren(); el("div", "b-vide", racine, "La bourse ne répond pas pour l'instant."); return; }
        if (!etat.valeurs.length && !etat.choisie) { etat.edition = true; etat.lue += 1; dessiner(); return; }
        etat.lue += 1;
        if (etat.edition && champ && champ.isConnected && String(champ.value || "").trim()) return;
        dessiner();
        lireSerie();
      }, function () { if (racine.isConnected) { racine.replaceChildren(); el("div", "b-vide", racine, "La bourse ne répond pas pour l'instant."); } });
    }
    relire();
    minuterie = setInterval(relire, TOILE_BOURSE_MS);
  }
