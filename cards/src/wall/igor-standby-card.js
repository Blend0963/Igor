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
  //     - { entity: binary_sensor.cle, state: "off", countdown: 5, text: "Clé retirée : l'écran s'éteint dans {}." }
  //       # countdown: minutes counted down from the moment the state changed ({} is what is left)
  //   phrases:                       # sentences that take turns with « Tout va bien » ({} is the entity's state)
  //     - { entity: sensor.demain_matin, text: "Demain : {}° le matin." }
  //   phrase_seconds: 8              # how long each sentence stays
  //   night:                         # only the time, very dark
  //     when_off: [light.salon, light.cuisine]   # when all of these are off
  //     from: "23:00"                # and/or between two hours
  //     to: "06:30"
  //     presence: binary_sensor.passage          # someone passes: the whole comes back
  //     wake_seconds: 30             # for how long, after a passage or a touch
  //   alerts:                        # what cannot wait takes the whole screen
  //     - entity: binary_sensor.sonnette
  //       state: "on"
  //       title: On sonne
  //       text: Porte d'entrée
  //       camera: camera.entree      # its picture, if it has one
  //       actions:
  //         - { name: Ouvrir le portail, service: cover.open_cover, entity: cover.portail }
  // It hardly moves: the whole drifts a few pixels a minute (so nothing burns
  // into the panel), the sentence fades to the next, and a figure that
  // changes rolls once with a line drawn under it. Nothing ever blinks, and
  // all of it stops where the device asks for less motion.
  class IgorStandbyCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 8; }
    disconnectedCallback() {
      if (super.disconnectedCallback) super.disconnectedCallback();
      clearInterval(this.tick); this.tick = null;
      clearInterval(this.turn); this.turn = null;
      clearTimeout(this.swap); this.swap = null;
      clearTimeout(this.sleep); this.sleep = null;
      clearInterval(this.count); this.count = null;
      if (this._built) { this._built = false; this.shadowRoot.innerHTML = ""; }
    }
    build() {
      this.style([
        ":host { height: 100%; min-height: var(--igor-standby-height, 100vh); overflow: hidden; }",
        "ha-card { position: relative; background: none; border: 0; min-height: var(--igor-standby-height, 100vh); padding: 5vh 5vw; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 30vw); grid-template-rows: 1fr auto; gap: 3vh 4vw; animation: drift 240s ease-in-out infinite alternate; }",
        "@keyframes drift { from { transform: translate(-0.6vw, -0.5vh); } to { transform: translate(0.6vw, 0.5vh); } }",
        ".l { align-self: center; min-width: 0; }",
        ".t { font-size: clamp(64px, 21vh, 260px); font-weight: 300; line-height: 0.9; letter-spacing: -0.04em; font-variant-numeric: tabular-nums; }",
        ".d { font-size: clamp(15px, 2.8vh, 32px); color: var(--dim); margin-top: 1.6vh; font-weight: 300; }",
        ".say { display: flex; gap: 2vh; align-items: center; margin-top: 5vh; font-size: clamp(16px, 3.1vh, 36px); font-weight: 300; }",
        ".eye { flex: none; width: 4.2vh; height: 4.2vh; min-width: 22px; min-height: 22px; border-radius: 50%; border: 0.55vh solid var(--igor-signal, #e5323b); display: grid; place-items: center; box-sizing: border-box; animation: breathe 7s ease-in-out infinite; }",
        "@keyframes breathe { 50% { opacity: 0.45; transform: scale(0.94); } }",
        ".eye i { width: 28%; height: 28%; border-radius: 50%; background: var(--igor-signal, #e5323b); }",
        ".say .tx { transition: opacity 0.5s ease, transform 0.5s ease; }",
        ".say .tx.out { opacity: 0; transform: translateY(0.4em); }",
        ".say small { display: block; font-size: 0.58em; color: var(--wait); margin-top: 0.4vh; }",
        ".g { align-self: center; min-width: 0; }",
        ".row { position: relative; display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 1.7vh 0; border-bottom: 1px solid var(--line); color: var(--dim); font-size: clamp(13px, 2vh, 22px); font-weight: 300; }",
        ".row:last-child { border-bottom: 0; }",
        ".row b { color: var(--fg); font-weight: 300; font-size: 1.9em; font-variant-numeric: tabular-nums; white-space: nowrap; }",
        ".row b small { font-size: 0.46em; color: var(--dim); margin-left: 0.3em; }",
        // A figure that changes: it rolls in once, and a line is drawn under the row, then fades.
        ".row::after { content: ''; position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; background: var(--wait); transform: scaleX(0); transform-origin: right; opacity: 0; }",
        ".row.chg b { animation: roll 0.7s cubic-bezier(.2,.7,.2,1); }",
        ".row.chg::after { animation: under 7s cubic-bezier(.2,.7,.2,1); }",
        "@keyframes roll { from { opacity: 0; transform: translateY(0.5em); } to { opacity: 1; transform: none; } }",
        "@keyframes under { 0% { transform: scaleX(0); opacity: 1; } 12%, 70% { transform: scaleX(1); opacity: 1; } 100% { transform: scaleX(1); opacity: 0; } }",
        ".p { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 0.6vh 3vw; color: var(--faint); font-size: clamp(12px, 1.7vh, 18px); }",
        ".p span { display: flex; gap: 0.8em; align-items: center; transition: color 0.8s ease; } .p i { width: 0.6em; height: 0.6em; border-radius: 50%; background: var(--line); transition: background 0.8s ease; }",
        ".p .on { color: var(--fg); } .p .on i { background: var(--wait); }",
        // Night: what is not the time fades away over a few seconds, never at once.
        ".t, .d, .say, .g, .p { transition: opacity 3s ease; }",
        ".night .d, .night .say, .night .g, .night .p { opacity: 0; } .night .t { opacity: 0.3; }",
        // What cannot wait: the frame lights up, beats once, and the alert takes the screen.
        ".al { position: absolute; inset: 4vh 4vw; display: none; flex-direction: column; gap: 2vh; background: var(--card-background-color, #1b1a18); border-radius: 2vh; padding: 3vh 3vw; box-sizing: border-box; animation: come 0.45s cubic-bezier(.2,.7,.2,1); }",
        "@keyframes come { from { opacity: 0; transform: scale(1.03); } }",
        ".alert .al { display: flex; } .alert > .l, .alert > .g, .alert > .p { opacity: 0; transition: opacity 0.3s ease; }",
        ".alert::before { content: ''; position: absolute; inset: 0; border: 0.7vh solid var(--igor-signal, #e5323b); border-radius: 1.2vh; pointer-events: none; animation: beat 0.9s ease-out; }",
        "@keyframes beat { 0% { opacity: 0; } 25% { opacity: 1; } 50% { opacity: 0.3; } 100% { opacity: 1; } }",
        ".al .ti { color: var(--igor-signal, #e5323b); font-size: clamp(16px, 3vh, 34px); }",
        ".al .tx2 { color: var(--dim); font-size: clamp(14px, 2.4vh, 26px); margin-top: -1vh; }",
        ".al .cam { flex: 1; min-height: 0; border-radius: 1.4vh; background: #0e0d0c; overflow: hidden; display: grid; place-items: center; }",
        ".al img { width: 100%; height: 100%; object-fit: contain; display: block; }",
        ".al .bt { display: flex; flex-wrap: wrap; gap: 1.4vh; }",
        ".al button { font: inherit; font-size: clamp(15px, 2.6vh, 28px); border: 0; border-radius: 99px; padding: 1.6vh 3.2vh; min-height: 56px; cursor: pointer; background: var(--card2, #22201e); color: var(--fg); }",
        ".al button.act:first-child { background: var(--fg); color: var(--bg, #131211); }",
        "@media (max-width: 700px) { ha-card { grid-template-columns: 1fr; padding: 4vh 6vw; } }",
        "@media (prefers-reduced-motion: reduce) { ha-card, .eye, .row.chg b, .row.chg::after, .al, .alert::before { animation: none; } .say .tx, .t, .d, .say, .g, .p { transition: none; } }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var left = el("div", "l", card);
      this.t = el("div", "t", left);
      this.d = el("div", "d", left);
      var say = el("div", "say", left);
      el("i", "", el("span", "eye", say));
      this.say = el("div", "", say);
      this.tx = el("div", "tx", this.say);
      this.more = el("div", "", this.say);
      this.g = el("div", "g", card);
      this.p = el("div", "p", card);
      this.card = card;
      this.al = el("div", "al", card);
      this.awake = 0; this.alertKey = null; this.ignored = null;
      card.addEventListener("pointerdown", () => { this.wake(); });
      this.rows = null; this.dots = null; this.lines = []; this.at = 0; this.shown = null;
      this.tick = setInterval(() => this.clock(), 10000);
      var every = Math.max(0.3, Number(this.config.phrase_seconds) || 8) * 1000;
      this.turn = setInterval(() => { this.at += 1; this.sentence(); }, every);
      this.clock();
    }
    clock() {
      var d = new Date();
      this.t.textContent = hhmm(d);
      this.d.textContent = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    }
    // Someone touched the screen or passed by: the whole standby for a while.
    wake() {
      var n = this.config.night;
      if (!n) return;
      this.awake = Date.now() + Math.max(0.2, Number(n.wake_seconds) || 30) * 1000;
      this.dim();
    }
    // Is it night? All the lights named are off, or the hour says so; never
    // while someone is there, was there a moment ago, or an alert shows.
    dim() {
      var n = this.config.night, hass = this.last, night = false;
      if (n && hass) {
        var off = [].concat(n.when_off || []), dark = off.length > 0 && off.every(function (e) { var s = hass.states[e]; return !s || ["on", "open", "playing"].indexOf(s.state) < 0; });
        var hour = false;
        if (n.from && n.to) { var now = hhmm(new Date()); hour = n.from <= n.to ? now >= n.from && now < n.to : now >= n.from || now < n.to; }
        var here = n.presence && hass.states[n.presence] && ["on", "home", "detected"].indexOf(hass.states[n.presence].state) >= 0;
        if (here) this.awake = Date.now() + Math.max(0.2, Number(n.wake_seconds) || 30) * 1000;
        night = (dark || hour) && !here && Date.now() >= this.awake && !this.alertKey;
        clearTimeout(this.sleep);
        if ((dark || hour) && !night && !here && !this.alertKey) this.sleep = setTimeout(() => this.dim(), this.awake - Date.now() + 30);
      }
      this.card.classList.toggle("night", night);
    }
    // The alert that takes the screen: the first one that is so, unless put aside.
    alert(hass) {
      var on = (this.config.alerts || []).filter(function (a) {
        var s = hass.states[a.entity];
        return s && [].concat(a.state != null ? a.state : "on").map(String).indexOf(s.state) >= 0;
      });
      if (this.ignored && !on.some((a) => a.entity === this.ignored)) this.ignored = null;
      var a = on.filter((x) => x.entity !== this.ignored)[0] || null, key = a ? a.entity : null;
      if (key !== this.alertKey) {
        this.alertKey = key;
        this.al.innerHTML = "";
        this.card.classList.toggle("alert", !!a);
        if (a) {
          el("div", "ti", this.al, a.title || a.entity);
          if (a.text) el("div", "tx2", this.al, a.text);
          this.cam = a.camera ? el("img", "", el("div", "cam", this.al)) : null;
          var bt = el("div", "bt", this.al);
          (a.actions || []).forEach((act) => {
            var b = el("button", "act", bt, act.name || act.service);
            b.addEventListener("click", () => {
              var parts = String(act.service || "").split(".");
              if (parts.length === 2 && this.last && this.last.callService) this.last.callService(parts[0], parts[1], Object.assign({}, act.data || {}, act.entity ? { entity_id: act.entity } : {}));
            });
          });
          el("button", "no", bt, "Ignorer").addEventListener("click", () => { this.ignored = a.entity; this.alert(this.last); this.dim(); });
        }
      }
      if (a && this.cam) {
        var c = hass.states[a.camera], pic = c && c.attributes && c.attributes.entity_picture;
        if (pic && this.cam.getAttribute("src") !== pic) this.cam.setAttribute("src", pic);
      }
    }
    // The sentence on screen: the one of the turn, faded to when it differs.
    sentence() {
      var text = this.lines.length ? this.lines[this.at % this.lines.length] : "";
      if (text === this.shown) return;
      var first = this.shown === null;
      this.shown = text;
      clearTimeout(this.swap);
      if (first) { this.tx.textContent = text; return; }
      this.tx.classList.add("out");
      this.swap = setTimeout(() => { this.tx.textContent = this.shown; this.tx.classList.remove("out"); }, 500);
    }
    // What a figure reads, and its unit apart ("" when there is none).
    figure(it, s) {
      var a = (s && s.attributes) || {};
      if (!s || ["unavailable", "unknown", ""].indexOf(s.state) >= 0) return null;
      if (it.entity.indexOf("weather.") === 0) return [fr(a.temperature, 0) + "°", ""];
      var n = parseFloat(s.state), unit = it.unit != null ? it.unit : a.unit_of_measurement || "";
      // A time of day (a train) is shown as such.
      var when = /^\d{4}-\d{2}-\d{2}T/.test(s.state) ? new Date(s.state) : null;
      if (when && !isNaN(when)) return [hhmm(when), ""];
      if (isNaN(n)) return [s.state, ""];
      return [fr(n, it.digits != null ? it.digits : Math.abs(n) < 100 && n % 1 ? 1 : 0), unit === "°C" ? "°" : unit];
    }
    update(hass) {
      var c = this.config;
      this.last = hass;
      this.alert(hass);
      this.dim();
      var wrong = (c.watch || []).filter(function (w) {
        var s = hass.states[w.entity];
        return s && [].concat(w.state).map(String).indexOf(s.state) >= 0;
      });
      // Something to look at: the sentence says so and stays. Otherwise the
      // calm sentence takes turns with the ones given, those that can be said.
      // A watched thing with a countdown: its sentence is rewritten every second with what is left.
      var timed = wrong.length === 1 && wrong[0].countdown ? wrong[0] : null;
      clearInterval(this.count); this.count = null;
      if (timed) {
        var since = Date.parse((hass.states[timed.entity] || {}).last_changed) || Date.now();
        var left = () => {
          var s = Math.max(0, Math.round(Number(timed.countdown) * 60 - (Date.now() - since) / 1000));
          return String(timed.text || "{}").replace("{}", Math.floor(s / 60) + " min " + pad(s % 60));
        };
        this.lines = [left()];
        this.count = setInterval(() => { this.lines = [left()]; this.shown = this.lines[0]; this.tx.textContent = this.shown; }, 1000);
      } else if (wrong.length) {
        this.lines = [wrong.length > 1 ? "À regarder à la maison." : (wrong[0].text || wrong[0].entity)];
      } else {
        this.lines = [c.calm || "Tout va bien à la maison."].concat((c.phrases || []).map((ph) => {
          var f = this.figure(ph, hass.states[ph.entity]);
          return f ? String(ph.text || "{}").replace("{}", f[0]) : null;
        }).filter(Boolean));
      }
      var details = wrong.length > 1 ? wrong.slice(0, 2).map(function (w) { return w.text || w.entity; }).join("\n") : "";
      if (details !== this.detailsShown) {
        this.detailsShown = details; this.more.innerHTML = "";
        if (details) details.split("\n").forEach((line) => el("small", "", this.more, line));
      }
      this.sentence();
      // The figures: built once, then only what changes is touched, and marked.
      if (!this.rows) {
        this.rows = (c.glance || []).map((it) => {
          var row = el("div", "row", this.g);
          el("span", "", row, it.name || "");
          var b = el("b", "", row);
          row.addEventListener("animationend", function (e) { if (e.animationName === "under") row.classList.remove("chg"); });
          return { it: it, row: row, b: b, last: undefined };
        });
      }
      this.rows.forEach((r) => {
        var f = this.figure(r.it, hass.states[r.it.entity]), key = f ? f.join("|") : "—";
        if (key === r.last) return;
        r.b.textContent = f ? f[0] : "—";
        if (f && f[1]) el("small", "", r.b, f[1]);
        if (r.last !== undefined) { r.row.classList.remove("chg"); void r.row.offsetWidth; r.row.classList.add("chg"); }
        r.last = key;
      });
      if (!this.dots) {
        this.dots = (c.lights || []).map((it) => {
          var span = el("span", "", this.p);
          el("i", "", span);
          span.appendChild(document.createTextNode(it.name || it.entity));
          return { it: it, span: span };
        });
      }
      this.dots.forEach(function (d) {
        var s = hass.states[d.it.entity];
        d.span.classList.toggle("on", !!s && ["on", "open", "playing"].indexOf(s.state) >= 0);
      });
    }
  }
