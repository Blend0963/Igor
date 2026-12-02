  // ----- igor-tiles-card: big buttons, for a finger from afar -----
  //   type: custom:igor-tiles-card
  //   columns: 2
  //   tiles:
  //     - { entity: scene.tamisee, name: Tamisée, icon: mdi:brightness-6 }
  //     - { entity: light.salon, name: Salon }            # tap: on/off, hold: details; lit in the light's colour
  //     - { entity: switch.camera_privacy_mode, name: Caméra, icon: mdi:cctv, icon_off: mdi:cctv-off,
  //         invert: true, text: { "off": active, "on": privée } }   # lit while the switch is off
  //     - { entity: sensor.next_train, name: Ligne J, secondary: [sensor.train_1, sensor.train_2], tap: more-info }
  // size: small gives one line per tile (icon, name, state) instead of a square.
  // size: giant: a wall switch: a big icon, the name under it, no state text,
  // the tiles filling the card's height (a tablet made of buttons); labels:
  // false leaves the name out too; states: true shows the state under it.
  // A tile with `service: cover.open_cover` (and `data`) calls it on its
  // entity instead of switching it; `lit: open` lights it in that state.
  // A tile with `alarm: <device_id>` is an alarm clock (Alarm Clocks
  // integration): its time always shown, lit while on; a tap opens the
  // alarm clock in front (its time, its days, on or off; « Répéter » and
  // « Arrêter » while it rings).
  class IgorTilesCard extends IgorCard {
    setConfig(config) {
      if (!config || !Array.isArray(config.tiles) || !config.tiles.length) throw new Error("igor-tiles-card: tiles est requis");
      this.config = config;
    }
    getCardSize() { return 3; }
    build() {
      var small = this.config.size === "small";
      var giant = this.config.size === "giant";
      this.style([
        ":host { display: block; height: 100%; }",
        ".grid { display: grid; gap: var(--igor-gap, 10px); height: 100%; grid-auto-rows: " + (small ? "auto" : "1fr") + "; }",
        "button { background: var(--card); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); color: var(--fg); font-family: inherit; text-align: left; cursor: pointer; min-width: 0; min-height: " + (small ? "0" : "86px") + "; }",
        "button.big { padding: 12px 14px; display: grid; grid-template-columns: 26px minmax(0, 1fr); grid-template-rows: auto auto; column-gap: 12px; align-content: center; --mdc-icon-size: 22px; }",
        "button.big ha-icon { grid-row: 1 / 3; align-self: center; }",
        "button.small { padding: 10px 12px; display: grid; grid-template-columns: 20px max-content minmax(0, 1fr); gap: 10px; align-items: center; --mdc-icon-size: 18px; }",
        "button ha-icon { color: var(--dim); }",
        "button.on { border-color: var(--igor-lit-border, var(--tile-on-border, rgba(217, 164, 65, 0.4))); background: var(--igor-lit-bg, var(--tile-on-bg, var(--card))); color: var(--igor-lit-fg, var(--fg)); } button.on .s { color: var(--igor-lit-dim, var(--dim)); } button.on ha-icon { color: var(--tile-on, var(--wait)); }",
        "button.scene ha-icon { color: var(--acc); }",
        // The name always whole: on two lines rather than cut.
        ".n { font-size: calc(14px * var(--igor-zoom, 1)); line-height: 1.2; overflow-wrap: break-word; min-width: 0; }",
        ".s { font-size: calc(11.5px * var(--igor-zoom, 1)); color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }",
        "button.small .s { text-align: right; }",
        "button.done { border-color: var(--acc); }",
        "button:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }",
        "button.giant { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; text-align: center; min-height: 110px; padding: 10px; --mdc-icon-size: 46px; border-radius: var(--igor-radius, 3px); transition: background 0.2s, border-color 0.2s; }",
        "button.giant .n { font-size: calc(13px * var(--igor-zoom, 1)); letter-spacing: calc(0.08em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); color: var(--dim); }",
        "button.giant.on .n { color: var(--igor-lit-fg, var(--fg)); }",
        "button.giant .s { display: none; }",
        "button.giant.alarm .s { display: block; font-size: calc(15px * var(--igor-zoom, 1)); margin-top: -6px; color: var(--fg); font-variant-numeric: tabular-nums; }",
        "button.giant.alarm.ring { border-color: var(--wait); background: rgba(217, 164, 65, 0.18); animation: igor-ring 1s ease-in-out infinite; }",
        "@keyframes igor-ring { 50% { background: rgba(217, 164, 65, 0.05); } }",
        ".grid.states button.giant .s { display: block; font-size: calc(11px * var(--igor-zoom, 1)); margin-top: -8px; }",
        "button.giant.act ha-icon { color: var(--fg); }",
        // On a lit tile the icon takes the tile's ink (a theme may make the tile light).
        "button.giant.act.on ha-icon { color: var(--igor-lit-fg, var(--fg)); }",
        // Off is off: a faint icon, no colour; on: the bulb's colour, lit.
        "button.giant:not(.on):not(.act):not(.alarm):not(.scene) ha-icon { color: var(--faint); }",
        // Alive: the line of what it does, its colour and its motion, when on.
        "button.giant.on .s { display: block; font-size: calc(11px * var(--igor-zoom, 1)); color: var(--igor-lit-fg, var(--fg)); opacity: 0.8; margin-top: -6px; max-width: 92%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; letter-spacing: calc(0.02em * var(--igor-track, 1)); text-transform: none; }",
        "button.alarm-on { border-color: var(--bad); background: rgba(224, 103, 95, 0.14); } button.alarm-on ha-icon { color: var(--bad); }",
        "button.on.k-media { --tile-on: #b48ce0; --tile-on-border: rgba(180, 140, 224, 0.65); --tile-on-bg: rgba(180, 140, 224, 0.16); }",
        "button.on.k-fan { --tile-on: #59d0e0; --tile-on-border: rgba(89, 208, 224, 0.6); --tile-on-bg: rgba(89, 208, 224, 0.14); }",
        "button.on.k-switch { --tile-on: #e0a33a; --tile-on-border: rgba(224, 163, 58, 0.65); --tile-on-bg: rgba(224, 163, 58, 0.16); }",
        "button.on.k-cover, button.on.k-vac { --tile-on: #5cc28f; --tile-on-border: rgba(92, 194, 143, 0.6); --tile-on-bg: rgba(92, 194, 143, 0.14); }",
        "button.on.k-sensor { --tile-on: #6cc4f5; --tile-on-border: rgba(108, 196, 245, 0.6); --tile-on-bg: rgba(108, 196, 245, 0.14); }",
        "button.on.k-scene { --tile-on: var(--acc); --tile-on-border: var(--acc); --tile-on-bg: rgba(108, 196, 245, 0.16); }",
        // Its motion, while it does something.
        "button.m-spin ha-icon { animation: igor-vac-spin var(--spin, 1.6s) linear infinite; }",
        "button.m-beat ha-icon { animation: igor-live 1.6s ease-in-out infinite; }",
        "button.m-glow ha-icon { animation: igor-glow 3s ease-in-out infinite; }",
        "button.m-breathe ha-icon { animation: igor-glow 1.6s ease-in-out infinite, igor-vac-breathe 1.6s ease-in-out infinite; }",
        "button.m-pulse ha-icon { animation: igor-live 0.9s ease-in-out infinite; }",
        "button.m-rock ha-icon { animation: igor-vac-rock 0.9s ease-in-out infinite; }",
        "button.m-up ha-icon { animation: igor-up 1.2s ease-in-out infinite; } button.m-down ha-icon { animation: igor-down 1.2s ease-in-out infinite; }",
        "@keyframes igor-up { 0% { transform: translateY(6px); opacity: 0.5; } 100% { transform: translateY(-6px); opacity: 1; } }",
        "@keyframes igor-down { 0% { transform: translateY(-6px); opacity: 0.5; } 100% { transform: translateY(6px); opacity: 1; } }",
        "@keyframes igor-live { 50% { transform: scale(1.12); } }",
        "@keyframes igor-glow { 50% { filter: drop-shadow(0 0 6px var(--tile-on, #e0a33a)); } }",
        "button.giant.on { box-shadow: 0 0 18px var(--tile-on-bg, rgba(217, 164, 65, 0.25)); }",
        // On: a small light in the corner, breathing in the tile's colour.
        "button { position: relative; }",
        "button.giant.on::after, button.giant.alarm-on::after, button.big.on::after, button.big.alarm-on::after { content: ''; position: absolute; top: 9px; right: 9px; width: 8px; height: 8px; border-radius: 50%; background: var(--tile-on, var(--wait)); box-shadow: 0 0 8px var(--tile-on, var(--wait)); animation: igor-vac-breathe 2.4s ease-in-out infinite; }",
        "button.alarm-on::after { background: var(--bad); box-shadow: 0 0 8px var(--bad); }",
        "button.giant.always .s { display: block; font-size: calc(11px * var(--igor-zoom, 1)); margin-top: -6px; max-width: 92%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-transform: none; }",
        "button.giant.alarm-on .s, button.giant.gone .s { display: block; font-size: calc(11px * var(--igor-zoom, 1)); margin-top: -6px; }",
        "button.giant.alarm-on .s { color: var(--bad); }",
        // Gone (unavailable): faded, dashed, says so.
        "button.gone { opacity: 0.45; border-style: dashed; }",
        "button.giant:active { transform: scale(0.98); }",
        // Igor just acted on it (the tablet's voice display says so): a cyan flash.
        "button.flash { border-color: #59d0e0 !important; box-shadow: 0 0 0 2px rgba(89, 208, 224, 0.45); background: rgba(89, 208, 224, 0.14) !important; }",
        "button.flash ha-icon { color: #59d0e0 !important; }",
        // A robot vacuum's tile moves with it: turning while it cleans,
        // rocking on its way home, breathing in pause, red when stuck.
        "button.vac-cleaning ha-icon { animation: igor-vac-spin 2.4s linear infinite; }",
        "button.vac-returning ha-icon { animation: igor-vac-rock 0.9s ease-in-out infinite; }",
        "button.vac-paused ha-icon { animation: igor-vac-breathe 1.6s ease-in-out infinite; }",
        "button.vac-error ha-icon { color: var(--bad) !important; }",
        "@keyframes igor-vac-spin { to { transform: rotate(360deg); } }",
        "@keyframes igor-vac-rock { 50% { transform: translateX(6px); } }",
        "@keyframes igor-vac-breathe { 50% { opacity: 0.35; } }",
        "@media (prefers-reduced-motion: reduce) { button[class*=vac-] ha-icon, button[class*=m-] ha-icon, button.on ha-icon, button.on::after { animation: none !important; } }"
      ].join("\n"));
      var grid = el("div", "grid" + (giant && this.config.states ? " states" : ""), this.shadowRoot);
      var want = Number(this.config.columns) || (small ? 1 : 2);
      var count = this.config.tiles.length;
      // As many per line as the width allows: a tile stays between its least and its most width
      // (never squeezed on a phone, never stretched on a computer), `columns` where it fits.
      var least = small ? 180 : 100, most = small ? 360 : 220;
      var layout = () => {
        var w = grid.clientWidth, gap = parseFloat(getComputedStyle(grid).columnGap) || 10;
        var cols = want;
        if (w > 0) {
          while (cols < count && (w - gap * (cols - 1)) / cols > most) cols++;
          while (cols > 1 && (w - gap * (cols - 1)) / cols < least) cols--;
        }
        grid.style.gridTemplateColumns = "repeat(" + cols + ", minmax(0, 1fr))";
        // Filling a tall column, a tile stays about square: no long strips on a big screen.
        if (!small && w > 0) {
          var tile = (w - gap * (cols - 1)) / cols;
          grid.style.gridAutoRows = "minmax(" + (giant ? 110 : 86) + "px, " + Math.round(Math.max(tile * 1.15, giant ? 110 : 86)) + "px)";
          grid.style.alignContent = "start";
        }
        // A last row short of tiles: its last tile widens to the end, no hole.
        var rest = count % cols;
        (this.tiles || []).forEach((x, i) => { x.b.style.gridColumn = rest && i === count - 1 ? "span " + (cols - rest + 1) : ""; });
      };
      if (this._resize) this._resize.disconnect();
      this._resize = new ResizeObserver(layout);
      this._resize.observe(grid);
      this.tiles = this.config.tiles.map((t, i) => {
        var b = el("button", (small ? "small" : giant ? "giant" + (t.service ? " act" : "") : "big") + (t.alarm ? " alarm" : ""), grid);
        b.type = "button";
        var ic = icon(b, t.icon || (t.alarm ? "mdi:alarm" : "mdi:help-circle-outline"));
        var mid = small ? el("span", "", b) : b;
        if (!(giant && this.config.labels === false)) el("span", "n", mid, t.name || t.entity);
        var sub = el("span", "s", small ? b : b);
        if (small) b.appendChild(sub);
        var held = false, timer = null;
        b.addEventListener("pointerdown", () => { held = false; timer = setTimeout(() => { held = true; if (t.alarm) alarmWindow(this, t.alarm, t.full); else moreInfo(this, t.entity); }, 600); });
        ["pointerup", "pointerleave", "pointercancel"].forEach((e) => b.addEventListener(e, () => clearTimeout(timer)));
        b.addEventListener("click", () => {
          if (held || !this._hass) return;
          if (t.alarm) { alarmWindow(this, t.alarm, t.full); return; }
          var r = t.service === "vacuum.start_pause" ? vacuumTap(this._hass, t.entity)
            : t.service ? service(this._hass, t.service, t.data, t.target || { entity_id: t.entity }) : tap(this, this._hass, t.entity, t.tap);
          if (r && r.then) r.then(() => { b.classList.add("done"); setTimeout(() => b.classList.remove("done"), 700); });
        });
        return { t: t, b: b, ic: ic, sub: sub };
      });
      layout();
      // « Cuisine · éteinte » from Igor: the tile named so flashes.
      this._acted = (ev) => {
        var labels = (ev.detail && ev.detail.labels) || [];
        var heads = labels.map((l) => String(l).split(" · ")[0].trim().toLowerCase());
        this.tiles.forEach((x) => {
          var st = this._hass && this._hass.states[x.t.entity];
          var names = [String(x.t.name || "").toLowerCase(), st && st.attributes.friendly_name ? String(st.attributes.friendly_name).toLowerCase() : ""];
          if (!heads.some((h) => h && names.indexOf(h) >= 0)) return;
          x.b.classList.add("flash");
          setTimeout(() => x.b.classList.remove("flash"), 2500);
        });
      };
      window.addEventListener("igor-acted", this._acted);
      // Some screens (a kiosk tablet) stop handing the cards Home Assistant's
      // updates while the page stays open: the tiles read the live state
      // themselves every 2 seconds, so a light switched off shows off.
      clearInterval(this._live);
      this._live = setInterval(() => {
        var ha = document.querySelector("home-assistant"), live = ha && ha.hass;
        if (live && live !== this._hass && live.states) this.hass = live;
        else if (this._hass) this.update(this._hass, this._hass);
      }, 2000);
    }
    disconnectedCallback() {
      clearInterval(this._live);
      this._live = null;
      if (this._resize) this._resize.disconnect();
      this._resize = null;
      if (this._acted) window.removeEventListener("igor-acted", this._acted);
      this._acted = null;
      this._built = false;
      this.shadowRoot.innerHTML = "";
    }
    // The alarm clock's entities, found from its device (as igor-alarm-card).
    alarmIds(t) {
      var hass = this._hass;
      if (!hass) return {};
      // Kept beside the tile, not on it: Home Assistant freezes the card's config.
      var c = (this._alarmC = this._alarmC || new WeakMap()).get(t);
      if (!c || c.reg !== hass.entities) { c = { ids: alarmEntities(hass, t.alarm), reg: hass.entities }; this._alarmC.set(t, c); }
      return c.ids;
    }
    update(hass, prev) {
      var ctx = { applied: appliedScene(hass, this.config.tiles) };
      this.tiles.forEach((x) => {
        if (x.t.alarm) {
          var a = this.alarmIds(x.t), s = (id) => (id && hass.states[id] ? hass.states[id].state : "");
          var on = s(a.enabled) === "on", state = s(a.state), ringing = state === "ringing" || state === "snoozed";
          var time = s(a.time).slice(0, 5);
          x.sub.textContent = ringing ? (state === "ringing" ? "sonne · toucher" : "répétition") : (time || "—") + (on ? "" : " · coupé");
          x.b.classList.toggle("on", on);
          x.b.classList.toggle("ring", ringing);
          return;
        }
        // Every tile, every time (a few dozen: cheap): a tile is never left on
        // an old state because the page passed an unchanged-looking update.
        var st = hass.states[x.t.entity];
        if (!x.t.icon && st && st.attributes.icon) x.ic.setAttribute("icon", st.attributes.icon);
        var text = x.t.secondary ? x.t.secondary.map(function (id) { return stateText(hass, id); }).join(" · ") : stateText(hass, x.t.entity);
        if (x.t.secondary && x.t.show_state) text = stateText(hass, x.t.entity) + " · " + text;
        var live = tileLive(hass, x.t, st, ctx);
        if (x.t.text && st && x.t.text[st.state] != null) live.text = String(x.t.text[st.state]);
        else if (x.t.secondary || !live.text) live.text = live.on || live.gone ? live.text || text : text;
        x.sub.textContent = live.text;
        // Its icon says it too: a fan, a projector, a speaker crossed out when off.
        var offIcon = x.t.icon_off || (x.t.icon_off !== false && !x.t.service && OFF_ICONS[x.t.icon]);
        if (offIcon) x.ic.setAttribute("icon", live.on ? (ON_ICONS[x.t.icon] && live.motion === "beat" ? ON_ICONS[x.t.icon] : x.t.icon || "mdi:help-circle-outline") : offIcon);
        x.b.classList.toggle("always", Boolean(live.always));
        var d = domainOf(x.t.entity);
        x.b.classList.toggle("scene", !x.t.service && (d === "scene" || d === "script"));
        x.b.classList.toggle("on", live.on);
        x.b.classList.toggle("alarm-on", live.alarm);
        x.b.classList.toggle("gone", live.gone);
        if (x.kind !== live.kind) { if (x.kind) x.b.classList.remove("k-" + x.kind); x.b.classList.add("k-" + live.kind); x.kind = live.kind; }
        if (x.motion !== live.motion) { if (x.motion) x.b.classList.remove("m-" + x.motion); if (live.motion) x.b.classList.add("m-" + live.motion); x.motion = live.motion; }
        // A vacuum's own classes (its tile moves with it).
        ["cleaning", "returning", "paused", "error"].forEach((k) => x.b.classList.toggle("vac-" + k, live.vac === k));
        // A fan turns at its own speed.
        x.b.style.setProperty("--spin", live.spin ? live.spin + "s" : "");
        // A light lit takes its bulb's colour (its colour, or its white's
        // warmth); a thermostat its mode's; off, the tile is plainly off.
        var rgb = live.rgb;
        x.b.style.setProperty("--tile-on", rgb ? "rgb(" + rgb.join(",") + ")" : "");
        x.b.style.setProperty("--tile-on-border", rgb ? "rgba(" + rgb.join(",") + ",0.7)" : "");
        x.b.style.setProperty("--tile-on-bg", rgb ? "rgba(" + rgb.join(",") + ",0.18)" : "");
      });
    }
  }

