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
        this.carWrite("destination", this.config.destination, v).catch(() => {});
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
      } else if (this.routeAskable()) {
        // No traffic key (TomTom, HERE): Igor's server may still route with
        // Mapbox (its public token is enough). Nothing there at all: OSRM
        // below, and Igor is not asked again for ten minutes.
        var mb = await this.askRoute(d, from, this.tripAvoid || []);
        if (this.dest !== d) return;
        if (mb && mb.ok && mb.route) { this.useTomTom(mb.route); return; }
        if (!mb || mb.enabled === false) this.routeKeyless = Date.now();
        var why = (mb && mb.error) || "";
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
      catch (e) { this.banner("mdi:wifi-off", "", "Itinéraire indisponible" + (why ? " · " + why : " (pas d'internet ?)"), "wait"); return; }
      if (this.dest !== d) return;
      var r = body && body.routes && body.routes[0];
      if (!r || !r.geometry) { this.banner("mdi:map-marker-question", "", "Pas d'itinéraire vers " + d.name, "wait"); return; }
      var raw = [], legs = r.legs || [];
      legs.forEach((leg, li) => (leg.steps || []).forEach((st) => {
        var x = gpsStep(st);
        // The end of a leg before the last: the stop, not the destination.
        if (li < legs.length - 1 && (st.maneuver || {}).type === "arrive") { var v = (d.via || [])[li]; x.text = "Étape" + (v ? " : " + v.name : ""); x.icon = "mdi:flag-variant"; x.picto = flecheCode("etape", li + 1); }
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
        // Les voies d'Igor (croquis 78) : jamais plus larges que le bandeau, rien de coupé jusqu'à 12 voies.
        if (ln) box.innerHTML = laneSvg(laneDecode(laneEncode(ln.lanes)), { couleur: "#59D0E0", place: Math.max(160, ((this.$("nav") || {}).clientWidth || 340) - 110) });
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
    // Igor's server asked for a car route even without a traffic key (its
    // Mapbox stand-in), unless it said lately it has nothing to route with.
    routeAskable() { return !this.offlineReady && this.config.traffic !== false && !(this.routeKeyless && Date.now() - this.routeKeyless < 600000); },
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
      var wikiUrl = null, summary = null, wikiName = "Wikipédia";
      // En français d'abord (igor-geo choisit l'article) ; sans cette route, l'étiquette telle quelle, comme avant.
      var wk = poi.wikipedia || poi.wikidata ? await gpsWiki(this._hass, poi.wikipedia, poi.wikidata, "", "") : null;
      if (wk && wk.ok) { wikiUrl = wk.url; summary = wk.extract || null; wikiName = gpsWikiLabel(wk); }
      else if (poi.wikipedia) {
        var m = String(poi.wikipedia).match(/^([a-z-]+):(.+)$/i);
        wikiUrl = m ? "https://" + m[1] + ".wikipedia.org/wiki/" + encodeURIComponent(m[2].replace(/ /g, "_")) : null;
      } else if (poi.wikidata) {
        wikiUrl = "https://www.wikidata.org/wiki/" + poi.wikidata;
      }
      if (!(wk && wk.ok) && wikiUrl && /^https:\/\/([a-z-]+)\.wikipedia\.org\//.test(wikiUrl)) {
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
      if (summary) html += '<div class="ps-wiki"><b>' + wikiName + '</b><p>' + String(summary).replace(/</g, "&lt;") + "</p></div>";
      if (wikiUrl) html += '<a class="ps-link" target="_blank" rel="noopener" href="' + wikiUrl + '"><ha-icon icon="mdi:open-in-new"></ha-icon>Ouvrir ' + wikiName + '</a>';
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
        if (pr !== this.mbPreset) {
          this.mbPreset = pr;
          // Lagune, Ardoise : le jour et la nuit sont deux styles d'igor-geo ; la carte
          // repart sur l'autre (comme pour un changement de thème ou de police).
          if (this.mbThemeStyle) { setTimeout(() => this.restartMap(), 0); return; }
          try { this.map.setConfigProperty("basemap", "lightPreset", pr); } catch (e) { /* a style without it */ }
        }
        this.mbPaletteApply();
        return;
      }
      if (this.spareOn && this.map) {
        var tn = Date.now();
        if (this.spareThemeAt && tn - this.spareThemeAt < 60000) return;
        this.spareThemeAt = tn;
        var th = this.spareThemeNow();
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
          if (!map.getSource("igor-ttflow")) map.addSource("igor-ttflow", { type: "vector", tiles: [window.location.origin + this.nivesUrl("tomtom/traffic/map/4/tile/flow/relative/{z}/{x}/{y}.pbf")], minzoom: 6, maxzoom: 18 });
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
    // The look on Mapbox follows the map's theme (« Calques », gps-fond.js) for
    // the colours and the font only (« Igor »: Barlow; « Mapbox »: its own).
    // The places are the same in both since 0.66.1: Igor's pins (the nine
    // families, over Mapbox's own places), never Mapbox's own place labels.
    mbIgor() { return this.themeGet() === "igor"; },
    mbLookApply() {
      var map = this.map;
      if (!this.mapboxCfg || !map || !map.setConfigProperty || this.mbThemeStyle) return;  // Lagune, Ardoise : les noms du style
      var ig = this.mbIgor(), poi = false, font = this.mbFontName(), roads = this.mbRoadsNow();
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
        // Lagune, Ardoise : le style d'igor-geo nomme ses propres calques « igor-… ».
        var drawn = order.filter((id) => id.indexOf("\u001f") >= 0).length + ((map.getStyle() || {}).layers || []).filter((l) => this.mbThemeStyle || !IG.test(l.id)).length;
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
    wantMapbox() { return this.config.mapbox !== false && this.fondGet() !== "tomtom"; },
    // Mapbox's light: dawn, day, dusk or night, from the sun (Home Assistant's
    // sun.sun), or held by « Jour et nuit ».
    // « Éclairage » du panneau des calques (gps-fond.js) ; sans sun.sun, l'heure.
    mapboxPreset() { return this.lightPreset(); },
    // The Mapbox map: Mapbox Standard (or the style of Igor's options), its
    // 3D buildings and landmarks, its own place names; no street names nor
    // shops of its own (Igor's places, and a touch on a street, say them).
    // Igor's lines go into its « middle » slot (inside the 3D), its pins on top.
    // Lagune et Ardoise (gps-fond.js) : le style d'igor-geo, par la porte du site,
    // sur les données de Mapbox — ni Standard, ni réglages « basemap ».
    mapboxMap(p) {
      var mb = window.mapboxgl, cfg = this.mapboxCfg, themed = this.mbThemeStyle = gpsThemeStyle(this.themeGet());
      this.mbPreset = this.mapboxPreset();
      var map = new mb.Map(Object.assign({
        container: this.$("map"), accessToken: cfg.token, style: themed ? this.themeStyleUrl() : cfg.style, center: p, zoom: this.config.zoom, pitch: this.config.pitch,
        bearing: this.headingUp ? this.heading : 0, attributionControl: false, logoPosition: "top-left", antialias: this.antialiasOn(), maxPitch: 80,
        transformRequest: (url) => this.mapRequest(url) || { url: url }
      }, themed ? {} : {
        config: { basemap: Object.assign(this.mbPalette(this.mbPreset), { lightPreset: this.mbPreset, show3dObjects: true, show3dTrees: true, show3dLandmarks: true, show3dBuildings: true, showPlaceLabels: true, showRoadLabels: true,
          showPointOfInterestLabels: false, showTransitLabels: false, showPedestrianRoads: true }) }
      }));
      if (themed) this.themeStyleWatch(map);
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
      map.on("style.load", () => { this.zonesKey = null; this.mbLookKept = null; this.mbFont = null; this.mbLookApply(); this.mbPaletteApply(true); this.calquesApply(); });
      map.on("zoom", () => { var was = this.mbRoadsOn; this.mbRoadsNow(); if (this.mbRoadsOn !== was) this.mbLookApply(); });
      var add0 = map.addLayer.bind(map);
      map.addLayer = (layer, before) => {
        if (layer && !layer.slot && !before) layer = Object.assign({}, layer, { slot: GPS_MBX_SEE.test(layer.id || "") ? this.mbSeeSlot() : /^(incidents|igor-pick)/.test(layer.id || "") ? "middle" : "top" });
        // Le style d'igor-geo n'a pas d'emplacements (slots) : « middle » passe sous ses noms
        // (son repère « igor-repere-calques »), « bottom » juste sur son fond, « top » par-dessus tout.
        if (layer && layer.slot && !before && this.mbThemeStyle && !(map.getSlots && map.getSlots().length)) {
          var ord = ((map.getStyle() || {}).layers || []).map((l) => l.id);
          if (layer.slot === "middle" && ord.indexOf("igor-repere-calques") >= 0) before = "igor-repere-calques";
          if (layer.slot === "bottom" && ord.length > 1) before = ord[1];
          layer = Object.assign({}, layer); delete layer.slot;
        }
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
      this.roads = null;  // les routes de l'ancien style : la nouvelle carte liste les siennes à style.load
      if (this.mapboxCfg && !this.wantMapbox()) { this.mapboxCfg = null; var mlc = this.root && this.root.querySelector("link[data-ml-css]"); if (mlc) mlc.setAttribute("href", GPS_MAPLIBRE + ".css"); }
      this.mbThemeAt = 0; this.mbLookKept = null; this.mbThemeStyle = false;  // mapboxMap le refait ; TomTom ou le secours, jamais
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
      // What lies ahead on the route (cameras, cheap fuel, jams, tolls, weather): gps-guidage-vue.js.
      var ev = guided ? this.routeEvents(R, here, left) : [];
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
      if (!guided && !this.turnWiped && this.config.publish_turn) { this.turnWiped = true; this.turnSent = ""; this.carWrite("turn", this.config.publish_turn, "").catch(() => { this.turnWiped = false; }); }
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
      // La flèche d'Igor (croquis 78) ; ce qui n'est pas une manœuvre (« calcul… ») reste une icône.
      flechePose($("navIcon"), icon);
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
      // On Igor's site: Igor's voice comes through the site (site-hass.js answers
      // `tts_get_url` with the sound made by Igor's server), no entity to find.
      if (this.onSite()) return "site";
      if (this.ttsId !== undefined) return this.ttsId;
      var ids = Object.keys((this._hass && this._hass.states) || {}).filter(function (id) { return id.indexOf("tts.") === 0; });
      this.ttsId = ids.find(function (id) { return /igor|nives/.test(id); }) || null;
      return this.ttsId;
    },
    // Spoken in Igor's own voice (its text-to-speech, made by the server and
    // played here; each sentence kept, said again at no cost), else the
    // browser's. `kind`: "nav" for a turn (only with the voice on « tout »),
    // else a warning (also with « alertes seulement »). `tell` (« Essayer la
    // voix »): no voice at all is said on the screen, with the reason.
    say(text, kind, here, tell) {
      // voice_to: input_text.x — the words go to the screen that speaks (the
      // head unit's igor-guide-card), not out of this one: « ms|kind|text ».
      // Home Assistant out of reach: said here instead — the phone is on the
      // head unit's Bluetooth, the voice still comes out of the car.
      var vt = this.publishing === false ? null : this.config.voice_to;
      if (vt && text && !here && this._hass && this._hass.callService && this._hass.connected !== false) {
        var sent = false, msg = (Date.now() + "|" + (kind || "nav") + "|" + String(text)).slice(0, 250);
        this.carWrite("voice", vt, msg).then(() => { sent = true; }, () => { if (!sent) { sent = true; this.say(text, kind, true); } });
        setTimeout(() => { if (!sent) { sent = true; this.say(text, kind, true); } }, 6000);
        return;
      }
      if (vt && text && !here && this._hass && this._hass.connected === false) here = true;
      var mode = this.voiceMode || "all";
      if (this.config.voice === false || mode === "off" || (mode === "alerts" && kind === "nav") || !text) return;
      var seq = this.saySeq = (this.saySeq || 0) + 1, engine = this.ttsEntity();
      var mute = (why) => { if (tell) this.toast("Pas de voix · " + why, 10000); };
      // `why`: what kept Igor's own voice from speaking, said only if the browser's fails too.
      var browser = (why) => {
        why = why ? "voix d'Igor : " + why + " ; " : "";
        if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { mute(why + "ce navigateur n'a pas de synthèse vocale"); return; }
        try {
          var u = new SpeechSynthesisUtterance(text), done = false;
          u.lang = "fr-FR";
          if (tell) {
            u.onstart = () => { done = true; };
            u.onend = () => { done = true; };
            u.onerror = (ev) => { if (done) return; done = true; mute(why + "la voix du navigateur a échoué" + (ev && ev.error ? " (" + ev.error + ")" : "")); };
            setTimeout(() => { if (done || window.speechSynthesis.speaking) return; done = true; mute(why + "le navigateur n'a pas de voix installée (ou il attend un toucher)"); }, 5000);
          }
          window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
        } catch (e) { mute(why + "la voix du navigateur a échoué"); }
      };
      // The head unit unreachable: Home Assistant's voice is too — the phone's own.
      if (here && vt) { browser(); return; }
      if (!engine || !this._hass || !this._hass.callApi || (this.ttsBroken > 2 && !tell)) { browser(engine ? this.ttsWhy : ""); return; }
      var cache = this.ttsCache || (this.ttsCache = {});
      // An <audio> element takes Android's audio focus: Deezer pauses and
      // does not always come back. The Web Audio graph does not ask for the
      // focus — the voice plays over the music. The element is only the
      // fallback when Web Audio cannot play (no context, still locked).
      var element = (url) => {
        var a = this.audio || (this.audio = new Audio());
        try { a.pause(); a.src = url; var pr = a.play(); if (pr && pr.catch) pr.catch(() => { this.ttsBroken = (this.ttsBroken || 0) + 1; this.ttsWhy = "le navigateur a refusé de jouer le son"; browser(this.ttsWhy); }); }
        catch (e) { browser("le navigateur a refusé de jouer le son"); }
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
          // A sound held by the page itself (the site's): played as it is, never fetched again.
          if (ctx.state !== "running" || /^blob:/.test(url)) { element(url); return; }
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
        .catch((e) => {
          this.ttsBroken = (this.ttsBroken || 0) + 1;
          this.ttsWhy = String((e && (e.error || e.message)) || "pas de réponse").slice(0, 120);
          browser(this.ttsWhy);
        });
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
        if (!(this.bannerHold > now)) this.banner(next.picto || next.icon, gpsMetres(dn), soon ? next.text : next.short || next.text, "", soon ? next : null);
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
      this.publishGuide({ icon: next ? next.picto || next.icon : "arrivee", dist: next ? gpsMetres(next.at - along) : gpsMetres(left),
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
          this.carWrite("turn", pt, tv).catch(() => { this.turnSent = null; });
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

