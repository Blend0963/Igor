  // ----- The marked trails: Waymarked Trails' layer, and the waymark's colour -----
  // Waymarked Trails (OpenStreetMap, the whole world, updated each day, no key):
  // its hiking layer as raster tiles, 256 px, zoom 8 to 17 (beyond, Mapbox
  // stretches the 17). The same source as the application (SentiersWaymarked).
  var GPS_WMT = {
    source: "igor-wmt",
    url: "https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png",
    min: 8,
    max: 17,
    attribution: "Sentiers : © Waymarked Trails, données © OpenStreetMap",
  };
  // The waymark's colour as a map expression: the first field of
  // osmc:symbol (« red:white:red_bar » → "red"), or "" when there is none
  // (to-color then tries the next value: the network's colour).
  function gpsOsmcColour() {
    var o = ["coalesce", ["get", "osmc"], ""];
    return ["case", [">", ["index-of", ":", o], 0], ["slice", o, 0, ["index-of", ":", o]], ""];
  }
