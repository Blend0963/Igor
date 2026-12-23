  // ----- l'Explorer du mur : quelques lieux et quelques noms, lus dans les tuiles de la carte (croquis 196) -----
  // Rien n'est demandé de plus : les tuiles de Mapbox déjà chargées portent les lieux (« poi_label »), les arrêts
  // (« transit_stop_label ») et les noms des quartiers, des villes et des pays (« place_label »). Cinq lieux au plus par
  // vue, jamais deux au même endroit. Les listes complètes et les fiches viennent toujours d'igor-geo (explorer-geo.js).
  // Une catégorie : sa clé, son nom, son pictogramme au trait (« P » : la lettre), sa couleur, les sortes qu'elle allume
  // et celles que demande sa liste (places/near, places/box).
  var EXB_CATEGORIES = [
    ["transports", "Transports", "bus", "226,169,74", ARRETS_MUR.concat(["subway", "bus_station"]), ARRETS_MUR],
    ["parkings", "Parkings", "P", "98,182,234", ["parking"], ["parking"]],
    ["sorties", "Sorties", "etincelle", "183,156,240", ["museum", "attraction", "theatre", "cinema", "art_gallery", "castle", "zoo", "aquarium", "theme_park", "monument", "viewpoint", "stadium"], ["museum", "attraction", "theatre", "cinema", "gallery", "viewpoint", "zoo", "castle"]],
    ["parcs", "Parcs", "soleil", "127,199,154", ["park", "garden", "playground"], ["park", "playground"]],
    ["boulangeries", "Boulangeries", "", "226,169,74", ["bakery"], ["bakery"]],
    ["pharmacies", "Pharmacies", "", "127,199,154", ["pharmacy"], ["pharmacy"]],
    ["cafes", "Cafés", "", "226,169,74", ["cafe", "bar", "pub"], ["cafe", "bar"]],
    ["courses", "Courses", "", "98,182,234", ["supermarket"], ["supermarket", "convenience", "greengrocer"]],
    ["carburants", "Carburants", "", "98,182,234", ["fuel", "charging_station"], ["fuel"]],
    ["restaurants", "Restaurants", "", "226,169,74", ["restaurant", "fast_food"], ["restaurant", "fast_food"]],
    ["hotels", "Hôtels", "", "183,156,240", ["hotel"], ["hotel", "guest_house", "hostel"]],
    ["commerces", "Commerces", "", "98,182,234", ["shop", "clothes", "shoes", "florist", "hairdresser", "bank", "post"], ["clothes", "florist", "hairdresser", "bank", "post_office"]],
    ["services", "Services", "", "98,182,234", ["town_hall", "library", "hospital", "police", "school", "college", "fire_station"], ["townhall", "library", "hospital", "police", "school"]]
  ];
  var EXB_MODES = { rail: "station", metro_rail: "subway", light_rail: "tram_stop", tram: "tram_stop", monorail: "station", funicular: "station", bus: "bus_stop", ferry: "ferry_terminal" };
  function exbNomDe(p) { var n = p.name_fr || p.name; return typeof n === "string" && n.trim() && n !== "null" ? exTexte(n, 60) : ""; }
  // Un point d'intérêt ou un arrêt de Mapbox → un lieu du mur (les mots des lieux d'Igor : MBX_MAKI, gps-places.js).
  function exbLieu(p, ll, arret) {
    var nom = exbNomDe(p);
    if (!nom || !ll || !isFinite(ll[0]) || !isFinite(ll[1])) return null;
    var sub = "", rang = Number(p.filterrank) || 0;
    if (arret) {
      sub = EXB_MODES[p.mode] || "";
      if (!sub || p.stop_type === "entrance") return null;
      if (sub === "bus_stop") rang += p.stop_type === "station" ? 1 : 3; else if (sub === "tram_stop") rang += 1;
    } else sub = p.maki === "fuel" ? "fuel" : MBX_MAKI[p.maki] || MBX_CLASS[p.class] || "";
    if (!sub) return null;
    return { name: nom, lat: ll[1], lon: ll[0], sub: sub, cls: exTexte(String(p.class || ""), 30), id: "", libelle: exTexte(String(GPS_PLACE_FR[sub] || ""), 30), rang: rang };
  }
  // Les plus connus d'abord, puis les plus proches du centre ; `loin(a, b)` : assez écartés à l'écran.
  function exbChoisir(l, o, max, loin) {
    var g = [];
    l.map(function (p) { return [p, (p.rang || 0) * 400 + exDistance(o, p)]; }).sort(function (a, b) { return a[1] - b[1]; }).forEach(function (x) {
      if (g.length < max && g.every(function (q) { return q.name !== x[0].name && loin(q, x[0]); })) g.push(x[0]);
    });
    return g;
  }
  function exbPays(code) {
    if (!/^[A-Z]{2}$/.test(code || "")) return "";
    try { var n = new Intl.DisplayNames(["fr"], { type: "region" }).of(code); return n && n !== code ? n : ""; } catch (e) { return ""; }
  }
  // La mémoire des noms vus : une tuile de près ne porte pas toujours le nom de son quartier, une tuile vue plus tôt, si.
  function exbNoms() {
    var vus = new Map();
    function pres(o, garde, max) {
      var m = null, d = max;
      vus.forEach(function (p) { if (!garde(p)) return; var x = exDistance(o, p); if (x < d) { d = x; m = p; } });
      return m;
    }
    var quartier = function (p) { return p.cls === "settlement_subdivision"; }, ville = function (p) { return p.cls === "settlement"; };
    return {
      lire: function (map) {
        var l = [];
        try { l = map.querySourceFeatures(EXB_SOURCE, { sourceLayer: "place_label" }); } catch (e) { return; }
        l.forEach(function (f) {
          var p = f.properties || {}, c = f.geometry && f.geometry.type === "Point" && f.geometry.coordinates, nom = exbNomDe(p);
          if (!nom || !c || !/^(settlement|settlement_subdivision|country)$/.test(p.class)) return;
          vus.set(p.class + "|" + nom + "|" + Math.round(c[0] * 20) + "|" + Math.round(c[1] * 20), { name: nom, lat: c[1], lon: c[0], cls: p.class, type: String(p.type || ""), rang: Number(p.symbolrank) || 19, pays: String(p.iso_3166_1 || "").split("-")[0] });
        });
        while (vus.size > 3000) vus.delete(vus.keys().next().value);
      },
      // Vu de haut : les quartiers et les communes d'une ville, puis les villes d'un pays.
      deLoin: function (z) {
        var l = [];
        if (z < 6 || (z >= 7.6 && z <= 11)) return l;
        vus.forEach(function (p) { if (z > 11 ? quartier(p) || (ville(p) && p.type !== "hamlet") : ville(p) && p.type === "city") l.push(p); });
        return l;
      },
      // Où l'on regarde : [l'échelle, le nom]. Un nom inconnu reste vide, jamais inventé.
      ou: function (z, o) {
        var n = z < 2.7 ? 3 : z < 7 ? 2 : z < 13.7 ? 1 : 0, p = null, nom = "";
        if (n === 3) nom = "La Terre";
        else if (n === 2) { p = pres(o, function (q) { return ville(q) && !!q.pays; }, 400000); nom = p ? exbPays(p.pays) : ""; if (!nom) { p = pres(o, function (q) { return q.cls === "country"; }, 900000); nom = p ? p.name : ""; } }
        else if (n === 1) { p = pres(o, function (q) { return ville(q) && (q.type === "city" || (q.type === "town" && z > 9.5)); }, 60000) || pres(o, ville, 20000); nom = p ? p.name : ""; }
        else { p = pres(o, quartier, 1500) || pres(o, ville, 6000); nom = p ? p.name : ""; }
        return [n, nom];
      }
    };
  }
