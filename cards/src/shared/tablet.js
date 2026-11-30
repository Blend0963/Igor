  // ===== cards for the tablet and the phone =====
  var STATE_WORDS = {
    on: "allumé", off: "éteint", open: "ouvert", closed: "fermé", opening: "s'ouvre", closing: "se ferme",
    playing: "en lecture", paused: "en pause", idle: "en veille", standby: "en veille", buffering: "chargement",
    docked: "à la base", cleaning: "nettoie", returning: "retour à la base", error: "erreur",
    home: "présent", not_home: "absent", unavailable: "indisponible", unknown: "—", armed_away: "armée", disarmed: "désarmée"
  };
  function domainOf(id) { return String(id || "").split(".")[0]; }
  function stateText(hass, id) {
    var st = hass.states[id];
    if (!st) return "—";
    var d = domainOf(id), s = st.state, a = st.attributes || {};
    if (d === "scene" || d === "script") return d === "scene" ? "scène" : "script";
    if (d === "light" && s === "on" && a.brightness != null) return Math.round(a.brightness / 2.55) + " %";
    if (d === "fan" && s === "on" && a.percentage != null) return a.percentage + " %";
    if (d === "cover" && a.current_position != null && s !== "closed") return (STATE_WORDS[s] || s) + " · " + a.current_position + " %";
    if (d === "vacuum" && a.battery_level != null) return (STATE_WORDS[s] || s) + " · " + a.battery_level + " %";
    if (d === "media_player" && s === "playing" && (a.media_title || a.media_artist)) return a.media_title || a.media_artist;
    if (/^\d{4}-\d\d-\d\d[T ]\d/.test(s)) { var t = new Date(s.replace(" ", "T")); if (!isNaN(t)) return hhmm(t); }
    var v = num(st);
    if (v != null && a.unit_of_measurement) return fr(v, v < 10 ? 1 : 0) + " " + a.unit_of_measurement;
    return STATE_WORDS[s] || s;
  }
  // The colour a lit bulb gives: rgb_color, else hs_color, else its white's
  // temperature (kelvin), else a warm white.
  function kelvinRgb(k) {
    var t = Math.max(1000, Math.min(40000, k)) / 100, r, g, b;
    r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
    g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
    b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
    return [r, g, b].map(function (v) { return Math.round(Math.max(0, Math.min(255, v))); });
  }
  function lightRgb(st) {
    var a = (st && st.attributes) || {};
    if (Array.isArray(a.rgb_color) && a.rgb_color.length === 3) return a.rgb_color;
    if (Array.isArray(a.hs_color) && a.hs_color.length === 2) {
      var h = a.hs_color[0] / 60, sat = a.hs_color[1] / 100, c = sat, x = c * (1 - Math.abs((h % 2) - 1));
      var p = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
      return p.map(function (v) { return Math.round((v + 1 - c) * 255); });
    }
    if (a.color_temp_kelvin) return kelvinRgb(a.color_temp_kelvin);
    if (a.color_temp) return kelvinRgb(1000000 / a.color_temp);
    return [255, 197, 120];
  }
  function isOn(hass, id) {
    var st = hass.states[id];
    return !!st && ["on", "open", "playing", "cleaning", "home", "opening"].indexOf(st.state) >= 0;
  }
  function tap(node, hass, id, how) {
    var d = domainOf(id);
    how = how || (d === "scene" ? "scene" : d === "script" ? "script" :
      ["light", "switch", "fan", "input_boolean", "cover"].indexOf(d) >= 0 ? "toggle" : d === "media_player" ? "play_pause" : d === "vacuum" ? "vacuum" : "more-info");
    if (how === "scene") return hass.callService("scene", "turn_on", {}, { entity_id: id });
    if (how === "script") return hass.callService("script", "turn_on", {}, { entity_id: id });
    if (how === "toggle") return hass.callService("homeassistant", "toggle", {}, { entity_id: id });
    if (how === "play_pause") return hass.callService("media_player", "media_play_pause", {}, { entity_id: id });
    if (how === "vacuum") return vacuumTap(hass, id);
    moreInfo(node, id);
  }
  // A robot vacuum: start it, or pause it while it cleans (Home Assistant
  // dropped vacuum.start_pause; start and pause remain).
  function vacuumTap(hass, id) {
    var st = hass.states[id];
    return hass.callService("vacuum", st && st.state === "cleaning" ? "pause" : "start", {}, { entity_id: id });
  }

