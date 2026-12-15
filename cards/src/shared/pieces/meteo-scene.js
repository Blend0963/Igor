  // ----- la scène de la météo : le ciel dessiné, qui bouge (0.94.0, croquis 136, planche 3) -----
  // Soleil, nuages, pluie, orage (éclair rare), neige, nuit étoilée : du SVG et du CSS, dans les couleurs d'Igor,
  // rien à télécharger. Même dessin en grand sur l'écran Météo du mur (toile-meteo.js), en petit sur la carte de
  // l'accueil (toile-accueil.js) et dans la pièce « météo » (piece-meteo.js).
  // Les animations ne touchent que transform et opacity. Elles s'ARRÊTENT : page cachée (visibilitychange), mur
  // en veille (le noir de toile-noir.js appelle `meteoSceneRaison("veille", …)`) et préférence « réduire les
  // animations » (CSS). Les feuilles de style se posent là où la scène se pose : `METEO_SCENE_CSS`.
  // À l'ouverture : la température monte jusqu'à sa valeur (`meteoSceneCompter`), la barre de pluie se remplit de
  // gauche à droite (`meteoSceneRemplir`) ; une fois, puis tout se calme.
  var METEO_SCENE_NS = "http://www.w3.org/2000/svg";
  // Les conditions de Home Assistant (weather.*) vers une scène.
  var METEO_SCENE_HA = { "sunny": "soleil", "clear-night": "nuit", "partlycloudy": "peu", "cloudy": "nuages", "fog": "nuages", "rainy": "pluie", "pouring": "pluie",
    "lightning": "orage", "lightning-rainy": "orage", "snowy": "neige", "snowy-rainy": "neige", "hail": "orage", "windy": "nuages", "windy-variant": "nuages", "exceptional": "nuages" };
  // `code` : un code WMO (contrat météo d'Igor) ou une condition de Home Assistant ; `jour` : faux la nuit.
  // Rend l'un de : soleil, peu, nuages, pluie, orage, neige, nuit, nuit-nuages.
  function meteoSceneType(code, jour) {
    var nuit = jour === false, c = Number(code);
    if (typeof code === "string" && METEO_SCENE_HA[code]) {
      var k = METEO_SCENE_HA[code];
      if (nuit && k === "soleil") return "nuit";
      if (nuit && k === "peu") return "nuit-nuages";
      return k;
    }
    if (code === null || code === undefined || code === "" || !isFinite(c)) return "nuages";
    if (c === 0) return nuit ? "nuit" : "soleil";
    if (c === 1 || c === 2) return nuit ? "nuit-nuages" : "peu";
    if (c === 3 || c === 45 || c === 48) return "nuages";
    if (c >= 95) return "orage";
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return "neige";
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return "pluie";
    return "nuages";
  }
  var METEO_SCENE_FONDS = { soleil: ["#1d2a36", "#24384a"], peu: ["#1f2a35", "#27384a"], nuages: ["#20262d", "#2c343d"], pluie: ["#1a1f26", "#222a33"],
    orage: ["#14161b", "#20232b"], neige: ["#1e252d", "#2b333c"], nuit: ["#0d1220", "#151d30"], "nuit-nuages": ["#0f1522", "#18202f"] };
  var METEO_SCENE_CSS = [
    ".ms { position: relative; overflow: hidden; border-radius: inherit; } .ms > svg { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; fill: none; }",
    ".ms .ms-nuage { animation: ms-glisse 18s ease-in-out infinite alternate; } .ms .ms-nuage.l { animation-duration: 26s; }",
    "@keyframes ms-glisse { from { transform: translateX(-30px); } to { transform: translateX(40px); } }",
    ".ms .ms-goutte { animation: ms-tombe 0.9s linear infinite; }",
    "@keyframes ms-tombe { from { transform: translate(0, -40px); opacity: 0; } 15% { opacity: 0.9; } to { transform: translate(-14px, 120px); opacity: 0; } }",
    ".ms .ms-flocon { animation: ms-neige 5s linear infinite; }",
    "@keyframes ms-neige { 0% { transform: translate(0, -40px); } 25% { transform: translate(12px, 10px); } 50% { transform: translate(-8px, 60px); } 75% { transform: translate(10px, 110px); } 100% { transform: translate(0, 170px); opacity: 0; } }",
    ".ms .ms-rayons { transform-origin: 600px 140px; animation: ms-tourne 40s linear infinite; }",
    "@keyframes ms-tourne { to { transform: rotate(360deg); } }",
    ".ms .ms-soleil { animation: ms-pulse 5s ease-in-out infinite; } @keyframes ms-pulse { 50% { opacity: 0.85; } }",
    // L'éclair est rare : un double éclat toutes les 11 s.
    ".ms .ms-eclair { opacity: 0; animation: ms-flash 11s infinite; }",
    "@keyframes ms-flash { 0%, 62%, 66%, 70%, 100% { opacity: 0; } 63%, 68% { opacity: 1; } }",
    ".ms .ms-etoile { animation: ms-scint 3s ease-in-out infinite; } @keyframes ms-scint { 50% { opacity: 0.15; } }",
    // Arrêtées : page cachée, mur en veille.
    ".ms.ms-fige *, .ms.ms-fige { animation-play-state: paused !important; }",
    "@media (prefers-reduced-motion: reduce) { .ms *, .ms { animation: none !important; } .ms .ms-goutte, .ms .ms-flocon { opacity: 0.7; } .ms .ms-eclair { opacity: 0; } }"
  ].join("\n");
  var METEO_SCENES = [], METEO_SCENE_RAISONS = { cachee: !!(typeof document !== "undefined" && document.hidden) };
  function meteoSceneFiger(racine) {
    racine.classList.toggle("ms-fige", !!(METEO_SCENE_RAISONS.cachee || METEO_SCENE_RAISONS.veille));
  }
  // `nom` : "cachee" (page cachée) ou "veille" (le noir du mur) ; `oui` : faux, les animations repartent.
  function meteoSceneRaison(nom, oui) {
    METEO_SCENE_RAISONS[nom] = !!oui;
    METEO_SCENES = METEO_SCENES.filter(function (r) { return r.isConnected; });
    METEO_SCENES.forEach(meteoSceneFiger);
  }
  // Pour les essais : les scènes à l'écran et si elles sont arrêtées.
  function meteoSceneEtat() {
    METEO_SCENES = METEO_SCENES.filter(function (r) { return r.isConnected; });
    return { scenes: METEO_SCENES.length, figees: METEO_SCENES.filter(function (r) { return r.classList.contains("ms-fige"); }).length, raisons: Object.assign({}, METEO_SCENE_RAISONS) };
  }
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", function () { meteoSceneRaison("cachee", document.hidden); });
  function meteoSceneSvg(tag, attrs, parent) {
    var n = document.createElementNS(METEO_SCENE_NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  // Un nuage : trois ronds et une base, à partir de (x, y) ; `e` : l'échelle.
  function meteoSceneNuage(parent, x, y, e, couleur, lent) {
    var g = meteoSceneSvg("g", { "class": "ms-nuage" + (lent ? " l" : ""), fill: couleur }, parent);
    meteoSceneSvg("circle", { cx: x, cy: y, r: 50 * e }, g);
    meteoSceneSvg("circle", { cx: x + 60 * e, cy: y - 24 * e, r: 64 * e }, g);
    meteoSceneSvg("circle", { cx: x + 130 * e, cy: y, r: 48 * e }, g);
    meteoSceneSvg("rect", { x: x, y: y - 2 * e, width: 130 * e, height: 50 * e }, g);
    return g;
  }
  function meteoSceneGouttes(parent, n) {
    var g = meteoSceneSvg("g", {}, parent);
    for (var i = 0; i < n; i++) {
      var l = meteoSceneSvg("line", { x1: 260 + i * 16, y1: 170, x2: 250 + i * 16, y2: 196, stroke: "#62b6ea", "stroke-width": 4, "stroke-linecap": "round", "class": "ms-goutte" }, g);
      l.style.animationDelay = ((i * 0.37) % 0.9) + "s";
    }
  }
  function meteoSceneSoleil(parent) {
    var g = meteoSceneSvg("g", { "class": "ms-rayons" }, parent);
    meteoSceneSvg("circle", { cx: 600, cy: 140, r: 96, fill: "none", stroke: "#e2a94a", "stroke-opacity": 0.35, "stroke-width": 4, "stroke-dasharray": "6 18" }, g);
    meteoSceneSvg("circle", { "class": "ms-soleil", cx: 600, cy: 140, r: 62, fill: "#e2a94a" }, parent);
  }
  function meteoSceneLune(parent) {
    var g = meteoSceneSvg("g", {}, parent);
    for (var i = 0; i < 30; i++) {
      var c = meteoSceneSvg("circle", { cx: (i * 137) % 900, cy: ((i * 71) % 240) + 14, r: i % 3 ? 1.6 : 2.6, fill: "#ece7de", "class": "ms-etoile" }, g);
      c.style.animationDelay = ((i * 0.29) % 3) + "s";
    }
    meteoSceneSvg("circle", { cx: 640, cy: 120, r: 52, fill: "#d9d2c4" }, parent);
    meteoSceneSvg("circle", { cx: 666, cy: 104, r: 48, fill: "#141a26" }, parent);
  }
  // Monte la scène dans `parent` (une boîte qui lui donne sa taille et ses coins : la scène la remplit, derrière le contenu).
  // `petit` : cadrée de plus près, pour la carte de l'accueil. Rend la racine.
  function meteoSceneMonter(parent, type, petit) {
    var t = METEO_SCENE_FONDS[type] ? type : "nuages", f = METEO_SCENE_FONDS[t];
    var racine = document.createElement("div");
    racine.className = "ms ms-" + t + (petit ? " ms-petit" : "");
    racine.setAttribute("aria-hidden", "true");
    racine.dataset.scene = t;
    racine.style.background = "linear-gradient(" + f[0] + "," + f[1] + ")";
    var s = meteoSceneSvg("svg", { viewBox: petit ? "300 40 560 230" : "0 0 900 380", preserveAspectRatio: "xMidYMid slice" }, racine);
    var gris = "#3c4450", sombre = "#2c313a";
    if (t === "soleil") { meteoSceneSoleil(s); meteoSceneNuage(s, 660, 270, 0.72, "#4a5260", true); }
    else if (t === "peu") { meteoSceneSoleil(s); meteoSceneNuage(s, 470, 230, 0.9, "#4a5260", false); meteoSceneNuage(s, 640, 280, 0.7, "#3f4754", true); }
    else if (t === "nuages") { meteoSceneNuage(s, 300, 120, 1, "#46505c", false); meteoSceneNuage(s, 520, 160, 0.8, "#3c4450", true); meteoSceneNuage(s, 70, 230, 0.6, "#363d48", true); }
    else if (t === "pluie") { meteoSceneNuage(s, 300, 120, 1, gris, false); meteoSceneNuage(s, 520, 150, 0.8, "#343b46", true); meteoSceneGouttes(s, 26); }
    else if (t === "orage") {
      meteoSceneNuage(s, 330, 110, 1.1, sombre, false);
      meteoSceneSvg("path", { "class": "ms-eclair", d: "M420 170 l-34 80 h30 l-20 72 l66 -98 h-32 l26 -54z", fill: "#e2a94a" }, s);
      meteoSceneGouttes(s, 22);
    } else if (t === "neige") {
      meteoSceneNuage(s, 330, 110, 1, "#59626e", false);
      var g = meteoSceneSvg("g", {}, s);
      for (var i = 0; i < 22; i++) { var c = meteoSceneSvg("circle", { cx: 280 + i * 11, cy: 170, r: 5 + (i % 2) * 2, fill: "#ece7de", "class": "ms-flocon" }, g); c.style.animationDelay = ((i * 0.61) % 5) + "s"; }
    } else { meteoSceneLune(s); if (t === "nuit-nuages") meteoSceneNuage(s, 520, 170, 0.9, "#232b3a", true); }
    if (parent) parent.insertBefore(racine, parent.firstChild);
    METEO_SCENES.push(racine);
    meteoSceneFiger(racine);
    return racine;
  }
  function meteoSceneReduit() {
    try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }
  // La température qui monte jusqu'à sa valeur (huit degrés en dessous, comme le croquis) ; `texte(v)` la met en forme.
  // Immédiat avec « réduire les animations » ou quand la page est cachée.
  function meteoSceneCompter(noeud, valeur, texte) {
    var fin = typeof valeur === "number" && isFinite(valeur) ? Math.round(valeur) : null;
    if (fin === null) return;
    var dit = typeof texte === "function" ? texte : function (v) { return v + "°"; };
    noeud.textContent = dit(fin);
    if (meteoSceneReduit() || (typeof document !== "undefined" && document.hidden)) return;
    var v = fin - 8;
    noeud.textContent = dit(v);
    var pas = setInterval(function () {
      v++;
      if (!noeud.isConnected || v >= fin) { clearInterval(pas); noeud.textContent = dit(fin); return; }
      noeud.textContent = dit(v);
    }, 60);
  }
  // La barre qui se remplit de gauche à droite : chaque enfant porte sa hauteur finale (data-h, en %) ; une transition
  // CSS (`height`) fait le reste. Immédiat avec « réduire les animations ».
  function meteoSceneRemplir(barres) {
    var cases = Array.prototype.slice.call(barres.children);
    if (meteoSceneReduit()) { cases.forEach(function (b) { b.style.height = b.dataset.h + "%"; }); return; }
    cases.forEach(function (b) { b.style.height = "4%"; });
    cases.forEach(function (b, i) { setTimeout(function () { if (b.isConnected) b.style.height = b.dataset.h + "%"; }, 120 + i * 70); });
  }
