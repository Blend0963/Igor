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
