// Le fond de carte d'Igor sur le PC : LE MÊME que celui du téléphone (igor-android, `StyleBloc.kt`), à la valeur près ;
// un essai compare. Mapbox Standard en entier, dans les gris d'Igor : ses couleurs une à une, une table de teintes pour ce
// qui n'a pas de couleur réglable, une lumière blanche fixe, le ciel de la couleur du fond. Fonctions pures.
(function () {
  "use strict";
  var FOND = "#202020", EAU = "#151b21", PARC = "#363c35", RUE = "#474541", AUTOROUTE = "#76736c", BATIMENT = "#726f69", FRONTIERE = "#1f1e1c", GRIS = "#2f2d2b";
  var STANDARD = "mapbox://styles/mapbox/standard", SATELLITE = "mapbox://styles/mapbox/standard-satellite", TUILES = "mapbox://mapbox.mapbox-streets-v8", SOURCE = "igor-mbx";
  var PALIERS = [[3, 0x4b4843], [8, 0x34322f], [12.5, 0x3a3835], [14.5, 0x2c2b2a]];

  // La terre s'éclaircit en reculant, par paliers d'un demi-niveau de zoom.
  function sol(zoom) {
    var z = Math.round(Math.max(0, Math.min(22, zoom)) * 2) / 2, i = PALIERS.length - 1;
    while (i > 0 && PALIERS[i][0] > z) i--;
    var a = PALIERS[i], b = z < a[0] || i === PALIERS.length - 1 ? a : PALIERS[i + 1], t = a === b ? 0 : (z - a[0]) / (b[0] - a[0]);
    return "#" + [16, 8, 0].map(function (d) { var x = a[1] >> d & 255, y = b[1] >> d & 255; return ("0" + Math.round(x + (y - x) * t).toString(16)).slice(-2); }).join("");
  }
  function reglages(zoom) {
    return {
      lightPreset: "day", theme: "custom", "theme-data": TEINTES,
      show3dObjects: true, show3dBuildings: true, show3dLandmarks: true, show3dFacades: true, show3dTrees: true,
      showPlaceLabels: false, showRoadLabels: false, showPointOfInterestLabels: false, showTransitLabels: false,
      showLandmarkIcons: false, showLandmarkIconLabels: false, showIndoorLabels: false,
      colorLand: sol(zoom), colorCommercial: GRIS, colorEducation: GRIS, colorMedical: GRIS, colorIndustrial: GRIS,
      colorWater: EAU, colorGreenspace: PARC, colorRoads: RUE, colorTrunks: AUTOROUTE, colorMotorways: AUTOROUTE,
      colorBuildings: BATIMENT, colorAdminBoundaries: FRONTIERE
    };
  }
  // Le satellite garde ses rues ; ses lieux et ses villes sont ceux d'Igor.
  var REGLAGES_SATELLITE = { lightPreset: "day", showPlaceLabels: false, showPointOfInterestLabels: false, showTransitLabels: false };
  function fond(zoom) {
    return {
      version: 8, name: "Igor, bloc de ville", glyphs: "mapbox://fonts/mapbox/{fontstack}/{range}.pbf", projection: { name: "globe" },
      imports: [{ id: "basemap", url: STANDARD, config: reglages(zoom) }],
      lights: [
        { id: "bloc-ambiance", type: "ambient", properties: { color: "#ffffff", "color-use-theme": "none", intensity: 0.25 } },
        { id: "bloc-soleil", type: "directional", properties: { color: "#ffffff", "color-use-theme": "none", intensity: 0.9375, direction: [232.6, 36.87], "cast-shadows": true, "shadow-intensity": 0.45 } }
      ],
      fog: { range: [18, 20], color: FOND, "high-color": FOND, "space-color": FOND, "horizon-blend": 0, "star-intensity": 0, "color-use-theme": "none", "high-color-use-theme": "none", "space-color-use-theme": "none" },
      terrain: { source: "bloc-sol", exaggeration: 0 },
      sources: { "bloc-sol": { type: "raster-dem", url: "mapbox://mapbox.mapbox-terrain-dem-v1", tileSize: 514, maxzoom: 14 } }, layers: []
    };
  }
  // Les noms des rues : à nous plutôt qu'à Mapbox Standard, dont la table de teintes ferait des gris illisibles.
  var RUES = {
    id: "bloc-rues", type: "symbol", source: SOURCE, "source-layer": "road", minzoom: 12,
    filter: ["all", ["has", "name"], ["any", ["match", ["get", "class"], ["motorway", "trunk", "primary", "secondary"], true, false], ["all", [">=", ["zoom"], 14], ["match", ["get", "class"], ["tertiary", "street", "street_limited", "pedestrian"], true, false]]]],
    layout: { "symbol-placement": "line", "symbol-spacing": 320, "text-field": ["get", "name"], "text-font": ["DIN Pro Medium", "Arial Unicode MS Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 12, 10, 15, 12, 18, 15], "text-max-angle": 30, "text-padding": 6 },
    paint: { "text-color": "#d8d2c6", "text-color-use-theme": "none", "text-halo-color": "#1c1b1a", "text-halo-color-use-theme": "none", "text-halo-width": 1.5, "text-emissive-strength": 1 }
  };
  // Deux calques qui ne se voient pas : ils font charger les lieux et les noms, que la page lit et montre en pastilles.
  function veille(couche, minzoom) { return { id: "igor-veille-" + couche, type: "circle", source: SOURCE, "source-layer": couche, minzoom: minzoom, paint: { "circle-radius": 1, "circle-opacity": 0 } }; }
  // La table de teintes (une image de 256 × 16) : les gris d'Igor y passent sans changer, une couleur vive y prend la teinte de la pierre.
  var TEINTES = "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";

  window.IgorStyle = { sol: sol, reglages: reglages, fond: fond, SATELLITE: SATELLITE, REGLAGES_SATELLITE: REGLAGES_SATELLITE, SOURCE: SOURCE, TUILES: TUILES, RUES: RUES, VEILLES: [veille("place_label", 0), veille("poi_label", 13)] };
})();
