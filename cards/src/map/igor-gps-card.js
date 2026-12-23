  class IgorGpsCard extends HTMLElement {
    setConfig(config) {
      if (!config || !config.entity) throw new Error("igor-gps-card: entity est requis (le device_tracker de l'autoradio)");
      this.config = Object.assign({ zoom: 16, pitch: 45, heading_up: true, follow_pause: 15, theme: "sombre", snap: 50 }, config);
      this._ttStyle = this._tilesStyle = null;
      this.headingUp = this.config.heading_up !== false;
      // compact: the card standing small in a dashboard's view — no buttons
      // (too small for a finger, and the map is a window, not a cockpit), a
      // tap anywhere opens it full.
      this.classList.toggle("compact", config.compact === true);
      this.classList.toggle("edge", config.edge_to_edge === true);
      // The page told it may draw under the notch (the cut-out's band is then
      // the map's, not a grey strip).
      if (config.edge_to_edge === true) {
        var vp = document.querySelector('meta[name="viewport"]');
        if (vp && !/viewport-fit\s*=\s*cover/.test(vp.content)) vp.content += ", viewport-fit=cover";
        // The status bar and the notch's band are the system's: only the
        // browser's real fullscreen gives them to the page. It needs a touch:
        // the first one on the map asks for it (and again after it was left).
        if (!this.edgeWired) {
          this.edgeWired = true;
          this.addEventListener("pointerdown", () => {
            // The card itself in fullscreen: drawn in the page's top layer,
            // over everything and out of any container that would hold it.
            if (this.config.edge_to_edge !== true || document.fullscreenElement || !this.requestFullscreen) return;
            // Sur le site d'Igor, jamais au premier toucher : seulement par le bouton « Plein écran ».
            if (this.onSite()) return;
            try { this.requestFullscreen({ navigationUI: "hide" }).catch(() => {}); } catch (e) { /* not offered here */ }
          }, { passive: true });
        }
      }
    }
    getCardSize() { return 6; }
    getGridOptions() { return { columns: 12, rows: 4, min_rows: 3 }; }
    set hass(hass) {
      try { this.setHass(hass); } catch (e) { igorFault(this, e); }
    }
    setHass(hass) {
      var prev = this._hass, c = this.config;
      this._hass = hass;
      this.hassN = (this.hassN || 0) + 1;
      if (!this.root) this.build();
      if (this.m3win && this.m3win.isConnected) this.m3win.hass = hass;
      // The look set from the head unit: applied at once, live.
      if (c.settings) {
        var lst = hass.states[c.settings], lv = lst && !/^(unknown|unavailable)$/.test(lst.state) ? lst.state : lst ? "" : null;
        if (lv !== this.lookStr) { this.lookStr = lv; this.look = lv == null ? null : map3dResolve(lv); if (this.map) this.applyLook(); }
      }
      // Running: only when one of the card's own entities changed — the house
      // changes many times a second (the car's readings), and each read() redid
      // the card's work for nothing.
      if (prev && !this.loading && this.watched().every(function (id) { return prev.states[id] === hass.states[id]; })) return;
      // Only when what the card shows changed (not at every change in the house).
      if (prev && this.loading && [c.entity, c.fallback_entity, c.speed_entity, c.speed_limit_entity, c.destination, c.announce, c.route_choice, "sun.sun", "zone.home", "sensor.igor_prochain_depart", this.appTracker].concat(this.presenceIds()).every(function (id) { return !id || prev.states[id] === hass.states[id]; })) return;
      this.read();
    }
    // Every entity the card's options name (an « x.y » value), and the sun.
    watched() {
      if (this.watchList) return this.watchList;
      var out = ["sun.sun"], walk = (v) => {
        if (typeof v === "string") { if (/^[a-z_]+\.[a-z0-9_]+$/.test(v) && !/^(https?|app|mdi)/.test(v)) out.push(v); }
        else if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === "object") Object.keys(v).forEach((k) => walk(v[k]));
      };
      walk(this.config || {});
      if (this._hass) { out.push("zone.home", "sensor.igor_prochain_depart"); out = out.concat(this.presenceIds()); if (this.appTracker) out.push(this.appTracker); }
      return (this.watchList = out.filter((x, i, a) => a.indexOf(x) === i));
    }
    connectedCallback() {
      clearTimeout(this.dropT);
      if (this.dropped && !this.map && this._hass) { this.dropped = false; if (this.dropAt) this.restartMap(this.dropAt); else try { this.read(); } catch (e) { igorFault(this, e); } }
      if (this.map && !this.raf) this.raf = requestAnimationFrame(() => this.tick()); if (this.onCmd) window.addEventListener("igor-gps-cmd", this.onCmd);
      // The phone's GPS back at once (not at the next change in the house).
      if (this.config && this._hass && this.phoneGps && this.phoneGps()) { try { this.startLocalGps(); } catch (e) { /* the tracker */ } }
    }
    disconnectedCallback() {
      cancelAnimationFrame(this.raf); this.raf = null;
      if (this.arOn) this.aroundOff(true);
      // A page left (another dashboard): its map is let go after 20 s — a
      // phone gives few 3D contexts, and maps kept alive behind the scenes
      // ran them out (no map drew any more, on any page, until a reload).
      // Back on the page, it is drawn again where it was.
      clearTimeout(this.dropT);
      this.dropT = setTimeout(() => {
        if (this.isConnected || !this.map) return;
        this.dropAt = this.pos || (this.fix && this.fix.point) || null;
        try { if (this.marker) this.marker.remove(); this.map.remove(); } catch (e) { /* gone */ }
        clearTimeout(this.sdkWatch);
        this.map = null; this.marker = null; this.tt = null; this.ttKit = null; this.ttStyle = null; this.tintSdkKey = null; this.spareTheme = null;
        this.ttStyling = null; this.fontSet = false; this.mwKept = null; this.mbPreset = null; this.drvBig = null; this.sizeBase = null; this.loading = false; this.dropped = true;
      }, 20000);
      if (this.onCmd) window.removeEventListener("igor-gps-cmd", this.onCmd);
      if (this.geoWatch != null && navigator.geolocation) { navigator.geolocation.clearWatch(this.geoWatch); this.geoWatch = null; }
      this.sensorsStop();
      clearInterval(this.geoDogT); this.geoDogT = null;
      this.keepAwake(false);
      if (this.appMode) this.appLive(false);
    }
    // local_gps: the head unit's own GPS, straight from the browser. Every
    // tracker fix (GPSLogger → Home Assistant → this screen) arrives seconds
    // late; this one is the position now, as a navigation app gets it.
    // The phone (controls: dock): its own position live as soon as the map
    // opens (the browser asks once for the permission), the tracker's
    // (GPS Logger's, minutes old) only while it does not answer; stopped
    // while the app is in the background (the battery), back when it returns.
    // local_gps: false keeps the tracker alone.
    // The remote screen (display_only: the phone under the head unit) too.
    phoneGps() { return this.config.local_gps !== false && (this.config.controls === "dock" || !!this.config.display_only); }
    startLocalGps() {
      var phone = this.phoneGps();
      if (!(this.config.local_gps || phone) || this.geoWatch != null || this.geoOff) return;
      if (!navigator.geolocation || window.isSecureContext === false) { this.geoOff = true; return; }
      if (phone && !this.geoVis) {
        this.geoVis = () => {
          if (document.hidden) { if (this.geoWatch != null) { navigator.geolocation.clearWatch(this.geoWatch); this.geoWatch = null; } this.localAt = 0; this.sensorsStop(); this.keepAwake(false); if (this.appMode) this.appLive(false); }
          else if (this.isConnected && this.appMode) { this.appBeat = Date.now(); this.appLive(true, true); }
          else if (this.isConnected) { this.startLocalGps(); this.keepAwake(true); }
        };
        document.addEventListener("visibilitychange", this.geoVis);
      }
      if (document.hidden) return;
      if (phone) this.sensorsStart();
      // In Home Assistant's app the page's own GPS stays silent: the app's at once.
      if (phone && this.inHaApp() && !this.appMode) { this.appBeat = Date.now(); this.appLive(true); this.geoDog(); }
      this.geoWatch = navigator.geolocation.watchPosition((pos) => {
        var c = pos.coords, p = [c.longitude, c.latitude];
        // A screen far from the car (a phone at home showing the head unit's
        // dashboard) is not the car: its position is ignored. On the phone's
        // own map, the phone is where you are: always taken.
        var st = this.pickSource && this.pickSource(), a = (st && st.attributes) || {};
        if (!phone && typeof a.latitude === "number" && gpsDist(p, [a.longitude, a.latitude]) > 3000) { this.localAt = 0; return; }
        if (phone && !this.localAt && !this.geoTold) { this.geoTold = true; this.toast("Position en direct du téléphone", 2500); }
        this.livePos = p; this.livePosAt = Date.now();
        this.localAt = performance.now();
        if (this.locState !== "live") { this.locState = "live"; this.locateUi(); }
        if (!this.map && !this.loading && this._hass) { setTimeout(() => { try { if (!this.map) this.read(); } catch (e) { igorFault(this, e); } }, 0); }
        this.publishPos(p, c.accuracy, c.speed, c.heading);
        this.localSpeed = c.speed != null && isFinite(c.speed) ? c.speed : null;
        this.accuracy = c.accuracy || 0;
        this.onFix(p, c.heading != null && isFinite(c.heading) ? c.heading : undefined, this.localSpeed != null ? this.localSpeed : NaN, new Date(pos.timestamp || Date.now()).toISOString());
      }, (err) => {
        // Refused (no permission, not HTTPS): the tracker again, for good.
        this.geoErr = { code: err && err.code, msg: (err && err.message) || "", at: Date.now() };
        if (err && err.code === 1) {
          this.geoOff = true; if (this.geoWatch != null) navigator.geolocation.clearWatch(this.geoWatch); this.geoWatch = null; this.locState = "denied";
          if (phone && !this.appMode) this.appLive(true);
          this.locateUi();
        }
        // A late answer (3) or no signal (2): still watching; the watchdog
        // restarts the watch if nothing comes for a while.
        if (!phone) this.localAt = 0;
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
      this.geoStartAt = Date.now();
      if (phone) { this.geoDog(); this.keepAwake(true); }
    }
    // The Home Assistant app gives its page no position (its WebView): the
    // app itself is asked instead — Igor's server forces its high-accuracy
    // mode on while this map is open (a word every minute) and off after.
    inHaApp() { return /Home ?Assistant/i.test(navigator.userAgent || ""); }
    appLive(on, ask) {
      if (!this._hass || !this._hass.callApi || this.config.app_location === false || this.onSite()) return Promise.resolve(null);
      if (on) this.appMode = true;
      return this._hass.callApi("POST", "nives/phone/live", { on: !!on, ask: !!ask, notify: this.config.phone_notify || "" }).then((r) => {
        this.appInfo = r;
        if (r && r.ok && r.tracker && r.tracker !== this.appTracker) { this.appTracker = r.tracker; this.watchList = null; try { this.read(); } catch (e) { /* next change */ } }
        if (r && !r.ok) this.appErr = r.error || "?";
        this.locateUi();
        return r;
      }).catch((e) => { this.appErr = "serveur d'Igor : " + ((e && (e.status_code || e.message)) || "?"); this.locateUi(); return null; });
    }
    appFresh() { var st = this.appTracker && this._hass && this._hass.states[this.appTracker]; return !!(st && Date.now() - (Date.parse(st.last_updated) || 0) < 60000); }
    // « Ma position » (as the usual maps): asks the phone's position on a
    // touch — a browser that refused at the opening (no touch yet, a first
    // prompt dismissed) is asked again — then follows it. Its look says
    // the state: searching (pulsing), live (blue), refused (red).
    locateNow() {
      var G = navigator.geolocation;
      if (this.appMode) {
        this.pitchHold = null; this.setFollow(true);
        this.appLive(true, true);
        this.toast("Position demandée à l'application Home Assistant…", 2500);
        return;
      }
      if (!G || window.isSecureContext === false) { this.locState = "off"; this.locateUi(); this.toast("La position du téléphone demande une adresse https (Nabu Casa ou https://…)", 6000); return; }
      this.geoOff = false; this.geoErr = null; this.locState = "search"; this.locateUi();
      this.pitchHold = null; this.setFollow(true);
      this.toast("Recherche de votre position…", 2500);
      G.getCurrentPosition((pos) => {
        var c = pos.coords, p = [c.longitude, c.latitude];
        this.livePos = p; this.livePosAt = Date.now(); this.localAt = performance.now(); this.accuracy = c.accuracy || 0;
        this.locState = "live"; this.locateUi();
        try { this.onFix(p, undefined, c.speed != null ? c.speed : NaN, new Date(pos.timestamp || Date.now()).toISOString()); } catch (e) { /* the watch will */ }
        if (this.map) this.map.easeTo({ center: p, zoom: Math.max(this.map.getZoom(), 16.5), duration: 700 });
        if (this.geoWatch != null) { try { G.clearWatch(this.geoWatch); } catch (e) { /* gone */ } this.geoWatch = null; }
        this.startLocalGps();
      }, (err) => {
        this.geoErr = { code: err && err.code, msg: (err && err.message) || "", at: Date.now() };
        if (err && err.code === 1) {
          this.geoOff = true; this.locState = "denied";
          // The app's page: its position comes through the app itself.
          this.appLive(true, true).then((r) => {
            if (r && r.ok) { this.toast("Position par l'application Home Assistant (haute précision tant que la carte est ouverte)", 5000); var st = this._hass.states[r.tracker]; if (st && st.attributes.latitude != null && this.map) this.map.easeTo({ center: [st.attributes.longitude, st.attributes.latitude], zoom: Math.max(this.map.getZoom(), 16.5), duration: 700 }); }
            else this.toast("Position refusée par la page, et l'application Home Assistant introuvable : " + ((r && r.error) || this.appErr || "?"), 9000);
          });
        } else {
          this.locState = "off";
          this.toast(err && err.code === 3 ? "Position trop longue à venir : la localisation du téléphone est-elle activée ?" : "Position introuvable : activez la localisation du téléphone", 6000);
        }
        this.locateUi();
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    }
    locateUi() {
      var b = this.$ && this.$("locate");
      if (!b) return;
      var st = this.locState || (this.geoOff ? "denied" : this.localLive && this.localLive() ? "live" : this.geoWatch != null ? "search" : "off");
      if (this.appMode) st = this.appFresh() ? "live" : this.appErr && !(this.appInfo && this.appInfo.ok) ? "denied" : "search";
      if (!this.appMode && st === "live" && !(this.localLive && this.localLive())) st = this.geoWatch != null ? "search" : "off";
      if (!this.appMode && st === "search" && this.localLive && this.localLive()) st = "live";
      this.locState = st;
      if (b.dataset.st === st) return;
      b.dataset.st = st;
      b.firstElementChild.setAttribute("icon", st === "denied" || st === "off" ? "mdi:crosshairs-off" : st === "live" ? "mdi:crosshairs-gps" : "mdi:crosshairs");
      b.title = { live: "Ma position (en direct)", search: "Ma position (recherche…)", denied: "Position refusée : touchez pour réessayer", off: "Position éteinte : touchez pour l'activer" }[st];
    }
    // The phone's GPS kept on, always, while the map is on the screen: every
    // 10 s, a watch gone (the card detached and attached again by Home
    // Assistant) is started again, and a watch silent for 45 s (some phones
    // drop it after errors) is restarted.
    geoDog() {
      if (this.geoDogT) return;
      this.geoDogT = setInterval(() => {
        if (!this.isConnected || document.hidden || !this.phoneGps()) return;
        if (this.geoOff) { if (this.appMode && (!this.appBeat || Date.now() - this.appBeat > (this.appInfo && this.appInfo.ok ? 60000 : 10000))) { this.appBeat = Date.now(); this.appLive(true); } this.locateUi(); return; }
        var silent = Date.now() - Math.max(this.livePosAt || 0, this.geoStartAt || 0);
        if (this.geoWatch == null) { this.geoRestarts = (this.geoRestarts || 0) + 1; this.startLocalGps(); }
        else if (silent > 45000) {
          this.geoRestarts = (this.geoRestarts || 0) + 1;
          try { navigator.geolocation.clearWatch(this.geoWatch); } catch (e) { /* gone */ }
          this.geoWatch = null; this.startLocalGps();
        }
        if (!this.sensOn) this.sensorsStart();
        this.keepAwake(true);
        if (this.appMode && (!this.appBeat || Date.now() - this.appBeat > (this.appInfo && this.appInfo.ok ? 60000 : 10000))) { this.appBeat = Date.now(); this.appLive(true); }
        this.locateUi();
      }, 10000);
    }
    // The screen kept on while the map is open on the phone (a navigation
    // app does the same: the GPS lives with the screen). keep_awake: false: never.
    keepAwake(on) {
      if (this.config.keep_awake === false || !navigator.wakeLock) return;
      if (on && !this.wakeLock && !document.hidden && this.isConnected && !this.wakeAsking) {
        this.wakeAsking = true;
        navigator.wakeLock.request("screen").then((l) => { this.wakeLock = l; l.addEventListener("release", () => { this.wakeLock = null; }); })
          .catch((e) => {
            this.wakeErr = (e && e.message) || "refusé";
            // Some browsers want a touch first: asked again at the next one.
            if (!this.wakeRetry) { this.wakeRetry = () => { this.removeEventListener("pointerdown", this.wakeRetry, true); this.wakeRetry = null; this.keepAwake(true); }; this.addEventListener("pointerdown", this.wakeRetry, true); }
          }).then(() => { this.wakeAsking = false; });
      } else if (!on && this.wakeLock) { try { this.wakeLock.release(); } catch (e) { /* gone */ } this.wakeLock = null; }
    }
    // Live: a fix within 4 s (the head unit, always moving with the car); the
    // phone's within 2 min (a phone standing still is told nothing new).
    // The dot (off the car) or the arrow (in the car: the head unit, its
    // remote screen, a car route, faster than 22 km/h, or the sensors saying
    // « in a vehicle »).
    dotMode(speed) {
      if (this.config.marker === "fleche") return false;
      if (this.config.marker === "point") return true;
      if (this.config.controls === "rail" || this.config.display_only) return false;
      if (this.dest && this.byCar()) return false;
      var v = speed != null ? speed : this.speedMps ? this.speedMps() : 0;
      if (this.sens && this.sens.activity === "vehicule") return false;
      if (this.dotOn === false && v > 4) return false;   // a car stopped at a light keeps its arrow
      return v < 6;
    }
    localLive() { return !!this.localAt && performance.now() - this.localAt < (this.phoneGps() ? 120000 : 4000); }
    // The phone's position given to Home Assistant (device_tracker.igor_telephone,
    // or publish_position: device_tracker.x; false: never), every 15 s at most
    // or at 25 m moved, while the map is open on the screen.
    publishPos(p, acc, speed, heading) {
      // The head unit (controls: rail, its own GPS): the car's place,
      // device_tracker.igor_voiture — Igor's server takes it before GPS Logger's.
      var ent = this.config.publish_position, headUnit = this.config.controls === "rail" && !!this.config.local_gps;
      if (ent === false || !(this.phoneGps() || headUnit) || !this._hass || !this._hass.callApi || this.onSite()) return;
      var now = Date.now(), last = this.pubPos;
      if (last && now - last.t < 15000 && gpsDist(last.p, p) < 25) return;
      if (last && now - last.t < (headUnit ? 5000 : 3000)) return;   // the house's history spared
      this.pubPos = { t: now, p: p };
      this._hass.callApi("POST", "nives/phone/position", Object.assign({ entity: typeof ent === "string" ? ent : headUnit ? "device_tracker.igor_voiture" : "device_tracker.igor_telephone", lat: p[1], lon: p[0], acc: acc || 0,
        speed: speed != null && isFinite(speed) ? speed : null, heading: heading != null && isFinite(heading) ? heading : null }, this.sensReport())).catch(() => { /* next fix */ });
    }
    build() {
      try { gpsFontDeclare(); gpsBarlowDeclare(); } catch (e) { /* the system's font then */ }
      this.root = this.attachShadow({ mode: "open" });
      this.root.innerHTML = scaled(
        '<link rel="stylesheet" href="' + GPS_MAPLIBRE + '.css" data-ml-css><style>' +
        ":host { display: block; height: 100%; }" +
        // edge_to_edge: the map over the whole screen, the notch's band and the
        // system bars' places included (a phone in portrait or landscape); the
        // buttons and panels keep out of the cut-outs (safe-area insets).
        // edge_to_edge: the card itself fixed over the whole page (as the full
        // mode, which works where the host's own fixing was trapped by the
        // page's containers), above the wall's bar.
        ":host(.edge) ha-card { position: fixed; inset: 0; z-index: 2147481000; height: auto; min-height: 0; border-radius: 0; border: 0; }" +
        ":host(:fullscreen) { width: 100vw; height: 100vh; background: #000; } :host(:fullscreen) ha-card { position: fixed; inset: 0; height: auto; }" +
        ":host(.edge) .btns, :host(.edge) .hud, :host(.edge) .panel, :host(.edge) .side { margin-top: env(safe-area-inset-top, 0px); margin-left: env(safe-area-inset-left, 0px); margin-right: env(safe-area-inset-right, 0px); }" +
        "ha-card { display: block; position: relative; height: 100%; min-height: 240px; overflow: hidden; background: #080808; border-radius: var(--igor-radius, 3px); }" +
        "#map { position: absolute; inset: 0; touch-action: none; } #map .maplibregl-canvas { touch-action: none; }" +
        ".msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 16px; text-align: center; color: #878c95; font-family: " + MONO + "; font-size: 13px; }" +
        ".msg[hidden] { display: none; } .msg { pointer-events: none; }" +
        ".btns { position: absolute; top: 10px; left: 10px; display: flex; flex-direction: column; gap: 8px; z-index: 2; }" +
        ".compact:not(.full) .btns { display: none; }" +
        ".full .btns button { width: 56px; height: 56px; --mdc-icon-size: 28px; }" +
        // Full, the buttons are bigger: the guidance's banner steps aside, it
        // no longer hides behind them.
        ".full .nav { left: 76px; }" +
        ".btns button { width: 44px; height: 44px; border-radius: var(--igor-radius, 3px); border: 1px solid #22262c; cursor: pointer; background: rgba(7,8,10,0.85); color: #e9e4da; display: grid; place-items: center; --mdc-icon-size: 22px; }" +
        ".btns button[hidden] { display: none; }" +
        // controls: rail — the head unit's dashboard: big written buttons on
        // the right; what the guidance column beside already shows (the next
        // turn, the arrival, the destination) and what it does not need
        // (fullscreen, layers, the unknown-limit sign) are not drawn.
        ".rail .btns { left: auto; right: 10px; gap: 8px; }" +
        ".rail .btns button { width: 118px; height: 52px; display: flex; gap: 8px; justify-content: center; font-family: " + MONO + "; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; --mdc-icon-size: 18px; color: #c9cdd2; }" +
        ".rail .btns button::after { content: attr(data-l); }" +
        ".rail .btns button[hidden] { display: none; }" +
        ".rail #full, .rail #layers, .rail .nav, .rail .eta, .rail .snap, .rail .sign.unk { display: none !important; }" +
        ".rail:not(.withnav) #dest { display: none !important; }" +
        ".rail .hud.lim { right: auto; left: 12px; } .rail .side { right: auto; left: 10px; } .rail .toast { bottom: 24px; }" +
        // The layers' panel: one switch a kind, the driver's own map. It
        // opens beside the buttons' column and follows them when full.
        ".lpanel { position: absolute; top: 10px; left: 64px; z-index: 3; background: rgba(7,8,10,0.94); border: 1px solid #22262c; border-radius: var(--igor-radius, 3px); padding: 12px 14px; display: grid; gap: 8px; max-height: 80%; overflow-y: auto; font-family: " + MONO + "; }" +
        ".lpanel[hidden] { display: none; }" +
        ".full .lpanel { left: 96px; }" +
        ".lpanel b { color: #878c95; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; font-weight: normal; }" +
        ".lpanel label { display: flex; align-items: center; gap: 9px; color: #e9e4da; font-size: 15px; cursor: pointer; white-space: nowrap; }" +
        ".lpanel .dot { width: 14px; height: 14px; border-radius: 50%; flex: none; box-shadow: 0 0 0 1px #07080a; }" +
        ".lpanel input { width: 16px; height: 16px; margin: 0; accent-color: #59d0e0; }" +
        ".offbtn { margin-top: 4px; padding: 8px 10px; border-radius: var(--igor-radius, 3px); border: 1px solid #59d0e0; background: none; color: #59d0e0; font-family: inherit; font-size: 13px; cursor: pointer; }\n" +
        ".portrait .lpanel { left: 56px; }" +
        // The card as the whole screen: the dashboard's bar and neighbours lie
        // beneath it, while its own panels, toasts and popups (its children)
        // keep their place above the map. The map refits through the observer.
        "ha-card.full { position: fixed; inset: 0; z-index: 40; height: auto; min-height: 0; border-radius: 0; }" +
        // A phone held upright (the card taller than wide): the pieces
        // tighten and step aside so nothing sits on the map. Landscape never
        // sees this class — the head unit keeps its full-sized furniture.
        ".portrait .btns { gap: 6px; } .portrait .btns button { width: 40px; height: 40px; --mdc-icon-size: 20px; }" +
        ".portrait .nav { right: 112px; padding: 8px 10px; gap: 10px; --mdc-icon-size: 34px; } .portrait .nav .d { font-size: 22px; } .portrait .nav .t { font-size: 12px; }" +
        ".portrait .hud.lim .sign { width: 56px; height: 56px; } .portrait .snap { top: 76px; }" +
        ".portrait .side { right: 8px; top: 120px; bottom: 140px; width: 96px; } .portrait .alert { padding: 6px 4px; --mdc-icon-size: 24px; } .portrait .alert ha-icon { width: 36px; height: 36px; } .portrait .alert #alS { font-size: 18px; } .portrait .tbar { width: 52px; }" +
        // The bottom of a portrait screen, each on its own row: the street full
        // width, then the speed — a true square — with the toast at its right,
        // the same 6 px the buttons keep. Guided, the eta bar takes the bottom
        // and the row climbs above it. The toast steps aside only while the
        // speed square is actually there; without it, it keeps the whole row.
        ".portrait .street { left: 10px; right: 10px; transform: none; max-width: none; }" +
        ".portrait.guiding .street { bottom: 62px; }" +
        ".portrait .hud.sp { bottom: 51px; } .portrait.guiding .hud.sp { bottom: 101px; }" +
        ".portrait .speed { width: 72px; min-width: 72px; height: 72px; padding: 0; } .portrait .speed b { font-size: 26px; white-space: nowrap; }" +
        ".portrait .toast { left: 10px; right: 10px; transform: none; max-width: none; bottom: 51px; white-space: normal; } .portrait.withspeed .toast { left: 90px; } .portrait.guiding .toast { bottom: 101px; }" +
        ".portrait .eta { left: 10px; right: 10px; gap: 10px; padding: 6px 10px; } .portrait .eta b { font-size: 18px; } .portrait .eta span { font-size: 11px; } .portrait.withspeed .eta { left: 10px; }" +
        ".portrait .ask { bottom: 240px; }" +
        ".hud { position: absolute; z-index: 2; pointer-events: none; }" +
        ".hud.sp { left: 12px; bottom: 12px; } .hud.lim { right: 12px; top: 12px; }" +
        ".speed { min-width: 78px; height: 70px; padding: 0 12px; box-sizing: border-box; border-radius: var(--igor-radius, 3px); background: rgba(7,8,10,0.86); border: 1px solid #22262c; color: #e9e4da;" +
        " display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: 'Chakra Petch', " + MONO + "; line-height: 0.95; }" +
        ".speed b { font-size: 38px; font-weight: 500; font-variant-numeric: tabular-nums; } .speed span { font-size: 11px; color: #878c95; letter-spacing: 0.12em; margin-top: 2px; }" +
        ".speed.over { color: #e5323b; border-color: #e5323b; } .speed[hidden] { display: none; }" +
        ".sign { width: 76px; height: 76px; filter: drop-shadow(0 4px 10px rgba(0,0,0,0.5)); } .sign svg { width: 100%; height: 100%; display: block; } .sign[hidden] { display: none; }" +
        ".sign.over { animation: igor-over 1s ease-in-out infinite; } @keyframes igor-over { 50% { transform: scale(1.07); } }" +
        // The sign never leaves: unknown here, a grey sign barred; the last one
        // seen, greyed, for 2 km after it.
        ".sign .bar { display: none; } .sign.unk .bar { display: inline; } .sign.unk text { display: none; }" +
        ".sign.unk circle:nth-child(2), .sign.stale circle:nth-child(2) { stroke: #9aa0a8; } .sign.stale text { fill: #8a8f96; }" +
        // Cameras, incidents: an alert under the instruction.
        // A warning (a camera, a zone, an incident): a small tile under the
        // limit sign, its distance in large figures, and the card's frame lit
        // red for a camera. The map stays in view.
        ".side { position: absolute; z-index: 3; right: 10px; top: 96px; bottom: 96px; width: 118px; display: flex; flex-direction: column; gap: 8px; pointer-events: none; }" +
        ".alert { flex: none; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 6px; text-align: center; border-radius: var(--igor-radius, 3px); background: rgba(40,10,12,0.95); border: 2px solid #e5323b; color: #e9e4da; font-family: " + MONO + "; --mdc-icon-size: 30px; }" +
        ".alert[hidden] { display: none; } .alert ha-icon { color: #e5323b; width: 46px; height: 46px; border-radius: 50%; background: #fff; display: grid; place-items: center; flex: none; }" +
        ".alert #alS { font-family: 'Chakra Petch', " + MONO + "; font-size: 24px; font-weight: 600; line-height: 1.05; white-space: nowrap; max-width: 100%; }" +
        ".alert b { font-size: 11px; font-weight: 400; letter-spacing: 0.04em; text-transform: uppercase; color: #f3c9cc; line-height: 1.25; }" +
        ".alert .bar2 { width: 100%; height: 5px; margin-top: 5px; background: rgba(229,50,59,0.25); overflow: hidden; } .alert .bar2 i { display: block; height: 100%; background: #e5323b; }" +
        ".alert.ok { background: rgba(10,30,20,0.95); border-color: #5cc28f; } .alert.ok ha-icon { color: #2f8a3e; } .alert.ok b { color: #bfe6d2; } .alert.ok .bar2 i { background: #5cc28f; }" +
        ".alert.inc { background: rgba(40,28,8,0.95); border-color: #d9a441; } .alert.inc ha-icon { color: #b97f14; } .alert.inc b { color: #ecd9ae; } .alert.inc .bar2 i { background: #d9a441; }" +
        ".glow { position: absolute; inset: 0; z-index: 3; pointer-events: none; border: 5px solid #e5323b; box-shadow: inset 0 0 40px rgba(229,50,59,0.55); animation: igor-glow-cam 0.9s ease-in-out infinite; }" +
        ".glow[hidden] { display: none; } @keyframes igor-glow-cam { 50% { opacity: 0.25; } }" +
        "@media (prefers-reduced-motion: reduce) { .glow { animation: none; } }" +
        // The way left as a bar: the car at the bottom, the arrival at the
        // top, orange and red where the traffic is slow; in a jam, the jam
        // alone and when it ends.
        ".tbar { flex: 1; min-height: 0; align-self: flex-end; width: 62px; display: flex; flex-direction: column; align-items: center; text-align: center; padding: 6px 0; border-radius: var(--igor-radius, 3px); background: rgba(7,8,10,0.9); border: 1px solid #22262c; color: #878c95; font-family: " + MONO + "; font-size: 11px; }" +
        ".tbar[hidden] { display: none; } .tbar.in { border-color: #e5323b; } .tbar .top { white-space: nowrap; } .tbar .tk { position: relative; flex: 1; width: 14px; margin: 6px 0 12px; border-radius: 7px; background: #3b8cff; }" +
        ".tbar .tk i { position: absolute; left: 0; width: 14px; border-radius: 7px; } .tbar .tk u { position: absolute; left: -7px; bottom: -10px; width: 28px; height: 28px; border-radius: 50%; background: #59d0e0; border: 3px solid #07080a; box-sizing: border-box; }" +
        ".tbar b { font-family: 'Chakra Petch', " + MONO + "; color: #e9e4da; font-size: 15px; font-weight: 600; white-space: nowrap; } .tbar > span { white-space: nowrap; } .tbar.in .top { color: #e5323b; }" +
        // A closed road on the route: avoid it or not, a touch away.
        ".ask { position: absolute; z-index: 5; left: 50%; bottom: 96px; transform: translateX(-50%); width: min(560px, calc(100% - 32px)); box-sizing: border-box; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 14px 16px; border-radius: var(--igor-radius, 3px); background: rgba(30,8,10,0.96); border: 1px solid #e5323b; color: #e9e4da; font-family: " + MONO + "; font-size: 14px; --mdc-icon-size: 34px; box-shadow: 0 10px 30px rgba(0,0,0,0.6); }" +
        ".ask[hidden] { display: none; } .ask > ha-icon { color: #e5323b; flex: none; } .ask .q { flex: 1; min-width: 180px; } .ask b { display: block; font-family: 'Chakra Petch', " + MONO + "; font-size: 20px; font-weight: 500; } .ask .q div { color: #c9ccd1; margin-top: 3px; }" +
        ".ask .bt { display: flex; gap: 10px; flex: none; } .ask button { font: inherit; font-size: 16px; min-height: 52px; padding: 0 20px; border-radius: var(--igor-radius, 3px); border: 1px solid #22262c; background: #12171c; color: #e9e4da; cursor: pointer; }" +
        ".ask button.yes { background: #e5323b; border-color: #e5323b; color: #fff; }" +
        // The road where the car is, at the bottom when not guided.
        ".street { position: absolute; z-index: 2; bottom: 12px; left: 50%; transform: translateX(-50%); max-width: 55%; padding: 6px 14px; border-radius: var(--igor-radius, 3px); background: rgba(7,8,10,0.88); border: 1px solid #22262c; color: #e9e4da; font-family: " + MONO + "; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }" +
        ".street[hidden] { display: none; }" +
        // A word for a few seconds (a detour, the voice's setting): small, above the bottom bar.
        ".toast { position: absolute; z-index: 3; left: 50%; bottom: 96px; transform: translateX(-50%); max-width: 80%; padding: 8px 14px; border-radius: var(--igor-radius, 3px); background: rgba(7,8,10,0.94); border: 1px solid #f08c1a; border-left: 4px solid #f08c1a; color: #e9e4da; font-family: " + MONO + "; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }" +
        // The phone that stopped answering: said once, then a band that stays
        // while it lasts — a toast of 5 s is missed, driving blind is worse.
        ".toast[hidden] { display: none; } .toast b { color: #f08c1a; font-weight: 500; } .toast button { font: inherit; margin-left: 12px; background: none; border: 1px solid #22262c; color: #878c95; padding: 2px 8px; border-radius: 2px; cursor: pointer; }" +
        ".shield { display: inline-block; padding: 1px 6px; margin-right: 8px; border-radius: 3px; font-family: 'Barlow Condensed', 'Roboto Condensed', 'Arial Narrow', sans-serif; font-weight: 700; font-size: 0.86em; line-height: 1.25; letter-spacing: 0.02em; vertical-align: 1px; white-space: nowrap; background: #e9e4da; color: #111; box-shadow: inset 0 0 0 1.5px currentColor; }" +
        ".shield.a, .shield.n { background: #d33; color: #fff; } .shield.e { background: #2f8a3e; color: #fff; } .shield.d { background: #f2c200; color: #111; } .shield.m { background: #2a9fd6; color: #fff; }" +
        ".nav .x { font-size: 12px; color: #878c95; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .nav .x[hidden] { display: none; }" +
        ".eta .st { flex: none; max-width: 40%; color: #e9e4da; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border-left: 1px solid #22262c; padding-left: 14px; display: block; -webkit-line-clamp: unset; }" +
        // The routes to choose from, and the lanes to take.
        // The routes drawn on the map: their list a sheet at the bottom, the map seen above it.
        ".rpanel.sheet { top: auto; max-height: 46%; border-radius: 16px 16px 0 0; padding-top: 10px; box-shadow: 0 -8px 24px rgba(0,0,0,.35); }" +
        ".rpanel.sheet .ropt { padding-top: 8px; padding-bottom: 8px; } .rpanel.sheet .ropt b { font-size: 20px; }" +
        ".rpanel .ropt { gap: 14px; } .rpanel .ropt.sel { border-color: #59d0e0; } .rpanel .ropt .dot { width: 14px; height: 14px; border-radius: 50%; flex: none; }" +
        ".rpanel .ropt b { font-family: 'Chakra Petch', " + MONO + "; font-size: 24px; font-weight: 500; } .rpanel .ropt .r { margin-left: auto; text-align: right; font-size: 15px; }" +
        // Each route's cost: tolls (HERE) + fuel, and the total.
        ".rpanel .ropt .wxl { display: block; margin-top: 2px; font-size: 12px; color: #6cc4f5; } .rpanel .ropt .wxl.bad { color: #e5a04c; } .rpanel .ropt .wxl:empty { display: none; }" +
        ".rpanel .ropt .cost { display: block; margin-top: 3px; font-size: 12px; color: #c9ccd1; white-space: normal; overflow-wrap: anywhere; } .rpanel .ropt > div:not(.r) { min-width: 0; flex: 1 1 auto; } .rpanel .ropt .cost em { font-style: normal; color: #c792ea; } .rpanel .ropt .cost strong { font-weight: 500; color: #e9e4da; }" +
        ".rpanel .seg { display: flex; gap: 8px; margin-top: auto; } .rpanel .seg button { flex: 1; justify-content: center; font-size: 13px; padding: 10px 6px; } .rpanel .seg button.on { border-color: #59d0e0; color: #59d0e0; }" +
        ".nav .l { display: flex; margin-top: 6px; height: 40px; } .nav .l[hidden] { display: none; } .nav .l svg { height: 100%; width: auto; max-width: 100%; }" +
        ".nav .l span.go { border-color: #59d0e0; color: #07080a; background: #59d0e0; }" +
        // The stations' panel: the list stays a list (a name, a place, a
        // detour); the prices live behind each row's « Voir prix », in their
        // own window — the list breathes, the figures stand where the eye
        // is sent for them.
        ".fpanel .vp { flex: none; width: auto; min-width: 0; padding: 0 12px; display: flex; align-items: center; gap: 6px; justify-content: center; font-size: 12px; letter-spacing: 0.04em; color: #59d0e0; border-color: #2a545c; white-space: nowrap; }" +
        ".fpanel .vp ha-icon { --mdc-icon-size: 16px; color: #59d0e0; }" +
        // The sort chips and the fuel chosen; each row's price large, the cheapest green.
        ".fpanel .fsort { display: flex; flex-wrap: wrap; gap: 6px; padding: 2px 0 8px; } .fpanel .fsort button { width: auto; min-height: 38px; padding: 0 12px; font-size: 13px; color: #8a9099; justify-content: center; }" +
        ".fpanel .fsort button.on { color: #59d0e0; border-color: #59d0e0; background: #123c44; } .fpanel .fsort .fk { margin-left: auto; gap: 6px; color: #e9e4da; } .fpanel .fsort .fk .fico { height: 22px; }" +
        ".fpanel .row2 .fn { flex: 1; min-width: 0; } .fpanel .row2 .fpz { flex: none; margin-left: 8px; font-family: 'Chakra Petch', " + MONO + "; font-size: 19px; font-variant-numeric: tabular-nums; color: #e9e4da; }" +
        // A phone held upright: the station across the whole width, its buttons under it.
        ".portrait .fpanel .row2 { flex-wrap: wrap; } .portrait .fpanel .row2 > button:first-child { flex: 1 1 100%; } .portrait .fpanel .row2 > button:not(:first-child) { flex: 1 1 40%; min-height: 40px; }" +
        ".portrait .fpanel .fsort .fk { margin-left: 0; }" +
        ".fpanel .row2.best .fpz { color: #5cc28f; } .fpanel .row2.best > button:first-child { border-color: #2f6b4a; background: rgba(92,194,143,.08); } .fpanel .row2 .fpz.dry { color: #e0675f; font-size: 14px; } .fpanel .row2 .fpz.na { color: #6b717a; font-size: 14px; }" +
        // The prices' window: a card over the map, the station's whole board
        // — one fuel a line, the badge on the left, the figure and its unit
        // on the right, the ruptures' word where a price would stand.
        ".pprice { position: absolute; inset: 0; z-index: 6; display: flex; align-items: center; justify-content: center; background: rgba(4,5,7,0.6); padding: 18px; }" +
        ".pprice[hidden] { display: none; }" +
        ".pprice .pp-card { width: min(340px, 100%); max-height: 82%; overflow: auto; background: rgba(10,12,15,0.97); border: 1px solid #22262c; border-radius: var(--igor-radius, 3px); padding: 12px 14px; box-sizing: border-box; }" +
        ".pprice .pph { display: flex; justify-content: space-between; align-items: center; gap: 8px; }" +
        ".pprice .pph span { font-family: 'Chakra Petch', " + MONO + "; font-size: 15px; font-weight: 600; color: #e9e4da; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }" +
        ".pprice .pph .ic { width: 30px; height: 30px; min-height: 0; padding: 0; justify-content: center; flex: none; }" +
        ".pprice .pp-addr { color: #878c95; font-family: " + MONO + "; font-size: 11.5px; margin: 3px 0 8px; }" +
        ".pprice .pp-list { display: flex; flex-direction: column; }" +
        ".pprice .pp-list .fl { display: flex; align-items: center; gap: 8px; padding: 8px 0; border-top: 1px solid #1a1e24; font-family: 'Chakra Petch', " + MONO + "; font-size: 15px; font-weight: 600; color: #e9e4da; }" +
        ".pprice .pp-list .fl:first-child { border-top: none; }" +
        ".pprice .pp-list .fl .fico { height: 24px; }" +
        ".pprice .pp-list .fl b { margin-left: auto; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }" +
        ".pprice .pp-list .fl small { font-family: " + MONO + "; font-size: 10px; font-weight: 400; color: #878c95; }" +
        ".pprice .pp-list .fl .dry, .pprice .pp-list .fl .np { margin-left: auto; }" +
        // The station's prices in the tap popup: one fuel a line, all the
        // same size — no fuel a favourite above the others — each with its
        // unit; a rupture says the trade's own word in the small red.
        // The fuels' badges: the pumps' own labels, one height everywhere,
        // their width the words' own, kept on the text's line by the flex's
        // own hand.
        ".fico { height: 22px; width: auto; flex: none; }" +
        ".ftag { display: flex; align-items: center; gap: 5px; padding: 2px 7px; border-radius: 3px; background: rgba(7,8,10,0.88); border: 1px solid #22262c; font-family: 'Chakra Petch', " + MONO + "; font-size: 13px; font-weight: 600; color: #e9e4da; pointer-events: none; white-space: nowrap; }" +
        ".ftag img { height: 14px; max-width: 52px; object-fit: contain; background: #f4f1ea; border-radius: 2px; padding: 1px 3px; }" +
        ".ftag .dry { font-size: 10px; }" +
        ".ftag.slim { padding: 1px 6px; font-size: 14px; } .ftag.slim img { display: none; }" +
        // The dry tap's word: the small red the road's warnings wear.
        ".dry { color: #d9704a; font-family: " + MONO + "; font-size: 12px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; }" +
        ".np { color: #878c95; font-family: " + MONO + "; font-size: 12px; font-weight: 400; }" +
        // The brands' marks: a small light chip behind each, so a dark logo
        // keeps its face on the card's night (the marks come with the add-on).
        ".mappick .mp-head .mp-logo, .fpanel .row2 button .plogo { height: 20px; max-width: 68px; object-fit: contain; flex: none; background: #f4f1ea; border-radius: 4px; padding: 3px 5px; box-sizing: content-box; }" +
        ".snap.dr { color: #d9a441; } .snap { position: absolute; right: 12px; top: 96px; z-index: 2; font-family: " + MONO + "; font-size: 10px; color: #3d454e; letter-spacing: 0.1em; text-transform: uppercase; }" +
        ".noattr .maplibregl-ctrl-attrib, .noattr .maplibregl-ctrl-bottom-right { display: none !important; }" +
        "@media (prefers-reduced-motion: reduce) { .sign.over { animation: none; } }" +
        // guidance: the next turn on top, the rest of the way at the bottom, the destination panel
        ".nav { position: absolute; z-index: 2; top: 10px; left: 64px; right: 142px; display: flex; gap: 12px; align-items: center; padding: 10px 14px; border-radius: var(--igor-radius, 3px); background: rgba(7,8,10,0.92); border: 1px solid #22262c; border-left: 4px solid #59d0e0; color: #e9e4da; font-family: " + MONO + "; --mdc-icon-size: 44px; }" +
        ".nav[hidden], .eta[hidden], .panel[hidden] { display: none; }" +
        ".nav ha-icon, .nav > .fl { color: #59d0e0; flex: none; } .nav > .fl { display: grid; place-items: center; } .nav > .fl > svg { width: var(--mdc-icon-size, 44px); height: var(--mdc-icon-size, 44px); } .nav .d { font-family: 'Chakra Petch', " + MONO + "; font-size: 30px; font-weight: 500; line-height: 1; } .nav .t { font-size: 14px; color: #c9ccd1; margin-top: 4px; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }" +
        ".nav.arrived { border-left-color: #5cc28f; } .nav.arrived ha-icon { color: #5cc28f; } .nav.wait { border-left-color: #d9a441; }" +
        ".eta { position: absolute; z-index: 2; bottom: 12px; left: 12px; right: 12px; display: flex; gap: 14px; align-items: baseline; justify-content: space-around; padding: 8px 12px; border-radius: var(--igor-radius, 3px); background: rgba(7,8,10,0.88); border: 1px solid #22262c; color: #e9e4da; font-family: " + MONO + "; font-size: 15px; pointer-events: none; }" +
        ".walk .hud.sp, .walk .hud.lim { display: none !important; }" +
        ".withspeed .eta { left: 132px; } .withattr .eta { right: 52px; }" +
        ".eta { align-items: center; justify-content: flex-start; gap: 18px; }" +
        // Each figure on one line with its unit; the arrival takes what is left.
        ".eta b { font-family: 'Chakra Petch', " + MONO + "; font-size: 22px; font-weight: 500; white-space: nowrap; flex: none; }" +
        ".eta b small { font-size: 13px; font-weight: 400; color: #878c95; margin-left: 3px; }" +
        ".eta span small { display: block; font-size: 11px; margin-top: 1px; }" +
        ".eta span { flex: 1; min-width: 0; color: #878c95; font-size: 12px; line-height: 1.35; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; border-left: 1px solid #22262c; padding-left: 14px; }" +
        ".eta span i { font-style: normal; color: #e9e4da; font-size: 15px; display: block; }" +
        // A road's shield in the bar: its own small size, never stretched like the bar's spans.
        ".eta .st .shield { flex: none; display: inline-block; min-width: 0; max-width: none; border-left: 0; padding: 1px 6px; overflow: visible; -webkit-line-clamp: unset; font-size: 13px; line-height: 1.25; }" +
        ".eta .st .shield.a, .eta .st .shield.n, .eta .st .shield.e, .eta .st .shield.m { color: #fff; } .eta .st .shield.d { color: #111; }" +
        ".seg[hidden] { display: none !important; }" +
        // The whole card in Rubik (its digits too), the icons left alone.
        "ha-card, ha-card *:not(ha-icon), .pvig, .pvig *:not(ha-icon), .mappick, .mappick *:not(ha-icon) { font-family: 'Igor Rubik', 'Rubik', Roboto, 'DejaVu Sans', sans-serif !important; letter-spacing: 0 !important; }" +
        ".dmic { margin-left: auto; width: 40px; height: 40px; border-radius: 6px; border: 1px solid var(--bd); background: var(--ui2); color: var(--acc); display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 22px; } .dmic.on { background: var(--acc); color: var(--accTx); }" +
        ".panel button.igo { background: none; border-color: #59d0e0; color: #59d0e0; text-align: center; }" +
        // Igor's answer: over the map, under the bars, its places beneath.
        ".igans { position: absolute; z-index: 3; left: 10px; right: 10px; top: calc(130px + env(safe-area-inset-top, 0px)); max-height: calc(100% - 290px); overflow-y: auto; background: var(--ui); border: 1px solid var(--bd); border-left: 4px solid var(--acc); border-radius: 8px; box-shadow: var(--sh); color: var(--tx); font-family: 'DejaVu Sans', Roboto, sans-serif; padding: 12px; box-sizing: border-box; } .igans[hidden] { display: none; }" +
        ".igans .ih { display: flex; align-items: center; gap: 8px; font-size: 11px; letter-spacing: .06em; text-transform: uppercase; color: var(--dim); --mdc-icon-size: 18px; } .igans .ih ha-icon { color: var(--acc); } .igans .ix { margin-left: auto; width: 34px; height: 34px; border-radius: 6px; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); display: grid; place-items: center; cursor: pointer; }" +
        ".igans .iq { font-size: 12px; color: var(--dim); margin: 6px 0 4px; font-style: italic; } .igans .it { font-size: 14.5px; line-height: 1.45; margin: 4px 0 8px; white-space: pre-line; }" +
        ".igans .ip { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid var(--bd); cursor: pointer; } .igans .ip > i { width: 34px; height: 34px; flex: none; border-radius: 6px; display: grid; place-items: center; } .igans .ip div { flex: 1; min-width: 0; } .igans .ip b { display: block; font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .igans .ip small { color: var(--dim); font-size: 11.5px; }" +
        ".igans .ip button { flex: none; height: 36px; padding: 0 12px; border-radius: 6px; border: 1px solid var(--acc); background: var(--acc); color: var(--accTx); font: inherit; font-size: 12px; cursor: pointer; }" +
        ".hrow { display: flex; align-items: center; gap: 12px; padding: 12px; border: 1px solid #22262c; border-radius: var(--igor-radius, 3px); background: #0f1114; color: #e9e4da; font: inherit; text-align: left; cursor: pointer; --mdc-icon-size: 26px; } .hrow > div { flex: 1; min-width: 0; } .hrow b { display: block; font-size: 14px; } .hrow small { display: block; font-size: 11px; color: #878c95; margin-top: 3px; } .hrow ha-icon { color: #59d0e0; flex: none; }" +
        ".hsw { flex: none; padding: 6px 12px; border-radius: 4px; border: 1px solid #22262c; color: #878c95; font-size: 12px; } .hsw.on { border-color: #59d0e0; color: #07222a; background: #59d0e0; }" +
        ".hgpx { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid #22262c; border-radius: var(--igor-radius, 3px); background: #0f1114; } .hgpx > div { flex: 1; min-width: 0; } .hgpx b { display: block; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .hgpx small { color: #878c95; font-size: 11px; } .hgpx button { flex: none; width: 40px; height: 40px; border-radius: 4px; border: 1px solid #22262c; background: #15181c; color: #e9e4da; display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 20px; }" +
        // The themes' colours (the map's own): indigo by night, light by day.
        "ha-card { --ui: rgba(22,24,52,0.92); --ui2: #262a5a; --bd: #3b4080; --tx: #e6e7ff; --dim: #9a9dd0; --acc: #59d0e0; --accTx: #07222a; --sh: 0 6px 18px rgba(0,0,0,.45); }" +
        "ha-card.day { --ui: rgba(255,255,255,0.95); --ui2: #eef1f7; --bd: #c3cad8; --tx: #1f2833; --dim: #64708a; --acc: #0e9bb0; --accTx: #ffffff; --sh: 0 6px 18px rgba(40,50,80,.25); }" +
        // On Mapbox: the screen's colours follow its light — dawn, day,
        // dusk, night — the map's own colours left as Mapbox draws them.
        "ha-card.mbx.lp-night { --ui: rgba(17,25,46,0.93); --ui2: #1f2c4b; --bd: #33466d; --tx: #e3eaff; --dim: #93a3c9; --acc: #62b6ff; --accTx: #061a30; --sh: 0 6px 18px rgba(0,0,0,.5); }" +
        "ha-card.mbx.lp-dusk { --ui: rgba(46,31,56,0.93); --ui2: #4a3258; --bd: #6d4c72; --tx: #fbeae2; --dim: #cfaab4; --acc: #ffa35a; --accTx: #2b1404; --sh: 0 6px 18px rgba(20,5,20,.5); }" +
        "ha-card.mbx.lp-dawn { --ui: rgba(255,247,245,0.95); --ui2: #f7e8e6; --bd: #e2c8c6; --tx: #3b2a35; --dim: #8b6f7b; --acc: #e0697d; --accTx: #ffffff; --sh: 0 6px 18px rgba(90,40,60,.22); }" +
        "ha-card.mbx.lp-day { --ui: rgba(255,255,255,0.96); --ui2: #eef2f7; --bd: #c8d0dc; --tx: #1d2733; --dim: #637087; --acc: #2f80ed; --accTx: #ffffff; --sh: 0 6px 18px rgba(40,50,80,.22); }" +
        // Every window in the same light: the routes to choose, the « better
        // route » question, the search, the stations — not only the dock.
        "ha-card.mbx .panel, ha-card.mbx .ask { background: var(--ui); color: var(--tx); border-color: var(--bd); }" +
        "ha-card.mbx .panel .ph, ha-card.mbx .panel .list small, ha-card.mbx .panel .note, ha-card.mbx .rpanel .ropt .cost, ha-card.mbx .ask .q div, ha-card.mbx .nav .x { color: var(--dim); }" +
        "ha-card.mbx .panel button, ha-card.mbx .panel input, ha-card.mbx .ask button { background: var(--ui2); border-color: var(--bd); color: var(--tx); } ha-card.mbx .panel button.ic ha-icon { color: var(--tx); }" +
        "ha-card.mbx .panel button.go, ha-card.mbx .ask button.yes { background: var(--acc); border-color: var(--acc); color: var(--accTx); } ha-card.mbx .panel button.igo { background: none; border-color: var(--acc); color: var(--acc); }" +
        "ha-card.mbx .rpanel .ropt.sel, ha-card.mbx .rpanel .seg button.on { border-color: var(--acc); } ha-card.mbx .rpanel .seg button.on { color: var(--acc); } ha-card.mbx .rpanel .ropt .cost strong { color: var(--tx); }" +
        "ha-card.mbx .alttag { background: var(--ui); color: var(--tx); border-color: var(--bd); box-shadow: var(--sh); } ha-card.mbx .tbar b { color: var(--tx); }" +
        // Walking: a trail's profile, the sunset in « Autour ».
        ".pv-x:has(.pf) { max-height: 260px; }" +
        ".pf { display: block; width: 100%; height: 74px; margin: 6px 0 4px; } .pf-k { display: flex; justify-content: space-between; gap: 6px; } .pf-k span { font-size: 11px; color: var(--dim); text-align: center; } .pf-k b { display: block; font-size: 13.5px; color: var(--tx); }" +
        ".pf-a { font-size: 11px; color: var(--dim); margin-top: 4px; } .pf-night { margin-top: 6px; color: #e5534b; font-weight: 600; font-size: 12px; } .pf-day { margin-top: 6px; color: #4f9a3a; font-size: 12px; }" +
        ".ar-sun { position: absolute; left: 12px; top: calc(env(safe-area-inset-top, 0px) + 60px); background: rgba(40,24,6,.8); color: #ffcf7a; border: 1px solid rgba(255,181,71,.5); border-radius: 10px; padding: 4px 9px; font-size: 12.5px; }" +
        // « Souvenirs »: thumbnails on the map, the photo large.
        ".souvmk { width: 46px; height: 46px; border-radius: 9px; border: 2.5px solid #fff; background: #e0784a center / cover; box-shadow: 0 4px 12px rgba(0,0,0,.5); cursor: pointer; }" +
        ".souvview { position: absolute; inset: 0; z-index: 60; background: #05070b; display: flex; flex-direction: column; color: #eef3fb; padding: calc(env(safe-area-inset-top, 0px) + 16px) 0 calc(env(safe-area-inset-bottom, 0px) + 16px); }" +
        ".souvview .sv-img { flex: 1; min-height: 0; display: grid; place-items: center; position: relative; } .souvview img { max-width: 100%; max-height: 100%; object-fit: contain; transition: opacity .25s; }" +
        ".souvview .sv-wait { position: absolute; color: #9fb0c8; font-size: 13px; } .souvview .sv-wait[hidden] { display: none; }" +
        ".souvview .sv-bar { display: flex; align-items: center; gap: 10px; padding: 12px 14px 6px; } .souvview .sv-t { flex: 1; text-align: center; } .souvview .sv-t b { display: block; font-size: 15px; } .souvview .sv-t b::first-letter { text-transform: uppercase; } .souvview .sv-t small { color: #9fb0c8; font-size: 12.5px; }" +
        ".souvview .sv-bar button { width: 44px; height: 44px; border-radius: 50%; border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.08); color: #fff; display: grid; place-items: center; } .souvview .sv-bar button:disabled { opacity: .3; }" +
        ".souvview .sv-a { display: flex; gap: 8px; padding: 8px 14px 0; } .souvview .sv-a button { flex: 1; height: 46px; border-radius: 10px; border: 1px solid rgba(255,255,255,.18); background: rgba(255,255,255,.08); color: #fff; font: inherit; font-size: 14px; display: flex; align-items: center; justify-content: center; gap: 6px; --mdc-icon-size: 20px; }" +
        ".souvview .sv-a .sv-go { background: var(--acc, #2f6fd6); border-color: transparent; }" +
        // The routes offered, on the map.
        ".chmk.bub { display: flex; flex-direction: column; align-items: center; cursor: pointer; filter: drop-shadow(0 3px 8px rgba(0,0,0,.45)); }" +
        ".chmk.bub b { color: #fff; font: 700 15px/1 Barlow, Roboto, sans-serif; padding: 6px 10px 5px; border-radius: 9px 9px 0 0; }" +
        ".chmk.bub small { background: var(--ui, #12161d); color: var(--tx, #e9e4da); font-size: 11.5px; padding: 3px 8px; white-space: nowrap; }" +
        ".chmk.bub i { background: var(--ui, #12161d); color: var(--dim, #8a93a0); font-size: 10.5px; font-style: normal; padding: 0 8px 4px; border-radius: 0 0 9px 9px; white-space: nowrap; }" +
        ".chmk.mk { min-width: 22px; height: 22px; padding: 0 5px; border-radius: 11px; display: grid; place-items: center; font: 700 11px/1 Barlow, Roboto, sans-serif; color: #fff; border: 2px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,.4); }" +
        ".chmk.bub { z-index: 6; } .chmk.fuel { z-index: 4; } .chmk.mk { z-index: 3; } .chmk.cam { z-index: 2; }" +
        ".chmk.bub small.ex { color: var(--dim, #8a93a0); font-size: 10.5px; padding-top: 0; }" +
        ".chmk.cam { min-width: 0; width: 12px; height: 12px; padding: 0; border-width: 2px; background: #e5323b; }" +
        ".chmk.fuel { background: #2b3445; font-size: 11px; height: 24px; border-radius: 12px; padding: 0 7px; } .chmk.fuel.best { background: #25a866; }" +
        ".chmk.toll { background: #d9a441; } .chmk.lez { background: #2e9b5f; } .chmk.ferry { background: #2f6fd6; } .chmk.wx { background: #45526a; font-size: 13px; }" +
        // The parked car.
        ".carmk { cursor: pointer; z-index: 7; display: flex; flex-direction: column; align-items: center; } .carmk i { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50% 50% 50% 6px; transform: rotate(-45deg); background: #2f6fd6; border: 3px solid #fff; box-shadow: 0 4px 12px rgba(0,0,0,.5); }" +
        ".carmk span { margin-top: 4px; font: 700 12px Barlow, Roboto, sans-serif; color: #fff; text-shadow: 0 1px 3px #000, 0 0 6px #000; }" +
        ".carmk i svg { transform: rotate(45deg); }" +
        // « Partir à l'heure » and the car parks at the arrival.
        ".leavechip { position: absolute; left: 12px; right: 12px; top: calc(env(safe-area-inset-top, 0px) + 74px); z-index: 4; display: flex; align-items: center; gap: 10px; padding: 9px 10px 9px 12px; border-radius: 12px; background: var(--ui); border: 1px solid var(--bd); box-shadow: var(--sh); color: var(--tx); --mdc-icon-size: 22px; }" +
        ".leavechip[hidden] { display: none; } .leavechip > ha-icon { color: var(--acc); } .leavechip.urgent { border-color: #e5534b; } .leavechip.urgent > ha-icon { color: #e5534b; }" +
        ".leavechip .lv-t { flex: 1; min-width: 0; } .leavechip b { display: block; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .leavechip small { display: block; font-size: 12px; color: var(--dim); }" +
        ".leavechip .lv-go { flex: none; height: 36px; padding: 0 14px; border-radius: 8px; border: 0; background: var(--acc); color: #fff; font: inherit; font-weight: 600; }" +
        ".leavechip .lv-x, .parkbar .pk-x { flex: none; width: 32px; height: 32px; border-radius: 8px; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); display: grid; place-items: center; --mdc-icon-size: 18px; }" +
        ".parkbar { position: absolute; left: 12px; right: 12px; bottom: 150px; z-index: 4; padding: 10px 12px; border-radius: 12px; background: var(--ui); border: 1px solid var(--bd); box-shadow: var(--sh); color: var(--tx); }" +
        ".parkbar[hidden] { display: none; } .parkbar .pk-h { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; --mdc-icon-size: 20px; } .parkbar .pk-h b { flex: 1; font-size: 14px; } .parkbar .pk-h ha-icon { color: #2f6fd6; }" +
        ".parkbar .pk-r { display: grid; grid-template-columns: 30px 1fr; column-gap: 9px; width: 100%; text-align: left; padding: 7px 0; border: 0; border-top: 1px solid var(--bd); background: none; color: var(--tx); font: inherit; }" +
        ".parkbar .pk-r i { grid-row: span 2; width: 28px; height: 28px; border-radius: 7px; background: #2f6fd6; color: #fff; font: 700 16px/28px Barlow, sans-serif; font-style: normal; text-align: center; }" +
        ".parkbar .pk-r span { font-size: 13.5px; font-weight: 600; } .parkbar .pk-r small { font-size: 12px; color: var(--dim); }" +
        // Me: the arrow in the car, a dot elsewhere (its beam: the way faced).
        ".meblk .medot { display: none; } .meblk.dot > svg { display: none !important; } .meblk.dot .medot { display: block; }" +
        ".medot { position: relative; width: 62px; height: 62px; }" +
        ".medot b { position: absolute; left: 50%; top: 50%; width: 18px; height: 18px; margin: -12px 0 0 -12px; border-radius: 50%; background: #2f8bff; border: 3px solid #fff; box-shadow: 0 1px 6px rgba(0,0,0,.45); }" +
        ".medot .halo { position: absolute; left: 50%; top: 50%; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%; background: rgba(47,139,255,.22); animation: mepulse 2.4s ease-out infinite; }" +
        ".medot .beam { position: absolute; left: 50%; top: 50%; width: 0; height: 0; transform-origin: 0 0; }" +
        ".medot .beam::before { content: ''; position: absolute; left: -26px; top: -46px; width: 52px; height: 46px; background: radial-gradient(52px 46px at 50% 100%, rgba(47,139,255,.55), rgba(47,139,255,0) 75%); clip-path: polygon(50% 100%, 0 0, 100% 0); }" +
        ".meblk.nobeam .beam { display: none; }" +
        "@keyframes mepulse { 0% { transform: scale(.6); opacity: .9; } 100% { transform: scale(1.6); opacity: 0; } }" +
        // The house: a warm mark, glowing while you are there.
        ".homemk { display: flex; flex-direction: column; align-items: center; cursor: pointer; z-index: 8; }" +
        ".homemk .hm-ic { width: 44px; height: 44px; border-radius: 13px; background: #ffb547; border: 3px solid #fff; display: grid; place-items: center; box-shadow: 0 4px 14px rgba(0,0,0,.5); transition: all .4s; }" +
        ".homemk .hm-n { margin-top: 3px; font: 700 12px Barlow, Roboto, sans-serif; color: #fff; text-shadow: 0 1px 3px #000, 0 0 6px #000; }" +
        ".homemk.here .hm-ic { width: 54px; height: 54px; border-radius: 16px; box-shadow: 0 0 0 9px rgba(255,181,71,.25), 0 0 0 20px rgba(255,181,71,.1), 0 0 34px rgba(255,181,71,.8); animation: hmglow 3s ease-in-out infinite; }" +
        ".homemk .hm-t { margin-top: 8px; font: 600 12px Barlow, Roboto, sans-serif; color: #ffd79a; background: rgba(20,14,4,.8); border: 1px solid #ffb547; border-radius: 9px; padding: 2px 8px; white-space: nowrap; }" +
        ".homemk .hm-t:empty { display: none; }" +
        "@keyframes hmglow { 50% { box-shadow: 0 0 0 12px rgba(255,181,71,.2), 0 0 0 26px rgba(255,181,71,.07), 0 0 44px rgba(255,181,71,.9); } }" +
        // « Autour de moi »: the map blurred under the places worth it.
        // The scene muted (Mapbox's faded colours, a dark vignette at the edges):
        // the streets and their names stay readable, Igor's tags stand out.
        "#card.around #map { filter: brightness(.82) contrast(1.05); }" +
        ".arui::before { content: ''; position: absolute; inset: 0; pointer-events: none; background: radial-gradient(ellipse 75% 60% at 50% 55%, rgba(0,0,0,0) 55%, rgba(4,6,12,.72) 100%), linear-gradient(rgba(4,6,12,.55), rgba(4,6,12,0) 22%, rgba(4,6,12,0) 78%, rgba(4,6,12,.6)); }" +
        "#card.around > :not(#map):not(#aroundUI):not(#toast) { visibility: hidden; }" +
        ".arui { position: absolute; inset: 0; z-index: 40; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; font-family: Barlow, 'DejaVu Sans', Roboto, sans-serif; color: #eef3fb; }" +
        ".ar-comp { position: absolute; left: 0; right: 0; top: calc(env(safe-area-inset-top, 0px) + 18px); height: 34px; border-bottom: 1px solid rgba(255,255,255,.22); background: linear-gradient(rgba(6,10,18,.55), rgba(6,10,18,0)); }" +
        ".ar-comp b, .ar-comp i { position: absolute; top: 6px; transform: translateX(-50%); }" +
        ".ar-comp b { font-size: 15px; letter-spacing: 1px; font-weight: 700; color: #d7e2f2; }" +
        ".ar-comp b.n { color: #ffb547; } .ar-comp i { width: 1px; height: 9px; top: 22px; background: rgba(255,255,255,.45); }" +
        ".ar-hd { position: absolute; left: 50%; transform: translateX(-50%); top: calc(env(safe-area-inset-top, 0px) + 56px); font-size: 13px; font-weight: 700; letter-spacing: .5px; color: #ffb547; background: rgba(6,10,18,.6); border-radius: 10px; padding: 2px 9px; }" +
        ".ar-hd::before { content: ''; position: absolute; left: 50%; top: -6px; margin-left: -5px; border: 5px solid transparent; border-top: 0; border-bottom-color: #ffb547; }" +
        ".ar-x { position: absolute; right: 12px; top: calc(env(safe-area-inset-top, 0px) + 60px); width: 42px; height: 42px; border-radius: 50%; border: 1px solid rgba(255,255,255,.2); background: rgba(12,18,30,.75); color: #fff; display: grid; place-items: center; }" +
        ".ar-tags { position: absolute; inset: 0; pointer-events: none; } .ar-tag, .ar-edge { pointer-events: auto; }" +
        ".ar-back { flex: none; display: flex; align-items: center; gap: 5px; font: inherit; font-size: 14px; color: #fff; background: #2f6fd6; border: 0; border-radius: 16px; padding: 7px 12px; --mdc-icon-size: 18px; }" +
        ".ar-x { z-index: 3; }" +
        ".ar-tag { position: absolute; left: 0; top: 0; cursor: pointer; transition: opacity .3s; will-change: transform; }" +
        ".ar-tag .c { display: flex; align-items: center; gap: 8px; max-width: 170px; background: rgba(18,25,40,.92); border: 1px solid rgba(120,150,200,.35); border-radius: 13px; padding: 6px 10px 6px 6px; box-shadow: 0 6px 18px rgba(0,0,0,.45); }" +
        ".ar-tag .c i { flex: none; width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; }" +
        ".ar-tag .c div { min-width: 0; } .ar-tag b { display: block; font-size: 15px; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }" +
        ".ar-tag small { display: block; font-size: 11.5px; color: #a8b6cc; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }" +
        ".ar-tag .st { width: 2px; margin: 0 auto; background: linear-gradient(rgba(255,255,255,.6), rgba(255,255,255,0)); }" +
        ".ar-tag.pin .c { border-color: #ffb547; box-shadow: 0 0 0 2px rgba(255,181,71,.35), 0 6px 18px rgba(0,0,0,.45); }" +
        ".ar-tag.pk .c { background: rgba(14,30,20,.85); border-color: rgba(120,200,140,.4); }" +
        ".ar-edge { position: absolute; top: 46%; max-width: 120px; padding: 6px 9px; border-radius: 11px; border: 1px solid rgba(255,255,255,.18); background: rgba(12,18,30,.78); color: #dbe6f6; font: inherit; font-size: 12px; text-align: left; }" +
        ".ar-edge.pin { border-color: #ffb547; color: #ffd79a; } .ar-edge.l { left: 6px; } .ar-edge.r { right: 6px; text-align: right; } .ar-edge b { font-size: 13px; } .ar-edge small { display: block; color: #9fb0c8; }" +
        ".ar-hint { position: absolute; left: 50%; bottom: 150px; transform: translateX(-50%); background: rgba(0,0,0,.55); padding: 7px 13px; border-radius: 12px; font-size: 13px; transition: opacity .6s; white-space: nowrap; }" +
        ".ar-hint.gone { opacity: 0; }" +
        ".ar-bot { position: absolute; left: 0; right: 0; bottom: 0; padding: 12px 12px calc(env(safe-area-inset-bottom, 0px) + 14px); background: linear-gradient(rgba(6,10,18,0), rgba(6,10,18,.85) 40%); display: flex; gap: 8px; align-items: center; }" +
        ".ar-chips { flex: 1; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; }" +
        ".ar-chips button, .ar-cb { flex: none; font: inherit; font-size: 14px; color: #dbe6f6; background: rgba(30,40,60,.85); border: 1px solid rgba(255,255,255,.14); border-radius: 16px; padding: 7px 12px; }" +
        ".ar-chips button.on { background: #2f6fd6; border-color: #5b95f0; color: #fff; }" +
        ".ar-cb { display: flex; align-items: center; gap: 5px; } .ar-cb.on { background: #8a5a12; border-color: #ffb547; color: #fff; } .ar-cb ha-icon { --mdc-icon-size: 18px; }" +
        // Igor's vignette over a place.
        ".pvig { width: min(340px, calc(100vw - 28px)); background: var(--ui); border: 1px solid var(--bd); border-radius: 8px; box-shadow: var(--sh); color: var(--tx); font-family: 'DejaVu Sans', Roboto, sans-serif; overflow: hidden; cursor: default; }" +
        ".pv-h { display: flex; gap: 11px; align-items: center; padding: 11px 12px; } .pv-h > i { width: 44px; height: 44px; flex: none; border-radius: 6px; background: var(--pc); display: grid; place-items: center; }" +
        ".pv-n { flex: 1; min-width: 0; } .pv-n b { display: block; font-size: 15px; line-height: 1.25; } .pv-n small, .pv-d small { display: block; font-size: 11.5px; color: var(--dim); margin-top: 2px; }" +
        ".pv-d { text-align: right; flex: none; } .pv-d b { font-family: " + MONO + "; font-size: 16px; }" +
        ".pv-c { flex: none; align-self: flex-start; width: 34px; height: 34px; margin: -2px -4px 0 2px; border-radius: 6px; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 18px; }" +
        ".pv-kv { padding: 0 12px; } .pv-kv > div { display: flex; align-items: center; gap: 9px; padding: 6px 0; border-top: 1px solid var(--bd); font-size: 12.5px; --mdc-icon-size: 16px; } .pv-kv ha-icon { color: var(--dim); flex: none; } .pv-kv span { color: var(--dim); width: 70px; flex: none; } .pv-kv b { font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }" +
        ".pv-wait { color: var(--dim); font-size: 12px; padding: 6px 0; border-top: 1px solid var(--bd); }" +
        ".pv-x { margin: 8px 12px 0; padding: 9px 11px; border-radius: 6px; background: var(--ui2); font-size: 12.5px; line-height: 1.45; max-height: 170px; overflow-y: auto; } .pv-x[hidden] { display: none; } .pv-x p { margin: 4px 0; } .pv-x a { color: var(--acc); } .pv-src { font-size: 10.5px; letter-spacing: .06em; color: var(--dim); text-transform: uppercase; }" +
        ".pv-a { display: flex; gap: 6px; padding: 10px 12px 12px; } .pv-a button { flex: 1; min-width: 0; height: 54px; border-radius: 6px; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font: inherit; font-size: 10.5px; cursor: pointer; --mdc-icon-size: 20px; } .pv-a button.on { background: var(--acc); border-color: var(--acc); color: var(--accTx); } .pv-a button[hidden] { display: none; }" +
        ".ptypes { position: absolute; z-index: 6; left: calc(var(--gx, 10px) + env(safe-area-inset-left, 0px)); right: calc(var(--gx, 10px) + env(safe-area-inset-right, 0px)); bottom: calc(84px + var(--sb, 10px)); background: var(--ui); border: 1px solid var(--bd); border-radius: 14px; box-shadow: var(--sh); color: var(--tx); padding: 12px; }" +
        ".ptypes .pt-h { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; } .ptypes .pt-h b { flex: 1; font-weight: 500; font-size: 15px; }" +
        ".ptypes button { font: inherit; color: var(--tx); background: var(--ui2); border: 1px solid var(--bd); border-radius: 10px; cursor: pointer; } .ptypes .pt-all { padding: 8px 12px; font-size: 13px; } .ptypes .pt-x { width: 38px; height: 38px; display: grid; place-items: center; --mdc-icon-size: 20px; }" +
        ".ptypes .pt-g { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .ptypes .pt-g button { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 12px; text-align: left; font-size: 14px; opacity: .55; }" +
        ".ptypes .pt-c { display: grid; gap: 8px; } .ptypes .pt-c button { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 0 12px; text-align: left; font-size: 14px; opacity: .6; --mdc-icon-size: 22px; } .ptypes .pt-c button.on, .ptypes .pt-c button.gpx { opacity: 1; border-color: var(--acc); } .ptypes .pt-c button.gpx { border-style: dashed; } .ptypes .pt-c button.on ha-icon { color: var(--acc); } .ptypes .pt-c small { display: block; font-size: 11.5px; color: var(--dim); margin-top: 2px; }" +
        ".ptypes { max-height: calc(100% - 200px); overflow-y: auto; }" +
        ".ptypes .pt-g button i { width: 14px; height: 14px; border-radius: 50%; background: var(--fc); flex: none; } .ptypes .pt-g button.on { opacity: 1; border-color: var(--fc); }" +
        ".rc-float { position: absolute; z-index: 45; right: calc(16px + env(safe-area-inset-right, 0px)); bottom: calc(16px + env(safe-area-inset-bottom, 0px)); height: 56px; padding: 0 18px; display: flex; align-items: center; gap: 8px; border-radius: 14px; border: 1px solid var(--bd); background: var(--ui); color: var(--tx); font: 500 15px 'Igor Rubik', Rubik, sans-serif; box-shadow: var(--sh); --mdc-icon-size: 24px; } .rc-float[hidden] { display: none; } .rc-float::after { content: 'Recentrer'; }" +
        "#orient ha-icon { transition: transform .2s linear; }" +
        ".pvig.pv-hasph .pv-h { background: linear-gradient(rgba(0,0,0,.15), rgba(0,0,0,.7)), var(--ph) center / cover; min-height: 96px; align-items: flex-end; color: #fff; }" +
        ".pvig.pv-hasph .pv-n small, .pvig.pv-hasph .pv-d small { color: rgba(255,255,255,.8); }" +
        ".pv-r { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; padding: 0 12px 8px; font-size: 12.5px; } .pv-r[hidden] { display: none; } .pv-r i { color: var(--dim); font-style: normal; }" +
        ".pv-star { color: #f2b230; font-size: 15px; } .pv-r small { color: var(--dim); margin-left: -4px; } .pv-open { color: #25a866; font-weight: 600; } .pv-shut { color: #e5534b; font-weight: 600; }" +
        ".pv-w { margin: 8px 12px 0; padding: 9px 11px; border-radius: 6px; background: var(--ui2); font-size: 12.5px; line-height: 1.45; max-height: 150px; overflow-y: auto; } .pv-w[hidden] { display: none; } .pv-w p { margin: 4px 0 6px; }" +
        ".pv-w a { display: inline-block; margin: 0 10px 2px 0; color: var(--acc); font-size: 12px; text-decoration: none; }" +
        ".pv-l { display: flex; gap: 6px; padding: 0 12px 10px; overflow-x: auto; scrollbar-width: none; } .pv-l[hidden] { display: none; }" +
        ".pv-l a { flex: none; display: flex; align-items: center; gap: 5px; height: 32px; padding: 0 10px; border-radius: 16px; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); font-size: 12.5px; text-decoration: none; --mdc-icon-size: 16px; }" +
        ".pv-dep { margin: 0 12px 6px; } .pv-dep[hidden] { display: none; } .pv-dep .dp { display: flex; align-items: center; gap: 8px; padding: 5px 0; border-top: 1px solid var(--bd); font-size: 12.5px; }" +
        ".pv-dep .dp i { flex: none; min-width: 26px; height: 22px; padding: 0 5px; border-radius: 5px; display: grid; place-items: center; font: 700 12px/1 Barlow, Roboto, sans-serif; font-style: normal; }" +
        ".pv-dep .dp span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .pv-dep .dp small { color: var(--dim); }" +
        ".pv-dep .dp b { flex: none; font-family: " + MONO + "; font-size: 13px; } .pv-dep .dp b.rt::before { content: ''; display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: #25a866; margin-right: 5px; vertical-align: 2px; animation: hmglow 2s infinite; }" +
        ".pv-dep .dp em { color: #e5534b; font-style: normal; font-size: 11.5px; } .dp-al { display: flex; gap: 6px; padding: 6px 0; color: #f0a030; font-size: 12px; --mdc-icon-size: 15px; }" +
        ".pv-t { height: 3px; background: var(--ui2); } .pv-t i { display: block; height: 3px; width: 0; background: var(--acc); }" +
        // controls: dock — the phone: a search bar on top, five labelled
        // square buttons along the bottom, the compass and the recentring on
        // the right; everything in the map's own colours.
        ".dbar { display: none; }" +
        ".dock .dbar { position: absolute; z-index: 3; top: calc(10px + env(safe-area-inset-top, 0px)); left: 10px; right: 10px; height: 50px; display: flex; align-items: center; gap: 10px; padding: 0 14px; box-sizing: border-box; border-radius: 6px; background: var(--ui); border: 1px solid var(--bd); color: var(--dim); box-shadow: var(--sh); font-size: 15px; cursor: pointer; --mdc-icon-size: 22px; } .dock .dbar ha-icon { color: var(--acc); }" +
        ".dock .btns { top: auto; bottom: calc(10px + env(safe-area-inset-bottom, 0px)); left: 10px; right: 10px; flex-direction: row; gap: 6px; margin: 0 !important; }" +
        ".dock .btns button { flex: 1; width: auto !important; height: 58px !important; flex-direction: column; display: flex; align-items: center; justify-content: center; gap: 3px; border-radius: 6px; background: var(--ui); border: 1px solid var(--bd); color: var(--tx); box-shadow: var(--sh); --mdc-icon-size: 22px !important; font-size: 10.5px; }" +
        ".dock .btns button::after { content: attr(data-l); } .dock .btns button.on { background: var(--acc); border-color: var(--acc); color: var(--accTx); } .dock .btns button[hidden] { display: none; }" +
        ".dside { display: none; } .dock .dside { position: absolute; z-index: 2; right: 10px; bottom: 125px; display: flex; flex-direction: column; gap: 8px; } .dock.guiding .dside { bottom: 175px; }" +
        ".dock #locate[data-st=live] { color: #fff; background: #2f8bff; border-color: #2f8bff; } .dock #locate[data-st=denied] { color: #e5534b; border-color: #e5534b; } .dock #locate[data-st=off] { color: var(--dim); }" +
        ".dock #locate[data-st=search] ha-icon { animation: locpulse 1.1s ease-in-out infinite; } @keyframes locpulse { 50% { opacity: .3; } }" +
        ".dock .dside button { width: 48px; height: 48px; border-radius: 6px; background: var(--ui); border: 1px solid var(--bd); color: var(--tx); box-shadow: var(--sh); display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 22px; } .dock .dside button[hidden] { display: none; }" +
        ".dock .nav { top: calc(68px + env(safe-area-inset-top, 0px)); left: 10px !important; right: 10px; background: var(--ui); border-color: var(--bd); border-left-color: var(--acc); color: var(--tx); box-shadow: var(--sh); } .dock .nav ha-icon, .dock .nav > .fl { color: var(--acc); } .dock .nav .t { color: var(--dim); }" +
        ".dock .snap { top: calc(130px + env(safe-area-inset-top, 0px)); }" +
        ".dock .jinset { top: calc(150px + env(safe-area-inset-top, 0px)); left: 10px; right: 10px; }" +
        ".dock .side { top: calc(150px + env(safe-area-inset-top, 0px)); }" +
        ".dock .hud.lim { top: auto; right: auto; left: 92px; bottom: 120px; } .dock.guiding .hud.lim { bottom: 170px; }" +
        ".dock .hud.sp { bottom: 115px; } .dock.guiding .hud.sp { bottom: 165px; }" +
        ".dock .street { bottom: 76px; } .dock.guiding .street { bottom: 126px; } .dock.guiding .hud.sp, .dock.guiding .hud.lim { margin-bottom: 0; }" +
        ".dock .toast { bottom: 115px; } .dock.guiding .toast { bottom: 165px; } .dock.withspeed .toast { left: 160px; }" +
        ".dock .eta { bottom: 76px; left: 10px !important; right: 10px; background: var(--ui); border-color: var(--bd); color: var(--tx); box-shadow: var(--sh); } .dock .eta span { border-left-color: var(--bd); color: var(--dim); } .dock .eta span i { color: var(--tx); }" +
        ".dock .speed, .dock .street, .dock .toast { background: var(--ui); border-color: var(--bd); color: var(--tx); box-shadow: var(--sh); }" +
        // The phone's rounded corners: everything kept away from the edges
        // (18 px, plus the system's own insets), the toast never over the buttons.
        ".dock { --gx: 18px; --sb: env(safe-area-inset-bottom, 0px); --st: env(safe-area-inset-top, 0px); }" +
        ".dock .dbar { top: calc(14px + var(--st)); left: calc(var(--gx) + env(safe-area-inset-left, 0px)); right: calc(var(--gx) + env(safe-area-inset-right, 0px)); border-radius: 12px; }" +
        ".dock .btns { bottom: calc(16px + var(--sb)) !important; left: var(--gx) !important; right: var(--gx) !important; } .dock .btns button { border-radius: 12px !important; }" +
        ".dock .nav { top: calc(76px + var(--st)); left: var(--gx) !important; right: var(--gx) !important; border-radius: 12px; }" +
        ".dock .eta { bottom: calc(84px + var(--sb)); left: var(--gx) !important; right: var(--gx) !important; border-radius: 12px; }" +
        ".dock .street { bottom: calc(84px + var(--sb)); } .dock.guiding .street { bottom: calc(138px + var(--sb)); }" +
        ".dock .hud.sp { left: var(--gx); bottom: calc(126px + var(--sb)); } .dock.guiding .hud.sp { bottom: calc(180px + var(--sb)); } .dock .speed { border-radius: 12px; }" +
        ".dock .hud.lim { left: calc(var(--gx) + 84px); bottom: calc(131px + var(--sb)); } .dock.guiding .hud.lim { bottom: calc(185px + var(--sb)); }" +
        ".dock .toast { bottom: calc(126px + var(--sb)) !important; left: var(--gx) !important; right: calc(var(--gx) + 62px) !important; transform: none !important; max-width: none !important; border-radius: 12px; }" +
        ".dock.withspeed .toast { left: calc(var(--gx) + 152px) !important; } .dock.guiding .toast { bottom: calc(180px + var(--sb)) !important; }" +
        ".dock .dside { right: var(--gx); bottom: calc(126px + var(--sb)); } .dock.guiding .dside { bottom: calc(180px + var(--sb)); } .dock .dside button { border-radius: 12px; }" +
        ".dock .snap { top: calc(138px + var(--st)); } .dock .side { top: calc(160px + var(--st)); } .dock .jinset { top: calc(160px + var(--st)); left: var(--gx); right: var(--gx); }" +
        ".dock .mapboxgl-ctrl-top-left { top: calc(70px + var(--st)); left: var(--gx); } .dock.guiding .mapboxgl-ctrl-top-left { top: calc(160px + var(--st)); }" +
        ".dock .mapboxgl-ctrl-top-right { top: calc(70px + var(--st)); right: var(--gx); } .dock.guiding .mapboxgl-ctrl-top-right { top: calc(160px + var(--st)); }" +
        ".dock .igans { left: var(--gx); right: var(--gx); top: calc(140px + var(--st)); border-radius: 12px; }" +
        ".modes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; } .modes button { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 8px 2px; border: 1px solid #22262c; border-radius: var(--igor-radius, 3px); background: #0f1114; color: #a9adb3; font: inherit; font-size: 11px; cursor: pointer; --mdc-icon-size: 22px; } .modes button.on { border-color: #59d0e0; color: #e9fbff; background: #0e2a30; }" +
        ".panel { position: absolute; inset: 0; z-index: 4; background: rgba(7,8,10,0.96); color: #e9e4da; font-family: " + MONO + "; display: flex; flex-direction: column; gap: 10px; padding: 14px; box-sizing: border-box; overflow-y: auto; }" +
        ".panel .ph { display: flex; justify-content: space-between; align-items: center; color: #878c95; letter-spacing: 0.14em; text-transform: uppercase; font-size: 12px; }" +
        ".panel form { display: flex; gap: 8px; } .panel input { flex: 1; min-width: 0; font: inherit; font-size: 17px; padding: 12px; border-radius: var(--igor-radius, 3px); border: 1px solid #22262c; background: #0d1014; color: #e9e4da; }" +
        ".panel button { font: inherit; font-size: 15px; padding: 12px 16px; border-radius: var(--igor-radius, 3px); border: 1px solid #22262c; background: #12171c; color: #e9e4da; cursor: pointer; text-align: left;" +
        " display: flex; align-items: center; gap: 12px; --mdc-icon-size: 24px; min-height: 52px; } .panel button ha-icon { color: #59d0e0; flex: none; } .panel button > div { min-width: 0; }" +
        ".panel button[hidden] { display: none; }" +
        ".panel button.ic { width: 48px; height: 48px; min-height: 0; padding: 0; justify-content: center; } .panel button.ic ha-icon { color: #e9e4da; }" +
        ".panel button.go ha-icon, .panel button.stop ha-icon { color: inherit; } .panel button.go, .panel button.stop { justify-content: center; }" +
        ".panel button.go { background: #59d0e0; color: #07080a; border-color: #59d0e0; text-align: center; } .panel button.stop { border-color: #e5323b; color: #e5323b; text-align: center; }" +
        ".panel .list { display: grid; gap: 8px; } .panel .list small { display: block; color: #878c95; font-size: 12px; margin-top: 3px; } .panel .note { color: #878c95; font-size: 13px; }" +
        ".panel .row2 { display: flex; gap: 8px; } .panel .row2 > button:first-child { flex: 1; min-width: 0; }" +
        ".panel .row2 .via { flex: none; width: 52px; min-height: 0; padding: 0; justify-content: center; } .panel .row2 .via ha-icon { color: #d9a441; }" +
        ".trow { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid #22262c; border-radius: var(--igor-radius, 3px); background: rgba(18,23,28,0.8); }" +
        ".trow > ha-icon { color: #e5323b; flex: none; --mdc-icon-size: 24px; } .trow.via > ha-icon { color: #d9a441; }" +
        ".trow .tt { flex: 1; min-width: 0; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }" +
        ".trow .tt small { display: block; color: #878c95; font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; margin-top: 2px; }" +
        ".trow .del { flex: none; width: 36px; height: 36px; min-height: 0; padding: 0; border-radius: var(--igor-radius, 3px); border: 1px solid #22262c; background: #12171c; color: #878c95; cursor: pointer; display: grid; place-items: center; --mdc-icon-size: 20px; }" +
        ".trow .tat { flex: none; margin-left: auto; font-family: 'Chakra Petch', " + MONO + "; font-size: 16px; font-weight: 500; color: #e9e4da; }" +
        ".trow .tat.fin { font-family: " + MONO + "; font-size: 11px; font-weight: 400; color: #878c95; text-transform: uppercase; letter-spacing: 0.08em; }" +
        // The junction view over the map, under the guidance panel: only while guided and following the car.
        ".jinset { position: absolute; z-index: 2; left: 64px; right: 142px; top: 96px; height: 34%; max-height: 300px; border-radius: var(--igor-radius, 3px); overflow: hidden; border: 1px solid #22262c; box-shadow: 0 10px 28px rgba(0,0,0,.55); background: #11161c; transition: opacity .25s; } .jinset svg { display: block; width: 100%; height: 100%; } .portrait .jinset { right: 10px; left: 10px; top: 88px; height: 28%; }" +
        ".alttag { display: flex; gap: 10px; align-items: center; --mdc-icon-size: 17px; } .alttag span { display: inline-flex; align-items: center; gap: 3px; } .alttag { padding: 4px 11px; border-radius: 14px; background: rgba(7,8,10,0.92); border: 1px solid #3d454e; color: #878c95; font-family: " + MONO + "; font-size: 14px; font-weight: 600; cursor: pointer; white-space: nowrap; }" +
        ".alttag.win { color: #5cc28f; border-color: #5cc28f; } .alttag.lose { color: #f08c1a; border-color: #f08c1a; }" +
        ".eur { color: #e0a33a; font-weight: 700; margin-right: 6px; }" +
        ".lez { color: #e5323b; border: 1px solid #e5323b; border-radius: 3px; font-size: 11px; font-weight: 700; padding: 0 3px; margin-right: 6px; }" +
        // The map's own colours (indigo by night, light by day), as the vignettes.
        ".mappick { display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: 8px; background: var(--ui); border: 1px solid var(--bd); box-shadow: var(--sh); color: var(--tx); font-family: 'DejaVu Sans', Roboto, sans-serif; min-width: 220px; }" +
        ".mappick .mp-head { display: flex; align-items: center; gap: 6px; }" +
        ".mappick button { font: inherit; font-size: 14px; padding: 11px 12px; border-radius: 6px; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); cursor: pointer; display: flex; align-items: center; gap: 10px; --mdc-icon-size: 20px; white-space: nowrap; } .mappick button ha-icon { color: var(--acc); flex: none; }" +
        ".mappick > button:first-of-type { background: var(--acc); border-color: var(--acc); color: var(--accTx); } .mappick > button:first-of-type ha-icon { color: var(--accTx); }" +
        ".mappick .mp-name { color: var(--tx); font-size: 14px; font-weight: 600; flex: 1; min-width: 0; padding: 2px 0 0 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }" +
        ".mappick .mp-ref { flex: none; font-size: 12px; font-weight: 600; padding: 2px 7px; border-radius: 4px; background: #ffffff; color: #3a3f4a; border: 1px solid #c9ced8; } .mappick .mp-ref.red { background: #c8102e; color: #fff; border-color: #c8102e; } .mappick .mp-ref.yel { background: #f2c200; color: #2a2400; border-color: #d6aa00; }" +
        ".mappick .mp-x { flex: none; margin-left: auto; width: 34px; height: 34px; min-height: 0; padding: 0; justify-content: center; border: 1px solid var(--bd); background: var(--ui2); color: var(--tx); --mdc-icon-size: 18px; } .mappick .mp-x ha-icon { color: var(--tx); }" +
        ".poisheet .ps-table th { color: var(--dim); text-align: left; padding-right: 10px; font-weight: 400; } .poisheet .ps-table td { color: var(--tx); }" +
        ".poisheet { max-width: 320px; }\n" +
        ".poisheet .ps-body { padding: 10px 12px; display: grid; gap: 8px; max-height: 46vh; overflow-y: auto; }\n" +
        ".ps-table { border-collapse: collapse; width: 100%; font-size: 13px; }\n" +
        ".ps-table th { text-align: left; color: #878c95; font-weight: normal; padding: 2px 10px 2px 0; vertical-align: top; white-space: nowrap; }\n" +
        ".ps-table td { color: #e9e4da; padding: 2px 0; word-break: break-word; }\n" +
        ".ps-wiki { font-size: 13px; color: #c9d4de; border-top: 1px solid #22262c; padding-top: 8px; }\n" +
        ".ps-wiki p { margin: 4px 0 0; line-height: 1.45; }\n" +
        ".ps-link { display: inline-flex; align-items: center; gap: 6px; color: #59d0e0; font-size: 13px; text-decoration: none; }\n" +
        ".ps-link:hover { text-decoration: underline; }\n" +
        ".ps-loading { color: #878c95; font-size: 13px; }" +
        // The map carries `no-swipe`: a finger dragging it moves the map,
        // never the dashboard's page (the swipe-between-tabs module above
        // reads this very class).
        "\n" + GPS_THEME_CSS + '</style><ha-card id="card"><div id="map" class="no-swipe"></div><div class="msg" id="msg">Chargement de la carte…</div>' +
        '<div class="btns"><button id="locate" data-l="Ma position" title="Ma position" hidden><ha-icon icon="mdi:crosshairs"></ha-icon></button><button id="recenter" data-l="Recentrer" title="Recentrer" hidden><ha-icon icon="mdi:crosshairs-gps"></ha-icon></button>' +
        '<button id="orient" data-l="Nord" title="Orientation"><ha-icon icon="mdi:navigation-variant"></ha-icon></button>' +
        '<button id="dest" data-l="Étape" title="Destination"><ha-icon icon="mdi:flag-checkered"></ha-icon></button>' +
        '<button id="fuel" data-l="Stations" title="Stations-service"><ha-icon icon="mdi:gas-station"></ha-icon></button>' +
        '<button id="voice" data-l="Voix" title="Voix du guidage"><ha-icon icon="mdi:volume-high"></ha-icon></button>' +
        '<button id="overview" data-l="Itinéraires" title="Choisir l’itinéraire" hidden><ha-icon icon="mdi:map-search"></ha-icon></button>' +
        '<button id="places" data-l="Lieux" title="Lieux" hidden><ha-icon icon="mdi:map-marker-outline"></ha-icon></button>' +
        '<button id="hike" data-l="Rando" title="Randonnée"><ha-icon icon="mdi:hiking"></ha-icon></button>' +
        '<button id="around" data-l="Autour" title="Autour de moi" hidden><ha-icon icon="mdi:binoculars"></ha-icon></button>' +
        '<button id="layers" data-l="Calques" title="Calques"><ha-icon icon="mdi:layers-outline"></ha-icon></button>' +
        '<button id="full" data-l="Plein écran" title="Plein écran"><ha-icon icon="mdi:fullscreen"></ha-icon></button></div>' +
        '<div class="dbar" id="dbar"><ha-icon icon="mdi:magnify"></ha-icon><span>Où allez-vous ?</span><button type="button" class="dmic" id="dmic" title="Parler à Igor">' + gpsEye(22) + '</button></div><div class="dside" id="dside"></div>' +
        '<div class="igans" id="igans" hidden></div>' +
        '<div class="jinset" id="jinset" hidden></div><div class="nav" id="nav" hidden><span id="navIcon" class="fl"></span><div style="min-width:0"><div class="d" id="navD"></div><div class="t" id="navT"></div><div class="x" id="navX" hidden></div><div class="l" id="navL" hidden></div></div></div>' +
        '<div class="glow" id="glow" hidden></div>' +
        '<div class="side"><div class="alert" id="alert" hidden><ha-icon id="alIcon" icon="mdi:cctv"></ha-icon><div id="alS"></div><b id="alT"></b><div class="bar2"><i id="alBar"></i></div></div>' +
        '<div class="tbar" id="tbar" hidden><span class="top" id="tbTop"></span><div class="tk" id="tbTrack"></div><b id="tbMain"></b><span id="tbSub"></span></div></div>' +
        '<div class="street" id="street" hidden></div>' +
        '<div class="toast" id="toast" hidden></div>' +
        '<div class="ask" id="ask" hidden><ha-icon icon="mdi:road-variant"></ha-icon><div class="q"><b>Route fermée sur votre itinéraire</b><div id="askS"></div></div><div class="bt"><button class="yes" id="askYes">Éviter</button><button id="askNo">Ignorer</button></div></div>' +
        '<div class="panel rpanel" id="rpanel" hidden><div class="ph"><span id="rtitle">itinéraires</span><button id="rclose" class="ic" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="list" id="rlist"></div><div class="seg" id="rchips"></div></div>' +
        '<div class="panel fpanel" id="fpanel" hidden><div class="ph"><span>stations-service</span><button id="fclose" class="ic" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="list" id="flist"></div></div>' +
        '<div class="lpanel" id="lpanel" hidden></div>' +
        '<div class="panel hpanel" id="hpanel" hidden><div class="ph"><span>mes tracés gpx</span><button id="hclose" class="ic" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
        '<button type="button" class="hrow" id="htrails"><ha-icon icon="mdi:map-marker-path"></ha-icon><div><b>Sentiers balisés</b><small>GR, GRP, PR et chemins locaux d\'OpenStreetMap, en tracés aux couleurs de leur balisage ; un toucher : leur fiche</small></div><span class="hsw">non</span></button>' +
        '<label class="hrow hfile"><ha-icon icon="mdi:file-upload-outline"></ha-icon><div><b>Importer un tracé GPX</b><small>gardé sur ce téléphone · affiché en orange</small></div><input type="file" id="hgpx" accept=".gpx,application/gpx+xml,application/xml,text/xml" hidden></label>' +
        '<div class="list" id="hlist"></div></div>' +
        '<div class="pprice" id="pprice" hidden><div class="pp-card"><div class="pph"><span id="ppName"></span><button id="ppClose" class="ic" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div><div class="pp-addr" id="ppAddr"></div><div class="pp-list" id="ppList"></div></div></div>' +
        '<div class="eta" id="eta" hidden></div>' +
        '<div class="panel" id="panel" hidden><div class="ph"><span>destination</span><button id="pclose" class="ic" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
        '<div class="list" id="ptrip" hidden></div>' +
        '<div class="modes" id="pmodes"><button type="button" data-m="car"><ha-icon icon="mdi:car"></ha-icon><span>Voiture</span></button><button type="button" data-m="transit"><ha-icon icon="mdi:bus"></ha-icon><span>Transports</span></button><button type="button" data-m="pedestrian"><ha-icon icon="mdi:walk"></ha-icon><span>À pied</span></button><button type="button" data-m="bicycle"><ha-icon icon="mdi:bike"></ha-icon><span>Vélo</span></button></div>' +
        '<form id="pform"><input id="pq" type="text" enterkeyhint="search" placeholder="Adresse, ville, lieu…" autocomplete="off"><button class="go" type="submit"><ha-icon icon="mdi:magnify"></ha-icon><span>Chercher</span></button><button class="igo" type="button" id="pigor" title="Demander à Igor">' + gpsEye(20) + '<span>Igor</span></button></form>' +
        '<div class="list" id="plist"></div><div class="list" id="pfav"></div><div class="list" id="phist" hidden></div><button class="stop" id="pstop" hidden><ha-icon icon="mdi:close-octagon-outline"></ha-icon><span>Arrêter le guidage</span></button></div>' +
        '<div class="hud sp"><div class="speed" id="speed"><b>0</b><span>km/h</span></div></div>' +
        '<div class="hud lim"><div class="sign" id="limit" hidden>' + GPS_SIGN + "</div></div>" +
        '<div class="snap" id="snapEl"></div></ha-card>');
      var $ = (id) => this.root.getElementById(id);
      this.$ = $;
      // display_only: a second screen (the phone under the head unit) — the
      // map and nothing else: no button, no banner, no sign. The finger still
      // works on the map itself: a place tapped (go there, a stop), a
      // station's prices, the choice between routes. The rest is driven from
      // the head unit (the shared destination) and said there (voice_to).
      if (this.config.display_only) {
        var dsp = document.createElement("style");
        dsp.textContent = ".btns,.nav,.glow,.side,.street,.toast,.ask,.panel:not(.rpanel),.lpanel,.eta,.hud,.snap,.maplibregl-ctrl-bottom-right,.maplibregl-ctrl-bottom-left { display: none !important; }" +
          // The whole screen, edge to edge — under the camera's notch too:
          // Home Assistant keeps that strip empty (its safe area), the map
          // is laid over the page instead, from corner to corner.
          " #card { position: fixed !important; inset: 0 !important; width: auto !important; height: auto !important; z-index: 40 !important; border-radius: 0 !important; margin: 0 !important; }";
        // The routes chosen on the head unit (publish_routes): their panel is not shown on the phone.
        if (this.config.publish_routes) dsp.textContent += " .rpanel { display: none !important; }";
        this.root.appendChild(dsp);
        // The one button of the remote screen: the map moved by hand → back to the car.
        var rc = $("recenter"); rc.classList.add("rc-float"); $("card").appendChild(rc);
      }
      var mlCss = this.root.querySelector("link[data-ml-css]");
      if (mlCss) mlCss.addEventListener("error", function () { if (mlCss.href.indexOf(GPS_MAPLIBRE_CDN) < 0) mlCss.href = GPS_MAPLIBRE_CDN + ".css"; });
      $("card").classList.toggle("noattr", !!this.config.hide_attribution);
      $("card").classList.toggle("withspeed", this.config.show_speed !== false);
      $("card").classList.toggle("withattr", !this.config.hide_attribution);
      $("dest").addEventListener("click", () => this.openPanel());
      // The fuel, Waze's way: a touch, the stations around, each with its
      // gazole price and its detour; a touch on one, and the car goes.
      $("fuel").addEventListener("click", () => this.openFuel());
      $("fclose").addEventListener("click", () => { $("fpanel").hidden = true; this.closeFuelPrices(); });
      $("ppClose").addEventListener("click", (ev) => { ev.stopPropagation(); this.closeFuelPrices(); });
      $("pprice").addEventListener("click", (ev) => { if (ev.target === this.$("pprice")) this.closeFuelPrices(); });
      // The voice, three ways, a touch to change: everything (each turn, as a
      // navigator), the warnings only (cameras, jams, detours), nothing. Kept
      // by Home Assistant for this user (and by the screen, to know it at once).
      var MODES = ["all", "alerts", "off"], LABEL = { all: "Voix : tout", alerts: "Voix : alertes seulement", off: "Voix coupée" };
      var ICON = { all: "mdi:volume-high", alerts: "mdi:bell-ring-outline", off: "mdi:volume-off" };
      try { var sv = window.localStorage.getItem("igor-gps-voice"); this.voiceMode = sv === "on" ? "all" : MODES.indexOf(sv) >= 0 ? sv : "all"; } catch (e) { this.voiceMode = "all"; }
      var showVoice = () => {
        $("voice").hidden = this.config.voice === false;
        $("voice").firstElementChild.setAttribute("icon", ICON[this.voiceMode]);
        $("voice").title = LABEL[this.voiceMode];
      };
      this.showVoice = showVoice;
      showVoice();
      $("voice").addEventListener("click", () => {
        this.voiceMode = MODES[(MODES.indexOf(this.voiceMode) + 1) % MODES.length];
        try { window.localStorage.setItem("igor-gps-voice", this.voiceMode); } catch (e) { /* no storage */ }
        if (this._hass && this._hass.callWS) this._hass.callWS({ type: "frontend/set_user_data", key: "igor-gps-voice", value: this.voiceMode }).catch(() => {});
        if (this.voiceMode === "off") this.hush();
        showVoice();
        // « Essayer la voix » : la phrase est dite ; si rien ne peut parler ici, l'écran dit pourquoi.
        if (this.voiceMode === "off") this.toast(LABEL[this.voiceMode], 2500);
        else {
          this.toast(LABEL[this.voiceMode], 6000, { label: "Essayer la voix", run: () => this.say("Voici la voix du guidage d'Igor.", "alert", false, true) });
          this.say(this.voiceMode === "all" ? "Guidage vocal complet" : "Alertes seulement", "alert", false, true);
        }
      });
      // A browser plays no sound before the screen was touched once: the
      // first touch anywhere opens the sound for the whole drive.
      var unlock = () => {
        try { var a = this.audio || (this.audio = new Audio()); a.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA="; var pr = a.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* no audio */ }
        document.removeEventListener("pointerdown", unlock, true);
      };
      document.addEventListener("pointerdown", unlock, true);
      $("overview").addEventListener("click", () => this.overview());
      $("full").addEventListener("click", () => this.setFull(!this.full));
      // fullscreen_button: false — the car's dashboard is the map already.
      if (this.config.fullscreen_button === false) $("full").hidden = true;
      // The GPS opens full, always: no « bigger / smaller » button any more
      // (a card shown small in a dashboard, `compact`, still opens on a touch).
      if (!this.config.compact && this.config.fullscreen_button !== true) { $("full").hidden = true; requestAnimationFrame(() => { if (!this.full) this.setFull(true); }); }
      $("card").classList.toggle("rail", this.config.controls === "rail");
      this.poiOff = Object.keys(GPS_PLACE_FAM).every((f) => this.famOffSet()[f]);
      // The head unit's rail has no room for walking (a phone's business).
      if (this.config.controls === "rail") $("hike").hidden = true;
      // controls: dock — the phone's layout (search on top, dock at the bottom).
      if (this.config.controls === "dock" && !this.config.display_only) {
        $("card").classList.add("dock");
        $("dside").appendChild($("orient")); $("dside").appendChild($("recenter")); $("dside").appendChild($("locate"));
        try { this.siteFullButton(); } catch (e) { /* sans bouton */ }
        $("locate").hidden = false;
        $("dest").hidden = true; $("full").hidden = true; $("places").hidden = false;
        $("layers").setAttribute("data-l", "Calques");
        $("overview").setAttribute("data-l", "Itinéraire");
        $("dbar").addEventListener("click", () => $("dest").click());
        $("places").classList.toggle("on", !this.poiOff);
        $("hike").hidden = true; $("htrails").hidden = true;
        $("fuel").hidden = true;  // shown while a car route runs (dockButtons)
        $("around").hidden = false;
      }
      $("around").addEventListener("click", () => this.aroundOn());
      // Walking: the marked trails (a layer), and the GPX tracks kept on this screen.
      // The marked trails: a layer turned on by hand (« Rando », or « Lieux » → Calques).
      try { this.trailsOn = localStorage.getItem("igor-trails") === "1"; } catch (e) { this.trailsOn = false; }
      var drawHike = () => { var sw = $("htrails").querySelector(".hsw"); sw.classList.toggle("on", !!this.trailsOn); sw.textContent = this.trailsOn ? "oui" : "non"; $("hike").classList.toggle("on", !!this.trailsOn || !!(this.gpxList() || []).length); this.gpxListDraw(); };
      $("hike").addEventListener("click", () => { ["panel", "rpanel", "fpanel"].forEach((id) => { $(id).hidden = true; }); $("hpanel").hidden = false; drawHike(); });
      $("hclose").addEventListener("click", () => { $("hpanel").hidden = true; });
      $("htrails").addEventListener("click", () => {
        this.trailsOn = !this.trailsOn;
        try { localStorage.setItem("igor-trails", this.trailsOn ? "1" : "0"); } catch (e) { /* this time only */ }
        this.hikeLayers(this.map); drawHike();
      });
      $("hgpx").addEventListener("change", (ev) => {
        var inp = $("hgpx"), f = inp.files && inp.files[0];
        if (!f) return;
        var rd = new FileReader();
        rd.onload = () => {
          var t = gpsGpxParse(String(rd.result || ""), f.name);
          inp.value = "";
          if (!t) { this.toast("Ce fichier ne contient aucun tracé GPX lisible", 5000); return; }
          var list = this.gpxList().filter((x) => x.name !== t.name).concat([t]).slice(-8);
          this.gpxSave(list); this.hikeLayers(this.map); drawHike();
          this.gpxShow(t); $("hpanel").hidden = true;
          this.toast("Tracé « " + t.name + " » · " + gpsMetres(t.km * 1000) + (t.up ? " · D+ " + Math.round(t.up) + " m" : ""), 6000);
        };
        rd.readAsText(f);
      });
      this.hikeRedraw = drawHike;
      // « Lieux »: which kinds of places are shown (Mapbox's, or Igor's pins).
      $("places").addEventListener("click", () => this.placesSheet());
      // The guidance column (igor-guide-card) asks: the destination panel,
      // a favourite, the end of the guidance.
      this.onCmd = (ev) => {
        var c = (ev && ev.detail) || {};
        if (!this.map || !this._hass) return;
        if (c.cmd === "search") { this.openPanel(); setTimeout(() => { var q = this.$("pq"); if (q) q.focus(); }, 50); }
        else if (c.cmd === "stop") this.setDestination(null, true);
        else if (c.cmd === "fav") {
          var f = (this.config.favorites || [{ name: "Maison", zone: "zone.home" }])[Number(c.index) || 0];
          var ent = f && (f.zone || f.entity), st = ent && this._hass.states[ent], at = null;
          if (st && st.attributes.latitude != null) at = { lat: Number(st.attributes.latitude), lon: Number(st.attributes.longitude) };
          else if (f && Array.isArray(f.location)) at = { lat: Number(f.location[0]), lon: Number(f.location[1]) };
          if (at) { this.chooseNext = true; this.setDestination({ lat: at.lat, lon: at.lon, name: f.name || ent }, true); }
        }
      };
      window.addEventListener("igor-gps-cmd", this.onCmd);
      $("layers").addEventListener("click", () => this.openLayers());
      if (this.config.settings) { var lyb = $("layers"); lyb.dataset.l = "Carte"; lyb.title = "Réglages de la carte"; var lyi = lyb.querySelector("ha-icon"); if (lyi) lyi.setAttribute("icon", "mdi:map-legend"); }
      $("pclose").addEventListener("click", () => { $("panel").hidden = true; });
      // How one travels: by car (the whole guidance), public transport, on
      // foot or by bike (no radars, no limits, no snapping onto the roads, no
      // OBD speed, nothing sent to the head unit). Kept on this screen.
      if (!this.travelMode) { try { this.travelMode = localStorage.getItem("igor-travel-mode") || "car"; } catch (e) { this.travelMode = "car"; } }
      if (["car", "transit", "pedestrian", "bicycle"].indexOf(this.travelMode) < 0) this.travelMode = "car";
      var drawModes = () => $("pmodes").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.m === this.travelMode));
      drawModes();
      $("pmodes").addEventListener("click", (ev) => {
        var b = ev.target.closest && ev.target.closest("button[data-m]");
        if (!b || b.dataset.m === this.travelMode) return;
        this.travelMode = b.dataset.m;
        try { localStorage.setItem("igor-travel-mode", this.travelMode); } catch (e) { /* this time only */ }
        drawModes();
        try { this.overlays(); } catch (e) { /* at the next fix */ }
        // A trip under way: computed again the new way.
        if (this.dest) { this.chooseNext = true; this.alts = []; this.routeAt = 0; this.routeTo(); }
      });
      // Closed without choosing: a trip under way stays as it was; only a
      // trip asked for and not yet on the road (no route yet) is dropped.
      $("rclose").addEventListener("click", () => { clearTimeout(this.pickTimer); $("rpanel").hidden = true; if (!this.route) this.setDestination(null, true); });
      this.loadLayers();
      $("askYes").addEventListener("click", () => this.answerClosure(true));
      $("askNo").addEventListener("click", () => this.answerClosure(false));
      $("pstop").addEventListener("click", () => { this.setDestination(null, true); $("panel").hidden = true; });
      $("pform").addEventListener("submit", (ev) => { ev.preventDefault(); clearTimeout(this.typeTimer); this.search($("pq").value); });
      // Ask Igor (the words typed, or said into the bar's microphone).
      $("pigor").addEventListener("click", () => { var q = $("pq").value.trim(); if (!q) { $("pq").placeholder = "Demandez à Igor : un resto ouvert, un beau point de vue…"; $("pq").focus(); return; } $("panel").hidden = true; this.askIgor(q); });
      $("dmic").addEventListener("click", (ev) => { ev.stopPropagation(); this.listenIgor(); });
      // With TomTom's search (a key in Igor's options): results as one types,
      // once the typing pauses (OpenStreetMap's free search forbids that).
      $("pq").addEventListener("input", () => {
        clearTimeout(this.typeTimer);
        var v = $("pq").value.trim();
        if ((this.searchLive || this.trafficOn()) && v.length >= 3) this.typeTimer = setTimeout(() => this.search(v, true), 600);
      });
      $("recenter").addEventListener("click", () => { this.pitchHold = null; this.setFollow(true); });
      $("locate").addEventListener("click", () => this.locateNow());
      // « Nord »: a compass that turns with the map. A touch: north up; another: the road ahead again.
      $("orient").firstElementChild.setAttribute("icon", "mdi:compass-outline");
      $("orient").setAttribute("data-l", "Nord");
      $("orient").addEventListener("click", () => {
        var northNow = !this.headingUp && this.map && Math.abs(this.map.getBearing()) < 1;
        this.headingUp = !!northNow;
        // Turned to the north: the tilt stays as it is (seen from above stays
        // above) until « Recentrer », or a zoom out to the flat map and back.
        if (!this.headingUp && this.map) { this.pitchHold = this.map.getPitch(); this.map.easeTo({ bearing: 0, duration: 400 }); }
        else this.pitchHold = null;
        this.toast(this.headingUp ? "Carte dans le sens de la route" : "Carte orientée au nord", 2000);
      });
      this.follow = true;
      this.trail = [];
      this.driven = [];
      this.heading = 0;
      this.shown = 0;
    }
    // The finger moves the map (drag, pinch): the map stops following, a
    // button brings the car back, and it comes back by itself `follow_pause`
    // seconds after the last touch.
    setFollow(on, pause) {
      this.follow = on;
      this.viewKey = null;
      clearTimeout(this.resume);
      this.$("recenter").hidden = on;
      var secs = pause || Number(this.config.follow_pause);
      if (!on && secs > 0) this.resume = setTimeout(() => this.setFollow(true), secs * 1000);
    }
    // The card over everything (the bar, the neighbours), and back: its own
    // panels and toasts are its children, they ride along; the map refits
    // itself through the observer watching its container.
    setFull(on) {
      // Full, the card covers the screen; the wall's own bar (the hour, the
      // date) keeps its place above — the card starts where the bar ends.
      // The fixed one is the ha-card inside, not the host: the inline top
      // that beats the inset's must stand on it, or the bar stays covered.
      var card = this.$("card");
      try {
        var root = this.getRootNode && this.getRootNode();
        var tk = root && root.querySelector && root.querySelector(".ticker");
        card.style.top = on && tk ? Math.max(0, tk.getBoundingClientRect().bottom) + "px" : "";
      } catch (e) { card.style.top = ""; }
      this.full = !!on;
      card.classList.toggle("full", this.full);
      // A card set without a speed box still shows it when it takes the whole
      // screen (the car's dashboard reads the OBD speed only in fullscreen);
      // the eta bar steps aside to leave it room.
      this.$("card").classList.toggle("withspeed", this.config.show_speed !== false || this.full);
      this.$("card").classList.toggle("rail", this.config.controls === "rail");
      // Now, not at the next position read: parked, the fixes are rare and the
      // box would stay hidden until the car moves.
      this.$("speed").hidden = this.config.show_speed === false && !this.full;
      this.$("full").firstElementChild.setAttribute("icon", this.full ? "mdi:fullscreen-exit" : "mdi:fullscreen");
      this.$("full").title = this.full ? "Réduire" : "Plein écran";
    }
    styleUrl() {
      // Igor's spare map (OpenStreetMap, France, served by Home Assistant):
      // when TomTom does not answer, or when chosen in the settings.
      if (this.spareOn) { var o = window.location.origin; this.spareTheme = this.spareTheme || this.spareThemeNow(); var LB = this.look || {}; return o + this.nivesUrl("spare/style.json?ff=") + (window.maplibregl && window.maplibregl.Map && window.maplibregl.Map.prototype.setFontFaces ? 1 : 0) + "&t=" + this.spareTheme + "&b3=" + (LB.b3 == null || Number(LB.b3) ? 1 : 0) + "&bo=" + ((Number(LB.bo) || 90) / 100) + "&o=" + encodeURIComponent(o); }
      if (this.config.style) return this.config.style;
      // The CARTO dark PNG tiles online by default (cached by the browser):
      // the same images the offline basemap would serve, so the same drawing
      // cost — 0.38.98 made the local copy the only one, and the map stayed
      // black for as long as the server had not downloaded the whole region.
      // The local copy is used when it is complete (car_map_update raster: true).
      var os0 = this.config.offline_style;
      if (!os0 && !(this.offlineInfo && this.offlineInfo.raster_ready)) return this.onlineStyle();
      // Offline only, no online mode left: the local raster basemap by default
      // (pre-rendered CARTO dark PNGs served by HA — pixel-identical to the old
      // online CARTO dark, zero vector decode on the head unit, like Waze).
      // "full" = vector PMTiles, "lite" = vector roads+water only. While the
      // download runs the raster tiles are missing: the map stays black and
      // fills in as the tiles land.
      var os = this.config.offline_style;
      if (os === "full") return window.location.origin + this.nivesUrl("offline/style.json");
      if (os === "lite") return window.location.origin + this.nivesUrl("offline/style-lite.json");
      return window.location.origin + this.nivesUrl("offline/style-raster.json");
    }
    // `tiles:` (card option) — your own raster basemap, e.g. CARTO Dark Matter
    // or Stadia with your key in the URL: "https://…/{z}/{x}/{y}.png?api_key=…".
    // The key stays in your dashboard, never in Igor. Labels are in those
    // tiles already, so Esri's label layer goes away. `tiles_maxzoom` (20).
    // The 3D map's finish: TomTom's own points of interest hidden (Igor draws
    // its own — prices, radars — no doubles), and the buildings raised from
    // their footprints with whatever height the tiles carry (else ~3 floors).
    // The SDK's buildings, clean as in TomTom's own navigation: plain walls
    // (no windows), a little see-through so the streets behind them show.
    // « Teinte de la nuit »: bleu — the ground, water and parks of the night
    // style moved towards a navy blue (as TomTom's demo); gris — the style's own.
    // The map's own buildings (those left when Igor's 3D is off) in the
    // colour of the « Couleurs de la carte la nuit » chosen, else the style's.
    baseBuildings(map) {
      if (this.spareOn) return;  // the spare map carries its own colours
      var keep = this.buildKept || (this.buildKept = {});
      (map.getStyle().layers || []).forEach((l) => {
        if (l["source-layer"] !== "buildings" || l.type !== "fill-extrusion") return;
        if (!(l.id in keep)) keep[l.id] = map.getPaintProperty(l.id, "fill-extrusion-color");
        var c = this.tintBuild || keep[l.id];
        try { if (c != null) map.setPaintProperty(l.id, "fill-extrusion-color", c); if (this.tintBuild) map.setPaintProperty(l.id, "fill-extrusion-vertical-gradient", true); } catch (e) { /* as it was */ }
      });
    }
    tintLook(map, L) {
      if (this.spareOn) return;  // the spare map is drawn in Igor's colours already
      // TomTom's map: its own theming (StylingFoundationsModule.setMapColors)
      // recolours the whole base map — land, water, woods, parks, built-up
      // areas, every road class and its outlines, the labels and their
      // halos — re-deriving every shade from them, and keeps it across style
      // switches. « par défaut »: each colour reset to the style's own.
      if (this.tt && this.ttKit && this.ttKit.sdk && this.ttKit.sdk.StylingFoundationsModule) return this.tintSdk(L);
      var night = this.ttStyle === "streetDarkDriving" || (this.config.sdk_style || "").indexOf("Dark") >= 0;
      var mode = night ? this.nightTint() : "";
      if ((this.tintMode || "") === mode && this.tintStyle === this.ttStyle) return;
      this.tintMode = mode; this.tintStyle = this.ttStyle;
      var HUE = { tomtom: [203, 0.36, 1.25, 0.03], bleu: [215, 0.45, 1.1, 0.02], indigo: [238, 0.38, 1.15, 0.03] }[mode];
      var parse = (c) => {
        var m, s0 = String(c).trim();
        if ((m = /^#([0-9a-f]{3,8})$/i.exec(s0))) { var h = m[1]; if (h.length <= 4) h = h.split("").map((x) => x + x).join(""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1]; }
        if ((m = /^rgba?\(([^)]+)\)$/i.exec(s0))) { var p = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
        if ((m = /^hsla?\(([^)]+)\)$/i.exec(s0))) { var q = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat), hh = q[0] / 360, ss = q[1] / 100, ll = q[2] / 100, f = (n) => { var k = (n + hh * 12) % 12, a2 = ss * Math.min(ll, 1 - ll); return 255 * (ll - a2 * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return [f(0), f(8), f(4), q.length > 3 ? q[3] : 1]; }
        return null;
      };
      var shift = (c) => {
        var v = parse(c); if (!v) return c;
        var r = v[0] / 255, g = v[1] / 255, b2 = v[2] / 255, mx = Math.max(r, g, b2), mn = Math.min(r, g, b2), l = (mx + mn) / 2;
        if (l > 0.62) return c;  // light marks (lines, details): as they are
        var L2 = Math.min(0.6, l * HUE[2] + HUE[3]), S2 = HUE[1];
        return "hsla(" + HUE[0] + ", " + Math.round(S2 * 100) + "%, " + Math.round(L2 * 100) + "%, " + v[3] + ")";
      };
      var walk = (x) => typeof x === "string" ? shift(x) : Array.isArray(x) ? x.map((y, i) => i === 0 && typeof y === "string" && !parse(y) ? y : walk(y)) : x;
      var keep = this.tintKept || (this.tintKept = {}), mine = /^(route|trail|man|alts|routejam|igor|incidents|pois|maneuvers|rd|traffic)/i;
      (map.getStyle().layers || []).forEach((l) => {
        if (mine.test(l.id) || /label|shield|traffic|incident|poi|text|symbol/i.test(l.id)) return;
        var prop = l.type === "background" ? "background-color" : l.type === "fill" ? "fill-color" : l.type === "fill-extrusion" ? "fill-extrusion-color" : l.type === "line" ? "line-color" : null;
        if (!prop) return;
        var k = l.id + "|" + prop;
        if (!(k in keep)) keep[k] = map.getPaintProperty(l.id, prop);
        if (keep[k] == null) return;
        try { map.setPaintProperty(l.id, prop, HUE ? walk(keep[k]) : keep[k]); } catch (e) { /* that layer as it was */ }
      });
      // TomTom's textured ground takes the new colours: drawn again.
      if (this.ttSurf && this.ttKit && this.ttKit.lm && this.ttKit.lm.GLSurfaces) {
        try { if (this.ttSurf.remove) this.ttSurf.remove(); this.ttSurf = new this.ttKit.lm.GLSurfaces(this.tt, Object.assign({ trees: { visible: this.sdkTreesOn() }, wind: { speedFactor: 0 } }, typeof this.config.sdk_surfaces === "object" ? this.config.sdk_surfaces : {})); this.routeOnTop(map); } catch (e) { /* as it was */ }
      }
    }
    tintSdk(L) {
      var sdk = this.ttKit.sdk, dark = this.ttStyle === "streetDarkDriving" || (this.config.sdk_style || "").indexOf("Dark") >= 0;
      var mode = dark ? this.nightTint() : "";
      // By day: Igor's lively colours unless « TomTom » is chosen.
      if (!dark && this.dayLively()) mode = "jour";
      var key = mode + "|" + this.ttStyle;
      if (key === this.tintSdkKey) return;
      this.tintSdkKey = key;
      // The colours read off TomTom's own night navigation, and a deeper navy.
      var PAL = {
        // Measured on TomTom's own night navigation, side by side with this map.
        tomtom: { land: "#233c4b", water: "#3b5871", vegetation: "#2c4b4f", park: "#30564f", artificial: "#294353", roadMajor: "#456168", road: "#375461", roadOutline: "#2b4553", label: "#d3dfe4", labelHalo: "#1b2f3b" },
        // Igor's day: frank greens, turquoise water, blue-grey built-up areas,
        // white streets and warm main roads — no more washed-out white.
        jour: { land: "#b5ccaa", water: "#3fb2d6", vegetation: "#5f9a64", park: "#7fbf73", artificial: "#d3d6e2", roadMajor: "#f4f1e6", road: "#ffffff", roadOutline: "#aab3c4", label: "#26303b", labelHalo: "#ffffff" },
        // Igor's night: deep indigo ground, the water a shade lighter, dark
        // teal parks, lavender-grey roads that stand out without glaring.
        indigo: { land: "#1a1c38", water: "#2a2f66", vegetation: "#1b4743", park: "#1e5049", artificial: "#212548", roadMajor: "#8c90c2", road: "#5a5f92", roadOutline: "#13152b", label: "#e2e4ff", labelHalo: "#11122a" },
        bleu: { land: "#16243a", water: "#1d3a5c", vegetation: "#1c3340", park: "#1f3a44", artificial: "#1d2d44", roadMajor: "#3a5878", road: "#2c4560", roadOutline: "#1f3047", label: "#c3cfe0", labelHalo: "#111c2c" }
      };
      var names = ["land", "water", "vegetation", "park", "artificial", "roadMajor", "road", "roadOutline", "label", "labelHalo"];
      this.ttStyling = this.ttStyling || sdk.StylingFoundationsModule.get(this.tt);
      // The map's own buildings (those left when Igor's 3D is off): their
      // colour from the same measure — #456168, lit roofs over darker walls.
      try { this.$("card").classList.toggle("day", !dark); } catch (e) { /* no card yet */ }
      this.tintBuild = mode === "tomtom" ? "#456168" : mode === "bleu" ? "#2f425a" : mode === "indigo" ? "#36407a" : mode === "jour" ? "#9aaed3" : null;
      try { this.placesApply(); } catch (e) { /* the places' names as they were */ }
      try { this.baseBuildings(this.map); } catch (e) { /* as it was */ }
      try { if (this.tt3d && this.tt3d.applyConfig) this.tt3d.applyConfig(this.buildingsLook()); } catch (e) { /* as it was */ }
      this.ttStyling.then((st) => {
        if (this.tintSdkKey !== key) return;
        if (!this.fontSet && st.applyConfig) {
          try { st.applyConfig({ labels: { customTypeface: { regular: gpsFontFiles(400), medium: gpsFontFiles(500), bold: gpsFontFiles(600) } } }); this.fontSet = true; } catch (e) { /* TomTom's own face */ }
        }
        if (mode) st.setMapColors(PAL[mode]);
        else if (sdk.resetKnob && sdk.stylingFoundationsKnobCatalogue) names.forEach((n) => { try { sdk.resetKnob(st, sdk.stylingFoundationsKnobCatalogue, "colors." + n); } catch (e) { /* that one as it was */ } });
        try { this.motorwayLook(this.map, mode === "jour" ? "jour" : mode === "indigo" ? "nuit" : ""); } catch (e) { /* as it was */ }
        try { gpsLabelLook(this.map, dark ? "nuit" : "jour"); } catch (e) { /* TomTom's labels as they were */ }
      }).catch((e) => { this.ttStyling = null; this.tintSdkKey = null; if (this.config.debug) this.message("teinte : " + (e && e.message)); });
    }
    // The night's colours: Igor's indigo unless another is chosen (« gris »: the style's own).
    nightTint() { var L = this.look || {}, t = L.tn || this.config.night_colors || "indigo"; return t === "tomtom" || t === "bleu" || t === "indigo" ? t : ""; }
    // The motorways in yellow (their outline a deeper one), as a road map
    // draws them — TomTom's colours have no knob of their own for them.
    motorwayLook(map, theme) {
      if (!map || !map.getStyle) return;
      var keep = this.mwKept || (this.mwKept = {});
      var C = { jour: ["#f7df7c", "#d6b54a"], nuit: ["#b49b46", "#6f5e25"] }[theme];
      (map.getStyle().layers || []).forEach((l) => {
        if (l.type !== "line" || /^igor|^route|^trail|^man|^alt/.test(l.id)) return;
        var name = l.id + " " + (l["source-layer"] || "");
        if (!/motorway|autoroute/i.test(name) || /label|shield|name|number|arrow|oneway|ramp.*label/i.test(name)) return;
        if (!(l.id in keep)) keep[l.id] = map.getPaintProperty(l.id, "line-color");
        var edge = /outline|casing|case|border|edge/i.test(l.id);
        try { map.setPaintProperty(l.id, "line-color", C ? (edge ? C[1] : C[0]) : keep[l.id]); } catch (e) { /* that one as it was */ }
      });
    }
    // Igor's buildings: each one a shade of blue-grey (by day) or of indigo
    // (by night), picked from a small palette, the roofs a lighter one, no
    // shadow — a map read at a glance rather than a photograph.
    buildingPalette() {
      var L = this.look || {};
      if (L.wc === "unie") return null;
      if (this.ttStyle === "streetLightDriving" && this.dayLively())
        return { walls: { color: "#9aaed3", palette: ["#9aaed3", "#8aa1cc", "#b2c2df", "#7f96c3", "#a7b8d8", "#c0cde6"], paletteIntensity: 1, paletteMode: "pick", variation: 0.1 },
          roofs: { palette: ["#b9c8e4", "#a9bbdd", "#cbd6ec", "#a1b4d9"], paletteIntensity: 1, paletteMode: "pick" } };
      if (this.ttStyle === "streetDarkDriving" && this.nightTint() === "indigo")
        return { walls: { color: "#36407a", palette: ["#36407a", "#2e386f", "#414c8a", "#2a3366", "#3b4682"], paletteIntensity: 1, paletteMode: "pick", variation: 0.1 },
          roofs: { palette: ["#46529a", "#3e4990", "#5160a8"], paletteIntensity: 1, paletteMode: "pick" } };
      return null;
    }
    dayLively() { var L = this.look || {}; return (L.tj || this.config.day_colors || "vive") !== "tomtom"; }
    buildingsLook() {
      var c = this.config, op = Number(c.buildings_opacity), L = this.look, look;
      if (L) {
        look = { visible: !!Number(L.b3), opacity: Math.max(0.05, Math.min(1, Number(L.bo) / 100 || 1)), minZoom: Number(L.bz) || 15,
          facade: L.fw === "none" ? { pattern: "plain", intensity: 0 } : { pattern: L.fw }, litWindows: { fraction: (Number(L.lw) || 0) / 100 },
          shadows: { visible: Number(L.sh) > 0, intensity: (Number(L.sh) || 0) / 100 }, reflections: { intensity: (Number(L.rf) || 0) / 100 },
          roadLabels: { occluded: !!Number(L.rl) } };
        if (L.wc === "unie") look.walls = { variation: 0 }; else if (L.wc === "variee") look.walls = { variation: 0.6 };
        // Lit at night (« Éclairage des bâtiments »): many windows on, the façades' pattern shown.
        var tn = this.nightTint();
        var BP = this.buildingPalette();
        if (BP) { look.walls = BP.walls; look.roofs = BP.roofs; look.shadows = { visible: false }; }
        else if (tn === "tomtom" && this.ttStyle === "streetDarkDriving") look.walls = Object.assign({}, look.walls || {}, { color: "#456168" });
        else if (tn === "bleu" && this.ttStyle === "streetDarkDriving") look.walls = Object.assign({}, look.walls || {}, { color: "#2f425a" });
        if (Number(L.eb) && this.ttStyle === "streetDarkDriving") { look.litWindows = { fraction: Math.max(0.55, (Number(L.lw) || 0) / 100) }; look.facade = { pattern: L.fw && L.fw !== "none" ? L.fw : "mixed", intensity: 1 }; }
      } else {
        look = { opacity: isFinite(op) && op > 0 ? Math.min(1, op) : 0.85 };
        if (c.buildings_windows !== true) look.facade = { pattern: "plain", intensity: 0 };
        if (c.buildings_windows !== true) look.litWindows = { fraction: 0 };
        var BP0 = this.buildingPalette();
        if (BP0) { look.walls = BP0.walls; look.roofs = BP0.roofs; look.shadows = { visible: false }; }
      }
      var own = c.sdk_buildings && typeof c.sdk_buildings === "object" ? c.sdk_buildings : {};
      Object.keys(own).forEach((k) => { look[k] = own[k] && typeof own[k] === "object" && look[k] && typeof look[k] === "object" ? Object.assign({}, look[k], own[k]) : own[k]; });
      return look;
    }
    // The route's layers above the 3D ones (TomTom's buildings and surfaces
    // are custom layers added after Igor's), under the labels that follow.
    // The base map's traffic (TomTom's green, orange and red lines on every road):
    // « aucun » hidden; « chaussee » painted on the road itself — as wide as
    // the road, soft, with a halo, under the route and the names — from the
    // same data (Igor's copies of TomTom's layers, theirs hidden); « tout »
    // TomTom's own lines as they are.
    trafficLook(map, mode) {
      var show = mode === "tout" || mode === "chaussee";
      if (this.mapboxCfg) return this.mbxTraffic(map, show);
      ((map.getStyle() && map.getStyle().layers) || []).forEach((l) => {
        if (/^igor-tf-/.test(l.id)) { map.removeLayer(l.id); return; }
        if (this.isTrafficLayer(l)) map.setLayoutProperty(l.id, "visibility", show ? "visible" : "none");
      });
    }
    // A line of the base map's own traffic (TomTom's green, orange, red).
    isTrafficLayer(l) {
      return !!l && l.type === "line" && !/^(route|routejam|incidents|igor|trail|alt|man)/.test(l.id) &&
        /traffic|flow/i.test(l.id + " " + (l["source-layer"] || "") + " " + (typeof l.source === "string" ? l.source : ""));
    }
    // A width in metres on the ground, as a zoom curve (each zoom doubles it),
    // never thinner than `min` pixels (seen from far, a road is still a line).
    metersWidth(m, min) {
      var c = this.map && this.map.getCenter ? this.map.getCenter() : null, lat = this.pos ? this.pos[1] : c ? c.lat : 46;
      var k = 512 / (40075016.686 * Math.cos(lat * Math.PI / 180)), out = ["interpolate", ["linear"], ["zoom"]];
      [8, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22].forEach((z) => out.push(z, Math.round(Math.max(min || 0, m * k * Math.pow(2, z)) * 10) / 10));
      return out;
    }
    // Smoothing the edges (MSAA) costs much on a phone's GPU; on a sharp screen
    // (2 device pixels or more) its pixels already hide the steps: off unless asked.
    // Read when the map is made (a change applies the next time the map opens).
    antialiasOn() {
      var a = this.look && this.look.aa;
      if (a === "oui" || a === 1) return true;
      if (a === "non" || a === 0) return false;
      return this.hq() && (window.devicePixelRatio || 1) < 2;
    }
    // Frames really drawn per second, in a corner (Réglages → Carte 3D → Performance).
    fpsMeter(on) {
      var map = this.map;
      if (!on) { if (this.fpsEl) { this.fpsEl.remove(); this.fpsEl = null; } if (this.fpsOff) { this.fpsOff(); this.fpsOff = null; } return; }
      if (this.fpsEl || !map) return;
      var box = this.fpsEl = document.createElement("div");
      box.style.cssText = "position:absolute;right:8px;bottom:8px;z-index:20;background:rgba(0,0,0,.6);color:#5cc28f;font:12px monospace;padding:3px 7px;border-radius:4px;pointer-events:none";
      (this.$("map").parentNode || this.$("map")).appendChild(box);
      box.style.whiteSpace = "pre";
      // Beside the frames, what makes a button slow: the phone's own delay
      // (how late a 100 ms timer fires: a busy page), Home Assistant's answer
      // time (a ping every 3 s) and how many updates of the house it pushes
      // each second (every one goes through the whole page).
      var lag = 0, tl = performance.now(), ping = null, ups = 0, hn0 = this.hassN || 0, th0 = performance.now();
      var lagT = setInterval(() => { var t = performance.now(); lag = Math.max(lag, t - tl - 100); tl = t; }, 100);
      var pingT = setInterval(() => {
        var c = this._hass && this._hass.connection, a = performance.now();
        if (c && c.sendMessagePromise) c.sendMessagePromise({ type: "ping" }).then(() => { ping = Math.round(performance.now() - a); }, () => { ping = -1; });
      }, 3000);
      var n = 0, t0 = performance.now(), onR = () => { n++; var t = performance.now(); if (t - t0 >= 1000) {
        var f = Math.round(n * 1000 / (t - t0)); ups = ((this.hassN || 0) - hn0) * 1000 / (t - th0); hn0 = this.hassN || 0; th0 = t;
        box.textContent = f + " img/s · cible " + (this.fpsNow || "—") + (this.fluidSteps && this.fluidSteps.length ? " · allégé : " + this.fluidSteps.join(", ") : "") +
          "\nretard " + Math.round(lag) + " ms · HA " + (ping == null ? "…" : ping < 0 ? "sans réponse" : ping + " ms") + " · " + ups.toFixed(1) + " maj/s";
        box.style.color = f >= 25 && lag < 100 && (ping == null || (ping >= 0 && ping < 400)) ? "#5cc28f" : f >= 15 && lag < 250 ? "#e5a04c" : "#e0675f"; n = 0; t0 = t; lag = 0; } };
      map.on("render", onR); this.fpsOff = () => { map.off("render", onR); clearInterval(lagT); clearInterval(pingT); };
    }
    // The ground in relief (hills, valleys and their shading): only when asked
    // — « Relief » in the settings, off by default —, made the first time.
    // Off while guiding: with relief, MapLibre lays every line (the route,
    // its arrows, the traffic) on the ground before the buildings, which
    // then hide it whatever the order of the layers; the shading stays.
    terrainLook() {
      var L = this.look || {}, on = !!Number(L.te), T = this.ttTerrain;
      if (on && !T && this.tt && this.ttKit && this.ttKit.sdk && this.ttKit.sdk.TerrainModule) {
        this.ttTerrain = "…";
        this.ttKit.sdk.TerrainModule.get(this.tt, { hillshade: { visible: true }, elevation: { visible: !this.route } })
          .then((m) => { this.ttTerrain = m; this.terrainLook(); }).catch(() => { this.ttTerrain = null; });
        return;
      }
      if (!T || T === "…" || !T.setElevationVisible) return;
      try { T.setElevationVisible(on && !this.route); if (T.setHillshadeVisible) T.setHillshadeVisible(on); } catch (e) { /* as it was */ }
    }
    // Where the route lies: over everything the map draws (the ground, the
    // 3D buildings, the trees), with TomTom's traffic lines and Igor's
    // arrows; under the names, places, shields and signs (every symbol
    // layer), so a street's name stays readable. Moved only when not
    // already so (moving fires styledata, which calls this again).
    routeOnTop(map) {
      if (this.routeTopBusy || !map || !map.getLayer) return;
      this.routeTopBusy = true;
      try {
        var order = map.getLayersOrder ? map.getLayersOrder() : ((map.getStyle() && map.getStyle().layers) || []).map((l) => l.id);
        var mine = ["trail-glow", "trail-case", "trail", "route-glow", "route-case", "route", "route-core", "routejam", "man-case", "man", "man-head"];
        var lay = (id) => map.getLayer(id);
        var under = order.filter((id) => { var l = lay(id); return l && l.type === "line" && (/^(alt|incidents)/.test(id) || this.isTrafficLayer(l)); });
        var top = under.concat(mine.filter((id) => lay(id)));
        var labels = order.filter((id) => { var l = lay(id); return l && l.type === "symbol" && top.indexOf(id) < 0; });
        var want = top.concat(labels);
        if (order.slice(order.length - want.length).join() !== want.join()) want.forEach((id) => map.moveLayer(id));
      } catch (e) { /* a style changing under it: the next styledata */ }
      this.routeTopBusy = false;
    }
    // The route's colours: [line, halo, edge, core] of the colour chosen.
    routePal(which) {
      var P = { bleu: ["#46b4ff", "#3fa9ff", "#0b3f86", "#d4f0ff"], cyan: ["#59d0e0", "#4fd6e8", "#0b4a55", "#dcfbff"],
        violet: ["#b48cff", "#a97bff", "#3d1f78", "#efe3ff"], tomtom: ["#8fd6fa", "#5fb9ff", "#3f9fe6", "#d4f4ff"], jaune: ["#f4d35e", "#f4c542", "#5e4a0a", "#fff6d0"], gris: ["#aeb6c2", "#c9d1dc", "#2e343c", "#f2f5f8"] };
      var L = this.look || {}, name = which === "after" ? (L.rc2 || this.config.route_color_after || "cyan") : (L.rc || this.config.route_color || "tomtom");
      var p = P[name] || (which === "after" ? P.cyan : P.bleu);
      return { "route": p[0], "route-glow": p[1], "route-case": p[2], "route-core": p[3] };
    }
    // The look set from the head unit, put into effect — each part on its own,
    // so one refused leaves the others done.
    applyLook() {
      var L = this.look, map = this.map;
      if (!L || !map || !map.getLayer) return;
      var tryIt = (fn) => { try { fn(); } catch (e) { /* that part as it was */ } };
      var scale = (x, k) => {
        if (typeof x === "number") return Math.round(x * k * 100) / 100;
        if (Array.isArray(x) && /^interpolate/.test(x[0])) return x.map((v, i) => i >= 4 && i % 2 === 0 ? scale(v, k) : v);
        if (Array.isArray(x) && x[0] === "step") return x.map((v, i) => i >= 2 && i % 2 === 0 ? scale(v, k) : v);
        return x == null ? x : ["*", x, k];
      };
      tryIt(() => { if (this.tt3d && this.tt3d.applyConfig) this.tt3d.applyConfig(this.buildingsLook()); });
      tryIt(() => this.terrainLook());
      tryIt(() => { this.mbLookApply(); this.placesApply(); });
      tryIt(() => {
        if (!this.mapboxCfg) return;
        var slot = this.mbSeeSlot();
        ((map.getStyle() || {}).layers || []).forEach((l) => {
          if (!GPS_MBX_SEE.test(l.id)) return;
          if (l.type === "line") map.setPaintProperty(l.id, "line-occlusion-opacity", this.mbSee());
          if (map.setSlot && map.getSlot && map.getSlot(l.id) !== slot) map.setSlot(l.id, slot);
        });
      });
      tryIt(() => this.tintLook(map, L));
      tryIt(() => this.baseBuildings(map));
      tryIt(() => { if (this.ttSurf && this.ttSurf.updateConfig) this.ttSurf.updateConfig({ visible: !!Number(L.sf), trees: { visible: this.sdkTreesOn() }, wind: { speedFactor: Number(L.wd) || 0 } }); });
      tryIt(() => {
        var pal = this.routePal(), k = { fine: 0.7, normale: 1, large: 1.4 }[L.rw] || 1;
        [["route-case", GPS_CASE_W], ["route-glow", GPS_GLOW_W], ["route", GPS_ROUTE_W], ["route-core", GPS_CORE_W], ["routejam", GPS_ROUTE_W]].forEach((x) => {
          if (!map.getLayer(x[0])) return;
          map.setPaintProperty(x[0], "line-width", scale(x[1], k));
          if (pal[x[0]]) map.setPaintProperty(x[0], "line-color", pal[x[0]]);
        });
        if (map.getLayer("route-glow")) { map.setPaintProperty("route-glow", "line-opacity", Math.max(0, Math.min(1, (Number(L.gl) || 0) / 100))); map.setPaintProperty("route-glow", "line-blur", scale(GPS_GLOW_BLUR, k)); }
        // The way driven (« pâle »): the route's own colours, faded — the line,
        // its edge and its halo; « effacé »: nothing (the route is cut at the
        // car); « laissé »: the route stays whole, no trail drawn.
        var tw = (L.tr || "pale") === "pale" ? 1 : 0, glow = Math.max(0, Math.min(1, (Number(L.gl) || 0) / 100));
        if (map.getLayer("trail")) {
          map.setPaintProperty("trail", "line-width", scale(GPS_ROUTE_W, k));
          map.setPaintProperty("trail", "line-color", pal.route);
          map.setPaintProperty("trail", "line-opacity", 0.42 * tw);
        }
        if (map.getLayer("trail-case")) {
          map.setPaintProperty("trail-case", "line-width", scale(GPS_CASE_W, k));
          map.setPaintProperty("trail-case", "line-color", pal["route-case"]);
          map.setPaintProperty("trail-case", "line-opacity", 0.35 * tw);
        }
        if (map.getLayer("trail-glow")) {
          map.setPaintProperty("trail-glow", "line-width", scale(GPS_GLOW_W, k));
          map.setPaintProperty("trail-glow", "line-color", pal["route-glow"]);
          map.setPaintProperty("trail-glow", "line-opacity", 0);  // the way driven: faded, no halo (as TomTom)
        }
        this.cutAt = 0; this.cutD = null; this.trailLive = false;
      });
      tryIt(() => this.maneuverLook());
      this.rrAt = 0;
      this.jamGradient();
      this.routeOnTop(map);
      // The base map's own traffic (the green, orange and red lines on every
      // road): none by default — the route carries its slow stretches itself.
      tryIt(() => this.trafficLook(map, L.tf || "aucun"));
      tryIt(() => this.placesApply());

      tryIt(() => {
        var ns = { petite: 0.85, normale: 1, grande: 1.25 }[L.ns] || 1, sz = this.labelSize0 = this.labelSize0 || {};
        ((map.getStyle() && map.getStyle().layers) || []).forEach((l) => {
          // Igor's own layers (« pois », « pois-icons »: the radars and the
          // stations) are never TomTom's places, whatever their name says.
          if (l.type !== "symbol" || /^igor|^route|^gps|^pois$|^pois-icons$|^incidents/.test(l.id)) return;
          var name = l.id + " " + (l["source-layer"] || "");
          if (/poi|point.of.interest/i.test(name)) { map.setLayoutProperty(l.id, "visibility", "none"); return; }
          if (!/road|street|transport/i.test(name) || !l.layout || l.layout["text-field"] == null) return;
          if (!(l.id in sz)) sz[l.id] = l.layout["text-size"] != null ? l.layout["text-size"] : 16;
          map.setLayoutProperty(l.id, "text-size", ns === 1 ? sz[l.id] : scale(sz[l.id], ns));
        });
      });
      tryIt(() => {
        // économe 1.5, normale 2, maximale: the screen's own (up to 3) — never 1, which blurred the map.
        var dpr = window.devicePixelRatio || 1, px = { eco: Math.min(dpr, 1.5), normale: Math.min(dpr, 2), max: Math.min(dpr, 3) }[L.px];
        if (px && map.setPixelRatio && px !== this.pxNow) { this.pxNow = px; map.setPixelRatio(px); }
      });
      if (this.tt) { this.themeAt = 0; this.themeTick(); }
      this.fpsMeter(!!Number(L.cpt));
      if (this.dest && (L.md + "|" + L.ms + "|" + L.rc2) !== this.markersKey) { this.markersKey = L.md + "|" + L.ms + "|" + L.rc2; this.drawPlaceMarkers(); }
    }
    tomtom3d(map) {
      var layers = map.getStyle().layers || [];
      var poiLayers = layers.filter((l) => l.type === "symbol" && !/^igor|^pois$|^pois-icons$/.test(l.id) && /poi|point.of.interest/i.test(l.id + " " + (l["source-layer"] || "")));
      if (!this.basePois()) poiLayers.forEach((l) => map.setLayoutProperty(l.id, "visibility", "none"));
      else {
        // TomTom's own places stay (shops, pharmacies, parkings, stations);
        // Igor only hangs the State's price over TomTom's pumps. Which
        // property says « fuel » is read from the tiles themselves.
        this.ttFuelDone = false;
        var hideFuel = () => {
          if (this.ttFuelDone || !this.map) return;
          var feats = [];
          try { feats = map.queryRenderedFeatures({ layers: poiLayers.map((l) => l.id) }) || []; } catch (e) { feats = []; }
          var RX = /petrol|fuel|gas[ _-]?station|station[ _-]?service|carburant/i, key = null, vals = {};
          feats.forEach((f) => { Object.keys(f.properties || {}).forEach((k) => { var v = f.properties[k]; if (typeof v === "string" && RX.test(v) && !/name/i.test(k)) { key = key || k; if (k === key) vals[v] = true; } }); });
          if (!key) return;
          this.ttFuelDone = true;
          // TomTom's pumps stay: Igor's price hangs on each of them
          // (refreshFuelTags snaps the State's station to the pump drawn).
          this.ttFuel = { key: key, vals: Object.keys(vals), layers: poiLayers.map((l) => l.id) };
          this.refreshFuelTags();
        };
        map.on("idle", hideFuel);
      }
      // TomTom's SDK: its buildings (facades, lit windows, shadows) and its
      // surfaces (rippling water, woods, fields, asphalt), its woods' 3D
      // trees only when asked (heavy).
      if (this.tt && this.ttKit) {
        var lm = this.ttKit.lm, why = [];
        if (!this.tt3d) { try { this.tt3d = new lm.Buildings3D(this.tt, this.buildingsLook()); } catch (e) { why.push("bâtiments : " + (e && e.message)); } }
        // The surfaces, and in the woods and parks the SDK's 3D trees:
        // broadleaf, conifers, bushes, as each kind of ground and latitude
        // grows them. The woods are the map's own; where each tree stands
        // in them is the SDK's (nobody maps a wood tree by tree).
        if (!this.ttSurf && this.config.sdk_surfaces !== false) {
          try { this.ttSurf = new lm.GLSurfaces(this.tt, Object.assign({ trees: { visible: this.sdkTreesOn() }, wind: { speedFactor: 0 } }, typeof this.config.sdk_surfaces === "object" ? this.config.sdk_surfaces : {})); } catch (e) { why.push("surfaces : " + (e && e.message)); }
        }
        // The ground in relief, only when asked (Sol & nature → Relief).
        this.terrainLook();
        // The route over all of it: never hidden behind a building or the textured ground.
        this.routeOnTop(map);
        this.applyLook();
        if (!this.routeTopWatch) { this.routeTopWatch = true; map.on("styledata", () => this.routeOnTop(map)); }
        this.diag3d = "SDK TomTom (" + this.ttStyle + ") : " + [this.tt3d ? "bâtiments 3D" : "", this.ttSurf ? "surfaces" + (this.sdkTreesOn() ? " et arbres des bois" : "") : ""].filter(Boolean).join(" + ") + (why.length ? " · " + why.join(" · ") : "");
        if (this.config.debug) this.message("relief : " + this.diag3d);
        return;
      }
      if (this.config.debug && this.sdkWhy) this.message("SDK TomTom non chargé : " + this.sdkWhy);
      if (this.hq()) {
        // A night sky over the horizon instead of a flat edge, and a light
        // that gives the buildings their faces.
        try { if (map.setSky) map.setSky({ "sky-color": "#0b0e14", "horizon-color": "#1b2433", "fog-color": "#08090b", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.8, "fog-ground-blend": 0.4 }); } catch (e) { /* older engine */ }
        try { map.setLight({ anchor: "viewport", color: "#cfd8e6", intensity: 0.45, position: [1.3, 210, 35] }); } catch (e) { /* no light */ }
      }
      // The buildings in relief: TomTom's own, from its style (MapLibre 6
      // draws them as TomTom designed them, rounded corners and all). Only a
      // style without any 3D layer gets Igor's: the flat buildings raised to
      // their height (Orbis: `height`, `ground_height`, `extrude` false: flat).
      var tt3d = layers.filter((l) => l.type === "fill-extrusion");
      if (tt3d.length) {
        tt3d.forEach((l) => {
          try {
            map.setLayoutProperty(l.id, "visibility", "visible");
            if (l.minzoom != null && l.minzoom > 15) map.setLayerZoomRange(l.id, 15, l.maxzoom != null ? l.maxzoom : 24);
            if (this.hq()) map.setPaintProperty(l.id, "fill-extrusion-vertical-gradient", true);
          } catch (e) { /* left as TomTom made it */ }
        });
        this.diag3d = "bâtiments 3D de TomTom (" + tt3d.length + " couches, MapLibre " + (window.maplibregl && window.maplibregl.getVersion ? window.maplibregl.getVersion() : "?") + ")";
        if (this.config.debug) {
          this.message("relief : " + this.diag3d);
          map.once("idle", () => {
            var f = [];
            try { f = map.queryRenderedFeatures({ layers: tt3d.map((l) => l.id) }); } catch (e) { f = []; }
            this.message("relief : " + this.diag3d + " · " + f.length + " à l'écran");
          });
        }
        return;
      }
      var hq = this.hq(), flats = layers.filter((l) => l.type === "fill" && /build/i.test(l.id + " " + (l["source-layer"] || "")));
      layers.filter((l) => l.type === "fill-extrusion").forEach((l) => { try { map.setLayoutProperty(l.id, "visibility", "none"); } catch (e) { /* kept */ } });
      var h = ["to-number", ["coalesce", ["get", "height"], ["get", "render_height"], ["get", "building_height"],
        ["*", 3.2, ["to-number", ["coalesce", ["get", "levels"], ["get", "building:levels"], ["get", "number_of_floors"], 3], 3]]], 10];
      var base = ["to-number", ["coalesce", ["get", "ground_height"], ["get", "min_height"], ["get", "render_min_height"], 0], 0];
      var raise = ["!=", ["to-string", ["get", "extrude"]], "false"];
      var first = layers.find((l) => l.type === "symbol"), done = {}, made = [];
      flats.forEach((fp, n) => {
        var key = fp.source + "|" + (fp["source-layer"] || "");
        if (done[key] || !fp.source) return;
        done[key] = true;
        var id = "igor-3d" + (n ? "-" + n : "");
        if (map.getLayer(id)) { made.push(id); return; }
        var spec = { id: id, type: "fill-extrusion", source: fp.source, minzoom: 14.5,
          paint: { "fill-extrusion-color": hq ? ["interpolate", ["linear"], h, 0, "#262d37", 25, "#2f3743", 60, "#3a4452", 150, "#475366"] : "#2a313b",
            "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 14.5, 0, 15.5, h],
            "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], 14.5, 0, 15.5, base],
            "fill-extrusion-opacity": hq ? 0.96 : 0.9, "fill-extrusion-vertical-gradient": true } };
        if (fp["source-layer"]) spec["source-layer"] = fp["source-layer"];
        // The flat layer's own filter kept (which polygons are buildings),
        // with « not to be raised » left out — unless it is written the old
        // way (the two cannot be mixed): then it is kept alone.
        var legacy = (f) => Array.isArray(f) && (/^(all|any|none)$/.test(f[0]) ? f.slice(1).some(legacy) : /^(==|!=|<|>|<=|>=|in|!in|!has)$/.test(f[0]) && typeof f[1] === "string");
        var filter = !fp.filter ? raise : legacy(fp.filter) ? fp.filter : ["all", fp.filter, raise];
        try { map.addLayer(Object.assign({}, spec, { filter: filter }), first ? first.id : undefined); } catch (e) { /* refused: told below */ }
        if (map.getLayer(id)) made.push(id);
      });
      this.diag3d = made.length ? "bâtiments en relief par Igor (" + flats.map((l) => l["source-layer"] || l.id).filter((v, i, a) => a.indexOf(v) === i).join(", ") + ")" : flats.length ? "bâtiments trouvés mais relief refusé par le moteur" : "aucune couche de bâtiments dans le style";
      if (this.config.debug) {
        this.message("relief : " + this.diag3d);
        // Once drawn: how many raised buildings are on screen, and their heights.
        map.once("idle", () => {
          var f = [];
          try { f = made.length ? map.queryRenderedFeatures({ layers: made }) : []; } catch (e) { f = []; }
          var props = f[0] ? Object.keys(f[0].properties || {}).slice(0, 8).join(",") : "";
          this.message("relief : " + this.diag3d + " · " + f.length + " à l'écran" + (props ? " · " + props : ""));
        });
      }
    }
    onlineStyle() {
      var t = this.config.tiles;
      if (this.ttDown) return GPS_ONLINE_STYLE;
      // `basemap: tomtom` — TomTom's dark map through Home Assistant, with the
      // key of Igor's options (never in the dashboard). 512 px pictures.
      // `basemap: tomtom-3d` (the phone): TomTom's vector map, relayed whole
      // by Home Assistant (style, tiles, fonts, icons), buildings in relief.
      if (this.config.basemap === "tomtom-3d") return window.location.origin + this.nivesUrl("tomtom/style.json");
      if (this.config.basemap === "tomtom") {
        if (!this._ttStyle) this._ttStyle = {
          version: 8, name: "Igor sombre",
          sources: { fond: { type: "raster", tileSize: 512, maxzoom: 22,
            tiles: [window.location.origin + this.nivesUrl("basemap/{z}/{x}/{y}.png")], attribution: "© TomTom" } },
          layers: [GPS_ONLINE_STYLE.layers[0], { id: "fond", type: "raster", source: "fond", paint: { "raster-saturation": -0.3, "raster-fade-duration": 0 } }]
        };
        return this._ttStyle;
      }
      if (!t) return GPS_ONLINE_STYLE;
      // The same object every time: the card compares it to decide a reload.
      if (this._tilesStyle) return this._tilesStyle;
      return this._tilesStyle = {
        version: 8, name: "Igor sombre",
        sources: { fond: { type: "raster", tileSize: 256, maxzoom: +this.config.tiles_maxzoom || 20,
          tiles: (Array.isArray(t) ? t : [t]).map(String),
          attribution: this.config.tiles_attribution || "© OpenStreetMap" } },
        layers: [GPS_ONLINE_STYLE.layers[0], Object.assign({}, GPS_ONLINE_STYLE.layers[1], { paint: { "raster-contrast": 0.35, "raster-brightness-max": 0.92, "raster-saturation": -0.5, "raster-fade-duration": 0 } })]
      };
    }
    message(text) { this.$("msg").textContent = text; this.$("msg").hidden = !text; }
    // The position to believe: the head unit's (`entity`) or the phone's
    // (`fallback_entity`), whichever is recent and says it is the more
    // precise. The head unit keeps the lead while it is fresh (4 s) and good
    // (within 30 m, or as good as the phone); the phone takes over while the
    // head unit looks for its satellites or loses them.
    pickSource() {
      var main0 = this._hass.states[this.config.entity];
      // The Home Assistant app's own tracker (its high-accuracy mode, run
      // while this map is open): taken when fresher than the card's entity.
      var app = this.appTracker && this._hass.states[this.appTracker];
      if (app && app.attributes.latitude != null && (!main0 || main0.attributes.latitude == null || (Date.parse(app.last_updated) || 0) > (Date.parse(main0.last_updated) || 0))) return app;
      var main = main0, fb = this.config.fallback_entity && this._hass.states[this.config.fallback_entity];
      if (!fb || fb.attributes.latitude == null) return main;
      if (!main || main.attributes.latitude == null) return fb;
      var age = function (s) { return (Date.now() - (Date.parse(s.last_updated) || 0)) / 1000; };
      // The fallback is a spare: it carries the arrow only while the primary
      // is silent (a phone that lost the sky, a logger that stopped). The
      // primary back and answering, it is the truth again — it used to have
      // to buy its place back with a better accuracy than the spare's, and a
      // phone back from a dead zone (25–40 m, what a phone says after a
      // tunnel) could never pay: the arrow stayed on the spare for good, in
      // the village it had never left.
      // fallback_after: how long the primary may be silent (4 s by default; a
      // phone that reports every 5 s needs more, or the arrow flaps between the two).
      var lim = Math.max(2, Number(this.config.fallback_after) || 4);
      var use = age(main) < lim ? "main" : "phone";
      // Not back and forth: the spare is left once the primary answers again
      // (taken after `lim` of silence — a flapping source helps nobody).
      if (this.srcNow === "phone" && use === "main" && age(main) >= lim * 0.6) use = "phone";
      if (use !== this.srcNow) {
        this.srcNow = use;
        this.srcSeen = true;
      }
      return use === "phone" ? fb : main;
    }
    // The primary GPS that stopped answering: the arbitration has already
    // switched to the fallback (or the entity is gone) — and says nothing.
    // The change of source is the card's own housekeeping: a band, a toast,
    // a spoken word for it had the driver look up at nothing. Only the
    // arrow's steady walk tells that all is well.
    lostCheck() {
      var fbId = this.config.fallback_entity;
      if (!fbId || !this._hass) return;
      var main = this._hass.states[this.config.entity];
      var lost = !main || ["unavailable", "unknown"].indexOf(main.state) >= 0 || this.srcNow === "phone";
      this.lost = lost;
    }
    read() {
      this.syncLayers();
      // The phone: its own GPS first, whatever the tracker says (GPS Logger
      // stopped, an entity without a position must not keep it off).
      var phoneFirst = this.phoneGps();
      if (phoneFirst) { try { this.startLocalGps(); } catch (e) { /* the tracker */ } }
      var st = this.pickSource(), sa = st && st.attributes;
      var trackerOk = !!(sa && (sa.latitude != null || Array.isArray(sa.location)) && !isNaN(parseFloat(sa.latitude != null ? sa.latitude : sa.location[0])));
      if (!trackerOk && phoneFirst) {
        // No tracker position: the phone's live one, else the house meanwhile.
        var hm = this.homeOf && this.homeOf(), q = this.livePos || (hm && hm.ll);
        if (!q) { this.message("Recherche de votre position… (touchez le bouton de position si rien ne vient)"); return; }
        st = { state: "gps", attributes: { latitude: q[1], longitude: q[0], gps_accuracy: this.livePos ? this.accuracy : 500 }, last_updated: new Date(this.livePos ? this.livePosAt : 0).toISOString() };
      }
      if (!st) { this.message("Entité introuvable : " + this.config.entity); return; }
      var a = st.attributes, n = (v) => (v === undefined || v === null || v === "" ? undefined : Number(v));
      var course = n(a.course != null ? a.course : a.direction != null ? a.direction : a.bearing != null ? a.bearing : a.heading);
      var speed = n(a.speed != null ? a.speed : a.velocity);
      var lat = a.latitude, lon = a.longitude;
      if (typeof lat !== "number" && Array.isArray(a.location)) { lat = Number(a.location[0]); lon = Number(a.location[1]); }
      lat = typeof lat === "string" ? parseFloat(lat) : lat;
      lon = typeof lon === "string" ? parseFloat(lon) : lon;
      if (typeof lat !== "number" || typeof lon !== "number" || isNaN(lat) || isNaN(lon)) {
        this.message("Pas de position dans " + this.config.entity + " (état : " + st.state + ")");
        return;
      }
      var p = [lon, lat];
      this.startLocalGps();
      // The screen's own GPS is live: the tracker's late fixes are not taken.
      if (this.localLive()) { if (this.fix) p = this.fix.point; }
      else {
        // How far the GPS may be off (metres), as the companion app says.
        this.accuracy = Number(a.gps_accuracy != null ? a.gps_accuracy : a.accuracy) || 0;
        // Another source than the last (the app's tracker taking over from
        // GPS Logger's): its first point is the truth, not a jump to doubt.
        var sid = st.entity_id || (st === this._hass.states[this.appTracker] ? this.appTracker : this.config.entity);
        if (this.srcId && sid !== this.srcId && this.fix) { this.fix = null; this.fixBad = 0; }
        this.srcId = sid;
        if (!this.fix || this.fix.updated !== st.last_updated) this.onFix(p, course, speed, st.last_updated);
        if (this.appMode) this.locateUi();
      }
      this.overlays();
      this.lostCheck();
      try { this.homeCheck(); } catch (e) { /* the map goes on */ }
      try { this.leaveCheck(); } catch (e) { /* the map goes on */ }
      this.carCheck();
      // A destination set elsewhere (the phone, Igor): guidance there.
      // announce: an input_text the house writes « time|message » into
      // (script.voiture_dire): said here with the guidance's voice. Only a
      // change seen while the card runs, and fresh (a minute), is said.
      var an = this.config.announce && this._hass.states[this.config.announce];
      if (an && an.state !== this.announceSeen) {
        var first = this.announceSeen === undefined;
        this.announceSeen = an.state;
        var fresh = Date.now() - (Date.parse(an.last_changed) || 0) < 60000;
        var said = String(an.state || "").replace(/^[^|]*\|/, "").trim();
        if (!first && fresh && said && an.state !== "unknown" && an.state !== "unavailable") this.say(said, "alert");
      }
      // route_choice: the head unit chose among the routes offered (« ms|n »).
      var rc = this.config.route_choice && this._hass.states[this.config.route_choice];
      if (rc && rc.state !== this.choiceSeen) {
        var firstRc = this.choiceSeen === undefined;
        this.choiceSeen = rc.state;
        var mm = /^(\d+)\|(\d+)$/.exec(rc.state || "");
        if (!firstRc && mm && Date.now() - Number(mm[1]) < 120000 && this.routeOpts) {
          var ro = this.routeOpts.opts[Number(mm[2])];
          if (ro) this.routeOpts.pick(ro);
        }
      }
      var de = this._hass.nivesBase ? this.geoDestState() : this.config.destination && this._hass.states[this.config.destination];
      if (de && de.state !== this.destState) {
        this.destState = de.state;
        var dd = gpsParseDest(de.state);
        if (!dd && this.dest) this.setDestination(null, false);
        else if (dd && (!this.dest || gpsDist([dd.lon, dd.lat], [this.dest.lon, this.dest.lat]) > 5 || gpsFormatDest(dd) !== gpsFormatDest(this.dest))) {
          // A new place asked by voice: the same choice of routes as by hand
          // (the first one starts by itself); with « sans autoroute », that route at once.
          var fresh = !this.dest || gpsDist([dd.lon, dd.lat], [this.dest.lon, this.dest.lat]) > 5;
          this.chooseNext = fresh && !dd.avoid.length && !(dd.via && dd.via.length) && this.destState0;
          this.setDestination(dd, false);
          if (dd.avoid.length) this.tripAvoid = dd.avoid;
        }
        this.destState0 = true;
      }
      if (!this.voiceAsked && this._hass.callWS) {
        this.voiceAsked = true;
        this._hass.callWS({ type: "frontend/get_user_data", key: "igor-gps-voice" }).then((r) => {
          var v = r && r.value;
          if (["all", "alerts", "off"].indexOf(v) >= 0 && v !== this.voiceMode) { this.voiceMode = v; this.showVoice(); }
        }).catch(() => {});
      }
      if (!this.loading) this.init(p);
      // Never on Mapbox: its style is its own (TomTom's style there left a blank map).
      else if (this.map && !this.mapboxCfg && this.styleNow !== this.styleUrl()) {
        this.styleNow = this.styleUrl();
        this.map.setStyle(this.styleNow, { diff: false });
      }
    }
    onFix(p, course, gpsSpeed, updated) {
      // Still (the phone's accelerometer): a fix within its own error of the
      // last one is the GPS wandering, not you.
      if (this.sensOn && !this.sensDR && this.fix && this.sensStill() && gpsDist(this.fix.point, p) < Math.max(12, (this.accuracy || 10) * 1.5)) { this.fix.updated = updated; return; }
      // While estimating (a tunnel): a vague position (the phone's network
      // fix) that agrees with the estimate is no real fix; the estimate goes on.
      if (this.drPos && (this.accuracy || 0) > 100 && gpsDist(p, this.drPos) < this.accuracy) { if (this.fix) this.fix.updated = updated; return; }
      // No teleporting: a point that would need more than GPS_JUMP_MS between
      // the last fix and this one (a network fix after a GPS gap, a reflection
      // in a city canyon) is not the truth; the last word stands until a
      // believable one comes. Three strange ones in a row: the truth has
      // moved, it is believed.
      var at = Date.parse(updated) || 0;
      if (this.fix && this.fix.at && at > this.fix.at) {
        var dt = Math.max((at - this.fix.at) / 1000, 0.5), far = gpsDist(this.fix.point, p);
        if (far / dt > GPS_JUMP_MS) {
          this.fixBad = (this.fixBad || 0) + 1;
          if (this.fixBad < 3) { if (this.fix) this.fix.updated = updated; return; }
        }
      }
      this.fixBad = 0;
      // The GPS found again far from where it was lost (a village left under
      // a roof, a valley): the car has really moved — the heading it kept is
      // a memory, not a fact. It faces the new course (the GPS's own, or the
      // line from the old point to this one), and the holds that keep the
      // arrow on its old road are let go (tick does it on its next frame).
      var gap = this.fix && this.fix.at ? (at - this.fix.at) / 1000 : 0;
      if (this.fix && gap > 10 && gpsDist(this.fix.point, p) > 150) {
        this.heading = isFinite(course) && course != null ? course : gpsBearing(this.fix.point, p);
        this.hstate = { heading: this.heading, hist: [{ p: p, t: Date.now() }] };
        this.reloc = true;
      } else {
        this.hstate = this.hstate || { heading: this.fix ? this.heading : null };
        gpsHeadingStep(this.hstate, { p: p, t: Date.now(), course: course, gpsSpeed: gpsSpeed, speed: this.speedMps(), accuracy: this.accuracy,
          gyroTurn: this.sensOn && this.config.display_only ? this.sensTurn(20000) : null });
        if (this.sensOn && this.config.display_only && !this.sensDR) this.sensLearn(course, gpsSpeed);
        if (this.hstate.heading != null) this.heading = this.hstate.heading;
      }
      // Where the car really goes (not where the arrow points): the GPS's own
      // course when it gives one while rolling, else the line between two fixes
      // far enough apart. The road's way and a U-turn are judged by it.
      var prevP = this.fix && this.fix.point;
      if (isFinite(course) && course != null && isFinite(gpsSpeed) && gpsSpeed > 3) { this.moveCourse = course; this.moveAt = Date.now(); }
      else if (prevP && gpsDist(prevP, p) > 12) { this.moveCourse = gpsBearing(prevP, p); this.moveAt = Date.now(); }
      // Kept on the phone: where the car stood and which way it faced when
      // it last rolled — a car parked still faces that way at the next start.
      if (this.moveAt === Date.now() || this.moveAt && Date.now() - this.moveAt < 50) { try { window.localStorage.setItem("igor-last-course", JSON.stringify({ p: p, c: Math.round(this.moveCourse), t: Date.now() })); } catch (e) { /* no storage */ } }
      this.fix = { point: p, time: performance.now(), gpsSpeed: isFinite(gpsSpeed) ? gpsSpeed : 0, updated: updated, at: at };
      // Slow (on foot, or still): the GPS's course is noise; the arrow faces
      // where the phone looks (its compass).
      var cmp = this.sensOn ? this.sensCompass() : null;
      if (cmp != null && !this.config.display_only && !(isFinite(gpsSpeed) && gpsSpeed > 2.5) && this.sens && this.sens.activity !== "vehicule") { this.heading = cmp; if (this.hstate) this.hstate.heading = cmp; }
    }
    // The way the car goes, if known lately (8 s), else the arrow's heading.
    goingTo() { return this.moveCourse != null && Date.now() - (this.moveAt || 0) < 8000 ? this.moveCourse : this.heading; }
    // The way the car faces, for a route asked at a standstill: rolling, its
    // course; stopped, the course it had when it parked here (within 40 m) —
    // without it TomTom starts from the nearest carriageway, the other one
    // on a dual road, and the route begins with a U-turn.
    startHeading() {
      if (this.speedMps() > 2) return Math.round(this.goingTo()) % 360;
      if (this.moveCourse != null && Date.now() - (this.moveAt || 0) < 120000) return Math.round(this.moveCourse) % 360;
      try {
        var k = JSON.parse(window.localStorage.getItem("igor-last-course") || "null");
        if (k && this.pos && gpsDist(k.p, this.pos) < 40 && Date.now() - k.t < 14 * 86400000) return ((k.c % 360) + 360) % 360;
      } catch (e) { /* none */ }
      return null;
    }
    // The trail is drawn on the roads only: each point the arrow takes on a
    // road, joined to the last one along that road's own shape; off the road
    // (snap on) nothing is drawn, and a gap that cannot be followed on the
    // road starts a new piece instead of a line across the houses.
    addTrail(p, onRoad) {
      // Guided, the way behind is the route's own line (drivenTo), not the GPS's.
      if (this.route) { this.cut = true; return; }
      var snapOn = this.byCar() && (Number(this.config.snap) || 0) > 0;
      if (snapOn && !onRoad) { this.cut = true; return; }
      var piece = this.trail[this.trail.length - 1], last = piece && piece[piece.length - 1];
      if (last && !this.cut && gpsDist(last, p) < 5) return;
      // Driving, the trail does not come back on itself either.
      if (last && !this.cut && this.speedMps() > GPS_FWD && gpsAhead(last, p, this.heading) < -2) return;
      var path = null;
      if (last && onRoad && gpsDist(last, p) > 40) {
        var way = gpsRoadPath(this.roadLines(last, p, 40), last, p);
        if (way) path = way.slice(1, -1);
      }
      // A cut while off the road joins back along the road when it can.
      if (piece && this.cut && last && onRoad && gpsDist(last, p) < 400) {
        var back = gpsRoadPath(this.roadLines(last, p, 40), last, p);
        if (back) { path = back.slice(1, -1); this.cut = false; }
      }
      if (!piece || this.cut || (!path && gpsDist(last, p) > 25)) { this.trail.push([p]); this.cut = false; }
      else piece.push.apply(piece, (path || []).concat([p]));
      var n = this.trail.reduce(function (a, x) { return a + x.length; }, 0);
      // The oldest points go, one at a time (not the whole piece at once).
      while (n > GPS_TRAIL && this.trail.length) {
        var first = this.trail[0], cut = Math.min(first.length, n - GPS_TRAIL);
        if (cut >= first.length - 1) { n -= first.length; this.trail.shift(); } else { first.splice(0, cut); n -= cut; }
      }
      var src = this.map && this.map.getSource("trail");
      if (src) src.setData(this.trailData());
    }
    speedMps() {
      // The screen's own GPS speed is the speed now; the car's (OBD, through
      // Home Assistant) arrives late.
      if (this.localLive() && this.localSpeed != null) return this.localSpeed;
      // On foot, by bike, by bus: the car's speed is not this screen's.
      var e = this.byCar() && this.config.speed_entity && this._hass.states[this.config.speed_entity];
      var kmh = e ? parseFloat(e.state) : NaN;
      if (!isNaN(kmh)) return kmh / 3.6;
      return this.fix ? this.fix.gpsSpeed : 0;
    }
    overlays() {
      var kmh = Math.round(this.speedMps() * 3.6);
      var le = this.config.speed_limit_entity && this._hass.states[this.config.speed_limit_entity];
      // The limit read here, every half second, from the road under the car
      // (OpenStreetMap) first: a sensor polled now and then lags behind at
      // each change; it only fills in where the road says nothing.
      var limit = this.config.speed_limits !== false && this.osmLimit ? this.osmLimit : NaN;
      // Guided by TomTom's route and on it: its limit for this stretch, known for the whole way from the start.
      if (this.config.speed_limits !== false && this.routeLimit && this.route && this.onRouteNow) limit = this.routeLimit;
      // The sensor only where the card knows no road under the car at all (it
      // reads any road within 20 m, every 15 s: a motorway beside a town).
      var leFresh = le && Date.now() - (Date.parse(le.last_updated) || 0) < 45000;
      if (isNaN(limit) && leFresh && !this.wayCls && !this.osmGuess) limit = parseFloat(le.state);
      var guess = isNaN(limit) && this.osmGuess ? this.osmGuess : NaN;
      var over = !isNaN(limit) && kmh > limit + 3;
      var sp = this.$("speed");
      sp.hidden = this.config.show_speed === false && !this.full;
      sp.firstElementChild.textContent = kmh;
      sp.classList.toggle("over", over);
      var sign = this.$("limit"), here = this.pos || (this.fix && this.fix.point);
      // Always there: the limit; the last one seen, greyed, for 2 km after
      // it when the road says nothing; else a grey sign barred.
      sign.hidden = (this.config.speed_limits === false && !le) || !this.byCar();
      var shown = limit, stale = false;
      if (!isNaN(limit)) { if (here) this.lastLimit = { v: limit, at: here, cls: this.wayCls || null }; }
      else if (!isNaN(guess)) { shown = guess; stale = true; }
      // The last limit seen, greyed, for 2 km, only on the same kind of road
      // (never the motorway's 130 carried into a town); a road not known: barred.
      else if (this.lastLimit && here && gpsDist(here, this.lastLimit.at) < 2000 && this.wayCls && this.wayCls === this.lastLimit.cls) { shown = this.lastLimit.v; stale = true; }
      sign.classList.toggle("unk", isNaN(shown));
      sign.classList.toggle("stale", stale);
      sign.title = isNaN(shown) ? "Limitation inconnue ici" : !isNaN(guess) ? "Limitation probable" : stale ? "Dernière limitation vue" : "Limitation";
      var t = sign.querySelector("text"), dg = isNaN(shown) ? "" : String(Math.round(shown));
      if (t.textContent !== dg) { t.textContent = dg; t.setAttribute("font-size", dg.length > 2 ? "39" : "46"); }
      sign.classList.toggle("over", over);
    }
    trailData() { return { type: "Feature", geometry: { type: "MultiLineString", coordinates: (this.driven || []).concat(this.trail).filter(function (x) { return x.length > 1; }) } }; }
    // The way already driven, guided: the route's line from where the car
    // took it to where it is now — the road's drawing, as wide as the route,
    // never the GPS's zigzags. A new route (recalculated from the car) goes
    // on from the same piece when it starts where the last one stopped.
    drivenTo(R, along, onRoute) {
      if (!R || !R.coords || !R.cum || along == null) return;
      var pieces = this.driven || (this.driven = []);
      if (this.drivenR !== R) {
        this.drivenR = R; this.drivenAt = along;
        var last = pieces[pieces.length - 1], end = last && last[last.length - 1];
        if (!end || gpsDist(end, gpsSlice(R.coords, R.cum, along, along + 0.5)[0] || end) > 60) pieces.push([]);
        return;
      }
      if (!onRoute) return;
      if (along <= this.drivenAt + 2) return;
      var piece = pieces[pieces.length - 1] || (pieces[0] = []);
      // A jump far ahead (the car found again much later): a new piece.
      if (along - this.drivenAt > 1500) { pieces.push(piece = []); this.drivenAt = along - 1; }
      var bit = gpsSlice(R.coords, R.cum, this.drivenAt, along);
      piece.push.apply(piece, piece.length ? bit.slice(1) : bit);
      this.drivenAt = along;
      var n = pieces.reduce(function (a, x) { return a + x.length; }, 0);
      while (n > 6000 && pieces.length) {
        var first = pieces[0], cut = Math.min(first.length, n - 6000);
        if (cut >= first.length - 1) { n -= first.length; pieces.shift(); } else { first.splice(0, cut); n -= cut; }
      }
      var src = this.map && this.map.getSource("trail");
      if (src && !this.trailLive) src.setData(this.trailData());
    }
    // White arrows on the route itself at the next turns (as TomTom draws
    // them): the way in and out of the turn, a head at its end. Gone once
    // the car has passed the turn; only the next two within 2 km.
    maneuverData(R, along) {
      var feats = [], heads = [];
      if (R && R.steps && R.cum && along != null) {
        // Cut from the very line the route is drawn with (its smoothed
        // bends), so the arrow lies exactly on it and turns as it turns.
        var sm = R.smooth || (R.smooth = gpsSmoothed(R.coords));
        if (!R.smCum || R.smCum.length !== sm.length) { R.smCum = [0]; for (var i = 1; i < sm.length; i++) R.smCum.push(R.smCum[i - 1] + gpsDist(sm[i - 1], sm[i])); }
        var cum = R.smCum, total = cum[cum.length - 1], base = sm;
        var plain = /navigation-variant|flag|arrow-up$|ferry/;
        R.steps.filter((x) => x.at > along + 2 && x.at - along < 2000 && !plain.test(x.icon || "")).slice(0, 2).forEach((x, n, list) => {
          if (x.atS == null) { var o = gpsOnLine(x.loc || R.coords[0], base); x.atS = o ? cum[o.seg - 1] + gpsDist(base[o.seg - 1], o.point) : x.at; }
          var shift = x.atS - x.at, round = /rotate/.test(x.icon || "");
          var after = round ? 46 : 26, nx = R.steps[R.steps.indexOf(x) + 1];
          // Never past the next turn: the arrow says this one only.
          if (nx && nx.at - x.at - 6 < after) after = Math.max(10, nx.at - x.at - 6);
          var a = Math.max(along + shift + 4, x.atS - 34), b = Math.min(total, x.atS + after);
          if (b - a < 14) return;
          var line = gpsSlice(sm, cum, a, b);
          if (line.length < 2) return;
          var tip = line[line.length - 1], back = gpsSlice(sm, cum, b - 5, b)[0] || line[line.length - 2];
          feats.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } });
          heads.push({ type: "Feature", properties: { brg: gpsBearing(back, tip) }, geometry: { type: "Point", coordinates: tip } });
        });
      }
      return { type: "FeatureCollection", features: feats.concat(heads) };
    }
    drawManeuvers(R, along) {
      var map = this.map, src = map && map.getSource && map.getSource("maneuvers");
      if (!src) return;
      var key = R && R.steps ? R.steps.filter((s) => s.at > along + 2 && s.at - along < 2000).slice(0, 2).map((s) => s.at).join() + "|" + (R.total || 0) : "";
      // Drawn again when the turns shown change, and as the car comes onto
      // the arrow's tail (it shortens with the way left before the turn).
      var near = R && R.steps ? R.steps.some((s) => s.at > along && s.at - along < 40) : false;
      if (near) key += "|" + Math.round(along / 4);
      if (key === this.manKey) return;
      this.manKey = key;
      src.setData(this.maneuverData(R, along));
    }
    // The arrow's head: white, edged in the route's own edge colour, its
    // corners rounded as the line's are. Its base sits on the point (anchor
    // « bottom »); where the shaft enters it, no edge.
    manHead(edge) {
      var c = document.createElement("canvas"); c.width = c.height = 128;
      var g = c.getContext("2d");
      g.lineJoin = "round"; g.lineCap = "round";
      var tri = () => { g.beginPath(); g.moveTo(64, 8); g.lineTo(121, 120); g.lineTo(7, 120); g.closePath(); };
      tri(); g.lineWidth = 10; g.strokeStyle = "#ffffff"; g.stroke();
      tri(); g.fillStyle = "#ffffff"; g.fill();
      // The shaft's mouth: as wide as the white line (0.86 of the edge, the
      // base being two edges wide).
      var w = 114 * 0.86 / 2;
      g.fillRect(64 - w / 2, 108, w, 20);
      return g.getImageData(0, 0, 128, 128);
    }
    // The arrow is the route itself turned white: the same width, the same
    // edge (route-case's), round ends and bends — only the head is added.
    maneuverLook() {
      var map = this.map;
      if (!map || !map.getLayer || !map.getLayer("man")) return;
      var L = this.look || {}, k = { fine: 0.7, normale: 1, large: 1.4 }[L.rw] || 1;
      var times = (x, f) => x.map((v, i) => i >= 4 && i % 2 === 0 ? Math.round(v * f * 100) / 100 : v);
      var line = times(GPS_ROUTE_W, k), edge = times(GPS_CASE_W, k);
      var pal = this.routePal();
      try {
        map.setPaintProperty("man", "line-width", line);
        // As TomTom: the turn's stretch turns white and fades back into the
        // route's colour at both ends — no head, no edge of its own.
        // The arrow on the road: its tail fades in from the route's colour,
        // white through the turn, and its head at the end — no edge of its own.
        map.setPaintProperty("man", "line-gradient", ["interpolate", ["linear"], ["line-progress"], 0, "rgba(255,255,255,0)", 0.35, "rgba(255,255,255,0.95)", 1, "rgba(255,255,255,1)"]);
        map.setPaintProperty("man-case", "line-opacity", 0);
        map.setLayoutProperty("man-head", "visibility", "visible");
        map.setPaintProperty("man-case", "line-width", edge);
        map.setPaintProperty("man-case", "line-color", pal["route-case"]);
        // The head 29 px wide at size 1: a bit more than twice the edge.
        map.setLayoutProperty("man-head", "icon-size", times(edge, 2.3 / 29));
        if (this.manEdge !== pal["route-case"]) { this.manEdge = pal["route-case"]; map.updateImage("igor-man-head", this.manHead(this.manEdge)); }
      } catch (e) { /* as it was */ }
    }
    maneuverLayers(map) {
      if (!map || map.getSource("maneuvers")) return;
      this.manEdge = this.routePal()["route-case"];
      if (!map.hasImage("igor-man-head")) map.addImage("igor-man-head", this.manHead(this.manEdge), { pixelRatio: 4 });
      map.addSource("maneuvers", { type: "geojson", data: { type: "FeatureCollection", features: [] }, lineMetrics: true });
      var lines = ["==", ["geometry-type"], "LineString"], round = { "line-cap": "round", "line-join": "round" };
      map.addLayer({ id: "man-case", type: "line", source: "maneuvers", minzoom: 12, filter: lines, layout: round,
        paint: { "line-color": "#0b3f86", "line-width": GPS_CASE_W } });
      map.addLayer({ id: "man", type: "line", source: "maneuvers", minzoom: 12, filter: lines, layout: round,
        paint: { "line-color": "#ffffff", "line-width": GPS_ROUTE_W } });
      map.addLayer({ id: "man-head", type: "symbol", source: "maneuvers", minzoom: 12, filter: ["==", ["geometry-type"], "Point"],
        layout: { "icon-image": "igor-man-head", "icon-anchor": "bottom", "icon-rotate": ["get", "brg"], "icon-rotation-alignment": "map", "icon-pitch-alignment": "map",
          "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-size": 0.5 } });
      this.manKey = null;
      this.maneuverLook();
    }
    // Each request of the map: Igor's addresses on the page's own origin (a
    // reverse proxy may write them in http://), with the Home Assistant login.
    // The tiles ahead, asked before the map needs them: along the next 2 km
    // of the route and all around the next turn (the map swings there and
    // shows what lay to the side), at the zoom shown and the one below.
    // Fetched once each into the browser's cache, so the map finds them
    // there instead of waiting on the network in the turn. Every 3 s while
    // guided, 30 tiles at most a time.
    prefetchTiles(now, along) {
      var R = this.route, map = this.map;
      if (!R || !map || !map.getStyle || this.config.prefetch === false) return;
      if (this.pfAt && now - this.pfAt < 3000) return;
      this.pfAt = now;
      var srcs = [];
      try { Object.keys(map.getStyle().sources || {}).forEach((id) => { var sc = map.getSource(id); if (sc && sc.type === "vector" && Array.isArray(sc.tiles) && sc.tiles.length) srcs.push(sc); }); } catch (e) { return; }
      if (!srcs.length) return;
      var z0 = Math.floor(map.getZoom()), want = [], seen = this.pfSeen || (this.pfSeen = {});
      var tile = (p, z) => { var n = Math.pow(2, z), la = gpsRad(Math.max(-85, Math.min(85, p[1]))); return [z, Math.floor((p[0] + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n)]; };
      var add = (t) => { var k = t.join("/"); if (!seen[k] && want.every((w) => w.join("/") !== k)) want.push(t); };
      var next = (R.steps || []).find((st) => st.at > along + 20);
      [z0, z0 - 1].forEach((z) => {
        if (z < 10) return;
        if (next && next.at - along < 2500 && next.loc) { var c = tile(next.loc, z); for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) add([z, c[1] + dx, c[2] + dy]); }
        for (var a = along; a < along + 2000; a += 120) { var o = gpsPointAt(R.coords, R.cum, a); if (o) add(tile(o, z)); }
      });
      want.slice(0, 30).forEach((t) => {
        seen[t.join("/")] = 1;
        srcs.forEach((sc) => {
          var u = sc.tiles[(t[1] + t[2]) % sc.tiles.length].replace("{z}", t[0]).replace("{x}", t[1]).replace("{y}", sc.scheme === "tms" ? Math.pow(2, t[0]) - 1 - t[2] : t[2]);
          var rq = this.mapRequest(u) || { url: u };
          try { fetch(rq.url, { headers: rq.headers || {}, credentials: "same-origin", cache: "force-cache" }).catch(() => {}); } catch (e) { /* next */ }
        });
      });
      var ks = Object.keys(seen); if (ks.length > 3000) this.pfSeen = {};
    }
    // The junction view (head unit, and the phone's own inset): which model
    // the next turn is, set from the route's data (level 1) and from the
    // map under the phone's eyes (level 2: the real arms of the junction —
    // how many, at which angles), the town the road left behind goes on to.
    // publish_junction: input_text.x ← « ms|model|m|side|lanes|exitLanes|branches|exit|angle|arms|lanes code|exit n°|refs|to|road|town|next icon|next text|next m ».
    junctionModel(R, next) {
      if (!next) return null;
      var m = next.m || "", t = next.short || next.text || "", ic = next.icon || "", ang = Number(next.angle);
      var lanes = this.laneNow ? laneDecode(this.laneNow.code) : [], go = lanes.map((l, i) => l.go ? i : -1).filter((i) => i >= 0);
      var side = /LEFT/.test(m) || /gauche/.test(t) ? "l" : "r", i = R.steps.indexOf(next), nx = i >= 0 ? R.steps[i + 1] : null;
      var o = { side: side, lanes: lanes.length || 0, exitLanes: go.length || 1, angle: isFinite(ang) ? ang : /LEFT/.test(m) ? -90 : 90 };
      var mw = (this.roadName && /^[AE] ?\d/.test((this.roadName.refs || []).join(" "))) || /MOTORWAY|EXIT/.test(m);
      if (/^ROUNDABOUT/.test(m) || /rotate/.test(ic) || next.junction === "ROUNDABOUT") return Object.assign(o, { model: "rond_point", exit: Number(next.exit) || 1 });
      if (/UTURN/.test(m)) return Object.assign(o, { model: "demi_tour" });
      if (/ENTER|ENTRANCE/.test(m)) return Object.assign(o, { model: "insertion" });
      if (/EXIT/.test(m) || /sortie/i.test(t)) {
        var fork = nx && /^(KEEP|BEAR)/.test(nx.m || "") && nx.at - next.at < 700;
        return Object.assign(o, { model: fork ? "echangeur" : side === "l" ? "sortie_gauche" : "sortie_droite", side: fork ? (/LEFT/.test(nx.m) ? "left" : "right") : side, lanes: o.lanes || 3 });
      }
      if (/^KEEP/.test(m) || next.junction === "BIFURCATION") return Object.assign(o, mw ? { model: "bifurcation", side: side === "l" ? "left" : "right", lanes: o.lanes || 4 } : { model: "patte_oie", angle: side === "l" ? -30 : 30 });
      if (/^BEAR/.test(m)) return Object.assign(o, { model: "patte_oie", angle: isFinite(ang) ? Math.max(-60, Math.min(60, ang)) : side === "l" ? -30 : 30 });
      if (/^(TURN|SHARP)/.test(m)) return Object.assign(o, { model: lanes.length >= 2 && go.length ? "preselection" : "carrefour" });
      return null;
    }
    // Level 2: the roads that meet at the turn, read on the map's own tiles
    // (those loaded) — their bearings from the junction, relative to the way
    // the car comes in (0 ahead, 90 right). Once per turn.
    junctionArms(loc, inB) {
      var map = this.map;
      if (!map || !map.getStyle || !map.querySourceFeatures) return null;
      var seen = {}, srcs = [];
      (map.getStyle().layers || []).forEach((l) => { if (l.type === "line" && l["source-layer"] && /road|street|motorway|highway|link|ramp|trunk|primary|secondary|tertiary/i.test(l.id + " " + l["source-layer"]) && !/rail|path|foot|cycle|tunnel-?outline/i.test(l.id)) { var k = l.source + "|" + l["source-layer"]; if (!seen[k]) { seen[k] = 1; srcs.push([l.source, l["source-layer"]]); } } });
      if (!srcs.length) return null;
      var arms = [], kx = Math.cos(gpsRad(loc[1])) * 111320, ky = 110540, near2 = 22 * 22;
      var near = (p) => { var dx = (p[0] - loc[0]) * kx, dy = (p[1] - loc[1]) * ky; return dx * dx + dy * dy; };
      srcs.forEach((sv) => {
        var fs = []; try { fs = map.querySourceFeatures(sv[0], { sourceLayer: sv[1] }); } catch (e) { return; }
        fs.forEach((f) => {
          var g = f.geometry, lines = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
          lines.forEach((ln) => {
            var bi = -1, bd = near2;
            for (var k = 0; k < ln.length; k++) { var d = near(ln[k]); if (d < bd) { bd = d; bi = k; } }
            if (bi < 0) return;
            [-1, 1].forEach((dir) => {
              var k = bi, acc = 0;
              while (k + dir >= 0 && k + dir < ln.length && acc < 35) { acc += gpsDist(ln[k], ln[k + dir]); k += dir; }
              if (acc >= 15) { var b = ((gpsBearing(loc, ln[k]) - inB + 540) % 360) - 180; arms.push(b); }
            });
          });
        });
      });
      // One arm per direction (roads cut in pieces, both carriageways).
      var out = [];
      arms.sort((a, b) => a - b).forEach((b) => { if (!out.some((c) => Math.abs(((b - c + 540) % 360) - 180) < 24)) out.push(Math.round(b / 5) * 5); });
      return out.length >= 2 && out.length <= 8 ? out : null;
    }
    // The junction view on the phone itself: only in GPS mode (guided, the
    // map following the car), for the junctions where it helps (motorway
    // exits and forks, roundabouts, turns with lanes to choose) — from
    // 600 m (1 km fast), gone once in the junction. `junction_inset: false`: never.
    drawInset(J, next, along) {
      var box = this.$ && this.$("jinset");
      if (!box) return;
      var d = next ? next.at - along : null, fast = (this.speedMps ? this.speedMps() : 0) > 20;
      var useful = J && /sortie|echangeur|bifurcation|rond_point|preselection|insertion/.test(J.model);
      // Never on the phone used as the head unit's second screen (display_only):
      // there the junction view is the head unit's. Only in the phone's own GPS mode.
      var on = !!(useful && !this.config.display_only && this.config.junction_inset !== false && this.follow && d != null && d < (fast ? 1000 : 600) && d > (J.model === "rond_point" ? -40 : -3));
      if (!on) { if (!box.hidden) { box.hidden = true; box.innerHTML = ""; this.insetKey = null; } return; }
      box.hidden = false;
      var W = box.clientWidth || 360, H = box.clientHeight || 220, key = J.model + "|" + (J.arms || []).join(",") + "|" + Math.round(d / 20) + "|" + W + "x" + H + "|" + (J.town || "");
      if (key === this.insetKey) return;
      this.insetKey = key;
      var raw = [0, J.model, Math.round(d), J.side || "", J.lanes || "", J.exitLanes || "", J.branches || "", J.exit || "", J.angle != null ? Math.round(J.angle) : "", (J.arms || []).join(","),
        this.laneNow ? this.laneNow.code : "", next.exit || "", (next.refs || []).join(" "), next.to || "", this.roadName ? (this.roadName.refs || []).join(" ") : "", J.town || ""].join("|");
      var Jr = carJunction({ states: { x: { state: raw } } }, "x", 0, 0) || null;
      if (!Jr) { box.hidden = true; return; }
      try { box.innerHTML = window.igorJunction2(J.model, Object.assign(carJunctionOpts(Jr, W, H, "tel"), { bar: false })); } catch (e) { box.hidden = true; }
    }
    publishJunction(R, along, next) {
      // `publish_junction:`, else the car's usual entity when it exists.
      var pj = this.config.publish_junction || (this.config.publish_turn && this._hass && this._hass.states["input_text.voiture_jonction"] ? "input_text.voiture_jonction" : null);
      var e = this.publishing === false ? null : pj;
      // The junction just reached stays the one shown until the car is
      // through it — a roundabout until its exit (the instruction's point is
      // its entry), a turn or an exit a little after its point — not the next
      // instruction the moment its point is passed.
      var passLen = (st) => /rotate|ROUNDABOUT/.test((st.icon || "") + (st.m || "")) ? 90 : /EXIT|KEEP|BEAR|sortie/i.test((st.m || "") + (st.text || "")) ? 60 : 30;
      for (var ki = 0; ki < R.steps.length; ki++) { var stp = R.steps[ki]; if (stp.at <= along + 8 && along - stp.at < passLen(stp) && stp !== next) { var jm = stp.jx || (stp.jx = this.junctionModel(R, stp) || { none: true }); if (!jm.none) { next = stp; break; } } }
      var jk = this.revealK();
      if (next && jk && next.at - along <= gpsJunctionReveal(this.speedMps(), jk)) next.jxShown = true;
      var show = !!(next && (jk ? next.jxShown : next.at - along < 2000) && next.at - along > -100);
      var J = show ? (next.jx || (next.jx = this.junctionModel(R, next) || { none: true })) : null;
      if (J && J.none) J = null;
      if (J && !J.arms && !J.armsTried && next.at - along < 900 && next.loc) {
        J.armsTried = true;
        var o0 = gpsSlice(R.coords, R.cum, Math.max(0, next.at - 40), next.at), inB = o0.length > 1 ? gpsBearing(o0[0], o0[o0.length - 1]) : 0;
        J.arms = this.junctionArms(next.loc, inB);
        // The town the road left behind goes on to: 4 km on, straight ahead.
        if (/sortie|bifurcation|echangeur/.test(J.model) && this._hass && this._hass.callWS) {
          var far = gpsProject(next.loc, inB, 4000);
          this._hass.callWS({ type: "call_service", domain: "nives", service: "car_limit", return_response: true, service_data: { latitude: far[1], longitude: far[0], heading: Math.round(inB) % 360 } })
            .then((res) => { J.town = (res && res.response && res.response.town) || ""; }).catch(() => {});
        }
      }
      this.junctionNow = J ? { J: J, step: next, d: next.at - along } : null;
      this.drawInset(J, next, along);
      if (!e || !this._hass || !this._hass.callService) return;
      var clean = (x) => String(x == null ? "" : x).replace(/\|/g, "/");
      var v = "";
      if (J) {
        var i = R.steps.indexOf(next), nx = i >= 0 ? R.steps[i + 1] : null, rn = this.roadName;
        v = [Date.now(), J.model, Math.round(next.at - along), J.side || "", J.lanes || "", J.exitLanes || "", J.branches || "", J.exit || "", J.angle != null ? Math.round(J.angle) : "",
          (J.arms || []).join(","), this.laneNow ? this.laneNow.code : "", next.exit || "", (next.refs || []).join(" ").slice(0, 16), String(next.to || "").slice(0, 40),
          rn ? (rn.refs || []).join(" ").slice(0, 14) : "", String(J.town || "").slice(0, 28), nx ? nx.picto || nx.icon : "", nx ? String(nx.short || nx.text || "").slice(0, 40) : "", nx ? Math.round(nx.at - next.at) : ""].map(clean).join("|").slice(0, 255);
      }
      var key = v.replace(/^\d+\|/, "").replace(/^([^|]*\|)(\d+)/, (m0, a, d) => a + Math.round(Number(d) / 50));
      var t = Date.now();
      if (key === this.jxKey && (!v || t - this.jxAt < 4000)) return;
      if (v && this.jxAt && t - this.jxAt < 1500 && key.split("|")[0] === (this.jxKey || "").split("|")[0]) return;
      this.jxKey = key; this.jxAt = t;
      this._hass.callService("input_text", "set_value", { entity_id: e, value: v }).catch(() => { this.jxKey = null; });
    }
    // Where Igor's map server answers: Home Assistant's /api/nives/ (its token added
    // below), or, on Igor's site, the site's own door to igor-geo (hass.nivesBase,
    // « /site/geo/ », the portal's session: no token).
    nivesUrl(path) {
      return ((this._hass && this._hass.nivesBase) || "/api/nives/") + path;
    }
    // What the card wrote in the car's input_text (destination, turn, voice):
    // on Igor's site, igor-geo keeps it (service nives.car_set) and the card
    // reads the destination back from /geo/car/destination every 4 s.
    carWrite(what, entity, value) {
      if (this._hass && this._hass.nivesBase) {
        if (what === "destination") { this.geoDest = value; this.geoDestSeq = (this.geoDestSeq || 0) + 1; }
        return this._hass.callService("nives", "car_set", { what: what, value: value });
      }
      return this._hass.callService("input_text", "set_value", { entity_id: entity, value: value });
    }
    geoDestState() {
      if (!this.config.destination) return null;
      var now = Date.now();
      if (!this.geoDestBusy && (!this.geoDestAt || now - this.geoDestAt > 4000)) {
        this.geoDestAt = now; this.geoDestBusy = true;
        var seq = this.geoDestSeq || 0, url = this.nivesUrl("car/destination");
        (this._hass.fetchWithAuth ? this._hass.fetchWithAuth(url) : fetch(url, { credentials: "same-origin" }))
          .then((r) => (r && r.ok ? r.json() : null))
          .then((j) => { if (j && typeof j.destination === "string" && seq === (this.geoDestSeq || 0)) this.geoDest = j.destination; })
          .catch(() => {})
          .then(() => { this.geoDestBusy = false; });
      }
      return typeof this.geoDest === "string" ? { state: this.geoDest } : null;
    }
    mapRequest(url) {
      if (!url) return undefined;
      if (url.indexOf("/api/nives/") >= 0 || url.indexOf(window.location.origin + this.nivesUrl("")) === 0) this.lastNives = url;
      var m = /^https?:\/\/([^/]+)(\/api\/nives\/.*)$/.exec(url);
      if (m && m[1] === window.location.host) url = window.location.origin + m[2];
      var tok = this._hass && this._hass.auth && this._hass.auth.data && this._hass.auth.data.access_token;
      if (tok && url.indexOf(window.location.origin + "/api/nives/") === 0) return { url: url, headers: { Authorization: "Bearer " + tok } };
      return m ? { url: url } : undefined;
    }
    async init(p) {
      this.loading = true;
      this.offlineReady = false;
      // Is the server's offline map there? Then the style is the local
      // PMTiles and the POI come from the SQLite base — no TomTom, no Overpass.
      try {
        var ms = await this._hass.callWS({ type: "call_service", domain: "nives", service: "car_map_status", return_response: true, service_data: {} });
        var mr = ms && ms.response;
        this.offlineReady = !!(mr && mr.ok && mr.ready);
        this.offlineInfo = mr || null;
        // The card never starts an offline-map download by itself (0.39.10):
        // a download asked by hand (nives.car_map_update) is only followed.
        if (mr && mr.ok && mr.updating) this._offlinePollToast();
      } catch (e) { this.offlineReady = false; }
      var ml;
      // MapLibre only for a map that is not Mapbox's. Loaded in a page, it
      // tags the browser's own Set and Error for its workers, for good; Mapbox
      // then fails on every tile it sends to its own (« reading 'omit' ») —
      // the empty globe. Never both in one page.
      var loadML = async () => {
        ml = await gpsMapLibre();
        var mlLink = this.root.querySelector("link[data-ml-css]");
        if (mlLink && mlLink.getAttribute("href") !== GPS_MAPLIBRE + ".css" && GPS_MAPLIBRE.indexOf("unpkg") < 0) mlLink.setAttribute("href", GPS_MAPLIBRE + ".css");
        return ml;
      };
      if (!this.wantMapbox() || this.mapboxOff) {
        try { await loadML(); } catch (e) { this.message(e.message); this.loading = false; return; }
      }
      // The style is fetched by hand first: left to MapLibre, its failure on
      // it is a grey map and a buried console line. Fetched here, the wound
      // keeps its name — the house unreachable, an answer refused, a portal
      // answering in its place — and the screen says which, with the address
      // the browser really uses (a phone may not come the same road as the
      // head unit). The fetched style is handed to the map, so nothing is
      // asked twice.
      // The spare map: is it there (its tiles on Home Assistant)? It waits
      // for Mapbox or TomTom to fail.
      try { this.spareStat = await this._hass.callApi("GET", "nives/spare/status"); } catch (e) { this.spareStat = null; }
      // The spare map is no longer a choice (0.65.1): only Mapbox or TomTom missing brings it.
      this.fondGet();
      // Mapbox (« Fond de carte : Mapbox », or `basemap: mapbox`): its token
      // from Igor's options, its engine from Mapbox. Missing or refused: the
      // map goes on with TomTom (or Igor's), and says why.
      this.mapboxCfg = null;
      if (this.wantMapbox() && !this.mapboxOff) {
        try {
          var mc = await this._hass.callApi("GET", "nives/mapbox");
          if (mc && this.mbStdOnly) mc = Object.assign({}, mc, { style: GPS_MBX_STD });
          if (!mc || !mc.ok) throw new Error(this.onSite() ? "pas de jeton public Mapbox (pk.) sur le serveur de la carte" : "clé Mapbox absente (options d'Igor)");
          // MapLibre already in this page (another map opened before): Mapbox
          // cannot draw here until the page starts afresh — once, by itself.
          if (Set._classRegistryKey || Error._classRegistryKey) {
            var rk = "igor-mbx-reload", last = Number(sessionStorage.getItem(rk)) || 0;
            if (Date.now() - last > 120000) { sessionStorage.setItem(rk, String(Date.now())); this.message("Carte Mapbox : la page se recharge…"); setTimeout(() => window.location.reload(), 400); return; }
            throw new Error("une autre carte (MapLibre) est déjà ouverte : fermez et rouvrez l'application");
          }
          await gpsMapbox();
          this.mapboxCfg = mc;
          var mbcss = this.root.querySelector("link[data-ml-css]");
          if (mbcss) mbcss.setAttribute("href", "https://api.mapbox.com/mapbox-gl-js/v" + GPS_MAPBOX_VER + "/mapbox-gl.css");
          this.spareOn = false;
        } catch (e) { this.mapboxOff = true; this.mapboxWhy = (e && e.message) || ""; this.toast("Mapbox indisponible · " + this.mapboxWhy, 8000); }
      }
      if (!this.mapboxCfg && !ml) { try { await loadML(); } catch (e) { this.message(e.message); this.loading = false; return; } }

      try { this.$("card").classList.toggle("spare", !!this.spareOn); } catch (e) { /* no card */ }
      var style = this.mapboxCfg ? null : (this.styleNow = this.styleUrl());
      if (typeof style === "string" && style.indexOf(window.location.origin + this.nivesUrl("")) === 0) {
        try {
          // Home Assistant's token, to Home Assistant's own addresses only.
          var tok = style.indexOf(window.location.origin + "/api/nives/") === 0 && this._hass && this._hass.auth && this._hass.auth.data && this._hass.auth.data.access_token;
          var r = await fetch(style, tok ? { headers: { Authorization: "Bearer " + tok } } : undefined);
          if (!r.ok && !this.spareOn && this.spareStat && this.spareStat.usable && style.indexOf(this.nivesUrl("tomtom/")) >= 0) { this.loading = false; this.goSpare("TomTom ne répond pas (" + r.status + ")", p); return; }
          if (!r.ok && !this.spareOn && !this.ttDown && style.indexOf(this.nivesUrl("tomtom/")) >= 0) { this.loading = false; this.noKeyFallback("TomTom " + (r.status === 404 ? "sans clé" : "refuse (" + r.status + ")"), p); return; }
          if (!r.ok) {
            this.message("carte : style · réponse " + r.status + (r.status === 401 ? " (session expirée — recharge la page)" : r.status === 403 ? " (accès refusé)" : ""));
            this.loading = false; return;
          }
          style = await r.json();
        } catch (e) {
          this.message(e instanceof SyntaxError
            ? "carte : à la place du style, autre chose a répondu (portail, filtre, proxy) · " + window.location.origin
            : "carte : serveur injoignable (réseau) · " + window.location.origin);
          this.loading = false; return;
        }
      }
      var map;
      if (this.mapboxCfg) {
        try { map = this.mapboxMap(p); } catch (e) { map = null; this.mapboxCfg = null; this.mapboxOff = true; this.toast("Mapbox · " + ((e && e.message) || "refusé"), 8000); }
        if (!map && !ml) { try { await loadML(); } catch (e) { this.message(e.message); this.loading = false; return; } }
      }
      // TomTom's SDK (basemap: tomtom-3d, the phone): its map, its 3D. A
      // failure to load it, or a map that never shows, and the card starts
      // again without it.
      var kit = null;
      if (!map && !this.spareOn && (this.config.basemap === "tomtom-3d" && this.config.sdk !== false && !this.sdkOff && !this.offlineReady && window.location.protocol === "https:" || this.config.sdk_bundle && !this.sdkOff)) {
        try { kit = await gpsTomTomKit(this.config); } catch (e) { kit = null; this.sdkWhy = (e && e.message) || "SDK indisponible"; }
      }
      if (kit) {
        try {
          var tt = new kit.sdk.TomTomMap({
            commonBaseURL: window.location.origin + this.nivesUrl("tomtom"), style: (this.ttStyle = this.sdkStyleNow()),
            transformRequest: (req) => { var t = this.mapRequest(req && req.url); return t ? Object.assign({}, req, t, { headers: Object.assign({}, req.headers || {}, t.headers || {}) }) : req; },
            mapLibre: {
              container: this.$("map"), center: p, zoom: this.config.zoom, pitch: this.config.pitch, bearing: this.headingUp ? this.heading : 0,
              fadeDuration: 0, pixelRatio: Math.min(window.devicePixelRatio || 1, Number(this.config.pixel_ratio) || 2), antialias: this.antialiasOn(), maxPitch: 75, maxTileCacheSize: 600
            }
          });
          map = tt.mapLibreMap; this.tt = tt; this.ttKit = kit; this.sdkWhy = "";
          // A map that never comes (a worker refused, a module amiss): 25 s, then without the SDK.
          clearTimeout(this.sdkWatch);
          this.sdkWatch = setTimeout(() => {
            if (this.map !== map || (map.isStyleLoaded && map.isStyleLoaded())) return;
            this.sdkOff = true; this.sdkWhy = "la carte du SDK n'est pas venue";
            try { if (this.marker) this.marker.remove(); map.remove(); } catch (e) { /* gone */ }
            this.map = null; this.tt = null; this.ttKit = null; this.init(p);
          }, 25000);
          map.once("load", () => { clearTimeout(this.sdkWatch); this.fluidWatch(map); });
        } catch (e) { map = null; this.tt = null; this.ttKit = null; this.sdkWhy = (e && e.message) || "SDK refusé"; }
      }
      if (!map) try { map = new ml.Map({
        container: this.$("map"), style: style, center: p, zoom: this.config.zoom, pitch: this.config.pitch,
        bearing: this.headingUp ? this.heading : 0, attributionControl: this.config.hide_attribution ? false : { compact: true },
        // Light on a small screen: no label fade (it redraws for 300 ms at
        // each label), at most 2 device pixels per pixel.
        fadeDuration: this.hq() ? 250 : 0,
        pixelRatio: this.hq() ? (window.devicePixelRatio || 1) : Math.min(window.devicePixelRatio || 1, Number(this.config.pixel_ratio) || (this.offlineReady ? 1 : 2)),
        // quality: max (a phone): every device pixel, smoothed edges, the
        // view tipped further, more tiles kept — the best the screen can show.
        antialias: this.antialiasOn(), maxPitch: this.hq() ? 75 : 60, maxTileCacheSize: this.hq() ? 600 : null,
        // Igor's own tiles (traffic) need the Home Assistant login, as every API call.
        transformRequest: (url) => this.mapRequest(url)
      }); } catch (e) { this.message("carte : " + (e && e.message || "WebGL indisponible sur cet appareil")); this.loading = false; return; }
      this.map = map;
      var arrow = document.createElement("div");
      arrow.className = "meblk";
      // Off the car: a dot (as the usual maps), its beam the way you face.
      arrow.innerHTML = gpsArrow() + '<div class="medot"><i class="beam"></i><i class="halo"></i><b></b></div>';
      this.meEl = arrow; this.dotOn = null;
      // The arrow is a picture, not a handle: a finger that lands on it (the
      // car sits at the screen's centre while guiding) drags the map like
      // anywhere else, instead of holding a dead spot.
      arrow.style.pointerEvents = "none";
      // Laid on the road up to 42° of tilt, then held there: steeper, a
      // picture lying flat on the ground was squeezed into a thin sliver.
      this.arrowEl = arrow.firstElementChild; this.arrowKey = null;
      if (this.arrowEl) { this.arrowEl.style.transformOrigin = "50% 50%"; this.arrowEl.style.display = "block"; }
      this.marker = new (this.mapboxCfg ? window.mapboxgl : ml).Marker({ element: arrow, rotationAlignment: "viewport", pitchAlignment: "viewport" }).setLngLat(p).addTo(map);
      // Each touch (its start, its moves, its end) holds the map and restarts the wait.
      ["dragstart", "zoomstart", "rotatestart", "pitchstart", "drag", "zoom", "dragend", "zoomend", "rotateend", "pitchend"].forEach((ev) => map.on(ev, (e) => { if (e.originalEvent) this.setFollow(false); }));
      // The screen's moves rebuild the points: what the eye leaves is let
      // go, what it finds is drawn, and the zoom re-sorts the piled ones.
      // The map moves at every frame while it follows the car: the places
      // are weighed again at most once a second then (it used to be every
      // frame — the whole list re-sent to MapLibre, every icon laid out
      // again: the head unit's lag), and at once when a move ends.
      var poiSoon = () => { var t = performance.now(); if (!this.poiMoveAt || t - this.poiMoveAt > 1000) { this.poiMoveAt = t; this.refreshPois(); } };
      map.on("move", poiSoon);
      map.on("moveend", () => this.refreshPois());
      map.on("zoom", poiSoon);
      // Zoomed by hand (pinch, wheel, buttons): the tilt follows the zoom.
      // During a pinch the camera itself is set (a setPitch would stop the
      // gesture); a zoom by the buttons or a framing eases there at its end.
      map.on("zoom", (e) => {
        if (this.arOn || !this.pitchOn() || !(e && e.originalEvent)) return;
        // The 2D kept by hand (« 3D vue », gps-dock.js): let go once zoomed out to the flat map.
        this.vueZoomed();
        // Held after « Nord »: let go once zoomed out to the flat map.
        if (this.pitchHold != null) { if (this.pitchLaw(map.getZoom(), this.pitchBase()) < 0.5) this.pitchHold = null; else return; }
        var want = this.pitchLaw(map.getZoom(), this.pitchBase()), tr = map.transform;
        if (Math.abs(map.getPitch() - want) < 0.3) return;
        try { if (typeof tr.setPitch === "function") tr.setPitch(want); else tr.pitch = want; map.triggerRepaint(); }
        catch (err) { /* left as it is */ }
      });
      map.on("zoomend", (e) => {
        if (this.arOn || !this.pitchOn() || (e && e.igorLaw) || (this.follow && !this.grabbed) || this.pitchHold != null) return;
        var want = this.pitchLaw(map.getZoom(), this.pitchBase());
        if (Math.abs(map.getPitch() - want) > 1) map.easeTo({ pitch: want, duration: 350 }, { igorLaw: true });
      });
      map.on("zoomend", () => this.refreshPois());
      map.on("pitchend", () => this.refreshPois());
      // Tilted by hand (two fingers): that tilt is kept, zooming in or out,
      // until « Recentrer » or a zoom out to the flat map and back in.
      // Laid flat by hand: the map stays flat (the 2D lock, gps-dock.js) until
      // a zoom out to the flat map and back in, or the « 3D vue » button.
      map.on("pitchend", (e) => { if (!this.arOn && e && e.originalEvent && this.pitchOn()) this.vueTilted(); });
      // « 3D vue » says the view of the moment.
      map.on("pitchend", () => this.vueDraw());
      map.on("zoomend", () => this.vueDraw());
      // A tap on the map asks what to do with the place under the finger.
      // (The held finger was tried twice for the same ask; twice the radio's
      // browsers kept the question to themselves. The plain tap answers.)
      // The finger on the map also stills the car's view: while it is down,
      // the fixes no longer jump the map under it — moving the map while
      // rolling was a fight against every new fix landing. The recenter
      // button (or the pause gone by) brings the following back.
      map.on("mousedown", () => { this.grabbed = true; });
      map.on("touchstart", () => { this.grabbed = true; });
      map.on("mouseup", () => { this.grabbed = false; });
      map.on("touchend", () => { this.grabbed = false; });
      map.on("click", (e) => this.mapPick(e));
      // The fingers on the map are the map's (not the page's scroll or swipe).
      this.$("map").style.touchAction = "none";
      map.on("style.load", () => {
        // The roads of whatever base map: line layers of OpenMapTiles' « transportation ».
        this.roads = (map.getStyle().layers || []).filter((l) => l.type === "line" && (/transportation|road/i.test(String(l["source-layer"] || "")) || /^roads?(-|$)/i.test(String(l.id || "")))).map((l) => l.id);
        if (!map.getSource("route")) {
          map.addSource("route", { type: "geojson", data: this.routeData(), lineMetrics: true });
          map.addLayer({ id: "route-case", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#0b3f86", "line-width": GPS_CASE_W, "line-opacity": 0.95 } });
          map.addLayer({ id: "route-glow", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#3fa9ff", "line-width": GPS_GLOW_W, "line-blur": GPS_GLOW_BLUR, "line-opacity": 0.32 } }, "route-case");
          map.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#46b4ff", "line-width": GPS_ROUTE_W } });
          map.addLayer({ id: "route-core", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#d4f0ff", "line-width": GPS_CORE_W, "line-opacity": 0.22, "line-blur": GPS_CORE_W } });
        }
        // The route's slow stretches (TomTom): orange when it slows, red when it is jammed.
        if (!map.getSource("routejam")) {
          map.addSource("routejam", { type: "geojson", data: this.routeJamData() });
          map.addLayer({ id: "routejam", type: "line", source: "routejam", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": ["match", ["get", "level"], 2, "#e5323b", "#f08c1a"], "line-width": GPS_ROUTE_W } });
        }
        this.jamGradient();
        if (this.look) setTimeout(() => this.applyLook(), 0);  // after the trail and the rest of style.load
        if (!map.getSource("trail")) {
          map.addSource("trail", { type: "geojson", data: this.trailData() });
          map.addLayer({ id: "trail-glow", type: "line", source: "trail", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#3fa9ff", "line-width": GPS_GLOW_W, "line-blur": GPS_GLOW_BLUR, "line-opacity": 0.12 } });
          map.addLayer({ id: "trail-case", type: "line", source: "trail", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#262d36", "line-width": GPS_CASE_W } });
          map.addLayer({ id: "trail", type: "line", source: "trail", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": "#7f8c9c", "line-width": GPS_ROUTE_W } });
        }
        this.maneuverLayers(map);
        this.drawAlts();
        // `buildings: false`: the map without its buildings (less to draw).
        if (this.config.buildings === false) (map.getStyle().layers || []).forEach((l) => {
          if (/building/i.test(l.id + " " + (l["source-layer"] || ""))) map.setLayoutProperty(l.id, "visibility", "none");
        });
        if (this.config.basemap === "tomtom-3d" && !this.spareOn && !this.mapboxCfg) this.tomtom3d(map);
        this.styleLayers();
        this.msgShown = null;
        this.message("");
      });
      // A grey map says nothing by itself: its wounds (a style refused, a
      // WebGL gone, tiles unreachable) are shown in the message band, so the
      // screen tells what ails it instead of the browser's buried console.
      map.on("error", (e) => {
        var err = e && e.error, m = err && (err.message || (err.status ? "réponse " + err.status : "")) || String((err && err.message) || err || "erreur inconnue");
        if (m.indexOf("/api/") < 0 && this.lastNives) m += " · " + this.lastNives.replace(window.location.origin, "");
        console.warn("igor-gps-card:", err || e);
        // TomTom failing again and again (no answer, quota, refused): the spare map.
        var eu = String((err && err.url) || "");
        if (this.mapboxCfg && /traffic\/map\/4\/tile\/flow/.test(eu) && !this.ttFlowDown) {
          this.ttFlowFails = (this.ttFlowFails || 0) + 1;
          if (this.ttFlowFails >= 4) { this.ttFlowDown = true; try { this.mbxTraffic(this.map, true); } catch (e2) { /* */ } }
        }
        if (this.mapboxCfg && /api\.mapbox\.com/.test(eu) && err && (err.status === 401 || err.status === 403)) {
          this.mapboxOff = true; this.toast("Clé Mapbox refusée : retour à la carte habituelle", 9000); setTimeout(() => this.restartMap(), 0); return;
        }
        if (!this.spareOn && (/\/api\/nives\/tomtom\/|api\.tomtom\.com/.test(eu) || eu.indexOf(this.nivesUrl("tomtom/")) >= 0)) {
          var tn = Date.now();
          this.ttFails = (this.ttFails || []).filter((x) => tn - x < 30000).concat([tn]);
          if (this.ttFails.length >= 8 && this.spareStat && this.spareStat.usable) this.goSpare("TomTom ne répond pas");
          else if (this.ttFails.length >= 8 && !this.ttDown) this.noKeyFallback("TomTom ne répond pas");
        }
        // A tile or an icon refused now and then: the map goes on. Said on the
        // screen only in debug (the console keeps it), never an address there.
        if (!this.config.debug) return;
        if (this.msgShown === m) return;
        this.msgShown = m;
        this.message("carte : " + m);
        clearTimeout(this.msgTimer);
        this.msgTimer = setTimeout(() => { this.msgShown = null; this.message(""); }, 8000);
      });
      // The card taller than wide (a phone held upright) tightens itself:
      // the portrait class moves the pieces aside so nothing sits on the map.
      new ResizeObserver(() => {
        var c = this.$("card");
        c.classList.toggle("portrait", c.clientHeight > c.clientWidth);
        map.resize();
      }).observe(this.$("map"));
      this.pos = p;
      this.shown = this.heading;
      if (!this.raf) this.raf = requestAnimationFrame(() => this.tick());
    }
    // The road lines drawn between two points (and a margin around them).
    roadLines(a, b, margin) {
      var map = this.map;
      if (!map || !this.roads || !this.roads.length) return [];
      var pa = map.project(a), pb = b ? map.project(b) : pa, m = margin || 60;
      var feats;
      try {
        feats = map.queryRenderedFeatures([[Math.min(pa.x, pb.x) - m, Math.min(pa.y, pb.y) - m], [Math.max(pa.x, pb.x) + m, Math.max(pa.y, pb.y) + m]], { layers: this.roads });
      } catch (e) { return []; }
      var lines = [];
      feats.forEach((f) => {
        var g = f.geometry, props = f.properties || {};
        // OpenMapTiles says class/subclass; a TomTom style, roadClass/roadFunction.
        var cls = String(props.class || props.subclass || props.roadClass || props.roadFunction || "");
        // Only where a car drives: no railway, path, footway, cycleway, ferry.
        if (!g || /rail|transit|path|footway|pedestrian|cycle|bicycle|bridleway|steps|track|ferry|cable|aerial|pier/.test(cls)) return;
        if (/rail|path|ferry|aeroway|pier|transit|cable/.test(String(f.layer && f.layer.id || ""))) return;
        if (g.type === "LineString") lines.push(g.coordinates);
        else if (g.type === "MultiLineString") g.coordinates.forEach((l) => lines.push(l));
      });
      return lines;
    }
    // The nearest road drawn around a point, within `snap` metres (null otherwise).
    road(p, within, heading, now) {
      var map = this.map;
      if (!map || !this.roads || !this.roads.length || !(within > 0)) return null;
      // The search square: `within` metres around p, in pixels at this zoom.
      var mpp = 40075016 * Math.cos(gpsRad(p[1])) / (512 * Math.pow(2, map.getZoom()));
      var lines = this.roadLines(p, null, Math.min(600, within / mpp + 10));
      // Moving, a road that goes the car's way wins over a nearer one across
      // it (a crossing street, a parallel lane of the other direction is fine).
      var best = null;
      var bestStay = null;
      lines.forEach((l) => {
        var b = gpsOnLine(p, l);
        if (!b || b.dist > within) return;
        var off = heading == null ? 0 : Math.abs(((gpsAlong(b.bearing, heading) - heading + 540) % 360) - 180);
        // Staying on the road already taken wins over a slightly nearer one
        // (a noisy fix should not jump to a side street).
        var stay = this.lastRoad && gpsOnLine(this.lastRoad, l);
        b.stay = !!(stay && stay.dist <= 8);
        b.score = b.dist + (off > 50 ? 1000 : off * 0.15) + (this.lastRoad && !b.stay ? 15 : 0);
        if (!best || b.score < best.score) best = b;
        if (b.stay && b.score < 1000 && (!bestStay || b.score < bestStay.score)) bestStay = b;
      });
      // Parallel roads going the same way (a GPS that wanders between them):
      // the road taken is kept until the other one has been clearly nearer for
      // 3 seconds. A real turn changes the heading and switches at once.
      if (best && bestStay && best !== bestStay && best.score < 1000) {
        if (best.dist + 12 < bestStay.dist) {
          this.switchAt = this.switchAt || now || performance.now();
          if ((now || performance.now()) - this.switchAt < 3000) return bestStay;
        } else { this.switchAt = 0; return bestStay; }
      }
      this.switchAt = 0;
      return best && best.score < 1000 ? best : best && heading == null ? best : null;
    }
    tick() {
      this.raf = requestAnimationFrame(() => this.tick());
      if (!this.map || !this.fix) return;
      var now = performance.now(), speed = this.speedMps(), moving = speed > GPS_MOVING;
      // The map is drawn `fps` times a second while the car moves (20 by
      // default: smooth, and half the work of drawing at every screen frame),
      // 3 when it stands still. A screen that cannot keep up (its own frames
      // come late) is drawn less often, down to 6, and more again when it can.
      var gap = this.rafAt ? now - this.rafAt : 16;
      this.rafAt = now;
      this.rafAvg = this.rafAvg == null ? gap : this.rafAvg + (Math.min(gap, 500) - this.rafAvg) * 0.05;
      var want = Math.max(5, Math.min(60, Number(this.look && this.look.ips) || Number(this.config.fps) || (this.hq() ? 60 : this.offlineReady ? 8 : 20)));
      if (!this.fpsNow || this.fpsNow > want) this.fpsNow = want;
      if (!this.paceAt) this.paceAt = now;
      if (now - this.paceAt > 5000) {
        this.paceAt = now;
        if (this.rafAvg > 40) this.fpsNow = Math.max(6, Math.round(this.fpsNow * 0.7));
        else if (this.rafAvg < 25) this.fpsNow = Math.min(want, Math.round(this.fpsNow * 1.25) + 1);
      }
      var rate = moving || this.way || this.drPos ? this.fpsNow : 3;
      if (this.frameAt && now - this.frameAt < 1000 / rate - 3) return;
      // Eased by the time gone by, so the movement is the same at any rate.
      var fr = this.frameAt ? Math.max(0.25, Math.min(12, (now - this.frameAt) / 16.67)) : 1;
      this.frameAt = now;
      var ease = function (k) { return 1 - Math.pow(1 - k, fr); };
      // Driving (not manoeuvring): the car goes where it faces, never back.
      var forward = speed > GPS_FWD;
      // A relocation (the GPS found again far from where it was lost): the
      // old path and the old estimate are gone; the arrow goes to the new
      // point, and nothing holds it back on the road it left.
      if (this.reloc) { this.reloc = false; this.way = null; this.drPos = null; this.drAt = 0; }
      // Between two fixes: on along the heading, 4 s at most (not when slow:
      // the car may be reversing).
      var elapsed = Math.min((now - this.fix.time) / 1000, GPS_PREDICT_S);
      var target = speed > GPS_SLOW ? gpsProject(this.fix.point, this.heading, speed * elapsed) : this.fix.point;
      // No fix for a while (a tunnel, a lost signal, a phone that reports
      // every 20 s) while the car still drives: the arrow goes on at the last
      // speed — the OBD's when it answers, else the GPS's own — along the
      // route when guided, else along the road it is on. The OBD may carry it
      // 3 minutes (a tunnel); the GPS's word only bridges to the next fix,
      // 20 s at most: the fix, whenever it comes, is the truth.
      var lost = (now - this.fix.time) / 1000;
      var obd = this.obdSpeed();
      if (this.config.dead_reckoning !== false && this.byCar() && speed > GPS_SLOW && lost > GPS_PREDICT_S && lost < (obd != null ? GPS_DR_MAX_S : 20)) {
        target = this.deadReckon(now, speed);
      } else { this.drPos = null; this.drAt = 0; }
      // Onto the road, a few times a second, moving or stopped, as a
      // navigator does: within `snap` metres, or what the GPS says it may be
      // off by when that is more (at most 150 m).
      var snapM = this.byCar() ? Number(this.config.snap) || 0 : 0;
      if (snapM > 0) snapM = gpsTrust(this.accuracy, 10, Math.max(snapM, Math.min(this.accuracy || 0, 150)), snapM);
      if (snapM > 0 && (!this.snapAt || now - this.snapAt > (this.offlineReady ? 1000 : 200))) {
        this.snapAt = now;
        // Guided: the car is on its route as long as it is near enough (a GPS
        // off by a few tens of metres, a parallel street), never on another road.
        this.snapped = this.routeSnap(target, moving) || this.road(target, snapM, moving ? this.heading : null, now);
        if (this.snapped) this.lastRoad = this.snapped.point;
        this.$("snapEl").textContent = this.drPos ? "gps perdu · position estimée" : this.snapped ? "sur la route" : "";
        this.$("snapEl").classList.toggle("dr", !!this.drPos);
      }
      // Driving, the arrow never goes back along its road: a target behind
      // it (a late or noisy fix) holds it where it is.
      if (forward && gpsAhead(this.pos, target, this.heading) < -0.5) target = this.pos;
      var s = this.snapped;
      if (s && forward && gpsAhead(this.pos, s.point, this.heading) < -0.5) s = null;
      if (s && gpsDist(s.point, target) <= (s.lock || snapM) * 1.5) {
        target = s.point;
        // On a road and rolling (not manoeuvring): the arrow takes the road's direction.
        // On the route: always its way (the car is on its way, in its lane).
        // Elsewhere: the road's way nearest to where the car goes.
        if (speed > GPS_SLOW) { this.heading = gpsLerpAngle(this.heading, s.onRoute ? s.bearing : gpsAlong(s.bearing, this.goingTo()), ease(0.2)); if (this.hstate) this.hstate.heading = this.heading; }
      }
      // A leap (a late fix): the arrow drives there along the roads, not across.
      var before = this.pos;
      var jump = gpsDist(this.pos, target);
      // On the route, the arrow follows the route itself, never the streets beside it.
      if (s && s.onRoute) this.way = null;
      if (s && !s.onRoute && !this.way && jump > 25 && jump < 400) {
        var way = gpsRoadPath(this.roadLines(this.pos, target, 40), this.pos, target);
        // Not a way that starts by turning back (a car does not).
        var backwards = forward && way && way.length > 1 && gpsDist(way[0], way[1]) > 1 && gpsTurn(this.heading, gpsBearing(way[0], way[1])) > 110;
        if (way && way.length > 2 && !backwards) { this.way = way.slice(1); this.wayFrom = now; this.wayLen = jump; }
      }
      if (this.way && this.way.length) {
        // About a second for the whole way, at least the car's speed.
        var step = Math.max(this.wayLen * 0.06, speed * 0.016 * 1.2) * fr, left = step;
        while (left > 0 && this.way.length) {
          var nx = this.way[0], d = gpsDist(this.pos, nx);
          if (d <= left) { this.pos = nx; this.way.shift(); left -= d; }
          else { var f = left / d; this.pos = [this.pos[0] + (nx[0] - this.pos[0]) * f, this.pos[1] + (nx[1] - this.pos[1]) * f]; left = 0; }
        }
        if (!this.way.length || now - this.wayFrom > 2500) this.way = null;
      } else {
        var k = jump > 400 ? 1 : ease(0.15);
        this.pos = [this.pos[0] + (target[0] - this.pos[0]) * k, this.pos[1] + (target[1] - this.pos[1]) * k];
      }
      // Last guard: driving, not a step back (a big jump, a real relocation, still goes).
      if (forward && jump <= 400 && gpsAhead(before, this.pos, this.heading) < -0.2) this.pos = before;
      this.shown = gpsLerpAngle(this.shown, this.heading, ease(0.1));
      this.marker.setLngLat(this.pos);
      if (this.arrowEl) {
        var apt = Math.min(42, this.map.getPitch() || 0), arz = ((this.shown - (this.map.getBearing() || 0)) % 360 + 360) % 360, akey = Math.round(apt * 2) + "|" + Math.round(arz * 4);
        var dot = this.dotMode(speed);
        // At home (presence): no dot left at the GPS's last word; the house glows instead.
        if (!this.homeAt || now - this.homeAt > 5000) { this.homeAt = now; try { this.homeCheck(); } catch (e) { /* as it was */ } }
        if (this.meEl) { var vis0 = this.homeHere ? "hidden" : ""; if (this.meEl.style.visibility !== vis0) this.meEl.style.visibility = vis0; }
        if (dot !== this.dotOn && this.meEl) {
          this.dotOn = dot; this.meEl.classList.toggle("dot", dot); this.arrowKey = null;
          // Off the car: no speed nor speed limit (a walker has no use for them).
          var cd = this.$("card"); if (cd) { cd.classList.toggle("walk", dot); cd.classList.toggle("withspeed", !dot && this.config.show_speed !== false); }
        }
        if (akey !== this.arrowKey) {
          this.arrowKey = akey;
          if (dot) { var bm = this.meEl.querySelector(".beam"); if (bm) bm.style.transform = "rotate(" + arz.toFixed(1) + "deg)"; }
          else this.arrowEl.style.transform = "perspective(320px) rotateX(" + apt.toFixed(1) + "deg) rotateZ(" + arz.toFixed(2) + "deg)";
        }
        if (dot && this.meEl) this.meEl.classList.toggle("nobeam", this.sensCompass ? this.sensCompass() == null && speed < 1 : speed < 1);
      }
      try { this.liveCut(now); } catch (e) { /* the route as it was */ }
      if (!this.trailAt || now - this.trailAt > 1000) {
        this.trailAt = now;
        // On the road only once the arrow has reached it (not while gliding across).
        var on = s && gpsDist(this.pos, s.point) < 3 ? s : null;
        this.addTrail(on ? s.point : this.pos, on);
      }
      if (this.route && (!this.navAt || now - this.navAt > 1000)) { this.navAt = now; this.navTick(now, moving); }
      else if (!this.route && this.guideOn) this.publishGuide(null);
      if ((this.config.speed_limits !== false || this.config.street_names !== false) && (!this.limitAt || now - this.limitAt > (this.offlineReady ? 3000 : 800))) { this.limitAt = now; this.limitTick(now, moving); }
      if (!this.alertAt || now - this.alertAt > 500) { this.alertAt = now; this.alertTick(now, speed); }
      if (this.map) {
        var obr = Math.round(this.map.getBearing() || 0);
        if (obr !== this.orientBr) { this.orientBr = obr; var oi = this.$("orient").firstElementChild; if (oi) oi.style.transform = "rotate(" + (-obr) + "deg)"; }
      }
      if (!this.poiTickAt || now - this.poiTickAt > 1000) { this.poiTickAt = now; this.drivingSize(); this.poiTick(now, speed); this.camTick(now); this.fuelTick(now); this.trafficTick(now, moving); this.publishAhead(now); this.refreshFuelTags(this.lastShown); this.themeTick(); try { this.pauseTick(now, speed); } catch (e) { /* later */ } }
      // The stations' panel, left open, follows the car: gone far enough from
      // where it last asked (400 m, and never twice within ten seconds), it
      // asks again — the list is the stations around the car, not the ones
      // around where the car stood when the button was pressed.
      if (!this.fuelRefAt || now - this.fuelRefAt > 10000) {
        this.fuelRefAt = now;
        if (!this.$("fpanel").hidden && this.pos && this.fuelHere && gpsDist(this.fuelHere, this.pos) > 400) this.openFuel(true);
      }
      if (this.follow && !this.grabbed) {
        var h = this.$("map").clientHeight;
        // The recentered view is the navigator's own: the car back at its
        // place, the road ahead, and the tilt with it — a map the finger
        // laid flat stands up again the moment the card takes the wheel back.
        var LK = this.look || {}, pitch0 = LK.pi != null ? LK.pi : this.config.pitch, lift = { haut: 0.2, milieu: 0.35, bas: 0.5 }[LK.cy] || 0.35;
        var view = { center: this.homeHere && this.homeLL ? this.homeLL : this.pos, bearing: this.headingUp ? this.shown : 0, pitch: pitch0 != null && !isNaN(Number(pitch0)) ? Number(pitch0) : 45, padding: { top: this.headingUp ? h * lift : 0, bottom: 0, left: 0, right: 0 } };
        var pBase = view.pitch;
        // As a navigator: farther out the faster (more road ahead), closer
        // before a turn, back out after it; eased, never a jump.
        if (LK.az != null ? !!Number(LK.az) : this.config.auto_zoom !== false) {
          var base = Number(LK.zm != null ? LK.zm : this.config.zoom) || 16, kmh = speed * 3.6;
          // By stages, as a navigator: town, roads, fast roads, motorway
          // (4 km/h either side of each step, so it does not hesitate).
          var edges = [30, 55, 85, 115], zst = this.zStage || 0;
          while (zst < 4 && kmh > edges[zst] + 4) zst++;
          while (zst > 0 && kmh < edges[zst - 1] - 4) zst--;
          this.zStage = zst;
          var tz = base + [0.3, 0, -0.8, -1.6, -2.3][zst];
          // Closer before a turn: 20 seconds ahead (250 m to 1 km).
          var near = Math.max(250, Math.min(1000, speed * 20));
          if (this.route && this.nextDist != null && this.nextDist < near) tz = Math.max(tz, Math.min(base + 0.6, tz + 1.4));
          this.zoomNow = this.zoomNow == null ? tz : this.zoomNow + (tz - this.zoomNow) * ease(0.02);
          view.zoom = this.zoomNow;
        }
        view.pitch = this.config.mur ? this.map.getPitch() : this.pitchHold != null ? this.pitchHold : this.pitchLaw(view.zoom != null ? view.zoom : this.map.getZoom(), pBase);
        // Nothing moved (the car parked): nothing is drawn.
        var vkey = this.pos[0].toFixed(7) + "," + this.pos[1].toFixed(7) + "," + view.bearing.toFixed(1) + "," + (view.zoom == null ? "" : view.zoom.toFixed(3)) + "," + view.pitch.toFixed(1) + "," + h;
        if (vkey !== this.viewKey) { this.viewKey = vkey; this.map.jumpTo(view); }
      }
    }
  }

