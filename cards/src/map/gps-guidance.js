  // ----- guidance: OSRM's route, its steps in French -----
  var GPS_SIDE = { left: "à gauche", right: "à droite", "slight left": "légèrement à gauche", "slight right": "légèrement à droite",
    "sharp left": "franchement à gauche", "sharp right": "franchement à droite", straight: "tout droit", uturn: "demi-tour" };
  var GPS_ICON = { left: "mdi:arrow-left-top", right: "mdi:arrow-right-top", "slight left": "mdi:arrow-top-left", "slight right": "mdi:arrow-top-right",
    "sharp left": "mdi:arrow-left-bottom", "sharp right": "mdi:arrow-right-bottom", straight: "mdi:arrow-up", uturn: "mdi:arrow-u-left-top" };
  // Croquis 78 : la flèche d'Igor de chaque manœuvre (`picto` d'une étape, cards/src/shared/fleches.js), la même que
  // celle de l'application (commun/explorer/guidage/Manoeuvres.kt) ; `icon` reste pour ce qui la reconnaît encore.
  var GPS_PICTO = { left: "tourner-gauche", right: "tourner-droite", "slight left": "leger-gauche", "slight right": "leger-droite",
    "sharp left": "fort-gauche", "sharp right": "fort-droite", straight: "tout-droit", uturn: "demi-tour" };
  var GPS_CAP = { left: -90, right: 90, "slight left": -45, "slight right": 45, "sharp left": -135, "sharp right": 135, straight: 0, uturn: 180 };
  // The instruction, with the road's name and the sign's places (`names`),
  // or short: what to do only, the names shown just before the turn.
  function gpsStep(st) {
    var full = gpsStepText(st, true), short = gpsStepText(st, false);
    full.short = short.text;
    return full;
  }
  function gpsStepText(st, names) {
    var m = st.maneuver || {}, type = m.type || "", mod = m.modifier || "straight", side = GPS_SIDE[mod] || "";
    var road = names ? st.name || st.ref || "" : "";
    var on = road ? " sur " + road : "";
    var text, ic = GPS_ICON[mod] || "mdi:arrow-up", pic = GPS_PICTO[mod] || "tout-droit", rang = null, cap = null;
    if (type === "depart") { text = "Partez" + (road ? " par " + road : ""); ic = "mdi:navigation-variant"; pic = "depart"; }
    else if (type === "arrive") { text = "Arrivée à destination" + (mod === "left" ? ", sur la gauche" : mod === "right" ? ", sur la droite" : ""); ic = "mdi:flag-checkered"; pic = mod === "left" ? "arrivee-gauche" : mod === "right" ? "arrivee-droite" : "arrivee"; }
    else if (type === "roundabout" || type === "rotary" || type === "roundabout turn") {
      var n = m.exit || 1;
      text = "Au rond-point, prenez la " + (n === 1 ? "1re" : n + "e") + " sortie" + on; ic = "mdi:rotate-left"; pic = "rond-point"; rang = n; cap = GPS_CAP[mod];
    } else if (type === "exit roundabout" || type === "exit rotary") { text = "Sortez du rond-point" + on; ic = "mdi:rotate-left"; pic = "rond-point"; cap = GPS_CAP[mod]; }
    else if (mod === "uturn") { text = "Faites demi-tour" + on; }
    else if (type === "merge") { text = "Insérez-vous" + (side && mod !== "straight" ? " " + side : "") + on; ic = "mdi:call-merge"; pic = /right/.test(mod) ? "insertion-gauche" : "insertion-droite"; }
    else if (type === "on ramp") { text = "Prenez la bretelle" + (mod !== "straight" ? " " + side : "") + on; }
    else if (type === "off ramp") {
      // As the sign says: « Sortie 12 », or « Sortie Porte Dauphine » when it has no number.
      var dx = gpsDirections(st), first = names ? dx.to.split(", ")[0] : "";
      text = "Prenez la sortie" + (st.exits ? " " + String(st.exits).split(";")[0] : first ? " " + first : mod !== "straight" ? " " + side : "") + (st.exits || !first ? on : "");
      ic = /left/.test(mod) ? "mdi:arrow-top-left" : "mdi:arrow-top-right"; pic = /left/.test(mod) ? "sortie-gauche" : "sortie-droite";
    }
    else if (type === "fork") { text = "Restez " + (/left/.test(mod) ? "à gauche" : /right/.test(mod) ? "à droite" : "tout droit") + on; ic = "mdi:call-split"; pic = /left/.test(mod) ? "fourche-gauche" : "fourche-droite"; }
    else if (type === "continue" || type === "new name" || mod === "straight") { text = "Continuez" + (mod === "straight" ? " tout droit" : " " + side) + on; }
    else { text = "Tournez " + side + on; }
    // The signs over the road: its numbers and « direction … ».
    var x = gpsDirections(st);
    if (type === "arrive" || type === "depart") x = { refs: [], to: "" };
    return { text: text, icon: ic, picto: flecheCode(pic, rang, cap), road: road, loc: m.location, refs: x.refs, to: x.to, exit: st.exits ? String(st.exits).split(";")[0] : "" };
  }
  // A TomTom instruction (nives.route) → the card's step: its own French
  // sentence, an icon from its manoeuvre.
  var GPS_TT_ICON = { TURN_LEFT: "mdi:arrow-left-top", TURN_RIGHT: "mdi:arrow-right-top", KEEP_LEFT: "mdi:arrow-top-left", KEEP_RIGHT: "mdi:arrow-top-right",
    BEAR_LEFT: "mdi:arrow-top-left", BEAR_RIGHT: "mdi:arrow-top-right", SHARP_LEFT: "mdi:arrow-left-bottom", SHARP_RIGHT: "mdi:arrow-right-bottom",
    MAKE_UTURN: "mdi:arrow-u-left-top", TRY_MAKE_UTURN: "mdi:arrow-u-left-top", STRAIGHT: "mdi:arrow-up", DEPART: "mdi:navigation-variant", TRANSIT: "mdi:bus-clock",
    ARRIVE: "mdi:flag-checkered", ARRIVE_LEFT: "mdi:flag-checkered", ARRIVE_RIGHT: "mdi:flag-checkered", WAYPOINT_REACHED: "mdi:flag-checkered",
    MOTORWAY_EXIT_LEFT: "mdi:arrow-top-left", MOTORWAY_EXIT_RIGHT: "mdi:arrow-top-right", TAKE_EXIT: "mdi:arrow-top-right",
    SWITCH_PARALLEL_ROAD: "mdi:call-split", SWITCH_MAIN_ROAD: "mdi:call-split", ENTRANCE_RAMP: "mdi:call-merge", ENTER_MOTORWAY: "mdi:call-merge",
    ENTER_FREEWAY: "mdi:call-merge", ENTER_HIGHWAY: "mdi:call-merge", TAKE_FERRY: "mdi:ferry" };
  var GPS_TT_PICTO = { TURN_LEFT: "tourner-gauche", TURN_RIGHT: "tourner-droite", KEEP_LEFT: "fourche-gauche", KEEP_RIGHT: "fourche-droite",
    BEAR_LEFT: "leger-gauche", BEAR_RIGHT: "leger-droite", SHARP_LEFT: "fort-gauche", SHARP_RIGHT: "fort-droite",
    MAKE_UTURN: "demi-tour", TRY_MAKE_UTURN: "demi-tour", STRAIGHT: "tout-droit", FOLLOW: "tout-droit", DEPART: "depart", TRANSIT: "tout-droit",
    ARRIVE: "arrivee", ARRIVE_LEFT: "arrivee-gauche", ARRIVE_RIGHT: "arrivee-droite", WAYPOINT_REACHED: "etape", WAYPOINT_LEFT: "etape", WAYPOINT_RIGHT: "etape",
    MOTORWAY_EXIT_LEFT: "sortie-gauche", MOTORWAY_EXIT_RIGHT: "sortie-droite", TAKE_EXIT: "sortie-droite",
    SWITCH_PARALLEL_ROAD: "fourche-droite", SWITCH_MAIN_ROAD: "fourche-gauche", ENTRANCE_RAMP: "insertion-droite", ENTER_MOTORWAY: "insertion-droite",
    ENTER_FREEWAY: "insertion-droite", ENTER_HIGHWAY: "insertion-droite", TAKE_FERRY: "ferry" };
  var GPS_TT_CAP = { ROUNDABOUT_CROSS: 0, ROUNDABOUT_RIGHT: 90, ROUNDABOUT_LEFT: -90, ROUNDABOUT_BACK: 180 };
  function gpsTomTomStep(x) {
    var m = String(x.maneuver || "");
    var ic = GPS_TT_ICON[m] || (/^ROUNDABOUT/.test(m) ? "mdi:rotate-left" : /LEFT/.test(m) ? "mdi:arrow-left-top" : /RIGHT/.test(m) ? "mdi:arrow-right-top" : "mdi:arrow-up");
    var text = String(x.text || "").trim() || (/^ARRIVE/.test(m) ? "Arrivée à destination" : "Continuez");
    var side = /LEFT/.test(m) ? "à gauche" : /RIGHT/.test(m) ? "à droite" : "";
    var n = Number(x.exit) || 0;
    var short = /^ARRIVE|WAYPOINT/.test(m) ? text
      : m === "DEPART" ? "Partez"
      : /^ROUNDABOUT/.test(m) ? "Au rond-point" + (n ? ", prenez la " + (n === 1 ? "1re" : n + "e") + " sortie" : "")
      : /EXIT/.test(m) ? "Prenez la sortie" + (x.exit ? " " + x.exit : side ? " " + side : "")
      : /UTURN/.test(m) ? "Faites demi-tour"
      : /^SHARP/.test(m) ? "Tournez franchement " + side
      : /^TURN/.test(m) ? "Tournez " + side
      : /^(KEEP|BEAR)/.test(m) ? "Restez " + side
      : /ENTER|ENTRANCE/.test(m) ? "Insérez-vous"
      : m === "STRAIGHT" ? "Continuez tout droit"
      : text;
    // La flèche d'Igor : un rond-point dit son rang (la sortie) et son cap (l'angle de l'étape, sinon la manœuvre).
    var rond = /^ROUNDABOUT/.test(m), pic = GPS_TT_PICTO[m] || (rond ? "rond-point" : /TOLL/.test(m) ? "peage" : /LEFT/.test(m) ? "tourner-gauche" : /RIGHT/.test(m) ? "tourner-droite" : "tout-droit");
    var cap = rond ? (isFinite(Number(x.angle)) && x.angle !== null && x.angle !== "" ? Number(x.angle) : GPS_TT_CAP[m]) : null;
    return { text: text, short: short, icon: ic, picto: flecheCode(pic, rond && n >= 1 && n <= 12 ? n : null, cap), road: x.road || "", refs: x.refs || [], to: x.to || "", exit: x.exit || "", m: m, angle: x.angle, junction: x.junction || "" };
  }
  function gpsMetres(m) {
    if (m >= 1000) return (m >= 10000 ? Math.round(m / 1000) : (Math.round(m / 100) / 10).toString().replace(".", ",")) + " km";
    return (m >= 100 ? Math.round(m / 50) * 50 : Math.max(10, Math.round(m / 10) * 10)) + " m";
  }
  // « 48.85,2.35;Maison » (or « 48.85,2.35 ») → { lat, lon, name }; with a
  // stop on the way (Igor's car_stop), « …;Maison|47.90,1.90;Total » → via: [stop].
  function gpsParsePoint(v) {
    var s = String(v || "").trim(), m = s.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*;\s*(.*))?$/);
    if (!m) return null;
    var lat = Number(m[1]), lon = Number(m[2]);
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat: lat, lon: lon, name: (m[3] || "").trim() || "destination" };
  }
  function gpsParseDest(v) {
    var cut = String(v || "").split("#"), parts = cut[0].split("|").filter(function (x) { return x.trim(); });
    var d = parts.length ? gpsParsePoint(parts[0]) : null;
    if (!d) return null;
    d.via = parts.slice(1).map(gpsParsePoint).filter(Boolean);
    // What to keep off, asked by voice (Igor): m motorways, t tolls, f ferries.
    var F = { m: "motorways", t: "tollRoads", f: "ferries" };
    d.avoid = String(cut[1] || "").split("").map(function (c) { return F[c]; }).filter(Boolean);
    return d;
  }
  // Back to the input_text (120 characters: the names are shortened to fit).
  function gpsFormatDest(d) {
    var pts = [d].concat(d.via || []), coords = pts.map(function (p) { return p.lat.toFixed(6) + "," + p.lon.toFixed(6); });
    var room = 120 - coords.reduce(function (a, c) { return a + c.length + 1; }, 0) - (pts.length - 1), each = Math.max(0, Math.floor(room / pts.length));
    var FL = { motorways: "m", tollRoads: "t", ferries: "f" }, flags = (d.avoid || []).map(function (a) { return FL[a] || ""; }).join("");
    return pts.map(function (p, i) { var n = String(p.name || "").replace(/[|;#]/g, " ").slice(0, Math.max(0, each - 2)).trim(); return n ? coords[i] + ";" + n : coords[i]; }).join("|").slice(0, 116) + (flags ? "#" + flags : "");
  }
  // An OpenStreetMap way's limit (km/h) in the car's direction, or null.
  var GPS_ZONES = { "FR:urban": 50, "FR:rural": 80, "FR:motorway": 130, "FR:zone30": 30, "FR:zone20": 20, "FR:walk": 20, "FR:living_street": 20, "FR:trunk": 110, "FR:expressway": 110 };
  function gpsLimitValue(v) {
    var s = String(v || "").trim();
    if (!s || s === "none" || s === "signals" || s === "variable") return null;
    if (GPS_ZONES[s] != null) return GPS_ZONES[s];
    var m = s.match(/^(\d+)\s*(mph)?/);
    if (!m) { var z = s.match(/^[A-Z]{2}:(?:zone)?(\d+)$/); return z ? Number(z[1]) : null; }
    return m[2] ? Math.round(Number(m[1]) * 1.609) : Number(m[1]);
  }
  function gpsWayLimit(tags, forward) {
    var t = tags || {};
    var dir = forward ? t["maxspeed:forward"] : t["maxspeed:backward"];
    var v = gpsLimitValue(dir) || gpsLimitValue(t.maxspeed) || gpsLimitValue(t["zone:maxspeed"]) || gpsLimitValue(t["maxspeed:type"]) || gpsLimitValue(t["source:maxspeed"]);
    if (v) return v;
    // Without a sign in the map: only what the road's kind says for sure.
    if (t.highway === "motorway") return 130;
    if (t.highway === "trunk" && t.motorroad === "yes") return 110;
    if (t.highway === "living_street") return 20;
    return null;
  }
  window.__igorGpsNav = { tomtom: gpsTomTomStep, step: gpsStep, metres: gpsMetres, parse: gpsParseDest, format: gpsFormatDest, limit: gpsWayLimit, directions: gpsDirections, refs: gpsRefs };
