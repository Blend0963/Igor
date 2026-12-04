  // ----- Le thème de la carte, son éclairage et son fond (« Calques ») -----
  // Deux thèmes (0.65.1, demande de l'utilisateur) :
  //  - « Igor » : Mapbox Standard aux couleurs d'Igor, toujours de nuit (le noir
  //    d'Igor), sans choix d'éclairage ;
  //  - « Mapbox » : Mapbox Standard tel quel (ses couleurs), éclairage Auto
  //    (le soleil de sun.sun, sinon l'heure), Aube, Jour, Crépuscule ou Nuit.
  // Les lieux sont les mêmes dans les deux thèmes (0.66.1) : les épingles d'Igor
  // (ses neuf familles), jamais les étiquettes de lieux de Mapbox. Le fond d'Igor (la
  // carte de secours, /…/spare/style.json) n'est plus un choix : il ne sert
  // qu'au secours, quand Mapbox manque. TomTom reste un fond de plus là où le
  // tableau le prévoit. Tout est gardé dans ce navigateur (localStorage).
  var GPS_FOND_KEY = "igor-fond", GPS_LIGHT_KEY = "igor-eclairage", GPS_THEME_KEY = "igor-theme";
  var GPS_LIGHTS = [["auto", "Auto"], ["dawn", "Aube"], ["day", "Jour"], ["dusk", "Crépuscule"], ["night", "Nuit"]];
  var GPS_THEMES = [["igor", "Igor", "noir"], ["mapbox", "Mapbox", "ses couleurs"]];
  // Mapbox Standard recoloré : le thème Igor, palette « Atelier » (0.66.1) : routes
  // claires sur un bâti éteint, voies rapides à l'ambre d'Igor, parcs et eau en couleur.
  // `theme: "default"` et non plus `monochrome` : le monochrome retire leur couleur
  // aux arbres en volume (ils prenaient le gris des rues).
  // Standard n'a que trois classes de routes : colorRoads (rues et routes ordinaires),
  // colorTrunks (grands axes), colorMotorways (voies rapides).
  var GPS_MBX_IGOR = { theme: "default", colorLand: "#0B0B0A", colorWater: "#104A75", colorGreenspace: "#153A22", colorRoads: "#6F6A62", colorTrunks: "#A8A195", colorMotorways: "#E2A94A", colorBuildings: "#1F1E1C", colorPlaceLabels: "#DCD6CA", colorRoadLabels: "#DCD6CA" };
  // En plus, à l'essai : des réglages dont on n'est pas sûr que Standard les ait
  // (les îlots d'activité, la voie ferrée, les arbres). Posés seulement après le
  // chargement du style ; mapbox-gl ignore sans bruit un réglage absent du schéma
  // du style, et le diagnostic de la carte dit lesquels ont été reconnus.
  var GPS_MBX_IGOR_PLUS = { colorCommercial: "#10100F", colorEducation: "#10100F", colorIndustrial: "#10100F", colorMedical: "#10100F", colorRailways: "#857F73", colorTrees: "#3FA052" };
  // L'heure seule (pas de sun.sun) : aube 6-8 h, jour 8-18 h, crépuscule 18-21 h, nuit sinon.
  function gpsPresetByHour(h) { return h < 6 || h >= 21 ? "night" : h < 8 ? "dawn" : h < 18 ? "day" : "dusk"; }
  Object.assign(IgorGpsCard.prototype, {
    // Sur le site d'Igor (hass.nivesBase), pas dans Home Assistant.
    onSite() { return !!(this._hass && this._hass.nivesBase); },
    // Le fond gardé : « mapbox » ou « tomtom » (un ancien « igor », le fond
    // d'Igor choisi comme thème avant la 0.65.1, est repris comme thème Igor sur Mapbox).
    fondGet() {
      try {
        var v = localStorage.getItem(GPS_FOND_KEY) || "";
        if (v === "igor") { localStorage.removeItem(GPS_FOND_KEY); if (!localStorage.getItem(GPS_THEME_KEY)) localStorage.setItem(GPS_THEME_KEY, "igor"); return ""; }
        return v === "mapbox" || v === "tomtom" ? v : "";
      } catch (e) { return ""; }
    },
    // Le thème gardé ; rien de gardé (ou une valeur inconnue) : Igor, les couleurs de la 0.65.0.
    themeGet() { try { var v = localStorage.getItem(GPS_THEME_KEY); return v === "mapbox" ? "mapbox" : "igor"; } catch (e) { return "igor"; } },
    themeSet(v) {
      if (v !== "igor" && v !== "mapbox") return;
      try { localStorage.setItem(GPS_THEME_KEY, v); } catch (e) { /* cette fois seulement */ }
      this.mbThemeAt = 0; this.spareThemeAt = 0; this.mbPalKept = null;
      // Les couleurs d'Igor posées sur Mapbox ne se « dé-posent » pas : la carte repart, avec celles du thème.
      if (this.map) this.restartMap();
    },
    lightGet() { try { var v = localStorage.getItem(GPS_LIGHT_KEY) || "auto"; return GPS_LIGHTS.some((x) => x[0] === v) ? v : "auto"; } catch (e) { return "auto"; } },
    // Les fonds proposés : Mapbox (sauf `mapbox: false`), TomTom s'il est le fond du tableau.
    fondChoices() {
      var out = [];
      if (this.config.mapbox !== false) out.push(["mapbox", "mdi:cube-outline", "Mapbox 3D"]);
      if (/^tomtom/.test(String(this.config.basemap || ""))) out.push(["tomtom", "mdi:map-outline", "TomTom"]);
      return out;
    },
    // Le fond en usage : celui choisi, sinon celui que la carte a pris d'elle-même.
    fondNow() { return this.mapboxCfg ? "mapbox" : this.spareOn ? "igor" : this.ttDown ? "secours" : /^tomtom/.test(String(this.config.basemap || "")) ? "tomtom" : "autre"; },
    fondSet(v) {
      try { localStorage.setItem(GPS_FOND_KEY, v); } catch (e) { /* cette fois seulement */ }
      this.mapboxOff = false; this.ttDown = ""; this.ttFails = []; this.mbStdOnly = false;
      this.spareOn = false; this.spareWhy = "";
      this.restartMap();
    },
    // La lumière de Mapbox : thème Igor, toujours la nuit ; thème Mapbox,
    // celle choisie, ou d'après le soleil (sun.sun), sinon l'heure.
    lightPreset() {
      if (this.themeGet() === "igor") return "night";
      var L = this.lightGet();
      if (L !== "auto") return L;
      var sun = this._hass && this._hass.states["sun.sun"];
      if (!sun) return gpsPresetByHour(new Date().getHours());
      var a = sun.attributes || {}, el = Number(a.elevation), rising = a.rising === true || (a.rising == null && new Date().getHours() < 12);
      if (!isFinite(el)) return sun.state === "below_horizon" ? "night" : "day";
      return el < -6 ? "night" : el < 6 ? (rising ? "dawn" : "dusk") : "day";
    },
    // Le fond d'Igor (secours) : de nuit avec le thème Igor ; avec Mapbox, selon l'éclairage.
    spareThemeNow() {
      if (this.themeGet() === "igor") return "nuit";
      var L = this.lightGet();
      if (L === "day" || L === "dawn") return "jour";
      if (L === "night" || L === "dusk") return "nuit";
      return this.sdkStyleNow().indexOf("Dark") >= 0 ? "nuit" : "jour";
    },
    // Les réglages de couleur de Mapbox Standard pour le thème : Igor, sa palette
    // « Atelier » (les réglages sûrs ; ceux à l'essai sont posés par mbPaletteApply) ; Mapbox, aucun (ses couleurs d'origine). Un style sans ces réglages les ignore.
    mbPalette() {
      if (this.themeGet() !== "igor") return {};
      return Object.assign({}, GPS_MBX_IGOR);
    },
    mbPaletteApply(force) {
      var map = this.map;
      if (!this.mapboxCfg || !map || !map.setConfigProperty || this.arOn) return;
      var P = this.mbPalette(), key = this.themeGet() + "|" + (this.mbStdOnly || this.mapboxCfg.style);
      if (!force && key === this.mbPalKept) return;
      this.mbPalKept = key;
      var plus = this.themeGet() === "igor" ? GPS_MBX_IGOR_PLUS : {}, all = Object.assign({}, P, plus);
      // Le schéma du style dit quels réglages existent ; illisible (ancien moteur, style sans schéma) : on ne sait pas.
      var schema = null;
      try { schema = map.getSchema ? map.getSchema("basemap") : null; } catch (e) { schema = null; }
      var seen = this.mbPalSeen = { known: !!schema, set: [], missing: [] };
      Object.keys(all).forEach((k) => {
        if (schema && !schema[k]) { seen.missing.push(k); return; }
        try { map.setConfigProperty("basemap", k, all[k]); seen.set.push(k); } catch (e) { seen.missing.push(k); }
      });
    },
    // Pour le diagnostic : les réglages de couleur posés, et ceux que le style n'a pas.
    mbPaletteSay() {
      var s = this.mbPalSeen;
      if (this.themeGet() !== "igor") return "thème Mapbox (aucune recoloration)";
      if (!s) return "pas encore posée";
      if (!s.known) return s.set.length + " réglages demandés, schéma du style illisible (on ne sait pas lesquels existent)";
      return s.set.length + " réglages posés" + (s.missing.length ? " · absents du style : " + s.missing.join(", ") : "");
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
    // Le panneau des calques (croquis 59, image 7) : le thème en vignettes,
    // l'éclairage en pastilles (thème Mapbox seulement), puis le fond s'il y a le choix.
    fondRows(box, redraw) {
      var sec = (title) => { var h = document.createElement("div"); h.className = "lp-sec"; h.textContent = title; box.appendChild(h); };
      var vignette = (on, label, sub, bg, run) => {
        var b = document.createElement("button");
        b.type = "button"; b.className = on ? "on" : "";
        b.innerHTML = "<i></i><span></span>"; b.firstChild.style.background = bg;
        b.lastChild.textContent = label + (sub ? " · " + sub : "");
        b.addEventListener("click", (ev) => { ev.stopPropagation(); if (!on) run(); redraw(); });
        return b;
      };
      var fond = this.fondGet() || (this.config.mapbox === false ? "tomtom" : "mapbox"), th = this.themeGet();
      if (fond === "mapbox" && this.config.mapbox !== false) {
        sec("Thème de la carte");
        var g = document.createElement("div");
        g.className = "lp-bases lp-themes";
        var BG = { igor: "linear-gradient(135deg, #1F1E1C, #0B0B0A 55%, #E2A94A)", mapbox: "linear-gradient(135deg, #F2EFE9, #C8DCE6 55%, #F4D07A)" };
        GPS_THEMES.forEach((x) => { var b = vignette(x[0] === th, x[1], x[2], BG[x[0]], () => this.themeSet(x[0])); b.dataset.t = x[0]; g.appendChild(b); });
        box.appendChild(g);
        // Mapbox absent (pas de jeton, refusé) : le fond de secours, et pourquoi.
        if (!this.mapboxCfg && this.map) {
          var n = document.createElement("div"); n.className = "c-note lp-note";
          n.textContent = "Mapbox indisponible" + (this.mapboxWhy ? " (" + this.mapboxWhy + ")" : "") + " : la carte de secours est affichée.";
          box.appendChild(n);
        }
        if (th === "mapbox") {
          sec("Éclairage");
          var pl = document.createElement("div");
          pl.className = "lp-pills";
          var L = this.lightGet();
          GPS_LIGHTS.forEach((x) => {
            var b = document.createElement("button");
            b.type = "button"; b.className = x[0] === L ? "on" : ""; b.textContent = x[1]; b.dataset.l = x[0];
            b.addEventListener("click", (ev) => { ev.stopPropagation(); this.lightSet(x[0]); redraw(); });
            pl.appendChild(b);
          });
          box.appendChild(pl);
        }
      }
      var ch = this.fondChoices();
      if (ch.length < 2) return;
      sec("Fond de carte");
      var f = document.createElement("div");
      f.className = "lp-bases";
      var FB = { mapbox: "linear-gradient(135deg, #302D29, #2B2925)", tomtom: "linear-gradient(135deg, #2A2622, #2B2925)" };
      ch.forEach((x) => { var b = vignette(x[0] === fond, x[2], "", FB[x[0]], () => this.fondSet(x[0])); b.dataset.f = x[0]; f.appendChild(b); });
      box.appendChild(f);
    }
  });
