  // ----- Chercher (croquis 59, image 4) -----
  // En haut « Mes lieux » (Maison, Travail, Favoris), puis « Autour de vous » :
  // douze tuiles teintées par famille ; un toucher, la liste des lieux autour
  // (ouvert ou fermé, la distance) et leurs points sur la carte. Puis, comme
  // avant, les résultats de la saisie, l'historique ; pendant un trajet, le
  // trajet lui-même et « Choisir l'itinéraire ».
  // Sources : la bibliothèque des lieux d'Igor (…/places/near), sinon la
  // recherche de la voiture (car_nearby : OpenStreetMap, ou TomTom avec sa clé).
  var GPS_CATS = [
    { k: "restaurant", icon: "mdi:silverware-fork-knife", name: "Restaurants", c: "ambre", subs: ["restaurant", "fast_food", "food_court"], kind: "restaurant", place: "restaurant" },
    { k: "cafe", icon: "mdi:coffee", name: "Cafés", c: "ambre", subs: ["cafe", "bar", "pub"], kind: "cafe", place: "cafe" },
    { k: "fuel", icon: "mdi:gas-station", name: "Carburant", c: "bleu", subs: ["fuel"], kind: "fuel", place: "fuel" },
    { k: "charging", icon: "mdi:ev-station", name: "Recharge", c: "bleu", subs: ["charging_station"], kind: "charging", place: "charging_station" },
    { k: "parking", icon: "mdi:parking", name: "Parkings", c: "bleu", subs: ["parking"], kind: "parking", place: "parking" },
    { k: "pharmacy", icon: "mdi:mortar-pestle-plus", name: "Pharmacies", c: "vert", subs: ["pharmacy", "chemist"], kind: "pharmacy", place: "pharmacy" },
    { k: "shop", icon: "mdi:cart", name: "Courses", c: "cyan", subs: ["supermarket", "convenience", "grocery", "greengrocer", "bakery"], kind: "supermarket", place: "supermarket" },
    { k: "toilets", icon: "mdi:human-male-female", name: "Toilettes", c: "cyan", subs: ["toilets"], kind: "toilets", place: "toilets" },
    { k: "hotel", icon: "mdi:bed", name: "Hôtels", c: "violet", subs: ["hotel", "motel", "guest_house", "hostel"], kind: "hotel", place: "hotel" },
    { k: "view", icon: "mdi:binoculars", name: "Points de vue", c: "violet", subs: ["viewpoint", "attraction", "monument"], kind: "attraction", place: "viewpoint" },
    { k: "transit", icon: "mdi:subway-variant", name: "Transports", c: "cyan", subs: ["station", "halt", "subway", "tram_stop", "bus_station", "railway"], kind: "station", place: "station" },
    { k: "hike", icon: "mdi:hiking", name: "Randos", c: "vert" }
  ];
  gpsWrap("openPanel", function (orig, args) {
    var out = orig.apply(this, args);
    if (!this.config.display_only) { try { this.chercherDraw(); } catch (e) { console.warn("igor-gps-card: chercher", e); } }
    return out;
  });
  // Un point des résultats touché sur la carte : sa fiche.
  gpsWrap("mapPick", function (orig, args) {
    var e = args[0], map = this.map;
    try {
      var f = e && e.point && map && map.getLayer("igor-cat-pt") && map.queryRenderedFeatures(e.point, { layers: ["igor-cat-pt"] })[0];
      if (f) { this.catOpen(f.properties || {}, f.geometry.coordinates); return; }
    } catch (err) { /* la suite, comme avant */ }
    return orig.apply(this, args);
  });
  Object.assign(IgorGpsCard.prototype, {
    chercherDraw() {
      var $ = this.$, form = $("pform");
      var box = $("pcher");
      if (!box) {
        box = document.createElement("div"); box.id = "pcher";
        box.innerHTML = '<div class="c-sec">Mes lieux</div><div class="c-mine"></div><div class="c-sec">Autour de vous</div><div class="c-cats"></div><div class="c-res" id="pcat" hidden></div>';
        form.parentNode.insertBefore(box, form.nextSibling);
        var cats = box.querySelector(".c-cats");
        GPS_CATS.forEach((c) => {
          var t = document.createElement("button");
          t.type = "button"; t.className = "c-tile"; t.dataset.k = c.k; t.style.setProperty("--k", GPS_DA[c.c]);
          t.innerHTML = '<ha-icon icon="' + c.icon + '"></ha-icon><span></span>'; t.lastChild.textContent = c.name;
          t.addEventListener("click", () => this.catShow(c));
          cats.appendChild(t);
        });
        var res = document.createElement("div"); res.className = "c-sec c-hres"; res.textContent = "Résultats";
        $("plist").parentNode.insertBefore(res, $("plist"));
      }
      var close = () => { $("panel").hidden = true; };
      this.mineTiles(box.querySelector(".c-mine"), this.savedBook || this.savedLocal(), close);
      this.savedLoad().then((b) => { if (!$("panel").hidden) this.mineTiles(box.querySelector(".c-mine"), b, close); });
      // Un trajet en cours : choisir un autre itinéraire, ici aussi.
      if (this.dest && this.route && !$("ptrip").querySelector(".c-alt")) {
        var alt = gpsBtn("mdi:map-search", "Choisir l'itinéraire", "c-alt");
        alt.addEventListener("click", () => { close(); this.overview(); });
        $("ptrip").appendChild(alt);
      }
    },
    // La liste des lieux d'une famille autour de vous.
    async catShow(c) {
      var $ = this.$, res = $("pcat"), here = this.pos || (this.fix && this.fix.point);
      this.$("pcher").querySelectorAll(".c-tile").forEach((t) => t.classList.toggle("on", t.dataset.k === c.k));
      if (c.k === "hike") { this.catHike(); return; }
      res.hidden = false;
      res.innerHTML = '<div class="c-rh"><b></b><button type="button" class="c-x" title="Effacer"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="c-list"><div class="c-note">Recherche…</div></div>';
      res.querySelector("b").textContent = c.name + " autour de vous";
      res.querySelector(".c-x").addEventListener("click", () => this.catClear());
      var list = res.querySelector(".c-list");
      if (!here) { list.innerHTML = '<div class="c-note">Position inconnue.</div>'; return; }
      var seq = this.catSeq = (this.catSeq || 0) + 1, items = [];
      try {
        items = ((await this.igorNear([here], 3000, c.subs, 30)) || []).map((p) => ({ name: p.name, lat: p.lat, lon: p.lon, oh: p.opening_hours, id: p.id || "", sub: p.subclass, cls: p.class }));
      } catch (e) { items = []; }
      if (!items.filter((p) => p.name).length && this._hass && this._hass.callWS) {
        try {
          var r = await this._hass.callWS({ type: "call_service", domain: "nives", service: "car_nearby", return_response: true, service_data: { kind: c.kind, count: 15, latitude: here[1], longitude: here[0] } });
          var rr = r && r.response;
          items = ((rr && rr.ok && rr.places) || []).map((p) => ({ name: p.name || p.brand || c.name, lat: p.lat, lon: p.lon, oh: p.opening_hours, sub: c.place, addr: [p.address, p.city].filter(Boolean).join(", ") }));
        } catch (e) { items = []; }
      }
      if (seq !== this.catSeq) return;
      items = items.filter((p) => p.name && isFinite(p.lat) && isFinite(p.lon)).map((p) => Object.assign(p, { d: gpsDist(here, [p.lon, p.lat]), st: gpsOpenState(p.oh) }))
        .sort((a, b) => (a.st && !a.st.open ? 1 : 0) - (b.st && !b.st.open ? 1 : 0) || a.d - b.d).slice(0, 15);
      this.catItems = items; this.catNow = c;
      this.catLayer(items, c);
      list.innerHTML = "";
      if (!items.length) { list.innerHTML = '<div class="c-note">Rien trouvé autour de vous.</div>'; return; }
      items.forEach((p) => {
        var row = document.createElement("div"), k = p.st ? GPS_DA[p.st.k] : GPS_DA.pale;
        row.className = "c-row";
        row.innerHTML = '<ha-icon icon="' + c.icon + '"></ha-icon><span><b></b><div></div></span><span class="v"></span>';
        row.firstChild.style.color = p.st && !p.st.open ? GPS_DA.sourd : GPS_DA[c.c];
        row.querySelector("b").textContent = p.name;
        var sub = row.querySelector("span div");
        sub.textContent = p.st ? p.st.text.charAt(0).toLowerCase() + p.st.text.slice(1) : p.addr || "horaires inconnus";
        sub.style.color = p.st ? k : GPS_DA.sourd;
        row.querySelector(".v").textContent = gpsMetres(p.d);
        row.addEventListener("click", () => { $("panel").hidden = true; this.catOpen({ name: p.name, sub: p.sub, cls: p.cls, id: p.id, oh: p.oh }, [p.lon, p.lat]); });
        list.appendChild(row);
      });
      var see = gpsBtn("mdi:map-outline", "Voir sur la carte", "c-see");
      see.addEventListener("click", () => {
        $("panel").hidden = true;
        var b = items.reduce((a, p) => [Math.min(a[0], p.lon), Math.min(a[1], p.lat), Math.max(a[2], p.lon), Math.max(a[3], p.lat)], [here[0], here[1], here[0], here[1]]);
        if (this.map) { this.setFollow(false); this.grabbed = true; this.map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: 120, bottom: 120, left: 40, right: 70 }, duration: 700, maxZoom: 16 }); }
      });
      res.appendChild(see);
      if (c.k === "fuel") { var pr = gpsBtn("mdi:currency-eur", "Prix des carburants", "c-see"); pr.addEventListener("click", () => { $("panel").hidden = true; this.openFuel(); }); res.appendChild(pr); }
    },
    // La fiche d'un résultat : la carte va vers lui, sa vignette s'ouvre.
    catOpen(p, ll) {
      if (!this.map || !ll) return;
      this.setFollow(false); this.grabbed = true;
      this.map.easeTo({ center: ll, duration: 500 });
      setTimeout(() => this.placeVignette({ ll: ll, props: { name: p.name, subclass: p.sub || "", class: p.cls || "", id: p.id || "" } }), 520);
    },
    catClear() {
      this.catItems = []; this.catSeq = (this.catSeq || 0) + 1;
      this.catLayer([], null);
      var res = this.$("pcat"); if (res) { res.hidden = true; res.innerHTML = ""; }
      if (this.$("pcher")) this.$("pcher").querySelectorAll(".c-tile.on").forEach((t) => t.classList.remove("on"));
    },
    // Les points des résultats sur la carte : un rond à la couleur de la famille.
    catLayer(items, c) {
      var map = this.map;
      if (!map || !map.isStyleLoaded || !this.gl()) return;
      var data = { type: "FeatureCollection", features: (items || []).map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] },
        properties: { name: p.name, sub: p.sub || "", cls: p.cls || "", id: p.id || "", oh: p.oh || "", open: p.st ? (p.st.open ? 1 : 0) : 2 } })) };
      try {
        var src = map.getSource("igor-cat");
        if (src) src.setData(data);
        else {
          map.addSource("igor-cat", { type: "geojson", data: data });
          map.addLayer({ id: "igor-cat-pt", type: "circle", source: "igor-cat", paint: { "circle-radius": 9, "circle-color": GPS_DA.bleu, "circle-stroke-width": 3, "circle-stroke-color": GPS_DA.texte } });
        }
        if (c) map.setPaintProperty("igor-cat-pt", "circle-color", ["case", ["==", ["get", "open"], 0], GPS_DA.sourd, GPS_DA[c.c]]);
      } catch (e) { /* le style se recharge : à la prochaine recherche */ }
    },
    // Randos : les sentiers balisés sur la carte, et la feuille des tracés.
    catHike() {
      this.trailsOn = true;
      try { localStorage.setItem("igor-trails", "1"); } catch (e) { /* cette fois seulement */ }
      try { this.hikeLayers(this.map); } catch (e) { /* pas encore de carte */ }
      this.$("panel").hidden = true; this.$("hpanel").hidden = false;
      if (this.hikeRedraw) this.hikeRedraw();
      this.toast("Sentiers de randonnée affichés · GR, GRP, PR", 3000);
    },
    // Favoris : les lieux gardés, puis les favoris de la configuration.
    favList() {
      if (this.$("panel").hidden) this.openPanel();
      var res = this.$("pcat"), close = () => { this.$("panel").hidden = true; };
      if (this.$("plieux")) this.$("plieux").remove();
      res.hidden = false;
      res.innerHTML = '<div class="c-rh"><b>Favoris</b><button type="button" class="c-x" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="c-list"></div>';
      res.querySelector(".c-x").addEventListener("click", () => { res.hidden = true; });
      var list = res.querySelector(".c-list"), draw = (b) => {
        list.innerHTML = "";
        (b.places || []).forEach((p) => list.appendChild(this.savedRow(p, close, () => draw(this.savedBook))));
        (this.config.favorites || []).forEach((f) => {
          var st = (f.zone || f.entity) && this._hass.states[f.zone || f.entity], at = st && st.attributes.latitude != null ? [Number(st.attributes.longitude), Number(st.attributes.latitude)] : Array.isArray(f.location) ? [Number(f.location[1]), Number(f.location[0])] : null;
          if (!at || (f.zone || f.entity) === "zone.home") return;
          var row = document.createElement("div"); row.className = "c-row";
          row.innerHTML = '<ha-icon icon="' + (f.icon || "mdi:star-outline") + '"></ha-icon><span><b></b><div>favori de la carte</div></span>';
          row.querySelector("b").textContent = f.name || f.zone || f.entity;
          row.addEventListener("click", () => { close(); this.goSaved({ name: f.name || "destination", lat: at[1], lon: at[0] }); });
          list.appendChild(row);
        });
        if (!list.children.length) list.innerHTML = '<div class="c-note">Aucun favori : touchez « Garder » dans la fiche d\'un lieu.</div>';
      };
      draw(this.savedBook || { places: [] });
      this.savedLoad().then(draw);
    }
  });
  GPS_C59_CSS.push([
    "#card #pcher { display: block; } #card .c-cats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }",
    "#card .panel .c-tile { --k: " + GPS_DA.bleu + "; height: 78px; min-height: 0; padding: 4px; border-radius: 14px; background: color-mix(in srgb, var(--k) 17%, " + GPS_DA.carte2 + "); border: 1px solid color-mix(in srgb, var(--k) 40%, transparent);",
    "  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-size: 12.5px; color: " + GPS_DA.texte + "; text-align: center; --mdc-icon-size: 24px; }",
    "#card .panel .c-tile ha-icon { color: var(--k); } #card .panel .c-tile.on { background: color-mix(in srgb, var(--k) 32%, " + GPS_DA.carte2 + "); border-color: var(--k); }",
    "#card .panel .c-tile span { line-height: 1.1; }",
    "#card .c-res { margin-top: 14px; } #card .c-res[hidden] { display: none; } #card .c-rh { display: flex; align-items: center; justify-content: space-between; margin: 0 2px 8px; } #card .c-rh b { font-weight: 500; font-size: 16px; }",
    "#card .panel .c-x { width: 34px; height: 34px; min-height: 0; padding: 0; justify-content: center; border-radius: 10px; --mdc-icon-size: 18px; }",
    "#card .panel .c-see { margin-top: 8px; width: 100%; justify-content: center; min-height: 46px; font-size: 14.5px; }",
    "#card .panel .c-mine button { min-height: 0; }",
    "#card .c-hres { display: none; } #card .c-hres:has(+ #plist:not(:empty)) { display: block; }",
    "#card.c59 #pfav { display: none; }",
    "#card .panel #ptrip .c-alt { justify-content: center; }"
  ].join("\n"));
