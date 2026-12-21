  // ----- igor-gps-card: the car on its map, as a navigator shows it -----
  //   type: custom:igor-gps-card
  //   entity: device_tracker.car            # the position (companion app), or a sensor with location: [lat, lon]
  //   fallback_entity: device_tracker.phone # a second position (the car's own): carries the arrow while the first is silent
  //   fallback_after: 4                     # seconds of silence of the first before the second carries the arrow
  //   speed_entity: sensor.car_speed        # km/h from the car (OBD), better than the GPS's
  //   consumption: input_number.car_l100    # L/100 km, for each route's fuel cost (else 6.5)
  //   fuel_price: input_number.fuel_price   # €/L (else the gazole's average around the car)
  //   speed_limit_entity: sensor.speed_limit  # the limit sign, top right
  //   show_speed: true                      # false: no speed box on the map
  //   zoom: 16
  //   pitch: 45                             # 0: seen from above
  //   heading_up: true                      # the map turns with the road
  //   tts_entity: tts.igor_text_to_speech   # the voice (default: Igor's own; else the browser's)
  //   follow_pause: 15                      # seconds before following again after a finger
  //   snap: 20                              # metres within which the arrow sits on the nearest road; 0: off
  //   theme: sombre                         # sombre, clair, or auto (light by day, dark at night)
  //   hide_attribution: false
  //   style: <a MapLibre style URL>         # another base map (the theme's CARTO one by default)
  //   basemap: tomtom                       # TomTom's dark map (PNG), with the TomTom key of Igor's options, relayed by HA
  //   basemap: mapbox                       # Mapbox Standard (3D buildings and landmarks, light by the hour): the token of Igor's options
  //   basemap: tomtom-3d                    # TomTom's vector map, buildings in relief (a phone; heavy for a head unit)
  //   tiles: https://…/{z}/{x}/{y}.png?key=…  # your own raster base map (tiles_maxzoom: 20, tiles_attribution)
  //   destination: input_text.car_destination  # « lat,lon;Nom »: guidance there (set it from a phone, or the card's flag)
  //   favorites:                            # the flag's quick places
  //     - { name: Maison, zone: zone.home }
  //     - { name: Travail, location: [48.85, 2.35] }
  //   voice: true                           # instructions spoken (the browser's voice), false: silent; the 🔊 button mutes
  //   speed_limits: true                    # the limit sign from OpenStreetMap when speed_limit_entity says nothing (false: off)
  //   auto_zoom: true                       # farther out the faster, closer before a turn (false: the zoom stays)
  //   cameras_official: true                # in France, the Ministry of the Interior's list of cameras too (false: OpenStreetMap only)
  //   (the radars are always on the map, each warned at its approach; the old layers' panel is gone)
  //   pois: [fuel, rest]                    # the places shown (all of them by default, the lights no more):
  //                                         #   fuel, charging, parking, rest, toilets, hospital
  //   street_names: true                    # the road where the car is, at the bottom (false: off)
  //   fps: 20                               # the map drawn that many times a second while moving (lower: lighter)
  //   fullscreen_button: false              # no fullscreen button (a dashboard that is the map already)
  //   edge_to_edge: true                    # the map over the whole screen, the notch's band included (a phone's GPS dashboard)
  //   display_only: true                    # a second screen: the map only (no button, banner or sign); a tap on the map still picks a place or a route
  //   base_pois: true                       # with basemap: tomtom-3d, TomTom's own places (Igor adds only cameras and stations with prices)
  //   (the destination panel: Voiture, Transports, À pied, Vélo — kept on each screen; off the car:
  //    no radars, limits, road snapping, OBD speed nor anything sent to the head unit;
  //    public transport from HERE, the HERE key of Igor's options)
  //   places: igor                          # the map's places: igor (all of OpenStreetMap's, Igor's own icons, from OpenFreeMap's tiles; default), tous (TomTom's), aucun
  //   places_tiles: https://tiles.openfreemap.org/planet  # where those places come from (an OpenMapTiles TileJSON)
  //   pitch_by_zoom: true                   # the tilt follows the zoom: 3D close up, flat seen from high (false: the tilt stays)
  //   night_colors: indigo                  # by night: indigo (Igor's), bleu, tomtom, gris (the style's own)
  //   day_colors: vive                      # by day on TomTom's map: Igor's lively colours (tomtom: TomTom's own)
  //   debug: true                           # says in the message band how the relief was made (TomTom's 3D layers, or Igor's)
  //   sdk: true                             # with basemap: tomtom-3d, TomTom's Maps SDK (buildings with facades and lit windows, textured water and woods), fetched from a CDN; false: MapLibre alone
  //   sdk_theme: auto                       # auto: light driving style by day, dark as soon as the sun is low (sun.sun); day | night: held
  //   night_elevation: 3                    # the sun's height (°) under which the map turns to night
  //   sdk_style: streetDarkDriving          # one style for good (streetLight, streetDark, streetLightDriving, streetDarkDriving, monoDark…)
  //   sdk_trees: true                       # 3D trees in the woods and parks (the SDK's); off by default (heavy), with settings: « Arbres des bois »
  //   buildings_opacity: 0.85               # the SDK's buildings, 0 (invisible) to 1 (solid); the route is drawn over them anyway
  //   settings: input_text.igor_carte      # the look set from the head unit (igor-settings-card map3d:), applied live: presets, buildings, route, names, ground, light, camera
  //   marker_dest: epingle, marker_stop: epingle    # the arrival's and the stops' marks: epingle, balise, anneau, damier, drapeau
  //   route_color: bleu, route_color_after: cyan   # the route, and its colour after the first stop (bleu, cyan, violet, jaune, gris)
  //   jam_gradient: false                   # the jams as separate strokes over the route (default: the route itself fades to orange/red and back, halo included)
  //   buildings_windows: false              # plain facades, as TomTom's own navigation draws them (true: windows, lit at night)
  //   sdk_buildings: { … }                  # any other knob of TomTom's Buildings3D (preset, shadows, walls.color…)
  //   sdk_surfaces: false                   # no textured surfaces (lighter); or its knobs, e.g. { wind: { speedFactor: 1 } }
  //   voice_to: input_text.car_voice        # what the guidance says goes there (« ms|kind|text »), said by the head unit's igor-guide-card
  //   publish_ahead: input_text.car_ahead   # the radar within reach and what lies ahead on the route, for igor-drive-card
  //   publish_routes: input_text.car_routes  # the routes offered, for the head unit to choose (route_choice: input_text.car_choice brings the answer)
  //   publish_turn: input_text.car_turn     # the whole guidance for igor-guide-card `entity` (« icon|dist|text|then|eta|left|min|jam|dest »)
  //   publish_junction: input_text.car_junction  # the next junction (model, real arms, signs, next town) for the head unit's junction view
  //   junction_inset: false                 # no junction view over this map (by default: shown while guided, map following the car)
  //   publish_guide: input_text.car_guide   # the guidance written for the other screens (« eta|km|min|destination »)
  //   announce: input_text.car_announce     # the house's announcements, said with the guidance's voice
  //                                         # (written « time|message » by a script; see script.voiture_dire)
  //   voice_over_music: true                # the voice over the music (Web Audio, no audio focus); false: the
  //                                         # old <audio> element, which pauses the player app on Android
  //   controls: dock                        # a phone: « Où allez-vous ? » on top, labelled square buttons at the bottom
  //                                         # (Stations, Voix, Itinéraire, Lieux, Rando, Réglages), compass and recentring on the right
  //   igor_guide: false                     # no trip guide from Igor (the words at the start of a 45 min+ trip, the pause near 2 h)
  //   agent: conversation.igor              # Igor's conversation agent (found by its name otherwise)
  //   controls: rail                        # the head unit's dashboard (with igor-guide-card beside): big written
  //                                         # buttons on the right, no turn banner / arrival bar / layers / fullscreen
  //   local_gps: true                       # on the head unit itself: the arrow follows the screen's own GPS
  //                                         # (browser geolocation, about once a second, like a navigation app)
  //                                         # instead of the tracker's round trip through Home Assistant; the
  //                                         # tracker stays the fallback. Needs HTTPS (or the app's WebView with
  //                                         # location allowed); ignored when the screen is more than 3 km from the car.
  //   buildings: true                       # false: the map without its buildings (lighter on a head unit)
  //   pixel_ratio: 2                        # at most that many device pixels per pixel (1: lighter)
  //   quality: max                          # a phone: full resolution, smoothed edges, 60 fps, sky and lit 3D buildings
  //   dead_reckoning: true                  # in a tunnel, on at the OBD speed (speed_entity) for 3 min (false: off)
  //   tomtom_pois: true                     # the places from TomTom's search (one ask a kind and a square: heavy on the key's quota); OpenStreetMap by default
  //   traffic: true                         # the route's jams (orange, red) and the incidents on the map once a TomTom key is set (false: never)
  //   closure_ask: false                    # a closed road on the route (TomTom): round it at once (true: ask first)
  //   compact: true                         # small in a dashboard's view: no buttons, a tap anywhere opens full screen (false: off)
  //   The flag's search then offers up to four routes (fastest, without motorways, without tolls, without low-emission zones) and what to keep off.
  //   overpass: https://overpass-api.de/api/interpreter
  //   router: https://router.project-osrm.org  # OSRM (the route); self-hosted possible
  //   geocoder: https://nominatim.openstreetmap.org  # the address search
  // Taken from obd2mqtt's voiture-gps-card (MapLibre, heading up, smooth
  // movement, trail, limit sign), in Igor's look, with two changes: the arrow
  // sits on the nearest road drawn on the map (a GPS a few metres off no
  // longer drives through houses; farther than `snap`, a car park, it keeps
  // the real position), and between two fixes it goes on along that road for
  // at most 4 seconds instead of 8 straight ahead.
  // MapLibre ships in the add-on image (frontend/vendor/, served by Home
  // Assistant with these cards): the map starts without internet and the
  // head unit's browser caches it. unpkg is only the fallback when the local
  // copy is missing (an integration copied by hand, without vendor/).
  var GPS_MAPLIBRE_LOCAL = "/nives_static/vendor/maplibre-gl";
  // MapLibre 6 (ES modules), the version TomTom's Orbis styles are made for —
  // their buildings in relief included. Tried first; 4.7.1 if it cannot load.
  var GPS_MAPLIBRE6 = "/nives_static/vendor/maplibre6/maplibre-gl";
  var GPS_MAPLIBRE_CDN = "https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl";
  var GPS_MAPLIBRE = GPS_MAPLIBRE_LOCAL;
  // The base map online: CARTO's dark raster tiles (OpenStreetMap data).
  // Online basemap: Esri's "Dark Gray Canvas" raster tiles — free, no API
  // key (CARTO's dark_all now answers "API KEY REQUIRED" on every tile).
  // Two layers: the dark base, then the labels drawn on top. Esri serves
  // them up to z16; MapLibre overzooms beyond. Pure PNG, nothing to decode.
  var GPS_ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/";
  var GPS_ONLINE_STYLE = {
    version: 8, name: "Igor sombre",
    sources: {
      fond: { type: "raster", tileSize: 256, maxzoom: 16,
        tiles: [GPS_ESRI + "World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"],
        attribution: "© Esri, HERE, Garmin, © OpenStreetMap" },
      noms: { type: "raster", tileSize: 256, maxzoom: 16,
        tiles: [GPS_ESRI + "World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}"] }
    },
    // Igor's black: the page's own black under the tiles (never a grey
    // square while one loads), Esri's dark grey land pushed to black, the
    // roads lifted so they stay readable at a glance.
    layers: [
      { id: "igor-bg", type: "background", paint: { "background-color": "#08090b" } },
      { id: "fond", type: "raster", source: "fond", paint: { "raster-contrast": 0.4, "raster-brightness-min": 0, "raster-brightness-max": 1, "raster-saturation": -0.5, "raster-fade-duration": 0 } },
      { id: "noms", type: "raster", source: "noms", paint: { "raster-fade-duration": 0 } }
    ]
  };
  var GPS_R = 6378137, GPS_PREDICT_S = 4, GPS_MOVING = 0.8, GPS_TRAIL = 600;
  // The drawn lines breathe with the zoom: thin on the overview (they must not
  // smother the map), road-wide at the zooms one drives at. Pure paint — the
  // GPU interpolates, nothing to download, nothing to compute twice.
  // The card's own release, shown when something fails: the screen that
  // kept an old script (the kiosk browsers do) then says so itself, and the
  // word "old" stops being a guess.
  var GPS_CARD_VERSION = "0.102.1";
  var GPS_ROUTE_W = ["interpolate", ["linear"], ["zoom"], 10, 2.5, 13, 4.5, 16, 7, 18, 10];
  var GPS_CASE_W = ["interpolate", ["linear"], ["zoom"], 10, 6.5, 13, 8.5, 16, 11, 18, 14];
  var GPS_ALT_W = ["interpolate", ["linear"], ["zoom"], 10, 2, 13, 3.5, 16, 5, 18, 7];
  // The route, TomTom's way: a soft halo, a deep blue edge, a bright body
  // and a light line down its middle.
  var GPS_GLOW_W = ["interpolate", ["linear"], ["zoom"], 10, 12, 13, 18, 16, 28, 18, 38];
  // The sheen down the middle: wide, blurred, faint — light on the line, never a white thread.
  var GPS_CORE_W = ["interpolate", ["linear"], ["zoom"], 10, 1.2, 13, 2.2, 16, 3.6, 18, 5];
  // The halo feathered over its whole width: no edge, no band.
  var GPS_GLOW_BLUR = ["interpolate", ["linear"], ["zoom"], 10, 11, 13, 17, 16, 26, 18, 36];
  // Speeds (m/s, from the car itself when it says, else the GPS):
  // above GPS_FWD (15 km/h) a car only drives forward, so where it goes is
  // where it faces; under GPS_SLOW (9 km/h) it may be manoeuvring or reversing,
  // and the GPS's own course is noise.
  var GPS_FWD = 4.2, GPS_SLOW = 2.5;
  // How far from a road the GPS may put the car while it is on it: twice what
  // the GPS says it may be off, plus a little, within [floor, cap]. A precise
  // fix (5 m) is believed: 15 m from the motorway is the service area, not
  // the motorway; a vague one (300 m) is held to the road. No accuracy: `fallback`.
  function gpsTrust(accuracy, floor, cap, fallback) {
    var a = Number(accuracy) || 0;
    return a > 0 ? Math.max(floor, Math.min(cap, a * 2 + 5)) : fallback;
  }
  // Without fixes (a tunnel), the car goes on at the OBD speed for 3 minutes at most.
  var GPS_DR_MAX_S = 180;
  // A U-turn at speed is not a thing a car does: above GPS_UTURN (10 km/h)
  // the roads and the routes that start by going back are not believed. And
  // no fix may ask the car to teleport: more than GPS_JUMP_MS (about 200 km/h)
  // between two fixes is a reflection, a network fix, not the truth.
  var GPS_UTURN = 2.8, GPS_JUMP_MS = 55;
  window.__igorGps = { step: function (st, fix) { return gpsHeadingStep(st, fix); } };
  // One Web Audio context for the page, unlocked by the first touch (the
  // browsers keep it silent until a gesture).
  function gpsAudioCtx() {
    if (window.__igorAudio !== undefined) return window.__igorAudio;
    var AC = window.AudioContext || window.webkitAudioContext;
    window.__igorAudio = AC ? new AC() : null;
    if (window.__igorAudio) {
      var wake = function () { if (window.__igorAudio.state === "suspended") window.__igorAudio.resume().catch(function () {}); };
      ["pointerdown", "touchstart", "keydown"].forEach(function (t) { window.addEventListener(t, wake, { capture: true, passive: true }); });
    }
    return window.__igorAudio;
  }
  function gpsMapLibre() {
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    if (!window.__igorMapLibre) {
      // The module first: `import()` written through Function, so an old
      // browser that does not know it still reads this file.
      var six = function () {
        var imp;
        try { imp = new Function("u", "return import(u)"); } catch (e) { return Promise.reject(e); }
        return imp(window.location.origin + GPS_MAPLIBRE6 + ".mjs").then(function (m) {
          var ml = m && (m.Map ? m : m.default);
          if (!ml || !ml.Map) throw new Error("maplibre 6");
          window.maplibregl = ml; GPS_MAPLIBRE = GPS_MAPLIBRE6;
          return ml;
        });
      };
      var load = function (base) {
        return new Promise(function (resolve, reject) {
          var sc = document.createElement("script");
          sc.src = base + ".js";
          sc.onload = function () { window.maplibregl ? resolve(window.maplibregl) : reject(new Error("maplibre")); };
          sc.onerror = function () { sc.remove(); reject(new Error("maplibre")); };
          document.head.appendChild(sc);
        });
      };
      window.__igorMapLibre = six().catch(function () { return load(GPS_MAPLIBRE_LOCAL); }).catch(function () {
        GPS_MAPLIBRE = GPS_MAPLIBRE_CDN;
        return load(GPS_MAPLIBRE_CDN);
      }).catch(function () {
        window.__igorMapLibre = null;
        throw new Error("Carte indisponible (pas d'internet ?)");
      });
    }
    return window.__igorMapLibre;
  }
  // TomTom's Maps SDK for JavaScript, with its 3D plugin (buildings with
  // facades, lit windows and shadows; water, woods and fields textured).
  // Not shipped with Igor (its licence is not Igor's): the phone's browser
  // fetches it from a public CDN (esm.sh by default, `sdk_cdn:`), or one
  // bundle (`sdk_bundle:`). Its requests go through Igor's TomTom relay: the
  // key never leaves Home Assistant. Whatever fails, the card goes on with
  // MapLibre alone.
  var GPS_TT_V = { ml: "6.19.0", sdk: "1.0.0", lm: "0.3.2", three: "0.186.1" };
  function gpsTomTomKit(config) {
    if (window.__igorTT) return window.__igorTT;
    var imp;
    try { imp = new Function("u", "return import(u)"); } catch (e) { return Promise.reject(e); }
    var cdn = String(config.sdk_cdn || "https://esm.sh/").replace(/\/?$/, "/"), v = GPS_TT_V;
    var deps = "?deps=maplibre-gl@" + v.ml + ",three@" + v.three + ",@tomtom-org/maps-sdk@" + v.sdk;
    var load = config.sdk_bundle
      ? imp(config.sdk_bundle).then(function (m) { return { ml: m.maplibregl || m.maplibre, sdk: m, lm: m }; })
      : Promise.all([imp(cdn + "maplibre-gl@" + v.ml), imp(cdn + "@tomtom-org/maps-sdk@" + v.sdk + "/map" + deps), imp(cdn + "@tomtom-org/maps-sdk-plugin-landmarks-3d@" + v.lm + deps)])
        .then(function (a) { return { ml: a[0], sdk: a[1], lm: a[2] }; });
    var late = new Promise(function (ok, ko) { setTimeout(function () { ko(new Error("SDK TomTom : délai dépassé")); }, 20000); });
    window.__igorTT = Promise.race([load, late]).then(function (k) {
      var ml = k.ml && (k.ml.Map ? k.ml : k.ml.default);
      // Its MapLibre's worker: Igor's own copy of the same version (a CDN's
      // rebuilt module does not find its worker beside itself).
      if (ml && ml.setWorkerUrl && !config.sdk_bundle) { try { ml.setWorkerUrl(window.location.origin + GPS_MAPLIBRE6.replace(/maplibre-gl$/, "maplibre-gl-worker.mjs")); } catch (e) { /* its own lookup */ } }
      if (!k.sdk || !k.sdk.TomTomMap || !k.lm || !k.lm.Buildings3D) throw new Error("SDK TomTom incomplet");
      return { ml: ml, sdk: k.sdk, lm: k.lm };
    }).catch(function (e) { window.__igorTT = null; throw e; });
    return window.__igorTT;
  }
  var gpsRad = function (d) { return (d * Math.PI) / 180; }, gpsDeg = function (r) { return (r * 180) / Math.PI; };



  // The point at a distance along a line (metres), or null past its end.
  function gpsPointAt(coords, cum, d) {
    var n = coords ? coords.length : 0;
    if (n < 2 || d < 0 || d > cum[n - 1]) return null;
    var lo = 1, hi = n - 1;
    while (lo < hi) { var m = (lo + hi) >> 1; if (cum[m] < d) lo = m + 1; else hi = m; }
    var len = cum[lo] - cum[lo - 1] || 1, f = (d - cum[lo - 1]) / len;
    return [coords[lo - 1][0] + (coords[lo][0] - coords[lo - 1][0]) * f, coords[lo - 1][1] + (coords[lo][1] - coords[lo - 1][1]) * f];
  }
  // The route's line between two distances along it (metres), the ends cut
  // where they fall inside a segment.
  function gpsSlice(coords, cum, a, b) {
    var out = [], n = coords.length;
    if (!coords || n < 2 || b <= a) return out;
    var at = function (d) {
      var i = 1;
      while (i < n - 1 && cum[i] < d) i++;
      var len = cum[i] - cum[i - 1] || 1, f = Math.max(0, Math.min(1, (d - cum[i - 1]) / len));
      return { i: i, p: [coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * f, coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * f] };
    };
    var s = at(Math.max(0, a)), e = at(Math.min(cum[n - 1], b));
    out.push(s.p);
    for (var i = s.i; i < e.i; i++) out.push(coords[i]);
    out.push(e.p);
    return out;
  }
  function gpsProject(p, brg, dist) {
    var b = gpsRad(brg);
    return [p[0] + gpsDeg((dist * Math.sin(b)) / (GPS_R * Math.cos(gpsRad(p[1])))), p[1] + gpsDeg((dist * Math.cos(b)) / GPS_R)];
  }
  function gpsDist(a, b) {
    var x = gpsRad(b[0] - a[0]) * Math.cos(gpsRad((a[1] + b[1]) / 2)), y = gpsRad(b[1] - a[1]);
    return Math.hypot(x, y) * GPS_R;
  }
  function gpsBearing(a, b) {
    var y = Math.sin(gpsRad(b[0] - a[0])) * Math.cos(gpsRad(b[1]));
    var x = Math.cos(gpsRad(a[1])) * Math.sin(gpsRad(b[1])) - Math.sin(gpsRad(a[1])) * Math.cos(gpsRad(b[1])) * Math.cos(gpsRad(b[0] - a[0]));
    return (gpsDeg(Math.atan2(y, x)) + 360) % 360;
  }
  // How far `to` lies ahead of `from` along a heading (metres; negative: behind).
  function gpsAhead(from, to, heading) {
    var d = gpsDist(from, to);
    if (d < 0.01) return 0;
    var diff = gpsRad(gpsBearing(from, to) - heading);
    return d * Math.cos(diff);
  }
  function gpsTurn(a, b) { return Math.abs(((b - a + 540) % 360) - 180); }
  function gpsLerpAngle(a, b, t) { var d = ((b - a + 540) % 360) - 180; return (a + d * t + 360) % 360; }
  function gpsMeanAngle(a, b, wa) {
    wa = wa == null ? 1 : wa;
    var x = wa * Math.cos(gpsRad(a)) + Math.cos(gpsRad(b)), y = wa * Math.sin(gpsRad(a)) + Math.sin(gpsRad(b));
    return (gpsDeg(Math.atan2(y, x)) + 360) % 360;
  }
  // Where the car faces, from each new fix, as a navigator does: the car's
  // own speed says what to believe.
  //   st:  { heading, votes, hist: [{ p, t }] } (kept between fixes)
  //   fix: { p: [lon, lat], t: ms, course, gpsSpeed (m/s), speed (m/s, the car's), accuracy (m) }
  // Evidence of the direction of travel: the GPS's course (only fast enough
  // for it to mean something) and the bearing of the real movement over the
  // last metres (farther than the GPS may be off). Stopped: nothing changes.
  // Slow: the car may be reversing or manoeuvring, the heading stays. Driving:
  // close to the heading, it follows; opposite (a U-turn, or a heading wrong
  // since a bad fix), it turns round on two concordant clues, at once when
  // course and movement agree, or on three at middle speed.
  function gpsHeadingStep(st, fix) {
    var hist = (st.hist || []).filter(function (h) { return fix.t - h.t < 20000; });
    hist.push({ p: fix.p, t: fix.t });
    st.hist = hist.slice(-30);
    // The real movement: a straight line fitted through the recent fixes
    // (least squares over time), over as many seconds as it takes to cover
    // 3 × that distance (4 to 15 s), so one noisy fix cannot turn it.
    var acc = Math.max(5, Number(fix.accuracy) || 10);
    var need = Math.max(20, Math.min(acc * 2.5, 60)), moved = null;
    var vCar = Math.max(Number(fix.speed) || 0, 0.5);
    var win = Math.max(4000, Math.min(15000, (need * 3 / vCar) * 1000));
    var pts = st.hist.filter(function (h) { return fix.t - h.t <= win; });
    if (pts.length >= 3) {
      var kx = GPS_R * Math.cos(gpsRad(fix.p[1])) * Math.PI / 180, ky = GPS_R * Math.PI / 180;
      var n = pts.length, mt = 0, mx = 0, my = 0;
      pts.forEach(function (h) { mt += h.t; mx += (h.p[0] - fix.p[0]) * kx; my += (h.p[1] - fix.p[1]) * ky; });
      mt /= n; mx /= n; my /= n;
      var stt = 0, stx = 0, sty = 0;
      pts.forEach(function (h) {
        var dt = (h.t - mt) / 1000;
        stt += dt * dt; stx += dt * ((h.p[0] - fix.p[0]) * kx - mx); sty += dt * ((h.p[1] - fix.p[1]) * ky - my);
      });
      if (stt > 0) {
        var vx = stx / stt, vy = sty / stt, span = Math.hypot(vx, vy) * (pts[n - 1].t - pts[0].t) / 1000;
        if (span >= need) moved = (gpsDeg(Math.atan2(vx, vy)) + 360) % 360;
      }
    }
    var gs = fix.gpsSpeed || 0;
    var course = typeof fix.course === "number" && isFinite(fix.course) && gs > GPS_SLOW ? ((fix.course % 360) + 360) % 360 : null;
    var agree = course != null && moved != null && gpsTurn(course, moved) < 45;
    // Both agreeing: their mean, the course weighing more when fast (it is
    // then precise). Disagreeing: the real movement wins, as one clue only.
    var cand = agree ? gpsMeanAngle(course, moved, gs > GPS_FWD ? 3 : 1) : moved != null ? moved : course;
    var v = Number(fix.speed) || 0;
    if (st.heading == null) {
      if (cand != null) st.heading = cand;
      st.votes = 0;
      return st;
    }
    if (cand == null || v <= GPS_MOVING) return st;
    if (gpsTurn(st.heading, cand) <= 100) {
      // Ahead: follow, smoothly if only one clue (one noisy course must not swing it).
      // Course and movement agreeing: taken. One clue only: followed by half
      // when driving; slow (traffic), only a small correction, by a fifth, so
      // noisy clues cannot slowly turn the arrow round.
      if (agree) st.heading = cand;
      else if (v > GPS_FWD) st.heading = gpsLerpAngle(st.heading, cand, 0.5);
      else if (gpsTurn(st.heading, cand) <= 60) st.heading = gpsLerpAngle(st.heading, cand, 0.2);
      st.votes = 0;
    } else if (v < GPS_SLOW) {
      st.votes = 0;   // slow and backwards: reversing, the car still faces the same way
    } else if (moved == null || gpsTurn(st.heading, moved) <= 100) {
      // Only the GPS's course says « backwards »: a course is not proof, the
      // car has to have really moved the other way.
    } else if (fix.gyroTurn != null && Math.abs(fix.gyroTurn) < 100 && (st.blocked = (st.blocked || 0) + 1) < 10) {
      // The phone's gyroscope felt no half turn in the last 20 s: the GPS
      // is wrong (a reflection, a bridge), the car goes on its way. Ten such
      // fixes in a row: the GPS is believed after all (a turn missed).
      st.votes = 0;
    } else {
      st.blocked = 0;
      st.votes = (st.votes || 0) + (agree ? 2 : 1);
      if (st.votes >= (v > GPS_FWD ? 2 : 3)) { st.heading = cand; st.votes = 0; st.turned = fix.t; }
    }
    return st;
  }
  // The nearest point to p on a set of lines ([[lon, lat], …] each), in
  // metres on a local flat projection: { point, dist, bearing } of the
  // segment, or null without lines.
  function gpsOnLine(p, line) {
    var kx = Math.cos(gpsRad(p[1])) * GPS_R * Math.PI / 180, ky = GPS_R * Math.PI / 180;
    var best = null;
    for (var i = 1; i < line.length; i++) {
      var ax = (line[i - 1][0] - p[0]) * kx, ay = (line[i - 1][1] - p[1]) * ky;
      var bx = (line[i][0] - p[0]) * kx, by = (line[i][1] - p[1]) * ky;
      var dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
      var t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      var qx = ax + t * dx, qy = ay + t * dy, d = Math.hypot(qx, qy);
      if (!best || d < best.dist) {
        best = { dist: d, point: [p[0] + qx / kx, p[1] + qy / ky], bearing: (gpsDeg(Math.atan2(dx, dy)) + 360) % 360, line: line, seg: i, t: t };
      }
    }
    return best;
  }
  function gpsNearest(p, lines) {
    var best = null;
    lines.forEach(function (line) {
      var b = gpsOnLine(p, line);
      if (b && (!best || b.dist < best.dist)) best = b;
    });
    return best;
  }
  // The drawn line, softened: TomTom's points stand some ten metres apart,
  // so on a bend the straight segments between them cut the curve the road
  // makes. Each marked corner is replaced by a small arc (a quadratic curve
  // through the corner, a few metres along each road): the arc stays inside
  // the two segments, so the line keeps to the road. Only the drawing
  // changes — the data, the indexes of the sections, the bubbles stay as the
  // search gave them.
  function gpsSmoothed(coords) {
    if (!coords || coords.length < 3) return coords;
    var out = [coords[0]];
    for (var i = 1; i < coords.length - 1; i++) {
      var a = coords[i - 1], c = coords[i], b = coords[i + 1];
      var d1 = gpsDist(a, c), d2 = gpsDist(c, b);
      if (!d1 || !d2) { out.push(c); continue; }
      var b1 = gpsBearing(a, c), b2 = gpsBearing(c, b);
      var turn = Math.abs(b2 - b1);
      if (turn > 180) turn = 360 - turn;
      if (turn < 29) { out.push(c); continue; }
      var s = gpsProject(c, b1 + 180, Math.min(14, d1 * 0.4));
      var e = gpsProject(c, b2, Math.min(14, d2 * 0.4));
      out.push(s);
      for (var t = 0.25; t < 1; t += 0.25) {
        var q = (1 - t) * (1 - t), r = 2 * (1 - t) * t, w = t * t;
        out.push([q * s[0] + r * c[0] + w * e[0], q * s[1] + r * c[1] + w * e[1]]);
      }
      out.push(e);
    }
    out.push(coords[coords.length - 1]);
    return out;
  }
  // From a to b along a road line: the line's own vertices between the two,
  // so the trail bends with the road; null when a is not on that line or the
  // way round is much longer than the gap (another branch of the road).
  function gpsAlongLine(line, a, b) {
    var pa = gpsOnLine(a, line), pb = gpsOnLine(b, line);
    if (!pa || !pb || pa.dist > 4 || pb.dist > 4) return null;
    var out = [], i;
    if (pa.seg < pb.seg || (pa.seg === pb.seg && pa.t <= pb.t)) { for (i = pa.seg; i < pb.seg; i++) out.push(line[i]); }
    else { for (i = pa.seg - 1; i >= pb.seg; i--) out.push(line[i]); }
    var len = 0, prev = a;
    out.concat([b]).forEach(function (q) { len += gpsDist(prev, q); prev = q; });
    return len <= Math.max(3 * gpsDist(a, b), gpsDist(a, b) + 60) ? out : null;
  }
  // The road's direction closest to where the car heads (a road goes both ways).
  function gpsAlong(roadBearing, heading) {
    var back = (roadBearing + 180) % 360;
    var d1 = Math.abs(((roadBearing - heading + 540) % 360) - 180), d2 = Math.abs(((back - heading + 540) % 360) - 180);
    return d1 <= d2 ? roadBearing : back;
  }
  // The shortest way from a to b on a set of road lines (as drawn on the map,
  // cut at tiles and crossings): a small graph of their points, the pieces
  // joined where one ends on another (within 3 m), a and b set on their
  // nearest segments, then Dijkstra. The points of the way, or null when
  // there is none or it is much longer than the gap (not the same road).
  function gpsRoadPath(lines, a, b) {
    var nodes = [], key = {}, adj = [];
    var node = function (q) {
      var k = q[0].toFixed(6) + "," + q[1].toFixed(6);
      if (key[k] == null) { key[k] = nodes.length; nodes.push(q); adj.push([]); }
      return key[k];
    };
    var edge = function (i, j) {
      if (i === j) return;
      var d = gpsDist(nodes[i], nodes[j]);
      adj[i].push([j, d]); adj[j].push([i, d]);
    };
    var segs = [];
    lines.forEach(function (l) {
      for (var i = 1; i < l.length; i++) { var u = node(l[i - 1]), v = node(l[i]); edge(u, v); segs.push([u, v]); }
    });
    // A point onto its nearest segment, joined to both ends of it.
    var attach = function (q, within, skip) {
      var best = null;
      segs.forEach(function (sg) {
        if (skip != null && (sg[0] === skip || sg[1] === skip)) return;
        var o = gpsOnLine(q, [nodes[sg[0]], nodes[sg[1]]]);
        if (o && o.dist <= within && (!best || o.dist < best.o.dist)) best = { o: o, sg: sg };
      });
      if (!best) return null;
      var m = node(best.o.point);
      edge(m, best.sg[0]); edge(m, best.sg[1]);
      return m;
    };
    // Ends of pieces resting on another piece (tile cuts, T crossings).
    lines.forEach(function (l) {
      [l[0], l[l.length - 1]].forEach(function (end) { var e = node(end); var m = attach(end, 3, e); if (m != null) edge(e, m); });
    });
    var ia = attach(a, 30), ib = attach(b, 30);
    if (ia == null || ib == null) return null;
    var dist = new Array(nodes.length).fill(Infinity), prev = new Array(nodes.length).fill(-1), done = new Array(nodes.length).fill(false);
    dist[ia] = 0;
    for (;;) {
      var u = -1, du = Infinity;
      for (var i = 0; i < nodes.length; i++) if (!done[i] && dist[i] < du) { du = dist[i]; u = i; }
      if (u < 0 || u === ib) break;
      done[u] = true;
      adj[u].forEach(function (e) { if (du + e[1] < dist[e[0]]) { dist[e[0]] = du + e[1]; prev[e[0]] = u; } });
    }
    var gap = gpsDist(a, b);
    if (!isFinite(dist[ib]) || dist[ib] > Math.max(2.5 * gap, gap + 80)) return null;
    var out = [];
    for (var at = ib; at >= 0; at = prev[at]) out.unshift(nodes[at]);
    return out;
  }
  window.__igorGpsMath = { roadPath: gpsRoadPath, nearest: gpsNearest, along: gpsAlong, alongLine: gpsAlongLine, project: gpsProject, dist: gpsDist };
  // The car: a chevron lying on the road (it tilts with the map), lit from
  // the left, a soft light on the ground under it — as TomTom draws it.
  // The car, as TomTom's navigation draws it: a thick chevron with rounded
  // corners, blue (lighter on its left facet), a broad white rim, its
  // thickness showing underneath, a soft light on the ground.
  // The car's arrow, with its gradients — each drawing with ids of its own:
  // a gradient is found by its id, and a second copy of the same ids
  // elsewhere on the page (hidden, or gone) left the faces transparent.
  function gpsArrow() {
    // Igor's red (croquis 59 to 61, « dalle »): the arrow lying on the road,
    // its rounded corners, its light left facet and dark right one, a bright
    // ridge down the middle, its thickness underneath, a soft shadow.
    var u = "ga" + Math.random().toString(36).slice(2, 8);
    var S = "M30 9 L49 50 L30 41 L11 50 Z", rnd = function (d, f, w) { return '<path d="' + d + '" fill="' + f + '" stroke="' + f + '" stroke-width="' + (w || 7) + '" stroke-linejoin="round" stroke-linecap="round"/>'; };
    return '<svg viewBox="0 0 60 60" width="62" height="62"><defs>' +
      '<radialGradient id="' + u + 'g"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="' + u + 'l" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#FF7A6E"/><stop offset="1" stop-color="#E0372F"/></linearGradient>' +
      '<linearGradient id="' + u + 'r" x1="1" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#C42A22"/><stop offset="1" stop-color="#8E1D17"/></linearGradient>' +
      '<linearGradient id="' + u + 'h" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>' +
      '<ellipse cx="30" cy="38" rx="24" ry="20" fill="url(#' + u + 'g)"/>' +
      '<g transform="translate(0 3.4)">' + rnd(S, "#6E140F") + '</g>' +
      // Plain colour first, the gradient over it: never a transparent face.
      rnd("M30 9 L30 41 L11 50 Z", "#F0574C") + rnd("M30 9 L49 50 L30 41 Z", "#A8231C") +
      rnd("M30 9 L30 41 L11 50 Z", "url(#" + u + "l)") + rnd("M30 9 L49 50 L30 41 Z", "url(#" + u + "r)") +
      '<path d="M30 10 L30 39" stroke="url(#' + u + 'h)" stroke-width="2.2" stroke-linecap="round"/></svg>';
  }
  // The French speed limit sign (B14): kept as the real thing, readable at a glance.
  var GPS_SIGN = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="49.5" fill="#fff" stroke="rgba(0,0,0,0.35)" stroke-width="1"/>' +
    '<circle cx="50" cy="50" r="42.5" fill="none" stroke="#c8102e" stroke-width="11"/>' +
    '<line class="bar" x1="27" y1="73" x2="73" y2="27" stroke="#5a5f66" stroke-width="9" stroke-linecap="round"/>' +
    '<text x="50" y="53" text-anchor="middle" dominant-baseline="middle" fill="#1a1a1a" font-family="\'Barlow Condensed\', \'Roboto Condensed\', \'Arial Narrow\', sans-serif" font-weight="700" font-size="44" letter-spacing="-1"></text></svg>';
