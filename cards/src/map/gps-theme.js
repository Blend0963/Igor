  // ----- Igor Explorer dressed as the application (croquis 59) -----
  // Warm charcoal, panels #1B1A18 with soft corners, Barlow, Igor's eye to
  // speak to him, tiles tinted by family, the route in blue, the position in
  // red. Only the look lives here: the card's markup keeps its ids and its
  // logic; this sheet comes after the card's own and wins over it (#card).
  // The same values as the croquis' maquette (and the Android application).
  var GPS_DA = { fond: "#131211", carte: "#1B1A18", carte2: "#22201E", trait: "#2C2A27", texte: "#ECE7DE", pale: "#9A948A", sourd: "#6B665E",
    rouge: "#E0372F", ambre: "#E2A94A", vert: "#5CC28F", bleu: "#6CC4F5", violet: "#B48CE0", cyan: "#59D0E0" };
  // Igor's eye: a ring and its pupil, in his red.
  function gpsEye(size) {
    return '<svg class="eye" viewBox="0 0 256 256" width="' + (size || 22) + '" height="' + (size || 22) + '" aria-hidden="true"><circle cx="128" cy="128" r="105" fill="none" stroke="' + GPS_DA.rouge +
      '" stroke-width="36"/><circle cx="128" cy="128" r="46" fill="' + GPS_DA.rouge + '"/></svg>';
  }
  // Barlow (shipped in frontend/fonts, OFL): declared once by the page — a
  // font declared inside a shadow root is not seen by the browser.
  function gpsBarlowDeclare() {
    if (document.getElementById("igor-barlow")) return;
    var st = document.createElement("style"); st.id = "igor-barlow";
    var LAT = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
    var EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";
    st.textContent = [300, 400, 500].map(function (w) {
      return [["latin", LAT], ["latin-ext", EXT]].map(function (r) {
        return "@font-face{font-family:'Igor Barlow';font-style:normal;font-weight:" + w + ";font-display:swap;src:url(/nives_static/fonts/barlow-" + r[0] + "-" + w + "-normal.woff2) format('woff2');unicode-range:" + r[1] + "}";
      }).join("");
    }).join("");
    document.head.appendChild(st);
  }
  var GPS_EYE_URL = "url(\"data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><circle cx="128" cy="128" r="105" fill="none" stroke="#E0372F" stroke-width="36"/><circle cx="128" cy="128" r="46" fill="#E0372F"/></svg>') + "\")";
  // A colour mixed into the raised panel (a tinted tile): k at p %.
  function gpsMix(k, p) { return "color-mix(in srgb, " + k + " " + (p || 17) + "%, " + GPS_DA.carte2 + ")"; }
  var GPS_THEME_CSS = (function (C) {
    var F = "'Igor Barlow', Barlow, 'Igor Rubik', Rubik, Roboto, sans-serif";
    var PANEL = "background: " + C.carte + "F2; border: 1px solid " + C.trait + "; box-shadow: 0 6px 18px rgba(0,0,0,.4);";
    var TILE = "background: " + C.carte2 + "; border: 1px solid " + C.trait + "; border-radius: 14px; color: " + C.texte + ";";
    var MAIN = "background: " + gpsMix(C.bleu, 22) + "; border-color: color-mix(in srgb, " + C.bleu + " 65%, transparent); color: " + C.bleu + ";";
    // A switch (croquis: « Sur la carte ») drawn without a pseudo-element: an input keeps none.
    var SW_OFF = "radial-gradient(circle at 12px 12px, " + C.pale + " 8.5px, transparent 9px), " + C.trait;
    var SW_ON = "radial-gradient(circle at 30px 12px, " + C.fond + " 8.5px, transparent 9px), " + C.vert;
    return [
      // The colours every window reads, the same by day and by night: the
      // map follows the hour, the panels stay dark, as the whole application.
      "#card { --ui: " + C.carte + "F5; --ui2: " + C.carte2 + "; --bd: " + C.trait + "; --tx: " + C.texte + "; --dim: " + C.pale + "; --acc: " + C.bleu + "; --accTx: " + C.fond + "; --sh: 0 6px 18px rgba(0,0,0,.45);",
      "  --ig-sourd: " + C.sourd + "; --ig-rouge: " + C.rouge + "; --ig-ambre: " + C.ambre + "; --ig-vert: " + C.vert + "; --ig-violet: " + C.violet + "; background: " + C.fond + "; }",
      "#card, #card *:not(ha-icon), #card .pvig, #card .pvig *:not(ha-icon), #card .mappick, #card .mappick *:not(ha-icon) { font-family: " + F + " !important; }",
      "#card .msg { color: " + C.pale + "; font-size: 15px; }",
      // ----- The buttons: round-cornered keys over the map -----
      "#card .btns button { width: 48px; height: 48px; border-radius: 14px; " + PANEL + " color: " + C.pale + "; --mdc-icon-size: 22px; }",
      "#card .btns button.on { color: " + C.texte + "; border-color: " + C.rouge + "88; }",
      "#card.full .btns button { width: 56px; height: 56px; --mdc-icon-size: 26px; }",
      "#card.portrait .btns button { width: 44px; height: 44px; --mdc-icon-size: 21px; }",
      "#card.rail .btns button { width: 124px; height: 52px; font-size: 15px; letter-spacing: 0 !important; text-transform: none; color: " + C.texte + "; --mdc-icon-size: 20px; }",
      "#card.rail .btns button ha-icon { color: " + C.pale + "; }",
      // Igor's eye in the search bar: a touch asks him.
      "#card .dmic { width: 38px; height: 38px; border-radius: 11px; border: 0; background: " + C.carte2 + "; color: " + C.rouge + "; }",
      "#card .dmic .eye { display: block; } #card .dmic.on { background: " + gpsMix(C.rouge, 30) + "; } #card .dmic.on .eye { animation: igor-eye 1s ease-in-out infinite; } @keyframes igor-eye { 50% { transform: scale(.8); } }",
      "#card .panel button.igo .eye { flex: none; }",
      // ----- controls: dock — the phone (croquis 59, 1 to 10) -----
      "#card.dock .dbar { height: 52px; border-radius: 16px; padding: 0 8px 0 14px; " + PANEL + " color: " + C.pale + "; font-size: 16px; } #card.dock .dbar > ha-icon { color: " + C.pale + "; }",
      // The five entries along the bottom, flush with the screen's edge.
      "#card.dock .btns { left: 0 !important; right: 0 !important; bottom: 0 !important; gap: 0; padding: 8px 6px env(safe-area-inset-bottom, 0px); height: calc(76px + env(safe-area-inset-bottom, 0px)); box-sizing: border-box; align-items: flex-start;",
      "  background: " + C.carte + "; border-top: 1px solid " + C.trait + "; }",
      "#card.dock .btns button { position: relative; height: 56px !important; border-radius: 0 !important; background: none; border: 0; box-shadow: none; color: " + C.sourd + "; gap: 5px; font-size: 12.5px; justify-content: flex-start; padding-top: 4px; }",
      "#card.dock .btns button.on { background: none; border: 0; color: " + C.texte + "; }",
      "#card.dock .btns button.on::before { content: ''; position: absolute; left: 50%; bottom: 4px; width: 22px; height: 2px; margin-left: -11px; border-radius: 2px; background: " + C.rouge + "; }",
      "#card.dock #fuel { order: 1; } #card.dock #overview { order: 2; } #card.dock #places { order: 3; } #card.dock #around { order: 4; } #card.dock #layers { order: 5; } #card.dock #voice { order: 6; }",
      // The keys on the right: compass (« Nord »), the way back, my position.
      "#card.dock .dside { top: calc(80px + var(--st)); bottom: auto; right: calc(var(--gx) - 6px); }",
      "#card.dock.guiding .dside { top: auto; bottom: calc(188px + var(--sb)); }",
      "#card.dock .dside button { width: 48px; height: 48px; border-radius: 14px; " + PANEL + " color: " + C.pale + "; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; --mdc-icon-size: 20px; }",
      "#card.dock .dside #orient::after { content: attr(data-l); font-size: 11px; color: " + C.pale + "; }",
      "#card.dock #locate[data-st=live] { color: " + C.texte + "; background: " + C.carte + "F2; border-color: " + C.rouge + "88; } #card.dock #locate[data-st=live] ha-icon { color: " + C.rouge + "; }",
      "#card.dock #locate[data-st=denied] { color: " + C.rouge + "; border-color: " + C.rouge + "; } #card.dock #locate[data-st=off] { color: " + C.sourd + "; }",
      // What sits above the bar: 12 px over it.
      "#card.dock .eta { bottom: calc(88px + var(--sb)); } #card.dock .street { bottom: calc(88px + var(--sb)); } #card.dock.guiding .street { bottom: calc(158px + var(--sb)); }",
      "#card.dock .hud.sp { bottom: calc(130px + var(--sb)); } #card.dock.guiding .hud.sp { bottom: calc(198px + var(--sb)); }",
      "#card.dock .hud.lim { bottom: calc(135px + var(--sb)); } #card.dock.guiding .hud.lim { bottom: calc(203px + var(--sb)); }",
      "#card.dock .toast { bottom: calc(130px + var(--sb)) !important; } #card.dock.guiding .toast { bottom: calc(198px + var(--sb)) !important; }",
      "#card.dock .toast { right: var(--gx) !important; }",
      // ----- Guidance: the next turn large on top, the rest of the way below -----
      "#card .nav { border-radius: 18px; " + PANEL + " border-left: 1px solid " + C.trait + "; padding: 12px 14px; gap: 14px; color: " + C.texte + "; --mdc-icon-size: 40px; }",
      // Croquis 78 : la flèche d'Igor en cyan, comme sur l'autoradio (l'ambre reste au calcul et à la route déviée).
      "#card .nav > .fl { width: 62px; height: 62px; border-radius: 14px; display: grid; place-items: center; background: " + gpsMix(C.cyan, 22) + "; color: " + C.cyan + "; --fleche-fond: " + gpsMix(C.cyan, 22) + "; }",
      "#card .nav.arrived > .fl { background: " + gpsMix(C.vert, 22) + "; color: " + C.vert + "; --fleche-fond: " + gpsMix(C.vert, 22) + "; } #card .nav.wait > .fl { background: " + gpsMix(C.ambre, 22) + "; color: " + C.ambre + "; } #card .nav .fl ha-icon { color: inherit; }",
      "#card .nav .d { font-size: 30px; font-weight: 300; } #card .nav .t { font-size: 18px; color: " + C.texte + "; margin-top: 3px; } #card .nav .x { font-size: 13px; color: " + C.sourd + "; }",
      "#card.portrait .nav { --mdc-icon-size: 32px; } #card.portrait .nav > .fl { width: 52px; height: 52px; } #card.portrait .nav .d { font-size: 26px; } #card.portrait .nav .t { font-size: 15px; }",
      "#card .shield { border-radius: 4px; font-family: 'Barlow Condensed', 'Igor Barlow', sans-serif !important; font-weight: 600; font-size: 0.8em; } #card .nav .shield { font-size: 14px; }",
      "#card .eta { border-radius: 18px; " + PANEL + " color: " + C.texte + "; padding: 10px 16px; }",
      "#card .eta b { font-size: 26px; font-weight: 300; } #card .eta b small { font-size: 13px; color: " + C.pale + "; }",
      "#card .eta span { border-left-color: " + C.trait + "; color: " + C.pale + "; font-size: 13px; } #card .eta span i { color: " + C.texte + "; font-size: 16px; } #card .eta .st { border-left-color: " + C.trait + "; color: " + C.texte + "; }",
      "#card.portrait .eta b { font-size: 22px; }",
      "#card .speed { border-radius: 12px; " + PANEL + " color: " + C.texte + "; } #card .speed b { font-weight: 400; } #card .speed span { color: " + C.sourd + "; letter-spacing: 0 !important; }",
      "#card .speed.over { color: " + C.rouge + "; border-color: " + C.rouge + "; }",
      "#card .street { border-radius: 12px; " + PANEL + " color: " + C.texte + "; font-size: 15px; }",
      "#card .toast { border-radius: 12px; " + PANEL + " border-left: 4px solid " + C.ambre + "; color: " + C.texte + "; font-size: 15px; } #card .toast b { color: " + C.ambre + "; } #card .toast button { border-color: " + C.trait + "; color: " + C.pale + "; border-radius: 8px; }",
      "#card .snap { color: " + C.sourd + "; } #card .snap.dr { color: " + C.ambre + "; }",
      // The way left as a bar: blue, the car's place a red dot.
      "#card .tbar { border-radius: 14px; " + PANEL + " color: " + C.pale + "; } #card .tbar .tk { background: " + C.bleu + "; } #card .tbar b { color: " + C.texte + "; font-weight: 500; }",
      "#card .tbar .tk u { background: " + C.rouge + "; border-color: " + C.texte + "; } #card .tbar.in { border-color: " + C.rouge + "; } #card .tbar.in .top { color: " + C.rouge + "; }",
      // A warning: a tinted tile, its colour by kind (red camera, amber incident, green end).
      "#card .alert { border-radius: 14px; background: " + gpsMix(C.rouge, 24) + "; border: 1px solid " + C.rouge + "; color: " + C.texte + "; }",
      "#card .alert b { color: " + C.texte + "; letter-spacing: 0 !important; } #card .alert .bar2 { border-radius: 2px; } #card .alert .bar2 i { background: " + C.rouge + "; }",
      "#card .alert.ok { background: " + gpsMix(C.vert, 22) + "; border-color: " + C.vert + "; } #card .alert.ok .bar2 i { background: " + C.vert + "; }",
      "#card .alert.inc { background: " + gpsMix(C.ambre, 22) + "; border-color: " + C.ambre + "; } #card .alert.inc .bar2 i { background: " + C.ambre + "; }",
      "#card .glow { border-color: " + C.rouge + "; box-shadow: inset 0 0 40px rgba(224,55,47,.5); }",
      "#card .jinset { border-radius: 18px; border-color: " + C.trait + "; }",
      "#card .ask { border-radius: 18px; background: " + C.carte + "; border: 1px solid " + C.rouge + "; color: " + C.texte + "; } #card .ask > ha-icon { color: " + C.rouge + "; } #card .ask b { font-size: 21px; font-weight: 500; } #card .ask .q div { color: " + C.pale + "; }",
      "#card .ask button { " + TILE + " min-height: 52px; } #card .ask button.yes { background: " + gpsMix(C.rouge, 30) + "; border-color: " + C.rouge + "; color: " + C.texte + "; }",
      // ----- The windows: search, routes, stations, walking -----
      "#card .panel { background: " + C.fond + "; color: " + C.texte + "; padding: 16px; gap: 12px; }",
      "#card .panel .ph { color: " + C.sourd + "; font-size: 12px; font-weight: 500; letter-spacing: .06em !important; text-transform: uppercase; }",
      "#card .panel input { background: " + C.carte + "; border: 1px solid " + C.trait + "; border-radius: 16px; color: " + C.texte + "; font-size: 16px; padding: 14px; }",
      "#card .panel input:focus { outline: none; border-color: " + C.bleu + "99; }",
      "#card .panel button { " + TILE + " font-size: 15.5px; } #card .panel button ha-icon { color: " + C.pale + "; } #card .panel button.ic { width: 44px; height: 44px; border-radius: 12px; } #card .panel button.ic ha-icon { color: " + C.texte + "; }",
      "#card .panel button.go { " + MAIN + " } #card .panel button.go ha-icon { color: " + C.bleu + "; }",
      "#card .panel button.igo { background: " + C.carte2 + "; border-color: " + C.trait + "; color: " + C.texte + "; }",
      "#card .panel button.stop { background: " + gpsMix(C.rouge, 18) + "; border-color: color-mix(in srgb, " + C.rouge + " 55%, transparent); color: " + C.rouge + "; }",
      "#card .panel .list small, #card .panel .note { color: " + C.pale + "; }",
      "#card .panel .row2 .via ha-icon { color: " + C.ambre + "; }",
      "#card .modes button { border-radius: 14px; background: " + C.carte2 + "; border: 1px solid " + C.trait + "; color: " + C.pale + "; font-size: 12.5px; padding: 10px 2px; }",
      "#card .modes button.on { " + MAIN + " }",
      "#card .trow { border-radius: 14px; background: " + C.carte + "; border-color: " + C.trait + "; } #card .trow > ha-icon { color: " + C.rouge + "; } #card .trow.via > ha-icon { color: " + C.ambre + "; }",
      "#card .trow .tt small { color: " + C.sourd + "; letter-spacing: .04em !important; } #card .trow .del { border-radius: 10px; background: " + C.carte2 + "; border-color: " + C.trait + "; color: " + C.pale + "; } #card .trow .tat { font-weight: 400; }",
      "#card .hrow, #card .hgpx { border-radius: 14px; background: " + C.carte + "; border-color: " + C.trait + "; color: " + C.texte + "; } #card .hrow ha-icon { color: " + C.vert + "; } #card .hrow small, #card .hgpx small { color: " + C.pale + "; }",
      "#card .hgpx button { border-radius: 10px; background: " + C.carte2 + "; border-color: " + C.trait + "; color: " + C.texte + "; }",
      "#card .hsw { border-radius: 12px; border: 0; background: " + C.trait + "; color: " + C.pale + "; } #card .hsw.on { background: " + C.vert + "; color: " + C.fond + "; }",
      // The routes: a sheet from the bottom; the one chosen blue, the others grey.
      "#card .rpanel.sheet { background: " + C.carte + "F7; border-top: 1px solid " + C.trait + "; border-radius: 24px 24px 0 0; padding: 12px 16px 16px; box-shadow: 0 -8px 24px rgba(0,0,0,.4); }",
      "#card .rpanel .ph { color: " + C.texte + "; text-transform: none; letter-spacing: 0 !important; font-size: 15px; font-weight: 400; }",
      "#card .rpanel .ropt { border-radius: 16px; background: " + C.carte2 + "; border: 1px solid " + C.trait + "; padding: 12px 14px; align-items: flex-start; }",
      "#card .rpanel .ropt.sel { background: " + gpsMix(C.bleu, 14) + "; border-color: " + C.bleu + "99; } #card .rpanel .ropt b { font-size: 24px; font-weight: 300; } #card .rpanel .ropt.sel b { color: " + C.bleu + "; }",
      "#card .rpanel .ropt small { color: " + C.pale + "; } #card .rpanel .ropt .r { color: " + C.texte + "; } #card .rpanel .ropt .cost { color: " + C.pale + "; } #card .rpanel .ropt .cost strong { color: " + C.texte + "; } #card .rpanel .ropt .cost em { color: " + C.violet + "; }",
      "#card .rpanel .ropt .wxl { color: " + C.bleu + "; } #card .rpanel .ropt .wxl.bad { color: " + C.ambre + "; }",
      "#card .rpanel .seg button { height: 54px; font-size: 17px; } #card .rpanel .seg button.on { " + MAIN + " }",
      "#card .eur { color: " + C.ambre + "; } #card .lez { color: " + C.vert + "; border-color: " + C.vert + "; border-radius: 6px; }",
      // The stations: the cheapest green, the prices in their own card.
      "#card .fpanel .fsort button { border-radius: 10px; color: " + C.pale + "; } #card .fpanel .fsort button.on { " + MAIN + " }",
      "#card .fpanel .row2 .fpz { font-weight: 400; color: " + C.texte + "; } #card .fpanel .row2.best .fpz { color: " + C.vert + "; } #card .fpanel .row2.best > button:first-child { background: " + gpsMix(C.vert, 12) + "; border-color: color-mix(in srgb, " + C.vert + " 45%, transparent); }",
      "#card .fpanel .vp, #card .fpanel .vp ha-icon { color: " + C.bleu + "; }",
      "#card .pprice { background: rgba(10,9,8,.6); } #card .pprice .pp-card { background: " + C.carte + "F7; border-color: " + C.trait + "; border-radius: 18px; padding: 14px 16px; }",
      "#card .pprice .pph span, #card .pprice .pp-list .fl { font-weight: 500; color: " + C.texte + "; } #card .pprice .pp-addr, #card .pprice .pp-list .fl small { color: " + C.pale + "; } #card .pprice .pp-list .fl { border-top-color: " + C.trait + "; }",
      "#card .ftag { border-radius: 8px; background: " + C.carte + "EB; border-color: " + C.trait + "; color: " + C.texte + "; font-weight: 500; }",
      // ----- Calques: a title, sections, a switch a line -----
      // The scrolling windows keep a hint of transparency (F7): an opaque one
      // was painted past its own bottom by Chromium (seen on the test bench).
      "#card .lpanel { border-radius: 18px; background: " + C.carte + "F7; border: 1px solid " + C.trait + "; box-shadow: 0 10px 30px rgba(0,0,0,.5); padding: 14px 16px; gap: 0; min-width: 260px; }",
      "#card .lpanel > b:first-child { color: " + C.texte + "; font-size: 21px; font-weight: 400; letter-spacing: 0 !important; text-transform: none; margin-bottom: 8px; }",
      "#card .lpanel label { padding: 10px 0; border-bottom: 1px solid " + C.trait + "; font-size: 15.5px; color: " + C.texte + "; gap: 12px; } #card .lpanel label:last-child { border-bottom: 0; }",
      "#card .lpanel label .dot { width: 12px; height: 12px; box-shadow: none; }",
      "#card .lpanel input[type=checkbox] { order: 3; margin-left: auto; -webkit-appearance: none; appearance: none; width: 42px; height: 24px; border-radius: 12px; background: " + SW_OFF + "; cursor: pointer; flex: none; }",
      "#card .lpanel input[type=checkbox]:checked { background: " + SW_ON + "; }",
      // Room kept for « Fond de carte » (vignettes) and « Éclairage » (a row of
      // pills), drawn by the layers' panel: .lp-sec, .lp-bases, .lp-pills.
      "#card .lp-sec { color: " + C.sourd + "; font-size: 12px; font-weight: 500; letter-spacing: .06em !important; text-transform: uppercase; margin: 12px 2px 8px; }",
      "#card .lp-bases { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 8px; }",
      "#card .lp-bases button { font: inherit; font-size: 12.5px; color: " + C.pale + "; background: none; border: 0; padding: 0; display: flex; flex-direction: column; align-items: center; gap: 5px; cursor: pointer; }",
      "#card .lp-bases button i { display: block; width: 100%; height: 64px; border-radius: 12px; background: linear-gradient(135deg, var(--bg, #302D29), #2B2925) center / cover; border: 2px solid " + C.trait + "; box-sizing: border-box; }",
      "#card .lp-bases button.on { color: " + C.texte + "; } #card .lp-bases button.on i { border-color: " + C.rouge + "; }",
      // Les deux thèmes (Igor, Mapbox) : deux grandes vignettes, et la note quand Mapbox manque.
      "#card .lp-bases.lp-themes { grid-template-columns: repeat(2, minmax(0, 160px)); } #card .lp-themes button i { height: 72px; }",
      "#card .lp-note { color: " + C.sourd + "; font-size: 12.5px; margin: 8px 2px 0; }",
      "#card .lp-pills { display: flex; flex-wrap: wrap; gap: 6px; }",
      "#card .lp-pills button { font: inherit; font-size: 13.5px; padding: 7px 12px; border-radius: 10px; background: " + C.carte2 + "; border: 1px solid " + C.trait + "; color: " + C.pale + "; cursor: pointer; }",
      "#card .lp-pills button.on { " + MAIN + " }",
      // On a phone, the layers rise from the bottom as a sheet (croquis 59, 7).
      "#card.dock .lpanel, #card.portrait .lpanel { left: 0; right: 0; top: auto; bottom: 0; max-height: 78%; border-radius: 24px 24px 0 0; border-width: 1px 0 0; padding: 10px 18px calc(18px + env(safe-area-inset-bottom, 0px)); z-index: 5; box-shadow: 0 -8px 24px rgba(0,0,0,.4); }",
      "#card.dock .lpanel::before, #card.portrait .lpanel::before { content: ''; display: block; width: 38px; height: 4px; border-radius: 2px; background: " + C.trait + "; margin: 0 auto 12px; }",
      "#card .offbtn { border-radius: 12px; border-color: " + C.bleu + "; color: " + C.bleu + "; }",
      // The « Calques » sheet of the phone (Lieux): switches, then the families' tiles.
      "#card .ptypes { border-radius: 24px; background: " + C.carte + "F7; border-color: " + C.trait + "; padding: 12px 16px 16px; }",
      "#card .ptypes .pt-h b { font-size: 21px; font-weight: 400; } #card .ptypes .pt-h + .pt-c { background: " + C.carte2 + "; border-radius: 16px; padding: 0 14px; gap: 0; }",
      "#card .ptypes .pt-x { border-radius: 12px; } #card .ptypes .pt-all { border-radius: 10px; color: " + C.pale + "; }",
      "#card .ptypes .pt-c button { opacity: 1; background: none; border: 0; border-bottom: 1px solid " + C.trait + "; border-radius: 0; padding: 0; min-height: 58px; color: " + C.texte + "; font-size: 15.5px; }",
      "#card .ptypes .pt-c button:last-child { border-bottom: 0; } #card .ptypes .pt-c button ha-icon { color: " + C.pale + "; } #card .ptypes .pt-c button > span { flex: 1; } #card .ptypes .pt-c small { color: " + C.sourd + "; font-size: 12.5px; }",
      "#card .ptypes .pt-c button::after { content: ''; flex: none; width: 42px; height: 24px; border-radius: 12px; background: " + SW_OFF + "; }",
      "#card .ptypes .pt-c button.on { border-color: " + C.trait + "; } #card .ptypes .pt-c button.on::after { background: " + SW_ON + "; } #card .ptypes .pt-c button.on ha-icon { color: " + C.bleu + "; }",
      "#card .ptypes .pt-c button.gpx { border-style: solid; border-color: " + C.trait + "; } #card .ptypes .pt-c button.gpx::after { content: '›'; width: auto; height: auto; background: none; color: " + C.pale + "; font-size: 26px; }",
      "#card .ptypes .pt-g { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); }",
      "#card .ptypes .pt-g button { opacity: .55; border-radius: 14px; min-height: 52px; font-size: 14px; }",
      "#card .ptypes .pt-g button.on { opacity: 1; background: color-mix(in srgb, var(--fc) 17%, " + C.carte2 + "); border-color: color-mix(in srgb, var(--fc) 40%, transparent); }",
      // ----- A place: the vignette, its actions in tiles, Igor's words marked with his eye -----
      "#card .pvig { border-radius: 20px; background: " + C.carte + "F7; border-color: " + C.trait + "; color: " + C.texte + "; }",
      "#card .pv-h { padding: 14px 16px 10px; gap: 12px; } #card .pv-h > i { width: 46px; height: 46px; border-radius: 13px; }",
      "#card .pv-n b { font-size: 21px; font-weight: 400; } #card .pv-n small { font-size: 13.5px; color: " + C.pale + "; } #card .pv-d b { font-size: 20px; font-weight: 400; } #card .pv-d small { color: " + C.sourd + "; }",
      "#card .pv-c { border-radius: 11px; background: " + C.carte2 + "; border-color: " + C.trait + "; }",
      "#card .pv-r { padding: 0 16px 10px; gap: 6px 8px; font-size: 13.5px; } #card .pv-open { color: " + C.vert + "; } #card .pv-shut { color: " + C.rouge + "; } #card .pv-star { color: " + C.ambre + "; }",
      "#card .pv-kv { padding: 0 16px; } #card .pv-kv > div { border-top-color: " + C.trait + "; font-size: 13.5px; } #card .pv-kv span { color: " + C.sourd + "; }",
      "#card .pv-dep { margin: 0 16px 8px; } #card .pv-dep .dp { border-top-color: " + C.trait + "; } #card .pv-dep .dp b { font-weight: 500; } #card .pv-dep .dp b.rt { color: " + C.vert + "; }",
      "#card .pv-x, #card .pv-w { margin: 8px 16px 0; padding: 10px 12px; border-radius: 14px; background: " + C.carte2 + "; font-size: 14.5px; line-height: 1.4; }",
      "#card .pv-x:not(:has(.pv-src)):not(:has(.pf)) { padding-left: 42px; background: " + GPS_EYE_URL + " 12px 11px / 20px 20px no-repeat, " + C.carte2 + "; }",
      "#card .pv-x p:first-child { margin-top: 0; } #card .pv-src { color: " + C.sourd + "; letter-spacing: .06em !important; }",
      "#card .pv-a { display: grid; grid-template-columns: repeat(auto-fit, minmax(62px, 1fr)); gap: 8px; padding: 12px 16px 16px; }",
      "#card .pv-a button { height: 62px; " + TILE + " font-size: 13px; gap: 5px; } #card .pv-a button ha-icon { color: " + C.pale + "; }",
      "#card .pv-a button.on { " + MAIN + " grid-column: span 1; } #card .pv-a button.on ha-icon { color: " + C.bleu + "; }",
      "#card .pv-l { padding: 0 16px 12px; } #card .pv-l a { border-radius: 10px; background: " + C.carte2 + "; border-color: " + C.trait + "; }",
      "#card .pv-t { background: " + C.carte2 + "; } #card .pv-t i { background: " + C.rouge + "; }",
      // On a phone the vignette rises from the bottom, as the application's sheets.
      "#card.dock .pvig, #card.portrait .pvig { left: 0 !important; right: 0 !important; top: auto !important; bottom: 0 !important; width: auto !important; max-height: 78%; overflow-y: auto; border-radius: 24px 24px 0 0; border-width: 1px 0 0; z-index: 6 !important;",
      "  padding-bottom: env(safe-area-inset-bottom, 0px); box-shadow: 0 -8px 24px rgba(0,0,0,.4); }",
      "#card.dock .pvig::before, #card.portrait .pvig::before { content: ''; display: block; width: 38px; height: 4px; border-radius: 2px; background: " + C.trait + "; margin: 10px auto 0; }",
      // Igor's answer over the map: his eye on the left edge, in red.
      "#card .igans { border-radius: 16px; border-left: 4px solid " + C.rouge + "; } #card .igans .ih { color: " + C.sourd + "; letter-spacing: .06em !important; } #card .igans .ih ha-icon { color: " + C.rouge + "; }",
      "#card .igans .it { font-size: 15px; } #card .igans .ix, #card .igans .ip button { border-radius: 10px; } #card .igans .ip button { " + MAIN + " }",
      "#card .leavechip, #card .parkbar { border-radius: 16px; } #card .leavechip .lv-go { border-radius: 12px; " + MAIN + " border: 1px solid; } #card .leavechip .lv-x, #card .parkbar .pk-x { border-radius: 10px; }",
      "#card .parkbar .pk-h ha-icon { color: " + C.bleu + "; } #card .parkbar .pk-r i { background: " + gpsMix(C.bleu, 30) + "; color: " + C.bleu + "; border-radius: 8px; }",
      "#card .mappick { border-radius: 16px; background: " + C.carte + "; } #card .mappick button { border-radius: 12px; } #card .mappick > button:first-of-type { " + MAIN + " } #card .mappick > button:first-of-type ha-icon { color: " + C.bleu + "; }",
      "#card .rc-float { border-radius: 14px; " + PANEL + " color: " + C.texte + "; } #card .alttag { border-radius: 12px; background: " + C.carte + "EB; border-color: " + C.trait + "; }",
      "#card .alttag.win { color: " + C.vert + "; border-color: " + C.vert + "; } #card .alttag.lose { color: " + C.ambre + "; border-color: " + C.ambre + "; }",
      // « Autour de moi »: the same panels and chips.
      "#card .ar-tag .c { background: " + C.carte + "EB; border-color: " + C.trait + "; border-radius: 14px; } #card .ar-tag small { color: " + C.pale + "; } #card .ar-tag.pin .c { border-color: " + C.ambre + "; }",
      "#card .ar-edge { background: " + C.carte + "D9; border-color: " + C.trait + "; } #card .ar-x { background: " + C.carte + "D9; border-color: " + C.trait + "; } #card .ar-hd { color: " + C.ambre + "; } #card .ar-comp b.n { color: " + C.rouge + "; }",
      "#card .ar-chips button, #card .ar-cb { background: " + C.carte2 + "; border-color: " + C.trait + "; color: " + C.texte + "; border-radius: 10px; } #card .ar-chips button.on { " + MAIN + " }",
      "#card .ar-cb.on { background: " + gpsMix(C.ambre, 25) + "; border-color: " + C.ambre + "; } #card .ar-back { border-radius: 12px; " + MAIN + " border: 1px solid; }",
      // Me: a red dot on foot (its beam: the way faced).
      "#card .medot b { width: 18px; height: 18px; background: " + C.rouge + "; border: 3px solid " + C.texte + "; box-shadow: 0 0 0 9px rgba(224,55,47,.19), 0 3px 10px rgba(0,0,0,.6); }",
      "#card .medot .halo { background: rgba(224,55,47,.18); }",
      "#card .medot .beam::before { background: radial-gradient(52px 46px at 50% 100%, rgba(224,55,47,.5), rgba(224,55,47,0) 75%); }",
      "#card .homemk .hm-ic { background: " + C.ambre + "; } #card .homemk .hm-t { color: " + C.ambre + "; border-color: " + C.ambre + "; background: " + C.carte + "D9; }"
    ].join("\n");
  })(GPS_DA);
