  // ===== le rendu Markdown commun des cartes (mur, pièces, fils) =====
  // Même grammaire que `public/site/fils.js` (`rendre`, `markdown`, `enLigne`) : titres, paragraphes, listes,
  // citations, filets, code, gras, italique, code en ligne, liens et surtout de VRAIS TABLEAUX. Tout est construit
  // en nœuds DOM (createElement / createTextNode / textContent) : un texte venu du serveur ou du modèle ne passe
  // jamais par innerHTML, un balisage reste du texte. Un lien n'est cliquable qu'en https (et seulement si
  // `opts.liens` est vrai : le mur, sans clavier ni barre d'adresse, n'en ouvre aucun, il montre le libellé) ; une
  // image n'est jamais chargée (son texte alternatif). Les bornes évitent qu'un texte énorme gèle la page.
  //   mdrRendre(boite, texte, opts?)  : vide la boîte, y pose le rendu ; opts : { liens: bool, max: nombre de caractères }
  //   MDR_CSS(portee)                 : la feuille de style (à poser dans le shadow root de la carte), portée = sélecteur de la boîte
  var MDR_ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
  var MDR_REGLE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  var MDR_INLINE = /(`[^`]+`)|(!\[([^\]]*)\]\(([^)\s]+)\))|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*([^*]+)\*\*)|(\*([^*\s][^*]*)\*)/g;
  var MDR_FENCE = /```([^\n`]*)\n?([\s\S]*?)(?:```|$)/g;
  var MDR_MAX_CAR = 20000, MDR_MAX_LIGNES = 200, MDR_MAX_COLONNES = 12, MDR_MAX_PROFONDEUR = 4;
  function mdrCellules(l) {
    var t = l.trim();
    if (t[0] === "|") t = t.slice(1);
    if (t[t.length - 1] === "|") t = t.slice(0, -1);
    return t.split("|").map(function (c) { return c.trim(); }).slice(0, MDR_MAX_COLONNES);
  }
  function mdrEnLigne(parent, texte, opts) {
    // Un lien coupé par une borne de longueur (« [Source](https://… » sans la fin) : on garde son libellé, jamais l'adresse.
    texte = texte.replace(/\[([^\]]+)\]\([^)\s]*$/, "$1").replace(/\[([^\]]*)$/, "$1");
    var last = 0, m, re = new RegExp(MDR_INLINE.source, "g");
    while ((m = re.exec(texte)) !== null) {
      if (m.index > last) parent.appendChild(document.createTextNode(texte.slice(last, m.index)));
      if (m[1]) el("code", "", parent, m[1].slice(1, -1));
      else if (m[2]) parent.appendChild(document.createTextNode(m[3]));
      else if (m[5]) {
        if (opts.liens && /^https:\/\//.test(m[7])) {
          var a = el("a", "", parent, m[6]); a.href = m[7]; a.rel = "noopener noreferrer"; a.target = "_blank";
        } else parent.appendChild(document.createTextNode(m[6]));
      } else if (m[8]) el("strong", "", parent, m[9]);
      else if (m[10]) el("em", "", parent, m[11]);
      last = m.index + m[0].length;
    }
    if (last < texte.length) parent.appendChild(document.createTextNode(texte.slice(last)));
  }
  function mdrBloc(box, texte, opts, prof) {
    if (!texte || !texte.trim()) return;
    var lignes = texte.replace(/\r/g, "").split("\n").slice(0, MDR_MAX_LIGNES), para = [], i = 0;
    function vider() {
      if (!para.length) return;
      var p = el("p", "", box);
      para.forEach(function (l, k) { if (k) el("br", "", p); mdrEnLigne(p, l, opts); });
      para = [];
    }
    while (i < lignes.length) {
      var l = lignes[i], h = /^(#{1,6})\s+(.*)$/.exec(l);
      if (!l.trim()) { vider(); i++; continue; }
      if (h) { vider(); mdrEnLigne(el("h" + Math.min(5, h[1].length + 2), "", box), h[2], opts); i++; continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { vider(); el("hr", "", box); i++; continue; }
      if (l.indexOf("|") !== -1 && i + 1 < lignes.length && MDR_REGLE.test(lignes[i + 1])) {
        vider();
        var w = el("div", "mdr-tableau", box), tb = el("table", "", w), tr = el("tr", "", el("thead", "", tb));
        var tete = mdrCellules(l);
        tete.forEach(function (c) { mdrEnLigne(el("th", "", tr), c, opts); });
        var corps = el("tbody", "", tb);
        i += 2;
        while (i < lignes.length && lignes[i].indexOf("|") !== -1 && lignes[i].trim()) {
          var r = el("tr", "", corps);
          var cs = mdrCellules(lignes[i]);
          // Une ligne plus courte que l'en-tête est complétée : le tableau reste rectangulaire.
          while (cs.length < tete.length) cs.push("");
          cs.slice(0, tete.length).forEach(function (c) {
            var td = el("td", "", r); mdrEnLigne(td, c, opts);
            if (/^[-+−]?\s?[\d\s.,]+\s?[%€$°]?[A-Za-z°]{0,3}$/.test(c) && /\d/.test(c)) td.className = "n";
          });
          i++;
        }
        continue;
      }
      if (/^\s*>/.test(l)) {
        vider();
        var qb = [];
        while (i < lignes.length && /^\s*>/.test(lignes[i])) { qb.push(lignes[i].replace(/^\s*>\s?/, "")); i++; }
        if (prof < MDR_MAX_PROFONDEUR) mdrBloc(el("blockquote", "", box), qb.join("\n"), opts, prof + 1);
        else el("p", "", box, qb.join(" "));
        continue;
      }
      if (MDR_ITEM.test(l)) {
        vider();
        var ordonnee = /\d/.test(MDR_ITEM.exec(l)[2]), liste = el(ordonnee ? "ol" : "ul", "", box), dernier = null;
        while (i < lignes.length) {
          var it = MDR_ITEM.exec(lignes[i]);
          if (it) { dernier = el("li", "", liste); mdrEnLigne(dernier, it[3], opts); i++; continue; }
          if (dernier && /^\s{2,}\S/.test(lignes[i])) { el("br", "", dernier); mdrEnLigne(dernier, lignes[i].trim(), opts); i++; continue; }
          break;
        }
        continue;
      }
      para.push(l); i++;
    }
    vider();
  }
  function mdrRendre(box, texte, opts) {
    opts = opts || {};
    box.textContent = "";
    texte = String(texte == null ? "" : texte).slice(0, opts.max || MDR_MAX_CAR);
    var last = 0, m, re = new RegExp(MDR_FENCE.source, "g");
    while ((m = re.exec(texte)) !== null) {
      if (m[0] === "") { re.lastIndex++; continue; }
      mdrBloc(box, texte.slice(last, m.index), opts, 0);
      var pre = el("pre", "mdr-code", box); el("code", "", pre, m[2].replace(/\n$/, ""));
      last = m.index + m[0].length;
    }
    mdrBloc(box, texte.slice(last), opts, 0);
    return box;
  }
  // La feuille : `s` est le sélecteur de la boîte (« .defile », « .phrase »…). Cibles lisibles à 1080 px ; un tableau
  // trop large défile en horizontal dans son propre cadre, sans élargir la pièce.
  function MDR_CSS(s) {
    var t = s + " ";
    return [
      t + "p, " + t + "ul, " + t + "ol, " + t + "blockquote, " + t + "h3, " + t + "h4, " + t + "h5, " + t + "pre { margin: 0 0 0.6em; } " + t + ":last-child { margin-bottom: 0; }",
      t + "h3, " + t + "h4, " + t + "h5 { font-weight: 600; line-height: 1.25; } " + t + "h3 { font-size: 1.15em; } " + t + "h4, " + t + "h5 { font-size: 1.05em; }",
      t + "ul, " + t + "ol { padding-left: 1.4em; } " + t + "li { margin-bottom: 0.2em; }",
      t + "blockquote { border-left: 4px solid var(--t-line, #2c2a27); padding-left: 0.8em; color: var(--t-dim, #9a948a); }",
      t + "hr { border: 0; border-top: 1px solid var(--t-line, #2c2a27); margin: 0.8em 0; }",
      t + "code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 0.88em; background: var(--t-card2, #22201e); border-radius: 6px; padding: 1px 6px; }",
      t + "pre.mdr-code { background: var(--t-card2, #22201e); border-radius: 12px; padding: 12px 16px; overflow-x: auto; white-space: pre; touch-action: pan-x pan-y; font-size: 0.8em; } " + t + "pre.mdr-code code { background: none; padding: 0; font-size: 1em; }",
      t + "a { color: var(--t-blue, #62b6ea); }",
      t + ".mdr-tableau { max-width: 100%; overflow-x: auto; overscroll-behavior-x: contain; touch-action: pan-x pan-y; margin: 0 0 0.8em; border: 1px solid var(--t-line, #2c2a27); border-radius: 14px; white-space: normal; }",
      t + ".mdr-tableau table { border-collapse: collapse; width: max-content; min-width: 100%; font-size: 0.9em; line-height: 1.3; }",
      t + ".mdr-tableau th { text-align: left; font-weight: 600; color: var(--t-dim, #9a948a); background: var(--t-card2, #22201e); padding: 12px 16px; border-bottom: 1px solid var(--t-line, #2c2a27); white-space: nowrap; }",
      t + ".mdr-tableau td { padding: 12px 16px; border-bottom: 1px solid var(--t-line, #2c2a27); min-width: 110px; max-width: 460px; overflow-wrap: anywhere; vertical-align: top; }",
      t + ".mdr-tableau tr:last-child td { border-bottom: 0; }",
      t + ".mdr-tableau td.n, " + t + ".mdr-tableau th.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }"
    ].join("\n");
  }
