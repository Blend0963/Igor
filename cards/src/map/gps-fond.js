  // ----- Le fond de carte et son éclairage (« Lieux » → Calques) -----
  // « Fond » : Mapbox 3D (Standard aux couleurs d'Igor, croquis 59), « Igor »
  // (le fond d'Igor : la carte de secours, /…/spare/style.json), TomTom quand
  // le tableau le prévoit. « Éclairage » : Auto (le soleil de sun.sun, sinon
  // l'heure), Aube, Jour, Crépuscule, Nuit. Les deux sont gardés dans ce
  // navigateur (localStorage) ; rien d'écrit dans la maison.
  var GPS_FOND_KEY = "igor-fond", GPS_LIGHT_KEY = "igor-eclairage";
  var GPS_LIGHTS = [["auto", "Auto"], ["dawn", "Aube"], ["day", "Jour"], ["dusk", "Crépuscule"], ["night", "Nuit"]];
  // Mapbox Standard recoloré (croquis 59, « La palette de la carte ») : la
  // colonne « nuit » à l'aube du soir et la nuit, la colonne « jour » le jour.
  var GPS_MBX_PALETTE = {
    night: { colorLand: "#181715", colorWater: "#17242B", colorGreenspace: "#1A2620", colorRoads: "#3E3831", colorTrunks: "#4A4036", colorMotorways: "#6B5530", colorBuildings: "#302D29", colorPlaceLabels: "#8D867B", colorRoadLabels: "#8D867B" },
    day: { colorLand: "#E9E4DA", colorWater: "#B9CDD4", colorGreenspace: "#CFDDBF", colorRoads: "#FFFFFF", colorTrunks: "#F7E6C4", colorMotorways: "#EAC27A", colorBuildings: "#E6E0D6", colorPlaceLabels: "#5D574F", colorRoadLabels: "#5D574F" }
  };
  // L'heure seule (pas de sun.sun) : aube 6-8 h, jour 8-18 h, crépuscule 18-21 h, nuit sinon.
  function gpsPresetByHour(h) { return h < 6 || h >= 21 ? "night" : h < 8 ? "dawn" : h < 18 ? "day" : "dusk"; }
  Object.assign(IgorGpsCard.prototype, {
    // Sur le site d'Igor (hass.nivesBase), pas dans Home Assistant.
    onSite() { return !!(this._hass && this._hass.nivesBase); },
    fondGet() { try { return localStorage.getItem(GPS_FOND_KEY) || ""; } catch (e) { return ""; } },
    lightGet() { try { var v = localStorage.getItem(GPS_LIGHT_KEY) || "auto"; return GPS_LIGHTS.some((x) => x[0] === v) ? v : "auto"; } catch (e) { return "auto"; } },
    // Les fonds proposés : Mapbox (sauf `mapbox: false`), Igor, TomTom s'il est le fond du tableau.
    fondChoices() {
      var out = [];
      if (this.config.mapbox !== false) out.push(["mapbox", "mdi:cube-outline", "Mapbox 3D"]);
      out.push(["igor", "mdi:eye-outline", "Igor"]);
      if (/^tomtom/.test(String(this.config.basemap || ""))) out.push(["tomtom", "mdi:map-outline", "TomTom"]);
      return out;
    },
    // Le fond en usage : celui choisi, sinon celui que la carte a pris d'elle-même.
    fondNow() { return this.mapboxCfg ? "mapbox" : this.spareOn ? "igor" : this.ttDown ? "secours" : /^tomtom/.test(String(this.config.basemap || "")) ? "tomtom" : "autre"; },
    fondSet(v) {
      try { localStorage.setItem(GPS_FOND_KEY, v); } catch (e) { /* cette fois seulement */ }
      this.mapboxOff = false; this.ttDown = ""; this.ttFails = []; this.mbStdOnly = false;
      this.spareOn = v === "igor"; this.spareWhy = "";
      this.restartMap();
    },
    // Mapbox : sa lumière, choisie ou d'après le soleil (sun.sun), sinon l'heure.
    lightPreset() {
      var L = this.lightGet();
      if (L !== "auto") return L;
      var sun = this._hass && this._hass.states["sun.sun"];
      if (!sun) return gpsPresetByHour(new Date().getHours());
      var a = sun.attributes || {}, el = Number(a.elevation), rising = a.rising === true || (a.rising == null && new Date().getHours() < 12);
      if (!isFinite(el)) return sun.state === "below_horizon" ? "night" : "day";
      return el < -6 ? "night" : el < 6 ? (rising ? "dawn" : "dusk") : "day";
    },
    // Le fond d'Igor : jour ou nuit. Auto : comme avant (le soleil, « Jour et nuit » des réglages).
    spareThemeNow() {
      var L = this.lightGet();
      if (L === "day" || L === "dawn") return "jour";
      if (L === "night" || L === "dusk") return "nuit";
      return this.sdkStyleNow().indexOf("Dark") >= 0 ? "nuit" : "jour";
    },
    // Les couleurs d'Igor sur Mapbox Standard, selon la lumière (un style sans ces réglages les ignore).
    mbPalette(preset) {
      var P = GPS_MBX_PALETTE[preset === "day" || preset === "dawn" ? "day" : "night"], out = { theme: "monochrome" };
      Object.keys(P).forEach((k) => { out[k] = P[k]; });
      return out;
    },
    mbPaletteApply(force) {
      var map = this.map;
      if (!this.mapboxCfg || !map || !map.setConfigProperty || this.arOn) return;
      var pr = this.mbPreset || this.lightPreset(), P = this.mbPalette(pr), key = pr + "|" + (this.mbStdOnly || this.mapboxCfg.style);
      if (!force && key === this.mbPalKept) return;
      this.mbPalKept = key;
      Object.keys(P).forEach((k) => { try { map.setConfigProperty("basemap", k, P[k]); } catch (e) { /* un style sans ce réglage */ } });
    },
    // L'éclairage changé à la main : tout de suite, sans attendre le tour d'horloge.
    lightSet(v) {
      try { localStorage.setItem(GPS_LIGHT_KEY, v); } catch (e) { /* cette fois seulement */ }
      this.mbThemeAt = 0; this.spareThemeAt = 0; this.mbPalKept = null;
      try { this.themeTick(); } catch (e) { /* pas encore de carte */ }
    },
    // Ni Mapbox ni TomTom ni fond d'Igor téléchargé : le fond en ligne sans clé
    // (Esri, celui des cartes sans fond choisi), et l'écran dit pourquoi.
    noKeyFallback(why, p) {
      this.ttDown = why;
      this.toast(why + (this.mapboxOff && this.mapboxWhy ? " · Mapbox : " + this.mapboxWhy : "") + " · fond en ligne sans clé (le fond d'Igor n'est pas téléchargé)", 12000);
      this.restartMap(p);
    },
    // Le plein écran du navigateur, sur le site : un bouton, jamais tout seul.
    siteFullButton() {
      if (!this.onSite() || this.config.edge_to_edge !== true || !this.requestFullscreen || this.siteFullB) return;
      var side = this.$("dside") && this.config.controls === "dock" ? this.$("dside") : this.root.querySelector(".btns");
      if (!side) return;
      var b = this.siteFullB = document.createElement("button");
      b.type = "button"; b.id = "sitefull"; b.dataset.l = "Plein écran"; b.title = "Plein écran";
      b.innerHTML = '<ha-icon icon="mdi:fullscreen"></ha-icon>';
      var look = () => { var on = document.fullscreenElement === this; b.title = on ? "Quitter le plein écran" : "Plein écran"; b.firstChild.setAttribute("icon", on ? "mdi:fullscreen-exit" : "mdi:fullscreen"); };
      b.addEventListener("click", (ev) => {
        ev.stopPropagation();
        try {
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
          else this.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
        } catch (e) { /* pas offert ici */ }
      });
      document.addEventListener("fullscreenchange", look);
      side.insertBefore(b, side.firstChild);
    },
    // Les deux rangées du panneau des calques (croquis 59, image 7) : le fond
    // en vignettes, l'éclairage en pastilles.
    fondRows(box, redraw) {
      var sec = (title) => { var h = document.createElement("div"); h.className = "lp-sec"; h.textContent = title; box.appendChild(h); };
      var BG = { mapbox: "#302D29", igor: "#1D1C1A", tomtom: "#2A2622" };
      var now = this.fondGet() || this.fondNow();
      sec("Fond de carte");
      var g = document.createElement("div");
      g.className = "lp-bases";
      this.fondChoices().forEach((x) => {
        var b = document.createElement("button");
        b.type = "button"; b.className = x[0] === now ? "on" : ""; b.dataset.f = x[0];
        b.innerHTML = "<i></i><span></span>"; b.firstChild.style.setProperty("--bg", BG[x[0]] || "#302D29");
        b.lastChild.textContent = x[2];
        b.addEventListener("click", (ev) => { ev.stopPropagation(); if (x[0] !== now) this.fondSet(x[0]); redraw(); });
        g.appendChild(b);
      });
      box.appendChild(g);
      if (now !== "mapbox" && now !== "igor") return;
      sec("Éclairage");
      var pl = document.createElement("div");
      pl.className = "lp-pills";
      var L = this.lightGet();
      GPS_LIGHTS.forEach((x) => {
        var b = document.createElement("button");
        b.type = "button"; b.className = x[0] === L ? "on" : ""; b.textContent = x[1];
        b.addEventListener("click", (ev) => { ev.stopPropagation(); this.lightSet(x[0]); redraw(); });
        pl.appendChild(b);
      });
      box.appendChild(pl);
    }
  });
