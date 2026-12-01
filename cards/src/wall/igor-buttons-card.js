  // ----- igor-buttons-card: a row of small buttons (size: big for a phone) -----
  //   type: custom:igor-buttons-card
  //   buttons:
  //     - { icon: mdi:monitor, name: PC, service: nives.screen, data: { action: pc } }
  //     - { icon: mdi:cog, name: Réglages, navigate: /config }    # a page of Home Assistant
  //     - { icon: mdi:menu, name: Menu, menu: true }               # Home Assistant's sidebar
  //     - { icon: mdi:bow-tie, name: Igor, journal: true }         # Igor's conversations, over the page
  //     - { icon: mdi:pencil, name: Modifier, edit: true }          # this dashboard in edit mode (administrators)
  //     - { icon: mdi:bank, name: Ma banque, dashboard: Ma banque }  # another dashboard by its sidebar name (view: its page)
  //     - icon: mdi:gas-station                  # a few numbers asked first, then the action
  //       name: Plein fait
  //       form:
  //         title: Plein
  //         total: €                             # « total » = the fields multiplied, in that unit
  //         fields:
  //           - { entity: input_number.fuel_litres, name: Litres, unit: L }
  //           - { entity: input_number.fuel_price, name: Prix du litre, unit: €/L }
  //       service: script.fuel_done              # or tap_action
  //   `from: sensor.odometer` fills a field with that sensor's value when the
  //   form opens (corrected by hand if needed).
  //   A field may also carry `key:` — its value then goes to the service as
  //   that field (a script's fields: km, litres, prix_litre), with or without
  //   an entity to save it in — and `in_total: false` to stay out of the
  //   total (the odometer is not multiplied by the price). A form without
  //   fields is a confirmation (« Vidange faite ? » → Valider).
  //   select: { entity: input_select.x, option: Vidange } picks that option
  //   before the service runs (one button per kind of servicing, one script).
  class IgorButtonsCard extends IgorCard {
    setConfig(config) {
      if (!config || !Array.isArray(config.buttons) || !config.buttons.length) throw new Error("igor-buttons-card: buttons est requis");
      this.config = config;
    }
    getCardSize() { return 1; }
    update(hass) {
      var admin = isAdmin(hass);
      this.shadowRoot.querySelectorAll("button[data-edit]").forEach(function (b) { b.hidden = !admin; });
    }
    build() {
      // size: big: buttons to touch on a phone, like the giant tiles (a large
      // icon, the name under it), three a row unless `columns` says.
      var big = this.config.size === "big";
      this.style(".row { display: grid; gap: 5px; }\nbutton { background: var(--card); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); color: var(--dim); font-family: inherit; font-size: calc(10.5px * var(--igor-zoom, 1)); padding: 6px 2px 5px; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 2px; --mdc-icon-size: 18px; min-width: 0; }\nbutton ha-icon { color: var(--fg); }\nbutton span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }\nbutton.done { border-color: var(--acc); }\nbutton:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }\n:host { display: block; }" + (big ? "\n" + "button.big { min-height: 92px; justify-content: center; gap: 10px; padding: 12px 4px; --mdc-icon-size: 34px; font-size: calc(11px * var(--igor-zoom, 1)); letter-spacing: calc(0.04em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); border-radius: var(--igor-radius, 3px); }\nbutton.big span { white-space: normal; overflow-wrap: break-word; hyphens: auto; line-height: 1.2; text-align: center; }\nbutton.big:active { transform: scale(0.98); }\n.row.big { gap: 10px; }" : "") + "\n.eye { width: 22px; height: 22px; display: block; }\nbutton.big .eye { width: 34px; height: 34px; }\nbutton small { color: var(--faint); font-size: calc(10px * var(--igor-zoom, 1)); letter-spacing: calc(0.04em * var(--igor-track, 1)); text-transform: none; }\n.row.tall, .row.tall button { height: 100%; }\nbutton.big.hero .eye { width: 64px; height: 64px; }\nbutton.big.wide { flex-direction: row; justify-content: flex-start; min-height: 64px; padding: 10px 20px; gap: 16px; text-align: left; }\nbutton.big.wide span { text-align: left; font-size: calc(13px * var(--igor-zoom, 1)); color: var(--fg); white-space: nowrap; flex: none; }\nbutton.big.wide small { flex: 1; min-width: 0; text-align: right; font-size: calc(11px * var(--igor-zoom, 1)); }\nbutton.colored { border-color: var(--bc); } button.colored ha-icon, button.colored span { color: var(--bc); }\nbutton.big.hero span { font-size: calc(15px * var(--igor-zoom, 1)); letter-spacing: calc(0.14em * var(--igor-track, 1)); color: var(--fg); }");
      var row = el("div", "row" + (big ? " big" : "") + (this.config.fill ? " tall" : ""), this.shadowRoot);
      if (this.config.fill) row.style.gridAutoRows = "1fr";
      var cols = Number(this.config.columns) || (big ? Math.min(3, this.config.buttons.length) : this.config.buttons.length);
      row.style.gridTemplateColumns = "repeat(" + cols + ", minmax(0, 1fr))";
      this.config.buttons.forEach((b) => {
        // A lone big button (not `fill`) lies flat: a band across the screen.
        var wide = big && cols === 1 && !b.hero && !this.config.fill;
        var btn = el("button", (big ? "big" : "") + (b.hero ? " hero" : "") + (wide ? " wide" : "") + (b.color ? " colored" : ""), row);
        if (b.color) btn.style.setProperty("--bc", String(b.color));
        btn.type = "button";
        // eye: true: Igor's eye instead of an icon.
        if (b.eye) { var ey = el("span", "eye", btn); ey.innerHTML = EYE; }
        else icon(btn, b.icon || "mdi:gesture-tap");
        el("span", "", btn, b.name || "");
        if (b.secondary) el("small", "", btn, b.secondary);
        if (b.edit) { btn.dataset.edit = "1"; btn.hidden = !isAdmin(this._hass); }
        btn.addEventListener("click", () => {
          // form: the numbers asked first (each saved in its input_number), then the action.
          if (b.form && !btn._formOk) { this.openForm(b, btn); return; }
          btn._formOk = false;
          var sent = btn._formData || {};
          btn._formData = null;
          // tap_action: any Home Assistant action (url: app://…, assist…).
          if (b.tap_action) { haAction(this, b.form ? Object.assign({}, b.tap_action, { confirmation: undefined }) : b.tap_action); return; }
          if (b.edit) { editDashboard(this, this._hass); return; }
          if (b.journal) { window.dispatchEvent(new CustomEvent("ll-custom", { detail: { igor_journal: true } })); return; }
          if (b.dashboard) { openDashboard(this, this._hass, b.dashboard, b.view); return; }
          if (b.navigate) { navigate(String(b.navigate)); return; }
          if (b.menu) { this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true })); return; }
          if (!this._hass) return;
          var data = Object.keys(sent).length ? Object.assign({}, b.data || {}, sent) : b.data;
          var pick = b.select && b.select.entity ? this._hass.callService(String(b.select.entity).split(".")[0] === "select" ? "select" : "input_select", "select_option", { entity_id: b.select.entity, option: b.select.option }).catch(() => null) : Promise.resolve();  // an option missing from the list must not block the action
          pick.then(() => service(this._hass, b.service, data, b.target)).then(() => {
            btn.classList.add("done");
            setTimeout(() => btn.classList.remove("done"), 800);
          }).catch((e) => { btn.title = String(e && e.message || e); });
        });
      });
    }
    // The form over the page: one line per number, filled with what was entered
    // last time (the entity's value, or this screen's memory when the entity
    // was reset to 0 after use), « Valider » saves them and runs the action.
    openForm(b, btn) {
      var f = b.form || {}, hass = this._hass;
      if (!hass) return;
      if (!this.formCss) {
        this.formCss = true;
        el("style", "", this.shadowRoot, [
          ".fov { position: fixed; inset: 0; z-index: 2147482995; background: rgba(7,8,10,0.82); display: flex; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box; }",
          ".fbox { width: min(460px, 100%); background: var(--bg); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 18px; display: grid; gap: 14px; color: var(--fg); box-shadow: 0 10px 40px rgba(0,0,0,0.6); }",
          ".fbox h4 { margin: 0; font-size: calc(13px * var(--igor-zoom, 1)); font-weight: 500; letter-spacing: calc(0.14em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); color: var(--dim); display: flex; align-items: center; gap: 10px; --mdc-icon-size: 22px; } .fbox h4 ha-icon { color: var(--acc); }",
          ".fl { display: grid; gap: 6px; } .fl span { color: var(--dim); font-size: calc(12px * var(--igor-zoom, 1)); letter-spacing: calc(0.06em * var(--igor-track, 1)); }",
          ".fin { display: flex; align-items: center; border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); background: var(--card); } .fin:focus-within { border-color: var(--acc); }",
          ".fin input { flex: 1; min-width: 0; background: none; border: 0; color: var(--fg); font: inherit; font-size: calc(26px * var(--igor-zoom, 1)); padding: 12px 14px; font-variant-numeric: tabular-nums; outline: none; }",
          ".fin u { text-decoration: none; color: var(--dim); padding: 0 14px; font-size: calc(15px * var(--igor-zoom, 1)); }",
          ".ftot { color: var(--dim); font-size: calc(14px * var(--igor-zoom, 1)); } .ftot b { color: var(--fg); font-size: calc(20px * var(--igor-zoom, 1)); font-weight: 500; margin-left: 6px; }",
          ".ferr { color: var(--bad); font-size: calc(13px * var(--igor-zoom, 1)); min-height: 1em; }",
          ".fbtns { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }",
          ".fbtns button { min-height: 56px; border-radius: var(--igor-radius, 3px); border: 1px solid var(--line); background: var(--card); color: var(--fg); font: inherit; font-size: calc(14px * var(--igor-zoom, 1)); letter-spacing: calc(0.08em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 10px; --mdc-icon-size: 22px; }",
          ".fbtns button.ok { border-color: var(--acc); color: var(--acc); }"
        ].join("\n"));
      }
      var ov = el("div", "fov", this.shadowRoot);
      var box = el("div", "fbox", ov);
      var h = el("h4", "", box); icon(h, b.icon || "mdi:form-textbox"); el("span", "", h, f.title || b.name || "");
      var mem = function (id) { try { return window.localStorage.getItem("igor-form:" + id); } catch (e) { return null; } };
      var inputs = (f.fields || []).map((fd) => {
        var st = fd.entity && hass.states[fd.entity], a = (st && st.attributes) || {};
        var cur = st ? parseFloat(st.state) : NaN;
        // from: a sensor that gives the starting value (the odometer for a
        // servicing): its value now, corrected by hand if needed.
        var fromSt = fd.from && hass.states[fd.from], fromV = fromSt ? parseFloat(fromSt.state) : NaN;
        var start = !isNaN(fromV) ? Math.round(fromV * 10) / 10 : !isNaN(cur) && cur > 0 ? cur : parseFloat(mem(fd.entity || "key:" + fd.key));
        var lab = el("label", "fl", box);
        el("span", "", lab, fd.name || a.friendly_name || fd.entity || fd.key);
        var wrap = el("div", "fin", lab);
        var inp = el("input", "", wrap);
        // type: date — a calendar, today by default (a servicing done on a given day).
        if (fd.type === "date") {
          inp.type = "date"; var td = new Date();
          inp.value = td.getFullYear() + "-" + String(td.getMonth() + 1).padStart(2, "0") + "-" + String(td.getDate()).padStart(2, "0");
          inp.max = inp.value; inp.style.fontSize = "22px"; inp.style.colorScheme = "dark";
        } else {
        inp.type = "text"; inp.inputMode = "decimal"; inp.autocomplete = "off";
        inp.value = isNaN(start) ? "" : String(start).replace(".", ",");
        }
        el("u", "", wrap, fd.unit || a.unit_of_measurement || "");
        return { fd: fd, inp: inp, min: a.min != null ? Number(a.min) : null, max: a.max != null ? Number(a.max) : null };
      });
      var num = (x) => parseFloat(String(x.inp.value).replace(/\s/g, "").replace(",", "."));
      var tot = f.total ? el("div", "ftot", box) : null;
      var showTot = () => {
        if (!tot) return;
        var v = inputs.filter((x) => x.fd.in_total !== false).reduce((acc, x) => acc * num(x), 1);
        tot.innerHTML = ""; tot.appendChild(document.createTextNode("total"));
        el("b", "", tot, isNaN(v) ? "—" : fr(v, 2) + " " + (f.total === true ? "" : f.total));
      };
      inputs.forEach((x) => x.inp.addEventListener("input", showTot));
      showTot();
      var err = el("div", "ferr", box);
      var bt = el("div", "fbtns", box);
      var no = el("button", "", bt); no.type = "button"; icon(no, "mdi:close"); el("span", "", no, "Annuler");
      var ok = el("button", "ok", bt); ok.type = "button"; icon(ok, "mdi:check"); el("span", "", ok, "Valider");
      var close = () => ov.remove();
      no.addEventListener("click", close);
      ov.addEventListener("click", (ev) => { if (ev.target === ov) close(); });
      ok.addEventListener("click", async () => {
        for (var i = 0; i < inputs.length; i++) {
          var x = inputs[i], v = num(x);
          if (x.fd.type === "date") {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(x.inp.value)) { err.textContent = (x.fd.name || "date") + " : une date."; x.inp.focus(); return; }
            continue;
          }
          if (isNaN(v) || v <= 0 || (x.min != null && v < x.min) || (x.max != null && v > x.max)) {
            err.textContent = (x.fd.name || "valeur") + " : un nombre" + (x.max != null ? " entre " + fr(Math.max(x.min || 0, 0), 2) + " et " + fr(x.max, 2) : "") + ".";
            x.inp.focus();
            return;
          }
        }
        ok.disabled = true;
        var sent = {};
        try {
          for (var j = 0; j < inputs.length; j++) {
            var y = inputs[j], val = y.fd.type === "date" ? y.inp.value : num(y);
            if (y.fd.key) sent[y.fd.key] = val;
            try { window.localStorage.setItem("igor-form:" + (y.fd.entity || "key:" + y.fd.key), String(val)); } catch (e) { /* no storage */ }
            if (!y.fd.entity) continue;
            var dom = String(y.fd.entity).split(".")[0];
            await hass.callService(dom === "input_text" ? "input_text" : dom === "number" ? "number" : "input_number", "set_value", { entity_id: y.fd.entity, value: dom === "input_text" ? String(val) : val });
          }
        } catch (e) { err.textContent = "Enregistrement impossible : " + (e && e.message || e); ok.disabled = false; return; }
        close();
        btn._formOk = true;
        btn._formData = sent;
        btn.click();
      });
      setTimeout(() => { if (inputs[0]) { inputs[0].inp.focus(); if (inputs[0].fd.type !== "date") inputs[0].inp.select(); } }, 50);
    }
  }

