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
