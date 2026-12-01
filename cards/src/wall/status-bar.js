  // ===== the status bar: every machine on one scrolling line =====
  //   bar:
  //     speed: 60              # seconds for one turn; 0: pages, no animation;
  //                            # auto: still while it fits, else one turn then a pause
  //     pause: 10              # with speed: auto, seconds at rest between two turns
  //     tap: /igor-wall/homelab  # a tap on the bar opens that page (else: the machines' detail)
  //     notifications: notifs  # the bell (Home Assistant's notifications waiting) opens that page of this dashboard (or /a/page); false: no bell
  //     size: big              # taller, larger letters: read from afar (a small wall tablet)
  //     edit: false            # no pencil (administrators: it puts the dashboard in edit mode)
  //     groups:                # an item: entity, label, unit, digits, warn/bad (from), below (red under)
  //       - name: pve
  //         kind: hôte
  //         status: binary_sensor.node_pve_status
  //         items:
  //           - { entity: sensor.node_pve_cpu_used, label: cpu }
  //           - { entity: sensor.disk_..._temperature, label: ssd, warn: 50, bad: 60 }
  //           - { entity: sensor.local_containers_running, of: sensor.local_container_count, label: conteneurs }
  //           - { entity: sensor.wan_in, label: "↓", scale: 0.008, unit: "Mb/s" }
  //           - { entity: sensor.gateway_wan_status, label: wan, good: [online] }
  var IGOR_WORDS = { idle: "prêt", done: "prêt", heard: "entendu", thinking: "réflexion", answering: "réponse", error: "erreur" };
  function itemValue(hass, it) {
    var st = hass.states[it.entity];
    if (!st || st.state === "unavailable" || st.state === "unknown") return { text: "—", level: "off" };
    if (it.of) {
      var a = num(st), b = num(hass.states[it.of]);
      if (a == null || b == null) return { text: st.state, level: "" };
      return { text: Math.round(a) + "/" + Math.round(b), level: a < b ? (a === 0 ? "bad" : "warn") : "ok", pct: b ? (100 * a) / b : 0 };
    }
    var v = num(st);
    if (v == null || (it.good && it.good.length)) {
      var good = (it.good || ["on", "online", "up", "running", "ok", "healthy", "true"]).map(function (g) { return String(g).toLowerCase(); });
      var s = String(st.state);
      return { text: s, level: good.indexOf(s.toLowerCase()) >= 0 ? "ok" : "warn" };
    }
    var unit = it.unit != null ? it.unit : (st.attributes.unit_of_measurement || "");
    if (it.scale) v = v * it.scale;
    var text, pct = null;
    if (unit === "%") { var r = v < 10 ? Math.round(v * 10) / 10 : Math.round(v); text = fr(r, r % 1 ? 1 : 0) + " %"; pct = v; }
    else if (unit === "°C" || unit === "°") text = Math.round(v) + "°";
    else text = fr(v, it.digits) + (unit ? " " + unit : "");
    var warn = it.warn != null ? it.warn : unit === "%" ? 80 : unit === "°C" ? 65 : null;
    var bad = it.bad != null ? it.bad : unit === "%" ? 95 : unit === "°C" ? 80 : null;
    var level = bad != null && v >= bad ? "bad" : warn != null && v >= warn ? "warn" : "";
    // `below: 0`: red under that value (an account overdrawn).
    if (it.below != null && v < Number(it.below)) level = "bad";
    return { text: text, level: level, pct: pct };
  }
  // Every size of text follows --igor-text (1 by default): a wall with
  // `text: big` (a car's head unit read from the driver's seat) has all its
  // letters larger, and its thin figures less thin (--igor-light).
  function scaled(css) {
    return String(css)
      .replace(/font-size:\s*(\d+(?:\.\d+)?)px/g, "font-size: calc($1px * var(--igor-text, 1))")
      .replace(/font-weight:\s*300\b/g, "font-weight: var(--igor-light, 300)");
  }
  var BAR_CSS = [
    ".ticker { height: 30px; flex: none; display: flex; align-items: center; border-bottom: 1px solid var(--line); background: var(--bg); font-size: calc(12px * var(--igor-zoom, 1)); color: var(--dim);",
    "  font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; cursor: pointer; }",
    ".fix { flex: none; display: flex; align-items: center; gap: 8px; padding: 0 12px; height: 100%; color: var(--fg); background: var(--bg); position: relative; z-index: 1; }",
    ".fix.left { border-right: 1px solid var(--line); }",
    ".fix.right { border-left: 1px solid var(--line); }",
    ".fix.bell { padding: 0 10px; gap: 4px; color: var(--wait); cursor: pointer; --mdc-icon-size: 16px; font-size: calc(11px * var(--igor-zoom, 1)); } .fix.bell[hidden] { display: none; }",
    ".fix.bell .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--igor-signal, #e5323b); box-shadow: 0 0 6px var(--igor-signal, #e5323b); display: inline-block; } .fix.bell .dot[hidden] { display: none; }",
    ".fix.pen { padding: 0 10px; color: var(--dim); cursor: pointer; --mdc-icon-size: 17px; } .fix.pen:hover { color: var(--fg); } .fix.pen[hidden] { display: none; }",
    ".ticker.big { height: 48px; font-size: calc(16px * var(--igor-zoom, 1)); } .ticker.big .brand { font-size: calc(18px * var(--igor-zoom, 1)); } .ticker.big .eye { width: 28px; height: 28px; }",
    ".ticker.big .state { font-size: calc(14px * var(--igor-zoom, 1)); } .ticker.big .tabs a { font-size: calc(12.5px * var(--igor-zoom, 1)); padding: 0 12px; letter-spacing: calc(0.1em * var(--igor-track, 1)); } .ticker.big .kind { font-size: calc(12px * var(--igor-zoom, 1)); }",
    // On a wide screen the tabs take at most half the bar (scrolling if there
    // are more): the machines' line keeps its room.
    "@media (min-width: 761px) { .tabs { flex: 0 1 auto; min-width: 0; max-width: 48%; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; } .tabs::-webkit-scrollbar { display: none; } .tabs a { flex: none; } }",
    ".ticker.big ~ .pop { top: 54px; }",
    ".ticker.big .fix { gap: 10px; padding: 0 16px; } .ticker.big .fix.right { font-size: calc(18px * var(--igor-zoom, 1)); } .ticker.big .fix.pen, .ticker.big .fix.bell { --mdc-icon-size: 22px; }",
    ".lens { width: 12px; height: 12px; border-radius: 50%; background: radial-gradient(circle, #e1f5fe 0, #4fc3f7 30%, #0277bd 65%, #0d1014 100%); box-shadow: 0 0 0 1.5px #3b4a56; flex: none; }",
    ".eye { width: 18px; height: 18px; flex: none; display: block; }",
    ".brand { font-family: " + TITLE + "; letter-spacing: calc(0.22em * var(--igor-track, 1)); font-weight: 600; color: var(--fg); }",
    ".state { color: var(--dim); font-size: calc(11px * var(--igor-zoom, 1)); }",
    ".tabs { flex: none; display: flex; align-items: stretch; height: 100%; border-right: 1px solid var(--line); }",
    ".tabs a { display: flex; align-items: center; padding: 0 11px; color: var(--dim); font-size: calc(10.5px * var(--igor-zoom, 1)); letter-spacing: calc(0.14em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); text-decoration: none; border-bottom: 2px solid transparent; cursor: pointer; }",
    ".tabs a:hover { color: var(--fg); }",
    ".tabs a.on { color: var(--fg); border-bottom-color: var(--igor-signal, #e5323b); }",
    "@media (max-width: 1100px) { .tabs:not(.keep) { display: none; } }",
    // `tabs: true`: the tabs keep their room whatever the width (an unfolded
    // phone, a small laptop): they scroll sideways when they don't fit, the
    // machines' line takes what is left, the clock always shows.
    ".tabs.keep { flex: 0 1 auto; min-width: 0; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; } .tabs.keep::-webkit-scrollbar { display: none; } .tabs.keep a { flex: none; }",
    // A phone: the pages' tabs take the bar and scroll sideways; the
    // machines' line gives them the room.
    "@media (max-width: 760px) { .tabs.keep { flex: 1 1 auto; min-width: 0; overflow-x: auto; scrollbar-width: none; border-right: 0; }",
    "  .tabs.keep::-webkit-scrollbar { display: none; } .tabs.keep a { flex: none; padding: 0 12px; } .tabs.keep ~ .lane { display: none; }",
    "  .tabs.keep ~ .fix.right { font-size: calc(11px * var(--igor-zoom, 1)); padding: 0 10px; } .fix.left .state { display: none; } .fix.left { padding: 0 10px; } }",
    ".lane { flex: 1 1 0; min-width: 0; overflow: hidden; height: 100%; display: flex; align-items: center; position: relative; }",
    ".run { display: flex; will-change: transform; }",
    ".run.roll { animation: roll var(--speed, 60s) linear infinite; }",
    ".seg { display: flex; gap: 8px; align-items: center; padding: 0 14px; border-right: 1px solid var(--line); }",
    ".seg[hidden] { display: none; }",
    ".kind { color: var(--faint); font-size: calc(10px * var(--igor-zoom, 1)); letter-spacing: calc(0.1em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); }",
    ".h { color: var(--fg); }",
    ".h.bad { color: var(--bad); }",
    ".ok { color: var(--okc); } .warn { color: var(--wait); } .bad { color: var(--bad); } .off { color: var(--faint); }",
    "@keyframes roll { from { transform: translateX(0); } to { transform: translateX(-50%); } }",
    "@media (prefers-reduced-motion: reduce) { .run.roll { animation: none; } }",
    // the detail, over the whole wall
    ".detail { position: fixed; inset: 0; z-index: 2147482990; background: var(--bg); color: var(--fg); display: none; flex-direction: column; padding: 18px 22px; box-sizing: border-box; overflow-y: auto; font-size: calc(13px * var(--igor-zoom, 1)); }",
    ".detail.on { display: flex; }",
    // the clock's and Igor's panels, under the bar
    ".pop { position: fixed; top: 36px; z-index: 2147482991; width: min(440px, calc(100vw - 24px)); background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 14px 16px; box-sizing: border-box; display: none; flex-direction: column; gap: 12px; font-size: calc(13px * var(--igor-zoom, 1)); box-shadow: 0 10px 30px rgba(0,0,0,0.5); }",
    ".pop.on { display: flex; } .pop.l { left: 12px; } .pop.r { right: 12px; }",
    ".pop h4 { margin: 0; font-size: calc(15px * var(--igor-zoom, 1)); font-weight: 500; display: flex; justify-content: space-between; align-items: center; gap: 10px; }",
    ".pop .kv { grid-template-columns: 1fr auto; }",
    ".pop .sub { color: var(--faint); font-size: calc(10px * var(--igor-zoom, 1)); letter-spacing: calc(0.12em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); }",
    ".pop .btns { display: flex; flex-wrap: wrap; gap: 8px; }",
    ".pop .btns button { background: none; border: 1px solid var(--line); color: var(--fg); font: inherit; padding: 6px 12px; border-radius: var(--igor-radius, 3px); cursor: pointer; }",
    ".pop .btns button.on { border-color: var(--acc); color: var(--acc); }",
    ".pop .last div { padding: 3px 0; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".dhead { display: flex; justify-content: space-between; align-items: center; padding-bottom: 10px; border-bottom: 1px solid var(--line); margin-bottom: 8px; color: var(--dim); }",
    ".dhead b { color: var(--fg); font-weight: 500; }",
    ".dbtns { display: flex; gap: 8px; }",
    ".close.link { color: var(--acc); border-color: var(--acc); }",
    ".close { background: none; border: 1px solid var(--line); color: var(--dim); font: inherit; padding: 4px 12px; border-radius: var(--igor-radius, 3px); cursor: pointer; }",
    ".dwrap { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(220px, 1fr); gap: 28px; align-items: start; }",
    ".dwrap.solo { grid-template-columns: 1fr; }",
    "table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; font-size: inherit; }",
    "th { text-align: left; font-weight: 400; color: var(--faint); font-size: calc(10px * var(--igor-zoom, 1)); letter-spacing: calc(0.12em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); padding: 0 12px 6px 0; }",
    "td { padding: 6px 12px 6px 0; border-top: 1px dashed var(--line); white-space: nowrap; vertical-align: middle; }",
    "td.n small { color: var(--dim); font-size: calc(11px * var(--igor-zoom, 1)); margin-left: 6px; }",
    "tr.child td.n::before { content: '├ '; color: var(--faint); }",
    "tr.child.last td.n::before { content: '└ '; }",
    "tr.root td.n { color: var(--acc); }",
    "td.t { color: var(--dim); white-space: normal; }",
    ".st { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--faint); margin-right: 7px; vertical-align: 1px; }",
    ".st.ok { background: var(--okc); } .st.bad { background: var(--bad); }",
    ".cellb { display: inline-grid; grid-template-columns: 70px 5ch; gap: 8px; align-items: center; }",
    ".cellb .v { text-align: right; }",
    ".cellb .bar i { background: var(--acc); } .cellb .bar.warn i { background: var(--wait); } .cellb .bar.bad i { background: var(--bad); }",
    ".dside h5 { margin: 0 0 6px; font-size: calc(10px * var(--igor-zoom, 1)); font-weight: 500; letter-spacing: calc(0.14em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); color: var(--faint); }",
    ".dside h5:not(:first-child) { margin-top: 18px; }",
    ".kv { display: grid; grid-template-columns: 1fr auto; gap: 5px 14px; font-variant-numeric: tabular-nums; }",
    ".kv .l { color: var(--dim); }",
    ".kv .v { text-align: right; }",
    "@media (max-width: 900px) { .dwrap { grid-template-columns: 1fr; } }"
  ].join("\n");

  class IgorBar {
    constructor(host, config) {
      this.config = config || {};
      this.groups = this.config.groups || [];
      // size: big: a bar read from across the room (a small tablet on a wall).
      // Without `size`, a tablet (?igor_tablet, or a « tablette » theme) gets it.
      var big = this.config.size === "big";
      if (this.config.size == null) {
        try { big = !!window.localStorage.getItem("igor-tablet"); } catch (e) { big = false; }
        var tv = getComputedStyle(document.documentElement).getPropertyValue("--igor-bar-size").trim().replace(/["']/g, "");
        if (tv === "big") big = true;
      }
      this.root = el("div", "ticker" + (big ? " big" : ""), host);
      var left = el("span", "fix left", this.root);
      // The eye: a monolith pierced by a red eye, Igor's logo.
      left.insertAdjacentHTML("beforeend", '<svg class="eye" viewBox="0 0 256 256" aria-hidden="true"><rect x="107" y="20" width="44" height="216" fill="#e9e4da"/><circle cx="128" cy="96" r="48" fill="#07080a" stroke="#e5323b" stroke-width="16"/><circle cx="128" cy="96" r="16" fill="#e5323b"/></svg>');
      el("span", "brand", left, "IGOR");
      // `name: 407`: what this screen is, after IGOR.
      if (this.config.name) el("span", "state", left, String(this.config.name));
      this.igorEl = el("span", "state", left, "");
      // The dashboard's pages, the one shown in red (`tabs: false`: none).
      // `tabs: true`: kept on a narrow screen too (a car's head unit).
      // `no-swipe`: the strip slides sideways to reach the hidden tabs; that
      // slide must not be read as a page change.
      this.tabsEl = this.config.tabs === false ? null : el("span", "tabs no-swipe" + (this.config.tabs === true ? " keep" : ""), this.root);
      if (this.tabsEl) this.tabsEl.addEventListener("click", (ev) => ev.stopPropagation());
      var lane = el("div", "lane", this.root);
      this.lane = lane;
      // ticker: false — no scrolling line (the tabs and the clock keep the room).
      if (this.config.ticker === false) { lane.style.cssText = "flex: 1 1 0; min-width: 0; visibility: hidden"; }
      // weather: weather.x — the weather where you are, in the bar, beside the clock.
      if (this.config.weather) {
        this.wxBar = document.createElement("span");
        this.wxBar.style.cssText = "flex: none; display: flex; align-items: center; gap: 8px; padding: 0 14px; white-space: nowrap; color: var(--fg); font-size: calc(15px * var(--igor-zoom, 1)); --mdc-icon-size: 22px";
        lane.parentNode.insertBefore(this.wxBar, lane.nextSibling);
      }
      this.run = el("div", "run", lane);
      var speed = this.config.speed == null ? 60 : Number(this.config.speed);
      // speed: auto: the line stays still while it fits; longer, it goes round
      // once, stops back at its start, waits `pause` seconds, and again.
      this.auto = String(this.config.speed) === "auto";
      this.paged = !this.auto && !(speed > 0);
      this.cells = [];
      var copies = this.paged ? 1 : 2;
      this.segs = [];
      for (var c = 0; c < copies; c++) this.buildCopy(c);
      if (this.auto) {
        this.copy2 = Array.prototype.slice.call(this.run.children, this.segs.length);
        // The turn's end only puts the line back; the next turn is timed by
        // autoTurn itself (an animation ends unseen while its page is away).
        this.run.addEventListener("animationend", () => { this.run.style.animation = "none"; });
        this.autoTimer = setTimeout(() => this.autoTurn(), 3000);
      } else if (!this.paged) {
        this.run.classList.add("roll");
        this.run.style.setProperty("--speed", speed + "s");
      }
      // A bell with Home Assistant's notifications waiting, when there are
      // some: a touch opens `notifications: /a-page`, else Home Assistant's
      // own list (`notifications: false`: no bell).
      if (this.config.notifications !== false) {
        this.bellEl = el("span", "fix right bell", this.root);
        this.bellEl.setAttribute("role", "button");
        this.bellEl.hidden = true;
        icon(this.bellEl, "mdi:bell-ring");
        this.bellN = el("b", "", this.bellEl, "");
        // A red dot: something was sent since this screen last showed the list.
        this.bellDot = el("i", "dot", this.bellEl);
        this.bellDot.hidden = true;
        this.bellEl.addEventListener("click", (ev) => {
          ev.stopPropagation();
          var to = this.config.notifications;
          // `notifications: notifs`: a page of this dashboard.
          if (typeof to === "string") navigate(to.charAt(0) === "/" ? to : "/" + window.location.pathname.split("/")[1] + "/" + to);
          else this.root.dispatchEvent(new CustomEvent("hass-show-notifications", { bubbles: true, composed: true }));
        });
      }
      // A pencil, administrators only: the dashboard in edit mode (`edit: false`: none).
      if (this.config.edit !== false) {
        this.editEl = el("span", "fix right pen", this.root);
        this.editEl.title = "Modifier le tableau de bord";
        this.editEl.setAttribute("role", "button");
        this.editEl.hidden = true;
        icon(this.editEl, "mdi:pencil");
        this.editEl.addEventListener("click", (ev) => { ev.stopPropagation(); editDashboard(this.root, this._hass); });
      }
      this.clockEl = el("span", "fix right", this.root);
      this.detail = el("div", "detail", host);
      this.pop = el("div", "pop", host);
      this.host = host;
      // The machines' detail closes with its « fermer » only; the clock and
      // « igor » open their own panels.
      // `tap: /a-page` opens that page (the homelab) instead of the detail.
      this.root.addEventListener("click", () => {
        var tap = this.config.tap ? String(this.config.tap) : "";
        // `tap: maison`: a page of this dashboard; `tap: /a/page` anywhere.
        if (tap) navigate(tap.charAt(0) === "/" ? tap : "/" + window.location.pathname.split("/")[1] + "/" + tap);
        else this.openDetail();
      });
      left.addEventListener("click", (ev) => { ev.stopPropagation(); this.togglePop("igor"); });
      this.clockEl.addEventListener("click", (ev) => { ev.stopPropagation(); this.togglePop("time"); });
      this.page = 0;
      this.lastText = 0;
      // Home Assistant out of reach (a tunnel, no network): the screen keeps
      // its last values; a red strip says so, and since when. A ping every
      // 10 s, because a connection cut on the road is not always reported.
      this.lostEl = el("div", "", this.root); this.lostEl.hidden = true;
      this.lostEl.style.cssText = "flex: 1 1 auto; min-width: 0; align-self: stretch; display: flex; align-items: center; justify-content: center; gap: 10px; margin: 6px 14px; padding: 0 14px; border: 1px solid #e5323b; background: #2a0f11; color: #ff8a80; font-size: calc(12px * var(--igor-zoom, 1)); letter-spacing: calc(.16em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); white-space: nowrap; overflow: hidden";
      this.start();
    }
    // Its timers run only while its page is on screen: a page left (another
    // tab) used to keep its bar's clock, pages and ping running for good —
    // one more set at every return to the page, until the head unit lagged.
    start() {
      if (this.dead) return;
      if (this.paged && !this.pager) this.pager = setInterval(() => this.nextPage(), 8000);
      if (!this.tick) this.tick = setInterval(() => this.clock(), 15000);
      if (!this.pingTimer) this.pingTimer = setInterval(() => this.pingHa(), 10000);
      this.clock();
    }
    stop() {
      clearInterval(this.pager); clearInterval(this.tick); clearInterval(this.pingTimer);
      this.pager = this.tick = this.pingTimer = null;
    }
    buildCopy(copy) {
      this.groups.forEach((g, gi) => {
        var seg = el("span", "seg", this.run);
        if (g.kind) el("span", "kind", seg, g.kind);
        var name = el("span", "h", seg, g.name || "");
        var cells = [];
        (g.items || []).forEach((it) => {
          var s = el("span", "", seg);
          cells.push({ it: it, el: s });
        });
        this.cells.push({ g: g, name: name, cells: cells });
        if (copy === 0) this.segs.push(seg);
      });
    }
    renderTabs() {
      if (!this.tabsEl) return;
      var root = lovelaceRoot();
      var views = root && root.lovelace && root.lovelace.config && root.lovelace.config.views;
      var parts = window.location.pathname.split("/");
      var key = parts[1] + "|" + parts[2] + "|" + (views ? views.length : 0);
      if (key === this.tabsKey) return;
      this.tabsKey = key;
      this.tabsEl.innerHTML = "";
      (views || []).forEach((v, i) => {
        if (v.subview || v.visible === false) return;
        var seg = String(v.path || i);
        var a = el("a", decodeURIComponent(parts[2] || "") === seg ? "on" : "", this.tabsEl, v.title || seg);
        a.addEventListener("click", () => { navigate("/" + parts[1] + "/" + seg); });
      });
      this.tabInSight();
    }
    // The open page's tab in sight when the tabs scroll (a phone, folded or not).
    tabInSight() {
      if (!this.tabsEl) return;
      requestAnimationFrame(() => {
        var t = this.tabsEl, on = t.querySelector("a.on");
        if (!on || t.scrollWidth <= t.clientWidth) return;
        var box = t.getBoundingClientRect(), r = on.getBoundingClientRect();
        t.scrollLeft = Math.max(0, t.scrollLeft + (r.left - box.left) - (box.width - r.width) / 2);
      });
    }
    clock() {
      var d = new Date();
      // A phone: the time alone, the tabs need the room.
      var narrow = window.innerWidth < (this.config.tabs === true ? 1100 : 760);
      this.clockEl.textContent = narrow ? hhmm(d) : d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }) + " · " + hhmm(d);
    }
    drawWeather() {
      var b = this.wxBar, w = b && this._hass && this._hass.states[this.config.weather];
      if (!b) return;
      if (!w) { b.textContent = ""; return; }
      var a = w.attributes || {}, key = w.state + "|" + a.temperature + "|" + a.wind_speed;
      if (key === this.wxKey) return;
      this.wxKey = key;
      var FR = { "clear-night": ["mdi:weather-night", "nuit claire"], cloudy: ["mdi:weather-cloudy", "couvert"], fog: ["mdi:weather-fog", "brouillard"], hail: ["mdi:weather-hail", "grêle"],
        lightning: ["mdi:weather-lightning", "orage"], "lightning-rainy": ["mdi:weather-lightning-rainy", "orage"], partlycloudy: ["mdi:weather-partly-cloudy", "éclaircies"],
        pouring: ["mdi:weather-pouring", "forte pluie"], rainy: ["mdi:weather-rainy", "pluie"], snowy: ["mdi:weather-snowy", "neige"], "snowy-rainy": ["mdi:weather-snowy-rainy", "neige et pluie"],
        sunny: ["mdi:weather-sunny", "soleil"], windy: ["mdi:weather-windy", "vent"], "windy-variant": ["mdi:weather-windy-variant", "vent"], exceptional: ["mdi:alert", "exceptionnel"] };
      var k = FR[w.state] || ["mdi:weather-partly-cloudy", w.state];
      b.innerHTML = "";
      var ic = document.createElement("ha-icon"); ic.setAttribute("icon", k[0]); b.appendChild(ic);
      b.appendChild(document.createTextNode((a.temperature != null ? Math.round(a.temperature) + " °C · " : "") + k[1] + (a.wind_speed != null ? " · vent " + Math.round(a.wind_speed) + " km/h" : "")));
    }
    set hass(hass) {
      this._hass = hass;
      this.drawWeather();
      if (hass && hass.connected === false) this.setLost(true); else if (hass && hass.connected && this.lostAt && Date.now() - this.lostAt.getTime() > 2000) this.pingHa();
      if (this.editEl) this.editEl.hidden = !isAdmin(hass);
      if (this.bellEl && !this.unbell && hass.connection) {
        this.waitingN = 0;
        this.unbell = watchPersistent(hass, (list) => { this.waitingN = list.length; this.showBell(); });
        // What was sent (administrators): the newest one now, then each one
        // as it goes out (the integration's nives_notification event).
        if (isAdmin(hass)) {
          newestSent(hass).then((at) => { this.sentAt = at; this.showBell(); });
          var stopped = false, unsub = null;
          try {
            hass.connection.subscribeEvents((ev) => { this.sentAt = (ev && ev.data && ev.data.at) || new Date().toISOString(); this.showBell(); }, "nives_notification")
              .then((u) => { if (stopped) u(); else unsub = u; }).catch(() => {});
          } catch (e) { /* an old Home Assistant: the dot on the next load only */ }
          this.onSeen = () => this.showBell();
          window.addEventListener("igor-notifications-seen", this.onSeen);
          var stopWatch = this.unbell;
          this.unbell = () => { stopWatch(); stopped = true; if (unsub) unsub(); window.removeEventListener("igor-notifications-seen", this.onSeen); };
        }
      }
      var igor = igorSensor(hass);
      this.igorEl.textContent = igor ? (IGOR_WORDS[igor.state] || igor.state) : "";
      this.renderTabs();
      // The figures: at most every 5 s, the old tablet has better to do.
      var now = Date.now();
      if (now - this.lastText < 5000 && this.lastText) return;
      this.lastText = now;
      this.cells.forEach((c) => {
        var down = c.g.status && hass.states[c.g.status] && ["off", "stopped", "unavailable"].indexOf(hass.states[c.g.status].state) >= 0;
        c.name.className = "h" + (down ? " bad" : "");
        c.cells.forEach((x) => {
          var v = itemValue(hass, x.it);
          var label = x.it.label != null ? x.it.label : "";
          var text = (label ? label + " " : "") + v.text;
          if (x.el.textContent !== text) x.el.textContent = text;
          var cls = v.level === "ok" && x.it.of == null && x.it.good == null ? "" : v.level;
          if (x.el.className !== cls) x.el.className = cls;
        });
      });
      if (this.detail.classList.contains("on")) this.renderDetail();
      if (this.pop.classList.contains("on") && now - (this.lastPop || 0) > 15000) { this.lastPop = now; this.renderPop(false); }
      if (this.paged && !this.pagedOnce) { this.pagedOnce = true; this.nextPage(true); }
    }
    // Pages: as many machines as the line holds, the next ones 8 s later.
    // One turn if the line is longer than its lane (at about 40 px a second).
    autoTurn() {
      clearTimeout(this.autoTimer);
      if (this.dead) return;
      // Another page shows (Home Assistant keeps this one aside): the turns
      // go on as soon as it is back, never stop for good.
      if (!this.root.isConnected || !this.lane.clientWidth) { this.autoTimer = setTimeout(() => this.autoTurn(), 2000); return; }
      var wide = this.segs.reduce((w, sg) => w + sg.offsetWidth, 0);
      var over = wide > this.lane.clientWidth + 2;
      this.copy2.forEach((sg) => { sg.hidden = !over; });
      var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!over || still) { this.autoTimer = setTimeout(() => this.autoTurn(), 5000); return; }
      this.run.style.animation = "none";
      void this.run.offsetWidth;
      var secs = Math.max(6, wide / 40);
      this.run.style.animation = "roll " + secs.toFixed(1) + "s linear 1";
      this.autoTimer = setTimeout(() => { this.run.style.animation = "none"; this.autoTurn(); }, (secs + (Number(this.config.pause) || 10)) * 1000);
    }
    nextPage(first) {
      if (!this.segs.length) return;
      var width = this.lane.clientWidth;
      if (!first) this.page = this.nextStart || 0;
      var start = this.page >= this.segs.length ? 0 : this.page;
      this.segs.forEach((s) => { s.hidden = true; });
      var used = 0, i = start;
      do {
        var s = this.segs[i];
        s.hidden = false;
        used += s.offsetWidth;
        if (used > width && i !== start) { s.hidden = true; break; }
        i = (i + 1) % this.segs.length;
      } while (i !== start);
      this.nextStart = i;
    }
    togglePop(kind) {
      if (this.pop.classList.contains("on") && this.popKind === kind) { this.closePop(); return; }
      this.popKind = kind;
      this.pop.className = "pop on " + (kind === "igor" ? "l" : "r");
      this.renderPop(true);
      clearTimeout(this.popClose);
      this.popClose = setTimeout(() => this.closePop(), 90000);
    }
    closePop() { this.pop.classList.remove("on"); clearTimeout(this.popClose); this.popKind = null; }
    renderPop(fresh) {
      var hass = this._hass, p = this.pop;
      if (!hass) return;
      p.innerHTML = "";
      var h = el("h4", "", p);
      var close = el("button", "close", null, "fermer");
      close.type = "button";
      close.addEventListener("click", (ev) => { ev.stopPropagation(); this.closePop(); });
      var btn = function (box, label, fn, on) {
        var b = el("button", on ? "on" : "", box, label);
        b.type = "button";
        b.addEventListener("click", function (ev) { ev.stopPropagation(); fn(); });
        return b;
      };
      var kv = function (rows) {
        var k = el("div", "kv", p);
        rows.forEach(function (r) { if (r && r[1] !== "" && r[1] != null) { el("span", "l", k, r[0]); el("span", "v", k, String(r[1])); } });
      };
      var c = (this.config.panels || {});
      if (this.popKind === "time") {
        var d = new Date();
        el("span", "", h, d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) + " · " + hhmm(d));
        h.appendChild(close);
        var sun = hass.states["sun.sun"], at = function (v) { var x = v ? new Date(v) : null; return x && !isNaN(x) ? hhmm(x) : ""; };
        var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
        var week = Math.ceil(((t - new Date(Date.UTC(t.getUTCFullYear(), 0, 1))) / 86400000 + 1) / 7);
        kv([
          ["lever", sun ? at(sun.attributes.next_rising) : ""],
          ["coucher", sun ? at(sun.attributes.next_setting) : ""],
          ["semaine", String(week)]
        ].concat((c.time && c.time.entities || []).map(function (e) { return hass.states[e.entity] ? [e.name || e.entity, stateText(hass, e.entity)] : null; })));
        var timer = c.time && c.time.timer && hass.states[c.time.timer];
        if (timer) {
          el("div", "sub", p, "minuteur" + (timer.state === "active" && timer.attributes.finishes_at ? " · fin à " + at(timer.attributes.finishes_at) : timer.state === "paused" ? " · en pause" : ""));
          var tb = el("div", "btns", p), tid = c.time.timer;
          [5, 10, 20, 60].forEach(function (m) {
            btn(tb, m < 60 ? m + " min" : "1 h", function () { hass.callService("timer", "start", { duration: m === 60 ? "01:00:00" : "00:" + pad(m) + ":00" }, { entity_id: tid }); });
          });
          if (timer.state !== "idle") btn(tb, "arrêter", function () { hass.callService("timer", "cancel", {}, { entity_id: tid }); });
        }
        if (c.time && c.time.screen) {
          el("div", "sub", p, "écran");
          var sb = el("div", "btns", p);
          btn(sb, "mettre en veille", function () { hass.callService("nives", "screen", { action: "off" }); });
          btn(sb, "écran du PC", function () { hass.callService("nives", "screen", { action: "pc" }); });
        }
      } else {
        var igor = igorSensor(hass), ic = c.igor || {};
        el("span", "", h, "igor · " + (igor ? (IGOR_WORDS[igor.state] || igor.state) : "—"));
        h.appendChild(close);
        var rows = [];
        if (ic.satellite && hass.states[ic.satellite]) rows.push(["satellite", stateText(hass, ic.satellite)]);
        if (ic.assist && hass.states[ic.assist]) rows.push(["écoute", hass.states[ic.assist].state === "off" ? "coupée" : "ouverte"]);
        Object.keys(hass.states).filter(function (id) { return /^sensor\.igor_ear_gpu_(busy|load|temp)/.test(id); }).slice(0, 3).forEach(function (id) {
          rows.push([(hass.states[id].attributes.friendly_name || id).replace(/^igor ear gpu /i, "radeon "), stateText(hass, id)]);
        });
        kv(rows);
        this.stats = el("div", "kv", p);
        el("div", "sub", p, "dernières discussions");
        this.lastBox = el("div", "last", p);
        var b = el("div", "btns", p);
        btn(b, "ouvrir les discussions", function () { window.dispatchEvent(new CustomEvent("ll-custom", { detail: { igor_journal: true } })); });
        if (ic.satellite) btn(b, "parler", function () { talkToIgor(hass, ic.satellite, ic.start_message); });
        if (ic.assist && hass.states[ic.assist]) btn(b, hass.states[ic.assist].state === "off" ? "rouvrir l'écoute" : "couper l'écoute", function () { hass.callService("homeassistant", "toggle", {}, { entity_id: ic.assist }); }, hass.states[ic.assist].state !== "off");
        if (fresh || !this.journal) this.loadJournal(); else this.fillJournal();
      }
    }
    loadJournal() {
      var hass = this._hass;
      hass.callWS({ type: "call_service", domain: "nives", service: "journal", service_data: { limit: 50 }, return_response: true })
        .then((r) => { this.journal = (r && r.response && r.response.entries) || []; this.fillJournal(); })
        .catch(() => { this.journal = []; this.fillJournal(); });
    }
    fillJournal() {
      if (!this.lastBox || !this.journal) return;
      var today = new Date().toDateString(), n = 0, local = 0;
      this.journal.forEach(function (e) {
        if (new Date(e.at).toDateString() !== today) return;
        n++;
        if (!(e.trace || []).some(function (s) { return s.where === "online"; })) local++;
      });
      this.stats.innerHTML = "";
      [["aujourd'hui", n + " échanges"], ["en local seul", String(local)]].forEach((r) => { el("span", "l", this.stats, r[0]); el("span", "v", this.stats, r[1]); });
      this.lastBox.innerHTML = "";
      this.journal.slice(-4).reverse().forEach((e) => { el("div", "", this.lastBox, hhmm(new Date(e.at)) + " · « " + (e.words || "") + " »"); });
      if (!this.journal.length) el("div", "", this.lastBox, "aucune pour l'instant");
    }
    openDetail() { this.detail.classList.add("on"); this.renderDetail(); clearTimeout(this.autoClose); this.autoClose = setTimeout(() => this.closeDetail(), 120000); }
    closeDetail() { this.detail.classList.remove("on"); clearTimeout(this.autoClose); }
    renderDetail() {
      var hass = this._hass;
      if (!hass) return;
      var d = this.detail;
      d.innerHTML = "";
      var head = el("div", "dhead", d);
      el("b", "", head, "machines");
      var hb = el("span", "dbtns", head);
      (this.config.links || []).forEach(function (l) {
        var a = el("button", "close link", hb, (l.name || l.navigate) + " ›");
        a.type = "button";
        a.addEventListener("click", function (ev) { ev.stopPropagation(); navigate(String(l.navigate)); });
      });
      var close = el("button", "close", hb, "fermer");
      close.type = "button";
      close.addEventListener("click", (ev) => { ev.stopPropagation(); this.closeDetail(); });
      // A table of the machines (one line each, the same columns), and on the
      // right the groups marked `side: true` (a router, the disks) as lists.
      var main = this.groups.filter(function (g) { return !g.side; });
      var side = this.groups.filter(function (g) { return g.side; });
      var wrap = el("div", "dwrap" + (side.length ? "" : " solo"), d);
      var left = el("div", "", wrap);
      var table = el("table", "", left);
      var hr = el("tr", "", table);
      ["machine", "processeur", "mémoire", "stockage · temp.", "en plus"].forEach(function (t) { el("th", "", hr, t); });
      var isChild = function (g) { return g ? (g.child != null ? g.child : /^(vm|ct|lxc)/i.test(g.kind || "")) : false; };
      var STORE = /pool|disk|disque|ssd|lvm|stock|temp|°/i;
      var cell = function (td, it) {
        if (!it) return;
        var v = itemValue(hass, it);
        if (v.pct == null) { el("span", "v " + v.level, td, v.text); return; }
        var box = el("span", "cellb", td);
        var b = el("span", "bar " + v.level, box);
        el("i", "", b).style.width = Math.max(0, Math.min(100, v.pct)) + "%";
        el("span", "v " + (v.level === "ok" ? "" : v.level), box, v.text);
      };
      main.forEach((g, i) => {
        var child = isChild(g), nextChild = isChild(main[i + 1]);
        var tr = el("tr", child ? "child" + (nextChild ? "" : " last") : (nextChild ? "root" : ""), table);
        var down = g.status && hass.states[g.status] && ["off", "stopped", "unavailable"].indexOf(hass.states[g.status].state) >= 0;
        var nm = el("td", "n", tr);
        el("span", "st" + (g.status ? (down ? " bad" : " ok") : ""), nm);
        nm.appendChild(document.createTextNode(g.name || ""));
        if (g.kind) el("small", "", nm, g.kind);
        var items = (g.detail || g.items || []).slice();
        var take = function (label) { var k = items.findIndex(function (it) { return (it.label || "").toLowerCase() === label; }); return k >= 0 ? items.splice(k, 1)[0] : null; };
        cell(el("td", "", tr), take("cpu"));
        cell(el("td", "", tr), take("ram"));
        var store = [], extra = [];
        items.forEach(function (it) {
          var v = itemValue(hass, it);
          var text = (it.label ? it.label + " " : "") + v.text;
          var unit = (hass.states[it.entity] || { attributes: {} }).attributes.unit_of_measurement;
          (STORE.test(it.label || "") || unit === "°C" ? store : extra).push([text, v.level]);
        });
        [store, extra].forEach(function (list) {
          var td = el("td", "t", tr);
          list.forEach(function (x, k) { if (k) td.appendChild(document.createTextNode(" · ")); el("span", x[1] === "ok" ? "" : x[1], td, x[0]); });
        });
      });
      if (side.length) {
        var right = el("div", "dside", wrap);
        side.forEach(function (g) {
          el("h5", "", right, (g.name || "") + (g.kind ? " · " + g.kind : ""));
          var kv = el("div", "kv", right);
          (g.detail || g.items || []).forEach(function (it) {
            var v = itemValue(hass, it);
            el("span", "l", kv, it.label || "");
            el("span", "v " + (v.level === "ok" && it.of == null && it.good == null ? "" : v.level), kv, v.text);
          });
        });
      }
    }
    showBell() {
      if (!this.bellEl) return;
      var n = this.waitingN || 0;
      var fresh = !!this.sentAt && this.sentAt > seenSent();
      this.bellEl.hidden = !n && !fresh;
      this.bellN.textContent = n ? (n > 9 ? "9+" : String(n)) : "";
      this.bellDot.hidden = !fresh;
      this.tabInSight();
      this.bellEl.title = (n ? n + " à traiter" : "") + (n && fresh ? " · " : "") + (fresh ? "nouvelle notification" : "");
    }
    pingHa() {
      var h = this._hass, cn = h && h.connection;
      if (!cn || typeof cn.ping !== "function") return;
      var done = false;
      cn.ping().then(() => { done = true; this.setLost(false); }, () => {});
      setTimeout(() => { if (!done) this.setLost(true); }, 8000);
    }
    setLost(lost) {
      if (!this.lostEl) return;
      lost = !!lost;
      if (lost && !this.lostAt) this.lostAt = new Date();
      if (!lost) this.lostAt = null;
      if (window.__igorLost !== lost) { window.__igorLost = lost; window.dispatchEvent(new CustomEvent("igor-connection", { detail: { lost: lost } })); }
      this.lostEl.hidden = !lost;
      this.lane.style.display = lost ? "none" : "";
      if (lost) this.lostEl.textContent = "⚠ hors connexion depuis " + hhmm(this.lostAt);
    }
    destroy() { this.dead = true; clearInterval(this.pingTimer); if (this.unbell) { this.unbell(); this.unbell = null; } clearInterval(this.pager); clearInterval(this.tick); clearTimeout(this.autoClose); clearTimeout(this.autoTimer); }
  }

