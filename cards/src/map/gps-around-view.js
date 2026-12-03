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
      try { if (this.mapboxCfg && this.map && this.map.setConfigProperty) this.map.setConfigProperty("basemap", "theme", this.mbPalette(this.mbPreset).theme); } catch (e) { /* fine */ }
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
