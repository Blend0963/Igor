  // ----- le ciel d'Igor, famille « Doux » (croquis 166, 21 décembre 2026) -----
  // Les pictogrammes du mur (à la place des Material Design Icons) : volumes en dégradés, halos du soleil et de la lune.
  // Deux variantes choisies par la taille : « mini » sous 32 px (jamais animée, traits plus francs), « riche » au-dessus
  // (animée doucement, boucles de 2 à 6 s, transform et opacity seulement). Et « la baie » (F3) : le paysage plein
  // cadre qui remplace la scène de meteo-scene.js sur l'accueil et l'écran Météo du mur ; le texte est posé par-dessus.
  // Les dessins sont des constantes (meteo-doux-dessins.js) : aucune donnée du serveur ne passe par innerHTML.
  // Les animations s'arrêtent avec la page cachée et le mur en veille (meteoSceneRaison) et avec « réduire les animations ».
  var METEO_DOUX_HA = { "sunny": "soleil", "clear-night": "lune", "partlycloudy": "peu", "cloudy": "nuage", "fog": "brouillard", "rainy": "pluie", "pouring": "forte",
    "lightning": "orage", "lightning-rainy": "orage", "snowy": "neige", "snowy-rainy": "pluie-neige", "hail": "grele", "windy": "vent", "windy-variant": "vent", "exceptional": "alerte" };
  // `code` : un code WMO (contrat météo d'Igor) ou une condition de Home Assistant ; `jour` : faux la nuit.
  // Rend l'un des 14 ciels du croquis, ou « alerte » (phénomène exceptionnel, dessiné à part).
  function meteoDouxCiel(code, jour) {
    var nuit = jour === false;
    if (typeof code === "string" && Object.prototype.hasOwnProperty.call(METEO_DOUX_HA, code)) {
      var k = METEO_DOUX_HA[code];
      if (nuit && k === "soleil") return "lune";
      if (nuit && k === "peu") return "peu-nuit";
      return k;
    }
    var c = Number(code);
    if (code === null || code === undefined || code === "" || typeof code === "boolean" || !isFinite(c)) return "nuage";
    if (c === 0) return nuit ? "lune" : "soleil";
    if (c === 1 || c === 2) return nuit ? "peu-nuit" : "peu";
    if (c === 3) return "nuage";
    if (c === 45 || c === 48) return "brouillard";
    if (c >= 51 && c <= 57) return "bruine";
    if (c === 65 || c === 82) return "forte";
    if ((c >= 61 && c <= 67) || c === 80 || c === 81) return "pluie";
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return "neige";
    if (c === 96 || c === 99) return "grele";
    if (c === 95) return "orage";
    return "nuage";
  }
  // Sous 32 px, le dessin riche se brouille : la variante mini (croquis 166, planche A4).
  function meteoDouxVariante(px) { return typeof px === "number" && px < 32 ? "mini" : "riche"; }
  // Le paysage de la baie pour un ciel.
  function meteoBaieScene(ciel) {
    return { soleil: "soleil", peu: "soleil", lune: "nuit", "peu-nuit": "nuit", bruine: "pluie", pluie: "pluie", forte: "pluie",
      neige: "neige", "pluie-neige": "neige", orage: "orage", grele: "orage" }[ciel] || "brouillard";
  }
  // Les identifiants des dégradés, uniques à chaque dessin (deux dessins dans la même page ne se mélangent pas).
  var METEO_DOUX_N = 0;
  function meteoDouxIds(corps) {
    var p = "cd" + (++METEO_DOUX_N) + "x";
    return String(corps).replace(/@(\d+)_/g, function (m, i) { return p + i + "_"; });
  }
  var METEO_DOUX_ALERTE = "M12 2 1 21h22zm-1 7h2v6h-2zm0 8h2v2h-2z";
  var METEO_DOUX_CSS = [
    "svg.ciel.doux { overflow: visible; }",
    // Le mur en veille ou la page cachée : tout s'arrête (même règle que meteo-scene.js).
    ".ms-fige svg.ciel *, svg.ciel.ms-fige *, .baie.ms-fige * { animation-play-state: paused !important; }",
    ".baie { position: absolute; left: 0; top: 0; right: 0; bottom: 0; overflow: hidden; border-radius: inherit; }",
    ".baie > svg { position: absolute; left: 0; top: 0; width: 100%; height: 100%; display: block; }",
    METEO_DOUX_ANIM_CSS, METEO_BAIE_ANIM_CSS
  ].join("\n");
  // Un pictogramme dans `parent` (s'il est donné), à la taille `px` (sert au choix mini / riche ; la taille affichée
  // reste celle du CSS de l'endroit). Rend le <svg>.
  function meteoDouxSvg(ciel, px, parent) {
    var NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", ciel === "alerte" ? "0 0 24 24" : "0 0 64 64");
    s.setAttribute("aria-hidden", "true");
    if (ciel === "alerte") {
      var p = document.createElementNS(NS, "path"); p.setAttribute("d", METEO_DOUX_ALERTE); p.setAttribute("fill", "#e2a94a"); s.appendChild(p);
    } else {
      var d = METEO_DOUX_PICTOS[ciel] || METEO_DOUX_PICTOS.nuage, mini = meteoDouxVariante(px) === "mini";
      s.setAttribute("class", "ciel doux" + (mini ? " mini" : ""));
      s.dataset.ciel = METEO_DOUX_PICTOS[ciel] ? ciel : "nuage";
      s.innerHTML = meteoDouxIds(mini ? d[2] : d[1]);
      if (!mini && typeof METEO_SCENES !== "undefined") { METEO_SCENES.push(s); meteoSceneFiger(s); }
    }
    if (parent) parent.appendChild(s);
    return s;
  }
  // La baie (F3) dans `parent` (une boîte qui lui donne sa taille et ses coins), derrière le contenu. Rend la racine.
  function meteoBaieMonter(parent, ciel) {
    var scene = meteoBaieScene(ciel);
    var racine = document.createElement("div");
    racine.className = "baie baie-" + scene;
    racine.setAttribute("aria-hidden", "true");
    racine.dataset.scene = scene;
    var NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 480 300"); s.setAttribute("preserveAspectRatio", "xMidYMid slice"); s.setAttribute("class", "scene f3");
    s.innerHTML = meteoDouxIds(METEO_DOUX_BAIES[scene]);
    racine.appendChild(s);
    if (parent) parent.insertBefore(racine, parent.firstChild);
    if (typeof METEO_SCENES !== "undefined") { METEO_SCENES.push(racine); meteoSceneFiger(racine); }
    return racine;
  }
