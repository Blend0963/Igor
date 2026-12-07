// The details of a device, on the site: what a long press opens.
//
// Home Assistant's own « more info » window does not exist here. This one
// covers what is set by hand in a house: a light's level, warmth and colour,
// a fan's speed, a shutter's position, a speaker's volume, a vacuum's run
// and its cleaning mode.
// Every action is a service call through the gateway, so the role decides.
(function () {
  "use strict";
  var S, root, sheet, body, title, sub, entity = null, stopWatch = null, holding = false;
  var CSS = [
    ":host { all: initial; font-family: var(--igor-font, var(--primary-font-family, sans-serif)); color: var(--primary-text-color, #ece7de); }",
    ".back { position: fixed; inset: 0; z-index: 60; background: rgba(0,0,0,.55); display: none; align-items: flex-end; justify-content: center; }",
    ".back.on { display: flex; }",
    ".sheet { width: min(560px, 100vw); max-height: 86vh; overflow: auto; background: var(--card-background-color, #1b1a18); border-radius: 22px 22px 0 0; padding: 22px 22px calc(22px + env(safe-area-inset-bottom, 0px)); box-sizing: border-box; }",
    "@media (min-width: 700px) { .back { align-items: center; } .sheet { border-radius: 22px; } }",
    "h2 { margin: 0; font-size: 22px; font-weight: 500; } .sub { color: var(--secondary-text-color, #9a948a); font-size: 14px; margin: 4px 0 18px; }",
    ".row { margin: 16px 0; } .row label { display: flex; justify-content: space-between; color: var(--secondary-text-color, #9a948a); font-size: 13px; margin-bottom: 8px; }",
    "input[type=range] { width: 100%; height: 34px; accent-color: var(--primary-text-color, #ece7de); margin: 0; }",
    ".btns { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 0; }",
    "button { flex: 1; min-width: 96px; min-height: 48px; border: 0; border-radius: 14px; background: var(--secondary-background-color, #131211); color: inherit; font: inherit; font-size: 15px; cursor: pointer; padding: 0 12px; }",
    "button.on { background: var(--primary-text-color, #ece7de); color: var(--primary-background-color, #131211); }",
    ".dots { display: flex; gap: 10px; flex-wrap: wrap; } .dots button { flex: none; min-width: 0; width: 44px; height: 44px; min-height: 0; border-radius: 50%; padding: 0; border: 2px solid rgba(255,255,255,.14); }",
    ".facts { color: var(--secondary-text-color, #9a948a); font-size: 13px; line-height: 1.7; margin-top: 14px; } .facts b { color: var(--primary-text-color, #ece7de); font-weight: 400; }"
  ].join("\n");
  var COLOURS = [[255, 255, 255], [255, 197, 143], [255, 120, 80], [255, 60, 60], [255, 90, 200], [150, 100, 255], [70, 130, 255], [70, 220, 230], [90, 220, 120], [230, 220, 80]];

  function el(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function call(service, data, target) {
    var p = service.split(".");
    return S.hass().callService(p[0], p[1], data || {}, { entity_id: target || entity }).catch(function () {});
  }
  function button(parent, label, service, data, on, target) {
    var b = el("button", on ? "on" : "", parent, label);
    b.addEventListener("click", function () { call(service, data, target); });
    return b;
  }
  // A vacuum's cleaning mode: its select of the same name (the Dreame integration), when the role reads it.
  var CLEANING = { sweeping: "Balayage", mopping: "Serpillère", sweeping_and_mopping: "Balayage et serpillère", mopping_after_sweeping: "Serpillère après balayage" };
  function cleaningMode(id) {
    var modeId = "select." + id.split(".")[1] + "_cleaning_mode", m = S.hass().states[modeId];
    var options = m && m.attributes && Array.isArray(m.attributes.options) ? m.attributes.options.slice(0, 8) : [];
    if (!options.length || m.state === "unavailable" || m.state === "unknown") return;
    var row = el("div", "row", body); el("label", "", row).textContent = "Nettoyage";
    var btns = el("div", "btns", row);
    options.forEach(function (o) { button(btns, CLEANING[o] || String(o), "select.select_option", { option: o }, m.state === o, modeId); });
  }
  function slider(label, min, max, value, unit, onSet) {
    var row = el("div", "row", body), head = el("label", "", row);
    el("span", "", head, label);
    var shown = el("span", "", head, Math.round(value) + unit), input = el("input", "", row);
    input.type = "range"; input.min = min; input.max = max; input.value = value;
    input.addEventListener("input", function () { holding = true; shown.textContent = input.value + unit; });
    input.addEventListener("change", function () { onSet(Number(input.value)); setTimeout(function () { holding = false; }, 2500); });
  }
  function draw() {
    if (holding) return; // a finger on a slider: do not redraw under it
    var s = S.hass().states[entity];
    body.replaceChildren();
    if (!s) { sub.textContent = "introuvable"; return; }
    var a = s.attributes || {}, domain = entity.split(".")[0], on = ["on", "open", "playing", "cleaning"].indexOf(s.state) >= 0;
    title.textContent = a.friendly_name || entity;
    sub.textContent = S.hass().formatEntityState(s);
    var modes = a.supported_color_modes || [];
    if (domain === "light") {
      var b1 = el("div", "btns", body);
      button(b1, "Allumer", "light.turn_on", {}, on); button(b1, "Éteindre", "light.turn_off", {}, !on);
      if (modes.length && modes.join() !== "onoff") slider("Intensité", 1, 100, a.brightness ? a.brightness / 2.55 : on ? 100 : 0, " %", function (v) { call("light.turn_on", { brightness_pct: v }); });
      if (modes.indexOf("color_temp") >= 0 && a.min_color_temp_kelvin) slider("Chaleur du blanc", a.min_color_temp_kelvin, a.max_color_temp_kelvin, a.color_temp_kelvin || 3000, " K", function (v) { call("light.turn_on", { color_temp_kelvin: v }); });
      if (modes.some(function (m) { return ["hs", "rgb", "rgbw", "rgbww", "xy"].indexOf(m) >= 0; })) {
        var row = el("div", "row", body); el("label", "", row).textContent = "Couleur";
        var dots = el("div", "dots", row);
        COLOURS.forEach(function (c) { var d = el("button", "", dots); d.style.background = "rgb(" + c.join(",") + ")"; d.addEventListener("click", function () { call("light.turn_on", { rgb_color: c }); }); });
      }
    } else if (domain === "fan") {
      var b2 = el("div", "btns", body);
      button(b2, "Marche", "fan.turn_on", {}, on); button(b2, "Arrêt", "fan.turn_off", {}, !on);
      if (a.percentage != null || a.percentage_step) slider("Vitesse", 0, 100, a.percentage || 0, " %", function (v) { call("fan.set_percentage", { percentage: v }); });
      if (a.preset_modes) { var pm = el("div", "btns", body); a.preset_modes.forEach(function (m) { button(pm, m, "fan.set_preset_mode", { preset_mode: m }, a.preset_mode === m); }); }
      if (a.oscillating != null) button(el("div", "btns", body), a.oscillating ? "Oscillation : oui" : "Oscillation : non", "fan.oscillate", { oscillating: !a.oscillating }, a.oscillating);
    } else if (domain === "cover") {
      var b3 = el("div", "btns", body);
      button(b3, "Ouvrir", "cover.open_cover"); button(b3, "Stop", "cover.stop_cover"); button(b3, "Fermer", "cover.close_cover");
      if (a.current_position != null) slider("Position", 0, 100, a.current_position, " %", function (v) { call("cover.set_cover_position", { position: v }); });
    } else if (domain === "media_player") {
      var b4 = el("div", "btns", body);
      button(b4, "Précédent", "media_player.media_previous_track"); button(b4, s.state === "playing" ? "Pause" : "Lecture", "media_player.media_play_pause", {}, s.state === "playing"); button(b4, "Suivant", "media_player.media_next_track");
      var b5 = el("div", "btns", body);
      button(b5, "Allumer", "media_player.turn_on"); button(b5, "Éteindre", "media_player.turn_off");
      if (a.volume_level != null) slider("Volume", 0, 100, a.volume_level * 100, " %", function (v) { call("media_player.volume_set", { volume_level: v / 100 }); });
      if (a.source_list) { var src = el("div", "btns", body); a.source_list.slice(0, 8).forEach(function (m) { button(src, m, "media_player.select_source", { source: m }, a.source === m); }); }
    } else if (domain === "vacuum") {
      var b6 = el("div", "btns", body);
      button(b6, "Aspirer", "vacuum.start", {}, s.state === "cleaning"); button(b6, "Pause", "vacuum.pause"); button(b6, "Retour à la base", "vacuum.return_to_base");
      cleaningMode(entity);
      if (a.fan_speed_list) { var fs = el("div", "btns", body); a.fan_speed_list.forEach(function (m) { button(fs, m, "vacuum.set_fan_speed", { fan_speed: m }, a.fan_speed === m); }); }
      button(el("div", "btns", body), "Le faire sonner", "vacuum.locate");
    } else if (["switch", "input_boolean"].indexOf(domain) >= 0) {
      var b7 = el("div", "btns", body);
      button(b7, "Activer", domain + ".turn_on", {}, on); button(b7, "Désactiver", domain + ".turn_off", {}, !on);
    } else if (domain === "scene" || domain === "script") {
      button(el("div", "btns", body), "Lancer", domain + ".turn_on");
    }
    var facts = el("div", "facts", body), shownFacts = 0;
    ["battery_level", "battery", "current_temperature", "temperature", "humidity", "media_title", "media_artist", "status", "error"].forEach(function (k) {
      if (a[k] == null || a[k] === "" || shownFacts > 5) return;
      shownFacts++;
      facts.appendChild(document.createTextNode(k.replace(/_/g, " ") + " : "));
      el("b", "", facts, String(a[k]));
      el("br", "", facts);
    });
  }
  function open(id) {
    S = window.IgorSite;
    if (!S || !id || !S.hass().states[id]) { if (S) S.toast("Cet appareil n'est pas lisible avec votre rôle."); return; }
    if (!root) {
      root = el("div", "", document.body);
      var sh = root.attachShadow({ mode: "open" });
      el("style", "", sh, CSS);
      sheet = el("div", "back", sh);
      var inner = el("div", "sheet", sheet);
      title = el("h2", "", inner); sub = el("div", "sub", inner); body = el("div", "", inner);
      sheet.addEventListener("click", function (e) { if (e.target === sheet) close(); });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    }
    entity = id; holding = false;
    sheet.classList.add("on");
    draw();
    if (stopWatch) stopWatch();
    stopWatch = S.onHass(draw);
  }
  function close() { if (stopWatch) { stopWatch(); stopWatch = null; } entity = null; if (sheet) sheet.classList.remove("on"); }
  window.IgorMore = { open: open, close: close };
})();
