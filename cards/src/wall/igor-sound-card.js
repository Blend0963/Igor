  // ----- igor-sound-card: the house's sound, its volume and its Bluetooth -----
  //   type: custom:igor-sound-card
  //   title: Son du salon                                  # all optional, these are the defaults
  //   volume: input_number.volume_tele                     # the TV's volume (the sound machine follows it)
  //   bluetooth: input_boolean.bluetooth                   # Bluetooth on or off
  //   pair: input_button.bluetooth_appairer                # look for a headset and pair it
  //   disconnect: input_button.bluetooth_deconnecter       # let go of the connected one
  //   device: input_text.bluetooth_appareil                # the one connected, as a text
  // On Igor's site (`hass.igorSite`), the card first asks the site for the house's sound (/son, the sound
  // machine's own API): the general volume and mute, the TV's volume, Bluetooth; read again every 5 s while
  // it is shown. When the site does not offer it (an old site, a role without `son`, the sound not set up),
  // it keeps the old way through Home Assistant's entities above. In Home Assistant, only the old way.
  // A volume is sent when the slider is let go, never while it moves.
  var SOUND_DEFAULTS = {
    volume: "input_number.volume_tele",
    bluetooth: "input_boolean.bluetooth",
    pair: "input_button.bluetooth_appairer",
    disconnect: "input_button.bluetooth_deconnecter",
    device: "input_text.bluetooth_appareil",
  };
  var SOUND_DOMAINS = { volume: "input_number", bluetooth: "input_boolean", pair: "input_button", disconnect: "input_button", device: "input_text" };
  var SOUND_EVERY_MS = 5000;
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
        ".vol[hidden] { display: none; }",
        ".lbl { min-width: 54px; font-size: calc(12px * var(--igor-zoom, 1)); }",
        ".lbl:empty { display: none; }",
        "input.r { flex: 1; min-width: 80px; accent-color: var(--acc); height: 28px; }",
        "input.r:disabled { opacity: 0.4; }",
        ".row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }",
        "button.b { background: none; border: 1px solid var(--line); color: var(--fg); font: inherit; border-radius: var(--igor-radius, 3px); padding: 6px 10px; cursor: pointer; --mdc-icon-size: 18px; display: inline-flex; align-items: center; gap: 6px; }",
        "button.b.on { border-color: var(--acc); color: var(--acc); }",
        "button.b:disabled { opacity: 0.4; cursor: default; }",
        "button.b[hidden] { display: none; }",
        ".dev { margin-top: 8px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var hd = el("div", "hd", card);
      el("div", "sub", hd, this.config.title);
      this.val = el("span", "val", hd, "—");
      // The TV's volume: Home Assistant's input_number, or the site's « tele ».
      var vol = el("div", "vol", card);
      icon(el("span", "", vol), "mdi:volume-high");
      this.volLbl = el("span", "lbl", vol, "");
      this.range = this.slider(vol, "Volume", "tele");
      this.volRow = vol;
      // The general volume (the site's /son only), put above the TV's when the site answers.
      var gen = el("div", "vol", card);
      gen.hidden = true;
      icon(el("span", "", gen), "mdi:speaker");
      el("span", "lbl", gen, "Maison");
      this.gen = this.slider(gen, "Volume de la maison", "general");
      this.mute = el("button", "b", gen);
      this.mute.type = "button";
      icon(this.mute, "mdi:volume-off");
      el("span", "", this.mute, "Muet");
      this.mute.addEventListener("click", () => { if (this.son) this.send("muet", { muet: !this.son.general.muet }); });
      this.genRow = gen;
      var row = el("div", "row", card);
      var b = (cls, ic, text, fn) => { var x = el("button", "b " + cls, row); x.type = "button"; icon(x, ic); el("span", "", x, text); x.addEventListener("click", fn); return x; };
      this.bt = b("bt", "mdi:bluetooth", "Bluetooth", () => (this.son ? this.send("bluetooth", { action: this.son.bluetooth.actif ? "eteindre" : "allumer" }) : this.call("input_boolean", "toggle", this.config.bluetooth, {})));
      this.pair = b("pair", "mdi:headphones", "Appairer", () => (this.son ? this.send("bluetooth", { action: "appairer" }) : this.call("input_button", "press", this.config.pair, {})));
      this.drop = b("drop", "mdi:link-variant-off", "Déconnecter", () => (this.son ? this.send("bluetooth", { action: "deconnecter" }) : this.call("input_button", "press", this.config.disconnect, {})));
      this.dev = el("div", "dev", card);
    }
    slider(parent, label, cible) {
      var r = el("input", "r", parent);
      r.type = "range";
      r.min = 0; r.max = 100; r.step = 1;
      r.setAttribute("aria-label", label);
      r.addEventListener("input", () => { r.moving = true; if (cible === "general" || !this.son) this.val.textContent = this.show(Number(r.value)); });
      r.addEventListener("change", () => {
        r.moving = false;
        var v = Number(r.value);
        if (!isFinite(v)) return;
        if (this.son) this.send("volume", { cible: cible, volume: Math.round(v) });
        else if (cible === "tele") this.call("input_number", "set_value", this.config.volume, { value: v });
      });
      return r;
    }
    connectedCallback() {
      super.connectedCallback();
      if (this.sonAsked && !this.sonOff) this.startSon();
    }
    disconnectedCallback() { this.stopSon(); }
    startSon() {
      this.stopSon();
      this.timer = setInterval(() => { if (!document.hidden) this.readSon(); }, SOUND_EVERY_MS);
    }
    stopSon() { if (this.timer) { clearInterval(this.timer); this.timer = null; } }
    // The site's /son: the first answer decides; an old site or a role without it keeps Home Assistant's way.
    readSon() {
      var h = this._hass;
      if (!h || !h.callApi || this.sonOff) return;
      Promise.resolve(h.callApi("GET", "igor/son")).then((e) => this.drawSon(e)).catch(() => {
        if (this.son) { this.dev.textContent = "Son de la maison injoignable"; return; }
        this.sonOff = true;
        this.stopSon();
        this.update(this._hass, null);
      });
    }
    send(what, body) {
      var h = this._hass;
      if (!h || !h.callApi) return;
      Promise.resolve(h.callApi("POST", "igor/son/" + what, body)).then((e) => this.drawSon(e)).catch(() => {
        this.dev.textContent = "Le réglage n'est pas passé";
        this.readSon();
      });
    }
    drawSon(e) {
      if (!e || !e.general || !e.tele || !e.bluetooth) throw new Error("son illisible");
      var first = !this.son;
      this.son = e;
      if (this.genRow.hidden) { this.genRow.hidden = false; this.volRow.parentNode.insertBefore(this.genRow, this.volRow); }
      this.volLbl.textContent = "Télé";
      var tele = typeof e.tele.volume === "number" ? e.tele.volume : null;
      this.volRow.hidden = tele == null;
      this.range.disabled = tele == null;
      this.range.min = 0; this.range.max = 100; this.range.step = 1;
      if (!this.gen.moving) {
        this.gen.value = e.general.volume;
        this.val.textContent = (e.general.muet ? "Muet · " : "") + fr(e.general.volume, 0) + " %";
      }
      if (!this.range.moving && tele != null) this.range.value = tele;
      this.mute.classList.toggle("on", !!e.general.muet);
      this.mute.setAttribute("aria-pressed", e.general.muet ? "true" : "false");
      this.bt.disabled = false;
      this.bt.classList.toggle("on", !!e.bluetooth.actif);
      this.pair.disabled = !e.bluetooth.actif;
      this.drop.disabled = !e.bluetooth.appareil;
      var sortie = e.general.sortie === "casque" ? " · casque" : "";
      this.dev.textContent = e.bluetooth.appareil ? "Connecté : " + e.bluetooth.appareil + sortie : "Aucun appareil connecté" + sortie;
      if (first && this.isConnected) this.startSon();
    }
    call(domain, service, entity, data) {
      if (!this._hass || !this._hass.states[entity]) return;
      Promise.resolve(this._hass.callService(domain, service, data, { entity_id: entity })).catch(function () { /* the state tells */ });
    }
    show(v) {
      if (this.son) return fr(v, 0) + " %";
      var st = this._hass && this._hass.states[this.config.volume];
      var unit = st && st.attributes.unit_of_measurement ? " " + st.attributes.unit_of_measurement : "";
      return fr(v, 0) + unit;
    }
    update(hass, prev) {
      if (hass && hass.igorSite && !this.sonAsked) {
        this.sonAsked = true;
        this.readSon();
      }
      if (this.son) return;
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
      if (!this.range.moving) {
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
