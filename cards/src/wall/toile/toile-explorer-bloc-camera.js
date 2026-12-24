  // ----- l'Explorer du mur : la caméra du bloc (croquis 196) -----
  // Le bloc et la carte à plat sont la même chose : en reculant (ou en 2D), la vue se redresse et le bloc grandit jusqu'à
  // prendre toute la fenêtre ; la Terre s'arrondit ensuite. Mapbox passe au globe entre les zooms 6 et 5 et n'y dessine
  // plus nos couches : la vue est donc TOUJOURS à plat avant de descendre sous 6 (au besoin elle attend à 6,02).
  // Mapbox n'a pas l'équivalent du « transformCameraUpdate » de MapLibre : on corrige `map.transform` pendant « move »,
  // que Mapbox émet avant de dessiner l'image (doigts, molette et vols passent tous par là). L'essai
  // toile-explorer-bloc.mjs le garde : la version de mapbox-gl est fixée (GPS_MAPBOX_VER).
  var EXB_VUES = [[15.35, 52], [12.3, 50], [6.3, 48], [2.05, 0]], EXB_PENTE = 52, EXB_CAP = -32, EXB_OUVRE_MS = 850;
  // De 0 (le bloc) à 1 (à plat) : ce que veut ce zoom. En reculant, le bloc s'ouvre peu à peu entre 10 et 6,3.
  function exbBut(z, recule, deuxD, garde) { return deuxD || z < 6.12 ? 1 : recule && !garde ? Math.max(0, Math.min(1, (10 - z) / 3.7)) : 0; }
  function exbCamera(map) {
    var plat = 0, deuxD = false, garde = false, dz = 0, zAvant = map.getZoom(), quand = 0, vu = 0, pli = 0, cap = EXB_CAP, attend = 0, actif = true;
    var pente = function () { return EXB_PENTE * (1 - plat * plat * (3 - 2 * plat)); };
    var but = function (z) { return exbBut(z, dz < 0, deuxD, garde); };
    function corriger() {
      if (!actif) return;
      var t = map.transform, z = t.zoom, a = performance.now(), dt = Math.min(50, a - quand);
      quand = a;
      if (Math.abs(z - zAvant) > 1e-4) { dz = z - zAvant; zAvant = z; vu = a; } else if (a - vu > 260) dz = 0;
      var v = but(z), pas = mouvementReduit() ? 1 : dt / EXB_OUVRE_MS;
      plat += Math.max(-pas, Math.min(pas, v - plat));
      if (z >= 6.12) cap = t.bearing;
      if (Math.abs(but(z) - plat) > 0.002 || dz) suivre();
      t.pitch = pente();
      if (plat < 0.999 && z < 6.02) t.zoom = 6.02;
      // La Terre se regarde nord en haut : le cap revient à zéro en s'éloignant.
      if (z < 6.12) t.bearing = cap * Math.max(0, (z - 4) / 2.12);
    }
    // La caméra est arrêtée mais le bloc n'a pas fini de s'ouvrir ou de se refermer : on finit seul, puis plus rien ne se dessine.
    function suivre() {
      if (pli || !actif) return;
      pli = requestAnimationFrame(function image() {
        pli = 0;
        if (!actif) return;
        if (!map.isMoving()) map.jumpTo({ pitch: pente() });
        if (!pli && (map.isMoving() || dz || Math.abs(but(map.getZoom()) - plat) > 0.002)) pli = requestAnimationFrame(image);
      });
    }
    map.on("move", corriger);
    var api = {
      plat: function () { return plat; },
      deuxD: function () { return deuxD; },
      mode: function (d) { deuxD = !!d; dz = 0; suivre(); },
      // Le geste de l'utilisateur sur 2D ou 3D : la carte se redresse au nord, le bloc reprend son angle.
      tourner: function (d) { garde = true; api.mode(d); if (map.getZoom() > 6.12) map.easeTo({ bearing: d ? 0 : EXB_CAP, duration: 900 }); },
      // Vers une vue. Depuis un bloc fermé tout près du seuil, il s'ouvre d'abord, puis on s'éloigne.
      voler: function (o) {
        clearTimeout(attend);
        garde = o.zoom > 6.2;
        if (!garde && map.getZoom() < 7 && plat < 0.9 && !mouvementReduit()) { var f = deuxD; api.mode(true); attend = setTimeout(function () { deuxD = f; map.flyTo(o); }, EXB_OUVRE_MS + 30); } else map.flyTo(o);
      },
      libre: function () { garde = false; clearTimeout(attend); },
      suit: function () { return !!pli; },
      arreter: function () { actif = false; clearTimeout(attend); if (pli) cancelAnimationFrame(pli); pli = 0; map.off("move", corriger); }
    };
    return api;
  }
