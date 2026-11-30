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
