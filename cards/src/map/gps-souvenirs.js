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
      if (!this.souvUrls[k]) this.souvUrls[k] = (this._hass.fetchWithAuth ? this._hass.fetchWithAuth(this.nivesUrl("souvenirs/thumb?id=" + id + "&s=" + size)) : fetch(this.nivesUrl("souvenirs/thumb?id=" + id + "&s=" + size)))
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
