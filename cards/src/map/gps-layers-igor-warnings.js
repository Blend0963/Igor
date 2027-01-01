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
    // The base map's own places are never shown any more (0.66.1: Igor's pins
    // with both themes), so the stations are always Igor's own.
    basePois() { return false; },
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
        d.innerHTML = '<div class="pt-h"><b>Calques</b><button type="button" class="pt-x" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="pt-c"></div><div class="pt-f"></div>' +
          '<div class="pt-h" style="margin-top:14px"><b>Lieux sur la carte</b><button type="button" class="pt-all">' + (none ? "Tout afficher" : "Tout masquer") + '</button></div><div class="pt-g"></div>';
        var cg = d.querySelector(".pt-c");
        // Le fond de carte et son éclairage (gps-fond.js).
        try { this.fondRows(d.querySelector(".pt-f"), draw); } catch (e) { console.warn("igor-gps-card: fond", e); }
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
              "symbol-sort-key": ["coalesce", ["get", "filterrank"], 5], visibility: this.placesOn() ? "visible" : "none" } });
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
        map.setLayoutProperty("igor-mbx-poi", "visibility", on ? "visible" : "none");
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
            wikipedia: t0.wikipedia, wikidata: t0.wikidata, osm: gpsLieuTags(t0)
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
            wikipedia: hit.wikipedia, wikidata: hit.wikidata, osm: gpsLieuTags(hit)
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
          wikipedia: t.wikipedia, wikidata: t.wikidata, osm: gpsLieuTags(t)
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
        b.igorRun = (how) => fn(b, how);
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
        // En français d'abord (igor-geo choisit l'article) ; sans cette route, comme avant.
        var wk = await gpsWiki(this._hass, poi && poi.wikipedia, poi && poi.wikidata, name, poi && poi.city);
        if (wk) {
          extra.innerHTML = wk.ok ? '<b class="pv-src">' + gpsWikiLabel(wk) + ' · ' + esc(wk.title) + '</b><p>' + esc(wk.extract || "Pas de résumé.") + '</p><a target="_blank" rel="noopener" href="' + esc(wk.url) + '">Lire l\'article</a>'
            : '<div class="pv-wait">Rien sur Wikipédia pour ce lieu.</div>';
          place(); return;
        }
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
      var igorB = act("mdi:robot-happy-outline", "Igor", async (b, auto) => {
        igorAsked = true;
        // De lui-même, Igor ne montre rien tant qu'il n'a rien à dire ; à la demande (le bouton), il dit qu'il cherche.
        if (!auto) { hold(); extra.hidden = false; extra.innerHTML = '<div class="pv-wait">Igor réfléchit…</div>'; }
        var hh = new Date(), when = String(hh.getHours()).padStart(2, "0") + ":" + String(hh.getMinutes()).padStart(2, "0");
        var where = poi ? [poi.street, poi.city].filter(Boolean).join(", ") : "";
        var mo = await Promise.race([moreP, new Promise((ok) => setTimeout(() => ok(null), 5000))]);
        var fq = mo && mo.fsq, wb = mo && mo.web;
        // Des faits, pas une consigne : le site y ajoute ce qu'Igor sait et ne répond que s'il a quelque chose à dire.
        var faits = { v: 1, id: /^[A-Za-z0-9:_.,-]{1,80}$/.test(String(p.id || "")) ? String(p.id) : at.lat.toFixed(5) + "," + at.lon.toFixed(5), nom: name, lat: at.lat, lon: at.lon };
        if (/^[a-z0-9_]{1,40}$/.test(sub)) faits.sous_classe = sub;
        if (dist != null && isFinite(dist) && dist >= 0) faits.distance_m = Math.round(dist);
        if (["car", "pedestrian", "bicycle", "transit"].indexOf(this.travelMode) >= 0) faits.mode = this.travelMode;
        var tg = Object.assign({}, poi && poi.osm);
        if (poi && poi.opening_hours && !tg.opening_hours) tg.opening_hours = String(poi.opening_hours).slice(0, 300);
        if (Object.keys(tg).length) faits.tags = tg;
        var fs = {};
        if (fq && typeof fq.rating === "number" && fq.rating >= 0 && fq.rating <= 10) fs.note = fq.rating;
        if (fq && /^€{1,4}$/.test(String(fq.price || ""))) fs.prix = String(fq.price).length;
        if (fq && typeof fq.open_now === "boolean") fs.ouvert = fq.open_now;
        if (Object.keys(fs).length) faits.fsq = fs;
        if (wb && wb.answer) faits.web = String(wb.answer).slice(0, 1500);
        var mot = null;
        try { mot = await gpsLieu(this._hass, faits); } catch (err) { mot = ""; }
        if (mot !== null) {
          if (this._pick !== mk) return;
          // Rien à dire : pas de bulle. Et jamais par-dessus ce que la personne a ouvert entre-temps (Wikipédia, le profil).
          if (mot && (!auto || extra.hidden)) { hold(); extra.hidden = false; extra.innerHTML = '<b class="pv-src">Igor</b><p>' + esc(mot) + '</p>'; }
          else if (!auto) extra.innerHTML = '<div class="pv-wait">Igor n\'a rien de particulier à dire sur ce lieu.</div>';
          place();
          return;
        }
        // Pas de route « lieu » ici (dans Home Assistant) : l'ancien chemin, la phrase d'Igor sur la fiche.
        if (auto) { if (!extra.hidden) return; hold(); extra.hidden = false; extra.innerHTML = '<div class="pv-wait">Igor réfléchit…</div>'; }
        // The place's card is data from the web: the context, never the question.
        var ctx = gpsPhraseContext([
          "Lieu regardé sur la carte : « " + name + " » (" + kind + (where ? ", " + where : "") + ")" + (dist != null ? ", à " + gpsMetres(dist) + " de moi" : "") + ".",
          "Il est " + when + (poi && poi.opening_hours ? ", horaires : " + poi.opening_hours : "") + "." +
            (fq && fq.rating ? " Note Foursquare " + fq.rating + "/10." : "") + (fq && fq.price ? " Prix " + fq.price + "." : "") + (fq && fq.open_now != null ? (fq.open_now ? " Ouvert maintenant." : " Fermé maintenant.") : ""),
          wb && wb.answer ? "Ce qu'on en dit sur le web : " + wb.answer : "",
        ]);
        try { var said = await gpsPhrase(this._hass, "En trois phrases courtes : qu'est-ce que c'est, est-ce que ça vaut le coup d'y aller maintenant, et un conseil.", ctx, "texte"); extra.innerHTML = '<b class="pv-src">Igor</b><p>' + esc(said) + '</p>'; }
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
        if (!url || links[k] || !/^https?:\/\//i.test(String(url))) return; links[k] = 1;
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
          if (Number(fq.rating) > 0) bits.push('<b class="pv-star">★ ' + String(Number(fq.rating)).replace(".", ",") + '</b><small>/10</small>');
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
          // Une couleur de ligne n'entre dans un style que si c'en est une (jamais un texte libre).
          var coul = (c) => /^#?[0-9a-f]{3,8}$/i.test(String(c || "")) ? (String(c)[0] === "#" ? String(c) : "#" + c) : "";
          depEl.innerHTML = '<b class="pv-src">Prochains départs' + (r.stop && r.stop.name ? " · " + esc(r.stop.name) : "") + '</b>' +
            (deps.length ? deps.map((d) => '<div class="dp"><i style="background:' + coul(d.color) + ';color:' + coul(d.text_color) + '">' + esc(d.mode === "Bus" || d.mode === "Tram" || d.mode === "Métro" || d.mode === "RER" || d.mode === "Transilien" ? (d.mode === "Métro" ? "M" : d.mode === "Transilien" ? "" : d.mode === "Tram" ? "T" : d.mode === "RER" ? "RER " : "") + d.line : d.line || d.mode) + '</i>' +
              '<span>' + esc(d.direction) + (d.mode === "Grandes lignes" || d.mode === "TER" ? ' <small>' + esc(d.mode + (d.headsign ? " " + d.headsign : "")) + '</small>' : "") + '</span>' +
              '<b class="' + (d.realtime ? "rt" : "") + '">' + (Number(d.min) <= 0 ? "à quai" : Number(d.min) < 60 ? Number(d.min) + " min" : esc(d.time)) + (Number(d.delay) > 0 ? ' <em>+' + Number(d.delay) + '</em>' : "") + '</b></div>').join("")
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
        if (poi.website) { var w = kv.querySelector("div:last-child b"); if (w) { w.style.cursor = "pointer"; w.addEventListener("click", () => window.open(/^https?:\/\//i.test(poi.website) ? poi.website : "https://" + poi.website, "_blank", "noopener")); } }
        callB.hidden = !poi.phone;
        if (poi.website) { addLink("site", "mdi:web", "Site", withSite(poi.website)); if (eat || sleep) addLink("resa", "mdi:calendar-check", "Réserver", withSite(poi.website)); }
        place();
        // Igor's word at once (with the hours and address just read), not behind a button.
        if (this.config.auto_igor !== false && !igorAsked) igorB.igorRun(true);
      });
      // No sheet from OpenStreetMap within 4 s: Igor is asked all the same.
      setTimeout(() => { if (this._pick === mk && this.config.auto_igor !== false && !igorAsked) igorB.igorRun(true); }, 4000);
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
        // yellow for the PR — or the colour the trail itself declares. Seen
        // from far (under zoom 9.5, where no square is asked any more), they
        // go: the map stays readable, as a walker's map does.
        // Every marked trail of the world, with its waymarks: Waymarked Trails'
        // hiking layer (OpenStreetMap, updated each day, no key), as raster
        // tiles from zoom 8 to 17, under Igor's own lines (which stay for the
        // sheet at a touch). The browser asks tile.waymarkedtrails.org itself
        // (site/page.ts lets it); they see the area looked at, as Mapbox does.
        if (!map.getSource(GPS_WMT.source)) {
          map.addSource(GPS_WMT.source, { type: "raster", tiles: [GPS_WMT.url], tileSize: 256, minzoom: GPS_WMT.min, maxzoom: GPS_WMT.max, attribution: GPS_WMT.attribution });
          map.addLayer({ id: GPS_WMT.source, type: "raster", source: GPS_WMT.source, minzoom: GPS_WMT.min, paint: { "raster-opacity": 0.9 } }, firstSym);
        }
        if (!map.getSource("igor-trails")) {
          map.addSource("igor-trails", { type: "geojson", data: this.trailsData || { type: "FeatureCollection", features: [] }, attribution: "© OpenStreetMap" });
          var net = ["get", "net"];
          // The trail's own colour; else its waymark's (osmc:symbol, first field:
          // « red:white:red_bar » → red), the usual case of the French GR and PR;
          // else its network's.
          var col = ["to-color", ["get", "colour"], gpsOsmcColour(), ["match", net, ["iwn", "nwn", "rwn"], "#e5323b", "lwn", "#f2c14e", "#c06cd8"]];
          var cas = ["match", net, ["iwn", "nwn"], "#ffffff", "rwn", "#f2c14e", "rgba(7,8,10,0.45)"];
          var wd = (a, b) => ["interpolate", ["linear"], ["zoom"], 10, a, 16, b];
          map.addLayer({ id: "igor-trails-sel", type: "line", source: "igor-trails", minzoom: 9.5, filter: ["==", ["get", "id"], ""], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#59d0e0", "line-width": wd(9, 16), "line-opacity": 0.45, "line-blur": 2 } }, firstSym);
          map.addLayer({ id: "igor-trails-case", type: "line", source: "igor-trails", minzoom: 9.5, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": cas, "line-width": wd(3, 7.5) } }, firstSym);
          map.addLayer({ id: "igor-trails", type: "line", source: "igor-trails", minzoom: 9.5, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": col, "line-width": wd(1.6, 4.5) } }, firstSym);
          var tfont = null;
          (map.getStyle().layers || []).some((l) => { var f = l.layout && l.layout["text-font"]; if (Array.isArray(f) && typeof f[0] === "string") { tfont = f; return true; } return false; });
          if (tfont) map.addLayer({ id: "igor-trails-ref", type: "symbol", source: "igor-trails", minzoom: 12,
            layout: { "symbol-placement": "line", "text-field": ["case", ["!=", ["get", "ref"], ""], ["get", "ref"], ["get", "name"]], "text-font": tfont, "text-size": 12, "symbol-spacing": 400 },
            paint: { "text-color": col, "text-halo-color": "#ffffff", "text-halo-width": 2 } });
          if (!map._iglTrails) { map._iglTrails = true; map.on("moveend", () => this.trailsTick()); }
        }
        [GPS_WMT.source, "igor-trails-sel", "igor-trails-case", "igor-trails", "igor-trails-ref"].forEach((id) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", this.trailsOn ? "visible" : "none"); });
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
        var wk = await gpsWiki(this._hass, info && info.wikipedia, info && info.wikidata, title, "");
        if (wk) {
          extra.innerHTML = wk.ok ? '<b class="pv-src">' + gpsWikiLabel(wk) + ' · ' + esc(wk.title) + "</b><p>" + esc(wk.extract || "Pas de résumé.") + '</p><a target="_blank" rel="noopener" href="' + esc(wk.url) + '">Lire l\'article</a>'
            : '<div class="pv-wait">Rien sur Wikipédia pour ce sentier.</div>';
          place(); return;
        }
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
        if (info.website) { var wb = [...kv.querySelectorAll("b")].pop(); if (wb) { wb.style.cursor = "pointer"; wb.addEventListener("click", () => window.open(/^https?:\/\//i.test(info.website) ? info.website : "https://" + info.website, "_blank", "noopener")); } }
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
      // The user's words and the card's own rule are the question; the places (from the web) are the context.
      var q = "Tu es mon copilote. Ma question : « " + gpsPhraseClip(question, 220) + " ». Réponds UNIQUEMENT par un objet JSON : {\"dire\": \"1 à 3 phrases courtes à l'oral\", \"lieux\": [\"id\", …]}, « lieux » : 0 à 5 id de la liste, le meilleur d'abord. Tiens compte de l'heure et des horaires.";
      var ctxText = gpsPhraseContext([ctx.join(" "), "Lieux autour (id | nom | type | distance | direction | infos) :"].concat(lines.length ? lines : ["(aucun lieu connu ici)"]));
      try {
        var said = await gpsPhrase(this._hass, q, ctxText, "json"), A = this.igorParse(said);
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
      var q = "Tu es mon copilote, je pars en voiture. Réponds UNIQUEMENT par un objet JSON : {\"dire\": \"2 phrases courtes à l'oral : ce qui vaut le coup sur ce trajet" + (R0.duration > 7200 ? ", et où faire une pause vers la 2e heure (le lieu et son km)" : "") + "\", \"lieux\": [\"id\", …]}, 0 à 4 id de la liste.";
      var ctxText = gpsPhraseContext(["Départ " + this.igorWhen() + " vers " + (d && d.name || "ma destination") + " : " + Math.round(total / 1000) + " km, " + Math.round(R0.duration / 60) + " min, arrivée vers " + hm + ".",
        "Lieux le long du trajet (id | nom | type | km depuis le départ | infos) :"].concat(cands.length ? cands.map((p) => this.igorLine(p, p.km)) : ["(aucun)"]));
      try {
        var A = this.igorParse(await gpsPhrase(this._hass, q, ctxText, "json"));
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
        var q = "Tu es mon copilote, je conduis depuis près de 2 heures. Réponds UNIQUEMENT par un objet JSON : {\"dire\": \"1 à 2 phrases à l'oral pour me proposer une pause précise\", \"lieux\": [\"id\"]}.";
        var ctxText = gpsPhraseContext(["Nous sommes " + this.igorWhen() + ".", "Lieux dans les 25 prochains km (id | nom | type | distance | infos) :"].concat(cands.map((p) => this.igorLine(p))));
        return gpsPhrase(this._hass, q, ctxText, "json").then((said) => {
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
      // The track's name comes from a file or the web: in the context, with the rest.
      var q = "Prépare-moi cette randonnée. Réponds UNIQUEMENT par un objet JSON : {\"dire\": \"4 phrases courtes : difficulté, heure limite de départ pour rentrer avant la nuit, l'eau et les toilettes, ce qu'il ne faut pas manquer\", \"lieux\": [\"id\", …]}, 0 à 5 id utiles.";
      var ctxText = gpsPhraseContext(["Randonnée « " + gpsPhraseClip(t.name, 120) + " », " + t.km.toFixed(1) + " km, D+ " + Math.round(t.up || 0) + " m, environ " + (Math.floor(hours) + " h " + String(Math.round((hours % 1) * 60)).padStart(2, "0")) + " de marche. Il est " + this.igorWhen() + (setTxt ? ", " + setTxt : "") + ".",
        "Le long du tracé (id | nom | type | distance au point le plus proche | infos) :"].concat(cands.length ? cands.map((p) => this.igorLine(p)) : ["(rien de connu)"]));
      try {
        var A = this.igorParse(await gpsPhrase(this._hass, q, ctxText, "json"));
        this.showIgor("Igor · la rando", t.name, A.say || "…", A.ids.map((id) => cands.find((c) => c.id === id)).filter(Boolean));
      } catch (e) { this.showIgor("Igor · la rando", t.name, "Igor n'a pas répondu.", []); }
    },
    // The tilt follows the zoom, as a game's map: full 3D close up, flat
    // seen from high — eased (smoothstep), so it never jumps.
    // Au mur (`mur`), la loi du zoom ne touche jamais l'inclinaison : celle que l'utilisateur donne à deux doigts reste
    // (la loi, à base 0 sur le mur, remettait la carte à plat en plein geste puis à chaque suivi), jusqu'au bouton 2D/3D.
    pitchOn() { if (this.config.mur) return false; var L = this.look || {}; return L.zp != null ? !!Number(L.zp) : this.config.pitch_by_zoom !== false; },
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
      paint["icon-opacity"] = ["case", ["==", ["get", "kind"], "fuel"], ["step", ["zoom"], 0, 15, 1], 1];
      // Every place: a dot of its kind's colour, ringed in the map's black.
      map.addLayer({ id: "pois", type: "circle", source: "pois", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 3.5, 16, 7], "circle-color": ["get", "color"],
        "circle-stroke-color": "#07080a", "circle-stroke-width": 1.5, "circle-pitch-alignment": "viewport",
        // Les stations disparaissent avec les autres lieux (zoom 15), pas bien plus loin.
        "circle-opacity": ["case", ["==", ["get", "kind"], "fuel"], ["step", ["zoom"], 0, 15, 1], 1], "circle-stroke-opacity": ["case", ["==", ["get", "kind"], "fuel"], ["step", ["zoom"], 0, 15, 1], 1] } });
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
      var taken = {}, far = !tt && map.getZoom() < 15;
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

