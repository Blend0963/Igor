  // ===== no top bar with the "Igor Journal (tablette)" theme =====
  var NOHEAD_CSS = ":host { --header-height: 0px !important; } .header { display: none !important; } #view { padding-top: env(safe-area-inset-top, 0px) !important; min-height: 100vh !important; }";
  function lovelaceRoot() {
    try {
      var ha = document.querySelector("home-assistant");
      var main = ha && ha.shadowRoot && ha.shadowRoot.querySelector("home-assistant-main");
      var panel = main && main.shadowRoot && main.shadowRoot.querySelector("ha-panel-lovelace");
      return panel && panel.shadowRoot && panel.shadowRoot.querySelector("hui-root");
    } catch (e) { return null; }
  }
  // Only a page that shows an igor-wall loses the bar: another dashboard
  // (one with several tabs, say) keeps its tabs on the same device.
  function currentView(root) {
    var cfg = root && root.lovelace && root.lovelace.config;
    if (!cfg || !Array.isArray(cfg.views)) return undefined;
    var seg = decodeURIComponent((window.location.pathname.split("/")[2] || ""));
    for (var i = 0; i < cfg.views.length; i++) {
      if (cfg.views[i] && String(cfg.views[i].path || "") === seg) return cfg.views[i];
    }
    return cfg.views[/^\d+$/.test(seg) ? Number(seg) : 0] || null;
  }
  // A wall with `kiosk: true` (a car's head unit), a map that is a second
  // screen (`display_only: true`, the phone under it) or the whole screen
  // (`edge_to_edge: true`, the phone's GPS): no top bar on its
  // pages, whatever the device's theme.
  function viewKiosk(root) {
    var view = currentView(root);
    if (!view) return false;
    try { return /"type":"custom:igor-wall"[^]*?"kiosk":true|"kiosk":true[^]*?"type":"custom:igor-wall"|"display_only":true|"edge_to_edge":true/.test(JSON.stringify(view)); } catch (e) { return false; }
  }
  function viewHasWall(root) {
    var cfg = root && root.lovelace && root.lovelace.config;
    if (!cfg || !Array.isArray(cfg.views)) return true;
    var seg = decodeURIComponent((window.location.pathname.split("/")[2] || ""));
    var view = null;
    for (var i = 0; i < cfg.views.length; i++) {
      if (cfg.views[i] && String(cfg.views[i].path || "") === seg) { view = cfg.views[i]; break; }
    }
    if (!view) view = cfg.views[/^\d+$/.test(seg) ? Number(seg) : 0];
    if (!view) return false;
    try { return JSON.stringify(view).indexOf("custom:igor-wall") >= 0; } catch (e) { return false; }
  }
  function wantsNoHeader(root) {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--igor-hide-header").trim().replace(/["']/g, "");
    var q = window.location.search || "";
    if (/[?&](barre|edit)(=|&|$)/.test(q)) return false;
    if (root && root.lovelace && root.lovelace.editMode) return false;
    if (v === "1" || v === "true") return viewHasWall(root);
    return viewKiosk(root);
  }
  function wantsNoMenu(root) {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--igor-hide-menu").trim().replace(/["']/g, "");
    if (v !== "1" && v !== "true") return false;
    if (/[?&](menu|edit)(=|&|$)/.test(window.location.search || "")) return false;
    return !(root && root.lovelace && root.lovelace.editMode);
  }
  function wantsLogo(root) {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--igor-header-logo").trim().replace(/["']/g, "");
    if (v !== "1" && v !== "true") return false;
    return !(root && root.lovelace && root.lovelace.editMode);
  }
  var EYE_SVG = '<svg viewBox="0 0 256 256" aria-hidden="true" style="width:100%;height:100%;display:block"><rect x="107" y="20" width="44" height="216" fill="#e9e4da"/><circle cx="128" cy="96" r="48" fill="#07080a" stroke="#e5323b" stroke-width="16"/><circle cx="128" cy="96" r="16" fill="#e5323b"/></svg>';
  function headerLogo(root, on) {
    var sr = root.shadowRoot;
    var logo = sr.getElementById("igor-logo"), pad = sr.getElementById("igor-logo-pad");
    var bar = on ? sr.querySelector(".toolbar") : null;
    var r = bar ? bar.getBoundingClientRect() : null;
    if (!r || r.height < 20) {
      if (logo) logo.remove();
      if (pad) pad.remove();
      return;
    }
    // At the bar's left edge; the « ☰ » button, when there is one, and the
    // tabs move right by the same room.
    var left = r.left + 12;
    if (!logo) {
      logo = document.createElement("div");
      logo.id = "igor-logo";
      logo.innerHTML = EYE_SVG;
      logo.style.cssText = "position:fixed;z-index:5;width:22px;height:22px;pointer-events:none;";
      sr.appendChild(logo);
    }
    logo.style.left = Math.round(left) + "px";
    logo.style.top = Math.round(r.top + (r.height - 22) / 2) + "px";
    var css = ".toolbar { padding-left: 44px !important; }";
    if (!pad) { pad = document.createElement("style"); pad.id = "igor-logo-pad"; sr.appendChild(pad); }
    if (pad.textContent !== css) pad.textContent = css;
  }
  setInterval(function () {
    var root = lovelaceRoot();
    if (!root || !root.shadowRoot) return;
    var style = root.shadowRoot.getElementById("igor-nohead");
    var want = wantsNoHeader(root);
    if (want && !style) {
      style = document.createElement("style");
      style.id = "igor-nohead";
      style.textContent = NOHEAD_CSS;
      root.shadowRoot.appendChild(style);
      window.dispatchEvent(new Event("resize"));
    } else if (!want && style) {
      style.remove();
      window.dispatchEvent(new Event("resize"));
    }
    // The « ☰ » button gone from the dashboards (theme igor-hide-menu), tabs kept.
    var noMenu = wantsNoMenu(root);
    var mstyle = root.shadowRoot.getElementById("igor-nomenu");
    if (noMenu && !mstyle) {
      mstyle = document.createElement("style");
      mstyle.id = "igor-nomenu";
      mstyle.textContent = "ha-menu-button { display: none !important; }";
      root.shadowRoot.appendChild(mstyle);
    } else if (!noMenu && mstyle) {
      mstyle.remove();
    }
    // Igor's eye at the left of Home Assistant's top bar (theme
    // igor-header-logo), as on the wall: drawn over the bar, the bar's
    // content moved aside to make room.
    headerLogo(root, !want && wantsLogo(root));
    // A wide screen keeps Home Assistant's sidebar docked on the left: on
    // the kiosk, or without the menu button, it goes too (this device only;
    // a wall's « Menu » button still opens it).
    want = want || noMenu;
    var ha = document.querySelector("home-assistant");
    if (want && ha && ha.hass && ha.hass.dockedSidebar && ha.hass.dockedSidebar !== "always_hidden" && !sidebarDone) {
      sidebarDone = true;
      ha.dispatchEvent(new CustomEvent("hass-dock-sidebar", { detail: { dock: "always_hidden" } }));
    }
  }, 1000);
  var sidebarDone = false;


