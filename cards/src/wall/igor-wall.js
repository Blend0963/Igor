  // ===== igor-wall: the whole screen =====
  //   type: custom:igor-wall
  //   bar: { ... }                       # the status bar, above
  //   refresh: 250           # the cards follow the house at most every 250 ms (a car sends dozens of changes a second); 0: every change
  //   columns:
  //     - width: 1                       # share of the width (default 1)
  //       cards:
  //         - heading: météo             # a small title
  //         - <any card>
  //         - grow: true                 # takes the height left
  //           card: <any card>
  var WALL_CSS = [
    ":host { display: block; background: var(--bg); }",
    ".wall { display: flex; flex-direction: column; box-sizing: border-box; overflow: hidden; }",
    ".cols { flex: 1; min-height: 0; display: grid; gap: var(--igor-gap, 10px); padding: var(--igor-gap, 10px); box-sizing: border-box; }",
    ".col { display: flex; flex-direction: column; gap: var(--igor-gap-card, 6px); min-height: 0; min-width: 0; }",
    ".hd { font-size: calc(10.5px * var(--igor-zoom, 1)); letter-spacing: calc(0.14em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); color: var(--faint); padding: 4px 2px 0; flex: none; }",
    ".hd::before { content: ''; display: var(--igor-mark, inline-block); width: 5px; height: 5px; background: var(--igor-signal, #e5323b); margin-right: 7px; vertical-align: 1px; }",
    ".hd:first-child { padding-top: 0; }",
    ".slot { flex: none; min-width: 0; }",
    ".slot.grow { flex: 1 1 0; min-height: 60px; display: flex; flex-direction: column; }",
    ".slot.grow > * { flex: 1; min-height: 0; height: 100%; }",
    ".stack .cols { grid-template-columns: 1fr !important; }",
    ".stack .wall, .wall.stack { height: auto !important; }",
    ".stack .slot.grow { flex: none; min-height: 260px; }",
    // Stacked (a phone), the bar stays on top while the page scrolls.
    ".wall.stack { overflow: visible; } .wall.stack > .ticker { position: sticky; top: 0; z-index: 3; }",
    ".err { color: var(--bad); font-size: calc(12px * var(--igor-zoom, 1)); padding: 8px; }",
    ".band { flex: none; padding: 0 10px; }",
    ".band.above { padding-top: 10px; } .band.above:empty, .band.below:empty { display: none; }",
    ".band.below { padding-bottom: 10px; }"
  ].join("\n");

  // The opening: Igor's eye opens over the page the first time a wall shows
  // after the app starts (once per session; a touch skips it; `intro: false`
  // on the wall: never). Home Assistant's own logo comes before; this follows.
  var INTRO_CSS = [
    ".igor-intro { position: fixed; inset: 0; z-index: 2147483000; background: #07080a; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4vh; transition: opacity .6s ease; cursor: pointer; }",
    ".igor-intro.out { opacity: 0; pointer-events: none; }",
    ".igor-intro svg { width: min(24vw, 34vh); height: auto; overflow: visible; }",
    ".igor-intro .pillar { transform-origin: 128px 236px; transform: scaleY(0); animation: igor-in-grow .5s cubic-bezier(.2,.8,.2,1) .2s forwards; }",
    ".igor-intro .ring { stroke-dasharray: 302; stroke-dashoffset: 302; animation: igor-in-draw .6s ease-out .55s forwards; }",
    ".igor-intro .pupil { transform-origin: 128px 128px; transform: scale(0); animation: igor-in-pop .35s cubic-bezier(.3,1.6,.5,1) 1.05s forwards, igor-in-beat 1.2s ease-in-out 1.4s 2; }",
    ".igor-intro .word { color: #e9e4da; font: 500 clamp(18px, 4vh, 34px)/1 'JetBrains Mono', ui-monospace, monospace; letter-spacing: calc(1.4em * var(--igor-track, 1)); padding-left: 0.5em; opacity: 0; animation: igor-in-track .7s ease-out 1.15s forwards; }",
    // What IGOR stands for, typed under the name, initials in red.
    ".igor-intro .acr { margin-top: -2vh; min-height: 1.4em; color: #878c95; font: 400 min(clamp(9px, 1.6vh, 13px), 2.7vw)/1.4 'JetBrains Mono', ui-monospace, monospace; letter-spacing: calc(.18em * var(--igor-track, 1)); white-space: nowrap; max-width: 94vw; overflow: hidden; }",
    ".igor-intro .acr i { font-style: normal; color: #e5323b; }",
    ".igor-intro .acr.typing::after { content: '\\25AE'; color: #e5323b; animation: igor-in-caret .5s steps(1) infinite; }",
    "@keyframes igor-in-caret { 50% { opacity: 0; } }",
    "@keyframes igor-in-grow { to { transform: scaleY(1); } }",
    "@keyframes igor-in-draw { to { stroke-dashoffset: 0; } }",
    "@keyframes igor-in-pop { to { transform: scale(1); } }",
    "@keyframes igor-in-beat { 50% { transform: scale(1.35); filter: drop-shadow(0 0 10px #e5323b); } }",
    "@keyframes igor-in-track { to { opacity: 1; letter-spacing: calc(0.5em * var(--igor-track, 1)); } }",
    "@media (prefers-reduced-motion: reduce) { .igor-intro * { animation-duration: .01s !important; animation-delay: 0s !important; } }"
  ].join("\n");
  function igorIntro() {
    try {
      if (window.sessionStorage.getItem("igor-intro")) return;
      window.sessionStorage.setItem("igor-intro", "1");
    } catch (e) { return; }  // no storage: no way to show it only once
    if (document.querySelector(".igor-intro")) return;
    var st = document.createElement("style");
    st.textContent = INTRO_CSS;
    document.head.appendChild(st);
    var o = document.createElement("div");
    o.className = "igor-intro";
    o.innerHTML = '<svg viewBox="0 0 256 256" aria-hidden="true">' +
      '<circle class="ring" cx="128" cy="128" r="105" fill="none" stroke="#e0372f" stroke-width="36"/><circle class="pupil" cx="128" cy="128" r="46" fill="#e0372f"/></svg>' +
      '<div class="word">IGOR</div><div class="acr"></div>';
    // « Intelligent Governance & Operations Relay », typed once the name is in.
    var acr = o.querySelector(".acr"), text = "INTELLIGENT GOVERNANCE & OPERATIONS RELAY", initials = [0, 12, 25, 36], n = 0, typer = null;
    setTimeout(function () {
      acr.classList.add("typing");
      typer = setInterval(function () {
        n++;
        acr.innerHTML = "";
        for (var k = 0; k < n; k++) {
          if (initials.indexOf(k) >= 0) { var b = document.createElement("i"); b.textContent = text[k]; acr.appendChild(b); }
          else acr.appendChild(document.createTextNode(text[k]));
        }
        if (n >= text.length) { clearInterval(typer); setTimeout(function () { acr.classList.remove("typing"); }, 500); }
      }, 24);
    }, 1750);
    var done = false;
    var end = function () {
      if (done) return;
      done = true;
      o.classList.add("out");
      clearInterval(typer);
      setTimeout(function () { o.remove(); st.remove(); }, 700);
    };
    o.addEventListener("pointerdown", end);
    document.body.appendChild(o);
    setTimeout(end, 3600);
  }

  class IgorWall extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.children_ = []; }
    setConfig(config) {
      if (!config || !Array.isArray(config.columns) || !config.columns.length) throw new Error("igor-wall: columns est requis (une liste de colonnes)");
      this.config = config;
      if (this._built) this.render();
    }
    getCardSize() { return 12; }
    connectedCallback() {
      try {
        // `maintenance: input_boolean.x`: this screen locks while it is on.
        if (this.config && typeof this.config.maintenance === "string") window.localStorage.setItem("igor-maintenance", this.config.maintenance);
        else if (this.config && this.config.maintenance === false) window.localStorage.removeItem("igor-maintenance");
        // `phone_lock:` the car's screen locked without its owner's phone (see below).
        if (this.config && this.config.phone_lock && window.__igorPhoneLockConf) window.__igorPhoneLockConf(this.config.phone_lock);
        else if (this.config && this.config.phone_lock === false && window.__igorPhoneLockConf) window.__igorPhoneLockConf(null);
        if (!this.config || this.config.home !== false) window.localStorage.setItem("igor-wall-home", window.location.pathname);
        if (this.config && this.config.return_after != null) window.localStorage.setItem("igor-wall-return", String(this.config.return_after));
      } catch (e) { /* no storage: no way back by itself */ }
      if (!this._resize) {
        this._resize = () => this.fit();
        window.addEventListener("resize", this._resize);
      }
      if (this.config && this.config.intro !== false) igorIntro();
      if (!this._built) { this._built = true; this.render(); }
      else if (this.bar) this.bar.start();
      setTimeout(() => this.fit(), 50);
    }
    disconnectedCallback() {
      if (this._resize) { window.removeEventListener("resize", this._resize); this._resize = null; }
      clearTimeout(this._pushTimer); this._pushTimer = null;
      if (this.bar) this.bar.stop();
    }
    // Home Assistant hands a new state of the house at every change of any
    // entity: dozens a second with a car's sensors. The cards get the newest
    // one at most every `refresh` ms (250 by default, 0: every one), which a
    // small screen (a head unit) can keep up with for hours.
    set hass(hass) {
      this._hass = hass;
      var every = this.config && this.config.refresh != null ? Number(this.config.refresh) : 250;
      var now = performance.now();
      if (!(every > 0) || !this._pushed || now - this._pushed >= every) { this.push(); return; }
      if (!this._pushTimer) this._pushTimer = setTimeout(() => { this._pushTimer = null; this.push(); }, every - (now - this._pushed));
    }
    push() {
      var hass = this._hass;
      this._pushed = performance.now();
      if (this.bar) this.bar.hass = hass;
      this.children_.forEach((c) => { c.hass = hass; });
      this.linkScreens(hass);
    }
    // Two screens kept together (the head unit and the phone beside it):
    //   publish_tab: input_text.car_tab      # this screen writes the page it shows
    //   follow:                              # this screen shows the page matching the other's
    //     entity: input_text.car_tab
    //     views: { route: tel-route, moteur: tel-moteur, … }   # its pages, by the other's page
    //     enabled: input_boolean.follow      # optional: off, the screen stays where it is
    //     call: { entity: sensor.phone_phone_state, view: tel-appel }  # ringing or in a call: that page first
    linkScreens(hass) {
      var c = this.config || {};
      if (!hass || !hass.states) return;
      var parts = window.location.pathname.replace(/\/+$/, "").split("/"), here = parts[parts.length - 1], base = parts.slice(0, -1).join("/");
      if (c.publish_tab && hass.callService) {
        var st = hass.states[c.publish_tab];
        if (st && st.state !== here && this.tabSent !== here) {
          this.tabSent = here;
          hass.callService("input_text", "set_value", { entity_id: c.publish_tab, value: here }).catch(() => { this.tabSent = null; });
        }
      }
      var f = c.follow;
      if (!f || !f.entity) return;
      if (f.enabled && hass.states[f.enabled] && hass.states[f.enabled].state === "off") return;
      var target = null;
      var call = f.call && f.call.entity && hass.states[f.call.entity];
      if (call && ["ringing", "offhook"].indexOf(call.state) >= 0) target = f.call.view;
      else {
        var other = hass.states[f.entity];
        target = other && f.views ? f.views[other.state] || null : null;
      }
      // Only when the wanted page changes: a page opened by hand stays until
      // the other screen moves (or a call comes).
      if (!target || target === this.followed) return;
      this.followed = target;
      if (target !== here) navigate(base + "/" + target);
    }
    async render() {
      var root = this.shadowRoot;
      root.innerHTML = "";
      if (this.bar) { this.bar.destroy(); this.bar = null; }
      this.children_ = [];
      el("style", "", root, scaled(BASE + "\n" + BAR_CSS + "\n" + WALL_CSS));
      // `text: big` (or a factor, 1.3): every letter of the wall larger.
      var tx = this.config.text, f = tx === "big" ? 1.3 : tx === "huge" ? 1.45 : Number(tx) || 1;
      this.style.setProperty("--igor-text", String(f));
      this.style.setProperty("--igor-light", f > 1 ? "400" : "300");
      var wall = el("div", "wall", root);
      this.wall = wall;
      if (this.config.bar) this.bar = new IgorBar(wall, this.config.bar);
      var helpers = window.loadCardHelpers ? await window.loadCardHelpers() : null;
      // `above:` and `below:` cards across the whole width, around the columns.
      var band = (list, cls) => {
        if (!Array.isArray(list) || !list.length) return;
        var b = el("div", "band " + cls, wall);
        list.forEach((cfg) => {
          var card;
          try { card = helpers ? helpers.createCardElement(cfg) : document.createElement("hui-error-card"); }
          catch (e) { el("div", "err", b, String(e && e.message || e)); return; }
          b.appendChild(card);
          if (this._hass) card.hass = this._hass;
          this.children_.push(card);
        });
      };
      band(this.config.above, "above");
      var cols = el("div", "cols", wall);
      cols.style.gridTemplateColumns = this.config.columns.map(function (c) { return (Number(c.width) || 1) + "fr"; }).join(" ");
      this.config.columns.forEach((c) => {
        var col = el("div", "col", cols);
        (c.cards || []).forEach((item) => {
          if (item && item.heading != null && !item.type) { el("div", "hd", col, item.heading); return; }
          // `- card: {...}` with or without `grow`: the card inside. It used to be
          // unwrapped only with grow: true, and a plain `- card:` reached Home
          // Assistant without a type — « Erreur de configuration ».
          var wrapped = !!(item && item.card && !item.type);
          var grow = !!(wrapped && item.grow);
          var cfg = wrapped ? item.card : item;
          var slot = el("div", "slot" + (grow ? " grow" : ""), col);
          var card;
          try {
            card = helpers ? helpers.createCardElement(cfg) : document.createElement("hui-error-card");
          } catch (e) {
            el("div", "err", slot, String(e && e.message || e));
            return;
          }
          slot.appendChild(card);
          if (this._hass) card.hass = this._hass;
          this.children_.push(card);
        });
      });
      band(this.config.below, "below");
      if (this._hass) this.hass = this._hass;
      this.fit();
    }
    // Exactly the screen's height below where the wall starts; stacked on a phone.
    fit() {
      if (!this.wall) return;
      // An explicit `stack_below: 0` means never stack — a GPS that fills a
      // phone held upright; the default (760) stands when it is not a number.
      var below = Number(this.config.stack_below);
      var narrow = window.innerWidth < (isNaN(below) ? 760 : below);
      this.wall.classList.toggle("stack", narrow);
      if (narrow) { this.wall.style.height = "auto"; return; }
      var top = this.getBoundingClientRect().top + (window.scrollY || 0);
      // The site's bar at the bottom (Igor's eye) takes its own room: nothing goes under it.
      var dock = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--igor-dock")) || 0;
      this.wall.style.height = Math.max(320, window.innerHeight - Math.max(0, top) - dock) + "px";
    }
  }

