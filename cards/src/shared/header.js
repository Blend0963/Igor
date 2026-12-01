// Igor's wall dashboard: cards for a tablet screen filled to the bottom, in
// the style of the Igor Journal theme. Home Assistant loads this on every
// page (frontend.add_extra_js_url) next to igor-tablet.js.
//
//   custom:igor-wall          the whole screen: a status bar on top (one
//                             line that scrolls through the machines) and
//                             columns of cards that reach the bottom
//   custom:igor-journal-card  Igor's last exchanges, "historique" opens all
//   custom:igor-notifications-card  Home Assistant's notifications, waiting and sent
//   custom:igor-bank-card     a bank integration's accounts, month, categories, budgets, operations
//   custom:igor-docker-card   the containers of a Portainer endpoint
//   custom:igor-net-card      a router's traffic over the last hour
//   custom:igor-energy-card   power now and hour by hour today
//   custom:igor-camera-card   a camera's picture, refreshed every few seconds
//   custom:igor-news-card     the newest headlines of an RSS or Atom feed
//   custom:igor-dns-card      AdGuard Home's DNS queries, live (administrators)
//   custom:igor-map-card      where those queries' answers point to, on a world map
//   custom:igor-wifi-card     who is on which Wi-Fi (OpenWrt access points)
//   custom:igor-netmap-card   the network by VLAN around OPNsense, to look after it
//   custom:igor-talkers-card  the busiest devices through the router
//   custom:igor-wifi-scan-card  the Wi-Fi networks around (OpenWrt scan)
//
// And the "Igor Journal (tablette)" theme: its --igor-hide-header variable
// hides Home Assistant's top bar on the device that uses it, on the pages
// that show an igor-wall only (other dashboards keep their tabs). The bar
// comes back while editing the dashboard (?edit=1) or with ?barre in the address.
//
// Written plainly for old tablets: no animation but the status bar's one
// transform, no timer faster than a second, history read once a minute.
(function () {
  "use strict";
  if (window.__igorWall) return;
  window.__igorWall = true;

  var MONO = "ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, 'Roboto Mono', 'DejaVu Sans Mono', monospace";
  // The look follows the theme: its face (--igor-font, else the monospace
  // one), its titles (--igor-title-font), whether labels are in capitals
  // (--igor-upper) and how far apart their letters are (--igor-track, a
  // factor), the cards' padding (--igor-pad), the red mark of a column's
  // title (--igor-mark), the size of the letters (--igor-zoom, a factor), the
  // room between cards (--igor-gap, --igor-gap-card), a lit tile (--igor-lit-bg,
  // --igor-lit-fg, --igor-lit-dim, --igor-lit-border). A theme that sets none of them changes nothing.
  var FONT = "var(--igor-font, " + MONO + ")";
  var TITLE = "var(--igor-title-font, 'Chakra Petch', " + MONO + ")";
  // Rubik ships with the cards; it is fetched only by a theme that names it.
  (function () {
    if (document.getElementById("igor-faces")) return;
    var s = document.createElement("style");
    s.id = "igor-faces";
    s.textContent = [300, 400, 500, 600].map(function (w) {
      return "@font-face{font-family:'Rubik';font-style:normal;font-weight:" + w + ";font-display:swap;src:url(/nives_static/fonts/rubik-latin-" + w + "-normal.woff2) format('woff2')}";
    }).join("");
    document.head.appendChild(s);
  })();
  // Colours follow the theme, with the Igor Journal values when it is not set.
  var BASE = [
    ":host { display: block; --igor-radius: var(--ha-card-border-radius, 3px); --fg: var(--primary-text-color, #d5dbe1); --dim: var(--secondary-text-color, #6b7682); --faint: var(--disabled-text-color, #3d464f);",
    "  --line: var(--divider-color, #1d242c); --card: var(--ha-card-background, var(--card-background-color, #12171c)); --bg: var(--primary-background-color, #0d1014);",
    "  --acc: var(--primary-color, #6cc4f5); --ok: var(--rgb-green-color, 92, 194, 143); --okc: rgb(var(--ok)); --wait: #d9a441; --bad: #e0675f; --track: var(--outline-color, #1f262e);",
    "  font-family: " + FONT + "; }",
    "ha-card { height: 100%; box-sizing: border-box; padding: var(--igor-pad, 8px 10px); display: flex; flex-direction: column; overflow: hidden; color: var(--fg); font-size: calc(12px * var(--igor-zoom, 1)); line-height: 1.35; }",
    ".sub { color: var(--dim); font-size: calc(11px * var(--igor-zoom, 1)); }",
    ".top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; color: var(--fg); padding-bottom: 5px; border-bottom: 1px solid var(--line); margin-bottom: 4px; flex: none; }",
    ".top .t { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".bar { height: 4px; border-radius: var(--igor-radius, 3px); background: var(--track); overflow: hidden; }",
    ".bar i { display: block; height: 100%; background: var(--acc); }",
    ".num { font-variant-numeric: tabular-nums; }",
    ".okc { color: var(--okc); } .warn { color: var(--wait); } .bad { color: var(--bad); }",
    ".axis { display: flex; justify-content: space-between; color: var(--dim); font-size: calc(10px * var(--igor-zoom, 1)); margin-top: 3px; flex: none; }",
    "svg.chart { flex: 1; min-height: 30px; width: 100%; display: block; margin-top: 6px; }",
    ".link { color: var(--acc); cursor: pointer; background: none; border: 0; font: inherit; padding: 0; }",
    ".link:focus-visible { outline: 2px solid var(--acc); outline-offset: 2px; }",
    "[hidden] { display: none !important; }",
    // A list longer than its card scrolls (never a line cut in half), with a thin bar.
    "::-webkit-scrollbar { width: 4px; height: 4px; } ::-webkit-scrollbar-thumb { background: var(--line); } ::-webkit-scrollbar-track { background: transparent; }",
    "* { scrollbar-color: var(--line) transparent; }"
  ].join("\n");

