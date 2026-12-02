  // ----- igor-sound-card: the living room's sound, its volume and its Bluetooth -----
  //   type: custom:igor-sound-card
  //   title: Son du salon                                  # all optional, these are the defaults
  //   volume: input_number.volume_tele                     # the TV's volume (the sound machine follows it)
  //   bluetooth: input_boolean.bluetooth                   # Bluetooth on or off
  //   pair: input_button.bluetooth_appairer                # look for a headset and pair it
  //   disconnect: input_button.bluetooth_deconnecter       # let go of the connected one
  //   device: input_text.bluetooth_appareil                # the one connected, as a text
  // The volume is sent when the slider is let go, never while it moves.
  var SOUND_DEFAULTS = {
    volume: "input_number.volume_tele",
    bluetooth: "input_boolean.bluetooth",
    pair: "input_button.bluetooth_appairer",
    disconnect: "input_button.bluetooth_deconnecter",
    device: "input_text.bluetooth_appareil",
  };
  var SOUND_DOMAINS = { volume: "input_number", bluetooth: "input_boolean", pair: "input_button", disconnect: "input_button", device: "input_text" };
  class IgorSoundCard extends IgorCard {
    setConfig(config) {
      var c = { title: config && typeof config.title === "string" ? config.title : "Son du salon" };
      Object.keys(SOUND_DEFAULTS).forEach(function (k) {
        var v = config && config[k];
        c[k] = typeof v === "string" && new RegExp("^" + SOUND_DOMAINS[k] + "\\.[a-z0-9_]+$").test(v) ? v : SOUND_DEFAULTS[k];
      });
      this.config = c;
    }
    getCardSize() { return 3; }
    getGridOptions() { return { columns: 12, rows: 3 }; }
    build() {
      this.style([
        ".hd { display: flex; justify-content: space-between; align-items: baseline; }",
        ".val { font-size: calc(15px * var(--igor-zoom, 1)); color: var(--fg); font-variant-numeric: tabular-nums; }",
        ".vol { display: flex; align-items: center; gap: 8px; margin-top: 8px; --mdc-icon-size: 20px; color: var(--dim); }",
        "input.r { flex: 1; min-width: 80px; accent-color: var(--acc); height: 28px; }",
        "input.r:disabled { opacity: 0.4; }",
        ".row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }",
        "button.b { background: none; border: 1px solid var(--line); color: var(--fg); font: inherit; border-radius: var(--igor-radius, 3px); padding: 6px 10px; cursor: pointer; --mdc-icon-size: 18px; display: inline-flex; align-items: center; gap: 6px; }",
        "button.b.on { border-color: var(--acc); color: var(--acc); }",
        "button.b:disabled { opacity: 0.4; cursor: default; }",
        ".dev { margin-top: 8px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var hd = el("div", "hd", card);
      el("div", "sub", hd, this.config.title);
      this.val = el("span", "val", hd, "—");
      var vol = el("div", "vol", card);
      icon(el("span", "", vol), "mdi:volume-high");
      this.range = el("input", "r", vol);
      this.range.type = "range";
      this.range.setAttribute("aria-label", "Volume");
      this.moving = false;
      this.range.addEventListener("input", () => { this.moving = true; this.val.textContent = this.show(Number(this.range.value)); });
      this.range.addEventListener("change", () => {
        this.moving = false;
        var v = Number(this.range.value);
        if (isFinite(v)) this.call("input_number", "set_value", this.config.volume, { value: v });
      });
      var row = el("div", "row", card);
      var b = (cls, ic, text, fn) => { var x = el("button", "b " + cls, row); x.type = "button"; icon(x, ic); el("span", "", x, text); x.addEventListener("click", fn); return x; };
      this.bt = b("bt", "mdi:bluetooth", "Bluetooth", () => this.call("input_boolean", "toggle", this.config.bluetooth, {}));
      this.pair = b("pair", "mdi:headphones", "Appairer", () => this.call("input_button", "press", this.config.pair, {}));
      this.drop = b("drop", "mdi:link-variant-off", "Déconnecter", () => this.call("input_button", "press", this.config.disconnect, {}));
      this.dev = el("div", "dev", card);
    }
    call(domain, service, entity, data) {
      if (!this._hass || !this._hass.states[entity]) return;
      Promise.resolve(this._hass.callService(domain, service, data, { entity_id: entity })).catch(function () { /* the state tells */ });
    }
    show(v) {
      var st = this._hass && this._hass.states[this.config.volume];
      var unit = st && st.attributes.unit_of_measurement ? " " + st.attributes.unit_of_measurement : "";
      return fr(v, 0) + unit;
    }
    update(hass, prev) {
      var c = this.config;
      if (!changed(prev, hass, [c.volume, c.bluetooth, c.pair, c.disconnect, c.device])) return;
      var vs = hass.states[c.volume], v = num(vs);
      var bound = function (x, d) { var n = Number(x); return isFinite(n) && Math.abs(n) <= 1e9 ? n : d; };
      this.range.disabled = v == null;
      if (vs) {
        this.range.min = bound(vs.attributes.min, 0);
        this.range.max = bound(vs.attributes.max, 100);
        this.range.step = bound(vs.attributes.step, 1) || 1;
      }
      if (!this.moving) {
        if (v != null) this.range.value = v;
        this.val.textContent = v == null ? "—" : this.show(v);
      }
      var bt = hass.states[c.bluetooth];
      this.bt.disabled = !bt || bt.state === "unavailable";
      this.bt.classList.toggle("on", !!bt && bt.state === "on");
      this.pair.disabled = !hass.states[c.pair] || hass.states[c.pair].state === "unavailable";
      this.drop.disabled = !hass.states[c.disconnect] || hass.states[c.disconnect].state === "unavailable";
      var d = hass.states[c.device], name = d ? String(d.state || "").trim() : "";
      this.dev.textContent = !name || name === "unknown" || name === "unavailable" ? "Aucun appareil connecté" : "Connecté : " + name;
    }
  }

