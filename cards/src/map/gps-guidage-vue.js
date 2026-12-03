  // ----- Le guidage (croquis 59, images 2 et 12) -----
  // Le téléphone : le prochain virage en grand en haut (le bandeau de toujours,
  // la recherche s'efface), la limitation et la vitesse à gauche dessous, et en
  // bas une feuille : l'heure d'arrivée, la durée, la distance, Voix et Arrêter,
  // puis la barre du trajet, horizontale, avec ses repères (radars, bouchons,
  // carburant le moins cher, péage, pluie…). Un toucher sur l'arrivée montre le
  // reste (itinéraires, étape, stations, lieux, calques) : rien n'est perdu.
  // L'autoradio : la même barre en bas de la carte, l'œil d'Igor à gauche,
  // Chercher, Calques, Voix et Arrêter à droite.
  var GPS_GV_WX = { rain: "mdi:weather-pouring", snow: "mdi:weather-snowy-heavy", ice: "mdi:snowflake-alert", fog: "mdi:weather-fog", storm: "mdi:weather-lightning-rainy", wind: "mdi:weather-windy" };
  var GPS_GV_KIND = {
    c: ["mdi:speedometer", "ambre", "radar"], j: ["mdi:car-brake-alert", "rouge", "bouchon"], f: ["mdi:gas-station", "vert", "carburant"],
    p: ["mdi:boom-gate", "violet", "péage"], w: ["mdi:weather-pouring", "cyan", "météo"]
  };
  // Après chaque tour du guidage : la feuille et la barre suivent.
  gpsWrap("publishGuide", function (orig, args) {
    var out = orig.apply(this, args);
    try { this.gvDraw(args[0]); } catch (e) { console.warn("igor-gps-card: guidage", e); }
    return out;
  });
  Object.assign(IgorGpsCard.prototype, {
    // Ce qui attend sur la route, de la voiture à l'arrivée : [type, distance, libellé, (longueur, niveau | coordonnées)].
    // Pour la barre du trajet et pour l'autoradio (publish_ahead).
    routeEvents(R, here, left) {
      var ev = [];
      (this.pois || []).forEach((q) => {
        if (q.kind !== "camera" || gpsDist(this.pos, q.p) > Math.min(left, 15000)) return;
        var d = this.routeAhead(q.p, 25); if (d != null && d <= left) ev.push(["c", d, (q.what || "radar") + (q.limit ? " " + q.limit : "")]);
      });
      var fuels = [];
      (this.fluxFuel || []).forEach((q) => {
        var pr = (q.prices || {}).gazole; if (pr == null || gpsDist(this.pos, q.p) > Math.min(left, 15000)) return;
        var d = this.routeAhead(q.p, 250); if (d != null && d <= left) fuels.push({ d: d, pr: pr, b: q.brand || q.label || "station", p: q.p });
      });
      fuels.sort((a, b) => a.pr - b.pr);
      fuels.slice(0, 2).forEach((f) => ev.push(["f", f.d, f.b + " " + f.pr.toFixed(3).replace(".", ","), f.p[1].toFixed(4) + "," + f.p[0].toFixed(4)]));
      // A jam: where it starts, its length and how bad (1 slow, 2 jammed),
      // so the head unit's frieze colours the stretch, not just a point.
      (R.jams || []).forEach((j) => {
        var a = R.cum[Math.min(j.start, R.cum.length - 1)], z = R.cum[Math.min(j.end, R.cum.length - 1)];
        if (z > here + 30) ev.push(["j", Math.max(0, a - here), j.level === 2 ? (j.delay >= 60 ? "+" + Math.round(j.delay / 60) + " min" : "bouchon") : "ralenti", Math.round(z - Math.max(a, here)), j.level === 2 ? 2 : 1]);
      });
      // The toll booths (where a toll stretch begins and ends), the one just
      // passed too (down to 1.5 km behind): the head unit tells « sortie de
      // péage » from an overtaking when the car pulls away.
      (R.tolls || []).forEach((sp) => [sp[0], sp[1]].forEach((ix) => { var a = R.cum[Math.min(ix, R.cum.length - 1)]; if (a > here - 1500) ev.push(["p", a - here, "péage"]); }));
      // Weather that troubles the driving, at the hour the car gets there:
      // « w~distance~libellé~longueur~kind » (rain, snow, ice, fog, storm, wind).
      if (this.wx && this.wxR === R) this.wx.zones.forEach((z) => { if (z.b > here) ev.push(["w", Math.max(0, z.a - here), z.label, Math.round(z.b - Math.max(z.a, here)), z.kind]); });
      return ev;
    },
    gvDraw(g) {
      if (!g) return;
      if (this.dockOn()) this.gvSheet(g);
      if (this.$("gbar")) this.gvBar(this.$("gbTrack"));
    },
    // La feuille du téléphone.
    gvSheet(g) {
      var s = this.$("gsheet");
      if (!s) {
        s = document.createElement("div"); s.id = "gsheet"; s.className = "gsheet";
        s.innerHTML = '<div class="gs-top"><button type="button" class="gs-sum" title="Plus"><span class="gs-arr"><b class="gs-big"></b><small>arrivée</small></span><span class="gs-left"><b class="gs-dur"></b><small class="gs-km"></small></span></button>' +
          '<button type="button" class="gs-k gs-voice" title="Voix"><ha-icon icon="mdi:volume-high"></ha-icon></button><button type="button" class="gs-k gs-stop" title="Arrêter le guidage"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
          '<div class="gs-note" hidden></div><div class="gv-track" id="gsTrack"></div><div class="gs-more" hidden></div>';
        s.addEventListener("pointerdown", (ev) => ev.stopPropagation());
        s.querySelector(".gs-voice").addEventListener("click", () => { this.$("voice").click(); this.gvVoice(); });
        s.querySelector(".gs-stop").addEventListener("click", () => { this.setDestination(null, true); this.toast("Guidage arrêté", 2500); });
        var more = s.querySelector(".gs-more");
        [["mdi:map-search", "Itinéraires", () => this.overview()], ["mdi:magnify", "Étape", () => this.openPanel()], ["mdi:gas-station", "Stations", () => this.openFuel()],
          ["mdi:map-marker-outline", "Lieux", () => this.lieuxSheet()], ["mdi:layers-outline", "Calques", () => this.placesSheet()]].forEach((x) => {
          var b = gpsBtn(x[0], x[1]); b.addEventListener("click", () => { more.hidden = true; x[2](); }); more.appendChild(b);
        });
        s.querySelector(".gs-sum").addEventListener("click", () => { more.hidden = !more.hidden; s.classList.toggle("open", !more.hidden); });
        this.$("card").appendChild(s);
      }
      s.querySelector(".gs-big").textContent = g.eta || "";
      var m = Number(g.min) || 0;
      s.querySelector(".gs-dur").textContent = m >= 60 ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") : m + " min";
      s.querySelector(".gs-km").textContent = g.left || "";
      var note = s.querySelector(".gs-note"), words = [g.dest, g.jam ? "dont " + g.jam + " min de bouchons" : ""].filter(Boolean).join(" · ");
      note.textContent = words; note.hidden = !words;
      this.gvVoice();
      this.gvBar(s.querySelector(".gv-track"));
    },
    gvVoice() {
      var s = this.$("gsheet"), v = this.$("voice");
      if (!s || !v) return;
      var i = v.querySelector("ha-icon"), b = s.querySelector(".gs-voice");
      b.querySelector("ha-icon").setAttribute("icon", i ? i.getAttribute("icon") : "mdi:volume-high");
      b.title = v.title; b.classList.toggle("off", this.voiceMode === "off");
      var r = this.$("gbVoice"); if (r) { r.querySelector("ha-icon").setAttribute("icon", i ? i.getAttribute("icon") : "mdi:volume-high"); r.title = v.title; }
    },
    // La barre du trajet : la voiture à gauche, l'arrivée à droite, les repères entre.
    gvBar(box) {
      var R = this.route;
      if (!box || !R || !R.total || !this.pos) return;
      var here = this.along || 0, left = Math.max(1, R.total - here);
      var ev = (this.routeEvents(R, here, left) || []).filter((e) => e[1] >= 0 && e[1] <= left);
      var key = ev.map((e) => e[0] + Math.round(100 * e[1] / left)).join(",") + "|" + Math.round(left / 100);
      if (key === box.dataset.k) return;
      box.dataset.k = key;
      var W = box.clientWidth || 360, gap = Math.min(10, 3400 / W), marks = [], pct = (d) => Math.max(0, Math.min(100, 100 * d / left));
      // Les bouchons : leur tronçon en rouge sur la barre.
      var segs = ev.filter((e) => e[0] === "j").map((e) => '<i class="gv-jam" style="left:' + pct(e[1]).toFixed(1) + "%;width:" + Math.max(1.5, pct(e[1] + (e[3] || 0)) - pct(e[1])).toFixed(1) + "%;background:" + (e[4] === 2 ? GPS_DA.rouge : GPS_DA.ambre) + '"></i>').join("");
      // Un repère par type et par endroit (un péage, ses deux barrières : un seul).
      ev.sort((a, b) => a[1] - b[1]).forEach((e) => {
        var p = pct(e[1]), k = GPS_GV_KIND[e[0]];
        if (!k || marks.some((m) => m.t === e[0] && Math.abs(m.p - p) < gap * 1.5)) return;
        marks.push({ t: e[0], p: p, icon: e[0] === "w" ? GPS_GV_WX[e[4]] || k[0] : k[0], c: GPS_DA[k[1]], title: (k[2] + " · " + e[2] + " · dans " + gpsMetres(e[1])) });
      });
      // Pas l'un sur l'autre : chacun à `gap` % au moins du précédent ; la voiture et l'arrivée aux bouts.
      var pos = gap;
      marks.forEach((m) => { m.x = Math.max(m.p, pos); pos = m.x + gap; });
      var over = pos - (100 - gap);
      if (over > 0) marks.forEach((m, i) => { m.x = Math.max(gap * (i + 1), m.x - over * (i + 1) / marks.length); });
      var dot = (x, icon, c, title) => '<b class="gv-m" style="left:' + x.toFixed(1) + "%;--c:" + c + '" title="' + gpsEsc(title) + '"><ha-icon icon="' + icon + '"></ha-icon></b>';
      box.innerHTML = '<i class="gv-line"></i>' + segs + dot(0, "mdi:car", GPS_DA.texte, "vous") + marks.map((m) => dot(Math.min(100 - gap, m.x), m.icon, m.c, m.title)).join("") +
        dot(100, "mdi:flag-checkered", GPS_DA.texte, "arrivée · " + gpsMetres(left));
    },
    // L'autoradio : la barre du bas, pendant le guidage.
    gvRailBuild() {
      var b = document.createElement("div");
      b.id = "gbar"; b.className = "gbar";
      b.innerHTML = '<button type="button" class="gb-eye" title="Parler à Igor">' + gpsEye(26) + '</button><div class="gv-track" id="gbTrack"></div>' +
        '<button type="button" class="gb-k" title="Chercher"><ha-icon icon="mdi:magnify"></ha-icon></button><button type="button" class="gb-k" title="Calques"><ha-icon icon="mdi:layers-outline"></ha-icon></button>' +
        '<button type="button" class="gb-k" id="gbVoice" title="Voix"><ha-icon icon="mdi:volume-high"></ha-icon></button><button type="button" class="gb-k gb-stop" title="Arrêter le guidage"><ha-icon icon="mdi:close"></ha-icon></button>';
      b.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      var k = b.querySelectorAll(".gb-k");
      b.querySelector(".gb-eye").addEventListener("click", () => this.listenIgor());
      k[0].addEventListener("click", () => this.openPanel());
      k[1].addEventListener("click", () => this.placesSheet());
      k[2].addEventListener("click", () => { this.$("voice").click(); this.gvVoice(); });
      k[3].addEventListener("click", () => { this.setDestination(null, true); this.toast("Guidage arrêté", 2500); });
      this.$("card").appendChild(b);
      this.gvVoice();
    }
  });
  GPS_C59_CSS.push([
    // La barre du trajet (téléphone et autoradio).
    "#card .gv-track { position: relative; height: 30px; margin: 0 15px; } #card .gv-line { position: absolute; left: 0; right: 0; top: 13px; height: 4px; border-radius: 2px; background: " + GPS_DA.bleu + "; }",
    "#card .gv-jam { position: absolute; top: 12px; height: 6px; border-radius: 3px; }",
    "#card .gv-m { position: absolute; top: 0; width: 30px; height: 30px; margin-left: -15px; border-radius: 50%; box-sizing: border-box; background: " + GPS_DA.carte2 + "; border: 2px solid var(--c); color: var(--c); display: grid; place-items: center; --mdc-icon-size: 16px; }",
    // Le téléphone en guidage : la recherche s'efface, le virage monte, la vitesse à gauche.
    "#card.dock.c59.guiding .dbar { display: none; } #card.dock.c59.guiding .nav { top: calc(14px + var(--st)); }",
    "#card.dock.c59.guiding .hud.lim { top: calc(132px + var(--st)); bottom: auto; left: var(--gx); right: auto; } #card.dock.c59.guiding .hud.lim .sign { width: 58px; height: 58px; }",
    "#card.dock.c59.guiding .hud.sp { top: calc(198px + var(--st)); bottom: auto; left: var(--gx); } #card.dock.c59.guiding .speed { width: 58px; min-width: 0; padding: 6px 4px; box-sizing: border-box; }",
    "#card.dock.c59.guiding .speed b { font-size: 22px; } #card.dock.c59.guiding .speed span { font-size: 11px; }",
    "#card.dock.c59.guiding .btns, #card.dock.c59.guiding .eta { display: none !important; }",
    "#card.dock.c59.guiding .street { bottom: calc(150px + var(--sb)); } #card.dock.c59.guiding .dside { bottom: calc(150px + var(--sb)); } #card.dock.c59.guiding .toast { bottom: calc(150px + var(--sb)) !important; left: var(--gx) !important; }",
    "#card.dock.c59.guiding .side { top: calc(132px + var(--st)); }",
    "#card .gsheet { display: none; } #card.dock.c59.guiding .gsheet { display: block; position: absolute; z-index: 3; left: 0; right: 0; bottom: 0; background: " + GPS_DA.carte + "; border-top: 1px solid " + GPS_DA.trait + "; border-radius: 24px 24px 0 0;",
    "  padding: 14px 18px calc(16px + var(--sb)); box-shadow: 0 -8px 24px rgba(0,0,0,.4); color: " + GPS_DA.texte + "; }",
    "#card .gs-top { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; } #card .gs-sum { flex: 1; min-width: 0; display: flex; align-items: flex-end; gap: 16px; background: none; border: 0; padding: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; }",
    "#card .gs-sum span { display: flex; flex-direction: column; } #card .gs-sum small { font-size: 13px; color: " + GPS_DA.pale + "; } #card .gs-big { font-size: 40px; font-weight: 300; line-height: 1; } #card .gs-dur { font-size: 24px; font-weight: 300; }",
    "#card .gs-k { width: 48px; height: 48px; border-radius: 14px; background: " + GPS_DA.carte2 + "; border: 1px solid " + GPS_DA.trait + "; color: " + GPS_DA.pale + "; display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 22px; flex: none; }",
    "#card .gs-k.off { color: " + GPS_DA.sourd + "; } #card .gs-stop { color: " + GPS_DA.rouge + "; }",
    "#card .gs-note { margin: -6px 0 10px; font-size: 13px; color: " + GPS_DA.pale + "; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } #card .gs-note[hidden] { display: none; }",
    "#card .gs-more { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; margin-top: 12px; } #card .gs-more[hidden] { display: none; }",
    "#card .gs-more button { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 2px; border-radius: 12px; background: " + GPS_DA.carte2 + "; border: 1px solid " + GPS_DA.trait + "; color: " + GPS_DA.texte + "; font: inherit; font-size: 11.5px; cursor: pointer; --mdc-icon-size: 20px; } #card .gs-more ha-icon { color: " + GPS_DA.pale + "; }",
    // L'autoradio en guidage : la barre du bas (croquis 59, image 12), à gauche de la colonne des boutons.
    "#card .gbar { display: none; } #card.rail.c59.guiding .gbar { display: flex; position: absolute; z-index: 3; left: 16px; right: 150px; bottom: 14px; height: 56px; align-items: center; gap: 12px; padding: 0 14px 0 10px; box-sizing: border-box;",
    "  background: " + GPS_DA.carte + "F5; border: 1px solid " + GPS_DA.trait + "; border-radius: 16px; box-shadow: 0 6px 18px rgba(0,0,0,.45); }",
    "#card .gbar .gv-track { flex: 1; margin: 0 15px; } #card .gb-eye { width: 40px; height: 40px; border: 0; border-radius: 12px; background: none; display: grid; place-items: center; cursor: pointer; padding: 0; }",
    "#card .gb-k { width: 42px; height: 42px; flex: none; border-radius: 14px; background: " + GPS_DA.carte + "F2; border: 1px solid " + GPS_DA.trait + "; color: " + GPS_DA.pale + "; display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 20px; } #card .gb-stop { color: " + GPS_DA.rouge + "; }",
    "#card.rail.c59.guiding .hud.sp, #card.rail.c59.guiding .street { bottom: 84px; } #card.rail.c59.guiding .toast { bottom: 84px; }"
  ].join("\n"));
