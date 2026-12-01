  // ----- igor-standby-card: the wall at rest -----
  // The time, a sentence that says how the house is, and a few figures read
  // at a glance. Nearly all of it is dark: a screen in a living room.
  //   type: custom:igor-standby-card
  //   glance:                        # the figures on the right
  //     - { entity: weather.maison, name: Dehors }
  //     - { entity: sensor.salon_temperature, name: Dedans }
  //   lights:                        # the dots at the bottom, lit when on
  //     - { entity: light.salon, name: Salon }
  //   watch:                         # what the sentence mentions when it is so
  //     - { entity: binary_sensor.cle, state: "off", text: "La clé n'est pas sur son socle." }
  class IgorStandbyCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 8; }
    disconnectedCallback() {
      if (super.disconnectedCallback) super.disconnectedCallback();
      clearInterval(this.tick); this.tick = null;
      if (this._built) { this._built = false; this.shadowRoot.innerHTML = ""; }
    }
    build() {
      this.style([
        ":host { height: 100%; min-height: var(--igor-standby-height, 100vh); }",
        "ha-card { background: none; border: 0; min-height: var(--igor-standby-height, 100vh); padding: 5vh 5vw; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 30vw); grid-template-rows: 1fr auto; gap: 3vh 4vw; }",
        ".l { align-self: center; min-width: 0; }",
        ".t { font-size: clamp(64px, 21vh, 260px); font-weight: 300; line-height: 0.9; letter-spacing: -0.04em; font-variant-numeric: tabular-nums; }",
        ".d { font-size: clamp(15px, 2.8vh, 32px); color: var(--dim); margin-top: 1.6vh; font-weight: 300; }",
        ".say { display: flex; gap: 2vh; align-items: center; margin-top: 5vh; font-size: clamp(16px, 3.1vh, 36px); font-weight: 300; }",
        ".eye { flex: none; width: 4.2vh; height: 4.2vh; min-width: 22px; min-height: 22px; border-radius: 50%; border: 0.55vh solid var(--igor-signal, #e5323b); display: grid; place-items: center; box-sizing: border-box; }",
        ".eye i { width: 28%; height: 28%; border-radius: 50%; background: var(--igor-signal, #e5323b); }",
        ".say small { display: block; font-size: 0.58em; color: var(--wait); margin-top: 0.4vh; }",
        ".g { align-self: center; min-width: 0; }",
        ".row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 1.7vh 0; border-bottom: 1px solid var(--line); color: var(--dim); font-size: clamp(13px, 2vh, 22px); font-weight: 300; }",
        ".row:last-child { border-bottom: 0; }",
        ".row b { color: var(--fg); font-weight: 300; font-size: 1.9em; font-variant-numeric: tabular-nums; white-space: nowrap; }",
        ".row b small { font-size: 0.46em; color: var(--dim); margin-left: 0.3em; }",
        ".p { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 0.6vh 3vw; color: var(--faint); font-size: clamp(12px, 1.7vh, 18px); }",
        ".p span { display: flex; gap: 0.8em; align-items: center; } .p i { width: 0.6em; height: 0.6em; border-radius: 50%; background: var(--line); }",
        ".p .on { color: var(--fg); } .p .on i { background: var(--wait); }",
        "@media (max-width: 700px) { ha-card { grid-template-columns: 1fr; padding: 4vh 6vw; } }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var left = el("div", "l", card);
      this.t = el("div", "t", left);
      this.d = el("div", "d", left);
      var say = el("div", "say", left);
      el("i", "", el("span", "eye", say));
      this.say = el("div", "", say);
      this.g = el("div", "g", card);
      this.p = el("div", "p", card);
      this.tick = setInterval(() => this.clock(), 10000);
      this.clock();
    }
    clock() {
      var d = new Date();
      this.t.textContent = hhmm(d);
      this.d.textContent = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    }
    update(hass) {
      var c = this.config, bad = ["unavailable", "unknown", ""];
      var wrong = (c.watch || []).filter(function (w) {
        var s = hass.states[w.entity];
        return s && [].concat(w.state).map(String).indexOf(s.state) >= 0;
      });
      this.say.textContent = wrong.length > 1 ? "À regarder à la maison." : (c.calm || "Tout va bien à la maison.");
      wrong.slice(0, 2).forEach((w) => { el("small", "", this.say, w.text || w.entity); });
      this.g.innerHTML = "";
      (c.glance || []).forEach((it) => {
        var s = hass.states[it.entity];
        var row = el("div", "row", this.g);
        el("span", "", row, it.name || "");
        var b = el("b", "", row), a = (s && s.attributes) || {};
        if (!s || bad.indexOf(s.state) >= 0) { b.textContent = "—"; return; }
        if (it.entity.indexOf("weather.") === 0) { b.textContent = fr(a.temperature, 0) + "°"; return; }
        var n = parseFloat(s.state), unit = it.unit != null ? it.unit : a.unit_of_measurement || "";
        // A time of day (a train) is shown as such.
        var when = /^\d{4}-\d{2}-\d{2}T/.test(s.state) ? new Date(s.state) : null;
        b.textContent = when && !isNaN(when) ? hhmm(when) : isNaN(n) ? s.state : fr(n, it.digits != null ? it.digits : Math.abs(n) < 100 && n % 1 ? 1 : 0);
        if (!when && !isNaN(n) && unit) el("small", "", b, unit === "°C" ? "°" : unit);
      });
      this.p.innerHTML = "";
      (c.lights || []).forEach((it) => {
        var s = hass.states[it.entity], on = s && ["on", "open", "playing"].indexOf(s.state) >= 0;
        var span = el("span", on ? "on" : "", this.p);
        el("i", "", span);
        span.appendChild(document.createTextNode(it.name || it.entity));
      });
    }
  }
