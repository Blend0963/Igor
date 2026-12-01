  // ----- igor-alarm-card: an alarm clock (Alarm Clocks integration) -----
  //   type: custom:igor-alarm-card
  //   device_id: 2b31…                 # the alarm clock, as in alarm-clocks-card
  //   title: Réveil
  // Tap: the integration's full card in a window; the pill: on or off.
  var DAYS = [["monday", "lun"], ["tuesday", "mar"], ["wednesday", "mer"], ["thursday", "jeu"], ["friday", "ven"], ["saturday", "sam"], ["sunday", "dim"]];
  function alarmEntities(hass, deviceId) {
    var out = { days: {} }, reg = hass.entities || {};
    Object.keys(reg).forEach(function (id) {
      if (!reg[id] || reg[id].device_id !== deviceId) return;
      if (/^switch\..*_enabled$/.test(id)) out.enabled = id;
      else if (/^sensor\..*_next_alarm$/.test(id)) out.next = id;
      else if (/^sensor\..*_state$/.test(id)) out.state = id;
      else if (/^time\..*_alarm_time$/.test(id)) out.time = id;
      else if (/^button\..*_snooze$/.test(id)) out.snooze = id;
      else if (/^button\..*_dismiss$/.test(id)) out.dismiss = id;
      else DAYS.forEach(function (d) { if (id === id.replace(/_[a-z]+$/, "") + "_" + d[0] && /^switch\./.test(id)) out.days[d[0]] = id; });
    });
    return out;
  }
  // The alarm clock in front of everything (Alarm Clocks' own card: its time,
  // its days, on or off), with « Répéter » / « Arrêter » while it rings.
  // One window for the page, in the document itself (never cut by a card).
  var ALARM_CSS = [
    ".igor-alarm-pop { position: fixed; inset: 0; z-index: 2147482995; background: rgba(0,0,0,0.6); display: flex; align-items: center; justify-content: center; }",
    ".igor-alarm-pop[hidden] { display: none; }",
    ".igor-alarm-pop .box { width: min(560px, 94vw); max-height: 92vh; overflow: auto; background: #0d1014; border: 1px solid rgba(233,228,218,0.14); border-radius: var(--igor-radius, 3px); padding: 12px; box-sizing: border-box; }",
    ".igor-alarm-pop .ring { display: flex; gap: 10px; margin-bottom: 10px; } .igor-alarm-pop .ring[hidden] { display: none; }",
    ".igor-alarm-pop button { flex: 1; background: none; border: 1px solid rgba(233,228,218,0.18); border-radius: var(--igor-radius, 3px); color: #e9e4da; font: 13px/1 'JetBrains Mono', monospace; letter-spacing: calc(0.08em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); padding: 14px; cursor: pointer; }",
    ".igor-alarm-pop .ring button { border-color: rgba(217,164,65,0.6); color: #d9a441; font-size: calc(15px * var(--igor-zoom, 1)); padding: 18px; }",
    ".igor-alarm-pop .close { display: block; flex: none; margin: 10px 0 0 auto; padding: 8px 18px; color: #8a929b; }"
  ].join("\n");
  var alarmPop = null;
  async function alarmWindow(node, deviceId, extra) {
    var hass = node._hass || node.hass;
    if (!hass) return;
    if (!alarmPop) {
      var st = document.createElement("style");
      st.textContent = ALARM_CSS;
      document.head.appendChild(st);
      var pop = document.createElement("div");
      pop.className = "igor-alarm-pop";
      pop.hidden = true;
      var box = el("div", "box", pop);
      var ring = el("div", "ring", box);
      var slot = el("div", "", box);
      var close = el("button", "close", box, "fermer");
      close.type = "button";
      alarmPop = { pop: pop, ring: ring, slot: slot, cards: {}, device: null, node: null, timer: null };
      var shut = function () { pop.hidden = true; clearInterval(alarmPop.timer); alarmPop.timer = null; };
      close.addEventListener("click", shut);
      pop.addEventListener("click", function (ev) { if (ev.target === pop) shut(); });
      [["snooze", "Répéter"], ["dismiss", "Arrêter"]].forEach(function (a) {
        var b = el("button", "", ring, a[1]);
        b.type = "button";
        b.addEventListener("click", function () {
          var h = alarmPop.node && (alarmPop.node._hass || alarmPop.node.hass), ids = h && alarmEntities(h, alarmPop.device);
          if (ids && ids[a[0]]) h.callService("button", "press", {}, { entity_id: ids[a[0]] });
          if (a[0] === "dismiss") shut();
        });
      });
      document.body.appendChild(pop);
    }
    var A = alarmPop;
    A.device = deviceId; A.node = node;
    var card = A.cards[deviceId];
    if (!card && window.loadCardHelpers) {
      var helpers = await window.loadCardHelpers();
      card = A.cards[deviceId] = helpers.createCardElement(Object.assign({ type: "custom:alarm-clocks-card", devices: [{ device_id: deviceId, expanded: true }],
        show_settings: false, show_days: true, show_next_alarm: true, expandable: false }, extra || {}));
    }
    A.slot.innerHTML = "";
    if (card) A.slot.appendChild(card);
    else el("div", "", A.slot, "La carte de l'intégration Alarm Clocks n'est pas chargée.");
    var refresh = function () {
      var h = A.node && (A.node._hass || A.node.hass);
      if (!h) return;
      if (card) card.hass = h;
      var ids = alarmEntities(h, A.device), s = ids.state && h.states[ids.state];
      A.ring.hidden = !(s && (s.state === "ringing" || s.state === "snoozed"));
    };
    refresh();
    clearInterval(A.timer);
    A.timer = setInterval(refresh, 1000);
    A.pop.hidden = false;
  }
  class IgorAlarmCard extends IgorCard {
    setConfig(config) {
      if (!config || !config.device_id) throw new Error("igor-alarm-card: device_id est requis");
      this.config = config;
    }
    getCardSize() { return 1; }
    disconnectedCallback() {
      if (super.disconnectedCallback) super.disconnectedCallback();
      clearInterval(this.tick); clearInterval(this.pollEvery); this.tick = this.pollEvery = null;
      if (this._built) { this._built = false; this.shadowRoot.innerHTML = ""; }
    }
    build() {
      this.style(CARD_CSS + "\nha-card { cursor: pointer; }\n.acts { display: flex; gap: 6px; margin-top: 6px; }\n.acts button { flex: 1; background: none; border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); color: var(--fg); font-family: inherit; font-size: calc(11px * var(--igor-zoom, 1)); padding: 4px; cursor: pointer; }\n.acts[hidden] { display: none; }\n.pop { position: fixed; inset: 0; z-index: 2147482995; background: rgba(0,0,0,0.55); display: flex; align-items: center; justify-content: center; }\n.pop[hidden] { display: none; }\n.box { width: min(520px, 92vw); max-height: 90vh; overflow: auto; background: var(--bg); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 10px; }\n.box .close { display: block; margin: 8px 0 0 auto; background: none; border: 1px solid var(--line); color: var(--dim); font-family: inherit; padding: 4px 12px; border-radius: var(--igor-radius, 3px); cursor: pointer; }");
      var card = el("ha-card", "", this.shadowRoot);
      var t = el("div", "tile k-ok", card);
      this.ic = el("span", "ic", t);
      icon(this.ic, "mdi:alarm");
      var mid = el("span", "", t);
      this.main = el("div", "pn", mid);
      this.sub = el("div", "sn", mid);
      this.pill = el("button", "pill", t);
      this.pill.type = "button";
      this.pill.addEventListener("click", (ev) => { ev.stopPropagation(); if (this.ids.enabled) this._hass.callService("switch", "toggle", {}, { entity_id: this.ids.enabled }); });
      this.acts = el("div", "acts", card);
      this.acts.hidden = true;
      [["snooze", "Répéter"], ["dismiss", "Arrêter"]].forEach((a) => {
        var b = el("button", "", this.acts, a[1]);
        b.type = "button";
        b.addEventListener("click", (ev) => { ev.stopPropagation(); if (this.ids[a[0]]) this._hass.callService("button", "press", {}, { entity_id: this.ids[a[0]] }); });
      });
      card.addEventListener("click", () => this.open());
      this.tick = setInterval(() => { if (this._hass) this.update(this._hass, null); }, 30000);
    }
    open() { alarmWindow(this, this.config.device_id, this.config.full); }
    update(hass, prev) {
      if (!this.ids || (prev && prev.entities !== hass.entities)) this.ids = alarmEntities(hass, this.config.device_id);
      var ids = this.ids, s = function (id) { return id && hass.states[id] ? hass.states[id].state : ""; };
      var on = s(ids.enabled) === "on", state = s(ids.state);
      var time = s(ids.time).slice(0, 5);
      this.main.textContent = (this.config.title || "Réveil") + (time ? " · " + time : "");
      var days = DAYS.filter(function (d) { return s(ids.days[d[0]]) === "on"; }).map(function (d) { return d[1]; });
      var parts = [days.length ? days.join(" ") : "une seule fois"];
      var next = Date.parse(s(ids.next));
      if (on && !isNaN(next) && next > Date.now()) {
        var m = Math.round((next - Date.now()) / 60000);
        parts.push("dans " + (m >= 60 ? Math.floor(m / 60) + " h " + pad(m % 60) : m + " min"));
      }
      var ringing = state === "ringing" || state === "snoozed";
      if (ringing) parts = [state === "ringing" ? "sonne" : "en répétition"];
      this.sub.textContent = parts.join(" · ");
      this.pill.textContent = on ? "activé" : "désactivé";
      this.pill.classList.toggle("on", on);
      this.ic.parentElement.className = "tile " + (ringing ? "k-wait" : on ? "k-ok" : "");
      this.acts.hidden = !ringing;
    }
  }

  // What a tile shows of its entity, whatever it is: lit or not, its kind
  // (its colour), its motion, and a word on what it does. Every state a thing
  // can be in shows: a projector on its menu, a speaker playing, a fan
  // turning, a shutter going up, a thermostat heating, a door open, a scene
  // just set, a script running, a thing gone (unavailable).
  var MEDIA_WORDS = { on: "allumé", idle: "prêt", paused: "en pause", buffering: "chargement…", playing: "en lecture", standby: "veille" };
  var SENSOR_ON = { door: "ouverte", window: "ouverte", opening: "ouvert", garage_door: "ouverte", motion: "mouvement", occupancy: "occupé",
    presence: "présent", plug: "branché", power: "sous tension", running: "en marche", light: "lumière", sound: "son", connectivity: "connecté",
    lock: "déverrouillé", moving: "en mouvement", update: "mise à jour", battery_charging: "en charge" };
  // A vacuum's many words (Dreame: sweeping, mopping…) in four.
  function vacKind(s) {
    s = String(s || "");
    if (s === "error" || /error|stuck|fault/.test(s)) return "error";
    if (/return/.test(s)) return "returning";
    if (/pause/.test(s)) return "paused";
    if (/clean|sweep|mop|vacuum|zone|segment|room|spot|working|auto/.test(s)) return "cleaning";
    return "";
  }
  // A media player often says « off » while its device is on (a Cast
  // speaker, a Shield's Cast entity when nothing is cast): its device's
  // other entities tell (an Android TV remote, its other media player), or
  // `power:` on the tile names one.
  var MEDIA_ON = function (s) { return ["off", "standby", "unknown", "unavailable", ""].indexOf(String(s || "")) < 0; };
  function mediaPower(hass, t) {
    var ids = [].concat(t.power || []), reg = hass.entities || {}, me = reg[t.entity], obj = String(t.entity).split(".")[1] || "";
    if (!t.power) {
      var dev = me && me.device_id;
      var words = obj.split("_").filter(function (w) { return w.length >= 4 && ["salon", "chambre", "cuisine", "media", "player", "enceinte", "android"].indexOf(w) < 0; });
      Object.keys(hass.states).forEach(function (id) {
        if (id === t.entity) return;
        var d = domainOf(id);
        if (d !== "remote" && d !== "media_player") return;
        var r = reg[id];
        if ((dev && r && r.device_id === dev) || (d === "remote" && words.some(function (w) { return id.indexOf(w) >= 0; }))) ids.push(id);
      });
    }
    for (var i = 0; i < ids.length; i++) {
      var o = hass.states[ids[i]];
      if (o && MEDIA_ON(o.state)) return o;
    }
    return null;
  }
  var OFF_ICONS = { "mdi:fan": "mdi:fan-off", "mdi:projector": "mdi:projector-off", "mdi:speaker": "mdi:speaker-off", "mdi:television-play": "mdi:television-off",
    "mdi:television": "mdi:television-off", "mdi:lightbulb": "mdi:lightbulb-off", "mdi:ceiling-light": "mdi:ceiling-light-outline", "mdi:robot-vacuum": "mdi:robot-vacuum-off" };
  var ON_ICONS = { "mdi:speaker": "mdi:speaker-play", "mdi:robot-vacuum": "mdi:robot-vacuum" };
  var VAC_WORDS = { sweeping: "aspire", mopping: "lave", sweeping_and_mopping: "aspire et lave", cleaning: "nettoie", charging: "en charge",
    charging_completed: "chargé", washing: "lave la serpillière", drying: "sèche", idle: "à l'arrêt", building: "cartographie", zoned_cleaning: "nettoie une zone",
    segment_cleaning: "nettoie une pièce", room_cleaning: "nettoie une pièce", spot_cleaning: "nettoie un point", paused: "en pause", returning: "rentre…", docked: "à la base" };
  function prettyState(hass, id) {
    var st = hass.states[id];
    if (st && domainOf(id) === "vacuum" && VAC_WORDS[st.state]) return VAC_WORDS[st.state] + (st.attributes.battery_level != null ? " · " + st.attributes.battery_level + " %" : "");
    if (st && !STATE_WORDS[st.state] && hass.formatEntityState) { try { return hass.formatEntityState(st); } catch (e) { /* the raw word */ } }
    return stateText(hass, id);
  }
  var PROBLEMS = ["problem", "safety", "smoke", "gas", "carbon_monoxide", "moisture", "tamper", "heat", "cold", "battery", "vibration"];
  function tileLive(hass, t, st, ctx) {
    var d = domainOf(t.entity), s = st ? st.state : "", a = (st && st.attributes) || {};
    var out = { on: false, kind: "switch", motion: "", text: "", gone: !st || s === "unavailable", alarm: false };
    if (out.gone) { out.text = st ? "indisponible" : "introuvable"; return out; }
    // A tile that calls a service on its entity (a shutter's « Ouvrir »,
    // a vacuum's « Base »): lit in its state, moving while it gets there.
    if (t.service) {
      out.kind = d === "cover" ? "cover" : d === "vacuum" ? "vac" : "switch";
      var sv = t.service.split(".")[1] || "";
      var moving = s === "opening" || s === "closing";
      var vk = d === "vacuum" ? vacKind(s) : "";
      var busy = (sv === "open_cover" && s === "opening") || (sv === "close_cover" && s === "closing") || (sv === "stop_cover" && moving)
        || (sv === "return_to_base" && vk === "returning") || (sv === "start_pause" && (vk === "cleaning" || vk === "paused"));
      out.on = busy || Boolean(t.lit && (s === t.lit || (d === "vacuum" && t.lit === "cleaning" && vk === "cleaning")));
      if (busy) out.motion = s === "opening" ? "up" : s === "closing" ? "down" : vk === "returning" ? "rock" : vk === "cleaning" ? "spin" : "pulse";
      if (sv === "start_pause") { out.vac = vk; out.alarm = vk === "error"; }
      out.text = busy ? (s === "opening" ? "s'ouvre…" : s === "closing" ? "se ferme…" : vk === "returning" ? "rentre…" : vk === "paused" ? "en pause" : vk === "cleaning" ? prettyState(hass, t.entity) : "")
        : out.on ? prettyState(hass, t.entity) : "";
      // A vacuum always says where it is (« à la base · 100 % », « aspire »…).
      if (d === "vacuum" && sv !== "return_to_base") { out.always = true; if (!out.text) out.text = sv === "return_to_base" || !t.lit ? "" : prettyState(hass, t.entity); if (vk === "error") out.text = "bloqué · " + prettyState(hass, t.entity); }
      if (sv === "stop_cover" && moving) out.text = "toucher pour arrêter";
      return out;
    }
    if (d === "light") {
      out.kind = "light"; out.on = s === "on";
      out.rgb = out.on ? lightRgb(st) : null;
      out.text = out.on ? (a.brightness != null ? Math.round(a.brightness / 2.55) + " %" : "allumée") : "";
    } else if (d === "media_player") {
      out.kind = "media"; out.on = MEDIA_ON(s); out.always = true;
      var pw = out.on ? null : mediaPower(hass, t);
      if (pw) { out.on = true; s = pw.state === "on" || pw.state === "idle" || domainOf(pw.entity_id) === "remote" ? "on" : pw.state; a = Object.assign({}, pw.attributes, a.source ? { source: a.source } : {}); }
      out.motion = s === "playing" ? "beat" : s === "buffering" ? "pulse" : out.on ? "glow" : "";
      var what = a.media_title ? a.media_title + (a.media_artist ? " · " + a.media_artist : "") : "";
      out.text = !out.on ? "" : s === "playing" ? (what || a.app_name || a.source || "en lecture")
        : s === "paused" ? "en pause" + (what ? " · " + what : "")
        : a.app_name || a.current_activity || a.source || MEDIA_WORDS[s] || s;
      if (out.on && a.volume_level != null && a.is_volume_muted) out.text += " · muet";
      if (!out.on) out.text = s === "standby" ? "en veille" : "éteint";
    } else if (d === "fan") {
      out.kind = "fan"; out.on = s === "on"; out.always = true;
      var pct = a.percentage != null ? Number(a.percentage) : 50;
      out.motion = out.on ? "spin" : "";
      out.spin = out.on ? Math.max(0.5, 2.6 - (pct || 50) / 50) : 0;
      out.text = out.on ? (a.percentage != null ? "vitesse " + pct + " %" : "en marche") + (a.oscillating ? " · oscille" : "") + (a.preset_mode ? " · " + a.preset_mode : "") : "arrêté";
    } else if (d === "cover") {
      out.kind = "cover"; out.on = s === "open" || s === "opening" || s === "closing";
      out.motion = s === "opening" ? "up" : s === "closing" ? "down" : "";
      out.text = s === "opening" ? "s'ouvre…" : s === "closing" ? "se ferme…" : s === "open" ? (a.current_position != null && a.current_position < 100 ? "ouvert à " + a.current_position + " %" : "ouvert") : "";
    } else if (d === "vacuum") {
      var vk2 = vacKind(s);
      out.kind = "vac"; out.vac = vk2; out.on = vk2 === "cleaning" || vk2 === "returning" || vk2 === "paused"; out.always = true;
      out.alarm = vk2 === "error"; out.motion = { cleaning: "spin", returning: "rock", paused: "breathe" }[vk2] || "";
      out.text = prettyState(hass, t.entity);
    } else if (d === "climate" || d === "water_heater") {
      var mode = d === "climate" ? s : a.operation_mode || s;
      out.on = mode && mode !== "off";
      out.kind = "climate";
      var act = a.hvac_action || "";
      out.rgb = !out.on ? null : /cool/.test(act || mode) ? [108, 196, 245] : /heat/.test(act || mode) ? [232, 128, 64] : /dry|fan/.test(act || mode) ? [89, 208, 224] : [92, 194, 143];
      out.motion = /heating|cooling|drying|fan/.test(act) ? "breathe" : out.on ? "glow" : "";
      var target = a.temperature != null ? String(a.temperature).replace(".", ",") + " °" : "";
      out.text = out.on ? ({ heating: "chauffe", cooling: "refroidit", idle: "en attente", drying: "déshumidifie", fan: "ventile" }[act] || stateText(hass, t.entity)) + (target ? " · " + target : "") : "";
    } else if (d === "lock") {
      out.kind = "switch"; out.on = s === "unlocked" || s === "open" || s === "opening" || s === "unlocking";
      out.alarm = s === "jammed";
      out.motion = /ing$/.test(s) ? "pulse" : out.on ? "glow" : "";
      out.text = { unlocked: "déverrouillée", open: "ouverte", opening: "s'ouvre…", unlocking: "se déverrouille…", locking: "se verrouille…", jammed: "bloquée" }[s] || "";
    } else if (d === "binary_sensor") {
      var dc = String(a.device_class || "");
      if (PROBLEMS.indexOf(dc) >= 0) { out.alarm = s === "on"; out.text = out.alarm ? "alerte" : ""; }
      else if (dc && s === "on") { out.on = true; out.kind = "sensor"; out.motion = /motion|occupancy|presence|sound|moving/.test(dc) ? "pulse" : "glow"; out.text = SENSOR_ON[dc] || "actif"; }
      // Without a kind (a train line's sensor): its news is not a colour.
    } else if (d === "scene") {
      // One ambiance at a time: the scene set last, unless « Tout éteindre »
      // (a reset scene, never shown) or a mode (Cinéma) came after it, or
      // every light of the card is off since.
      out.kind = "scene";
      out.on = Boolean(ctx && ctx.applied === t.entity && !isResetScene(t));
      out.motion = "";
      out.text = out.on ? "appliquée" : "";
    } else if (d === "script") {
      out.kind = "scene"; out.on = s === "on"; out.motion = out.on ? "spin" : ""; out.text = out.on ? "en cours…" : "";
    } else if (d === "alarm_control_panel") {
      out.kind = "switch"; out.on = s !== "disarmed";
      out.alarm = s === "triggered"; out.motion = s === "arming" || s === "pending" ? "pulse" : out.on ? "glow" : "";
      out.text = stateText(hass, t.entity);
    } else if (d === "timer") {
      out.on = s === "active" || s === "paused"; out.motion = s === "active" ? "pulse" : ""; out.text = out.on ? stateText(hass, t.entity) : "";
    } else if (d === "person" || d === "device_tracker") {
      out.kind = "sensor"; out.on = s === "home"; out.text = stateText(hass, t.entity);
    } else {
      // switch, input_boolean, automation, siren, humidifier, remote…
      out.on = ["on", "open", "home", "active"].indexOf(s) >= 0;
      out.motion = out.on ? "glow" : "";
      out.text = out.on ? (d === "remote" ? a.current_activity || "allumée" : "activé") : "";
    }
    if (t.invert) { out.on = !out.on; out.motion = ""; }
    return out;
  }
  // « Tout éteindre »: a scene that turns things off is no ambiance.
  function isResetScene(t) {
    return t.reset === true || (t.reset !== false && (/(eteindre|eteint|_off$|^scene\.off|tout_eteindre|all_off)/.test(String(t.entity)) || t.icon === "mdi:power"));
  }
  function isMode(t) {
    return t.ambiance === true || (t.ambiance !== false && domainOf(t.entity) === "input_boolean" && /^input_boolean\.mode_/.test(String(t.entity)));
  }
  // Which scene of the card is the ambiance now (or none).
  function appliedScene(hass, tiles) {
    var best = null, bestAt = 0, resetAt = 0, lightsOn = false, hasLights = false;
    tiles.forEach(function (t) {
      if (t.service || !t.entity) return;
      var st = hass.states[t.entity], d = domainOf(t.entity);
      if (!st) return;
      if (d === "light") { hasLights = true; if (st.state === "on") lightsOn = true; }
      var at = d === "scene" ? Date.parse(st.state) : NaN;
      if (d === "scene" && !isNaN(at)) {
        if (isResetScene(t)) resetAt = Math.max(resetAt, at);
        else if (at > bestAt) { bestAt = at; best = t.entity; }
      }
      if (isMode(t) && st.state === "on") resetAt = Math.max(resetAt, Date.parse(st.last_changed) || 0);
    });
    if (!best || bestAt <= resetAt) return null;
    if (hasLights && !lightsOn) return null;
    return best;
  }

