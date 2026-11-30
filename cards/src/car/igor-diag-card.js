  // ----- igor-diag-card: the engine's health on one page -----
  //   type: custom:igor-diag-card
  //   lamp: binary_sensor.car_check_engine
  //   codes: sensor.car_dtc_count              # attribute codes: [ { code, description } ]
  //   pending: sensor.car_dtc_pending          # same, the codes not confirmed yet
  //   distance: sensor.car_distance_mil        # km driven with the lamp on
  //   monitors: sensor.car_readiness           # attribute tests: [ { name, complete } ]
  //   battery: sensor.car_battery
  //   coolant: sensor.car_coolant
  //   turbo: sensor.car_boost
  //   online: binary_sensor.car_online
  //   running: binary_sensor.car_engine_running
  //   clear: input_button.car_clear_codes      # « Effacer »
  //   agent: conversation.igor                 # who explains the code (« Demander à Igor », and once by itself per new code)
  //   ignored: input_text.car_dtc_ignored      # codes known and ignored (« P1351;P0123 »): small, apart, never the engine in red
  class IgorDiagCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 8; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { padding: 0; background: none; border: 0; display: grid; gap: 10px; grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.25fr) minmax(150px, 0.42fr); grid-template-rows: auto minmax(0, 1fr) auto; }",
        ".box { background: var(--card); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 10px 12px; min-height: 0; overflow: hidden; }",
        ".hero { grid-column: 1 / 3; display: flex; align-items: center; gap: 16px; }",
        ".hero .bil { font-size: 40px; line-height: 1; font-variant-numeric: tabular-nums; } .hero b { display: block; font-weight: 400; font-size: 18px; } .hero span { font-size: 12px; color: var(--dim); }",
        ".sys { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 6px 0; border-bottom: 1px solid var(--line); }",
        ".sys:last-child { border: 0; } .sys i { width: 11px; height: 11px; border-radius: 50%; }",
        ".sys b { display: block; font-weight: 400; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .sys small { display: block; font-size: 11px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".sys em { font-style: normal; font-size: 10.5px; letter-spacing: 0.12em; text-transform: uppercase; }",
        // The codes scroll inside their own box (the page does not move).
        ".code { overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y; } .k { font-size: 52px; line-height: 1; font-variant-numeric: tabular-nums; } .sev { display: inline-block; border: 1px solid currentColor; padding: 2px 8px; font-size: 10.5px; letter-spacing: 0.16em; margin-left: 10px; vertical-align: middle; text-transform: uppercase; }",
        ".desc { font-size: 17px; margin-top: 6px; } .when { font-size: 11.5px; color: var(--dim); margin-top: 3px; }",
        ".igor { border-left: 3px solid var(--igor-signal, #e5323b); padding: 8px 12px; background: rgba(0,0,0,0.18); font-size: 13.5px; line-height: 1.5; margin-top: 10px; white-space: pre-wrap; }",
        ".igor b { display: block; font-weight: 400; font-size: 10.5px; letter-spacing: 0.2em; color: var(--dim); margin-bottom: 3px; }",
        ".none { color: " + CAR_OK + "; font-size: 20px; margin-top: 8px; }",
        ".pills { grid-column: 1 / 3; display: grid; grid-template-columns: repeat(auto-fit, minmax(80px, 1fr)); gap: 6px; }",
        ".pills div { border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 6px 2px; text-align: center; font-size: 11px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; background: var(--card); }",
        ".acts { grid-column: 3; grid-row: 1 / 4; display: flex; flex-direction: column; gap: 8px; } .acts button.b { flex: 1; }",
        "button.clr { border-color: var(--bad); color: var(--bad); } button.clr ha-icon { color: var(--bad); }",
        ".cbtn { min-height: 38px; padding: 0 12px; border: 1px solid var(--line); background: none; color: var(--dim); font: inherit; font-size: 11px; letter-spacing: .12em; text-transform: uppercase; cursor: pointer; }",
        ".other { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 8px 0; border-top: 1px solid var(--line); cursor: pointer; } .other b { font-weight: 400; font-size: 20px; } .other span { font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".arch { margin-top: 12px; border: 1px dashed var(--line); padding: 8px 10px; } .arch .h::before { background: var(--dim); }",
        ".arch .r { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 6px 0; border-top: 1px solid var(--line); } .arch .r b { font-weight: 400; font-size: 15px; color: var(--dim); } .arch .r span { font-size: 11.5px; color: var(--dim); line-height: 1.35; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      this.hero = el("div", "box hero", card);
      this.sysBox = el("div", "box", card);
      this.codeBox = el("div", "box code", card);
      this.pills = el("div", "pills", card);
      var acts = el("div", "acts", card);
      var mk = (cls, ic, label, sub, fn) => { var b = el("button", "b " + cls, acts); b.type = "button"; icon(b, ic); el("span", "", b, label); if (sub) el("small", "", b, sub); b.addEventListener("click", fn); return b; };
      if (this.config.clear) mk("clr", "mdi:broom", "Effacer", "contact mis, moteur arrêté", () => {
        if (!window.confirm("Effacer les codes défaut ? Le voyant se rallumera si le défaut persiste.")) return;
        this._hass.callService("input_button", "press", {}, { entity_id: this.config.clear });
      });
      mk("", "mdi:refresh", "Relire", "", () => {
        var ids = [this.config.codes, this.config.pending, this.config.monitors, this.config.lamp].filter(Boolean);
        if (ids.length) this._hass.callService("homeassistant", "update_entity", {}, { entity_id: ids }).catch(() => {});
      });
      mk("", "mdi:robot-outline", "Demander à Igor", "", () => this.ask(true));
    }
    codeList(hass, id) {
      var st = id && hass.states[id], l = st && st.attributes && st.attributes.codes;
      return Array.isArray(l) ? l.filter((c) => c && c.code) : [];
    }
    systems(hass) {
      var c = this.config, out = [];
      var on = (id) => id && hass.states[id] && hass.states[id].state === "on";
      var lamp = c.lamp && hass.states[c.lamp];
      if (lamp) {
        var km = numOf(hass, c.distance);
        out.push(on(c.lamp) ? ["bad", "Voyant moteur", "ALLUMÉ" + (km ? " · " + fr(km, 1) + " km" : ""), "allumé"] : ["ok", "Voyant moteur", "éteint" + (km != null ? " · " + fr(km, 1) + " km voyant allumé" : ""), "ok"]);
      }
      var ign = this.ignoredSet(hass), conf0 = this.codeList(hass, c.codes), pend0 = this.codeList(hass, c.pending);
      var conf = conf0.filter((x) => !ign[x.code]), pend = pend0.filter((x) => !ign[x.code]);
      var nIgn = conf0.concat(pend0).filter((x) => ign[x.code]).map((x) => x.code).filter((v, i, a) => a.indexOf(v) === i).length;
      var igTxt = nIgn ? " · " + nIgn + " ignoré" + (nIgn > 1 ? "s" : "") : "";
      if (c.codes || c.pending) {
        out.push(conf.length ? ["bad", "Codes défaut", conf.map((x) => x.code).join(", ") + " confirmé" + (conf.length > 1 ? "s" : "") + igTxt, "défaut"]
          : pend.length ? ["warn", "Codes défaut", pend.map((x) => x.code).join(", ") + " en attente" + igTxt, "surveiller"] : ["ok", "Codes défaut", (nIgn ? "aucun nouveau" : "aucun") + igTxt, "ok"]);
      }
      var bat = numOf(hass, c.battery);
      if (bat != null) {
        var run = c.running ? on(c.running) : bat > 13;
        var lvl = run ? (bat < 13.2 ? "warn" : bat > 15 ? "bad" : "ok") : (bat < 11.8 ? "bad" : bat < 12.4 ? "warn" : "ok");
        out.push([lvl, "Batterie / charge", fr(bat, 1) + " V " + (run ? "moteur tournant" : "au repos"), lvl === "ok" ? "ok" : lvl === "bad" ? "faible" : "surveiller"]);
      }
      var cool = numOf(hass, c.coolant);
      if (cool != null) { var cl = cool > 110 ? "bad" : cool > 100 ? "warn" : "ok"; out.push([cl, "Refroidissement", fr(cool, 0) + " °C" + (cool < 60 ? " · moteur froid" : ""), cl === "ok" ? "ok" : "chaud"]); }
      var mon = c.monitors && hass.states[c.monitors], tests = mon && Array.isArray(mon.attributes.tests) ? mon.attributes.tests : null;
      if (tests && tests.length) {
        var done = tests.filter((t) => t.complete).length, left = tests.filter((t) => !t.complete).map((t) => t.name);
        out.push([done === tests.length ? "ok" : "warn", "Antipollution", done + "/" + tests.length + " prêts" + (left.length ? " · " + left.join(", ") : ""), done === tests.length ? "ok" : "en cours"]);
      }
      var tb = numOf(hass, c.turbo);
      if (tb != null) { var tl = tb > 1.7 ? "bad" : "ok"; out.push([tl, "Turbo / admission", fr(tb, 2) + " bar", tl === "ok" ? "ok" : "élevé"]); }
      if (c.online) out.push(on(c.online) ? ["ok", "Liaison OBD", "en ligne", "ok"] : ["warn", "Liaison OBD", "hors ligne · dernières valeurs", "hors ligne"]);
      return out;
    }
    // The codes known and ignored: « P1351;P0123 » (each with the day, « P1351@25/11 »).
    ignoredSet(hass) {
      var st = this.config.ignored && hass.states[this.config.ignored], out = {};
      String(st && !/^(unknown|unavailable)$/.test(st.state) ? st.state : "").split(/[;,\s]+/).filter(Boolean).forEach((x) => { var p = x.split("@"); out[p[0].toUpperCase()] = p[1] || ""; });
      return out;
    }
    setIgnored(code, on) {
      var h = this._hass, id = this.config.ignored;
      if (!h || !id) return;
      var cur = this.ignoredSet(h), d = new Date();
      if (on) cur[code] = pad(d.getDate()) + "/" + pad(d.getMonth() + 1); else delete cur[code];
      var v = Object.keys(cur).map((k) => k + (cur[k] ? "@" + cur[k] : "")).join(";").slice(0, 250);
      h.callService("input_text", "set_value", { entity_id: id, value: v }).catch(() => {});
    }
    update(hass) {
      var c = this.config;
      var ids = [c.lamp, c.codes, c.pending, c.distance, c.monitors, c.battery, c.coolant, c.turbo, c.online, c.running, c.ignored];
      var key = ids.map((id) => id && hass.states[id] ? hass.states[id].state + (hass.states[id].attributes.codes || hass.states[id].attributes.tests ? JSON.stringify(hass.states[id].attributes.codes || hass.states[id].attributes.tests) : "") : "").join("|");
      key += "|" + (this.pick || "");
      if (key === this.key) return;
      this.key = key;
      var sys = this.systems(hass), col = { ok: CAR_OK, warn: CAR_WARN, bad: CAR_BAD };
      var okN = sys.filter((s) => s[0] === "ok").length, worst = sys.some((s) => s[0] === "bad") ? "bad" : sys.some((s) => s[0] === "warn") ? "warn" : "ok";
      this.hero.innerHTML = "";
      this.hero.style.borderColor = worst === "ok" ? "" : col[worst];
      var bil = el("div", "bil", this.hero, sys.length ? okN + "/" + sys.length : "—"); bil.style.color = col[worst];
      var ht = el("div", "", this.hero);
      var bad = sys.filter((s) => s[0] !== "ok").length;
      el("b", "", ht, worst === "bad" ? "Défaut moteur · à faire contrôler" : bad ? "Moteur sain · " + bad + " point" + (bad > 1 ? "s" : "") + " à surveiller" : "Moteur sain");
      var ign = this.ignoredSet(hass);
      var ignNames = Object.keys(ign).filter((k) => this.codeList(hass, c.codes).concat(this.codeList(hass, c.pending)).some((x) => x.code === k));
      el("span", "", ht, sys.filter((s) => s[0] !== "ok").map((s) => s[1].toLowerCase() + " : " + s[2]).join(" · ") || (ignNames.length ? ignNames.length + " défaut" + (ignNames.length > 1 ? "s" : "") + " connu" + (ignNames.length > 1 ? "s" : "") + " ignoré" + (ignNames.length > 1 ? "s" : "") + " (" + ignNames.join(", ") + ") · rien de nouveau" : "tout est au vert"));
      this.sysBox.innerHTML = "";
      el("div", "h", this.sysBox, "systèmes");
      sys.forEach((s) => {
        var r = el("div", "sys", this.sysBox), d = el("i", "", r); d.style.background = col[s[0]]; d.style.boxShadow = "0 0 8px " + col[s[0]];
        var t = el("div", "", r); el("b", "", t, s[1]); el("small", "", t, s[2]);
        var em = el("em", "", r, s[3]); em.style.color = col[s[0]];
      });
      // The codes: the ones not ignored, in large — the one chosen (else the
      // first confirmed) with Igor's word, the others below, a touch to choose
      // one; each can be ignored. Then, small, the ones known and ignored.
      var conf = this.codeList(hass, c.codes), pend = this.codeList(hass, c.pending);
      var every = conf.map((x) => Object.assign({ st: "confirmé" }, x)).concat(pend.filter((p) => !conf.some((x) => x.code === p.code)).map((x) => Object.assign({ st: "en attente" }, x)));
      // Codes the OBD app only calls « constructeur »: what they usually mean on a PSA diesel (HDi).
      var PSA = { P1351: "Préchauffage : commande du boîtier de pré-postchauffage (bougies) — code PSA, à confirmer au garage" };
      every = every.map((x) => PSA[x.code] && (!x.description || /constructeur|inconnu/i.test(x.description)) ? Object.assign({}, x, { description: PSA[x.code] }) : x);
      var all = every.filter((x) => !(x.code in ign)), known = every.filter((x) => x.code in ign);
      var cur = all.find((x) => x.code === this.pick) || all[0] || null;
      this.current = cur;
      this.codeBox.innerHTML = "";
      el("div", "h", this.codeBox, all.length ? "défaut" + (all.length > 1 ? "s" : "") + " en cours · " + all.length : "défauts");
      if (!cur) { el("div", "none", this.codeBox, known.length ? "Aucun nouveau défaut ✓" : "Aucun défaut ✓"); this.igorText = null; }
      else {
        var cc = cur.st === "confirmé" ? CAR_BAD : CAR_WARN;
        var top = el("div", "", this.codeBox);
        var k = el("span", "k", top, cur.code); k.style.color = cc;
        var sv = el("span", "sev", top, cur.st); sv.style.color = cc;
        el("div", "desc", this.codeBox, cur.description || "");
        var src = hass.states[cur.st === "confirmé" ? c.codes : c.pending];
        if (src && src.last_changed) { var dt = new Date(src.last_changed); el("div", "when", this.codeBox, "relevé le " + pad(dt.getDate()) + "/" + pad(dt.getMonth() + 1) + " à " + hhmm(dt)); }
        if (c.ignored) {
          var ib = el("button", "cbtn", this.codeBox, "ignorer ce code"); ib.type = "button"; ib.style.marginTop = "8px";
          ib.addEventListener("click", () => { if (window.confirm(cur.code + " : l'ignorer ? Il restera visible en petit, dans « connus · ignorés », et ne mettra plus le moteur en rouge.")) this.setIgnored(cur.code, true); });
        }
        this.igorBox = el("div", "igor", this.codeBox);
        el("b", "", this.igorBox, "◉ IGOR");
        this.igorText = el("span", "", this.igorBox, "");
        this.ask(false);
        all.filter((x) => x !== cur).forEach((x) => {
          var r = el("div", "other", this.codeBox); var b = el("b", "", r, x.code); b.style.color = x.st === "confirmé" ? CAR_BAD : CAR_WARN;
          el("span", "", r, (x.description || "") + " · " + x.st); el("span", "", r, "voir ›");
          r.addEventListener("click", () => { this.pick = x.code; this.key = null; this.update(this._hass); });
        });
      }
      if (known.length) {
        var ar = el("div", "arch", this.codeBox); el("div", "h", ar, "connus · ignorés");
        known.forEach((x) => {
          var r = el("div", "r", ar); el("b", "", r, x.code);
          el("span", "", r, (x.description || "") + (ign[x.code] ? " · ignoré depuis le " + ign[x.code] : "") + " · toujours présent");
          var nb = el("button", "cbtn", r, "ne plus ignorer"); nb.type = "button"; nb.addEventListener("click", () => this.setIgnored(x.code, false));
        });
      }
      this.pills.innerHTML = "";
      var mon = c.monitors && hass.states[c.monitors], tests = mon && Array.isArray(mon.attributes.tests) ? mon.attributes.tests : [];
      this.pills.hidden = !tests.length;
      tests.forEach((t) => {
        var p = el("div", "", this.pills); var mk = el("span", "", p, t.complete ? "✓ " : "… "); mk.style.color = t.complete ? CAR_OK : CAR_WARN;
        p.appendChild(document.createTextNode(t.name)); if (!t.complete) p.style.color = CAR_WARN;
      });
    }
    // Igor's word on the code: kept by this screen per code (asked once, not at every redraw).
    ask(force) {
      var cur = this.current;
      if (!cur || !this.igorText || !this._hass) return;
      var memKey = "igor-diag:" + cur.code, kept = null, NO = /pas compris|didn.t understand|sorry, i|je ne peux pas|n'ai pas trouvé/i;
      try { kept = window.localStorage.getItem(memKey); } catch (e) { kept = null; }
      if (kept && NO.test(kept)) { try { window.localStorage.removeItem(memKey); } catch (e) { /* no storage */ } kept = null; }
      if (kept && !force) { this.igorText.textContent = kept; return; }
      if (!force && this.config.auto_explain === false) { this.igorText.textContent = "Touchez « Demander à Igor » pour une explication."; return; }
      if (this.asking === cur.code) return;
      this.asking = cur.code;
      this.igorText.textContent = "Igor regarde ce code…";
      var text = "En trois phrases simples, explique le code défaut " + cur.code + (cur.description ? " (" + cur.description + ")" : "") +
        " sur ma voiture, dis si c'est urgent et ce que je dois faire. Code " + cur.st + ".";
      // Igor's own agent (an LLM), not Home Assistant's built-in one, which
      // only knows commands (« Désolé, je n'ai pas compris »): `agent`, else
      // the conversation entity named Igor.
      var hs = this._hass.states, agent = this.config.agent || Object.keys(hs).find((id) => id.indexOf("conversation.") === 0 && /igor|nives/i.test(id + " " + ((hs[id].attributes || {}).friendly_name || "")));
      var msg = Object.assign({ type: "conversation/process", text: text, language: "fr" }, agent ? { agent_id: agent } : {});
      this._hass.callWS(msg).then((r) => {
        var said = r && r.response && r.response.speech && r.response.speech.plain && r.response.speech.plain.speech;
        if (!said || (r.response.response_type === "error") || NO.test(said)) throw new Error("vide");
        try { window.localStorage.setItem(memKey, said); } catch (e) { /* no storage */ }
        if (this.current && this.current.code === cur.code && this.igorText) this.igorText.textContent = said;
      }).catch(() => { if (this.igorText) this.igorText.textContent = "Igor n'a pas répondu — réessayez avec « Demander à Igor »."; })
        .then(() => { this.asking = null; });
    }
  }

