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

