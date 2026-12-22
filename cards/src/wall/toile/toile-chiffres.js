  // ----- « La maison en chiffres » : la carte de l'accueil du mur sous la météo (0.90.0) -----
  // GET /toile/chiffres (clé présente) : la puissance du compteur et sa courbe sur 24 h, l'énergie et le coût du jour, de
  // la semaine et du mois quand Home Assistant les a, la température et l'humidité de chaque pièce qui en a un capteur.
  // Rien à montrer : la carte reste cachée ; une ligne sans donnée n'apparaît pas. Un toucher agrandit la courbe.
  // Tout texte passe par el() (textContent) ; la courbe est un chemin SVG calculé ici, en nombres seulement.
  var TOILE_CHIFFRES_CSS = [
    ".accueil .carte.chiffres { cursor: pointer; }",
    ".accueil .chiffres .ligne { display: flex; align-items: center; gap: 20px; min-height: 56px; }",
    ".accueil .chiffres .ligne + .ligne { margin-top: 10px; }",
    ".accueil .chiffres .val { flex: none; min-width: 170px; font-size: 40px; " + MATIERE.num + " } .accueil .chiffres .val small { font-size: 22px; color: var(--t-dim); margin-left: 6px; }",
    ".accueil .chiffres svg.courbe { flex: 1; min-width: 0; height: 64px; } .accueil .chiffres.grand svg.courbe { height: 260px; }",
    ".accueil .chiffres svg.courbe path.l { fill: none; stroke: var(--t-amber); stroke-width: 2.5; vector-effect: non-scaling-stroke; } .accueil .chiffres svg.courbe path.a { fill: rgba(var(--t-c-ambre), .12); stroke: none; }",
    ".accueil .chiffres .periodes { display: flex; flex-wrap: wrap; gap: 10px 26px; color: var(--t-dim); font-size: 23px; margin-top: 8px; } .accueil .chiffres .periodes b { color: var(--t-fg); font-weight: 500; }",
    ".accueil .chiffres .pieces-c { display: flex; flex-wrap: wrap; gap: 10px 26px; font-size: 24px; color: var(--t-dim); } .accueil .chiffres .pieces-c b { color: var(--t-fg); font-weight: 500; }",
    ".accueil .chiffres .bornes { display: none; justify-content: space-between; color: var(--t-mute); font-size: 20px; } .accueil .chiffres.grand .bornes { display: flex; }"
  ].join("\n");
  function toileChiffresNombre(n, d) { return Number(n).toFixed(d).replace(".", ","); }
  // Le chemin de la courbe (ligne et aire) dans un repère 0..1000 × 0..100, tracé selon l'heure.
  function toileChiffresChemin(points) {
    var ok = points.filter(function (p) { return Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]); });
    if (ok.length < 2) return null;
    var t0 = ok[0][0], t1 = ok[ok.length - 1][0], vmin = Infinity, vmax = -Infinity;
    ok.forEach(function (p) { vmin = Math.min(vmin, p[1]); vmax = Math.max(vmax, p[1]); });
    if (t1 <= t0) return null;
    var dv = vmax - vmin || 1;
    var l = ok.map(function (p, i) { return (i ? "L" : "M") + Math.round((p[0] - t0) / (t1 - t0) * 1000) + " " + Math.round(96 - (p[1] - vmin) / dv * 90); }).join(" ");
    return { ligne: l, aire: l + " L1000 100 L0 100 Z", min: vmin, max: vmax };
  }
  function toileChiffres(parent, toile) {
    var carte = el("div", "carte chiffres", parent);
    carte.hidden = true;
    el("div", "t", carte, "La maison en chiffres");
    var corps = el("div", "", carte);
    carte.setAttribute("role", "button"); carte.tabIndex = 0;
    carte.addEventListener("click", function () { carte.classList.toggle("grand"); });
    function svg(tag, attrs, p) {
      var n = document.createElementNS("http://www.w3.org/2000/svg", tag);
      Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      if (p) p.appendChild(n);
      return n;
    }
    function dessiner(c) {
      corps.replaceChildren();
      var rien = true;
      if (c.puissance && typeof c.puissance.valeur === "number") {
        rien = false;
        var l = el("div", "ligne", corps);
        var v = el("div", "val", l, c.puissance.valeur >= 1000 ? toileChiffresNombre(c.puissance.valeur / 1000, 2) : String(Math.round(c.puissance.valeur)));
        el("small", "", v, c.puissance.valeur >= 1000 ? "kW" : "W");
        var ch = toileChiffresChemin(Array.isArray(c.puissance.points) ? c.puissance.points : []);
        if (ch) {
          var s = svg("svg", { "class": "courbe", viewBox: "0 0 1000 100", preserveAspectRatio: "none", "aria-hidden": "true" }, l);
          svg("path", { "class": "a", d: ch.aire }, s);
          svg("path", { "class": "l", d: ch.ligne }, s);
          var b = el("div", "bornes", corps);
          el("span", "", b, "il y a 24 h · min " + Math.round(ch.min) + " W");
          el("span", "", b, "max " + Math.round(ch.max) + " W · maintenant");
        }
      }
      var e = c.energie || {}, per = el("div", "periodes", corps);
      [["jour", "Aujourd'hui"], ["semaine", "Semaine"], ["mois", "Mois"]].forEach(function (x) {
        var p = e[x[0]];
        if (!p || (typeof p.kwh !== "number" && typeof p.eur !== "number")) return;
        rien = false;
        var s = el("span", "", per, x[1] + " ");
        var t = [];
        if (typeof p.kwh === "number") t.push(toileChiffresNombre(p.kwh, 1) + " kWh");
        if (typeof p.eur === "number") t.push(toileChiffresNombre(p.eur, 2) + " €");
        el("b", "", s, t.join(" · "));
      });
      if (!per.children.length) per.remove();
      // Température et humidité intérieures : seulement les pièces qui en ont (aucune : pas de ligne).
      var pi = (Array.isArray(c.interieur) ? c.interieur : []).filter(function (x) { return x && (typeof x.temperature === "number" || typeof x.humidite === "number"); });
      if (pi.length) {
        rien = false;
        var lp = el("div", "pieces-c", corps);
        pi.slice(0, 8).forEach(function (x) {
          var s = el("span", "", lp, String(x.piece || "") + " ");
          var t = [];
          if (typeof x.temperature === "number") t.push(toileChiffresNombre(x.temperature, 1) + " °C");
          if (typeof x.humidite === "number") t.push(Math.round(x.humidite) + " %");
          el("b", "", s, t.join(" · "));
        });
      }
      carte.hidden = rien;
    }
    return {
      lire: function () {
        toile.demander_(toile.api + "/toile/chiffres").then(function (x) { return x.ok ? x.json() : null; }).then(function (c) {
          if (c && typeof c === "object") dessiner(c); else carte.hidden = true;
        }).catch(function () { carte.hidden = true; });
      },
      oublier: function () { corps.replaceChildren(); carte.hidden = true; carte.classList.remove("grand"); }
    };
  }
