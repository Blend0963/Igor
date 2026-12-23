  // ----- l'Explorer du mur : la mesure des images et le niveau allégé (croquis 196) -----
  // Pendant un geste ou un vol, le temps entre deux images dessinées. Rien d'autre que cette mesure ne décide du niveau :
  // au-delà de 30 ms sur 30 images (moins de 33 images par seconde), les petits bâtiments ne se dessinent plus et la carte
  // se dessine à 70 % de sa résolution pendant le geste, pleine au repos. Cela commence au geste suivant : rien ne change sous le doigt. Après dix minutes, le détail complet a sa chance de nouveau.
  // Le panneau « Carte » de l'Explorer donne la dernière mesure, pour la lire sur le vrai mur.
  var EXB_ALLEGE_MS = 30, EXB_ALLEGE_N = 30, EXB_ALLEGE_DUREE = 600000, EXB_REDUIT = 0.7;
  function exbImages(map) {
    var l = [], geste = [], derniere = 0, dernier = null, allegeA = 0, veut = 0, reduit = false, attend = 0, fini = false;
    var mediane = function (t) { return t.slice().sort(function (a, b) { return a - b; })[t.length >> 1] || 0; };
    // La densité de l'écran vue par Mapbox, le temps du geste ; tout le reste (projection, pastilles) garde ses pixels.
    function resolution(petite) {
      if (reduit === petite || fini) return;
      var d = Object.getOwnPropertyDescriptor(window, "devicePixelRatio"), v = window.devicePixelRatio, c = map.getContainer();
      reduit = petite;
      if (!d || !d.configurable || typeof map._resizeCanvas !== "function") return;
      try {
        if (petite) { resolution.d = d; Object.defineProperty(window, "devicePixelRatio", { configurable: true, get: function () { return v * EXB_REDUIT; }, set: function () { /* pendant le geste */ } }); } else Object.defineProperty(window, "devicePixelRatio", resolution.d);
        map._resizeCanvas(c.clientWidth, c.clientHeight); map.painter.resize(Math.ceil(c.clientWidth), Math.ceil(c.clientHeight)); map.triggerRepaint();
      } catch (e) { igorFault(null, e); }
    }
    function image() {
      var a = performance.now(), dt = a - derniere;
      derniere = a;
      if (!map.isMoving()) { derniere = 0; return; }
      if (dt > 1000) return;
      geste.push(dt); l.push(dt);
      if (l.length > 60) l.shift();
      if (l.length >= EXB_ALLEGE_N && mediane(l) > EXB_ALLEGE_MS) veut = Date.now();
    }
    function debut() { clearTimeout(attend); if (veut) { allegeA = allegeA || veut; veut = 0; } if (allegeA && Date.now() - allegeA > EXB_ALLEGE_DUREE) { allegeA = 0; l = []; } if (allegeA) resolution(true); }
    function fin() {
      if (geste.length > 8) { var s = geste.reduce(function (a, b) { return a + b; }, 0); dernier = { ips: Math.round(1000 * geste.length / s), longue: Math.round(Math.max.apply(null, geste)), images: geste.length }; }
      geste = [];
      clearTimeout(attend); attend = setTimeout(function () { if (!map.isMoving()) resolution(false); }, 250);
    }
    map.on("render", image); map.on("movestart", debut); map.on("moveend", fin);
    return {
      // Un geste en cours dont les dernières images sont déjà longues : ce n'est pas le moment d'ajouter du travail.
      lent: function () { return map.isMoving() && l.length > 3 && mediane(l.slice(-5)) > EXB_LENT_MS; },
      allege: function () { return !!allegeA; },
      mesure: function () { return dernier; },
      reduit: function () { return reduit; },
      arreter: function () { clearTimeout(attend); resolution(false); fini = true; map.off("render", image); map.off("movestart", debut); map.off("moveend", fin); }
    };
  }
