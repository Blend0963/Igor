  // ----- igor-settings-card: settings as tiles, each opening its window -----
  // A head unit's page does not scroll: lists piled one under the other push
  // the rest out of reach. Here, one tile per subject; a touch opens its
  // window over the page, its fields (texts, numbers, switches), « Fermer ».
  //   type: custom:igor-settings-card
  //   groups:
  //     - name: Favoris du téléphone
  //       icon: mdi:account-star
  //       entities: [ { entity: input_text.contact_1_nom, name: Favori 1 · nom }, … ]
  //   map3d: input_text.igor_carte   # a « Carte 3D » tile: the phone's map, its look (presets, buildings, route, names, ground, light, camera)
  //   screen_lock: true   # a « Cet écran » tile: this device is the car's (locked
  //                       # without the phone, see phone_lock) or a free screen
  class IgorSettingsCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 3; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { padding: 0 0 4px; background: transparent; border: none; box-shadow: none; }",
        // The tiles share the whole width (one row, wrapped by two on a narrow screen).
        ".tiles { display: grid; grid-template-columns: repeat(var(--n, 4), minmax(0, 1fr)); gap: 10px; }",
        "@media (max-width: 700px) { .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } }",
        ".tile { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; padding: 12px 14px; border: 1px solid var(--line); background: var(--card); cursor: pointer; min-height: 72px; box-sizing: border-box; min-width: 0; --mdc-icon-size: 26px; }",
        ".tile ha-icon { flex: none; } .tile > div { min-width: 0; max-width: 100%; } .tile b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
        ".tile b { display: block; font-weight: 400; font-size: 15px; line-height: 1.25; } .tile small { display: block; font-size: 12px; color: var(--dim); margin-top: 4px; line-height: 1.3; }",
        ".tile.car { border-color: #e5a04c; } .tile.car small { color: #e5a04c; }",
        ".ch { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px 16px; } .ch p { margin: 0 0 4px; color: var(--dim); font-size: 14px; line-height: 1.5; }",
        ".ch button { display: flex; align-items: center; gap: 14px; text-align: left; min-height: 64px; padding: 10px 16px; border: 1px solid var(--line); background: var(--card); color: var(--fg); font: inherit; font-size: 16px; cursor: pointer; --mdc-icon-size: 26px; }",
        ".ch button small { display: block; color: var(--dim); font-size: 12px; margin-top: 3px; } .ch button.on { border-color: " + CAR_OK + "; }",
        // The 3D map's window: wide, the presets, the tabs, two columns of settings.
        ":host(.mbx) { --line: var(--m-bd, #1d242c); --card: var(--m-ui2, #12171c); --fg: var(--m-tx, #e8e4dc); --dim: var(--m-dim, #878c95); --acc: var(--m-acc, #59d0e0); font-family: 'Igor Rubik', Rubik, sans-serif; }" +
        ":host(.mbx) .dl { background: var(--m-ui, #0d0f12); border-radius: 14px; box-shadow: 0 10px 30px rgba(0,0,0,.45); overflow: hidden; } :host(.mbx) .dl, :host(.mbx) .dl button { font-family: 'Igor Rubik', Rubik, sans-serif; }" +
        ":host(.mbx) .m3r { border-bottom-color: var(--m-bd, #1a1e24); } :host(.mbx) .m3l i::before { background: var(--m-bd, #22272e); }" +
        ":host(.mbx) .m3g button { border-color: var(--m-bd, #22272e); background: var(--m-ui2, transparent); color: var(--m-tx, #878c95); border-radius: 8px; }" +
        ":host(.mbx) .m3g button.on, :host(.mbx) .sw.on { background: var(--m-acc, #123c44); color: var(--m-accTx, #59d0e0); border-color: var(--m-acc, #59d0e0); }" +
        ":host(.mbx) .m3tt { border-radius: 8px 8px 0 0; } :host(.mbx) .m3tt.on { color: var(--m-acc, #59d0e0); background: var(--m-ui2, transparent); }" +
        ":host(.mbx) .m3l button, :host(.mbx) .sw, :host(.mbx) .b { border-radius: 8px; }",
        ".dl.m3 { width: min(1200px, 97vw); height: 90vh; max-height: 90vh; } .m3s { font-size: 12px; color: var(--dim); margin-right: auto; margin-left: 14px; }",
        ".m3w { padding: 16px; color: " + CAR_WARN + "; font-size: 15px; line-height: 1.5; }",
        ".m3p { display: flex; gap: 8px; padding: 10px 14px; flex: none; } .m3pp { flex: 1; min-width: 0; text-align: left; padding: 8px 12px; border: 1px solid var(--line); background: var(--card); color: var(--fg); font: inherit; cursor: pointer; }",
        ".m3pp b { display: block; font-weight: 400; font-size: 15px; } .m3pp small { display: block; font-size: 11px; color: var(--dim); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .m3pp.on { border-color: var(--acc, #59d0e0); } .m3pp.on b { color: var(--acc, #59d0e0); }",
        ".m3t { display: flex; gap: 6px; padding: 0 14px; flex: none; border-bottom: 1px solid var(--acc, #59d0e0); overflow-x: auto; } .m3tt { padding: 10px 14px; border: 1px solid var(--line); border-bottom: none; background: none; color: var(--dim); font: inherit; font-size: 14px; cursor: pointer; white-space: nowrap; } .m3tt.on { color: var(--acc, #59d0e0); border-color: var(--acc, #59d0e0); background: #111418; }",
        ".m3b { flex: 1; min-height: 0; overflow-y: auto; touch-action: pan-y; overscroll-behavior: contain; display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: max-content; gap: 0 28px; align-content: start; padding: 4px 16px 10px; }",
        "@media (max-width: 900px) { .m3b { grid-template-columns: 1fr; } }",
        ".m3r { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid #1a1e24; font-size: 15px; min-height: 52px; } .m3r small { display: block; color: var(--dim); font-size: 11px; margin-top: 3px; }",
        ".m3r > div:first-child { min-width: 0; flex: 1 1 auto; } .m3r.wide { flex-direction: column; align-items: stretch; gap: 8px; } .m3r.wide .m3g { justify-content: flex-start; flex-wrap: wrap; } .m3r.wide .m3g button { flex: 1 1 auto; }",
        ".m3g { display: flex; flex-wrap: nowrap; flex: none; justify-content: flex-end; gap: 4px; } .m3g button { min-height: 40px; padding: 0 11px; border: 1px solid var(--line); background: none; color: var(--dim); font: inherit; font-size: 13px; cursor: pointer; } .m3g button.on { background: #123c44; color: var(--acc, #59d0e0); border-color: var(--acc, #59d0e0); }",
        ".m3l { display: grid; grid-template-columns: 40px 62px 40px; grid-template-rows: auto 18px; align-items: center; gap: 2px 6px; width: 170px; flex: none; } .m3l button { height: 40px; border: 1px solid var(--line); background: var(--card); color: var(--fg); font: inherit; font-size: 20px; cursor: pointer; } .m3l span { text-align: center; font-size: 14px; }",
        ".m3l i { grid-column: 1 / 4; height: 18px; position: relative; cursor: pointer; } .m3l i::before { content: ''; position: absolute; left: 0; right: 0; top: 7px; height: 4px; background: #22272e; } .m3l i b { position: absolute; left: 0; top: 7px; height: 4px; background: var(--acc, #59d0e0); }",
        ".m3f { display: flex; align-items: center; gap: 12px; padding: 8px 14px; border-top: 1px solid var(--line); flex: none; font-size: 13px; } .m3f .ok { color: " + CAR_OK + "; } .m3f .ko { color: " + CAR_BAD + "; } .m3f button { margin-left: auto; min-height: 42px; padding: 0 14px; flex-direction: row; }",
        ".ov { position: fixed; inset: 0; z-index: 2147482000; background: rgba(0,0,0,.65); display: flex; align-items: flex-start; justify-content: center; padding-top: 4vh; }",
        ".dl { width: min(720px, 94vw); max-height: 88vh; display: flex; flex-direction: column; background: #0d0f12; border: 1px solid var(--line); color: var(--fg); }",
        ".dh { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid var(--line); flex: none; }",
        ".rows { overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; touch-action: pan-y; padding: 4px 16px 12px; }",
        ".r { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); gap: 12px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--line); }",
        ".r label { font-size: 15px; } .r input { font: inherit; font-size: 17px; background: #15181c; color: var(--fg); border: 1px solid var(--line); padding: 10px; width: 100%; box-sizing: border-box; }",
        ".r input:focus { outline: none; border-color: var(--acc, #59d0e0); } .r .ok { font-size: 12px; color: " + CAR_OK + "; }",
        ".sw { justify-self: start; min-width: 92px; min-height: 44px; border: 1px solid var(--line); background: var(--card); color: var(--dim); font: inherit; font-size: 14px; letter-spacing: .1em; text-transform: uppercase; cursor: pointer; }",
        ".sw.on { border-color: " + CAR_OK + "; color: " + CAR_OK + "; }",
        "button.b.close { min-height: 44px; padding: 0 18px; flex-direction: row; }",
        // A phone held upright: the window fills the screen, the presets wrap, each
        // setting has its choices under its name, across the whole width. After
        // the rules above (written before them, they were overridden: the rows
        // stayed side by side and their choices ran over the next rows).
        "@media (max-width: 600px) { .ov { padding-top: 0; } .dl.m3 { width: 100vw; height: 100vh; max-height: 100vh; border: 0; } .m3s { display: none; }" +
        " .m3p { flex-wrap: wrap; } .m3pp { flex: 1 1 30%; } .m3pp small { display: none; }" +
        // One column: the rows one under the other, each as tall as its choices
        // (as a grid, every row got the same height and the choices ran over).
        " .m3b { display: block; }" +
        " .m3r { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; align-items: start; } .m3r .sw { justify-self: start; }" +
        " .m3g { justify-content: flex-start; } .m3g button { flex: 1 1 auto; } .m3l { width: 100%; grid-template-columns: 48px minmax(0, 1fr) 48px; } }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      if (this.config.window_only) { card.style.display = "none"; this.tiles = []; return; }
      if (this.config.title) el("div", "h", card, this.config.title);
      var tiles = el("div", "tiles", card);
      this.tiles = (this.config.groups || []).map((g) => {
        var t = el("div", "tile", tiles); icon(t, g.icon || "mdi:cog");
        var tx = el("div", "", t); el("b", "", tx, g.name || "réglages"); var sm = el("small", "", tx, "");
        t.addEventListener("click", () => this.open(g));
        return { g: g, sm: sm };
      });
      if (this.config.map3d) {
        var tm = el("div", "tile", tiles); icon(tm, "mdi:map-legend");
        var tmx = el("div", "", tm); el("b", "", tmx, "Carte 3D"); this.mapSm = el("small", "", tmx, "");
        tm.addEventListener("click", () => this.openMap3d());
      }
      if (this.config.screen_lock) {
        var t = this.screenTile = el("div", "tile", tiles); icon(t, "mdi:car-key");
        var tx = el("div", "", t); el("b", "", tx, "Cet écran"); this.screenSm = el("small", "", tx, "");
        t.addEventListener("click", () => this.openScreen());
      }
      tiles.style.setProperty("--n", String(Math.max(1, tiles.children.length)));
    }
    isCar() { if (window.__igorIsCarScreen) return window.__igorIsCarScreen(); try { return window.localStorage.getItem("igor-autoradio") === "1"; } catch (e) { return false; } }
    drawScreen() {
      if (!this.screenTile) return;
      var car = this.isCar();
      this.screenTile.classList.toggle("car", car);
      this.screenSm.textContent = car ? "autoradio · verrouillé" : "écran libre";
    }
    // Only the device it is chosen on: the others (tablet, computer, phone) stay free.
    openScreen() {
      this.close();
      var ov = this.ov = el("div", "ov", this.shadowRoot), dl = el("div", "dl", ov);
      ov.addEventListener("click", (ev) => { if (ev.target === ov) this.close(); });
      var dh = el("div", "dh", dl); el("div", "h", dh, "cet écran");
      var x = el("button", "b close", dh); x.type = "button"; el("span", "", x, "fermer"); x.addEventListener("click", () => this.close());
      var ch = el("div", "ch", dl);
      var sv = window.__igorScreenServer;
      if (sv && sv.configured) {
        el("p", "", ch, sv.car ? "Cet écran est l'autoradio : il est connecté avec le compte « écran de la voiture » des options d'Igor. Il se verrouille sans votre téléphone, quoi qu'on fasse dans le navigateur." : "Cet écran est libre : il n'est pas connecté avec le compte « écran de la voiture » des options d'Igor.");
        el("p", "", ch, "Pour changer : Paramètres → Appareils et services → Igor → Configurer → écran de la voiture (administrateur).");
        return;
      }
      el("p", "", ch, "Ce choix ne vaut que pour l'appareil que vous tenez : les autres écrans gardent le leur.");
      var car = this.isCar();
      [[true, "mdi:car-key", "C'est l'autoradio", "verrouillé tant que votre téléphone n'est pas connecté"],
       [false, "mdi:monitor", "Écran libre", "tablette, ordinateur, téléphone : jamais verrouillé"]].forEach((o) => {
        var b = el("button", o[0] === car ? "on" : "", ch); b.type = "button"; icon(b, o[1]);
        var tx = el("div", "", b); el("div", "", tx, o[2]); el("small", "", tx, o[3]);
        b.addEventListener("click", () => {
          if (window.__igorScreenIsCar) window.__igorScreenIsCar(o[0]);
          else try { if (o[0]) window.localStorage.setItem("igor-autoradio", "1"); else window.localStorage.removeItem("igor-autoradio"); } catch (e) { /* no storage */ }
          this.close(); this.drawScreen();
        });
      });
    }
    val(id) { var s = id && this._hass && this._hass.states[id]; return s ? String(s.state) : ""; }
    update() {
      // Each tile says how much of it is filled (or what its switches say).
      (this.tiles || []).forEach((x) => {
        var es = (x.g.entities || []).map((e) => typeof e === "string" ? { entity: e } : e);
        var texts = es.filter((e) => /^input_text\./.test(e.entity)), filled = texts.filter((e) => this.val(e.entity) && !/^(unknown|unavailable)$/.test(this.val(e.entity))).length;
        var sw = es.filter((e) => /^input_boolean\./.test(e.entity)), on = sw.filter((e) => this.val(e.entity) === "on").length;
        x.sm.textContent = texts.length ? filled + " / " + texts.length + " renseignés" : sw.length ? on + " activé" + (on > 1 ? "s" : "") + " sur " + sw.length : es.length + " réglage" + (es.length > 1 ? "s" : "");
      });
      if (this.ovRows) this.ovRows.forEach((r) => r.refresh());
      this.drawScreen();
      if (this.mapSm) {
        var mp = map3dParse(this.val(this.config.map3d));
        this.mapSm.textContent = (MAP3D_PRESETS[mp.p].name) + (Object.keys(mp.o).length ? " · personnalisé" : "");
      }
      if (this.m3 && !this.m3.dirty) this.m3.load();
    }
    // The 3D map's look: a preset in a touch, then tab by tab. Each change is
    // written at once (the phone follows within a second).
    openMap3d() {
      this.close(true);
      var id = this.config.map3d, h = this._hass;
      var ov = this.ov = el("div", "ov", this.shadowRoot), dl = el("div", "dl m3", ov);
      ov.addEventListener("click", (ev) => { if (ev.target === ov) this.close(); });
      var dh = el("div", "dh", dl); el("div", "h", dh, "carte 3D · réglages");
      el("span", "m3s", dh, "appliqués en direct sur le téléphone");
      var x = el("button", "b close", dh); x.type = "button"; el("span", "", x, "fermer"); x.addEventListener("click", () => this.close());
      if (!h.states[id]) { el("p", "m3w", dl, "L'entité " + id + " n'existe pas : recollez le paquet du carnet (voiture_carnet.yaml), puis rechargez les entrées."); return; }
      var pre = el("div", "m3p", dl), tabs = el("div", "m3t", dl), body = el("div", "m3b", dl), ft = el("div", "m3f", dl);
      if (this.mapFrom && this.mapFrom.mbDiagToggle) {
        var dg = el("button", "b", ft); dg.type = "button"; el("span", "", dg, "diagnostic de la carte");
        dg.addEventListener("click", () => { var f = this.mapFrom; this.close(); if (f.m3win) f.m3win = null; if (!f.diagEl) f.mbDiagToggle(); });
      }
      var okT = el("span", "", ft, ""), reset = el("button", "b", ft); reset.type = "button"; el("span", "", reset, "rétablir le préréglage");
      var st = { p: "epure", o: {} }, tab = "Bâtiments", timer = null;
      var m3 = this.m3 = { dirty: false };
      var val = (k) => k in st.o ? st.o[k] : k in MAP3D_PRESETS[st.p].v ? MAP3D_PRESETS[st.p].v[k] : MAP3D_FREE[k];
      var save = () => {
        m3.dirty = true; clearTimeout(timer);
        timer = setTimeout(() => {
          var v = map3dEncode(st.p, st.o);
          h.callService("input_text", "set_value", { entity_id: id, value: v })
            .then(() => { okT.textContent = "✓ appliqué"; okT.className = "ok"; m3.dirty = false; }, () => { okT.textContent = "refusé par Home Assistant"; okT.className = "ko"; m3.dirty = false; });
        }, 350);
        draw();
      };
      var ROWS = this.config.map3d_mapbox ? MAP3D_ROWS.filter((r) => MAP3D_MBX.indexOf(r[0]) >= 0) : MAP3D_ROWS;
      if (this.config.map3d_mapbox) { pre.hidden = true; tab = ROWS[0][1]; }
      var draw = () => {
        pre.innerHTML = ""; tabs.innerHTML = ""; body.innerHTML = "";
        if (!this.config.map3d_mapbox) Object.keys(MAP3D_PRESETS).forEach((k) => {
          var P = MAP3D_PRESETS[k], b = el("button", "m3pp" + (st.p === k && !Object.keys(st.o).some((q) => q in P.v) ? " on" : ""), pre); b.type = "button";
          el("b", "", b, P.name); el("small", "", b, P.sub);
          b.addEventListener("click", () => { st.p = k; Object.keys(st.o).forEach((q) => { if (q in P.v) delete st.o[q]; }); save(); });
        });
        var mine = Object.keys(st.o).some((q) => q in MAP3D_PRESETS[st.p].v);
        if (!this.config.map3d_mapbox) { var pb = el("div", "m3pp" + (mine ? " on" : ""), pre); el("b", "", pb, "Personnalisé"); el("small", "", pb, mine ? "d'après « " + MAP3D_PRESETS[st.p].name + " »" : "vos réglages"); }
        var names = []; ROWS.forEach((r) => { if (names.indexOf(r[1]) < 0) names.push(r[1]); });
        names.forEach((n) => { var t = el("button", "m3tt" + (n === tab ? " on" : ""), tabs, n); t.type = "button"; t.addEventListener("click", () => { tab = n; draw(); }); });
        ROWS.filter((r) => r[1] === tab).forEach((r) => {
          var k = r[0], v = val(k), row = el("div", "m3r", body), lab = el("div", "", row);
          el("div", "", lab, r[2]); if (r[3]) el("small", "", lab, r[3]);
          if (r[4] === "sw") {
            var b = el("button", "sw" + (Number(v) ? " on" : ""), row, Number(v) ? "oui" : "non"); b.type = "button";
            b.addEventListener("click", () => { st.o[k] = Number(v) ? 0 : 1; save(); });
          } else if (r[4] === "seg") {
            // Many choices (or long ones): under the name, across the row —
            // never folded into a column that runs over the next settings.
            var chars = r[5].reduce((n, o) => n + String(o[1]).length + 3, 0);
            if (r[5].length > 3 || chars > 22) row.classList.add("wide");
            var sg = el("div", "m3g", row);
            r[5].forEach((o) => { var b2 = el("button", String(o[0]) === String(v) ? "on" : "", sg, o[1]); b2.type = "button"; b2.addEventListener("click", () => { st.o[k] = o[0]; save(); }); });
          } else {
            var wrap = el("div", "m3l", row), minus = el("button", "", wrap, "−"), out = el("span", "", wrap, ""), plus = el("button", "", wrap, "+");
            var bar = el("i", "", wrap), fill = el("b", "", bar);
            var show = (n) => { out.textContent = String(n).replace(".", ",") + (r[8] ? " " + r[8] : ""); fill.style.width = Math.round((n - r[5]) / (r[6] - r[5]) * 100) + "%"; };
            show(Number(v));
            var step = (d) => { var n = Math.round((Number(val(k)) + d * r[7]) / r[7]) * r[7]; n = Math.max(r[5], Math.min(r[6], Math.round(n * 100) / 100)); st.o[k] = n; save(); };
            minus.type = plus.type = "button";
            minus.addEventListener("click", () => step(-1)); plus.addEventListener("click", () => step(1));
            bar.addEventListener("click", (ev) => { var rc = bar.getBoundingClientRect(), f = Math.max(0, Math.min(1, (ev.clientX - rc.left) / rc.width)); var n = Math.round((r[5] + f * (r[6] - r[5])) / r[7]) * r[7]; st.o[k] = Math.round(n * 100) / 100; save(); });
          }
        });
      };
      reset.addEventListener("click", () => { st.o = {}; save(); });
      m3.load = () => { var x = map3dParse(this.val(id)); st.p = x.p; st.o = x.o; draw(); };
      m3.load();
    }
    open(g) {
      this.close();
      var h = this._hass, ov = this.ov = el("div", "ov", this.shadowRoot), dl = el("div", "dl", ov);
      ov.addEventListener("click", (ev) => { if (ev.target === ov) this.close(); });
      var dh = el("div", "dh", dl); el("div", "h", dh, g.name || "réglages");
      var x = el("button", "b close", dh); x.type = "button"; el("span", "", x, "fermer"); x.addEventListener("click", () => this.close());
      var rows = el("div", "rows", dl);
      this.ovRows = (g.entities || []).map((e) => {
        e = typeof e === "string" ? { entity: e } : e;
        var id = e.entity, dom = id.split(".")[0], st = h.states[id];
        var r = el("div", "r", rows); el("label", "", r, e.name || (st && st.attributes.friendly_name) || id);
        if (dom === "input_boolean") {
          var b = el("button", "sw", r); b.type = "button";
          b.addEventListener("click", () => h.callService("input_boolean", "toggle", { entity_id: id }));
          return { refresh: () => { var on = this.val(id) === "on"; b.className = "sw" + (on ? " on" : ""); b.textContent = on ? "oui" : "non"; } };
        }
        var wrap = el("div", "", r), inp = el("input", "", wrap), ok = el("div", "ok", wrap, "");
        inp.type = dom === "input_number" ? "number" : /_tel$|telephone|numero/.test(id) ? "tel" : "text";
        if (dom === "input_number" && st) { if (st.attributes.step != null) inp.step = st.attributes.step; }
        var save = () => {
          var v = inp.value.trim();
          if (v === this.val(id)) return;
          h.callService(dom, "set_value", { entity_id: id, value: dom === "input_number" ? Number(v.replace(",", ".")) : v })
            .then(() => { ok.textContent = "✓ enregistré"; setTimeout(() => { ok.textContent = ""; }, 2000); }, () => { ok.textContent = "refusé"; });
        };
        inp.addEventListener("change", save);
        inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter") inp.blur(); });
        var refresh = () => { if (this.shadowRoot.activeElement !== inp) { var v = this.val(id); inp.value = /^(unknown|unavailable)$/.test(v) ? "" : v; } };
        return { refresh: refresh };
      });
      this.ovRows.forEach((r) => r.refresh());
    }
    close(keep) {
      if (this.ov) { this.ov.remove(); this.ov = null; this.ovRows = null; this.m3 = null; }
      if (this.config.window_only && !keep) this.remove();
    }
  }

