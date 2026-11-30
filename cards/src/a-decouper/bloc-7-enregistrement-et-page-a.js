  function define(name, cls, label, description) {
    if (!customElements.get(name)) customElements.define(name, cls);
    window.customCards = window.customCards || [];
    window.customCards.push({ type: name, name: label, description: description });
  }
  define("igor-settings-card", IgorSettingsCard, "Igor · réglages", "Des tuiles de réglages, chacune ouvrant sa fenêtre (textes, nombres, interrupteurs).");
  define("igor-drive-card", IgorDriveCard, "Igor · conduite", "Le centre de l'autoradio : trajet, radar, moteur ou consommation, selon la route.");
  define("igor-messages-card", IgorMessagesCard, "Igor · messages", "Les derniers messages du téléphone, et l'appel en cours au-dessus.");
  define("igor-phone-card", IgorPhoneCard, "Igor · téléphone", "Le téléphone sur le socle (favoris), ou absent (Waze).");
  define("igor-arrival-card", IgorArrivalCard, "Igor · à l'arrivée", "Le prochain rendez-vous, à l'heure ou en retard.");
  define("igor-guide-card", IgorGuideCard, "Igor · guidage", "La colonne du GPS : la prochaine manœuvre et l'arrivée, ou « Où allons-nous ? » sans itinéraire.");
  define("igor-gear-card", IgorGearCard, "Igor · rapport", "Le compte-tours, le rapport engagé et le conseil de rapport.");
  define("igor-gauge-card", IgorGaugeCard, "Igor · jauge", "Une valeur sur un arc coloré.");
  define("igor-live-card", IgorLiveCard, "Igor · en direct", "Les dernières secondes de quelques capteurs, une bande chacun.");
  define("igor-diag-card", IgorDiagCard, "Igor · diagnostic", "La santé du moteur : bilan, systèmes, défaut expliqué par Igor, tests antipollution.");
  define("igor-schedule-card", IgorScheduleCard, "Igor · échéancier", "Les entretiens à venir sur les kilomètres à parcourir.");
  define("igor-fuel-card", IgorFuelCard, "Igor · carburant", "Le carburant par mois et les derniers pleins.");
  define("igor-wall", IgorWall, "Igor · mur", "Tout l'écran : barre d'état des machines et colonnes de cartes jusqu'en bas.");
  define("igor-journal-card", IgorJournalCard, "Igor · journal", "Les derniers échanges avec Igor.");
  define("igor-bank-card", IgorBankCard, "Igor · banque", "Les comptes, le mois, les dépenses par catégorie, les budgets et les opérations d'une intégration bancaire.");
  define("igor-notifications-card", IgorNotificationsCard, "Igor · notifications", "Les notifications de Home Assistant : celles à traiter, et celles envoyées (téléphone, Telegram).");
  define("igor-docker-card", IgorDockerCard, "Igor · Docker", "Les conteneurs de Portainer.");
  define("igor-net-card", IgorNetCard, "Igor · réseau", "Le débit d'un routeur sur la dernière heure.");
  define("igor-energy-card", IgorEnergyCard, "Igor · énergie", "La puissance, heure par heure aujourd'hui.");
  define("igor-camera-card", IgorCameraCard, "Igor · caméra", "L'image d'une caméra, rafraîchie toutes les quelques secondes.");
  define("igor-assist-card", IgorAssistCard, "Igor · Igor", "Igor : son état, parler (appui), l'activer ou non (appui long).");
  define("igor-buttons-card", IgorButtonsCard, "Igor · boutons", "Une rangée de boutons qui appellent un service ou ouvrent une page (size: big pour un téléphone).");
  define("igor-weather-card", IgorWeatherCard, "Igor · météo", "Maintenant, heure par heure, et les jours en barres de températures.");
  define("igor-trips-card", IgorTripsCard, "Igor · trajets", "Le carnet d'une voiture : le trajet en grand, les derniers trajets, les records.");
  define("igor-alarm-card", IgorAlarmCard, "Igor · réveil", "Un réveil (intégration Alarm Clocks) en une ligne.");
  define("igor-docker-manage-card", IgorDockerManageCard, "Igor · Docker (gestion)", "Les conteneurs de Portainer, leurs totaux et leurs boutons.");
  define("igor-proxmox-card", IgorProxmoxCard, "Igor · Proxmox", "L'hôte Proxmox, ses machines et son stockage.");
  define("igor-history-card", IgorHistoryCard, "Igor · courbes", "Quelques capteurs sur les dernières heures.");
  define("igor-tiles-card", IgorTilesCard, "Igor · tuiles", "De gros boutons : scènes, lumières, médias… (appui : action, appui long : détails).");
  define("igor-control-card", IgorControlCard, "Igor · commande", "Un appareil et ses boutons (volet, aspirateur…).");
  define("igor-clock-card", IgorClockCard, "Igor · horloge", "L'heure en grand et la date.");
  define("igor-alerts-card", IgorAlertsCard, "Igor · alertes", "Ce qui ne va pas : machines, disques, conteneurs, mises à jour, internet.");
  define("igor-music-card", IgorMusicCard, "Igor · musique", "Ce qui joue, les commandes, les enceintes, la recherche et les raccourcis (Music Assistant).");
  define("igor-facts-card", IgorFactsCard, "Igor · faits", "Quelques états, une ligne chacun ; une entité absente est ignorée.");
  define("igor-dns-card", IgorDnsCard, "Igor · DNS en direct", "Les requêtes DNS d'AdGuard Home en direct, par appareil (administrateurs).");
  define("igor-map-card", IgorMapCard, "Igor · le monde", "Où vont les connexions de la maison, par pays et opérateur (administrateurs).");
  define("igor-wifi-card", IgorWifiCard, "Igor · Wi-Fi", "Qui est connecté à quel Wi-Fi (OpenWrt), avec le signal et le débit (administrateurs).");
  define("igor-netmap-card", IgorNetmapCard, "Igor · schéma réseau", "Le réseau par VLAN autour d'OPNsense, pilotable : dispositions, déplacement, zoom, filtres (administrateurs).");
  define("igor-talkers-card", IgorTalkersCard, "Igor · les plus actifs", "Les appareils qui échangent le plus à travers le routeur (administrateurs).");
  define("igor-wifi-scan-card", IgorWifiScanCard, "Igor · Wi-Fi voisins", "Les réseaux Wi-Fi alentour et les canaux occupés, entendus par OpenWrt (administrateurs).");
  define("igor-news-card", IgorNewsCard, "Igor · dépêches", "Les derniers titres d'un flux RSS ou Atom (dépêches, actualités).");
  define("igor-mini-card", IgorMiniCard, "Igor · capteur", "Un capteur et ses 24 heures sur une ligne.");
  define("igor-car-card", IgorCarCard, "Igor · voiture", "La voiture qui roule : vitesse, régime, température, batterie, trajet.");
  define("igor-security-card", IgorSecurityCard, "Igor · sécurité", "L'alarme (armer, désarmer avec le code), la caméra active ou privée, ses positions enregistrées.");
  define("igor-mapbox-card", IgorMapboxCard, "Igor · Mapbox", "Mapbox tel quel : ses couleurs, ses bâtiments 3D, sa lumière selon l'heure, son trafic, sa recherche et ses itinéraires.");
  define("igor-gps-card", IgorGpsCard, "Igor Explorer", "La carte d'Igor : guidage, radars, lieux d'OpenStreetMap, carte à explorer.");
  define("igor-carmedia-card", IgorCarMediaCard, "Igor · musique de la voiture", "Le titre en cours sur l'autoradio et trois gros boutons.");

  // ===== no top bar with the "Igor Journal (tablette)" theme =====
  var NOHEAD_CSS = ":host { --header-height: 0px !important; } .header { display: none !important; } #view { padding-top: env(safe-area-inset-top, 0px) !important; min-height: 100vh !important; }";
  function lovelaceRoot() {
    try {
      var ha = document.querySelector("home-assistant");
      var main = ha && ha.shadowRoot && ha.shadowRoot.querySelector("home-assistant-main");
      var panel = main && main.shadowRoot && main.shadowRoot.querySelector("ha-panel-lovelace");
      return panel && panel.shadowRoot && panel.shadowRoot.querySelector("hui-root");
    } catch (e) { return null; }
  }
  // Only a page that shows an igor-wall loses the bar: another dashboard
  // (one with several tabs, say) keeps its tabs on the same device.
  function currentView(root) {
    var cfg = root && root.lovelace && root.lovelace.config;
    if (!cfg || !Array.isArray(cfg.views)) return undefined;
    var seg = decodeURIComponent((window.location.pathname.split("/")[2] || ""));
    for (var i = 0; i < cfg.views.length; i++) {
      if (cfg.views[i] && String(cfg.views[i].path || "") === seg) return cfg.views[i];
    }
    return cfg.views[/^\d+$/.test(seg) ? Number(seg) : 0] || null;
  }
  // A wall with `kiosk: true` (a car's head unit), a map that is a second
  // screen (`display_only: true`, the phone under it) or the whole screen
  // (`edge_to_edge: true`, the phone's GPS): no top bar on its
  // pages, whatever the device's theme.
  function viewKiosk(root) {
    var view = currentView(root);
    if (!view) return false;
    try { return /"type":"custom:igor-wall"[^]*?"kiosk":true|"kiosk":true[^]*?"type":"custom:igor-wall"|"display_only":true|"edge_to_edge":true/.test(JSON.stringify(view)); } catch (e) { return false; }
  }
  function viewHasWall(root) {
    var cfg = root && root.lovelace && root.lovelace.config;
    if (!cfg || !Array.isArray(cfg.views)) return true;
    var seg = decodeURIComponent((window.location.pathname.split("/")[2] || ""));
    var view = null;
    for (var i = 0; i < cfg.views.length; i++) {
      if (cfg.views[i] && String(cfg.views[i].path || "") === seg) { view = cfg.views[i]; break; }
    }
    if (!view) view = cfg.views[/^\d+$/.test(seg) ? Number(seg) : 0];
    if (!view) return false;
    try { return JSON.stringify(view).indexOf("custom:igor-wall") >= 0; } catch (e) { return false; }
  }
  function wantsNoHeader(root) {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--igor-hide-header").trim().replace(/["']/g, "");
    var q = window.location.search || "";
    if (/[?&](barre|edit)(=|&|$)/.test(q)) return false;
    if (root && root.lovelace && root.lovelace.editMode) return false;
    if (v === "1" || v === "true") return viewHasWall(root);
    return viewKiosk(root);
  }
  function wantsNoMenu(root) {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--igor-hide-menu").trim().replace(/["']/g, "");
    if (v !== "1" && v !== "true") return false;
    if (/[?&](menu|edit)(=|&|$)/.test(window.location.search || "")) return false;
    return !(root && root.lovelace && root.lovelace.editMode);
  }
  function wantsLogo(root) {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--igor-header-logo").trim().replace(/["']/g, "");
    if (v !== "1" && v !== "true") return false;
    return !(root && root.lovelace && root.lovelace.editMode);
  }
  var EYE_SVG = '<svg viewBox="0 0 256 256" aria-hidden="true" style="width:100%;height:100%;display:block"><rect x="107" y="20" width="44" height="216" fill="#e9e4da"/><circle cx="128" cy="96" r="48" fill="#07080a" stroke="#e5323b" stroke-width="16"/><circle cx="128" cy="96" r="16" fill="#e5323b"/></svg>';
  function headerLogo(root, on) {
    var sr = root.shadowRoot;
    var logo = sr.getElementById("igor-logo"), pad = sr.getElementById("igor-logo-pad");
    var bar = on ? sr.querySelector(".toolbar") : null;
    var r = bar ? bar.getBoundingClientRect() : null;
    if (!r || r.height < 20) {
      if (logo) logo.remove();
      if (pad) pad.remove();
      return;
    }
    // At the bar's left edge; the « ☰ » button, when there is one, and the
    // tabs move right by the same room.
    var left = r.left + 12;
    if (!logo) {
      logo = document.createElement("div");
      logo.id = "igor-logo";
      logo.innerHTML = EYE_SVG;
      logo.style.cssText = "position:fixed;z-index:5;width:22px;height:22px;pointer-events:none;";
      sr.appendChild(logo);
    }
    logo.style.left = Math.round(left) + "px";
    logo.style.top = Math.round(r.top + (r.height - 22) / 2) + "px";
    var css = ".toolbar { padding-left: 44px !important; }";
    if (!pad) { pad = document.createElement("style"); pad.id = "igor-logo-pad"; sr.appendChild(pad); }
    if (pad.textContent !== css) pad.textContent = css;
  }
  setInterval(function () {
    var root = lovelaceRoot();
    if (!root || !root.shadowRoot) return;
    var style = root.shadowRoot.getElementById("igor-nohead");
    var want = wantsNoHeader(root);
    if (want && !style) {
      style = document.createElement("style");
      style.id = "igor-nohead";
      style.textContent = NOHEAD_CSS;
      root.shadowRoot.appendChild(style);
      window.dispatchEvent(new Event("resize"));
    } else if (!want && style) {
      style.remove();
      window.dispatchEvent(new Event("resize"));
    }
    // The « ☰ » button gone from the dashboards (theme igor-hide-menu), tabs kept.
    var noMenu = wantsNoMenu(root);
    var mstyle = root.shadowRoot.getElementById("igor-nomenu");
    if (noMenu && !mstyle) {
      mstyle = document.createElement("style");
      mstyle.id = "igor-nomenu";
      mstyle.textContent = "ha-menu-button { display: none !important; }";
      root.shadowRoot.appendChild(mstyle);
    } else if (!noMenu && mstyle) {
      mstyle.remove();
    }
    // Igor's eye at the left of Home Assistant's top bar (theme
    // igor-header-logo), as on the wall: drawn over the bar, the bar's
    // content moved aside to make room.
    headerLogo(root, !want && wantsLogo(root));
    // A wide screen keeps Home Assistant's sidebar docked on the left: on
    // the kiosk, or without the menu button, it goes too (this device only;
    // a wall's « Menu » button still opens it).
    want = want || noMenu;
    var ha = document.querySelector("home-assistant");
    if (want && ha && ha.hass && ha.hass.dockedSidebar && ha.hass.dockedSidebar !== "always_hidden" && !sidebarDone) {
      sidebarDone = true;
      ha.dispatchEvent(new CustomEvent("hass-dock-sidebar", { detail: { dock: "always_hidden" } }));
    }
  }, 1000);
  var sidebarDone = false;


  // ===== maintenance: a screen lent to someone (the car at the garage) =====
  // A wall with `maintenance: input_boolean.x` makes this device remember that
  // switch. While it is on, every page of Home Assistant on this device lies
  // under a full-screen lock: nothing to read, nothing to touch, only a keypad
  // for the disarm code (nives.unlock_screen, the alarm's lockout) — or the
  // switch turned off from another device (the owner's phone). The last state
  // is kept here, so the lock is up at once, even before Home Assistant answers.
  (function () {
    var lockEl = null, codeEl, msgEl, code = "";
    function ls(k, v) {
      try {
        if (v === undefined) return window.localStorage.getItem(k);
        window.localStorage.setItem(k, v);
      } catch (e) { /* no storage: the switch alone decides */ }
      return null;
    }
    function hassNow() { var ha = document.querySelector("home-assistant"); return ha && ha.hass; }
    function show() {
      if (lockEl) return;
      lockEl = document.createElement("div");
      lockEl.style.cssText = "position:fixed;inset:0;z-index:2147483647;";
      var root = lockEl.attachShadow({ mode: "open" });
      root.innerHTML = "<style>" +
        ".l{position:absolute;inset:0;background:#07080a;color:#e9e4da;font-family:" + MONO + ";display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2.4vh;user-select:none;-webkit-user-select:none}" +
        ".l svg{width:min(14vh,90px);height:min(14vh,90px)}" +
        ".t{font-family:'Chakra Petch'," + MONO + ";letter-spacing:.3em;font-size:clamp(20px,4vh,34px);font-weight:600}" +
        ".s{color:#878c95;font-size:clamp(12px,2vh,16px);letter-spacing:.1em}" +
        ".c{height:2.4em;font-size:clamp(18px,3.4vh,28px);letter-spacing:.5em;color:#59d0e0;min-width:8em;text-align:center;border-bottom:1px solid #22262c}" +
        ".m{min-height:1.4em;color:#e5323b;font-size:clamp(12px,2vh,15px)}.m.ok{color:#5cc28f}" +
        ".k{display:grid;grid-template-columns:repeat(3,minmax(64px,11vh));gap:1.2vh}" +
        ".k button{height:min(9vh,64px);background:#111417;border:1px solid #22262c;border-radius:var(--igor-radius,3px);color:#e9e4da;font:inherit;font-size:clamp(18px,3vh,26px);cursor:pointer;display:grid;place-items:center;--mdc-icon-size:26px}" +
        ".k button:active{background:#1b1f24}.k .ok{border-color:#59d0e0;color:#59d0e0}" +
        "</style><div class=l>" + EYE.replace('style="width:100%;height:100%;display:block"', "") +
        "<div class=t>MAINTENANCE</div><div class=s>écran verrouillé · code pour déverrouiller</div>" +
        "<div class=c></div><div class=m></div><div class=k></div></div>";
      codeEl = root.querySelector(".c");
      msgEl = root.querySelector(".m");
      var pad = root.querySelector(".k");
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0", "OK"].forEach(function (k) {
        var b = document.createElement("button");
        b.type = "button";
        if (k === "del") {
          var ic = document.createElement("ha-icon");
          ic.setAttribute("icon", "mdi:backspace-outline");
          b.appendChild(ic);
          b.title = "Effacer";
          b.setAttribute("aria-label", "Effacer");
        } else b.textContent = k;
        if (k === "OK") b.className = "ok";
        b.addEventListener("click", function () { press(k); });
        pad.appendChild(b);
      });
      document.body.appendChild(lockEl);
      draw();
    }
    function draw() { if (codeEl) codeEl.textContent = code.replace(/./g, "•"); }
    function hide() { if (lockEl) { lockEl.remove(); lockEl = null; code = ""; } }
    function press(k) {
      if (k === "del") code = code.slice(0, -1);
      else if (k === "OK") { submit(); return; }
      else if (code.length < 12) code += k;
      msgEl.textContent = "";
      draw();
    }
    function submit() {
      var hass = hassNow(), ent = ls("igor-maintenance");
      if (!hass || !ent || !code) return;
      var c = code;
      code = "";
      draw();
      msgEl.className = "m";
      msgEl.textContent = "…";
      hass.callWS({ type: "call_service", domain: "nives", service: "unlock_screen", service_data: { code: c, entity_id: ent }, return_response: true })
        .then(function (r) {
          var res = (r && r.response) || {};
          msgEl.className = "m" + (res.ok ? " ok" : "");
          msgEl.textContent = res.message || (res.ok ? "Déverrouillé." : "Refusé.");
        })
        .catch(function () { msgEl.className = "m"; msgEl.textContent = "Indisponible (mettez à jour Igor)."; });
    }
    // The keyboard reaches the keypad only; nothing goes to the page below.
    window.addEventListener("keydown", function (ev) {
      if (!lockEl) return;
      ev.stopPropagation();
      ev.preventDefault();
      if (/^[0-9]$/.test(ev.key)) press(ev.key);
      else if (ev.key === "Backspace") press("del");
      else if (ev.key === "Enter") press("OK");
    }, true);
    setInterval(function () {
      var ent = ls("igor-maintenance");
      if (!ent) { hide(); return; }
      var hass = hassNow(), st = hass && hass.states && hass.states[ent];
      var on = st ? st.state === "on" : ls("igor-maintenance-on") === "1";
      ls("igor-maintenance-on", on ? "1" : "0");
      if (on) show(); else hide();
    }, 700);
  })();


  // ===== the car's screen locked without its owner's phone =====
  // A wall with `phone_lock:` on a screen declared the car's own (opened once
  // with ?igor_autoradio, ?igor_autoradio=0 to undo) keeps Igor locked until
  // the owner's phone joins the car (`present`: Bluetooth, or its map on the
  // dock). Messages, calls, trips, the log, the settings and Igor's voice stay
  // hidden; the speed, the engine and the apps stay at hand. No code: the
  // phone is the key. Locked from the start; once open, a phone lost while
  // driving does not lock the screen before the car stops (or 5 minutes), a
  // Bluetooth hiccup of a few seconds neither.
  //   phone_lock:
  //     present: binary_sensor.phone_in_car
  //     speed: sensor.car_speed
  //     limit: sensor.speed_limit
  //     coolant: sensor.car_coolant
  //     battery: sensor.car_battery
  //     weather: weather.home
  //     apps: [ { name: Waze, icon: mdi:waze, url: app://com.waze }, … ]
  (function () {
    var el = null, root = null, open = false, absentSince = null, startedAt = Date.now(), drawn = "";
    function ls(k, v) {
      try {
        if (v === undefined) return window.localStorage.getItem(k);
        if (v === null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v);
      } catch (e) { /* no storage: no lock */ }
      return null;
    }
    function flagFromUrl() {
      var m = /[?&]igor_autoradio(?:=([^&]*))?/.exec(window.location.search);
      if (!m) return;
      if (m[1] === "0") { if (window.__igorScreenServer && window.__igorScreenServer.configured) return; ls("igor-autoradio", null); hide(); } else ls("igor-autoradio", "1");
    }
    flagFromUrl();
    // The server's word (the account this browser is signed in with): when
    // Igor's options name the car's account, it alone decides — the flag in
    // the browser, a « ?igor_autoradio=0 » or a cleared cache change nothing.
    var srv = { configured: false, car: false, admin: false, at: 0 };
    function askServer() {
      var h = hassNow(), tok = h && h.auth && h.auth.data && h.auth.data.access_token;
      if (!tok) return;
      srv.at = Date.now();
      fetch(window.location.origin + "/api/nives/screen", { headers: { Authorization: "Bearer " + tok }, cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j) { srv.configured = !!j.configured; srv.car = !!j.car; srv.admin = !!j.admin; window.__igorScreenServer = srv; } })
        .catch(function () { /* as it was */ });
    }
    function isCar() { return srv.configured ? srv.car : ls("igor-autoradio") === "1"; }
    window.__igorIsCarScreen = isCar;
    window.__igorScreenIsCar = function (on) { if (srv.configured) return; ls("igor-autoradio", on ? "1" : null); if (!on) { hide(); open = false; } };
    window.addEventListener("location-changed", flagFromUrl);
    window.addEventListener("popstate", flagFromUrl);
    function conf() { try { return JSON.parse(ls("igor-phone-lock") || "null"); } catch (e) { return null; } }
    function hassNow() { var ha = document.querySelector("home-assistant"); return ha && ha.hass; }
    function num(h, id) { var s = id && h && h.states[id]; var v = s ? parseFloat(s.state) : NaN; return isFinite(v) ? v : null; }
    var FR = { "clear-night": "nuit claire", cloudy: "couvert", fog: "brouillard", hail: "grêle", lightning: "orage", "lightning-rainy": "orage", partlycloudy: "éclaircies", pouring: "forte pluie", rainy: "pluie", snowy: "neige", "snowy-rainy": "neige et pluie", sunny: "soleil", windy: "vent", "windy-variant": "vent", exceptional: "exceptionnel" };
    function show(c) {
      if (el) return;
      el = document.createElement("div");
      el.style.cssText = "position:fixed;inset:0;z-index:2147483646;";
      root = el.attachShadow({ mode: "open" });
      root.innerHTML = "<style>" +
        ".w{position:absolute;inset:0;background:#08090b;color:#e8e4dc;font-family:" + MONO + ";display:flex;flex-direction:column;--line:#22272e;--dim:#8a9099}" +
        ".bar{height:56px;flex:none;display:flex;align-items:center;gap:18px;padding:0 16px 0 18px;border-bottom:1px solid var(--line);letter-spacing:.16em;text-transform:uppercase;color:var(--dim);font-size:15px}" +
        ".bar .eye{width:22px;height:22px}.bar .brand{color:#e8e4dc;letter-spacing:.3em;font-size:20px}.bar .wx{margin-left:auto;color:#e8e4dc;letter-spacing:.06em;font-size:14px;text-transform:none}.bar .clk{color:#e8e4dc;font-size:24px;letter-spacing:.08em;border-left:1px solid var(--line);padding-left:16px}" +
        ".g{flex:1;min-height:0;display:grid;grid-template-columns:minmax(240px,30%) minmax(0,1fr);gap:10px;padding:10px}" +
        ".col{display:flex;flex-direction:column;gap:10px;min-height:0}" +
        ".c{background:#14171b;border:1px solid var(--line);padding:12px 16px;box-sizing:border-box;min-height:0;overflow:hidden}" +
        ".h{color:var(--dim);font-size:11px;letter-spacing:.18em;text-transform:uppercase;display:flex;align-items:center;gap:7px}.h::before{content:'';width:6px;height:6px;background:#e5323b}" +
        ".sp{display:flex;align-items:center;justify-content:space-between;margin-top:6px}.sp b{font-weight:300;font-size:clamp(46px,11vh,84px);line-height:.9}.sp small{font-size:15px;color:var(--dim);margin-left:6px}" +
        ".lim{width:64px;height:64px;border-radius:50%;border:7px solid #e5323b;background:#fff;color:#111;display:grid;place-items:center;font-size:24px;font-weight:700;flex:none}" +
        ".sub{color:var(--dim);font-size:13px;margin-top:8px}" +
        ".ph{flex:1;display:flex;flex-direction:column;justify-content:center;gap:10px;border:1px dashed #e5a04c}.ph .h{color:#e5a04c}.ph .big{font-size:20px;line-height:1.3}.ph .s{color:var(--dim);font-size:13px;line-height:1.5}" +
        ".lk{flex:1;display:flex;align-items:center;gap:24px;padding:18px 24px}.ring{width:clamp(64px,13vh,96px);height:clamp(64px,13vh,96px);border-radius:50%;border:3px solid #e5a04c;display:grid;place-items:center;color:#e5a04c;flex:none;--mdc-icon-size:clamp(30px,6vh,44px)}" +
        ".lk .t{font-size:clamp(20px,4vh,30px);letter-spacing:.08em}.lk .s{color:var(--dim);font-size:14px;line-height:1.5;margin-top:8px}" +
        ".apps{flex:none;display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px}" +
        ".app{background:#111418;border:1px solid var(--line);height:clamp(70px,14vh,100px);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;cursor:pointer;color:#e8e4dc;--mdc-icon-size:28px;font-size:11px;letter-spacing:.14em;text-transform:uppercase}" +
        ".app:active{background:#1b1f24}.app.acc{border-color:#59d0e0;color:#59d0e0}" +
        "</style><div class=w>" +
        "<div class=bar><span class=eye>" + EYE + "</span><span class=brand>IGOR</span><span>verrouillé</span><span class=wx></span><span class=clk></span></div>" +
        "<div class=g><div class=col><div class=c><div class=h>vitesse</div><div class=sp><b class=v>—</b><span class=lim>—</span></div><div class=sub></div></div>" +
        "<div class='c ph'><div class=h>téléphone</div><div class=big></div><div class=s>Igor se déverrouille seul dès que <b style='color:#e8e4dc;font-weight:400'>votre</b> téléphone se connecte en Bluetooth.</div></div></div>" +
        "<div class=col><div class='c lk'><div class=ring><ha-icon icon='mdi:lock'></ha-icon></div><div><div class=t>IGOR VERROUILLÉ</div><div class=s>Messages, appels, trajets, carnet, réglages et Igor restent privés.<br>Les applications et la conduite restent accessibles.</div></div></div>" +
        "<div class=apps></div></div></div></div>";
      // Locked by mistake (not the car's screen): hold the padlock 3 s, then « Écran libre ».
      var ring = root.querySelector(".ring"), lkS = root.querySelector(".lk .s"), hold = null;
      var stop = function () { if (hold) { clearTimeout(hold); hold = null; } ring.style.opacity = ""; };
      ring.addEventListener("pointerdown", function () {
        if (srv.configured) return;  // the car's account: no way out but the phone
        ring.style.opacity = ".5";
        hold = setTimeout(function () {
          hold = null; ring.style.opacity = "";
          lkS.innerHTML = "Cet écran n'est pas l'autoradio ?<br>";
          var y = document.createElement("button"); y.textContent = "Écran libre, ne plus verrouiller";
          y.style.cssText = "margin-top:10px;min-height:48px;padding:0 18px;background:#111418;border:1px solid #e5a04c;color:#e5a04c;font:inherit;font-size:14px;letter-spacing:.08em;cursor:pointer";
          y.addEventListener("click", function () { window.__igorScreenIsCar(false); });
          lkS.appendChild(y);
        }, 3000);
      });
      ["pointerup", "pointerleave", "pointercancel"].forEach(function (e) { ring.addEventListener(e, stop); });
      var apps = root.querySelector(".apps"), na = (c.apps || []).length;
      // Two even rows when there are many (10 → 5 + 5).
      if (na > 5) apps.style.gridTemplateColumns = "repeat(" + Math.ceil(na / 2) + ", minmax(0, 1fr))";
      (c.apps || []).forEach(function (a, i) {
        var b = document.createElement("div");
        b.className = "app" + (i === 0 ? " acc" : "");
        var ic = document.createElement("ha-icon"); ic.setAttribute("icon", a.icon || "mdi:application"); b.appendChild(ic);
        var t = document.createElement("span"); t.textContent = a.name || ""; b.appendChild(t);
        b.addEventListener("click", function () { if (a.url) window.open(a.url, "_blank"); });
        apps.appendChild(b);
      });
      document.body.appendChild(el);
      drawn = "";
    }
    function hide() { if (el) { el.remove(); el = null; root = null; } }
    function draw(c, h) {
      if (!root) return;
      var v = num(h, c.speed), lim = num(h, c.limit), cool = num(h, c.coolant), bat = num(h, c.battery);
      var w = c.weather && h && h.states[c.weather], wt = w ? ((w.attributes.temperature != null ? Math.round(w.attributes.temperature) + " °C · " : "") + (FR[w.state] || w.state)) : "";
      var d = new Date(), clk = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
      var wait = Date.now() - startedAt < 45000;
      var key = [v, lim, cool, bat, wt, clk, wait].join("|");
      if (key === drawn) return;
      drawn = key;
      root.querySelector(".v").innerHTML = (v == null ? "—" : Math.round(v)) + "<small>km/h</small>";
      var l = root.querySelector(".lim"); l.textContent = lim == null ? "" : Math.round(lim); l.style.visibility = lim == null ? "hidden" : "";
      root.querySelector(".sub").textContent = [cool != null ? "moteur " + Math.round(cool) + " °C" : "", bat != null ? "batterie " + bat.toFixed(1).replace(".", ",") + " V" : ""].filter(Boolean).join(" · ");
      root.querySelector(".wx").textContent = wt;
      root.querySelector(".clk").textContent = clk;
      root.querySelector(".big").textContent = wait ? "Connexion du téléphone…" : "Aucun téléphone connecté";
    }
    setInterval(function () {
      if (!srv.at || Date.now() - srv.at > 60000) askServer();
      var c = isCar() ? conf() : null;
      if (!c || !c.present) { hide(); open = false; return; }
      var h = hassNow(), st = h && h.states && h.states[c.present];
      // The key entity missing from a running Home Assistant (a package not loaded): no lock
      // rather than a screen locked for good.
      if (h && h.states && h.connected !== false && Object.keys(h.states).length > 20 && !st) { hide(); return; }
      var now = Date.now(), here = st ? (st.state === "unavailable" || st.state === "unknown" ? null : st.state === "on") : null;
      if (here === true) { absentSince = null; open = true; hide(); return; }
      if (here === null) { if (!open) { show(c); draw(c, h); } return; }  // Home Assistant not answering: as it was
      if (absentSince == null) absentSince = now;
      if (open) {
        // Unlocked, the phone gone: a hiccup waits 20 s; while the car rolls, until it stops (5 min at most).
        var v = num(h, c.speed), gone = now - absentSince;
        if (gone < 20000 || (v != null && v > 5 && gone < 300000)) return;
        open = false;
      }
      show(c); draw(c, h);
    }, 700);
    window.__igorPhoneLockConf = function (c) {
      if (c) ls("igor-phone-lock", JSON.stringify(c)); else ls("igor-phone-lock", null);
    };
  })();

  // ===== back to the wall =====
  // With the tablet theme, the page that shows an igor-wall is the screen's
  // home: after `return_after` minutes untouched on another page (settings,
  // history…), the screen goes back to it.
  var lastTouch = Date.now();
  ["pointerdown", "keydown", "wheel"].forEach(function (e) { window.addEventListener(e, function () { lastTouch = Date.now(); }, true); });
  setInterval(function () {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--igor-hide-header").trim().replace(/["']/g, "");
    if (v !== "1" && v !== "true") return;
    var home = null, after = 5;
    try { home = window.localStorage.getItem("igor-wall-home"); after = Number(window.localStorage.getItem("igor-wall-return")) || 5; } catch (e) { return; }
    if (!home || window.location.pathname === home || /[?&]edit=/.test(window.location.search)) return;
    if (Date.now() - lastTouch > after * 60000) { lastTouch = Date.now(); navigate(home); }
  }, 15000);

  // ===== a finger swipe between a dashboard's tabs =====
  // Theme igor-swipe: a clear horizontal swipe goes to the next tab (right
  // to left) or the previous one; not on a slider, a map or while editing.
  (function () {
    var x0 = null, y0 = 0, t0 = 0;
    function on() {
      var v = getComputedStyle(document.documentElement).getPropertyValue("--igor-swipe").trim().replace(/["']/g, "");
      return v === "1" || v === "true";
    }
    function blocked(ev) {
      var path = ev.composedPath ? ev.composedPath() : [];
      return path.some(function (n) {
        var t = n && n.tagName;
        return t === "INPUT" || t === "HA-SLIDER" || t === "HA-CONTROL-SLIDER" || t === "HA-MAP" || t === "TEXTAREA" ||
          (n && n.classList && n.classList.contains && n.classList.contains("no-swipe"));
      });
    }
    window.addEventListener("touchstart", function (ev) {
      x0 = null;
      if (!on() || ev.touches.length !== 1 || blocked(ev)) return;
      x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY; t0 = Date.now();
    }, { passive: true, capture: true });
    window.addEventListener("touchend", function (ev) {
      if (x0 === null) return;
      var t = ev.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
      x0 = null;
      if (Date.now() - t0 > 600 || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
      var root = lovelaceRoot(), cfg = root && root.lovelace && root.lovelace.config;
      if (!cfg || !Array.isArray(cfg.views) || cfg.views.length < 2 || root.lovelace.editMode) return;
      var parts = window.location.pathname.split("/"), seg = decodeURIComponent(parts[2] || "");
      // The tabs only: a subview (a page reached by a button) is left out.
      var tabs = [];
      cfg.views.forEach(function (v, k) { if (!v.subview && v.visible !== false) tabs.push(String(v.path || k)); });
      var i = tabs.indexOf(seg);
      if (i < 0) return;
      var j = i + (dx < 0 ? 1 : -1);
      if (j < 0 || j >= tabs.length) return;
      navigate("/" + parts[1] + "/" + tabs[j] + window.location.search);
    }, { passive: true, capture: true });
  })();

  // ===== a page drawn before this script arrived =====
  // Home Assistant loads this script alongside the dashboard: on a slow
  // tablet it may draw the page first, find no igor card yet and show
  // « Erreur de configuration » (no detail for a non-admin), which stays.
  // Once here, the cards are defined: ask those error cards to rebuild, and
  // if one is still there a few seconds later, reload the page (at most once
  // a minute, so a real configuration error never loops).
  function igorErrorCards() {
    var found = [], root = lovelaceRoot(), pageHasIgor = false;
    try { pageHasIgor = /custom:igor-/.test(JSON.stringify(root && root.lovelace && root.lovelace.config)); } catch (e) { pageHasIgor = false; }
    (function walk(node, depth) {
      if (!node || depth > 400) return;
      if (node.tagName === "HUI-ERROR-CARD" || node.tagName === "HUI-WARNING") {
        var c = node._config || node.config || {};
        var orig = c.origConfig || c.config || {};
        if (pageHasIgor || /igor/.test(JSON.stringify(orig || {})) || /igor/i.test(String(c.error || ""))) found.push(node);
      }
      if (node.shadowRoot) walk(node.shadowRoot, depth + 1);
      for (var ch = node.firstElementChild; ch; ch = ch.nextElementSibling) walk(ch, depth + 1);
    })(document.querySelector("home-assistant"), 0);
    return found;
  }
  [300, 1000, 2000].forEach(function (ms) {
    setTimeout(function () {
      igorErrorCards().forEach(function (n) { n.dispatchEvent(new Event("ll-rebuild", { bubbles: true, composed: true })); });
    }, ms);
  });
  // The page should show a wall (its view's configuration says so) and none
  // is drawn: broken too, whatever Home Assistant put in its place.
  function wallMissing() {
    var root = lovelaceRoot();
    if (!root || !root.lovelace || !root.lovelace.config || !viewHasWall(root)) return false;
    var seen = false;
    (function walk(node, depth) {
      if (!node || seen || depth > 400) return;
      if (node.tagName === "IGOR-WALL") { seen = true; return; }
      if (node.shadowRoot) walk(node.shadowRoot, depth + 1);
      for (var ch = node.firstElementChild; ch; ch = ch.nextElementSibling) walk(ch, depth + 1);
    })(document.querySelector("home-assistant"), 0);
    return !seen;
  }
  setTimeout(function () {
    if (!igorErrorCards().length && !wallMissing()) return;
    var last = 0;
    try { last = Number(window.sessionStorage.getItem("igor-heal")) || 0; } catch (e) { last = 0; }
    if (Date.now() - last < 30000) return;
    try { window.sessionStorage.setItem("igor-heal", String(Date.now())); } catch (e) { return; }
    window.location.reload();
  }, 3500);

  // ===== a « mur » button on every other page (only when asked) =====
  // Off by default: it floated over the screen. A theme (or a device) that
  // wants it sets igor-back-button: "1"; the wall's tabs and Home
  // Assistant's own back arrow do the job otherwise.
  var backBtn = null;
  setInterval(function () {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--igor-hide-header").trim().replace(/["']/g, "");
    var home = null;
    try { home = window.localStorage.getItem("igor-wall-home"); } catch (e) { home = null; }
    var asked = getComputedStyle(document.documentElement).getPropertyValue("--igor-back-button").trim().replace(/["']/g, "");
    var want = (asked === "1" || asked === "true") && (v === "1" || v === "true") && home && window.location.pathname !== home && !/[?&]edit=/.test(window.location.search);
    if (want && !backBtn) {
      backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.textContent = "‹ mur";
      backBtn.setAttribute("aria-label", "Revenir au mur");
      backBtn.style.cssText = "position:fixed;left:calc(12px + env(safe-area-inset-left, 0px));bottom:calc(12px + env(safe-area-inset-bottom, 0px));z-index:2147482980;" +
        "font:500 14px ui-monospace,Menlo,monospace;color:#d5dbe1;background:rgba(13,16,20,0.92);border:1px solid #2b3a46;border-radius:18px;padding:8px 16px;cursor:pointer;";
      backBtn.addEventListener("click", function () {
        var h = null;
        try { h = window.localStorage.getItem("igor-wall-home"); } catch (e) { h = null; }
        if (h) navigate(h);
      });
      document.body.appendChild(backBtn);
    } else if (!want && backBtn) {
      backBtn.remove();
      backBtn = null;
    }
  }, 1000);

  // ===== the theme asked for in the address =====
  // ?igor_theme=Igor%20Journal%20(tablette) picks that theme for this device
  // (a kiosk without a keyboard): Home Assistant keeps the choice.
  (function () {
    var wanted = null;
    try { wanted = new URLSearchParams(window.location.search).get("igor_theme"); } catch (e) { wanted = null; }
    if (!wanted) return;
    var tries = 0;
    var t = setInterval(function () {
      var ha = document.querySelector("home-assistant");
      tries++;
      if (ha && ha.hass && ha.hass.themes && ha.hass.themes.themes) {
        clearInterval(t);
        if (!ha.hass.themes.themes[wanted]) return;
        var sel = ha.hass.selectedTheme || {};
        if (sel.theme !== wanted) ha.dispatchEvent(new CustomEvent("settheme", { detail: { theme: wanted, dark: true } }));
      } else if (tries > 60) {
        clearInterval(t);
      }
    }, 1000);
  })();
