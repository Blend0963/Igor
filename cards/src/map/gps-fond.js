  // ----- Le thème de la carte, son éclairage et son fond (« Calques ») -----
  // Deux thèmes (0.65.1, demande de l'utilisateur) :
  //  - « Igor » : Mapbox Standard aux couleurs d'Igor, toujours de nuit (le noir
  //    d'Igor), sans choix d'éclairage ;
  //  - « Mapbox » : Mapbox Standard tel quel (ses couleurs), éclairage Auto
  //    (le soleil de sun.sun, sinon l'heure), Aube, Jour, Crépuscule ou Nuit.
  // Et deux thèmes de style (0.76.0) : « Lagune » (thème lagon, jour et nuit) et
  // « Ardoise » (la même construction aux couleurs d'Igor). Ce ne sont pas des réglages
  // de Mapbox Standard mais des styles complets d'igor-geo (/geo/styles/<thème>.json),
  // sur les données Mapbox, avec leurs polices (Oswald ou Barlow Condensed, au choix).
  // Seulement sur le site d'Igor : c'est sa porte qui mène à igor-geo.
  // Les lieux sont les mêmes dans les deux thèmes (0.66.1) : les épingles d'Igor
  // (ses neuf familles), jamais les étiquettes de lieux de Mapbox. Le fond d'Igor (la
  // carte de secours, /…/spare/style.json) n'est plus un choix : il ne sert
  // qu'au secours, quand Mapbox manque. TomTom reste un fond de plus là où le
  // tableau le prévoit. Tout est gardé dans ce navigateur (localStorage).
  var GPS_FOND_KEY = "igor-fond", GPS_LIGHT_KEY = "igor-eclairage", GPS_THEME_KEY = "igor-theme";
  var GPS_LIGHTS = [["auto", "Auto"], ["dawn", "Aube"], ["day", "Jour"], ["dusk", "Crépuscule"], ["night", "Nuit"]];
  var GPS_THEMES = [["igor", "Igor", "noir"], ["mapbox", "Mapbox", "ses couleurs"], ["lagune", "Lagune", "jour et nuit"], ["ardoise", "Ardoise", "aux couleurs d'Igor"]];
  // La police des thèmes de style (gardée dans ce navigateur) ; celle d'Igor et de Mapbox reste `look.mf`.
  var GPS_POLICE_KEY = "igor-police-carte";
  var GPS_POLICES = [["oswald", "Oswald"], ["barlow", "Barlow Condensed"]];
  // Un thème dessiné par un style d'igor-geo (et non par Mapbox Standard) ?
  function gpsThemeStyle(t) { return t === "lagune" || t === "ardoise"; }
  // Mapbox Standard recoloré (croquis 59, « La palette de la carte »), colonne « nuit » : le thème Igor.
  // (La palette « Atelier » de la 0.66.1, essayée sur le vrai Mapbox, a été refusée : retour à celle-ci.)
  var GPS_MBX_IGOR = { theme: "monochrome", colorLand: "#181715", colorWater: "#17242B", colorGreenspace: "#1A2620", colorRoads: "#3E3831", colorTrunks: "#4A4036", colorMotorways: "#6B5530", colorBuildings: "#302D29", colorPlaceLabels: "#8D867B", colorRoadLabels: "#8D867B" };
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
    // Un thème de style hors du site, ou dont le style n'a pas pu se charger (le repli,
    // `mbThemeDown`) : Igor, pour cette fois ; le choix gardé ne change pas.
    themeGet() {
      var v = this.themeKept();
      return gpsThemeStyle(v) && (this.mbThemeDown || !this.onSite()) ? "igor" : v;
    },
    themeKept() { try { var v = localStorage.getItem(GPS_THEME_KEY); return GPS_THEMES.some((x) => x[0] === v) ? v : "igor"; } catch (e) { return "igor"; } },
    themeSet(v) {
      if (!GPS_THEMES.some((x) => x[0] === v)) return;
      try { localStorage.setItem(GPS_THEME_KEY, v); } catch (e) { /* cette fois seulement */ }
      this.mbThemeAt = 0; this.spareThemeAt = 0; this.mbPalKept = null; this.mbThemeDown = "";
      // Les couleurs d'Igor posées sur Mapbox ne se « dé-posent » pas : la carte repart, avec celles du thème.
      if (this.map) this.restartMap();
    },
    // La police des thèmes Lagune et Ardoise : Oswald par défaut, ou Barlow Condensed.
    policeGet() { try { return localStorage.getItem(GPS_POLICE_KEY) === "barlow" ? "barlow" : "oswald"; } catch (e) { return "oswald"; } },
    policeSet(v) {
      if (!GPS_POLICES.some((x) => x[0] === v)) return;
      try { localStorage.setItem(GPS_POLICE_KEY, v); } catch (e) { /* cette fois seulement */ }
      // Les glyphes sont ceux du style : la carte repart, avec le style dans cette police.
      if (this.map && gpsThemeStyle(this.themeGet())) this.restartMap();
    },
    // Les éclairages proposés : tous pour Mapbox, Auto, Jour et Nuit pour un thème de style, aucun pour Igor.
    lightChoices() {
      var t = this.themeGet();
      if (t === "mapbox") return GPS_LIGHTS.slice();
      return gpsThemeStyle(t) ? GPS_LIGHTS.filter((x) => x[0] === "auto" || x[0] === "day" || x[0] === "night") : [];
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
    // Thème de style : jour ou nuit seulement (l'aube se lit en jour, le crépuscule en nuit).
    lightPreset() {
      var t = this.themeGet();
      if (t === "igor") return "night";
      var pr = this.lightRaw();
      return gpsThemeStyle(t) ? (pr === "night" || pr === "dusk" ? "night" : "day") : pr;
    },
    lightRaw() {
      var L = this.lightGet();
      if (L !== "auto") return L;
      var sun = this._hass && this._hass.states["sun.sun"];
      if (!sun) return gpsPresetByHour(new Date().getHours());
      var a = sun.attributes || {}, el = Number(a.elevation), rising = a.rising === true || (a.rising == null && new Date().getHours() < 12);
      if (!isFinite(el)) return sun.state === "below_horizon" ? "night" : "day";
      return el < -6 ? "night" : el < 6 ? (rising ? "dawn" : "dusk") : "day";
    },
    // Le style d'un thème de style, par la porte du site vers igor-geo : variante, police,
    // bâtiments en relief (comme la carte de secours) et l'origine (adresses complètes
    // des glyphes). Aucun jeton : les sources restent `mapbox://…`, résolues par le moteur.
    themeStyleUrl() {
      var o = window.location.origin, LB = this.look || {};
      return o + this.nivesUrl("styles/" + this.themeGet() + ".json?t=" + (this.lightPreset() === "night" ? "nuit" : "jour") + "&p=" + this.policeGet()
        + "&b3=" + (LB.b3 == null || Number(LB.b3) ? 1 : 0) + "&o=" + encodeURIComponent(o));
    },
    // Le repli : le style ne se charge pas (igor-geo absent, refus, réponse illisible ou
    // style invalide) : le thème Igor pour cette fois, et l'écran dit pourquoi. Ces erreurs
    // viennent toutes avant `style.load` : la garde s'arrête là, pour qu'un calque d'Igor
    // refusé ensuite (calquesApply, à `style.load`) ne fasse pas repartir la carte. Sans URL,
    // sans source ni tuile, l'erreur est celle du style ; avec une URL, seulement si c'est
    // celle du style. Écouté avant le `style.load` de mapboxMap, donc levé avant les calques
    // (par `on` : le moteur appelle les écouteurs `once` après les autres).
    themeStyleWatch(map) {
      var t = this.themeGet(), first = false;
      map.on("style.load", () => { first = true; });
      map.on("error", (e) => {
        var er = (e && e.error) || {}, u = String(er.url || "");
        if (first || this.map !== map || this.mbThemeDown || e.sourceId || e.tile || (u && u.indexOf("/styles/" + t + ".json") < 0)) return;
        var nom = (GPS_THEMES.find((x) => x[0] === t) || [t, t])[1];
        this.mbThemeDown = er.status ? "réponse " + er.status : "style illisible";  // jamais le message brut du moteur
        this.toast("Thème " + nom + " indisponible · " + this.mbThemeDown + " · thème Igor à la place", 10000);
        setTimeout(() => this.restartMap(), 0);
      });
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
    // de nuit ; Mapbox, aucun (ses couleurs d'origine). Un style sans ces réglages les ignore.
    mbPalette() {
      if (this.themeGet() !== "igor") return {};  // Mapbox : ses couleurs ; un thème de style : les siennes
      return Object.assign({}, GPS_MBX_IGOR);
    },
    mbPaletteApply(force) {
      var map = this.map;
      if (!this.mapboxCfg || !map || !map.setConfigProperty || this.arOn || gpsThemeStyle(this.themeGet())) return;
      var P = this.mbPalette(), key = this.themeGet() + "|" + (this.mbStdOnly || this.mapboxCfg.style);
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
        var BG = { igor: "linear-gradient(135deg, #302D29, #181715 55%, #6B5530)", mapbox: "linear-gradient(135deg, #F2EFE9, #C8DCE6 55%, #F4D07A)",
          lagune: "linear-gradient(#47AAC1, #CCCDD8)", ardoise: "linear-gradient(#3FB3C6, #D8D3C9)" };
        GPS_THEMES.filter((x) => !gpsThemeStyle(x[0]) || this.onSite()).forEach((x) => { var b = vignette(x[0] === th, x[1], x[2], BG[x[0]], () => this.themeSet(x[0])); b.dataset.t = x[0]; g.appendChild(b); });
        box.appendChild(g);
        // Mapbox absent (pas de jeton, refusé) : le fond de secours, et pourquoi.
        if (!this.mapboxCfg && this.map) {
          var n = document.createElement("div"); n.className = "c-note lp-note";
          n.textContent = "Mapbox indisponible" + (this.mapboxWhy ? " (" + this.mapboxWhy + ")" : "") + " : la carte de secours est affichée.";
          box.appendChild(n);
        }
        // Un thème de style dont le style n'a pas pu se charger : Igor, et pourquoi.
        var kept = this.themeKept();
        if (this.mbThemeDown && gpsThemeStyle(kept)) {
          var nd = document.createElement("div"); nd.className = "c-note lp-note";
          nd.textContent = "Thème " + (GPS_THEMES.find((x) => x[0] === kept) || [0, kept])[1] + " indisponible (" + this.mbThemeDown + ") : le thème Igor est affiché.";
          box.appendChild(nd);
        }
        // Des pastilles : l'éclairage, puis (thèmes de style) la police.
        var pills = (k, list, now, run, stored) => {
          var pl = document.createElement("div");
          pl.className = "lp-pills"; pl.dataset.k = k;
          list.forEach((x) => {
            var b = document.createElement("button");
            b.type = "button"; b.className = x[0] === now ? "on" : ""; b.textContent = x[1]; b.dataset.l = x[0];
            b.addEventListener("click", (ev) => { ev.stopPropagation(); if (x[0] !== (stored === undefined ? now : stored)) run(x[0]); redraw(); });
            pl.appendChild(b);
          });
          box.appendChild(pl);
        };
        var lights = this.lightChoices();
        if (lights.length) {
          sec("Éclairage");
          var L = this.lightGet(), brut = L;
          // Aube ou crépuscule gardés (thème Mapbox) : sur un thème de style, Jour ou Nuit
          // s'affiche choisi ; le clic se compare à la valeur gardée, pas à l'affichée.
          if (!lights.some((x) => x[0] === L)) L = this.lightPreset();
          pills("lumiere", lights, L, (v) => this.lightSet(v), brut);
        }
        if (gpsThemeStyle(th)) {
          sec("Police de la carte");
          pills("police", GPS_POLICES, this.policeGet(), (v) => this.policeSet(v));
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
