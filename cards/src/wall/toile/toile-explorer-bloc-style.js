  // ----- l'Explorer du mur : le sol du bloc de ville (croquis 196) -----
  // Les gris de la maquette, dessinés sur les données de Mapbox (mapbox-streets-v8 : https://docs.mapbox.com/data/tilesets/reference/mapbox-streets-v8/).
  // Mapbox ne donne pas de polygone de terre : le fond EST la terre, l'eau se pose dessus. Aucun nom écrit par la carte :
  // les quelques noms du mur sont des pastilles (toile-explorer-bloc-carte.js). Sans ciel ni brume : hors de la Terre, le mur.
  var EXB_SOURCE = "exb", EXB_TUILES = "mapbox://mapbox.mapbox-streets-v8";
  function exbStyle() {
    var zi = function () { return ["interpolate", ["exponential", 1.6], ["zoom"]].concat([].slice.call(arguments)); };
    var lin = function () { return ["interpolate", ["linear"], ["zoom"]].concat([].slice.call(arguments)); };
    var rond = { "line-cap": "round", "line-join": "round" };
    var classe = function (l) { return ["match", ["get", "class"], l, true, false]; };
    // Les vraies lignes, hors des tunnels (la couche « road » porte aussi des ronds-points en points et des places).
    var route = function (l) { return ["all", classe(l), ["==", ["geometry-type"], "LineString"], ["!=", ["get", "structure"], "tunnel"]]; };
    function couche(id, sl, type, paint, plus) { return Object.assign({ id: "exb-" + id, type: type, source: EXB_SOURCE, "source-layer": sl, paint: paint }, plus || {}); }
    return {
      version: 8, name: "Igor, bloc de ville", projection: { name: "globe" }, glyphs: "mapbox://fonts/mapbox/{fontstack}/{range}.pbf",
      sources: { exb: { type: "vector", url: EXB_TUILES } },
      layers: [
        { id: "exb-terre", type: "background", paint: { "background-color": lin(3, "#4b4843", 8, "#34322f", 12.5, "#3a3835", 14.5, "#2c2b2a") } },
        couche("parc", "landuse", "fill", { "fill-color": "#30362f", "fill-opacity": lin(9, 0, 11, 1) }, { filter: classe(["park", "grass", "wood", "cemetery", "scrub", "pitch"]) }),
        couche("eau", "water", "fill", { "fill-color": lin(3, "#14181d", 11, "#151b21") }),
        couche("frontiere", "admin", "line", { "line-color": "#1f1e1c", "line-width": 1.6, "line-opacity": lin(1.6, 0.35, 3, 0.9) }, { maxzoom: 8, filter: ["all", ["==", ["get", "admin_level"], 0], ["==", ["get", "maritime"], "false"]] }),
        couche("rue", "road", "line", { "line-color": "#454340", "line-width": zi(12, 0.4, 15, 5, 17, 18) }, { minzoom: 12, layout: rond, filter: route(["street", "street_limited", "pedestrian"]) }),
        couche("avenue", "road", "line", { "line-color": lin(11, "#66625a", 14, "#6a655c", 15.5, "#454239"), "line-width": zi(8, 0.5, 13, 2.6, 15, 9, 17, 30) }, { layout: rond, filter: route(["primary", "secondary", "tertiary", "primary_link", "secondary_link", "tertiary_link"]) }),
        couche("autoroute", "road", "line", { "line-color": "#7a6f58", "line-width": zi(6, 0.6, 13, 3.4, 15, 9, 17, 26) }, { layout: rond, filter: route(["motorway", "motorway_link", "trunk", "trunk_link"]) }),
        couche("rail", "road", "line", { "line-color": "#4c4c50", "line-width": zi(11, 0.5, 16, 3), "line-dasharray": [3, 2] }, { minzoom: 11, filter: route(["major_rail", "minor_rail"]) }),
        couche("ombre", "building", "line", { "line-color": "#0e0e0e", "line-width": zi(14, 2, 17, 22), "line-blur": zi(14, 2, 17, 20), "line-opacity": 0.5 }, { minzoom: 14, filter: ["!=", ["get", "underground"], "true"] })
      ]
    };
  }
