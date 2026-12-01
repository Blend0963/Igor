  // ===== small cards in the theme's style =====
  function icon(parent, name, cls) {
    var i = document.createElement("ha-icon");
    i.setAttribute("icon", name);
    if (cls) i.className = cls;
    parent.appendChild(i);
    return i;
  }
  var CARD_CSS = [
    ".tile { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; gap: 9px; align-items: center; }",
    ".ic { width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; background: color-mix(in srgb, var(--k, var(--dim)) 16%, transparent); color: var(--k, var(--dim)); --mdc-icon-size: 17px; }",
    ".k-ok { --k: rgb(var(--ok)); } .k-acc { --k: var(--acc); } .k-wait { --k: var(--wait); } .k-bad { --k: var(--bad); }",
    ".pn { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".sn { color: var(--dim); font-size: calc(11px * var(--igor-zoom, 1)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".pill { font-size: calc(10.5px * var(--igor-zoom, 1)); border: 1px solid var(--line); color: var(--dim); border-radius: var(--igor-radius, 3px); padding: 1px 8px; cursor: pointer; background: none; font-family: inherit; }",
    ".pill.on { border-color: rgba(var(--ok), 0.45); color: var(--okc); }",
    ".pill:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }"
  ].join("\n");
  function longPress(node, onTap, onHold) {
    var timer = null, held = false;
    node.addEventListener("pointerdown", function () { held = false; timer = setTimeout(function () { held = true; if (onHold) onHold(); }, 600); });
    ["pointerup", "pointerleave", "pointercancel"].forEach(function (e) { node.addEventListener(e, function () { clearTimeout(timer); }); });
    node.addEventListener("click", function () { if (!held && onTap) onTap(); });
  }
  // Home Assistant has no « stop » for a satellite: switching it off for a
  // moment (its « satellite enabled » switch, or « mute » on and off) ends
  // the conversation under way. The switch is found on the satellite's device.
  function cancelSatellite(hass, satellite, sw) {
    if (!sw) {
      var dev = hass.entities && hass.entities[satellite] && hass.entities[satellite].device_id;
      Object.keys(hass.entities || {}).some(function (id) {
        if (id.indexOf("switch.") !== 0 || !dev || hass.entities[id].device_id !== dev) return false;
        if (/satellite_enabled|mute/.test(id)) { sw = id; return true; }
        return false;
      });
    }
    if (!sw || !hass.states[sw]) return false;
    var mute = /mute/.test(sw);
    hass.callService("switch", mute ? "turn_on" : "turn_off", {}, { entity_id: sw });
    setTimeout(function () { hass.callService("switch", mute ? "turn_off" : "turn_on", {}, { entity_id: sw }); }, 1200);
    return true;
  }
  function navigate(path) {
    window.history.pushState(null, "", path);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }
  // The dashboard in edit mode, its top bar back (the wall's kiosk gives it
  // way while editing): Home Assistant's « Terminé » and its raw editor.
  // Administrators only; a YAML dashboard is edited in its file.
  function isAdmin(hass) { return !!(hass && hass.user && hass.user.is_admin); }
  function editDashboard(node, hass) {
    var say = function (msg) { node.dispatchEvent(new CustomEvent("hass-notification", { bubbles: true, composed: true, detail: { message: msg } })); };
    if (!isAdmin(hass)) { say("Seul un administrateur peut modifier ce tableau de bord."); return; }
    var root = lovelaceRoot();
    var ll = root && root.lovelace;
    if (ll && ll.mode === "yaml") { say("Ce tableau de bord est en YAML : modifie son fichier."); return; }
    if (ll && typeof ll.setEditMode === "function") { ll.setEditMode(true); window.scrollTo(0, 0); return; }
    window.location.assign(window.location.pathname + "?edit=1");
  }
  // Another dashboard by its name in the sidebar (« Ma banque ») or its
  // address: the address is looked up, so a button keeps working whatever
  // the dashboard's address is.
  function openDashboard(node, hass, name, view) {
    var want = String(name || "").trim().toLowerCase().replace(/^\//, "");
    var go = function (path) { navigate("/" + path + (view ? "/" + String(view).replace(/^\//, "") : "")); };
    if (!hass || !want) return;
    hass.callWS({ type: "lovelace/dashboards/list" }).then(function (list) {
      var d = (list || []).find(function (x) { return String(x.title || "").toLowerCase() === want || String(x.url_path || "").toLowerCase() === want; });
      if (d) go(d.url_path);
      else node.dispatchEvent(new CustomEvent("hass-notification", { bubbles: true, composed: true, detail: { message: "Tableau de bord introuvable : " + name } }));
    }).catch(function () { go(want); });
  }
  function service(hass, name, data, target) {
    // vacuum.start_pause is gone from Home Assistant: start, or pause if cleaning.
    if (name === "vacuum.start_pause" && target && typeof target.entity_id === "string") return vacuumTap(hass, target.entity_id);
    var parts = String(name || "").split(".");
    if (parts.length !== 2) return Promise.reject(new Error("service " + name));
    return hass.callService(parts[0], parts[1], data || {}, target);
  }

