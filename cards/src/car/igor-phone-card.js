  // ----- igor-phone-card: the phone on its dock (favourites), or absent (Waze) -----
  //   type: custom:igor-phone-card
  //   present: binary_sensor.phone_in_car
  //   battery: sensor.phone_battery_level
  //   favorites: [ { name: Maman, color: "#5cc28f", service: script.x, data: {…} }, … ]
  //     name_entity: input_text.x        # its name from Home Assistant (Réglages); number: input_text.y — not shown while empty
  //   keypad: app://com.autochips.bluetooth      # the head unit's phone app
  //   destination: input_text.car_dest            # « Vers Waze » takes the trip under way there
  //   waze_notify: notify.mobile_app_headunit
  class IgorPhoneCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 4; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { padding: 12px 14px; }",
        ".top { display: flex; align-items: center; justify-content: space-between; } .tel { font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: #59d0e0; display: flex; align-items: center; gap: 6px; } .tel::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: currentColor; box-shadow: 0 0 6px currentColor; }",
        ".fav { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .fav button.b { flex-direction: row; justify-content: flex-start; gap: 10px; padding: 10px; min-height: 54px; text-transform: none; letter-spacing: .02em; font-size: 15px; color: var(--fg); }",
        ".av { width: 32px; height: 32px; border-radius: 50%; border: 2px solid currentColor; display: grid; place-items: center; font-size: 15px; flex: none; }",
        ".row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; } .row2 button.b { min-height: 44px; flex-direction: row; gap: 8px; --mdc-icon-size: 18px; }",
        ".abs { border: 1px dashed " + CAR_WARN + "; margin: -12px -14px; padding: 12px 14px; } .abs .tel { color: " + CAR_WARN + "; }",
        ".ph { display: flex; gap: 14px; align-items: center; margin: 6px 0 10px; } .pi { width: 40px; height: 66px; border: 2px solid " + CAR_WARN + "; border-radius: 8px; display: grid; place-items: center; color: " + CAR_WARN + "; --mdc-icon-size: 22px; flex: none; }",
        ".ph b { font-weight: 400; font-size: 17px; display: block; } .ph small { color: var(--dim); font-size: 13px; }",
        ":host(.narrow) .ph b { font-size: 14px; } :host(.narrow) .ph small { display: none; } :host(.narrow) .pi { width: 30px; height: 50px; } :host(.narrow) .top { flex-wrap: wrap; gap: 4px; }",
        ":host(.narrow) .fav button.b { font-size: 13px; padding: 8px; gap: 6px; } :host(.narrow) .av { width: 26px; height: 26px; font-size: 13px; }",
        ".wz button.b { min-height: 56px; flex-direction: row; gap: 10px; --mdc-icon-size: 22px; } .wz .go { border-color: #59d0e0; color: #59d0e0; } .wz .go ha-icon { color: #59d0e0; }",
        "[hidden] { display: none !important; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot), c = this.config;
      if (window.ResizeObserver) { this.ro = new ResizeObserver((en) => { var w = en[0] && en[0].contentRect.width; if (w) this.classList.toggle("narrow", w < 360); }); this.ro.observe(this); }
      // On the dock
      this.on = el("div", "", card);
      var t = el("div", "top", this.on); el("div", "h", t, "téléphone"); this.bat = el("div", "tel", t, "sur le socle");
      var fav = el("div", "fav", this.on);
      // A favourite's name and number may live in Home Assistant (`name_entity`,
      // `number`: input_text), set from the Réglages page; one without a number is not shown.
      this.favBtns = [];
      (c.favorites || []).slice(0, 4).forEach((f) => {
        var b = el("button", "b", fav); b.type = "button";
        var av = el("span", "av", b, f.letter || String(f.name || "?")[0].toUpperCase()); av.style.color = f.color || CAR_BLUE;
        var nm = el("span", "", b, f.name || "");
        this.favBtns.push({ f: f, b: b, av: av, nm: nm });
        b.addEventListener("click", () => { if (f.service && this._hass) { var p = String(f.service).split("."); this._hass.callService(p[0], p[1], f.data || {}); } });
      });
      this.favHint = el("div", "", this.on, "Ajoutez vos favoris dans Réglages (nom et numéro)"); this.favHint.hidden = true;
      this.favHint.style.cssText = "font-size:12px;color:var(--dim);padding:8px 2px";
      var r2 = el("div", "row2", this.on);
      var kb = el("button", "b", r2); kb.type = "button"; icon(kb, "mdi:dialpad"); el("span", "", kb, "clavier");
      kb.addEventListener("click", () => haAction(this, { action: "url", url_path: c.keypad || "app://com.autochips.bluetooth" }));
      var rc = el("button", "b", r2); rc.type = "button"; icon(rc, "mdi:history"); el("span", "", rc, "derniers appels");
      rc.addEventListener("click", () => haAction(this, { action: "url", url_path: c.recents || c.keypad || "app://com.autochips.bluetooth" }));
      // Absent
      this.off = el("div", "abs", card);
      var t2 = el("div", "top", this.off); el("div", "h", t2, "téléphone"); el("div", "tel", t2, "absent");
      var ph = el("div", "ph", this.off); icon(el("div", "pi", ph), "mdi:cellphone-arrow-down");
      var tx = el("div", "", ph); el("b", "", tx, "Posez le téléphone sur le socle"); el("small", "", tx, "pour la carte et le guidage · sinon, Waze");
      // No phone, no destination chosen here: Waze is simply opened.
      var wz = el("div", "wz", this.off);
      var ow = el("button", "b go", wz); ow.type = "button"; ow.style.width = "100%"; icon(ow, "mdi:waze"); el("span", "", ow, "ouvrir waze");
      ow.addEventListener("click", () => haAction(this, { action: "url", url_path: "app://com.waze" }));
    }
    update() {
      var h = this._hass, c = this.config;
      if (!h || !this.on) return;
      (this.favBtns || []).forEach((x) => {
        var val = (id) => { var e = id && h.states[id], v = e ? String(e.state || "").trim() : ""; return /^(unknown|unavailable)$/.test(v) ? "" : v; };
        var name = x.f.name_entity ? val(x.f.name_entity) || x.f.name || "" : x.f.name || "";
        x.b.hidden = !!x.f.number && !val(x.f.number);
        if (x.nm.textContent !== name) { x.nm.textContent = name; x.av.textContent = x.f.letter || (name[0] || "?").toUpperCase(); }
      });
      if (this.favHint) this.favHint.hidden = (this.favBtns || []).some((x) => !x.b.hidden);
      // Three states: on the dock (map and guidance), in the car (Bluetooth,
      // `nearby`: calls and messages, no map), away.
      var p = c.present && h.states[c.present], here = !p || p.state === "on";
      var nb = c.nearby && h.states[c.nearby], near = !here && !!nb && nb.state === "on";
      this.on.hidden = !(here || near); this.off.hidden = here || near;
      this.on.style.cssText = near ? "border:1px dashed " + CAR_BLUE + ";margin:-12px -14px;padding:12px 14px" : "";
      if (!this.hint) { this.hint = el("div", "", this.on); this.hint.style.cssText = "font-size:12px;color:var(--dim);margin-top:8px"; }
      this.hint.hidden = !near; this.hint.textContent = "⇣ posez-le sur le socle pour la carte et le guidage";
      var b = c.battery && h.states[c.battery], pct = b ? parseFloat(b.state) : NaN;
      this.bat.textContent = (near ? "dans la voiture" : "sur le socle") + (isFinite(pct) ? " · " + Math.round(pct) + " %" : "");
      this.bat.style.color = isFinite(pct) && pct < 15 ? CAR_WARN : near ? CAR_BLUE : "";
    }
  }

