  // ----- igor-security-card: the alarm, the camera, its positions -----
  //   type: custom:igor-security-card
  //   alarm: input_boolean.alarm            # or an alarm_control_panel
  //   active: binary_sensor.alarm_triggered # optional: « INTRUSION »
  //   privacy: switch.camera_privacy_mode   # optional: the camera on or private
  //   camera: camera.living_room            # optional: its saved positions found on its device
  //   presets: select.camera_ptz_preset     # optional: those positions, named
  // Arming is one tap. Disarming asks for the disarm code on a keypad and goes
  // through nives.disarm (five wrong codes, ten minutes), never a plain switch.
  class IgorSecurityCard extends IgorCard {
    setConfig(config) {
      if (!config || !config.alarm) throw new Error("igor-security-card: alarm est requis");
      this.config = config;
    }
    getCardSize() { return 6; }
    build() {
      this.style([
        ".st { text-align: center; padding: 10px 0 12px; border-bottom: 1px solid var(--line); flex: none; }",
        ".st b { display: block; font-family: 'Chakra Petch', " + MONO + "; font-size: 26px; letter-spacing: 0.24em; font-weight: 600; }",
        ".st span { color: var(--dim); font-size: 11.5px; }",
        ".st.armed b { color: var(--wait); } .st.off b { color: var(--okc); } .st.alert b { color: var(--bad); animation: igor-alert 1s steps(2) infinite; }",
        "@keyframes igor-alert { 50% { opacity: 0.35; } } @media (prefers-reduced-motion: reduce) { .st.alert b { animation: none; } }",
        ".row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; flex: none; }",
        ".big { min-height: 84px; background: var(--card); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); color: var(--fg); font-family: inherit; font-size: 13px; letter-spacing: 0.1em;",
        "  text-transform: uppercase; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; cursor: pointer; --mdc-icon-size: 32px; }",
        ".big[disabled] { opacity: 0.35; cursor: default; } .big:active:not([disabled]) { transform: scale(0.98); }",
        ".big.arm { border-color: var(--wait); color: var(--wait); } .big.disarm { border-color: var(--okc); color: var(--okc); }",
        ".big.cam.on { border-color: var(--acc); color: var(--acc); } .big.cam.off { color: var(--dim); }",
        ".h { color: var(--dim); font-size: 10.5px; letter-spacing: 0.14em; text-transform: uppercase; margin: 14px 0 6px; display: flex; align-items: center; gap: 7px; flex: none; }",
        ".h::before { content: ''; width: 6px; height: 6px; background: var(--igor-signal, #e5323b); }",
        ".pre { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 8px; flex: none; }",
        ".pre button { min-height: 52px; background: var(--card); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); color: var(--fg); font: inherit; font-size: 12px; cursor: pointer; padding: 6px; }",
        ".pre button.sel { border-color: var(--acc); color: var(--acc); }",
        ".pad { position: fixed; inset: 0; z-index: 2147482990; background: rgba(0,0,0,0.78); display: flex; align-items: center; justify-content: center; }",
        ".pad[hidden] { display: none; }",
        ".box { background: #07080a; border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 18px; display: flex; flex-direction: column; align-items: center; gap: 12px; min-width: 260px; }",
        ".box .t { letter-spacing: 0.2em; font-size: 13px; color: var(--dim); }",
        ".box .c { font-size: 26px; letter-spacing: 0.5em; color: var(--acc); min-height: 1.3em; min-width: 7em; text-align: center; border-bottom: 1px solid var(--line); }",
        ".box .m { min-height: 1.3em; font-size: 12px; color: var(--bad); } .box .m.ok { color: var(--okc); }",
        ".keys { display: grid; grid-template-columns: repeat(3, 72px); gap: 8px; }",
        ".keys button { height: 58px; background: var(--card); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); color: var(--fg); font: inherit; font-size: 22px; cursor: pointer; display: grid; place-items: center; --mdc-icon-size: 24px; }",
        ".keys .ok { border-color: var(--okc); color: var(--okc); font-size: 16px; }",
        ".x { background: none; border: 1px solid var(--line); color: var(--dim); font: inherit; padding: 6px 16px; border-radius: var(--igor-radius, 3px); cursor: pointer; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      el("span", "t", top, this.config.title || "sécurité");
      this.stEl = el("div", "st", card);
      this.stB = el("b", "", this.stEl);
      this.stS = el("span", "", this.stEl);
      var row = el("div", "row", card);
      var mk = (cls, ic, label, fn) => { var b = el("button", "big " + cls, row); b.type = "button"; icon(b, ic); el("span", "", b, label); b.addEventListener("click", fn); return b; };
      this.armB = mk("arm", "mdi:shield-lock", "armer", () => this.arm());
      this.disB = mk("disarm", "mdi:shield-off", "désarmer", () => this.openPad());
      if (this.config.privacy) {
        var row2 = el("div", "row", card);
        row2.style.gridTemplateColumns = "1fr";
        this.camB = el("button", "big cam", row2);
        this.camB.type = "button";
        this.camIc = icon(this.camB, "mdi:cctv");
        this.camL = el("span", "", this.camB, "caméra");
        this.camB.addEventListener("click", () => {
          if (this._hass) this._hass.callService("switch", "toggle", {}, { entity_id: this.config.privacy });
        });
      }
      this.preH = el("div", "h", card, "positions de la caméra");
      this.pre = el("div", "pre", card);
      this.preH.hidden = this.pre.hidden = true;
      // The keypad, over the page.
      this.pad = el("div", "pad", this.shadowRoot);
      this.pad.hidden = true;
      var box = el("div", "box", this.pad);
      el("div", "t", box, "CODE DE DÉSARMEMENT");
      this.codeEl = el("div", "c", box);
      this.msgEl = el("div", "m", box);
      var keys = el("div", "keys", box);
      this.code = "";
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0", "OK"].forEach((k) => {
        var b = el("button", k === "OK" ? "ok" : "", keys, k === "del" ? null : k);
        if (k === "del") { icon(b, "mdi:backspace-outline"); b.title = "Effacer"; b.setAttribute("aria-label", "Effacer"); }
        b.type = "button";
        b.addEventListener("click", () => this.key(k));
      });
      var x = el("button", "x", box, "annuler");
      x.type = "button";
      x.addEventListener("click", () => this.closePad());
      this.pad.addEventListener("click", (ev) => { if (ev.target === this.pad) this.closePad(); });
    }
    isOn(st) { return !!st && st.state !== "off" && st.state !== "disarmed" && st.state !== "unavailable" && st.state !== "unknown"; }
    arm() {
      var a = this.config.alarm, h = this._hass;
      if (!h) return;
      if (/^alarm_control_panel\./.test(a)) h.callService("alarm_control_panel", "alarm_arm_away", {}, { entity_id: a });
      else h.callService("homeassistant", "turn_on", {}, { entity_id: a });
    }
    openPad() { this.code = ""; this.msgEl.textContent = ""; this.msgEl.className = "m"; this.codeEl.textContent = ""; this.pad.hidden = false; }
    closePad() { this.pad.hidden = true; this.code = ""; }
    key(k) {
      if (k === "del") this.code = this.code.slice(0, -1);
      else if (k === "OK") return this.send();
      else if (this.code.length < 12) this.code += k;
      this.msgEl.textContent = "";
      this.codeEl.textContent = this.code.replace(/./g, "•");
    }
    send() {
      var c = this.code;
      this.code = "";
      this.codeEl.textContent = "";
      if (!c || !this._hass) return;
      this.msgEl.className = "m";
      this.msgEl.textContent = "…";
      this._hass.callWS({ type: "call_service", domain: "nives", service: "disarm", service_data: { code: c }, return_response: true })
        .then((r) => {
          var res = (r && r.response) || {};
          this.msgEl.className = "m" + (res.ok ? " ok" : "");
          this.msgEl.textContent = res.message || (res.ok ? "Alarme désarmée." : "Refusé.");
          if (res.ok) setTimeout(() => this.closePad(), 1200);
        })
        .catch(() => { this.msgEl.textContent = "Indisponible (mettez à jour Igor)."; });
    }
    // The camera's saved positions: the configured select, or the one with
    // « preset » in its name on the camera's device.
    presetEntity(hass) {
      if (this.config.presets) return this.config.presets;
      if (!this.config.camera || !hass.entities) return null;
      var reg = hass.entities[this.config.camera], dev = reg && reg.device_id;
      if (!dev) return null;
      var found = null;
      Object.keys(hass.entities).forEach((id) => { if (!found && /^select\./.test(id) && /preset/i.test(id) && hass.entities[id].device_id === dev) found = id; });
      return found;
    }
    update(hass) {
      var a = hass.states[this.config.alarm], act = this.config.active && hass.states[this.config.active];
      var on = this.isOn(a), alert = (act && act.state === "on") || (a && a.state === "triggered");
      this.stEl.className = "st " + (alert ? "alert" : on ? "armed" : "off");
      this.stB.textContent = alert ? "INTRUSION" : on ? "ARMÉE" : "DÉSARMÉE";
      this.stS.textContent = !a ? "alarme introuvable : " + this.config.alarm : alert ? "désarmer avec le code" : on ? "désarmer : le code" : "prête à être armée";
      this.armB.disabled = on;
      this.disB.disabled = !on && !alert;
      if (this.camB) {
        var p = hass.states[this.config.privacy], priv = p && p.state === "on";
        this.camB.className = "big cam " + (priv ? "off" : "on");
        this.camIc.setAttribute("icon", priv ? "mdi:cctv-off" : "mdi:cctv");
        this.camL.textContent = priv ? "caméra privée · toucher pour activer" : "caméra active · toucher pour la couper";
      }
      var pe = this.presetEntity(hass), ps = pe && hass.states[pe];
      var opts = ps && Array.isArray(ps.attributes.options) ? ps.attributes.options : [];
      this.preH.hidden = this.pre.hidden = !opts.length;
      var sig = pe + "|" + opts.join("|") + "|" + (ps ? ps.state : "");
      if (sig === this.preSig) return;
      this.preSig = sig;
      this.pre.innerHTML = "";
      opts.forEach((o) => {
        var b = el("button", o === ps.state ? "sel" : "", this.pre, o);
        b.type = "button";
        b.addEventListener("click", () => hass.callService("select", "select_option", { option: o }, { entity_id: pe }));
      });
    }
  }

  // ----- igor-alerts-card: what is wrong, first -----
  //   type: custom:igor-alerts-card
  //   gateway: sensor.opnsense_…_gateway_wan_dhcp_status   # the internet
  //   memory_warn: 90       # % of a machine's memory
  //   temp_warn: 55         # °C of a disk
  // Found by itself: Proxmox machines stopped or short of memory, disks too
  // hot, containers stopped (a « relancer » button) and images to update.
  class IgorAlertsCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    build() {
      this.style([
        ".sum { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; text-align: center; padding: 4px 0 8px; border-bottom: 1px solid var(--line); flex: none; }",
        ".sum b { display: block; font-size: 19px; font-weight: 500; }",
        ".sum span { color: var(--dim); font-size: 10.5px; }",
        ".al { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; gap: 10px; align-items: start; padding: 8px 0; border-bottom: 1px dashed var(--line); --mdc-icon-size: 18px; }",
        ".al:last-child { border-bottom: 0; }",
        ".al .t div { color: var(--dim); font-size: 11px; }",
        ".al.warn ha-icon { color: var(--wait); } .al.bad ha-icon { color: var(--bad); }",
        ".chip { font-size: 10.5px; border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 2px 9px; color: var(--dim); background: none; font-family: inherit; cursor: pointer; white-space: nowrap; }",
        ".ok { color: var(--okc); padding: 10px 0; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      el("span", "t", top, this.config.title || "ce qui ne va pas");
      this.count = el("span", "sub", top);
      this.sum = el("div", "sum", card);
      this.list = el("div", "", card);
    }
    update(hass, prev) {
      var now = Date.now();
      if (prev && now - (this.drawn || 0) < 10000) return;
      this.drawn = now;
      var c = this.config, alerts = [], memWarn = Number(c.memory_warn) || 90, tempWarn = Number(c.temp_warn) || 55;
      var S = function (id) { return id ? hass.states[id] : null; };
      var P = proxmoxParts(hass, c.proxmox || "proxmoxve");
      var machines = (P.node ? [P.node] : []).concat(P.guests), up = 0;
      machines.forEach(function (m) {
        var st = S(m.status), running = !st || ["on", "running", "online"].indexOf(st.state) >= 0;
        if (running) up++;
        else alerts.push(["bad", "mdi:server-off", m.label + " arrêtée", "", m.status, "voir"]);
        var mp = num(S(m.memp));
        if (running && mp != null && mp >= memWarn) alerts.push(["warn", "mdi:memory", m.label + " · mémoire " + Math.round(mp) + " %", m === P.node ? "l'hôte manque de mémoire" : "", m.memp, "voir"]);
      });
      P.disks.forEach(function (d) {
        var t = num(S(d.temp));
        if (t != null && t >= tempWarn) alerts.push(["warn", "mdi:thermometer-alert", d.label + " · " + Math.round(t) + "°", "disque chaud", d.temp, "voir"]);
      });
      var cts = dockerContainers(hass, c.docker || "portainer").filter(function (x) { var st = S(x.state); return st && ["unavailable", "unknown"].indexOf(String(st.state).toLowerCase()) < 0; });
      var running = 0, updates = [];
      cts.forEach(function (x) {
        var st = String(S(x.state).state).toLowerCase();
        if (st === "running") running++;
        else alerts.push(["bad", "mdi:package-variant-closed-remove", x.name + " · " + (st === "exited" ? "arrêté" : st), "", x.restart ? { press: x.restart } : x.state, x.restart ? "relancer" : "voir"]);
        if (S(x.update) && S(x.update).state === "on") updates.push(x);
      });
      if (updates.length) alerts.push(["warn", "mdi:update", updates.length + (updates.length > 1 ? " images à mettre à jour" : " image à mettre à jour"), updates.map(function (x) { return x.name; }).join(", "), updates[0].update, "voir"]);
      var gw = c.gateway ? S(c.gateway) : null, net = gw ? String(gw.state).toLowerCase() : "";
      if (gw && net !== "online") alerts.push(["bad", "mdi:web-off", "internet · " + (GW_WORDS[net] || net), "passerelle principale", c.gateway, "voir"]);
      this.count.textContent = alerts.length ? String(alerts.length) : "";
      this.sum.innerHTML = "";
      [[up + "/" + machines.length, "machines", up < machines.length], [running + "/" + cts.length, "conteneurs", running < cts.length], [gw ? (net === "online" ? "ok" : "coupé") : "—", "internet", gw && net !== "online"]].forEach((x) => {
        var s = el("span", "", this.sum);
        el("b", x[2] ? "warn" : "okc", s, x[0]);
        s.appendChild(document.createTextNode(x[1]));
      });
      this.list.innerHTML = "";
      if (!alerts.length) { el("div", "ok", this.list, "Tout va bien."); return; }
      alerts.forEach((a) => {
        var row = el("div", "al " + a[0], this.list);
        icon(row, a[1]);
        var t = el("span", "t", row, a[2]);
        if (a[3]) el("div", "", t, a[3]);
        var b = el("button", "chip", row, a[5]);
        b.type = "button";
        b.addEventListener("click", () => {
          if (a[4] && a[4].press) { press(this._hass, a[4].press); b.textContent = "envoyé"; }
          else if (a[4]) moreInfo(this, a[4]);
        });
      });
    }
  }

  // ----- Home Assistant's notifications: those waiting and those sent -----
  // The ones waiting (persistent_notification, the bell of the sidebar),
  // live; `cb(list)` with the newest first. Returns a function that stops.
  function watchPersistent(hass, cb) {
    var current = {}, stop = null, done = false;
    var emit = function () {
      cb(Object.keys(current).map(function (k) { return current[k]; })
        .sort(function (a, b) { return Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0); }));
    };
    try {
      hass.connection.subscribeMessage(function (m) {
        if (!m) return;
        if (m.type === "current") current = {};
        var n = m.notifications || {};
        Object.keys(n).forEach(function (k) {
          if (m.type === "removed") delete current[k]; else current[k] = n[k];
        });
        emit();
      }, { type: "persistent_notification/subscribe" }).then(function (u) { if (done) u(); else stop = u; }).catch(function () { cb([]); });
    } catch (e) { cb([]); }
    return function () { done = true; if (stop) { try { stop(); } catch (e) { /* gone */ } stop = null; } };
  }
  // The newest sent notification this screen has shown (kept by the browser).
  function seenSent() {
    try { return window.localStorage.getItem("igor-notifications-seen") || ""; } catch (e) { return ""; }
  }
  function markSent(at) {
    if (!at || at <= seenSent()) return;
    try { window.localStorage.setItem("igor-notifications-seen", at); } catch (e) { /* no storage */ }
    window.dispatchEvent(new Event("igor-notifications-seen"));
  }
  function newestSent(hass) {
    return hass.callWS({ type: "call_service", domain: "nives", service: "notifications", service_data: { limit: 1 }, return_response: true })
      .then(function (r) { var e = r && r.response && r.response.entries; return e && e[0] ? e[0].at : ""; })
      .catch(function () { return ""; });
  }
  function whenText(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toDateString() === new Date().toDateString() ? hhmm(d) : pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + " " + hhmm(d);
  }
  // Home Assistant's notifications are Markdown (titles, bold, links, pictures,
  // often a picture written into the text): shown as such, built as nodes,
  // never as HTML. A picture is kept only from a web address or as image data.
  var MD_IMG = /^(data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+\/=]+|https?:\/\/\S+)$/;
  function mdInline(parent, text) {
    String(text || "").split(/(\*\*[^*]+\*\*|\[[^\]]*\]\([^)\s]+\)|https?:\/\/[^\s<>")]+)/).forEach(function (part) {
      if (!part) return;
      var b = part.match(/^\*\*([^*]+)\*\*$/), l = part.match(/^\[([^\]]*)\]\(([^)\s]+)\)$/);
      if (b) el("strong", "", parent, b[1]);
      else if (l || /^https?:\/\//.test(part)) {
        var href = l ? l[2] : part, label = l ? (l[1] || l[2]) : part;
        if (/^https?:\/\//.test(href)) {
          var a = el("a", "", parent, label.length > 48 ? label.slice(0, 45) + "…" : label);
          a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer";
        } else if (/^\//.test(href)) {
          var n = el("a", "", parent, label);
          n.href = href;
          n.addEventListener("click", function (ev) { ev.preventDefault(); navigate(href); });
        } else parent.appendChild(document.createTextNode(label));
      } else parent.appendChild(document.createTextNode(part));
    });
  }
  function markdown(parent, text) {
    // A picture's data wrapped over several lines is one address again.
    var src = String(text || "").replace(/!\[([^\]]*)\]\(\s*([^)]*?)\s*\)/g, function (m, alt, url) {
      return "\n![" + alt + "](" + url.replace(/\s+/g, "") + ")\n";
    });
    var para = null;
    src.split(/\r?\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) { para = null; return; }
      var img = t.match(/^!\[([^\]]*)\]\(([^)]+)\)$/), h = t.match(/^#{1,6}\s+(.*)$/), li = t.match(/^[-*]\s+(.*)$/);
      if (img) {
        para = null;
        if (MD_IMG.test(img[2])) { var im = el("img", "pic", parent); im.src = img[2]; im.alt = img[1] || ""; im.loading = "lazy"; }
        return;
      }
      if (h) { para = null; mdInline(el("div", "mh", parent), h[1]); return; }
      if (li) { para = null; var d = el("div", "li", parent); mdInline(d, li[1]); return; }
      if (para) para.appendChild(document.createElement("br"));
      else para = el("div", "p", parent);
      mdInline(para, t);
    });
  }
  function channelName(e) {
    if (e.channel === "telegram" || e.service.indexOf("telegram_bot.") === 0) return "telegram";
    if (/mobile_app_/.test(e.target || "")) return "téléphone";
    if (e.service === "notify.persistent_notification") return "ha";
    return String(e.target || e.service).replace(/^notify\./, "");
  }

  //   type: custom:igor-notifications-card
  //   title: notifications
  //   limit: 30             # sent notifications read (the newest)
  //   waiting: true         # Home Assistant's notifications to deal with, on top
  //   sent: true            # what Home Assistant sent (notify, Telegram), administrators only
  class IgorNotificationsCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 6; }
    build() {
      this.style([
        ".list { flex: 1; min-height: 0; overflow-y: auto; }",
        ".sec { color: var(--faint); font-size: 10px; letter-spacing: 0.14em; text-transform: uppercase; padding: 8px 0 3px; display: flex; justify-content: space-between; }",
        ".n { display: grid; grid-template-columns: 6ch minmax(0, 1fr) auto; gap: 2px 10px; padding: 7px 0; border-bottom: 1px solid var(--line); align-items: start; }",
        ".n .h { color: var(--faint); font-variant-numeric: tabular-nums; }",
        ".n .b { min-width: 0; display: grid; gap: 2px; }",
        ".n b { color: var(--fg); font-weight: 500; overflow-wrap: anywhere; }",
        ".n .m { color: var(--dim); overflow-wrap: anywhere; max-height: 15em; overflow: hidden; display: grid; gap: 4px; }",
        ".n .m .mh { color: var(--fg); font-weight: 500; } .n .m strong { color: var(--fg); font-weight: 500; } .n .m .li::before { content: '· '; color: var(--faint); }",
        ".n .m .pic { max-width: min(100%, 320px); max-height: 7em; border-radius: var(--igor-radius, 3px); border: 1px solid var(--line); background: var(--bg); object-fit: contain; }",
        ".n.open .m .pic { max-height: 260px; }",
        ".n.open .m { max-height: none; }",
        ".n .m a, .n .map { color: var(--acc); text-decoration: none; }",
        ".n .map { font-size: 11px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; --mdc-icon-size: 14px; }",
        ".n.wait { border-left: 2px solid var(--igor-signal, #e5323b); padding-left: 8px; }",
        ".chip { font-size: 10px; border-radius: var(--igor-radius, 3px); padding: 1px 8px; border: 1px solid var(--line); color: var(--dim); white-space: nowrap; }",
        ".x { background: none; border: 1px solid var(--line); color: var(--dim); border-radius: var(--igor-radius, 3px); width: 30px; height: 30px; padding: 0; display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 16px; }",
        ".x:hover { color: var(--fg); border-color: var(--acc); }",
        ".empty { color: var(--dim); padding: 8px 0; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      el("span", "t sub", top, (this.config.title || "notifications").toUpperCase()).style.letterSpacing = "0.12em";
      this.countEl = el("span", "sub", top, "");
      this.list = el("div", "list", card);
      this.waiting = [];
      this.sent = null;
      this.error = "";
    }
    connectedCallback() {
      if (this._built && this._hass) this.start(this._hass);
    }
    disconnectedCallback() {
      clearInterval(this.timer); this.timer = null;
      if (this.unwatch) { this.unwatch(); this.unwatch = null; }
    }
    update(hass) {
      if (!this.timer && this.isConnected) this.start(hass);
    }
    start(hass) {
      if (this.config.waiting !== false && !this.unwatch) {
        this.unwatch = watchPersistent(hass, (list) => { this.waiting = list; this.render(); });
      }
      if (this.config.sent !== false) {
        this.load();
        clearInterval(this.timer);
        this.timer = setInterval(() => this.load(), 30000);
      } else if (!this.timer) this.timer = -1;
    }
    load() {
      var hass = this._hass;
      if (!hass || this.loading) return;
      if (!(hass.user && hass.user.is_admin)) { this.error = "envoyées : réservé aux administrateurs"; this.render(); return; }
      this.loading = true;
      var limit = Math.max(1, Math.min(200, Number(this.config.limit) || 30));
      hass.callWS({ type: "call_service", domain: "nives", service: "notifications", service_data: { limit: limit }, return_response: true })
        .then((r) => { this.sent = (r && r.response && r.response.entries) || []; this.error = ""; })
        .catch(() => { this.error = "historique indisponible (intégration Igor à jour ?)"; })
        .then(() => { this.loading = false; this.render(); });
    }
    row(cls, when, title, message, right) {
      var n = el("div", "n " + cls, this.list);
      el("span", "h", n, when);
      var b = el("div", "b", n);
      if (title) el("b", "", b, title);
      if (message) markdown(el("div", "m", b), message);
      n.addEventListener("click", (ev) => { if (ev.target.tagName !== "A" && ev.target.tagName !== "BUTTON") n.classList.toggle("open"); });
      if (right) n.appendChild(right);
      return b;
    }
    render() {
      this.list.innerHTML = "";
      var w = this.waiting || [];
      this.countEl.textContent = w.length ? w.length + " à traiter" : "";
      if (this.config.waiting !== false && w.length) {
        el("div", "sec", this.list, "à traiter");
        w.forEach((p) => {
          var x = el("button", "x", null);
          icon(x, "mdi:close");
          x.type = "button"; x.title = "Effacer"; x.setAttribute("aria-label", "Effacer");
          x.addEventListener("click", () => {
            this._hass.callService("persistent_notification", "dismiss", { notification_id: p.notification_id });
          });
          this.row("wait", whenText(p.created_at), p.title || "", p.message || "", x);
        });
      }
      if (this.config.sent === false) {
        if (!w.length) el("div", "empty", this.list, "Rien à traiter.");
        return;
      }
      el("div", "sec", this.list, "envoyées");
      if (this.error) { el("div", "empty", this.list, this.error); return; }
      if (this.sent == null) { el("div", "empty", this.list, "…"); return; }
      if (!this.sent.length) { el("div", "empty", this.list, "Aucune notification envoyée pour l'instant."); return; }
      if (this.isConnected && this.sent[0].at) markSent(this.sent[0].at);
      this.sent.forEach((e) => {
        var b = this.row("", whenText(e.at), e.title, e.message, el("span", "chip", null, channelName(e)));
        if (e.latitude != null && e.longitude != null) {
          var a = el("a", "map", b);
          icon(a, "mdi:map-marker-outline");
          a.appendChild(document.createTextNode("voir sur la carte"));
          a.href = "https://www.google.com/maps/search/?api=1&query=" + e.latitude + "," + e.longitude;
          a.target = "_blank"; a.rel = "noopener noreferrer";
        }
      });
    }
  }

  // ----- igor-bank-card: money, in Igor's style (a bank integration's sensors) -----
  //   type: custom:igor-bank-card
  //   show: overview        # total, accounts, the month (spent, income, saved, budget)
  //         categories      # spending by category, against its budget or last month
  //         operations      # a list of operations from an attribute, by day
  //         selected        # one operation in detail
  //         budgets         # what is left of the month's budgets
  //         accounts        # each account's spending by category
  //   (each mode's keys are in DOCS.md; every sensor is optional)
  function money(v, d) {
    if (v == null || isNaN(v)) return "—";
    return fr(Number(v), d == null ? 2 : d) + " €";
  }
  function signed(v, d) { return (v > 0 ? "+" : "") + money(v, d); }
  function numOf(hass, id, attr) {
    var st = id && hass.states[id];
    if (!st) return null;
    var v = parseFloat(attr ? st.attributes[attr] : st.state);
    return isNaN(v) ? null : v;
  }
  function dayText(iso) {
    var s = String(iso || "");
    return /^\d{4}-\d\d-\d\d/.test(s) ? s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4) : s;
  }
  class IgorBankCard extends IgorCard {
    setConfig(config) {
      var show = (config && config.show) || "overview";
      if (["overview", "categories", "operations", "selected", "budgets", "accounts"].indexOf(show) < 0) throw new Error("igor-bank-card: show inconnu (" + show + ")");
      this.config = Object.assign({}, config, { show: show });
    }
    getCardSize() { return 5; }
    ids() {
      var c = this.config, out = [c.total, c.spent, c.income, c.budgets, c.entity, c.filter];
      (c.accounts || []).forEach(function (a) { out.push(a.balance, a.transactions); });
      (c.categories || []).forEach(function (a) { out.push(a.entity, a.budget); });
      return out.filter(Boolean);
    }
    build() {
      this.style([
        ".body { flex: 1; min-height: 0; overflow-y: auto; display: grid; gap: 10px; align-content: start; padding-top: 4px; }",
        ".hero { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }",
        ".hero b { font-size: clamp(26px, 5vw, 38px); font-weight: 300; letter-spacing: -0.01em; color: var(--fg); font-variant-numeric: tabular-nums; }",
        ".hero b.neg, .neg { color: var(--bad) !important; } .pos { color: var(--okc); }",
        ".lbl { color: var(--faint); font-size: 10px; letter-spacing: 0.14em; text-transform: uppercase; }",
        ".grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(105px, 1fr)); gap: 8px; }",
        ".tile { border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 9px 11px; display: grid; gap: 3px; min-width: 0; cursor: pointer; background: var(--bg); }",
        ".tile .v { font-size: 18px; color: var(--fg); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".tile .s { color: var(--dim); font-size: 11px; }",
        ".tile.nav { place-items: center; text-align: center; --mdc-icon-size: 26px; color: var(--dim); letter-spacing: 0.1em; text-transform: uppercase; font-size: 10.5px; gap: 6px; }",
        ".tile.nav ha-icon { color: var(--fg); }",
        ".row { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; gap: 3px 10px; align-items: center; padding: 6px 0; border-bottom: 1px dashed var(--line); --mdc-icon-size: 18px; }",
        ".row.tap { cursor: pointer; } .row.tap:hover .n { color: var(--acc); }",
        ".row ha-icon { color: var(--dim); }",
        ".row .n { color: var(--fg); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".row .a { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; color: var(--fg); }",
        ".row .d { grid-column: 2 / 4; color: var(--dim); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".row .bar { grid-column: 2 / 4; }",
        ".bar i.warn { background: var(--wait); } .bar i.bad { background: var(--bad); } .bar i.ok { background: var(--okc); }",
        ".day { color: var(--faint); font-size: 10px; letter-spacing: 0.14em; padding: 8px 0 0; }",
        ".sum { color: var(--dim); font-size: 11.5px; }",
        ".big { text-align: center; display: grid; gap: 4px; padding: 6px 0; }",
        ".big b { font-size: clamp(30px, 6vw, 44px); font-weight: 300; }",
        ".kv { display: grid; grid-template-columns: 1fr auto; gap: 5px 14px; font-variant-numeric: tabular-nums; } .kv .l { color: var(--dim); } .kv .v { text-align: right; }",
        "pre { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--bg); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 8px; margin: 0; font: inherit; color: var(--dim); }",
        ".more { color: var(--acc); cursor: pointer; background: none; border: 0; font: inherit; padding: 4px 0; justify-self: start; }",
        ".empty { color: var(--dim); }",
        "h5 { margin: 6px 0 2px; font-size: 12px; font-weight: 500; color: var(--fg); display: flex; justify-content: space-between; } h5 span { color: var(--dim); font-weight: 400; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      var defaults = { overview: "comptes", categories: "dépenses par catégorie", operations: "opérations", selected: "opération", budgets: "budgets du mois", accounts: "par compte" };
      el("span", "t sub", top, String(this.config.title || defaults[this.config.show]).toUpperCase()).style.letterSpacing = "0.12em";
      this.side = el("span", "sub", top, "");
      this.body = el("div", "body", card);
    }
    update(hass, prev) {
      if (!changed(prev, hass, this.ids())) return;
      this.body.innerHTML = "";
      this.side.textContent = "";
      try { this["show_" + this.config.show](hass); }
      catch (e) { el("div", "empty", this.body, "Données indisponibles."); }
    }
    go(path) {
      if (!path) return;
      navigate(path.charAt(0) === "/" ? path : "/" + window.location.pathname.split("/")[1] + "/" + path);
    }
    tile(parent, label, value, sub, cls, onTap) {
      var t = el("div", "tile", parent);
      el("span", "lbl", t, label);
      el("span", "v " + (cls || ""), t, value);
      if (sub) el("span", "s", t, sub);
      if (onTap) t.addEventListener("click", onTap);
      return t;
    }
    bar(parent, pct, level) {
      var b = el("div", "bar", parent);
      var i = el("i", level || "", b);
      i.style.width = Math.max(0, Math.min(100, pct || 0)) + "%";
      return b;
    }
    show_overview(hass) {
      var c = this.config, b = this.body;
      if (c.total) {
        var t = numOf(hass, c.total), over = numOf(hass, c.total, "overdrawn_accounts") || 0;
        var hero = el("div", "hero", b);
        var big = el("b", t != null && t < 0 ? "neg" : "", hero, money(t));
        big.style.cursor = "pointer";
        big.addEventListener("click", () => moreInfo(this, c.total));
        el("span", "sub", hero, "solde total · " + (t != null && t < 0 ? "à découvert" : "créditeur") + (over ? " · " + over + " compte" + (over > 1 ? "s" : "") + " à découvert" : ""));
      }
      if ((c.accounts || []).length) {
        var g = el("div", "grid", b);
        c.accounts.forEach((a) => {
          var v = numOf(hass, a.balance), spent = numOf(hass, a.transactions, "month_spent");
          this.tile(g, a.name || a.balance, money(v), spent != null ? fr(spent, 0) + " € dépensés ce mois" : "", v != null && v < 0 ? "neg" : "", () => moreInfo(this, a.balance));
        });
      }
      var spent = numOf(hass, c.spent), income = numOf(hass, c.income), prevM = numOf(hass, c.spent, "previous_month");
      if (spent != null || income != null) {
        el("div", "lbl", b, "ce mois-ci");
        var m = el("div", "grid", b);
        var vs = spent != null && prevM ? Math.round(((spent - prevM) / prevM) * 100) : null;
        if (spent != null) this.tile(m, "dépenses", money(spent, 0), vs != null ? (vs > 0 ? "+" : "") + vs + " % vs mois dernier" : "", "", () => moreInfo(this, c.spent));
        if (income != null) this.tile(m, "revenus", money(income, 0), "", "pos", () => moreInfo(this, c.income));
        if (spent != null && income != null) this.tile(m, "épargne", signed(income - spent, 0), "revenus − dépenses", income - spent >= 0 ? "pos" : "neg");
      }
      if (c.budgets && hass.states[c.budgets]) {
        var tb = numOf(hass, c.budgets, "total_budget") || 0, ts = numOf(hass, c.budgets, "total_spent_budgeted") || 0, n = numOf(hass, c.budgets) || 0;
        var r = el("div", "row" + (c.budgets_page ? " tap" : ""), b);
        icon(r, "mdi:target");
        el("span", "n", r, !tb ? "Aucun budget" : tb - ts >= 0 ? "Il reste " + money(tb - ts, 0) : "Budget dépassé de " + money(ts - tb, 0));
        el("span", "a", r, tb ? fr(ts, 0) + " / " + fr(tb, 0) + " €" : "");
        if (tb) this.bar(r, (ts / tb) * 100, ts > tb ? "bad" : n ? "warn" : "ok");
        if (n) el("span", "d", r, n + " catégorie" + (n > 1 ? "s" : "") + " dépassée" + (n > 1 ? "s" : ""));
        if (c.budgets_page) r.addEventListener("click", () => this.go(c.budgets_page));
      }
      if ((c.links || []).length) {
        var l = el("div", "grid", b);
        c.links.forEach((k) => {
          var t2 = el("div", "tile nav", l);
          icon(t2, k.icon || "mdi:arrow-right");
          el("span", "", t2, k.name || "");
          t2.addEventListener("click", () => { if (k.dashboard) openDashboard(this, this._hass, k.dashboard, k.view); else this.go(k.navigate); });
        });
      }
    }
    show_categories(hass) {
      var c = this.config;
      var rows = (c.categories || []).map(function (k) {
        return { k: k, v: numOf(hass, k.entity) || 0, budget: numOf(hass, k.entity, "budget"), prev: numOf(hass, k.entity, "previous_month") };
      }).filter(function (r) { return hass.states[r.k.entity]; });
      if (c.hide_zero !== false) rows = rows.filter(function (r) { return r.v > 0 || r.budget; });
      rows.sort(function (a, b) { return b.v - a.v; });
      var total = rows.reduce(function (a, r) { return a + r.v; }, 0);
      this.side.textContent = money(total, 0);
      if (!rows.length) { el("div", "empty", this.body, "Aucune dépense ce mois-ci."); return; }
      var top = rows[0].v || 1;
      rows.forEach((r) => {
        var row = el("div", "row tap", this.body);
        icon(row, r.k.icon || "mdi:tag");
        el("span", "n", row, r.k.name || r.k.entity);
        el("span", "a" + (r.budget && r.v > r.budget ? " neg" : ""), row, money(r.v, 0) + (r.budget ? " / " + fr(r.budget, 0) + " €" : ""));
        var pct = r.budget ? (r.v / r.budget) * 100 : (r.v / top) * 100;
        this.bar(row, pct, r.budget ? (r.v > r.budget ? "bad" : pct >= 80 ? "warn" : "ok") : "");
        el("span", "d", row, (total ? Math.round((r.v / total) * 100) + " % des dépenses" : "") + (r.prev ? " · " + fr(r.prev, 0) + " € le mois dernier" : ""));
        row.addEventListener("click", () => {
          // The operations of this category: the integration's filter, then its page.
          if (c.filter && this._hass) {
            this._hass.callService("select", "select_option", { entity_id: c.filter, option: r.k.option || r.k.name });
            this.go(c.operations || "operations");
          } else moreInfo(this, r.k.entity);
        });
      });
    }
    show_operations(hass) {
      var c = this.config, st = hass.states[c.entity];
      if (!st) { el("div", "empty", this.body, "Capteur introuvable."); return; }
      var a = st.attributes;
      var ops = a[c.attribute || (a.operations ? "operations" : "recent_transactions")] || [];
      var limit = Number(c.limit) || 50;
      if (a.total != null && (a.filter || a.period)) {
        this.side.textContent = a.total + " opération" + (a.total > 1 ? "s" : "");
        el("div", "sum", this.body, [a.filter, a.period].filter(Boolean).join(" · ") + (a.sum_out != null ? " · sorties " + money(Number(a.sum_out)) + " · entrées " + money(Number(a.sum_in)) : ""));
      }
      if (!ops.length) { el("div", "empty", this.body, "Aucune opération."); return; }
      var day = null;
      ops.slice(0, limit).forEach((t) => {
        if (c.by_day !== false && t.date !== day) { day = t.date; el("div", "day", this.body, dayText(day)); }
        var row = el("div", "row", this.body);
        icon(row, t.icon || "mdi:receipt");
        el("span", "n", row, String(t.merchant || t.label || "").trim());
        var amt = Number(t.amount);
        el("span", "a " + (amt > 0 ? "pos" : ""), row, signed(amt));
        el("span", "d", row, [c.by_day === false && t.date ? dayText(t.date).slice(0, 5) : "", t.category_name, t.account, t.pending ? "en attente" : ""].filter(Boolean).join(" · "));
      });
      if (c.more) {
        var m = el("button", "more", this.body, "toutes les opérations ›");
        m.type = "button";
        m.addEventListener("click", () => this.go(c.more));
      }
    }
    show_selected(hass) {
      var st = hass.states[this.config.entity];
      var a = st && st.attributes;
      if (!a || a.amount == null) { el("div", "empty", this.body, "Aucune opération pour ce filtre."); return; }
      var d = a.detail || {};
      var big = el("div", "big", this.body);
      var amt = Number(a.amount);
      el("b", amt > 0 ? "pos" : "", big, signed(amt));
      el("span", "", big, st.state);
      el("span", "sub", big, [a.category_name, a.account].filter(Boolean).join(" · "));
      var kv = el("div", "kv", this.body);
      [["date d'achat", dayText(a.date)], ["comptabilisée le", dayText(d.booking_date)], ["statut", a.pending ? "en attente" : "comptabilisée"], ["position", a.position != null ? a.position + " / " + a.total : ""]]
        .forEach(function (p) { if (!p[1]) return; el("span", "l", kv, p[0]); el("span", "v", kv, p[1]); });
      if (a.label) { el("div", "lbl", this.body, "libellé exact"); el("pre", "", this.body, String(a.label)); }
    }
    show_budgets(hass) {
      var c = this.config, st = c.entity && hass.states[c.entity];
      // With `categories` (name, entity: what was spent, budget: its number
      // entity, icon): every category, with or without a budget, a touch sets it.
      var rows = (c.categories || []).filter((k) => hass.states[k.entity] || hass.states[k.budget]).map((k) => {
        var spent = numOf(hass, k.entity) || 0;
        var budget = numOf(hass, k.budget);
        if (budget == null) budget = numOf(hass, k.entity, "budget");
        budget = budget || 0;
        return { k: k, category: k.name, spent: spent, budget: budget, used_pct: budget ? (spent / budget) * 100 : 0, over: budget > 0 && spent > budget };
      });
      if (!rows.length) rows = ((st && st.attributes.budgets) || []).map(function (r) { return { category: r.category, spent: r.spent, budget: r.budget, used_pct: r.used_pct, over: r.over }; });
      var set = rows.filter(function (r) { return r.budget > 0; });
      var tb = set.reduce(function (a, r) { return a + r.budget; }, 0), ts = set.reduce(function (a, r) { return a + r.spent; }, 0), left = tb - ts;
      if (st && !c.categories) { tb = numOf(hass, c.entity, "total_budget") || tb; ts = numOf(hass, c.entity, "total_spent_budgeted") || ts; left = tb - ts; }
      var now = new Date(), days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
      if (tb > 0) {
        var big = el("div", "big", this.body);
        el("span", "lbl", big, left >= 0 ? "il te reste" : "budget dépassé de");
        el("b", left < 0 ? "neg" : "", big, money(Math.abs(left), 0));
        el("span", "sub", big, fr(ts, 0) + " € dépensés sur " + fr(tb, 0) + " €" + (left > 0 ? " · " + fr(left / days, 0) + " €/jour jusqu'à la fin du mois" : ""));
        this.bar(this.body, (ts / tb) * 100, ts > tb ? "bad" : ts / tb >= 0.8 ? "warn" : "ok");
      } else {
        el("div", "empty", this.body, "Aucun budget pour l'instant : touche une catégorie pour lui en donner un.");
      }
      this.side.textContent = set.length ? set.length + " budget" + (set.length > 1 ? "s" : "") : "";
      // Budgets first (the most used on top), then the categories without one.
      rows.sort(function (a, b) { return (b.budget > 0) - (a.budget > 0) || (b.used_pct || 0) - (a.used_pct || 0) || b.spent - a.spent; });
      rows.forEach((r) => {
        var row = el("div", "row" + (r.k && r.k.budget ? " tap" : ""), this.body);
        icon(row, r.over ? "mdi:alert-circle" : (r.k && r.k.icon) || "mdi:target");
        el("span", "n", row, r.category);
        if (r.budget > 0) {
          var l = r.budget - r.spent;
          el("span", "a" + (l < 0 ? " neg" : ""), row, l >= 0 ? "reste " + money(l, 0) : "dépassé de " + money(-l, 0));
          this.bar(row, r.used_pct, r.over ? "bad" : r.used_pct >= 80 ? "warn" : "ok");
          el("span", "d", row, fr(r.spent, 0) + " € sur " + fr(r.budget, 0) + " €" + (r.k && r.k.budget ? " · toucher pour changer" : ""));
        } else {
          el("span", "a", row, money(r.spent, 0));
          el("span", "d", row, "pas de budget" + (r.k && r.k.budget ? " · toucher pour en fixer un" : ""));
        }
        if (r.k && r.k.budget) row.addEventListener("click", () => moreInfo(this, r.k.budget));
      });
    }
    show_accounts(hass) {
      (this.config.accounts || []).forEach((acc) => {
        var st = hass.states[acc.transactions];
        if (!st) return;
        var spent = Number(st.attributes.month_spent) || 0, got = Number(st.attributes.month_received) || 0;
        var h = el("h5", "", this.body, acc.name || acc.transactions);
        el("span", "", h, fr(spent, 0) + " € dépensés · " + fr(got, 0) + " € reçus");
        var cats = st.attributes.by_category || {};
        Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; }).forEach((k) => {
          var row = el("div", "row", this.body);
          icon(row, "mdi:tag-outline");
          el("span", "n", row, k);
          el("span", "a", row, money(cats[k], 0));
          this.bar(row, spent ? (cats[k] / spent) * 100 : 0, "");
        });
      });
    }
  }

