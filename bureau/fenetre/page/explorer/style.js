// L'habillage de la carte d'« Explorer » : le style Standard de Mapbox, avec les réglages du téléphone (Palette.kt,
// `configStandard`) et la lumière de l'heure qu'il est là où l'on regarde. Fonctions pures, essayées avec node.
(function () {
  "use strict";
  var RAD = Math.PI / 180;
  var SATELLITE = "mapbox://styles/mapbox/standard-satellite";

  // La hauteur du soleil, en degrés, à un ou deux degrés près : assez pour choisir une lumière.
  function soleil(ms, lat, lon) {
    var j = ms / 86400000 + 2440587.5 - 2451545, m = (357.529 + 0.98560028 * j) * RAD;
    var l = (280.459 + 0.98564736 * j + 1.915 * Math.sin(m) + 0.02 * Math.sin(2 * m)) * RAD, e = 23.439 * RAD;
    var decl = Math.asin(Math.sin(e) * Math.sin(l)), ad = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
    var h = ((18.697374558 + 24.06570982441908 * j) * 15 + lon) * RAD - ad;
    return Math.asin(Math.sin(lat * RAD) * Math.sin(decl) + Math.cos(lat * RAD) * Math.cos(decl) * Math.cos(h)) / RAD;
  }
  function lumiere(ms, lat, lon) {
    var h = soleil(ms, lat, lon);
    if (h > 6) return "day";
    if (h < -6) return "night";
    return soleil(ms + 600000, lat, lon) > h ? "dawn" : "dusk";
  }
  function reglages(ms, lat, lon) {
    var l = lumiere(ms, lat, lon);
    return { lightPreset: l, theme: l === "day" || l === "dawn" ? "faded" : "default", showPointOfInterestLabels: false, showTransitLabels: false, show3dObjects: true };
  }
  window.IgorStyle = { soleil: soleil, lumiere: lumiere, reglages: reglages, SATELLITE: SATELLITE };
})();
