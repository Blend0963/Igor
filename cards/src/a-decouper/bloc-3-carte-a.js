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
  var GPS_CARD_VERSION = "0.62.51";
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
    var u = "ga" + Math.random().toString(36).slice(2, 8);
    return '<svg viewBox="0 0 60 60" width="62" height="62"><defs>' +
      '<radialGradient id="' + u + 'g"><stop offset="0" stop-color="#4fb3ff" stop-opacity=".45"/><stop offset="1" stop-color="#4fb3ff" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="' + u + 'l" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#8fd3ff"/><stop offset="1" stop-color="#4aa8f0"/></linearGradient>' +
      '<linearGradient id="' + u + 'r" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#3d9be8"/><stop offset="1" stop-color="#1f74c9"/></linearGradient></defs>' +
      '<ellipse cx="30" cy="36" rx="25" ry="22" fill="url(#' + u + 'g)"/>' +
      '<path d="M30 12 L45 45 L30 37 L15 45 Z" transform="translate(0 3.2)" fill="#174f8c" stroke="#174f8c" stroke-width="7" stroke-linejoin="round"/>' +
      '<path d="M30 12 L45 45 L30 37 L15 45 Z" fill="#ffffff" stroke="#ffffff" stroke-width="7" stroke-linejoin="round"/>' +
      // Plain colour first, the gradient over it: never a transparent face.
      '<path d="M30 13.5 L30 36.4 L16.6 43.4 Z" fill="#7cc6fb" stroke="#7cc6fb" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<path d="M30 13.5 L43.4 43.4 L30 36.4 Z" fill="#2f86d6" stroke="#2f86d6" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<path d="M30 13.5 L30 36.4 L16.6 43.4 Z" fill="url(#' + u + 'l)"/>' +
      '<path d="M30 13.5 L43.4 43.4 L30 36.4 Z" fill="url(#' + u + 'r)"/></svg>';
  }
  // The French speed limit sign (B14): kept as the real thing, readable at a glance.
  var GPS_SIGN = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="49.5" fill="#fff" stroke="rgba(0,0,0,0.35)" stroke-width="1"/>' +
    '<circle cx="50" cy="50" r="42.5" fill="none" stroke="#c8102e" stroke-width="11"/>' +
    '<line class="bar" x1="27" y1="73" x2="73" y2="27" stroke="#5a5f66" stroke-width="9" stroke-linecap="round"/>' +
    '<text x="50" y="53" text-anchor="middle" dominant-baseline="middle" fill="#1a1a1a" font-family="\'Barlow Condensed\', \'Roboto Condensed\', \'Arial Narrow\', sans-serif" font-weight="700" font-size="44" letter-spacing="-1"></text></svg>';
  // ----- guidance: OSRM's route, its steps in French -----
  var GPS_SIDE = { left: "à gauche", right: "à droite", "slight left": "légèrement à gauche", "slight right": "légèrement à droite",
    "sharp left": "franchement à gauche", "sharp right": "franchement à droite", straight: "tout droit", uturn: "demi-tour" };
  var GPS_ICON = { left: "mdi:arrow-left-top", right: "mdi:arrow-right-top", "slight left": "mdi:arrow-top-left", "slight right": "mdi:arrow-top-right",
    "sharp left": "mdi:arrow-left-bottom", "sharp right": "mdi:arrow-right-bottom", straight: "mdi:arrow-up", uturn: "mdi:arrow-u-left-top" };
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
    var text, ic = GPS_ICON[mod] || "mdi:arrow-up";
    if (type === "depart") { text = "Partez" + (road ? " par " + road : ""); ic = "mdi:navigation-variant"; }
    else if (type === "arrive") { text = "Arrivée à destination" + (mod === "left" ? ", sur la gauche" : mod === "right" ? ", sur la droite" : ""); ic = "mdi:flag-checkered"; }
    else if (type === "roundabout" || type === "rotary" || type === "roundabout turn") {
      var n = m.exit || 1;
      text = "Au rond-point, prenez la " + (n === 1 ? "1re" : n + "e") + " sortie" + on; ic = "mdi:rotate-left";
    } else if (type === "exit roundabout" || type === "exit rotary") { text = "Sortez du rond-point" + on; ic = "mdi:rotate-left"; }
    else if (mod === "uturn") { text = "Faites demi-tour" + on; }
    else if (type === "merge") { text = "Insérez-vous" + (side && mod !== "straight" ? " " + side : "") + on; ic = "mdi:call-merge"; }
    else if (type === "on ramp") { text = "Prenez la bretelle" + (mod !== "straight" ? " " + side : "") + on; }
    else if (type === "off ramp") {
      // As the sign says: « Sortie 12 », or « Sortie Porte Dauphine » when it has no number.
      var dx = gpsDirections(st), first = names ? dx.to.split(", ")[0] : "";
      text = "Prenez la sortie" + (st.exits ? " " + String(st.exits).split(";")[0] : first ? " " + first : mod !== "straight" ? " " + side : "") + (st.exits || !first ? on : "");
      ic = /left/.test(mod) ? "mdi:arrow-top-left" : "mdi:arrow-top-right";
    }
    else if (type === "fork") { text = "Restez " + (/left/.test(mod) ? "à gauche" : /right/.test(mod) ? "à droite" : "tout droit") + on; ic = "mdi:call-split"; }
    else if (type === "continue" || type === "new name" || mod === "straight") { text = "Continuez" + (mod === "straight" ? " tout droit" : " " + side) + on; }
    else { text = "Tournez " + side + on; }
    // The signs over the road: its numbers and « direction … ».
    var x = gpsDirections(st);
    if (type === "arrive" || type === "depart") x = { refs: [], to: "" };
    return { text: text, icon: ic, road: road, loc: m.location, refs: x.refs, to: x.to, exit: st.exits ? String(st.exits).split(";")[0] : "" };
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
    return { text: text, short: short, icon: ic, road: x.road || "", refs: x.refs || [], to: x.to || "", exit: x.exit || "", m: m, angle: x.angle, junction: x.junction || "" };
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
  // ----- what is around the car: OpenStreetMap's points (Overpass) -----
  // Each kind: its colour on the map, its name.
  var GPS_POI = {
    camera: { color: "#e5323b", name: "Radars" },
    fuel: {  color: "#d9a441", name: "Stations-service" },
    charging: {  color: "#5cc28f", name: "Bornes de recharge" },
    parking: {  color: "#3b8cff", name: "Parkings" },
    rest: {  color: "#5cc28f", name: "Aires de repos" },
    toilets: {  color: "#9aa0a8", name: "Toilettes" },
    hospital: {  color: "#e9e4da", name: "Hôpitaux" },
    pharmacy: {  color: "#2fbf71", name: "Pharmacies" },
    atm: {  color: "#8d7bf0", name: "Distributeurs" },
    restaurant: {  color: "#e0784a", name: "Restaurants" },
    cafe: {  color: "#a9714b", name: "Cafés" },
    supermarket: {  color: "#39b8c4", name: "Supermarchés" },
    car_wash: {  color: "#5aa9e6", name: "Lavages" },
    car_repair: {  color: "#a8434a", name: "Garages" },
    hotel: {  color: "#7e57c2", name: "Hôtels" },
    camping: {  color: "#7cb342", name: "Campings" },
    bakery: {  color: "#f2c14e", name: "Boulangeries" },
    bank: {  color: "#5c6bc0", name: "Banques" },
    post: {  color: "#f4d35e", name: "Postes" },
    police: {  color: "#2646a8", name: "Police" },
    attraction: {  color: "#d81b60", name: "Attractions" },
    museum: {  color: "#8d6e63", name: "Musées" },
    cinema: {  color: "#5e35b1", name: "Cinémas" },
    theme_park: {  color: "#f4511e", name: "Parcs d'attractions" },
    zoo: {  color: "#9ccc65", name: "Zoos" },
    beach: {  color: "#00acc1", name: "Plages" },
    station: {  color: "#78909c", name: "Gares" },
    airport: {  color: "#607d8b", name: "Aéroports" },
    car_rental: {  color: "#a1887f", name: "Locations de voitures" }
  };
  // Every kind by default (the owner's choice: all the places matter). They
  // come from the local SQLite base, one symbol layer, squares cached on the
  // screen; `pois:` in the card config can still list fewer.
  // The places drawn as full icons: the nearest GPS_ICON_MAX within
  // GPS_ICON_M of the car (and every camera); the others are coloured dots.
  var GPS_ICON_MAX = 25, GPS_ICON_M = 1500;
  var GPS_POI_DEFAULT = Object.keys(GPS_POI).filter(function (k) { return k !== "camera"; });
  // ----- the places of the whole map: OpenStreetMap's, in Igor's own icons -----
  // OpenFreeMap's vector tiles (OpenMapTiles schema, layer « poi »): free, no
  // key, served by a CDN and cached by the browser — one tile carries every
  // place of its square, already thinned by importance on the wide views, so
  // the map shows them all without a single request of Igor's own (Overpass
  // only answers a tap's « Fiche »). TomTom's own places are hidden then:
  // one drawing for every place, whichever map is under it.
  var GPS_PLACE_TILES = "https://tiles.openfreemap.org/planet";
  // The places' families: colour, name, the settings' switch (« Lieux »).
  var GPS_PLACE_FAM = {
    manger: { color: "#e0784a", name: "Manger et boire", key: "qm" },
    courses: { color: "#1fa5b8", name: "Commerces", key: "qc" },
    sante: { color: "#25a866", name: "Santé", key: "qs" },
    voiture: { color: "#2f6fd6", name: "Voiture", key: "qv" },
    transport: { color: "#6e8494", name: "Transports", key: "qt" },
    tourisme: { color: "#d63a7a", name: "Tourisme et culture", key: "qx" },
    nature: { color: "#4f9a3a", name: "Nature et loisirs", key: "qn" },
    hebergement: { color: "#7e57c2", name: "Hébergement", key: "qh" },
    services: { color: "#5c6bc0", name: "Services publics", key: "qa" }
  };
  // OpenMapTiles' poi subclass (else class) → [family, pictogram].
  var GPS_PLACE_OF = {"restaurant":["manger","silverware-fork-knife"],"fast_food":["manger","food"],"food_court":["manger","food"],"cafe":["manger","coffee"],"bar":["manger","glass-cocktail"],"pub":["manger","glass-mug-variant"],"beer":["manger","glass-mug-variant"],"biergarten":["manger","glass-mug-variant"],"ice_cream":["manger","ice-cream"],"bakery":["manger","baguette"],"pastry":["manger","baguette"],"confectionery":["manger","ice-cream"],"shop":["courses","shopping"],"mall":["courses","shopping"],"department_store":["courses","shopping"],"grocery":["courses","cart"],"supermarket":["courses","cart"],"convenience":["courses","cart"],"greengrocer":["courses","cart"],"clothing_store":["courses","tshirt-crew"],"clothes":["courses","tshirt-crew"],"shoes":["courses","tshirt-crew"],"alcohol_shop":["courses","bottle-wine"],"wine":["courses","bottle-wine"],"butcher":["courses","food-steak"],"books":["courses","book-open-variant"],"library_shop":["courses","book-open-variant"],"florist":["courses","flower"],"garden_centre":["courses","flower"],"hairdresser":["courses","content-cut"],"beauty":["courses","content-cut"],"bicycle":["courses","bicycle"],"music":["courses","music"],"laundry":["courses","washing-machine"],"dry_cleaning":["courses","washing-machine"],"hospital":["sante","hospital-box"],"clinic":["sante","hospital-box"],"pharmacy":["sante","pill"],"chemist":["sante","pill"],"doctors":["sante","stethoscope"],"doctor":["sante","stethoscope"],"dentist":["sante","tooth"],"veterinary":["sante","paw"],"parking":["voiture","parking"],"car":["voiture","car"],"car_repair":["voiture","car-wrench"],"car_wash":["voiture","car-wash"],"charging_station":["voiture","ev-station"],"car_rental":["voiture","car-key"],"car_parts":["voiture","car-wrench"],"tyres":["voiture","car-wrench"],"railway":["transport","train"],"station":["transport","train"],"halt":["transport","train"],"bus":["transport","bus"],"bus_station":["transport","bus"],"bus_stop":["transport","bus"],"aerialway":["transport","gondola"],"airport":["transport","airplane"],"aerodrome":["transport","airplane"],"harbor":["transport","ferry"],"ferry_terminal":["transport","ferry"],"subway":["transport","subway-variant"],"tram_stop":["transport","tram"],"bicycle_rental":["transport","bicycle"],"attraction":["tourisme","star"],"viewpoint":["tourisme","binoculars"],"museum":["tourisme","bank"],"art_gallery":["tourisme","image-frame"],"gallery":["tourisme","image-frame"],"castle":["tourisme","castle"],"monument":["tourisme","pillar"],"memorial":["tourisme","pillar"],"ruins":["tourisme","pillar"],"archaeological_site":["tourisme","pillar"],"theatre":["tourisme","drama-masks"],"cinema":["tourisme","movie-open"],"zoo":["tourisme","paw"],"aquarium":["tourisme","paw"],"theme_park":["tourisme","ferris-wheel"],"artwork":["tourisme","palette"],"arts_centre":["tourisme","palette"],"information":["tourisme","information-variant"],"music_venue":["tourisme","music"],"park":["nature","tree"],"garden":["nature","flower"],"nature_reserve":["nature","tree"],"campsite":["nature","tent"],"camp_site":["nature","tent"],"caravan_site":["nature","tent"],"picnic_site":["nature","table-picnic"],"playground":["nature","seesaw"],"swimming":["nature","swim"],"swimming_pool":["nature","swim"],"water_park":["nature","pool"],"golf":["nature","golf"],"stadium":["nature","soccer-field"],"sports_centre":["nature","soccer-field"],"pitch":["nature","soccer-field"],"beach":["nature","beach"],"dog_park":["nature","dog"],"lodging":["hebergement","bed"],"hotel":["hebergement","bed"],"hostel":["hebergement","bed"],"guest_house":["hebergement","bed"],"motel":["hebergement","bed"],"apartment":["hebergement","bed"],"chalet":["hebergement","bed"],"bank":["services","piggy-bank"],"atm":["services","cash"],"post":["services","email"],"post_office":["services","email"],"police":["services","police-badge"],"fire_station":["services","fire-truck"],"town_hall":["services","office-building"],"townhall":["services","office-building"],"library":["services","library"],"school":["services","school"],"college":["services","school"],"university":["services","school"],"kindergarten":["services","human-child"],"place_of_worship":["services","church"],"cemetery":["services","grave-stone"],"grave_yard":["services","grave-stone"],"toilets":["services","toilet"],"drinking_water":["services","water"],"water_point":["services","water"],"spring":["nature","water"],"shelter":["nature","tent"],"alpine_hut":["hebergement","tent"],"wilderness_hut":["nature","tent"],"recycling":["services","recycle"]};
  // The pictograms: Material Design Icons (Apache 2.0, Pictogrammers), 24×24 paths.
  var GPS_PLACE_SVG = {
    "airplane": "M20.56 3.91C21.15 4.5 21.15 5.45 20.56 6.03L16.67 9.92L18.79 19.11L17.38 20.53L13.5 13.1L9.6 17L9.96 19.47L8.89 20.53L7.13 17.35L3.94 15.58L5 14.5L7.5 14.87L11.37 11L3.94 7.09L5.36 5.68L14.55 7.8L18.44 3.91C19 3.33 20 3.33 20.56 3.91Z",
    "baguette": "M5 22C3.68 22 3.15 19.64 3.04 18.7A5.56 5.56 0 0 1 3.36 16A2.5 2.5 0 0 1 5.23 14.38C6.4 14.18 7.23 14.88 8.29 15.12A1.21 1.21 0 0 0 9.85 13.75C9.41 12.03 6.28 12 5 12C5 10.14 7.04 9.9 8.5 10.04A10.8 10.8 0 0 1 11.04 10.6C11.54 10.77 12.12 11.2 12.67 11.16C13.5 11.09 13.67 10.23 13.31 9.6C12.44 8.12 9.97 8 8.5 8C8.5 6 10.23 5.62 11.89 5.92A11.58 11.58 0 0 1 14.38 6.71C14.89 6.93 15.5 7.35 16.06 7.16C17.5 6.72 16 5.18 15.36 4.81A6.6 6.6 0 0 0 13.94 4.23C13.4 4.07 12.74 4.13 13.23 3.5A5.13 5.13 0 0 1 15.96 2.26C17.85 1.82 20.46 1.74 20.92 4.12A5.3 5.3 0 0 1 20.07 7.7A38.96 38.96 0 0 1 13.22 16.33A36.6 36.6 0 0 1 8.62 20.32C7.62 21.04 6.3 22 5 22Z",
    "bank": "M11.5,1L2,6V8H21V6M16,10V17H19V10M2,22H21V19H2M10,10V17H13V10M4,10V17H7V10H4Z",
    "beach": "M15,18.54C17.13,18.21 19.5,18 22,18V22H5C5,21.35 8.2,19.86 13,18.9V12.4C12.16,12.65 11.45,13.21 11,13.95C10.39,12.93 9.27,12.25 8,12.25C6.73,12.25 5.61,12.93 5,13.95C5.03,10.37 8.5,7.43 13,7.04V7A1,1 0 0,1 14,6A1,1 0 0,1 15,7V7.04C19.5,7.43 22.96,10.37 23,13.95C22.39,12.93 21.27,12.25 20,12.25C18.73,12.25 17.61,12.93 17,13.95C16.55,13.21 15.84,12.65 15,12.39V18.54M7,2A5,5 0 0,1 2,7V2H7Z",
    "bed": "M19,7H11V14H3V5H1V20H3V17H21V20H23V11A4,4 0 0,0 19,7M7,13A3,3 0 0,0 10,10A3,3 0 0,0 7,7A3,3 0 0,0 4,10A3,3 0 0,0 7,13Z",
    "bicycle": "M19 10C18.44 10 17.91 10.11 17.41 10.28L14.46 4.5H11V6H13.54L14.42 7.72L12 13.13L10.23 8.95C10.5 8.85 10.74 8.58 10.74 8.25C10.74 7.84 10.41 7.5 10 7.5H8C7.58 7.5 7.24 7.84 7.24 8.25S7.58 9 8 9H8.61L10.86 14.25H9.92C9.56 11.85 7.5 10 5 10C2.24 10 0 12.24 0 15S2.24 20 5 20C7.5 20 9.56 18.15 9.92 15.75H12.5L15.29 9.43L16.08 10.96C14.82 11.87 14 13.34 14 15C14 17.76 16.24 20 19 20S24 17.76 24 15 21.76 10 19 10M5 18.5C3.07 18.5 1.5 16.93 1.5 15S3.07 11.5 5 11.5C6.67 11.5 8.07 12.68 8.41 14.25H4V15.75H8.41C8.07 17.32 6.67 18.5 5 18.5M19 18.5C17.07 18.5 15.5 16.93 15.5 15C15.5 13.92 16 12.97 16.77 12.33L18.57 15.85L19.89 15.13L18.1 11.63C18.39 11.56 18.69 11.5 19 11.5C20.93 11.5 22.5 13.07 22.5 15S20.93 18.5 19 18.5Z",
    "binoculars": "M11,6H13V13H11V6M9,20A1,1 0 0,1 8,21H5A1,1 0 0,1 4,20V15L6,6H10V13A1,1 0 0,1 9,14V20M10,5H7V3H10V5M15,20V14A1,1 0 0,1 14,13V6H18L20,15V20A1,1 0 0,1 19,21H16A1,1 0 0,1 15,20M14,5V3H17V5H14Z",
    "book-open-variant": "M12 21.5C10.65 20.65 8.2 20 6.5 20C4.85 20 3.15 20.3 1.75 21.05C1.65 21.1 1.6 21.1 1.5 21.1C1.25 21.1 1 20.85 1 20.6V6C1.6 5.55 2.25 5.25 3 5C4.11 4.65 5.33 4.5 6.5 4.5C8.45 4.5 10.55 4.9 12 6C13.45 4.9 15.55 4.5 17.5 4.5C18.67 4.5 19.89 4.65 21 5C21.75 5.25 22.4 5.55 23 6V20.6C23 20.85 22.75 21.1 22.5 21.1C22.4 21.1 22.35 21.1 22.25 21.05C20.85 20.3 19.15 20 17.5 20C15.8 20 13.35 20.65 12 21.5M12 8V19.5C13.35 18.65 15.8 18 17.5 18C18.7 18 19.9 18.15 21 18.5V7C19.9 6.65 18.7 6.5 17.5 6.5C15.8 6.5 13.35 7.15 12 8M13 11.5C14.11 10.82 15.6 10.5 17.5 10.5C18.41 10.5 19.26 10.59 20 10.78V9.23C19.13 9.08 18.29 9 17.5 9C15.73 9 14.23 9.28 13 9.84V11.5M17.5 11.67C15.79 11.67 14.29 11.93 13 12.46V14.15C14.11 13.5 15.6 13.16 17.5 13.16C18.54 13.16 19.38 13.24 20 13.4V11.9C19.13 11.74 18.29 11.67 17.5 11.67M20 14.57C19.13 14.41 18.29 14.33 17.5 14.33C15.67 14.33 14.17 14.6 13 15.13V16.82C14.11 16.16 15.6 15.83 17.5 15.83C18.54 15.83 19.38 15.91 20 16.07V14.57Z",
    "bottle-wine": "M10,22A1,1 0 0,1 9,21V11C9,9 10,7.25 11,7V2.5A0.5,0.5 0 0,1 11.5,2H12.5A0.5,0.5 0 0,1 13,2.5V7C14,7.25 15,9 15,11V21A1,1 0 0,1 14,22H10Z",
    "bus": "M18,11H6V6H18M16.5,17A1.5,1.5 0 0,1 15,15.5A1.5,1.5 0 0,1 16.5,14A1.5,1.5 0 0,1 18,15.5A1.5,1.5 0 0,1 16.5,17M7.5,17A1.5,1.5 0 0,1 6,15.5A1.5,1.5 0 0,1 7.5,14A1.5,1.5 0 0,1 9,15.5A1.5,1.5 0 0,1 7.5,17M4,16C4,16.88 4.39,17.67 5,18.22V20A1,1 0 0,0 6,21H7A1,1 0 0,0 8,20V19H16V20A1,1 0 0,0 17,21H18A1,1 0 0,0 19,20V18.22C19.61,17.67 20,16.88 20,16V6C20,2.5 16.42,2 12,2C7.58,2 4,2.5 4,6V16Z",
    "car": "M5,11L6.5,6.5H17.5L19,11M17.5,16A1.5,1.5 0 0,1 16,14.5A1.5,1.5 0 0,1 17.5,13A1.5,1.5 0 0,1 19,14.5A1.5,1.5 0 0,1 17.5,16M6.5,16A1.5,1.5 0 0,1 5,14.5A1.5,1.5 0 0,1 6.5,13A1.5,1.5 0 0,1 8,14.5A1.5,1.5 0 0,1 6.5,16M18.92,6C18.72,5.42 18.16,5 17.5,5H6.5C5.84,5 5.28,5.42 5.08,6L3,12V20A1,1 0 0,0 4,21H5A1,1 0 0,0 6,20V19H18V20A1,1 0 0,0 19,21H20A1,1 0 0,0 21,20V12L18.92,6Z",
    "car-key": "M9 0C7.3 0 6 1.3 6 3S7.3 6 9 6C10.3 6 11.4 5.2 11.8 4H14V6H16V4H18V2H11.8C11.4 .8 10.3 0 9 0M9 2C9.6 2 10 2.4 10 3S9.6 4 9 4 8 3.6 8 3 8.4 2 9 2M6.5 8C5.8 8 5.3 8.4 5.1 9L3 15V23C3 23.6 3.4 24 4 24H5C5.6 24 6 23.6 6 23V22H18V23C18 23.6 18.4 24 19 24H20C20.6 24 21 23.6 21 23V15L18.9 9C18.7 8.4 18.1 8 17.5 8H6.5M6.5 9.5H17.5L19 14H5L6.5 9.5M6.5 16C7.3 16 8 16.7 8 17.5S7.3 19 6.5 19 5 18.3 5 17.5 5.7 16 6.5 16M17.5 16C18.3 16 19 16.7 19 17.5S18.3 19 17.5 19 16 18.3 16 17.5 16.7 16 17.5 16Z",
    "car-wash": "M5,13L6.5,8.5H17.5L19,13M17.5,18A1.5,1.5 0 0,1 16,16.5A1.5,1.5 0 0,1 17.5,15A1.5,1.5 0 0,1 19,16.5A1.5,1.5 0 0,1 17.5,18M6.5,18A1.5,1.5 0 0,1 5,16.5A1.5,1.5 0 0,1 6.5,15A1.5,1.5 0 0,1 8,16.5A1.5,1.5 0 0,1 6.5,18M18.92,8C18.72,7.42 18.16,7 17.5,7H6.5C5.84,7 5.28,7.42 5.08,8L3,14V22A1,1 0 0,0 4,23H5A1,1 0 0,0 6,22V21H18V22A1,1 0 0,0 19,23H20A1,1 0 0,0 21,22V14M7,5A1.5,1.5 0 0,0 8.5,3.5C8.5,2.5 7,0.8 7,0.8C7,0.8 5.5,2.5 5.5,3.5A1.5,1.5 0 0,0 7,5M12,5A1.5,1.5 0 0,0 13.5,3.5C13.5,2.5 12,0.8 12,0.8C12,0.8 10.5,2.5 10.5,3.5A1.5,1.5 0 0,0 12,5M17,5A1.5,1.5 0 0,0 18.5,3.5C18.5,2.5 17,0.8 17,0.8C17,0.8 15.5,2.5 15.5,3.5A1.5,1.5 0 0,0 17,5Z",
    "car-wrench": "M20.96 16.45C20.97 16.3 21 16.15 21 16V16.5L20.96 16.45M11 16C11 16.71 11.15 17.39 11.42 18H6V19C6 19.55 5.55 20 5 20H4C3.45 20 3 19.55 3 19V11L5.08 5C5.28 4.42 5.84 4 6.5 4H17.5C18.16 4 18.72 4.42 18.92 5L21 11V16C21 13.24 18.76 11 16 11S11 13.24 11 16M8 13.5C8 12.67 7.33 12 6.5 12S5 12.67 5 13.5 5.67 15 6.5 15 8 14.33 8 13.5M19 10L17.5 5.5H6.5L5 10H19M22.87 21.19L18.76 17.08C19.17 16.04 18.94 14.82 18.08 13.97C17.18 13.06 15.83 12.88 14.74 13.38L16.68 15.32L15.33 16.68L13.34 14.73C12.8 15.82 13.05 17.17 13.93 18.08C14.79 18.94 16 19.16 17.05 18.76L21.16 22.86C21.34 23.05 21.61 23.05 21.79 22.86L22.83 21.83C23.05 21.65 23.05 21.33 22.87 21.19Z",
    "cart": "M17,18C15.89,18 15,18.89 15,20A2,2 0 0,0 17,22A2,2 0 0,0 19,20C19,18.89 18.1,18 17,18M1,2V4H3L6.6,11.59L5.24,14.04C5.09,14.32 5,14.65 5,15A2,2 0 0,0 7,17H19V15H7.42A0.25,0.25 0 0,1 7.17,14.75C7.17,14.7 7.18,14.66 7.2,14.63L8.1,13H15.55C16.3,13 16.96,12.58 17.3,11.97L20.88,5.5C20.95,5.34 21,5.17 21,5A1,1 0 0,0 20,4H5.21L4.27,2M7,18C5.89,18 5,18.89 5,20A2,2 0 0,0 7,22A2,2 0 0,0 9,20C9,18.89 8.1,18 7,18Z",
    "cash": "M3,6H21V18H3V6M12,9A3,3 0 0,1 15,12A3,3 0 0,1 12,15A3,3 0 0,1 9,12A3,3 0 0,1 12,9M7,8A2,2 0 0,1 5,10V14A2,2 0 0,1 7,16H17A2,2 0 0,1 19,14V10A2,2 0 0,1 17,8H7Z",
    "castle": "M2,13H4V15H6V13H8V15H10V13H12V15H14V10L17,7V1H19L23,3L19,5V7L22,10V22H11V19A2,2 0 0,0 9,17A2,2 0 0,0 7,19V22H2V13M18,10C17.45,10 17,10.54 17,11.2V13H19V11.2C19,10.54 18.55,10 18,10Z",
    "church": "M18 12.22V9L13 6.5V5H15V3H13V1H11V3H9V5H11V6.5L6 9V12.22L2 14V22H10V19C10 17.9 10.9 17 12 17S14 17.9 14 19V22H22V14L18 12.22M12 13.5C11.17 13.5 10.5 12.83 10.5 12S11.17 10.5 12 10.5 13.5 11.17 13.5 12 12.83 13.5 12 13.5Z",
    "coffee": "M2,21H20V19H2M20,8H18V5H20M20,3H4V13A4,4 0 0,0 8,17H14A4,4 0 0,0 18,13V10H20A2,2 0 0,0 22,8V5C22,3.89 21.1,3 20,3Z",
    "content-cut": "M19,3L13,9L15,11L22,4V3M12,12.5A0.5,0.5 0 0,1 11.5,12A0.5,0.5 0 0,1 12,11.5A0.5,0.5 0 0,1 12.5,12A0.5,0.5 0 0,1 12,12.5M6,20A2,2 0 0,1 4,18C4,16.89 4.9,16 6,16A2,2 0 0,1 8,18C8,19.11 7.1,20 6,20M6,8A2,2 0 0,1 4,6C4,4.89 4.9,4 6,4A2,2 0 0,1 8,6C8,7.11 7.1,8 6,8M9.64,7.64C9.87,7.14 10,6.59 10,6A4,4 0 0,0 6,2A4,4 0 0,0 2,6A4,4 0 0,0 6,10C6.59,10 7.14,9.87 7.64,9.64L10,12L7.64,14.36C7.14,14.13 6.59,14 6,14A4,4 0 0,0 2,18A4,4 0 0,0 6,22A4,4 0 0,0 10,18C10,17.41 9.87,16.86 9.64,16.36L12,14L19,21H22V20L9.64,7.64Z",
    "dog": "M18,4C16.29,4 15.25,4.33 14.65,4.61C13.88,4.23 13,4 12,4C11,4 10.12,4.23 9.35,4.61C8.75,4.33 7.71,4 6,4C3,4 1,12 1,14C1,14.83 2.32,15.59 4.14,15.9C4.78,18.14 7.8,19.85 11.5,20V15.72C10.91,15.35 10,14.68 10,14C10,13 12,13 12,13C12,13 14,13 14,14C14,14.68 13.09,15.35 12.5,15.72V20C16.2,19.85 19.22,18.14 19.86,15.9C21.68,15.59 23,14.83 23,14C23,12 21,4 18,4M4.15,13.87C3.65,13.75 3.26,13.61 3,13.5C3.25,10.73 5.2,6.4 6.05,6C6.59,6 7,6.06 7.37,6.11C5.27,8.42 4.44,12.04 4.15,13.87M9,12A1,1 0 0,1 8,11C8,10.46 8.45,10 9,10A1,1 0 0,1 10,11C10,11.56 9.55,12 9,12M15,12A1,1 0 0,1 14,11C14,10.46 14.45,10 15,10A1,1 0 0,1 16,11C16,11.56 15.55,12 15,12M19.85,13.87C19.56,12.04 18.73,8.42 16.63,6.11C17,6.06 17.41,6 17.95,6C18.8,6.4 20.75,10.73 21,13.5C20.75,13.61 20.36,13.75 19.85,13.87Z",
    "drama-masks": "M8.11,19.45C5.94,18.65 4.22,16.78 3.71,14.35L2.05,6.54C1.81,5.46 2.5,4.4 3.58,4.17L13.35,2.1L13.38,2.09C14.45,1.88 15.5,2.57 15.72,3.63L16.07,5.3L20.42,6.23H20.45C21.5,6.47 22.18,7.53 21.96,8.59L20.3,16.41C19.5,20.18 15.78,22.6 12,21.79C10.42,21.46 9.08,20.61 8.11,19.45V19.45M20,8.18L10.23,6.1L8.57,13.92V13.95C8,16.63 9.73,19.27 12.42,19.84C15.11,20.41 17.77,18.69 18.34,16L20,8.18M16,16.5C15.37,17.57 14.11,18.16 12.83,17.89C11.56,17.62 10.65,16.57 10.5,15.34L16,16.5M8.47,5.17L4,6.13L5.66,13.94L5.67,13.97C5.82,14.68 6.12,15.32 6.53,15.87C6.43,15.1 6.45,14.3 6.62,13.5L7.05,11.5C6.6,11.42 6.21,11.17 6,10.81C6.06,10.2 6.56,9.66 7.25,9.5C7.33,9.5 7.4,9.5 7.5,9.5L8.28,5.69C8.32,5.5 8.38,5.33 8.47,5.17M15.03,12.23C15.35,11.7 16.03,11.42 16.72,11.57C17.41,11.71 17.91,12.24 18,12.86C17.67,13.38 17,13.66 16.3,13.5C15.61,13.37 15.11,12.84 15.03,12.23M10.15,11.19C10.47,10.66 11.14,10.38 11.83,10.53C12.5,10.67 13.03,11.21 13.11,11.82C12.78,12.34 12.11,12.63 11.42,12.5C10.73,12.33 10.23,11.8 10.15,11.19M11.97,4.43L13.93,4.85L13.77,4.05L11.97,4.43Z",
    "email": "M20,8L12,13L4,8V6L12,11L20,6M20,4H4C2.89,4 2,4.89 2,6V18A2,2 0 0,0 4,20H20A2,2 0 0,0 22,18V6C22,4.89 21.1,4 20,4Z",
    "ev-station": "M19.77,7.23L19.78,7.22L16.06,3.5L15,4.56L17.11,6.67C16.17,7.03 15.5,7.93 15.5,9A2.5,2.5 0 0,0 18,11.5C18.36,11.5 18.69,11.42 19,11.29V18.5A1,1 0 0,1 18,19.5A1,1 0 0,1 17,18.5V14A2,2 0 0,0 15,12H14V5A2,2 0 0,0 12,3H6A2,2 0 0,0 4,5V21H14V13.5H15.5V18.5A2.5,2.5 0 0,0 18,21A2.5,2.5 0 0,0 20.5,18.5V9C20.5,8.31 20.22,7.68 19.77,7.23M18,10A1,1 0 0,1 17,9A1,1 0 0,1 18,8A1,1 0 0,1 19,9A1,1 0 0,1 18,10M8,18V13.5H6L10,6V11H12L8,18Z",
    "ferris-wheel": "M12,19C12.86,19 13.59,19.54 13.87,20.29C14.42,20.17 14.95,20 15.46,19.77L13.7,15.62C13.18,15.87 12.61,16 12,16C11.39,16 10.82,15.87 10.3,15.62L8.54,19.77C9.05,20 9.58,20.17 10.13,20.29C10.41,19.54 11.14,19 12,19M18.25,17.76C18,17.42 17.81,17 17.81,16.5C17.81,15.41 18.71,14.5 19.81,14.5L20.12,14.53C20.37,13.73 20.5,12.88 20.5,12C20.5,11.12 20.37,10.27 20.12,9.5H19.81C18.7,9.5 17.81,8.61 17.81,7.5C17.81,7 17.97,6.59 18.25,6.24C17.1,5 15.59,4.09 13.87,3.71C13.59,4.46 12.86,5 12,5C11.14,5 10.41,4.46 10.13,3.71C8.41,4.09 6.9,5 5.75,6.24C6.03,6.59 6.2,7.03 6.2,7.5C6.2,8.61 5.3,9.5 4.2,9.5H3.88C3.63,10.28 3.5,11.12 3.5,12C3.5,12.89 3.64,13.74 3.89,14.55L4.2,14.5C5.31,14.5 6.2,15.42 6.2,16.5C6.2,17 6.04,17.43 5.76,17.77C6.08,18.12 6.44,18.44 6.81,18.73L8.71,14.27C8.26,13.62 8,12.84 8,12A4,4 0 0,1 12,8A4,4 0 0,1 16,12C16,12.84 15.74,13.62 15.29,14.27L17.19,18.73C17.57,18.44 17.92,18.11 18.25,17.76M12,23C11,23 10.16,22.26 10,21.29C9.37,21.16 8.75,20.95 8.15,20.69L7.17,23H5L6.41,19.68C5.88,19.3 5.39,18.86 4.96,18.37C4.72,18.47 4.47,18.5 4.2,18.5A2,2 0 0,1 2.2,16.5C2.2,15.88 2.5,15.32 2.97,14.95C2.66,14 2.5,13.03 2.5,12C2.5,11 2.66,10 2.96,9.08C2.5,8.71 2.2,8.15 2.2,7.5C2.2,6.41 3.09,5.5 4.2,5.5C4.46,5.5 4.71,5.56 4.93,5.65C6.25,4.18 8,3.13 10,2.71C10.16,1.74 11,1 12,1C13,1 13.84,1.74 14,2.71C16,3.13 17.74,4.18 19.06,5.64C19.29,5.55 19.54,5.5 19.81,5.5A2,2 0 0,1 21.81,7.5C21.81,8.14 21.5,8.71 21.04,9.07C21.34,10 21.5,11 21.5,12C21.5,13 21.34,14 21.04,14.93C21.5,15.3 21.81,15.87 21.81,16.5C21.81,17.62 20.92,18.5 19.81,18.5C19.54,18.5 19.29,18.46 19.05,18.36C18.61,18.85 18.12,19.29 17.59,19.68L19,23H16.83L15.85,20.69C15.25,20.95 14.63,21.16 14,21.29C13.84,22.26 13,23 12,23Z",
    "ferry": "M6,6H18V9.96L12,8L6,9.96M3.94,19H4C5.6,19 7,18.12 8,17C9,18.12 10.4,19 12,19C13.6,19 15,18.12 16,17C17,18.12 18.4,19 20,19H20.05L21.95,12.31C22.03,12.06 22,11.78 21.89,11.54C21.76,11.3 21.55,11.12 21.29,11.04L20,10.62V6C20,4.89 19.1,4 18,4H15V1H9V4H6A2,2 0 0,0 4,6V10.62L2.71,11.04C2.45,11.12 2.24,11.3 2.11,11.54C2,11.78 1.97,12.06 2.05,12.31M20,21C18.61,21 17.22,20.53 16,19.67C13.56,21.38 10.44,21.38 8,19.67C6.78,20.53 5.39,21 4,21H2V23H4C5.37,23 6.74,22.65 8,22C10.5,23.3 13.5,23.3 16,22C17.26,22.65 18.62,23 20,23H22V21H20Z",
    "fire-truck": "M17.04,2C16.85,2 16.66,2.04 16.5,2.14L5.59,8.5H9.55L17.5,3.86C18,3.58 18.13,2.97 17.85,2.5C17.68,2.2 17.38,2 17.04,2M16,8V10H3A2,2 0 0,0 1,12H2V15H1V19H3A3,3 0 0,0 6,22A3,3 0 0,0 9,19H15A3,3 0 0,0 18,22A3,3 0 0,0 21,19H23V12.5L19.5,8H16M18,9.5H19L21.5,12.5V13.5H18V9.5M4,12H7V15H4V12M9,12H12V15H9V12M14,12H16V15H14V12M6,17.5A1.5,1.5 0 0,1 7.5,19A1.5,1.5 0 0,1 6,20.5A1.5,1.5 0 0,1 4.5,19A1.5,1.5 0 0,1 6,17.5M18,17.5A1.5,1.5 0 0,1 19.5,19A1.5,1.5 0 0,1 18,20.5A1.5,1.5 0 0,1 16.5,19A1.5,1.5 0 0,1 18,17.5Z",
    "flower": "M3,13A9,9 0 0,0 12,22C12,17 7.97,13 3,13M12,5.5A2.5,2.5 0 0,1 14.5,8A2.5,2.5 0 0,1 12,10.5A2.5,2.5 0 0,1 9.5,8A2.5,2.5 0 0,1 12,5.5M5.6,10.25A2.5,2.5 0 0,0 8.1,12.75C8.63,12.75 9.12,12.58 9.5,12.31C9.5,12.37 9.5,12.43 9.5,12.5A2.5,2.5 0 0,0 12,15A2.5,2.5 0 0,0 14.5,12.5C14.5,12.43 14.5,12.37 14.5,12.31C14.88,12.58 15.37,12.75 15.9,12.75C17.28,12.75 18.4,11.63 18.4,10.25C18.4,9.25 17.81,8.4 16.97,8C17.81,7.6 18.4,6.74 18.4,5.75C18.4,4.37 17.28,3.25 15.9,3.25C15.37,3.25 14.88,3.41 14.5,3.69C14.5,3.63 14.5,3.56 14.5,3.5A2.5,2.5 0 0,0 12,1A2.5,2.5 0 0,0 9.5,3.5C9.5,3.56 9.5,3.63 9.5,3.69C9.12,3.41 8.63,3.25 8.1,3.25A2.5,2.5 0 0,0 5.6,5.75C5.6,6.74 6.19,7.6 7.03,8C6.19,8.4 5.6,9.25 5.6,10.25M12,22A9,9 0 0,0 21,13C16,13 12,17 12,22Z",
    "food": "M18.06 23H19.72C20.56 23 21.25 22.35 21.35 21.53L23 5.05H18V1H16.03V5.05H11.06L11.36 7.39C13.07 7.86 14.67 8.71 15.63 9.65C17.07 11.07 18.06 12.54 18.06 14.94V23M1 22V21H16.03V22C16.03 22.54 15.58 23 15 23H2C1.45 23 1 22.54 1 22M16.03 15C16.03 7 1 7 1 15H16.03M1 17H16V19H1V17Z",
    "food-steak": "M11.9 2C8 2 4.9 5.4 5 9.3C5.1 11.9 6.6 14.1 8.7 15.2C10.1 15.9 11 17.3 11 18.8V19C11 20.7 12.3 22 14 22C18 22 19 17 19 9C19 9 19 2 11.9 2M14 20C13.4 20 13 19.6 13 19V18.8C13 16.6 11.7 14.5 9.7 13.4C8.1 12.6 7.1 11 7 9.2C7 7.9 7.5 6.5 8.4 5.5C9.3 4.5 10.6 4 11.8 4C16.7 4 17 8.2 17 9C17 18.9 15.3 20 14 20M15.8 7.6L8.3 10.3C8.1 10 8 9.6 8 9.1C8 8.4 8.2 7.8 8.5 7.1L13.7 5.2C14.9 5.8 15.5 6.7 15.8 7.6M12.9 15.1L15.7 14.1C15.6 15.6 15.3 16.7 15.1 17.4L13.8 17.9C13.8 16.9 13.5 16 12.9 15.1M16 9.2C16 10.4 16 11.5 15.9 12.4L11.9 13.9C11.4 13.4 10.8 12.9 10.1 12.6C9.7 12.4 9.3 12.1 9 11.8L16 9.2Z",
    "gas-station": "M18,10A1,1 0 0,1 17,9A1,1 0 0,1 18,8A1,1 0 0,1 19,9A1,1 0 0,1 18,10M12,10H6V5H12M19.77,7.23L19.78,7.22L16.06,3.5L15,4.56L17.11,6.67C16.17,7 15.5,7.93 15.5,9A2.5,2.5 0 0,0 18,11.5C18.36,11.5 18.69,11.42 19,11.29V18.5A1,1 0 0,1 18,19.5A1,1 0 0,1 17,18.5V14C17,12.89 16.1,12 15,12H14V5C14,3.89 13.1,3 12,3H6C4.89,3 4,3.89 4,5V21H14V13.5H15.5V18.5A2.5,2.5 0 0,0 18,21A2.5,2.5 0 0,0 20.5,18.5V9C20.5,8.31 20.22,7.68 19.77,7.23Z",
    "glass-cocktail": "M7.5,7L5.5,5H18.5L16.5,7M11,13V19H6V21H18V19H13V13L21,5V3H3V5L11,13Z",
    "glass-mug-variant": "M9.5 3C7.56 3 5.85 4.24 5.23 6.08C3.36 6.44 2 8.09 2 10C2 12.21 3.79 14 6 14V22H17V20H20C20.55 20 21 19.55 21 19V11C21 10.45 20.55 10 20 10H18V8C18 5.79 16.21 4 14 4H12.32C11.5 3.35 10.53 3 9.5 3M9.5 5C10.29 5 11.03 5.37 11.5 6H14C15.11 6 16 6.9 16 8H12C10 8 9.32 9.13 8.5 10.63C7.68 12.13 6 12 6 12C4.89 12 4 11.11 4 10C4 8.9 4.89 8 6 8H7V7.5C7 6.12 8.12 5 9.5 5M17 12H19V18H17Z",
    "golf": "M19.5,18A1.5,1.5 0 0,1 21,19.5A1.5,1.5 0 0,1 19.5,21A1.5,1.5 0 0,1 18,19.5A1.5,1.5 0 0,1 19.5,18M17,5.92L11,9V18.03C13.84,18.19 16,19 16,20C16,21.1 13.31,22 10,22C6.69,22 4,21.1 4,20C4,19.26 5.21,18.62 7,18.27V20H9V2L17,5.92Z",
    "gondola": "M18,10H13V7.59L22.12,6.07L21.88,4.59L16.41,5.5C16.46,5.35 16.5,5.18 16.5,5A1.5,1.5 0 0,0 15,3.5A1.5,1.5 0 0,0 13.5,5C13.5,5.35 13.63,5.68 13.84,5.93L13,6.07V5H11V6.41L10.41,6.5C10.46,6.35 10.5,6.18 10.5,6A1.5,1.5 0 0,0 9,4.5A1.5,1.5 0 0,0 7.5,6C7.5,6.36 7.63,6.68 7.83,6.93L1.88,7.93L2.12,9.41L11,7.93V10H6C4.89,10 4,10.9 4,12V18A2,2 0 0,0 6,20H18A2,2 0 0,0 20,18V12A2,2 0 0,0 18,10M6,12H8.25V16H6V12M9.75,16V12H14.25V16H9.75M18,16H15.75V12H18V16Z",
    "grave-stone": "M10,2H14C17.31,2 19,4.69 19,8V18.66C16.88,17.63 15.07,17 12,17C8.93,17 7.12,17.63 5,18.66V8C5,4.69 6.69,2 10,2M8,8V9.5H16V8H8M9,12V13.5H15V12H9M3,22V21.31C5.66,19.62 13.23,15.84 21,21.25V22H3Z",
    "hospital-box": "M18,14H14V18H10V14H6V10H10V6H14V10H18M19,3H5C3.89,3 3,3.89 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5C21,3.89 20.1,3 19,3Z",
    "human-child": "M12,2A3,3 0 0,1 15,5A3,3 0 0,1 12,8A3,3 0 0,1 9,5A3,3 0 0,1 12,2M11,22H8V16H6V9H18V16H16V22H13V18H11V22Z",
    "ice-cream": "M17.5 6.05C17.25 3.22 14.89 1 12 1S6.75 3.22 6.5 6.05C5.09 6.28 4 7.5 4 9C4 10.66 5.34 12 7 12L12 22L17 12C18.66 12 20 10.66 20 9C20 7.5 18.91 6.28 17.5 6.05M12 17.53L8.89 11.31C8.95 11.26 9 11.21 9.08 11.16C9.93 11.69 10.93 12 12 12S14.07 11.69 14.92 11.16C15 11.21 15.05 11.26 15.11 11.31L12 17.53Z",
    "image-frame": "M10,14.29L6.5,19H17.46L14.75,15.46L12.78,17.8L10,14.29M5,21V7H18.96V21H5M12,2.4L14.61,5.03H9.37L12,2.4M5,5.03C4.5,5.03 4,5.22 3.61,5.61C3.2,6 3,6.46 3,7V21C3,21.5 3.2,22 3.61,22.39C4,22.8 4.5,23 5,23H18.96C19.5,23 19.96,22.8 20.37,22.39C20.77,22 21,21.5 21,21V7C21,6.46 20.77,6 20.37,5.61C19.96,5.22 19.5,5.03 18.96,5.03H16L12,1L7.96,5.03H5Z",
    "information-variant": "M13.5,4A1.5,1.5 0 0,0 12,5.5A1.5,1.5 0 0,0 13.5,7A1.5,1.5 0 0,0 15,5.5A1.5,1.5 0 0,0 13.5,4M13.14,8.77C11.95,8.87 8.7,11.46 8.7,11.46C8.5,11.61 8.56,11.6 8.72,11.88C8.88,12.15 8.86,12.17 9.05,12.04C9.25,11.91 9.58,11.7 10.13,11.36C12.25,10 10.47,13.14 9.56,18.43C9.2,21.05 11.56,19.7 12.17,19.3C12.77,18.91 14.38,17.8 14.54,17.69C14.76,17.54 14.6,17.42 14.43,17.17C14.31,17 14.19,17.12 14.19,17.12C13.54,17.55 12.35,18.45 12.19,17.88C12,17.31 13.22,13.4 13.89,10.71C14,10.07 14.3,8.67 13.14,8.77Z",
    "library": "M12,8A3,3 0 0,0 15,5A3,3 0 0,0 12,2A3,3 0 0,0 9,5A3,3 0 0,0 12,8M12,11.54C9.64,9.35 6.5,8 3,8V19C6.5,19 9.64,20.35 12,22.54C14.36,20.35 17.5,19 21,19V8C17.5,8 14.36,9.35 12,11.54Z",
    "map-marker": "M12,11.5A2.5,2.5 0 0,1 9.5,9A2.5,2.5 0 0,1 12,6.5A2.5,2.5 0 0,1 14.5,9A2.5,2.5 0 0,1 12,11.5M12,2A7,7 0 0,0 5,9C5,14.25 12,22 12,22C12,22 19,14.25 19,9A7,7 0 0,0 12,2Z",
    "movie-open": "M20.84 2.18L16.91 2.96L19.65 6.5L21.62 6.1L20.84 2.18M13.97 3.54L12 3.93L14.75 7.46L16.71 7.07L13.97 3.54M9.07 4.5L7.1 4.91L9.85 8.44L11.81 8.05L9.07 4.5M4.16 5.5L3.18 5.69A2 2 0 0 0 1.61 8.04L2 10L6.9 9.03L4.16 5.5M2 10V20C2 21.11 2.9 22 4 22H20C21.11 22 22 21.11 22 20V10H2Z",
    "music": "M21,3V15.5A3.5,3.5 0 0,1 17.5,19A3.5,3.5 0 0,1 14,15.5A3.5,3.5 0 0,1 17.5,12C18.04,12 18.55,12.12 19,12.34V6.47L9,8.6V17.5A3.5,3.5 0 0,1 5.5,21A3.5,3.5 0 0,1 2,17.5A3.5,3.5 0 0,1 5.5,14C6.04,14 6.55,14.12 7,14.34V6L21,3Z",
    "office-building": "M5,3V21H11V17.5H13V21H19V3H5M7,5H9V7H7V5M11,5H13V7H11V5M15,5H17V7H15V5M7,9H9V11H7V9M11,9H13V11H11V9M15,9H17V11H15V9M7,13H9V15H7V13M11,13H13V15H11V13M15,13H17V15H15V13M7,17H9V19H7V17M15,17H17V19H15V17Z",
    "palette": "M17.5,12A1.5,1.5 0 0,1 16,10.5A1.5,1.5 0 0,1 17.5,9A1.5,1.5 0 0,1 19,10.5A1.5,1.5 0 0,1 17.5,12M14.5,8A1.5,1.5 0 0,1 13,6.5A1.5,1.5 0 0,1 14.5,5A1.5,1.5 0 0,1 16,6.5A1.5,1.5 0 0,1 14.5,8M9.5,8A1.5,1.5 0 0,1 8,6.5A1.5,1.5 0 0,1 9.5,5A1.5,1.5 0 0,1 11,6.5A1.5,1.5 0 0,1 9.5,8M6.5,12A1.5,1.5 0 0,1 5,10.5A1.5,1.5 0 0,1 6.5,9A1.5,1.5 0 0,1 8,10.5A1.5,1.5 0 0,1 6.5,12M12,3A9,9 0 0,0 3,12A9,9 0 0,0 12,21A1.5,1.5 0 0,0 13.5,19.5C13.5,19.11 13.35,18.76 13.11,18.5C12.88,18.23 12.73,17.88 12.73,17.5A1.5,1.5 0 0,1 14.23,16H16A5,5 0 0,0 21,11C21,6.58 16.97,3 12,3Z",
    "parking": "M13.2,11H10V7H13.2A2,2 0 0,1 15.2,9A2,2 0 0,1 13.2,11M13,3H6V21H10V15H13A6,6 0 0,0 19,9C19,5.68 16.31,3 13,3Z",
    "paw": "M8.35,3C9.53,2.83 10.78,4.12 11.14,5.9C11.5,7.67 10.85,9.25 9.67,9.43C8.5,9.61 7.24,8.32 6.87,6.54C6.5,4.77 7.17,3.19 8.35,3M15.5,3C16.69,3.19 17.35,4.77 17,6.54C16.62,8.32 15.37,9.61 14.19,9.43C13,9.25 12.35,7.67 12.72,5.9C13.08,4.12 14.33,2.83 15.5,3M3,7.6C4.14,7.11 5.69,8 6.5,9.55C7.26,11.13 7,12.79 5.87,13.28C4.74,13.77 3.2,12.89 2.41,11.32C1.62,9.75 1.9,8.08 3,7.6M21,7.6C22.1,8.08 22.38,9.75 21.59,11.32C20.8,12.89 19.26,13.77 18.13,13.28C17,12.79 16.74,11.13 17.5,9.55C18.31,8 19.86,7.11 21,7.6M19.33,18.38C19.37,19.32 18.65,20.36 17.79,20.75C16,21.57 13.88,19.87 11.89,19.87C9.9,19.87 7.76,21.64 6,20.75C5,20.26 4.31,18.96 4.44,17.88C4.62,16.39 6.41,15.59 7.47,14.5C8.88,13.09 9.88,10.44 11.89,10.44C13.89,10.44 14.95,13.05 16.3,14.5C17.41,15.72 19.26,16.75 19.33,18.38Z",
    "piggy-bank": "M19.83 7.5L17.56 5.23C17.63 4.81 17.74 4.42 17.88 4.08C17.96 3.9 18 3.71 18 3.5C18 2.67 17.33 2 16.5 2C14.86 2 13.41 2.79 12.5 4H7.5C4.46 4 2 6.46 2 9.5S4.5 21 4.5 21H10V19H12V21H17.5L19.18 15.41L22 14.47V7.5H19.83M13 9H8V7H13V9M16 11C15.45 11 15 10.55 15 10S15.45 9 16 9C16.55 9 17 9.45 17 10S16.55 11 16 11Z",
    "pill": "M4.22,11.29L11.29,4.22C13.64,1.88 17.43,1.88 19.78,4.22C22.12,6.56 22.12,10.36 19.78,12.71L12.71,19.78C10.36,22.12 6.56,22.12 4.22,19.78C1.88,17.43 1.88,13.64 4.22,11.29M5.64,12.71C4.59,13.75 4.24,15.24 4.6,16.57L10.59,10.59L14.83,14.83L18.36,11.29C19.93,9.73 19.93,7.2 18.36,5.64C16.8,4.07 14.27,4.07 12.71,5.64L5.64,12.71Z",
    "pillar": "M6,5H18A1,1 0 0,1 19,6A1,1 0 0,1 18,7H6A1,1 0 0,1 5,6A1,1 0 0,1 6,5M21,2V4H3V2H21M15,8H17V22H15V8M7,8H9V22H7V8M11,8H13V22H11V8Z",
    "police-badge": "M22 4L20 2C18.85 2.64 17.4 3 16 3C14.6 3 13.14 2.63 12 2C10.86 2.63 9.4 3 8 3C6.6 3 5.15 2.64 4 2L2 4C2 4 4 6 4 8S2 14 2 16C2 20 12 22 12 22S22 20 22 16C22 14 20 10 20 8S22 4 22 4M15.05 16.45L11.97 14.59L8.9 16.45L9.72 12.95L7 10.61L10.58 10.3L11.97 7L13.37 10.29L16.95 10.6L14.23 12.94L15.05 16.45Z",
    "pool": "M2,15C3.67,14.25 5.33,13.5 7,13.17V5A3,3 0 0,1 10,2C11.31,2 12.42,2.83 12.83,4H10A1,1 0 0,0 9,5V6H14V5A3,3 0 0,1 17,2C18.31,2 19.42,2.83 19.83,4H17A1,1 0 0,0 16,5V14.94C18,14.62 20,13 22,13V15C19.78,15 17.56,17 15.33,17C13.11,17 10.89,15 8.67,15C6.44,15 4.22,16 2,17V15M14,8H9V10H14V8M14,12H9V13C10.67,13.16 12.33,14.31 14,14.79V12M2,19C4.22,18 6.44,17 8.67,17C10.89,17 13.11,19 15.33,19C17.56,19 19.78,17 22,17V19C19.78,19 17.56,21 15.33,21C13.11,21 10.89,19 8.67,19C6.44,19 4.22,20 2,21V19Z",
    "recycle": "M21.82,15.42L19.32,19.75C18.83,20.61 17.92,21.06 17,21H15V23L12.5,18.5L15,14V16H17.82L15.6,12.15L19.93,9.65L21.73,12.77C22.25,13.54 22.32,14.57 21.82,15.42M9.21,3.06H14.21C15.19,3.06 16.04,3.63 16.45,4.45L17.45,6.19L19.18,5.19L16.54,9.6L11.39,9.69L13.12,8.69L11.71,6.24L9.5,10.09L5.16,7.59L6.96,4.47C7.37,3.64 8.22,3.06 9.21,3.06M5.05,19.76L2.55,15.43C2.06,14.58 2.13,13.56 2.64,12.79L3.64,11.06L1.91,10.06L7.05,10.14L9.7,14.56L7.97,13.56L6.56,16H11V21H7.4C6.47,21.07 5.55,20.61 5.05,19.76Z",
    "school": "M12,3L1,9L12,15L21,10.09V17H23V9M5,13.18V17.18L12,21L19,17.18V13.18L12,17L5,13.18Z",
    "seesaw": "M21.68 13.26L22.04 15.23L2.35 18.77L2 16.8L4.95 16.27L4.6 14.3C4.5 13.76 4.86 13.24 5.41 13.14C5.95 13.04 6.47 13.4 6.57 13.95L6.92 15.91L16.76 14.15L16.41 12.18C16.31 11.63 16.67 11.11 17.22 11C17.76 10.92 18.28 11.28 18.38 11.82L18.73 13.79L21.68 13.26M10.06 18.4L8 22H16L13.58 17.77L10.06 18.4Z",
    "shopping": "M12,13A5,5 0 0,1 7,8H9A3,3 0 0,0 12,11A3,3 0 0,0 15,8H17A5,5 0 0,1 12,13M12,3A3,3 0 0,1 15,6H9A3,3 0 0,1 12,3M19,6H17A5,5 0 0,0 12,1A5,5 0 0,0 7,6H5C3.89,6 3,6.89 3,8V20A2,2 0 0,0 5,22H19A2,2 0 0,0 21,20V8C21,6.89 20.1,6 19,6Z",
    "silverware-fork-knife": "M11,9H9V2H7V9H5V2H3V9C3,11.12 4.66,12.84 6.75,12.97V22H9.25V12.97C11.34,12.84 13,11.12 13,9V2H11V9M16,6V14H18.5V22H21V2C18.24,2 16,4.24 16,6Z",
    "soccer-field": "M4,4C2.89,4 2,4.89 2,6V18A2,2 0 0,0 4,20H20A2,2 0 0,0 22,18V6C22,4.89 21.1,4 20,4H4M4,6H11V8.13C9.24,8.59 8,10.18 8,12C8,13.82 9.24,15.41 11,15.87V18H4V16H7V8H4V6M13,6H20V8H17V16H20V18H13V15.87C14.76,15.41 16,13.82 16,12C16,10.18 14.76,8.59 13,8.13V6M4,10H5V14H4V10M19,10H20V14H19V10M13,10.27C13.62,10.63 14,11.29 14,12C14,12.71 13.62,13.37 13,13.73V10.27M11,10.27V13.73C10.38,13.37 10,12.71 10,12C10,11.29 10.38,10.63 11,10.27Z",
    "star": "M12,17.27L18.18,21L16.54,13.97L22,9.24L14.81,8.62L12,2L9.19,8.62L2,9.24L7.45,13.97L5.82,21L12,17.27Z",
    "stethoscope": "M19,8C19.56,8 20,8.43 20,9A1,1 0 0,1 19,10C18.43,10 18,9.55 18,9C18,8.43 18.43,8 19,8M2,2V11C2,13.96 4.19,16.5 7.14,16.91C7.76,19.92 10.42,22 13.5,22A6.5,6.5 0 0,0 20,15.5V11.81C21.16,11.39 22,10.29 22,9A3,3 0 0,0 19,6A3,3 0 0,0 16,9C16,10.29 16.84,11.4 18,11.81V15.41C18,17.91 16,19.91 13.5,19.91C11.5,19.91 9.82,18.7 9.22,16.9C12,16.3 14,13.8 14,11V2H10V5H12V11A4,4 0 0,1 8,15A4,4 0 0,1 4,11V5H6V2H2Z",
    "subway-variant": "M18,11H13V6H18M16.5,17A1.5,1.5 0 0,1 15,15.5A1.5,1.5 0 0,1 16.5,14A1.5,1.5 0 0,1 18,15.5A1.5,1.5 0 0,1 16.5,17M11,11H6V6H11M7.5,17A1.5,1.5 0 0,1 6,15.5A1.5,1.5 0 0,1 7.5,14A1.5,1.5 0 0,1 9,15.5A1.5,1.5 0 0,1 7.5,17M12,2C7.58,2 4,2.5 4,6V15.5A3.5,3.5 0 0,0 7.5,19L6,20.5V21H18V20.5L16.5,19A3.5,3.5 0 0,0 20,15.5V6C20,2.5 16.42,2 12,2Z",
    "swim": "M2,18C4.22,17 6.44,16 8.67,16C10.89,16 13.11,18 15.33,18C17.56,18 19.78,16 22,16V19C19.78,19 17.56,21 15.33,21C13.11,21 10.89,19 8.67,19C6.44,19 4.22,20 2,21V18M8.67,13C7.89,13 7.12,13.12 6.35,13.32L11.27,9.88L10.23,8.64C10.09,8.47 10,8.24 10,8C10,7.66 10.17,7.35 10.44,7.17L16.16,3.17L17.31,4.8L12.47,8.19L17.7,14.42C16.91,14.75 16.12,15 15.33,15C13.11,15 10.89,13 8.67,13M18,7A2,2 0 0,1 20,9A2,2 0 0,1 18,11A2,2 0 0,1 16,9A2,2 0 0,1 18,7Z",
    "table-picnic": "M4 6H20V9H18L18.22 11H23V13H18.44L19 18H16.5L15.94 13H8.06L7.5 18H5L5.56 13H1V11H5.78L6 9H4M15.5 9H8.5L8.29 11H15.71Z",
    "tent": "M4,6C4,7.19 4.39,8.27 5,9A3,3 0 0,1 2,6A3,3 0 0,1 5,3C4.39,3.73 4,4.81 4,6M2,21V19H4.76L12,4.78L19.24,19H22V21H2M12,9.19L7,19H17L12,9.19Z",
    "toilet": "M9,22H17V19.5C19.41,17.87 21,15.12 21,12V4A2,2 0 0,0 19,2H15C13.89,2 13,2.9 13,4V12H3C3,15.09 5,18 9,19.5V22M5.29,14H18.71C18.14,15.91 16.77,17.5 15,18.33V20H11V18.33C9,18 5.86,15.91 5.29,14M15,4H19V12H15V4M16,5V8H18V5H16Z",
    "tooth": "M7,2C4,2 2,5 2,8C2,10.11 3,13 4,14C5,15 6,22 8,22C12.54,22 10,15 12,15C14,15 11.46,22 16,22C18,22 19,15 20,14C21,13 22,10.11 22,8C22,5 20,2 17,2C14,2 14,3 12,3C10,3 10,2 7,2Z",
    "train": "M12,2C8,2 4,2.5 4,6V15.5A3.5,3.5 0 0,0 7.5,19L6,20.5V21H8.23L10.23,19H14L16,21H18V20.5L16.5,19A3.5,3.5 0 0,0 20,15.5V6C20,2.5 16.42,2 12,2M7.5,17A1.5,1.5 0 0,1 6,15.5A1.5,1.5 0 0,1 7.5,14A1.5,1.5 0 0,1 9,15.5A1.5,1.5 0 0,1 7.5,17M11,10H6V6H11V10M13,10V6H18V10H13M16.5,17A1.5,1.5 0 0,1 15,15.5A1.5,1.5 0 0,1 16.5,14A1.5,1.5 0 0,1 18,15.5A1.5,1.5 0 0,1 16.5,17Z",
    "tram": "M19,16.94V8.5C19,5.71 16.39,5.1 13,5L13.75,3.5H17V2H7V3.5H11.75L11,5C7.86,5.11 5,5.73 5,8.5V16.94C5,18.39 6.19,19.6 7.59,19.91L6,21.5V22H8.23L10.23,20H14L16,22H18V21.5L16.5,20H16.42C18.11,20 19,18.63 19,16.94M12,18.5A1.5,1.5 0 0,1 10.5,17A1.5,1.5 0 0,1 12,15.5A1.5,1.5 0 0,1 13.5,17A1.5,1.5 0 0,1 12,18.5M17,14H7V9H17V14Z",
    "tree": "M11,21V16.74C10.53,16.91 10.03,17 9.5,17C7,17 5,15 5,12.5C5,11.23 5.5,10.09 6.36,9.27C6.13,8.73 6,8.13 6,7.5C6,5 8,3 10.5,3C12.06,3 13.44,3.8 14.25,5C14.33,5 14.41,5 14.5,5A5.5,5.5 0 0,1 20,10.5A5.5,5.5 0 0,1 14.5,16C14,16 13.5,15.93 13,15.79V21H11Z",
    "tshirt-crew": "M16,21H8A1,1 0 0,1 7,20V12.07L5.7,13.07C5.31,13.46 4.68,13.46 4.29,13.07L1.46,10.29C1.07,9.9 1.07,9.27 1.46,8.88L7.34,3H9C9,4.1 10.34,5 12,5C13.66,5 15,4.1 15,3H16.66L22.54,8.88C22.93,9.27 22.93,9.9 22.54,10.29L19.71,13.12C19.32,13.5 18.69,13.5 18.3,13.12L17,12.12V20A1,1 0 0,1 16,21",
    "washing-machine": "M14.83,11.17C16.39,12.73 16.39,15.27 14.83,16.83C13.27,18.39 10.73,18.39 9.17,16.83L14.83,11.17M6,2H18A2,2 0 0,1 20,4V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V4A2,2 0 0,1 6,2M7,4A1,1 0 0,0 6,5A1,1 0 0,0 7,6A1,1 0 0,0 8,5A1,1 0 0,0 7,4M10,4A1,1 0 0,0 9,5A1,1 0 0,0 10,6A1,1 0 0,0 11,5A1,1 0 0,0 10,4M12,8A6,6 0 0,0 6,14A6,6 0 0,0 12,20A6,6 0 0,0 18,14A6,6 0 0,0 12,8Z",
    "water": "M12,20A6,6 0 0,1 6,14C6,10 12,3.25 12,3.25C12,3.25 18,10 18,14A6,6 0 0,1 12,20Z"
  };
  // A few kinds said by their name in the sheet (the family's name otherwise).
  var GPS_PLACE_FR = { alpine_hut: "Refuge", wilderness_hut: "Cabane", shelter: "Abri", spring: "Source", water_point: "Point d'eau", drinking_water: "Eau potable", peak: "Sommet", restaurant: "Restaurant", fast_food: "Restauration rapide", cafe: "Café", bar: "Bar", pub: "Pub", bakery: "Boulangerie",
    ice_cream: "Glacier", supermarket: "Supermarché", convenience: "Supérette", pharmacy: "Pharmacie", hospital: "Hôpital", doctors: "Médecin",
    dentist: "Dentiste", parking: "Parking", car_repair: "Garage", car_wash: "Lavage", charging_station: "Borne de recharge", station: "Gare",
    bus_stop: "Arrêt de bus", viewpoint: "Point de vue", attraction: "Attraction", museum: "Musée", castle: "Château", monument: "Monument",
    memorial: "Mémorial", ruins: "Ruines", theatre: "Théâtre", cinema: "Cinéma", zoo: "Zoo", theme_park: "Parc d'attractions",
    artwork: "Œuvre d'art", information: "Office de tourisme", park: "Parc", campsite: "Camping", picnic_site: "Aire de pique-nique",
    playground: "Aire de jeux", swimming_pool: "Piscine", beach: "Plage", hotel: "Hôtel", bank: "Banque", atm: "Distributeur",
    post: "Poste", police: "Police", town_hall: "Mairie", library: "Bibliothèque", school: "École", place_of_worship: "Lieu de culte",
    toilets: "Toilettes", drinking_water: "Eau potable" };
  // A public transport route in a few words: « bus 73 · RER A » (the walks left out).
  function gpsLegsLabel(R0) {
    var legs = (R0 && R0.legs) || [];
    return legs.filter(function (l) { return l.mode !== "pedestrian"; }).map(function (l) { return (l.kind + " " + (l.name || "")).trim(); }).join(" · ").slice(0, 40);
  }
  // One icon: a pin of the family's colour, white edge, the pictogram in
  // white, its point on the very place (anchored at the bottom), a soft
  // shadow on the ground — read on the day map and the night one alike.
  function gpsPlaceIcon(fam, icon) {
    var W = 96, H = 120, c = document.createElement("canvas"); c.width = W; c.height = H;
    var g = c.getContext("2d"), col = (GPS_PLACE_FAM[fam] || {}).color || "#8a9099";
    g.scale(2, 2);
    g.beginPath(); g.ellipse(24, 56.5, 7, 2.6, 0, 0, Math.PI * 2); g.fillStyle = "rgba(7,8,10,0.38)"; g.fill();
    // Each kind of place its own shape (its colour too), the point always at
    // the bottom, where the place is: a drop to eat, a rounded square for the
    // shops, a round for health, a hexagon for the car, a sign for transport,
    // a diamond for sights, a mountain for nature, a house to sleep, a shield
    // for public services.
    var cy = 24;
    var poly = function (pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); };
    var shape = {
      courses: function () { g.beginPath(); g.moveTo(14, 6); g.lineTo(34, 6); g.quadraticCurveTo(42, 6, 42, 14); g.lineTo(42, 34); g.quadraticCurveTo(42, 42, 34, 42); g.lineTo(29, 42); g.lineTo(24, 55); g.lineTo(19, 42); g.lineTo(14, 42); g.quadraticCurveTo(6, 42, 6, 34); g.lineTo(6, 14); g.quadraticCurveTo(6, 6, 14, 6); g.closePath(); },
      sante: function () { g.beginPath(); g.arc(24, 24, 18, Math.PI / 2 + 0.28, Math.PI / 2 - 0.28 + Math.PI * 2); g.lineTo(24, 55); g.closePath(); },
      voiture: function () { poly([[24, 4.5], [40.9, 14.25], [40.9, 33.75], [29, 40.6], [24, 55], [19, 40.6], [7.1, 33.75], [7.1, 14.25]]); },
      transport: function () { g.beginPath(); g.moveTo(10, 6); g.lineTo(38, 6); g.quadraticCurveTo(42, 6, 42, 10); g.lineTo(42, 38); g.quadraticCurveTo(42, 42, 38, 42); g.lineTo(29, 42); g.lineTo(24, 55); g.lineTo(19, 42); g.lineTo(10, 42); g.quadraticCurveTo(6, 42, 6, 38); g.lineTo(6, 10); g.quadraticCurveTo(6, 6, 10, 6); g.closePath(); },
      tourisme: function () { poly([[24, 2], [45, 23], [28, 40], [24, 55], [20, 40], [3, 23]]); },
      nature: function () { cy = 29; poly([[24, 4], [45, 41], [29, 41], [24, 55], [19, 41], [3, 41]]); },
      hebergement: function () { cy = 27; poly([[24, 4], [43, 19], [43, 42], [29, 42], [24, 55], [19, 42], [5, 42], [5, 19]]); },
      services: function () { g.beginPath(); g.moveTo(6, 8); g.lineTo(42, 8); g.lineTo(42, 24); g.quadraticCurveTo(42, 38, 24, 55); g.quadraticCurveTo(6, 38, 6, 24); g.closePath(); }
    };
    var pin = shape[fam] || function () { g.beginPath(); g.moveTo(24, 56); g.bezierCurveTo(20, 47, 6, 38, 6, 24); g.arc(24, 24, 18, Math.PI, 0); g.bezierCurveTo(42, 38, 28, 47, 24, 56); g.closePath(); };
    pin(); g.lineJoin = "round"; g.fillStyle = col; g.fill(); g.lineWidth = 2.4; g.strokeStyle = "#ffffff"; g.stroke();
    var d = GPS_PLACE_SVG[icon] || GPS_PLACE_SVG["map-marker"];
    try { g.translate(24 - 10.8, cy - 10.8); g.scale(0.9, 0.9); g.fillStyle = "#ffffff"; g.fill(new Path2D(d)); } catch (e) { /* no Path2D: the pin alone */ }
    return g.getImageData(0, 0, W, H);
  }
  // A GPX file → { name, lines: [[[lon, lat], …], …], wpts, km, up }:
  // its tracks (trk/trkseg/trkpt) and routes (rte/rtept), thinned to a point
  // every 5 m at most (a long hike stays light), its waypoints, its length
  // and its climb (when the points carry an elevation).
  function gpsGpxParse(text, file) {
    var doc;
    try { doc = new DOMParser().parseFromString(text, "application/xml"); } catch (e) { return null; }
    if (!doc || doc.getElementsByTagName("parsererror").length) return null;
    var all = (n) => Array.prototype.slice.call(doc.getElementsByTagNameNS ? doc.getElementsByTagNameNS("*", n) : doc.getElementsByTagName(n));
    var lines = [], km = 0, up = 0;
    var take = (pts) => {
      var line = [], lastE = null;
      pts.forEach((pt) => {
        var la = parseFloat(pt.getAttribute("lat")), lo = parseFloat(pt.getAttribute("lon"));
        if (!isFinite(la) || !isFinite(lo)) return;
        var q = [Math.round(lo * 1e6) / 1e6, Math.round(la * 1e6) / 1e6], prev = line[line.length - 1];
        var ee = pt.getElementsByTagNameNS ? pt.getElementsByTagNameNS("*", "ele")[0] : null, e = ee ? parseFloat(ee.textContent) : NaN;
        if (isFinite(e)) { if (lastE != null && e > lastE) up += e - lastE; lastE = e; }
        if (prev) { var d = gpsDist(prev, q); if (d < 5) return; km += d / 1000; }
        line.push(q);
      });
      if (line.length > 1) lines.push(line);
    };
    all("trkseg").forEach((sg) => take(Array.prototype.slice.call(sg.getElementsByTagNameNS("*", "trkpt"))));
    all("rte").forEach((r) => take(Array.prototype.slice.call(r.getElementsByTagNameNS("*", "rtept"))));
    if (!lines.length) return null;
    var wpts = all("wpt").slice(0, 200).map((w) => { var n = w.getElementsByTagNameNS("*", "name")[0]; return { p: [parseFloat(w.getAttribute("lon")), parseFloat(w.getAttribute("lat"))], n: n ? n.textContent.trim().slice(0, 40) : "" }; }).filter((w) => isFinite(w.p[0]) && isFinite(w.p[1]));
    var nameEl = all("name")[0], name = (nameEl && nameEl.textContent.trim()) || String(file || "Tracé").replace(/\.gpx$/i, "");
    return { name: name.slice(0, 60), lines: lines, wpts: wpts, km: Math.round(km * 100) / 100, up: up };
  }
  // OpenStreetMap's waymark (osmc:symbol « red:white:red_bar ») in words.
  function gpsWaymark(sym) {
    var C = { red: "rouge", white: "blanc", yellow: "jaune", blue: "bleu", green: "vert", orange: "orange", purple: "violet", black: "noir", brown: "marron" };
    var p = String(sym || "").split(":"), fg = (p[2] || "").split("_"), out = [];
    if (C[fg[0]]) out.push(C[fg[0]] + (fg[1] === "bar" ? " (barre)" : fg[1] ? " (" + fg[1] + ")" : ""));
    if (C[(p[1] || "").split("_")[0]]) out.push("sur " + C[(p[1] || "").split("_")[0]]);
    if (p[4] || p[3]) out.push("« " + (p[3] && !C[p[3]] ? p[3] : p[4] || "") + " »");
    var s = out.join(" ").replace(/«\s*»/, "").trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : String(sym);
  }
  // Rubik, Igor Explorer's typeface (shipped in frontend/fonts, OFL): the
  // map's names and the card's own words. The page declares it once (a
  // font declared inside a shadow root is not seen by the browser).
  var GPS_FONT_BASE = "/nives_static/fonts/rubik-";
  var GPS_FONT_LATIN = ["U+0000-00FF", "U+0131", "U+0152-0153", "U+02BB-02BC", "U+02C6", "U+02DA", "U+02DC", "U+0304", "U+0308", "U+0329", "U+2000-206F", "U+20AC", "U+2122", "U+2191", "U+2193", "U+2212", "U+2215", "U+FEFF", "U+FFFD"];
  var GPS_FONT_EXT = ["U+0100-02BA", "U+02BD-02C5", "U+02C7-02CC", "U+02CE-02D7", "U+02DD-02FF", "U+1D00-1DBF", "U+1E00-1E9F", "U+1EF2-1EFF", "U+2020", "U+20A0-20AB", "U+20AD-20C0", "U+2113", "U+2C60-2C7F", "U+A720-A7FF"];
  function gpsFontFiles(w) {
    var o = window.location.origin;
    return [{ url: o + GPS_FONT_BASE + "latin-" + w + "-normal.woff2", unicodeRange: GPS_FONT_LATIN }, { url: o + GPS_FONT_BASE + "latin-ext-" + w + "-normal.woff2", unicodeRange: GPS_FONT_EXT }];
  }
  function gpsFontDeclare() {
    if (document.getElementById("igor-rubik")) return;
    var st = document.createElement("style"); st.id = "igor-rubik";
    st.textContent = [400, 500, 600, 700].map(function (w) {
      return gpsFontFiles(w).map(function (f) { return "@font-face{font-family:'Igor Rubik';font-style:normal;font-weight:" + w + ";font-display:swap;src:url(" + f.url + ") format('woff2');unicode-range:" + f.unicodeRange.join(",") + "}"; }).join("");
    }).join("");
    document.head.appendChild(st);
  }
  // Mapbox GL JS (the Mapbox background): loaded once from Mapbox, the
  // engine Mapbox Standard needs (MapLibre cannot read its 3D and lights).
  var GPS_MAPBOX_VER = "3.36.0", GPS_MBX_STD = "mapbox://styles/mapbox/standard", GPS_MBX_SEE = /^(route|routejam|man|alt|trail|igor-gpx|igor-trails)/, gpsMapboxP = null;
  function gpsMapbox() {
    if (window.mapboxgl && window.mapboxgl.Map) return Promise.resolve(window.mapboxgl);
    if (gpsMapboxP) return gpsMapboxP;
    gpsMapboxP = new Promise(function (res, rej) {
      var sc = document.createElement("script");
      sc.src = "https://api.mapbox.com/mapbox-gl-js/v" + GPS_MAPBOX_VER + "/mapbox-gl.js";
      sc.onload = function () { if (window.mapboxgl && window.mapboxgl.Map) res(window.mapboxgl); else { gpsMapboxP = null; rej(new Error("Mapbox GL absent")); } };
      sc.onerror = function () { gpsMapboxP = null; rej(new Error("Mapbox GL injoignable")); };
      document.head.appendChild(sc);
    });
    return gpsMapboxP;
  }
  // Mapbox's own places (mapbox-streets-v8, « poi_label »: well placed, and
  // part of the map's load — no other cost), drawn in Igor's pins: their
  // Maki icon name → the card's own kind (GPS_PLACE_OF), else their class.
  var MBX_MAKI = { restaurant: "restaurant", "restaurant-pizza": "restaurant", "restaurant-noodle": "restaurant", "restaurant-seafood": "restaurant", "fast-food": "fast_food", cafe: "cafe", bar: "bar", beer: "pub",
    "ice-cream": "ice_cream", bakery: "bakery", confectionery: "confectionery", grocery: "supermarket", shop: "shop", "clothing-store": "clothes", "shoe": "shoes", "alcohol-shop": "alcohol_shop", florist: "florist",
    hairdresser: "hairdresser", laundry: "laundry", music: "music", bicycle: "bicycle", pharmacy: "pharmacy", hospital: "hospital", doctor: "doctors", dentist: "dentist", veterinary: "veterinary",
    parking: "parking", "parking-garage": "parking", car: "car", "car-repair": "car_repair", "car-rental": "car_rental", "charging-station": "charging_station", rail: "station", "rail-metro": "subway",
    "rail-light": "tram_stop", bus: "bus_station", airport: "airport", ferry: "ferry_terminal", "bicycle-share": "bicycle_rental", attraction: "attraction", landmark: "attraction", monument: "monument",
    museum: "museum", "art-gallery": "art_gallery", castle: "castle", theatre: "theatre", cinema: "cinema", zoo: "zoo", aquarium: "aquarium", "amusement-park": "theme_park", information: "information",
    viewpoint: "viewpoint", park: "park", garden: "garden", campsite: "campsite", "picnic-site": "picnic_site", playground: "playground", swimming: "swimming_pool", golf: "golf", stadium: "stadium",
    "fitness-centre": "sports_centre", beach: "beach", "dog-park": "dog_park", lodging: "hotel", bank: "bank", post: "post", police: "police", "fire-station": "fire_station", "town-hall": "town_hall",
    library: "library", school: "school", college: "college", "place-of-worship": "place_of_worship", "religious-christian": "place_of_worship", "religious-jewish": "place_of_worship",
    "religious-muslim": "place_of_worship", cemetery: "cemetery", toilet: "toilets", "drinking-water": "drinking_water", "recycling": "recycling" };
  var MBX_CLASS = { food_and_drink: "restaurant", food_and_drink_stores: "supermarket", store_like: "shop", lodging: "hotel", medical: "clinic", park_like: "park", education: "school", religion: "place_of_worship",
    sport_and_leisure: "sports_centre", arts_and_entertainment: "attraction", historic: "monument", landmark: "attraction", visitor_amenities: "information", commercial_services: "shop", public_facilities: "town_hall" };
  // When a turn is shown on the head unit (m, from the speed in m/s): about
  // 12 s before it — 150-200 m in town, 250-300 m on roads, 400-600 m on
  // motorways (room to change lanes before an exit). `k`: the setting's factor.
  function gpsReveal(v, k) {
    v = Number(v) || 0;
    var r = v <= 14 ? Math.max(150, Math.min(200, v * 14)) : v <= 25 ? Math.max(250, Math.min(300, v * 12)) : Math.max(400, Math.min(600, v * 16));
    return r * (k || 1);
  }
  // The junction's drawing (roundabout, lanes, exit): a little later still.
  function gpsJunctionReveal(v, k) { v = Number(v) || 0; return (v <= 14 ? 150 : v <= 25 ? 250 : 600) * (k || 1); }
  // Far from the turn: the road ahead, its name, how far — no direction yet.
  function gpsAheadText(road) { var n = road && (road.name || (road.refs || [])[0]); return "Continuez" + (n ? " sur " + n : ""); }
  function scaleSize(x, k, only) {
    var f = only ? ["case", only, k, 1] : k;
    if (typeof x === "number") return only ? ["*", x, f] : Math.round(x * k * 100) / 100;
    if (Array.isArray(x) && x[0] === "interpolate") return x.map((v, i) => i >= 4 && i % 2 === 0 ? ["*", v, f] : v);
    return x;
  }
  function gpsMbxExprs() {
    var icon = (k) => { var o = GPS_PLACE_OF[k] || ["services", "map-marker"]; return "igl|" + o[0] + "|" + o[1]; };
    var byIcon = {}; Object.keys(MBX_MAKI).forEach((m) => { var ic = icon(MBX_MAKI[m]); (byIcon[ic] = byIcon[ic] || []).push(m); });
    var byClass = {}; Object.keys(MBX_CLASS).forEach((c) => { var ic = icon(MBX_CLASS[c]); (byClass[ic] = byClass[ic] || []).push(c); });
    var m1 = ["match", ["get", "maki"]]; Object.keys(byIcon).forEach((ic) => { m1.push(byIcon[ic], ic); });
    var m2 = ["match", ["get", "class"]]; Object.keys(byClass).forEach((ic) => { m2.push(byClass[ic], ic); }); m2.push("igl|services|map-marker");
    m1.push(m2);
    return m1;
  }
  // A road number's panel (A and N red, D yellow, others white), stretched
  // around its text by MapLibre while its rounded corners stay round.
  function gpsShieldImage(map, id) {
    var C = { "igl-shield-red": ["#c8102e", "#ffffff"], "igl-shield-yellow": ["#f2c200", "#3a3000"], "igl-shield-white": ["#ffffff", "#6b7385"] }[id] || ["#ffffff", "#6b7385"];
    var S = 32, cv = document.createElement("canvas"); cv.width = S * 2; cv.height = S * 2;
    var g = cv.getContext("2d"); g.scale(2, 2);
    g.beginPath(); if (g.roundRect) g.roundRect(2, 2, S - 4, S - 4, 6); else g.rect(2, 2, S - 4, S - 4);
    g.fillStyle = C[0]; g.fill(); g.lineWidth = 1.6; g.strokeStyle = C[1]; g.stroke();
    map.addImage(id, g.getImageData(0, 0, S * 2, S * 2), { pixelRatio: 2, stretchX: [[16, 48]], stretchY: [[16, 48]], content: [12, 10, 52, 54] });
  }
  // The map's names in Igor's faces (the TomTom map, its own label layers):
  // regions thin wide capitals, towns bold narrow capitals, districts small
  // spaced capitals, water blue italics, woods green italics; the street
  // names hidden (a touch on a street says it), the road numbers kept.
  var GPS_LABEL_PAL = {
    jour: { city: "#ffffff", cityhalo: "#33415c", region: "rgba(255,255,255,0.85)", quarter: "#5a6378", water: "#1d6f9a", green: "#2f5d33", halo: "rgba(255,255,255,0.85)" },
    nuit: { city: "#e2e4ff", cityhalo: "#11122a", region: "rgba(226,228,255,0.55)", quarter: "#9a9dd0", water: "#7fb6ff", green: "#7fcf9a", halo: "#11122a" }
  };
  var GPS_FACES = { "Igor Rubik Light": "rubik-{r}-300-normal", "Igor Rubik Medium": "rubik-{r}-500-normal", "Igor Rubik Italic": "rubik-{r}-400-italic", "Igor Barlow Bold": "barlow-condensed-{r}-700-normal" };
  function gpsFaces() {
    var o = window.location.origin + "/nives_static/fonts/", out = {};
    Object.keys(GPS_FACES).forEach(function (n) { var p = GPS_FACES[n]; out[n] = [{ url: o + p.replace("{r}", "latin") + ".woff2", "unicode-range": GPS_FONT_LATIN }, { url: o + p.replace("{r}", "latin-ext") + ".woff2", "unicode-range": GPS_FONT_EXT }]; });
    return out;
  }
  function gpsLabelLook(map, theme) {
    if (!map || !map.getStyle) return;
    var P = GPS_LABEL_PAL[theme] || GPS_LABEL_PAL.jour;
    try { if (map.setFontFaces) map.setFontFaces(Object.assign({}, (map.getFontFaces && map.getFontFaces()) || {}, gpsFaces())); } catch (e) { return; }
    var set = (id, lay, paint) => { Object.keys(lay).forEach((k) => { try { map.setLayoutProperty(id, k, lay[k]); } catch (e) { /* */ } }); Object.keys(paint).forEach((k) => { try { map.setPaintProperty(id, k, paint[k]); } catch (e) { /* */ } }); };
    (map.getStyle().layers || []).forEach((l) => {
      if (l.type !== "symbol" || /^igor|^route|^gps|^pois|^incidents|^trail|^man|^alt/.test(l.id) || !l.layout || l.layout["text-field"] == null) return;
      var n = (l.id + " " + (l["source-layer"] || "")).toLowerCase();
      if (/shield|number|\bref\b|exit|junction|motorway.?label|route.?label/.test(n)) return;  // the road numbers stay
      if (l.layout["symbol-placement"] === "line" && /road|street|transport|path|track|minor|major|primary|secondary|tertiary|residential|service|motorway/.test(n) && !/water|river|stream|canal/.test(n)) {
        try { map.setLayoutProperty(l.id, "visibility", "none"); } catch (e) { /* */ }
        return;
      }
      if (/water|ocean|sea|lake|river|bay|canal|stream/.test(n)) set(l.id, { "text-font": ["Igor Rubik Italic"], "text-letter-spacing": 0.08 }, { "text-color": P.water, "text-halo-color": P.halo, "text-halo-width": 1 });
      else if (/park|forest|wood|nature|green/.test(n)) set(l.id, { "text-font": ["Igor Rubik Italic"] }, { "text-color": P.green, "text-halo-color": P.halo, "text-halo-width": 1 });
      else if (/country|state|region|province|department/.test(n)) set(l.id, { "text-font": ["Igor Rubik Light"], "text-transform": "uppercase", "text-letter-spacing": 0.45 }, { "text-color": P.region, "text-halo-width": 0 });
      else if (/suburb|neighbo|district|quarter|hamlet|borough|locality.?minor/.test(n)) set(l.id, { "text-font": ["Igor Rubik Medium"], "text-transform": "uppercase", "text-letter-spacing": 0.3 }, { "text-color": P.quarter, "text-halo-color": P.halo, "text-halo-width": 1 });
      else if (/place|settlement|city|town|village|capital|locality/.test(n)) set(l.id, { "text-font": ["Igor Barlow Bold"], "text-transform": "uppercase", "text-letter-spacing": 0.04 }, { "text-color": P.city, "text-halo-color": P.cityhalo, "text-halo-width": 1.6 });
    });
  }
  // A pictogram as inline SVG (the vignette's header).
  function gpsPlaceSvg(icon, size, color) {
    return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24"><path fill="' + (color || "#fff") + '" d="' + (GPS_PLACE_SVG[icon] || GPS_PLACE_SVG["map-marker"]) + '"/></svg>';
  }
  // Igor on the map: always the online model (Mistral…), never the house's
  // local one — /api/nives/ask carries a « situation », which keeps Igor's
  // server off the local model. An older Igor without it: Assist's agent.
  function gpsAskIgor(hass, text, agent) {
    if (hass.callApi) return hass.callApi("POST", "nives/ask", { text: text }).then(function (r) {
      if (r && r.ok && r.text) return r.text;
      throw new Error((r && r.error) || "vide");
    }, function (e) { if (e && (e.status_code === 404 || e.status === 404)) return gpsAskAgent(hass, text, agent); throw e; });
    return gpsAskAgent(hass, text, agent);
  }
  function gpsAskAgent(hass, text, agent) {
    var hs = hass.states, a = agent || Object.keys(hs).find(function (id) { return id.indexOf("conversation.") === 0 && /igor|nives/i.test(id + " " + ((hs[id].attributes || {}).friendly_name || "")); });
    return hass.callWS(Object.assign({ type: "conversation/process", text: text, language: "fr" }, a ? { agent_id: a } : {})).then(function (r) {
      var said = r && r.response && r.response.speech && r.response.speech.plain && r.response.speech.plain.speech;
      if (!said || r.response.response_type === "error") throw new Error("vide");
      return said;
    });
  }
  // The style expressions, made once: a feature → its family, its icon.
  var gpsPlaceExpr = null;
  function gpsPlaceExprs() {
    if (gpsPlaceExpr) return gpsPlaceExpr;
    var byFam = {}, byIcon = {};
    Object.keys(GPS_PLACE_OF).forEach(function (k) {
      var v = GPS_PLACE_OF[k];
      (byFam[v[0]] = byFam[v[0]] || []).push(k);
      (byIcon[v[0] + "|" + v[1]] = byIcon[v[0] + "|" + v[1]] || []).push(k);
    });
    var match = function (prop, groups, fallback) {
      var m = ["match", ["get", prop]];
      Object.keys(groups).forEach(function (out) { m.push(groups[out], out); });
      m.push(fallback);
      return m;
    };
    gpsPlaceExpr = {
      fam: match("subclass", byFam, match("class", byFam, "autre")),
      icon: ["concat", "igl|", match("subclass", byIcon, match("class", byIcon, "autre|map-marker"))]
    };
    return gpsPlaceExpr;
  }
  // The pumps' own order: the gazole first, then the Sans Plomb, the ethanol
  // and the gas — the board every station's window reads in this order.
  // Weather on the way: [symbol, colour, band, advice] by kind.
  var GPS_WX = {
    rain: ["☂", "#6cc4f5", "repeating-linear-gradient(90deg, #6cc4f5 0 6px, transparent 6px 10px)", "distances doublées"],
    snow: ["❄", "#e8e4dc", "#e8e4dc", "route glissante, vitesse réduite"],
    ice: ["❄", "#7fe0ff", "repeating-linear-gradient(90deg, #7fe0ff 0 4px, #e8e4dc 4px 8px)", "verglas possible, freinage doux"],
    fog: ["≋", "#9aa3ad", "#9aa3ad", "feux de brouillard, 50 km/h sous 50 m"],
    storm: ["⚡", "#c792ea", "#c792ea", "s'arrêter sur une aire en cas de grêle"],
    wind: ["≈", "#e5a04c", "#e5a04c", "tenir le volant, prudence aux camions"]
  };
  var GPS_FUELS = [["gazole", "Gazole"], ["e10", "SP95-E10"], ["sp95", "SP95"], ["sp98", "SP98"], ["e85", "Superéthanol"], ["gplc", "GPLc"]];
  // A road number → its shield's colour (French signs: A and N red, D yellow, E green, M blue).
  function gpsShield(ref) {
    var c = String(ref || "").trim().charAt(0).toUpperCase();
    return c === "A" ? "a" : c === "N" || c === "R" ? "n" : c === "D" ? "d" : c === "E" ? "e" : c === "M" ? "m" : "";
  }
  // « A 13;N 13 » or « A13, E5 » → ["A 13", "N 13"].
  function gpsRefs(v) {
    return String(v || "").split(/\s*[;,]\s*/).map(function (r) { return r.trim(); }).filter(Boolean).slice(0, 3);
  }
  // A step's signs: OSRM's destinations « A 13, A 14: Rouen, Caen » → the
  // roads (shields) and where they go (« direction … »).
  function gpsDirections(st) {
    var d = String((st && st.destinations) || "").trim(), refs = [], to = d;
    var i = d.indexOf(": ");
    if (i >= 0) { refs = gpsRefs(d.slice(0, i)); to = d.slice(i + 2).trim(); }
    if (!refs.length && st && st.ref && (st.maneuver || {}).type !== "arrive") refs = gpsRefs(st.ref);
    return { refs: refs, to: to.replace(/\s*,\s*/g, ", ").slice(0, 80) };
  }
  // A camera's « direction » (degrees or N, NNE…), or null when unknown.
  var GPS_CARDINAL = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  function gpsTagDirection(v) {
    var s = String(v == null ? "" : v).trim().toUpperCase().replace(/O/g, "W");
    if (/^\d+(\.\d+)?$/.test(s)) return Number(s) % 360;
    var k = GPS_CARDINAL.indexOf(s);
    return k >= 0 ? k * 22.5 : null;
  }
  // Does the camera watch the car's way? OpenStreetMap is mapped both ways
  // (the traffic watched, or where the camera looks: the opposite), so only a
  // camera turned across the car's way is left out. Unknown: it does.
  function gpsCameraWatches(tags, heading) {
    var dir = gpsTagDirection(tags && (tags.direction || tags["camera:direction"]));
    if (dir == null || heading == null) return true;
    var t = gpsTurn(dir, heading);
    return t <= 55 || t >= 125;
  }
  // The fuel brands' own marks, carried with the add-on (served beside the
  // cards, no ask outside): a name folded small is matched against them, the
  // long words anywhere in the name, the short ones only as their own word —
  // "bp" must not wake inside "albuquerque". An unknown brand says nothing.
  var GPS_BRAND_LOGOS = [
    ["total", "TotalEnergies.svg"], ["esso", "Esso.svg"], ["shell", "Shell.svg"],
    ["leclerc", "Leclerc.svg"], ["intermarche", "Intermarche.svg"], ["maximarche", "Maximarche.png"],
    ["carrefour", "Carrefour.svg"], ["auchan", "Auchan.svg"], ["avia", "AVIA.svg"],
    ["dyneff", "Dyneff.svg"], ["vito", "Vito.svg"], ["elan", "ELAN-FR.svg"],
    ["gulf", "Gulf.svg"], ["lidl", "Lidl.svg"], ["aldi", "Aldi_Nord.svg"],
    ["netto", "Netto-FR.svg"], ["geant", "Geant_Casino.svg"], ["casino", "Casino.svg"],
    ["monoprix", "Monoprix.svg"], ["proxi", "Proxi.svg"], ["spar", "Spar.svg"],
    ["roady", "Roady-white.svg"], ["huit", "8_A_Huit.svg"], ["fulli", "Fulli.svg"],
    ["leclercdrive", "Leclerc.svg"], ["cora", "Cora.svg"], ["colruyt", "Colruyt.svg"],
    ["costco", "Costco.svg"], ["match", "Match.svg"], ["atac", "Atac.svg"],
    ["leader", "Leader_Price.svg"], ["bricomarche", "Bricomarche.svg"], ["rompetrol", "Rompetrol.svg"],
    ["migrol", "Migrol.svg"], ["renault", "Renault.svg"]
  ];
  var GPS_BRAND_WORDS = [["bp", "BP.svg"], ["elf", "ELF.svg"], ["eni", "Eni.svg"], ["agip", "Agip.svg"], ["g20", "G20.svg"]];
  function brandLogo(brand) {
    var b = " " + String(brand || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim() + " ";
    if (b === "  ") return null;
    // The U: only as its own word (super u, systeme u, utile) — "u" alone
    // lives in half the words of the language.
    if (b.indexOf(" u ") >= 0 || b.indexOf("utile ") >= 0 || b.indexOf("systeme u") >= 0) return "/nives_static/logos/Hyper-U.svg";
    for (var i = 0; i < GPS_BRAND_LOGOS.length; i++) if (b.indexOf(GPS_BRAND_LOGOS[i][0]) >= 0) return "/nives_static/logos/" + GPS_BRAND_LOGOS[i][1];
    for (var j = 0; j < GPS_BRAND_WORDS.length; j++) if (b.indexOf(" " + GPS_BRAND_WORDS[j][0] + " ") >= 0) return "/nives_static/logos/" + GPS_BRAND_WORDS[j][1];
    return null;
  }
  // The fuels' pictogram: the pump's own nozzle in its regulated colour
  // (the gazole's black turned amber so the card's night keeps it). A file
  // that failed says its name instead — never an empty frame.
  function fuelIcon(k, name) {
    var im = document.createElement("img");
    im.className = "fico";
    // The release in the query: a redrawn badge is not left standing in the
    // browser's cache under the same address (the kiosk browsers hold on).
    im.src = "/nives_static/logos/fuel-" + k + ".svg?v=" + GPS_CARD_VERSION;
    im.alt = name || k; im.title = name || k; im.draggable = false;
    im.addEventListener("error", function () {
      var s = document.createElement("small"); s.textContent = name || k;
      if (im.parentNode) im.parentNode.replaceChild(s, im);
    });
    return im;
  }
  // Overpass' elements → the points the card knows.
  function gpsPois(elements) {
    var out = [];
    (elements || []).forEach(function (e) {
      var t = e.tags || {}, lat = e.lat != null ? e.lat : e.center && e.center.lat, lon = e.lon != null ? e.lon : e.center && e.center.lon;
      if (typeof lat !== "number" || typeof lon !== "number") return;
      var kind = t.highway === "speed_camera" ? "camera"
        : t.amenity === "fuel" ? "fuel" : t.amenity === "charging_station" ? "charging" : t.amenity === "parking" ? "parking"
        : t.highway === "rest_area" || t.highway === "services" ? "rest" : t.amenity === "toilets" ? "toilets" : t.amenity === "hospital" ? "hospital"
        : t.amenity === "pharmacy" ? "pharmacy" : t.amenity === "atm" || (t.amenity === "bank" && t.atm === "yes") ? "atm"
        : t.amenity === "restaurant" || t.amenity === "fast_food" ? "restaurant" : t.amenity === "cafe" ? "cafe"
        : t.shop === "supermarket" ? "supermarket" : t.amenity === "car_wash" ? "car_wash" : t.shop === "car_repair" ? "car_repair"
        : t.tourism === "hotel" || t.tourism === "motel" || t.tourism === "guest_house" ? "hotel" : t.tourism === "camp_site" || t.tourism === "caravan_site" ? "camping"
        : t.shop === "bakery" ? "bakery" : t.amenity === "bank" ? "bank" : t.amenity === "post_office" ? "post" : t.amenity === "police" ? "police"
        : t.tourism === "attraction" ? "attraction" : t.tourism === "museum" ? "museum" : t.amenity === "cinema" ? "cinema"
        : t.tourism === "theme_park" ? "theme_park" : t.tourism === "zoo" ? "zoo" : t.natural === "beach" ? "beach"
        : t.railway === "station" || t.railway === "halt" ? "station" : t.aeroway === "aerodrome" ? "airport" : t.amenity === "car_rental" ? "car_rental" : null;
      if (!kind) return;
      var limit = kind === "camera" ? gpsLimitValue(t.maxspeed) : null;
      var label = kind === "camera" ? (limit ? String(limit) : "") : kind === "fuel" ? String(t.brand || t.name || "").slice(0, 18) : String(t.name || t.brand || "").slice(0, 18);
      // Only what is used is kept (thousands of lights over a drive).
      out.push(kind === "camera" ? { id: e.type + e.id, kind: kind, p: [lon, lat], tags: { direction: t.direction, "camera:direction": t["camera:direction"] }, limit: limit, label: label }
        : { id: e.type + e.id, kind: kind, p: [lon, lat], label: label, brand: kind === "fuel" ? String(t.brand || "").slice(0, 40) : "" });
    });
    // The enforcement relations' devices: a camera each (or more known about one already there).
    var nodes = {}, byId = {};
    (elements || []).forEach(function (e) { if (e.type === "node" && typeof e.lat === "number") nodes[e.id] = e; });
    out.forEach(function (q) { if (q.kind === "camera") byId[q.id] = q; });
    (elements || []).forEach(function (e) {
      var t = e.tags || {};
      if (e.type !== "relation" || t.type !== "enforcement") return;
      var what = t.enforcement === "average_speed" ? "Radar tronçon" : t.enforcement === "traffic_signals" ? "Radar feu rouge" : t.enforcement === "maxspeed" ? "" : null;
      if (what == null) return;
      var limit = gpsLimitValue(t.maxspeed);
      (e.members || []).forEach(function (m) {
        var n = m.type === "node" && m.role === "device" ? nodes[m.ref] : null;
        if (!n) return;
        var q = byId["node" + m.ref];
        if (!q) { q = byId["node" + m.ref] = { id: "node" + m.ref, kind: "camera", p: [n.lon, n.lat], tags: {}, limit: null, label: "" }; out.push(q); }
        if (!q.limit && limit) { q.limit = limit; q.label = String(limit); }
        if (what && !q.what) q.what = what;
        if (t.enforcement === "traffic_signals") q.noSpeed = true;
      });
    });
    return out;
  }
  // The points' query: only the kinds shown or warned about, around a point.
  function gpsPoiQuery(p, radius, kinds) {
    var at = function (r) { return "(around:" + Math.round(r) + "," + p[1].toFixed(6) + "," + p[0].toFixed(6) + ")"; };
    var parts = [];
    if (kinds.indexOf("camera") >= 0) parts.push("node" + at(Math.max(radius, 5000)) + "[highway=speed_camera];");
    if (kinds.indexOf("fuel") >= 0) parts.push("nwr" + at(radius * 2) + "[amenity=fuel];");
    if (kinds.indexOf("charging") >= 0) parts.push("nwr" + at(radius * 2) + "[amenity=charging_station];");
    if (kinds.indexOf("parking") >= 0) parts.push("nwr" + at(Math.min(radius, 1500)) + '[amenity=parking][access!~"^(private|no|customers)$"];');
    if (kinds.indexOf("rest") >= 0) parts.push("nwr" + at(radius * 3) + '[highway~"^(rest_area|services)$"];');
    if (kinds.indexOf("toilets") >= 0) parts.push("nwr" + at(radius) + "[amenity=toilets];");
    if (kinds.indexOf("hospital") >= 0) parts.push("nwr" + at(radius * 3) + "[amenity=hospital];");
    if (kinds.indexOf("pharmacy") >= 0) parts.push("nwr" + at(radius * 2) + "[amenity=pharmacy];");
    if (kinds.indexOf("atm") >= 0) parts.push("nwr" + at(radius) + "[amenity=atm];", "nwr" + at(radius) + '[amenity=bank][atm="yes"];');
    if (kinds.indexOf("restaurant") >= 0) parts.push("nwr" + at(radius * 2) + '[amenity~"^(restaurant|fast_food)$"];');
    if (kinds.indexOf("cafe") >= 0) parts.push("nwr" + at(radius) + "[amenity=cafe];");
    if (kinds.indexOf("supermarket") >= 0) parts.push("nwr" + at(radius * 2) + "[shop=supermarket];");
    if (kinds.indexOf("car_wash") >= 0) parts.push("nwr" + at(radius * 2) + "[amenity=car_wash];");
    if (kinds.indexOf("car_repair") >= 0) parts.push("nwr" + at(radius * 2) + "[shop=car_repair];");
    if (kinds.indexOf("hotel") >= 0) parts.push("nwr" + at(radius * 2) + '[tourism~"^(hotel|motel|guest_house)$"];');
    if (kinds.indexOf("camping") >= 0) parts.push("nwr" + at(radius * 3) + '[tourism~"^(camp_site|caravan_site)$"];');
    if (kinds.indexOf("bakery") >= 0) parts.push("nwr" + at(radius) + "[shop=bakery];");
    if (kinds.indexOf("bank") >= 0) parts.push("nwr" + at(radius) + "[amenity=bank];");
    if (kinds.indexOf("post") >= 0) parts.push("nwr" + at(radius) + "[amenity=post_office];");
    if (kinds.indexOf("police") >= 0) parts.push("nwr" + at(radius * 2) + "[amenity=police];");
    if (kinds.indexOf("attraction") >= 0) parts.push("nwr" + at(radius * 3) + "[tourism=attraction];");
    if (kinds.indexOf("museum") >= 0) parts.push("nwr" + at(radius * 2) + "[tourism=museum];");
    if (kinds.indexOf("cinema") >= 0) parts.push("nwr" + at(radius * 2) + "[amenity=cinema];");
    if (kinds.indexOf("theme_park") >= 0) parts.push("nwr" + at(radius * 5) + "[tourism=theme_park];");
    if (kinds.indexOf("zoo") >= 0) parts.push("nwr" + at(radius * 5) + "[tourism=zoo];");
    if (kinds.indexOf("beach") >= 0) parts.push("nwr" + at(radius * 5) + "[natural=beach];");
    if (kinds.indexOf("station") >= 0) parts.push("nwr" + at(radius * 3) + '[railway~"^(station|halt)$"];');
    if (kinds.indexOf("airport") >= 0) parts.push("nwr" + at(radius * 8) + "[aeroway=aerodrome];");
    if (kinds.indexOf("car_rental") >= 0) parts.push("nwr" + at(radius * 2) + "[amenity=car_rental];");
    return parts.length ? "[out:json][timeout:15];(" + parts.join("") + ");out center tags 600;" : "";
  }
  // Overpass, the free service behind all of it, is often busy: the next
  // mirror is tried after a failure (or the card's own `overpass:`, one or a list).
  var GPS_OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
  var gpsOverpassAt = 0;
  function gpsOverpass(config, query) {
    var list = config && config.overpass ? [].concat(config.overpass) : GPS_OVERPASS;
    var url = String(list[gpsOverpassAt % list.length]);
    // A hanging request must not hold the queue for ever: 20 s, then it is a
    // failure like another (the next mirror is tried).
    var ctl = typeof AbortController == "function" ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 20000) : null;
    var stop = function () { if (timer) clearTimeout(timer); };
    return fetch(url, { method: "POST", body: "data=" + encodeURIComponent(query), headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: ctl ? ctl.signal : undefined })
      .then(function (r) { stop(); if (!r.ok) throw new Error("overpass " + r.status); return r.json(); })
      .catch(function (e) { stop(); gpsOverpassAt++; throw e; });
  }
  // The map cut in squares (web tiles at zoom 13, about 3 km): the points are
  // read once per square and kept, so the whole view fills and stays filled.
  var GPS_TILE_Z = 13;
  function gpsTileOf(p, z) {
    var n = Math.pow(2, z), la = gpsRad(Math.max(-85, Math.min(85, p[1])));
    return [Math.floor((p[0] + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n)];
  }
  function gpsTileBox(x, y, z) {
    var n = Math.pow(2, z), lat = function (yy) { return Math.atan(Math.sinh(Math.PI * (1 - 2 * yy / n))) * 180 / Math.PI; };
    return { w: x / n * 360 - 180, e: (x + 1) / n * 360 - 180, n: lat(y), s: lat(y + 1) };
  }
  // The points' query for one square: every kind asked, nothing cut off.
  function gpsPoiTileQuery(b, kinds) {
    var parts = [], has = function (k) { return kinds.indexOf(k) >= 0; };
    if (has("camera")) parts.push("node[highway=speed_camera];");
    if (has("fuel")) parts.push("nwr[amenity=fuel];");
    if (has("charging")) parts.push("nwr[amenity=charging_station];");
    if (has("parking")) parts.push('nwr[amenity=parking][access!~"^(private|no|customers)$"];');
    if (has("rest")) parts.push('nwr[highway~"^(rest_area|services)$"];');
    if (has("toilets")) parts.push("nwr[amenity=toilets];");
    if (has("hospital")) parts.push("nwr[amenity=hospital];");
    if (has("pharmacy")) parts.push("nwr[amenity=pharmacy];");
    if (has("atm")) parts.push("nwr[amenity=atm];", 'nwr[amenity=bank][atm="yes"];');
    if (has("restaurant")) parts.push('nwr[amenity~"^(restaurant|fast_food)$"];');
    if (has("cafe")) parts.push("nwr[amenity=cafe];");
    if (has("supermarket")) parts.push("nwr[shop=supermarket];");
    if (has("car_wash")) parts.push("nwr[amenity=car_wash];");
    if (has("car_repair")) parts.push("nwr[shop=car_repair];");
    if (has("hotel")) parts.push('nwr[tourism~"^(hotel|motel|guest_house)$"];');
    if (has("camping")) parts.push('nwr[tourism~"^(camp_site|caravan_site)$"];');
    if (has("bakery")) parts.push("nwr[shop=bakery];");
    if (has("bank")) parts.push("nwr[amenity=bank];");
    if (has("post")) parts.push("nwr[amenity=post_office];");
    if (has("police")) parts.push("nwr[amenity=police];");
    if (has("attraction")) parts.push("nwr[tourism=attraction];");
    if (has("museum")) parts.push("nwr[tourism=museum];");
    if (has("cinema")) parts.push("nwr[amenity=cinema];");
    if (has("theme_park")) parts.push("nwr[tourism=theme_park];");
    if (has("zoo")) parts.push("nwr[tourism=zoo];");
    if (has("beach")) parts.push("nwr[natural=beach];");
    if (has("station")) parts.push('nwr[railway~"^(station|halt)$"];');
    if (has("airport")) parts.push("nwr[aeroway=aerodrome];");
    if (has("car_rental")) parts.push("nwr[amenity=car_rental];");
    if (!parts.length) return "";
    // Many cameras are only mapped as an « enforcement » relation (speed,
    // average speed, red light) whose device is a plain point: read too.
    var enf = has("camera") ? 'rel[type=enforcement][enforcement~"^(maxspeed|average_speed|traffic_signals)$"];out body;node(r:"device");out skel;' : "";
    return "[out:json][timeout:25][bbox:" + [b.s, b.w, b.n, b.e].map(function (v) { return v.toFixed(5); }).join(",") + "];(" + parts.join("") + ");out center tags;" + enf;
  }
  // ----- the roads and their limits: OpenStreetMap's ways, square by square -----
  // Two grids: the big roads (motorways, trunks, primaries) in squares of
  // about 7 km, read far ahead; every road in squares of about 800 m, read
  // around the car and ahead of it. Each square is read once, kept for the
  // drive and stored on the screen for 30 days: a usual trip needs no network.
  var GPS_WAYS_MAJOR = "^(motorway|trunk|primary)(_link)?$";
  var GPS_WAYS_ALL = "^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road)(_link)?$";
  var GPS_WAY_Z = { major: 12, minor: 15 }, GPS_WAY_TAGS = ["highway", "maxspeed", "maxspeed:forward", "maxspeed:backward", "zone:maxspeed", "maxspeed:type", "source:maxspeed", "name", "ref", "motorroad"];
  function gpsWayQuery(b, major) {
    return "[out:json][timeout:25][bbox:" + [b.s, b.w, b.n, b.e].map(function (v) { return v.toFixed(5); }).join(",") + '];way[highway~"' + (major ? GPS_WAYS_MAJOR : GPS_WAYS_ALL) + '"];out tags geom;';
  }
  // A way with the box around it (30 m of margin), for a quick « not this one ».
  function gpsWayBox(w) {
    var x0 = 180, y0 = 90, x1 = -180, y1 = -90;
    w.geom.forEach(function (q) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; });
    w.box = [x0 - 0.0005, y0 - 0.00035, x1 + 0.0005, y1 + 0.00035];
    return w;
  }
  function gpsWays(elements) {
    var out = [];
    (elements || []).forEach(function (e) {
      if (e.type !== "way" || !Array.isArray(e.geometry)) return;
      var t = e.tags || {}, tags = {}, piece = [];
      GPS_WAY_TAGS.forEach(function (k) { if (t[k] != null) tags[k] = t[k]; });
      var flush = function () { if (piece.length > 1) out.push(gpsWayBox({ id: e.id, tags: tags, geom: piece })); piece = []; };
      e.geometry.forEach(function (q) { if (!q || typeof q.lat !== "number") { flush(); return; } piece.push([Math.round(q.lon * 1e6) / 1e6, Math.round(q.lat * 1e6) / 1e6]); });
      flush();
    });
    return out;
  }
  // The screen's own store (IndexedDB): the squares read, for 30 days.
  var gpsDb = null, GPS_KEEP_MS = 30 * 86400000;
  // An empty square is believed six hours only: a network's silent moment
  // must not starve a square of its places for a month.
  var GPS_EMPTY_KEEP = 6 * 3600000;
  function gpsStore() {
    if (gpsDb) return gpsDb;
    gpsDb = new Promise(function (resolve) {
      try {
        var rq = window.indexedDB.open("igor-gps", 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore("ways"); };
        rq.onsuccess = function () {
          var db = rq.result;
          // Old squares go, once per page.
          try {
            var cur = db.transaction("ways", "readwrite").objectStore("ways").openCursor();
            cur.onsuccess = function () { var c = cur.result; if (!c) return; if (!c.value || Date.now() - c.value.at > GPS_KEEP_MS) c.delete(); c.continue(); };
          } catch (e) { /* kept */ }
          resolve(db);
        };
        rq.onerror = rq.onblocked = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
    return gpsDb;
  }
  function gpsStoreGet(key) {
    return gpsStore().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try { var rq = db.transaction("ways").objectStore("ways").get(key); rq.onsuccess = function () { resolve(rq.result || null); }; rq.onerror = function () { resolve(null); }; }
        catch (e) { resolve(null); }
      });
    });
  }
  function gpsStorePut(key, value) {
    gpsStore().then(function (db) { try { if (db) db.transaction("ways", "readwrite").objectStore("ways").put(value, key); } catch (e) { /* full, private mode */ } });
  }
  window.__igorGpsWays = { parse: gpsWays, query: gpsWayQuery, get: gpsStoreGet };
  // Where a point lies from the car: metres ahead (negative: behind) and
  // metres to the side of the car's way.
  function gpsRelative(from, to, heading) {
    var d = gpsDist(from, to), ahead = gpsAhead(from, to, heading);
    return { d: d, ahead: ahead, side: Math.sqrt(Math.max(0, d * d - ahead * ahead)) };
  }
  window.__igorGpsPoi = { tileOf: gpsTileOf, tileBox: gpsTileBox, tileQuery: gpsPoiTileQuery, parse: gpsPois, query: gpsPoiQuery, watches: gpsCameraWatches, direction: gpsTagDirection, shield: gpsShield, relative: gpsRelative };
  // The points' icons, drawn once (no image to load, nothing to host).
  function gpsPoiIcons() {
    // Drawn at twice their size (sharp when shown large on the map).
    var S = 96, out = {};
    var draw = function (name, fn) {
      var c = document.createElement("canvas"); c.width = S; c.height = S;
      var g = c.getContext("2d");
      g.scale(2, 2);
      g.lineJoin = "round"; g.lineCap = "round";
      fn(g);
      out[name] = g.getImageData(0, 0, S, S);
    };
    var disc = function (g, fill, ring) { g.beginPath(); g.arc(24, 24, 20, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); g.lineWidth = 4; g.strokeStyle = ring || "#07080a"; g.stroke(); };
    var letter = function (g, txt, color, size) { g.fillStyle = color; g.font = "700 " + (size || 24) + "px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, 24, 25); };
    // The radar as the house draws it: a dark tile, the camera in a thin
    // off-white line, one red spark — the red stays the alert's alone.
    draw("camera", function (g) {
      g.fillStyle = "#14161a"; g.strokeStyle = "#2a2d33"; g.lineWidth = 1.5;
      g.beginPath(); g.roundRect ? g.roundRect(5, 5, 38, 38, 9) : g.rect(5, 5, 38, 38); g.fill(); g.stroke();
      g.strokeStyle = "#e9e4da"; g.lineWidth = 2;
      g.beginPath(); g.roundRect ? g.roundRect(15.5, 19, 13, 9, 2) : g.rect(15.5, 19, 13, 9); g.stroke();
      g.beginPath(); g.moveTo(28.5, 21.5); g.lineTo(33, 19.5); g.lineTo(33, 27.5); g.lineTo(28.5, 25.5); g.closePath(); g.stroke();
      g.beginPath(); g.arc(20, 23.5, 2.2, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(22, 28); g.lineTo(22, 36); g.moveTo(17.5, 36); g.lineTo(26.5, 36); g.stroke();
      g.fillStyle = "#e5323b";
      g.beginPath(); g.moveTo(24, 11); g.lineTo(27, 11); g.lineTo(25, 14.5); g.lineTo(27.5, 14.5); g.lineTo(22.5, 20); g.lineTo(24.2, 16); g.lineTo(21.8, 16); g.closePath(); g.fill();
    });
    draw("fuel", function (g) {
      disc(g, "#d9a441");
      g.fillStyle = "#07080a"; g.fillRect(14, 13, 13, 22); g.fillStyle = "#d9a441"; g.fillRect(17, 16, 7, 6);
      g.strokeStyle = "#07080a"; g.lineWidth = 3; g.beginPath(); g.moveTo(27, 18); g.lineTo(33, 22); g.lineTo(33, 31); g.stroke();
    });
    draw("charging", function (g) {
      disc(g, "#5cc28f");
      g.fillStyle = "#07080a"; g.beginPath(); g.moveTo(27, 9); g.lineTo(15, 27); g.lineTo(23, 27); g.lineTo(20, 39); g.lineTo(33, 20); g.lineTo(25, 20); g.closePath(); g.fill();
    });
    draw("parking", function (g) {
      g.fillStyle = "#2f6fd6"; g.strokeStyle = "#07080a"; g.lineWidth = 4;
      g.beginPath(); g.roundRect ? g.roundRect(5, 5, 38, 38, 7) : g.rect(5, 5, 38, 38); g.fill(); g.stroke();
      letter(g, "P", "#fff", 28);
    });
    draw("rest", function (g) {
      disc(g, "#2f8a3e");
      g.fillStyle = "#fff"; g.beginPath(); g.moveTo(24, 10); g.lineTo(34, 26); g.lineTo(14, 26); g.closePath(); g.fill(); g.fillRect(22, 26, 4, 10);
    });
    draw("toilets", function (g) { disc(g, "#5a5f66"); letter(g, "WC", "#fff", 17); });
    draw("hospital", function (g) {
      g.fillStyle = "#2f6fd6"; g.strokeStyle = "#07080a"; g.lineWidth = 4;
      g.beginPath(); g.roundRect ? g.roundRect(5, 5, 38, 38, 7) : g.rect(5, 5, 38, 38); g.fill(); g.stroke();
      letter(g, "H", "#fff", 28);
    });
    draw("pharmacy", function (g) {
      disc(g, "#2fbf71");
      g.fillStyle = "#fff"; g.fillRect(20, 12, 8, 24); g.fillRect(12, 20, 24, 8);
    });
    draw("atm", function (g) { disc(g, "#8d7bf0"); letter(g, "\u20ac", "#fff", 26); });
    draw("restaurant", function (g) {
      disc(g, "#e0784a");
      g.strokeStyle = "#fff"; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(17, 11); g.lineTo(17, 17); g.moveTo(21, 11); g.lineTo(21, 17); g.moveTo(25, 11); g.lineTo(25, 17); g.moveTo(21, 17); g.lineTo(21, 36); g.stroke();
      g.beginPath(); g.moveTo(31, 36); g.lineTo(31, 11); g.quadraticCurveTo(36, 17, 31, 22); g.stroke();
    });
    draw("cafe", function (g) {
      disc(g, "#a9714b");
      g.fillStyle = "#fff"; g.beginPath(); g.roundRect ? g.roundRect(13, 17, 15, 12, 2) : g.rect(13, 17, 15, 12); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.beginPath(); g.arc(30, 22, 4, -Math.PI / 2, Math.PI / 2); g.stroke();
      g.beginPath(); g.moveTo(11, 34); g.lineTo(34, 34); g.stroke();
    });
    draw("supermarket", function (g) {
      disc(g, "#39b8c4");
      g.strokeStyle = "#fff"; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(9, 12); g.lineTo(14, 12); g.lineTo(18, 28); g.lineTo(33, 28); g.lineTo(36, 17); g.lineTo(16, 17); g.stroke();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(20, 34, 2.5, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(31, 34, 2.5, 0, Math.PI * 2); g.fill();
    });
    draw("car_wash", function (g) {
      disc(g, "#5aa9e6");
      g.fillStyle = "#fff"; g.beginPath(); g.moveTo(24, 10); g.bezierCurveTo(29, 18, 32, 23, 32, 27); g.arc(24, 27, 8, 0, Math.PI); g.bezierCurveTo(16, 23, 19, 18, 24, 10); g.closePath(); g.fill();
    });
    draw("car_repair", function (g) {
      disc(g, "#a8434a");
      g.strokeStyle = "#fff"; g.lineWidth = 5;
      g.beginPath(); g.arc(16, 16, 6, Math.PI * 0.25, Math.PI * 1.75); g.stroke();
      g.beginPath(); g.moveTo(20, 20); g.lineTo(33, 33); g.stroke();
    });
    draw("hotel", function (g) {
      disc(g, "#7e57c2");
      g.fillStyle = "#fff";
      g.beginPath(); g.arc(15, 20, 3.5, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.roundRect ? g.roundRect(11, 24, 26, 7, 2) : g.rect(11, 24, 26, 7); g.fill();
      g.fillRect(11, 31, 3, 6); g.fillRect(34, 31, 3, 6);
    });
    draw("camping", function (g) {
      disc(g, "#7cb342");
      g.fillStyle = "#fff";
      g.beginPath(); g.moveTo(24, 11); g.lineTo(38, 35); g.lineTo(10, 35); g.closePath(); g.fill();
      g.fillStyle = "#7cb342";
      g.beginPath(); g.moveTo(24, 20); g.lineTo(30, 35); g.lineTo(18, 35); g.closePath(); g.fill();
    });
    draw("bakery", function (g) {
      disc(g, "#f2c14e");
      g.fillStyle = "#fff";
      g.beginPath(); g.ellipse ? g.ellipse(24, 25, 13, 8, 0, 0, Math.PI * 2) : g.arc(24, 25, 10, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#f2c14e"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(17, 20); g.lineTo(20, 30); g.moveTo(24, 18); g.lineTo(24, 32); g.moveTo(31, 20); g.lineTo(28, 30); g.stroke();
    });
    draw("bank", function (g) {
      disc(g, "#5c6bc0");
      g.fillStyle = "#fff";
      g.beginPath(); g.moveTo(24, 9); g.lineTo(37, 17); g.lineTo(11, 17); g.closePath(); g.fill();
      g.fillRect(13, 19, 4, 13); g.fillRect(22, 19, 4, 13); g.fillRect(31, 19, 4, 13);
      g.fillRect(11, 33, 26, 3);
    });
    draw("post", function (g) {
      disc(g, "#f4d35e");
      g.fillStyle = "#fff"; g.fillRect(11, 15, 26, 18);
      g.strokeStyle = "#07080a"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(12, 16); g.lineTo(24, 26); g.lineTo(36, 16); g.stroke();
    });
    draw("police", function (g) {
      disc(g, "#2646a8");
      g.fillStyle = "#fff";
      g.beginPath();
      g.moveTo(24, 10); g.lineTo(35, 14); g.lineTo(35, 24);
      g.quadraticCurveTo(35, 32, 24, 38);
      g.quadraticCurveTo(13, 32, 13, 24);
      g.lineTo(13, 14); g.closePath(); g.fill();
    });
    draw("attraction", function (g) {
      disc(g, "#d81b60");
      g.fillStyle = "#fff"; g.beginPath();
      for (var si = 0; si < 10; si++) {
        var sr = si % 2 ? 5.5 : 13, sa = -Math.PI / 2 + si * Math.PI / 5;
        var sx = 24 + sr * Math.cos(sa), sy = 25 + sr * Math.sin(sa);
        si ? g.lineTo(sx, sy) : g.moveTo(sx, sy);
      }
      g.closePath(); g.fill();
    });
    draw("museum", function (g) { disc(g, "#8d6e63"); letter(g, "M", "#fff", 26); });
    draw("cinema", function (g) {
      disc(g, "#5e35b1");
      g.fillStyle = "#fff";
      g.fillRect(11, 22, 26, 13);
      g.beginPath(); g.moveTo(11, 21); g.lineTo(35, 14); g.lineTo(37, 20); g.lineTo(13, 27); g.closePath(); g.fill();
      g.strokeStyle = "#5e35b1"; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(17, 19); g.lineTo(19, 25); g.moveTo(25, 17); g.lineTo(27, 23); g.moveTo(33, 15); g.lineTo(35, 21); g.stroke();
    });
    draw("theme_park", function (g) {
      disc(g, "#f4511e");
      g.strokeStyle = "#fff"; g.lineWidth = 2.5;
      g.beginPath(); g.arc(24, 21, 11, 0, Math.PI * 2); g.stroke();
      for (var wi = 0; wi < 6; wi++) {
        var wa = wi * Math.PI / 3;
        g.beginPath(); g.moveTo(24, 21); g.lineTo(24 + 11 * Math.cos(wa), 21 + 11 * Math.sin(wa)); g.stroke();
      }
      g.beginPath(); g.moveTo(24, 32); g.lineTo(19, 38); g.moveTo(24, 32); g.lineTo(29, 38); g.moveTo(24, 32); g.lineTo(24, 21); g.stroke();
    });
    draw("zoo", function (g) {
      disc(g, "#9ccc65");
      g.fillStyle = "#fff";
      g.beginPath(); g.ellipse ? g.ellipse(24, 29, 7, 5.5, 0, 0, Math.PI * 2) : g.arc(24, 29, 6, 0, Math.PI * 2); g.fill();
      [[15, 20, 3], [21, 15, 3], [27, 15, 3], [33, 20, 3]].forEach(function (t) { g.beginPath(); g.arc(t[0], t[1], t[2], 0, Math.PI * 2); g.fill(); });
    });
    draw("beach", function (g) {
      disc(g, "#00acc1");
      g.fillStyle = "#fff";
      g.beginPath(); g.arc(24, 21, 12, Math.PI, 0); g.closePath(); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(24, 21); g.lineTo(24, 38); g.stroke();
    });
    draw("station", function (g) {
      disc(g, "#78909c");
      g.fillStyle = "#fff";
      g.beginPath(); g.roundRect ? g.roundRect(15, 9, 18, 23, 5) : g.rect(15, 9, 18, 23); g.fill();
      g.fillStyle = "#78909c";
      g.fillRect(18, 13, 12, 6); g.fillRect(18, 22, 12, 5);
      g.fillStyle = "#fff";
      g.beginPath(); g.arc(19, 36, 2, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(29, 36, 2, 0, Math.PI * 2); g.fill();
    });
    draw("airport", function (g) {
      disc(g, "#607d8b");
      g.fillStyle = "#fff";
      g.beginPath();
      g.moveTo(24, 8); g.lineTo(27, 20); g.lineTo(38, 28); g.lineTo(38, 31); g.lineTo(27, 28); g.lineTo(26, 34); g.lineTo(30, 37); g.lineTo(30, 39); g.lineTo(24, 37); g.lineTo(18, 39); g.lineTo(18, 37); g.lineTo(22, 34); g.lineTo(21, 28); g.lineTo(10, 31); g.lineTo(10, 28); g.lineTo(21, 20); g.closePath(); g.fill();
    });
    draw("car_rental", function (g) {
      disc(g, "#a1887f");
      g.fillStyle = "#fff";
      g.beginPath();
      g.moveTo(10, 29); g.lineTo(12, 23); g.lineTo(18, 23); g.lineTo(22, 16); g.lineTo(31, 16); g.lineTo(35, 23); g.lineTo(38, 23); g.lineTo(38, 29); g.closePath(); g.fill();
      g.fillStyle = "#a1887f";
      g.beginPath(); g.arc(16, 29, 3, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(31, 29, 3, 0, Math.PI * 2); g.fill();
    });
    return out;
  }
  // The traffic's kinds: their colour and icon in the alert.
  var GPS_INCIDENT = {
    closed: { color: "#e5323b", icon: "mdi:road-variant" }, accident: { color: "#e5323b", icon: "mdi:car-emergency" },
    danger: { color: "#d9a441", icon: "mdi:alert" }, lane: { color: "#d9a441", icon: "mdi:arrow-collapse-horizontal" },
    works: { color: "#d9a441", icon: "mdi:account-hard-hat" }, jam: { color: "#e5823b", icon: "mdi:car-multiple" },
    weather: { color: "#59d0e0", icon: "mdi:weather-pouring" }, breakdown: { color: "#d9a441", icon: "mdi:car-wrench" },
    other: { color: "#d9a441", icon: "mdi:alert-circle-outline" }
  };

  class IgorGpsCard extends HTMLElement {
    setConfig(config) {
      if (!config || !config.entity) throw new Error("igor-gps-card: entity est requis (le device_tracker de l'autoradio)");
      this.config = Object.assign({ zoom: 16, pitch: 45, heading_up: true, follow_pause: 15, theme: "sombre", snap: 50 }, config);
      this._ttStyle = this._tilesStyle = null;
      this.headingUp = this.config.heading_up !== false;
      // compact: the card standing small in a dashboard's view — no buttons
      // (too small for a finger, and the map is a window, not a cockpit), a
      // tap anywhere opens it full.
      this.classList.toggle("compact", config.compact === true);
      this.classList.toggle("edge", config.edge_to_edge === true);
      // The page told it may draw under the notch (the cut-out's band is then
      // the map's, not a grey strip).
      if (config.edge_to_edge === true) {
        var vp = document.querySelector('meta[name="viewport"]');
        if (vp && !/viewport-fit\s*=\s*cover/.test(vp.content)) vp.content += ", viewport-fit=cover";
        // The status bar and the notch's band are the system's: only the
        // browser's real fullscreen gives them to the page. It needs a touch:
        // the first one on the map asks for it (and again after it was left).
        if (!this.edgeWired) {
          this.edgeWired = true;
          this.addEventListener("pointerdown", () => {
            // The card itself in fullscreen: drawn in the page's top layer,
            // over everything and out of any container that would hold it.
            if (this.config.edge_to_edge !== true || document.fullscreenElement || !this.requestFullscreen) return;
            try { this.requestFullscreen({ navigationUI: "hide" }).catch(() => {}); } catch (e) { /* not offered here */ }
          }, { passive: true });
        }
      }
    }
    getCardSize() { return 6; }
    getGridOptions() { return { columns: 12, rows: 4, min_rows: 3 }; }
    set hass(hass) {
      try { this.setHass(hass); } catch (e) { igorFault(this, e); }
    }
    setHass(hass) {
      var prev = this._hass, c = this.config;
      this._hass = hass;
      this.hassN = (this.hassN || 0) + 1;
      if (!this.root) this.build();
      if (this.m3win && this.m3win.isConnected) this.m3win.hass = hass;
      // The look set from the head unit: applied at once, live.
      if (c.settings) {
        var lst = hass.states[c.settings], lv = lst && !/^(unknown|unavailable)$/.test(lst.state) ? lst.state : lst ? "" : null;
        if (lv !== this.lookStr) { this.lookStr = lv; this.look = lv == null ? null : map3dResolve(lv); if (this.map) this.applyLook(); }
      }
      // Running: only when one of the card's own entities changed — the house
      // changes many times a second (the car's readings), and each read() redid
      // the card's work for nothing.
      if (prev && !this.loading && this.watched().every(function (id) { return prev.states[id] === hass.states[id]; })) return;
      // Only when what the card shows changed (not at every change in the house).
      if (prev && this.loading && [c.entity, c.fallback_entity, c.speed_entity, c.speed_limit_entity, c.destination, c.announce, c.route_choice, "sun.sun", "zone.home", "sensor.igor_prochain_depart", this.appTracker].concat(this.presenceIds()).every(function (id) { return !id || prev.states[id] === hass.states[id]; })) return;
      this.read();
    }
    // Every entity the card's options name (an « x.y » value), and the sun.
    watched() {
      if (this.watchList) return this.watchList;
      var out = ["sun.sun"], walk = (v) => {
        if (typeof v === "string") { if (/^[a-z_]+\.[a-z0-9_]+$/.test(v) && !/^(https?|app|mdi)/.test(v)) out.push(v); }
        else if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === "object") Object.keys(v).forEach((k) => walk(v[k]));
      };
      walk(this.config || {});
      if (this._hass) { out.push("zone.home", "sensor.igor_prochain_depart"); out = out.concat(this.presenceIds()); if (this.appTracker) out.push(this.appTracker); }
      return (this.watchList = out.filter((x, i, a) => a.indexOf(x) === i));
    }
    connectedCallback() {
      clearTimeout(this.dropT);
      if (this.dropped && !this.map && this._hass) { this.dropped = false; if (this.dropAt) this.restartMap(this.dropAt); else try { this.read(); } catch (e) { igorFault(this, e); } }
      if (this.map && !this.raf) this.raf = requestAnimationFrame(() => this.tick()); if (this.onCmd) window.addEventListener("igor-gps-cmd", this.onCmd);
      // The phone's GPS back at once (not at the next change in the house).
      if (this.config && this._hass && this.phoneGps && this.phoneGps()) { try { this.startLocalGps(); } catch (e) { /* the tracker */ } }
    }
    disconnectedCallback() {
      cancelAnimationFrame(this.raf); this.raf = null;
      if (this.arOn) this.aroundOff(true);
      // A page left (another dashboard): its map is let go after 20 s — a
      // phone gives few 3D contexts, and maps kept alive behind the scenes
      // ran them out (no map drew any more, on any page, until a reload).
      // Back on the page, it is drawn again where it was.
      clearTimeout(this.dropT);
      this.dropT = setTimeout(() => {
        if (this.isConnected || !this.map) return;
        this.dropAt = this.pos || (this.fix && this.fix.point) || null;
        try { if (this.marker) this.marker.remove(); this.map.remove(); } catch (e) { /* gone */ }
        clearTimeout(this.sdkWatch);
        this.map = null; this.marker = null; this.tt = null; this.ttKit = null; this.ttStyle = null; this.tintSdkKey = null; this.spareTheme = null;
        this.ttStyling = null; this.fontSet = false; this.mwKept = null; this.mbPreset = null; this.drvBig = null; this.sizeBase = null; this.loading = false; this.dropped = true;
      }, 20000);
      if (this.onCmd) window.removeEventListener("igor-gps-cmd", this.onCmd);
      if (this.geoWatch != null && navigator.geolocation) { navigator.geolocation.clearWatch(this.geoWatch); this.geoWatch = null; }
      this.sensorsStop();
      clearInterval(this.geoDogT); this.geoDogT = null;
      this.keepAwake(false);
      if (this.appMode) this.appLive(false);
    }
    // local_gps: the head unit's own GPS, straight from the browser. Every
    // tracker fix (GPSLogger → Home Assistant → this screen) arrives seconds
    // late; this one is the position now, as a navigation app gets it.
    // The phone (controls: dock): its own position live as soon as the map
    // opens (the browser asks once for the permission), the tracker's
    // (GPS Logger's, minutes old) only while it does not answer; stopped
    // while the app is in the background (the battery), back when it returns.
    // local_gps: false keeps the tracker alone.
    // The remote screen (display_only: the phone under the head unit) too.
    phoneGps() { return this.config.local_gps !== false && (this.config.controls === "dock" || !!this.config.display_only); }
    startLocalGps() {
      var phone = this.phoneGps();
      if (!(this.config.local_gps || phone) || this.geoWatch != null || this.geoOff) return;
      if (!navigator.geolocation || window.isSecureContext === false) { this.geoOff = true; return; }
      if (phone && !this.geoVis) {
        this.geoVis = () => {
          if (document.hidden) { if (this.geoWatch != null) { navigator.geolocation.clearWatch(this.geoWatch); this.geoWatch = null; } this.localAt = 0; this.sensorsStop(); this.keepAwake(false); if (this.appMode) this.appLive(false); }
          else if (this.isConnected && this.appMode) { this.appBeat = Date.now(); this.appLive(true, true); }
          else if (this.isConnected) { this.startLocalGps(); this.keepAwake(true); }
        };
        document.addEventListener("visibilitychange", this.geoVis);
      }
      if (document.hidden) return;
      if (phone) this.sensorsStart();
      // In Home Assistant's app the page's own GPS stays silent: the app's at once.
      if (phone && this.inHaApp() && !this.appMode) { this.appBeat = Date.now(); this.appLive(true); this.geoDog(); }
      this.geoWatch = navigator.geolocation.watchPosition((pos) => {
        var c = pos.coords, p = [c.longitude, c.latitude];
        // A screen far from the car (a phone at home showing the head unit's
        // dashboard) is not the car: its position is ignored. On the phone's
        // own map, the phone is where you are: always taken.
        var st = this.pickSource && this.pickSource(), a = (st && st.attributes) || {};
        if (!phone && typeof a.latitude === "number" && gpsDist(p, [a.longitude, a.latitude]) > 3000) { this.localAt = 0; return; }
        if (phone && !this.localAt && !this.geoTold) { this.geoTold = true; this.toast("Position en direct du téléphone", 2500); }
        this.livePos = p; this.livePosAt = Date.now();
        this.localAt = performance.now();
        if (this.locState !== "live") { this.locState = "live"; this.locateUi(); }
        if (!this.map && !this.loading && this._hass) { setTimeout(() => { try { if (!this.map) this.read(); } catch (e) { igorFault(this, e); } }, 0); }
        this.publishPos(p, c.accuracy, c.speed, c.heading);
        this.localSpeed = c.speed != null && isFinite(c.speed) ? c.speed : null;
        this.accuracy = c.accuracy || 0;
        this.onFix(p, c.heading != null && isFinite(c.heading) ? c.heading : undefined, this.localSpeed != null ? this.localSpeed : NaN, new Date(pos.timestamp || Date.now()).toISOString());
      }, (err) => {
        // Refused (no permission, not HTTPS): the tracker again, for good.
        this.geoErr = { code: err && err.code, msg: (err && err.message) || "", at: Date.now() };
        if (err && err.code === 1) {
          this.geoOff = true; if (this.geoWatch != null) navigator.geolocation.clearWatch(this.geoWatch); this.geoWatch = null; this.locState = "denied";
          if (phone && !this.appMode) this.appLive(true);
          this.locateUi();
        }
        // A late answer (3) or no signal (2): still watching; the watchdog
        // restarts the watch if nothing comes for a while.
        if (!phone) this.localAt = 0;
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
      this.geoStartAt = Date.now();
      if (phone) { this.geoDog(); this.keepAwake(true); }
    }
    // The Home Assistant app gives its page no position (its WebView): the
    // app itself is asked instead — Igor's server forces its high-accuracy
    // mode on while this map is open (a word every minute) and off after.
    inHaApp() { return /Home ?Assistant/i.test(navigator.userAgent || ""); }
    appLive(on, ask) {
      if (!this._hass || !this._hass.callApi || this.config.app_location === false) return Promise.resolve(null);
      if (on) this.appMode = true;
      return this._hass.callApi("POST", "nives/phone/live", { on: !!on, ask: !!ask, notify: this.config.phone_notify || "" }).then((r) => {
        this.appInfo = r;
        if (r && r.ok && r.tracker && r.tracker !== this.appTracker) { this.appTracker = r.tracker; this.watchList = null; try { this.read(); } catch (e) { /* next change */ } }
        if (r && !r.ok) this.appErr = r.error || "?";
        this.locateUi();
        return r;
      }).catch((e) => { this.appErr = "serveur d'Igor : " + ((e && (e.status_code || e.message)) || "?"); this.locateUi(); return null; });
    }
    appFresh() { var st = this.appTracker && this._hass && this._hass.states[this.appTracker]; return !!(st && Date.now() - (Date.parse(st.last_updated) || 0) < 60000); }
    // « Ma position » (as the usual maps): asks the phone's position on a
    // touch — a browser that refused at the opening (no touch yet, a first
    // prompt dismissed) is asked again — then follows it. Its look says
    // the state: searching (pulsing), live (blue), refused (red).
    locateNow() {
      var G = navigator.geolocation;
      if (this.appMode) {
        this.pitchHold = null; this.setFollow(true);
        this.appLive(true, true);
        this.toast("Position demandée à l'application Home Assistant…", 2500);
        return;
      }
      if (!G || window.isSecureContext === false) { this.locState = "off"; this.locateUi(); this.toast("La position du téléphone demande une adresse https (Nabu Casa ou https://…)", 6000); return; }
      this.geoOff = false; this.geoErr = null; this.locState = "search"; this.locateUi();
      this.pitchHold = null; this.setFollow(true);
      this.toast("Recherche de votre position…", 2500);
      G.getCurrentPosition((pos) => {
        var c = pos.coords, p = [c.longitude, c.latitude];
        this.livePos = p; this.livePosAt = Date.now(); this.localAt = performance.now(); this.accuracy = c.accuracy || 0;
        this.locState = "live"; this.locateUi();
        try { this.onFix(p, undefined, c.speed != null ? c.speed : NaN, new Date(pos.timestamp || Date.now()).toISOString()); } catch (e) { /* the watch will */ }
        if (this.map) this.map.easeTo({ center: p, zoom: Math.max(this.map.getZoom(), 16.5), duration: 700 });
        if (this.geoWatch != null) { try { G.clearWatch(this.geoWatch); } catch (e) { /* gone */ } this.geoWatch = null; }
        this.startLocalGps();
      }, (err) => {
        this.geoErr = { code: err && err.code, msg: (err && err.message) || "", at: Date.now() };
        if (err && err.code === 1) {
          this.geoOff = true; this.locState = "denied";
          // The app's page: its position comes through the app itself.
          this.appLive(true, true).then((r) => {
            if (r && r.ok) { this.toast("Position par l'application Home Assistant (haute précision tant que la carte est ouverte)", 5000); var st = this._hass.states[r.tracker]; if (st && st.attributes.latitude != null && this.map) this.map.easeTo({ center: [st.attributes.longitude, st.attributes.latitude], zoom: Math.max(this.map.getZoom(), 16.5), duration: 700 }); }
            else this.toast("Position refusée par la page, et l'application Home Assistant introuvable : " + ((r && r.error) || this.appErr || "?"), 9000);
          });
        } else {
          this.locState = "off";
          this.toast(err && err.code === 3 ? "Position trop longue à venir : la localisation du téléphone est-elle activée ?" : "Position introuvable : activez la localisation du téléphone", 6000);
        }
        this.locateUi();
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    }
    locateUi() {
      var b = this.$ && this.$("locate");
      if (!b) return;
      var st = this.locState || (this.geoOff ? "denied" : this.localLive && this.localLive() ? "live" : this.geoWatch != null ? "search" : "off");
      if (this.appMode) st = this.appFresh() ? "live" : this.appErr && !(this.appInfo && this.appInfo.ok) ? "denied" : "search";
      if (!this.appMode && st === "live" && !(this.localLive && this.localLive())) st = this.geoWatch != null ? "search" : "off";
      if (!this.appMode && st === "search" && this.localLive && this.localLive()) st = "live";
      this.locState = st;
      if (b.dataset.st === st) return;
      b.dataset.st = st;
      b.firstElementChild.setAttribute("icon", st === "denied" || st === "off" ? "mdi:crosshairs-off" : st === "live" ? "mdi:crosshairs-gps" : "mdi:crosshairs");
      b.title = { live: "Ma position (en direct)", search: "Ma position (recherche…)", denied: "Position refusée : touchez pour réessayer", off: "Position éteinte : touchez pour l'activer" }[st];
    }
    // The phone's GPS kept on, always, while the map is on the screen: every
    // 10 s, a watch gone (the card detached and attached again by Home
    // Assistant) is started again, and a watch silent for 45 s (some phones
    // drop it after errors) is restarted.
    geoDog() {
      if (this.geoDogT) return;
      this.geoDogT = setInterval(() => {
        if (!this.isConnected || document.hidden || !this.phoneGps()) return;
        if (this.geoOff) { if (this.appMode && (!this.appBeat || Date.now() - this.appBeat > (this.appInfo && this.appInfo.ok ? 60000 : 10000))) { this.appBeat = Date.now(); this.appLive(true); } this.locateUi(); return; }
        var silent = Date.now() - Math.max(this.livePosAt || 0, this.geoStartAt || 0);
        if (this.geoWatch == null) { this.geoRestarts = (this.geoRestarts || 0) + 1; this.startLocalGps(); }
        else if (silent > 45000) {
          this.geoRestarts = (this.geoRestarts || 0) + 1;
          try { navigator.geolocation.clearWatch(this.geoWatch); } catch (e) { /* gone */ }
          this.geoWatch = null; this.startLocalGps();
        }
        if (!this.sensOn) this.sensorsStart();
        this.keepAwake(true);
        if (this.appMode && (!this.appBeat || Date.now() - this.appBeat > (this.appInfo && this.appInfo.ok ? 60000 : 10000))) { this.appBeat = Date.now(); this.appLive(true); }
        this.locateUi();
      }, 10000);
    }
    // The screen kept on while the map is open on the phone (a navigation
    // app does the same: the GPS lives with the screen). keep_awake: false: never.
    keepAwake(on) {
      if (this.config.keep_awake === false || !navigator.wakeLock) return;
      if (on && !this.wakeLock && !document.hidden && this.isConnected && !this.wakeAsking) {
        this.wakeAsking = true;
        navigator.wakeLock.request("screen").then((l) => { this.wakeLock = l; l.addEventListener("release", () => { this.wakeLock = null; }); })
          .catch((e) => {
            this.wakeErr = (e && e.message) || "refusé";
            // Some browsers want a touch first: asked again at the next one.
            if (!this.wakeRetry) { this.wakeRetry = () => { this.removeEventListener("pointerdown", this.wakeRetry, true); this.wakeRetry = null; this.keepAwake(true); }; this.addEventListener("pointerdown", this.wakeRetry, true); }
          }).then(() => { this.wakeAsking = false; });
      } else if (!on && this.wakeLock) { try { this.wakeLock.release(); } catch (e) { /* gone */ } this.wakeLock = null; }
    }
    // Live: a fix within 4 s (the head unit, always moving with the car); the
    // phone's within 2 min (a phone standing still is told nothing new).
    // The dot (off the car) or the arrow (in the car: the head unit, its
    // remote screen, a car route, faster than 22 km/h, or the sensors saying
    // « in a vehicle »).
    dotMode(speed) {
      if (this.config.marker === "fleche") return false;
      if (this.config.marker === "point") return true;
      if (this.config.controls === "rail" || this.config.display_only) return false;
      if (this.dest && this.byCar()) return false;
      var v = speed != null ? speed : this.speedMps ? this.speedMps() : 0;
      if (this.sens && this.sens.activity === "vehicule") return false;
      if (this.dotOn === false && v > 4) return false;   // a car stopped at a light keeps its arrow
      return v < 6;
    }
    localLive() { return !!this.localAt && performance.now() - this.localAt < (this.phoneGps() ? 120000 : 4000); }
    // The phone's position given to Home Assistant (device_tracker.igor_telephone,
    // or publish_position: device_tracker.x; false: never), every 15 s at most
    // or at 25 m moved, while the map is open on the screen.
    publishPos(p, acc, speed, heading) {
      // The head unit (controls: rail, its own GPS): the car's place,
      // device_tracker.igor_voiture — Igor's server takes it before GPS Logger's.
      var ent = this.config.publish_position, headUnit = this.config.controls === "rail" && !!this.config.local_gps;
      if (ent === false || !(this.phoneGps() || headUnit) || !this._hass || !this._hass.callApi) return;
      var now = Date.now(), last = this.pubPos;
      if (last && now - last.t < 15000 && gpsDist(last.p, p) < 25) return;
      if (last && now - last.t < (headUnit ? 5000 : 3000)) return;   // the house's history spared
      this.pubPos = { t: now, p: p };
      this._hass.callApi("POST", "nives/phone/position", Object.assign({ entity: typeof ent === "string" ? ent : headUnit ? "device_tracker.igor_voiture" : "device_tracker.igor_telephone", lat: p[1], lon: p[0], acc: acc || 0,
        speed: speed != null && isFinite(speed) ? speed : null, heading: heading != null && isFinite(heading) ? heading : null }, this.sensReport())).catch(() => { /* next fix */ });
    }
    build() {
      try { gpsFontDeclare(); } catch (e) { /* the system's font then */ }
      this.root = this.attachShadow({ mode: "open" });
      this.root.innerHTML = scaled(
        '<link rel="stylesheet" href="' + GPS_MAPLIBRE + '.css" data-ml-css><style>' +
        ":host { display: block; height: 100%; }" +
        // edge_to_edge: the map over the whole screen, the notch's band and the
        // system bars' places included (a phone in portrait or landscape); the
        // buttons and panels keep out of the cut-outs (safe-area insets).
        // edge_to_edge: the card itself fixed over the whole page (as the full
        // mode, which works where the host's own fixing was trapped by the
        // page's containers), above the wall's bar.
        ":host(.edge) ha-card { position: fixed; inset: 0; z-index: 2147481000; height: auto; min-height: 0; border-radius: 0; border: 0; }" +
        ":host(:fullscreen) { width: 100vw; height: 100vh; background: #000; } :host(:fullscreen) ha-card { position: fixed; inset: 0; height: auto; }" +
        ":host(.edge) .btns, :host(.edge) .hud, :host(.edge) .panel, :host(.edge) .side { margin-top: env(safe-area-inset-top, 0px); margin-left: env(safe-area-inset-left, 0px); margin-right: env(safe-area-inset-right, 0px); }" +
        "ha-card { display: block; position: relative; height: 100%; min-height: 240px; overflow: hidden; background: #07080a; border-radius: var(--igor-radius, 3px); }" +
        "#map { position: absolute; inset: 0; touch-action: none; } #map .maplibregl-canvas { touch-action: none; }" +
        ".msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 16px; text-align: center; color: #878c95; font-family: " + MONO + "; font-size: 13px; }" +
        ".msg[hidden] { display: none; } .msg { pointer-events: none; }" +
        ".btns { position: absolute; top: 10px; left: 10px; display: flex; flex-direction: column; gap: 8px; z-index: 2; }" +
        ".compact:not(.full) .btns { display: none; }" +
        ".full .btns button { width: 56px; height: 56px; --mdc-icon-size: 28px; }" +
        // Full, the buttons are bigger: the guidance's banner steps aside, it
        // no longer hides behind them.
        ".full .nav { left: 76px; }" +
        ".btns button { width: 44px; height: 44px; border-radius: var(--igor-radius, 3px); border: 1px solid #22262c; cursor: pointer; background: rgba(7,8,10,0.85); color: #e9e4da; display: grid; place-items: center; --mdc-icon-size: 22px; }" +
        ".btns button[hidden] { display: none; }" +
        // controls: rail — the head unit's dashboard: big written buttons on
        // the right; what the guidance column beside already shows (the next
        // turn, the arrival, the destination) and what it does not need
        // (fullscreen, layers, the unknown-limit sign) are not drawn.
        ".rail .btns { left: auto; right: 10px; gap: 8px; }" +
        ".rail .btns button { width: 118px; height: 52px; display: flex; gap: 8px; justify-content: center; font-family: " + MONO + "; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; --mdc-icon-size: 18px; color: #c9cdd2; }" +
        ".rail .btns button::after { content: attr(data-l); }" +
        ".rail .btns button[hidden] { display: none; }" +
        ".rail #full, .rail #layers, .rail .nav, .rail .eta, .rail .snap, .rail .sign.unk { display: none !important; }" +
        ".rail:not(.withnav) #dest { display: none !important; }" +
        ".rail .hud.lim { right: auto; left: 12px; } .rail .side { right: auto; left: 10px; } .rail .toast { bottom: 24px; }" +
        // The layers' panel: one switch a kind, the driver's own map. It
        // opens beside the buttons' column and follows them when full.
        ".lpanel { position: absolute; top: 10px; left: 64px; z-index: 3; background: rgba(7,8,10,0.94); border: 1px solid #22262c; border-radius: var(--igor-radius, 3px); padding: 12px 14px; display: grid; gap: 8px; max-height: 80%; overflow-y: auto; font-family: " + MONO + "; }" +
        ".lpanel[hidden] { display: none; }" +
        ".full .lpanel { left: 96px; }" +
        ".lpanel b { color: #878c95; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; font-weight: normal; }" +
        ".lpanel label { display: flex; align-items: center; gap: 9px; color: #e9e4da; font-size: 15px; cursor: pointer; white-space: nowrap; }" +
        ".lpanel .dot { width: 14px; height: 14px; border-radius: 50%; flex: none; box-shadow: 0 0 0 1px #07080a; }" +
        ".lpanel input { width: 16px; height: 16px; margin: 0; accent-color: #59d0e0; }" +
        ".offbtn { margin-top: 4px; padding: 8px 10px; border-radius: var(--igor-radius, 3px); border: 1px solid #59d0e0; background: none; color: #59d0e0; font-family: inherit; font-size: 13px; cursor: pointer; }\n" +
        ".portrait .lpanel { left: 56px; }" +
        // The card as the whole screen: the dashboard's bar and neighbours lie
        // beneath it, while its own panels, toasts and popups (its children)
        // keep their place above the map. The map refits through the observer.
        "ha-card.full { position: fixed; inset: 0; z-index: 40; height: auto; min-height: 0; border-radius: 0; }" +
        // A phone held upright (the card taller than wide): the pieces
        // tighten and step aside so nothing sits on the map. Landscape never
        // sees this class — the head unit keeps its full-sized furniture.
        ".portrait .btns { gap: 6px; } .portrait .btns button { width: 40px; height: 40px; --mdc-icon-size: 20px; }" +
        ".portrait .nav { right: 112px; padding: 8px 10px; gap: 10px; --mdc-icon-size: 34px; } .portrait .nav .d { font-size: 22px; } .portrait .nav .t { font-size: 12px; }" +
        ".portrait .hud.lim .sign { width: 56px; height: 56px; } .portrait .snap { top: 76px; }" +
        ".portrait .side { right: 8px; top: 120px; bottom: 140px; width: 96px; } .portrait .alert { padding: 6px 4px; --mdc-icon-size: 24px; } .portrait .alert ha-icon { width: 36px; height: 36px; } .portrait .alert #alS { font-size: 18px; } .portrait .tbar { width: 52px; }" +
        // The bottom of a portrait screen, each on its own row: the street full
        // width, then the speed — a true square — with the toast at its right,
        // the same 6 px the buttons keep. Guided, the eta bar takes the bottom
        // and the row climbs above it. The toast steps aside only while the
        // speed square is actually there; without it, it keeps the whole row.
        ".portrait .street { left: 10px; right: 10px; transform: none; max-width: none; }" +
        ".portrait.guiding .street { bottom: 62px; }" +
        ".portrait .hud.sp { bottom: 51px; } .portrait.guiding .hud.sp { bottom: 101px; }" +
        ".portrait .speed { width: 72px; min-width: 72px; height: 72px; padding: 0; } .portrait .speed b { font-size: 26px; white-space: nowrap; }" +
        ".portrait .toast { left: 10px; right: 10px; transform: none; max-width: none; bottom: 51px; white-space: normal; } .portrait.withspeed .toast { left: 90px; } .portrait.guiding .toast { bottom: 101px; }" +
        ".portrait .eta { left: 10px; right: 10px; gap: 10px; padding: 6px 10px; } .portrait .eta b { font-size: 18px; } .portrait .eta span { font-size: 11px; } .portrait.withspeed .eta { left: 10px; }" +
        ".portrait .ask { bottom: 240px; }" +
        ".hud { position: absolute; z-index: 2; pointer-events: none; }" +
        ".hud.sp { left: 12px; bottom: 12px; } .hud.lim { right: 12px; top: 12px; }" +
        ".speed { min-width: 78px; height: 70px; padding: 0 12px; box-sizing: border-box; border-radius: var(--igor-radius, 3px); background: rgba(7,8,10,0.86); border: 1px solid #22262c; color: #e9e4da;" +
        " display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: 'Chakra Petch', " + MONO + "; line-height: 0.95; }" +
        ".speed b { font-size: 38px; font-weight: 500; font-variant-numeric: tabular-nums; } .speed span { font-size: 11px; color: #878c95; letter-spacing: 0.12em; margin-top: 2px; }" +
        ".speed.over { color: #e5323b; border-color: #e5323b; } .speed[hidden] { display: none; }" +
        ".sign { width: 76px; height: 76px; filter: drop-shadow(0 4px 10px rgba(0,0,0,0.5)); } .sign svg { width: 100%; height: 100%; display: block; } .sign[hidden] { display: none; }" +
        ".sign.over { animation: igor-over 1s ease-in-out infinite; } @keyframes igor-over { 50% { transform: scale(1.07); } }" +
        // The sign never leaves: unknown here, a grey sign barred; the last one
        // seen, greyed, for 2 km after it.
        ".sign .bar { display: none; } .sign.unk .bar { display: inline; } .sign.unk text { display: none; }" +
        ".sign.unk circle:nth-child(2), .sign.stale circle:nth-child(2) { stroke: #9aa0a8; } .sign.stale text { fill: #8a8f96; }" +
        // Cameras, incidents: an alert under the instruction.
        // A warning (a camera, a zone, an incident): a small tile under the
        // limit sign, its distance in large figures, and the card's frame lit
        // red for a camera. The map stays in view.
        ".side { position: absolute; z-index: 3; right: 10px; top: 96px; bottom: 96px; width: 118px; display: flex; flex-direction: column; gap: 8px; pointer-events: none; }" +
        ".alert { flex: none; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 6px; text-align: center; border-radius: var(--igor-radius, 3px); background: rgba(40,10,12,0.95); border: 2px solid #e5323b; color: #e9e4da; font-family: " + MONO + "; --mdc-icon-size: 30px; }" +
        ".alert[hidden] { display: none; } .alert ha-icon { color: #e5323b; width: 46px; height: 46px; border-radius: 50%; background: #fff; display: grid; place-items: center; flex: none; }" +
        ".alert #alS { font-family: 'Chakra Petch', " + MONO + "; font-size: 24px; font-weight: 600; line-height: 1.05; white-space: nowrap; max-width: 100%; }" +
        ".alert b { font-size: 11px; font-weight: 400; letter-spacing: 0.04em; text-transform: uppercase; color: #f3c9cc; line-height: 1.25; }" +
        ".alert .bar2 { width: 100%; height: 5px; margin-top: 5px; background: rgba(229,50,59,0.25); overflow: hidden; } .alert .bar2 i { display: block; height: 100%; background: #e5323b; }" +
        ".alert.ok { background: rgba(10,30,20,0.95); border-color: #5cc28f; } .alert.ok ha-icon { color: #2f8a3e; } .alert.ok b { color: #bfe6d2; } .alert.ok .bar2 i { background: #5cc28f; }" +
        ".alert.inc { background: rgba(40,28,8,0.95); border-color: #d9a441; } .alert.inc ha-icon { color: #b97f14; } .alert.inc b { color: #ecd9ae; } .alert.inc .bar2 i { background: #d9a441; }" +
        ".glow { position: absolute; inset: 0; z-index: 3; pointer-events: none; border: 5px solid #e5323b; box-shadow: inset 0 0 40px rgba(229,50,59,0.55); animation: igor-glow-cam 0.9s ease-in-out infinite; }" +
        ".glow[hidden] { display: none; } @keyframes igor-glow-cam { 50% { opacity: 0.25; } }" +
        "@media (prefers-reduced-motion: reduce) { .glow { animation: none; } }" +
        // The way left as a bar: the car at the bottom, the arrival at the
        // top, orange and red where the traffic is slow; in a jam, the jam
        // alone and when it ends.
        ".tbar { flex: 1; min-height: 0; align-self: flex-end; width: 62px; display: flex; flex-direction: column; align-items: center; text-align: center; padding: 6px 0; border-radius: var(--igor-radius, 3px); background: rgba(7,8,10,0.9); border: 1px solid #22262c; color: #878c95; font-family: " + MONO + "; font-size: 11px; }" +
        ".tbar[hidden] { display: none; } .tbar.in { border-color: #e5323b; } .tbar .top { white-space: nowrap; } .tbar .tk { position: relative; flex: 1; width: 14px; margin: 6px 0 12px; border-radius: 7px; background: #3b8cff; }" +
        ".tbar .tk i { position: absolute; left: 0; width: 14px; border-radius: 7px; } .tbar .tk u { position: absolute; left: -7px; bottom: -10px; width: 28px; height: 28px; border-radius: 50%; background: #59d0e0; border: 3px solid #07080a; box-sizing: border-box; }" +
        ".tbar b { font-family: 'Chakra Petch', " + MONO + "; color: #e9e4da; font-size: 15px; font-weight: 600; white-space: nowrap; } .tbar > span { white-space: nowrap; } .tbar.in .top { color: #e5323b; }" +
        // A closed road on the route: avoid it or not, a touch away.
        ".ask { position: absolute; z-index: 5; left: 50%; bottom: 96px; transform: translateX(-50%); width: min(560px, calc(100% - 32px)); box-sizing: border-box; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 14px 16px; border-radius: var(--igor-radius, 3px); background: rgba(30,8,10,0.96); border: 1px solid #e5323b; color: #e9e4da; font-family: " + MONO + "; font-size: 14px; --mdc-icon-size: 34px; box-shadow: 0 10px 30px rgba(0,0,0,0.6); }" +
        ".ask[hidden] { display: none; } .ask > ha-icon { color: #e5323b; flex: none; } .ask .q { flex: 1; min-width: 180px; } .ask b { display: block; font-family: 'Chakra Petch', " + MONO + "; font-size: 20px; font-weight: 500; } .ask .q div { color: #c9ccd1; margin-top: 3px; }" +
        ".ask .bt { display: flex; gap: 10px; flex: none; } .ask button { font: inherit; font-size: 16px; min-height: 52px; padding: 0 20px; border-radius: var(--igor-radius, 3px); border: 1px solid #22262c; background: #12171c; color: #e9e4da; cursor: pointer; }" +
        ".ask button.yes { background: #e5323b; border-color: #e5323b; color: #fff; }" +
        // The road where the car is, at the bottom when not guided.
        ".street { position: absolute; z-index: 2; bottom: 12px; left: 50%; transform: translateX(-50%); max-width: 55%; padding: 6px 14px; border-radius: var(--igor-radius, 3px); background: rgba(7,8,10,0.88); border: 1px solid #22262c; color: #e9e4da; font-family: " + MONO + "; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }" +
        ".street[hidden] { display: none; }" +
        // A word for a few seconds (a detour, the voice's setting): small, above the bottom bar.
        ".toast { position: absolute; z-index: 3; left: 50%; bottom: 96px; transform: translateX(-50%); max-width: 80%; padding: 8px 14px; border-radius: var(--igor-radius, 3px); background: rgba(7,8,10,0.94); border: 1px solid #f08c1a; border-left: 4px solid #f08c1a; color: #e9e4da; font-family: " + MONO + "; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }" +
        // The phone that stopped answering: said once, then a band that stays
        // while it lasts — a toast of 5 s is missed, driving blind is worse.
        ".toast[hidden] { display: none; } .toast b { color: #f08c1a; font-weight: 500; } .toast button { font: inherit; margin-left: 12px; background: none; border: 1px solid #22262c; color: #878c95; padding: 2px 8px; border-radius: 2px; cursor: pointer; }" +
        ".shield { display: inline-block; padding: 1px 6px; margin-right: 8px; border-radius: 3px; font-family: 'Barlow Condensed', 'Roboto Condensed', 'Arial Narrow', sans-serif; font-weight: 700; font-size: 0.86em; line-height: 1.25; letter-spacing: 0.02em; vertical-align: 1px; white-space: nowrap; background: #e9e4da; color: #111; box-shadow: inset 0 0 0 1.5px currentColor; }" +
        ".shield.a, .shield.n { background: #d33; color: #fff; } .shield.e { background: #2f8a3e; color: #fff; } .shield.d { background: #f2c200; color: #111; } .shield.m { background: #2a9fd6; color: #fff; }" +
        ".nav .x { font-size: 12px; color: #878c95; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .nav .x[hidden] { display: none; }" +
        ".eta .st { flex: none; max-width: 40%; color: #e9e4da; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border-left: 1px solid #22262c; padding-left: 14px; display: block; -webkit-line-clamp: unset; }" +
        // The routes to choose from, and the lanes to take.
        // The routes drawn on the map: their list a sheet at the bottom, the map seen above it.
        ".rpanel.sheet { top: auto; max-height: 46%; border-radius: 16px 16px 0 0; padding-top: 10px; box-shadow: 0 -8px 24px rgba(0,0,0,.35); }" +
        ".rpanel.sheet .ropt { padding-top: 8px; padding-bottom: 8px; } .rpanel.sheet .ropt b { font-size: 20px; }" +
        ".rpanel .ropt { gap: 14px; } .rpanel .ropt.sel { border-color: #59d0e0; } .rpanel .ropt .dot { width: 14px; height: 14px; border-radius: 50%; flex: none; }" +
        ".rpanel .ropt b { font-family: 'Chakra Petch', " + MONO + "; font-size: 24px; font-weight: 500; } .rpanel .ropt .r { margin-left: auto; text-align: right; font-size: 15px; }" +
        // Each route's cost: tolls (HERE) + fuel, and the total.
        ".rpanel .ropt .wxl { display: block; margin-top: 2px; font-size: 12px; color: #6cc4f5; } .rpanel .ropt .wxl.bad { color: #e5a04c; } .rpanel .ropt .wxl:empty { display: none; }" +
        ".rpanel .ropt .cost { display: block; margin-top: 3px; font-size: 12px; color: #c9ccd1; white-space: normal; overflow-wrap: anywhere; } .rpanel .ropt > div:not(.r) { min-width: 0; flex: 1 1 auto; } .rpanel .ropt .cost em { font-style: normal; color: #c792ea; } .rpanel .ropt .cost strong { font-weight: 500; color: #e9e4da; }" +
        ".rpanel .seg { display: flex; gap: 8px; margin-top: auto; } .rpanel .seg button { flex: 1; justify-content: center; font-size: 13px; padding: 10px 6px; } .rpanel .seg button.on { border-color: #59d0e0; color: #59d0e0; }" +
        ".nav .l { display: flex; margin-top: 6px; height: 40px; } .nav .l[hidden] { display: none; } .nav .l svg { height: 100%; width: auto; max-width: 100%; }" +
        ".nav .l span.go { border-color: #59d0e0; color: #07080a; background: #59d0e0; }" +
        // The stations' panel: the list stays a list (a name, a place, a
        // detour); the prices live behind each row's « Voir prix », in their
        // own window — the list breathes, the figures stand where the eye
        // is sent for them.
        ".fpanel .vp { flex: none; width: auto; min-width: 0; padding: 0 12px; display: flex; align-items: center; gap: 6px; justify-content: center; font-size: 12px; letter-spacing: 0.04em; color: #59d0e0; border-color: #2a545c; white-space: nowrap; }" +
        ".fpanel .vp ha-icon { --mdc-icon-size: 16px; color: #59d0e0; }" +
        // The sort chips and the fuel chosen; each row's price large, the cheapest green.
        ".fpanel .fsort { display: flex; flex-wrap: wrap; gap: 6px; padding: 2px 0 8px; } .fpanel .fsort button { width: auto; min-height: 38px; padding: 0 12px; font-size: 13px; color: #8a9099; justify-content: center; }" +
        ".fpanel .fsort button.on { color: #59d0e0; border-color: #59d0e0; background: #123c44; } .fpanel .fsort .fk { margin-left: auto; gap: 6px; color: #e9e4da; } .fpanel .fsort .fk .fico { height: 22px; }" +
        ".fpanel .row2 .fn { flex: 1; min-width: 0; } .fpanel .row2 .fpz { flex: none; margin-left: 8px; font-family: 'Chakra Petch', " + MONO + "; font-size: 19px; font-variant-numeric: tabular-nums; color: #e9e4da; }" +
        // A phone held upright: the station across the whole width, its buttons under it.
        ".portrait .fpanel .row2 { flex-wrap: wrap; } .portrait .fpanel .row2 > button:first-child { flex: 1 1 100%; } .portrait .fpanel .row2 > button:not(:first-child) { flex: 1 1 40%; min-height: 40px; }" +
        ".portrait .fpanel .fsort .fk { margin-left: 0; }" +
        ".fpanel .row2.best .fpz { color: #5cc28f; } .fpanel .row2.best > button:first-child { border-color: #2f6b4a; background: rgba(92,194,143,.08); } .fpanel .row2 .fpz.dry { color: #e0675f; font-size: 14px; } .fpanel .row2 .fpz.na { color: #6b717a; font-size: 14px; }" +
        // The prices' window: a card over the map, the station's whole board
        // — one fuel a line, the badge on the left, the figure and its unit
        // on the right, the ruptures' word where a price would stand.
        ".pprice { position: absolute; inset: 0; z-index: 6; display: flex; align-items: center; justify-content: center; background: rgba(4,5,7,0.6); padding: 18px; }" +
        ".pprice[hidden] { display: none; }" +
        ".pprice .pp-card { width: min(340px, 100%); max-height: 82%; overflow: auto; background: rgba(10,12,15,0.97); border: 1px solid #22262c; border-radius: var(--igor-radius, 3px); padding: 12px 14px; box-sizing: border-box; }" +
        ".pprice .pph { display: flex; justify-content: space-between; align-items: center; gap: 8px; }" +
        ".pprice .pph span { font-family: 'Chakra Petch', " + MONO + "; font-size: 15px; font-weight: 600; color: #e9e4da; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }" +
        ".pprice .pph .ic { width: 30px; height: 30px; min-height: 0; padding: 0; justify-content: center; flex: none; }" +
        ".pprice .pp-addr { color: #878c95; font-family: " + MONO + "; font-size: 11.5px; margin: 3px 0 8px; }" +
        ".pprice .pp-list { display: flex; flex-direction: column; }" +
        ".pprice .pp-list .fl { display: flex; align-items: center; gap: 8px; padding: 8px 0; border-top: 1px solid #1a1e24; font-family: 'Chakra Petch', " + MONO + "; font-size: 15px; font-weight: 600; color: #e9e4da; }" +
        ".pprice .pp-list .fl:first-child { border-top: none; }" +
        ".pprice .pp-list .fl .fico { height: 24px; }" +
        ".pprice .pp-list .fl b { margin-left: auto; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }" +
        ".pprice .pp-list .fl small { font-family: " + MONO + "; font-size: 10px; font-weight: 400; color: #878c95; }" +
        ".pprice .pp-list .fl .dry, .pprice .pp-list .fl .np { margin-left: auto; }" +
        // The station's prices in the tap popup: one fuel a line, all the
        // same size — no fuel a favourite above the others — each with its
        // unit; a rupture says the trade's own word in the small red.
        // The fuels' badges: the pumps' own labels, one height everywhere,
        // their width the words' own, kept on the text's line by the flex's
        // own hand.
        ".fico { height: 22px; width: auto; flex: none; }" +
        ".ftag { display: flex; align-items: center; gap: 5px; padding: 2px 7px; border-radius: 3px; background: rgba(7,8,10,0.88); border: 1px solid #22262c; font-family: 'Chakra Petch', " + MONO + "; font-size: 13px; font-weight: 600; color: #e9e4da; pointer-events: none; white-space: nowrap; }" +
        ".ftag img { height: 14px; max-width: 52px; object-fit: contain; background: #f4f1ea; border-radius: 2px; padding: 1px 3px; }" +
        ".ftag .dry { font-size: 10px; }" +
        ".ftag.slim { padding: 1px 6px; font-size: 14px; } .ftag.slim img { display: none; }" +
        // The dry tap's word: the small red the road's warnings wear.
        ".dry { color: #d9704a; font-family: " + MONO + "; font-size: 12px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; }" +
        ".np { color: #878c95; font-family: " + MONO + "; font-size: 12px; font-weight: 400; }" +
        // The brands' marks: a small light chip behind each, so a dark logo
        // keeps its face on the card's night (the marks come with the add-on).
        ".mappick .mp-head .mp-logo, .fpanel .row2 button .plogo { height: 20px; max-width: 68px; object-fit: contain; flex: none; background: #f4f1ea; border-radius: 4px; padding: 3px 5px; box-sizing: content-box; }" +
        ".snap.dr { color: #d9a441; } .snap { position: absolute; right: 12px; top: 96px; z-index: 2; font-family: " + MONO + "; font-size: 10px; color: #3d454e; letter-spacing: 0.1em; text-transform: uppercase; }" +
        ".noattr .maplibregl-ctrl-attrib, .noattr .maplibregl-ctrl-bottom-right { display: none !important; }" +
        "@media (prefers-reduced-motion: reduce) { .sign.over { animation: none; } }" +
        // guidance: the next turn on top, the rest of the way at the bottom, the destination panel
        ".nav { position: absolute; z-index: 2; top: 10px; left: 64px; right: 142px; display: flex; gap: 12px; align-items: center; padding: 10px 14px; border-radius: var(--igor-radius, 3px); background: rgba(7,8,10,0.92); border: 1px solid #22262c; border-left: 4px solid #59d0e0; color: #e9e4da; font-family: " + MONO + "; --mdc-icon-size: 44px; }" +
        ".nav[hidden], .eta[hidden], .panel[hidden] { display: none; }" +
        ".nav ha-icon { color: #59d0e0; flex: none; } .nav .d { font-family: 'Chakra Petch', " + MONO + "; font-size: 30px; font-weight: 500; line-height: 1; } .nav .t { font-size: 14px; color: #c9ccd1; margin-top: 4px; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }" +
        ".nav.arrived { border-left-color: #5cc28f; } .nav.arrived ha-icon { color: #5cc28f; } .nav.wait { border-left-color: #d9a441; }" +
        ".eta { position: absolute; z-index: 2; bottom: 12px; left: 12px; right: 12px; display: flex; gap: 14px; align-items: baseline; justify-content: space-around; padding: 8px 12px; border-radius: var(--igor-radius, 3px); background: rgba(7,8,10,0.88); border: 1px solid #22262c; color: #e9e4da; font-family: " + MONO + "; font-size: 15px; pointer-events: none; }" +
        ".walk .hud.sp, .walk .hud.lim { display: none !important; }" +
        ".withspeed .eta { left: 132px; } .withattr .eta { right: 52px; }" +
        ".eta { align-items: center; justify-content: flex-start; gap: 18px; }" +
        // Each figure on one line with its unit; the arrival takes what is left.
        ".eta b { font-family: 'Chakra Petch', " + MONO + "; font-size: 22px; font-weight: 500; white-space: nowrap; flex: none; }" +
        ".eta b small { font-size: 13px; font-weight: 400; color: #878c95; margin-left: 3px; }" +
        ".eta span small { display: block; font-size: 11px; margin-top: 1px; }" +
        ".eta span { flex: 1; min-width: 0; color: #878c95; font-size: 12px; line-height: 1.35; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; border-left: 1px solid #22262c; padding-left: 14px; }" +
        ".eta span i { font-style: normal; color: #e9e4da; font-size: 15px; display: block; }" +
        // A road's shield in the bar: its own small size, never stretched like the bar's spans.
        ".eta .st .shield { flex: none; display: inline-block; min-width: 0; max-width: none; border-left: 0; padding: 1px 6px; overflow: visible; -webkit-line-clamp: unset; font-size: 13px; line-height: 1.25; }" +
        ".eta .st .shield.a, .eta .st .shield.n, .eta .st .shield.e, .eta .st .shield.m { color: #fff; } .eta .st .shield.d { color: #111; }" +
        ".seg[hidden] { display: none !important; }" +
        // The whole card in Rubik (its digits too), the icons left alone.
        "ha-card, ha-card *:not(ha-icon), .pvig, .pvig *:not(ha-icon), .mappick, .mappick *:not(ha-icon) { font-family: 'Igor Rubik', 'Rubik', Roboto, 'DejaVu Sans', sans-serif !important; letter-spacing: 0 !important; }" +
        ".dmic { margin-left: auto; width: 40px; height: 40px; border-radius: 6px; border: 1px solid var(--bd); background: var(--ui2); color: var(--acc); display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 22px; } .dmic.on { background: var(--acc); color: var(--accTx); }" +
        ".panel button.igo { background: none; border-color: #59d0e0; color: #59d0e0; text-align: center; }" +
        // Igor's answer: over the map, under the bars, its places beneath.
        ".igans { position: absolute; z-index: 3; left: 10px; right: 10px; top: calc(130px + env(safe-area-inset-top, 0px)); max-height: calc(100% - 290px); overflow-y: auto; background: var(--ui); border: 1px solid var(--bd); border-left: 4px solid var(--acc); border-radius: 8px; box-shadow: var(--sh); color: var(--tx); font-family: 'DejaVu Sans', Roboto, sans-serif; padding: 12px; box-sizing: border-box; } .igans[hidden] { display: none; }" +
        ".igans .ih { display: flex; align-items: center; gap: 8px; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--dim); --mdc-icon-size: 18px; } .igans .ih ha-icon { color: var(--acc); } .igans .ix { margin-left: auto; width: 34px; height: 34px; border-radius: 6px; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); display: grid; place-items: center; cursor: pointer; }" +
        ".igans .iq { font-size: 12px; color: var(--dim); margin: 6px 0 4px; font-style: italic; } .igans .it { font-size: 14.5px; line-height: 1.45; margin: 4px 0 8px; white-space: pre-line; }" +
        ".igans .ip { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid var(--bd); cursor: pointer; } .igans .ip > i { width: 34px; height: 34px; flex: none; border-radius: 6px; display: grid; place-items: center; } .igans .ip div { flex: 1; min-width: 0; } .igans .ip b { display: block; font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .igans .ip small { color: var(--dim); font-size: 11.5px; }" +
        ".igans .ip button { flex: none; height: 36px; padding: 0 12px; border-radius: 6px; border: 1px solid var(--acc); background: var(--acc); color: var(--accTx); font: inherit; font-size: 12px; cursor: pointer; }" +
        ".hrow { display: flex; align-items: center; gap: 12px; padding: 12px; border: 1px solid #22262c; border-radius: var(--igor-radius, 3px); background: #0f1114; color: #e9e4da; font: inherit; text-align: left; cursor: pointer; --mdc-icon-size: 26px; } .hrow > div { flex: 1; min-width: 0; } .hrow b { display: block; font-size: 14px; } .hrow small { display: block; font-size: 11px; color: #878c95; margin-top: 3px; } .hrow ha-icon { color: #59d0e0; flex: none; }" +
        ".hsw { flex: none; padding: 6px 12px; border-radius: 4px; border: 1px solid #22262c; color: #878c95; font-size: 12px; } .hsw.on { border-color: #59d0e0; color: #07222a; background: #59d0e0; }" +
        ".hgpx { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid #22262c; border-radius: var(--igor-radius, 3px); background: #0f1114; } .hgpx > div { flex: 1; min-width: 0; } .hgpx b { display: block; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .hgpx small { color: #878c95; font-size: 11px; } .hgpx button { flex: none; width: 40px; height: 40px; border-radius: 4px; border: 1px solid #22262c; background: #15181c; color: #e9e4da; display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 20px; }" +
        // The themes' colours (the map's own): indigo by night, light by day.
        "ha-card { --ui: rgba(22,24,52,0.92); --ui2: #262a5a; --bd: #3b4080; --tx: #e6e7ff; --dim: #9a9dd0; --acc: #59d0e0; --accTx: #07222a; --sh: 0 6px 18px rgba(0,0,0,.45); }" +
        "ha-card.day { --ui: rgba(255,255,255,0.95); --ui2: #eef1f7; --bd: #c3cad8; --tx: #1f2833; --dim: #64708a; --acc: #0e9bb0; --accTx: #ffffff; --sh: 0 6px 18px rgba(40,50,80,.25); }" +
        // On Mapbox: the screen's colours follow its light — dawn, day,
        // dusk, night — the map's own colours left as Mapbox draws them.
        "ha-card.mbx.lp-night { --ui: rgba(17,25,46,0.93); --ui2: #1f2c4b; --bd: #33466d; --tx: #e3eaff; --dim: #93a3c9; --acc: #62b6ff; --accTx: #061a30; --sh: 0 6px 18px rgba(0,0,0,.5); }" +
        "ha-card.mbx.lp-dusk { --ui: rgba(46,31,56,0.93); --ui2: #4a3258; --bd: #6d4c72; --tx: #fbeae2; --dim: #cfaab4; --acc: #ffa35a; --accTx: #2b1404; --sh: 0 6px 18px rgba(20,5,20,.5); }" +
        "ha-card.mbx.lp-dawn { --ui: rgba(255,247,245,0.95); --ui2: #f7e8e6; --bd: #e2c8c6; --tx: #3b2a35; --dim: #8b6f7b; --acc: #e0697d; --accTx: #ffffff; --sh: 0 6px 18px rgba(90,40,60,.22); }" +
        "ha-card.mbx.lp-day { --ui: rgba(255,255,255,0.96); --ui2: #eef2f7; --bd: #c8d0dc; --tx: #1d2733; --dim: #637087; --acc: #2f80ed; --accTx: #ffffff; --sh: 0 6px 18px rgba(40,50,80,.22); }" +
        // Every window in the same light: the routes to choose, the « better
        // route » question, the search, the stations — not only the dock.
        "ha-card.mbx .panel, ha-card.mbx .ask { background: var(--ui); color: var(--tx); border-color: var(--bd); }" +
        "ha-card.mbx .panel .ph, ha-card.mbx .panel .list small, ha-card.mbx .panel .note, ha-card.mbx .rpanel .ropt .cost, ha-card.mbx .ask .q div, ha-card.mbx .nav .x { color: var(--dim); }" +
        "ha-card.mbx .panel button, ha-card.mbx .panel input, ha-card.mbx .ask button { background: var(--ui2); border-color: var(--bd); color: var(--tx); } ha-card.mbx .panel button.ic ha-icon { color: var(--tx); }" +
        "ha-card.mbx .panel button.go, ha-card.mbx .ask button.yes { background: var(--acc); border-color: var(--acc); color: var(--accTx); } ha-card.mbx .panel button.igo { background: none; border-color: var(--acc); color: var(--acc); }" +
        "ha-card.mbx .rpanel .ropt.sel, ha-card.mbx .rpanel .seg button.on { border-color: var(--acc); } ha-card.mbx .rpanel .seg button.on { color: var(--acc); } ha-card.mbx .rpanel .ropt .cost strong { color: var(--tx); }" +
        "ha-card.mbx .alttag { background: var(--ui); color: var(--tx); border-color: var(--bd); box-shadow: var(--sh); } ha-card.mbx .tbar b { color: var(--tx); }" +
        // Walking: a trail's profile, the sunset in « Autour ».
        ".pv-x:has(.pf) { max-height: 260px; }" +
        ".pf { display: block; width: 100%; height: 74px; margin: 6px 0 4px; } .pf-k { display: flex; justify-content: space-between; gap: 6px; } .pf-k span { font-size: 11px; color: var(--dim); text-align: center; } .pf-k b { display: block; font-size: 13.5px; color: var(--tx); }" +
        ".pf-a { font-size: 11px; color: var(--dim); margin-top: 4px; } .pf-night { margin-top: 6px; color: #e5534b; font-weight: 600; font-size: 12px; } .pf-day { margin-top: 6px; color: #4f9a3a; font-size: 12px; }" +
        ".ar-sun { position: absolute; left: 12px; top: calc(env(safe-area-inset-top, 0px) + 60px); background: rgba(40,24,6,.8); color: #ffcf7a; border: 1px solid rgba(255,181,71,.5); border-radius: 10px; padding: 4px 9px; font-size: 12.5px; }" +
        // « Souvenirs »: thumbnails on the map, the photo large.
        ".souvmk { width: 46px; height: 46px; border-radius: 9px; border: 2.5px solid #fff; background: #e0784a center / cover; box-shadow: 0 4px 12px rgba(0,0,0,.5); cursor: pointer; }" +
        ".souvview { position: absolute; inset: 0; z-index: 60; background: #05070b; display: flex; flex-direction: column; color: #eef3fb; padding: calc(env(safe-area-inset-top, 0px) + 16px) 0 calc(env(safe-area-inset-bottom, 0px) + 16px); }" +
        ".souvview .sv-img { flex: 1; min-height: 0; display: grid; place-items: center; position: relative; } .souvview img { max-width: 100%; max-height: 100%; object-fit: contain; transition: opacity .25s; }" +
        ".souvview .sv-wait { position: absolute; color: #9fb0c8; font-size: 13px; } .souvview .sv-wait[hidden] { display: none; }" +
        ".souvview .sv-bar { display: flex; align-items: center; gap: 10px; padding: 12px 14px 6px; } .souvview .sv-t { flex: 1; text-align: center; } .souvview .sv-t b { display: block; font-size: 15px; } .souvview .sv-t b::first-letter { text-transform: uppercase; } .souvview .sv-t small { color: #9fb0c8; font-size: 12.5px; }" +
        ".souvview .sv-bar button { width: 44px; height: 44px; border-radius: 50%; border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.08); color: #fff; display: grid; place-items: center; } .souvview .sv-bar button:disabled { opacity: .3; }" +
        ".souvview .sv-a { display: flex; gap: 8px; padding: 8px 14px 0; } .souvview .sv-a button { flex: 1; height: 46px; border-radius: 10px; border: 1px solid rgba(255,255,255,.18); background: rgba(255,255,255,.08); color: #fff; font: inherit; font-size: 14px; display: flex; align-items: center; justify-content: center; gap: 6px; --mdc-icon-size: 20px; }" +
        ".souvview .sv-a .sv-go { background: var(--acc, #2f6fd6); border-color: transparent; }" +
        // The routes offered, on the map.
        ".chmk.bub { display: flex; flex-direction: column; align-items: center; cursor: pointer; filter: drop-shadow(0 3px 8px rgba(0,0,0,.45)); }" +
        ".chmk.bub b { color: #fff; font: 700 15px/1 Barlow, Roboto, sans-serif; padding: 6px 10px 5px; border-radius: 9px 9px 0 0; }" +
        ".chmk.bub small { background: var(--ui, #12161d); color: var(--tx, #e9e4da); font-size: 11.5px; padding: 3px 8px; white-space: nowrap; }" +
        ".chmk.bub i { background: var(--ui, #12161d); color: var(--dim, #8a93a0); font-size: 10.5px; font-style: normal; padding: 0 8px 4px; border-radius: 0 0 9px 9px; white-space: nowrap; }" +
        ".chmk.mk { min-width: 22px; height: 22px; padding: 0 5px; border-radius: 11px; display: grid; place-items: center; font: 700 11px/1 Barlow, Roboto, sans-serif; color: #fff; border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,.4); }" +
        ".chmk.bub { z-index: 6; } .chmk.fuel { z-index: 4; } .chmk.mk { z-index: 3; } .chmk.cam { z-index: 2; }" +
        ".chmk.bub small.ex { color: var(--dim, #8a93a0); font-size: 10.5px; padding-top: 0; }" +
        ".chmk.cam { min-width: 0; width: 12px; height: 12px; padding: 0; border-width: 2px; background: #e5323b; }" +
        ".chmk.fuel { background: #2b3445; font-size: 11px; height: 24px; border-radius: 12px; padding: 0 7px; } .chmk.fuel.best { background: #25a866; }" +
        ".chmk.toll { background: #d9a441; } .chmk.lez { background: #2e9b5f; } .chmk.ferry { background: #2f6fd6; } .chmk.wx { background: #45526a; font-size: 13px; }" +
        // The parked car.
        ".carmk { cursor: pointer; z-index: 7; display: flex; flex-direction: column; align-items: center; } .carmk i { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50% 50% 50% 6px; transform: rotate(-45deg); background: #2f6fd6; border: 3px solid #fff; box-shadow: 0 4px 12px rgba(0,0,0,.5); }" +
        ".carmk span { margin-top: 4px; font: 700 12px Barlow, Roboto, sans-serif; color: #fff; text-shadow: 0 1px 3px #000, 0 0 6px #000; }" +
        ".carmk i svg { transform: rotate(45deg); }" +
        // « Partir à l'heure » and the car parks at the arrival.
        ".leavechip { position: absolute; left: 12px; right: 12px; top: calc(env(safe-area-inset-top, 0px) + 74px); z-index: 4; display: flex; align-items: center; gap: 10px; padding: 9px 10px 9px 12px; border-radius: 12px; background: var(--ui); border: 1px solid var(--bd); box-shadow: var(--sh); color: var(--tx); --mdc-icon-size: 22px; }" +
        ".leavechip[hidden] { display: none; } .leavechip > ha-icon { color: var(--acc); } .leavechip.urgent { border-color: #e5534b; } .leavechip.urgent > ha-icon { color: #e5534b; }" +
        ".leavechip .lv-t { flex: 1; min-width: 0; } .leavechip b { display: block; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .leavechip small { display: block; font-size: 12px; color: var(--dim); }" +
        ".leavechip .lv-go { flex: none; height: 36px; padding: 0 14px; border-radius: 8px; border: 0; background: var(--acc); color: #fff; font: inherit; font-weight: 600; }" +
        ".leavechip .lv-x, .parkbar .pk-x { flex: none; width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); display: grid; place-items: center; --mdc-icon-size: 18px; }" +
        ".parkbar { position: absolute; left: 12px; right: 12px; bottom: 150px; z-index: 4; padding: 10px 12px; border-radius: 12px; background: var(--ui); border: 1px solid var(--bd); box-shadow: var(--sh); color: var(--tx); }" +
        ".parkbar[hidden] { display: none; } .parkbar .pk-h { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; --mdc-icon-size: 20px; } .parkbar .pk-h b { flex: 1; font-size: 14px; } .parkbar .pk-h ha-icon { color: #2f6fd6; }" +
        ".parkbar .pk-r { display: grid; grid-template-columns: 30px 1fr; column-gap: 9px; width: 100%; text-align: left; padding: 7px 0; border: 0; border-top: 1px solid var(--bd); background: none; color: var(--tx); font: inherit; }" +
        ".parkbar .pk-r i { grid-row: span 2; width: 28px; height: 28px; border-radius: 7px; background: #2f6fd6; color: #fff; font: 700 16px/28px Barlow, sans-serif; font-style: normal; text-align: center; }" +
        ".parkbar .pk-r span { font-size: 13.5px; font-weight: 600; } .parkbar .pk-r small { font-size: 12px; color: var(--dim); }" +
        // Me: the arrow in the car, a dot elsewhere (its beam: the way faced).
        ".meblk .medot { display: none; } .meblk.dot > svg { display: none !important; } .meblk.dot .medot { display: block; }" +
        ".medot { position: relative; width: 62px; height: 62px; }" +
        ".medot b { position: absolute; left: 50%; top: 50%; width: 18px; height: 18px; margin: -12px 0 0 -12px; border-radius: 50%; background: #2f8bff; border: 3px solid #fff; box-shadow: 0 1px 6px rgba(0,0,0,.45); }" +
        ".medot .halo { position: absolute; left: 50%; top: 50%; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%; background: rgba(47,139,255,.22); animation: mepulse 2.4s ease-out infinite; }" +
        ".medot .beam { position: absolute; left: 50%; top: 50%; width: 0; height: 0; transform-origin: 0 0; }" +
        ".medot .beam::before { content: ''; position: absolute; left: -26px; top: -46px; width: 52px; height: 46px; background: radial-gradient(52px 46px at 50% 100%, rgba(47,139,255,.55), rgba(47,139,255,0) 75%); clip-path: polygon(50% 100%, 0 0, 100% 0); }" +
        ".meblk.nobeam .beam { display: none; }" +
        "@keyframes mepulse { 0% { transform: scale(.6); opacity: .9; } 100% { transform: scale(1.6); opacity: 0; } }" +
        // The house: a warm mark, glowing while you are there.
        ".homemk { display: flex; flex-direction: column; align-items: center; cursor: pointer; z-index: 8; }" +
        ".homemk .hm-ic { width: 44px; height: 44px; border-radius: 13px; background: #ffb547; border: 3px solid #fff; display: grid; place-items: center; box-shadow: 0 4px 14px rgba(0,0,0,.5); transition: all .4s; }" +
        ".homemk .hm-n { margin-top: 3px; font: 700 12px Barlow, Roboto, sans-serif; color: #fff; text-shadow: 0 1px 3px #000, 0 0 6px #000; }" +
        ".homemk.here .hm-ic { width: 54px; height: 54px; border-radius: 16px; box-shadow: 0 0 0 9px rgba(255,181,71,.25), 0 0 0 20px rgba(255,181,71,.1), 0 0 34px rgba(255,181,71,.8); animation: hmglow 3s ease-in-out infinite; }" +
        ".homemk .hm-t { margin-top: 8px; font: 600 12px Barlow, Roboto, sans-serif; color: #ffd79a; background: rgba(20,14,4,.8); border: 1px solid #ffb547; border-radius: 9px; padding: 2px 8px; white-space: nowrap; }" +
        ".homemk .hm-t:empty { display: none; }" +
        "@keyframes hmglow { 50% { box-shadow: 0 0 0 12px rgba(255,181,71,.2), 0 0 0 26px rgba(255,181,71,.07), 0 0 44px rgba(255,181,71,.9); } }" +
        // « Autour de moi »: the map blurred under the places worth it.
        // The scene muted (Mapbox's faded colours, a dark vignette at the edges):
        // the streets and their names stay readable, Igor's tags stand out.
        "#card.around #map { filter: brightness(.82) contrast(1.05); }" +
        ".arui::before { content: ''; position: absolute; inset: 0; pointer-events: none; background: radial-gradient(ellipse 75% 60% at 50% 55%, rgba(0,0,0,0) 55%, rgba(4,6,12,.72) 100%), linear-gradient(rgba(4,6,12,.55), rgba(4,6,12,0) 22%, rgba(4,6,12,0) 78%, rgba(4,6,12,.6)); }" +
        "#card.around > :not(#map):not(#aroundUI):not(#toast) { visibility: hidden; }" +
        ".arui { position: absolute; inset: 0; z-index: 40; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; font-family: Barlow, 'DejaVu Sans', Roboto, sans-serif; color: #eef3fb; }" +
        ".ar-comp { position: absolute; left: 0; right: 0; top: calc(env(safe-area-inset-top, 0px) + 18px); height: 34px; border-bottom: 1px solid rgba(255,255,255,.22); background: linear-gradient(rgba(6,10,18,.55), rgba(6,10,18,0)); }" +
        ".ar-comp b, .ar-comp i { position: absolute; top: 6px; transform: translateX(-50%); }" +
        ".ar-comp b { font-size: 15px; letter-spacing: 1px; font-weight: 700; color: #d7e2f2; }" +
        ".ar-comp b.n { color: #ffb547; } .ar-comp i { width: 1px; height: 9px; top: 22px; background: rgba(255,255,255,.45); }" +
        ".ar-hd { position: absolute; left: 50%; transform: translateX(-50%); top: calc(env(safe-area-inset-top, 0px) + 56px); font-size: 13px; font-weight: 700; letter-spacing: .5px; color: #ffb547; background: rgba(6,10,18,.6); border-radius: 10px; padding: 2px 9px; }" +
        ".ar-hd::before { content: ''; position: absolute; left: 50%; top: -6px; margin-left: -5px; border: 5px solid transparent; border-top: 0; border-bottom-color: #ffb547; }" +
        ".ar-x { position: absolute; right: 12px; top: calc(env(safe-area-inset-top, 0px) + 60px); width: 42px; height: 42px; border-radius: 50%; border: 1px solid rgba(255,255,255,.2); background: rgba(12,18,30,.75); color: #fff; display: grid; place-items: center; }" +
        ".ar-tags { position: absolute; inset: 0; pointer-events: none; } .ar-tag, .ar-edge { pointer-events: auto; }" +
        ".ar-back { flex: none; display: flex; align-items: center; gap: 5px; font: inherit; font-size: 14px; color: #fff; background: #2f6fd6; border: 0; border-radius: 16px; padding: 7px 12px; --mdc-icon-size: 18px; }" +
        ".ar-x { z-index: 3; }" +
        ".ar-tag { position: absolute; left: 0; top: 0; cursor: pointer; transition: opacity .3s; will-change: transform; }" +
        ".ar-tag .c { display: flex; align-items: center; gap: 8px; max-width: 170px; background: rgba(18,25,40,.92); border: 1px solid rgba(120,150,200,.35); border-radius: 13px; padding: 6px 10px 6px 6px; box-shadow: 0 6px 18px rgba(0,0,0,.45); }" +
        ".ar-tag .c i { flex: none; width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; }" +
        ".ar-tag .c div { min-width: 0; } .ar-tag b { display: block; font-size: 15px; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }" +
        ".ar-tag small { display: block; font-size: 11.5px; color: #a8b6cc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }" +
        ".ar-tag .st { width: 2px; margin: 0 auto; background: linear-gradient(rgba(255,255,255,.6), rgba(255,255,255,0)); }" +
        ".ar-tag.pin .c { border-color: #ffb547; box-shadow: 0 0 0 2px rgba(255,181,71,.35), 0 6px 18px rgba(0,0,0,.45); }" +
        ".ar-tag.pk .c { background: rgba(14,30,20,.85); border-color: rgba(120,200,140,.4); }" +
        ".ar-edge { position: absolute; top: 46%; max-width: 120px; padding: 6px 9px; border-radius: 11px; border: 1px solid rgba(255,255,255,.18); background: rgba(12,18,30,.78); color: #dbe6f6; font: inherit; font-size: 12px; text-align: left; }" +
        ".ar-edge.pin { border-color: #ffb547; color: #ffd79a; } .ar-edge.l { left: 6px; } .ar-edge.r { right: 6px; text-align: right; } .ar-edge b { font-size: 13px; } .ar-edge small { display: block; color: #9fb0c8; }" +
        ".ar-hint { position: absolute; left: 50%; bottom: 150px; transform: translateX(-50%); background: rgba(0,0,0,.55); padding: 7px 13px; border-radius: 12px; font-size: 13px; transition: opacity .6s; white-space: nowrap; }" +
        ".ar-hint.gone { opacity: 0; }" +
        ".ar-bot { position: absolute; left: 0; right: 0; bottom: 0; padding: 12px 12px calc(env(safe-area-inset-bottom, 0px) + 14px); background: linear-gradient(rgba(6,10,18,0), rgba(6,10,18,.85) 40%); display: flex; gap: 8px; align-items: center; }" +
        ".ar-chips { flex: 1; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }" +
        ".ar-chips button, .ar-cb { flex: none; font: inherit; font-size: 14px; color: #dbe6f6; background: rgba(30,40,60,.85); border: 1px solid rgba(255,255,255,.14); border-radius: 16px; padding: 7px 12px; }" +
        ".ar-chips button.on { background: #2f6fd6; border-color: #5b95f0; color: #fff; }" +
        ".ar-cb { display: flex; align-items: center; gap: 5px; } .ar-cb.on { background: #8a5a12; border-color: #ffb547; color: #fff; } .ar-cb ha-icon { --mdc-icon-size: 18px; }" +
        // Igor's vignette over a place.
        ".pvig { width: min(340px, calc(100vw - 28px)); background: var(--ui); border: 1px solid var(--bd); border-radius: 8px; box-shadow: var(--sh); color: var(--tx); font-family: 'DejaVu Sans', Roboto, sans-serif; overflow: hidden; cursor: default; }" +
        ".pv-h { display: flex; gap: 11px; align-items: center; padding: 11px 12px; } .pv-h > i { width: 44px; height: 44px; flex: none; border-radius: 6px; background: var(--pc); display: grid; place-items: center; }" +
        ".pv-n { flex: 1; min-width: 0; } .pv-n b { display: block; font-size: 15px; line-height: 1.25; } .pv-n small, .pv-d small { display: block; font-size: 11.5px; color: var(--dim); margin-top: 2px; }" +
        ".pv-d { text-align: right; flex: none; } .pv-d b { font-family: " + MONO + "; font-size: 16px; }" +
        ".pv-c { flex: none; align-self: flex-start; width: 34px; height: 34px; margin: -2px -4px 0 2px; border-radius: 6px; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 18px; }" +
        ".pv-kv { padding: 0 12px; } .pv-kv > div { display: flex; align-items: center; gap: 9px; padding: 6px 0; border-top: 1px solid var(--bd); font-size: 12.5px; --mdc-icon-size: 16px; } .pv-kv ha-icon { color: var(--dim); flex: none; } .pv-kv span { color: var(--dim); width: 70px; flex: none; } .pv-kv b { font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }" +
        ".pv-wait { color: var(--dim); font-size: 12px; padding: 6px 0; border-top: 1px solid var(--bd); }" +
        ".pv-x { margin: 8px 12px 0; padding: 9px 11px; border-radius: 6px; background: var(--ui2); font-size: 12.5px; line-height: 1.45; max-height: 170px; overflow-y: auto; } .pv-x[hidden] { display: none; } .pv-x p { margin: 4px 0; } .pv-x a { color: var(--acc); } .pv-src { font-size: 10.5px; letter-spacing: .06em; color: var(--dim); text-transform: uppercase; }" +
        ".pv-a { display: flex; gap: 6px; padding: 10px 12px 12px; } .pv-a button { flex: 1; min-width: 0; height: 54px; border-radius: 6px; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font: inherit; font-size: 10.5px; cursor: pointer; --mdc-icon-size: 20px; } .pv-a button.on { background: var(--acc); border-color: var(--acc); color: var(--accTx); } .pv-a button[hidden] { display: none; }" +
        ".ptypes { position: absolute; z-index: 6; left: calc(var(--gx, 10px) + env(safe-area-inset-left, 0px)); right: calc(var(--gx, 10px) + env(safe-area-inset-right, 0px)); bottom: calc(84px + var(--sb, 10px)); background: var(--ui); border: 1px solid var(--bd); border-radius: 14px; box-shadow: var(--sh); color: var(--tx); padding: 12px; }" +
        ".ptypes .pt-h { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; } .ptypes .pt-h b { flex: 1; font-weight: 500; font-size: 15px; }" +
        ".ptypes button { font: inherit; color: var(--tx); background: var(--ui2); border: 1px solid var(--bd); border-radius: 10px; cursor: pointer; } .ptypes .pt-all { padding: 8px 12px; font-size: 13px; } .ptypes .pt-x { width: 38px; height: 38px; display: grid; place-items: center; --mdc-icon-size: 20px; }" +
        ".ptypes .pt-g { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .ptypes .pt-g button { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 12px; text-align: left; font-size: 14px; opacity: .55; }" +
        ".ptypes .pt-c { display: grid; gap: 8px; } .ptypes .pt-c button { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 0 12px; text-align: left; font-size: 14px; opacity: .6; --mdc-icon-size: 22px; } .ptypes .pt-c button.on, .ptypes .pt-c button.gpx { opacity: 1; border-color: var(--acc); } .ptypes .pt-c button.gpx { border-style: dashed; } .ptypes .pt-c button.on ha-icon { color: var(--acc); } .ptypes .pt-c small { display: block; font-size: 11.5px; color: var(--dim); margin-top: 2px; }" +
        ".ptypes { max-height: calc(100% - 200px); overflow-y: auto; }" +
        ".ptypes .pt-g button i { width: 14px; height: 14px; border-radius: 50%; background: var(--fc); flex: none; } .ptypes .pt-g button.on { opacity: 1; border-color: var(--fc); }" +
        ".rc-float { position: absolute; z-index: 45; right: calc(16px + env(safe-area-inset-right, 0px)); bottom: calc(16px + env(safe-area-inset-bottom, 0px)); height: 56px; padding: 0 18px; display: flex; align-items: center; gap: 8px; border-radius: 14px; border: 1px solid var(--bd); background: var(--ui); color: var(--tx); font: 500 15px 'Igor Rubik', Rubik, sans-serif; box-shadow: var(--sh); --mdc-icon-size: 24px; } .rc-float[hidden] { display: none; } .rc-float::after { content: 'Recentrer'; }" +
        "#orient ha-icon { transition: transform .2s linear; }" +
        ".pvig.pv-hasph .pv-h { background: linear-gradient(rgba(0,0,0,.15), rgba(0,0,0,.7)), var(--ph) center / cover; min-height: 96px; align-items: flex-end; color: #fff; }" +
        ".pvig.pv-hasph .pv-n small, .pvig.pv-hasph .pv-d small { color: rgba(255,255,255,.8); }" +
        ".pv-r { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; padding: 0 12px 8px; font-size: 12.5px; } .pv-r[hidden] { display: none; } .pv-r i { color: var(--dim); font-style: normal; }" +
        ".pv-star { color: #f2b230; font-size: 15px; } .pv-r small { color: var(--dim); margin-left: -4px; } .pv-open { color: #25a866; font-weight: 600; } .pv-shut { color: #e5534b; font-weight: 600; }" +
        ".pv-w { margin: 8px 12px 0; padding: 9px 11px; border-radius: 6px; background: var(--ui2); font-size: 12.5px; line-height: 1.45; max-height: 150px; overflow-y: auto; } .pv-w[hidden] { display: none; } .pv-w p { margin: 4px 0 6px; }" +
        ".pv-w a { display: inline-block; margin: 0 10px 2px 0; color: var(--acc); font-size: 12px; text-decoration: none; }" +
        ".pv-l { display: flex; gap: 6px; padding: 0 12px 10px; overflow-x: auto; scrollbar-width: none; } .pv-l[hidden] { display: none; }" +
        ".pv-l a { flex: none; display: flex; align-items: center; gap: 5px; height: 32px; padding: 0 10px; border-radius: 16px; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); font-size: 12.5px; text-decoration: none; --mdc-icon-size: 16px; }" +
        ".pv-dep { margin: 0 12px 6px; } .pv-dep[hidden] { display: none; } .pv-dep .dp { display: flex; align-items: center; gap: 8px; padding: 5px 0; border-top: 1px solid var(--bd); font-size: 12.5px; }" +
        ".pv-dep .dp i { flex: none; min-width: 26px; height: 22px; padding: 0 5px; border-radius: 5px; display: grid; place-items: center; font: 700 12px/1 Barlow, Roboto, sans-serif; font-style: normal; }" +
        ".pv-dep .dp span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .pv-dep .dp small { color: var(--dim); }" +
        ".pv-dep .dp b { flex: none; font-family: " + MONO + "; font-size: 13px; } .pv-dep .dp b.rt::before { content: ''; display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: #25a866; margin-right: 5px; vertical-align: 2px; animation: hmglow 2s infinite; }" +
        ".pv-dep .dp em { color: #e5534b; font-style: normal; font-size: 11.5px; } .dp-al { display: flex; gap: 6px; padding: 6px 0; color: #f0a030; font-size: 12px; --mdc-icon-size: 15px; }" +
        ".pv-t { height: 3px; background: var(--ui2); } .pv-t i { display: block; height: 3px; width: 0; background: var(--acc); }" +
        // controls: dock — the phone: a search bar on top, five labelled
        // square buttons along the bottom, the compass and the recentring on
        // the right; everything in the map's own colours.
        ".dbar { display: none; }" +
        ".dock .dbar { position: absolute; z-index: 3; top: calc(10px + env(safe-area-inset-top, 0px)); left: 10px; right: 10px; height: 50px; display: flex; align-items: center; gap: 10px; padding: 0 14px; box-sizing: border-box; border-radius: 6px; background: var(--ui); border: 1px solid var(--bd); color: var(--dim); box-shadow: var(--sh); font-size: 15px; cursor: pointer; --mdc-icon-size: 22px; } .dock .dbar ha-icon { color: var(--acc); }" +
        ".dock .btns { top: auto; bottom: calc(10px + env(safe-area-inset-bottom, 0px)); left: 10px; right: 10px; flex-direction: row; gap: 6px; margin: 0 !important; }" +
        ".dock .btns button { flex: 1; width: auto !important; height: 58px !important; flex-direction: column; display: flex; align-items: center; justify-content: center; gap: 3px; border-radius: 6px; background: var(--ui); border: 1px solid var(--bd); color: var(--tx); box-shadow: var(--sh); --mdc-icon-size: 22px !important; font-size: 10.5px; }" +
        ".dock .btns button::after { content: attr(data-l); } .dock .btns button.on { background: var(--acc); border-color: var(--acc); color: var(--accTx); } .dock .btns button[hidden] { display: none; }" +
        ".dside { display: none; } .dock .dside { position: absolute; z-index: 2; right: 10px; bottom: 125px; display: flex; flex-direction: column; gap: 8px; } .dock.guiding .dside { bottom: 175px; }" +
        ".dock #locate[data-st=live] { color: #fff; background: #2f8bff; border-color: #2f8bff; } .dock #locate[data-st=denied] { color: #e5534b; border-color: #e5534b; } .dock #locate[data-st=off] { color: var(--dim); }" +
        ".dock #locate[data-st=search] ha-icon { animation: locpulse 1.1s ease-in-out infinite; } @keyframes locpulse { 50% { opacity: .3; } }" +
        ".dock .dside button { width: 48px; height: 48px; border-radius: 6px; background: var(--ui); border: 1px solid var(--bd); color: var(--tx); box-shadow: var(--sh); display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 22px; } .dock .dside button[hidden] { display: none; }" +
        ".dock .nav { top: calc(68px + env(safe-area-inset-top, 0px)); left: 10px !important; right: 10px; background: var(--ui); border-color: var(--bd); border-left-color: var(--acc); color: var(--tx); box-shadow: var(--sh); } .dock .nav ha-icon { color: var(--acc); } .dock .nav .t { color: var(--dim); }" +
        ".dock .snap { top: calc(130px + env(safe-area-inset-top, 0px)); }" +
        ".dock .jinset { top: calc(150px + env(safe-area-inset-top, 0px)); left: 10px; right: 10px; }" +
        ".dock .side { top: calc(150px + env(safe-area-inset-top, 0px)); }" +
        ".dock .hud.lim { top: auto; right: auto; left: 92px; bottom: 120px; } .dock.guiding .hud.lim { bottom: 170px; }" +
        ".dock .hud.sp { bottom: 115px; } .dock.guiding .hud.sp { bottom: 165px; }" +
        ".dock .street { bottom: 76px; } .dock.guiding .street { bottom: 126px; } .dock.guiding .hud.sp, .dock.guiding .hud.lim { margin-bottom: 0; }" +
        ".dock .toast { bottom: 115px; } .dock.guiding .toast { bottom: 165px; } .dock.withspeed .toast { left: 160px; }" +
        ".dock .eta { bottom: 76px; left: 10px !important; right: 10px; background: var(--ui); border-color: var(--bd); color: var(--tx); box-shadow: var(--sh); } .dock .eta span { border-left-color: var(--bd); color: var(--dim); } .dock .eta span i { color: var(--tx); }" +
        ".dock .speed, .dock .street, .dock .toast { background: var(--ui); border-color: var(--bd); color: var(--tx); box-shadow: var(--sh); }" +
        // The phone's rounded corners: everything kept away from the edges
        // (18 px, plus the system's own insets), the toast never over the buttons.
        ".dock { --gx: 18px; --sb: env(safe-area-inset-bottom, 0px); --st: env(safe-area-inset-top, 0px); }" +
        ".dock .dbar { top: calc(14px + var(--st)); left: calc(var(--gx) + env(safe-area-inset-left, 0px)); right: calc(var(--gx) + env(safe-area-inset-right, 0px)); border-radius: 12px; }" +
        ".dock .btns { bottom: calc(16px + var(--sb)) !important; left: var(--gx) !important; right: var(--gx) !important; } .dock .btns button { border-radius: 12px !important; }" +
        ".dock .nav { top: calc(76px + var(--st)); left: var(--gx) !important; right: var(--gx) !important; border-radius: 12px; }" +
        ".dock .eta { bottom: calc(84px + var(--sb)); left: var(--gx) !important; right: var(--gx) !important; border-radius: 12px; }" +
        ".dock .street { bottom: calc(84px + var(--sb)); } .dock.guiding .street { bottom: calc(138px + var(--sb)); }" +
        ".dock .hud.sp { left: var(--gx); bottom: calc(126px + var(--sb)); } .dock.guiding .hud.sp { bottom: calc(180px + var(--sb)); } .dock .speed { border-radius: 12px; }" +
        ".dock .hud.lim { left: calc(var(--gx) + 84px); bottom: calc(131px + var(--sb)); } .dock.guiding .hud.lim { bottom: calc(185px + var(--sb)); }" +
        ".dock .toast { bottom: calc(126px + var(--sb)) !important; left: var(--gx) !important; right: calc(var(--gx) + 62px) !important; transform: none !important; max-width: none !important; border-radius: 12px; }" +
        ".dock.withspeed .toast { left: calc(var(--gx) + 152px) !important; } .dock.guiding .toast { bottom: calc(180px + var(--sb)) !important; }" +
        ".dock .dside { right: var(--gx); bottom: calc(126px + var(--sb)); } .dock.guiding .dside { bottom: calc(180px + var(--sb)); } .dock .dside button { border-radius: 12px; }" +
        ".dock .snap { top: calc(138px + var(--st)); } .dock .side { top: calc(160px + var(--st)); } .dock .jinset { top: calc(160px + var(--st)); left: var(--gx); right: var(--gx); }" +
        ".dock .mapboxgl-ctrl-top-left { top: calc(70px + var(--st)); left: var(--gx); } .dock.guiding .mapboxgl-ctrl-top-left { top: calc(160px + var(--st)); }" +
        ".dock .mapboxgl-ctrl-top-right { top: calc(70px + var(--st)); right: var(--gx); } .dock.guiding .mapboxgl-ctrl-top-right { top: calc(160px + var(--st)); }" +
        ".dock .igans { left: var(--gx); right: var(--gx); top: calc(140px + var(--st)); border-radius: 12px; }" +
        ".modes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; } .modes button { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 8px 2px; border: 1px solid #22262c; border-radius: var(--igor-radius, 3px); background: #0f1114; color: #a9adb3; font: inherit; font-size: 11px; cursor: pointer; --mdc-icon-size: 22px; } .modes button.on { border-color: #59d0e0; color: #e9fbff; background: #0e2a30; }" +
        ".panel { position: absolute; inset: 0; z-index: 4; background: rgba(7,8,10,0.96); color: #e9e4da; font-family: " + MONO + "; display: flex; flex-direction: column; gap: 10px; padding: 14px; box-sizing: border-box; overflow-y: auto; }" +
        ".panel .ph { display: flex; justify-content: space-between; align-items: center; color: #878c95; letter-spacing: 0.14em; text-transform: uppercase; font-size: 12px; }" +
        ".panel form { display: flex; gap: 8px; } .panel input { flex: 1; min-width: 0; font: inherit; font-size: 17px; padding: 12px; border-radius: var(--igor-radius, 3px); border: 1px solid #22262c; background: #0d1014; color: #e9e4da; }" +
        ".panel button { font: inherit; font-size: 15px; padding: 12px 16px; border-radius: var(--igor-radius, 3px); border: 1px solid #22262c; background: #12171c; color: #e9e4da; cursor: pointer; text-align: left;" +
        " display: flex; align-items: center; gap: 12px; --mdc-icon-size: 24px; min-height: 52px; } .panel button ha-icon { color: #59d0e0; flex: none; } .panel button > div { min-width: 0; }" +
        ".panel button[hidden] { display: none; }" +
        ".panel button.ic { width: 48px; height: 48px; min-height: 0; padding: 0; justify-content: center; } .panel button.ic ha-icon { color: #e9e4da; }" +
        ".panel button.go ha-icon, .panel button.stop ha-icon { color: inherit; } .panel button.go, .panel button.stop { justify-content: center; }" +
        ".panel button.go { background: #59d0e0; color: #07080a; border-color: #59d0e0; text-align: center; } .panel button.stop { border-color: #e5323b; color: #e5323b; text-align: center; }" +
        ".panel .list { display: grid; gap: 8px; } .panel .list small { display: block; color: #878c95; font-size: 12px; margin-top: 3px; } .panel .note { color: #878c95; font-size: 13px; }" +
        ".panel .row2 { display: flex; gap: 8px; } .panel .row2 > button:first-child { flex: 1; min-width: 0; }" +
        ".panel .row2 .via { flex: none; width: 52px; min-height: 0; padding: 0; justify-content: center; } .panel .row2 .via ha-icon { color: #d9a441; }" +
        ".trow { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid #22262c; border-radius: var(--igor-radius, 3px); background: rgba(18,23,28,0.8); }" +
        ".trow > ha-icon { color: #e5323b; flex: none; --mdc-icon-size: 24px; } .trow.via > ha-icon { color: #d9a441; }" +
        ".trow .tt { flex: 1; min-width: 0; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }" +
        ".trow .tt small { display: block; color: #878c95; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; margin-top: 2px; }" +
        ".trow .del { flex: none; width: 36px; height: 36px; min-height: 0; padding: 0; border-radius: var(--igor-radius, 3px); border: 1px solid #22262c; background: #12171c; color: #878c95; cursor: pointer; display: grid; place-items: center; --mdc-icon-size: 20px; }" +
        ".trow .tat { flex: none; margin-left: auto; font-family: 'Chakra Petch', " + MONO + "; font-size: 16px; font-weight: 500; color: #e9e4da; }" +
        ".trow .tat.fin { font-family: " + MONO + "; font-size: 11px; font-weight: 400; color: #878c95; text-transform: uppercase; letter-spacing: 0.08em; }" +
        // The junction view over the map, under the guidance panel: only while guided and following the car.
        ".jinset { position: absolute; z-index: 2; left: 64px; right: 142px; top: 96px; height: 34%; max-height: 300px; border-radius: var(--igor-radius, 3px); overflow: hidden; border: 1px solid #22262c; box-shadow: 0 10px 28px rgba(0,0,0,.55); background: #11161c; transition: opacity .25s; } .jinset svg { display: block; width: 100%; height: 100%; } .portrait .jinset { right: 10px; left: 10px; top: 88px; height: 28%; }" +
        ".alttag { display: flex; gap: 10px; align-items: center; --mdc-icon-size: 17px; } .alttag span { display: inline-flex; align-items: center; gap: 3px; } .alttag { padding: 4px 11px; border-radius: 14px; background: rgba(7,8,10,0.92); border: 1px solid #3d454e; color: #878c95; font-family: " + MONO + "; font-size: 14px; font-weight: 600; cursor: pointer; white-space: nowrap; }" +
        ".alttag.win { color: #5cc28f; border-color: #5cc28f; } .alttag.lose { color: #f08c1a; border-color: #f08c1a; }" +
        ".eur { color: #e0a33a; font-weight: 700; margin-right: 6px; }" +
        ".lez { color: #e5323b; border: 1px solid #e5323b; border-radius: 3px; font-size: 11px; font-weight: 700; padding: 0 3px; margin-right: 6px; }" +
        // The map's own colours (indigo by night, light by day), as the vignettes.
        ".mappick { display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: 8px; background: var(--ui); border: 1px solid var(--bd); box-shadow: var(--sh); color: var(--tx); font-family: 'DejaVu Sans', Roboto, sans-serif; min-width: 220px; }" +
        ".mappick .mp-head { display: flex; align-items: center; gap: 6px; }" +
        ".mappick button { font: inherit; font-size: 14px; padding: 11px 12px; border-radius: 6px; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); cursor: pointer; display: flex; align-items: center; gap: 10px; --mdc-icon-size: 20px; white-space: nowrap; } .mappick button ha-icon { color: var(--acc); flex: none; }" +
        ".mappick > button:first-of-type { background: var(--acc); border-color: var(--acc); color: var(--accTx); } .mappick > button:first-of-type ha-icon { color: var(--accTx); }" +
        ".mappick .mp-name { color: var(--tx); font-size: 14px; font-weight: 600; flex: 1; min-width: 0; padding: 2px 0 0 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }" +
        ".mappick .mp-ref { flex: none; font-size: 12px; font-weight: 600; padding: 2px 7px; border-radius: 4px; background: #ffffff; color: #3a3f4a; border: 1px solid #c9ced8; } .mappick .mp-ref.red { background: #c8102e; color: #fff; border-color: #c8102e; } .mappick .mp-ref.yel { background: #f2c200; color: #2a2400; border-color: #d6aa00; }" +
        ".mappick .mp-x { flex: none; margin-left: auto; width: 34px; height: 34px; min-height: 0; padding: 0; justify-content: center; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); --mdc-icon-size: 18px; } .mappick .mp-x ha-icon { color: var(--tx); }" +
        ".poisheet .ps-table th { color: var(--dim); text-align: left; padding-right: 10px; font-weight: 400; } .poisheet .ps-table td { color: var(--tx); }" +
        ".poisheet { max-width: 320px; }\n" +
        ".poisheet .ps-body { padding: 10px 12px; display: grid; gap: 8px; max-height: 46vh; overflow-y: auto; }\n" +
        ".ps-table { border-collapse: collapse; width: 100%; font-size: 13px; }\n" +
        ".ps-table th { text-align: left; color: #878c95; font-weight: normal; padding: 2px 10px 2px 0; vertical-align: top; white-space: nowrap; }\n" +
        ".ps-table td { color: #e9e4da; padding: 2px 0; word-break: break-word; }\n" +
        ".ps-wiki { font-size: 13px; color: #c9d4de; border-top: 1px solid #22262c; padding-top: 8px; }\n" +
        ".ps-wiki p { margin: 4px 0 0; line-height: 1.45; }\n" +
        ".ps-link { display: inline-flex; align-items: center; gap: 6px; color: #59d0e0; font-size: 13px; text-decoration: none; }\n" +
        ".ps-link:hover { text-decoration: underline; }\n" +
        ".ps-loading { color: #878c95; font-size: 13px; }" +
        // The map carries `no-swipe`: a finger dragging it moves the map,
        // never the dashboard's page (the swipe-between-tabs module above
        // reads this very class).
        '</style><ha-card id="card"><div id="map" class="no-swipe"></div><div class="msg" id="msg">Chargement de la carte…</div>' +
        '<div class="btns"><button id="locate" data-l="Ma position" title="Ma position" hidden><ha-icon icon="mdi:crosshairs"></ha-icon></button><button id="recenter" data-l="Recentrer" title="Recentrer" hidden><ha-icon icon="mdi:crosshairs-gps"></ha-icon></button>' +
        '<button id="orient" data-l="Nord" title="Orientation"><ha-icon icon="mdi:navigation-variant"></ha-icon></button>' +
        '<button id="dest" data-l="Étape" title="Destination"><ha-icon icon="mdi:flag-checkered"></ha-icon></button>' +
        '<button id="fuel" data-l="Stations" title="Stations-service"><ha-icon icon="mdi:gas-station"></ha-icon></button>' +
        '<button id="voice" data-l="Voix" title="Voix du guidage"><ha-icon icon="mdi:volume-high"></ha-icon></button>' +
        '<button id="overview" data-l="Itinéraires" title="Choisir l’itinéraire" hidden><ha-icon icon="mdi:map-search"></ha-icon></button>' +
        '<button id="places" data-l="Lieux" title="Lieux" hidden><ha-icon icon="mdi:map-marker-multiple"></ha-icon></button>' +
        '<button id="hike" data-l="Rando" title="Randonnée"><ha-icon icon="mdi:hiking"></ha-icon></button>' +
        '<button id="around" data-l="Autour" title="Autour de moi" hidden><ha-icon icon="mdi:binoculars"></ha-icon></button>' +
        '<button id="layers" data-l="Couches" title="Couches"><ha-icon icon="mdi:layers"></ha-icon></button>' +
        '<button id="full" data-l="Plein écran" title="Plein écran"><ha-icon icon="mdi:fullscreen"></ha-icon></button></div>' +
        '<div class="dbar" id="dbar"><ha-icon icon="mdi:magnify"></ha-icon><span>Où allez-vous ?</span><button type="button" class="dmic" id="dmic" title="Demander à Igor"><ha-icon icon="mdi:microphone"></ha-icon></button></div><div class="dside" id="dside"></div>' +
        '<div class="igans" id="igans" hidden></div>' +
        '<div class="jinset" id="jinset" hidden></div><div class="nav" id="nav" hidden><ha-icon id="navIcon" icon="mdi:arrow-up"></ha-icon><div style="min-width:0"><div class="d" id="navD"></div><div class="t" id="navT"></div><div class="x" id="navX" hidden></div><div class="l" id="navL" hidden></div></div></div>' +
        '<div class="glow" id="glow" hidden></div>' +
        '<div class="side"><div class="alert" id="alert" hidden><ha-icon id="alIcon" icon="mdi:cctv"></ha-icon><div id="alS"></div><b id="alT"></b><div class="bar2"><i id="alBar"></i></div></div>' +
        '<div class="tbar" id="tbar" hidden><span class="top" id="tbTop"></span><div class="tk" id="tbTrack"></div><b id="tbMain"></b><span id="tbSub"></span></div></div>' +
        '<div class="street" id="street" hidden></div>' +
        '<div class="toast" id="toast" hidden></div>' +
        '<div class="ask" id="ask" hidden><ha-icon icon="mdi:road-variant"></ha-icon><div class="q"><b>Route fermée sur votre itinéraire</b><div id="askS"></div></div><div class="bt"><button class="yes" id="askYes">Éviter</button><button id="askNo">Ignorer</button></div></div>' +
        '<div class="panel rpanel" id="rpanel" hidden><div class="ph"><span id="rtitle">itinéraires</span><button id="rclose" class="ic" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="list" id="rlist"></div><div class="seg" id="rchips"></div></div>' +
        '<div class="panel fpanel" id="fpanel" hidden><div class="ph"><span>stations-service</span><button id="fclose" class="ic" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="list" id="flist"></div></div>' +
        '<div class="lpanel" id="lpanel" hidden></div>' +
        '<div class="panel hpanel" id="hpanel" hidden><div class="ph"><span>mes tracés gpx</span><button id="hclose" class="ic" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
        '<button type="button" class="hrow" id="htrails"><ha-icon icon="mdi:map-marker-path"></ha-icon><div><b>Sentiers balisés</b><small>GR, GRP, PR et chemins locaux d\'OpenStreetMap, en tracés aux couleurs de leur balisage ; un toucher : leur fiche</small></div><span class="hsw">non</span></button>' +
        '<label class="hrow hfile"><ha-icon icon="mdi:file-upload-outline"></ha-icon><div><b>Importer un tracé GPX</b><small>gardé sur ce téléphone · affiché en orange</small></div><input type="file" id="hgpx" accept=".gpx,application/gpx+xml,application/xml,text/xml" hidden></label>' +
        '<div class="list" id="hlist"></div></div>' +
        '<div class="pprice" id="pprice" hidden><div class="pp-card"><div class="pph"><span id="ppName"></span><button id="ppClose" class="ic" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="pp-addr" id="ppAddr"></div><div class="pp-list" id="ppList"></div></div></div>' +
        '<div class="eta" id="eta" hidden></div>' +
        '<div class="panel" id="panel" hidden><div class="ph"><span>destination</span><button id="pclose" class="ic" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
        '<div class="list" id="ptrip" hidden></div>' +
        '<div class="modes" id="pmodes"><button type="button" data-m="car"><ha-icon icon="mdi:car"></ha-icon><span>Voiture</span></button><button type="button" data-m="transit"><ha-icon icon="mdi:bus"></ha-icon><span>Transports</span></button><button type="button" data-m="pedestrian"><ha-icon icon="mdi:walk"></ha-icon><span>À pied</span></button><button type="button" data-m="bicycle"><ha-icon icon="mdi:bike"></ha-icon><span>Vélo</span></button></div>' +
        '<form id="pform"><input id="pq" type="text" enterkeyhint="search" placeholder="Adresse, ville, lieu…" autocomplete="off"><button class="go" type="submit"><ha-icon icon="mdi:magnify"></ha-icon><span>Chercher</span></button><button class="igo" type="button" id="pigor" title="Demander à Igor"><ha-icon icon="mdi:robot-happy-outline"></ha-icon><span>Igor</span></button></form>' +
        '<div class="list" id="plist"></div><div class="list" id="pfav"></div><div class="list" id="phist" hidden></div><button class="stop" id="pstop" hidden><ha-icon icon="mdi:close-octagon-outline"></ha-icon><span>Arrêter le guidage</span></button></div>' +
        '<div class="hud sp"><div class="speed" id="speed"><b>0</b><span>KM/H</span></div></div>' +
        '<div class="hud lim"><div class="sign" id="limit" hidden>' + GPS_SIGN + "</div></div>" +
        '<div class="snap" id="snapEl"></div></ha-card>');
      var $ = (id) => this.root.getElementById(id);
      this.$ = $;
      // display_only: a second screen (the phone under the head unit) — the
      // map and nothing else: no button, no banner, no sign. The finger still
      // works on the map itself: a place tapped (go there, a stop), a
      // station's prices, the choice between routes. The rest is driven from
      // the head unit (the shared destination) and said there (voice_to).
      if (this.config.display_only) {
        var dsp = document.createElement("style");
        dsp.textContent = ".btns,.nav,.glow,.side,.street,.toast,.ask,.panel:not(.rpanel),.lpanel,.eta,.hud,.snap,.maplibregl-ctrl-bottom-right,.maplibregl-ctrl-bottom-left { display: none !important; }" +
          // The whole screen, edge to edge — under the camera's notch too:
          // Home Assistant keeps that strip empty (its safe area), the map
          // is laid over the page instead, from corner to corner.
          " #card { position: fixed !important; inset: 0 !important; width: auto !important; height: auto !important; z-index: 40 !important; border-radius: 0 !important; margin: 0 !important; }";
        // The routes chosen on the head unit (publish_routes): their panel is not shown on the phone.
        if (this.config.publish_routes) dsp.textContent += " .rpanel { display: none !important; }";
        this.root.appendChild(dsp);
        // The one button of the remote screen: the map moved by hand → back to the car.
        var rc = $("recenter"); rc.classList.add("rc-float"); $("card").appendChild(rc);
      }
      var mlCss = this.root.querySelector("link[data-ml-css]");
      if (mlCss) mlCss.addEventListener("error", function () { if (mlCss.href.indexOf(GPS_MAPLIBRE_CDN) < 0) mlCss.href = GPS_MAPLIBRE_CDN + ".css"; });
      $("card").classList.toggle("noattr", !!this.config.hide_attribution);
      $("card").classList.toggle("withspeed", this.config.show_speed !== false);
      $("card").classList.toggle("withattr", !this.config.hide_attribution);
      $("dest").addEventListener("click", () => this.openPanel());
      // The fuel, Waze's way: a touch, the stations around, each with its
      // gazole price and its detour; a touch on one, and the car goes.
      $("fuel").addEventListener("click", () => this.openFuel());
      $("fclose").addEventListener("click", () => { $("fpanel").hidden = true; this.closeFuelPrices(); });
      $("ppClose").addEventListener("click", (ev) => { ev.stopPropagation(); this.closeFuelPrices(); });
      $("pprice").addEventListener("click", (ev) => { if (ev.target === this.$("pprice")) this.closeFuelPrices(); });
      // The voice, three ways, a touch to change: everything (each turn, as a
      // navigator), the warnings only (cameras, jams, detours), nothing. Kept
      // by Home Assistant for this user (and by the screen, to know it at once).
      var MODES = ["all", "alerts", "off"], LABEL = { all: "Voix : tout", alerts: "Voix : alertes seulement", off: "Voix coupée" };
      var ICON = { all: "mdi:volume-high", alerts: "mdi:bell-ring-outline", off: "mdi:volume-off" };
      try { var sv = window.localStorage.getItem("igor-gps-voice"); this.voiceMode = sv === "on" ? "all" : MODES.indexOf(sv) >= 0 ? sv : "all"; } catch (e) { this.voiceMode = "all"; }
      var showVoice = () => {
        $("voice").hidden = this.config.voice === false;
        $("voice").firstElementChild.setAttribute("icon", ICON[this.voiceMode]);
        $("voice").title = LABEL[this.voiceMode];
      };
      this.showVoice = showVoice;
      showVoice();
      $("voice").addEventListener("click", () => {
        this.voiceMode = MODES[(MODES.indexOf(this.voiceMode) + 1) % MODES.length];
        try { window.localStorage.setItem("igor-gps-voice", this.voiceMode); } catch (e) { /* no storage */ }
        if (this._hass && this._hass.callWS) this._hass.callWS({ type: "frontend/set_user_data", key: "igor-gps-voice", value: this.voiceMode }).catch(() => {});
        if (this.voiceMode === "off") this.hush();
        showVoice();
        this.toast(LABEL[this.voiceMode], 2500);
        if (this.voiceMode !== "off") this.say(this.voiceMode === "all" ? "Guidage vocal complet" : "Alertes seulement", "alert");
      });
      // A browser plays no sound before the screen was touched once: the
      // first touch anywhere opens the sound for the whole drive.
      var unlock = () => {
        try { var a = this.audio || (this.audio = new Audio()); a.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA="; var pr = a.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* no audio */ }
        document.removeEventListener("pointerdown", unlock, true);
      };
      document.addEventListener("pointerdown", unlock, true);
      $("overview").addEventListener("click", () => this.overview());
      $("full").addEventListener("click", () => this.setFull(!this.full));
      // fullscreen_button: false — the car's dashboard is the map already.
      if (this.config.fullscreen_button === false) $("full").hidden = true;
      // The GPS opens full, always: no « bigger / smaller » button any more
      // (a card shown small in a dashboard, `compact`, still opens on a touch).
      if (!this.config.compact && this.config.fullscreen_button !== true) { $("full").hidden = true; requestAnimationFrame(() => { if (!this.full) this.setFull(true); }); }
      $("card").classList.toggle("rail", this.config.controls === "rail");
      this.poiOff = Object.keys(GPS_PLACE_FAM).every((f) => this.famOffSet()[f]);
      // The head unit's rail has no room for walking (a phone's business).
      if (this.config.controls === "rail") $("hike").hidden = true;
      // controls: dock — the phone's layout (search on top, dock at the bottom).
      if (this.config.controls === "dock" && !this.config.display_only) {
        $("card").classList.add("dock");
        $("dside").appendChild($("orient")); $("dside").appendChild($("recenter")); $("dside").appendChild($("locate"));
        $("locate").hidden = false;
        $("dest").hidden = true; $("full").hidden = true; $("places").hidden = false;
        $("layers").setAttribute("data-l", "Réglages"); $("layers").firstElementChild.setAttribute("icon", "mdi:cog");
        $("overview").setAttribute("data-l", "Itinéraire");
        $("dbar").addEventListener("click", () => $("dest").click());
        $("places").classList.toggle("on", !this.poiOff);
        $("hike").hidden = true; $("htrails").hidden = true;
        $("fuel").hidden = true;  // shown while a car route runs (dockButtons)
        $("around").hidden = false;
      }
      $("around").addEventListener("click", () => this.aroundOn());
      // Walking: the marked trails (a layer), and the GPX tracks kept on this screen.
      // The marked trails: a layer turned on by hand (« Rando », or « Lieux » → Calques).
      try { this.trailsOn = localStorage.getItem("igor-trails") === "1"; } catch (e) { this.trailsOn = false; }
      var drawHike = () => { var sw = $("htrails").querySelector(".hsw"); sw.classList.toggle("on", !!this.trailsOn); sw.textContent = this.trailsOn ? "oui" : "non"; $("hike").classList.toggle("on", !!this.trailsOn || !!(this.gpxList() || []).length); this.gpxListDraw(); };
      $("hike").addEventListener("click", () => { ["panel", "rpanel", "fpanel"].forEach((id) => { $(id).hidden = true; }); $("hpanel").hidden = false; drawHike(); });
      $("hclose").addEventListener("click", () => { $("hpanel").hidden = true; });
      $("htrails").addEventListener("click", () => {
        this.trailsOn = !this.trailsOn;
        try { localStorage.setItem("igor-trails", this.trailsOn ? "1" : "0"); } catch (e) { /* this time only */ }
        this.hikeLayers(this.map); drawHike();
      });
      $("hgpx").addEventListener("change", (ev) => {
        var inp = $("hgpx"), f = inp.files && inp.files[0];
        if (!f) return;
        var rd = new FileReader();
        rd.onload = () => {
          var t = gpsGpxParse(String(rd.result || ""), f.name);
          inp.value = "";
          if (!t) { this.toast("Ce fichier ne contient aucun tracé GPX lisible", 5000); return; }
          var list = this.gpxList().filter((x) => x.name !== t.name).concat([t]).slice(-8);
          this.gpxSave(list); this.hikeLayers(this.map); drawHike();
          this.gpxShow(t); $("hpanel").hidden = true;
          this.toast("Tracé « " + t.name + " » · " + gpsMetres(t.km * 1000) + (t.up ? " · D+ " + Math.round(t.up) + " m" : ""), 6000);
        };
        rd.readAsText(f);
      });
      this.hikeRedraw = drawHike;
      // « Lieux »: which kinds of places are shown (Mapbox's, or Igor's pins).
      $("places").addEventListener("click", () => this.placesSheet());
      // The guidance column (igor-guide-card) asks: the destination panel,
      // a favourite, the end of the guidance.
      this.onCmd = (ev) => {
        var c = (ev && ev.detail) || {};
        if (!this.map || !this._hass) return;
        if (c.cmd === "search") { this.openPanel(); setTimeout(() => { var q = this.$("pq"); if (q) q.focus(); }, 50); }
        else if (c.cmd === "stop") this.setDestination(null, true);
        else if (c.cmd === "fav") {
          var f = (this.config.favorites || [{ name: "Maison", zone: "zone.home" }])[Number(c.index) || 0];
          var ent = f && (f.zone || f.entity), st = ent && this._hass.states[ent], at = null;
          if (st && st.attributes.latitude != null) at = { lat: Number(st.attributes.latitude), lon: Number(st.attributes.longitude) };
          else if (f && Array.isArray(f.location)) at = { lat: Number(f.location[0]), lon: Number(f.location[1]) };
          if (at) { this.chooseNext = true; this.setDestination({ lat: at.lat, lon: at.lon, name: f.name || ent }, true); }
        }
      };
      window.addEventListener("igor-gps-cmd", this.onCmd);
      $("layers").addEventListener("click", () => this.openLayers());
      if (this.config.settings) { var lyb = $("layers"); lyb.dataset.l = "Carte"; lyb.title = "Réglages de la carte"; var lyi = lyb.querySelector("ha-icon"); if (lyi) lyi.setAttribute("icon", "mdi:map-legend"); }
      $("pclose").addEventListener("click", () => { $("panel").hidden = true; });
      // How one travels: by car (the whole guidance), public transport, on
      // foot or by bike (no radars, no limits, no snapping onto the roads, no
      // OBD speed, nothing sent to the head unit). Kept on this screen.
      if (!this.travelMode) { try { this.travelMode = localStorage.getItem("igor-travel-mode") || "car"; } catch (e) { this.travelMode = "car"; } }
      if (["car", "transit", "pedestrian", "bicycle"].indexOf(this.travelMode) < 0) this.travelMode = "car";
      var drawModes = () => $("pmodes").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.m === this.travelMode));
      drawModes();
      $("pmodes").addEventListener("click", (ev) => {
        var b = ev.target.closest && ev.target.closest("button[data-m]");
        if (!b || b.dataset.m === this.travelMode) return;
        this.travelMode = b.dataset.m;
        try { localStorage.setItem("igor-travel-mode", this.travelMode); } catch (e) { /* this time only */ }
        drawModes();
        try { this.overlays(); } catch (e) { /* at the next fix */ }
        // A trip under way: computed again the new way.
        if (this.dest) { this.chooseNext = true; this.alts = []; this.routeAt = 0; this.routeTo(); }
      });
      // Closed without choosing: a trip under way stays as it was; only a
      // trip asked for and not yet on the road (no route yet) is dropped.
      $("rclose").addEventListener("click", () => { clearTimeout(this.pickTimer); $("rpanel").hidden = true; if (!this.route) this.setDestination(null, true); });
      this.loadLayers();
      $("askYes").addEventListener("click", () => this.answerClosure(true));
      $("askNo").addEventListener("click", () => this.answerClosure(false));
      $("pstop").addEventListener("click", () => { this.setDestination(null, true); $("panel").hidden = true; });
      $("pform").addEventListener("submit", (ev) => { ev.preventDefault(); clearTimeout(this.typeTimer); this.search($("pq").value); });
      // Ask Igor (the words typed, or said into the bar's microphone).
      $("pigor").addEventListener("click", () => { var q = $("pq").value.trim(); if (!q) { $("pq").placeholder = "Demandez à Igor : un resto ouvert, un beau point de vue…"; $("pq").focus(); return; } $("panel").hidden = true; this.askIgor(q); });
      $("dmic").addEventListener("click", (ev) => { ev.stopPropagation(); this.listenIgor(); });
      // With TomTom's search (a key in Igor's options): results as one types,
      // once the typing pauses (OpenStreetMap's free search forbids that).
      $("pq").addEventListener("input", () => {
        clearTimeout(this.typeTimer);
        var v = $("pq").value.trim();
        if ((this.searchLive || this.trafficOn()) && v.length >= 3) this.typeTimer = setTimeout(() => this.search(v, true), 600);
      });
      $("recenter").addEventListener("click", () => { this.pitchHold = null; this.setFollow(true); });
      $("locate").addEventListener("click", () => this.locateNow());
      // « Nord »: a compass that turns with the map. A touch: north up; another: the road ahead again.
      $("orient").firstElementChild.setAttribute("icon", "mdi:compass-outline");
      $("orient").setAttribute("data-l", "Nord");
      $("orient").addEventListener("click", () => {
        var northNow = !this.headingUp && this.map && Math.abs(this.map.getBearing()) < 1;
        this.headingUp = !!northNow;
        // Turned to the north: the tilt stays as it is (seen from above stays
        // above) until « Recentrer », or a zoom out to the flat map and back.
        if (!this.headingUp && this.map) { this.pitchHold = this.map.getPitch(); this.map.easeTo({ bearing: 0, duration: 400 }); }
        else this.pitchHold = null;
        this.toast(this.headingUp ? "Carte dans le sens de la route" : "Carte orientée au nord", 2000);
      });
      this.follow = true;
      this.trail = [];
      this.driven = [];
      this.heading = 0;
      this.shown = 0;
    }
    // The finger moves the map (drag, pinch): the map stops following, a
    // button brings the car back, and it comes back by itself `follow_pause`
    // seconds after the last touch.
    setFollow(on, pause) {
      this.follow = on;
      this.viewKey = null;
      clearTimeout(this.resume);
      this.$("recenter").hidden = on;
      var secs = pause || Number(this.config.follow_pause);
      if (!on && secs > 0) this.resume = setTimeout(() => this.setFollow(true), secs * 1000);
    }
    // The card over everything (the bar, the neighbours), and back: its own
    // panels and toasts are its children, they ride along; the map refits
    // itself through the observer watching its container.
    setFull(on) {
      // Full, the card covers the screen; the wall's own bar (the hour, the
      // date) keeps its place above — the card starts where the bar ends.
      // The fixed one is the ha-card inside, not the host: the inline top
      // that beats the inset's must stand on it, or the bar stays covered.
      var card = this.$("card");
      try {
        var root = this.getRootNode && this.getRootNode();
        var tk = root && root.querySelector && root.querySelector(".ticker");
        card.style.top = on && tk ? Math.max(0, tk.getBoundingClientRect().bottom) + "px" : "";
      } catch (e) { card.style.top = ""; }
      this.full = !!on;
      card.classList.toggle("full", this.full);
      // A card set without a speed box still shows it when it takes the whole
      // screen (the car's dashboard reads the OBD speed only in fullscreen);
      // the eta bar steps aside to leave it room.
      this.$("card").classList.toggle("withspeed", this.config.show_speed !== false || this.full);
      this.$("card").classList.toggle("rail", this.config.controls === "rail");
      // Now, not at the next position read: parked, the fixes are rare and the
      // box would stay hidden until the car moves.
      this.$("speed").hidden = this.config.show_speed === false && !this.full;
      this.$("full").firstElementChild.setAttribute("icon", this.full ? "mdi:fullscreen-exit" : "mdi:fullscreen");
      this.$("full").title = this.full ? "Réduire" : "Plein écran";
    }
    styleUrl() {
      // Igor's spare map (OpenStreetMap, France, served by Home Assistant):
      // when TomTom does not answer, or when chosen in the settings.
      if (this.spareOn) { var o = window.location.origin; this.spareTheme = this.spareTheme || (this.sdkStyleNow().indexOf("Dark") >= 0 ? "nuit" : "jour"); var LB = this.look || {}; return o + "/api/nives/spare/style.json?ff=" + (window.maplibregl && window.maplibregl.Map && window.maplibregl.Map.prototype.setFontFaces ? 1 : 0) + "&t=" + this.spareTheme + "&b3=" + (LB.b3 == null || Number(LB.b3) ? 1 : 0) + "&bo=" + ((Number(LB.bo) || 90) / 100) + "&o=" + encodeURIComponent(o); }
      if (this.config.style) return this.config.style;
      // The CARTO dark PNG tiles online by default (cached by the browser):
      // the same images the offline basemap would serve, so the same drawing
      // cost — 0.38.98 made the local copy the only one, and the map stayed
      // black for as long as the server had not downloaded the whole region.
      // The local copy is used when it is complete (car_map_update raster: true).
      var os0 = this.config.offline_style;
      if (!os0 && !(this.offlineInfo && this.offlineInfo.raster_ready)) return this.onlineStyle();
      // Offline only, no online mode left: the local raster basemap by default
      // (pre-rendered CARTO dark PNGs served by HA — pixel-identical to the old
      // online CARTO dark, zero vector decode on the head unit, like Waze).
      // "full" = vector PMTiles, "lite" = vector roads+water only. While the
      // download runs the raster tiles are missing: the map stays black and
      // fills in as the tiles land.
      var os = this.config.offline_style;
      if (os === "full") return window.location.origin + "/api/nives/offline/style.json";
      if (os === "lite") return window.location.origin + "/api/nives/offline/style-lite.json";
      return window.location.origin + "/api/nives/offline/style-raster.json";
    }
    // `tiles:` (card option) — your own raster basemap, e.g. CARTO Dark Matter
    // or Stadia with your key in the URL: "https://…/{z}/{x}/{y}.png?api_key=…".
    // The key stays in your dashboard, never in Igor. Labels are in those
    // tiles already, so Esri's label layer goes away. `tiles_maxzoom` (20).
    // The 3D map's finish: TomTom's own points of interest hidden (Igor draws
    // its own — prices, radars — no doubles), and the buildings raised from
    // their footprints with whatever height the tiles carry (else ~3 floors).
    // The SDK's buildings, clean as in TomTom's own navigation: plain walls
    // (no windows), a little see-through so the streets behind them show.
    // « Teinte de la nuit »: bleu — the ground, water and parks of the night
    // style moved towards a navy blue (as TomTom's demo); gris — the style's own.
    // The map's own buildings (those left when Igor's 3D is off) in the
    // colour of the « Couleurs de la carte la nuit » chosen, else the style's.
    baseBuildings(map) {
      if (this.spareOn) return;  // the spare map carries its own colours
      var keep = this.buildKept || (this.buildKept = {});
      (map.getStyle().layers || []).forEach((l) => {
        if (l["source-layer"] !== "buildings" || l.type !== "fill-extrusion") return;
        if (!(l.id in keep)) keep[l.id] = map.getPaintProperty(l.id, "fill-extrusion-color");
        var c = this.tintBuild || keep[l.id];
        try { if (c != null) map.setPaintProperty(l.id, "fill-extrusion-color", c); if (this.tintBuild) map.setPaintProperty(l.id, "fill-extrusion-vertical-gradient", true); } catch (e) { /* as it was */ }
      });
    }
    tintLook(map, L) {
      if (this.spareOn) return;  // the spare map is drawn in Igor's colours already
      // TomTom's map: its own theming (StylingFoundationsModule.setMapColors)
      // recolours the whole base map — land, water, woods, parks, built-up
      // areas, every road class and its outlines, the labels and their
      // halos — re-deriving every shade from them, and keeps it across style
      // switches. « par défaut »: each colour reset to the style's own.
      if (this.tt && this.ttKit && this.ttKit.sdk && this.ttKit.sdk.StylingFoundationsModule) return this.tintSdk(L);
      var night = this.ttStyle === "streetDarkDriving" || (this.config.sdk_style || "").indexOf("Dark") >= 0;
      var mode = night ? this.nightTint() : "";
      if ((this.tintMode || "") === mode && this.tintStyle === this.ttStyle) return;
      this.tintMode = mode; this.tintStyle = this.ttStyle;
      var HUE = { tomtom: [203, 0.36, 1.25, 0.03], bleu: [215, 0.45, 1.1, 0.02], indigo: [238, 0.38, 1.15, 0.03] }[mode];
      var parse = (c) => {
        var m, s0 = String(c).trim();
        if ((m = /^#([0-9a-f]{3,8})$/i.exec(s0))) { var h = m[1]; if (h.length <= 4) h = h.split("").map((x) => x + x).join(""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1]; }
        if ((m = /^rgba?\(([^)]+)\)$/i.exec(s0))) { var p = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
        if ((m = /^hsla?\(([^)]+)\)$/i.exec(s0))) { var q = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat), hh = q[0] / 360, ss = q[1] / 100, ll = q[2] / 100, f = (n) => { var k = (n + hh * 12) % 12, a2 = ss * Math.min(ll, 1 - ll); return 255 * (ll - a2 * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return [f(0), f(8), f(4), q.length > 3 ? q[3] : 1]; }
        return null;
      };
      var shift = (c) => {
        var v = parse(c); if (!v) return c;
        var r = v[0] / 255, g = v[1] / 255, b2 = v[2] / 255, mx = Math.max(r, g, b2), mn = Math.min(r, g, b2), l = (mx + mn) / 2;
        if (l > 0.62) return c;  // light marks (lines, details): as they are
        var L2 = Math.min(0.6, l * HUE[2] + HUE[3]), S2 = HUE[1];
        return "hsla(" + HUE[0] + ", " + Math.round(S2 * 100) + "%, " + Math.round(L2 * 100) + "%, " + v[3] + ")";
      };
      var walk = (x) => typeof x === "string" ? shift(x) : Array.isArray(x) ? x.map((y, i) => i === 0 && typeof y === "string" && !parse(y) ? y : walk(y)) : x;
      var keep = this.tintKept || (this.tintKept = {}), mine = /^(route|trail|man|alts|routejam|igor|incidents|pois|maneuvers|rd|traffic)/i;
      (map.getStyle().layers || []).forEach((l) => {
        if (mine.test(l.id) || /label|shield|traffic|incident|poi|text|symbol/i.test(l.id)) return;
        var prop = l.type === "background" ? "background-color" : l.type === "fill" ? "fill-color" : l.type === "fill-extrusion" ? "fill-extrusion-color" : l.type === "line" ? "line-color" : null;
        if (!prop) return;
        var k = l.id + "|" + prop;
        if (!(k in keep)) keep[k] = map.getPaintProperty(l.id, prop);
        if (keep[k] == null) return;
        try { map.setPaintProperty(l.id, prop, HUE ? walk(keep[k]) : keep[k]); } catch (e) { /* that layer as it was */ }
      });
      // TomTom's textured ground takes the new colours: drawn again.
      if (this.ttSurf && this.ttKit && this.ttKit.lm && this.ttKit.lm.GLSurfaces) {
        try { if (this.ttSurf.remove) this.ttSurf.remove(); this.ttSurf = new this.ttKit.lm.GLSurfaces(this.tt, Object.assign({ trees: { visible: this.sdkTreesOn() }, wind: { speedFactor: 0 } }, typeof this.config.sdk_surfaces === "object" ? this.config.sdk_surfaces : {})); this.routeOnTop(map); } catch (e) { /* as it was */ }
      }
    }
    tintSdk(L) {
      var sdk = this.ttKit.sdk, dark = this.ttStyle === "streetDarkDriving" || (this.config.sdk_style || "").indexOf("Dark") >= 0;
      var mode = dark ? this.nightTint() : "";
      // By day: Igor's lively colours unless « TomTom » is chosen.
      if (!dark && this.dayLively()) mode = "jour";
      var key = mode + "|" + this.ttStyle;
      if (key === this.tintSdkKey) return;
      this.tintSdkKey = key;
      // The colours read off TomTom's own night navigation, and a deeper navy.
      var PAL = {
        // Measured on TomTom's own night navigation, side by side with this map.
        tomtom: { land: "#233c4b", water: "#3b5871", vegetation: "#2c4b4f", park: "#30564f", artificial: "#294353", roadMajor: "#456168", road: "#375461", roadOutline: "#2b4553", label: "#d3dfe4", labelHalo: "#1b2f3b" },
        // Igor's day: frank greens, turquoise water, blue-grey built-up areas,
        // white streets and warm main roads — no more washed-out white.
        jour: { land: "#b5ccaa", water: "#3fb2d6", vegetation: "#5f9a64", park: "#7fbf73", artificial: "#d3d6e2", roadMajor: "#f4f1e6", road: "#ffffff", roadOutline: "#aab3c4", label: "#26303b", labelHalo: "#ffffff" },
        // Igor's night: deep indigo ground, the water a shade lighter, dark
        // teal parks, lavender-grey roads that stand out without glaring.
        indigo: { land: "#1a1c38", water: "#2a2f66", vegetation: "#1b4743", park: "#1e5049", artificial: "#212548", roadMajor: "#8c90c2", road: "#5a5f92", roadOutline: "#13152b", label: "#e2e4ff", labelHalo: "#11122a" },
        bleu: { land: "#16243a", water: "#1d3a5c", vegetation: "#1c3340", park: "#1f3a44", artificial: "#1d2d44", roadMajor: "#3a5878", road: "#2c4560", roadOutline: "#1f3047", label: "#c3cfe0", labelHalo: "#111c2c" }
      };
      var names = ["land", "water", "vegetation", "park", "artificial", "roadMajor", "road", "roadOutline", "label", "labelHalo"];
      this.ttStyling = this.ttStyling || sdk.StylingFoundationsModule.get(this.tt);
      // The map's own buildings (those left when Igor's 3D is off): their
      // colour from the same measure — #456168, lit roofs over darker walls.
      try { this.$("card").classList.toggle("day", !dark); } catch (e) { /* no card yet */ }
      this.tintBuild = mode === "tomtom" ? "#456168" : mode === "bleu" ? "#2f425a" : mode === "indigo" ? "#36407a" : mode === "jour" ? "#9aaed3" : null;
      try { this.placesApply(); } catch (e) { /* the places' names as they were */ }
      try { this.baseBuildings(this.map); } catch (e) { /* as it was */ }
      try { if (this.tt3d && this.tt3d.applyConfig) this.tt3d.applyConfig(this.buildingsLook()); } catch (e) { /* as it was */ }
      this.ttStyling.then((st) => {
        if (this.tintSdkKey !== key) return;
        if (!this.fontSet && st.applyConfig) {
          try { st.applyConfig({ labels: { customTypeface: { regular: gpsFontFiles(400), medium: gpsFontFiles(500), bold: gpsFontFiles(600) } } }); this.fontSet = true; } catch (e) { /* TomTom's own face */ }
        }
        if (mode) st.setMapColors(PAL[mode]);
        else if (sdk.resetKnob && sdk.stylingFoundationsKnobCatalogue) names.forEach((n) => { try { sdk.resetKnob(st, sdk.stylingFoundationsKnobCatalogue, "colors." + n); } catch (e) { /* that one as it was */ } });
        try { this.motorwayLook(this.map, mode === "jour" ? "jour" : mode === "indigo" ? "nuit" : ""); } catch (e) { /* as it was */ }
        try { gpsLabelLook(this.map, dark ? "nuit" : "jour"); } catch (e) { /* TomTom's labels as they were */ }
      }).catch((e) => { this.ttStyling = null; this.tintSdkKey = null; if (this.config.debug) this.message("teinte : " + (e && e.message)); });
    }
    // The night's colours: Igor's indigo unless another is chosen (« gris »: the style's own).
    nightTint() { var L = this.look || {}, t = L.tn || this.config.night_colors || "indigo"; return t === "tomtom" || t === "bleu" || t === "indigo" ? t : ""; }
    // The motorways in yellow (their outline a deeper one), as a road map
    // draws them — TomTom's colours have no knob of their own for them.
    motorwayLook(map, theme) {
      if (!map || !map.getStyle) return;
      var keep = this.mwKept || (this.mwKept = {});
      var C = { jour: ["#f7df7c", "#d6b54a"], nuit: ["#b49b46", "#6f5e25"] }[theme];
      (map.getStyle().layers || []).forEach((l) => {
        if (l.type !== "line" || /^igor|^route|^trail|^man|^alt/.test(l.id)) return;
        var name = l.id + " " + (l["source-layer"] || "");
        if (!/motorway|autoroute/i.test(name) || /label|shield|name|number|arrow|oneway|ramp.*label/i.test(name)) return;
        if (!(l.id in keep)) keep[l.id] = map.getPaintProperty(l.id, "line-color");
        var edge = /outline|casing|case|border|edge/i.test(l.id);
        try { map.setPaintProperty(l.id, "line-color", C ? (edge ? C[1] : C[0]) : keep[l.id]); } catch (e) { /* that one as it was */ }
      });
    }
    // Igor's buildings: each one a shade of blue-grey (by day) or of indigo
    // (by night), picked from a small palette, the roofs a lighter one, no
    // shadow — a map read at a glance rather than a photograph.
    buildingPalette() {
      var L = this.look || {};
      if (L.wc === "unie") return null;
      if (this.ttStyle === "streetLightDriving" && this.dayLively())
        return { walls: { color: "#9aaed3", palette: ["#9aaed3", "#8aa1cc", "#b2c2df", "#7f96c3", "#a7b8d8", "#c0cde6"], paletteIntensity: 1, paletteMode: "pick", variation: 0.1 },
          roofs: { palette: ["#b9c8e4", "#a9bbdd", "#cbd6ec", "#a1b4d9"], paletteIntensity: 1, paletteMode: "pick" } };
      if (this.ttStyle === "streetDarkDriving" && this.nightTint() === "indigo")
        return { walls: { color: "#36407a", palette: ["#36407a", "#2e386f", "#414c8a", "#2a3366", "#3b4682"], paletteIntensity: 1, paletteMode: "pick", variation: 0.1 },
          roofs: { palette: ["#46529a", "#3e4990", "#5160a8"], paletteIntensity: 1, paletteMode: "pick" } };
      return null;
    }
    dayLively() { var L = this.look || {}; return (L.tj || this.config.day_colors || "vive") !== "tomtom"; }
    buildingsLook() {
      var c = this.config, op = Number(c.buildings_opacity), L = this.look, look;
      if (L) {
        look = { visible: !!Number(L.b3), opacity: Math.max(0.05, Math.min(1, Number(L.bo) / 100 || 1)), minZoom: Number(L.bz) || 15,
          facade: L.fw === "none" ? { pattern: "plain", intensity: 0 } : { pattern: L.fw }, litWindows: { fraction: (Number(L.lw) || 0) / 100 },
          shadows: { visible: Number(L.sh) > 0, intensity: (Number(L.sh) || 0) / 100 }, reflections: { intensity: (Number(L.rf) || 0) / 100 },
          roadLabels: { occluded: !!Number(L.rl) } };
        if (L.wc === "unie") look.walls = { variation: 0 }; else if (L.wc === "variee") look.walls = { variation: 0.6 };
        // Lit at night (« Éclairage des bâtiments »): many windows on, the façades' pattern shown.
        var tn = this.nightTint();
        var BP = this.buildingPalette();
        if (BP) { look.walls = BP.walls; look.roofs = BP.roofs; look.shadows = { visible: false }; }
        else if (tn === "tomtom" && this.ttStyle === "streetDarkDriving") look.walls = Object.assign({}, look.walls || {}, { color: "#456168" });
        else if (tn === "bleu" && this.ttStyle === "streetDarkDriving") look.walls = Object.assign({}, look.walls || {}, { color: "#2f425a" });
        if (Number(L.eb) && this.ttStyle === "streetDarkDriving") { look.litWindows = { fraction: Math.max(0.55, (Number(L.lw) || 0) / 100) }; look.facade = { pattern: L.fw && L.fw !== "none" ? L.fw : "mixed", intensity: 1 }; }
      } else {
        look = { opacity: isFinite(op) && op > 0 ? Math.min(1, op) : 0.85 };
        if (c.buildings_windows !== true) look.facade = { pattern: "plain", intensity: 0 };
        if (c.buildings_windows !== true) look.litWindows = { fraction: 0 };
        var BP0 = this.buildingPalette();
        if (BP0) { look.walls = BP0.walls; look.roofs = BP0.roofs; look.shadows = { visible: false }; }
      }
      var own = c.sdk_buildings && typeof c.sdk_buildings === "object" ? c.sdk_buildings : {};
      Object.keys(own).forEach((k) => { look[k] = own[k] && typeof own[k] === "object" && look[k] && typeof look[k] === "object" ? Object.assign({}, look[k], own[k]) : own[k]; });
      return look;
    }
    // The route's layers above the 3D ones (TomTom's buildings and surfaces
    // are custom layers added after Igor's), under the labels that follow.
    // The base map's traffic (TomTom's green, orange and red lines on every road):
    // « aucun » hidden; « chaussee » painted on the road itself — as wide as
    // the road, soft, with a halo, under the route and the names — from the
    // same data (Igor's copies of TomTom's layers, theirs hidden); « tout »
    // TomTom's own lines as they are.
    trafficLook(map, mode) {
      var show = mode === "tout" || mode === "chaussee";
      if (this.mapboxCfg) return this.mbxTraffic(map, show);
      ((map.getStyle() && map.getStyle().layers) || []).forEach((l) => {
        if (/^igor-tf-/.test(l.id)) { map.removeLayer(l.id); return; }
        if (this.isTrafficLayer(l)) map.setLayoutProperty(l.id, "visibility", show ? "visible" : "none");
      });
    }
    // A line of the base map's own traffic (TomTom's green, orange, red).
    isTrafficLayer(l) {
      return !!l && l.type === "line" && !/^(route|routejam|incidents|igor|trail|alt|man)/.test(l.id) &&
        /traffic|flow/i.test(l.id + " " + (l["source-layer"] || "") + " " + (typeof l.source === "string" ? l.source : ""));
    }
    // A width in metres on the ground, as a zoom curve (each zoom doubles it),
    // never thinner than `min` pixels (seen from far, a road is still a line).
    metersWidth(m, min) {
      var c = this.map && this.map.getCenter ? this.map.getCenter() : null, lat = this.pos ? this.pos[1] : c ? c.lat : 46;
      var k = 512 / (40075016.686 * Math.cos(lat * Math.PI / 180)), out = ["interpolate", ["linear"], ["zoom"]];
      [8, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22].forEach((z) => out.push(z, Math.round(Math.max(min || 0, m * k * Math.pow(2, z)) * 10) / 10));
      return out;
    }
    // Smoothing the edges (MSAA) costs much on a phone's GPU; on a sharp screen
    // (2 device pixels or more) its pixels already hide the steps: off unless asked.
    // Read when the map is made (a change applies the next time the map opens).
    antialiasOn() {
      var a = this.look && this.look.aa;
      if (a === "oui" || a === 1) return true;
      if (a === "non" || a === 0) return false;
      return this.hq() && (window.devicePixelRatio || 1) < 2;
    }
    // Frames really drawn per second, in a corner (Réglages → Carte 3D → Performance).
    fpsMeter(on) {
      var map = this.map;
      if (!on) { if (this.fpsEl) { this.fpsEl.remove(); this.fpsEl = null; } if (this.fpsOff) { this.fpsOff(); this.fpsOff = null; } return; }
      if (this.fpsEl || !map) return;
      var box = this.fpsEl = document.createElement("div");
      box.style.cssText = "position:absolute;right:8px;bottom:8px;z-index:20;background:rgba(0,0,0,.6);color:#5cc28f;font:12px monospace;padding:3px 7px;border-radius:4px;pointer-events:none";
      (this.$("map").parentNode || this.$("map")).appendChild(box);
      box.style.whiteSpace = "pre";
      // Beside the frames, what makes a button slow: the phone's own delay
      // (how late a 100 ms timer fires: a busy page), Home Assistant's answer
      // time (a ping every 3 s) and how many updates of the house it pushes
      // each second (every one goes through the whole page).
      var lag = 0, tl = performance.now(), ping = null, ups = 0, hn0 = this.hassN || 0, th0 = performance.now();
      var lagT = setInterval(() => { var t = performance.now(); lag = Math.max(lag, t - tl - 100); tl = t; }, 100);
      var pingT = setInterval(() => {
        var c = this._hass && this._hass.connection, a = performance.now();
        if (c && c.sendMessagePromise) c.sendMessagePromise({ type: "ping" }).then(() => { ping = Math.round(performance.now() - a); }, () => { ping = -1; });
      }, 3000);
      var n = 0, t0 = performance.now(), onR = () => { n++; var t = performance.now(); if (t - t0 >= 1000) {
        var f = Math.round(n * 1000 / (t - t0)); ups = ((this.hassN || 0) - hn0) * 1000 / (t - th0); hn0 = this.hassN || 0; th0 = t;
        box.textContent = f + " img/s · cible " + (this.fpsNow || "—") + (this.fluidSteps && this.fluidSteps.length ? " · allégé : " + this.fluidSteps.join(", ") : "") +
          "\nretard " + Math.round(lag) + " ms · HA " + (ping == null ? "…" : ping < 0 ? "sans réponse" : ping + " ms") + " · " + ups.toFixed(1) + " maj/s";
        box.style.color = f >= 25 && lag < 100 && (ping == null || (ping >= 0 && ping < 400)) ? "#5cc28f" : f >= 15 && lag < 250 ? "#e5a04c" : "#e0675f"; n = 0; t0 = t; lag = 0; } };
      map.on("render", onR); this.fpsOff = () => { map.off("render", onR); clearInterval(lagT); clearInterval(pingT); };
    }
    // The ground in relief (hills, valleys and their shading): only when asked
    // — « Relief » in the settings, off by default —, made the first time.
    // Off while guiding: with relief, MapLibre lays every line (the route,
    // its arrows, the traffic) on the ground before the buildings, which
    // then hide it whatever the order of the layers; the shading stays.
    terrainLook() {
      var L = this.look || {}, on = !!Number(L.te), T = this.ttTerrain;
      if (on && !T && this.tt && this.ttKit && this.ttKit.sdk && this.ttKit.sdk.TerrainModule) {
        this.ttTerrain = "…";
        this.ttKit.sdk.TerrainModule.get(this.tt, { hillshade: { visible: true }, elevation: { visible: !this.route } })
          .then((m) => { this.ttTerrain = m; this.terrainLook(); }).catch(() => { this.ttTerrain = null; });
        return;
      }
      if (!T || T === "…" || !T.setElevationVisible) return;
      try { T.setElevationVisible(on && !this.route); if (T.setHillshadeVisible) T.setHillshadeVisible(on); } catch (e) { /* as it was */ }
    }
    // Where the route lies: over everything the map draws (the ground, the
    // 3D buildings, the trees), with TomTom's traffic lines and Igor's
    // arrows; under the names, places, shields and signs (every symbol
    // layer), so a street's name stays readable. Moved only when not
    // already so (moving fires styledata, which calls this again).
    routeOnTop(map) {
      if (this.routeTopBusy || !map || !map.getLayer) return;
      this.routeTopBusy = true;
      try {
        var order = map.getLayersOrder ? map.getLayersOrder() : ((map.getStyle() && map.getStyle().layers) || []).map((l) => l.id);
        var mine = ["trail-glow", "trail-case", "trail", "route-glow", "route-case", "route", "route-core", "routejam", "man-case", "man", "man-head"];
        var lay = (id) => map.getLayer(id);
        var under = order.filter((id) => { var l = lay(id); return l && l.type === "line" && (/^(alt|incidents)/.test(id) || this.isTrafficLayer(l)); });
        var top = under.concat(mine.filter((id) => lay(id)));
        var labels = order.filter((id) => { var l = lay(id); return l && l.type === "symbol" && top.indexOf(id) < 0; });
        var want = top.concat(labels);
        if (order.slice(order.length - want.length).join() !== want.join()) want.forEach((id) => map.moveLayer(id));
      } catch (e) { /* a style changing under it: the next styledata */ }
      this.routeTopBusy = false;
    }
    // The route's colours: [line, halo, edge, core] of the colour chosen.
    routePal(which) {
      var P = { bleu: ["#46b4ff", "#3fa9ff", "#0b3f86", "#d4f0ff"], cyan: ["#59d0e0", "#4fd6e8", "#0b4a55", "#dcfbff"],
        violet: ["#b48cff", "#a97bff", "#3d1f78", "#efe3ff"], tomtom: ["#8fd6fa", "#5fb9ff", "#3f9fe6", "#d4f4ff"], jaune: ["#f4d35e", "#f4c542", "#5e4a0a", "#fff6d0"], gris: ["#aeb6c2", "#c9d1dc", "#2e343c", "#f2f5f8"] };
      var L = this.look || {}, name = which === "after" ? (L.rc2 || this.config.route_color_after || "cyan") : (L.rc || this.config.route_color || "tomtom");
      var p = P[name] || (which === "after" ? P.cyan : P.bleu);
      return { "route": p[0], "route-glow": p[1], "route-case": p[2], "route-core": p[3] };
    }
    // The look set from the head unit, put into effect — each part on its own,
    // so one refused leaves the others done.
    applyLook() {
      var L = this.look, map = this.map;
      if (!L || !map || !map.getLayer) return;
      var tryIt = (fn) => { try { fn(); } catch (e) { /* that part as it was */ } };
      var scale = (x, k) => {
        if (typeof x === "number") return Math.round(x * k * 100) / 100;
        if (Array.isArray(x) && /^interpolate/.test(x[0])) return x.map((v, i) => i >= 4 && i % 2 === 0 ? scale(v, k) : v);
        if (Array.isArray(x) && x[0] === "step") return x.map((v, i) => i >= 2 && i % 2 === 0 ? scale(v, k) : v);
        return x == null ? x : ["*", x, k];
      };
      tryIt(() => { if (this.tt3d && this.tt3d.applyConfig) this.tt3d.applyConfig(this.buildingsLook()); });
      tryIt(() => this.terrainLook());
      tryIt(() => { this.mbLookApply(); this.placesApply(); });
      tryIt(() => {
        if (!this.mapboxCfg) return;
        var slot = this.mbSeeSlot();
        ((map.getStyle() || {}).layers || []).forEach((l) => {
          if (!GPS_MBX_SEE.test(l.id)) return;
          if (l.type === "line") map.setPaintProperty(l.id, "line-occlusion-opacity", this.mbSee());
          if (map.setSlot && map.getSlot && map.getSlot(l.id) !== slot) map.setSlot(l.id, slot);
        });
      });
      tryIt(() => this.tintLook(map, L));
      tryIt(() => this.baseBuildings(map));
      tryIt(() => { if (this.ttSurf && this.ttSurf.updateConfig) this.ttSurf.updateConfig({ visible: !!Number(L.sf), trees: { visible: this.sdkTreesOn() }, wind: { speedFactor: Number(L.wd) || 0 } }); });
      tryIt(() => {
        var pal = this.routePal(), k = { fine: 0.7, normale: 1, large: 1.4 }[L.rw] || 1;
        [["route-case", GPS_CASE_W], ["route-glow", GPS_GLOW_W], ["route", GPS_ROUTE_W], ["route-core", GPS_CORE_W], ["routejam", GPS_ROUTE_W]].forEach((x) => {
          if (!map.getLayer(x[0])) return;
          map.setPaintProperty(x[0], "line-width", scale(x[1], k));
          if (pal[x[0]]) map.setPaintProperty(x[0], "line-color", pal[x[0]]);
        });
        if (map.getLayer("route-glow")) { map.setPaintProperty("route-glow", "line-opacity", Math.max(0, Math.min(1, (Number(L.gl) || 0) / 100))); map.setPaintProperty("route-glow", "line-blur", scale(GPS_GLOW_BLUR, k)); }
        // The way driven (« pâle »): the route's own colours, faded — the line,
        // its edge and its halo; « effacé »: nothing (the route is cut at the
        // car); « laissé »: the route stays whole, no trail drawn.
        var tw = (L.tr || "pale") === "pale" ? 1 : 0, glow = Math.max(0, Math.min(1, (Number(L.gl) || 0) / 100));
        if (map.getLayer("trail")) {
          map.setPaintProperty("trail", "line-width", scale(GPS_ROUTE_W, k));
          map.setPaintProperty("trail", "line-color", pal.route);
          map.setPaintProperty("trail", "line-opacity", 0.42 * tw);
        }
        if (map.getLayer("trail-case")) {
          map.setPaintProperty("trail-case", "line-width", scale(GPS_CASE_W, k));
          map.setPaintProperty("trail-case", "line-color", pal["route-case"]);
          map.setPaintProperty("trail-case", "line-opacity", 0.35 * tw);
        }
        if (map.getLayer("trail-glow")) {
          map.setPaintProperty("trail-glow", "line-width", scale(GPS_GLOW_W, k));
          map.setPaintProperty("trail-glow", "line-color", pal["route-glow"]);
          map.setPaintProperty("trail-glow", "line-opacity", 0);  // the way driven: faded, no halo (as TomTom)
        }
        this.cutAt = 0; this.cutD = null; this.trailLive = false;
      });
      tryIt(() => this.maneuverLook());
      this.rrAt = 0;
      this.jamGradient();
      this.routeOnTop(map);
      // The base map's own traffic (the green, orange and red lines on every
      // road): none by default — the route carries its slow stretches itself.
      tryIt(() => this.trafficLook(map, L.tf || "aucun"));
      tryIt(() => this.placesApply());

      tryIt(() => {
        var ns = { petite: 0.85, normale: 1, grande: 1.25 }[L.ns] || 1, sz = this.labelSize0 = this.labelSize0 || {};
        ((map.getStyle() && map.getStyle().layers) || []).forEach((l) => {
          // Igor's own layers (« pois », « pois-icons »: the radars and the
          // stations) are never TomTom's places, whatever their name says.
          if (l.type !== "symbol" || /^igor|^route|^gps|^pois$|^pois-icons$|^incidents/.test(l.id)) return;
          var name = l.id + " " + (l["source-layer"] || "");
          if (/poi|point.of.interest/i.test(name)) { map.setLayoutProperty(l.id, "visibility", "none"); return; }
          if (!/road|street|transport/i.test(name) || !l.layout || l.layout["text-field"] == null) return;
          if (!(l.id in sz)) sz[l.id] = l.layout["text-size"] != null ? l.layout["text-size"] : 16;
          map.setLayoutProperty(l.id, "text-size", ns === 1 ? sz[l.id] : scale(sz[l.id], ns));
        });
      });
      tryIt(() => {
        // économe 1.5, normale 2, maximale: the screen's own (up to 3) — never 1, which blurred the map.
        var dpr = window.devicePixelRatio || 1, px = { eco: Math.min(dpr, 1.5), normale: Math.min(dpr, 2), max: Math.min(dpr, 3) }[L.px];
        if (px && map.setPixelRatio && px !== this.pxNow) { this.pxNow = px; map.setPixelRatio(px); }
      });
      if (this.tt) { this.themeAt = 0; this.themeTick(); }
      this.fpsMeter(!!Number(L.cpt));
      if (this.dest && (L.md + "|" + L.ms + "|" + L.rc2) !== this.markersKey) { this.markersKey = L.md + "|" + L.ms + "|" + L.rc2; this.drawPlaceMarkers(); }
    }
    tomtom3d(map) {
      var layers = map.getStyle().layers || [];
      var poiLayers = layers.filter((l) => l.type === "symbol" && !/^igor|^pois$|^pois-icons$/.test(l.id) && /poi|point.of.interest/i.test(l.id + " " + (l["source-layer"] || "")));
      if (!this.basePois()) poiLayers.forEach((l) => map.setLayoutProperty(l.id, "visibility", "none"));
      else {
        // TomTom's own places stay (shops, pharmacies, parkings, stations);
        // Igor only hangs the State's price over TomTom's pumps. Which
        // property says « fuel » is read from the tiles themselves.
        this.ttFuelDone = false;
        var hideFuel = () => {
          if (this.ttFuelDone || !this.map) return;
          var feats = [];
          try { feats = map.queryRenderedFeatures({ layers: poiLayers.map((l) => l.id) }) || []; } catch (e) { feats = []; }
          var RX = /petrol|fuel|gas[ _-]?station|station[ _-]?service|carburant/i, key = null, vals = {};
          feats.forEach((f) => { Object.keys(f.properties || {}).forEach((k) => { var v = f.properties[k]; if (typeof v === "string" && RX.test(v) && !/name/i.test(k)) { key = key || k; if (k === key) vals[v] = true; } }); });
          if (!key) return;
          this.ttFuelDone = true;
          // TomTom's pumps stay: Igor's price hangs on each of them
          // (refreshFuelTags snaps the State's station to the pump drawn).
          this.ttFuel = { key: key, vals: Object.keys(vals), layers: poiLayers.map((l) => l.id) };
          this.refreshFuelTags();
        };
        map.on("idle", hideFuel);
      }
      // TomTom's SDK: its buildings (facades, lit windows, shadows) and its
      // surfaces (rippling water, woods, fields, asphalt), its woods' 3D
      // trees only when asked (heavy).
      if (this.tt && this.ttKit) {
        var lm = this.ttKit.lm, why = [];
        if (!this.tt3d) { try { this.tt3d = new lm.Buildings3D(this.tt, this.buildingsLook()); } catch (e) { why.push("bâtiments : " + (e && e.message)); } }
        // The surfaces, and in the woods and parks the SDK's 3D trees:
        // broadleaf, conifers, bushes, as each kind of ground and latitude
        // grows them. The woods are the map's own; where each tree stands
        // in them is the SDK's (nobody maps a wood tree by tree).
        if (!this.ttSurf && this.config.sdk_surfaces !== false) {
          try { this.ttSurf = new lm.GLSurfaces(this.tt, Object.assign({ trees: { visible: this.sdkTreesOn() }, wind: { speedFactor: 0 } }, typeof this.config.sdk_surfaces === "object" ? this.config.sdk_surfaces : {})); } catch (e) { why.push("surfaces : " + (e && e.message)); }
        }
        // The ground in relief, only when asked (Sol & nature → Relief).
        this.terrainLook();
        // The route over all of it: never hidden behind a building or the textured ground.
        this.routeOnTop(map);
        this.applyLook();
        if (!this.routeTopWatch) { this.routeTopWatch = true; map.on("styledata", () => this.routeOnTop(map)); }
        this.diag3d = "SDK TomTom (" + this.ttStyle + ") : " + [this.tt3d ? "bâtiments 3D" : "", this.ttSurf ? "surfaces" + (this.sdkTreesOn() ? " et arbres des bois" : "") : ""].filter(Boolean).join(" + ") + (why.length ? " · " + why.join(" · ") : "");
        if (this.config.debug) this.message("relief : " + this.diag3d);
        return;
      }
      if (this.config.debug && this.sdkWhy) this.message("SDK TomTom non chargé : " + this.sdkWhy);
      if (this.hq()) {
        // A night sky over the horizon instead of a flat edge, and a light
        // that gives the buildings their faces.
        try { if (map.setSky) map.setSky({ "sky-color": "#0b0e14", "horizon-color": "#1b2433", "fog-color": "#08090b", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.8, "fog-ground-blend": 0.4 }); } catch (e) { /* older engine */ }
        try { map.setLight({ anchor: "viewport", color: "#cfd8e6", intensity: 0.45, position: [1.3, 210, 35] }); } catch (e) { /* no light */ }
      }
      // The buildings in relief: TomTom's own, from its style (MapLibre 6
      // draws them as TomTom designed them, rounded corners and all). Only a
      // style without any 3D layer gets Igor's: the flat buildings raised to
      // their height (Orbis: `height`, `ground_height`, `extrude` false: flat).
      var tt3d = layers.filter((l) => l.type === "fill-extrusion");
      if (tt3d.length) {
        tt3d.forEach((l) => {
          try {
            map.setLayoutProperty(l.id, "visibility", "visible");
            if (l.minzoom != null && l.minzoom > 15) map.setLayerZoomRange(l.id, 15, l.maxzoom != null ? l.maxzoom : 24);
            if (this.hq()) map.setPaintProperty(l.id, "fill-extrusion-vertical-gradient", true);
          } catch (e) { /* left as TomTom made it */ }
        });
        this.diag3d = "bâtiments 3D de TomTom (" + tt3d.length + " couches, MapLibre " + (window.maplibregl && window.maplibregl.getVersion ? window.maplibregl.getVersion() : "?") + ")";
        if (this.config.debug) {
          this.message("relief : " + this.diag3d);
          map.once("idle", () => {
            var f = [];
            try { f = map.queryRenderedFeatures({ layers: tt3d.map((l) => l.id) }); } catch (e) { f = []; }
            this.message("relief : " + this.diag3d + " · " + f.length + " à l'écran");
          });
        }
        return;
      }
      var hq = this.hq(), flats = layers.filter((l) => l.type === "fill" && /build/i.test(l.id + " " + (l["source-layer"] || "")));
      layers.filter((l) => l.type === "fill-extrusion").forEach((l) => { try { map.setLayoutProperty(l.id, "visibility", "none"); } catch (e) { /* kept */ } });
      var h = ["to-number", ["coalesce", ["get", "height"], ["get", "render_height"], ["get", "building_height"],
        ["*", 3.2, ["to-number", ["coalesce", ["get", "levels"], ["get", "building:levels"], ["get", "number_of_floors"], 3], 3]]], 10];
      var base = ["to-number", ["coalesce", ["get", "ground_height"], ["get", "min_height"], ["get", "render_min_height"], 0], 0];
      var raise = ["!=", ["to-string", ["get", "extrude"]], "false"];
      var first = layers.find((l) => l.type === "symbol"), done = {}, made = [];
      flats.forEach((fp, n) => {
        var key = fp.source + "|" + (fp["source-layer"] || "");
        if (done[key] || !fp.source) return;
        done[key] = true;
        var id = "igor-3d" + (n ? "-" + n : "");
        if (map.getLayer(id)) { made.push(id); return; }
        var spec = { id: id, type: "fill-extrusion", source: fp.source, minzoom: 14.5,
          paint: { "fill-extrusion-color": hq ? ["interpolate", ["linear"], h, 0, "#262d37", 25, "#2f3743", 60, "#3a4452", 150, "#475366"] : "#2a313b",
            "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 14.5, 0, 15.5, h],
            "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], 14.5, 0, 15.5, base],
            "fill-extrusion-opacity": hq ? 0.96 : 0.9, "fill-extrusion-vertical-gradient": true } };
        if (fp["source-layer"]) spec["source-layer"] = fp["source-layer"];
        // The flat layer's own filter kept (which polygons are buildings),
        // with « not to be raised » left out — unless it is written the old
        // way (the two cannot be mixed): then it is kept alone.
        var legacy = (f) => Array.isArray(f) && (/^(all|any|none)$/.test(f[0]) ? f.slice(1).some(legacy) : /^(==|!=|<|>|<=|>=|in|!in|!has)$/.test(f[0]) && typeof f[1] === "string");
        var filter = !fp.filter ? raise : legacy(fp.filter) ? fp.filter : ["all", fp.filter, raise];
        try { map.addLayer(Object.assign({}, spec, { filter: filter }), first ? first.id : undefined); } catch (e) { /* refused: told below */ }
        if (map.getLayer(id)) made.push(id);
      });
      this.diag3d = made.length ? "bâtiments en relief par Igor (" + flats.map((l) => l["source-layer"] || l.id).filter((v, i, a) => a.indexOf(v) === i).join(", ") + ")" : flats.length ? "bâtiments trouvés mais relief refusé par le moteur" : "aucune couche de bâtiments dans le style";
      if (this.config.debug) {
        this.message("relief : " + this.diag3d);
        // Once drawn: how many raised buildings are on screen, and their heights.
        map.once("idle", () => {
          var f = [];
          try { f = made.length ? map.queryRenderedFeatures({ layers: made }) : []; } catch (e) { f = []; }
          var props = f[0] ? Object.keys(f[0].properties || {}).slice(0, 8).join(",") : "";
          this.message("relief : " + this.diag3d + " · " + f.length + " à l'écran" + (props ? " · " + props : ""));
        });
      }
    }
    onlineStyle() {
      var t = this.config.tiles;
      // `basemap: tomtom` — TomTom's dark map through Home Assistant, with the
      // key of Igor's options (never in the dashboard). 512 px pictures.
      // `basemap: tomtom-3d` (the phone): TomTom's vector map, relayed whole
      // by Home Assistant (style, tiles, fonts, icons), buildings in relief.
      if (this.config.basemap === "tomtom-3d") return window.location.origin + "/api/nives/tomtom/style.json";
      if (this.config.basemap === "tomtom") {
        if (!this._ttStyle) this._ttStyle = {
          version: 8, name: "Igor sombre",
          sources: { fond: { type: "raster", tileSize: 512, maxzoom: 22,
            tiles: [window.location.origin + "/api/nives/basemap/{z}/{x}/{y}.png"], attribution: "© TomTom" } },
          layers: [GPS_ONLINE_STYLE.layers[0], { id: "fond", type: "raster", source: "fond", paint: { "raster-saturation": -0.3, "raster-fade-duration": 0 } }]
        };
        return this._ttStyle;
      }
      if (!t) return GPS_ONLINE_STYLE;
      // The same object every time: the card compares it to decide a reload.
      if (this._tilesStyle) return this._tilesStyle;
      return this._tilesStyle = {
        version: 8, name: "Igor sombre",
        sources: { fond: { type: "raster", tileSize: 256, maxzoom: +this.config.tiles_maxzoom || 20,
          tiles: (Array.isArray(t) ? t : [t]).map(String),
          attribution: this.config.tiles_attribution || "© OpenStreetMap" } },
        layers: [GPS_ONLINE_STYLE.layers[0], Object.assign({}, GPS_ONLINE_STYLE.layers[1], { paint: { "raster-contrast": 0.35, "raster-brightness-max": 0.92, "raster-saturation": -0.5, "raster-fade-duration": 0 } })]
      };
    }
    message(text) { this.$("msg").textContent = text; this.$("msg").hidden = !text; }
    // The position to believe: the head unit's (`entity`) or the phone's
    // (`fallback_entity`), whichever is recent and says it is the more
    // precise. The head unit keeps the lead while it is fresh (4 s) and good
    // (within 30 m, or as good as the phone); the phone takes over while the
    // head unit looks for its satellites or loses them.
    pickSource() {
      var main0 = this._hass.states[this.config.entity];
      // The Home Assistant app's own tracker (its high-accuracy mode, run
      // while this map is open): taken when fresher than the card's entity.
      var app = this.appTracker && this._hass.states[this.appTracker];
      if (app && app.attributes.latitude != null && (!main0 || main0.attributes.latitude == null || (Date.parse(app.last_updated) || 0) > (Date.parse(main0.last_updated) || 0))) return app;
      var main = main0, fb = this.config.fallback_entity && this._hass.states[this.config.fallback_entity];
      if (!fb || fb.attributes.latitude == null) return main;
      if (!main || main.attributes.latitude == null) return fb;
      var age = function (s) { return (Date.now() - (Date.parse(s.last_updated) || 0)) / 1000; };
      // The fallback is a spare: it carries the arrow only while the primary
      // is silent (a phone that lost the sky, a logger that stopped). The
      // primary back and answering, it is the truth again — it used to have
      // to buy its place back with a better accuracy than the spare's, and a
      // phone back from a dead zone (25–40 m, what a phone says after a
      // tunnel) could never pay: the arrow stayed on the spare for good, in
      // the village it had never left.
      // fallback_after: how long the primary may be silent (4 s by default; a
      // phone that reports every 5 s needs more, or the arrow flaps between the two).
      var lim = Math.max(2, Number(this.config.fallback_after) || 4);
      var use = age(main) < lim ? "main" : "phone";
      // Not back and forth: the spare is left once the primary answers again
      // (taken after `lim` of silence — a flapping source helps nobody).
      if (this.srcNow === "phone" && use === "main" && age(main) >= lim * 0.6) use = "phone";
      if (use !== this.srcNow) {
        this.srcNow = use;
        this.srcSeen = true;
      }
      return use === "phone" ? fb : main;
    }
    // The primary GPS that stopped answering: the arbitration has already
    // switched to the fallback (or the entity is gone) — and says nothing.
    // The change of source is the card's own housekeeping: a band, a toast,
    // a spoken word for it had the driver look up at nothing. Only the
    // arrow's steady walk tells that all is well.
    lostCheck() {
      var fbId = this.config.fallback_entity;
      if (!fbId || !this._hass) return;
      var main = this._hass.states[this.config.entity];
      var lost = !main || ["unavailable", "unknown"].indexOf(main.state) >= 0 || this.srcNow === "phone";
      this.lost = lost;
    }
    read() {
      this.syncLayers();
      // The phone: its own GPS first, whatever the tracker says (GPS Logger
      // stopped, an entity without a position must not keep it off).
      var phoneFirst = this.phoneGps();
      if (phoneFirst) { try { this.startLocalGps(); } catch (e) { /* the tracker */ } }
      var st = this.pickSource(), sa = st && st.attributes;
      var trackerOk = !!(sa && (sa.latitude != null || Array.isArray(sa.location)) && !isNaN(parseFloat(sa.latitude != null ? sa.latitude : sa.location[0])));
      if (!trackerOk && phoneFirst) {
        // No tracker position: the phone's live one, else the house meanwhile.
        var hm = this.homeOf && this.homeOf(), q = this.livePos || (hm && hm.ll);
        if (!q) { this.message("Recherche de votre position… (touchez le bouton de position si rien ne vient)"); return; }
        st = { state: "gps", attributes: { latitude: q[1], longitude: q[0], gps_accuracy: this.livePos ? this.accuracy : 500 }, last_updated: new Date(this.livePos ? this.livePosAt : 0).toISOString() };
      }
      if (!st) { this.message("Entité introuvable : " + this.config.entity); return; }
      var a = st.attributes, n = (v) => (v === undefined || v === null || v === "" ? undefined : Number(v));
      var course = n(a.course != null ? a.course : a.direction != null ? a.direction : a.bearing != null ? a.bearing : a.heading);
      var speed = n(a.speed != null ? a.speed : a.velocity);
      var lat = a.latitude, lon = a.longitude;
      if (typeof lat !== "number" && Array.isArray(a.location)) { lat = Number(a.location[0]); lon = Number(a.location[1]); }
      lat = typeof lat === "string" ? parseFloat(lat) : lat;
      lon = typeof lon === "string" ? parseFloat(lon) : lon;
      if (typeof lat !== "number" || typeof lon !== "number" || isNaN(lat) || isNaN(lon)) {
        this.message("Pas de position dans " + this.config.entity + " (état : " + st.state + ")");
        return;
      }
      var p = [lon, lat];
      this.startLocalGps();
      // The screen's own GPS is live: the tracker's late fixes are not taken.
      if (this.localLive()) { if (this.fix) p = this.fix.point; }
      else {
        // How far the GPS may be off (metres), as the companion app says.
        this.accuracy = Number(a.gps_accuracy != null ? a.gps_accuracy : a.accuracy) || 0;
        // Another source than the last (the app's tracker taking over from
        // GPS Logger's): its first point is the truth, not a jump to doubt.
        var sid = st.entity_id || (st === this._hass.states[this.appTracker] ? this.appTracker : this.config.entity);
        if (this.srcId && sid !== this.srcId && this.fix) { this.fix = null; this.fixBad = 0; }
        this.srcId = sid;
        if (!this.fix || this.fix.updated !== st.last_updated) this.onFix(p, course, speed, st.last_updated);
        if (this.appMode) this.locateUi();
      }
      this.overlays();
      this.lostCheck();
      try { this.homeCheck(); } catch (e) { /* the map goes on */ }
      try { this.leaveCheck(); } catch (e) { /* the map goes on */ }
      this.carCheck();
      // A destination set elsewhere (the phone, Igor): guidance there.
      // announce: an input_text the house writes « time|message » into
      // (script.voiture_dire): said here with the guidance's voice. Only a
      // change seen while the card runs, and fresh (a minute), is said.
      var an = this.config.announce && this._hass.states[this.config.announce];
      if (an && an.state !== this.announceSeen) {
        var first = this.announceSeen === undefined;
        this.announceSeen = an.state;
        var fresh = Date.now() - (Date.parse(an.last_changed) || 0) < 60000;
        var said = String(an.state || "").replace(/^[^|]*\|/, "").trim();
        if (!first && fresh && said && an.state !== "unknown" && an.state !== "unavailable") this.say(said, "alert");
      }
      // route_choice: the head unit chose among the routes offered (« ms|n »).
      var rc = this.config.route_choice && this._hass.states[this.config.route_choice];
      if (rc && rc.state !== this.choiceSeen) {
        var firstRc = this.choiceSeen === undefined;
        this.choiceSeen = rc.state;
        var mm = /^(\d+)\|(\d+)$/.exec(rc.state || "");
        if (!firstRc && mm && Date.now() - Number(mm[1]) < 120000 && this.routeOpts) {
          var ro = this.routeOpts.opts[Number(mm[2])];
          if (ro) this.routeOpts.pick(ro);
        }
      }
      var de = this.config.destination && this._hass.states[this.config.destination];
      if (de && de.state !== this.destState) {
        this.destState = de.state;
        var dd = gpsParseDest(de.state);
        if (!dd && this.dest) this.setDestination(null, false);
        else if (dd && (!this.dest || gpsDist([dd.lon, dd.lat], [this.dest.lon, this.dest.lat]) > 5 || gpsFormatDest(dd) !== gpsFormatDest(this.dest))) {
          // A new place asked by voice: the same choice of routes as by hand
          // (the first one starts by itself); with « sans autoroute », that route at once.
          var fresh = !this.dest || gpsDist([dd.lon, dd.lat], [this.dest.lon, this.dest.lat]) > 5;
          this.chooseNext = fresh && !dd.avoid.length && !(dd.via && dd.via.length) && this.destState0;
          this.setDestination(dd, false);
          if (dd.avoid.length) this.tripAvoid = dd.avoid;
        }
        this.destState0 = true;
      }
      if (!this.voiceAsked && this._hass.callWS) {
        this.voiceAsked = true;
        this._hass.callWS({ type: "frontend/get_user_data", key: "igor-gps-voice" }).then((r) => {
          var v = r && r.value;
          if (["all", "alerts", "off"].indexOf(v) >= 0 && v !== this.voiceMode) { this.voiceMode = v; this.showVoice(); }
        }).catch(() => {});
      }
      if (!this.loading) this.init(p);
      // Never on Mapbox: its style is its own (TomTom's style there left a blank map).
      else if (this.map && !this.mapboxCfg && this.styleNow !== this.styleUrl()) {
        this.styleNow = this.styleUrl();
        this.map.setStyle(this.styleNow, { diff: false });
      }
    }
    onFix(p, course, gpsSpeed, updated) {
      // Still (the phone's accelerometer): a fix within its own error of the
      // last one is the GPS wandering, not you.
      if (this.sensOn && !this.sensDR && this.fix && this.sensStill() && gpsDist(this.fix.point, p) < Math.max(12, (this.accuracy || 10) * 1.5)) { this.fix.updated = updated; return; }
      // While estimating (a tunnel): a vague position (the phone's network
      // fix) that agrees with the estimate is no real fix; the estimate goes on.
      if (this.drPos && (this.accuracy || 0) > 100 && gpsDist(p, this.drPos) < this.accuracy) { if (this.fix) this.fix.updated = updated; return; }
      // No teleporting: a point that would need more than GPS_JUMP_MS between
      // the last fix and this one (a network fix after a GPS gap, a reflection
      // in a city canyon) is not the truth; the last word stands until a
      // believable one comes. Three strange ones in a row: the truth has
      // moved, it is believed.
      var at = Date.parse(updated) || 0;
      if (this.fix && this.fix.at && at > this.fix.at) {
        var dt = Math.max((at - this.fix.at) / 1000, 0.5), far = gpsDist(this.fix.point, p);
        if (far / dt > GPS_JUMP_MS) {
          this.fixBad = (this.fixBad || 0) + 1;
          if (this.fixBad < 3) { if (this.fix) this.fix.updated = updated; return; }
        }
      }
      this.fixBad = 0;
      // The GPS found again far from where it was lost (a village left under
      // a roof, a valley): the car has really moved — the heading it kept is
      // a memory, not a fact. It faces the new course (the GPS's own, or the
      // line from the old point to this one), and the holds that keep the
      // arrow on its old road are let go (tick does it on its next frame).
      var gap = this.fix && this.fix.at ? (at - this.fix.at) / 1000 : 0;
      if (this.fix && gap > 10 && gpsDist(this.fix.point, p) > 150) {
        this.heading = isFinite(course) && course != null ? course : gpsBearing(this.fix.point, p);
        this.hstate = { heading: this.heading, hist: [{ p: p, t: Date.now() }] };
        this.reloc = true;
      } else {
        this.hstate = this.hstate || { heading: this.fix ? this.heading : null };
        gpsHeadingStep(this.hstate, { p: p, t: Date.now(), course: course, gpsSpeed: gpsSpeed, speed: this.speedMps(), accuracy: this.accuracy,
          gyroTurn: this.sensOn && this.config.display_only ? this.sensTurn(20000) : null });
        if (this.sensOn && this.config.display_only && !this.sensDR) this.sensLearn(course, gpsSpeed);
        if (this.hstate.heading != null) this.heading = this.hstate.heading;
      }
      // Where the car really goes (not where the arrow points): the GPS's own
      // course when it gives one while rolling, else the line between two fixes
      // far enough apart. The road's way and a U-turn are judged by it.
      var prevP = this.fix && this.fix.point;
      if (isFinite(course) && course != null && isFinite(gpsSpeed) && gpsSpeed > 3) { this.moveCourse = course; this.moveAt = Date.now(); }
      else if (prevP && gpsDist(prevP, p) > 12) { this.moveCourse = gpsBearing(prevP, p); this.moveAt = Date.now(); }
      // Kept on the phone: where the car stood and which way it faced when
      // it last rolled — a car parked still faces that way at the next start.
      if (this.moveAt === Date.now() || this.moveAt && Date.now() - this.moveAt < 50) { try { window.localStorage.setItem("igor-last-course", JSON.stringify({ p: p, c: Math.round(this.moveCourse), t: Date.now() })); } catch (e) { /* no storage */ } }
      this.fix = { point: p, time: performance.now(), gpsSpeed: isFinite(gpsSpeed) ? gpsSpeed : 0, updated: updated, at: at };
      // Slow (on foot, or still): the GPS's course is noise; the arrow faces
      // where the phone looks (its compass).
      var cmp = this.sensOn ? this.sensCompass() : null;
      if (cmp != null && !this.config.display_only && !(isFinite(gpsSpeed) && gpsSpeed > 2.5) && this.sens && this.sens.activity !== "vehicule") { this.heading = cmp; if (this.hstate) this.hstate.heading = cmp; }
    }
    // The way the car goes, if known lately (8 s), else the arrow's heading.
    goingTo() { return this.moveCourse != null && Date.now() - (this.moveAt || 0) < 8000 ? this.moveCourse : this.heading; }
    // The way the car faces, for a route asked at a standstill: rolling, its
    // course; stopped, the course it had when it parked here (within 40 m) —
    // without it TomTom starts from the nearest carriageway, the other one
    // on a dual road, and the route begins with a U-turn.
    startHeading() {
      if (this.speedMps() > 2) return Math.round(this.goingTo()) % 360;
      if (this.moveCourse != null && Date.now() - (this.moveAt || 0) < 120000) return Math.round(this.moveCourse) % 360;
      try {
        var k = JSON.parse(window.localStorage.getItem("igor-last-course") || "null");
        if (k && this.pos && gpsDist(k.p, this.pos) < 40 && Date.now() - k.t < 14 * 86400000) return ((k.c % 360) + 360) % 360;
      } catch (e) { /* none */ }
      return null;
    }
    // The trail is drawn on the roads only: each point the arrow takes on a
    // road, joined to the last one along that road's own shape; off the road
    // (snap on) nothing is drawn, and a gap that cannot be followed on the
    // road starts a new piece instead of a line across the houses.
    addTrail(p, onRoad) {
      // Guided, the way behind is the route's own line (drivenTo), not the GPS's.
      if (this.route) { this.cut = true; return; }
      var snapOn = this.byCar() && (Number(this.config.snap) || 0) > 0;
      if (snapOn && !onRoad) { this.cut = true; return; }
      var piece = this.trail[this.trail.length - 1], last = piece && piece[piece.length - 1];
      if (last && !this.cut && gpsDist(last, p) < 5) return;
      // Driving, the trail does not come back on itself either.
      if (last && !this.cut && this.speedMps() > GPS_FWD && gpsAhead(last, p, this.heading) < -2) return;
      var path = null;
      if (last && onRoad && gpsDist(last, p) > 40) {
        var way = gpsRoadPath(this.roadLines(last, p, 40), last, p);
        if (way) path = way.slice(1, -1);
      }
      // A cut while off the road joins back along the road when it can.
      if (piece && this.cut && last && onRoad && gpsDist(last, p) < 400) {
        var back = gpsRoadPath(this.roadLines(last, p, 40), last, p);
        if (back) { path = back.slice(1, -1); this.cut = false; }
      }
      if (!piece || this.cut || (!path && gpsDist(last, p) > 25)) { this.trail.push([p]); this.cut = false; }
      else piece.push.apply(piece, (path || []).concat([p]));
      var n = this.trail.reduce(function (a, x) { return a + x.length; }, 0);
      // The oldest points go, one at a time (not the whole piece at once).
      while (n > GPS_TRAIL && this.trail.length) {
        var first = this.trail[0], cut = Math.min(first.length, n - GPS_TRAIL);
        if (cut >= first.length - 1) { n -= first.length; this.trail.shift(); } else { first.splice(0, cut); n -= cut; }
      }
      var src = this.map && this.map.getSource("trail");
      if (src) src.setData(this.trailData());
    }
    speedMps() {
      // The screen's own GPS speed is the speed now; the car's (OBD, through
      // Home Assistant) arrives late.
      if (this.localLive() && this.localSpeed != null) return this.localSpeed;
      // On foot, by bike, by bus: the car's speed is not this screen's.
      var e = this.byCar() && this.config.speed_entity && this._hass.states[this.config.speed_entity];
      var kmh = e ? parseFloat(e.state) : NaN;
      if (!isNaN(kmh)) return kmh / 3.6;
      return this.fix ? this.fix.gpsSpeed : 0;
    }
    overlays() {
      var kmh = Math.round(this.speedMps() * 3.6);
      var le = this.config.speed_limit_entity && this._hass.states[this.config.speed_limit_entity];
      // The limit read here, every half second, from the road under the car
      // (OpenStreetMap) first: a sensor polled now and then lags behind at
      // each change; it only fills in where the road says nothing.
      var limit = this.config.speed_limits !== false && this.osmLimit ? this.osmLimit : NaN;
      // Guided by TomTom's route and on it: its limit for this stretch, known for the whole way from the start.
      if (this.config.speed_limits !== false && this.routeLimit && this.route && this.onRouteNow) limit = this.routeLimit;
      // The sensor only where the card knows no road under the car at all (it
      // reads any road within 20 m, every 15 s: a motorway beside a town).
      var leFresh = le && Date.now() - (Date.parse(le.last_updated) || 0) < 45000;
      if (isNaN(limit) && leFresh && !this.wayCls && !this.osmGuess) limit = parseFloat(le.state);
      var guess = isNaN(limit) && this.osmGuess ? this.osmGuess : NaN;
      var over = !isNaN(limit) && kmh > limit + 3;
      var sp = this.$("speed");
      sp.hidden = this.config.show_speed === false && !this.full;
      sp.firstElementChild.textContent = kmh;
      sp.classList.toggle("over", over);
      var sign = this.$("limit"), here = this.pos || (this.fix && this.fix.point);
      // Always there: the limit; the last one seen, greyed, for 2 km after
      // it when the road says nothing; else a grey sign barred.
      sign.hidden = (this.config.speed_limits === false && !le) || !this.byCar();
      var shown = limit, stale = false;
      if (!isNaN(limit)) { if (here) this.lastLimit = { v: limit, at: here, cls: this.wayCls || null }; }
      else if (!isNaN(guess)) { shown = guess; stale = true; }
      // The last limit seen, greyed, for 2 km, only on the same kind of road
      // (never the motorway's 130 carried into a town); a road not known: barred.
      else if (this.lastLimit && here && gpsDist(here, this.lastLimit.at) < 2000 && this.wayCls && this.wayCls === this.lastLimit.cls) { shown = this.lastLimit.v; stale = true; }
      sign.classList.toggle("unk", isNaN(shown));
      sign.classList.toggle("stale", stale);
      sign.title = isNaN(shown) ? "Limitation inconnue ici" : !isNaN(guess) ? "Limitation probable" : stale ? "Dernière limitation vue" : "Limitation";
      var t = sign.querySelector("text"), dg = isNaN(shown) ? "" : String(Math.round(shown));
      if (t.textContent !== dg) { t.textContent = dg; t.setAttribute("font-size", dg.length > 2 ? "39" : "46"); }
      sign.classList.toggle("over", over);
    }
    trailData() { return { type: "Feature", geometry: { type: "MultiLineString", coordinates: (this.driven || []).concat(this.trail).filter(function (x) { return x.length > 1; }) } }; }
    // The way already driven, guided: the route's line from where the car
    // took it to where it is now — the road's drawing, as wide as the route,
    // never the GPS's zigzags. A new route (recalculated from the car) goes
    // on from the same piece when it starts where the last one stopped.
    drivenTo(R, along, onRoute) {
      if (!R || !R.coords || !R.cum || along == null) return;
      var pieces = this.driven || (this.driven = []);
      if (this.drivenR !== R) {
        this.drivenR = R; this.drivenAt = along;
        var last = pieces[pieces.length - 1], end = last && last[last.length - 1];
        if (!end || gpsDist(end, gpsSlice(R.coords, R.cum, along, along + 0.5)[0] || end) > 60) pieces.push([]);
        return;
      }
      if (!onRoute) return;
      if (along <= this.drivenAt + 2) return;
      var piece = pieces[pieces.length - 1] || (pieces[0] = []);
      // A jump far ahead (the car found again much later): a new piece.
      if (along - this.drivenAt > 1500) { pieces.push(piece = []); this.drivenAt = along - 1; }
      var bit = gpsSlice(R.coords, R.cum, this.drivenAt, along);
      piece.push.apply(piece, piece.length ? bit.slice(1) : bit);
      this.drivenAt = along;
      var n = pieces.reduce(function (a, x) { return a + x.length; }, 0);
      while (n > 6000 && pieces.length) {
        var first = pieces[0], cut = Math.min(first.length, n - 6000);
        if (cut >= first.length - 1) { n -= first.length; pieces.shift(); } else { first.splice(0, cut); n -= cut; }
      }
      var src = this.map && this.map.getSource("trail");
      if (src && !this.trailLive) src.setData(this.trailData());
    }
    // White arrows on the route itself at the next turns (as TomTom draws
    // them): the way in and out of the turn, a head at its end. Gone once
    // the car has passed the turn; only the next two within 2 km.
    maneuverData(R, along) {
      var feats = [], heads = [];
      if (R && R.steps && R.cum && along != null) {
        // Cut from the very line the route is drawn with (its smoothed
        // bends), so the arrow lies exactly on it and turns as it turns.
        var sm = R.smooth || (R.smooth = gpsSmoothed(R.coords));
        if (!R.smCum || R.smCum.length !== sm.length) { R.smCum = [0]; for (var i = 1; i < sm.length; i++) R.smCum.push(R.smCum[i - 1] + gpsDist(sm[i - 1], sm[i])); }
        var cum = R.smCum, total = cum[cum.length - 1], base = sm;
        var plain = /navigation-variant|flag|arrow-up$|ferry/;
        R.steps.filter((x) => x.at > along + 2 && x.at - along < 2000 && !plain.test(x.icon || "")).slice(0, 2).forEach((x, n, list) => {
          if (x.atS == null) { var o = gpsOnLine(x.loc || R.coords[0], base); x.atS = o ? cum[o.seg - 1] + gpsDist(base[o.seg - 1], o.point) : x.at; }
          var shift = x.atS - x.at, round = /rotate/.test(x.icon || "");
          var after = round ? 46 : 26, nx = R.steps[R.steps.indexOf(x) + 1];
          // Never past the next turn: the arrow says this one only.
          if (nx && nx.at - x.at - 6 < after) after = Math.max(10, nx.at - x.at - 6);
          var a = Math.max(along + shift + 4, x.atS - 34), b = Math.min(total, x.atS + after);
          if (b - a < 14) return;
          var line = gpsSlice(sm, cum, a, b);
          if (line.length < 2) return;
          var tip = line[line.length - 1], back = gpsSlice(sm, cum, b - 5, b)[0] || line[line.length - 2];
          feats.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } });
          heads.push({ type: "Feature", properties: { brg: gpsBearing(back, tip) }, geometry: { type: "Point", coordinates: tip } });
        });
      }
      return { type: "FeatureCollection", features: feats.concat(heads) };
    }
    drawManeuvers(R, along) {
      var map = this.map, src = map && map.getSource && map.getSource("maneuvers");
      if (!src) return;
      var key = R && R.steps ? R.steps.filter((s) => s.at > along + 2 && s.at - along < 2000).slice(0, 2).map((s) => s.at).join() + "|" + (R.total || 0) : "";
      // Drawn again when the turns shown change, and as the car comes onto
      // the arrow's tail (it shortens with the way left before the turn).
      var near = R && R.steps ? R.steps.some((s) => s.at > along && s.at - along < 40) : false;
      if (near) key += "|" + Math.round(along / 4);
      if (key === this.manKey) return;
      this.manKey = key;
      src.setData(this.maneuverData(R, along));
    }
    // The arrow's head: white, edged in the route's own edge colour, its
    // corners rounded as the line's are. Its base sits on the point (anchor
    // « bottom »); where the shaft enters it, no edge.
    manHead(edge) {
      var c = document.createElement("canvas"); c.width = c.height = 128;
      var g = c.getContext("2d");
      g.lineJoin = "round"; g.lineCap = "round";
      var tri = () => { g.beginPath(); g.moveTo(64, 8); g.lineTo(121, 120); g.lineTo(7, 120); g.closePath(); };
      tri(); g.lineWidth = 10; g.strokeStyle = "#ffffff"; g.stroke();
      tri(); g.fillStyle = "#ffffff"; g.fill();
      // The shaft's mouth: as wide as the white line (0.86 of the edge, the
      // base being two edges wide).
      var w = 114 * 0.86 / 2;
      g.fillRect(64 - w / 2, 108, w, 20);
      return g.getImageData(0, 0, 128, 128);
    }
    // The arrow is the route itself turned white: the same width, the same
    // edge (route-case's), round ends and bends — only the head is added.
    maneuverLook() {
      var map = this.map;
      if (!map || !map.getLayer || !map.getLayer("man")) return;
      var L = this.look || {}, k = { fine: 0.7, normale: 1, large: 1.4 }[L.rw] || 1;
      var times = (x, f) => x.map((v, i) => i >= 4 && i % 2 === 0 ? Math.round(v * f * 100) / 100 : v);
      var line = times(GPS_ROUTE_W, k), edge = times(GPS_CASE_W, k);
      var pal = this.routePal();
      try {
        map.setPaintProperty("man", "line-width", line);
        // As TomTom: the turn's stretch turns white and fades back into the
        // route's colour at both ends — no head, no edge of its own.
        // The arrow on the road: its tail fades in from the route's colour,
        // white through the turn, and its head at the end — no edge of its own.
        map.setPaintProperty("man", "line-gradient", ["interpolate", ["linear"], ["line-progress"], 0, "rgba(255,255,255,0)", 0.35, "rgba(255,255,255,0.95)", 1, "rgba(255,255,255,1)"]);
        map.setPaintProperty("man-case", "line-opacity", 0);
        map.setLayoutProperty("man-head", "visibility", "visible");
        map.setPaintProperty("man-case", "line-width", edge);
        map.setPaintProperty("man-case", "line-color", pal["route-case"]);
        // The head 29 px wide at size 1: a bit more than twice the edge.
        map.setLayoutProperty("man-head", "icon-size", times(edge, 2.3 / 29));
        if (this.manEdge !== pal["route-case"]) { this.manEdge = pal["route-case"]; map.updateImage("igor-man-head", this.manHead(this.manEdge)); }
      } catch (e) { /* as it was */ }
    }
    maneuverLayers(map) {
      if (!map || map.getSource("maneuvers")) return;
      this.manEdge = this.routePal()["route-case"];
      if (!map.hasImage("igor-man-head")) map.addImage("igor-man-head", this.manHead(this.manEdge), { pixelRatio: 4 });
      map.addSource("maneuvers", { type: "geojson", data: { type: "FeatureCollection", features: [] }, lineMetrics: true });
      var lines = ["==", ["geometry-type"], "LineString"], round = { "line-cap": "round", "line-join": "round" };
      map.addLayer({ id: "man-case", type: "line", source: "maneuvers", minzoom: 12, filter: lines, layout: round,
        paint: { "line-color": "#0b3f86", "line-width": GPS_CASE_W } });
      map.addLayer({ id: "man", type: "line", source: "maneuvers", minzoom: 12, filter: lines, layout: round,
        paint: { "line-color": "#ffffff", "line-width": GPS_ROUTE_W } });
      map.addLayer({ id: "man-head", type: "symbol", source: "maneuvers", minzoom: 12, filter: ["==", ["geometry-type"], "Point"],
        layout: { "icon-image": "igor-man-head", "icon-anchor": "bottom", "icon-rotate": ["get", "brg"], "icon-rotation-alignment": "map", "icon-pitch-alignment": "map",
          "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-size": 0.5 } });
      this.manKey = null;
      this.maneuverLook();
    }
    // Each request of the map: Igor's addresses on the page's own origin (a
    // reverse proxy may write them in http://), with the Home Assistant login.
    // The tiles ahead, asked before the map needs them: along the next 2 km
    // of the route and all around the next turn (the map swings there and
    // shows what lay to the side), at the zoom shown and the one below.
    // Fetched once each into the browser's cache, so the map finds them
    // there instead of waiting on the network in the turn. Every 3 s while
    // guided, 30 tiles at most a time.
    prefetchTiles(now, along) {
      var R = this.route, map = this.map;
      if (!R || !map || !map.getStyle || this.config.prefetch === false) return;
      if (this.pfAt && now - this.pfAt < 3000) return;
      this.pfAt = now;
      var srcs = [];
      try { Object.keys(map.getStyle().sources || {}).forEach((id) => { var sc = map.getSource(id); if (sc && sc.type === "vector" && Array.isArray(sc.tiles) && sc.tiles.length) srcs.push(sc); }); } catch (e) { return; }
      if (!srcs.length) return;
      var z0 = Math.floor(map.getZoom()), want = [], seen = this.pfSeen || (this.pfSeen = {});
      var tile = (p, z) => { var n = Math.pow(2, z), la = gpsRad(Math.max(-85, Math.min(85, p[1]))); return [z, Math.floor((p[0] + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n)]; };
      var add = (t) => { var k = t.join("/"); if (!seen[k] && want.every((w) => w.join("/") !== k)) want.push(t); };
      var next = (R.steps || []).find((st) => st.at > along + 20);
      [z0, z0 - 1].forEach((z) => {
        if (z < 10) return;
        if (next && next.at - along < 2500 && next.loc) { var c = tile(next.loc, z); for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) add([z, c[1] + dx, c[2] + dy]); }
        for (var a = along; a < along + 2000; a += 120) { var o = gpsPointAt(R.coords, R.cum, a); if (o) add(tile(o, z)); }
      });
      want.slice(0, 30).forEach((t) => {
        seen[t.join("/")] = 1;
        srcs.forEach((sc) => {
          var u = sc.tiles[(t[1] + t[2]) % sc.tiles.length].replace("{z}", t[0]).replace("{x}", t[1]).replace("{y}", sc.scheme === "tms" ? Math.pow(2, t[0]) - 1 - t[2] : t[2]);
          var rq = this.mapRequest(u) || { url: u };
          try { fetch(rq.url, { headers: rq.headers || {}, credentials: "same-origin", cache: "force-cache" }).catch(() => {}); } catch (e) { /* next */ }
        });
      });
      var ks = Object.keys(seen); if (ks.length > 3000) this.pfSeen = {};
    }
    // The junction view (head unit, and the phone's own inset): which model
    // the next turn is, set from the route's data (level 1) and from the
    // map under the phone's eyes (level 2: the real arms of the junction —
    // how many, at which angles), the town the road left behind goes on to.
    // publish_junction: input_text.x ← « ms|model|m|side|lanes|exitLanes|branches|exit|angle|arms|lanes code|exit n°|refs|to|road|town|next icon|next text|next m ».
    junctionModel(R, next) {
      if (!next) return null;
      var m = next.m || "", t = next.short || next.text || "", ic = next.icon || "", ang = Number(next.angle);
      var lanes = this.laneNow ? laneDecode(this.laneNow.code) : [], go = lanes.map((l, i) => l.go ? i : -1).filter((i) => i >= 0);
      var side = /LEFT/.test(m) || /gauche/.test(t) ? "l" : "r", i = R.steps.indexOf(next), nx = i >= 0 ? R.steps[i + 1] : null;
      var o = { side: side, lanes: lanes.length || 0, exitLanes: go.length || 1, angle: isFinite(ang) ? ang : /LEFT/.test(m) ? -90 : 90 };
      var mw = (this.roadName && /^[AE] ?\d/.test((this.roadName.refs || []).join(" "))) || /MOTORWAY|EXIT/.test(m);
      if (/^ROUNDABOUT/.test(m) || /rotate/.test(ic) || next.junction === "ROUNDABOUT") return Object.assign(o, { model: "rond_point", exit: Number(next.exit) || 1 });
      if (/UTURN/.test(m)) return Object.assign(o, { model: "demi_tour" });
      if (/ENTER|ENTRANCE/.test(m)) return Object.assign(o, { model: "insertion" });
      if (/EXIT/.test(m) || /sortie/i.test(t)) {
        var fork = nx && /^(KEEP|BEAR)/.test(nx.m || "") && nx.at - next.at < 700;
        return Object.assign(o, { model: fork ? "echangeur" : side === "l" ? "sortie_gauche" : "sortie_droite", side: fork ? (/LEFT/.test(nx.m) ? "left" : "right") : side, lanes: o.lanes || 3 });
      }
      if (/^KEEP/.test(m) || next.junction === "BIFURCATION") return Object.assign(o, mw ? { model: "bifurcation", side: side === "l" ? "left" : "right", lanes: o.lanes || 4 } : { model: "patte_oie", angle: side === "l" ? -30 : 30 });
      if (/^BEAR/.test(m)) return Object.assign(o, { model: "patte_oie", angle: isFinite(ang) ? Math.max(-60, Math.min(60, ang)) : side === "l" ? -30 : 30 });
      if (/^(TURN|SHARP)/.test(m)) return Object.assign(o, { model: lanes.length >= 2 && go.length ? "preselection" : "carrefour" });
      return null;
    }
    // Level 2: the roads that meet at the turn, read on the map's own tiles
    // (those loaded) — their bearings from the junction, relative to the way
    // the car comes in (0 ahead, 90 right). Once per turn.
    junctionArms(loc, inB) {
      var map = this.map;
      if (!map || !map.getStyle || !map.querySourceFeatures) return null;
      var seen = {}, srcs = [];
      (map.getStyle().layers || []).forEach((l) => { if (l.type === "line" && l["source-layer"] && /road|street|motorway|highway|link|ramp|trunk|primary|secondary|tertiary/i.test(l.id + " " + l["source-layer"]) && !/rail|path|foot|cycle|tunnel-?outline/i.test(l.id)) { var k = l.source + "|" + l["source-layer"]; if (!seen[k]) { seen[k] = 1; srcs.push([l.source, l["source-layer"]]); } } });
      if (!srcs.length) return null;
      var arms = [], kx = Math.cos(gpsRad(loc[1])) * 111320, ky = 110540, near2 = 22 * 22;
      var near = (p) => { var dx = (p[0] - loc[0]) * kx, dy = (p[1] - loc[1]) * ky; return dx * dx + dy * dy; };
      srcs.forEach((sv) => {
        var fs = []; try { fs = map.querySourceFeatures(sv[0], { sourceLayer: sv[1] }); } catch (e) { return; }
        fs.forEach((f) => {
          var g = f.geometry, lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
          lines.forEach((ln) => {
            var bi = -1, bd = near2;
            for (var k = 0; k < ln.length; k++) { var d = near(ln[k]); if (d < bd) { bd = d; bi = k; } }
            if (bi < 0) return;
            [-1, 1].forEach((dir) => {
              var k = bi, acc = 0;
              while (k + dir >= 0 && k + dir < ln.length && acc < 35) { acc += gpsDist(ln[k], ln[k + dir]); k += dir; }
              if (acc >= 15) { var b = ((gpsBearing(loc, ln[k]) - inB + 540) % 360) - 180; arms.push(b); }
            });
          });
        });
      });
      // One arm per direction (roads cut in pieces, both carriageways).
      var out = [];
      arms.sort((a, b) => a - b).forEach((b) => { if (!out.some((c) => Math.abs(((b - c + 540) % 360) - 180) < 24)) out.push(Math.round(b / 5) * 5); });
      return out.length >= 2 && out.length <= 8 ? out : null;
    }
    // The junction view on the phone itself: only in GPS mode (guided, the
    // map following the car), for the junctions where it helps (motorway
    // exits and forks, roundabouts, turns with lanes to choose) — from
    // 600 m (1 km fast), gone once in the junction. `junction_inset: false`: never.
    drawInset(J, next, along) {
      var box = this.$ && this.$("jinset");
      if (!box) return;
      var d = next ? next.at - along : null, fast = (this.speedMps ? this.speedMps() : 0) > 20;
      var useful = J && /sortie|echangeur|bifurcation|rond_point|preselection|insertion/.test(J.model);
      // Never on the phone used as the head unit's second screen (display_only):
      // there the junction view is the head unit's. Only in the phone's own GPS mode.
      var on = !!(useful && !this.config.display_only && this.config.junction_inset !== false && this.follow && d != null && d < (fast ? 1000 : 600) && d > (J.model === "rond_point" ? -40 : -3));
      if (!on) { if (!box.hidden) { box.hidden = true; box.innerHTML = ""; this.insetKey = null; } return; }
      box.hidden = false;
      var W = box.clientWidth || 360, H = box.clientHeight || 220, key = J.model + "|" + (J.arms || []).join(",") + "|" + Math.round(d / 20) + "|" + W + "x" + H + "|" + (J.town || "");
      if (key === this.insetKey) return;
      this.insetKey = key;
      var raw = [0, J.model, Math.round(d), J.side || "", J.lanes || "", J.exitLanes || "", J.branches || "", J.exit || "", J.angle != null ? Math.round(J.angle) : "", (J.arms || []).join(","),
        this.laneNow ? this.laneNow.code : "", next.exit || "", (next.refs || []).join(" "), next.to || "", this.roadName ? (this.roadName.refs || []).join(" ") : "", J.town || ""].join("|");
      var Jr = carJunction({ states: { x: { state: raw } } }, "x", 0, 0) || null;
      if (!Jr) { box.hidden = true; return; }
      try { box.innerHTML = window.igorJunction2(J.model, Object.assign(carJunctionOpts(Jr, W, H, "tel"), { bar: false })); } catch (e) { box.hidden = true; }
    }
    publishJunction(R, along, next) {
      // `publish_junction:`, else the car's usual entity when it exists.
      var pj = this.config.publish_junction || (this.config.publish_turn && this._hass && this._hass.states["input_text.voiture_jonction"] ? "input_text.voiture_jonction" : null);
      var e = this.publishing === false ? null : pj;
      // The junction just reached stays the one shown until the car is
      // through it — a roundabout until its exit (the instruction's point is
      // its entry), a turn or an exit a little after its point — not the next
      // instruction the moment its point is passed.
      var passLen = (st) => /rotate|ROUNDABOUT/.test((st.icon || "") + (st.m || "")) ? 90 : /EXIT|KEEP|BEAR|sortie/i.test((st.m || "") + (st.text || "")) ? 60 : 30;
      for (var ki = 0; ki < R.steps.length; ki++) { var stp = R.steps[ki]; if (stp.at <= along + 8 && along - stp.at < passLen(stp) && stp !== next) { var jm = stp.jx || (stp.jx = this.junctionModel(R, stp) || { none: true }); if (!jm.none) { next = stp; break; } } }
      var jk = this.revealK();
      if (next && jk && next.at - along <= gpsJunctionReveal(this.speedMps(), jk)) next.jxShown = true;
      var show = !!(next && (jk ? next.jxShown : next.at - along < 2000) && next.at - along > -100);
      var J = show ? (next.jx || (next.jx = this.junctionModel(R, next) || { none: true })) : null;
      if (J && J.none) J = null;
      if (J && !J.arms && !J.armsTried && next.at - along < 900 && next.loc) {
        J.armsTried = true;
        var o0 = gpsSlice(R.coords, R.cum, Math.max(0, next.at - 40), next.at), inB = o0.length > 1 ? gpsBearing(o0[0], o0[o0.length - 1]) : 0;
        J.arms = this.junctionArms(next.loc, inB);
        // The town the road left behind goes on to: 4 km on, straight ahead.
        if (/sortie|bifurcation|echangeur/.test(J.model) && this._hass && this._hass.callWS) {
          var far = gpsProject(next.loc, inB, 4000);
          this._hass.callWS({ type: "call_service", domain: "nives", service: "car_limit", return_response: true, service_data: { latitude: far[1], longitude: far[0], heading: Math.round(inB) % 360 } })
            .then((res) => { J.town = (res && res.response && res.response.town) || ""; }).catch(() => {});
        }
      }
      this.junctionNow = J ? { J: J, step: next, d: next.at - along } : null;
      this.drawInset(J, next, along);
      if (!e || !this._hass || !this._hass.callService) return;
      var clean = (x) => String(x == null ? "" : x).replace(/\|/g, "/");
      var v = "";
      if (J) {
        var i = R.steps.indexOf(next), nx = i >= 0 ? R.steps[i + 1] : null, rn = this.roadName;
        v = [Date.now(), J.model, Math.round(next.at - along), J.side || "", J.lanes || "", J.exitLanes || "", J.branches || "", J.exit || "", J.angle != null ? Math.round(J.angle) : "",
          (J.arms || []).join(","), this.laneNow ? this.laneNow.code : "", next.exit || "", (next.refs || []).join(" ").slice(0, 16), String(next.to || "").slice(0, 40),
          rn ? (rn.refs || []).join(" ").slice(0, 14) : "", String(J.town || "").slice(0, 28), nx ? nx.icon : "", nx ? String(nx.short || nx.text || "").slice(0, 40) : "", nx ? Math.round(nx.at - next.at) : ""].map(clean).join("|").slice(0, 255);
      }
      var key = v.replace(/^\d+\|/, "").replace(/^([^|]*\|)(\d+)/, (m0, a, d) => a + Math.round(Number(d) / 50));
      var t = Date.now();
      if (key === this.jxKey && (!v || t - this.jxAt < 4000)) return;
      if (v && this.jxAt && t - this.jxAt < 1500 && key.split("|")[0] === (this.jxKey || "").split("|")[0]) return;
      this.jxKey = key; this.jxAt = t;
      this._hass.callService("input_text", "set_value", { entity_id: e, value: v }).catch(() => { this.jxKey = null; });
    }
    mapRequest(url) {
      if (!url) return undefined;
      if (url.indexOf("/api/nives/") >= 0) this.lastNives = url;
      var m = /^https?:\/\/([^/]+)(\/api\/nives\/.*)$/.exec(url);
      if (m && m[1] === window.location.host) url = window.location.origin + m[2];
      var tok = this._hass && this._hass.auth && this._hass.auth.data && this._hass.auth.data.access_token;
      if (tok && url.indexOf(window.location.origin + "/api/nives/") === 0) return { url: url, headers: { Authorization: "Bearer " + tok } };
      return m ? { url: url } : undefined;
    }
    async init(p) {
      this.loading = true;
      this.offlineReady = false;
      // Is the server's offline map there? Then the style is the local
      // PMTiles and the POI come from the SQLite base — no TomTom, no Overpass.
      try {
        var ms = await this._hass.callWS({ type: "call_service", domain: "nives", service: "car_map_status", return_response: true, service_data: {} });
        var mr = ms && ms.response;
        this.offlineReady = !!(mr && mr.ok && mr.ready);
        this.offlineInfo = mr || null;
        // The card never starts an offline-map download by itself (0.39.10):
        // a download asked by hand (nives.car_map_update) is only followed.
        if (mr && mr.ok && mr.updating) this._offlinePollToast();
      } catch (e) { this.offlineReady = false; }
      var ml;
      // MapLibre only for a map that is not Mapbox's. Loaded in a page, it
      // tags the browser's own Set and Error for its workers, for good; Mapbox
      // then fails on every tile it sends to its own (« reading 'omit' ») —
      // the empty globe. Never both in one page.
      var loadML = async () => {
        ml = await gpsMapLibre();
        var mlLink = this.root.querySelector("link[data-ml-css]");
        if (mlLink && mlLink.getAttribute("href") !== GPS_MAPLIBRE + ".css" && GPS_MAPLIBRE.indexOf("unpkg") < 0) mlLink.setAttribute("href", GPS_MAPLIBRE + ".css");
        return ml;
      };
      if (!this.wantMapbox() || this.mapboxOff) {
        try { await loadML(); } catch (e) { this.message(e.message); this.loading = false; return; }
      }
      // The style is fetched by hand first: left to MapLibre, its failure on
      // it is a grey map and a buried console line. Fetched here, the wound
      // keeps its name — the house unreachable, an answer refused, a portal
      // answering in its place — and the screen says which, with the address
      // the browser really uses (a phone may not come the same road as the
      // head unit). The fetched style is handed to the map, so nothing is
      // asked twice.
      // The spare map: is it there (its tiles on Home Assistant)? Chosen in
      // the settings, it is used at once; otherwise it waits for TomTom to fail.
      try { this.spareStat = await this._hass.callApi("GET", "nives/spare/status"); } catch (e) { this.spareStat = null; }
      // Mapbox (« Fond de carte : Mapbox », or `basemap: mapbox`): its token
      // from Igor's options, its engine from Mapbox. Missing or refused: the
      // map goes on with TomTom (or Igor's), and says why.
      this.mapboxCfg = null;
      if (this.wantMapbox() && !this.mapboxOff) {
        try {
          var mc = await this._hass.callApi("GET", "nives/mapbox");
          if (mc && this.mbStdOnly) mc = Object.assign({}, mc, { style: GPS_MBX_STD });
          if (!mc || !mc.ok) throw new Error("clé Mapbox absente (options d'Igor)");
          // MapLibre already in this page (another map opened before): Mapbox
          // cannot draw here until the page starts afresh — once, by itself.
          if (Set._classRegistryKey || Error._classRegistryKey) {
            var rk = "igor-mbx-reload", last = Number(sessionStorage.getItem(rk)) || 0;
            if (Date.now() - last > 120000) { sessionStorage.setItem(rk, String(Date.now())); this.message("Carte Mapbox : la page se recharge…"); setTimeout(() => window.location.reload(), 400); return; }
            throw new Error("une autre carte (MapLibre) est déjà ouverte : fermez et rouvrez l'application");
          }
          await gpsMapbox();
          this.mapboxCfg = mc;
          var mbcss = this.root.querySelector("link[data-ml-css]");
          if (mbcss) mbcss.setAttribute("href", "https://api.mapbox.com/mapbox-gl-js/v" + GPS_MAPBOX_VER + "/mapbox-gl.css");
          this.spareOn = false;
        } catch (e) { this.mapboxOff = true; this.toast("Mapbox indisponible · " + ((e && e.message) || ""), 8000); }
      }
      if (!this.mapboxCfg && !ml) { try { await loadML(); } catch (e) { this.message(e.message); this.loading = false; return; } }

      try { this.$("card").classList.toggle("spare", !!this.spareOn); } catch (e) { /* no card */ }
      var style = this.mapboxCfg ? null : (this.styleNow = this.styleUrl());
      if (typeof style === "string" && style.indexOf(window.location.origin + "/api/nives/") === 0) {
        try {
          var tok = this._hass && this._hass.auth && this._hass.auth.data && this._hass.auth.data.access_token;
          var r = await fetch(style, tok ? { headers: { Authorization: "Bearer " + tok } } : undefined);
          if (!r.ok && !this.spareOn && this.spareStat && this.spareStat.usable && /\/api\/nives\/tomtom\//.test(style)) { this.loading = false; this.goSpare("TomTom ne répond pas (" + r.status + ")", p); return; }
          if (!r.ok) {
            this.message("carte : style · réponse " + r.status + (r.status === 401 ? " (session expirée — recharge la page)" : r.status === 403 ? " (accès refusé)" : ""));
            this.loading = false; return;
          }
          style = await r.json();
        } catch (e) {
          this.message(e instanceof SyntaxError
            ? "carte : à la place du style, autre chose a répondu (portail, filtre, proxy) · " + window.location.origin
            : "carte : serveur injoignable (réseau) · " + window.location.origin);
          this.loading = false; return;
        }
      }
      var map;
      if (this.mapboxCfg) {
        try { map = this.mapboxMap(p); } catch (e) { map = null; this.mapboxCfg = null; this.mapboxOff = true; this.toast("Mapbox · " + ((e && e.message) || "refusé"), 8000); }
        if (!map && !ml) { try { await loadML(); } catch (e) { this.message(e.message); this.loading = false; return; } }
      }
      // TomTom's SDK (basemap: tomtom-3d, the phone): its map, its 3D. A
      // failure to load it, or a map that never shows, and the card starts
      // again without it.
      var kit = null;
      if (!map && !this.spareOn && (this.config.basemap === "tomtom-3d" && this.config.sdk !== false && !this.sdkOff && !this.offlineReady && window.location.protocol === "https:" || this.config.sdk_bundle && !this.sdkOff)) {
        try { kit = await gpsTomTomKit(this.config); } catch (e) { kit = null; this.sdkWhy = (e && e.message) || "SDK indisponible"; }
      }
      if (kit) {
        try {
          var tt = new kit.sdk.TomTomMap({
            commonBaseURL: window.location.origin + "/api/nives/tomtom", style: (this.ttStyle = this.sdkStyleNow()),
            transformRequest: (req) => { var t = this.mapRequest(req && req.url); return t ? Object.assign({}, req, t, { headers: Object.assign({}, req.headers || {}, t.headers || {}) }) : req; },
            mapLibre: {
              container: this.$("map"), center: p, zoom: this.config.zoom, pitch: this.config.pitch, bearing: this.headingUp ? this.heading : 0,
              fadeDuration: 0, pixelRatio: Math.min(window.devicePixelRatio || 1, Number(this.config.pixel_ratio) || 2), antialias: this.antialiasOn(), maxPitch: 75, maxTileCacheSize: 600
            }
          });
          map = tt.mapLibreMap; this.tt = tt; this.ttKit = kit; this.sdkWhy = "";
          // A map that never comes (a worker refused, a module amiss): 25 s, then without the SDK.
          clearTimeout(this.sdkWatch);
          this.sdkWatch = setTimeout(() => {
            if (this.map !== map || (map.isStyleLoaded && map.isStyleLoaded())) return;
            this.sdkOff = true; this.sdkWhy = "la carte du SDK n'est pas venue";
            try { if (this.marker) this.marker.remove(); map.remove(); } catch (e) { /* gone */ }
            this.map = null; this.tt = null; this.ttKit = null; this.init(p);
          }, 25000);
          map.once("load", () => { clearTimeout(this.sdkWatch); this.fluidWatch(map); });
        } catch (e) { map = null; this.tt = null; this.ttKit = null; this.sdkWhy = (e && e.message) || "SDK refusé"; }
      }
      if (!map) try { map = new ml.Map({
        container: this.$("map"), style: style, center: p, zoom: this.config.zoom, pitch: this.config.pitch,
        bearing: this.headingUp ? this.heading : 0, attributionControl: this.config.hide_attribution ? false : { compact: true },
        // Light on a small screen: no label fade (it redraws for 300 ms at
        // each label), at most 2 device pixels per pixel.
        fadeDuration: this.hq() ? 250 : 0,
        pixelRatio: this.hq() ? (window.devicePixelRatio || 1) : Math.min(window.devicePixelRatio || 1, Number(this.config.pixel_ratio) || (this.offlineReady ? 1 : 2)),
        // quality: max (a phone): every device pixel, smoothed edges, the
        // view tipped further, more tiles kept — the best the screen can show.
        antialias: this.antialiasOn(), maxPitch: this.hq() ? 75 : 60, maxTileCacheSize: this.hq() ? 600 : null,
        // Igor's own tiles (traffic) need the Home Assistant login, as every API call.
        transformRequest: (url) => this.mapRequest(url)
      }); } catch (e) { this.message("carte : " + (e && e.message || "WebGL indisponible sur cet appareil")); this.loading = false; return; }
      this.map = map;
      var arrow = document.createElement("div");
      arrow.className = "meblk";
      // Off the car: a dot (as the usual maps), its beam the way you face.
      arrow.innerHTML = gpsArrow() + '<div class="medot"><i class="beam"></i><i class="halo"></i><b></b></div>';
      this.meEl = arrow; this.dotOn = null;
      // The arrow is a picture, not a handle: a finger that lands on it (the
      // car sits at the screen's centre while guiding) drags the map like
      // anywhere else, instead of holding a dead spot.
      arrow.style.pointerEvents = "none";
      // Laid on the road up to 42° of tilt, then held there: steeper, a
      // picture lying flat on the ground was squeezed into a thin sliver.
      this.arrowEl = arrow.firstElementChild; this.arrowKey = null;
      if (this.arrowEl) { this.arrowEl.style.transformOrigin = "50% 50%"; this.arrowEl.style.display = "block"; }
      this.marker = new (this.mapboxCfg ? window.mapboxgl : ml).Marker({ element: arrow, rotationAlignment: "viewport", pitchAlignment: "viewport" }).setLngLat(p).addTo(map);
      // Each touch (its start, its moves, its end) holds the map and restarts the wait.
      ["dragstart", "zoomstart", "rotatestart", "pitchstart", "drag", "zoom", "dragend", "zoomend", "rotateend", "pitchend"].forEach((ev) => map.on(ev, (e) => { if (e.originalEvent) this.setFollow(false); }));
      // The screen's moves rebuild the points: what the eye leaves is let
      // go, what it finds is drawn, and the zoom re-sorts the piled ones.
      // The map moves at every frame while it follows the car: the places
      // are weighed again at most once a second then (it used to be every
      // frame — the whole list re-sent to MapLibre, every icon laid out
      // again: the head unit's lag), and at once when a move ends.
      var poiSoon = () => { var t = performance.now(); if (!this.poiMoveAt || t - this.poiMoveAt > 1000) { this.poiMoveAt = t; this.refreshPois(); } };
      map.on("move", poiSoon);
      map.on("moveend", () => this.refreshPois());
      map.on("zoom", poiSoon);
      // Zoomed by hand (pinch, wheel, buttons): the tilt follows the zoom.
      // During a pinch the camera itself is set (a setPitch would stop the
      // gesture); a zoom by the buttons or a framing eases there at its end.
      map.on("zoom", (e) => {
        if (this.arOn || !this.pitchOn() || !(e && e.originalEvent)) return;
        // Held after « Nord »: let go once zoomed out to the flat map.
        if (this.pitchHold != null) { if (this.pitchLaw(map.getZoom(), this.pitchBase()) < 0.5) this.pitchHold = null; else return; }
        var want = this.pitchLaw(map.getZoom(), this.pitchBase()), tr = map.transform;
        if (Math.abs(map.getPitch() - want) < 0.3) return;
        try { if (typeof tr.setPitch === "function") tr.setPitch(want); else tr.pitch = want; map.triggerRepaint(); }
        catch (err) { /* left as it is */ }
      });
      map.on("zoomend", (e) => {
        if (this.arOn || !this.pitchOn() || (e && e.igorLaw) || (this.follow && !this.grabbed) || this.pitchHold != null) return;
        var want = this.pitchLaw(map.getZoom(), this.pitchBase());
        if (Math.abs(map.getPitch() - want) > 1) map.easeTo({ pitch: want, duration: 350 }, { igorLaw: true });
      });
      map.on("zoomend", () => this.refreshPois());
      map.on("pitchend", () => this.refreshPois());
      // Tilted by hand (two fingers): that tilt is kept, zooming in or out,
      // until « Recentrer » or a zoom out to the flat map and back in.
      map.on("pitchend", (e) => { if (!this.arOn && e && e.originalEvent && this.pitchOn()) this.pitchHold = map.getPitch(); });
      // A tap on the map asks what to do with the place under the finger.
      // (The held finger was tried twice for the same ask; twice the radio's
      // browsers kept the question to themselves. The plain tap answers.)
      // The finger on the map also stills the car's view: while it is down,
      // the fixes no longer jump the map under it — moving the map while
      // rolling was a fight against every new fix landing. The recenter
      // button (or the pause gone by) brings the following back.
      map.on("mousedown", () => { this.grabbed = true; });
      map.on("touchstart", () => { this.grabbed = true; });
      map.on("mouseup", () => { this.grabbed = false; });
      map.on("touchend", () => { this.grabbed = false; });
      map.on("click", (e) => this.mapPick(e));
      // The fingers on the map are the map's (not the page's scroll or swipe).
      this.$("map").style.touchAction = "none";
      map.on("style.load", () => {
        // The roads of whatever base map: line layers of OpenMapTiles' « transportation ».
        this.roads = (map.getStyle().layers || []).filter((l) => l.type === "line" && (/transportation|road/i.test(String(l["source-layer"] || "")) || /^roads?(-|$)/i.test(String(l.id || "")))).map((l) => l.id);
        if (!map.getSource("route")) {
          map.addSource("route", { type: "geojson", data: this.routeData(), lineMetrics: true });
          map.addLayer({ id: "route-case", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#0b3f86", "line-width": GPS_CASE_W, "line-opacity": 0.95 } });
          map.addLayer({ id: "route-glow", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#3fa9ff", "line-width": GPS_GLOW_W, "line-blur": GPS_GLOW_BLUR, "line-opacity": 0.32 } }, "route-case");
          map.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#46b4ff", "line-width": GPS_ROUTE_W } });
          map.addLayer({ id: "route-core", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#d4f0ff", "line-width": GPS_CORE_W, "line-opacity": 0.22, "line-blur": GPS_CORE_W } });
        }
        // The route's slow stretches (TomTom): orange when it slows, red when it is jammed.
        if (!map.getSource("routejam")) {
          map.addSource("routejam", { type: "geojson", data: this.routeJamData() });
          map.addLayer({ id: "routejam", type: "line", source: "routejam", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": ["match", ["get", "level"], 2, "#e5323b", "#f08c1a"], "line-width": GPS_ROUTE_W } });
        }
        this.jamGradient();
        if (this.look) setTimeout(() => this.applyLook(), 0);  // after the trail and the rest of style.load
        if (!map.getSource("trail")) {
          map.addSource("trail", { type: "geojson", data: this.trailData() });
          map.addLayer({ id: "trail-glow", type: "line", source: "trail", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#3fa9ff", "line-width": GPS_GLOW_W, "line-blur": GPS_GLOW_BLUR, "line-opacity": 0.12 } });
          map.addLayer({ id: "trail-case", type: "line", source: "trail", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#262d36", "line-width": GPS_CASE_W } });
          map.addLayer({ id: "trail", type: "line", source: "trail", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#7f8c9c", "line-width": GPS_ROUTE_W } });
        }
        this.maneuverLayers(map);
        this.drawAlts();
        // `buildings: false`: the map without its buildings (less to draw).
        if (this.config.buildings === false) (map.getStyle().layers || []).forEach((l) => {
          if (/building/i.test(l.id + " " + (l["source-layer"] || ""))) map.setLayoutProperty(l.id, "visibility", "none");
        });
        if (this.config.basemap === "tomtom-3d" && !this.spareOn && !this.mapboxCfg) this.tomtom3d(map);
        this.styleLayers();
        this.msgShown = null;
        this.message("");
      });
      // A grey map says nothing by itself: its wounds (a style refused, a
      // WebGL gone, tiles unreachable) are shown in the message band, so the
      // screen tells what ails it instead of the browser's buried console.
      map.on("error", (e) => {
        var err = e && e.error, m = err && (err.message || (err.status ? "réponse " + err.status : "")) || String((err && err.message) || err || "erreur inconnue");
        if (m.indexOf("/api/") < 0 && this.lastNives) m += " · " + this.lastNives.replace(window.location.origin, "");
        console.warn("igor-gps-card:", err || e);
        // TomTom failing again and again (no answer, quota, refused): the spare map.
        var eu = String((err && err.url) || "");
        if (this.mapboxCfg && /traffic\/map\/4\/tile\/flow/.test(eu) && !this.ttFlowDown) {
          this.ttFlowFails = (this.ttFlowFails || 0) + 1;
          if (this.ttFlowFails >= 4) { this.ttFlowDown = true; try { this.mbxTraffic(this.map, true); } catch (e2) { /* */ } }
        }
        if (this.mapboxCfg && /api\.mapbox\.com/.test(eu) && err && (err.status === 401 || err.status === 403)) {
          this.mapboxOff = true; this.toast("Clé Mapbox refusée : retour à la carte habituelle", 9000); setTimeout(() => this.restartMap(), 0); return;
        }
        if (!this.spareOn && /\/api\/nives\/tomtom\/|api\.tomtom\.com/.test(eu)) {
          var tn = Date.now();
          this.ttFails = (this.ttFails || []).filter((x) => tn - x < 30000).concat([tn]);
          if (this.ttFails.length >= 8 && this.spareStat && this.spareStat.usable) this.goSpare("TomTom ne répond pas");
        }
        // A tile or an icon refused now and then: the map goes on. Said on the
        // screen only in debug (the console keeps it), never an address there.
        if (!this.config.debug) return;
        if (this.msgShown === m) return;
        this.msgShown = m;
        this.message("carte : " + m);
        clearTimeout(this.msgTimer);
        this.msgTimer = setTimeout(() => { this.msgShown = null; this.message(""); }, 8000);
      });
      // The card taller than wide (a phone held upright) tightens itself:
      // the portrait class moves the pieces aside so nothing sits on the map.
      new ResizeObserver(() => {
        var c = this.$("card");
        c.classList.toggle("portrait", c.clientHeight > c.clientWidth);
        map.resize();
      }).observe(this.$("map"));
      this.pos = p;
      this.shown = this.heading;
      if (!this.raf) this.raf = requestAnimationFrame(() => this.tick());
    }
    // The road lines drawn between two points (and a margin around them).
    roadLines(a, b, margin) {
      var map = this.map;
      if (!map || !this.roads || !this.roads.length) return [];
      var pa = map.project(a), pb = b ? map.project(b) : pa, m = margin || 60;
      var feats;
      try {
        feats = map.queryRenderedFeatures([[Math.min(pa.x, pb.x) - m, Math.min(pa.y, pb.y) - m], [Math.max(pa.x, pb.x) + m, Math.max(pa.y, pb.y) + m]], { layers: this.roads });
      } catch (e) { return []; }
      var lines = [];
      feats.forEach((f) => {
        var g = f.geometry, props = f.properties || {};
        // OpenMapTiles says class/subclass; a TomTom style, roadClass/roadFunction.
        var cls = String(props.class || props.subclass || props.roadClass || props.roadFunction || "");
        // Only where a car drives: no railway, path, footway, cycleway, ferry.
        if (!g || /rail|transit|path|footway|pedestrian|cycle|bicycle|bridleway|steps|track|ferry|cable|aerial|pier/.test(cls)) return;
        if (/rail|path|ferry|aeroway|pier|transit|cable/.test(String(f.layer && f.layer.id || ""))) return;
        if (g.type === "LineString") lines.push(g.coordinates);
        else if (g.type === "MultiLineString") g.coordinates.forEach((l) => lines.push(l));
      });
      return lines;
    }
    // The nearest road drawn around a point, within `snap` metres (null otherwise).
    road(p, within, heading, now) {
      var map = this.map;
      if (!map || !this.roads || !this.roads.length || !(within > 0)) return null;
      // The search square: `within` metres around p, in pixels at this zoom.
      var mpp = 40075016 * Math.cos(gpsRad(p[1])) / (512 * Math.pow(2, map.getZoom()));
      var lines = this.roadLines(p, null, Math.min(600, within / mpp + 10));
      // Moving, a road that goes the car's way wins over a nearer one across
      // it (a crossing street, a parallel lane of the other direction is fine).
      var best = null;
      var bestStay = null;
      lines.forEach((l) => {
        var b = gpsOnLine(p, l);
        if (!b || b.dist > within) return;
        var off = heading == null ? 0 : Math.abs(((gpsAlong(b.bearing, heading) - heading + 540) % 360) - 180);
        // Staying on the road already taken wins over a slightly nearer one
        // (a noisy fix should not jump to a side street).
        var stay = this.lastRoad && gpsOnLine(this.lastRoad, l);
        b.stay = !!(stay && stay.dist <= 8);
        b.score = b.dist + (off > 50 ? 1000 : off * 0.15) + (this.lastRoad && !b.stay ? 15 : 0);
        if (!best || b.score < best.score) best = b;
        if (b.stay && b.score < 1000 && (!bestStay || b.score < bestStay.score)) bestStay = b;
      });
      // Parallel roads going the same way (a GPS that wanders between them):
      // the road taken is kept until the other one has been clearly nearer for
      // 3 seconds. A real turn changes the heading and switches at once.
      if (best && bestStay && best !== bestStay && best.score < 1000) {
        if (best.dist + 12 < bestStay.dist) {
          this.switchAt = this.switchAt || now || performance.now();
          if ((now || performance.now()) - this.switchAt < 3000) return bestStay;
        } else { this.switchAt = 0; return bestStay; }
      }
      this.switchAt = 0;
      return best && best.score < 1000 ? best : best && heading == null ? best : null;
    }
    tick() {
      this.raf = requestAnimationFrame(() => this.tick());
      if (!this.map || !this.fix) return;
      var now = performance.now(), speed = this.speedMps(), moving = speed > GPS_MOVING;
      // The map is drawn `fps` times a second while the car moves (20 by
      // default: smooth, and half the work of drawing at every screen frame),
      // 3 when it stands still. A screen that cannot keep up (its own frames
      // come late) is drawn less often, down to 6, and more again when it can.
      var gap = this.rafAt ? now - this.rafAt : 16;
      this.rafAt = now;
      this.rafAvg = this.rafAvg == null ? gap : this.rafAvg + (Math.min(gap, 500) - this.rafAvg) * 0.05;
      var want = Math.max(5, Math.min(60, Number(this.look && this.look.ips) || Number(this.config.fps) || (this.hq() ? 60 : this.offlineReady ? 8 : 20)));
      if (!this.fpsNow || this.fpsNow > want) this.fpsNow = want;
      if (!this.paceAt) this.paceAt = now;
      if (now - this.paceAt > 5000) {
        this.paceAt = now;
        if (this.rafAvg > 40) this.fpsNow = Math.max(6, Math.round(this.fpsNow * 0.7));
        else if (this.rafAvg < 25) this.fpsNow = Math.min(want, Math.round(this.fpsNow * 1.25) + 1);
      }
      var rate = moving || this.way || this.drPos ? this.fpsNow : 3;
      if (this.frameAt && now - this.frameAt < 1000 / rate - 3) return;
      // Eased by the time gone by, so the movement is the same at any rate.
      var fr = this.frameAt ? Math.max(0.25, Math.min(12, (now - this.frameAt) / 16.67)) : 1;
      this.frameAt = now;
      var ease = function (k) { return 1 - Math.pow(1 - k, fr); };
      // Driving (not manoeuvring): the car goes where it faces, never back.
      var forward = speed > GPS_FWD;
      // A relocation (the GPS found again far from where it was lost): the
      // old path and the old estimate are gone; the arrow goes to the new
      // point, and nothing holds it back on the road it left.
      if (this.reloc) { this.reloc = false; this.way = null; this.drPos = null; this.drAt = 0; }
      // Between two fixes: on along the heading, 4 s at most (not when slow:
      // the car may be reversing).
      var elapsed = Math.min((now - this.fix.time) / 1000, GPS_PREDICT_S);
      var target = speed > GPS_SLOW ? gpsProject(this.fix.point, this.heading, speed * elapsed) : this.fix.point;
      // No fix for a while (a tunnel, a lost signal, a phone that reports
      // every 20 s) while the car still drives: the arrow goes on at the last
      // speed — the OBD's when it answers, else the GPS's own — along the
      // route when guided, else along the road it is on. The OBD may carry it
      // 3 minutes (a tunnel); the GPS's word only bridges to the next fix,
      // 20 s at most: the fix, whenever it comes, is the truth.
      var lost = (now - this.fix.time) / 1000;
      var obd = this.obdSpeed();
      if (this.config.dead_reckoning !== false && this.byCar() && speed > GPS_SLOW && lost > GPS_PREDICT_S && lost < (obd != null ? GPS_DR_MAX_S : 20)) {
        target = this.deadReckon(now, speed);
      } else { this.drPos = null; this.drAt = 0; }
      // Onto the road, a few times a second, moving or stopped, as a
      // navigator does: within `snap` metres, or what the GPS says it may be
      // off by when that is more (at most 150 m).
      var snapM = this.byCar() ? Number(this.config.snap) || 0 : 0;
      if (snapM > 0) snapM = gpsTrust(this.accuracy, 10, Math.max(snapM, Math.min(this.accuracy || 0, 150)), snapM);
      if (snapM > 0 && (!this.snapAt || now - this.snapAt > (this.offlineReady ? 1000 : 200))) {
        this.snapAt = now;
        // Guided: the car is on its route as long as it is near enough (a GPS
        // off by a few tens of metres, a parallel street), never on another road.
        this.snapped = this.routeSnap(target, moving) || this.road(target, snapM, moving ? this.heading : null, now);
        if (this.snapped) this.lastRoad = this.snapped.point;
        this.$("snapEl").textContent = this.drPos ? "gps perdu · position estimée" : this.snapped ? "sur la route" : "";
        this.$("snapEl").classList.toggle("dr", !!this.drPos);
      }
      // Driving, the arrow never goes back along its road: a target behind
      // it (a late or noisy fix) holds it where it is.
      if (forward && gpsAhead(this.pos, target, this.heading) < -0.5) target = this.pos;
      var s = this.snapped;
      if (s && forward && gpsAhead(this.pos, s.point, this.heading) < -0.5) s = null;
      if (s && gpsDist(s.point, target) <= (s.lock || snapM) * 1.5) {
        target = s.point;
        // On a road and rolling (not manoeuvring): the arrow takes the road's direction.
        // On the route: always its way (the car is on its way, in its lane).
        // Elsewhere: the road's way nearest to where the car goes.
        if (speed > GPS_SLOW) { this.heading = gpsLerpAngle(this.heading, s.onRoute ? s.bearing : gpsAlong(s.bearing, this.goingTo()), ease(0.2)); if (this.hstate) this.hstate.heading = this.heading; }
      }
      // A leap (a late fix): the arrow drives there along the roads, not across.
      var before = this.pos;
      var jump = gpsDist(this.pos, target);
      // On the route, the arrow follows the route itself, never the streets beside it.
      if (s && s.onRoute) this.way = null;
      if (s && !s.onRoute && !this.way && jump > 25 && jump < 400) {
        var way = gpsRoadPath(this.roadLines(this.pos, target, 40), this.pos, target);
        // Not a way that starts by turning back (a car does not).
        var backwards = forward && way && way.length > 1 && gpsDist(way[0], way[1]) > 1 && gpsTurn(this.heading, gpsBearing(way[0], way[1])) > 110;
        if (way && way.length > 2 && !backwards) { this.way = way.slice(1); this.wayFrom = now; this.wayLen = jump; }
      }
      if (this.way && this.way.length) {
        // About a second for the whole way, at least the car's speed.
        var step = Math.max(this.wayLen * 0.06, speed * 0.016 * 1.2) * fr, left = step;
        while (left > 0 && this.way.length) {
          var nx = this.way[0], d = gpsDist(this.pos, nx);
          if (d <= left) { this.pos = nx; this.way.shift(); left -= d; }
          else { var f = left / d; this.pos = [this.pos[0] + (nx[0] - this.pos[0]) * f, this.pos[1] + (nx[1] - this.pos[1]) * f]; left = 0; }
        }
        if (!this.way.length || now - this.wayFrom > 2500) this.way = null;
      } else {
        var k = jump > 400 ? 1 : ease(0.15);
        this.pos = [this.pos[0] + (target[0] - this.pos[0]) * k, this.pos[1] + (target[1] - this.pos[1]) * k];
      }
      // Last guard: driving, not a step back (a big jump, a real relocation, still goes).
      if (forward && jump <= 400 && gpsAhead(before, this.pos, this.heading) < -0.2) this.pos = before;
      this.shown = gpsLerpAngle(this.shown, this.heading, ease(0.1));
      this.marker.setLngLat(this.pos);
      if (this.arrowEl) {
        var apt = Math.min(42, this.map.getPitch() || 0), arz = ((this.shown - (this.map.getBearing() || 0)) % 360 + 360) % 360, akey = Math.round(apt * 2) + "|" + Math.round(arz * 4);
        var dot = this.dotMode(speed);
        // At home (presence): no dot left at the GPS's last word; the house glows instead.
        if (!this.homeAt || now - this.homeAt > 5000) { this.homeAt = now; try { this.homeCheck(); } catch (e) { /* as it was */ } }
        if (this.meEl) { var vis0 = this.homeHere ? "hidden" : ""; if (this.meEl.style.visibility !== vis0) this.meEl.style.visibility = vis0; }
        if (dot !== this.dotOn && this.meEl) {
          this.dotOn = dot; this.meEl.classList.toggle("dot", dot); this.arrowKey = null;
          // Off the car: no speed nor speed limit (a walker has no use for them).
          var cd = this.$("card"); if (cd) { cd.classList.toggle("walk", dot); cd.classList.toggle("withspeed", !dot && this.config.show_speed !== false); }
        }
        if (akey !== this.arrowKey) {
          this.arrowKey = akey;
          if (dot) { var bm = this.meEl.querySelector(".beam"); if (bm) bm.style.transform = "rotate(" + arz.toFixed(1) + "deg)"; }
          else this.arrowEl.style.transform = "perspective(320px) rotateX(" + apt.toFixed(1) + "deg) rotateZ(" + arz.toFixed(2) + "deg)";
        }
        if (dot && this.meEl) this.meEl.classList.toggle("nobeam", this.sensCompass ? this.sensCompass() == null && speed < 1 : speed < 1);
      }
      try { this.liveCut(now); } catch (e) { /* the route as it was */ }
      if (!this.trailAt || now - this.trailAt > 1000) {
        this.trailAt = now;
        // On the road only once the arrow has reached it (not while gliding across).
        var on = s && gpsDist(this.pos, s.point) < 3 ? s : null;
        this.addTrail(on ? s.point : this.pos, on);
      }
      if (this.route && (!this.navAt || now - this.navAt > 1000)) { this.navAt = now; this.navTick(now, moving); }
      else if (!this.route && this.guideOn) this.publishGuide(null);
      if ((this.config.speed_limits !== false || this.config.street_names !== false) && (!this.limitAt || now - this.limitAt > (this.offlineReady ? 3000 : 800))) { this.limitAt = now; this.limitTick(now, moving); }
      if (!this.alertAt || now - this.alertAt > 500) { this.alertAt = now; this.alertTick(now, speed); }
      if (this.map) {
        var obr = Math.round(this.map.getBearing() || 0);
        if (obr !== this.orientBr) { this.orientBr = obr; var oi = this.$("orient").firstElementChild; if (oi) oi.style.transform = "rotate(" + (-obr) + "deg)"; }
      }
      if (!this.poiTickAt || now - this.poiTickAt > 1000) { this.poiTickAt = now; this.drivingSize(); this.poiTick(now, speed); this.camTick(now); this.fuelTick(now); this.trafficTick(now, moving); this.publishAhead(now); this.refreshFuelTags(this.lastShown); this.themeTick(); try { this.pauseTick(now, speed); } catch (e) { /* later */ } }
      // The stations' panel, left open, follows the car: gone far enough from
      // where it last asked (400 m, and never twice within ten seconds), it
      // asks again — the list is the stations around the car, not the ones
      // around where the car stood when the button was pressed.
      if (!this.fuelRefAt || now - this.fuelRefAt > 10000) {
        this.fuelRefAt = now;
        if (!this.$("fpanel").hidden && this.pos && this.fuelHere && gpsDist(this.fuelHere, this.pos) > 400) this.openFuel(true);
      }
      if (this.follow && !this.grabbed) {
        var h = this.$("map").clientHeight;
        // The recentered view is the navigator's own: the car back at its
        // place, the road ahead, and the tilt with it — a map the finger
        // laid flat stands up again the moment the card takes the wheel back.
        var LK = this.look || {}, pitch0 = LK.pi != null ? LK.pi : this.config.pitch, lift = { haut: 0.2, milieu: 0.35, bas: 0.5 }[LK.cy] || 0.35;
        var view = { center: this.homeHere && this.homeLL ? this.homeLL : this.pos, bearing: this.headingUp ? this.shown : 0, pitch: pitch0 != null && !isNaN(Number(pitch0)) ? Number(pitch0) : 45, padding: { top: this.headingUp ? h * lift : 0, bottom: 0, left: 0, right: 0 } };
        var pBase = view.pitch;
        // As a navigator: farther out the faster (more road ahead), closer
        // before a turn, back out after it; eased, never a jump.
        if (LK.az != null ? !!Number(LK.az) : this.config.auto_zoom !== false) {
          var base = Number(LK.zm != null ? LK.zm : this.config.zoom) || 16, kmh = speed * 3.6;
          // By stages, as a navigator: town, roads, fast roads, motorway
          // (4 km/h either side of each step, so it does not hesitate).
          var edges = [30, 55, 85, 115], zst = this.zStage || 0;
          while (zst < 4 && kmh > edges[zst] + 4) zst++;
          while (zst > 0 && kmh < edges[zst - 1] - 4) zst--;
          this.zStage = zst;
          var tz = base + [0.3, 0, -0.8, -1.6, -2.3][zst];
          // Closer before a turn: 20 seconds ahead (250 m to 1 km).
          var near = Math.max(250, Math.min(1000, speed * 20));
          if (this.route && this.nextDist != null && this.nextDist < near) tz = Math.max(tz, Math.min(base + 0.6, tz + 1.4));
          this.zoomNow = this.zoomNow == null ? tz : this.zoomNow + (tz - this.zoomNow) * ease(0.02);
          view.zoom = this.zoomNow;
        }
        view.pitch = this.pitchHold != null ? this.pitchHold : this.pitchLaw(view.zoom != null ? view.zoom : this.map.getZoom(), pBase);
        // Nothing moved (the car parked): nothing is drawn.
        var vkey = this.pos[0].toFixed(7) + "," + this.pos[1].toFixed(7) + "," + view.bearing.toFixed(1) + "," + (view.zoom == null ? "" : view.zoom.toFixed(3)) + "," + view.pitch.toFixed(1) + "," + h;
        if (vkey !== this.viewKey) { this.viewKey = vkey; this.map.jumpTo(view); }
      }
    }
  }

  Object.assign(IgorGpsCard.prototype, {
    // The car's own speed (speed_entity, the OBD) is there: m/s, else null.
    // A sensor that has not spoken for 45 s is not there: the last figure of
    // a dead link would carry the car far past the truth.
    obdSpeed() {
      if (!this.byCar()) return null;
      var e = this.config.speed_entity && this._hass && this._hass.states[this.config.speed_entity];
      if (e && Date.now() - (Date.parse(e.last_updated) || 0) > 45000) return null;
      var v = e ? parseFloat(e.state) : NaN;
      return isNaN(v) ? null : v / 3.6;
    },
    // One step of the estimate: on along the route (its shape, its bends)
    // when the car is on it, else straight on along the heading, which the
    // road snapping then bends along the road.
    deadReckon(now, speed) {
      var dt = this.drAt ? Math.min(0.5, (now - this.drAt) / 1000) : 0;
      this.drAt = now;
      var from = this.drPos || this.pos, step = speed * dt, R = this.route;
      if (R && this.seg) {
        var best = null, a = Math.max(1, this.seg - 3), b = Math.min(R.coords.length, this.seg + 60);
        for (var i = a; i < b; i++) {
          var o = gpsOnLine(from, [R.coords[i - 1], R.coords[i]]);
          if (o && (!best || o.dist < best.dist)) { best = o; best.i = i; }
        }
        if (best && best.dist < 60) {
          var along = R.cum[best.i - 1] + gpsDist(R.coords[best.i - 1], best.point) + step, k = best.i;
          while (k < R.coords.length - 1 && R.cum[k] < along) k++;
          var seg0 = R.coords[k - 1], seg1 = R.coords[k], len = R.cum[k] - R.cum[k - 1] || 1, f = Math.max(0, Math.min(1, (along - R.cum[k - 1]) / len));
          this.drPos = [seg0[0] + (seg1[0] - seg0[0]) * f, seg0[1] + (seg1[1] - seg0[1]) * f];
          this.heading = gpsLerpAngle(this.heading, gpsBearing(seg0, seg1), 0.3);
          if (this.hstate) this.hstate.heading = this.heading;
          return this.drPos;
        }
      }
      this.drPos = gpsProject(from, this.heading, step);
      // Kept on the road, a few times a second: it bends with it.
      if (!this.drSnapAt || now - this.drSnapAt > 200) {
        this.drSnapAt = now;
        var r = this.road(this.drPos, 40, this.heading, now);
        if (r) {
          this.drPos = r.point;
          this.heading = gpsLerpAngle(this.heading, gpsAlong(r.bearing, this.goingTo()), 0.3);
          if (this.hstate) this.hstate.heading = this.heading;
        }
      }
      return this.drPos;
    },
    // On the route: its nearest point around where the car was last on it,
    // within what the GPS may be off (45 to 120 m), going the route's way.
    routeSnap(p, moving) {
      var R = this.route;
      if (!R || !p) return null;
      var lock = gpsTrust(this.accuracy, 12, 120, 45);
      var best = null, from = Math.max(1, (this.seg || 1) - 20), to = Math.min(R.coords.length, (this.seg || 1) + 300);
      for (var i = from; i < to; i++) {
        var o = gpsOnLine(p, [R.coords[i - 1], R.coords[i]]);
        if (o && (!best || o.dist < best.dist)) { best = o; best.i = i; }
      }
      if (!best || best.dist > lock) return null;
      // Driving against the route's way (a U-turn made): not on it any more.
      // Above a walking pace a car does not turn round: the route read
      // backwards is refused until the car really does (under 10 km/h it may
      // be manoeuvring, in a car park, at the pump).
      // Judged by where the car goes (its fixes), not by the arrow: in a sharp
      // turn the arrow still points the old way, and the route was refused —
      // the arrow then took the road the wrong way round. A real U-turn is the
      // car going back along the route for a while (6 s), not one fix.
      var back = Math.abs(((best.bearing - this.goingTo() + 540) % 360) - 180) > 150;
      this.backSince = back ? this.backSince || Date.now() : 0;
      if (this.speedMps() > GPS_UTURN && back && Date.now() - this.backSince > 6000) return null;
      best.lock = lock;
      best.onRoute = true;
      return best;
    },
    // The limit of the road the car is on, from OpenStreetMap's ways read by
    // squares (see gpsWays): the squares around the car and ahead of it, so
    // the road is known before the car is on it; TomTom's limit where the
    // map has none (a key in Igor's options).
    limitTick(now, moving) {
      var p = this.pos;
      if (!p || !this.byCar()) return;
      var speed = this.speedMps(), W = this.wayTiles || (this.wayTiles = {});
      // On a motorway at speed, the big roads are enough.
      var fast = (this.wayCls === "motorway" || this.wayCls === "trunk") && speed > 20;
      var want = [], add = (kind, q) => {
        var z = GPS_WAY_Z[kind], t = gpsTileOf(q, z), k = kind + "/" + t[0] + "/" + t[1];
        if (!want.some((w) => w.k === k)) want.push({ k: k, kind: kind, z: z, x: t[0], y: t[1] });
      };
      if (!fast) add("minor", p);
      add("major", p);
      if (moving) {
        if (!fast) add("minor", gpsProject(p, this.heading, Math.max(200, Math.min(900, speed * 20))));
        add("major", gpsProject(p, this.heading, Math.max(1500, speed * 90)));
      }
      // The ways to look at: those of the squares wanted and of the squares
      // next to the car's (the one it just left), once read.
      var me = gpsTileOf(p, GPS_WAY_Z.minor), loaded = Object.keys(W).filter((k) => W[k].ways).sort().join(",");
      var key = me[0] + "/" + me[1] + "|" + want.map((w) => w.k).join(",") + "|" + loaded;
      if (key !== this.wayKey) {
        this.wayKey = key;
        var list = [];
        Object.keys(W).forEach((k) => {
          var T = W[k];
          if (!T.ways) return;
          var near = T.kind === "major" || (Math.abs(T.x - me[0]) <= 1 && Math.abs(T.y - me[1]) <= 1) || want.some((w) => w.k === k);
          if (near) list = list.concat(T.ways);
        });
        this.limitWays = list;
      }
      var ways = this.limitWays || [], best = null;
      for (var i = 0; i < ways.length; i++) {
        var w = ways[i], b = w.box;
        if (b && (p[0] < b[0] || p[0] > b[2] || p[1] < b[1] || p[1] > b[3])) continue;
        var o = gpsOnLine(p, w.geom);
        if (!o) continue;
        var along = gpsAlong(o.bearing, this.heading), off = Math.abs(((along - this.heading + 540) % 360) - 180);
        o.score = o.dist + (moving && off > 50 ? 40 : 0);
        o.w = w;
        if (!best || o.score < best.score) best = o;
      }
      var onWay = best && best.dist < 25;
      if (onWay) {
        // The road under the car: the line the warnings fall back to when no
        // route is driven.
        this.roadLine = best.w.geom;
        // Forward when the car goes the way the way is drawn.
        var fwd = Math.abs(((best.bearing - this.heading + 540) % 360) - 180) < 90;
        var v = gpsWayLimit(best.w.tags, fwd), cls = String(best.w.tags.highway || "").replace(/_link$/, "");
        // No limit in the map: TomTom's for this road (asked once per road).
        if (!v) v = this.tomtomLimit(best.w, now, p);
        // A street with no sign in the map: what such a street is in France
        // (a living street 20, a residential street 50), shown as probable.
        var guess = v ? null : cls === "living_street" ? 20 : cls === "residential" ? 50 : null;
        this.limitKnown = true;
        this.wayCls = cls;
        this.osmAt = p.slice();
        if (v !== this.osmLimit || guess !== this.osmGuess) { this.osmLimit = v; this.osmGuess = guess; this.overlays(); }
        this.setRoadName(best.w.tags);
      } else if ((this.osmLimit || this.osmGuess || this.wayCls) && (!this.osmAt || gpsDist(p, this.osmAt) > 40)) {
        // Off the roads read (a car park, a square not read yet): the last
        // road's limit is not this place's.
        this.osmLimit = null; this.osmGuess = null; this.wayCls = null; this.roadLine = null;
        this.setRoadName(null);
        this.overlays();
      }
      // The next square to read: the screen's store first, else OpenStreetMap
      // (one at a time; a square that failed is asked again 4 s later, from a mirror).
      if (this.limitBusy) return;
      var next = want.find((t) => !W[t.k] || (W[t.k].failed && now - W[t.k].at > 4000));
      if (!next) return;
      this.limitBusy = true;
      W[next.k] = { loading: true, at: now, kind: next.kind, x: next.x, y: next.y };
      var done = (found, fresh) => {
        W[next.k] = { ways: found, at: now, kind: next.kind, x: next.x, y: next.y };
        if (fresh) gpsStorePut(next.k, { at: Date.now(), ways: found });
        // Squares far behind are let go (5 km for the streets, 40 km for the big roads).
        Object.keys(W).forEach((k) => {
          var T = W[k], bx = gpsTileBox(T.x, T.y, GPS_WAY_Z[T.kind]);
          if (gpsDist(p, [(bx.w + bx.e) / 2, (bx.n + bx.s) / 2]) > (T.kind === "major" ? 40000 : 5000)) delete W[k];
        });
      };
      gpsStoreGet(next.k)
        .then((saved) => {
          if (saved && Array.isArray(saved.ways) && Date.now() - saved.at < GPS_KEEP_MS) { done(saved.ways, false); return null; }
          return gpsOverpass(this.config, gpsWayQuery(gpsTileBox(next.x, next.y, next.z), next.kind === "major")).then((j) => done(gpsWays(j.elements), true));
        })
        .catch(() => { W[next.k] = { failed: true, at: performance.now(), kind: next.kind, x: next.x, y: next.y }; })
        .then(() => { this.limitBusy = false; });
    },
    // TomTom's limit for a road the map has none for (nives.car_limit): asked
    // once per road (its name, number and kind, within 1.5 km), at most every
    // 10 s and 300 times a drive; kept on the way once known.
    tomtomLimit(w, now, p) {
      if (w.tt !== undefined) return w.tt || null;
      if (!this.trafficOn() || this.config.speed_limits === false) return null;
      var key = [w.tags.highway, w.tags.ref || "", w.tags.name || ""].join("|"), memo = this.ttRoads || (this.ttRoads = {});
      var m = memo[key];
      if (m && gpsDist(m.at, p) < 1500) { w.tt = m.v; return m.v || null; }
      if (this.ttBusy || (this.ttAt && now - this.ttAt < 10000) || (this.ttCount || 0) >= 300) return null;
      this.ttAt = now;
      this.ttBusy = true;
      this.ttCount = (this.ttCount || 0) + 1;
      var at = p.slice();
      this._hass.callWS({ type: "call_service", domain: "nives", service: "car_limit", return_response: true,
        service_data: { latitude: at[1], longitude: at[0], heading: Math.round(this.heading) % 360 } })
        .then((res) => { var r = (res && res.response) || {}; var v = Number(r.limit) || 0; w.tt = v; memo[key] = { v: v, at: at }; })
        .catch(() => { /* asked again on another road */ })
        .then(() => { this.ttBusy = false; });
      return null;
    },
    routeJamData() {
      var R = this.route, feats = [];
      (R && R.jams || []).forEach((j) => {
        var pts = gpsSmoothed(R.coords.slice(Math.max(0, j.start), Math.min(R.coords.length, j.end + 1)));
        if (pts.length > 1) feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: pts }, properties: { level: j.level } });
      });
      return { type: "FeatureCollection", features: feats };
    },
    // The slow stretches painted into the route itself: the blue turns to
    // orange (slow) or red (jammed) over ~200 m and back, the halo, the edge
    // and the bright core with it — no hard joint. Should the engine refuse
    // it, the separate jam layer stays as before.
    jamGradient() {
      var map = this.map;
      if (!map || !map.getLayer || !map.getLayer("route")) return;
      var base = this.routePal(), R = this.route, PAL = {
        "route": [base.route, "#f08c1a", "#e5323b"], "route-glow": [base["route-glow"], "#ff9a2e", "#ff3b3b"],
        "route-case": [base["route-case"], "#6b3a08", "#6e1016"], "route-core": [base["route-core"], "#ffe3c2", "#ffd0d0"] };
      var mode = this.look && this.look.jm ? this.look.jm : this.config.jam_gradient === false ? "traits" : "degrade";
      // After the first stop, the way goes on in another colour (as Waze: blue to the stop, cyan after).
      var after = this.routePal("after"), viaP = this.viaProgress();
      var AFT = { "route": after.route, "route-glow": after["route-glow"], "route-case": after["route-case"], "route-core": after["route-core"] };
      var stops = null;
      if (R && R.jams && R.jams.length && R.total > 0 && R.cum && mode === "degrade") {
        var n = R.cum.length - 1, T = R.total;
        var js = R.jams.map((j) => ({ a: R.cum[Math.max(0, Math.min(j.start, n))] / T, b: R.cum[Math.max(0, Math.min(j.end, n))] / T, l: j.level === 2 ? 2 : 1 }))
          .filter((j) => j.b > j.a).sort((x, y) => x.a - y.a);
        // One colour per point along the way: 0 the route's own, 1 slow, 2 jammed.
        var pts = [], fade = Math.min(0.05, 200 / T);
        js.forEach((j, i) => {
          var f = Math.min(fade, (j.b - j.a) / 3), prev = pts.length ? pts[pts.length - 1] : null, next = js[i + 1];
          // Two stretches close together: their colours meet without going back to blue.
          if (!prev || prev[0] < j.a - f) { if (j.a - f > 0) pts.push([j.a - f, 0]); } else if (prev[1] === 0) pts.pop();
          pts.push([j.a, j.l], [j.b, j.l]);
          if ((!next || next.a - Math.min(fade, (next.b - next.a) / 3) > j.b + f) && j.b + f < 1) pts.push([j.b + f, 0]);
        });
        var clean = [], last = -1;
        pts.forEach((p) => { if (p[0] > last && p[0] <= 1) { clean.push(p); last = p[0]; } });
        if (clean.length >= 2) stops = clean;
      }
      // The stop's break: the route's own colour (level 0) turns to the « after » colour there.
      if (viaP != null && viaP > 0.002 && viaP < 0.998) {
        var withVia = (stops || [[0, 0], [1, 0]]).slice();
        var lvlAt = (p) => { var a = null, b = null; withVia.forEach((q) => { if (q[0] <= p) a = q; if (q[0] >= p && !b) b = q; }); return a && a[1] && b && b[1] ? Math.max(a[1], b[1]) : 0; };
        if (!lvlAt(viaP)) withVia.push([viaP - 0.0015, 0], [viaP, 0]);
        withVia.sort((x, y) => x[0] - y[0]);
        var cl2 = [], l2 = -1; withVia.forEach((q) => { if (q[0] > l2 && q[0] >= 0 && q[0] <= 1) { cl2.push(q); l2 = q[0]; } });
        stops = cl2; stops.viaP = viaP;
      }
      // The route cut at the car (liveCut): the progress of the line drawn
      // starts at the car — every colour stop moved onto it.
      var off = this.cutLine && this.cutFor === R ? this.cutFrac || 0 : 0;
      if (stops && off > 0 && off < 1) {
        var lvl0 = 0; stops.forEach((q) => { if (q[0] <= off) lvl0 = q[1]; });
        var via2 = stops.viaP != null ? (stops.viaP - off) / (1 - off) : null;
        var moved = [[0, lvl0]].concat(stops.filter((q) => q[0] > off).map((q) => [(q[0] - off) / (1 - off), q[1]]));
        moved.viaP = via2 != null && via2 > 0 ? via2 : null;
        if (via2 != null && via2 <= 0) moved.afterAll = true;
        stops = moved;
      }
      try {
        Object.keys(PAL).forEach((id) => {
          if (!map.getLayer(id)) return;
          var expr = null;
          if (stops) {
            expr = ["interpolate-lab", ["linear"], ["line-progress"]];
            var vp = stops.viaP, col0 = (p) => stops.afterAll || (vp != null && p >= vp) ? AFT[id] : PAL[id][0];
            if (stops[0][0] > 0) expr.push(0, col0(0));
            stops.forEach((p) => expr.push(p[0], p[1] ? PAL[id][p[1]] : col0(p[0])));
            if (stops[stops.length - 1][0] < 1) expr.push(1, col0(1));
          }
          map.setPaintProperty(id, "line-gradient", expr);
        });
        if (map.getLayer("routejam")) map.setLayoutProperty("routejam", "visibility", stops || mode === "aucun" ? "none" : "visible");
        this.jamGrad = !!stops;
      } catch (e) {
        // Refused (an older engine): the jams as before, drawn over the route.
        this.jamGrad = false;
        Object.keys(PAL).forEach((id) => { try { if (map.getLayer(id)) map.setPaintProperty(id, "line-gradient", null); } catch (e2) { /* as it was */ } });
        try { if (map.getLayer("routejam")) map.setLayoutProperty("routejam", "visibility", "visible"); } catch (e3) { /* as it was */ }
      }
    },
    // Where the first stop lies along the route (0 … 1), or null.
    viaProgress() {
      var R = this.route, d = this.dest, v = d && d.via && d.via[0];
      if (!R || !R.coords || !R.cum || !R.total || !v) return null;
      var o = gpsOnLine([v.lon, v.lat], R.coords);
      return o ? (R.cum[o.seg - 1] + gpsDist(R.coords[o.seg - 1], o.point)) / R.total : null;
    },
    routeData() {
      var R = this.route;
      if (R && this.cutLine && this.cutFor === R) return { type: "Feature", geometry: { type: "LineString", coordinates: this.cutLine } };
      return { type: "Feature", geometry: { type: "LineString", coordinates: R ? (R.smooth || (R.smooth = gpsSmoothed(R.coords))) : [] } };
    },
    // The way driven, under the arrow, as it goes (« effacé » and « pâle »):
    // the route drawn from the car on (cut at the arrow, several times a
    // second, so it shrinks with the car, not by blocks), and in « pâle » the
    // way behind in a faded version of its own colour, its halo too.
    // « laissé » keeps the whole route as it was.
    liveCut(now) {
      var R = this.route, map = this.map, L = this.look || {}, mode = L.tr || "pale";
      if (!R || !map || !this.pos || mode === "visible") {
        if (this.cutLine) { this.cutLine = null; this.cutFrac = 0; var s0 = map && map.getSource && map.getSource("route"); if (s0) s0.setData(this.routeData()); this.jamGradient(); }
        return;
      }
      if (this.cutAt && now - this.cutAt < 110) return;
      var sm = R.smooth || (R.smooth = gpsSmoothed(R.coords));
      if (!R.smCum || R.smCum.length !== sm.length) { R.smCum = [0]; for (var i = 1; i < sm.length; i++) R.smCum.push(R.smCum[i - 1] + gpsDist(sm[i - 1], sm[i])); }
      var cum = R.smCum, total = cum[cum.length - 1];
      // The arrow's place on the line drawn, searched near the last one.
      var best = null, h = this.cutFor === R ? this.cutHint || 1 : 1;
      var scan = (a, b) => { for (var k = Math.max(1, a); k < Math.min(sm.length, b); k++) { var o = gpsOnLine(this.pos, [sm[k - 1], sm[k]]); if (o && (!best || o.dist < best.dist)) { best = o; best.k = k; } } };
      scan(h - 5, h + 80);
      if (!best || best.dist > 40) scan(1, sm.length);
      if (!best || best.dist > 60) return;
      var d = cum[best.k - 1] + gpsDist(sm[best.k - 1], best.point);
      if (this.cutFor === R && this.cutD != null && d < this.cutD) return;  // never grows back behind the car
      if (this.cutFor === R && this.cutD != null && d - this.cutD < 1) return;
      this.cutAt = now; this.cutHint = best.k; this.cutFor = R; this.cutD = d;
      this.cutLine = [best.point].concat(sm.slice(best.k));
      var src = map.getSource("route");
      if (src) src.setData(this.routeData());
      // The colours (slow stretches, after the stop) follow the cut line.
      var frac = total ? d / total : 0;
      if (Math.abs(frac - (this.cutFrac || 0)) * total > 20 || !this.gradAt || now - this.gradAt > 2000) { this.cutFrac = frac; this.gradAt = now; this.jamGradient(); }
      // « pâle »: the way behind, joined to the arrow.
      var ts = map.getSource("trail");
      if (ts && mode === "pale") {
        var behind = gpsSlice(sm, cum, Math.max(0, d - 4000), d);
        var pieces = (this.driven || []).filter((x) => x.length > 1).slice(0, -1).concat(behind.length > 1 ? [behind] : []);
        ts.setData({ type: "Feature", geometry: { type: "MultiLineString", coordinates: pieces.concat(this.trail.filter((x) => x.length > 1)) } });
        this.trailLive = true;
      }
    },
    // The hours of the trip: a stop sits on the route (it was placed there),
    // so its place along the line gives its share of the way, and the way's
    // share of the time — the same share the arrival bar already uses. The
    // stops' places are kept on the route (they do not move; only the car
    // does, and the hours follow it).
    viaTimes() {
      var R = this.route, d = this.dest;
      if (!R || !R.coords || !R.total || !R.duration || !d || !d.via || !d.via.length) return null;
      var alongs = R.viaAlong;
      if (!alongs || alongs.length !== d.via.length) {
        alongs = R.viaAlong = d.via.map((v) => {
          var o = gpsOnLine([v.lon, v.lat], R.coords);
          return o ? R.cum[o.seg - 1] + gpsDist(R.coords[o.seg - 1], o.point) : null;
        });
      }
      var car = R.cum[Math.max(0, Math.min((this.seg || 1) - 1, R.cum.length - 1))] || 0;
      return { stops: d.via.map((v, i) => alongs[i] == null ? null : hhmm(new Date(Date.now() + R.duration * Math.max(0, alongs[i] - car) / R.total * 1000))),
        fin: hhmm(new Date(Date.now() + R.duration * Math.max(0, R.total - car) / R.total * 1000)) };
    },
    openPanel() {
      var $ = this.$;
      $("fpanel").hidden = true;
      $("panel").hidden = false;
      $("pstop").hidden = !this.dest;
      $("plist").innerHTML = "";
      // The trip under way: the destination, then the stops, each removable.
      var trip = $("ptrip");
      trip.innerHTML = "";
      trip.hidden = !this.dest;
      if (this.dest) {
        var d = this.dest;
        var vt = this.viaTimes();
        trip.appendChild(this.tripRow("mdi:flag-checkered", d.name || "destination", "destination", null, vt && vt.fin, true));
        (d.via || []).forEach((v, i) => trip.appendChild(this.tripRow("mdi:flag-variant", v.name || "étape", "étape", () => this.removeVia(i), vt && vt.stops[i])));
      }
      var fav = $("pfav");
      fav.innerHTML = "";
      var favs = this.config.favorites || [{ name: "Maison", zone: "zone.home" }];
      favs.forEach((f) => {
        var at = null;
        var ent = f.zone || f.entity;
        var st = ent && this._hass.states[ent];
        if (st && st.attributes.latitude != null) at = { lat: Number(st.attributes.latitude), lon: Number(st.attributes.longitude) };
        else if (Array.isArray(f.location)) at = { lat: Number(f.location[0]), lon: Number(f.location[1]) };
        if (!at) return;
        var b = document.createElement("button");
        b.type = "button";
        var fi = document.createElement("ha-icon"); fi.setAttribute("icon", f.icon || (ent === "zone.home" ? "mdi:home" : "mdi:star-outline")); b.appendChild(fi);
        var fl = document.createElement("span"); fl.textContent = f.name || ent; b.appendChild(fl);
        b.addEventListener("click", () => { this.chooseNext = true; this.setDestination({ lat: at.lat, lon: at.lon, name: f.name || ent }, true); $("panel").hidden = true; });
        var row = document.createElement("div"); row.className = "row2";
        row.appendChild(b);
        if (this.dest) row.appendChild(this.viaBtn(at));
        fav.appendChild(row);
      });
      // The searches the driver chose before (kept by this screen).
      var hist = $("phist"), rec = this.recentList();
      hist.innerHTML = "";
      hist.hidden = !rec.length;
      rec.forEach((r) => {
        var b = document.createElement("button");
        b.type = "button";
        var ri = document.createElement("ha-icon"); ri.setAttribute("icon", "mdi:history"); b.appendChild(ri);
        var rt = document.createElement("div"); rt.textContent = r.name; b.appendChild(rt);
        b.addEventListener("click", () => { this.chooseNext = true; this.setDestination({ lat: r.lat, lon: r.lon, name: r.name }, true); $("panel").hidden = true; });
        var row = document.createElement("div"); row.className = "row2";
        row.appendChild(b);
        if (this.dest) row.appendChild(this.viaBtn(r));
        hist.appendChild(row);
      });
      setTimeout(() => $("pq").focus(), 50);
    },
    // The small flag that puts a place on the way, beside a row of the
    // panel: only when a trip is under way — an étape needs a trip.
    viaBtn(p) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "via";
      b.title = "Ajouter une étape";
      b.innerHTML = '<ha-icon icon="mdi:flag-variant"></ha-icon>';
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        var d = this.dest;
        this.setDestination(Object.assign({}, d, { via: (d.via || []).concat([{ lat: p.lat, lon: p.lon, name: p.name || "étape" }]) }), true);
        this.$("panel").hidden = true;
      });
      return b;
    },
    tripRow(icon, name, kind, remove, time, fin) {
      var row = document.createElement("div");
      row.className = "trow" + (kind === "étape" ? " via" : "");
      var i = document.createElement("ha-icon"); i.setAttribute("icon", icon); row.appendChild(i);
      var t = document.createElement("div"); t.className = "tt"; t.textContent = name;
      var s = document.createElement("small"); s.textContent = kind; t.appendChild(s);
      row.appendChild(t);
      // The hour on the right: the stops' in the big figures' hand, the end's
      // in the small muted one — the eye scans the stops, the end whispers.
      if (time) {
        var tat = document.createElement(fin ? "small" : "b");
        tat.className = "tat" + (fin ? " fin" : "");
        tat.textContent = fin ? "arrivée " + time : time;
        row.appendChild(tat);
      }
      if (remove) {
        var x = document.createElement("button"); x.type = "button"; x.className = "del"; x.title = "Retirer l'étape";
        var xi = document.createElement("ha-icon"); xi.setAttribute("icon", "mdi:close"); x.appendChild(xi);
        x.addEventListener("click", remove);
        row.appendChild(x);
      }
      return row;
    },
    removeVia(i) {
      var d = this.dest;
      if (!d) return;
      this.setDestination(Object.assign({}, d, { via: (d.via || []).filter((_, j) => j !== i) }), true);
      this.openPanel();
    },
    // The places the driver went to (this screen keeps six).
    remember(p) {
      if (!p || !isFinite(p.lat) || !isFinite(p.lon)) return;
      var rec = this.recentList().filter((r) => r.name !== p.name && gpsDist([r.lon, r.lat], [p.lon, p.lat]) > 200);
      rec.unshift({ name: String(p.name || "destination").slice(0, 40), lat: p.lat, lon: p.lon });
      try { window.localStorage.setItem("igor-gps-recent", JSON.stringify(rec.slice(0, 6))); } catch (e) { /* no storage */ }
    },
    recentList() {
      try { var v = JSON.parse(window.localStorage.getItem("igor-gps-recent") || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; }
    },
    // OpenStreetMap's search (Nominatim): on « Chercher » only, never as one types.
    // The search goes through Igor (nives.car_search): TomTom's when a key is
    // set (addresses with their numbers, shops), else OpenStreetMap's, near
    // the car first either way. An older integration: OpenStreetMap from here.
    async search(q, live) {
      var list = this.$("plist");
      q = String(q || "").trim();
      var seq = this.searchSeq = (this.searchSeq || 0) + 1;
      if (!q) { list.innerHTML = ""; return; }
      var note = document.createElement("div"); note.className = "note"; note.textContent = "Recherche…";
      if (!live) { list.innerHTML = ""; list.appendChild(note); }
      var here = this.pos || (this.fix && this.fix.point), rows = null;
      try {
        var res = await this._hass.callWS({ type: "call_service", domain: "nives", service: "car_search", return_response: true,
          service_data: Object.assign({ query: q, limit: 6 }, here ? { latitude: here[1], longitude: here[0] } : {}) });
        var r = res && res.response;
        if (r && r.ok) { rows = r.results || []; this.searchLive = r.source === "tomtom"; }
      } catch (e) { rows = null; }
      // The offline base also answers by name (FTS5, « gare de lyon » finds it
      // even misspelled) — asked with car_search, before Nominatim.
      if (rows == null && this._hass && this.offlineReady) {
        try {
          var ro = await this._hass.callWS({ type: "call_service", domain: "nives", service: "car_map_search", return_response: true,
            service_data: Object.assign({ query: q }, here ? { latitude: here[1], longitude: here[0] } : {}) });
          var rr = ro && ro.response;
          if (rr && rr.ok && Array.isArray(rr.results) && rr.results.length) {
            rows = rr.results.map((r) => ({ lat: r.lat, lon: r.lon, name: r.name || r.brand || "lieu",
              address: [r.housenumber, r.street, r.city].filter(Boolean).join(" "), offId: r.id, kind: r.kind }));
          }
        } catch (e) { /* offline absent: Nominatim below */ }
      }
      if (rows == null) rows = await this.searchOsm(q, here);
      if (seq !== this.searchSeq) return;
      list.innerHTML = "";
      if (rows == null) { note.textContent = "Recherche impossible (pas d'internet ?) · carte v" + GPS_CARD_VERSION; list.appendChild(note); return; }
      if (!rows.length) { note.textContent = "Rien trouvé."; list.appendChild(note); return; }
      rows.forEach((r) => {
        var lat = Number(r.lat), lon = Number(r.lon);
        if (isNaN(lat) || isNaN(lon)) return;
        var b = document.createElement("button");
        b.type = "button";
        var ri = document.createElement("ha-icon"); ri.setAttribute("icon", "mdi:map-marker-outline"); b.appendChild(ri);
        var rt = document.createElement("div"); rt.textContent = r.name || "lieu"; b.appendChild(rt);
        var sm = document.createElement("small");
        sm.textContent = [r.address && r.address !== r.name ? r.address : "", here ? gpsMetres(gpsDist(here, [lon, lat])) : ""].filter(Boolean).join(" · ");
        rt.appendChild(sm);
        b.addEventListener("click", () => { this.chooseNext = true; this.setDestination({ lat: lat, lon: lon, name: r.name || "destination" }, true); this.$("panel").hidden = true; });
        var row = document.createElement("div"); row.className = "row2";
        row.appendChild(b);
        if (this.dest) row.appendChild(this.viaBtn({ lat: lat, lon: lon, name: r.name }));
        list.appendChild(row);
      });
    },
    // OpenStreetMap's search (Nominatim) from this screen: within about 60 km
    // of the car first, then anywhere. On « Chercher » only, never as one types.
    async searchOsm(q, here) {
      var base = String(this.config.geocoder || "https://nominatim.openstreetmap.org").replace(/\/$/, "") + "/search?format=jsonv2&limit=6&accept-language=fr&q=" + encodeURIComponent(q);
      var ask = async (extra) => {
        var rows = await (await fetch(base + extra, { headers: { Accept: "application/json" } })).json();
        return (Array.isArray(rows) ? rows : []).map((r) => { var parts = String(r.display_name || "").split(", "); return { lat: Number(r.lat), lon: Number(r.lon), name: r.name || parts[0], address: parts.slice(0, 4).join(", ") }; });
      };
      var local = [], world = [];
      try {
        if (here) local = await ask("&bounded=1&viewbox=" + [here[0] - 0.8, here[1] + 0.55, here[0] + 0.8, here[1] - 0.55].map((x) => x.toFixed(4)).join(","));
        world = await ask("");
      } catch (e) { if (!local.length) return null; }
      if (here) local.sort((a, b) => gpsDist(here, [a.lon, a.lat]) - gpsDist(here, [b.lon, b.lat]));
      var out = [];
      local.concat(world).forEach((p) => { if (!out.some((o) => gpsDist([o.lon, o.lat], [p.lon, p.lat]) < 30)) out.push(p); });
      return out.slice(0, 6);
    },
    setDestination(d, write) {
      if (this.choice && (!d || d !== this.dest)) this.choiceClear(!!d);
      this.closePick();
      this.dest = d;
      this.route = null;
      this.drawManeuvers(null, 0);
      try { this.terrainLook(); } catch (e) { /* as it was */ }
      this.alts = [];
      this.altCycle = 0;
      if (d) this.remember(d);
      this.spoken = {};
      this.arrived = false;
      this.offCount = 0;
      this.tripAvoid = d && d.avoid && d.avoid.length ? d.avoid : null;
      this.routeLimit = null;
      clearTimeout(this.pickTimer);
      if (this.$) { this.$("rpanel").hidden = true; this.$("overview").hidden = true; this.$("tbar").hidden = true; this.$("navL").hidden = true; } this.laneNow = null; this.laneKey = null;
      this.avoid = [];
      this.closureSeen = {};
      if (this.$ && this.$("ask")) this.$("ask").hidden = true;
      if (write && this.config.destination && this._hass) {
        var v = d ? gpsFormatDest(d) : "";
        this.destState = v;
        this._hass.callService("input_text", "set_value", { entity_id: this.config.destination, value: v }).catch(() => {});
      }
      var jclr = this.map && this.map.getSource("routejam");
      if (jclr) jclr.setData(this.routeJamData());
      this.jamGradient();
      if (this.destMarker) { this.destMarker.remove(); this.destMarker = null; }
      (this.viaMarkers || []).forEach((m) => m.remove());
      this.viaMarkers = [];
      var src = this.map && this.map.getSource("route");
      if (src) src.setData(this.routeData());
      this.drawAlts();
      this.$("nav").hidden = !d;
      this.$("eta").hidden = true;
      this.$("card").classList.toggle("guiding", false);
      this.$("card").classList.toggle("withnav", !!d);
      this.showStreet();
      if (!d) return;
      this.banner("mdi:map-search", "", "Calcul de l'itinéraire vers " + d.name + "…", "wait");
      this.drawPlaceMarkers();
      this.routeTo();
    },
    // The arrival and the stops, in the style chosen (Réglages → Carte 3D, or
    // `marker_dest` / `marker_stop`): épingle, balise, anneau (on the ground),
    // damier, drapeau. The arrival carries its name and hour; the stops their
    // number, in the colour of the way after them.
    drawPlaceMarkers() {
      var d = this.dest;
      if (this.destMarker) { this.destMarker.remove(); this.destMarker = null; }
      (this.viaMarkers || []).forEach((m) => m.remove()); this.viaMarkers = [];
      if (!d || !this.map || !this.gl()) return;
      var L = this.look || {}, md = L.md || this.config.marker_dest || "epingle", ms = L.ms || this.config.marker_stop || "epingle";
      var after = this.routePal("after").route;
      var dm = this.placeMarker(md, "dest", null, "#f2f4f7");
      this.destLabel = dm.label; this.destName = d.name || "arrivée";
      this.destMarker = new (this.gl().Marker)(dm.opts).setLngLat([d.lon, d.lat]).addTo(this.map);
      if (dm.labelHolder) this.viaMarkers.push(new (this.gl().Marker)({ element: dm.labelHolder, anchor: "bottom", offset: [0, -24] }).setLngLat([d.lon, d.lat]).addTo(this.map));
      (d.via || []).forEach((v, i) => {
        var vm = this.placeMarker(ms, "stop", i + 1, after);
        this.viaMarkers.push(new (this.gl().Marker)(vm.opts).setLngLat([v.lon, v.lat]).addTo(this.map));
      });
      this.markerLabels(true);
    },
    placeMarker(kind, role, n, color) {
      var big = role === "dest", el = document.createElement("div"), sz = big ? 1 : 0.78, opts = { element: el, anchor: "bottom" };
      // No `position` here: MapLibre places the marker absolutely (it also holds the label).
      el.style.pointerEvents = "none"; el.style.filter = "drop-shadow(0 4px 8px rgba(0,0,0,.55))"; el.style.lineHeight = "0";
      var num = n != null ? '<text x="0" y="5" text-anchor="middle" font-size="13" font-weight="700" fill="#0d1014" font-family="sans-serif">' + n + "</text>" : "";
      var chk = (c, x, y, k) => '<g transform="translate(' + x + "," + y + ") scale(" + k + ')" fill="' + c + '"><rect width="4" height="4"/><rect x="8" width="4" height="4"/><rect x="4" y="4" width="4" height="4"/><rect y="8" width="4" height="4"/><rect x="8" y="8" width="4" height="4"/></g>';
      var svg = "";
      if (kind === "balise") {
        var h = big ? 90 : 50;
        svg = '<svg width="60" height="' + (h + 24) + '" viewBox="-30 ' + (-h - 12) + " 60 " + (h + 24) + '"><defs><linearGradient id="bm' + role + '" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="' + color + '" stop-opacity=".9"/><stop offset="1" stop-color="' + color + '" stop-opacity="0"/></linearGradient></defs>' +
          '<ellipse rx="' + 14 * sz + '" ry="' + 5 * sz + '" fill="none" stroke="' + color + '" stroke-width="2"/><rect x="-1.5" y="' + (-h + 10) + '" width="3" height="' + (h - 10) + '" fill="url(#bm' + role + ')"/>' +
          '<circle cy="' + (-h) + '" r="10" fill="#0d1014" stroke="' + color + '" stroke-width="2"/>' + (n != null ? '<text y="' + (-h + 4) + '" text-anchor="middle" font-size="11" font-weight="700" fill="' + color + '" font-family="sans-serif">' + n + "</text>" : '<path d="M-3 ' + (-h - 4) + "v8M-3 " + (-h - 4) + "h7l-2 2 2 2h-7" + '" stroke="' + color + '" stroke-width="1.6" fill="none"/>') + "</svg>";
        opts.anchor = "bottom"; opts.offset = [0, 12];
      } else if (kind === "anneau") {
        // Lying on the road: drawn in the map's plane.
        svg = '<svg width="' + 70 * sz + '" height="' + 70 * sz + '" viewBox="-35 -35 70 70"><circle r="30" fill="' + color + '" fill-opacity=".1" stroke="' + color + '" stroke-width="3"/><circle r="17" fill="none" stroke="' + color + '" stroke-width="2" opacity=".6"/>' + (n != null ? '<text y="5" text-anchor="middle" font-size="15" font-weight="700" fill="' + color + '" font-family="sans-serif">' + n + "</text>" : '<circle r="4" fill="' + color + '"/>') + "</svg>";
        opts.anchor = "center"; opts.pitchAlignment = "map"; opts.rotationAlignment = "map";
        el.style.filter = "none";
      } else if (kind === "damier") {
        svg = '<svg width="' + 36 * sz + '" height="' + 46 * sz + '" viewBox="-18 -18 36 46">' + (n != null ? '<rect x="-14" y="-14" width="28" height="28" rx="8" fill="' + color + '"/>' + num + '<path d="M-6 14L0 23L6 14Z" fill="' + color + '"/>'
          : '<rect x="-15" y="-15" width="30" height="30" rx="8" fill="#0d1014" stroke="' + color + '" stroke-width="2"/>' + chk(color, -9, -9, 1.5) + '<path d="M-6 15L0 24L6 15Z" fill="' + color + '"/>') + "</svg>";
      } else if (kind === "drapeau") {
        svg = '<svg viewBox="0 0 24 24" width="' + 34 * sz + '" height="' + 34 * sz + '"><path d="M5 21V4h11l-1.5 3.5L16 11H7v10z" fill="' + (n != null ? "#d9a441" : "#e5323b") + '" stroke="#07080a" stroke-width="1.2"/></svg>';
        opts.anchor = "bottom-left";
      } else {
        // épingle: white for the arrival (a fine chequer at its heart), the stops in their colour, numbered.
        svg = '<svg width="' + 40 * sz + '" height="' + 56 * sz + '" viewBox="-20 -20 40 56"><path d="M0 34C-3 22-18 14-18 0A18 18 0 1 1 18 0C18 14 3 22 0 34Z" fill="' + color + '"/>' +
          (n != null ? num.replace('y="5"', 'y="5"') : '<circle r="11" fill="#0d1014"/>' + chk(color, -6, -6, 1)) + "</svg>";
      }
      el.innerHTML = svg;
      var label = null;
      if (role === "dest") {
        label = document.createElement("div");
        label.style.cssText = "position:absolute;left:50%;bottom:100%;transform:translate(-50%,-6px);background:rgba(13,16,20,.92);border:1px solid #2c323a;border-radius:6px;padding:3px 8px;font:12px/1.3 sans-serif;color:#e8e4dc;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.5)";
        // On the ground (anneau) the label stands apart, facing the screen.
        if (kind === "anneau") { var holder = document.createElement("div"); holder.style.cssText = "position:relative;width:0;height:0;pointer-events:none"; holder.appendChild(label); return { opts: opts, label: label, labelHolder: holder }; }
        el.appendChild(label);
      }
      return { opts: opts, label: label };
    },
    // The arrival's label: its name and the hour of arrival (kept up to date).
    markerLabels(force) {
      var lb = this.destLabel; if (!lb) return;
      var vt = this.viaTimes && this.viaTimes(), R = this.route, fin = vt && vt.fin;
      if (!fin && R && R.duration && R.cum) { var car = R.cum[Math.max(0, Math.min((this.seg || 1) - 1, R.cum.length - 1))] || 0; fin = hhmm(new Date(Date.now() + R.duration * Math.max(0, R.total - car) / R.total * 1000)); }
      var t = (this.destName || "arrivée").slice(0, 28) + (fin ? " · " + fin : "");
      if (force || t !== lb.textContent) lb.textContent = t;
    },
    async routeTo() {
      var d = this.dest, from = this.pos || (this.fix && this.fix.point);
      if (!d) return;
      if (!from) { setTimeout(() => this.routeTo(), 2000); return; }
      // TomTom does not read a car's heading (a truck's only): asked from the
      // exact point, a recalculation may start by crossing over and going
      // back — the abrupt U-turn on a motorway. So the departure is put a
      // couple of seconds ahead, where the car will actually be; standing
      // still (a parking, a choice made by hand) the point stays the truth.
      if (this.byCar() && this.speedMps() > GPS_UTURN) from = gpsProject(from, this.heading, Math.min(80, Math.max(10, this.speedMps() * 2)));
      this.routeAt = performance.now();
      // With the traffic key: TomTom's route, which knows the jams and goes
      // round closed roads (and the ones the driver chose to avoid); OSRM
      // otherwise, or when TomTom does not answer.
      if (this.trafficOn() || !this.byCar()) {
        // A destination just chosen by hand: the routes to choose from.
        if (this.chooseNext) { this.chooseNext = false; if (await this.chooseRoute(d, from)) return; if (this.dest !== d) return; }
        var tt = await this.askRoute(d, from, this.tripAvoid || []);
        if (this.dest !== d) return;
        if (tt && tt.ok && tt.route) { this.useTomTom(tt.route); return; }
        // Public transport has no free stand-in: say why.
        if (this.travelMode === "transit") { this.banner("mdi:bus-alert", "", (tt && tt.error) || "Transports en commun indisponibles", "wait"); return; }
        if (this.avoid && this.avoid.length) this.banner("mdi:road-variant", "", "Impossible d'éviter la route fermée" + (tt && tt.error ? " (" + tt.error + ")" : ""), "wait");
      }
      // Through the stop(s) first, then to the destination.
      var pts = [from].concat((d.via || []).map((v) => [v.lon, v.lat]), [[d.lon, d.lat]]);
      // On foot or by bike: OpenStreetMap's own routers (FOSSGIS), the paths and cycle ways.
      var osrm = this.byCar() ? String(this.config.router || "https://router.project-osrm.org") : "https://routing.openstreetmap.de/" + (this.travelMode === "bicycle" ? "routed-bike" : "routed-foot");
      var url = osrm.replace(/\/$/, "") + "/route/v1/driving/" +
        pts.map((q) => q[0].toFixed(6) + "," + q[1].toFixed(6)).join(";") +
        "?overview=full&geometries=geojson&steps=true" + (this.byCar() && this.speedMps() > 2 ? "&bearings=" + Math.round(this.heading) + ",60" + ";".repeat(pts.length - 1) : "");
      var body;
      try { body = await (await fetch(url)).json(); }
      catch (e) { this.banner("mdi:wifi-off", "", "Itinéraire indisponible (pas d'internet ?)", "wait"); return; }
      if (this.dest !== d) return;
      var r = body && body.routes && body.routes[0];
      if (!r || !r.geometry) { this.banner("mdi:map-marker-question", "", "Pas d'itinéraire vers " + d.name, "wait"); return; }
      var raw = [], legs = r.legs || [];
      legs.forEach((leg, li) => (leg.steps || []).forEach((st) => {
        var x = gpsStep(st);
        // The end of a leg before the last: the stop, not the destination.
        if (li < legs.length - 1 && (st.maneuver || {}).type === "arrive") { var v = (d.via || [])[li]; x.text = "Étape" + (v ? " : " + v.name : ""); x.icon = "mdi:flag-variant"; }
        raw.push(x);
      }));
      this.useRoute(r.geometry.coordinates, raw, r.duration || 0, "osrm");
    },
    // Along TomTom's route: the limit of the stretch the car is on, the lanes
    // to take before the next turn, a toll or a ferry ahead (said once), and
    // the bar of the way left with its jams.
    routeExtras(R, along, now) {
      var $ = this.$, i = this.seg || 1, lim = null;
      (R.limits || []).some((l) => { if (i - 1 >= l.start && i - 1 < l.end) { lim = l.v; return true; } return false; });
      if (lim !== this.routeLimit) { this.routeLimit = lim; this.overlays(); }
      // Lanes: shown from 600 m before their stretch (1 km on fast roads).
      var ln = null, reach = this.speedMps() > 25 ? 1000 : 600;
      (R.lanes || []).some((l) => { var a = R.cum[Math.min(l.start, R.cum.length - 1)], b = R.cum[Math.min(l.end, R.cum.length - 1)]; if (b > along && a - along < reach && l.lanes.some((x) => x.follow)) { ln = l; return true; } return false; });
      var box = $("navL"), key = ln ? ln.start + ":" + ln.end : "";
      if (key !== this.laneKey) {
        this.laneKey = key;
        box.innerHTML = "";
        if (ln) box.innerHTML = laneSvg(laneDecode(laneEncode(ln.lanes)), { color: "#59d0e0", glow: "rgba(89,208,224,.7)" });
        box.hidden = !ln;
      }
      // For the head unit: the lanes and how far their stretch begins.
      this.laneNow = ln ? { code: laneEncode(ln.lanes), d: Math.max(0, R.cum[Math.min(ln.start, R.cum.length - 1)] - along) } : null;
      // A toll, a ferry within 2 km: a word, once.
      [["tolls", "Péage"], ["ferries", "Ferry"], ["lez", "Zone à faibles émissions"]].forEach((k) => (R[k[0]] || []).forEach((sp) => {
        var a = R.cum[Math.min(sp[0], R.cum.length - 1)] - along, id = k[0] + sp[0];
        if (a > 0 && a < 2000 && !this.spoken[id]) { this.spoken[id] = 9; this.toast(k[1] + " · dans " + gpsMetres(a), 6000); this.say(k[1] + " dans " + gpsMetres(a).replace(" m", " mètres").replace(" km", " kilomètres")); }
      }));
      // The bar: only for a real jam (red), and only when the car is in it or
      // about to reach it (3 km). A mere slowing down stays on the route line.
      var bar = $("tbar"), jams = (R.jams || []).map((j) => ({ a: R.cum[Math.min(j.start, R.cum.length - 1)], b: R.cum[Math.min(j.end, R.cum.length - 1)], level: j.level, delay: j.delay })).filter((j) => j.level === 2 && j.b > along + 30 && j.b - j.a > 50 && (j.a <= along + 20 || j.a - along < 3000));
      if (!jams.length) { bar.hidden = true; return; }
      bar.hidden = false;
      var tk = $("tbTrack"), inJam = jams.find((j) => j.a <= along + 20);
      tk.innerHTML = "";
      bar.classList.toggle("in", !!inJam);
      var mins = (s) => { var m = Math.round(s / 60); return m >= 60 ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") : Math.max(1, m) + " min"; };
      var seg = (from, to, lo, hi, color) => { var el = document.createElement("i"); el.style.bottom = (100 * (from - lo) / (hi - lo)).toFixed(1) + "%"; el.style.height = Math.max(3, 100 * (to - from) / (hi - lo)).toFixed(1) + "%"; el.style.background = color; tk.appendChild(el); };
      if (inJam) {
        // In it: the jam alone, the car climbing inside it — the scale is the
        // jam itself, so the dot rises from its first metre to its last.
        var rest = inJam.b - along, v = this.speedMps(), secs = Math.max(30, Math.min(rest / Math.max(v, 2.5), inJam.delay + rest / 14));
        tk.style.background = "#3b8cff";
        seg(Math.max(along, inJam.a), inJam.b, inJam.a, inJam.b + (inJam.b - inJam.a) * 0.1, "#e5323b");
        $("tbTop").textContent = "fin dans";
        $("tbMain").textContent = mins(secs);
        $("tbSub").textContent = gpsMetres(rest);
        var meLo = inJam.a, meHi = inJam.b + (inJam.b - inJam.a) * 0.1;
      } else {
        // Coming up on it: the jam's stretch alone, and the time before it.
        var first = jams[0], v = this.speedMps();
        tk.style.background = "#3b8cff";
        seg(first.a, first.b, along, first.b, "#e5323b");
        $("tbTop").textContent = "bouchon";
        $("tbMain").textContent = mins((first.a - along) / Math.max(v, 2.5));
        $("tbSub").textContent = gpsMetres(first.a - along);
        var meLo = along, meHi = first.b;
      }
      // The car's dot sits where the car stands on the scale above: it enters
      // at the foot of the bar and leaves it at the jam's end.
      var me = document.createElement("u");
      me.style.bottom = Math.max(0, Math.min(100, 100 * (along - meLo) / (meHi - meLo))).toFixed(1) + "%";
      me.style.transform = "translateY(50%)";
      tk.appendChild(me);
    },
    byCar() { return !this.travelMode || this.travelMode === "car"; },
    askRoute(d, from, types, routeType, alternatives) {
      var car = this.byCar();
      return this._hass.callWS({ type: "call_service", domain: "nives", service: "route", return_response: true,
        service_data: Object.assign({ from: [from[1], from[0]], to: [d.lat, d.lon], via: car ? (d.via || []).map((v) => [v.lat, v.lon]) : [], avoid: car ? (this.avoid || []).slice(-10) : [], avoid_types: car ? types || [] : [], route_type: routeType || "fastest", mode: this.travelMode || "car" },
          alternatives ? { alternatives: alternatives } : {}, car && this.startHeading() != null ? { heading: this.startHeading() } : {}) })
        .then((res) => res && res.response).catch(() => null);
    },
    // The other routes, greyed on the map, each with its bubble (the minutes
    // it wins or costs); a touch on the line or the bubble changes the trip.
    // Only the alternates worth taking (altWhy), and of each only its own way:
    // from where it leaves the route to where it comes back — never drawn
    // over the route itself.
    altsData() {
      var feats = [];
      (this.alts || []).forEach((a, i) => {
        var R0 = a.route, why = a.route ? this.altWhy(R0) : null;
        a.why = why;
        if (!why) return;
        var own = R0.coords.slice(Math.max(0, why.band[0] - 2), Math.min(R0.coords.length, why.band[1] + 3));
        if (own.length > 1) feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: gpsSmoothed(own) }, properties: { idx: i } });
      });
      return { type: "FeatureCollection", features: feats };
    },
    // Why an alternate deserves to be shown: it leaves the route (a fork),
    // and it is faster (a minute at least), or cheaper (a euro at least: no
    // toll, less fuel), or it keeps out of a low-emission zone the route
    // crosses. null otherwise — then nothing is drawn, no bubble. The route
    // compared is what is left of it (the alternates start from the car).
    altWhy(R0) {
      var R = this.route;
      if (!R || !R0 || !R0.coords || R0.coords.length < 2) return null;
      var band = this.altBand(R0);
      if (!band) return null;
      if ((R0.lez || []).length && !(R.lez || []).length) return null;  // into a ZFE the route avoids
      var left = Math.max(0, (R.total || 0) - (this.along || 0)), share = R.total ? left / R.total : 1;
      var leftDur = (R.duration || 0) * share;
      var dsec = leftDur - (R0.duration || 0);
      var C0 = this.routeCost(R0), Cr = this.routeCost({ distance: left, tolls: R.tolls, toll_eur: R.toll_eur != null ? R.toll_eur * share : null, coords: R.coords });
      var saving = C0 && Cr && C0.total != null && Cr.total != null ? Cr.total - C0.total : (R.tolls || []).length && !(R0.tolls || []).length ? 1 : 0;
      var why = { band: band, dsec: dsec, saving: saving, noZfe: (R.lez || []).length > 0 && !(R0.lez || []).length };
      return dsec >= 60 || saving >= 1 || why.noZfe ? why : null;
    },
    drawAlts() {
      var map = this.map;
      if (!map || !this.gl() || !map.getSource("route")) { (this.altMarkers || []).forEach((m) => m.remove()); this.altMarkers = []; return; }
      if (!map.getSource("alts")) {
        map.addSource("alts", { type: "geojson", data: this.altsData() });
        map.addLayer({ id: "alts", type: "line", source: "alts", layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": "#8a8f96", "line-width": GPS_ALT_W, "line-dasharray": [2, 2], "line-opacity": 0.9 } }, "route-case");
      }
      if (!this.altsWired) {
        this.altsWired = true;
        map.on("click", "alts", (e) => {
          var i = e.features && e.features[0] && e.features[0].properties && e.features[0].properties.idx;
          var a = this.alts && this.alts[i];
          if (a) this.pickAlt(a);
        });
        map.on("mouseenter", "alts", () => { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", "alts", () => { map.getCanvas().style.cursor = ""; });
        map.on("move", () => this.clampAlts());
        map.on("moveend", () => this.placeAlts());
      }
      map.getSource("alts").setData(this.altsData());
      (this.altMarkers || []).forEach((m) => m.remove());
      this.altMarkers = [];
      var R = this.route;
      (this.alts || []).forEach((a) => {
        var R0 = a.route, why = a.why;
        if (!R0 || !R0.coords || R0.coords.length < 2 || !why) return;
        // What it brings: minutes won, euros saved, the ZFE kept out of
        // (and what it costs, when it brings something else).
        // Pictograms: a stopwatch for the minutes, € for the money, a leaf without the ZFE.
        var dmin = Math.round(-why.dsec / 60), parts = [];
        if (dmin <= -1) parts.push(["mdi:timer-outline", Math.abs(dmin) + " min"]);
        if (why.saving >= 1) parts.push(["mdi:currency-eur", String(Math.round(why.saving))]);
        if (why.noZfe) parts.push(["mdi:leaf", ""]);
        if (dmin >= 1) parts.push(["mdi:timer-plus-outline", "+" + dmin + " min"]);
        var el = document.createElement("div");
        el.className = "alttag" + (dmin <= -1 || why.saving >= 1 || why.noZfe ? " win" : "");
        parts.forEach((q) => { var sp = document.createElement("span"); var ic = document.createElement("ha-icon"); ic.setAttribute("icon", q[0]); sp.appendChild(ic); if (q[1]) sp.appendChild(document.createTextNode(q[1])); el.appendChild(sp); });
        var band = why.band;
        var mk = new (this.gl().Marker)({ element: el, anchor: "center" }).setLngLat(R0.coords[band ? (band[0] + band[1]) >> 1 : Math.floor(R0.coords.length / 2)]).addTo(map);
        mk._igorAlt = a;
        mk._igorBand = band;
        this.altMarkers.push(mk);
        el.addEventListener("click", (ev) => { ev.stopPropagation(); this.pickAlt(a); });
      });
      this.placeAlts(true);
    },
    // The part of an alternate that is its own: from where it leaves the
    // route driven to where it comes back. null when it never leaves it —
    // then no bubble: the way it shares with the route is not its own, and
    // a bubble there would sit on the blue line.
    altBand(R0) {
      var R = this.route;
      if (!R || !R.coords || R.coords.length < 2 || !R0 || !R0.coords || R0.coords.length < 2) return null;
      var line = R.coords.filter((c, i) => i % 2 === 0), i0 = -1, i1 = -1;
      for (var k = 0; k < R0.coords.length; k += 5) {
        if (gpsOnLine(R0.coords[k], line).dist > 30) { if (i0 < 0) i0 = k; i1 = k; }
      }
      return i0 < 0 ? null : [i0, i1];
    },
    // Where each bubble sits: on its grey line, where the driver reads it —
    // away from the car while following (at the crossing where the other
    // route leaves, never over the car), at the middle of its own way when
    // the whole trip is on the screen, as a GPS shows it zoomed out. Never
    // on the way the route shares with it: a bubble there would sit on the
    // blue line.
    placeAlts(force) {
      var map = this.map;
      if (!map || !this.gl() || !this.altMarkers || !this.altMarkers.length) return;
      var now = performance.now();
      if (!force && this._altPlaced && now - this._altPlaced < 1000) return;
      this._altPlaced = now;
      var w = map.getCanvas().clientWidth, h = map.getCanvas().clientHeight, whole = false;
      if (this.route && this.route.coords && this.route.coords.length > 1) {
        var bb = map.getBounds();
        whole = true;
        for (var k = 0; k < this.route.coords.length && whole; k += 10) whole = bb.contains(this.route.coords[k]);
      }
      var car = this.pos ? map.project(this.pos) : null;
      this.altMarkers.forEach((m) => {
        var R0 = m._igorAlt && m._igorAlt.route;
        if (!R0 || !R0.coords || R0.coords.length < 2) return;
        var band = m._igorBand, el = m.getElement();
        if (!band) { if (el) el.style.display = "none"; return; }
        if (el) el.style.display = "";
        var mid = R0.coords[(band[0] + band[1]) >> 1], pt = null;
        if (whole || !car) pt = mid;
        else {
          // A point of its own band, readable: on the safe area away from the
          // car first, else the band's point nearest the screen's centre. No
          // point of the band on the screen: no bubble — it waits with its
          // route and comes back when the route does.
          var best = null, bs = Infinity;
          for (var k2 = band[0]; k2 <= band[1]; k2 += 3) {
            var c = R0.coords[k2];
            if (!c) continue;
            var s = map.project(c);
            if (Math.hypot(s.x - car.x, s.y - car.y) <= 110) continue;
            var sc = (s.x >= 60 && s.y >= 130 && s.x <= w - 60 && s.y <= h - 130 ? 0 : 1e6) + Math.hypot(s.x - w / 2, s.y - h / 2);
            if (sc < bs) { bs = sc; best = c; }
          }
          pt = best;
        }
        if (!pt) { if (el) el.style.display = "none"; m._igorLL = null; return; }
        if (el) el.style.display = "";
        m._igorLL = pt;
        m.setLngLat(pt);
      });
      this.clampAlts();
    },
    // The bubble lives on its grey line: it never slides to the screen's
    // edge on its own. When the zoom takes the grey route off the screen,
    // the bubble goes with it — and comes back when the route does.
    clampAlts() {
      var map = this.map;
      if (!map || !this.altMarkers || !this.altMarkers.length) return;
      var w = map.getCanvas().clientWidth, h = map.getCanvas().clientHeight;
      this.altMarkers.forEach((m) => {
        if (!m._igorLL) return;
        var p = map.project(m._igorLL), el = m.getElement();
        var off = p.x < 40 || p.y < 40 || p.x > w - 40 || p.y > h - 40;
        if (el) el.style.display = off ? "none" : "";
      });
    },
    // A tap on a place asks what to do with it: a new route to it, or a stop
    // on the way. A plain tap on the map's emptiness says nothing any more —
    // held a moment, the finger asks, and the point stands for itself. In the
    // dashboard's small frame (compact), any tap opens the card full: the
    // buttons live there, the map here is only a window to look through. On a
    // grey route, the tap picks it.
    mapPick(e) {
      var map = this.map;
      if (!map || !e || !e.point || !this.gl()) return;
      this.pickAt = Date.now();
      // debug_pois: what the base map's tiles say under the finger (to find
      // which property marks TomTom's stations), shown 15 s in the message band.
      if (this.config.debug_pois) {
        try {
          var dbg = (map.queryRenderedFeatures(e.point) || []).filter((f) => f.layer && f.layer.type === "symbol").slice(0, 3)
            .map((f) => (f.layer["source-layer"] || f.layer.id) + " → " + Object.keys(f.properties || {}).map((k) => k + "=" + f.properties[k]).join(", "));
          this.message(dbg.length ? dbg.join("  |  ") : "aucun point d'intérêt de la carte ici");
          clearTimeout(this.dbgTimer); this.dbgTimer = setTimeout(() => this.message(""), 15000);
        } catch (err) { /* nothing under the finger */ }
      }
      if (this.config.compact && !this.full) { this.setFull(true); return; }
      if (map.getLayer("alts") && map.queryRenderedFeatures(e.point, { layers: ["alts"] }).length) return;
      // A station of the map's own layer: its prices first, then the two ways.
      var fuel = null;
      try {
        var pf = (map.getLayer("pois") ? map.queryRenderedFeatures(e.point, { layers: ["pois", "pois-icons"] }) : []) || [];
        for (var i = 0; i < pf.length; i++) if (pf[i].properties && pf[i].properties.kind === "fuel") { fuel = pf[i]; break; }
      } catch (err) { fuel = null; }
      // A station the flux knows but no marker showed (its ask still
      // travelling): the tapped point itself is asked — a station of the
      // flux within 50 m of the finger is the station.
      if (!fuel && this.fluxFuel && this.fluxFuel.length && e.lngLat) {
        var tapped = [e.lngLat.lng, e.lngLat.lat], nf = null, nd = 50;
        this.fluxFuel.forEach((s) => { var d = gpsDist(s.p, tapped); if (d < nd) { nd = d; nf = s; } });
        if (nf) fuel = { geometry: { coordinates: nf.p }, properties: { kind: "fuel", label: nf.label || nf.city || "", brand: nf.brand || "" } };
      }
      var name = "";
      if (fuel && fuel.properties && fuel.properties.label) name = String(fuel.properties.label).slice(0, 40);
      else (map.queryRenderedFeatures(e.point) || []).some((f) => {
        // A place, not a road: the tile's own point-of-interest sheets carry
        // the shops and the squares — a street's name under the finger is not
        // a place, and a tap that opens a window at every crossing had become
        // a tap nobody dared to make.
        var sl = (f.layer && (f.layer["source-layer"] || f.layer.id)) || "";
        if (!/poi/i.test(sl)) return false;
        var p = f.properties || {};
        var n = p.name || p["name:latin"] || p.brand;
        if (n && String(n).trim() && String(n) !== "null") { name = String(n).trim().slice(0, 40); return true; }
        return false;
      });
      var osmPlace = this.placeAt(e.point);
      if (osmPlace && !osmPlace.ll && e.lngLat) osmPlace.ll = [e.lngLat.lng, e.lngLat.lat];
      if (!fuel && osmPlace) { this.placeVignette(osmPlace); return; }
      var trail = !fuel && this.trailAt(e.point);
      if (trail) { this.trailVignette(trail, e.lngLat ? [e.lngLat.lng, e.lngLat.lat] : null); return; }
      if (!name && osmPlace) {
        var op = osmPlace.props, osub = op.subclass || op.class || "", oof = GPS_PLACE_OF[op.subclass] || GPS_PLACE_OF[op.class];
        name = String(op["name:fr"] || op.name || GPS_PLACE_FR[osub] || (oof && GPS_PLACE_FAM[oof[0]].name) || "").trim().slice(0, 40);
      }
      // A place on the map's own layer says its enseigne, or its kind when
      // it has no name (a pharmacy, a cafe); the empty map alone says
      // « Ce point » — the two ways (a new route, a stop) stand under it.
      var streetRef = "", askStreet = false;
      if (!name) {
        var pq = [];
        try { pq = (map.getLayer("pois") ? map.queryRenderedFeatures(e.point, { layers: ["pois", "pois-icons"] }) : []) || []; } catch (err) { pq = []; }
        var pr = pq.length && pq[0].properties ? pq[0].properties : null;
        if (pr && pr.label && String(pr.label).trim()) name = String(pr.label).trim().slice(0, 40);
        else if (pr && pr.kind && GPS_POI[pr.kind] && GPS_POI[pr.kind].name) name = GPS_POI[pr.kind].name;
        else {
          // A street under the finger: its name (and its number), from the
          // map's own road lines, else asked of OpenStreetMap (Nominatim).
          var road = this.roadAt(e.point);
          if (road) { name = road.name; streetRef = road.ref; }
          else { name = "Ce point"; askStreet = true; }
        }
      }
      this.closePick();
      var el = document.createElement("div");
      el.className = "mappick";
      var head = document.createElement("div"); head.className = "mp-head";
      if (fuel) {
        var lg = brandLogo((fuel.properties && (fuel.properties.brand || fuel.properties.label)) || name);
        if (lg) { var im = document.createElement("img"); im.className = "mp-logo"; im.src = lg; im.alt = ""; head.appendChild(im); }
      }
      if (name) { var t = document.createElement("div"); t.className = "mp-name"; t.textContent = name; head.appendChild(t); }
      if (streetRef) { var rb = document.createElement("span"); rb.className = "mp-ref " + (/^[ANE]/.test(streetRef) ? "red" : /^D/.test(streetRef) ? "yel" : ""); rb.textContent = streetRef; head.appendChild(rb); }
      if (askStreet && e.lngLat) {
        var tn = head.querySelector(".mp-name"), base = String(this.config.geocoder || "https://nominatim.openstreetmap.org").replace(/\/$/, "");
        fetch(base + "/reverse?format=jsonv2&zoom=17&accept-language=fr&lat=" + e.lngLat.lat.toFixed(6) + "&lon=" + e.lngLat.lng.toFixed(6))
          .then((r) => r.json()).then((j) => { var a = (j && j.address) || {}, rd = a.road || a.pedestrian || a.footway || a.path; if (rd && tn && tn.isConnected) tn.textContent = rd + (a.city || a.town || a.village ? " · " + (a.city || a.town || a.village) : ""); }).catch(() => {});
      }
      var x = document.createElement("button"); x.type = "button"; x.className = "mp-x"; x.title = "Fermer";
      x.innerHTML = '<ha-icon icon="mdi:close"></ha-icon>';
      x.addEventListener("click", (ev) => { ev.stopPropagation(); this.closePick(); });
      head.appendChild(x);
      el.appendChild(head);
      var go = document.createElement("button");
      go.type = "button";
      go.innerHTML = '<ha-icon icon="mdi:flag"></ha-icon>Nouvel itinéraire';
      go.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.closePick();
        this.chooseNext = true;
        this.setDestination({ lat: e.lngLat.lat, lon: e.lngLat.lng, name: name || "destination" }, true);
        this.$("panel").hidden = true;
      });
      el.appendChild(go);
      // A POI of the offline base (the tap landed on one, or its id is known):
      // a detail sheet — name, kind, address, hours, phone, site, and the
      // Wikipédia summary when the OSM tag carries one (wikidata/wikipedia).
      var offId = (fuel && fuel.properties && fuel.properties.offId) || null;
      if (!offId) {
        try {
          var pfs = map.queryRenderedFeatures(e.point, { layers: ["pois", "pois-icons"] }) || [];
          for (var i = 0; i < pfs.length; i++) if (pfs[i].properties && pfs[i].properties.offId) { offId = pfs[i].properties.offId; break; }
        } catch (err) { offId = null; }
      }
      if (!offId && osmPlace) {
        var ofiche = document.createElement("button");
        ofiche.type = "button";
        ofiche.innerHTML = '<ha-icon icon="mdi:information-outline"></ha-icon>Fiche';
        ofiche.addEventListener("click", (ev) => { ev.stopPropagation(); this.openPoiSheet(null, name, osmPlace); });
        el.appendChild(ofiche);
      }
      if (offId) {
        var fiche = document.createElement("button");
        fiche.type = "button";
        fiche.innerHTML = '<ha-icon icon="mdi:information-outline"></ha-icon>Fiche';
        fiche.addEventListener("click", (ev) => { ev.stopPropagation(); this.openPoiSheet(offId, name); });
        el.appendChild(fiche);
      }
      if (this.dest) {
        var via = document.createElement("button");
        via.type = "button";
        via.innerHTML = '<ha-icon icon="mdi:flag-variant"></ha-icon>Ajouter une étape';
        via.addEventListener("click", (ev) => {
          ev.stopPropagation();
          this.closePick();
          var d = this.dest;
          this.setDestination(Object.assign({}, d, { via: (d.via || []).concat([{ lat: e.lngLat.lat, lon: e.lngLat.lng, name: name || "étape" }]) }), true);
        });
        el.appendChild(via);
      }
      el.addEventListener("click", (ev) => ev.stopPropagation());
      var mk = new (this.gl().Marker)({ element: el, anchor: "bottom", offset: [0, -12] }).setLngLat(e.lngLat).addTo(map);
      this._pick = mk;
      // Never past the screen's edge: slid sideways when the point is near it.
      requestAnimationFrame(() => {
        try {
          var r = el.getBoundingClientRect(), c = map.getContainer().getBoundingClientRect(), dx = 0;
          if (r.left < c.left + 10) dx = c.left + 10 - r.left; else if (r.right > c.right - 10) dx = c.right - 10 - r.right;
          if (dx) mk.setOffset([dx, -12]);
        } catch (err) { /* as it is */ }
      });
    },
    closePick() {
      if (this.peekClear) this.peekClear();
      if (this._pick) { try { this._pick.getElement().dispatchEvent(new Event("igor-gone")); } catch (e) { /* gone */ } }
      if (this._pick) { try { this._pick.remove(); } catch (e) { /* gone */ } this._pick = null; }
    },
    // The offline map updates itself (server autostart + this call when the
    // card opens and finds none): kick nives.car_map_update, then show the
    // progress in a small toast that disappears by itself when done.
    _autoMapUpdate() {
      if (this._autoMapTried) return;
      this._autoMapTried = true;
      this._hass.callWS({ type: "call_service", domain: "nives", service: "car_map_update", return_response: true, service_data: { region: "france", force: false } })
        .then((res) => { var r = res && res.response; if (r && r.ok && r.updating !== false) this._offlinePollToast(); })
        .catch(() => {});
    },
    // Poll car_map_status while a download/refresh runs: one toast line
    // ("Carte hors ligne · … — 42 %"), refreshed every 3 s, hidden by itself
    // at the end (or on error). No panel, no button.
    _offlinePollToast() {
      if (this._offlineTimer) clearInterval(this._offlineTimer);
      var STEP_FR = { download: "Téléchargement de l'extrait OSM…", pois: "Extraction des POI…", tiles: "Génération des tuiles…", raster: "Téléchargement des tuiles…", done: "Carte hors ligne prête", error: "Échec — nouvel essai au prochain démarrage" };
      this._offlineTimer = setInterval(async () => {
        try {
          var res = await this._hass.callWS({ type: "call_service", domain: "nives", service: "car_map_status", return_response: true, service_data: {} });
          var r = res && res.response;
          if (!r || !r.ok) { clearInterval(this._offlineTimer); this._offlineTimer = null; return; }
          this.offlineReady = !!r.ready;
          if (!r.updating) {
            clearInterval(this._offlineTimer); this._offlineTimer = null;
            this.toast(r.step === "error" ? (STEP_FR.error) : "Carte hors ligne · à jour", 5000);
            if (this.map && !this.mapboxCfg && this.styleNow !== this.styleUrl()) { this.styleNow = this.styleUrl(); this.map.setStyle(this.styleNow, { diff: false }); }
            return;
          }
          var pct = Math.max(0, Math.min(100, r.progress || 0));
          var extra = r.step === "download" && r.downloaded_bytes ? " (" + (r.downloaded_bytes / 1048576).toFixed(0) + " Mo)" : "";
          this.toast("Carte hors ligne · " + (STEP_FR[r.step] || "En cours…") + " — " + pct + " %" + extra, 3200);
        } catch (e) { /* next tick */ }
      }, 3000);
    },
    // The POI's detail sheet (offline base): everything the OSM tags said,
    // plus the Wikipédia summary when the tags carry a wikidata/wikipedia id
    // (fetched live from the REST API; without internet the sheet still shows
    // the local fields and a link that opens when the phone has signal).
    async openPoiSheet(offId, fallbackName, osm) {
      var old = this.$("poisheet");
      if (old) old.remove();
      var sheet = document.createElement("div");
      sheet.id = "poisheet";
      sheet.className = "mappick poisheet";
      sheet.innerHTML = '<div class="mp-head"><div class="mp-name">…</div>' +
        '<button type="button" class="mp-x" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
        '<div class="ps-body"><div class="ps-loading">Chargement…</div></div>';
      sheet.querySelector(".mp-x").addEventListener("click", (ev) => { ev.stopPropagation(); sheet.remove(); });
      sheet.addEventListener("click", (ev) => ev.stopPropagation());
      this.$("map").appendChild(sheet);
      var poi = null;
      if (osm) poi = await this.placeDetail(osm);
      else try {
        var res = await this._hass.callWS({ type: "call_service", domain: "nives", service: "car_map_info", return_response: true,
          service_data: { id: offId } });
        var r = res && res.response;
        if (r && r.ok) poi = r.poi;
      } catch (e) { /* offline base unreachable */ }
      if (!poi) { sheet.querySelector(".ps-body").innerHTML = '<div class="ps-loading">Fiche indisponible.</div>'; return; }
      var kindName = poi.kindLabel || (GPS_POI[poi.kind] && GPS_POI[poi.kind].name) || poi.kind || "";
      var rows = [];
      if (kindName) rows.push(["Type", kindName]);
      var addr = [poi.housenumber, poi.street, poi.city].filter(Boolean).join(" ");
      if (addr) rows.push(["Adresse", addr]);
      if (poi.brand && poi.brand !== poi.name) rows.push(["Enseigne", poi.brand]);
      if (poi.opening_hours) rows.push(["Horaires", poi.opening_hours]);
      if (poi.phone) rows.push(["Tél.", poi.phone]);
      if (poi.website) rows.push(["Site", poi.website]);
      var html = "<table class='ps-table'>" + rows.map((r) =>
        "<tr><th>" + r[0] + "</th><td>" + String(r[1]).replace(/</g, "&lt;") + "</td></tr>").join("") + "</table>";
      // Wikipédia: the OSM tag (fr:Page or a Qid) → the REST summary.
      var wikiUrl = null, summary = null;
      if (poi.wikipedia) {
        var m = String(poi.wikipedia).match(/^([a-z-]+):(.+)$/i);
        wikiUrl = m ? "https://" + m[1] + ".wikipedia.org/wiki/" + encodeURIComponent(m[2].replace(/ /g, "_")) : null;
      } else if (poi.wikidata) {
        wikiUrl = "https://www.wikidata.org/wiki/" + poi.wikidata;
      }
      if (wikiUrl && /^https:\/\/([a-z-]+)\.wikipedia\.org\//.test(wikiUrl)) {
        var lang = wikiUrl.match(/^https:\/\/([a-z-]+)\.wikipedia\.org\//)[1];
        var page = decodeURIComponent(wikiUrl.split("/wiki/")[1]);
        try {
          var wr = await fetch("https://" + lang + ".wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(page), { headers: { Accept: "application/json" } });
          if (wr.ok) {
            var wj = await wr.json();
            summary = wj.extract || null;
            if (wj.content_urls && wj.content_urls.desktop && wj.content_urls.desktop.page) wikiUrl = wj.content_urls.desktop.page;
          }
        } catch (e) { /* no internet: the link still works later */ }
      }
      if (summary) html += '<div class="ps-wiki"><b>Wikipédia</b><p>' + String(summary).replace(/</g, "&lt;") + "</p></div>";
      if (wikiUrl) html += '<a class="ps-link" target="_blank" rel="noopener" href="' + wikiUrl + '"><ha-icon icon="mdi:open-in-new"></ha-icon>Ouvrir Wikipédia</a>';
      sheet.querySelector(".mp-name").textContent = poi.name || poi.brand || fallbackName || "Lieu";
      sheet.querySelector(".ps-body").innerHTML = html || '<div class="ps-loading">Rien de plus.</div>';
    },
    // The station's prices, read from the Ministry's instant flux (Igor asks
    // data.economie.gouv.fr, the station nearest the tap within 500 m): the
    // gazole large, the other fuels in a whisper. Asked once and kept ten
    // minutes — the flux itself is only ten minutes old.
    // The stations around: Waze's button. Igor's `car_nearby` says which are
    // worth the way (the detour each adds when a trip is under way), the
    // Ministry's flux says what the gazole costs; a touch on a row, and the
    // car goes there or stops there.
    async openFuel(quiet) {
      var $ = this.$, list = $("flist");
      $("panel").hidden = true; $("rpanel").hidden = true;
      $("fpanel").hidden = false;
      // A refresh the car itself asked (it moved on while the panel stood
      // open) does not blank the list: the old stations keep standing until
      // the new ones replace them.
      if (!quiet) {
        list.innerHTML = "";
        var note = document.createElement("div"); note.className = "note"; note.textContent = "Recherche des stations…"; list.appendChild(note);
      }
      var here = this.pos || (this.fix && this.fix.point);
      // The map still waking up (the card just appeared) is not a car lost:
      // the trackers themselves know where it is, and the search goes on
      // with their word instead of refusing in the middle of the road.
      if (!here) {
        var ids = [this.config.entity, this.config.fallback_entity];
        for (var i = 0; i < ids.length && !here; i++) {
          var ts = ids[i] && this._hass && this._hass.states[ids[i]], ta = ts && ts.attributes;
          if (ta && typeof ta.latitude === "number" && typeof ta.longitude === "number") here = [ta.longitude, ta.latitude];
        }
      }
      if (!here) { if (!quiet) note.textContent = "Position inconnue."; return; }
      // Where the list was asked: the refresh on the move measures from here.
      this.fuelHere = here;
      var seq = this.fuelSeq = (this.fuelSeq || 0) + 1;
      var found = null, prices = null, fuelErr = "", asked = false;
      this.fuelPrices = null;
      // Both asked at once: the places along the way (OpenStreetMap, OSRM —
      // free servers, often busy) and the Ministry's own list of stations
      // with their prices. Either one alone is enough for a list.
      var ask = (service, data) => this._hass.callWS({ type: "call_service", domain: "nives", service: service, return_response: true, service_data: data })
        .then((r) => { asked = true; return (r && r.response) || null; }).catch(() => null);
      var got = await Promise.all([
        ask("car_nearby", { kind: "fuel", count: 15, latitude: here[1], longitude: here[0] }),
        ask("car_fuel", { latitude: here[1], longitude: here[0], radius_km: 15 })
      ]);
      if (got[0]) { if (got[0].ok) found = got[0].places || []; else fuelErr = got[0].error || ""; }
      if (got[1] && got[1].ok) prices = got[1].stations || [];
      else if (got[1] && got[1].error && !fuelErr) fuelErr = got[1].error;
      this.fuelPrices = prices;
      // No places from OpenStreetMap: the Ministry's stations make the list —
      // on the way first when guided (in the order they come), then the
      // nearest; their prices are known.
      if ((!found || !found.length) && prices && prices.length) {
        var R0 = this.route, ahead = (q) => R0 && this.routeAhead ? this.routeAhead([q.lon, q.lat], 400) : null;
        found = prices.filter((q) => isFinite(Number(q.lat)) && isFinite(Number(q.lon)) && ((q.prices && Object.keys(q.prices).length) || (q.rupture && Object.keys(q.rupture).length)))
          .map((q) => ({ id: q.id, name: q.brand || "Station-service", brand: q.brand || "", lat: Number(q.lat), lon: Number(q.lon), address: q.address || "", city: q.city || "", minutes: null, along: ahead(q) }))
          .sort((a, b) => (a.along == null) - (b.along == null) || (a.along != null ? a.along - b.along : gpsDist(here, [a.lon, a.lat]) - gpsDist(here, [b.lon, b.lat])))
          .slice(0, 15);
        fuelErr = "";
      }
      if (!found || !found.length) {
        // The route's server (OSRM, Overpass) can be down while TomTom answers:
        // the map's own places then carry the list — without the detour's
        // minutes, but the button still finds a station.
        try {
          var pr2 = await this._hass.callWS({ type: "call_service", domain: "nives", service: "car_pois", return_response: true,
            service_data: { latitude: here[1], longitude: here[0], radius_km: 5, kinds: "fuel" } });
          var r2 = (pr2 && pr2.response) || {};
          if (r2.ok && (r2.pois || []).length) {
            found = r2.pois.map((q) => ({ id: q.id, name: q.label || "Station-service", brand: q.brand || q.label || "", lat: q.lat, lon: q.lon, minutes: null }));
            found.sort((a, b) => gpsDist(here, [a.lon, a.lat]) - gpsDist(here, [b.lon, b.lat]));
            fuelErr = "";
          }
        } catch (e) { /* the first message stands */ }
      }
      if (seq !== this.fuelSeq || $("fpanel").hidden) return;
      if (!found || !found.length) {
        list.innerHTML = "";
        var none = document.createElement("div"); none.className = "note";
        // The server's own words stand when it answered and found nothing:
        // only a call that never came back says "pas d'internet ?".
        none.textContent = (!asked ? "Recherche impossible (pas d'internet ?)" : (fuelErr || "Aucune station trouvée autour.")) + " · carte v" + GPS_CARD_VERSION;
        list.appendChild(none);
        return;
      }
      this.fuelList = { found: found, prices: prices, here: here };
      if (!this.fuelSort || (this.fuelSort === "trajet" && !this.route)) this.fuelSort = this.route ? "trajet" : "proches";
      this.renderFuel();
    },
    // The list as asked: on the way (guided), the nearest, or the cheapest
    // for the fuel chosen (gazole by default) — its price large on each row,
    // the cheapest in green; « Prix » opens the whole board, a touch on the
    // row goes there (or adds the stop when guided).
    renderFuel() {
      var $ = this.$, list = $("flist"), F = this.fuelList;
      if (!F) return;
      var fuel = this.fuelKind || "gazole", here = F.here;
      list.innerHTML = "";
      var bar = document.createElement("div"); bar.className = "fsort";
      [["trajet", "sur le trajet"], ["proches", "les plus proches"], ["prix", "les moins chères"]].forEach((x) => {
        if (x[0] === "trajet" && !this.route) return;
        var c = document.createElement("button"); c.type = "button"; c.textContent = x[1]; c.className = this.fuelSort === x[0] ? "on" : "";
        c.addEventListener("click", () => { this.fuelSort = x[0]; this.renderFuel(); });
        bar.appendChild(c);
      });
      var fk = document.createElement("button"); fk.type = "button"; fk.className = "fk";
      var fname = (GPS_FUELS.find((x) => x[0] === fuel) || GPS_FUELS[0])[1];
      fk.appendChild(fuelIcon(fuel, fname)); fk.appendChild(document.createTextNode(" " + fname + " ▾"));
      fk.title = "Changer de carburant";
      fk.addEventListener("click", () => { var i = GPS_FUELS.findIndex((x) => x[0] === fuel); this.fuelKind = GPS_FUELS[(i + 1) % GPS_FUELS.length][0]; this.renderFuel(); });
      bar.appendChild(fk);
      list.appendChild(bar);
      var rows = F.found.map((p) => {
        var lat = Number(p.lat), lon = Number(p.lon);
        var fq = this.nearestFuel(F.prices, lat, lon);
        return { p: p, lat: lat, lon: lon, d: here ? gpsDist(here, [lon, lat]) : null, pr: fq && fq.prices ? fq.prices[fuel] : null, dry: fq && fq.rupture ? fq.rupture[fuel] : null };
      }).filter((r) => !isNaN(r.lat) && !isNaN(r.lon));
      var sort = this.fuelSort;
      rows.sort((a, b) => sort === "prix" ? ((a.pr == null) - (b.pr == null) || (a.pr || 0) - (b.pr || 0) || a.d - b.d)
        : sort === "proches" ? a.d - b.d
        : ((a.p.along == null) - (b.p.along == null) || (a.p.along != null ? a.p.along - b.p.along : 0)));
      var best = rows.reduce((m, r) => r.pr != null && (m == null || r.pr < m) ? r.pr : m, null);
      rows.forEach((r) => {
        var p = r.p, lat = r.lat, lon = r.lon, nm = p.name || p.brand || "Station-service";
        var row = document.createElement("div"); row.className = "row2" + (r.pr != null && r.pr === best ? " best" : "");
        var b = document.createElement("button"); b.type = "button";
        var lg = brandLogo(p.brand || p.name);
        if (lg) { var im = document.createElement("img"); im.className = "plogo"; im.src = lg; im.alt = ""; b.appendChild(im); }
        else { var i = document.createElement("ha-icon"); i.setAttribute("icon", "mdi:gas-station"); b.appendChild(i); }
        var t = document.createElement("div"); t.className = "fn"; t.textContent = nm; b.appendChild(t);
        var detour = p.detour_min != null ? "d\u00e9tour +" + p.detour_min + " min" : (p.minutes != null ? p.minutes + " min" : "");
        var sm = document.createElement("small");
        sm.textContent = [p.along != null ? "sur le trajet · " + gpsMetres(p.along) : r.d != null ? gpsMetres(r.d) : "", detour, p.service_area || p.address || p.city || ""].filter(Boolean).join(" \u00b7 ");
        t.appendChild(sm);
        var pz = document.createElement("span"); pz.className = "fpz" + (r.pr == null && r.dry ? " dry" : r.pr == null ? " na" : "");
        pz.textContent = r.pr != null ? Number(r.pr).toFixed(3).replace(".", ",") + " €" : r.dry ? "rupture" : "n/a";
        b.appendChild(pz);
        b.addEventListener("click", () => { this.chooseNext = true; this.setDestination({ lat: lat, lon: lon, name: nm }, true); this.closeFuelPrices(); $("fpanel").hidden = true; });
        row.appendChild(b);
        var vp = document.createElement("button"); vp.type = "button"; vp.className = "vp";
        vp.title = "Voir les prix";
        vp.innerHTML = '<ha-icon icon="mdi:fuel"></ha-icon><span>Prix</span>';
        vp.addEventListener("click", (ev) => { ev.stopPropagation(); this.openFuelPrices(nm, p, lat, lon); });
        row.appendChild(vp);
        if (this.dest) row.appendChild(this.viaBtn({ lat: lat, lon: lon, name: nm }));
        list.appendChild(row);
      });
      var foot = document.createElement("div"); foot.className = "note";
      foot.textContent = F.prices ? "prix du ministère · " + rows.length + " stations" : "prix indisponibles pour l'instant";
      list.appendChild(foot);
    },
    // The station's whole board, in a window of its own: one fuel a line \u2014
    // the badge, the price with its unit, or the flux's own word when the
    // tap is dry, or the one professional word when the declarant said
    // nothing. A station the flux ignores altogether says it once, not six
    // times.
    openFuelPrices(nm, p, lat, lon) {
      var $ = this.$, list = $("ppList");
      var f = this.nearestFuel(this.fuelPrices, lat, lon);
      // Known of the flux but saying nothing (no price, no rupture) is the
      // same as unknown: one professional word, not six.
      if (f && !(f.prices && Object.keys(f.prices).length) && !(f.rupture && Object.keys(f.rupture).length)) f = null;
      $("ppName").textContent = nm || "Station-service";
      $("ppAddr").textContent = [p.service_area || p.address || "", p.city || ""].filter(Boolean).join(", ") || "\u2014";
      list.innerHTML = "";
      if (!f) {
        var np0 = document.createElement("span"); np0.className = "np"; np0.textContent = "Non communiqu\u00e9";
        var l0 = document.createElement("div"); l0.className = "fl"; l0.appendChild(np0);
        list.appendChild(l0);
      } else GPS_FUELS.forEach((fu) => {
        var line = document.createElement("div"); line.className = "fl";
        line.appendChild(fuelIcon(fu[0], fu[1]));
        var pr = (f.prices || {})[fu[0]], ru = (f.rupture || {})[fu[0]];
        if (pr != null) {
          var pv = document.createElement("b"); pv.textContent = pr.toFixed(3).replace(".", ",");
          line.appendChild(pv);
          var pu = document.createElement("small"); pu.textContent = "\u20ac/L";
          line.appendChild(pu);
        } else if (ru) {
          var dr = document.createElement("span"); dr.className = "dry";
          dr.textContent = ru === "definitive" ? "rupture d\u00e9finitive" : "rupture";
          line.appendChild(dr);
        } else {
          var np = document.createElement("span"); np.className = "np"; np.textContent = "Non communiqu\u00e9";
          line.appendChild(np);
        }
        list.appendChild(line);
      });
      $("pprice").hidden = false;
    },
    closeFuelPrices() { this.$("pprice").hidden = true; },
    nearestFuel(stations, lat, lon) {
      var best = null, bd = 500;
      (stations || []).forEach((s) => { var d = gpsDist([s.lon, s.lat], [lon, lat]); if (d < bd) { bd = d; best = s; } });
      return best;
    },
    pickAlt(a) {
      if (!a || !a.route) return;
      var R = this.route;
      this.alts = (this.alts || []).filter((x) => x !== a && !x.parsed);
      if (R && R.source === "tomtom" && R.coords && R.coords.length > 1) {
        this.alts = this.alts.concat([{ label: "En cours", types: (this.tripAvoid || []).slice(), parsed: true,
          route: { coords: R.coords, steps: R.steps, duration: R.duration, jams: R.jams || [], delay: R.delay || 0,
            limits: R.limits || [], lanes: R.lanes || [], tolls: R.tolls || [], ferries: R.ferries || [], lez: R.lez || [] } }]);
      }
      this.tripAvoid = a.types && a.types.length ? a.types : null;
      this.routeAt = performance.now();
      this.toast(a.route.lez && a.route.lez.length ? "Itinéraire changé · zone à faibles émissions sur le trajet" : "Itinéraire changé", 3000);
      if (a.parsed) {
        var r0 = a.route;
        this.useRoute(r0.coords, r0.steps, r0.duration, "tomtom",
          { jams: r0.jams || [], delay: r0.delay || 0, limits: r0.limits || [], lanes: r0.lanes || [], tolls: r0.tolls || [], ferries: r0.ferries || [] });
      } else this.useTomTom(a.route);
      this.drawAlts();
    },
    // The alternates again, from where the car is: every third 3-minute cycle
    // (9 min), so the free quota is spared — at once (`force`) when the driver
    // opens the whole trip, and rebuilt when they had gone (a stop reached).
    async refreshAlts(force) {
      var d = this.dest, from = this.pos;
      if (!d || !from || !this.trafficOn()) return;
      if (force) this.altCycle = 0;
      else { this.altCycle = (this.altCycle || 0) + 1; if (this.altCycle % 3) return; }
      if (!this.alts || !this.alts.length) {
        var mine = this.tripAvoid || [], has = (t) => mine.indexOf(t) >= 0;
        this.alts = [];
        // The other choice always exists: without, when the trip allows it;
        // with (tolls, motorways) when the trip avoids it — switching back stays possible.
        if (!has("motorways")) this.alts.push({ label: "Sans autoroute", types: mine.concat(["motorways"]) });
        else this.alts.push({ label: "Avec autoroute", types: mine.filter((t) => t !== "motorways") });
        if (!has("tollRoads")) this.alts.push({ label: "Sans péage", types: mine.concat(["tollRoads"]) });
        else this.alts.push({ label: "Avec péage", types: mine.filter((t) => t !== "tollRoads") });
      }
      if (!this.alts.length) return;
      var got = await Promise.all(this.alts.map((a) => this.askRoute(d, from, a.types || [], a.routeType)));
      if (this.dest !== d) return;
      // Kept, all of them: altWhy decides what the map shows — a fork that is
      // faster, cheaper (no toll) or keeps out of a ZFE; the rest stays unseen.
      got.forEach((r, i) => { if (this.alts[i]) this.alts[i].route = r && r.ok && r.route ? r.route : null; });
      this.drawAlts();
    },
    useTomTom(R0) {
      this.useRoute(R0.coords, R0.steps.map((x) => Object.assign(gpsTomTomStep(x), { loc: x.loc })), R0.duration, "tomtom",
        { jams: R0.jams || [], delay: R0.delay || 0, limits: R0.limits || [], lanes: R0.lanes || [], tolls: R0.tolls || [], tunnels: R0.tunnels || [], ferries: R0.ferries || [], lez: R0.lez || [] });
      // Debug: where the line comes from (Orbis, the map shown, or the classic routing).
      if (this.config.debug) this.message("tracé : " + (R0.geometry === "orbis" ? "TomTom Orbis (comme la carte)" : "TomTom classique"));
    },
    // A route's cost: its tolls (HERE's price, when a HERE key is set:
    // `toll_eur`) and its fuel (length × the car's L/100 × the gazole's price:
    // `fuel_price`, else the average of the stations around), and the total.
    // Unknown parts stay unknown: « péage ? », no figure invented.
    routeCost(R0) {
      if (!R0 || (R0.mode && R0.mode !== "car")) return null;
      var h = this._hass, num = (id) => { var e = id && h && h.states[id]; var v = e ? parseFloat(e.state) : NaN; return isFinite(v) && v > 0 ? v : null; };
      var l100 = num(this.config.consumption) || 6.5, price = num(this.config.fuel_price);
      if (price == null) {
        var ps = (this.fluxFuel || []).map((q) => (q.prices || {}).gazole).filter((v) => isFinite(v) && v > 0.5);
        if (ps.length) price = ps.reduce((a, b) => a + b, 0) / ps.length;
      }
      var litres = (R0.distance || 0) / 1000 * l100 / 100, fuel = price != null ? litres * price : null;
      var hasToll = !!(R0.tolls && R0.tolls.length), toll = R0.toll_eur != null ? Number(R0.toll_eur) : hasToll ? null : 0, approx = false;
      // No price from HERE (no key, the day's cap, no answer): an estimate
      // rather than a question mark — the toll stretches' length at the
      // French motorways' average for a car (about 0.10 € a km), marked « ≈ ».
      if (toll == null && R0.coords && R0.coords.length > 1) {
        var km = 0, n = R0.coords.length - 1;
        R0.tolls.forEach((sp) => { for (var i = Math.max(1, sp[0] + 1); i <= Math.min(n, sp[1]); i++) km += gpsDist(R0.coords[i - 1], R0.coords[i]) / 1000; });
        if (km > 0.5) { toll = Math.max(0.5, Math.round(km * 0.10 * 2) / 2); approx = true; }
      }
      return { litres: litres, price: price, fuel: fuel, toll: toll, approx: approx, total: fuel != null && toll != null ? fuel + toll : null };
    },
    // The weather along a route (HERE, nives.route_weather): a point about
    // every 40 km, each at the hour the car will pass it, and the arrival.
    // What troubles the driving becomes zones (rain, snow, ice, fog, storm,
    // wind) from half-way to the point before to half-way to the next.
    // `n`: how many points (12 at most); the answer is { zones, arrival }.
    async routeWeatherOf(R0, n) {
      if (!R0 || !R0.coords || R0.coords.length < 2 || !this._hass || !this._hass.callWS) return null;
      var cum = R0.cum, coords = R0.coords;
      if (!cum) { cum = [0]; for (var i = 1; i < coords.length; i++) cum.push(cum[i - 1] + gpsDist(coords[i - 1], coords[i])); }
      var total = cum[cum.length - 1], dur = R0.duration || total / 20, t0 = Date.now() / 1000;
      var from = R0 === this.route ? this.along || 0 : 0, left = Math.max(0, total - from);
      var k = Math.max(2, Math.min(n || 12, Math.round(left / 40000) + 1)), pts = [], ds = [];
      for (var j = 0; j < k; j++) {
        var d = from + left * (k === 1 ? 1 : j / (k - 1)), m = 1;
        while (m < cum.length - 1 && cum[m] < d) m++;
        var p = coords[m];
        ds.push(d); pts.push([p[1], p[0], t0 + dur * Math.max(0, d - from) / Math.max(1, total)]);
      }
      var res;
      try { res = await this._hass.callWS({ type: "call_service", domain: "nives", service: "route_weather", return_response: true, service_data: { points: pts } }); }
      catch (e) { return null; }
      var r = res && res.response;
      if (!r || !r.enabled || !r.points) return null;
      var step = k > 1 ? left / (k - 1) : left, zones = [];
      r.points.forEach((q, i) => {
        var h = q.hazard; if (!h) return;
        var a = Math.max(from, ds[i] - step / 2), b = Math.min(total, ds[i] + step / 2), z = zones[zones.length - 1];
        var w = q.weather || {};
        if (z && z.kind === h.kind && a <= z.b + 1) { z.b = b; z.temp = Math.min(z.temp == null ? 99 : z.temp, w.temp == null ? 99 : w.temp); }
        else zones.push({ a: a, b: b, kind: h.kind, label: h.label, advice: h.advice, eta: q.eta, temp: w.temp, rain: w.rain_mm, vis: w.visibility_km, gust: w.gust_kmh || w.wind_kmh });
      });
      var last = r.points[r.points.length - 1];
      return { zones: zones, arrival: last && last.weather ? Object.assign({ eta: last.eta }, last.weather) : null, at: Date.now() };
    },
    // The guided route's: on a new route, then every 30 minutes; a zone
    // coming within 5 minutes is said once.
    async routeWeather(force) {
      var R = this.route;
      if (!R || this.wxBusy) return;
      if (!force && this.wxR === R && this.wxAt && Date.now() - this.wxAt < 1800000) return;
      this.wxBusy = true; this.wxR = R; this.wxAt = Date.now();
      try { var w = await this.routeWeatherOf(R, 12); if (w && this.route === R) this.wx = w; } finally { this.wxBusy = false; }
    },
    wxTick(along) {
      var W = this.wx; if (!W || this.wxR !== this.route) return;
      var v = Math.max(8, this.speedMps()), soon = Math.max(3000, v * 300);
      W.zones.forEach((z) => {
        var d = z.a - along, id = "wx" + z.kind + Math.round(z.a / 1000);
        if (d > 0 && d < soon && !this.spoken[id]) {
          this.spoken[id] = 9;
          this.toast(z.label + " dans " + gpsMetres(d) + " · " + z.advice, 8000);
          this.say(z.label + " dans " + gpsMetres(d).replace(" m", " mètres").replace(" km", " kilomètres") + ". " + z.advice.split(",")[0] + ".");
        }
      });
    },
    // Every way to choose from: the fastest, the shortest, without
    // motorways, without tolls, without the low-emission zones (the ZFE a
    // vignette may not enter) - the whole board, each time a destination is
    // set; those that are the same way are shown once. Not touched for 12 s:
    // the first one starts.
    async chooseRoute(d, from, keep) {
      // The panel forgets what was chosen before: everything is offered again
      // (except when the chips were just touched — `keep`). What the driver
      // chose for the trip under way lives in tripAvoid, the recalculations
      // keep it; the panel itself starts from a blank page.
      if (!keep) this.askAvoid = null;
      var mine = this.askAvoid || [], has = (t) => mine.indexOf(t) >= 0, car = this.byCar();
      var asks = [{ label: "Le plus rapide", types: mine }, { label: "Le plus court", types: mine, routeType: "shortest" }];
      if (!has("motorways")) asks.push({ label: "Sans autoroute", types: mine.concat(["motorways"]) });
      if (!has("tollRoads")) asks.push({ label: "Sans péage", types: mine.concat(["tollRoads"]) });
      if (!has("lowEmissionZones")) asks.push({ label: "Sans ZFE", types: mine.concat(["lowEmissionZones"]) });
      this.banner("mdi:map-search", "", "Calcul des itinéraires vers " + d.name + "…", "wait");
      var got;
      if (car) got = await Promise.all(asks.map((a) => this.askRoute(d, from, a.types, a.routeType)));
      else {
        // Other ways: one ask, its alternatives as the choices.
        var one = await this.askRoute(d, from, [], "fastest", 2), word = { transit: "Transports", pedestrian: "À pied", bicycle: "À vélo" }[this.travelMode];
        asks = []; got = [];
        ((one && one.ok && (one.routes || [one.route])) || []).forEach((R0) => {
          asks.push({ label: gpsLegsLabel(R0) || word, types: [] });
          got.push({ ok: true, route: R0 });
        });
        if (!got.length && one && one.error) this.banner("mdi:map-marker-question", "", one.error, "wait");
      }
      if (this.dest !== d) return true;
      var opts = [];
      got.forEach((r, i) => {
        if (!r || !r.ok || !r.route) return;
        var R0 = r.route;
        if (opts.some((o) => Math.abs(o.route.distance - R0.distance) < Math.max(200, R0.distance * 0.01) && Math.abs(o.route.duration - R0.duration) < 60)) return;
        opts.push({ label: asks[i].label, types: asks[i].types, routeType: asks[i].routeType, route: R0 });
      });
      if (!opts.length) return false;
      var pick = (o) => {
        clearTimeout(this.pickTimer);
        this.choiceClear();
        this.routeOpts = null;
        this.publishRoutes("");
        this.$("rpanel").hidden = true;
        this.alts = opts.filter((x) => x !== o);
        this.tripAvoid = o.types;
        this.routeAt = performance.now();
        this.useTomTom(o.route);
        this.drawAlts();
        if (o.route.lez && o.route.lez.length) this.toast("Zone à faibles émissions · vignette requise", 9000);
        try { this.tripGuide(o.route, d); } catch (e) { /* the trip without its guide */ }
      };
      if (opts.length === 1) { pick(opts[0]); return true; }
      // publish_routes: the choice offered on the head unit too (igor-guide-
      // card `routes`), « ms|min~dist~bouchons~libellé~péage~zfe;… »; its
      // answer comes back by route_choice (« ms|n »).
      this.routeOpts = { opts: opts, pick: pick };
      try { this.choiceDraw(opts, pick); } catch (e) { /* the list alone */ }
      // « min~dist~bouchons~libellé~péage~zfe~péage€~total€~estimé~météo » (the weather once HERE answered).
      var routesAt = Date.now(), routesText = () => routesAt + "|" + opts.map((o) => {
        var R0 = o.route;
        var C = this.routeCost(R0);
        return [Math.round(R0.duration / 60), gpsMetres(R0.distance), R0.delay >= 60 ? Math.round(R0.delay / 60) : 0, String(o.label).replace(/[~;|]/g, " "), R0.tolls && R0.tolls.length ? 1 : 0, R0.lez && R0.lez.length ? 1 : 0,
          C && C.toll != null ? C.toll.toFixed(2) : "", C && C.total != null ? C.total.toFixed(2) : "", C && C.approx ? 1 : 0, String(o.wxShort || "").replace(/[~;|]/g, " ").slice(0, 34)].join("~");
      }).join(";");
      if (car) this.publishRoutes(routesText());
      var $ = this.$, list = $("rlist");
      list.innerHTML = "";
      $("rtitle").textContent = "vers " + d.name;
      var COL = ["#3b8cff", "#b48ce0", "#5cc28f", "#e5823b", "#d9a441"];
      opts.forEach((o, i) => {
        var R0 = o.route, b = document.createElement("button");
        b.type = "button"; b.className = "ropt" + (i ? "" : " sel");
        var dot = document.createElement("span"); dot.className = "dot"; dot.style.background = COL[i]; b.appendChild(dot);
        var mid = document.createElement("div"), mins = Math.round(R0.duration / 60);
        if (R0.lez && R0.lez.length) { var z = document.createElement("span"); z.className = "lez"; z.textContent = "ZFE"; mid.appendChild(z); }
        if (R0.tolls && R0.tolls.length) { var e = document.createElement("span"); e.className = "eur"; e.textContent = "€"; mid.appendChild(e); }
        var t = document.createElement("b"); t.textContent = mins >= 60 ? Math.floor(mins / 60) + " h " + String(mins % 60).padStart(2, "0") : mins + " min"; mid.appendChild(t);
        var sm = document.createElement("small"); sm.textContent = o.label + (R0.ferries && R0.ferries.length ? " · ferry" : ""); mid.appendChild(sm);
        b.appendChild(mid);
        var r = document.createElement("div"); r.className = "r";
        r.appendChild(document.createTextNode(gpsMetres(R0.distance)));
        var tr = document.createElement("small"); var ride = (R0.legs || []).filter((l) => l.mode !== "pedestrian")[0]; tr.textContent = !car ? (ride && ride.dep ? "départ " + ride.dep : "") : R0.delay >= 60 ? "+" + Math.round(R0.delay / 60) + " min de bouchons" : "fluide"; tr.style.color = R0.delay >= 60 ? "#f08c1a" : "#5cc28f"; r.appendChild(tr);
        b.appendChild(r);
        // The cost under the time: tolls + gazole = total (and the gap to the first).
        var C = this.routeCost(R0), C0 = this.routeCost(opts[0].route), eur = (v) => v.toFixed(2).replace(".", ",") + " €";
        if (C && (C.toll != null || C.fuel != null)) {
          var cs = document.createElement("span"); cs.className = "cost";
          var parts = [];
          parts.push(C.toll == null ? "avec péage" : C.toll ? "péage " + (C.approx ? "≈ " : "") + eur(C.toll) : "sans péage");
          if (C.fuel != null) parts.push("gazole " + eur(C.fuel));
          cs.innerHTML = "";
          var em = document.createElement("em"); em.textContent = parts[0]; cs.appendChild(em);
          if (parts[1]) cs.appendChild(document.createTextNode(" + " + parts[1]));
          if (C.total != null) {
            cs.appendChild(document.createTextNode(" = "));
            var st = document.createElement("strong"); st.textContent = (C.approx ? "≈ " : "") + eur(C.total); cs.appendChild(st);
            if (i && C0 && C0.total != null && Math.abs(C.total - C0.total) >= 0.5) cs.appendChild(document.createTextNode(" (" + (C.total < C0.total ? "−" : "+") + eur(Math.abs(C.total - C0.total)) + ")"));
          }
          mid.appendChild(cs);
        }
        // The weather on the way (filled when HERE answers).
        o.wxEl = document.createElement("span"); o.wxEl.className = "wxl"; mid.appendChild(o.wxEl);
        b.addEventListener("click", () => pick(o));
        list.appendChild(b);
      });
      // Each choice's worst weather on the way and the arrival's (HERE, 5 points a route).
      var WORST = ["storm", "snow", "ice", "fog", "rain", "wind"];
      opts.forEach((o) => this.routeWeatherOf(o.route, 5).then((w) => {
        if (!w || !o.wxEl) return;
        var z = w.zones.slice().sort((a, b) => WORST.indexOf(a.kind) - WORST.indexOf(b.kind))[0], a = w.arrival, parts = [];
        if (z) parts.push(z.label + " sur " + gpsMetres(z.b - z.a) + (z.eta ? " vers " + hhmm(new Date(z.eta * 1000)) : ""));
        if (a) parts.push("arrivée " + (a.temp != null ? Math.round(a.temp) + " °C" : "") + (a.text ? " " + String(a.text).toLowerCase() : ""));
        o.wxEl.textContent = parts.join(" · ");
        o.wxZones = w.zones;
        if (this.choice && this.choice.opts === opts) this.choiceMarks();
        o.wxEl.classList.toggle("bad", !!z);
        // The head unit's choice gets it too (while the choice stands).
        o.wxShort = (z ? z.label + (z.eta ? " " + hhmm(new Date(z.eta * 1000)) : "") : "") + (a && a.temp != null ? (z ? " · " : "") + "arr. " + Math.round(a.temp) + " °C" : "");
        if (this.routeOpts && this.routeOpts.opts === opts) this.publishRoutes(routesText());
      }));
      // What to keep off, for this trip and the next ones.
      var chips = $("rchips");
      chips.innerHTML = "";
      chips.hidden = !car;
      [["motorways", "Éviter autoroutes"], ["tollRoads", "Éviter péages"], ["ferries", "Éviter ferries"], ["lowEmissionZones", "Éviter ZFE"]].forEach((c) => {
        var b = document.createElement("button"); b.type = "button"; b.textContent = c[1]; b.className = has(c[0]) ? "on" : "";
        b.addEventListener("click", () => {
          var cur = (this.askAvoid || []).slice(), k = cur.indexOf(c[0]);
          if (k >= 0) cur.splice(k, 1); else cur.push(c[0]);
          this.askAvoid = cur;
          clearTimeout(this.pickTimer);
          this.chooseRoute(d, this.pos || from, true);
        });
        chips.appendChild(b);
      });
      $("fpanel").hidden = true;
      $("rpanel").hidden = false;
      clearTimeout(this.pickTimer);
      this.pickTimer = setTimeout(() => { if (!$("rpanel").hidden) pick(opts[0]); }, this.config.publish_routes ? 25000 : 12000);
      return true;
    },
    // publish_ahead: input_text.x — what the road holds ahead, for the head
    // unit's igor-drive-card: « ms|guidé|reste_m|radar|événements ».
    //   radar: « distance~limite~nature~sans_vitesse » (the one within reach), or empty;
    //   événements: up to 6 « type~distance~libellé » (c camera, f fuel, p toll, j jam
    //   « j~distance~libellé~longueur~1|2 »), « ; »-separated.
    // Written when it changes (the radar at once), at most every 2 s, and at
    // least every 8 s: its time is also the map's heartbeat.
    // Day or night: the SDK's light driving style by day, the dark one by
    // night (its windows lit), after Home Assistant's sun (sun.sun), else
    // the clock. `sdk_theme: day | night` holds one; `sdk_style:` sets it.
    // Smooth before beautiful: the frames are counted; under 24 a second for
    // 4 s while the map moves, the scene is lightened a step — first what costs
    // much and shows little (the buildings' shadows and reflections, the trees,
    // the textures), the sharpness last of all and never below 1.5
    // device pixels: a blurred map was worse than a plainer one. `fluid: false`: never.
    fluidWatch(map) {
      if (this.config.fluid === false || this.fluidOn) return;
      this.fluidOn = true;
      var frames = 0, slow = 0, last = performance.now(), step = 0;
      var steps = [
        // The trees first: the heaviest of all (enough to stop a phone).
        ["arbres des bois retirés", () => { if (this.ttSurf && this.ttSurf.updateConfig) this.ttSurf.updateConfig({ trees: { visible: false } }); }],
        ["ombres et reflets retirés", () => { if (this.tt3d && this.tt3d.updateConfig) this.tt3d.updateConfig({ shadows: { visible: false }, reflections: { intensity: 0 } }); }],
        ["textures retirées", () => { if (this.ttSurf && this.ttSurf.remove) { try { this.ttSurf.remove(); } catch (e) { /* kept */ } this.ttSurf = null; } }],
        ["netteté un peu réduite", () => { var d = window.devicePixelRatio || 1; if (map.setPixelRatio && d > 1.5) { map.setPixelRatio(Math.max(1.5, Math.min(d, 2) * 0.8)); this.pxNow = null; } }]
      ];
      var loop = (now) => {
        if (this.map !== map) return;
        frames++;
        if (now - last >= 1000) {
          var fps = frames * 1000 / (now - last), moving = map.isMoving && map.isMoving() || this.follow && this.speedMps && this.speedMps() > 1;
          frames = 0; last = now;
          if (moving && !document.hidden && fps < 24) slow++; else slow = Math.max(0, slow - 1);
          if (slow >= 4 && step < steps.length && !(this.look && !Number(this.look.fl))) {
            slow = -4;
            try { steps[step][1](); } catch (e) { /* next step */ }
            this.fluidSteps = steps.slice(0, step + 1).map((x) => x[0]);
            if (this.config.debug) this.message("fluidité : " + this.fluidSteps.join(", ") + " (" + Math.round(fps) + " images/s)");
            step++;
          }
        }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    },
    sdkStyleNow() {
      var c = this.config;
      if (c.sdk_style) return c.sdk_style;
      var L = this.look || {}, th = L.dn || c.sdk_theme || "auto", sun = this._hass && this._hass.states["sun.sun"], h = new Date().getHours();
      // As a car's GPS: night as soon as the sun gets low, before it sets —
      // its height over the horizon (sun.sun's `elevation`) under
      // `night_elevation` (3° by default), day again a degree above it (no
      // back and forth right at the threshold).
      var el = sun ? Number(sun.attributes && sun.attributes.elevation) : NaN, lim = L.ne != null ? Number(L.ne) : c.night_elevation != null ? Number(c.night_elevation) : 3;
      var wasNight = this.ttStyle === "streetDarkDriving";
      var auto = isFinite(el) ? (wasNight ? el < lim + 1 : el < lim) : sun ? sun.state === "below_horizon" : h < 7 || h >= 20;
      var night = th === "night" || (th !== "day" && auto);
      return night ? "streetDarkDriving" : "streetLightDriving";
    },
    themeTick() {
      if (this.mapboxCfg && this.map) {
        var tm = Date.now();
        if (this.mbThemeAt && tm - this.mbThemeAt < 60000) return;
        this.mbThemeAt = tm;
        var pr = this.mapboxPreset();
        try {
          var cl = this.$("card").classList;
          cl.toggle("day", pr === "day" || pr === "dawn"); cl.add("mbx");
          ["dawn", "day", "dusk", "night"].forEach((x) => cl.toggle("lp-" + x, x === pr));
          if (this.m3win && this.m3win.isConnected) map3dTint(this.m3win, this);
        } catch (e) { /* no card */ }
        if (pr !== this.mbPreset) { this.mbPreset = pr; try { this.map.setConfigProperty("basemap", "lightPreset", pr); } catch (e) { /* a style without it */ } }
        return;
      }
      if (this.spareOn && this.map) {
        var tn = Date.now();
        if (this.spareThemeAt && tn - this.spareThemeAt < 60000) return;
        this.spareThemeAt = tn;
        var th = this.sdkStyleNow().indexOf("Dark") >= 0 ? "nuit" : "jour";
        try { this.$("card").classList.toggle("day", th === "jour"); } catch (e) { /* no card */ }
        if (th !== this.spareTheme) { this.spareTheme = th; this.buildKept = null; this.tintKept = null; this.styleNow = this.styleUrl(); try { this.map.setStyle(this.styleNow, { diff: false }); } catch (e) { /* next time */ } }
        return;
      }
      if (!this.tt || !this.map || this.themeBusy) return;
      var t = Date.now();
      if (this.themeAt && t - this.themeAt < 30000) return;
      this.themeAt = t;
      var want = this.sdkStyleNow();
      if (want === this.ttStyle) return;
      // The other style: the SDK carries its modules over; the route, the
      // trail and the trees come back with Igor's own style.load.
      this.ttStyle = want; this.themeBusy = true; this.tintSdkKey = null; this.tintKept = null; this.buildKept = null; this.tintMode = null;
      Promise.resolve().then(() => this.tt.setStyle(want)).catch(() => {}).then(() => { this.themeBusy = false; });
    },
    // Mapbox is the map of every GPS screen; TomTom's map, then Igor's own,
    // only stand in when Mapbox has no token or refuses (`mapbox: false` to opt out).
    // On Mapbox, the traffic of the whole map (« Trafic sur toute la carte »):
    // TomTom's flow (relayed by Home Assistant with its key), only where it
    // slows down; TomTom silent or refusing: Mapbox's own traffic instead.
    mbxTraffic(map, show) {
      var ids = ["igor-ttflow", "igor-mbxflow"];
      try {
        if (!show) { ids.forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); }); return; }
        var useMbx = !!this.ttFlowDown;
        if (!useMbx && !map.getLayer("igor-ttflow")) {
          if (map.getLayer("igor-mbxflow")) map.removeLayer("igor-mbxflow");
          if (!map.getSource("igor-ttflow")) map.addSource("igor-ttflow", { type: "vector", tiles: [window.location.origin + "/api/nives/tomtom/traffic/map/4/tile/flow/relative/{z}/{x}/{y}.pbf"], minzoom: 6, maxzoom: 18 });
          map.addLayer({ id: "igor-ttflow", type: "line", source: "igor-ttflow", "source-layer": "Traffic flow", slot: "middle",
            filter: ["any", ["==", ["get", "road_closure"], true], ["<", ["coalesce", ["get", "traffic_level"], 1], 0.85]],
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.5, 16, 5], "line-offset": ["interpolate", ["linear"], ["zoom"], 10, 1, 16, 3],
              "line-color": ["case", ["==", ["get", "road_closure"], true], "#8e1b1b", ["<", ["get", "traffic_level"], 0.35], "#e5323b", ["<", ["get", "traffic_level"], 0.6], "#f08c1a", "#f4c542"] } });
        }
        if (useMbx && !map.getLayer("igor-mbxflow")) {
          if (map.getLayer("igor-ttflow")) map.removeLayer("igor-ttflow");
          if (!map.getSource("igor-mbxflow")) map.addSource("igor-mbxflow", { type: "vector", url: "mapbox://mapbox.mapbox-traffic-v1" });
          map.addLayer({ id: "igor-mbxflow", type: "line", source: "igor-mbxflow", "source-layer": "traffic", slot: "middle", filter: ["in", ["get", "congestion"], ["literal", ["moderate", "heavy", "severe"]]],
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.5, 16, 5], "line-offset": ["interpolate", ["linear"], ["zoom"], 10, 1, 16, 3],
              "line-color": ["match", ["get", "congestion"], "moderate", "#f4c542", "heavy", "#f08c1a", "#e5323b"] } });
        }
      } catch (e) { /* the route's own jams still show */ }
    },
    // The look on Mapbox: Mapbox's own (its places, street names, font), or
    // « Igor Signature » (Igor's pins, Rubik, no street names). `map_look`
    // in the card, or « Style de la carte » in the settings.
    mbIgor() { var L = this.look || {}, v = L.mb != null ? L.mb : this.config.map_look; return v === "igor"; },
    mbLookApply() {
      var map = this.map;
      if (!this.mapboxCfg || !map || !map.setConfigProperty) return;
      var ig = this.mbIgor(), poi = !ig && this.placesOn() && this.famAll(), font = this.mbFontName(), roads = this.mbRoadsNow();
      var key = ig + "|" + poi + "|" + font + "|" + roads;
      if (key === this.mbLookKept) return;
      this.mbLookKept = key;
      [["showPointOfInterestLabels", poi], ["showRoadLabels", roads], ["showTransitLabels", false]].forEach((x) => { try { map.setConfigProperty("basemap", x[0], x[1]); } catch (e) { /* a style without it */ } });
      // The map's font: one of Mapbox Standard's own (DIN Pro by default).
      if (font !== this.mbFont) { try { map.setConfigProperty("basemap", "font", font); this.mbFont = font; } catch (e) { /* older style */ } }
    },
    // « Police de la carte »: Mapbox's DIN Pro, Igor's Barlow (the one of
    // Igor's own map, condensed and sharp), or Rubik. Igor Signature: Barlow
    // unless chosen otherwise.
    mbFontName() {
      var L = this.look || {}, f = L.mf || this.config.map_font || (this.mbIgor() ? "barlow" : "din");
      return { din: "DIN Pro", barlow: "Barlow", rubik: "Rubik" }[f] || "DIN Pro";
    },
    // « Noms des rues »: de près (only zoomed in, where they help — not
    // across the whole town seen from afar), or always.
    mbRoadsNow() {
      var L = this.look || {}, m = L.rn || this.config.road_names || "pres";
      if (m === "toujours" || !this.map || this.arOn) return true;
      var z = this.map.getZoom(), was = this.mbRoadsOn !== false;
      this.mbRoadsOn = was ? z >= 14.6 : z >= 15.2;
      return this.mbRoadsOn;
    },
    // Is Mapbox drawing anything? A style of one's own (Igor's options) that
    // is empty, unpublished or gone leaves the bare globe — Mapbox Standard
    // then, said once. Mapbox's refusals (key, address, quota) are shown,
    // never silent: a blank map that says why.
    mbHealth(map, cfg) {
      var seen = { ok: 0, bad: 0, last: "" }, done = false;
      map.on("data", (e) => { if (e && e.tile) seen.ok++; });
      map.on("error", (e) => {
        var er = (e && e.error) || {}, u = String(er.url || "");
        if (!/api\.mapbox\.com/.test(u) && !/style|import|not found/i.test(String(er.message || ""))) return;
        seen.bad++;
        seen.last = (er.status ? "réponse " + er.status : String(er.message || "erreur")).slice(0, 90) + (/\/styles\//.test(u) ? " (style)" : /\.pbf|\.mvt|vector/.test(u) ? " (tuiles)" : "");
      });
      var check = () => {
        if (done || this.map !== map) return;
        done = true;
        var order = map.style && map.style.order;
        if (!Array.isArray(order)) return;
        var IG = /^(igor|route|trail|man|alt|incidents|pois)/;
        var drawn = order.filter((id) => id.indexOf("\u001f") >= 0).length + ((map.getStyle() || {}).layers || []).filter((l) => !IG.test(l.id)).length;
        if (!drawn && cfg.style !== GPS_MBX_STD && !this.mbStdOnly) {
          this.mbStdOnly = true;
          this.toast("Votre style Mapbox (options d'Igor) n'affiche rien" + (seen.last ? " · " + seen.last : "") + " : Mapbox Standard à la place", 10000);
          setTimeout(() => this.restartMap(), 0);
          return;
        }
        if (!drawn || (!seen.ok && seen.bad)) this.message("Mapbox n'affiche rien" + (seen.last ? " · " + seen.last : "") + " — vérifiez la clé Mapbox (options d'Igor) et ses adresses autorisées.");
      };
      map.once("idle", () => setTimeout(check, 1500));
      setTimeout(check, 20000);
    },
    // ----- Diagnostics of the Mapbox map (long press on « Carte », or `debug: true`) -----
    mbDiagWatch(map, cfg) {
      var D = this.mbD = { t0: Date.now(), ev: {}, src: {}, err: [], lost: 0, styleUrl: String(cfg.style || ""), firstIdle: null, firstLoad: null, styleLoad: null, hand: [] };
      var count = (k) => { D.ev[k] = (D.ev[k] || 0) + 1; };
      ["styledata", "sourcedata", "data", "dataloading", "idle", "load", "style.load", "render", "error", "webglcontextlost", "webglcontextrestored"].forEach((k) => map.on(k, () => count(k)));
      map.on("load", () => { D.firstLoad = D.firstLoad || Date.now() - D.t0; });
      map.on("style.load", () => { D.styleLoad = D.styleLoad || Date.now() - D.t0; });
      map.on("idle", () => { D.firstIdle = D.firstIdle || Date.now() - D.t0; });
      map.on("sourcedata", (e) => { if (!e || !e.sourceId) return; var x = D.src[e.sourceId] = D.src[e.sourceId] || { ok: 0, bad: 0 }; if (e.tile) x.ok++; });
      map.on("error", (e) => {
        var er = (e && e.error) || {}, u = String(er.url || "").replace(/access_token=[^&]+/, "access_token=…");
        if (e && e.sourceId) { var x = D.src[e.sourceId] = D.src[e.sourceId] || { ok: 0, bad: 0 }; x.bad++; }
        D.err.push((er.status ? er.status + " " : "") + String(er.message || er || "?").slice(0, 120) + (u ? " · " + u.replace(/^https?:\/\//, "").slice(0, 90) : ""));
        if (D.err.length > 12) D.err.shift();
      });
      try { map.getCanvas().addEventListener("webglcontextlost", () => { D.lost++; }); } catch (e) { /* */ }
      if (this.config.debug) setTimeout(() => { if (this.map === map && !this.diagEl) this.mbDiagToggle(); }, 12000);
    },
    mbDiagText() {
      var map = this.map, D = this.mbD || {}, L = [];
      var add = (k, v) => L.push(k + " : " + v);
      add("Igor", GPS_CARD_VERSION + " · moteur " + (this.mapboxCfg ? "Mapbox " + ((window.mapboxgl && window.mapboxgl.version) || "?") : "MapLibre/TomTom") + (this.mapboxOff ? " (Mapbox coupé)" : "") + (this.mbStdOnly ? " (repli Standard)" : ""));
      if (!map) { add("carte", "aucune"); return L.join("\n"); }
      add("style", (D.styleUrl || "?").replace(/access_token=[^&]+/, "…") + (this.mapboxCfg && this.mapboxCfg.style !== D.styleUrl ? " → " + this.mapboxCfg.style : ""));
      var ord = [], imp = 0;
      try { ord = (map.style && map.style.order) || []; imp = ord.filter((id) => id.indexOf("\u001f") >= 0).length; } catch (e) { /* */ }
      var rootN = "?"; try { rootN = ((map.getStyle() || {}).layers || []).length; } catch (e) { /* loading */ }
      add("couches", ord.length + " dont " + imp + " de Mapbox (import) · racine " + rootN);
      try { add("chargé", "style " + map.isStyleLoaded() + " · carte " + map.loaded() + " · tuiles " + (map.areTilesLoaded ? map.areTilesLoaded() : "?")); } catch (e) { add("chargé", "? " + e.message); }
      add("délais", "style.load " + D.styleLoad + " ms · load " + D.firstLoad + " ms · idle " + D.firstIdle + " ms");
      add("évènements", Object.keys(D.ev || {}).map((k) => k + " " + D.ev[k]).join(" · "));
      try {
        var c = map.getCanvas(), r = c.getBoundingClientRect();
        add("canevas", c.width + "×" + c.height + " px pour " + Math.round(r.width) + "×" + Math.round(r.height) + " · " + this.$("map").querySelectorAll("canvas").length + " canevas · contexte perdu " + (D.lost || 0) + " fois");
      } catch (e) { /* */ }
      try {
        var ce = map.getCenter(), pd = map.getPadding ? map.getPadding() : {};
        add("caméra", ce.lng.toFixed(5) + ", " + ce.lat.toFixed(5) + " · zoom " + map.getZoom().toFixed(2) + " · incl. " + map.getPitch().toFixed(0) + "° · cap " + map.getBearing().toFixed(0) + "° · marges " + [pd.top, pd.right, pd.bottom, pd.left].map((v) => Math.round(v || 0)).join("/"));
      } catch (e) { add("caméra", "? " + e.message); }
      try { var pj = map.getProjection && map.getProjection(); add("projection", (pj && pj.name) || "?"); } catch (e) { /* */ }
      try { add("lumière", map.getConfigProperty ? map.getConfigProperty("basemap", "lightPreset") : this.mbPreset); } catch (e) { /* */ }
      add("sources", Object.keys(D.src || {}).map((k) => k + " " + D.src[k].ok + "✓" + (D.src[k].bad ? " " + D.src[k].bad + "✗" : "")).join(" · ") || "aucune donnée");
      add("erreurs", (D.err || []).length ? "\n  " + D.err.join("\n  ") : "aucune");
      L.push(""); L.push(this.mbDiagServices());
      return L.join("\n");
    },
    // The services of Igor's map: keys set (never their value), each one's
    // last word (Igor's server), and this phone's own: position, sensors.
    mbDiagServices() {
      var L = ["POSITION ET CAPTEURS"], add = (k, v) => L.push(k + " : " + v), S = this.sens;
      var ago = (t) => { var s0 = Math.round((Date.now() - t) / 1000); return s0 < 90 ? s0 + " s" : s0 < 5400 ? Math.round(s0 / 60) + " min" : Math.round(s0 / 3600) + " h"; };
      add("position", this.localLive() ? "GPS du téléphone en direct (±" + Math.round(this.accuracy || 0) + " m, " + ago(this.livePosAt || Date.now()) + ")" : this.geoOff ? "GPS du téléphone refusé ou indisponible → traceur " + this.config.entity : this.phoneGps() ? "GPS du téléphone en attente → traceur " + this.config.entity : "traceur " + this.config.entity);
      add("GPS du téléphone", this.geoOff ? "refusé (" + ((this.geoErr && this.geoErr.msg) || "pas d'autorisation ou pas de https") + ")" : (this.geoWatch != null ? "suivi actif" : "arrêté") +
        (this.livePosAt ? " · dernière position il y a " + ago(this.livePosAt) : " · aucune position reçue") + " · relances " + (this.geoRestarts || 0) +
        (this.geoErr ? " · dernière erreur " + ({ 1: "autorisation refusée", 2: "position indisponible", 3: "délai dépassé" }[this.geoErr.code] || this.geoErr.code) + " il y a " + ago(this.geoErr.at) : "") +
        " · écran " + (this.wakeLock ? "maintenu allumé" : navigator.wakeLock ? "non maintenu" + (this.wakeErr ? " (" + this.wakeErr + ")" : "") : "(maintien non disponible)"));
      add("micro d'Igor", this.sttOff ? "refusé → reconnaissance du navigateur ou question écrite" : this.sttErr ? "dernière erreur : " + this.sttErr : (navigator.mediaDevices ? "enregistré par la page, écrit par Igor" : "non disponible"));
      add("application Home Assistant", this.appMode ? (this.appInfo && this.appInfo.ok ? "haute précision demandée via " + this.appInfo.notify + " · suivi " + (this.appTracker || "?") + (this.appFresh() ? " (position fraîche)" : " (en attente d'une position)") : "erreur : " + (this.appErr || "?")) : this.inHaApp() ? "page de l'application (position par l'application)" : "non utilisée (navigateur)");
      add("maison", this.homeHere ? "présence détectée, maison en surbrillance" : "non (" + this.presenceIds().length + " détecteur(s) de présence suivis)");
      add("capteurs", !this.sensOn ? "éteints" : "activité " + ((S && S.activity) || "?") + " · pas " + ((S && S.steps) || 0) + " · boussole " + (this.sensCompass() != null ? Math.round(this.sensCompass()) + "°" : "muette") +
        " · gyroscope " + (S && S.gyroAt && performance.now() - S.gyroAt < 2000 ? "actif" + (this.config.display_only ? ", sens " + (S.sign ? "appris" : "en apprentissage (" + (S.signVotes || 0) + "/3)") : "") : "muet"));
      add("envoi à Home Assistant", this.pubPos ? "device_tracker.igor_telephone il y a " + ago(this.pubPos.t) : "pas encore");
      var V = this.svcDiag;
      L.push(""); L.push("SERVICES D'IGOR");
      if (!V) { L.push("(lecture…)"); return L.join("\n"); }
      if (V.error) { L.push("serveur d'Igor : " + V.error); return L.join("\n"); }
      var K = V.keys || {}, names = { mapbox: "Mapbox", tomtom: "TomTom", here: "HERE", foursquare: "Foursquare", tavily: "Tavily", prim: "PRIM (Île-de-France)", sncf: "SNCF", nextcloud: "Nextcloud" };
      add("clés", Object.keys(names).map((k) => names[k] + " " + (K[k] ? "✓" : "—")).join(" · "));
      add("agendas", (V.calendars || 0) + " entité(s) calendar");
      var labels = { foursquare: "Foursquare", tavily: "Tavily", prim: "PRIM", sncf: "SNCF", ign: "Altitudes IGN", nextcloud: "Nextcloud", agendas: "Partir à l'heure", radars_stations: "Radars et stations", lignes: "Lignes de transport (Overpass)", micro: "Micro (transcription d'Igor)", application: "Application Home Assistant (haute précision)" };
      var Sv = V.services || {}, any = false;
      Object.keys(labels).forEach((k) => {
        var e = Sv[k];
        if (!e) { if (K[k] || k === "agendas" || k === "lignes") add(labels[k], "pas encore appelé"); return; }
        any = true;
        add(labels[k], (e.ok ? "✓ " : "✗ ") + e.detail + " · il y a " + ago(e.at * 1000) + " · " + e.calls + " appel(s)" + (e.fails ? ", " + e.fails + " échec(s)" : ""));
      });
      if (!any) L.push("(aucun service appelé depuis le démarrage de Home Assistant)");
      return L.join("\n");
    },
    mbDiagFetch() {
      if (!this._hass || !this._hass.callApi) return;
      this._hass.callApi("GET", "nives/map/diag").then((r) => { this.svcDiag = r; }).catch((e) => { this.svcDiag = { error: "pas de réponse (" + ((e && (e.status_code || e.message)) || "?") + ") : Igor à mettre à jour ?" }; });
    },
    mbDiagToggle() {
      if (this.diagEl) { clearInterval(this.diagTick); this.diagEl.remove(); this.diagEl = null; return; }
      var d = this.diagEl = document.createElement("div");
      d.style.cssText = "position:absolute;z-index:9;left:8px;right:8px;top:calc(70px + env(safe-area-inset-top,0px));max-height:62%;overflow:auto;background:rgba(6,10,20,.94);color:#dfe8ff;border:1px solid #33466d;border-radius:12px;padding:10px 12px;font:11.5px/1.45 monospace;white-space:pre-wrap;word-break:break-all;pointer-events:auto";
      var pre = document.createElement("div"), bar = document.createElement("div");
      bar.style.cssText = "display:flex;gap:8px;margin-top:10px;flex-wrap:wrap";
      var mk = (t, fn) => { var b = document.createElement("button"); b.textContent = t; b.style.cssText = "flex:1;min-height:40px;border-radius:8px;border:1px solid #33466d;background:#1f2c4b;color:#e3eaff;font:inherit;font-size:13px"; b.addEventListener("click", fn); bar.appendChild(b); };
      mk("Carte Mapbox seule", () => this.mbBare());
      mk("Copier", () => { try { navigator.clipboard.writeText(this.mbDiagText()); this.toast("Diagnostic copié", 2500); } catch (e) { /* */ } });
      mk("Fermer", () => this.mbDiagToggle());
      d.appendChild(pre); d.appendChild(bar);
      this.$("card").appendChild(d);
      var n = 0, upd = () => { if (n++ % 3 === 0) this.mbDiagFetch(); pre.textContent = "DIAGNOSTIC DE LA CARTE\n" + this.mbDiagText(); };
      upd(); this.diagTick = setInterval(upd, 2000);
    },
    // The test: Mapbox alone in the same place — as the Mapbox test card
    // makes it (no Igor layer, no request rewriting). Drawn: Igor's
    // additions are at fault; blank too: this screen or Mapbox itself.
    mbBare() {
      var mb = window.mapboxgl, cfg = this.mapboxCfg;
      if (!mb || !cfg) { this.toast("Pas de Mapbox chargé", 3000); return; }
      cancelAnimationFrame(this.raf); this.raf = null;
      try { if (this.marker) this.marker.remove(); if (this.map) this.map.remove(); } catch (e) { /* */ }
      this.map = null; this.loading = true;  // the card leaves the screen alone until reloaded
      var p = this.pos || [2.35, 48.86];
      var map = this.map = new mb.Map({ container: this.$("map"), accessToken: cfg.token, style: GPS_MBX_STD, center: p, zoom: 15, pitch: 50, maxPitch: 85, antialias: true, config: { basemap: { lightPreset: this.mapboxPreset() } } });
      this.mbDiagWatch(map, { style: GPS_MBX_STD });
      this.toast("Carte Mapbox seule (comme la carte de test) · rouvrez la page pour revenir", 8000);
    },
    // ----- Layers (« Lieux » → Calques): trails, relief, public transport -----
    calquesGet() {
      if (!this.calques) { try { this.calques = JSON.parse(localStorage.getItem("igor-calques") || "{}") || {}; } catch (e) { this.calques = {}; } }
      return this.calques;
    },
    calqueSet(k, on) {
      if (k === "trails") {
        this.trailsOn = on;
        try { localStorage.setItem("igor-trails", on ? "1" : "0"); } catch (e) { /* this time only */ }
        try { this.hikeLayers(this.map); if (this.hikeRedraw) this.hikeRedraw(); } catch (e) { /* no map yet */ }
        return;
      }
      var C = this.calquesGet(); C[k] = !!on;
      try { localStorage.setItem("igor-calques", JSON.stringify(C)); } catch (e) { /* this time only */ }
      this.calquesApply();
    },
    calquesApply() {
      var map = this.map, C = this.calquesGet();
      try { if (map && (C.souvenirs || this.souvOn)) this.souvenirsLayer(map, !!C.souvenirs); } catch (e) { console.warn("igor-gps-card: souvenirs", e); }
      if (!map || !this.mapboxCfg || !map.getStyle) return;
      try { this.reliefLayers(map, !!C.relief); } catch (e) { console.warn("igor-gps-card: relief", e); }
      try { this.transitLayers(map, !!C.transit); } catch (e) { console.warn("igor-gps-card: transports", e); }
      try { this.stopsLayer(map); } catch (e) { console.warn("igor-gps-card: arrêts", e); }
      try { this.tlLayers(map); this.tlVisible(); this.tlRebuild(); this.tlTick(); } catch (e) { console.warn("igor-gps-card: lignes", e); }
      try { this.ignLayer(map, !!C.ign); } catch (e) { console.warn("igor-gps-card: IGN", e); }
    },
    // The IGN's plan (Géoplateforme's WMTS, free, no key): over Mapbox's
    // ground and roads, under its names and Igor's own drawing.
    ignLayer(map, on) {
      if (on && !map.getSource("igor-ign")) {
        map.addSource("igor-ign", { type: "raster", tileSize: 256, maxzoom: 19, attribution: "© IGN",
          tiles: ["https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png&TILEMATRIX={z}&TILECOL={x}&TILEROW={y}"] });
        map.addLayer({ id: "igor-ign", type: "raster", source: "igor-ign", slot: "middle", paint: { "raster-opacity": 0.92, "raster-emissive-strength": 1 } });
      }
      if (map.getLayer("igor-ign")) map.setLayoutProperty("igor-ign", "visibility", on ? "visible" : "none");
    },
    // Relief: Mapbox's elevation (the ground in 3D), its shading, and the
    // contour lines with their altitude every 50 m (every 10 m close up).
    reliefLayers(map, on) {
      var vis = on ? "visible" : "none";
      if (on && !map.getSource("igor-dem")) map.addSource("igor-dem", { type: "raster-dem", url: "mapbox://mapbox.mapbox-terrain-dem-v1", tileSize: 512, maxzoom: 14 });
      if (on && !map.getSource("igor-dem-hs")) map.addSource("igor-dem-hs", { type: "raster-dem", url: "mapbox://mapbox.mapbox-terrain-dem-v1", tileSize: 512, maxzoom: 14 });
      if (on && !map.getSource("igor-contours")) map.addSource("igor-contours", { type: "vector", url: "mapbox://mapbox.mapbox-terrain-v2" });
      if (map.setTerrain) map.setTerrain(on ? { source: "igor-dem", exaggeration: 1.3 } : null);
      if (on && !map.getLayer("igor-hillshade")) map.addLayer({ id: "igor-hillshade", type: "hillshade", source: "igor-dem-hs", slot: "bottom",
        paint: { "hillshade-exaggeration": 0.5, "hillshade-shadow-color": "#1b2236", "hillshade-highlight-color": "#ffffff", "hillshade-accent-color": "#3a4766" } });
      if (on && !map.getLayer("igor-contours")) {
        map.addLayer({ id: "igor-contours", type: "line", source: "igor-contours", "source-layer": "contour", minzoom: 11, slot: "middle",
          layout: { "line-join": "round" },
          paint: { "line-color": "#c9a46a", "line-opacity": ["case", ["==", ["%", ["get", "index"], 5], 0], 0.75, 0.35], "line-width": ["case", ["==", ["%", ["get", "index"], 5], 0], 1.3, 0.6] } });
        map.addLayer({ id: "igor-contour-alt", type: "symbol", source: "igor-contours", "source-layer": "contour", minzoom: 12.5, slot: "middle",
          filter: ["==", ["%", ["get", "index"], 5], 0],
          layout: { "symbol-placement": "line", "text-field": ["concat", ["to-string", ["get", "ele"]], " m"], "text-size": 11, "text-max-angle": 30 },
          paint: { "text-color": "#e6c78f", "text-halo-color": "#1b2236", "text-halo-width": 1.4 } });
      }
      ["igor-hillshade", "igor-contours", "igor-contour-alt"].forEach((id) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", vis); });
    },
    // Public transport: the lines (metro, RER and train, tram) and their
    // stops and stations, from Mapbox's streets, in Igor's pins.
    transitLayers(map, on) {
      var vis = on ? "visible" : "none";
      if (on && !map.getSource("igor-mbx")) map.addSource("igor-mbx", { type: "vector", url: "mapbox://mapbox.mapbox-streets-v8" });
      if (on && !map.getLayer("igor-transit-lines")) {
        var tcol = ["match", ["get", "type"], "subway", "#2f6fd6", ["tram", "light_rail"], "#9b59b6", "funicular", "#16a085", "#7d8796"];
        map.addLayer({ id: "igor-transit-lines", type: "line", source: "igor-mbx", "source-layer": "road", minzoom: 10, slot: "middle",
          filter: ["in", ["get", "class"], ["literal", ["major_rail", "minor_rail"]]],
          layout: { "line-join": "round", "line-cap": "round" },
          paint: { "line-color": tcol, "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.2, 15, 3.5, 18, 6], "line-opacity": ["case", ["==", ["get", "structure"], "tunnel"], 0.55, 0.9],
            "line-dasharray": ["case", ["==", ["get", "structure"], "tunnel"], ["literal", [2, 1.2]], ["literal", [1, 0]]] } });
      }
      if (map.getLayer("igor-transit-lines")) map.setLayoutProperty("igor-transit-lines", "visibility", vis);
    },
    // The stops and stations (metro, RER and train, tram; buses close up),
    // always there with the places — the layer « Transports » adds the lines.
    stopsLayer(map) {
      if (!map.getSource("igor-mbx")) map.addSource("igor-mbx", { type: "vector", url: "mapbox://mapbox.mapbox-streets-v8" });
      if (!map.getLayer("igor-transit-stops")) {
        var kind = ["match", ["get", "mode"], ["metro_rail"], "igl|transport|subway-variant", ["tram", "light_rail"], "igl|transport|tram", ["bus"], "igl|transport|bus", ["ferry"], "igl|transport|ferry", "igl|transport|train"];
        map.addLayer({ id: "igor-transit-stops", type: "symbol", source: "igor-mbx", "source-layer": "transit_stop_label", minzoom: 13,
          filter: ["all", ["!=", ["get", "stop_type"], "entrance"], ["any", ["!=", ["get", "mode"], "bus"], [">=", ["zoom"], 15]]],
          layout: { "icon-image": kind, "icon-size": ["interpolate", ["linear"], ["zoom"], 13, 0.8, 16, 1.1, 18, 1.35], "icon-anchor": "bottom", "icon-allow-overlap": false,
            "text-field": ["get", "name"], "text-size": 11.5, "text-anchor": "top", "text-optional": true, "symbol-sort-key": ["match", ["get", "mode"], "bus", 2, 1] },
          paint: { "text-color": "#e3eaff", "text-halo-color": "#111a2e", "text-halo-width": 1.4 } });
      }
      var on = this.placesOn() && this.placesFamilies().indexOf("transport") >= 0;
      map.setLayoutProperty("igor-transit-stops", "visibility", on ? "visible" : "none");
      try { this.tlVisible(); if (on) this.tlTick(); } catch (e) { /* the badges as they were */ }
    },
    // The setting's factor (null: shown as soon as known, as before).
    revealK() { var m = (this.look || {}).mv || this.config.turn_reveal || "tard"; return m === "avant" ? null : m === "tot" ? 1.5 : 1; },
    mbSee() { var L = this.look || {}, v = L.ro != null ? Number(L.ro) : 100; return isFinite(v) ? Math.max(0, Math.min(1, v / 100)) : 1; },
    // 100 %: the route, its arrows and the trails over Mapbox's 3D (always
    // seen, never in the buildings' shadows); less: among the buildings,
    // seen through them at that strength.
    mbSeeSlot() { return this.mbSee() >= 0.99 ? "top" : "middle"; },
    gl() { return this.mapboxCfg && window.mapboxgl ? window.mapboxgl : window.maplibregl; },
    wantMapbox() { return this.config.mapbox !== false; },
    // Mapbox's light: dawn, day, dusk or night, from the sun (Home Assistant's
    // sun.sun), or held by « Jour et nuit ».
    mapboxPreset() {
      var L = this.look || {}, sun = this._hass && this._hass.states["sun.sun"], a = (sun && sun.attributes) || {};
      var el = Number(a.elevation), rising = a.rising === true || (a.rising == null && new Date().getHours() < 12);
      if (!isFinite(el)) return sun && sun.state === "below_horizon" ? "night" : "day";
      return el < -6 ? "night" : el < 6 ? (rising ? "dawn" : "dusk") : "day";
    },
    // The Mapbox map: Mapbox Standard (or the style of Igor's options), its
    // 3D buildings and landmarks, its own place names; no street names nor
    // shops of its own (Igor's places, and a touch on a street, say them).
    // Igor's lines go into its « middle » slot (inside the 3D), its pins on top.
    mapboxMap(p) {
      var mb = window.mapboxgl, cfg = this.mapboxCfg;
      var map = new mb.Map({
        container: this.$("map"), accessToken: cfg.token, style: cfg.style, center: p, zoom: this.config.zoom, pitch: this.config.pitch,
        bearing: this.headingUp ? this.heading : 0, attributionControl: false, logoPosition: "top-left", antialias: this.antialiasOn(), maxPitch: 80,
        config: { basemap: { lightPreset: (this.mbPreset = this.mapboxPreset()), show3dObjects: true, show3dTrees: true, show3dLandmarks: true, show3dBuildings: true, showPlaceLabels: true, showRoadLabels: true,
          showPointOfInterestLabels: !this.mbIgor() && this.placesOn(), showTransitLabels: false, showPedestrianRoads: true } },
        transformRequest: (url) => this.mapRequest(url) || { url: url }
      });
      // `hide_attribution: true` (the owner's choice, at their own risk under
      // Mapbox's terms): no logo, no credits on the map.
      if (this.config.hide_attribution) {
        if (!this.root.querySelector("style[data-mbx-marks]")) { var sm = document.createElement("style"); sm.setAttribute("data-mbx-marks", ""); sm.textContent = ".mapboxgl-ctrl-logo, .mapboxgl-ctrl-attrib { display: none !important; }"; this.root.appendChild(sm); }
      } else map.addControl(new mb.AttributionControl({ compact: true }), "top-right");
      this.mbHealth(map, cfg);
      this.mbDiagWatch(map, cfg);
      // Mapbox's mark, in its own compact form (the « m » alone, as Mapbox
      // shows it on small maps): its terms want it on the map, never hidden.
      var compact = () => { try { var lg = this.$("map").querySelector(".mapboxgl-ctrl-logo"); if (lg) lg.classList.add("mapboxgl-compact"); } catch (e) { /* */ } };
      map.on("load", compact); map.on("styledata", compact);
      map.on("style.load", () => { this.zonesKey = null; this.mbLookKept = null; this.mbFont = null; this.mbLookApply(); this.calquesApply(); });
      map.on("zoom", () => { var was = this.mbRoadsOn; this.mbRoadsNow(); if (this.mbRoadsOn !== was) this.mbLookApply(); });
      // A touch on one of Mapbox's own places: kept for the map's touch (the
      // vignette); if that touch never comes (Mapbox kept it), the vignette opens here.
      try {
        if (map.addInteraction) map.addInteraction("igor-poi", { type: "click", target: { featuresetId: "poi", importId: "basemap" }, handler: (e) => {
          if (this.mbIgor()) return false;
          var hit = this.mbxHit = { f: e.feature, ll: e.lngLat ? [e.lngLat.lng, e.lngLat.lat] : null, at: Date.now() };
          setTimeout(() => {
            if (this.mbxHit !== hit || (this.pickAt && this.pickAt >= hit.at - 80)) return;
            var pl = e.point && this.placeAt(e.point);
            if (pl) { if (!pl.ll) pl.ll = hit.ll; this.placeVignette(pl); }
          }, 250);
          return false;
        } });
      } catch (e) { /* older Mapbox: the map's touch alone */ }
      var add0 = map.addLayer.bind(map);
      map.addLayer = (layer, before) => {
        if (layer && !layer.slot && !before) layer = Object.assign({}, layer, { slot: GPS_MBX_SEE.test(layer.id || "") ? this.mbSeeSlot() : /^(incidents|igor-pick)/.test(layer.id || "") ? "middle" : "top" });
        // Mapbox's lights shade every layer they reach: by night Igor's route
        // was near black. Igor's own drawing keeps its colours (emissive).
        var EM = { line: ["line-emissive-strength"], fill: ["fill-emissive-strength"], circle: ["circle-emissive-strength"], symbol: ["icon-emissive-strength", "text-emissive-strength"], "fill-extrusion": ["fill-extrusion-emissive-strength"] }[layer && layer.type];
        if (EM) { var pt = Object.assign({}, layer.paint || {}); EM.forEach((k) => { if (pt[k] == null) pt[k] = 1; }); layer = Object.assign({}, layer, { paint: pt }); }
        // The route seen through Mapbox's buildings (« Trajet à travers les bâtiments »).
        if (layer && layer.type === "line" && GPS_MBX_SEE.test(layer.id || "")) layer = Object.assign({}, layer, { paint: Object.assign({}, layer.paint, { "line-occlusion-opacity": this.mbSee() }) });
        return add0(layer, before);
      };
      return map;
    },
    // Over to the spare map (and back): the map started again on the other style.
    goSpare(why, p0) {
      if (this.spareOn || !this.spareStat || !this.spareStat.usable) return false;
      this.spareOn = true; this.spareWhy = why;
      this.restartMap(p0);
      this.toast("Carte de secours d'Igor · " + why, 9000);
      return true;
    },
    leaveSpare() {
      if (!this.spareOn) return;
      this.spareOn = false; this.spareWhy = ""; this.ttFails = [];
      this.restartMap();
    },
    restartMap(p0) {
      var p = p0 || this.pos || (this.fix && this.fix.point);
      clearTimeout(this.sdkWatch);
      try { if (this.marker) this.marker.remove(); if (this.map) this.map.remove(); } catch (e) { /* gone */ }
      this.map = null; this.tt = null; this.ttKit = null; this.ttStyle = null; this.tintSdkKey = null; this.spareTheme = null; this.loading = false;
      this.ttStyling = null; this.fontSet = false; this.mwKept = null; this.mbPreset = null; this.drvBig = null; this.sizeBase = null;
      if (this.mapboxCfg && !this.wantMapbox()) { this.mapboxCfg = null; var mlc = this.root && this.root.querySelector("link[data-ml-css]"); if (mlc) mlc.setAttribute("href", GPS_MAPLIBRE + ".css"); }
      this.mbThemeAt = 0; this.mbLookKept = null;
      try { this.$("card").classList.toggle("spare", !!this.spareOn); this.$("card").classList.remove("mbx"); } catch (e) { /* no card */ }
      if (p) this.init(p);
    },
    // The woods' trees (TomTom's SDK): thousands of 3D shapes, heavy on a
    // phone (enough to stop it): only when asked — « Arbres des bois » in the
    // settings, or `sdk_trees: true` on a card without settings.
    sdkTreesOn() {
      if (this.config.sdk_trees === false) return false;
      return this.config.settings ? !!(this.look && Number(this.look.ts)) : this.config.sdk_trees === true;
    },
    // One guide only. Every screen that opens this card (the phone, a second
    // tab, a tablet or computer left on this page) would otherwise write the
    // car's guidance from ITS OWN position and route, each over the other.
    // The writer signs its heartbeat (last field of publish_ahead: « g » with
    // the phone's live GPS, « t » with a tracker only, then its id). Another
    // screen writes nothing while that writer is alive (20 s), unless it has
    // live GPS and the writer has not. A hidden page never writes.
    mayPublish() {
      if (document.hidden || !this.byCar()) return false;
      var e = this.config.publish_ahead, h = this._hass;
      this.pubId = this.pubId || Math.random().toString(36).slice(2, 8);
      if (!e || !h) return true;
      var st = h.states[e], p = st ? String(st.state || "").split("|") : [], sig = p.length >= 9 ? p[p.length - 1] : "";
      var other = sig && sig.slice(1) !== this.pubId, alive = other && Date.now() - carSeen(st) < 20000;
      if (!alive) return true;
      return sig[0] === "t" && this.localLive && this.localLive();
    },
    pubSig() { return (this.localLive && this.localLive() ? "g" : "t") + (this.pubId || ""); },
    publishAhead(now) {
      if (this.destLabel && (!this.labelAt || Date.now() - this.labelAt > 15000)) { this.labelAt = Date.now(); this.markerLabels(); }
      var e = this.config.publish_ahead;
      if (!e || !this._hass || !this._hass.callService || !this.pos) return;
      var may = this.mayPublish();
      if (!may && this.publishing !== false && !document.hidden && this.toast) this.toast("Un autre écran guide déjà la voiture : celui-ci n'envoie rien à l'autoradio", 8000);
      if (!(this.publishing = may)) return;
      var R = this.route, guided = !!(R && this.seg), here = 0, left = 0;
      if (guided) {
        var o0 = gpsOnLine(this.pos, [R.coords[this.seg - 1], R.coords[Math.min(this.seg, R.coords.length - 1)]]);
        here = R.cum[this.seg - 1] + (o0 ? gpsDist(R.coords[this.seg - 1], o0.point) : 0);
        left = Math.max(0, R.total - here);
      }
      // A radar once announced stays until it is passed: slowing under 90
      // km/h (the reach going from 1 km to 500 m) no longer drops it.
      var kmh = (this.speedMps ? this.speedMps() : 0) * 3.6, reach = kmh > 90 ? 1000 : 500, c = this.camAhead;
      if (c && c.d <= reach) this.camKeep = c.id; else if (!c || c.id !== this.camKeep) this.camKeep = null;
      var cam = c && (c.d <= reach || c.id === this.camKeep) ? [Math.round(c.d), c.limit || "", String(c.what).replace(/[~;|]/g, " ").slice(0, 24), c.noSpeed ? 1 : 0].join("~") : "";
      var ev = [];
      if (guided) {
        (this.pois || []).forEach((q) => {
          if (q.kind !== "camera" || gpsDist(this.pos, q.p) > Math.min(left, 15000)) return;
          var d = this.routeAhead(q.p, 25); if (d != null && d <= left) ev.push(["c", d, (q.what || "radar") + (q.limit ? " " + q.limit : "")]);
        });
        var fuels = [];
        (this.fluxFuel || []).forEach((q) => {
          var pr = (q.prices || {}).gazole; if (pr == null || gpsDist(this.pos, q.p) > Math.min(left, 15000)) return;
          var d = this.routeAhead(q.p, 250); if (d != null && d <= left) fuels.push({ d: d, pr: pr, b: q.brand || q.label || "station", p: q.p });
        });
        fuels.sort((a, b) => a.pr - b.pr);
        fuels.slice(0, 2).forEach((f) => ev.push(["f", f.d, f.b + " " + f.pr.toFixed(3).replace(".", ","), f.p[1].toFixed(4) + "," + f.p[0].toFixed(4)]));
        // A jam: where it starts, its length and how bad (1 slow, 2 jammed),
        // so the head unit's frieze colours the stretch, not just a point.
        (R.jams || []).forEach((j) => {
          var a = R.cum[Math.min(j.start, R.cum.length - 1)], z = R.cum[Math.min(j.end, R.cum.length - 1)];
          if (z > here + 30) ev.push(["j", Math.max(0, a - here), j.level === 2 ? (j.delay >= 60 ? "+" + Math.round(j.delay / 60) + " min" : "bouchon") : "ralenti", Math.round(z - Math.max(a, here)), j.level === 2 ? 2 : 1]);
        });
        // The toll booths (where a toll stretch begins and ends), the one just
        // passed too (down to 1.5 km behind): the head unit tells « sortie de
        // péage » from an overtaking when the car pulls away.
        (R.tolls || []).forEach((sp) => [sp[0], sp[1]].forEach((ix) => { var a = R.cum[Math.min(ix, R.cum.length - 1)]; if (a > here - 1500) ev.push(["p", a - here, "péage"]); }));
        // Weather that troubles the driving, at the hour the car gets there:
        // « w~distance~libellé~longueur~kind » (rain, snow, ice, fog, storm, wind).
        if (this.wx && this.wxR === R) this.wx.zones.forEach((z) => { if (z.b > here) ev.push(["w", Math.max(0, z.a - here), z.label, Math.round(z.b - Math.max(z.a, here)), z.kind]); });
      }
      ev.sort((a, b) => a[1] - b[1]);
      var evl = ev.slice(0, 6).map((x) => [x[0], Math.round(x[1]), String(x[2]).replace(/[~;|]/g, " ").slice(0, 18)].concat(x.length > 3 ? [x[3], x[4]] : []).join("~"));
      // After the events: the limit of the road the car is on, and its name
      // (the head unit's speed sign and street plate). Events give way first
      // when it is all too long for the input_text.
      var lim = this.lastLimit && isFinite(this.lastLimit.v) && this.lastLimit.v > 0 ? Math.round(this.lastLimit.v) : "";
      var rn = this.roadName, street = rn ? String(rn.name || rn.refs.join(" ")).replace(/[~;|]/g, " ").slice(0, 40) : "";
      // The arrival's weather: « température~mots~condition ».
      var aw = guided && this.wx && this.wxR === R && this.wx.arrival, awx = aw ? [aw.temp == null ? "" : Math.round(aw.temp), String(aw.text || "").replace(/[~;|]/g, " ").slice(0, 24), aw.condition || ""].join("~") : "";
      var tail = "|" + lim + "|" + street + "|" + awx + "|" + this.pubSig(), head0 = [guided ? 1 : 0, Math.round(left), cam].join("|") + "|";
      while (evl.length && (String(Date.now()) + "|" + head0 + evl.join(";") + tail).length > 250) evl.pop();
      var body = head0 + evl.join(";") + tail;
      // Not guiding: an arrow left by an earlier trip is wiped once, so the head unit shows none.
      if (!guided && !this.turnWiped && this.config.publish_turn) { this.turnWiped = true; this.turnSent = ""; this._hass.callService("input_text", "set_value", { entity_id: this.config.publish_turn, value: "" }).catch(() => { this.turnWiped = false; }); }
      if (guided) this.turnWiped = false;
      var key = body.replace(/\d+(?=~)/g, (m) => String(Math.round(Number(m) / 100)));
      var camKey = cam ? 1 : 0, t = Date.now();
      var due = !this.aheadAt || t - this.aheadAt > 8000 || camKey !== this.aheadCam || (key !== this.aheadKey && t - this.aheadAt > 2000);
      if (!due) return;
      this.aheadAt = t; this.aheadKey = key; this.aheadCam = camKey;
      this._hass.callService("input_text", "set_value", { entity_id: e, value: (t + "|" + body).slice(0, 250) }).catch(() => { this.aheadAt = 0; });
    },
    publishRoutes(v) {
      var e = this.config.publish_routes;
      if (this.publishing === false) return;
      if (!e || !this._hass || !this._hass.callService || v === this.routesSent) return;
      this.routesSent = v;
      this._hass.callService("input_text", "set_value", { entity_id: e, value: String(v).slice(0, 250) }).catch(() => { this.routesSent = null; });
    },
    useRoute(coords, raw, duration, source, extra) {
      var cum = [0];
      for (var i = 1; i < coords.length; i++) cum.push(cum[i - 1] + gpsDist(coords[i - 1], coords[i]));
      var steps = [];
      raw.forEach((s) => {
        if (!s.loc) return;
        // Where the step's turn lies along the route.
        var o = gpsOnLine(s.loc, coords);
        s.at = o ? cum[o.seg - 1] + gpsDist(coords[o.seg - 1], o.point) : 0;
        steps.push(s);
      });
      this.route = { coords: coords, cum: cum, steps: steps, total: cum[cum.length - 1], duration: duration, source: source, jams: extra && extra.jams || [], delay: extra && extra.delay || 0,
        limits: extra && extra.limits || [], lanes: extra && extra.lanes || [], tolls: extra && extra.tolls || [], ferries: extra && extra.ferries || [], lez: extra && extra.lez || [] };
      this.$("overview").hidden = false;
      this.seg = 1;
      try { this.terrainLook(); } catch (e) { /* as it was */ }
      this.showStreet();
      var src = this.map && this.map.getSource("route");
      if (src) src.setData(this.routeData());
      var jsrc = this.map && this.map.getSource("routejam");
      if (jsrc) jsrc.setData(this.routeJamData());
      this.jamGradient();
      this.navTick(performance.now(), false);
    },
    banner(icon, dist, text, cls, step) {
      var $ = this.$;
      $("nav").hidden = false;
      $("nav").className = "nav" + (cls ? " " + cls : "");
      $("navIcon").setAttribute("icon", icon);
      $("navD").textContent = dist;
      $("navT").textContent = text;
      // Under it, as the blue signs: the roads' numbers, « direction … ».
      var x = $("navX");
      x.innerHTML = "";
      var refs = (step && step.refs) || [], to = (step && step.to) || "";
      // Not again what the instruction already says.
      if (to && text.indexOf(to.split(", ")[0]) >= 0) to = to.split(", ").slice(1).join(", ");
      refs.forEach(function (r) { var b = document.createElement("span"); b.className = "shield " + gpsShield(r); b.textContent = r; x.appendChild(b); });
      if (to) x.appendChild(document.createTextNode("direction " + to));
      x.hidden = !refs.length && !to;
      this.$("card").classList.toggle("withnav", true);
    },
    // A word shown for a few seconds; `undo` adds a button.
    toast(text, ms, undo) {
      var t = this.$("toast");
      t.innerHTML = "";
      var parts = String(text).split(" · "), b = document.createElement("b");
      b.textContent = parts[0]; t.appendChild(b);
      if (parts.length > 1) t.appendChild(document.createTextNode(" · " + parts.slice(1).join(" · ")));
      if (undo) { var u = document.createElement("button"); u.type = "button"; u.textContent = undo.label; u.addEventListener("click", () => { t.hidden = true; undo.run(); }); t.appendChild(u); }
      t.hidden = false;
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => { t.hidden = true; }, ms || 6000);
    },
    // Not the whole route on the screen any more — the fingers zoom out —
    // but the choice again: the panel of the routes, the best ways computed
    // anew from where the car is.
    overview() {
      if (!this.dest || !this.map || !this.gl()) return;
      var from = this.pos || (this.route && this.route.coords && this.route.coords[0]);
      this.chooseRoute(this.dest, from);
    },
    hush() {
      try { if (this.audio) this.audio.pause(); if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { /* nothing playing */ }
    },
    // Igor's text-to-speech entity (`tts_entity:`, else the one Igor's integration made).
    ttsEntity() {
      if (this.config.tts_entity) return this.config.tts_entity;
      if (this.ttsId !== undefined) return this.ttsId;
      var ids = Object.keys((this._hass && this._hass.states) || {}).filter(function (id) { return id.indexOf("tts.") === 0; });
      this.ttsId = ids.find(function (id) { return /igor|nives/.test(id); }) || null;
      return this.ttsId;
    },
    // Spoken in Igor's own voice (its text-to-speech, made by the server and
    // played here; each sentence kept, said again at no cost), else the
    // browser's. `kind`: "nav" for a turn (only with the voice on « tout »),
    // else a warning (also with « alertes seulement »).
    say(text, kind, here) {
      // voice_to: input_text.x — the words go to the screen that speaks (the
      // head unit's igor-guide-card), not out of this one: « ms|kind|text ».
      // Home Assistant out of reach: said here instead — the phone is on the
      // head unit's Bluetooth, the voice still comes out of the car.
      var vt = this.publishing === false ? null : this.config.voice_to;
      if (vt && text && !here && this._hass && this._hass.callService && this._hass.connected !== false) {
        var sent = false, msg = (Date.now() + "|" + (kind || "nav") + "|" + String(text)).slice(0, 250);
        this._hass.callService("input_text", "set_value", { entity_id: vt, value: msg }).then(() => { sent = true; }, () => { if (!sent) { sent = true; this.say(text, kind, true); } });
        setTimeout(() => { if (!sent) { sent = true; this.say(text, kind, true); } }, 6000);
        return;
      }
      if (vt && text && !here && this._hass && this._hass.connected === false) here = true;
      var mode = this.voiceMode || "all";
      if (this.config.voice === false || mode === "off" || (mode === "alerts" && kind === "nav") || !text) return;
      var seq = this.saySeq = (this.saySeq || 0) + 1, engine = this.ttsEntity();
      var browser = () => {
        if (!window.speechSynthesis) return;
        try { var u = new SpeechSynthesisUtterance(text); u.lang = "fr-FR"; window.speechSynthesis.cancel(); window.speechSynthesis.speak(u); } catch (e) { /* no voice on this screen */ }
      };
      // The head unit unreachable: Home Assistant's voice is too — the phone's own.
      if (here && vt) { browser(); return; }
      if (!engine || !this._hass || !this._hass.callApi || this.ttsBroken > 2) { browser(); return; }
      var cache = this.ttsCache || (this.ttsCache = {});
      // An <audio> element takes Android's audio focus: Deezer pauses and
      // does not always come back. The Web Audio graph does not ask for the
      // focus — the voice plays over the music. The element is only the
      // fallback when Web Audio cannot play (no context, still locked).
      var element = (url) => {
        var a = this.audio || (this.audio = new Audio());
        try { a.pause(); a.src = url; var pr = a.play(); if (pr && pr.catch) pr.catch(() => { this.ttsBroken = (this.ttsBroken || 0) + 1; browser(); }); }
        catch (e) { browser(); }
      };
      var play = (url) => {
        if (seq !== this.saySeq) return;
        var ctx = gpsAudioCtx();
        if (!ctx || this.config.voice_over_music === false) { element(url); return; }
        var bufs = this.ttsBufs || (this.ttsBufs = {});
        var go = (buf) => {
          if (seq !== this.saySeq) return;
          try { if (this.voiceNode) this.voiceNode.stop(); } catch (e) { /* already ended */ }
          var src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
          src.start(); this.voiceNode = src;
        };
        var run = () => {
          if (ctx.state !== "running") { element(url); return; }
          if (bufs[url]) { go(bufs[url]); return; }
          fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
            .then((ab) => new Promise((ok, ko) => ctx.decodeAudioData(ab, ok, ko)))
            .then((buf) => { var k = Object.keys(bufs); if (k.length > 60) delete bufs[k[0]]; bufs[url] = buf; go(buf); })
            .catch(() => element(url));
        };
        if (ctx.state === "suspended") ctx.resume().then(run, run); else run();
      };
      if (cache[text]) { play(cache[text]); return; }
      this._hass.callApi("POST", "tts_get_url", { engine_id: engine, message: text, language: "fr" })
        .then((r) => {
          var url = r && (r.path || r.url);
          if (!url) throw new Error("no url");
          var keys = Object.keys(cache);
          if (keys.length > 150) delete cache[keys[0]];
          cache[text] = url;
          play(url);
        })
        .catch(() => { this.ttsBroken = (this.ttsBroken || 0) + 1; browser(); });
    },
    navTick(now, moving) {
      var R = this.route, p = this.pos;
      if (!R || !p) return;
      // Where the car is along the route: the nearest segment, near the last one first.
      var best = null, from = Math.max(1, (this.seg || 1) - 10), to = Math.min(R.coords.length, (this.seg || 1) + 400);
      for (var pass = 0; pass < 2 && (!best || best.dist > 60); pass++) {
        var a = pass ? 1 : from, b = pass ? R.coords.length : to;
        for (var i = a; i < b; i++) {
          var o = gpsOnLine(p, [R.coords[i - 1], R.coords[i]]);
          if (o && (!best || o.dist < best.dist)) { best = o; best.i = i; }
        }
      }
      if (!best) return;
      this.seg = best.i;
      var along = R.cum[best.i - 1] + gpsDist(R.coords[best.i - 1], best.point);
      var left = Math.max(0, R.total - along);
      var offNow = best.dist > gpsTrust(this.accuracy, 25, 120, 45);
      this.drivenTo(R, along, !offNow);
      this.drawManeuvers(R, along);
      this.along = along;
      if (this.wxR !== R || !this.wxAt || Date.now() - this.wxAt > 1800000) this.routeWeather();
      this.wxTick(along);
      // Off the route for a few seconds, driving: a new one from here.
      // Off the route only after 5 seconds farther than the GPS may be off,
      // driving: a parallel street seen for a moment is not a new route.
      var off = gpsTrust(this.accuracy, 25, 120, 45);
      this.onRouteNow = best.dist <= off;
      this.offCount = best.dist > off && moving ? (this.offCount || 0) + 1 : 0;
      // The car turned (felt by the phone's gyroscope, 35° in 6 s) where the
      // route goes another way, and already drifts from it: off the route
      // at once, no waiting for the 5 s.
      var felt = this.sensOn && this.config.display_only ? this.sensTurn(6000) : null;
      if (felt != null && Math.abs(felt) > 35 && moving && best.dist > Math.min(off, 14)) {
        var segB = gpsBearing(R.coords[best.i - 1], R.coords[best.i]);
        if (gpsTurn(segB, this.goingTo ? this.goingTo() : this.heading) > 35) this.offCount = Math.max(this.offCount, 5);
      }
      if (this.offCount >= 5 && now - (this.routeAt || 0) > 8000) {
        this.offCount = 0;
        // Said and shown long enough to be read: 10 s before the next instruction takes its place.
        this.bannerHold = now + 10000;
        this.banner("mdi:routes", "", "Route déviée · nouvel itinéraire", "wait");
        this.say("Nouvel itinéraire");
        this.routeTo();
        return;
      }
      var d = this.dest;
      // TomTom's route, with its traffic, asked again every 3 minutes: the
      // jams move, and so do the colours and the arrival time.
      if (R.source === "tomtom" && moving && now - (this.routeAt || 0) > 180000 && !this.routeBusy) {
        this.routeBusy = true;
        Promise.resolve(this.routeTo()).catch(() => {}).then(() => this.refreshAlts()).then(() => { this.routeBusy = false; });
      }
      // The stop reached: said once, then the way goes on to the destination
      // (the stop leaves the destination, so a new route does not go back).
      if (d && d.via && d.via.length && gpsDist(p, [d.via[0].lon, d.via[0].lat]) < 50) {
        var reached = d.via[0];
        this.say("Vous êtes arrivé à l'étape" + (reached.name && reached.name !== "destination" ? " : " + reached.name : ""), "nav");
        this.setDestination(Object.assign({}, d, { via: d.via.slice(1) }), true);
        return;
      }
      if (left < 30 || (d && gpsDist(p, [d.lon, d.lat]) < 30)) {
        if (!this.arrived) {
          this.arrived = true;
          this.banner("mdi:flag-checkered", "", "Vous êtes arrivé" + (d && d.name !== "destination" ? " : " + d.name : ""), "arrived");
          this.$("eta").hidden = true;
          // The trip is over: the guidance is cut at once - the route, the
          // alternates, the destination (written empty in the house) and the
          // recalculations. The banner stays; the guidance does not.
          this.setDestination(null, true);
        }
        return;
      }
      this.arrived = false;
      if (d && left < 1200 && this.byCar() && this.parkAsked !== d && !d.parking && !/parking/i.test(d.name || "")) { this.parkAsked = d; this.arrivalParkings(d); }
      var next = null;
      for (var k = 0; k < R.steps.length; k++) { if (R.steps[k].at > along + 8) { next = R.steps[k]; break; } }
      this.nextDist = next ? next.at - along : null;
      this.routeExtras(R, along, now);
      try { this.prefetchTiles(Date.now(), along); } catch (e) { /* the map loads them itself */ }
      try { this.publishJunction(R, along, next); } catch (e) { /* no junction view this time */ }
      if (next) {
        var dn = next.at - along;
        // What to do and how far, always; the road's name and the sign's
        // places (« direction Fleury-les-Aubrais ») only when the turn comes
        // (about 25 s ahead: 250 m in town, up to 1.5 km on a motorway).
        var soon = dn < Math.max(250, Math.min(1500, this.speedMps() * 25));
        if (!(this.bannerHold > now)) this.banner(next.icon, gpsMetres(dn), soon ? next.text : next.short || next.text, "", soon ? next : null);
        // Spoken at 1 km on fast roads, 400 m, 100 m, and at the turn.
        var key = next.at.toFixed(0), sp = this.spoken[key] || 0;
        var stage = dn < 40 ? 3 : dn < 130 ? 2 : dn < 450 ? 1 : 0;
        if (stage > sp) {
          this.spoken[key] = stage;
          var said = next.text + (next.to && next.text.indexOf(next.to.split(", ")[0]) < 0 ? ", direction " + next.to.split(", ")[0] : "");
          this.say(stage === 3 ? said : "Dans " + gpsMetres(dn).replace(" m", " mètres").replace(" km", " kilomètres") + ", " + said.charAt(0).toLowerCase() + said.slice(1), "nav");
        }
      }
      // The rest of the way: kilometres, minutes, arrival time.
      var secs = R.total ? R.duration * (left / R.total) : 0;
      var eta = new Date(Date.now() + secs * 1000);
      var e = this.$("eta");
      e.hidden = false;
      this.$("card").classList.toggle("guiding", true);
      e.innerHTML = "";
      // « 450 m · 1 min », each with its unit, never split; then the arrival.
      var fig = function (v, unit) {
        var b = document.createElement("b"); b.textContent = v;
        var u = document.createElement("small"); u.textContent = unit; b.appendChild(u); e.appendChild(b);
      };
      var dist = gpsMetres(left).split(" ");
      fig(dist[0], dist[1] || "");
      if (secs >= 3600) fig(Math.floor(secs / 3600) + " h " + String(Math.round((secs % 3600) / 60)).padStart(2, "0"), "");
      else fig(String(Math.max(1, Math.round(secs / 60))), "min");
      var sp2 = document.createElement("span");
      var at = document.createElement("i");
      var jamMin = R.source === "tomtom" && R.delay >= 60 ? Math.round(R.delay / 60) : 0;
      // A stop first: its hour stands where the arrival's was, the end's
      // after, smaller under it — the eye reads the next goal, the end is a
      // whisper. No stop: the arrival, as it always was.
      var vt = d && d.via && d.via.length ? this.viaTimes() : null;
      if (vt && vt.stops[0]) {
        at.textContent = "étape " + (d.via[0].name || "") + " · " + vt.stops[0];
        sp2.appendChild(at);
        var fin = document.createElement("small");
        fin.textContent = "puis " + (d.name && d.name !== "destination" ? d.name + " · " : "") + "arrivée " + hhmm(eta);
        sp2.appendChild(fin);
      } else {
        at.textContent = "arrivée " + hhmm(eta); sp2.appendChild(at);
        if (d && d.name !== "destination") sp2.appendChild(document.createTextNode(d.name + (d.via && d.via.length ? " · étape " + d.via[0].name : "")));
      }
      if (jamMin) at.textContent += " · dont " + jamMin + " min de bouchons";
      e.appendChild(sp2);
      // The road where the car is, at the end of the line.
      if (this.roadName && this.config.street_names !== false) { var stn = document.createElement("div"); stn.className = "st"; this.fillRoad(stn); e.appendChild(stn); }
      var rk = this.revealK(), hush = false;
      if (next && rk) {
        if (next.at - along <= gpsReveal(this.speedMps(), rk)) next.huShown = true;
        hush = !next.huShown;
      }
      if (hush) {
        this.publishGuide({ icon: "mdi:arrow-up", dist: gpsMetres(next.at - along), text: gpsAheadText(this.roadName), then: "",
          eta: hhmm(eta), left: gpsMetres(left), min: Math.max(1, Math.round(secs / 60)), jam: jamMin, dest: d && d.name !== "destination" ? d.name : "",
          lanes: "", laneD: "", turnD: "", exit: "", to: "", refs: "" });
        return;
      }
      this.publishGuide({ icon: next ? next.icon : "mdi:flag-checkered", dist: next ? gpsMetres(next.at - along) : gpsMetres(left),
        text: next ? (next.short || next.text) : (d && d.name) || "destination", then: this.thenText ? this.thenText(R, along, next) : "",
        eta: hhmm(eta), left: gpsMetres(left), min: Math.max(1, Math.round(secs / 60)), jam: jamMin, dest: d && d.name !== "destination" ? d.name : "",
        // The junction: the lanes (and how far), the exit's number, the sign's places and road numbers.
        lanes: this.laneNow ? this.laneNow.code : "", laneD: this.laneNow ? Math.round(this.laneNow.d) : "", turnD: next ? Math.round(next.at - along) : "",
        exit: next && next.exit || "", to: next && next.to || "", refs: next && next.refs ? [].concat(next.refs).join(" ") : "" });
    },
    // What the guidance column shows: kept on window (a card drawn later
    // reads it at once) and announced, once a second while guiding.
    thenText(R, along, next) {
      if (!next) return "";
      var i = R.steps.indexOf(next), n2 = i >= 0 ? R.steps[i + 1] : null;
      return n2 && n2.at - next.at <= 200 ? "puis " + (n2.short || n2.text) + " · " + gpsMetres(n2.at - next.at) : "";
    },
    publishGuide(g) {
      this.guideOn = !!g;
      window.__igorGuide = g;
      window.dispatchEvent(new CustomEvent("igor-gps-guide", { detail: g }));
      // publish_guide: input_text.x — the guidance for the other screens of the
      // house (the phone beside): « 18:27|14 km|22 min|Maison », "" without a
      // route. Written when it changes, at most every 20 s (not each second).
      // publish_turn: input_text.x — the whole guidance for the head unit
      // (igor-guide-card `entity`): « icon|dist|text|then|eta|left|min|jam|dest »,
      // at once when the turn changes, else at most every 2 s; "" at the end.
      var pt = this.publishing === false ? null : this.config.publish_turn;
      if (pt && this._hass && this._hass.callService) {
        var clean = (x) => String(x == null ? "" : x).replace(/\|/g, "/");
        // « icon|dist|text|then|eta|left|min|jam|dest|lanes|lanes_m|turn_m|exit|to|refs »: the junction
        // last, the sign's places shortened first when it all runs past 250.
        var head9 = [g ? g.icon : "", g && g.dist, g && g.text, g && g.then, g && g.eta, g && g.left, g && g.min, g && g.jam || "", g && String(g.dest || "").slice(0, 40)].map(clean).join("|");
        var junc = g ? [g.lanes, g.laneD, g.turnD, g.exit, String(g.refs || "").slice(0, 24)].map(clean) : [];
        var room = g ? 250 - head9.length - junc.join("|").length - 2 : 0;
        var tv = g ? (head9 + "|" + junc.slice(0, 4).join("|") + "|" + clean(String(g.to || "").slice(0, Math.max(0, room))) + "|" + junc[4]).slice(0, 250) : "";
        var tk = g ? g.icon + "|" + g.text : "", tn = Date.now();
        if (tv !== this.turnSent && (!tv || tk !== this.turnKey || !this.turnAt || tn - this.turnAt > 2000)) {
          this.turnSent = tv; this.turnKey = tk; this.turnAt = tn;
          this._hass.callService("input_text", "set_value", { entity_id: pt, value: tv }).catch(() => { this.turnSent = null; });
        }
      }
      var pg = this.publishing === false ? null : this.config.publish_guide;
      if (pg && this._hass && this._hass.callService) {
        var left = g ? (/ km$/.test(g.left || "") ? Math.round(parseFloat(String(g.left).replace(",", "."))) + " km" : "< 1 km") : "";
        var v = g ? [g.eta, left, g.min + " min", g.dest || ""].join("|") : "";
        var t = Date.now();
        if (v !== this.guideSent && (!v || !this.guideSentAt || t - this.guideSentAt > 20000)) {
          this.guideSent = v; this.guideSentAt = t;
          this._hass.callService("input_text", "set_value", { entity_id: pg, value: v }).catch(() => { this.guideSent = null; });
        }
      }
    }
  });

  // ----- At home, and the house's zones -----
  // The house knows better than a GPS: a presence sensor seeing someone at
  // home (`home_presence`, else every presence / occupancy sensor of the
  // house) says you are there — the last position GPS Logger sent (often
  // minutes old, a street away) is put aside: no arrow left lying there, the
  // house glows instead. A tracker fresh (3 min) and far (500 m) still wins:
  // someone else at home is not you. Guided or on the screen's own GPS: the
  // GPS alone. The zones of Home Assistant are drawn on the map, named.
  Object.assign(IgorGpsCard.prototype, {
    presenceIds() {
      var c = this.config.home_presence, hass = this._hass;
      if (c === false) return [];
      if (c) return [].concat(c);
      if (this.presAuto && this.presAutoN === Object.keys(hass.states).length) return this.presAuto;
      this.presAutoN = Object.keys(hass.states).length;
      return (this.presAuto = Object.keys(hass.states).filter((id) => /^binary_sensor\./.test(id) && /^(presence|occupancy)$/.test((hass.states[id].attributes || {}).device_class || "")));
    },
    homeOf() {
      var z = this._hass && this._hass.states["zone.home"], a = z && z.attributes;
      return a && isFinite(a.latitude) ? { ll: [Number(a.longitude), Number(a.latitude)], r: Number(a.radius) || 100, name: a.friendly_name || "Maison" } : null;
    },
    homeCheck() {
      var hass = this._hass, home = this.homeOf(), was = !!this.homeHere;
      var on = !!home && !this.dest && this.config.controls !== "rail" && this.presenceIds().some((id) => hass.states[id] && hass.states[id].state === "on");
      // The phone's live position: home only inside the house's zone.
      if (on && this.localLive() && this.livePos) on = gpsDist(this.livePos, home.ll) < home.r + 80;
      else if (on) {
        var st = this.pickSource && this.pickSource(), a = st && st.attributes;
        var age = st ? Date.now() - (Date.parse(st.last_updated) || 0) : Infinity;
        if (a && isFinite(a.latitude) && age < 180000 && gpsDist([Number(a.longitude), Number(a.latitude)], home.ll) > 500) on = false;
      }
      this.homeHere = on; this.homeLL = home && home.ll;
      if (on !== was) {
        if (on && !this.homeSince) this.homeSince = Date.now();
        if (!on) this.homeSince = null;
        if (this.map && this.follow && on) this.viewKey = null;
      }
      this.homeDraw(home);
      if (this.arrowEl && this.marker) { var me = this.marker.getElement(); if (me) me.style.visibility = on ? "hidden" : ""; }
    },
    homeDraw(home) {
      var map = this.map, G = this.gl();
      if (!map || !G || !home) return;
      if (this.homeMk && this.homeMkMap !== map) { try { this.homeMk.remove(); } catch (e) { /* gone */ } this.homeMk = null; }
      if (!this.homeMk) {
        this.homeMkMap = map;
        var el = document.createElement("div");
        el.className = "homemk";
        el.innerHTML = '<div class="hm-ic"><svg width="28" height="28" viewBox="0 0 24 24"><path fill="#1c1200" d="M10,20V14H14V20H19V12H22L12,3L2,12H5V20H10Z"/></svg></div><div class="hm-n">Maison</div><div class="hm-t"></div>';
        el.addEventListener("click", (ev) => { ev.stopPropagation(); this.homeSheet(); });
        this.homeMk = new G.Marker({ element: el, anchor: "bottom", offset: [0, 14] }).setLngLat(home.ll).addTo(map);
      } else this.homeMk.setLngLat(home.ll);
      var e = this.homeMk.getElement();
      e.classList.toggle("here", !!this.homeHere);
      var since = this.homeSince ? new Date(this.homeSince) : null;
      e.querySelector(".hm-t").textContent = this.homeHere ? "Vous êtes à la maison" : "";
      this.zonesDraw();
    },
    // The zones (zone.*, the house aside: its own mark), as rings named.
    zonesDraw() {
      var map = this.map, hass = this._hass;
      if (!map || !hass || this.config.zones === false || !map.isStyleLoaded || !map.isStyleLoaded()) return;
      var ids = Object.keys(hass.states).filter((id) => /^zone\./.test(id) && id !== "zone.home");
      var key = ids.map((id) => { var a = hass.states[id].attributes || {}; return id + a.latitude + a.longitude + a.radius; }).join("|");
      if (key === this.zonesKey && map.getSource("igor-zones")) return;
      this.zonesKey = key;
      var feats = [], pts = [];
      ids.forEach((id) => {
        var a = hass.states[id].attributes || {};
        if (!isFinite(a.latitude) || a.passive) return;
        var c = [Number(a.longitude), Number(a.latitude)], r = Math.max(30, Number(a.radius) || 100), ring = [];
        for (var i = 0; i <= 48; i++) { var t = i / 48 * Math.PI * 2; ring.push([c[0] + r * Math.sin(t) / (111320 * Math.cos(c[1] * Math.PI / 180)), c[1] + r * Math.cos(t) / 110540]); }
        feats.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: { n: a.friendly_name || id.slice(5) } });
        pts.push({ type: "Feature", geometry: { type: "Point", coordinates: c }, properties: { n: a.friendly_name || id.slice(5) } });
      });
      var data = { type: "FeatureCollection", features: feats.concat(pts) };
      try {
        if (map.getSource("igor-zones")) { map.getSource("igor-zones").setData(data); return; }
        map.addSource("igor-zones", { type: "geojson", data: data });
        map.addLayer({ id: "igor-zones-fill", type: "fill", source: "igor-zones", filter: ["==", ["geometry-type"], "Polygon"], minzoom: 11, paint: { "fill-color": "#7dd3a0", "fill-opacity": 0.07 } });
        map.addLayer({ id: "igor-zones-line", type: "line", source: "igor-zones", filter: ["==", ["geometry-type"], "Polygon"], minzoom: 11, paint: { "line-color": "#7dd3a0", "line-width": 1.6, "line-dasharray": [2, 2], "line-opacity": 0.8 } });
        map.addLayer({ id: "igor-zones-name", type: "symbol", source: "igor-zones", filter: ["==", ["geometry-type"], "Point"], minzoom: 12,
          layout: { "text-field": ["get", "n"], "text-size": 13, "text-font": this.mapboxCfg ? ["DIN Pro Medium", "Arial Unicode MS Regular"] : ["Noto Sans Regular"], "text-allow-overlap": false },
          paint: { "text-color": "#a8f0c4", "text-halo-color": "#0b1a12", "text-halo-width": 1.4 } });
      } catch (e) { this.zonesKey = null; }
    },
    // The house touched: since when, and the ways from here (favourites).
    homeSheet() {
      var home = this.homeOf(); if (!home) return;
      var t = this.homeHere ? "À la maison" + (this.homeSince ? " depuis " + new Date(this.homeSince).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "") : home.name;
      this.placeVignette({ props: { name: home.name === "Home" ? "Maison" : home.name, subclass: "house", home: 1 }, ll: home.ll });
      this.toast(t, 3000);
    }
  });
  // ----- « Partir à l'heure » and the car parks at the arrival -----
  // Igor's server reads the calendars (sensor.igor_prochain_depart): the next
  // appointment with a place shows under the search bar from 90 minutes
  // before leaving, counting down, « Y aller » one touch away. Near the
  // arrival by car (1.2 km), the car parks there are offered.
  Object.assign(IgorGpsCard.prototype, {
    leaveCheck() {
      var st = this._hass && this._hass.states["sensor.igor_prochain_depart"], a = st && st.attributes;
      var at = st && Date.parse(st.state);
      var show = !!(a && at && isFinite(a.latitude) && !this.dest && this.config.controls !== "rail" && !this.config.display_only);
      var mins = show ? Math.round((at - Date.now()) / 60000) : null;
      if (show && (mins > 90 || mins < -20 || this.leaveShut === st.state)) show = false;
      var el = this.$("leave");
      if (!show) { if (el) el.hidden = true; clearInterval(this.leaveT); this.leaveT = null; return; }
      if (!el) {
        el = document.createElement("div"); el.id = "leave"; el.className = "leavechip";
        el.innerHTML = '<ha-icon icon="mdi:calendar-clock"></ha-icon><div class="lv-t"><b></b><small></small></div><button type="button" class="lv-go">Y aller</button><button type="button" class="lv-x" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button>';
        el.querySelector(".lv-go").addEventListener("click", (ev) => {
          ev.stopPropagation();
          var s2 = this._hass.states["sensor.igor_prochain_depart"], b = s2 && s2.attributes;
          if (!b) return;
          this.travelMode = b.mode === "pedestrian" ? "pedestrian" : this.travelMode || "car";
          this.chooseNext = true;
          this.setDestination({ lat: Number(b.latitude), lon: Number(b.longitude), name: String(b.summary || b.location || "Rendez-vous").slice(0, 40) }, true);
          el.hidden = true;
        });
        el.querySelector(".lv-x").addEventListener("click", (ev) => { ev.stopPropagation(); this.leaveShut = (this._hass.states["sensor.igor_prochain_depart"] || {}).state; el.hidden = true; });
        el.addEventListener("click", (ev) => ev.stopPropagation());
        this.$("card").appendChild(el);
      }
      var hm = (t) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ");
      el.querySelector("b").textContent = (a.summary || "Rendez-vous") + " à " + hm(Date.parse(a.start));
      el.querySelector("small").textContent = (mins <= 0 ? "Partez maintenant" : "Partir dans " + mins + " min, à " + hm(at)) + " · " + a.travel_min + " min " + (a.mode === "pedestrian" ? "à pied" : "de route");
      el.classList.toggle("urgent", mins <= 5);
      el.hidden = false;
      if (!this.leaveT) this.leaveT = setInterval(() => this.leaveCheck(), 30000);
    },
    // The car parks around the arrival: HERE's (with its key), else Igor's
    // library; a touch, and the way goes there instead.
    async arrivalParkings(d) {
      var list = [];
      try {
        var res = await this._hass.callWS({ type: "call_service", domain: "nives", service: "here_parking", return_response: true, service_data: { latitude: d.lat, longitude: d.lon, limit: 5 } });
        var r = res && res.response;
        if (r && r.ok) list = (r.parkings || []).map((x) => ({ name: x.name || "Parking", lat: x.lat, lon: x.lon }));
      } catch (e) { /* the library then */ }
      if (!list.length) {
        try {
          var subs = Object.keys(GPS_PLACE_OF).filter((k) => /parking/.test(k));
          list = ((await this.igorNear([[d.lon, d.lat]], 700, subs, 8)) || []).map((x) => ({ name: x.name || "Parking", lat: x.lat, lon: x.lon }));
        } catch (e) { list = []; }
      }
      if (this.dest !== d || !list.length) return;
      list.forEach((x) => { x.d = gpsDist([d.lon, d.lat], [x.lon, x.lat]); });
      list = list.filter((x) => x.d < 900).sort((a, b) => a.d - b.d).slice(0, 3);
      if (!list.length) return;
      var el = this.$("parkbar");
      if (!el) { el = document.createElement("div"); el.id = "parkbar"; el.className = "parkbar"; this.$("card").appendChild(el); el.addEventListener("click", (ev) => ev.stopPropagation()); }
      var esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
      el.innerHTML = '<div class="pk-h"><ha-icon icon="mdi:parking"></ha-icon><b>Se garer près de l\'arrivée</b><button type="button" class="pk-x" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
        list.map((x, i) => '<button type="button" class="pk-r" data-i="' + i + '"><i>P</i><span>' + esc(x.name) + '</span><small>' + gpsMetres(x.d) + ' de l\'arrivée · ' + Math.max(1, Math.round(x.d / 75)) + ' min à pied</small></button>').join("");
      el.querySelector(".pk-x").addEventListener("click", () => { el.hidden = true; });
      el.querySelectorAll(".pk-r").forEach((b) => b.addEventListener("click", () => {
        var x = list[Number(b.dataset.i)], dd = this.dest;
        el.hidden = true;
        this.setDestination(Object.assign({}, dd, { lat: x.lat, lon: x.lon, name: x.name, via: [], parking: 1 }), true);
        this.toast("Direction le parking · " + (dd && dd.name ? dd.name : "l'arrivée") + " à " + gpsMetres(x.d) + " à pied", 5000);
      }));
      el.hidden = false;
      clearTimeout(this.parkT); this.parkT = setTimeout(() => { el.hidden = true; }, 90000);
    }
  });
  // ----- « Où est ma voiture ? » -----
  // The car's tracker (Igor's options) says where the car was left: a mark on
  // the phone's map (never on the head unit's, nor when this map is the
  // car's own), in « Autour » too; a touch, and the way there on foot.
  Object.assign(IgorGpsCard.prototype, {
    async carCheck(force) {
      if (this.config.controls === "rail" || this.config.display_only || this.config.parked_car === false || !this._hass || !this._hass.callApi) return;
      if (!force && this.carAskAt && Date.now() - this.carAskAt < 60000) return;
      this.carAskAt = Date.now();
      var r = null;
      try { r = await this._hass.callApi("GET", "nives/car/parked"); } catch (e) { r = null; }
      var map = this.map, G = this.gl();
      var mine = r && r.tracker && (r.tracker === this.config.entity || r.tracker === this.config.fallback_entity);
      var me = this.livePos || (this.homeHere && this.homeLL) || this.pos;
      var show = !!(r && r.ok && !r.moving && !mine && map && G && (!me || gpsDist(me, [r.lon, r.lat]) > 60));
      this.carAt = show ? { ll: [r.lon, r.lat], since: r.since } : null;
      if (!show) { if (this.carMk) { this.carMk.remove(); this.carMk = null; } return; }
      if (this.carMk && this.carMkMap !== map) { try { this.carMk.remove(); } catch (e) { /* gone */ } this.carMk = null; }
      if (!this.carMk) {
        this.carMkMap = map;
        var el = document.createElement("div"); el.className = "carmk";
        el.innerHTML = '<i>' + gpsPlaceSvg("car", 22) + '</i><span>Voiture</span>';
        el.addEventListener("click", (ev) => { ev.stopPropagation(); this.carVignette(); });
        this.carMk = new G.Marker({ element: el, anchor: "bottom", offset: [0, 18] }).setLngLat(this.carAt.ll).addTo(map);
      } else this.carMk.setLngLat(this.carAt.ll);
    },
    carSince() {
      var t = this.carAt && Date.parse(this.carAt.since);
      if (!t) return "";
      var d = new Date(t), today = new Date().toDateString() === d.toDateString();
      return "garée " + (today ? "depuis " : "le " + d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric" }) + " à ") + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ");
    },
    carVignette() {
      if (!this.carAt) return;
      this.placeVignette({ props: { name: "Votre voiture", subclass: "car", car: 1, kindLabel: this.carSince() }, ll: this.carAt.ll });
    }
  });
  // ----- « Souvenirs »: your Nextcloud photos where they were taken -----
  // A layer (Lieux → Calques): the photos with a place, grouped (a bubble and
  // its count) from afar, as thumbnails close up; a touch, the photo, its
  // date, the others taken around, and the way there. The photos stay in
  // your Nextcloud: Igor's server asks it for each preview (the app password
  // never leaves Home Assistant).
  Object.assign(IgorGpsCard.prototype, {
    souvenirsLayer(map, on) {
      if (!map || !map.getStyle) return;
      var vis = on ? "visible" : "none";
      if (on && !map.getSource("igor-souv")) {
        map.addSource("igor-souv", { type: "geojson", data: { type: "FeatureCollection", features: [] }, cluster: true, clusterRadius: 46, clusterMaxZoom: 17 });
        map.addLayer({ id: "igor-souv-c", type: "circle", source: "igor-souv", filter: ["has", "point_count"],
          paint: { "circle-color": "#e0784a", "circle-radius": ["interpolate", ["linear"], ["get", "point_count"], 2, 15, 50, 22, 500, 30], "circle-stroke-color": "#fff", "circle-stroke-width": 2.5, "circle-opacity": 0.92 } });
        map.addLayer({ id: "igor-souv-n", type: "symbol", source: "igor-souv", filter: ["has", "point_count"],
          layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 13, "text-font": this.mapboxCfg ? ["DIN Pro Bold", "Arial Unicode MS Bold"] : ["Noto Sans Bold"], "text-allow-overlap": true },
          paint: { "text-color": "#fff" } });
        map.addLayer({ id: "igor-souv-p", type: "circle", source: "igor-souv", filter: ["!", ["has", "point_count"]],
          paint: { "circle-color": "#e0784a", "circle-radius": 7, "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
        map.on("click", "igor-souv-c", (e) => {
          var f = e.features && e.features[0]; if (!f) return;
          if (e.originalEvent) e.originalEvent.stopPropagation();
          map.getSource("igor-souv").getClusterExpansionZoom(f.properties.cluster_id, (err, z) => { if (!err) map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(z + 0.2, 18.5) }); });
        });
        map.on("click", "igor-souv-p", (e) => { var f = e.features && e.features[0]; if (f) this.souvenirOpen(f.properties.id); });
        map.on("moveend", () => { if (this.souvOn) { clearTimeout(this.souvT); this.souvT = setTimeout(() => this.souvenirsLoad(), 350); } });
        map.on("idle", () => { if (this.souvOn) this.souvenirThumbs(); });
      }
      ["igor-souv-c", "igor-souv-n", "igor-souv-p"].forEach((id) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", vis); });
      this.souvOn = !!on;
      if (on) this.souvenirsLoad(); else this.souvenirThumbs();
    },
    async souvenirsLoad() {
      var map = this.map;
      if (!map || !this.souvOn || !this._hass) return;
      var b = map.getBounds(), w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth(), dx = (e - w) * 0.5, dy = (n - s) * 0.5;
      var key = [w, s, e, n].map((x) => x.toFixed(2)).join(",");
      if (key === this.souvKey) return;
      var r = null;
      try { r = await this._hass.callApi("GET", "nives/souvenirs?bbox=" + [w - dx, s - dy, e + dx, n + dy].map((x) => x.toFixed(5)).join(",")); } catch (err) { r = null; }
      if (!r || !this.souvOn) return;
      if (r.enabled === false) { if (!this.souvToldOff) { this.souvToldOff = true; this.toast("Souvenirs : réglez Nextcloud dans les options d'Igor", 6000); } return; }
      this.souvKey = key;
      this.souvData = {};
      (r.photos || []).forEach((p) => { this.souvData[p.id] = p; });
      var src = map.getSource("igor-souv");
      if (src) src.setData({ type: "FeatureCollection", features: (r.photos || []).map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { id: p.id, t: p.taken || 0 } })) });
      if (!this.souvToldCount) {
        this.souvToldCount = true;
        this.toast(r.total ? "Souvenirs : " + (r.placed || 0) + " photos placées sur " + r.total + (r.to_read ? " · " + r.to_read + " encore à lire" : "") : "Souvenirs : Igor cherche vos photos dans Nextcloud…", 5000);
      }
    },
    souvenirThumb(id, size) {
      this.souvUrls = this.souvUrls || {};
      var k = id + "@" + size;
      if (!this.souvUrls[k]) this.souvUrls[k] = (this._hass.fetchWithAuth ? this._hass.fetchWithAuth("/api/nives/souvenirs/thumb?id=" + id + "&s=" + size) : fetch("/api/nives/souvenirs/thumb?id=" + id + "&s=" + size))
        .then((res) => (res.ok ? res.blob() : null)).then((bl) => (bl ? URL.createObjectURL(bl) : null)).catch(() => null);
      return this.souvUrls[k];
    },
    // Close up (40 photos or fewer on the screen): each as its thumbnail.
    souvenirThumbs() {
      var map = this.map, G = this.gl(), keep = {};
      this.souvMks = this.souvMks || {};
      if (map && this.souvOn && map.getLayer("igor-souv-p")) {
        var fs = [];
        try { fs = map.queryRenderedFeatures({ layers: ["igor-souv-p"] }) || []; } catch (e) { fs = []; }
        if (fs.length <= 40) fs.forEach((f) => {
          var id = f.properties.id; keep[id] = 1;
          if (this.souvMks[id]) return;
          var el = document.createElement("div"); el.className = "souvmk";
          el.addEventListener("click", (ev) => { ev.stopPropagation(); this.souvenirOpen(id); });
          this.souvMks[id] = new G.Marker({ element: el, anchor: "bottom" }).setLngLat(f.geometry.coordinates).addTo(map);
          this.souvenirThumb(id, 128).then((u) => { if (u) el.style.backgroundImage = "url('" + u + "')"; });
        });
      }
      Object.keys(this.souvMks).forEach((id) => { if (!keep[id]) { this.souvMks[id].remove(); delete this.souvMks[id]; } });
    },
    // The photo, large: its date, the ones around (swipe or arrows), the way there.
    souvenirOpen(id) {
      var P = this.souvData && this.souvData[id];
      if (!P) return;
      var near = Object.values(this.souvData).filter((q) => gpsDist([P.lon, P.lat], [q.lon, q.lat]) < 150).sort((a, b) => (a.taken || 0) - (b.taken || 0));
      var i = Math.max(0, near.findIndex((q) => q.id === P.id));
      var old = this.$("souvview"); if (old) old.remove();
      var v = document.createElement("div"); v.id = "souvview"; v.className = "souvview";
      v.innerHTML = '<div class="sv-img"><img alt=""><div class="sv-wait">Chargement…</div></div><div class="sv-bar"><button type="button" class="sv-p" title="Précédente"><ha-icon icon="mdi:chevron-left"></ha-icon></button>' +
        '<div class="sv-t"><b></b><small></small></div><button type="button" class="sv-n" title="Suivante"><ha-icon icon="mdi:chevron-right"></ha-icon></button></div>' +
        '<div class="sv-a"><button type="button" class="sv-go"><ha-icon icon="mdi:directions"></ha-icon>Y aller</button><button type="button" class="sv-x"><ha-icon icon="mdi:close"></ha-icon>Fermer</button></div>';
      this.$("card").appendChild(v);
      var show = () => {
        var q = near[i], img = v.querySelector("img"), wait = v.querySelector(".sv-wait");
        img.style.opacity = 0; wait.hidden = false;
        this.souvenirThumb(q.id, 1024).then((u) => { if (near[i] !== q) return; wait.hidden = !!u; if (u) { img.src = u; img.style.opacity = 1; } else wait.textContent = "Photo indisponible"; });
        var d = q.taken ? new Date(q.taken * 1000) : null;
        v.querySelector(".sv-t b").textContent = d ? d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : q.name;
        v.querySelector(".sv-t small").textContent = (d ? d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) + " · " : "") + (near.length > 1 ? (i + 1) + " / " + near.length + " ici" : q.name);
        v.querySelector(".sv-p").disabled = i === 0; v.querySelector(".sv-n").disabled = i === near.length - 1;
      };
      v.querySelector(".sv-p").addEventListener("click", (ev) => { ev.stopPropagation(); if (i > 0) { i--; show(); } });
      v.querySelector(".sv-n").addEventListener("click", (ev) => { ev.stopPropagation(); if (i < near.length - 1) { i++; show(); } });
      var x0 = null;
      v.addEventListener("pointerdown", (ev) => { x0 = ev.clientX; });
      v.addEventListener("pointerup", (ev) => { if (x0 == null) return; var dx = ev.clientX - x0; x0 = null; if (dx < -50 && i < near.length - 1) { i++; show(); } else if (dx > 50 && i > 0) { i--; show(); } });
      v.querySelector(".sv-x").addEventListener("click", (ev) => { ev.stopPropagation(); v.remove(); });
      v.querySelector(".sv-go").addEventListener("click", (ev) => {
        ev.stopPropagation(); v.remove();
        var q = near[i], d = q.taken ? new Date(q.taken * 1000).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "";
        this.chooseNext = true;
        this.setDestination({ lat: q.lat, lon: q.lon, name: ("Souvenir " + d).trim() }, true);
      });
      v.addEventListener("click", (ev) => ev.stopPropagation());
      show();
    }
  });
  // ----- Walking: a trail's profile, the IGN's map, the night coming -----
  Object.assign(IgorGpsCard.prototype, {
    // The sun's setting today (sun.sun), as a time; null when unknown.
    sunsetAt() {
      var s = this._hass && this._hass.states["sun.sun"], a = s && s.attributes, t = a && Date.parse(a.next_setting);
      if (!t) return null;
      // Past today's setting, next_setting is tomorrow's: none left today.
      return s.state === "below_horizon" ? null : t;
    },
    // A trail's profile: its altitudes along the way (the IGN's, through
    // Igor's server; else Mapbox's relief), drawn; up and down, the time it
    // takes (4 km an hour, 300 m of climb an hour more), and whether the day
    // lasts long enough.
    async trailProfile(lines, extra, place, title) {
      var esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
      var line = (lines || []).slice().sort((a, b) => b.length - a.length)[0] || [];
      var all = (lines || []).length > 1 && line.length < 60 ? [].concat.apply([], lines) : line;
      if (all.length < 2) { extra.hidden = false; extra.innerHTML = '<div class="pv-wait">Pas de tracé à mesurer.</div>'; return; }
      var cum = [0];
      for (var i = 1; i < all.length; i++) cum.push(cum[i - 1] + gpsDist(all[i - 1], all[i]));
      var L = cum[cum.length - 1], n = Math.max(2, Math.min(100, Math.round(L / 40))), pts = [], at = [];
      for (var k = 0, j = 0; k < n; k++) {
        var want = L * k / (n - 1);
        while (j < cum.length - 2 && cum[j + 1] < want) j++;
        var f = cum[j + 1] > cum[j] ? (want - cum[j]) / (cum[j + 1] - cum[j]) : 0;
        pts.push([all[j][0] + (all[j + 1][0] - all[j][0]) * f, all[j][1] + (all[j + 1][1] - all[j][1]) * f]); at.push(want);
      }
      extra.hidden = false; extra.innerHTML = '<div class="pv-wait">Profil du sentier…</div>'; place();
      var zs = null, up = 0, down = 0, src = "IGN";
      try {
        var r = await this._hass.callApi("POST", "nives/elevation", { points: pts });
        if (r && r.ok) { zs = r.z; up = r.up; down = r.down; }
      } catch (e) { zs = null; }
      if (!zs && this.map && this.map.queryTerrainElevation && this.map.getTerrain && this.map.getTerrain()) {
        zs = pts.map((p) => { try { return this.map.queryTerrainElevation(p, { exaggerated: false }); } catch (e) { return null; } });
        src = "Mapbox";
        var last = null; zs.forEach((z) => { if (z == null) return; if (last != null) { if (z - last > 3) { up += z - last; last = z; } else if (last - z > 3) { down += last - z; last = z; } } else last = z; });
        up = Math.round(up); down = Math.round(down);
      }
      if (!zs || zs.every((z) => z == null)) { extra.innerHTML = '<div class="pv-wait">Altitudes indisponibles (activez « Relief » dans Calques pour celles de Mapbox).</div>'; place(); return; }
      var ok = zs.map((z, q) => [at[q], z]).filter((x) => x[1] != null), lo = Math.min.apply(null, ok.map((x) => x[1])), hi = Math.max.apply(null, ok.map((x) => x[1]));
      var W = 300, H = 74, span = Math.max(30, hi - lo);
      var d = ok.map((x, q) => (q ? "L" : "M") + (x[0] / L * W).toFixed(1) + "," + (H - 4 - (x[1] - lo) / span * (H - 12)).toFixed(1)).join("");
      var km = L / 1000, hours = km / 4 + up / 300, hh = Math.floor(hours), mm = Math.round((hours - hh) * 60);
      var dur = (hh ? hh + " h " : "") + (mm < 10 && hh ? "0" : "") + mm + (hh ? "" : " min");
      var sun = this.sunsetAt(), night = "";
      if (sun) {
        var lastStart = sun - hours * 3600000, hm = (t) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ");
        night = lastStart < Date.now() ? '<div class="pf-night">La nuit tombe à ' + hm(sun) + ' : pas le temps de le faire en entier avant.</div>'
          : '<div class="pf-day">Partir avant ' + hm(lastStart) + ' pour finir de jour (coucher ' + hm(sun) + ').</div>';
      }
      extra.innerHTML = '<b class="pv-src">Profil · ' + esc(title || "") + '</b>' +
        '<svg class="pf" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><path d="' + d + 'L' + W + ',' + H + 'L0,' + H + 'Z" fill="rgba(79,154,58,.25)"/><path d="' + d + '" fill="none" stroke="#4f9a3a" stroke-width="2"/></svg>' +
        '<div class="pf-k"><span><b>' + (km < 10 ? km.toFixed(1).replace(".", ",") : Math.round(km)) + ' km</b>distance</span><span><b>↗ ' + up + ' m</b>montée</span><span><b>↘ ' + down + ' m</b>descente</span><span><b>' + dur + '</b>environ</span></div>' +
        '<div class="pf-a">' + Math.round(lo) + ' m → ' + Math.round(hi) + ' m · altitudes ' + src + '</div>' + night;
      place();
    }
  });
  // ----- The routes offered, on the map itself -----
  // While a route is to be chosen (here, or on the head unit through
  // publish_routes): every way drawn in its colour, the map opened out on
  // all of them, each with its bubble (time, cost) and its marks (tolls,
  // low-emission zones, ferries, the bad weather on the way). A touch on a
  // way or its bubble: that one. The phone on the head unit's support
  // (display_only) sees the head unit's choice the same way.
  var CHOICE_COL = ["#3b8cff", "#b48ce0", "#5cc28f", "#e5823b", "#d9a441"];
  Object.assign(IgorGpsCard.prototype, {
    choiceDraw(opts, pick) {
      var map = this.map;
      if (!map || !opts || opts.length < 2) return;
      this.choiceClear(true);
      this.choice = { opts: opts, pick: pick };
      this.$("rpanel").classList.add("sheet");
      var feats = opts.map((o, i) => ({ type: "Feature", geometry: { type: "LineString", coordinates: o.route.coords }, properties: { i: i, c: CHOICE_COL[i % CHOICE_COL.length], z: opts.length - i } }));
      var data = { type: "FeatureCollection", features: feats };
      try {
        if (map.getSource("igor-choice")) map.getSource("igor-choice").setData(data);
        else {
          map.addSource("igor-choice", { type: "geojson", data: data });
          map.addLayer({ id: "routechoice-case", type: "line", source: "igor-choice", layout: { "line-cap": "round", "line-join": "round", "line-sort-key": ["get", "z"] }, paint: { "line-color": "#0b1424", "line-width": ["interpolate", ["linear"], ["zoom"], 6, 6, 14, 11], "line-opacity": 0.8 } });
          map.addLayer({ id: "routechoice", type: "line", source: "igor-choice", layout: { "line-cap": "round", "line-join": "round", "line-sort-key": ["get", "z"] }, paint: { "line-color": ["get", "c"], "line-width": ["interpolate", ["linear"], ["zoom"], 6, 3.5, 14, 7] } });
          map.on("click", "routechoice", (e) => {
            var f = e.features && e.features[0], C = this.choice;
            if (!f || !C) return;
            if (e.originalEvent) e.originalEvent.stopPropagation();
            this.choicePick(C.opts[f.properties.i]);
          });
        }
        ["routechoice-case", "routechoice"].forEach((id) => map.setLayoutProperty(id, "visibility", "visible"));
      } catch (e) { return; }
      // Opened out on all of them (the panel's room kept at the bottom).
      var b = null;
      opts.forEach((o) => o.route.coords.forEach((q) => { b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])] : [q[0], q[1], q[0], q[1]]; }));
      if (b) {
        this.follow = false; clearTimeout(this.resume); this.viewKey = null;
        var H = this.$("map").clientHeight || 800, only = !!this.config.display_only;
        try { map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: only ? 50 : 110, bottom: only ? 50 : Math.min(H * 0.45, 380), left: 40, right: 40 }, pitch: 0, bearing: 0, duration: 1200, maxZoom: 15 }); } catch (e) { /* as it is */ }
      }
      this.choiceMarks();
      // The radars on each way and its stations with their prices (Igor's server).
      opts.forEach((o) => {
        if (o.along || !this._hass || !this._hass.callWS) return;
        var co = o.route.coords, k = Math.max(1, Math.ceil(co.length / 380)), pts = co.filter((q, i) => i % k === 0 || i === co.length - 1).map((q) => [+q[0].toFixed(5), +q[1].toFixed(5)]);
        this._hass.callWS({ type: "call_service", domain: "nives", service: "route_along", return_response: true, service_data: { points: pts, fuel: this.byCar() } })
          .then((res) => { var r = res && res.response; if (!r || !r.ok) return; o.along = { cams: r.cameras || [], fuel: r.fuel || [] }; if (this.choice && this.choice.opts === opts) this.choiceMarks(); })
          .catch(() => { /* the way without them */ });
      });
    },
    choicePick(o) { var C = this.choice; if (C && o) C.pick(o); },
    // The bubbles and the marks of each way (again when the weather comes).
    choiceMarks() {
      var C = this.choice, map = this.map, G = this.gl();
      if (!C || !map || !G) return;
      (this.choiceMks || []).forEach((m) => m.remove());
      this.choiceMks = [];
      var add = (ll, html, cls, fn) => {
        var el = document.createElement("div"); el.className = "chmk " + cls; el.innerHTML = html;
        if (fn) el.addEventListener("click", (ev) => { ev.stopPropagation(); fn(); });
        this.choiceMks.push(new G.Marker({ element: el, anchor: cls === "bub" ? "bottom" : "center" }).setLngLat(ll).addTo(map));
      };
      var eur = (v) => v.toFixed(2).replace(".", ",") + " €";
      var cheapest = Infinity;
      C.opts.forEach((o) => { ((o.along && o.along.fuel) || []).forEach((f) => { if (f.gazole < cheapest) cheapest = f.gazole; }); });
      C.opts.forEach((o, i) => {
        var R0 = o.route, co = R0.coords, n = co.length, col = CHOICE_COL[i % CHOICE_COL.length];
        if (n < 2) return;
        // The bubble where this way is most apart from the others.
        var others = C.opts.filter((x) => x !== o), at = Math.floor(n * (0.3 + 0.12 * i)), bestD = -1;
        for (var k = Math.floor(n * 0.15); k < n * 0.85; k += Math.max(1, Math.floor(n / 60))) {
          var dmin = Infinity;
          others.forEach((x) => { var xc = x.route.coords; for (var j = 0; j < xc.length; j += Math.max(1, Math.floor(xc.length / 80))) dmin = Math.min(dmin, gpsDist(co[k], xc[j])); });
          if (dmin > bestD) { bestD = dmin; at = k; }
        }
        var mins = Math.round(R0.duration / 60), t = mins >= 60 ? Math.floor(mins / 60) + " h " + String(mins % 60).padStart(2, "0") : mins + " min";
        var cost = this.routeCost ? this.routeCost(R0) : null, A = o.along, fu = A ? A.fuel.slice().sort((x, y) => x.gazole - y.gazole) : [];
        var extra = A ? (A.cams.length ? A.cams.length + " radar" + (A.cams.length > 1 ? "s" : "") : "aucun radar") + (fu.length ? " · gazole dès " + fu[0].gazole.toFixed(3).replace(".", ",") + " €" : "") : "";
        add(co[at], '<b style="background:' + col + '">' + t + '</b><small>' + gpsMetres(R0.distance) + (cost && cost.total != null ? " · " + (cost.approx ? "≈ " : "") + eur(cost.total) : "") + (R0.delay >= 60 ? " · +" + Math.round(R0.delay / 60) + " min bouchons" : "") + '</small>' +
          (extra ? '<small class="ex">' + extra + '</small>' : "") + '<i>' + String(o.label || "").replace(/</g, "&lt;") + '</i>', "bub", () => this.choicePick(o));
        if (A) {
          // The radars (30 at most a way), the two cheapest stations.
          A.cams.slice(0, 30).forEach((c) => add([c.lon, c.lat], "", "mk cam", null));
          fu.slice(0, 2).forEach((f) => add([f.lon, f.lat], "⛽ " + f.gazole.toFixed(3).replace(".", ","), "mk fuel" + (f.gazole <= cheapest + 1e-9 ? " best" : ""), null));
        }
        // Its marks: where a toll, a low-emission zone, a ferry begins.
        (R0.tolls || []).forEach((sp) => { if (co[sp[0]]) add(co[sp[0]], "€", "mk toll", null); });
        (R0.lez || []).forEach((sp) => { if (co[sp[0]]) add(co[sp[0]], "ZFE", "mk lez", null); });
        (R0.ferries || []).forEach((sp) => { if (co[sp[0]]) add(co[sp[0]], "⛴", "mk ferry", null); });
        // The bad weather on the way (HERE, when it answered).
        if (o.wxZones && o.wxZones.length) {
          var cum = 0, k2 = 1;
          o.wxZones.slice(0, 3).forEach((z) => {
            while (k2 < n && cum + gpsDist(co[k2 - 1], co[k2]) < z.a) { cum += gpsDist(co[k2 - 1], co[k2]); k2++; }
            if (co[k2 - 1]) add(co[k2 - 1], { rain: "🌧", storm: "⛈", snow: "❄", ice: "🧊", fog: "🌫", wind: "💨" }[z.kind] || "⚠", "mk wx", null);
          });
        }
      });
    },
    choiceClear(keepView) {
      (this.choiceMks || []).forEach((m) => m.remove());
      this.choiceMks = [];
      var map = this.map, had = !!this.choice;
      this.choice = null;
      if (this.$ && this.$("rpanel")) this.$("rpanel").classList.remove("sheet");
      try { ["routechoice-case", "routechoice"].forEach((id) => { if (map && map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none"); }); } catch (e) { /* gone */ }
      if (had && !keepView) this.setFollow(true);
    }
  });
  // ----- The transport lines in their own colours, and their stations -----
  // From OpenStreetMap through Igor's server (zoom-11 squares kept 30 days):
  // each line drawn in its colour with its number along it (the layer
  // « Transports en commun »); each station a badge in its first line's
  // colour — M for the metro, the RER's or Transilien's letter, the tram's
  // number — and, close up, all the lines that call there.
  Object.assign(IgorGpsCard.prototype, {
    tlLayers(map) {
      if (!map || !map.getStyle || map.getSource("igor-tl")) return;
      var font = this.mapboxCfg ? ["DIN Pro Bold", "Arial Unicode MS Bold"] : ["Noto Sans Bold"];
      var line = ["==", ["geometry-type"], "LineString"], pt = ["all", ["==", ["geometry-type"], "Point"], ["any", ["!=", ["get", "mode"], "bus"], [">=", ["zoom"], 15]]];
      var wd = (k) => ["*", k, ["match", ["get", "mode"], "subway", 1, "rer", 1.2, "transilien", 1, "tram", 0.85, 0.75]];
      map.addSource("igor-tl", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "igor-tl-case", type: "line", source: "igor-tl", filter: line, minzoom: 9, layout: { "line-join": "round", "line-cap": "round", visibility: "none" },
        paint: { "line-color": "#ffffff", "line-opacity": 0.55, "line-width": ["interpolate", ["linear"], ["zoom"], 9, wd(2.4), 14, wd(6), 18, wd(10)] } });
      map.addLayer({ id: "igor-tl-line", type: "line", source: "igor-tl", filter: line, minzoom: 9, layout: { "line-join": "round", "line-cap": "round", visibility: "none" },
        paint: { "line-color": ["get", "colour"], "line-width": ["interpolate", ["linear"], ["zoom"], 9, wd(1.4), 14, wd(3.6), 18, wd(6.5)] } });
      map.addLayer({ id: "igor-tl-ref", type: "symbol", source: "igor-tl", filter: ["all", line, ["!=", ["get", "ref"], ""]], minzoom: 13,
        layout: { "symbol-placement": "line", "symbol-spacing": 380, "text-field": ["get", "ref"], "text-font": font, "text-size": 12, visibility: "none" },
        paint: { "text-color": ["get", "colour"], "text-halo-color": "#ffffff", "text-halo-width": 2 } });
      map.addLayer({ id: "igor-tl-stc", type: "circle", source: "igor-tl", filter: pt, minzoom: 12.5,
        paint: { "circle-color": ["get", "colour"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.8,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 12.5, ["+", 6, ["*", 1.6, ["length", ["get", "badge"]]]], 16, ["+", 8, ["*", 2.4, ["length", ["get", "badge"]]]]] } });
      map.addLayer({ id: "igor-tl-stt", type: "symbol", source: "igor-tl", filter: pt, minzoom: 12.5,
        layout: { "text-field": ["get", "badge"], "text-font": font, "text-size": ["interpolate", ["linear"], ["zoom"], 12.5, 9.5, 16, 12.5], "text-allow-overlap": true, "text-ignore-placement": true },
        paint: { "text-color": ["case", ["in", ["get", "colour"], ["literal", ["#FFCE00", "#D5C900", "#F3A4BA", "#98D4E2", "#CEADD2", "#E3B32A", "#83C491"]]], "#1b1f29", "#ffffff"] } });
      map.addLayer({ id: "igor-tl-sts", type: "symbol", source: "igor-tl", filter: ["all", pt, ["!=", ["get", "refs"], ""]], minzoom: 15.2,
        layout: { "text-field": ["get", "refs"], "text-font": font, "text-size": 11, "text-offset": [0, 1.6], "text-anchor": "top", "text-optional": true },
        paint: { "text-color": "#e3eaff", "text-halo-color": "#111a2e", "text-halo-width": 1.4 } });
      map.on("moveend", () => this.tlTick());
    },
    tlVisible() {
      var map = this.map;
      if (!map || !map.getLayer("igor-tl-line")) return;
      var C = this.calquesGet(), lines = !!C.transit, st = this.placesOn() && this.placesFamilies().indexOf("transport") >= 0;
      ["igor-tl-case", "igor-tl-line", "igor-tl-ref"].forEach((id) => map.setLayoutProperty(id, "visibility", lines ? "visible" : "none"));
      ["igor-tl-stc", "igor-tl-stt", "igor-tl-sts"].forEach((id) => map.setLayoutProperty(id, "visibility", st ? "visible" : "none"));
      // The lines in their colours replace the plain rails while known here.
      if (map.getLayer("igor-transit-lines")) map.setLayoutProperty("igor-transit-lines", "visibility", lines && !this.tlAny ? "visible" : "none");
    },
    // The squares in view (zoom 11), asked once; a square still being fetched asked again 25 s later.
    tlTick() {
      var map = this.map;
      if (!map || !this._hass || !this._hass.callApi || !map.getSource("igor-tl")) return;
      var z = map.getZoom(), C = this.calquesGet(), want = (C.transit && z >= 9.5) || (z >= 12.5 && this.placesOn() && this.placesFamilies().indexOf("transport") >= 0);
      if (!want) return;
      var b = map.getBounds(), n = 2048, tx = (lon) => Math.floor((lon + 180) / 360 * n), ty = (lat) => Math.floor((1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * n);
      var x0 = tx(b.getWest()), x1 = tx(b.getEast()), y0 = ty(b.getNorth()), y1 = ty(b.getSouth()), keys = [];
      for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) keys.push("11/" + x + "/" + y);
      if (keys.length > 12) return;
      this.tlTiles = this.tlTiles || {};
      keys.forEach((k) => {
        var T = this.tlTiles[k], now = Date.now();
        if (T && (T.busy || !T.pending || now - T.at < 25000)) return;
        this.tlTiles[k] = { busy: true, at: now, data: T && T.data };
        this._hass.callApi("GET", "nives/transit/lines?t=" + k).then((r) => {
          this.tlTiles[k] = { at: Date.now(), pending: !!(r && r.pending), data: (r && r.data) || (T && T.data) || null };
          this.tlRebuild();
          if (r && r.pending) setTimeout(() => this.tlTick(), 26000);
        }).catch(() => { this.tlTiles[k] = { at: Date.now(), pending: true, data: T && T.data }; setTimeout(() => this.tlTick(), 26000); });
      });
    },
    tlRebuild() {
      var map = this.map, src = map && map.getSource("igor-tl");
      if (!src) return;
      var lines = [], st = [], seen = {};
      Object.keys(this.tlTiles || {}).forEach((k) => {
        var d = this.tlTiles[k].data; if (!d) return;
        (d.lines || []).forEach((f) => lines.push(f));
        (d.stations || []).forEach((f) => { var c = f.geometry.coordinates, id = c[0].toFixed(4) + "," + c[1].toFixed(4) + f.properties.badge; if (!seen[id]) { seen[id] = 1; st.push(f); } });
      });
      src.setData({ type: "FeatureCollection", features: lines.concat(st) });
      var any = st.length > 0 || lines.length > 0;
      if (any !== this.tlAny) {
        this.tlAny = any;
        // The map's own stop icons for metro, rail and tram give way to the badges (their names stay).
        try {
          if (map.getLayer("igor-transit-stops")) map.setLayoutProperty("igor-transit-stops", "icon-image", any
            ? ["match", ["get", "mode"], ["ferry"], "igl|transport|ferry", ""]
            : ["match", ["get", "mode"], ["metro_rail"], "igl|transport|subway-variant", ["tram", "light_rail"], "igl|transport|tram", ["bus"], "igl|transport|bus", ["ferry"], "igl|transport|ferry", "igl|transport|train"]);
        } catch (e) { /* as it was */ }
      }
      this.tlVisible();
    }
  });
  // ----- « Autour de moi »: the view at a walker's eyes -----
  // The camera comes down to the street, the map blurs, and only the places
  // worth it stay sharp: each says where it lies from here (its direction on
  // the compass strip, its distance, the minutes on foot). The phone's own
  // sensors turn the view (compass, gyroscope: the way the back of the phone
  // looks), the finger too; the phone laid flat brings the map back. A touch
  // on a place: the map opens out, the way there is drawn, its vignette shows.
  // Mountains far off stand on the horizon with their height.
  var AR_FILTERS = [["tout", "Tout", null], ["manger", "Manger", ["manger"]], ["voir", "À voir", ["tourisme", "nature"]], ["transport", "Transports", ["transport"]],
    ["courses", "Commerces", ["courses"]], ["argent", "Distributeurs", null, ["atm", "bank", "post", "post_office"]], ["sante", "Santé", ["sante", "services"]],
    ["rando", "Rando", null, ["viewpoint", "drinking_water", "water_point", "spring", "shelter", "alpine_hut", "wilderness_hut", "camp_site", "picnic_site", "toilets", "information"]]];
  var AR_PEAK = "M14,6L10.25,11L13.1,14.8L11.5,16C9.81,13.75 7,10 7,10L1,18H23L14,6Z";
  // Where the back of the phone looks (compass degrees), and how far up from
  // the ground (0: straight down, 90: the horizon) — the W3C's formula.
  function arLook(a, b, g) {
    var r = Math.PI / 180, cA = Math.cos(a * r), sA = Math.sin(a * r), cB = Math.cos(b * r), sB = Math.sin(b * r), cG = Math.cos(g * r), sG = Math.sin(g * r);
    var vx = -cA * sG - sA * sB * cG, vy = -sA * sG + cA * sB * cG, up = Math.acos(Math.max(-1, Math.min(1, cB * cG))) / r;
    // Held flat, the back looks at the ground: the top edge gives the way.
    var hd = Math.hypot(vx, vy) > 0.3 ? (Math.atan2(vx, vy) / r + 360) % 360 : (360 - a) % 360;
    return { heading: hd, up: up };
  }
  // ----- The phone's motion sensors, with its GPS -----
  // Igor Explorer open: beside the GPS, the accelerometer, the gyroscope and
  // the compass (read by the page itself). They tell how you move: still, on
  // foot (the steps counted), in a vehicle; which way the phone looks. Still:
  // the GPS's wandering is not followed. On foot and slow: the arrow faces
  // where the phone looks. On foot without GPS (a station, a covered street):
  // the dot goes on with the steps, 30 s at most. All of it given to Home
  // Assistant with the position. iPhone: allowed at the first touch.
  var SENS_STEP_M = 0.72;
  Object.assign(IgorGpsCard.prototype, {
    sensorsStart() {
      if (this.sensOn || !this.phoneGps()) return;
      this.sensOn = true;
      var S = this.sens = { acc: [], yaw: [], steps: 0, stepAt: 0, lastPeak: 0, hd: null, hdAt: 0, still: 0, motionAt: 0, activity: null, cadence: 0, base: 9.81, above: false };
      this.sensMotion = (e) => {
        var a = e.accelerationIncludingGravity;
        if (!a || a.x == null) return;
        var now = performance.now(), m = Math.hypot(a.x, a.y, a.z);
        S.motionAt = now;
        S.base += (m - S.base) * 0.02;               // gravity, slowly
        // The turn felt (the gyroscope), around the vertical whatever way the
        // phone is held in its support: its rotation projected on gravity.
        S.g = S.g ? [S.g[0] + (a.x - S.g[0]) * 0.05, S.g[1] + (a.y - S.g[1]) * 0.05, S.g[2] + (a.z - S.g[2]) * 0.05] : [a.x, a.y, a.z];
        var rr = e.rotationRate;
        if (rr && rr.alpha != null) {
          var gn = Math.hypot(S.g[0], S.g[1], S.g[2]) || 1;
          var yaw = ((rr.beta || 0) * S.g[0] + (rr.gamma || 0) * S.g[1] + (rr.alpha || 0) * S.g[2]) / gn;   // °/s, left positive
          if (S.activity === "immobile") S.bias = S.bias == null ? yaw : S.bias + (yaw - S.bias) * 0.02;
          var dt = Math.min(0.2, Math.max(0.005, (e.interval > 1 ? e.interval / 1000 : e.interval) || (S.lastM ? (now - S.lastM) / 1000 : 0.02)));
          var dh = -(yaw - (S.bias || 0)) * dt;
          if (Math.abs(yaw - (S.bias || 0)) < 0.6) dh = 0;   // the noise of a straight road
          S.yaw.push([now, dh]); S.gyroAt = now; S.sinceFix = (S.sinceFix || 0) + dh;
          while (S.yaw.length && now - S.yaw[0][0] > 30000) S.yaw.shift();
          this.sensGyroHeading(dh);
        }
        S.lastM = now;
        var d = m - S.base;
        S.acc.push([now, d]);
        while (S.acc.length && now - S.acc[0][0] > 2500) S.acc.shift();
        // A step: the bump above 1.3 m/s², a quarter of a second at least apart.
        if (!S.above && d > 1.3 && now - S.lastPeak > 260) {
          S.above = true;
          if (S.lastPeak && now - S.lastPeak < 1500) { S.steps++; S.stepAt = now; S.cadence = 1000 / (now - S.lastPeak); this.sensStep(); }
          S.lastPeak = now;
        } else if (S.above && d < 0.4) S.above = false;
        if (!S.judgedAt || now - S.judgedAt > 1000) { S.judgedAt = now; this.sensJudge(); }
      };
      this.sensOrient = (e) => {
        var hd = null;
        if (e.webkitCompassHeading != null) hd = e.webkitCompassHeading;
        else if (e.alpha != null && (e.absolute || e.type === "deviceorientationabsolute")) hd = arLook(e.alpha, e.beta || 0, e.gamma || 0).heading;
        if (hd == null || isNaN(hd)) return;
        var sc = window.screen && window.screen.orientation && window.screen.orientation.angle;
        if (e.webkitCompassHeading != null && sc) hd = (hd + sc) % 360;
        S.hd = S.hd == null ? hd : (S.hd + (((hd - S.hd + 540) % 360) - 180) * 0.2 + 360) % 360;
        S.hdAt = performance.now();
      };
      var go = () => {
        window.removeEventListener("devicemotion", this.sensMotion);
        window.removeEventListener("deviceorientationabsolute", this.sensOrient);
        window.removeEventListener("deviceorientation", this.sensOrient);
        window.addEventListener("devicemotion", this.sensMotion);
        window.addEventListener("ondeviceorientationabsolute" in window ? "deviceorientationabsolute" : "deviceorientation", this.sensOrient);
      };
      var M = window.DeviceMotionEvent, O = window.DeviceOrientationEvent;
      if ((M && typeof M.requestPermission === "function") || (O && typeof O.requestPermission === "function")) {
        // Asked at the first touch (a browser that asks wants a gesture).
        var ask = () => {
          this.removeEventListener("pointerdown", ask, true);
          Promise.all([M && M.requestPermission ? M.requestPermission().catch(() => "denied") : "granted", O && O.requestPermission ? O.requestPermission().catch(() => "denied") : "granted"]).then(go, go);
        };
        this.addEventListener("pointerdown", ask, true);
        go();  // some browsers give them without asking anyway
      } else go();
    },
    sensorsStop() {
      if (!this.sensOn) return;
      this.sensOn = false;
      window.removeEventListener("devicemotion", this.sensMotion);
      window.removeEventListener("deviceorientationabsolute", this.sensOrient);
      window.removeEventListener("deviceorientation", this.sensOrient);
    },
    // Still, on foot, or in a vehicle: the shaking of the last 2.5 s, the
    // steps, and the GPS's speed.
    sensJudge() {
      var S = this.sens, now = performance.now();
      if (!S || !S.acc.length) return;
      var n = S.acc.length, mean = S.acc.reduce((t, x) => t + x[1], 0) / n;
      var v = S.acc.reduce((t, x) => t + (x[1] - mean) * (x[1] - mean), 0) / n;
      var gps = this.fix && this.fix.gpsSpeed || 0, walking = now - S.stepAt < 2500 && S.cadence > 1.2 && S.cadence < 3.2;
      var act = gps > 4.5 || (!walking && v > 0.04 && gps > 2) ? "vehicule" : walking ? "pied" : v < 0.015 ? "immobile" : S.activity === "vehicule" && v < 0.6 ? "vehicule" : "immobile";
      if (act === "immobile") { if (!S.stillSince) S.stillSince = now; } else S.stillSince = 0;
      S.activity = act;
    },
    // The degrees turned in the last `ms` (signed, right positive); null
    // without a gyroscope.
    sensTurn(ms) {
      var S = this.sens, now = performance.now();
      if (!S || !S.gyroAt || now - S.gyroAt > 2000) return null;
      var t = 0; for (var i = S.yaw.length - 1; i >= 0 && now - S.yaw[i][0] <= ms; i--) t += S.yaw[i][1];
      return t;
    },
    // On the head unit's support (display_only), rolling: the arrow turns
    // with the car in the bend itself, the GPS then only corrects it.
    sensGyroHeading(dh) {
      if (!dh || !this.config.display_only || this.heading == null) return;
      var S = this.sens, v = this.speedMps ? this.speedMps() : 0;
      if (!(S.activity === "vehicule" || v > 3) || !S.sign) return;
      dh *= S.sign;
      this.heading = (this.heading + dh + 360) % 360;
      if (this.hstate && this.hstate.heading != null) this.hstate.heading = (this.hstate.heading + dh + 360) % 360;
    },
    // Which way the phone's gyroscope counts (phones differ): learnt from the
    // bends the GPS saw too (fast, its course turned 15° or more between two
    // fixes); known after three that agree. Until then the arrow is not
    // turned by it.
    sensLearn(course, gpsSpeed) {
      var S = this.sens;
      if (!S) return;
      var felt = S.sinceFix || 0; S.sinceFix = 0;
      var prev = S.lastCourse; S.lastCourse = isFinite(course) && gpsSpeed > 6 ? course : null;
      if (prev == null || S.lastCourse == null) return;
      var seen = ((S.lastCourse - prev + 540) % 360) - 180;
      if (Math.abs(seen) < 15 || Math.abs(felt) < 8) return;
      S.signVotes = (S.signVotes || 0) + ((seen > 0) === (felt > 0) ? 1 : -1);
      if (S.signVotes >= 3) S.sign = 1; else if (S.signVotes <= -3) S.sign = -1;
    },
    sensStill() { var S = this.sens; return !!(S && S.activity === "immobile" && S.stillSince && performance.now() - S.stillSince > 4000 && performance.now() - S.motionAt < 2000); },
    sensCompass() { var S = this.sens; return S && S.hd != null && performance.now() - S.hdAt < 2000 ? S.hd : null; },
    // A step without GPS for a while: the dot goes on, the way the phone looks.
    sensStep() {
      var S = this.sens, hd = this.sensCompass();
      if (!S || this.config.display_only || S.activity !== "pied" || hd == null || !this.fix || !this.localAt) return;
      var quiet = performance.now() - this.localAt;
      if (quiet < 3000 || quiet > 33000) return;
      var p = this.fix.point, r = hd * Math.PI / 180, k = SENS_STEP_M / 111320;
      var q = [p[0] + Math.sin(r) * k / Math.cos(p[1] * Math.PI / 180), p[1] + Math.cos(r) * k];
      this.sensDR = true;
      try { this.onFix(q, hd, 1.3, new Date().toISOString()); } finally { this.sensDR = false; }
    },
    sensReport() {
      var S = this.sens;
      if (!S) return {};
      return { activity: S.activity || null, steps: S.steps, compass: this.sensCompass() != null ? Math.round(this.sensCompass()) : null };
    }
  });
  Object.assign(IgorGpsCard.prototype, {
    aroundOn() {
      var map = this.map;
      if (!map || this.arOn) return;
      var here = this.livePos || (this.homeHere && this.homeLL) || this.pos || (this.fix && this.fix.point);
      if (!here) { this.toast("Position inconnue pour l'instant", 3000); return; }
      this.closePick(); this.peekClear();
      this.arOn = true; this.arPos = here.slice(); this.arBr = map.getBearing(); this.arPitch = 82; this.arCompass = true; this.arFilter = this.arFilter || "tout";
      this.arItems = []; this.arPeaks = []; this.arEls = {};
      this.follow = false; clearTimeout(this.resume); this.viewKey = null;
      try { if (map.setMaxPitch) { this.arMaxPitch = map.getMaxPitch(); map.setMaxPitch(85); } } catch (e) { /* its own limit */ }
      try { if (this.mapboxCfg && !map.getSource("igor-mbx")) map.addSource("igor-mbx", { type: "vector", url: "mapbox://mapbox.mapbox-streets-v8" }); } catch (e) { /* none */ }
      // The map's own place icons, blurred with the scene, give way to Igor's sharp tags.
      this.arPoiLayers = [];
      ["igor-mbx-poi", "igor-lieux", "igor-lieux-db", "igor-views", "igor-peaks", "igor-transit-stops", "igor-tl-stc", "igor-tl-stt", "igor-tl-sts"].forEach((id) => {
        try { if (map.getLayer(id) && map.getLayoutProperty(id, "visibility") !== "none") { map.setLayoutProperty(id, "visibility", "none"); this.arPoiLayers.push(id); } } catch (e) { /* fine */ }
      });
      if (this.mapboxCfg && map.setConfigProperty) {
        [["showPointOfInterestLabels", false], ["showTransitLabels", false], ["showRoadLabels", true], ["theme", "faded"]].forEach((x) => { try { map.setConfigProperty("basemap", x[0], x[1]); } catch (e) { /* an older style */ } });
      }
      try { if (this.arFree()) { this.arMaxZoom = map.getMaxZoom(); map.setMaxZoom(24); if (map.transform && map.transform.fov) { this.arFov0 = map.transform.fov; map.transform.fov = 60; map.triggerRepaint(); } } } catch (e) { /* its own */ }
      this.arCamKey = null; this.arCam = null; this.arGround = null;
      var card = this.$("card"); card.classList.add("around");
      var ui = document.createElement("div"); ui.id = "aroundUI"; ui.className = "arui";
      var sun = this.sunsetAt(), sunLeft = sun ? (sun - Date.now()) / 60000 : null;
      ui.innerHTML = '<div class="ar-comp" id="arComp"></div><div class="ar-hd" id="arHd"></div>' +
        (sunLeft != null && sunLeft < 120 ? '<div class="ar-sun">☀ coucher à ' + new Date(sun).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ") + ' · ' + (sunLeft < 60 ? Math.round(sunLeft) + " min de jour" : "encore " + Math.floor(sunLeft / 60) + " h " + String(Math.round(sunLeft % 60)).padStart(2, "0")) + '</div>' : "") +
        '<button type="button" class="ar-x" id="arX" title="Revenir à la carte"><ha-icon icon="mdi:close"></ha-icon></button>' +
        '<div class="ar-tags" id="arTags"></div><div class="ar-hint" id="arHint">Tournez-vous, ou glissez le doigt</div>' +
        '<div class="ar-bot"><button type="button" class="ar-back" id="arBack"><ha-icon icon="mdi:map"></ha-icon><span>Carte</span></button><div class="ar-chips" id="arChips"></div>' +
        '<button type="button" class="ar-cb" id="arCb"><ha-icon icon="mdi:compass"></ha-icon><span>Boussole</span></button></div>';
      card.appendChild(ui);
      var $ = (id) => ui.querySelector("#" + id);
      $("arX").addEventListener("click", (ev) => { ev.stopPropagation(); this.aroundOff(); });
      $("arBack").addEventListener("click", (ev) => { ev.stopPropagation(); this.aroundOff(); });
      AR_FILTERS.forEach((f) => {
        var b = document.createElement("button"); b.type = "button"; b.textContent = f[1]; b.dataset.f = f[0];
        b.addEventListener("click", (ev) => { ev.stopPropagation(); this.arFilter = f[0]; this.aroundChips(); this.aroundLoad(); });
        $("arChips").appendChild(b);
      });
      this.aroundChips();
      $("arCb").addEventListener("click", (ev) => { ev.stopPropagation(); this.arCompass = !this.arCompass; this.aroundSensors(this.arCompass); this.aroundCompassBtn(); });
      // The finger turns the view (the compass rests until « Boussole »).
      var drag = null;
      ui.addEventListener("pointerdown", (ev) => { if (ev.target.closest("button,.ar-tag")) return; this.arVel = 0; drag = { x: ev.clientX, br: this.arBr, moved: false, hist: [[performance.now(), ev.clientX]] }; try { ui.setPointerCapture(ev.pointerId); } catch (e) { /* fine */ } });
      ui.addEventListener("pointermove", (ev) => {
        if (!drag) return;
        var dx = ev.clientX - drag.x;
        if (!drag.moved && Math.abs(dx) < 6) return;
        if (!drag.moved) { drag.moved = true; if (this.arCompass) { this.arCompass = false; this.aroundSensors(false); this.aroundCompassBtn(); } }
        this.arBr = (drag.br - dx * this.arFov() / ui.clientWidth + 720) % 360;
        drag.hist.push([performance.now(), ev.clientX]); if (drag.hist.length > 6) drag.hist.shift();
      });
      // Let go while moving: the view goes on turning, slowing down (the finger's speed of the last 0.1 s).
      var up = () => {
        if (drag && drag.moved && drag.hist.length > 1) {
          var a = drag.hist[0], b = drag.hist[drag.hist.length - 1], dt = Math.max(16, b[0] - a[0]);
          if (performance.now() - b[0] < 80) this.arVel = -(b[1] - a[1]) / dt * this.arFov() / ui.clientWidth;   // °/ms
        }
        drag = null;
      };
      ui.addEventListener("pointerup", up); ui.addEventListener("pointercancel", up);
      setTimeout(() => { var h = $("arHint"); if (h) h.classList.add("gone"); }, 4500);
      if (!this.arFree()) map.easeTo({ center: this.arPos, zoom: 18, pitch: Math.min(this.arPitch, map.getMaxPitch ? map.getMaxPitch() : 85), bearing: this.arBr, duration: 1100 });
      this.aroundSensors(true);
      this.aroundGeo(true);
      this.carCheck(true);
      this.aroundLoad();
      setTimeout(() => { if (this.arOn && !(this.arItems || []).some((it) => !it.pin)) this.aroundLoad(); }, 2500);
      setTimeout(() => { if (this.arOn && !(this.arItems || []).some((it) => !it.pin)) this.aroundLoad(); }, 6000);
      var loop = () => { if (!this.arOn) return; this.arRaf = requestAnimationFrame(loop); this.aroundFrame(); };
      this.arRaf = requestAnimationFrame(loop);
    },
    // Back to the map: following again (`keep`: the camera stays for a place
    // just touched).
    aroundOff(keep) {
      if (!this.arOn) return;
      this.arOn = false;
      cancelAnimationFrame(this.arRaf);
      this.aroundSensors(false); this.aroundGeo(false);
      var ui = this.$("aroundUI"); if (ui) ui.remove();
      this.$("card").classList.remove("around");
      try { (this.arPoiLayers || []).forEach((id) => { if (this.map && this.map.getLayer(id)) this.map.setLayoutProperty(id, "visibility", "visible"); }); } catch (e) { /* fine */ }
      this.arPoiLayers = null; this.arVel = 0;
      try { if (this.mapboxCfg && this.map && this.map.setConfigProperty) this.map.setConfigProperty("basemap", "theme", "default"); } catch (e) { /* fine */ }
      this.mbLookKept = null; try { this.mbLookApply(); } catch (e) { /* fine */ }
      try { if (this.map && this.arFov0 && this.map.transform) { this.map.transform.fov = this.arFov0; this.arFov0 = null; } if (this.map && this.arMaxZoom != null) { this.map.setMaxZoom(this.arMaxZoom); this.arMaxZoom = null; } } catch (e) { /* fine */ }
      try { if (this.map && this.map.setMaxPitch && this.arMaxPitch != null) { if (this.map.getPitch() > this.arMaxPitch) this.map.jumpTo({ pitch: this.arMaxPitch }); this.map.setMaxPitch(this.arMaxPitch); } } catch (e) { /* fine */ }
      if (!keep) { this.pitchHold = null; this.setFollow(true); }
    },
    // Mapbox's free camera (the first-person view), where there is one.
    arFree() { var map = this.map; return !!(this.mapboxCfg && window.mapboxgl && window.mapboxgl.MercatorCoordinate && map && map.getFreeCameraOptions && !this.arFreeOff); },
    // The view's width in degrees: the camera's own with the free camera
    // (its field of view, widened to 60° high: Mapbox's most), else a wide strip.
    arFov() {
      var ui = this.$("aroundUI");
      if (this.arFree() && ui && ui.clientHeight) {
        var v = (this.map.transform && this.map.transform.fov) || 60;
        return 2 * Math.atan(Math.tan(v * Math.PI / 360) * ui.clientWidth / ui.clientHeight) * 180 / Math.PI;
      }
      return ui && ui.clientWidth > ui.clientHeight ? 110 : 80;
    },
    aroundChips() { var ui = this.$("aroundUI"); if (ui) ui.querySelectorAll("#arChips button").forEach((b) => b.classList.toggle("on", b.dataset.f === this.arFilter)); },
    aroundCompassBtn() {
      var b = this.$("aroundUI") && this.$("aroundUI").querySelector("#arCb");
      if (!b) return;
      b.classList.toggle("on", !!this.arCompass && !!this.arSensed);
      b.hidden = this.arSensorsNone === true;
    },
    // The phone's compass and gyroscope, read by the page itself (no sensor
    // in Home Assistant needed). iPhone: the permission asked at the touch.
    aroundSensors(on) {
      if (this.arOrient) { window.removeEventListener("deviceorientationabsolute", this.arOrient); window.removeEventListener("deviceorientation", this.arOrient); this.arOrient = null; }
      if (!on) return;
      var go = () => {
        var absEvents = "ondeviceorientationabsolute" in window;
        this.arOrient = (e) => {
          if (!this.arOn || !this.arCompass) return;
          var hd, upA = null;
          if (e.webkitCompassHeading != null) { hd = e.webkitCompassHeading; if (e.beta != null) upA = arLook(0, e.beta, e.gamma || 0).up; }
          else if (e.alpha != null && (e.absolute || absEvents === false || e.type === "deviceorientationabsolute")) { var L = arLook(e.alpha, e.beta || 0, e.gamma || 0); hd = L.heading; upA = L.up; }
          if (hd == null || isNaN(hd)) return;
          if (!this.arSensed || this.arSensorsNone) { this.arSensed = true; this.arSensorsNone = false; this.aroundCompassBtn(); }
          // Smoothed on the circle (the needle shakes otherwise).
          var d = ((hd - this.arBr + 540) % 360) - 180;
          this.arBr = (this.arBr + d * 0.18 + 360) % 360;
          if (upA != null) {
            var pw = Math.max(55, Math.min(85, upA));
            if (Math.abs(pw - this.arPitch) > 1.5) this.arPitch += (pw - this.arPitch) * 0.1;
            // Laid flat a moment: back to the map.
            if (upA < 22) { if (!this.arFlatAt) this.arFlatAt = Date.now(); else if (Date.now() - this.arFlatAt > 1500) { this.arFlatAt = null; this.aroundOff(); } }
            else this.arFlatAt = null;
          }
        };
        window.addEventListener(absEvents ? "deviceorientationabsolute" : "deviceorientation", this.arOrient);
        // Nothing heard in 2 s: a phone (or a computer) without a compass.
        clearTimeout(this.arSenseT);
        this.arSenseT = setTimeout(() => { if (this.arOn && !this.arSensed) { this.arSensorsNone = true; this.aroundCompassBtn(); } }, 2000);
      };
      var D = window.DeviceOrientationEvent;
      // Asked where the browser asks (iPhone; some Chrome too); listened to
      // whatever the answer — silence for 2 s alone hides the button.
      if (D && typeof D.requestPermission === "function") D.requestPermission().then(go, go);
      else if (D) go();
      else { this.arSensorsNone = true; this.aroundCompassBtn(); }
    },
    // The phone's own position, live (GPS Logger's is minutes old): the view
    // stands where you stand.
    aroundGeo(on) {
      if (this.arWatch != null) { try { navigator.geolocation.clearWatch(this.arWatch); } catch (e) { /* gone */ } this.arWatch = null; }
      if (!on || !navigator.geolocation) return;
      try {
        this.arWatch = navigator.geolocation.watchPosition((p) => {
          var c = [p.coords.longitude, p.coords.latitude];
          this.livePos = c; this.livePosAt = Date.now();
          if (!this.arOn) return;
          var moved = gpsDist(this.arPos, c);
          this.arPos = c;
          if (!this.arLoadedAt || gpsDist(this.arLoadedAt, c) > 150) this.aroundLoad();
          else if (moved > 2) this.aroundMeasure();
        }, () => { /* refused: GPS Logger's position */ }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
      } catch (e) { /* no geolocation */ }
    },
    async aroundLoad() {
      var here = this.arPos, f = AR_FILTERS.find((x) => x[0] === this.arFilter) || AR_FILTERS[0];
      this.arLoadedAt = here.slice();
      var subs = f[3] || (f[2] ? Object.keys(GPS_PLACE_OF).filter((k) => f[2].indexOf(GPS_PLACE_OF[k][0]) >= 0) : null);
      var token = (this.arLoadTok = (this.arLoadTok || 0) + 1);
      var got = [];
      try { got = await this.igorNear([here], 900, subs, 150); } catch (e) { got = []; }
      if (token !== this.arLoadTok || !this.arOn) return;
      // Mapbox's own places in the tiles loaded around (Igor's library is
      // no longer built: often empty).
      got = (got || []).concat(this.aroundMbxPlaces(here, 900, subs));
      var off = this.famOffSet ? this.famOffSet() : {};
      this.arItems = (got || []).filter((p) => p && p.name && isFinite(p.lon)).map((p) => {
        var of = GPS_PLACE_OF[p.subclass] || GPS_PLACE_OF[p.class] || ["services", "map-marker"];
        return { key: "p" + (p.id || p.name + p.lon), name: String(p.name).slice(0, 34), kind: GPS_PLACE_FR[p.subclass] || GPS_PLACE_FR[p.class] || "", fam: of[0], icon: of[1],
          ll: [p.lon, p.lat], props: { id: p.id || "", name: p.name, subclass: p.subclass, class: p.class }, rank: p.rank || 3 };
      }).filter((it) => f[2] || f[3] || !off[it.fam]);
      if (this.carAt) this.arItems.push({ key: "car", pin: 1, name: "Votre voiture", kind: this.carSince(), fam: "voiture", icon: "car", ll: this.carAt.ll, props: { name: "Votre voiture", subclass: "car", car: 1, kindLabel: this.carSince() }, rank: 0 });
      var hm = this.homeOf && this.homeOf();
      if (hm && gpsDist(here, hm.ll) > 40) this.arItems.push({ key: "home", pin: 1, home: 1, name: "Maison", kind: "votre maison", fam: "hebergement", icon: "home", ll: hm.ll, props: { name: "Maison", subclass: "house", home: 1 }, rank: 0 });
      this.arPeaks = this.aroundPeaks();
      this.aroundMeasure();
    },
    // The places of Mapbox's tiles loaded around you (mapbox-streets: their
    // name and kind), as Igor's library gives them.
    aroundMbxPlaces(here, radius, subs) {
      var map = this.map, out = [], seen = {};
      if (!map || !map.getSource || !map.getSource("igor-mbx")) return out;
      try {
        (map.querySourceFeatures("igor-mbx", { sourceLayer: "poi_label" }) || []).forEach((f) => {
          var p = f.properties || {}, g = f.geometry, n = p.name_fr || p.name;
          if (!n || !g || g.type !== "Point") return;
          var c = g.coordinates, k = n + c[0].toFixed(4) + c[1].toFixed(4);
          if (seen[k]) return; seen[k] = 1;
          var sub = MBX_MAKI[p.maki] || MBX_CLASS[p.class] || "";
          if (!sub || (subs && subs.indexOf(sub) < 0)) return;
          var d = gpsDist(here, c);
          if (d <= radius) out.push({ id: "", lon: c[0], lat: c[1], class: sub, subclass: sub, name: n, rank: 3, d: d });
        });
      } catch (e) { /* tiles not there yet */ }
      return out.sort((a, b) => a.d - b.d).slice(0, 150);
    },
    // The summits the map's tiles know (names and heights), out to 80 km.
    aroundPeaks() {
      var map = this.map, out = [], seen = {};
      if (!map || !map.getSource || !map.getSource("igor-osm")) return out;
      try {
        (map.querySourceFeatures("igor-osm", { sourceLayer: "mountain_peak" }) || []).forEach((f) => {
          var p = f.properties || {}, c = f.geometry && f.geometry.coordinates, n = p["name:fr"] || p.name;
          if (!n || !c || seen[n]) return; seen[n] = 1;
          var d = gpsDist(this.arPos, c);
          if (d > 300 && d < 80000) out.push({ key: "k" + n, name: String(n).slice(0, 30), peak: true, ele: Number(p.ele) || null, ll: c, props: { name: n, subclass: "peak" } });
        });
      } catch (e) { /* tiles not there yet */ }
      return out.sort((a, b) => (b.ele || 0) - (a.ele || 0)).slice(0, 12);
    },
    aroundMeasure() {
      var here = this.arPos;
      (this.arItems || []).concat(this.arPeaks || []).forEach((it) => { it.d = gpsDist(here, it.ll); it.brg = gpsBearing(here, it.ll); });
      this.arDirty = true;
    },
    aroundFrame() {
      var map = this.map, ui = this.$("aroundUI");
      if (!map || !ui) return;
      var now = performance.now();
      // The swing after the finger: slowing down by itself.
      if (this.arVel) {
        var dtm = Math.min(50, now - (this.arVelAt || now)) || 16;
        this.arBr = (this.arBr + this.arVel * dtm + 720) % 360;
        this.arVel *= Math.pow(0.965, dtm / 16.7);
        if (Math.abs(this.arVel) < 0.002) this.arVel = 0;
      }
      this.arVelAt = now;
      // The map follows the eyes (30 times a second at most).
      if (!this.arCamAt || now - this.arCamAt > 33) {
        var c = map.getCenter(), br = map.getBearing(), p = map.getPitch();
        var want = Math.min(this.arPitch, map.getMaxPitch ? map.getMaxPitch() : 85);
        if (!map.isEasing || !map.isEasing()) {
          // The camera's place eased towards the GPS's (never a hop of a few
          // metres at each fix); standing still, the GPS's wandering is not followed.
          if (!this.arCam) this.arCam = this.arPos.slice();
          var gap = gpsDist(this.arCam, this.arPos);
          if (gap > 300) this.arCam = this.arPos.slice();
          else if (gap > (this.sensStill && this.sensStill() ? 15 : 2)) { this.arCam = [this.arCam[0] + (this.arPos[0] - this.arCam[0]) * 0.08, this.arCam[1] + (this.arPos[1] - this.arCam[1]) * 0.08]; }
          var key = this.arBr.toFixed(1) + "|" + want.toFixed(1) + "|" + this.arCam[0].toFixed(6) + "," + this.arCam[1].toFixed(6);
          if (key !== this.arCamKey) {
            this.arCamKey = key;
            // At your very place, at a walker's eyes: the view turns on the
            // spot, as a head does (Mapbox's free camera) — not round a point.
            if (this.arFree()) {
              try {
                var cam = map.getFreeCameraOptions(), ll = { lng: this.arCam[0], lat: this.arCam[1] };
                if (this.arGround == null || gpsDist(this.arGroundAt || this.arCam, this.arCam) > 20) { this.arGround = map.queryTerrainElevation ? map.queryTerrainElevation(ll) || 0 : 0; this.arGroundAt = this.arCam.slice(); }
                var ground = this.arGround;
                cam.position = window.mapboxgl.MercatorCoordinate.fromLngLat(ll, ground + 2);
                cam.setPitchBearing(want, this.arBr);
                map.setFreeCameraOptions(cam);
              } catch (e) { this.arFreeOff = true; }
            } else if (Math.abs(((this.arBr - br + 540) % 360) - 180) > 0.2 || Math.abs(want - p) > 0.3 || gpsDist([c.lng, c.lat], this.arPos) > 0.5) {
              map.jumpTo({ center: this.arCam, bearing: this.arBr, pitch: want, zoom: 18 });
            }
          }
        }
        this.arCamAt = now;
      }
      var W = ui.clientWidth, H = ui.clientHeight, fov = this.arFov(), br = this.arBr, free = this.arFree();
      var dk = br.toFixed(1) + "|" + W + "|" + H + "|" + (this.arCamKey || "");
      if (this.arDrawn === dk && !this.arDirty) return;
      this.arDrawn = dk; this.arDirty = false;
      var X = (deg) => W / 2 + (((deg - br + 540) % 360) - 180) / (fov / 2) * (W / 2);
      // The compass strip: a mark every 15°, the cardinal points named.
      var comp = ui.querySelector("#arComp"), names = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SO", 270: "O", 315: "NO" }, h = "";
      for (var dg = 0; dg < 360; dg += 15) {
        var x = X(dg);
        if (x < -20 || x > W + 20) continue;
        h += names[dg] != null ? '<b style="left:' + x.toFixed(1) + 'px"' + (dg === 0 ? ' class="n"' : "") + '>' + names[dg] + '</b>' : '<i style="left:' + x.toFixed(1) + 'px"></i>';
      }
      comp.innerHTML = h;
      var cards = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
      ui.querySelector("#arHd").textContent = cards[Math.round(br / 45) % 8] + " " + Math.round(br) + "°";
      // The tags: across by their direction, up by their distance (near
      // low, far high, the summits on the horizon); the nearest first, a tag
      // lifted when it would cover another, the rest left out.
      var tags = ui.querySelector("#arTags"), boxes = [], keep = {}, sides = { l: [], r: [] };
      var top = H * 0.2, low = H * 0.66;
      // The house and the car first: always shown (or their arrow at the edge).
      var all0 = (this.arItems || []).filter((it) => it.d != null), pins = all0.filter((it) => it.pin);
      var list = pins.concat(all0.filter((it) => !it.pin).sort((a, b) => a.d - b.d).slice(0, 40)).concat(this.arPeaks || []);
      var shown = 0;
      list.forEach((it) => {
        if (it.d == null) return;
        var rel = ((it.brg - br + 540) % 360) - 180;
        if (Math.abs(rel) > fov / 2 + 4) {
          // Out of sight: the nearest on each side as an arrow at the edge.
          if (!it.peak) sides[rel < 0 ? "l" : "r"].push(it);
          return;
        }
        if (!it.peak && !it.pin && shown >= 14) return;
        var x = X(it.brg), y = it.peak ? top - 4 + Math.min(1, it.d / 80000) * -10 : low - (Math.log(Math.min(1500, Math.max(20, it.d)) / 20) / Math.log(1500 / 20)) * (low - top - 40);
        // First person: the tag stands on the place itself, as the camera sees it.
        if (free && !it.peak) {
          try { var pp = this.map.project(it.ll); if (isFinite(pp.x) && isFinite(pp.y) && pp.y > 0) { x = pp.x; y = Math.min(H * 0.78, Math.max(top + 30, pp.y)); } } catch (e) { /* by its direction */ }
        }
        var w = it.peak ? 120 : 150, hh = 44, bx = { x: x - w / 2, y: y - hh, w: w, h: hh };
        for (var tries = 0; tries < 4 && boxes.some((o) => bx.x < o.x + o.w && o.x < bx.x + bx.w && bx.y < o.y + o.h && o.y < bx.y + bx.h); tries++) bx.y -= hh + 6;
        if (boxes.some((o) => bx.x < o.x + o.w && o.x < bx.x + bx.w && bx.y < o.y + o.h && o.y < bx.y + bx.h) || bx.y < 70) return;
        boxes.push(bx); shown++;
        keep[it.key] = 1;
        var el = this.aroundTag(it, tags);
        el.style.transform = "translate(" + (x - el.offsetWidth / 2).toFixed(1) + "px," + bx.y.toFixed(1) + "px)";
        var st = el.querySelector(".st"); if (st) st.style.height = Math.max(0, y - bx.y - hh + 30).toFixed(0) + "px";
        el.style.opacity = it.peak ? 0.92 : Math.max(0.55, 1 - it.d / 2400).toFixed(2);
      });
      // Out of sight: up to three a side at the edge (the house and the car
      // first, then the nearest), each an arrow; a touch turns the view to it.
      ["l", "r"].forEach((s0) => {
        sides[s0].sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || a.d - b.d).slice(0, 3).forEach((it, k) => {
          var id = "e" + s0 + k; keep[id] = 1;
          var el = this.arEls[id];
          if (!el) {
            el = this.arEls[id] = document.createElement("button"); el.type = "button"; el.className = "ar-edge " + s0; tags.appendChild(el);
            el.addEventListener("click", (ev) => { ev.stopPropagation(); if (el._it) { this.arCompass = false; this.aroundSensors(false); this.aroundCompassBtn(); this.arBr = el._it.brg; this.arDirty = true; } });
          }
          el._it = it; el.style.top = "calc(38% + " + (k * 58) + "px)";
          el.classList.toggle("pin", !!it.pin);
          el.innerHTML = (s0 === "l" ? "← " : "") + "<b></b><small>" + gpsMetres(it.d) + "</small>" + (s0 === "r" ? " →" : "");
          el.querySelector("b").textContent = it.name;
        });
      });
      Object.keys(this.arEls).forEach((k) => { var el = this.arEls[k]; el.hidden = !keep[k]; });
    },
    aroundTag(it, tags) {
      var el = this.arEls[it.key];
      if (el && el._d === Math.round(it.d / 10)) return el;
      if (!el) {
        el = this.arEls[it.key] = document.createElement("div");
        el.className = "ar-tag" + (it.peak ? " pk" : "");
        el.addEventListener("click", (ev) => { ev.stopPropagation(); this.aroundPick(it); });
        tags.appendChild(el);
      }
      el._d = Math.round(it.d / 10);
      var fam = GPS_PLACE_FAM[it.fam] || { color: "#4f9a3a" }, esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
      var icon = it.peak ? '<svg width="16" height="16" viewBox="0 0 24 24"><path fill="#fff" d="' + AR_PEAK + '"/></svg>' : it.home ? '<svg width="16" height="16" viewBox="0 0 24 24"><path fill="#1c1200" d="M10,20V14H14V20H19V12H22L12,3L2,12H5V20H10Z"/></svg>' : gpsPlaceSvg(it.icon, 16);
      var sub = it.peak ? (it.ele ? Math.round(it.ele) + " m · " : "") + gpsMetres(it.d) : gpsMetres(it.d) + (it.d < 3000 ? " · " + Math.max(1, Math.round(it.d / 75)) + " min à pied" : "") + (it.kind ? " · " + esc(it.kind) : "");
      el.classList.toggle("pin", !!it.pin);
      el.innerHTML = '<div class="c"><i style="background:' + (it.peak ? "#4f9a3a" : it.home ? "#ffb547" : it.key === "car" ? "#2f6fd6" : fam.color) + '">' + icon + '</i><div><b>' + esc(it.name) + '</b><small>' + sub + '</small></div></div><div class="st"></div>';
      return el;
    },
    // A place touched: the map opens out on you and it, the way there drawn,
    // its vignette on it.
    aroundPick(it) {
      var map = this.map, here = this.arPos.slice(), br = this.arBr;
      this.aroundOff(true);
      this.follow = false; this.$("recenter").hidden = false; clearTimeout(this.resume);
      var far = it.d > 20000;
      var go = () => {
        map.off("moveend", go);
        if (!this.$("card")) return;
        this.placeVignette({ props: it.props, ll: it.ll });
        if (!far) this.peekRoute(here, it.ll, it.d > 4000 ? "car" : "pedestrian");
      };
      try {
        map.on("moveend", go);
        map.fitBounds([[Math.min(here[0], it.ll[0]), Math.min(here[1], it.ll[1])], [Math.max(here[0], it.ll[0]), Math.max(here[1], it.ll[1])]],
          { padding: { top: 190, bottom: 230, left: 50, right: 50 }, bearing: br, pitch: 35, maxZoom: 17.5, duration: 1400 });
      } catch (e) { go(); }
    },
    // The way there, drawn as it is found (dots on foot, a line by car); gone
    // with the vignette.
    async peekRoute(from, to, mode) {
      var tok = (this.peekTok = (this.peekTok || 0) + 1), r = null;
      try {
        var res = await this._hass.callWS({ type: "call_service", domain: "nives", service: "route", return_response: true,
          service_data: { from: [from[1], from[0]], to: [to[1], to[0]], via: [], avoid: [], avoid_types: [], route_type: "fastest", mode: mode } });
        r = res && res.response && res.response.route;
      } catch (e) { r = null; }
      var map = this.map;
      if (tok !== this.peekTok || !map || !this._pick) return;
      var co = r && r.coords && r.coords.length > 1 ? r.coords : [from, to];
      var foot = mode === "pedestrian";
      if (!map.getSource("igor-peek")) {
        map.addSource("igor-peek", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "igor-peek-case", type: "line", source: "igor-peek", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#0b1a2e", "line-width": 9, "line-opacity": 0.55 } });
        map.addLayer({ id: "igor-peek", type: "line", source: "igor-peek", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#4aa3ff", "line-width": 5 } });
      }
      try { map.setPaintProperty("igor-peek", "line-dasharray", foot ? [0.2, 1.8] : [1, 0]); } catch (e) { /* fine */ }
      var t0 = performance.now(), n = co.length;
      var step = () => {
        if (tok !== this.peekTok || !map.getSource("igor-peek")) return;
        var k = Math.min(1, (performance.now() - t0) / 900), m = Math.max(2, Math.round(n * k));
        map.getSource("igor-peek").setData({ type: "Feature", geometry: { type: "LineString", coordinates: co.slice(0, m) }, properties: {} });
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      if (r && r.duration) this.toast((foot ? "À pied" : "En voiture") + " · " + Math.max(1, Math.round(r.duration / 60)) + " min · " + gpsMetres(r.distance || 0), 5000);
    },
    peekClear() {
      this.peekTok = (this.peekTok || 0) + 1;
      try { var s = this.map && this.map.getSource && this.map.getSource("igor-peek"); if (s) s.setData({ type: "FeatureCollection", features: [] }); } catch (e) { /* fine */ }
    }
  });
  Object.assign(IgorGpsCard.prototype, {
    // ----- what the card shows: kept by this screen -----
    loadLayers() {
      // The screen keeps its own word: what the driver showed last time
      // comes back (this screen's localStorage), the card's judgement under
      // it - the usual places of the road wide open, the new drawers shut
      // until the layers' panel opens them.
      var c = this.config, saved = null;
      try { saved = JSON.parse(window.localStorage.getItem("igor-gps-layers-2") || "null"); } catch (e) { saved = null; }
      var pois = Array.isArray(c.pois) ? c.pois : GPS_POI_DEFAULT;
      this.layers = { cameras: saved ? (saved.cameras ? "radar" : false) : "radar" };
      Object.keys(GPS_POI).forEach((k) => {
        if (k === "camera") return;
        if (saved && k in saved) this.layers[k] = !!saved[k];
        else this.layers[k] = pois.indexOf(k) >= 0;
      });
      this.applyLayers();
    },

    // The layers' word is written twice: on the screen (instant, the next
    // read takes it) and in the house itself (frontend/set_user_data, kept
    // by Home Assistant for this user) — a screen reset, a browser emptied,
    // an app closed elsewhere: the house remembers what the screen forgets.
    // A silent write either way: no storage, no matter.
    saveLayers() {
      var v = {};
      Object.keys(GPS_POI).forEach((k) => { v[k] = k === "camera" ? !!(this.layers.cameras && this.layers.cameras !== "off") : !!this.layers[k]; });
      try { window.localStorage.setItem("igor-gps-layers-2", JSON.stringify(v)); } catch (e) { /* no storage */ }
      if (this._hass && this._hass.callWS) this._hass.callWS({ type: "frontend/set_user_data", key: "igor-gps-layers-2", value: v }).catch(() => {});
    },

    // The house's word, read once the first time the card sees the house:
    // it wins on the screen's own copy (it survived what the screen did not).
    syncLayers() {
      if (this.layersSynced || !this._hass || !this._hass.callWS) return;
      this.layersSynced = true;
      this._hass.callWS({ type: "frontend/get_user_data", key: "igor-gps-layers-2" }).then((r) => {
        var v = r && r.value;
        if (!v || typeof v !== "object") return;
        var changed = false;
        Object.keys(GPS_POI).forEach((k) => {
          if (!(k in v)) return;
          var want = k === "camera" ? (v[k] ? "radar" : false) : !!v[k];
          if (this.layers[k] !== want) { this.layers[k] = want; changed = true; }
        });
        if (!changed) return;
        try { window.localStorage.setItem("igor-gps-layers-2", JSON.stringify(this.layers)); } catch (e) { /* no storage */ }
        this.applyLayers();
      }).catch(() => { /* no house word */ });
    },

    // The layers' panel: one line a kind, its colour beside its name, the
    // cameras first. A touch on the button opens or closes it; a touch on a
    // line re-draws the map at once and keeps the word.
    openLayers() {
      // The look shared with the head unit (`settings:`): its window, not the old list of places.
      if (this.config.settings && this._hass) {
        if (this.m3win && this.m3win.isConnected) { this.m3win.close(); this.m3win = null; return; }
        this.m3win = openMap3dWindow(this._hass, this.config.settings, this.root, this);
        return;
      }
      var p = this.$("lpanel");
      if (!p) return;
      if (!p.hidden) { p.hidden = true; return; }
      p.innerHTML = "";
      var head = document.createElement("b");
      head.textContent = "Couches";
      p.appendChild(head);
      Object.keys(GPS_POI).forEach((k) => {
        var row = document.createElement("label");
        var box = document.createElement("input");
        box.type = "checkbox";
        box.checked = k === "camera" ? !!(this.layers.cameras && this.layers.cameras !== "off") : !!this.layers[k];
        box.addEventListener("change", () => {
          if (k === "camera") this.layers.cameras = box.checked ? "radar" : false;
          else this.layers[k] = box.checked;
          this.saveLayers();
          this.applyLayers();
        });
        var dot = document.createElement("span");
        dot.className = "dot";
        dot.style.background = GPS_POI[k].color;
        var name = document.createElement("span");
        name.textContent = GPS_POI[k].name;
        row.appendChild(box); row.appendChild(dot); row.appendChild(name);
        p.appendChild(row);
      });
      p.hidden = false;
    },

    // The kinds asked from OpenStreetMap: those shown, and the cameras when warned about.
    poiKinds() {
      var L = this.layers || {}, out = [];
      Object.keys(GPS_POI).forEach((k) => { if (k === "camera" ? L.cameras && L.cameras !== "off" : L[k]) out.push(k); });
      // The base map draws its own places (TomTom 3D): Igor adds only what it
      // has better — the cameras, and the stations with their prices.
      // The places are the library's alone: Overpass only for the radars and the stations (their prices).
      out = out.filter((k) => k === "camera" || k === "fuel");
      return out;
    },
    // The map's own places carry the stations: Mapbox's (style « Mapbox »).
    basePois() { return !!(this.mapboxCfg && !this.mbIgor()); },
    // The map's places: Igor's own (its library of OpenStreetMap's places,
    // in Igor's pins), or none. TomTom's own places are never drawn any more
    // (an old « tous » reads as Igor's): one drawing on every screen, the
    // phone's, the car's second screen and the dashboards alike.
    // Always every place, on every screen (the owner's choice).
    placesMode() { return "igor"; },
    placesOn() { return !this.poiOff; },
    // The families the settings keep (« Lieux » tab: every one by default).
    // A car route running: the car's places (stations, parkings, charging,
    // garages, washes, rest areas, radars) half as large again, the others
    // as they are; no car route: all at their size. The « Stations » button
    // comes with the car route and goes with it.
    drivingSize() {
      var map = this.map;
      var carTrip = !!(this.route && (!this.byCar || this.byCar()));
      try { if (this.config.controls === "dock" && !this.config.display_only) this.$("fuel").hidden = !carTrip; } catch (e) { /* no dock */ }
      if (!map || !map.getLayer || carTrip === this.drvBig) return;
      this.drvBig = carTrip;
      var k = carTrip ? 1.5 : 1, car = ["literal", ["camera", "fuel", "parking", "charging", "rest", "car_wash", "car_repair"]];
      var only = { "pois-icons": ["in", ["get", "kind"], car], "igor-lieux": ["in", "igl|voiture|", gpsPlaceExprs().icon], "igor-lieux-db": ["in", "igl|voiture|", gpsPlaceExprs().icon], "igor-mbx-poi": ["in", "igl|voiture|", gpsMbxExprs()] };
      Object.keys(only).forEach((id) => {
        if (!map.getLayer(id)) return;
        var base = (this.sizeBase = this.sizeBase || {})[id] || (this.sizeBase[id] = map.getLayoutProperty(id, "icon-size"));
        try { map.setLayoutProperty(id, "icon-size", k === 1 ? base : scaleSize(base, k, only[id])); } catch (e) { /* as it was */ }
      });
    },
    placesFamilies() { var off = this.famOffSet(); return Object.keys(GPS_PLACE_FAM).filter((f) => !off[f]); },
    famOffSet() {
      if (!this.famOff) { try { this.famOff = JSON.parse(window.localStorage.getItem("igor-place-fam-off") || "{}") || {}; } catch (e) { this.famOff = {}; } }
      return this.famOff;
    },
    famAll() { return !Object.keys(this.famOffSet()).length; },
    // « Lieux »: which kinds of places the map shows (each on or off), kept on this screen.
    placesSheet() {
      var old = this.$("ptypes");
      if (old) { old.remove(); return; }
      var off = this.famOffSet(), d = document.createElement("div");
      d.id = "ptypes"; d.className = "ptypes";
      var draw = () => {
        var all = Object.keys(GPS_PLACE_FAM), none = all.every((f) => off[f]);
        var C = this.calquesGet();
        d.innerHTML = '<div class="pt-h"><b>Calques</b><button type="button" class="pt-x" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="pt-c"></div>' +
          '<div class="pt-h" style="margin-top:14px"><b>Lieux sur la carte</b><button type="button" class="pt-all">' + (none ? "Tout afficher" : "Tout masquer") + '</button></div><div class="pt-g"></div>';
        var cg = d.querySelector(".pt-c");
        [["trails", "mdi:hiking", "Sentiers de randonnée", "GR, GRP, PR"], ["gpx", "mdi:map-marker-path", "Mes tracés GPX", (this.gpxList ? this.gpxList().length : 0) + " tracé(s) · importer, afficher, préparer avec Igor"], ["relief", "mdi:terrain", "Relief et altitudes", "relief 3D, ombrage, courbes de niveau"], ["transit", "mdi:subway-variant", "Transports en commun", "métro, RER et train, tram · arrêts et gares"], ["souvenirs", "mdi:image-multiple", "Souvenirs", "vos photos Nextcloud, là où elles ont été prises"], ["ign", "mdi:map-legend", "Carte IGN", "le Plan IGN (Géoplateforme) sous la carte : chemins, lieux-dits"]].forEach((x) => {
          var on = x[0] === "trails" ? !!this.trailsOn : x[0] === "gpx" ? true : !!C[x[0]], b = document.createElement("button");
          b.type = "button"; b.className = on ? "on" : ""; b.style.setProperty("--fc", "var(--acc)");
          b.innerHTML = '<ha-icon icon="' + x[1] + '"></ha-icon><span>' + x[2] + '<small>' + x[3] + '</small></span>';
          if (x[0] === "gpx") { b.className = "gpx"; b.addEventListener("click", (ev) => { ev.stopPropagation(); d.remove(); ["panel", "rpanel", "fpanel"].forEach((id) => { var pn = this.$(id); if (pn) pn.hidden = true; }); this.$("hpanel").hidden = false; if (this.hikeRedraw) this.hikeRedraw(); }); cg.appendChild(b); return; }
          b.addEventListener("click", (ev) => { ev.stopPropagation(); this.calqueSet(x[0], !on); draw(); });
          cg.appendChild(b);
        });
        var g = d.querySelector(".pt-g");
        all.forEach((f) => {
          var F = GPS_PLACE_FAM[f], b = document.createElement("button");
          b.type = "button"; b.className = off[f] ? "" : "on"; b.style.setProperty("--fc", F.color);
          b.innerHTML = '<i></i><span>' + F.name + '</span>';
          b.addEventListener("click", (ev) => { ev.stopPropagation(); if (off[f]) delete off[f]; else off[f] = 1; save(); });
          g.appendChild(b);
        });
        d.querySelector(".pt-all").addEventListener("click", (ev) => { ev.stopPropagation(); if (none) all.forEach((f) => delete off[f]); else all.forEach((f) => { off[f] = 1; }); save(); });
        d.querySelector(".pt-x").addEventListener("click", (ev) => { ev.stopPropagation(); d.remove(); });
      };
      var save = () => {
        try { window.localStorage.setItem("igor-place-fam-off", JSON.stringify(off)); } catch (e) { /* this time only */ }
        var all = Object.keys(GPS_PLACE_FAM);
        this.poiOff = all.every((f) => off[f]);
        this.$("places").classList.toggle("on", !this.poiOff);
        try { this.placesApply(); } catch (e) { /* no map yet */ }
        draw();
      };
      d.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      draw();
      this.$("card").appendChild(d);
    },
    placesLayer(map, font) {
      if (!map || map.getLayer("igor-lieux")) return;
      if (!map._iglMissing) {
        map._iglMissing = true;
        map.on("styleimagemissing", (e) => {
          var id = e && e.id;
          if (id && id.indexOf("igl-shield-") === 0 && !map.hasImage(id)) { try { gpsShieldImage(map, id); } catch (err) { /* plain text */ } return; }
          if (!id || id.indexOf("igl|") !== 0 || map.hasImage(id)) return;
          var parts = id.split("|");
          try { map.addImage(id, gpsPlaceIcon(parts[1], parts[2]), { pixelRatio: 4 }); } catch (err) { /* drawn next time */ }
        });
      }
      try {
        if (!map.getSource("igor-osm")) map.addSource("igor-osm", { type: "vector", url: this.config.places_tiles || GPS_PLACE_TILES, attribution: "© OpenStreetMap · OpenFreeMap" });
        var X = gpsPlaceExprs();
        // The driver's places (« Voiture » pins: stations, parkings, garages,
        // charging, washes) larger; the others smaller.
        var sizeFor = (icon) => { var car = ["in", "igl|voiture|", icon]; return ["interpolate", ["linear"], ["zoom"], 12, ["case", car, 1.1, 0.7], 15, ["case", car, 1.35, 0.85], 18, ["case", car, 1.7, 1.05]]; };
        var layout = {
          "icon-image": X.icon,
          "icon-size": sizeFor(X.icon),
          "icon-anchor": "bottom",
          "icon-padding": 2,
          // The views first (a walker's map), then by importance.
          "symbol-sort-key": ["case", ["==", ["get", "subclass"], "viewpoint"], -1, ["coalesce", ["get", "rank"], 99]],
          visibility: this.placesOn() ? "visible" : "none"
        };
        map.addLayer({ id: "igor-lieux", type: "symbol", source: "igor-osm", "source-layer": "poi", minzoom: 15, filter: this.placesFilter(), layout: layout, paint: this.placesPaint() });
        // On Mapbox: Mapbox's own places (well placed), in the same pins —
        // the fuel apart (the Ministry's stations, with their prices).
        if (this.mapboxCfg && !map.getLayer("igor-mbx-poi")) {
          if (!map.getSource("igor-mbx")) map.addSource("igor-mbx", { type: "vector", url: "mapbox://mapbox.mapbox-streets-v8" });
          map.addLayer({ id: "igor-mbx-poi", type: "symbol", source: "igor-mbx", "source-layer": "poi_label", minzoom: 15,
            filter: ["!", ["in", ["get", "maki"], ["literal", ["fuel", "bus", "rail-light", "entrance"]]]],
            layout: { "icon-image": gpsMbxExprs(), "icon-size": sizeFor(gpsMbxExprs()), "icon-anchor": "bottom", "icon-padding": 2,
              "symbol-sort-key": ["coalesce", ["get", "filterrank"], 5], visibility: this.placesOn() && this.mbIgor() ? "visible" : "none" } });
        }
        // On Mapbox: the views not to miss and the summits (OpenStreetMap),
        // over Mapbox's own places — as Organic Maps shows them.
        if (this.mapboxCfg && !map.getLayer("igor-views")) {
          var vis = this.placesOn() ? "visible" : "none", vIcon = "igl|tourisme|binoculars";
          map.addLayer({ id: "igor-views", type: "symbol", source: "igor-osm", "source-layer": "poi", minzoom: 12, filter: ["==", ["get", "subclass"], "viewpoint"],
            layout: Object.assign({}, layout, { "icon-image": vIcon, "icon-size": sizeFor(vIcon), visibility: vis }), paint: this.placesPaint() });
          var pk = { "text-field": ["concat", "▲ ", ["get", "name"], ["case", ["has", "ele"], ["concat", " · ", ["to-string", ["get", "ele"]], " m"], ""]],
            "text-size": 12, "text-anchor": "top", "text-offset": [0, 0.3], visibility: vis };
          if (layout["text-font"]) pk["text-font"] = layout["text-font"];
          map.addLayer({ id: "igor-peaks", type: "symbol", source: "igor-osm", "source-layer": "mountain_peak", minzoom: 11, filter: ["has", "name"], layout: pk, paint: this.placesPaint() });
        }
        // The same drawing, from Igor's own library on Home Assistant.
        if (!map.getSource("igor-db")) map.addSource("igor-db", { type: "geojson", data: this.dbData || { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "igor-lieux-db", type: "symbol", source: "igor-db", minzoom: 15, filter: this.placesFilter(), layout: Object.assign({}, layout, { visibility: "none" }), paint: this.placesPaint() });
        this.dbMode = null; this.dbSig = null;  // a new style: the library's tiles read again at once
        if (!map._iglDb) { map._iglDb = true; map.on("moveend", () => this.dbTick()); }
        this.dbTick();
      } catch (e) { if (this.config.debug) this.message("lieux : " + (e && e.message)); }
    },
    // Igor's library (/api/nives/places): the map's tiles of places, z14
    // close up (all of them), z12-13 farther (the ones seen from far); each
    // kept on this screen (IndexedDB) and read again after a week. Where the
    // library covers every tile on screen, it alone is drawn; elsewhere (its
    // squares still being gathered), OpenFreeMap's places stand in. Without
    // network, the copies kept on the phone are drawn, however old.
    dbStatus() {
      if (this.mapboxCfg) return;  // Mapbox's own places: no library asked
      var t = Date.now();
      if (this.dbStatAt && t - this.dbStatAt < (this.dbStat ? 300000 : 60000)) return;
      this.dbStatAt = t;
      if (!this._hass || !this._hass.callApi) return;
      this._hass.callApi("GET", "nives/places/status").then((r) => { this.dbStat = r && r.ok ? r : null; this.dbTick(); }).catch(() => { this.dbStat = this.dbStat || null; });
    },
    dbTick() {
      var map = this.map;
      this.dbStatus();
      if (this.mapboxCfg) return;  // on Mapbox, Mapbox's own places are drawn (the library still gives the sheets)
      if (!map || !map.getLayer || !map.getLayer("igor-lieux-db")) return;
      // Only close up (zoom 15 and in): farther, the pins would smother the map.
      var z = map.getZoom(), tz = z >= 14.5 ? 14 : 0;
      if (!tz || !this.placesOn()) return;
      var bb = map.getBounds(), n = Math.pow(2, tz);
      var tx = (lon) => Math.floor((lon + 180) / 360 * n), ty = (lat) => { var r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); };
      var x0 = tx(bb.getWest()), x1 = tx(bb.getEast()), y0 = ty(bb.getNorth()), y1 = ty(bb.getSouth()), keys = [];
      for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) if (keys.length < 36) keys.push(tz + "/" + x + "/" + y);
      // The same tiles as the last time, all known: nothing to do (the map
      // moves at every frame while driving).
      var sig = keys.join(",") + "|" + (this.dbStat ? this.dbStat.places : 0), tnow = Date.now();
      if (sig === this.dbSig && tnow - (this.dbSigAt || 0) < 60000) return;
      if (this.dbBusy) return;
      this.dbSig = sig; this.dbSigAt = tnow;
      var mem = this.dbTiles || (this.dbTiles = {}), seq = this.dbSeq = (this.dbSeq || 0) + 1, WEEK = 7 * 86400000;
      var one = (k) => {
        var m = mem[k];
        if (m && Date.now() - m.at < (m.complete ? WEEK : 600000)) return Promise.resolve(m);
        return gpsStoreGet("lieux:" + k).then((kept) => {
          if (kept && Date.now() - kept.at < WEEK) { mem[k] = kept; return kept; }
          if (!this.dbStat || !this.dbStat.places) return kept || null;
          return this._hass.callApi("GET", "nives/places?t=" + k).then((r) => {
            if (!r || !r.ok) return kept || null;
            var v = { at: Date.now(), complete: !!r.complete, f: r.f || [] };
            mem[k] = v; if (v.complete) gpsStorePut("lieux:" + k, v);
            return v;
          }).catch(() => kept || null);  // no network: the copy kept, however old
        });
      };
      this.dbBusy = true;
      Promise.all(keys.map(one)).then((tiles) => {
        this.dbBusy = false;
        if (seq !== this.dbSeq || !this.map) return;
        var ok = tiles.length && tiles.every((t) => t && t.complete), seen = {}, feats = [], named = {};
        // One place, one pin: the same name in the same family within 300 m
        // is the same place told twice (a station's entrances, a shop's two
        // nodes) — the best-ranked one stays, the others go.
        var famOf = (r) => { var o = GPS_PLACE_OF[r[4]] || GPS_PLACE_OF[r[3]]; return o ? o[0] : r[3]; };
        var rows = [];
        if (ok) tiles.forEach((t) => t.f.forEach((r) => { if (!seen[r[0]]) { seen[r[0]] = 1; rows.push(r); } }));
        rows.sort((a, b) => a[6] - b[6]);
        rows.forEach((r) => {
          var nm = String(r[5] || "").toLowerCase().replace(/[^a-z0-9àâäéèêëîïôöùûüç]+/g, " ").trim();
          if (nm) {
            var key = famOf(r) + "|" + nm, prev = named[key] || [];
            if (prev.some((q) => gpsDist(q, [r[1], r[2]]) < 300)) return;
            prev.push([r[1], r[2]]); named[key] = prev;
          }
          feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [r[1], r[2]] }, properties: { id: r[0], class: r[3], subclass: r[4], name: r[5], rank: r[6] } });
        });
        if (ok) { this.dbData = { type: "FeatureCollection", features: feats }; var src = map.getSource("igor-db"); if (src) src.setData(this.dbData); }
        if (ok !== this.dbMode) { this.dbMode = ok; this.placesApply(); }
        this.dbTick();  // the view moved on while the tiles came: its own turn
      });
    },
    // Every family, but not the bus and tram stops (dozens of « Gare de… »
    // around a station, each named after it), the information boards nor
    // the fuel (the Ministry's stations are drawn apart, with their prices).
    placesFilter() {
      var sub = ["coalesce", ["get", "subclass"], ["get", "class"]];
      return ["all", ["in", gpsPlaceExprs().fam, ["literal", this.placesFamilies()]],
        ["!", ["in", sub, ["literal", ["bus_stop", "tram_stop", "information", "fuel", "bus", "aerialway"]]]],
        ["!", ["in", ["get", "class"], ["literal", ["fuel", "bus"]]]]];
    },
    placesPaint() {
      var day = this.ttStyle ? this.ttStyle.indexOf("Dark") < 0 : this.config.theme === "clair";
      return day ? { "text-color": "#28323d", "text-halo-color": "#ffffff", "text-halo-width": 1.4 }
        : { "text-color": "#e9e4da", "text-halo-color": "#07080a", "text-halo-width": 1.4 };
    },
    // The settings changed (or day became night): the layer follows.
    placesApply() {
      var map = this.map;
      if (!map || !map.getLayer || !map.getLayer("igor-lieux")) return;
      var on = this.placesOn(), db = !!this.dbMode && !!map.getLayer("igor-lieux-db"), mbx = !!this.mapboxCfg && !!map.getLayer("igor-mbx-poi");
      map.setLayoutProperty("igor-lieux", "visibility", on && !db && !mbx ? "visible" : "none");
      if (map.getLayer("igor-lieux-db")) map.setLayoutProperty("igor-lieux-db", "visibility", on && db && !mbx ? "visible" : "none");
      if (mbx) {
        var fams = this.placesFamilies(), ic = gpsMbxExprs();
        map.setLayoutProperty("igor-mbx-poi", "visibility", on && (this.mbIgor() || !this.famAll()) ? "visible" : "none");
        if (map.getLayer("igor-views")) map.setLayoutProperty("igor-views", "visibility", on && fams.indexOf("tourisme") >= 0 ? "visible" : "none");
        if (map.getLayer("igor-peaks")) map.setLayoutProperty("igor-peaks", "visibility", on && fams.indexOf("nature") >= 0 ? "visible" : "none");
        try { if (map.getLayer("igor-transit-stops")) this.stopsLayer(map); } catch (e) { /* the stops as they were */ }
        if (map.getLayer("igor-transit-stops")) map.setLayoutProperty("igor-transit-stops", "visibility", on && fams.indexOf("transport") >= 0 ? "visible" : "none");
        map.setFilter("igor-mbx-poi", ["all", ["!", ["in", ["get", "maki"], ["literal", ["fuel", "bus", "rail-light", "entrance"]]]],
          ["any"].concat(fams.map((f) => ["in", "igl|" + f + "|", ic]))]);
      }
      this.mbLookApply();
      var sig = this.placesFamilies().join(",");
      if (sig !== this.placesSig) { this.placesSig = sig; ["igor-lieux", "igor-lieux-db"].forEach((id) => { if (map.getLayer(id)) map.setFilter(id, this.placesFilter()); }); }
      var P = this.placesPaint();
      ["igor-lieux", "igor-lieux-db"].forEach((id) => { if (map.getLayer(id)) Object.keys(P).forEach((k) => map.setPaintProperty(id, k, P[k])); });
    },
    // The finger on one of them (a little square around it: an icon is small).
    // The road under the finger, from the map's own lines (TomTom's or the
    // spare map's): its name and number, or null.
    roadAt(point) {
      var map = this.map;
      if (!map || !point) return null;
      try {
        var fs = map.queryRenderedFeatures([[point.x - 10, point.y - 10], [point.x + 10, point.y + 10]]) || [];
        for (var i = 0; i < fs.length; i++) {
          var f = fs[i], l = f.layer || {}, n = (l.id + " " + (l["source-layer"] || "")).toLowerCase(), p = f.properties || {};
          if (l.type !== "line" || /^igor|^route|^trail|^man|^alt|^incidents/.test(l.id) || !/road|street|transport|highway|major|minor|motorway/.test(n)) continue;
          var nm = p["name:fr"] || p.name || p.street_name || p.road_name || "";
          var ref = String(p.shield_text || p.ref || p.road_number || "").split(";")[0];
          if (nm || ref) return { name: String(nm || ref).slice(0, 60), ref: nm ? ref : "" };
        }
      } catch (e) { /* none */ }
      return null;
    },
    placeAt(point) {
      var map = this.map;
      if (!map || !point) return null;
      // Mapbox's own places (style « Mapbox »): its « poi » set, read as Igor's kinds.
      if (this.mapboxCfg && !this.mbIgor()) {
        var mf = null, box = [[point.x - 14, point.y - 14], [point.x + 14, point.y + 14]];
        try { mf = (map.queryRenderedFeatures(box, { target: { featuresetId: "poi", importId: "basemap" } }) || [])[0]; } catch (e) { mf = null; }
        if (!mf && this.mbxHit && Date.now() - this.mbxHit.at < 600) mf = this.mbxHit.f;
        if (mf) {
          var mp = mf.properties || {}, g = mf.geometry || {};
          var kind = MBX_MAKI[mp.maki] || MBX_CLASS[mp.class] || MBX_CLASS[mp.group] || "";
          return { props: { name: mp.name || mp.name_fr || "", subclass: kind, class: MBX_CLASS[mp.class] || MBX_CLASS[mp.group] || kind, mbx: 1 },
            ll: g.type === "Point" ? g.coordinates : (this.mbxHit && this.mbxHit.ll) || null };
        }
      }
      if (!map.getLayer("igor-lieux")) return null;
      try {
        var f = (map.queryRenderedFeatures([[point.x - 14, point.y - 14], [point.x + 14, point.y + 14]], { layers: ["igor-transit-stops", "igor-views", "igor-mbx-poi", "igor-lieux", "igor-lieux-db", "igor-tl-stc"].filter((id) => map.getLayer(id)) }) || [])[0];
        if (!f) return null;
        var pp = f.properties || {};
        // A Mapbox place: its Maki name read as the card's own kind.
        if (f.layer && f.layer.id === "igor-transit-stops") pp = { name: pp.name || "", subclass: { metro_rail: "subway", tram: "tram_stop", light_rail: "tram_stop", bus: "bus_stop", ferry: "ferry_terminal" }[pp.mode] || "station", class: "railway", mbx: 1 };
        if (f.layer && f.layer.id === "igor-tl-stc") pp = { name: "Station" + (pp.refs ? " · " + pp.refs : ""), subclass: pp.mode === "tram" ? "tram_stop" : pp.mode === "subway" ? "subway" : "station", class: "railway" };
        if (f.layer && f.layer.id === "igor-mbx-poi") pp = { name: pp.name || pp.name_fr || "", subclass: MBX_MAKI[pp.maki] || MBX_CLASS[pp.class] || "", class: MBX_CLASS[pp.class] || "", mbx: 1, category: pp.category_en || "" };
        return { props: pp, ll: f.geometry && f.geometry.coordinates };
      } catch (e) { return null; }
    },
    // The vignette's extras (Foursquare, the web), from Igor's server.
    placeMore(at, name, kind) {
      if (!this._hass || !this._hass.callApi || !name) return Promise.resolve(null);
      return this._hass.callApi("GET", "nives/place/more?lat=" + at.lat.toFixed(6) + "&lon=" + at.lon.toFixed(6) + "&name=" + encodeURIComponent(name) + "&kind=" + encodeURIComponent(kind || ""))
        .then((r) => (r && r.ok ? r : null)).catch(() => null);
    },
    // A stop's next departures (PRIM in Île-de-France, the SNCF elsewhere).
    transitAt(at, name) {
      if (!this._hass || !this._hass.callApi) return Promise.resolve(null);
      return this._hass.callApi("GET", "nives/transit?lat=" + at.lat.toFixed(6) + "&lon=" + at.lon.toFixed(6) + "&name=" + encodeURIComponent(name || ""))
        .catch(() => null);
    },
    // A place's sheet: what the tile says, then OpenStreetMap's own tags
    // (hours, phone, site, Wikipédia) asked of Overpass for that one place.
    // Overpass busy: the sheet keeps what the tile said.
    async placeDetail(osm) {
      var p = osm.props || {}, ll = osm.ll || [0, 0], sub = p.subclass || p.class || "";
      var of = GPS_PLACE_OF[p.subclass] || GPS_PLACE_OF[p.class], fam = of ? GPS_PLACE_FAM[of[0]] : null;
      var poi = { name: p["name:fr"] || p.name || "", kindLabel: GPS_PLACE_FR[sub] || (fam && fam.name) || "" };
      // A place of Igor's library: its sheet is in the house, no Overpass.
      if (p.id && /^[nwr]\d+$/.test(p.id) && this._hass && this._hass.callApi) {
        try {
          var r = await this._hass.callApi("GET", "nives/places/info?id=" + encodeURIComponent(p.id)), t0 = r && r.ok && r.place;
          if (t0) return Object.assign(poi, {
            housenumber: t0["addr:housenumber"], street: t0["addr:street"], city: t0["addr:city"], brand: t0.brand,
            opening_hours: t0.opening_hours, phone: t0.phone || t0["contact:phone"], website: t0.website || t0["contact:website"],
            wikipedia: t0.wikipedia, wikidata: t0.wikidata
          });
        } catch (e) { /* Overpass, then */ }
      }
      if (!poi.name) return poi;
      // A place without an id of Igor's library (Mapbox's, OpenFreeMap's):
      // the library's place of the same name within 120 m gives the sheet.
      if (this._hass && this._hass.callApi) {
        try {
          var nr = await this._hass.callApi("GET", "nives/places/near?p=" + ll[1].toFixed(6) + "," + ll[0].toFixed(6) + "&r=120&n=40");
          var norm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
          var hit = ((nr && nr.places) || []).find((q) => norm(q.name) && (norm(q.name) === norm(poi.name) || norm(q.name).indexOf(norm(poi.name)) >= 0 || norm(poi.name).indexOf(norm(q.name)) >= 0));
          if (hit) return Object.assign(poi, {
            housenumber: hit["addr:housenumber"], street: hit["addr:street"], city: hit["addr:city"], brand: hit.brand,
            opening_hours: hit.opening_hours, phone: hit.phone || hit["contact:phone"], website: hit.website || hit["contact:website"],
            wikipedia: hit.wikipedia, wikidata: hit.wikidata
          });
        } catch (e) { /* Overpass, then */ }
      }
      var esc = String(poi.name).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      var q = '[out:json][timeout:10];nwr(around:80,' + ll[1] + ',' + ll[0] + ')["name"="' + esc + '"];out tags center 1;';
      try {
        var j = await gpsOverpass(this.config, q), t = j && j.elements && j.elements[0] && j.elements[0].tags;
        if (t) Object.assign(poi, {
          housenumber: t["addr:housenumber"], street: t["addr:street"], city: t["addr:city"], brand: t.brand,
          opening_hours: t.opening_hours, phone: t.phone || t["contact:phone"], website: t.website || t["contact:website"],
          wikipedia: t.wikipedia, wikidata: t.wikidata
        });
      } catch (e) { /* the tile's word alone */ }
      return poi;
    },
    // A place touched: Igor's vignette over its pin — pictogram, name, kind,
    // distance; then what OpenStreetMap says (hours, address, phone, site);
    // the actions: go, add as a stop, call, Wikipédia (its summary, in
    // place), and Igor's own word on the place. Gone after 15 s untouched
    // (the cyan bar), at once on a touch elsewhere.
    placeVignette(osm) {
      var map = this.map;
      if (!map || !this.gl() || !osm || !osm.ll) return;
      this.closePick();
      var p = osm.props || {}, sub = p.subclass || p.class || "", of = GPS_PLACE_OF[p.subclass] || GPS_PLACE_OF[p.class] || ["services", "map-marker"];
      var fam = GPS_PLACE_FAM[of[0]] || { color: "#8a9099", name: "" }, name = String(p["name:fr"] || p.name || GPS_PLACE_FR[sub] || fam.name || "Lieu").slice(0, 60);
      var kind = p.home ? "Votre maison" : p.kindLabel || GPS_PLACE_FR[sub] || fam.name, here = this.homeHere && this.homeLL ? this.homeLL : this.pos || (this.fix && this.fix.point), dist = here && !(p.home && this.homeHere) ? gpsDist(here, osm.ll) : null;
      var kmh = { car: 35, transit: 18, pedestrian: 4.5, bicycle: 15 }[this.travelMode || "car"] || 35;
      var esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
      var el = document.createElement("div");
      el.className = "pvig";
      el.style.setProperty("--pc", fam.color);
      el.innerHTML = '<div class="pv-h"><i>' + gpsPlaceSvg(of[1], 26) + '</i><div class="pv-n"><b>' + esc(name) + '</b><small>' + esc(kind) + '</small></div>' +
        (dist != null ? '<div class="pv-d"><b>' + gpsMetres(dist) + '</b><small>≈ ' + Math.max(1, Math.round(dist / 1000 / kmh * 60 * 1.3)) + ' min</small></div>' : "") +
        '<button type="button" class="pv-c" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
        '<div class="pv-r" hidden></div><div class="pv-dep" hidden></div>' +
        '<div class="pv-kv"><div class="pv-wait">Recherche des informations…</div></div><div class="pv-x" hidden></div><div class="pv-w" hidden></div>' +
        '<div class="pv-a"></div><div class="pv-l" hidden></div><div class="pv-t"><i></i></div>';
      var acts = el.querySelector(".pv-a"), kv = el.querySelector(".pv-kv"), extra = el.querySelector(".pv-x"), timer = null;
      var bar = el.querySelector(".pv-t i");
      var arm = (ms) => { clearTimeout(timer); bar.style.transition = "none"; bar.style.width = "100%"; void bar.offsetWidth; bar.style.transition = "width " + ms + "ms linear"; bar.style.width = "0%"; timer = setTimeout(() => { if (this._pick === mk) this.closePick(); }, ms); };
      var hold = () => { clearTimeout(timer); bar.style.transition = "none"; bar.style.width = "0%"; };
      var act = (icon, label, fn, on) => {
        var b = document.createElement("button"); b.type = "button"; if (on) b.className = "on";
        b.innerHTML = '<ha-icon icon="' + icon + '"></ha-icon><span>' + label + '</span>';
        b.addEventListener("click", (ev) => { ev.stopPropagation(); fn(b); });
        acts.appendChild(b); return b;
      };
      var at = { lat: osm.ll[1], lon: osm.ll[0] };
      if (!(p.home && this.homeHere)) act("mdi:directions", "Y aller", () => { if (p.car) this.travelMode = "pedestrian"; this.closePick(); this.chooseNext = true; this.setDestination({ lat: at.lat, lon: at.lon, name: name }, true); }, true);
      if (this.dest) act("mdi:flag-variant", "Étape", () => { this.closePick(); var d = this.dest; this.setDestination(Object.assign({}, d, { via: (d.via || []).concat([{ lat: at.lat, lon: at.lon, name: name }]) }), true); });
      var callB = act("mdi:phone", "Appeler", () => { if (poi && poi.phone) window.open("tel:" + String(poi.phone).replace(/[^+\d]/g, ""), "_self"); });
      callB.hidden = true;
      var poi = null;
      // Wikipédia: the article the place's tags name, else the first found by its name and town.
      var wikiB = act("mdi:wikipedia", "Wikipédia", async () => {
        hold();
        extra.hidden = false; extra.innerHTML = '<div class="pv-wait">Wikipédia…</div>';
        var lang = "fr", page = null, m;
        if (poi && poi.wikipedia && (m = String(poi.wikipedia).match(/^([a-z-]+):(.+)$/i))) { lang = m[1]; page = m[2]; }
        try {
          if (!page) {
            var q = name + (poi && poi.city ? " " + poi.city : "");
            var sr = await (await fetch("https://fr.wikipedia.org/w/api.php?action=query&list=search&srlimit=1&format=json&origin=*&srsearch=" + encodeURIComponent(q))).json();
            page = sr && sr.query && sr.query.search && sr.query.search[0] && sr.query.search[0].title;
          }
          if (!page) throw new Error("rien");
          var wj = await (await fetch("https://" + lang + ".wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(String(page).replace(/ /g, "_")))).json();
          var url = (wj.content_urls && wj.content_urls.mobile && wj.content_urls.mobile.page) || ("https://" + lang + ".wikipedia.org/wiki/" + encodeURIComponent(page));
          extra.innerHTML = '<b class="pv-src">Wikipédia · ' + esc(wj.title || page) + '</b><p>' + esc(wj.extract || "Pas de résumé.") + '</p><a target="_blank" rel="noopener" href="' + esc(url) + '">Lire l\'article</a>';
        } catch (err) { extra.innerHTML = '<div class="pv-wait">Rien sur Wikipédia pour ce lieu.</div>'; }
        place();
      });
      var igorAsked = false;
      var igorB = act("mdi:robot-happy-outline", "Igor", async () => {
        igorAsked = true;
        hold();
        extra.hidden = false; extra.innerHTML = '<div class="pv-wait">Igor réfléchit…</div>';
        var hh = new Date(), when = String(hh.getHours()).padStart(2, "0") + ":" + String(hh.getMinutes()).padStart(2, "0");
        var where = poi ? [poi.street, poi.city].filter(Boolean).join(", ") : "";
        var mo = await Promise.race([moreP, new Promise((ok) => setTimeout(() => ok(null), 5000))]);
        var fq = mo && mo.fsq, wb = mo && mo.web;
        var txt = "Je regarde sur la carte « " + name + " » (" + kind + (where ? ", " + where : "") + ")" + (dist != null ? ", à " + gpsMetres(dist) + " de moi" : "") +
          ". Il est " + when + (poi && poi.opening_hours ? ", horaires : " + poi.opening_hours : "") +
          (fq && fq.rating ? ", note Foursquare " + fq.rating + "/10" : "") + (fq && fq.price ? ", prix " + fq.price : "") + (fq && fq.open_now != null ? (fq.open_now ? ", ouvert maintenant" : ", fermé maintenant") : "") +
          (wb && wb.answer ? ". Ce qu'on en dit sur le web : " + wb.answer : "") +
          ". En trois phrases courtes : qu'est-ce que c'est, est-ce que ça vaut le coup d'y aller maintenant, et un conseil.";
        try { var said = await gpsAskIgor(this._hass, txt, this.config.agent); extra.innerHTML = '<b class="pv-src">Igor</b><p>' + esc(said) + '</p>'; }
        catch (err) { extra.innerHTML = '<div class="pv-wait">Igor n\'a pas répondu.</div>'; }
        place();
      });
      // His answer comes by itself: no button for it (`auto_igor: false` brings it back).
      if (this.config.auto_igor !== false) igorB.hidden = true;
      el.querySelector(".pv-c").addEventListener("click", (ev) => { ev.stopPropagation(); this.closePick(); });
      el.addEventListener("click", (ev) => { ev.stopPropagation(); hold(); });
      el.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      // Over the pin; below it when the pin is high on the screen (the bars
      // up there), and slid sideways so it never leaves the screen.
      // Over the map's own furniture (speed, sign, bars), still tied to its
      // pin: over it where there is room, else under it, always inside the
      // free band between the bars (130 px kept at the top and the bottom).
      var cont = map.getContainer(), card = this.$("card");
      el.style.position = "absolute"; el.style.zIndex = "3";
      card.appendChild(el);
      var mk = { getElement: () => el, remove: () => el.remove() };
      this._pick = mk;
      var place = () => {
        if (this._pick !== mk) return;
        var W = cont.clientWidth, H = cont.clientHeight, w = el.offsetWidth || 340, h = el.offsetHeight || 200, sp = map.project(osm.ll);
        var x = Math.max(10, Math.min(W - 10 - w, sp.x - w / 2)), up = sp.y - 52 - 130, down = H - 130 - (sp.y + 14);
        var y = h <= up || up >= down ? sp.y - 52 - h : sp.y + 14;
        y = Math.max(130, Math.min(H - 130 - h, y));
        el.style.left = Math.round(x) + "px"; el.style.top = Math.round(y) + "px";
      };
      place(); map.on("move", place);
      var off = () => { map.off("move", place); };
      el.addEventListener("igor-gone", off);
      setTimeout(() => { if (this._pick !== mk) off(); }, 60000);
      arm(15000);
      // The car: where and since when, no search.
      if (p.car) {
        kv.innerHTML = '<div><ha-icon icon="mdi:clock-outline"></ha-icon><span>Garée</span><b>' + esc(this.carSince().replace(/^garée /, "")) + '</b></div>';
        wikiB.hidden = true; igorAsked = true;
        place();
        return;
      }
      // The house: what the house says, no search.
      if (p.home) {
        var ps = this.presenceIds().filter((id) => this._hass.states[id] && this._hass.states[id].state === "on").map((id) => (this._hass.states[id].attributes || {}).friendly_name || id);
        kv.innerHTML = this.homeHere ? '<div><ha-icon icon="mdi:home-account"></ha-icon><span>Présence</span><b>' + esc(ps.join(", ") || "détectée") + '</b></div>' +
          (this.homeSince ? '<div><ha-icon icon="mdi:clock-outline"></ha-icon><span>Depuis</span><b>' + new Date(this.homeSince).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) + '</b></div>' : "")
          : '<div class="pv-wait">Personne de détecté à la maison.</div>';
        wikiB.hidden = true; igorAsked = true;
        place();
        return;
      }
      // At once, beside OpenStreetMap's sheet: Foursquare (rating, price,
      // photo, open now), the web's word (Tavily), the links; a stop's next
      // departures in real time (PRIM, SNCF), asked again every 30 s.
      var moreP = this.placeMore(at, name, kind);
      var linksEl = el.querySelector(".pv-l"), rateEl = el.querySelector(".pv-r"), webEl = el.querySelector(".pv-w"), depEl = el.querySelector(".pv-dep");
      var links = {}, addLink = (k, icon, label, url) => {
        if (!url || links[k]) return; links[k] = 1;
        var a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener";
        a.style.order = { site: 1, resa: 2, fsq: 3, insta: 4, uber: 6, cm: 7 }[k] || 5;
        a.innerHTML = '<ha-icon icon="' + icon + '"></ha-icon><span>' + label + '</span>';
        a.addEventListener("click", (ev) => ev.stopPropagation());
        linksEl.appendChild(a); linksEl.hidden = false;
      };
      var famK = of[0], eat = famK === "manger", sleep = famK === "hebergement";
      var withSite = (u) => /^https?:/.test(String(u || "")) ? String(u) : u ? "https://" + u : "";
      moreP.then((mo) => {
        if (this._pick !== mk || !mo) return;
        var fq = mo.fsq;
        if (fq) {
          var bits = [];
          if (fq.rating) bits.push('<b class="pv-star">★ ' + String(fq.rating).replace(".", ",") + '</b><small>/10</small>');
          if (fq.price) bits.push("<span>" + esc(fq.price) + "</span>");
          if (fq.open_now != null) bits.push('<span class="' + (fq.open_now ? "pv-open" : "pv-shut") + '">' + (fq.open_now ? "Ouvert" : "Fermé") + "</span>");
          if (fq.category) bits.push("<span>" + esc(fq.category) + "</span>");
          if (bits.length) { rateEl.innerHTML = bits.join('<i>·</i>'); rateEl.hidden = false; }
          if (fq.photo) { el.style.setProperty("--ph", "url('" + String(fq.photo).replace(/'/g, "") + "')"); el.classList.add("pv-hasph"); }
          if (fq.tel && !(poi && poi.phone)) { poi = Object.assign(poi || {}, { phone: fq.tel }); callB.hidden = false; }
          if (fq.website) { addLink("site", "mdi:web", "Site", withSite(fq.website)); if (eat || sleep) addLink("resa", "mdi:calendar-check", "Réserver", withSite(fq.website)); }
          if (fq.instagram) addLink("insta", "mdi:instagram", "Instagram", fq.instagram);
          if (fq.fsq_url) addLink("fsq", "mdi:star-circle-outline", "Avis", fq.fsq_url);
        }
        if (mo.web && (mo.web.answer || (mo.web.results || []).length)) {
          webEl.innerHTML = '<b class="pv-src">Sur le web</b>' + (mo.web.answer ? "<p>" + esc(mo.web.answer) + "</p>" : "") +
            (mo.web.results || []).slice(0, 3).map((r) => '<a target="_blank" rel="noopener" href="' + esc(r.url) + '">' + esc(r.title || r.url.replace(/^https:\/\/(www\.)?/, "").split("/")[0]) + "</a>").join("");
          webEl.hidden = false;
          webEl.querySelectorAll("a").forEach((a) => a.addEventListener("click", (ev) => ev.stopPropagation()));
        }
        place();
      });
      // The ways there by others (each app's own documented link).
      addLink("uber", "mdi:taxi", "Uber", "https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=" + at.lat + "&dropoff[longitude]=" + at.lon + "&dropoff[nickname]=" + encodeURIComponent(name));
      addLink("cm", "mdi:bus-multiple", "Citymapper", "https://citymapper.com/directions?endcoord=" + at.lat + "%2C" + at.lon + "&endname=" + encodeURIComponent(name));
      if (navigator.share) {
        var sh = document.createElement("a"); sh.href = "#"; sh.innerHTML = '<ha-icon icon="mdi:share-variant"></ha-icon><span>Partager</span>';
        sh.style.order = 9;
        sh.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); navigator.share({ title: name, text: name + (kind ? " · " + kind : ""), url: "https://www.openstreetmap.org/?mlat=" + at.lat + "&mlon=" + at.lon + "#map=18/" + at.lat + "/" + at.lon }).catch(() => {}); });
        linksEl.appendChild(sh); linksEl.hidden = false;
      }
      // A stop or a station: its next departures.
      var isStop = famK === "transport" && /station|halt|subway|tram_stop|bus_stop|bus_station|train|platform|stop_position|railway|ferry/.test(sub + " " + (p.class || ""));
      if (isStop) {
        var trainSt = /station|halt|train|railway/.test(sub + " " + (p.class || "")) && !/bus|subway|tram/.test(sub);
        if (trainSt) {
          var tb = act("mdi:train", "Billet", () => {
            try { navigator.clipboard && navigator.clipboard.writeText("De " + name + " à "); } catch (e) { /* fine */ }
            this.toast("SNCF Connect : « De " + name + " à … » est copié, collez-le dans sa recherche", 6000);
            window.open("https://www.sncf-connect.com/", "_blank", "noopener");
          });
        }
        var depTick = async () => {
          if (this._pick !== mk) return;
          var r = await this.transitAt(at, name);
          if (this._pick !== mk) return;
          if (!r || r.enabled === false) return;
          hold();
          depEl.hidden = false;
          var deps = (r.departures || []).slice(0, 8);
          depEl.innerHTML = '<b class="pv-src">Prochains départs' + (r.stop && r.stop.name ? " · " + esc(r.stop.name) : "") + '</b>' +
            (deps.length ? deps.map((d) => '<div class="dp"><i style="background:' + esc(d.color) + ';color:' + esc(d.text_color) + '">' + esc(d.mode === "Bus" || d.mode === "Tram" || d.mode === "Métro" || d.mode === "RER" || d.mode === "Transilien" ? (d.mode === "Métro" ? "M" : d.mode === "Transilien" ? "" : d.mode === "Tram" ? "T" : d.mode === "RER" ? "RER " : "") + d.line : d.line || d.mode) + '</i>' +
              '<span>' + esc(d.direction) + (d.mode === "Grandes lignes" || d.mode === "TER" ? ' <small>' + esc(d.mode + (d.headsign ? " " + d.headsign : "")) + '</small>' : "") + '</span>' +
              '<b class="' + (d.realtime ? "rt" : "") + '">' + (d.min <= 0 ? "à quai" : d.min < 60 ? d.min + " min" : esc(d.time)) + (d.delay ? ' <em>+' + d.delay + '</em>' : "") + '</b></div>').join("")
              : '<div class="pv-wait">' + (r.ok === false ? "Départs indisponibles pour l'instant." : "Pas de départ dans les deux heures.") + '</div>') +
            (r.disruptions || []).map((t) => '<div class="dp-al"><ha-icon icon="mdi:alert"></ha-icon>' + esc(t) + '</div>').join("");
          place();
          setTimeout(depTick, 30000);
        };
        depTick();
      }
      // What OpenStreetMap knows of it (Overpass, for this place alone).
      this.placeDetail(osm).then((d) => {
        if (this._pick !== mk) return;
        poi = d || {};
        var rows = [];
        if (poi.opening_hours) rows.push(["mdi:clock-outline", "Horaires", poi.opening_hours]);
        var addr = [[poi.housenumber, poi.street].filter(Boolean).join(" "), poi.city].filter(Boolean).join(", ");
        if (addr) rows.push(["mdi:map-marker", "Adresse", addr]);
        if (poi.phone) rows.push(["mdi:phone", "Téléphone", poi.phone]);
        if (poi.website) rows.push(["mdi:web", "Site", String(poi.website).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")]);
        kv.innerHTML = rows.length ? rows.map((r) => '<div><ha-icon icon="' + r[0] + '"></ha-icon><span>' + r[1] + '</span><b>' + esc(r[2]) + '</b></div>').join("")
          : rateEl.hidden ? '<div class="pv-wait">Pas d\'autres informations sur OpenStreetMap.</div>' : "";
        if (poi.website) { var w = kv.querySelector("div:last-child b"); if (w) { w.style.cursor = "pointer"; w.addEventListener("click", () => window.open(/^https?:/.test(poi.website) ? poi.website : "https://" + poi.website, "_blank")); } }
        callB.hidden = !poi.phone;
        if (poi.website) { addLink("site", "mdi:web", "Site", withSite(poi.website)); if (eat || sleep) addLink("resa", "mdi:calendar-check", "Réserver", withSite(poi.website)); }
        place();
        // Igor's word at once (with the hours and address just read), not behind a button.
        if (this.config.auto_igor !== false && !igorAsked) igorB.click();
      });
      // No sheet from OpenStreetMap within 4 s: Igor is asked all the same.
      setTimeout(() => { if (this._pick === mk && this.config.auto_igor !== false && !igorAsked) igorB.click(); }, 4000);
    },
    // The marked trails (Waymarked Trails' hiking layer: every GR, GRP, PR
    // and local route of OpenStreetMap, drawn with its network's colour and
    // its waymark), under the route; and the imported GPX tracks, in orange.
    hikeLayers(map) {
      if (!map || !map.getStyle) return;
      try {
        var firstSym = ((map.getStyle().layers || []).find((l) => l.type === "symbol") || {}).id;
        // The marked trails, as vector lines (Igor's server keeps them, from
        // OpenStreetMap): red on white for the GR, red on yellow for the GRP,
        // yellow for the PR — or the colour the trail itself declares.
        if (!map.getSource("igor-trails")) {
          map.addSource("igor-trails", { type: "geojson", data: this.trailsData || { type: "FeatureCollection", features: [] }, attribution: "© OpenStreetMap" });
          var net = ["get", "net"];
          var col = ["to-color", ["get", "colour"], ["match", net, ["iwn", "nwn", "rwn"], "#e5323b", "lwn", "#f2c14e", "#c06cd8"]];
          var cas = ["match", net, ["iwn", "nwn"], "#ffffff", "rwn", "#f2c14e", "rgba(7,8,10,0.45)"];
          var wd = (a, b) => ["interpolate", ["linear"], ["zoom"], 10, a, 16, b];
          map.addLayer({ id: "igor-trails-sel", type: "line", source: "igor-trails", filter: ["==", ["get", "id"], ""], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#59d0e0", "line-width": wd(9, 16), "line-opacity": 0.45, "line-blur": 2 } }, firstSym);
          map.addLayer({ id: "igor-trails-case", type: "line", source: "igor-trails", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": cas, "line-width": wd(3, 7.5) } }, firstSym);
          map.addLayer({ id: "igor-trails", type: "line", source: "igor-trails", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": col, "line-width": wd(1.6, 4.5) } }, firstSym);
          var tfont = null;
          (map.getStyle().layers || []).some((l) => { var f = l.layout && l.layout["text-font"]; if (Array.isArray(f) && typeof f[0] === "string") { tfont = f; return true; } return false; });
          if (tfont) map.addLayer({ id: "igor-trails-ref", type: "symbol", source: "igor-trails", minzoom: 12,
            layout: { "symbol-placement": "line", "text-field": ["case", ["!=", ["get", "ref"], ""], ["get", "ref"], ["get", "name"]], "text-font": tfont, "text-size": 12, "symbol-spacing": 400 },
            paint: { "text-color": col, "text-halo-color": "#ffffff", "text-halo-width": 2 } });
          if (!map._iglTrails) { map._iglTrails = true; map.on("moveend", () => this.trailsTick()); }
        }
        ["igor-trails-sel", "igor-trails-case", "igor-trails", "igor-trails-ref"].forEach((id) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", this.trailsOn ? "visible" : "none"); });
        if (this.trailsOn) { this.trailsSig = null; this.trailsTick(); }
        var data = { type: "FeatureCollection", features: [] };
        (this.gpxList() || []).forEach((t) => {
          data.features.push({ type: "Feature", geometry: { type: "MultiLineString", coordinates: t.lines }, properties: { name: t.name } });
          (t.wpts || []).forEach((w) => data.features.push({ type: "Feature", geometry: { type: "Point", coordinates: w.p }, properties: { name: w.n || "" } }));
        });
        if (map.getSource("igor-gpx")) map.getSource("igor-gpx").setData(data);
        else {
          map.addSource("igor-gpx", { type: "geojson", data: data });
          map.addLayer({ id: "igor-gpx-case", type: "line", source: "igor-gpx", filter: ["in", ["geometry-type"], ["literal", ["LineString", "MultiLineString"]]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 4, 16, 9] } }, firstSym);
          map.addLayer({ id: "igor-gpx", type: "line", source: "igor-gpx", filter: ["in", ["geometry-type"], ["literal", ["LineString", "MultiLineString"]]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ff8a1f", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2.5, 16, 6] } }, firstSym);
          map.addLayer({ id: "igor-gpx-pt", type: "circle", source: "igor-gpx", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 5, "circle-color": "#ff8a1f", "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
        }
      } catch (e) { if (this.config.debug) this.message("randonnée : " + (e && e.message)); }
    },
    // The zoom-10 squares on screen, each asked of Igor's server once (kept
    // there 60 days; still being fetched: asked again 30 s later).
    trailsTick() {
      var map = this.map;
      if (!this.trailsOn || !map || !map.getSource || !map.getSource("igor-trails") || !this._hass || !this._hass.callApi) return;
      if (map.getZoom() < 9.5) return;
      var bb = map.getBounds(), n = 1024, tx = (lon) => Math.floor((lon + 180) / 360 * n), ty = (lat) => { var r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); };
      var keys = [];
      for (var x = tx(bb.getWest()); x <= tx(bb.getEast()); x++) for (var y = ty(bb.getNorth()); y <= ty(bb.getSouth()); y++) if (keys.length < 9) keys.push("10/" + x + "/" + y);
      var mem = this.trailTiles || (this.trailTiles = {}), sig = keys.join(","), now = Date.now();
      var need = keys.filter((k) => !mem[k] || (mem[k].pending && now - mem[k].at > 30000));
      if (sig === this.trailsSig && !need.length) return;
      this.trailsSig = sig;
      var draw = () => {
        var feats = [];
        keys.forEach((k) => { var g = mem[k] && mem[k].gj; if (g && g.features) feats = feats.concat(g.features); });
        this.trailsData = { type: "FeatureCollection", features: feats };
        var src = this.map && this.map.getSource("igor-trails"); if (src) src.setData(this.trailsData);
      };
      draw();
      if (!need.length) return;
      if (!this.trailsToldAt || now - this.trailsToldAt > 60000) { this.trailsToldAt = now; this.toast("Sentiers balisés : chargement des environs…", 3000); }
      need.forEach((k) => {
        mem[k] = Object.assign(mem[k] || {}, { at: now, pending: true });
        this._hass.callApi("GET", "nives/trails?t=" + k).then((r) => {
          mem[k] = { at: Date.now(), pending: !!(r && r.pending), gj: (r && r.geojson) || (mem[k] && mem[k].gj) || null };
          if (r && r.pending) setTimeout(() => { this.trailsSig = null; this.trailsTick(); }, 31000);
          draw();
        }).catch(() => { mem[k] = { at: Date.now(), pending: true, gj: null }; });
      });
    },
    trailAt(point) {
      var map = this.map;
      if (!this.trailsOn || !map || !map.getLayer("igor-trails") || !point) return null;
      try {
        var f = (map.queryRenderedFeatures([[point.x - 12, point.y - 12], [point.x + 12, point.y + 12]], { layers: ["igor-trails", "igor-trails-case"] }) || [])[0];
        return f ? (f.properties || null) : null;
      } catch (e) { return null; }
    },
    // A trail touched: its sheet in a vignette — its name and network, its
    // length, from where to where, its waymark, who keeps it; and: join it
    // (the route to its nearest point), see it whole, keep it as a hike
    // (Rando), Wikipédia, Igor's preparation.
    trailVignette(tp, ll) {
      var map = this.map;
      if (!map || !tp || !tp.id) return;
      this.closePick();
      var esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
      var color = { iwn: "#e5323b", nwn: "#e5323b", rwn: "#e5323b", lwn: "#d9a441" }[tp.net] || "#c06cd8";
      var lines = [];
      (this.trailsData && this.trailsData.features || []).forEach((f) => { if (f.properties && f.properties.id === tp.id) lines = lines.concat(f.geometry.coordinates); });
      var here = this.pos || (this.fix && this.fix.point), near = null, nd = 1e12;
      lines.forEach((ln) => ln.forEach((q) => { var d = here ? gpsDist(here, q) : 0; if (d < nd) { nd = d; near = q; } }));
      try { map.setFilter("igor-trails-sel", ["==", ["get", "id"], tp.id]); } catch (e) { /* no glow */ }
      var title = [tp.ref, tp.name].filter(Boolean).join(" · ") || "Sentier balisé";
      var el = document.createElement("div");
      el.className = "pvig"; el.style.setProperty("--pc", color);
      el.innerHTML = '<div class="pv-h"><i><ha-icon icon="mdi:hiking" style="color:#fff;--mdc-icon-size:26px"></ha-icon></i><div class="pv-n"><b>' + esc(title) + '</b><small>' +
        esc({ iwn: "itinéraire international", nwn: "GR · grande randonnée", rwn: "GRP · grande randonnée de pays", lwn: "PR · promenade et randonnée" }[tp.net] || "sentier balisé") + '</small></div>' +
        (here && near ? '<div class="pv-d"><b>' + gpsMetres(nd) + '</b><small>le plus proche</small></div>' : "") +
        '<button type="button" class="pv-c" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
        '<div class="pv-kv"><div class="pv-wait">Fiche du sentier…</div></div><div class="pv-x" hidden></div><div class="pv-a"></div><div class="pv-t"><i></i></div>';
      var kv = el.querySelector(".pv-kv"), extra = el.querySelector(".pv-x"), acts = el.querySelector(".pv-a"), bar = el.querySelector(".pv-t i"), timer = null, info = null;
      var arm = (ms) => { clearTimeout(timer); bar.style.transition = "none"; bar.style.width = "100%"; void bar.offsetWidth; bar.style.transition = "width " + ms + "ms linear"; bar.style.width = "0%"; timer = setTimeout(() => { if (this._pick === mk) this.closePick(); }, ms); };
      var hold = () => { clearTimeout(timer); bar.style.transition = "none"; bar.style.width = "0%"; };
      var act = (icon, label, fn, on) => { var b = document.createElement("button"); b.type = "button"; if (on) b.className = "on"; b.innerHTML = '<ha-icon icon="' + icon + '"></ha-icon><span>' + label + "</span>"; b.addEventListener("click", (ev) => { ev.stopPropagation(); fn(b); }); acts.appendChild(b); return b; };
      var km = () => { var d = info && parseFloat(String(info.distance || "").replace(",", ".")); return isFinite(d) && d > 0 ? d : null; };
      if (near) act("mdi:directions", "Rejoindre", () => { this.closePick(); this.chooseNext = true; this.setDestination({ lat: near[1], lon: near[0], name: title.slice(0, 40) }, true); }, true);
      act("mdi:eye-outline", "Voir", () => {
        var b = null; lines.forEach((ln) => ln.forEach((q) => { b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])] : [q[0], q[1], q[0], q[1]]; }));
        if (b) { this.closePick(); this.follow = false; this.grabbed = true; map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 70, duration: 800 }); try { map.setFilter("igor-trails-sel", ["==", ["get", "id"], tp.id]); } catch (e) { /* */ } }
      });
      act("mdi:content-save-outline", "Garder", () => {
        if (!lines.length) return;
        var t = { name: title.slice(0, 60), lines: lines, wpts: [], km: km() || Math.round(lines.reduce((a, ln) => a + ln.slice(1).reduce((s0, q, i) => s0 + gpsDist(ln[i], q), 0), 0) / 10) / 100, up: info && parseFloat(info.ascent) || 0 };
        this.gpxSave(this.gpxList().filter((x) => x.name !== t.name).concat([t]).slice(-8)); this.hikeLayers(this.map);
        this.toast("Gardé dans Rando : « " + t.name + " »", 4000);
      });
      act("mdi:wikipedia", "Wikipédia", async () => {
        hold(); extra.hidden = false; extra.innerHTML = '<div class="pv-wait">Wikipédia…</div>';
        var lang = "fr", page = null, m;
        if (info && info.wikipedia && (m = String(info.wikipedia).match(/^([a-z-]+):(.+)$/i))) { lang = m[1]; page = m[2]; }
        try {
          if (!page) { var sr = await (await fetch("https://fr.wikipedia.org/w/api.php?action=query&list=search&srlimit=1&format=json&origin=*&srsearch=" + encodeURIComponent(title))).json(); page = sr && sr.query && sr.query.search && sr.query.search[0] && sr.query.search[0].title; }
          if (!page) throw new Error("rien");
          var wj = await (await fetch("https://" + lang + ".wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(String(page).replace(/ /g, "_")))).json();
          var url = (wj.content_urls && wj.content_urls.mobile && wj.content_urls.mobile.page) || ("https://" + lang + ".wikipedia.org/wiki/" + encodeURIComponent(page));
          extra.innerHTML = '<b class="pv-src">Wikipédia · ' + esc(wj.title || page) + "</b><p>" + esc(wj.extract || "Pas de résumé.") + '</p><a target="_blank" rel="noopener" href="' + esc(url) + '">Lire l\'article</a>';
        } catch (err) { extra.innerHTML = '<div class="pv-wait">Rien sur Wikipédia pour ce sentier.</div>'; }
        place();
      });
      act("mdi:chart-areaspline", "Profil", () => { hold(); this.trailProfile(lines, extra, place, title); });
      act("mdi:robot-happy-outline", "Igor", () => { this.closePick(); this.hikeIgor({ name: title, lines: lines, km: km() || (info && info.km_seen) || 0, up: info && parseFloat(info.ascent) || 0 }); });
      el.querySelector(".pv-c").addEventListener("click", (ev) => { ev.stopPropagation(); this.closePick(); });
      el.addEventListener("click", (ev) => { ev.stopPropagation(); hold(); });
      el.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      var cont = map.getContainer(), card = this.$("card"), at = ll || near;
      el.style.position = "absolute"; el.style.zIndex = "3"; card.appendChild(el);
      var mk = { getElement: () => el, remove: () => { el.remove(); try { map.setFilter("igor-trails-sel", ["==", ["get", "id"], ""]); } catch (e) { /* */ } } };
      this._pick = mk;
      var place = () => {
        if (this._pick !== mk || !at) return;
        var W = cont.clientWidth, H = cont.clientHeight, w = el.offsetWidth || 340, h = el.offsetHeight || 200, sp = map.project(at);
        var x = Math.max(10, Math.min(W - 10 - w, sp.x - w / 2)), up = sp.y - 24 - 130, down = H - 130 - (sp.y + 14);
        var y = h <= up || up >= down ? sp.y - 24 - h : sp.y + 14;
        el.style.left = Math.round(x) + "px"; el.style.top = Math.round(Math.max(130, Math.min(H - 130 - h, y))) + "px";
      };
      place(); map.on("move", place);
      el.addEventListener("igor-gone", () => map.off("move", place));
      arm(20000);
      this._hass.callApi("GET", "nives/trails/info?id=" + encodeURIComponent(tp.id)).then((r) => {
        if (this._pick !== mk) return;
        info = (r && r.trail) || {};
        var rows = [], k0 = km();
        rows.push(["mdi:map-marker-distance", "Longueur", k0 ? k0 + " km" : info.km_seen ? "au moins " + String(info.km_seen).replace(".", ",") + " km" : "?"]);
        if (info.from || info.to) rows.push(["mdi:arrow-right", "Itinéraire", [info.from, info.to].filter(Boolean).join(" → ") + (info.roundtrip === "yes" ? " (boucle)" : "")]);
        if (info.ascent || info.descent) rows.push(["mdi:elevation-rise", "Dénivelé", [info.ascent ? "+" + info.ascent + " m" : "", info.descent ? "−" + info.descent + " m" : ""].filter(Boolean).join(" / ")]);
        if (info["osmc:symbol"]) rows.push(["mdi:sign-direction", "Balisage", gpsWaymark(info["osmc:symbol"])]);
        if (info.operator) rows.push(["mdi:account-group", "Entretien", info.operator]);
        if (info.website) rows.push(["mdi:web", "Site", String(info.website).replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")]);
        kv.innerHTML = rows.map((r0) => '<div><ha-icon icon="' + r0[0] + '"></ha-icon><span>' + r0[1] + "</span><b>" + esc(r0[2]) + "</b></div>").join("") +
          (info.description ? '<div class="pv-wait" style="white-space:normal">' + esc(info.description) + "</div>" : "");
        if (info.website) { var wb = [...kv.querySelectorAll("b")].pop(); if (wb) { wb.style.cursor = "pointer"; wb.addEventListener("click", () => window.open(/^https?:/.test(info.website) ? info.website : "https://" + info.website, "_blank")); } }
        place();
      }).catch(() => { kv.innerHTML = '<div class="pv-wait">Fiche indisponible pour l\'instant.</div>'; });
    },
    gpxList() {
      if (this.gpxCache) return this.gpxCache;
      try { this.gpxCache = JSON.parse(localStorage.getItem("igor-gpx") || "[]"); } catch (e) { this.gpxCache = []; }
      return this.gpxCache;
    },
    gpxSave(list) {
      this.gpxCache = list;
      try { localStorage.setItem("igor-gpx", JSON.stringify(list)); }
      catch (e) { this.toast("Mémoire du téléphone pleine : le tracé reste jusqu'à la fermeture", 5000); }
    },
    gpxShow(t) {
      var map = this.map, b = null;
      if (!map || !t) return;
      t.lines.forEach((l) => l.forEach((q) => { b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])] : [q[0], q[1], q[0], q[1]]; }));
      if (!b) return;
      this.follow = false; this.grabbed = true;
      map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 70, pitch: 0, duration: 800 });
    },
    gpxListDraw() {
      var box = this.$ && this.$("hlist");
      if (!box) return;
      box.innerHTML = "";
      this.gpxList().forEach((t) => {
        var row = document.createElement("div"); row.className = "hgpx";
        var mid = document.createElement("div"), nm = document.createElement("b"), sm = document.createElement("small");
        nm.textContent = t.name; sm.textContent = gpsMetres(t.km * 1000) + (t.up ? " · D+ " + Math.round(t.up) + " m" : "") + (t.wpts && t.wpts.length ? " · " + t.wpts.length + " points" : "");
        mid.appendChild(nm); mid.appendChild(sm); row.appendChild(mid);
        var btn = (icon, title, fn) => { var b = document.createElement("button"); b.type = "button"; b.title = title; b.innerHTML = '<ha-icon icon="' + icon + '"></ha-icon>'; b.addEventListener("click", fn); row.appendChild(b); };
        btn("mdi:eye-outline", "Voir le tracé", () => { this.$("hpanel").hidden = true; this.gpxShow(t); });
        btn("mdi:robot-happy-outline", "Igor prépare la rando", () => { this.$("hpanel").hidden = true; this.gpxShow(t); this.hikeIgor(t); });
        btn("mdi:directions", "Aller au départ", () => { var q = t.lines[0][0]; this.$("hpanel").hidden = true; this.chooseNext = true; this.setDestination({ lat: q[1], lon: q[0], name: "Départ · " + t.name.slice(0, 30) }, true); });
        btn("mdi:delete-outline", "Supprimer", () => { this.gpxSave(this.gpxList().filter((x) => x !== t)); this.hikeLayers(this.map); if (this.hikeRedraw) this.hikeRedraw(); });
        box.appendChild(row);
      });
    },
    // ----- Igor, the AI, on the map -----
    // Where a point lies from the car (or the walker): ahead, right, behind, left.
    dirWord(ll) {
      var here = this.pos || (this.fix && this.fix.point);
      if (!here || !this.speedMps || this.speedMps() < 1.5) return "";
      var d = ((gpsBearing(here, ll) - (this.heading || 0)) % 360 + 540) % 360 - 180;
      return Math.abs(d) < 35 ? "devant" : Math.abs(d) > 145 ? "derrière" : d > 0 ? "à droite" : "à gauche";
    },
    // The families a question speaks of (a few words): their subclasses, for
    // the library's search. Nothing recognised: every place but bus stops.
    igorSubs(text) {
      var t = String(text || "").toLowerCase(), fams = [];
      var W = { manger: /mang|resto|restau|déje|dîne|dine|bouff|café|boire|bar\b|bière|pizza|burger|kebab|brasserie|boulang|pain|glace|petit[- ]déj/,
        courses: /course|supermarch|magasin|boutique|acheter|épicerie|achat/, sante: /pharma|médec|medec|docteur|hôpital|hopital|urgence|dentist|santé|malade/,
        voiture: /parking|garer|stationn|garage|lavage|recharge|borne|pneu/, transport: /gare|train|bus|métro|metro|tram|aéroport|avion|bateau/,
        tourisme: /vue|visit|voir|monument|musée|musee|château|chateau|touris|beau|joli|curios|intéress|interess|qu.est.ce|c.est quoi|là|histoire|église|eglise/,
        nature: /balade|promen|parc|nature|plage|jardin|pique|rando|forêt|foret|lac|camping|enfant|jeux/, hebergement: /dormir|hôtel|hotel|nuit|chambre|gîte|gite|loger/,
        services: /toilet|wc|eau|banque|distrib|retrait|argent|poste|mairie|police/ };
      Object.keys(W).forEach((f) => { if (W[f].test(t)) fams.push(f); });
      if (!fams.length) return null;
      return Object.keys(GPS_PLACE_OF).filter((k) => fams.indexOf(GPS_PLACE_OF[k][0]) >= 0);
    },
    // The library around some points (else the pins on the screen).
    async igorNear(points, radius, subs, n) {
      var q = "nives/places/near?p=" + points.map((p) => p[1].toFixed(5) + "," + p[0].toFixed(5)).join(";") + "&r=" + Math.round(radius) + "&n=" + (n || 60) + (subs && subs.length ? "&s=" + subs.join(",") : "");
      try { var r = await this._hass.callApi("GET", q); if (r && r.ok && r.places && r.places.length) return r.places; } catch (e) { /* the screen's pins */ }
      var map = this.map, out = [], seen = {};
      try {
        (map.queryRenderedFeatures({ layers: ["igor-lieux", "igor-lieux-db"].filter((id) => map.getLayer(id)) }) || []).forEach((f) => {
          var p = f.properties || {}, k = p.id || (p.name + f.geometry.coordinates.join());
          if (seen[k] || (subs && subs.indexOf(p.subclass) < 0 && subs.indexOf(p.class) < 0)) return; seen[k] = 1;
          var c = f.geometry.coordinates, d = gpsDist(points[0], c);
          if (d <= radius) out.push({ id: p.id || "", lon: c[0], lat: c[1], class: p.class, subclass: p.subclass, name: p.name || p["name:fr"] || "", rank: p.rank || 3, d: Math.round(d) });
        });
      } catch (e) { /* nothing */ }
      return out.sort((a, b) => a.d - b.d).slice(0, n || 60);
    },
    // A place in a line Igor reads: id | name | kind | distance | direction | hours | cuisine.
    igorLine(p, km) {
      var kind = GPS_PLACE_FR[p.subclass] || (GPS_PLACE_OF[p.subclass] && GPS_PLACE_FAM[GPS_PLACE_OF[p.subclass][0]].name) || p.subclass || "";
      return [p.id || "?", p.name || "(sans nom)", kind, km != null ? "km " + km : gpsMetres(p.d || 0), km != null ? "" : this.dirWord([p.lon, p.lat]),
        p.opening_hours ? "horaires " + p.opening_hours : "", p.cuisine ? "cuisine " + p.cuisine : "", p.wikipedia || p.wikidata ? "connu" : ""].filter(Boolean).join(" | ");
    },
    igorWhen() {
      var d = new Date(), days = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
      return days[d.getDay()] + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    },
    // Igor's answer, read as {"dire": …, "lieux": [ids]} (else as plain words).
    igorParse(said) {
      var m = String(said || "").match(/\{[\s\S]*\}/), j = null;
      if (m) { try { j = JSON.parse(m[0]); } catch (e) { j = null; } }
      if (!j) return { say: String(said || "").trim(), ids: [] };
      return { say: String(j.dire || j.say || j.reponse || "").trim(), ids: Array.isArray(j.lieux) ? j.lieux.map(String).slice(0, 6) : [] };
    },
    // The bar's microphone: the phone's own speech recognition when it has
    // one (Chrome), else the question typed in the search panel.
    listenIgor() {
      // Recorded by the page and written by Igor (its transcription, the
      // Assist's): works in Home Assistant's app, where the browser's own
      // speech recognition does not.
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.isSecureContext !== false && !this.sttOff) return this.recordIgor();
      var SR = window.SpeechRecognition || window.webkitSpeechRecognition, mic = this.$("dmic");
      if (!SR) { this.$("panel").hidden = false; var q = this.$("pq"); q.value = ""; q.placeholder = "Demandez à Igor : un resto ouvert, qu'est-ce que c'est là…"; q.focus(); this.toast("Écrivez la question, puis « Igor »", 4000); return; }
      try {
        var rec = new SR(); rec.lang = "fr-FR"; rec.interimResults = false; rec.maxAlternatives = 1;
        mic.classList.add("on"); this.toast("Igor vous écoute…", 6000);
        rec.onresult = (e) => { var t = e.results && e.results[0] && e.results[0][0] && e.results[0][0].transcript; if (t) this.askIgor(t); };
        rec.onerror = () => { this.toast("Igor n'a pas entendu : réessayez, ou écrivez la question", 4000); };
        rec.onend = () => mic.classList.remove("on");
        rec.start();
      } catch (e) { mic.classList.remove("on"); }
    },
    // The voice to Igor: 16 kHz mono, stopped after 1.2 s of silence once
    // something was said (12 s at most, or a touch on the microphone).
    async recordIgor() {
      var mic = this.$("dmic");
      if (this.rec) { this.rec.stop(); return; }
      var stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }); }
      catch (e) { this.sttErr = "micro refusé (" + ((e && e.name) || "?") + ")"; this.toast("Micro refusé : autorisez-le pour Home Assistant, ou écrivez la question", 5000); this.sttOff = true; return this.listenIgor(); }
      var AC = window.AudioContext || window.webkitAudioContext, ctx = new AC(), src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1);
      var chunks = [], spoke = false, quietAt = 0, t0 = performance.now(), done = false;
      var stop = () => {
        if (done) return; done = true; this.rec = null;
        try { proc.disconnect(); src.disconnect(); } catch (e) { /* gone */ }
        stream.getTracks().forEach((t) => t.stop());
        var rate = ctx.sampleRate; try { ctx.close(); } catch (e) { /* gone */ }
        mic.classList.remove("on");
        if (!spoke) { this.toast("Igor n'a rien entendu", 2500); return; }
        this.sttSend(chunks, rate);
      };
      this.rec = { stop: stop };
      proc.onaudioprocess = (e) => {
        var d = e.inputBuffer.getChannelData(0), sum = 0;
        for (var i = 0; i < d.length; i++) sum += d[i] * d[i];
        var rms = Math.sqrt(sum / d.length), now = performance.now();
        chunks.push(new Float32Array(d));
        if (rms > 0.02) { spoke = true; quietAt = 0; } else if (spoke && !quietAt) quietAt = now;
        if ((spoke && quietAt && now - quietAt > 1200) || now - t0 > 12000) stop();
      };
      src.connect(proc); proc.connect(ctx.destination);
      mic.classList.add("on"); this.toast("Igor vous écoute… (touchez le micro pour finir)", 4000);
    },
    async sttSend(chunks, rate) {
      // Down to 16 kHz, 16-bit PCM in a WAV.
      var n = chunks.reduce((t, c) => t + c.length, 0), all = new Float32Array(n), o = 0;
      chunks.forEach((c) => { all.set(c, o); o += c.length; });
      var k = rate / 16000, m = Math.floor(n / k), pcm = new DataView(new ArrayBuffer(44 + m * 2));
      var w = (off, str) => { for (var i = 0; i < str.length; i++) pcm.setUint8(off + i, str.charCodeAt(i)); };
      w(0, "RIFF"); pcm.setUint32(4, 36 + m * 2, true); w(8, "WAVE"); w(12, "fmt "); pcm.setUint32(16, 16, true); pcm.setUint16(20, 1, true); pcm.setUint16(22, 1, true);
      pcm.setUint32(24, 16000, true); pcm.setUint32(28, 32000, true); pcm.setUint16(32, 2, true); pcm.setUint16(34, 16, true); w(36, "data"); pcm.setUint32(40, m * 2, true);
      for (var j = 0; j < m; j++) { var v = Math.max(-1, Math.min(1, all[Math.floor(j * k)])); pcm.setInt16(44 + j * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
      this.toast("Igor écrit ce que vous avez dit…", 3000);
      try {
        var res = await (this._hass.fetchWithAuth ? this._hass.fetchWithAuth("/api/nives/stt", { method: "POST", body: pcm.buffer, headers: { "Content-Type": "audio/wav" } })
          : fetch("/api/nives/stt", { method: "POST", body: pcm.buffer, headers: { "Content-Type": "audio/wav", Authorization: "Bearer " + (this._hass.auth && this._hass.auth.data && this._hass.auth.data.access_token) } }));
        var r = await res.json();
        if (r && r.ok && r.text) { this.sttErr = null; this.askIgor(r.text); }
        else { this.sttErr = (r && r.error) || "rien compris"; this.toast("Igor n'a pas compris : " + this.sttErr, 5000); }
      } catch (e) { this.sttErr = "transcription injoignable"; this.toast("Transcription injoignable : écrivez la question", 5000); }
    },
    // « Igor, trouve-moi… », « qu'est-ce que c'est, là ? »: the question,
    // where the car is and goes, and the places around (the library's, the
    // ones the words speak of, each with its distance, side and hours);
    // Igor answers in a few words and names the places — pinned in cyan,
    // listed under his answer, a touch opens their vignette.
    async askIgor(question) {
      // Where you are: the phone's GPS live, else the house when you are
      // there, else the tracker's last word.
      var here = (this.localLive() && this.livePos) || (this.homeHere && this.homeLL) || this.pos || (this.fix && this.fix.point) || (this.homeOf && this.homeOf() && this.homeOf().ll);
      if (!here || !this._hass) { this.toast("Position inconnue : le GPS du téléphone n'a encore rien donné", 4000); return; }
      this.showIgor("Igor", question, "Igor regarde autour de vous…", []);
      var mode = { car: "en voiture", transit: "en transports", pedestrian: "à pied", bicycle: "à vélo" }[this.travelMode || "car"];
      var subs = this.igorSubs(question), pts = [here], R = this.route, radius = this.byCar() ? 6000 : 1500;
      if (R && R.cum && this.along != null) [5000, 12000, 25000].forEach((a) => { var x = gpsSlice(R.coords, R.cum, this.along + a, this.along + a + 1)[0]; if (x) pts.push(x); });
      if (/là|ici|qu.est.ce|c.est quoi|devant|droite|gauche/i.test(question)) radius = Math.min(radius, this.byCar() ? 1500 : 400);
      var cands = await this.igorNear(pts, radius, subs, 60);
      // Mapbox's places loaded around too (Igor's library is often empty now).
      this.aroundMbxPlaces(here, radius, subs).slice(0, 40).forEach((q, i) => { if (!cands.some((c) => c.name === q.name)) cands.push(Object.assign(q, { id: "m" + i })); });
      cands = cands.sort((a, b) => (a.d || 0) - (b.d || 0)).slice(0, 60);
      var lines = cands.map((p) => this.igorLine(p));
      var ctx = ["Nous sommes " + this.igorWhen() + ", je me déplace " + mode + (this.speedMps() > 1.5 ? " à " + Math.round(this.speedMps() * 3.6) + " km/h" : " (arrêté)") + (this.roadName && this.roadName.name ? ", sur " + this.roadName.name : "") + "."];
      ctx.push("Ma position : " + here[1].toFixed(5) + ", " + here[0].toFixed(5) + (this.localLive() ? " (GPS du téléphone, ±" + Math.round(this.accuracy || 0) + " m)" : "") + (this.homeHere ? ". Je suis chez moi, à la maison." : "."));
      if (this.dest && R) ctx.push("Je vais à " + this.dest.name + (R.cum && this.along != null ? ", il reste " + gpsMetres(Math.max(0, R.cum[R.cum.length - 1] - this.along)) : "") + ".");
      var txt = "Tu es Igor, mon copilote. Ma question : « " + question + " ».\n" + ctx.join(" ") +
        "\nLieux autour (id | nom | type | distance | direction | infos) :\n" + (lines.length ? lines.join("\n") : "(aucun lieu connu ici)") +
        "\nRéponds UNIQUEMENT par un objet JSON : {\"dire\": \"ta réponse, 1 à 3 phrases courtes à l'oral, en français\", \"lieux\": [\"id\", …]} — « lieux » : de 0 à 5 id de la liste, ceux que tu recommandes ou dont tu parles, le meilleur d'abord. Tiens compte de l'heure et des horaires.";
      try {
        var said = await gpsAskIgor(this._hass, txt, this.config.agent), A = this.igorParse(said);
        var chosen = A.ids.map((id) => cands.find((c) => c.id === id)).filter(Boolean);
        this.showIgor("Igor", question, A.say || "…", chosen);
        if (A.say) this.say(A.say, "igor", true);
      } catch (e) { this.showIgor("Igor", question, "Igor n'a pas répondu. Vérifiez que l'assistant Igor est joignable.", []); }
    },
    // The answer's card and its places (pinned in cyan on the map).
    showIgor(title, question, text, places) {
      var box = this.$("igans"), map = this.map;
      if (!box) return;
      box.hidden = false; box.innerHTML = "";
      var esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
      box.innerHTML = '<div class="ih"><ha-icon icon="mdi:robot-happy-outline"></ha-icon><span>' + esc(title) + '</span><button type="button" class="ix" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
        (question ? '<div class="iq">« ' + esc(question) + ' »</div>' : "") + '<div class="it">' + esc(text) + "</div>";
      box.querySelector(".ix").addEventListener("click", () => { box.hidden = true; this.igorPins([]); });
      (places || []).forEach((p) => {
        var of = GPS_PLACE_OF[p.subclass] || GPS_PLACE_OF[p.class] || ["services", "map-marker"], fam = GPS_PLACE_FAM[of[0]] || { color: "#8a9099" };
        var row = document.createElement("div"); row.className = "ip";
        row.innerHTML = '<i style="background:' + fam.color + '">' + gpsPlaceSvg(of[1], 20) + '</i><div><b>' + esc(p.name || GPS_PLACE_FR[p.subclass] || "Lieu") + '</b><small>' +
          esc([GPS_PLACE_FR[p.subclass] || fam.name, p.km != null ? "km " + p.km : gpsMetres(p.d || 0), this.dirWord([p.lon, p.lat])].filter(Boolean).join(" · ")) + '</small></div><button type="button">Y aller</button>';
        var osm = { props: { id: p.id, class: p.class, subclass: p.subclass, name: p.name }, ll: [p.lon, p.lat] };
        row.querySelector("button").addEventListener("click", (ev) => { ev.stopPropagation(); box.hidden = true; this.igorPins([]); this.chooseNext = true; this.setDestination({ lat: p.lat, lon: p.lon, name: p.name || "destination" }, true); });
        row.addEventListener("click", () => { box.hidden = true; this.follow = false; this.grabbed = true; if (map) map.easeTo({ center: osm.ll, duration: 500 }); setTimeout(() => this.placeVignette(osm), 550); });
        box.appendChild(row);
      });
      this.igorPins(places || []);
    },
    igorPins(places) {
      var map = this.map;
      if (!map || !map.getStyle) return;
      var data = { type: "FeatureCollection", features: (places || []).map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: {} })) };
      try {
        if (map.getSource("igor-pick")) map.getSource("igor-pick").setData(data);
        else {
          map.addSource("igor-pick", { type: "geojson", data: data });
          map.addLayer({ id: "igor-pick", type: "circle", source: "igor-pick", paint: { "circle-radius": 22, "circle-color": "rgba(89,208,224,0.18)", "circle-stroke-color": "#59d0e0", "circle-stroke-width": 3, "circle-pitch-alignment": "map" } });
        }
      } catch (e) { /* no ring */ }
    },
    // The trip's guide: when a long trip (45 min or more, by car) starts,
    // Igor says in two sentences what is worth it along the way, and where
    // to stop when it lasts more than two hours.
    async tripGuide(R0, d) {
      if (this.config.igor_guide === false || !this.byCar() || !R0 || !R0.coords || (R0.duration || 0) < 2700 || !this._hass) return;
      var key = (d && d.name) + "|" + Math.round(R0.distance / 1000);
      if (this.guideKey === key) return;
      this.guideKey = key;
      var cum = [0]; for (var i = 1; i < R0.coords.length; i++) cum.push(cum[i - 1] + gpsDist(R0.coords[i - 1], R0.coords[i]));
      var total = cum[cum.length - 1], pts = [], kmOf = (ll) => { var best = 1e12, at = 0; for (var j = 0; j < R0.coords.length; j += 3) { var dd = gpsDist(R0.coords[j], ll); if (dd < best) { best = dd; at = cum[j]; } } return Math.round(at / 1000); };
      for (var a = 0; a < total && pts.length < 12; a += Math.max(8000, total / 12)) pts.push(gpsSlice(R0.coords, cum, a, a + 1)[0]);
      var subs = Object.keys(GPS_PLACE_OF).filter((k) => ["tourisme", "nature", "manger"].indexOf(GPS_PLACE_OF[k][0]) >= 0);
      var cands = (await this.igorNear(pts, 2500, subs, 80)).filter((p) => p.rank <= 2 || p.subclass === "viewpoint").slice(0, 45);
      cands.forEach((p) => { p.km = kmOf([p.lon, p.lat]); });
      cands.sort((x, y) => x.km - y.km);
      var arr = new Date(Date.now() + R0.duration * 1000), hm = String(arr.getHours()).padStart(2, "0") + ":" + String(arr.getMinutes()).padStart(2, "0");
      var txt = "Tu es Igor, mon copilote. Je pars " + this.igorWhen() + " vers " + (d && d.name || "ma destination") + " : " + Math.round(total / 1000) + " km, " + Math.round(R0.duration / 60) + " min, arrivée vers " + hm + ".\n" +
        "Lieux le long du trajet (id | nom | type | km depuis le départ | infos) :\n" + (cands.length ? cands.map((p) => this.igorLine(p, p.km)).join("\n") : "(aucun)") +
        "\nRéponds UNIQUEMENT par un objet JSON : {\"dire\": \"2 phrases courtes à l'oral : ce qui vaut le coup sur ce trajet" + (R0.duration > 7200 ? ", et où faire une pause vers la 2e heure (le lieu et son km)" : "") + "\", \"lieux\": [\"id\", …]} — 0 à 4 id de la liste.";
      try {
        var A = this.igorParse(await gpsAskIgor(this._hass, txt, this.config.agent));
        if (!A.say || this.guideKey !== key) return;
        this.showIgor("Igor · votre trajet", "", A.say, A.ids.map((id) => cands.find((c) => c.id === id)).filter(Boolean));
        this.say(A.say, "igor", true);
        this.tripT0 = Date.now(); this.pauseAsked = false;
      } catch (e) { /* the trip goes on without its guide */ }
    },
    // After 1 h 50 of driving: Igor proposes a stop within the next 25 km.
    pauseTick(now, speed) {
      if (!this.tripT0 || this.pauseAsked || !this.route || !this.byCar() || this.config.igor_guide === false) return;
      if (Date.now() - this.tripT0 < 110 * 60000) return;
      this.pauseAsked = true;
      var R = this.route, pts = [];
      [5000, 12000, 20000].forEach((a) => { var x = R.cum && this.along != null ? gpsSlice(R.coords, R.cum, this.along + a, this.along + a + 1)[0] : null; if (x) pts.push(x); });
      if (!pts.length) return;
      var subs = Object.keys(GPS_PLACE_OF).filter((k) => ["manger", "tourisme", "nature"].indexOf(GPS_PLACE_OF[k][0]) >= 0 || k === "toilets");
      this.igorNear(pts, 2500, subs, 40).then((cands) => {
        var txt = "Tu es Igor, mon copilote. Je conduis depuis près de 2 heures (" + this.igorWhen() + ").\nLieux dans les 25 prochains km (id | nom | type | distance | infos) :\n" + cands.map((p) => this.igorLine(p)).join("\n") +
          "\nRéponds UNIQUEMENT par un objet JSON : {\"dire\": \"1 à 2 phrases à l'oral pour me proposer une pause précise\", \"lieux\": [\"id\"]}.";
        return gpsAskIgor(this._hass, txt, this.config.agent).then((said) => {
          var A = this.igorParse(said);
          if (!A.say) return;
          this.showIgor("Igor · une pause ?", "", A.say, A.ids.map((id) => cands.find((c) => c.id === id)).filter(Boolean));
          this.say(A.say, "igor", true);
        });
      }).catch(() => { /* no pause proposed */ });
    },
    // A GPX hike prepared by Igor: length, climb, the time it takes, the
    // light left, the water, the toilets and the views along it.
    async hikeIgor(t) {
      if (!t || !t.lines || !t.lines.length) return;
      this.showIgor("Igor · la rando", t.name, "Igor prépare la randonnée…", []);
      var all = [].concat.apply([], t.lines), pts = [], step = Math.max(1, Math.floor(all.length / 12));
      for (var i = 0; i < all.length && pts.length < 12; i += step) pts.push(all[i]);
      var subs = ["drinking_water", "toilets", "viewpoint", "picnic_site", "parking", "restaurant", "cafe", "bakery", "campsite", "attraction", "castle", "monument", "ruins"];
      var cands = await this.igorNear(pts, 400, subs, 50);
      var hours = t.km / 4.5 + (t.up || 0) / 600, sun = this._hass.states["sun.sun"], set = sun && sun.attributes && sun.attributes.next_setting ? new Date(sun.attributes.next_setting) : null;
      var setTxt = set ? "coucher du soleil " + String(set.getHours()).padStart(2, "0") + ":" + String(set.getMinutes()).padStart(2, "0") : "";
      var txt = "Tu es Igor. Prépare-moi cette randonnée : « " + t.name + " », " + t.km.toFixed(1) + " km, D+ " + Math.round(t.up || 0) + " m, environ " + (Math.floor(hours) + " h " + String(Math.round((hours % 1) * 60)).padStart(2, "0")) + " de marche. Il est " + this.igorWhen() + (setTxt ? ", " + setTxt : "") + ".\n" +
        "Le long du tracé (id | nom | type | distance au point le plus proche | infos) :\n" + (cands.length ? cands.map((p) => this.igorLine(p)).join("\n") : "(rien de connu)") +
        "\nRéponds UNIQUEMENT par un objet JSON : {\"dire\": \"4 phrases courtes : difficulté, heure limite de départ pour rentrer avant la nuit, l'eau et les toilettes, ce qu'il ne faut pas manquer\", \"lieux\": [\"id\", …]} — 0 à 5 id utiles.";
      try {
        var A = this.igorParse(await gpsAskIgor(this._hass, txt, this.config.agent));
        this.showIgor("Igor · la rando", t.name, A.say || "…", A.ids.map((id) => cands.find((c) => c.id === id)).filter(Boolean));
      } catch (e) { this.showIgor("Igor · la rando", t.name, "Igor n'a pas répondu.", []); }
    },
    // The tilt follows the zoom, as a game's map: full 3D close up, flat
    // seen from high — eased (smoothstep), so it never jumps.
    pitchOn() { var L = this.look || {}; return L.zp != null ? !!Number(L.zp) : this.config.pitch_by_zoom !== false; },
    pitchBase() { var L = this.look || {}, p = L.pi != null ? L.pi : this.config.pitch; p = Number(p); return isFinite(p) ? p : 45; },
    pitchLaw(z, p0) {
      if (!this.pitchOn()) return p0;
      var t = Math.max(0, Math.min(1, (z - 10.5) / 3.5));
      return p0 * t * t * (3 - 2 * t);
    },
    hq() { return this.config.quality === "max"; },
    applyLayers() {
      var map = this.map;
      if (!map || !map.getLayer || !map.getLayer("pois")) return;
      ["incidents", "incidents-closed", "incidents-pt"].forEach((id) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "visible"); });
      // The tags over the pumps follow the map's word too.
      this.refreshFuelTags();
    },

    // The card's layers on the base map (again after a change of style).
    styleLayers() {
      var map = this.map;
      if (!map || map.getSource("pois")) return;
      var icons = this.icons || (this.icons = gpsPoiIcons());
      Object.keys(icons).forEach((k) => { if (!map.hasImage("igor-" + k)) map.addImage("igor-" + k, icons[k], { pixelRatio: 4 }); });
      // The stations in the places' own pins (the radars keep their tile).
      try { if (map.hasImage("igor-fuel")) map.removeImage("igor-fuel"); map.addImage("igor-fuel", gpsPlaceIcon("voiture", "gas-station"), { pixelRatio: 4 }); } catch (e) { /* the old pump */ }
      // A font the base map has (its labels'), for the cameras' limits.
      var font = null;
      (map.getStyle().layers || []).some((l) => { var f = l.layout && l.layout["text-font"]; if (Array.isArray(f) && typeof f[0] === "string") { font = f; return true; } return false; });
      map.addSource("incidents", { type: "geojson", data: this.incidentData() });
      map.addLayer({ id: "incidents", type: "line", source: "incidents", filter: ["all", [">", ["get", "n"], 1], ["!", ["get", "closed"]]], layout: { "line-cap": "round" },
        paint: { "line-color": ["get", "color"], "line-width": GPS_ALT_W, "line-opacity": 0.85 } }, "route-case");
      // A closed road: dashed red, as a barrier.
      map.addLayer({ id: "incidents-closed", type: "line", source: "incidents", filter: ["all", [">", ["get", "n"], 1], ["get", "closed"]],
        paint: { "line-color": "#e5323b", "line-width": GPS_ALT_W, "line-dasharray": [1, 1.2] } }, "route-case");
      map.addLayer({ id: "incidents-pt", type: "circle", source: "incidents", filter: ["==", ["get", "n"], 1],
        paint: { "circle-radius": 7, "circle-color": ["get", "color"], "circle-stroke-color": "#07080a", "circle-stroke-width": 2 } });
      map.addSource("pois", { type: "geojson", data: this.poiData() });
      map.addSource("pois-icons", { type: "geojson", data: this.poiData() });
      this.poiShown = null; this.poiIconSig = null;
      // A checked place is drawn wherever the eye rests: no zoom law hides
      // it (a law weighed on the square would keep the zoom of its birth),
      // no row of piled places — every icon owns its place, always.
      var layout = { "icon-image": ["concat", "igor-", ["get", "kind"]], "icon-size": ["interpolate", ["linear"], ["zoom"], 12, ["match", ["get", "kind"], "camera", 2.1, "fuel", 1.15, ["charging", "parking", "rest", "car_wash", "car_repair"], 1.4, 0.85], 16, ["match", ["get", "kind"], "camera", 3.2, "fuel", 1.6, ["charging", "parking", "rest", "car_wash", "car_repair"], 2.2, 1.25]], "icon-allow-overlap": true,
        "icon-anchor": ["match", ["get", "kind"], "fuel", "bottom", "center"],
        "symbol-sort-key": ["match", ["get", "kind"], "camera", 0, 1] };
      // The names are the tap's business now (the popup says who is who);
      // only the cameras keep theirs - the limit under the radar.
      if (font) Object.assign(layout, { "text-field": ["case", ["==", ["get", "kind"], "camera"], ["get", "label"], ""], "text-font": font, "text-size": 16, "text-offset": [0, 1.7], "text-anchor": "top", "text-optional": true });
      var paint = font ? { "text-color": "#e9e4da", "text-halo-color": "#07080a", "text-halo-width": 1.5 } : {};
      // Every place: a dot of its kind's colour, ringed in the map's black.
      map.addLayer({ id: "pois", type: "circle", source: "pois", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 3.5, 16, 7], "circle-color": ["get", "color"],
        "circle-stroke-color": "#07080a", "circle-stroke-width": 1.5, "circle-pitch-alignment": "viewport" } });
      map.addLayer({ id: "pois-icons", type: "symbol", source: "pois-icons", layout: layout, paint: paint });
      this.placesLayer(map, font);
      this.hikeLayers(map);
      this.applyLayers();
    },
    poiData() { return { type: "FeatureCollection", features: [] }; },
    // OpenStreetMap's points, square by square (about 3 km), over all the map
    // shows around the car (6 km at most): two squares asked at once, the
    // ones the car drives towards first, each read once and kept — on the
    // screen for 30 days (IndexedDB, like the roads), so a usual trip shows
    // its places at once and without network. Overpass being a free and busy
    // service, a failure waits longer and longer (15 s to 4 min) instead of
    // hammering it; what was read stays on the map.
    poiTick(now, speed) {
      var map = this.map, p = this.pos, kinds = this.poiKinds();
      if (!map || !p || !kinds.length) return;
      var key = kinds.slice().sort().join(",");
      if (key !== this.poiKey) { this.poiKey = key; this.poiTiles = {}; this.rebuildPois(); }
      if (now < (this.poiNextTry || 0)) return;
      // The screen's law again: only the squares the view touches (a quarter
      // of itself wider, so the edges fill before they are seen) and the
      // car's own square, whatever the eye does (the warnings read it).
      // Nothing off-screen is asked, and the car leads the queue (the
      // pitched view's centre lies far ahead, pushed toward the horizon) -
      // sixteen squares at most, so the small machine is never flooded.
      var want = [], seen = {}, z = GPS_TILE_Z;
      var add = (x, y) => {
        var k = x + "/" + y;
        if (seen[k]) return;
        seen[k] = true;
        want.push({ k: k, b: gpsTileBox(x, y, z) });
      };
      var bb = null;
      try { bb = map.getBounds(); } catch (e) { bb = null; }
      if (bb) {
        var fx = (bb.getEast() - bb.getWest()) * 0.25, fy = (bb.getNorth() - bb.getSouth()) * 0.25;
        var a = gpsTileOf([bb.getWest() - fx, bb.getNorth() + fy], z), c = gpsTileOf([bb.getEast() + fx, bb.getSouth() - fy], z);
        for (var x = a[0]; x <= c[0] && x - a[0] < 20; x++) for (var y = a[1]; y <= c[1] && y - a[1] < 20; y++) add(x, y);
      }
      var me = gpsTileOf(p, z);
      add(me[0], me[1]);
      // The queue is led by the EYE, not the car: when the finger pans far
      // from the vehicle, the squares being looked at must be asked first,
      // or they would wait behind sixteen squares around the car and the
      // far-off view would stay empty. The car's own square is always in
      // the set (the warnings read it) but no longer jumps the queue.
      var eye = bb ? [(bb.getWest() + bb.getEast()) / 2, (bb.getSouth() + bb.getNorth()) / 2] : p;
      want.forEach((t) => { t.d = gpsDist(eye, [(t.b.w + t.b.e) / 2, (t.b.n + t.b.s) / 2]); });
      want = want.sort((u, v) => u.d - v.d).slice(0, 16);
      var T = this.poiTiles || (this.poiTiles = {});
      var busy = this.poiBusy || (this.poiBusy = {});
      // Both sources are asked two squares at a time: TomTom's key has its
      // rate (a burst of four squares a thirteen kinds a piece met its
      // refusal, and a refused kind came home empty), Overpass is free and
      // busy. An empty square waits six hours, a partly answered one ten
      // minutes, a failed one fifteen seconds.
      for (var n = 0; n < 2; n++) {
        var next = want.find((t) => (!T[t.k]
          || (T[t.k].failed && now - T[t.k].at > 15000)
          || (T[t.k].empty && now - T[t.k].at > GPS_EMPTY_KEEP)
          || (T[t.k].partial && now - T[t.k].at > 600000)) && !busy[t.k]);
        if (!next) break;
        busy[next.k] = true;
        this.askPoi(next, key, now);
      }
    },
    askPoi(t, key, now) {
      var busy = this.poiBusy, done = () => { delete busy[t.k]; };
      var keep = (items, partial) => {
        if (key !== this.poiKey) return;
        // An empty square is believed six hours, not a month (a network's
        // silent moment must not starve the map for a season), and a square
        // TomTom only partly answered is asked again within ten minutes -
        // such a square is not written to the screen's store at all.
        this.poiTiles[t.k] = { at: now, items: items, empty: !items.length, partial: !!partial };
        if (!partial) gpsStorePut("poi/" + key + "/" + t.k, { at: Date.now(), items: items });
        this.poiFails = 0;
        this.poiNextTry = 0;
        // Squares far behind are let go (more than 12 km) — unless the eye
        // rests on them: what is looked at stays, wherever the car is.
        var p = this.pos, z = GPS_TILE_Z, T = this.poiTiles, view = null;
        try { view = this.map && this.map.getBounds(); } catch (e) { view = null; }
        Object.keys(T).forEach((k) => {
          var xy = k.split("/"), b = gpsTileBox(Number(xy[0]), Number(xy[1]), z);
          var far = gpsDist(p, [(b.w + b.e) / 2, (b.n + b.s) / 2]) > 12000;
          if (far && view && b.e > view.getWest() && b.w < view.getEast() && b.n > view.getSouth() && b.s < view.getNorth()) far = false;
          if (far) delete T[k];
        });
        this.rebuildPois();
      };
      var overpassItems = (ks) => {
        var q = gpsPoiTileQuery(t.b, ks);
        if (!q) return Promise.resolve([]);
        return gpsOverpass(this.config, q).then((jj) => gpsPois(jj.elements));
      };
      var fromOverpass = () => overpassItems(this.poiKinds()).then((items) => { if (key === this.poiKey) keep(items); });
      gpsStoreGet("poi/" + key + "/" + t.k).then((saved) => {
        if (key !== this.poiKey) return;
        if (saved && Array.isArray(saved.items) && Date.now() - saved.at < (saved.items.length ? GPS_KEEP_MS : GPS_EMPTY_KEEP)) {
          this.poiTiles[t.k] = { at: now, items: saved.items };
          this.rebuildPois();
          return;
        }
        // TomTom's places first (the key set in Igor's options: the same
        // network as the roads, the brands, the stations that are truly
        // there): the square's centre, three kilometres around. An empty
        // answer is one as good as a full one — a square without stations is
        // kept too, so a quiet country road does not ask again. The lights
        // and the cameras stay OpenStreetMap's (TomTom's squares have none):
        // a light ask, nodes only, the same square. No key, or TomTom silent:
        // the whole square from Overpass, as before.
        var c = [(t.b.w + t.b.e) / 2, (t.b.n + t.b.s) / 2];
        var kinds = this.poiKinds().filter((k) => k !== "camera").join(",");
        // The offline base first (nives.car_map_pois, SQLite on the server):
        // no quota, no Overpass strike, the same answer every time. TomTom
        // and Overpass stay the fallbacks when the base is missing.
        if (this._hass && this.offlineReady && kinds) {
          var rad = Math.max(1.5, Math.sqrt(Math.max(0, t.b.e - t.b.w) * 111 * Math.max(0, t.b.n - t.b.s) * 111) / 2 / 1000);
          return this._hass.callWS({ type: "call_service", domain: "nives", service: "car_map_pois", return_response: true,
            service_data: { latitude: c[1], longitude: c[0], radius_km: Math.min(20, rad), kinds: kinds } })
            .then((res) => {
              var r = (res && res.response) || {};
              // An empty square (a country road) is an answer, not a failure:
              // throwing here used to switch offlineReady off for the rest of
              // the trip — 20 fps, snapping 5× more often, TomTom traffic and
              // Overpass back on — the head unit's lag.
              if (!r.ok || !Array.isArray(r.pois)) throw new Error(r.error || "offline");
              return (r.pois).map((q) => ({ id: "off" + q.id, kind: q.kind, p: [q.lon, q.lat], label: (q.name || q.brand || "").slice(0, 18), brand: q.brand || "", offId: q.id }));
            })
            .then((items) => { if (key === this.poiKey) keep(items); })
            .catch(() => fromOverpass());
        }
        // TomTom's places only when asked (`tomtom_pois: true`): one search a
        // kind and a square, up to 28 a square — it emptied the key's monthly
        // Search quota (2 500), which the address search and « Stations »
        // need. OpenStreetMap is the map's source for places by default.
        if (this._hass && this.config.tomtom_pois === true && kinds) {
        var ttFailed = 0;
          var tt = this._hass.callWS({ type: "call_service", domain: "nives", service: "car_pois", return_response: true,
            service_data: { latitude: c[1], longitude: c[0], radius_km: 3, kinds: kinds } })
            .then((res) => {
              var r = (res && res.response) || {};
              if (!r.ok) throw new Error(r.error || "tomtom");
              this.poiTT = true;
              ttFailed = r.failed || 0;
              return (r.pois || []).map((q) => ({ id: q.id, kind: q.kind, p: [q.lon, q.lat], label: q.label || "", brand: q.brand || "" }));
            });
          var sigKinds = this.poiKinds().filter((k) => k === "camera");
          var sig = sigKinds.length ? overpassItems(sigKinds).catch(() => []) : Promise.resolve([]);
          return Promise.all([tt, sig]).then((both) => {
            if (key !== this.poiKey) return;
            keep(both[0].concat(both[1]), ttFailed > 0);
          }).catch(() => { this.poiTT = false; return fromOverpass(); });
        }
        return fromOverpass();
      }).catch(() => {
        this.poiFails = (this.poiFails || 0) + 1;
        this.poiNextTry = now + Math.min(240000, 15000 * Math.pow(2, Math.min(this.poiFails, 4)));
        this.poiTiles[t.k] = { at: now, failed: true };
      }).then(done);
    },
    // Every place known: the squares read from OpenStreetMap and, in France,
    // the Ministry of the Interior's own list of cameras; a camera known from
    // both (within 60 m) is one camera, with what each says about it. The
    // stations come from both hands: the squares' (TomTom, Overpass) and the
    // Ministry's flux — a station the two tell (within 100 m) is drawn once,
    // the square's word winning (it knows the sign); the flux only adds what
    // the squares never said (or could not — they sleep sometimes).
    rebuildPois() {
      var T = this.poiTiles || {}, all = {}, list = [], cams = [], kinds = this.poiKinds(), tileFuel = [];
      // Only the kinds wanted (old caches keep the places the base map shows
      // now). Two sources tell the same station (TomTom's square reaches into
      // its neighbours, Overpass's caches return): the one already kept wins,
      // a place of the same kind within 40 m is the same place. The near
      // search runs on a grid of fifty-metre cells: a city square carries
      // thousands of places, and the line searched place by place weighed
      // millions of distances a rebuild - the small machine froze seconds at
      // every square's arrival, and a frozen screen neither adds nor drops
      // its points.
      var grid = {};
      var near40 = (kind, p) => {
        var gx = Math.round(p[0] * 1250), gy = Math.round(p[1] * 2000);
        for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) {
          var bucket = grid[(gx + ox) + "/" + (gy + oy)];
          if (!bucket) continue;
          for (var i = 0; i < bucket.length; i++) if (bucket[i].kind === kind && gpsDist(bucket[i].p, p) < 40) return bucket[i];
        }
        return null;
      };
      var nearPut = (q) => {
        var k2 = Math.round(q.p[0] * 1250) + "/" + Math.round(q.p[1] * 2000);
        (grid[k2] = grid[k2] || []).push(q);
      };
      Object.keys(T).forEach((k) => (T[k].items || []).forEach((q) => {
        if (all[q.id] || kinds.indexOf(q.kind) < 0) return;
        // The stations: the Ministry's list alone (where the prices come
        // from, at their declared place) — OpenStreetMap's pumps no more.
        if (q.kind === "fuel") return;
        if (near40(q.kind, q.p)) return;
        all[q.id] = true;
        if (q.kind === "camera") cams.push(q);
        else { nearPut(q); list.push(q); }
      }));
      var L = this.layers || {};
      if (L.fuel) (this.fluxFuel || []).forEach((s) => {
        // A station the squares already draw is not drawn twice: the square's
        // pin stands at the entrance, the ministry's geom at the middle of
        // the parcel, and the gap between the two words runs to a hundred and
        // fifty metres — within that, one marker, the square's (it carries
        // the enseigne). The flux's only adds what the squares never said,
        // said by its address when it has no enseigne to say.
        for (var i = 0; i < tileFuel.length; i++) if (gpsDist(tileFuel[i].p, s.p) < 150) {
          if ((!tileFuel[i].prices || !Object.keys(tileFuel[i].prices).length) && s.prices && Object.keys(s.prices).length) tileFuel[i].prices = s.prices;
          if ((!tileFuel[i].rupture || !Object.keys(tileFuel[i].rupture).length) && s.rupture && Object.keys(s.rupture).length) tileFuel[i].rupture = s.rupture;
          return;
        }
        if (!s.label) s.label = (s.brand || s.address || s.city || "").slice(0, 24).trim();
        list.push(s);
      });
      var L = this.layers || {};
      if (L.cameras && L.cameras !== "off") (this.frCams || []).forEach((c) => {
        var same = null;
        for (var i = 0; i < cams.length && !same; i++) if (Math.abs(cams[i].p[1] - c.p[1]) < 0.001 && gpsDist(cams[i].p, c.p) < 60) same = cams[i];
        if (same) { if (!same.what) same.what = c.what; if (c.noSpeed) same.noSpeed = true; return; }
        cams.push(c);
      });
      this.pois = list.concat(cams);
      this.refreshPois();
    },
    // France's cameras around the car (Igor's integration keeps the official
    // list): asked again every 6 km. Elsewhere it answers nothing, at no cost.
    camTick(now) {
      var L = this.layers || {}, p = this.pos;
      if (!p || !this._hass || this.config.cameras_official === false || !L.cameras || L.cameras === "off" || this.frBusy) return;
      if (this.frCenter && gpsDist(this.frCenter, p) < 6000) return;
      if (this.frAsked && now - this.frAsked < (this.frFailed ? 300000 : 10000)) return;
      this.frAsked = now;
      this.frBusy = true;
      var at = p.slice();
      this._hass.callWS({ type: "call_service", domain: "nives", service: "car_cameras", return_response: true, service_data: { latitude: at[1], longitude: at[0], radius_km: 15 } })
        .then((res) => {
          var r = (res && res.response) || {};
          this.frCams = (r.cameras || []).map((c) => ({ id: c.id, kind: "camera", p: [c.lon, c.lat], tags: {}, limit: null, label: "", what: c.what, noSpeed: c.kind === "feux" || c.kind === "niveaux" }));
          this.frCenter = at;
          this.frFailed = false;
          this.rebuildPois();
        })
        .catch(() => { this.frFailed = true; })
        .then(() => { this.frBusy = false; });
    },
    // France's stations with their prices (the Ministry of Energy's instant
    // flux): the one source that never goes on strike — Overpass sleeps,
    // TomTom asks a key; the State answers. Asked again every 6 km, like the
    // cameras; its stations are the map's only fuel markers (the squares no
    // longer ask for them), so one place is never drawn twice.
    fuelTick(now) {
      var L = this.layers || {}, p = this.pos;
      if (!p || !this._hass || !L.fuel || this.fuelBusy) return;
      if (this.fuelCenter && gpsDist(this.fuelCenter, p) < 6000) return;
      if (this.fuelAsked && now - this.fuelAsked < (this.fuelFailed ? 60000 : 10000)) return;
      this.fuelAsked = now;
      this.fuelBusy = true;
      var at = p.slice();
      this._hass.callWS({ type: "call_service", domain: "nives", service: "car_fuel", return_response: true,
        service_data: { latitude: at[1], longitude: at[0], radius_km: 10 } })
        .then((res) => {
          var r = (res && res.response) || {};
          // A refusal is not an empty country: the flux unreachable is a
          // failure, believed a minute, asked again — not a silence kept
          // until the car has driven six kilometres.
          if (!r.ok) { this.fuelFailed = true; return; }
          this.fluxFuel = (r.stations || []).map((s) => ({
            id: "flux" + (s.id || s.lon.toFixed(5) + "," + s.lat.toFixed(5)),
            kind: "fuel", p: [s.lon, s.lat], label: s.brand || "", brand: s.brand || "",
            address: s.address || "", city: s.city || "", prices: s.prices || {}, rupture: s.rupture || {}
          }));
          this.fuelCenter = at;
          this.fuelFailed = false;
          this.rebuildPois();
        })
        .catch(() => { this.fuelFailed = true; })
        .then(() => { this.fuelBusy = false; });
    },
    // What the map shows: every place in view; the cameras only on the
    // car's way (ahead, on its road or its route), not the streets around.
    refreshPois() {
      var map = this.map, ids = [], shown = [];
      // A checked place is drawn wherever the eye rests, at every zoom:
      // no zoom gate any more — the old one hid kinds below their threshold
      // and re-weighed the whole view at every move, which made some icons
      // flicker. The screen's box still decides (a hand's width past the
      // edges, so the arrival stays fluid); the cameras keep their own law:
      // the car's way, whether the eye rests there or not.
      var M = 120, cw = 0, ch = 0;
      try { cw = map.getContainer().clientWidth; ch = map.getContainer().clientHeight; } catch (err) { cw = 0; ch = 0; }
      // A render cap for the wide views, so a dezoomed map never floods the
      // small radio with thousands of icons: about four icons per 40 px
      // cell of the screen (an 800x480 radio caps near 960), and none at all
      // at driving zoom — there the screen box alone decides, so every POI
      // in view is always drawn. The kept ones are the nearest to the
      // view's centre.
      var zoom = 0;
      try { zoom = map && map.getZoom ? map.getZoom() : 0; } catch (err) { zoom = 0; }
      var cap = zoom >= 14 ? Infinity : Math.max(400, Math.round((cw / 40) * (ch / 40) * 4));
      var bb = null;
      try { bb = map && map.getBounds ? map.getBounds() : null; } catch (err) { bb = null; }
      var w = 0, e = 0, s = 0, n = 0;
      if (bb) {
        w = bb.getWest(); e = bb.getEast(); s = bb.getSouth(); n = bb.getNorth();
        var fx = (e - w) * 0.25, fy = (n - s) * 0.25;
        w -= fx; e += fx; s -= fy; n += fy;
      }
      (this.pois || []).forEach((q) => {
        if (q.kind === "camera") { if (!this.onMap || !this.onMap[q.id]) return; }
        else if (bb && (q.p[0] < w || q.p[0] > e || q.p[1] < s || q.p[1] > n)) return;
        ids.push(q.id); shown.push(q);
      });
      if (cap !== Infinity && shown.length > cap) {
        var cx = bb ? (w + e) / 2 : 0, cy = bb ? (s + n) / 2 : 0;
        shown.sort((a, b) => gpsDist(a.p, [cx, cy]) - gpsDist(b.p, [cx, cy]));
        shown = shown.slice(0, cap);
        ids = shown.map((q) => q.id);
      }
      // The icons: the cameras and the GPS_ICON_MAX places nearest the car
      // (within GPS_ICON_M). Each icon costs the small machine a lot to lay
      // out; a dot costs almost nothing — so every place is a dot of its
      // kind's colour, and the ones close enough to matter get their icon.
      var car = this.pos || (this.fix && this.fix.point);
      // A station that wears its price tag (logo + price) is that tag only:
      // no dot, no pump icon under it — one station, one mark on the map.
      var fuelOn = !!(this.layers && this.layers.fuel);
      var tagged = () => false;  // a station: its pin, its price above it
      // On TomTom's 3D map its own pumps are the stations: Igor draws none.
      var carOff = !!this.famOffSet()["voiture"];
      var marks = shown.filter((q) => !tagged(q) && !(q.kind === "fuel" && (this.basePois() || carOff)));
      var near = car ? marks.filter((q) => q.kind !== "camera" && gpsDist(q.p, car) < GPS_ICON_M)
        .sort((a, b) => gpsDist(a.p, car) - gpsDist(b.p, car)).slice(0, GPS_ICON_MAX) : [];
      var iconed = shown.filter((q) => q.kind === "camera" || (q.kind === "fuel" && zoom >= 12)).concat(near.filter((q) => q.kind !== "fuel"));
      var sig = ids.join(",") + "|" + (zoom >= 12 ? 1 : 0), isig = iconed.map((q) => q.id).join(",");
      if (sig === this.poiShown && isig === this.poiIconSig) return;
      var asFeat = (q) => ({ type: "Feature", geometry: { type: "Point", coordinates: q.p }, properties: { kind: q.kind, label: q.label || "", brand: q.brand || "", color: (GPS_POI[q.kind] || {}).color || "#8a9099" } });
      if (sig !== this.poiShown) {
        this.poiShown = sig;
        var src = map && map.getSource("pois");
        if (src) src.setData({ type: "FeatureCollection", features: marks.filter((q) => q.kind !== "camera" && !(q.kind === "fuel" && zoom >= 12)).map(asFeat) });
        this.lastShown = shown;
        this.refreshFuelTags(shown);
      }
      if (isig !== this.poiIconSig) {
        this.poiIconSig = isig;
        var isrc = map && map.getSource("pois-icons");
        if (isrc) isrc.setData({ type: "FeatureCollection", features: iconed.map(asFeat) });
      }
    },

    // The gazole's price standing over its station: a small tag the eye reads
    // without a finger — the enseigne's logo when the card has one, the price,
    // or the flux's own word when the tap is dry. Nothing known, nothing hung:
    // a station the ministry was never told of stands bare.
    refreshFuelTags(shown) {
      var map = this.map;
      if (!map || !this.gl()) return;
      this.fuelTags = this.fuelTags || {};
      // The layers' word is law: when the fuel layer is off, no tag hangs —
      // every one already standing is taken down.
      if (!(this.layers && this.layers.fuel) || this.famOffSet()["voiture"]) {
        Object.keys(this.fuelTags).forEach((k) => { try { this.fuelTags[k].remove(); } catch (e) { /* gone */ } delete this.fuelTags[k]; });
        return;
      }
      var seen = {};
      // On TomTom's 3D map: the price sits on TomTom's own pump (within 80 m
      // of the State's station), no logo — the pump already says the brand.
      var pumps = [], tt = this.basePois() && (this.ttFuel || this.mapboxCfg);
      if (tt && this.mapboxCfg) {
        // Mapbox's own pumps (its « poi » set): the price hangs over each.
        try {
          pumps = (map.queryRenderedFeatures({ target: { featuresetId: "poi", importId: "basemap" } }) || []).filter((f) => {
            var pp = f.properties || {};
            return f.geometry && f.geometry.type === "Point" && (pp.maki === "fuel" || /fuel|gas.?station|petrol/i.test(String(pp.class || "") + " " + String(pp.type || "")));
          }).map((f) => f.geometry.coordinates);
        } catch (e) { pumps = []; }
      } else if (tt) {
        try {
          pumps = (map.queryRenderedFeatures({ layers: tt.layers.filter((id) => map.getLayer(id)) }) || [])
            .filter((f) => tt.vals.indexOf(String((f.properties || {})[tt.key])) >= 0 && f.geometry && f.geometry.type === "Point")
            .map((f) => f.geometry.coordinates);
        } catch (e) { pumps = []; }
      }
      // On TomTom's map, a price only where TomTom draws its pump (zoomed
      // out, no pump, no price), on that pump, one price per pump (the
      // nearest station); elsewhere, on the station's own point.
      // The prices: zoom 13.5 and in, on screen, the 12 stations nearest the
      // view's centre — they come and go with their pins, never alone.
      var taken = {}, far = !tt && map.getZoom() < 13.5;
      var ctr = map.getCenter(), cc = [ctr.lng, ctr.lat], bnd = map.getBounds();
      var onScreen = (q) => bnd && q.p[0] >= bnd.getWest() && q.p[0] <= bnd.getEast() && q.p[1] >= bnd.getSouth() && q.p[1] <= bnd.getNorth();
      var fuelNow = (far ? [] : (shown || this.pois) || []).filter((q) => q.kind === "fuel" && onScreen(q))
        .sort((a, b) => gpsDist(a.p, cc) - gpsDist(b.p, cc)).slice(0, 12);
      fuelNow.forEach((q) => {
        if (q.kind !== "fuel") return;
        var pr = (q.prices || {}).gazole, ru = (q.rupture || {}).gazole;
        if (pr == null && !ru) return;
        var at = q.p;
        if (tt) {
          var bd = 80, bi = -1;
          pumps.forEach((c, i) => { var d = gpsDist(c, q.p); if (d < bd) { bd = d; bi = i; } });
          // Mapbox without that pump drawn: the price on the station's own point.
          if (bi < 0 && this.mapboxCfg) pumps.push(q.p), bi = pumps.length - 1, bd = 0;
          if (bi < 0) return;
          var key = pumps[bi].join();
          if (taken[key] && taken[key].d <= bd) return;
          if (taken[key]) delete seen[taken[key].id];
          taken[key] = { d: bd, id: q.id };
          at = pumps[bi];
        }
        seen[q.id] = true;
        var m = this.fuelTags[q.id];
        if (!m) {
          var el = document.createElement("div"); el.className = "ftag" + (tt ? " slim" : "");
          m = new (this.gl().Marker)({ element: el, anchor: "bottom", offset: [0, tt ? -24 : -44] }).setLngLat(at).addTo(map);
          this.fuelTags[q.id] = m;
        } else if (tt) m.setLngLat(at);
        var el = m.getElement();
        if (el._igorSig === pr + "|" + ru) return;
        el._igorSig = pr + "|" + ru;
        el.innerHTML = "";
        var lg = brandLogo(q.brand || q.label || "");
        if (lg) { var im = document.createElement("img"); im.src = lg; im.alt = ""; el.appendChild(im); }
        if (pr != null) { var b = document.createElement("b"); b.textContent = pr.toFixed(3).replace(".", ","); el.appendChild(b); }
        else { var d = document.createElement("span"); d.className = "dry"; d.textContent = ru === "definitive" ? "rupture définitive" : "rupture"; el.appendChild(d); }
      });
      Object.keys(this.fuelTags).forEach((k) => {
        if (!seen[k]) { try { this.fuelTags[k].remove(); } catch (e) { /* gone */ } delete this.fuelTags[k]; }
      });
    },
    // The road where the car is (OpenStreetMap's way under it): name and numbers.
    setRoadName(tags) {
      var t = tags || {}, refs = gpsRefs(t.ref), name = String(t.name || "").trim();
      // A motorway named after its number: the shield alone.
      if (refs.some((r) => r.replace(/\s/g, "") === name.replace(/\s/g, ""))) name = "";
      var r = name || refs.length ? { name: name, refs: refs } : null;
      var key = r ? name + "|" + refs.join(",") : "";
      if (key === this.roadKey) return;
      this.roadKey = key;
      this.roadName = r;
      this.showStreet();
    },
    fillRoad(el) {
      el.innerHTML = "";
      var r = this.roadName;
      if (!r) return;
      r.refs.forEach(function (x) { var b = document.createElement("span"); b.className = "shield " + gpsShield(x); b.textContent = x; el.appendChild(b); });
      if (r.name) el.appendChild(document.createTextNode(r.name));
    },
    showStreet() {
      var el = this.$ && this.$("street");
      if (!el) return;
      var show = this.config.street_names !== false && !!this.roadName && !this.route;
      el.hidden = !show;
      if (show) this.fillRoad(el);
    },
    // ----- warnings: cameras, then the traffic ahead -----
    // How far ahead along the route a point lies, when it is on it (else null).
    routeAhead(q, within) {
      var R = this.route;
      if (!R || !this.seg) return null;
      var from = Math.max(1, this.seg - 2), to = Math.min(R.coords.length, this.seg + 400), here = null, at = null;
      var o0 = gpsOnLine(this.pos, [R.coords[this.seg - 1], R.coords[Math.min(this.seg, R.coords.length - 1)]]);
      here = R.cum[this.seg - 1] + (o0 ? gpsDist(R.coords[this.seg - 1], o0.point) : 0);
      for (var i = from; i < to; i++) {
        var o = gpsOnLine(q, [R.coords[i - 1], R.coords[i]]);
        if (o && o.dist <= within && (!at || o.dist < at.dist)) { at = o; at.i = i; }
      }
      if (!at) return null;
      var along = R.cum[at.i - 1] + gpsDist(R.coords[at.i - 1], at.point) - here;
      return along > -5 ? along : null;
    },
    // How far off the route's line a point sits, when it is on it — either
    // side of the car (a drawing keeps a point just passed). Metres, or null.
    routeNear(q, within) {
      var R = this.route;
      if (!R || !this.seg) return null;
      var from = Math.max(1, this.seg - 2), to = Math.min(R.coords.length, this.seg + 400), at = null;
      for (var i = from; i < to; i++) {
        var o = gpsOnLine(q, [R.coords[i - 1], R.coords[i]]);
        if (o && o.dist <= within && (!at || o.dist < at.dist)) { at = o; at.i = i; }
      }
      return at ? at.dist : null;
    },
    // How far off my way a point sits: the route while navigating, else the
    // road under the car. Metres, or null when it is on another road.
    wayNear(q, within) {
      var d = this.routeNear(q, within);
      if (d != null || this.route) return d;
      if (!this.roadLine) return null;
      var o = gpsOnLine(q, this.roadLine);
      return o && o.dist <= within ? o.dist : null;
    },
    // The three levels of the map: on my way (<= 15 m) the point is drawn;
    // in the band it is drawn only when it really watches the way (a camera
    // whose OSM direction says so; a light needs no direction, its tag is
    // often wrong); beyond, it stands on another road and is never drawn.
    // The band is wider for lights (40 m: they sit at big crossroads, their
    // node is often set back) than for cameras (25 m: they watch one way).
    onMyWay(q, watch) {
      var far = watch ? 25 : 40;
      var d = this.wayNear(q.p, far);
      if (d == null) return false;
      if (d <= 15) return true;
      return watch ? gpsCameraWatches(q.tags, this.heading) : true;
    },
    // A point the car will meet: on its way (the route while navigating, else
    // the road under the car), within `side` metres. Metres to it, or null.
    meets(q, side) {
      if (this.route && this.seg) return this.routeAhead(q, side);
      if (!this.roadLine) return null;
      var o = gpsOnLine(q, this.roadLine);
      if (!o || o.dist > side) return null;
      var r = gpsRelative(this.pos, o.point, this.heading);
      return r.ahead > 0 ? r.d : null;
    },
    alertTick(now, speed) {
      if (!this.pos || !this.byCar()) return;
      this.closureTick();
      var kmh = speed * 3.6;
      var cam = null, onWay = {};
      // What is drawn: only the cameras on my way: the route
      // while navigating, else the road under the car. Never the road beside:
      // the way under the car decides. The nearest eighty only (the line
      // is searched segment by segment).
      var onMap = {}, near = [];
      (this.pois || []).forEach((q) => {
        if (q.kind !== "camera") return;
        if (gpsDist(this.pos, q.p) > 5000) return;
        near.push(q);
      });
      near.sort((u, v) => gpsDist(this.pos, u.p) - gpsDist(this.pos, v.p)).slice(0, 80).forEach((q) => {
        if (this.onMyWay(q, q.kind === "camera")) onMap[q.id] = true;
      });
      this.onMap = onMap;
      (this.pois || []).forEach((q) => {
        if (q.kind !== "camera") return;
        if (gpsDist(this.pos, q.p) > 5000) return;
        if (!gpsCameraWatches(q.tags, this.heading)) return;
        var d = this.meets(q.p, 25);
        if (d != null) onWay[q.id] = true;
        if (d != null && speed >= GPS_SLOW && (!cam || d < cam.d)) cam = { q: q, d: d };
      });
      this.onWay = onWay;
      // Drawn again only when the lights and cameras shown changed.
      var wkey = Object.keys(onMap).sort().join(",");
      if (wkey !== this.onWayKey) { this.onWayKey = wkey; this.refreshPois(); }
      var limitNow = this.lastLimit ? this.lastLimit.v : NaN;
      // Kept for the head unit (publish_ahead): the camera ahead, its limit.
      this.camAhead = cam ? { id: cam.q.id, d: cam.d, limit: cam.q.noSpeed ? null : (cam.q.limit || (isFinite(limitNow) ? limitNow : null)), what: cam.q.what || "Radar", noSpeed: !!cam.q.noSpeed } : null;
      if (cam) {
        var reach = kmh > 90 ? 1000 : 500;
        if (cam.d <= reach) {
          // Its kind when known (red light, average speed…); a red light or a
          // level crossing camera has no speed to keep under.
          var what = cam.q.what || "Radar", cl = cam.q.noSpeed ? null : cam.q.limit || limitNow;
          this.showAlert({ key: "cam" + cam.q.id, icon: cam.q.noSpeed ? "mdi:traffic-light" : "mdi:cctv", title: what + (cl ? " · " + cl : ""), big: gpsMetres(cam.d), flash: !cam.q.noSpeed, sub: "à " + gpsMetres(cam.d),
            cls: cam.q.noSpeed ? "inc" : cl && kmh <= cl + 2 ? "ok" : "", bar: 1 - cam.d / reach,
            voice: what + " à " + gpsMetres(Math.max(50, cam.d)).replace(" m", " mètres").replace(" km", " kilomètres") + (cl ? ", limité à " + cl : "") });
          return;
        }
      }
      // No incident word: the jams live in the side bar, a closed road asks
      // for its detour by itself; the box stayed a yellow shout for a thing
      // the map already tells.
      this.showAlert(null);
    },
    // A closed road on the route ahead, not yet answered: ask whether to go round it.
    closureTick() {
      var ask = this.$("ask"), found = null;
      if (this.route && this.traffic && this.traffic.incidents) {
        this.closureSeen = this.closureSeen || {};
        this.traffic.incidents.forEach((i) => {
          if (!i.closed || this.closureSeen[i.id] || found) return;
          var best = null;
          for (var k = 0; k < i.line.length; k += Math.max(1, Math.floor(i.line.length / 12))) {
            var dd = this.routeAhead(i.line[k], 30);
            if (dd != null && (best == null || dd < best)) best = dd;
          }
          if (best != null) found = { i: i, d: best };
        });
      }
      if (!found) { ask.hidden = true; this.closure = null; return; }
      var I = found.i;
      // A closed road is known only from TomTom, a sure source: the way goes
      // round it at once, said and shown (`closure_ask: true` asks first).
      if (this.config.closure_ask !== true) {
        this.closure = found;
        ask.hidden = true;
        this.answerClosure(true, true);
        return;
      }
      this.$("askS").textContent = "à " + gpsMetres(found.d) + (I.from && I.to ? " · " + I.from + " → " + I.to : I.text && I.text !== I.label ? " · " + I.text : "");
      if (!this.closure || this.closure.i.id !== I.id) this.say("Route fermée sur votre itinéraire. Voulez-vous l'éviter ?");
      this.closure = found;
      ask.hidden = false;
    },
    answerClosure(avoid, auto) {
      var c = this.closure;
      this.$("ask").hidden = true;
      if (!c) return;
      this.closureSeen[c.i.id] = true;
      this.closure = null;
      if (!avoid) return;
      // The closed road's box, 80 m round it, avoided until the trip ends.
      var lons = c.i.line.map((q) => q[0]), lats = c.i.line.map((q) => q[1]), pad = 0.0008;
      this.avoid = (this.avoid || []).concat([[Math.min.apply(null, lons) - pad, Math.min.apply(null, lats) - pad, Math.max.apply(null, lons) + pad, Math.max.apply(null, lats) + pad]]);
      // No alarm: a word for a few seconds, the way goes on; « Annuler » keeps the road.
      var box = this.avoid[this.avoid.length - 1];
      this.toast("Déviation · route fermée" + (c.i.from ? " (" + c.i.from + ")" : ""), 7000, { label: "Annuler", run: () => { this.avoid = (this.avoid || []).filter((x) => x !== box); this.routeTo(); } });
      this.say("Déviation, route fermée");
      this.routeTo();
    },
    showAlert(a) {
      var $ = this.$, el = $("alert");
      $("card").classList.toggle("withnav", !$("nav").hidden);
      if (!a) { el.hidden = true; $("glow").hidden = true; this.alertKey = null; return; }
      el.hidden = false;
      el.className = "alert" + (a.cls ? " " + a.cls : "");
      $("alIcon").setAttribute("icon", a.icon);
      $("alT").textContent = a.title;
      $("alS").textContent = a.big || a.sub;
      // A camera above the limit: the frame flashes red. Under it, or for an incident: no flash.
      $("glow").hidden = !(a.flash && !a.cls);
      $("alBar").style.width = Math.round(Math.max(0, Math.min(1, a.bar)) * 100) + "%";
      // Said once per camera, zone or incident.
      this.camSpoken = this.camSpoken || {};
      if (a.voice && !this.camSpoken[a.key]) { this.camSpoken[a.key] = true; this.say(a.voice); }
      this.alertKey = a.key;
    },
    // ----- live traffic: Igor asks TomTom when a key is set (nives.traffic) -----
    trafficOn() { return !this.offlineReady && this.config.traffic !== false && !!(this.traffic && this.traffic.enabled); },
    trafficTick(now, moving) {
      if (this.config.traffic === false || !this._hass || !this.pos || this.trafficBusy) return;
      var T = this.traffic, moved = this.trafficCenter ? gpsDist(this.trafficCenter, this.pos) : Infinity;
      // No key (or no such service yet): asked again every 10 minutes.
      var wait = !T ? 0 : T.enabled ? (moved > 8000 ? 60000 : moving ? 300000 : 900000) : 600000;
      if (this.trafficAsked && now - this.trafficAsked < wait) return;
      this.trafficAsked = now;
      this.trafficBusy = true;
      var at = this.pos.slice();
      this._hass.callWS({ type: "call_service", domain: "nives", service: "traffic", service_data: { latitude: at[1], longitude: at[0], radius_km: 10 }, return_response: true })
        .then((res) => {
          var r = (res && res.response) || {};
          var was = this.trafficOn();
          this.traffic = { enabled: !!r.enabled, incidents: Array.isArray(r.incidents) ? r.incidents : [], error: r.error || "" };
          this.trafficCenter = at;
          // A route drawn before the key was known: again, with the traffic.
          if (this.trafficOn() && !was && this.route && this.route.source === "osrm" && this.dest) this.routeTo();
          var src = this.map && this.map.getSource("incidents");
          if (src) src.setData(this.incidentData());
        })
        // Refused: this screen's account is not one the car's services are open to.
        .catch((e) => { this.traffic = { enabled: false, incidents: [], denied: /unauthori[sz]ed|not allowed|admin/i.test(String((e && (e.code || e.message)) || "")) }; })
        .then(() => { this.trafficBusy = false; });
    },
    incidentData() {
      var inc = (this.traffic && this.traffic.incidents) || [];
      return { type: "FeatureCollection", features: inc.map((i) => ({ type: "Feature",
        geometry: i.line.length > 1 ? { type: "LineString", coordinates: i.line } : { type: "Point", coordinates: i.line[0] },
        properties: { n: i.line.length, closed: !!i.closed, color: (GPS_INCIDENT[i.kind] || GPS_INCIDENT.other).color } })) };
    }
  });

