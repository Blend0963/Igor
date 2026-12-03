  // ----- Trajets (croquis 59, images 8 et 9) -----
  // « Mes trajets » : ceux du téléphone et de l'autoradio réunis par igor-geo
  // (…/trips, …/trips/{clé}), par jour, chacun avec son petit tracé, sa source,
  // et « en attente » pour ceux de cet écran pas encore reçus. Un toucher : son
  // tracé sur la carte.
  // Le mode trajet : la carte suit, le parcours se dessine en rouge, trois gros
  // chiffres (vitesse, durée, distance), Recentrer · Explorer · Terminer ;
  // « hors ligne » en ambre quand le réseau manque. Terminé, le trajet part vers
  // igor-geo ; sans réseau, il attend dans ce navigateur et repart plus tard.
  var GPS_TRIP_WAIT = "igor-trajets-attente";
  // Ce qui attend dans ce navigateur est borné : 20 trajets, 2 000 points chacun
  // (simplifié au besoin), 1 000 000 de caractères en tout (localStorage en a ~5 Mo
  // à partager avec le reste de la carte).
  var GPS_TRIP_WAIT_N = 20, GPS_TRIP_WAIT_PTS = 2000, GPS_TRIP_WAIT_MAX = 1000000;
  // Un trajet allégé pour attendre : un point sur k, le premier et le dernier gardés.
  function gpsTripLight(trip, most) {
    var pts = (trip && Array.isArray(trip.points)) ? trip.points : [];
    most = most || GPS_TRIP_WAIT_PTS;
    if (pts.length <= most) return trip;
    var k = (pts.length - 1) / (most - 1), out = [];
    for (var i = 0; i < most; i++) out.push(pts[Math.round(i * k)]);
    return Object.assign({}, trip, { points: out });
  }
  // Le statut HTTP d'une erreur du site (haError : status_code), ou 0.
  function gpsTripStatus(e) { return Number(e && (e.status_code || e.status)) || 0; }
  // Refusé pour de bon (requête refusée, rôle sans droit) : inutile de le garder pour plus tard.
  function gpsTripRefused(e) { var st = gpsTripStatus(e); return st === 400 || st === 403; }
  var GPS_JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  var GPS_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  function gpsKm(m) { return (m / 1000).toFixed(m < 100000 ? 1 : 0).replace(".", ",") + " km"; }
  function gpsHm(t) { var d = new Date(t); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
  function gpsMinTxt(s) { var m = Math.max(1, Math.round(s / 60)); return m >= 60 ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") : m + " min"; }
  // Un petit tracé (80 × 58) : la ligne en rouge, le départ en vert.
  function gpsMiniTrace(coords) {
    var svg = '<svg class="t-mini" width="80" height="58" viewBox="0 0 80 58">';
    if (coords && coords.length > 1) {
      var b = coords.reduce((a, c) => [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[0]), Math.max(a[3], c[1])], [180, 90, -180, -90]);
      var k = Math.cos(((b[1] + b[3]) / 2) * Math.PI / 180), w = Math.max(1e-6, (b[2] - b[0]) * k), h = Math.max(1e-6, b[3] - b[1]), s = Math.min(64 / w, 42 / h);
      var xy = (c) => [(8 + (64 - w * s) / 2 + (c[0] - b[0]) * k * s).toFixed(1), (50 - (42 - h * s) / 2 - (c[1] - b[1]) * s).toFixed(1)];
      var step = Math.max(1, Math.floor(coords.length / 60)), pts = coords.filter((_, i) => i % step === 0 || i === coords.length - 1).map(xy);
      svg += '<path d="M' + pts.map((p) => p.join(" ")).join(" L") + '" fill="none" stroke="' + GPS_DA.rouge + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="' + pts[0][0] + '" cy="' + pts[0][1] + '" r="4" fill="' + GPS_DA.vert + '"/>';
    }
    return svg + "</svg>";
  }
  Object.assign(IgorGpsCard.prototype, {
    tripWaiting() { try { var v = JSON.parse(localStorage.getItem(GPS_TRIP_WAIT) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } },
    // Garde la liste (allégée, bornée, les plus anciens s'en vont d'abord) ; faux si même le plus récent n'a pas pu être gardé.
    tripWaitSet(list) {
      var keep = list.slice(-GPS_TRIP_WAIT_N).map((t) => gpsTripLight(t));
      if (!keep.length) { try { localStorage.removeItem(GPS_TRIP_WAIT); } catch (e) { /* */ } return true; }
      while (keep.length) {
        var text = JSON.stringify(keep);
        if (text.length <= GPS_TRIP_WAIT_MAX) {
          try { localStorage.setItem(GPS_TRIP_WAIT, text); return true; }
          catch (e) { /* plein : le plus ancien s'en va */ }
        }
        keep.shift();
      }
      try { localStorage.removeItem(GPS_TRIP_WAIT); } catch (e) { /* */ }
      return false;
    },
    // Les trajets en attente repartent ; vrai si tout est parti.
    async tripFlush() {
      var list = this.tripWaiting(), keep = [];
      for (var i = 0; i < list.length; i++) {
        try { var r = await this._hass.callApi("POST", "nives/trips", list[i]); if (!r || !r.ok) keep.push(list[i]); }
        catch (e) { if (!gpsTripRefused(e)) keep.push(list[i]); }
      }
      this.tripWaitSet(keep);
      return !keep.length;
    },
    // Le nom d'un bout de trajet : Maison, Travail, un lieu gardé (à 200 m), sinon rien.
    tripPlace(ll) {
      var b = this.savedBook || this.savedLocal(), all = [b.home, b.work].concat(b.places || []).filter(Boolean), best = null, bd = 200;
      all.forEach((p) => { var d = gpsDist(ll, [p.lon, p.lat]); if (d < bd) { bd = d; best = p; } });
      return best ? best.name : "";
    },
    tripTitle(t) {
      var a = t.start && this.tripPlace(t.start), z = t.end && this.tripPlace(t.end);
      return a && z && a !== z ? a + " → " + z : a && z ? "Autour de " + a : a ? a + " → …" : z ? "… → " + z : "Trajet de " + gpsHm(t.started_at);
    },
    // « Mes trajets ».
    async tripsPanel() {
      var p = this.$("tpanel");
      if (p && !p.hidden) { p.hidden = true; return; }
      this.closeSheets("tpanel");
      if (!p) {
        p = document.createElement("div"); p.id = "tpanel"; p.className = "panel tpanel";
        p.innerHTML = '<div class="t-h"><div><b>Mes trajets</b><small class="t-sum"></small></div><button type="button" class="ic t-x" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
          '<button type="button" class="go t-rec"><ha-icon icon="mdi:record-circle-outline"></ha-icon><span>Commencer un trajet</span></button><div class="t-days"><div class="c-note">Lecture des trajets…</div></div>';
        p.querySelector(".t-x").addEventListener("click", () => { p.hidden = true; });
        p.querySelector(".t-rec").addEventListener("click", () => { p.hidden = true; if (this.rec) this.recSheet(true); else this.recStart(); });
        this.$("card").appendChild(p);
      }
      p.hidden = false;
      p.querySelector(".t-rec span").textContent = this.rec ? "Revenir au trajet en cours" : "Commencer un trajet";
      var days = p.querySelector(".t-days");
      await this.savedLoad().catch(() => null);
      if (this.tripWaiting().length) await this.tripFlush().catch(() => false);
      var trips = null, why = "";
      try { var r = await this._hass.callApi("GET", "nives/trips?limit=60"); trips = (r && r.trips) || []; }
      catch (e) {
        why = !this.onSite() ? "Mes trajets vivent sur le site d'Igor : ouvrez la carte depuis le site."
          : gpsTripStatus(e) === 403 ? "Mes trajets : votre rôle sur le site n'y a pas accès (il faut le niveau de carte « tout »)."
          : "Trajets illisibles pour l'instant (pas de réseau ?).";
      }
      var waiting = this.tripWaiting().map((t) => ({ waiting: true, source: "cet écran", started_at: t.started_at, ended_at: t.ended_at, duration_s: (t.ended_at - t.started_at) / 1000,
        distance_m: t.points.slice(1).reduce((s, q, i) => s + gpsDist([t.points[i][2], t.points[i][1]], [q[2], q[1]]), 0), start: [t.points[0][2], t.points[0][1]], end: [t.points[t.points.length - 1][2], t.points[t.points.length - 1][1]],
        coords: t.points.map((q) => [q[2], q[1]]) }));
      var all = waiting.concat(trips || []).sort((a, b) => b.started_at - a.started_at);
      var week = all.filter((t) => Date.now() - t.started_at < 7 * 864e5);
      p.querySelector(".t-sum").textContent = "cette semaine · " + week.length + " trajet" + (week.length > 1 ? "s" : "") + " · " + gpsKm(week.reduce((s, t) => s + (t.distance_m || 0), 0));
      days.innerHTML = "";
      if (!all.length) { days.innerHTML = '<div class="c-note"></div>'; days.firstChild.textContent = why || "Aucun trajet enregistré pour l'instant."; return; }
      var today = new Date(); today.setHours(0, 0, 0, 0);
      var dayOf = (t) => { var d = new Date(t); d.setHours(0, 0, 0, 0); var n = Math.round((today - d) / 864e5); return n === 0 ? "Aujourd'hui" : n === 1 ? "Hier" : GPS_JOURS[d.getDay()] + " " + d.getDate() + " " + GPS_MOIS[d.getMonth()]; };
      var group = null, last = "";
      all.forEach((t) => {
        var lab = dayOf(t.started_at);
        if (lab !== last) { last = lab; var h = document.createElement("div"); h.className = "c-sec"; h.textContent = lab; days.appendChild(h); group = document.createElement("div"); group.className = "c-list"; days.appendChild(group); }
        group.appendChild(this.tripRow(t));
      });
      if (why) { var n = document.createElement("div"); n.className = "c-note"; n.textContent = why; days.appendChild(n); }
    },
    tripRow(t) {
      var row = document.createElement("div"), o = t.obd || {}, bits = [gpsHm(t.started_at), gpsKm(t.distance_m || 0), gpsMinTxt(t.duration_s || 0)];
      if (isFinite(o.fuel_l)) bits.push(String(Math.round(o.fuel_l * 10) / 10).replace(".", ",") + " L");
      if (isFinite(o.cost_eur)) bits.push(Number(o.cost_eur).toFixed(2).replace(".", ",") + " €");
      // La source : le rôle qui l'a envoyé (l'autoradio, le téléphone, sinon le site depuis un navigateur).
      var src = t.waiting ? ["en attente", GPS_DA.ambre] : t.source === "autoradio" ? ["autoradio", GPS_DA.bleu] : /t[eé]l[eé]phone|phone/i.test(String(t.source || "")) ? ["téléphone", GPS_DA.pale] : ["site", GPS_DA.pale];
      row.className = "c-row t-row";
      row.innerHTML = gpsMiniTrace(t.coords || [t.start, t.end]) + '<span><b></b><div></div></span><span class="pv-chip k"></span>';
      row.querySelector("b").textContent = this.tripTitle(t);
      row.querySelector("span div").textContent = bits.join(" · ");
      var chip = row.querySelector(".pv-chip"); chip.textContent = src[0]; chip.style.setProperty("--k", src[1]);
      if (t.key && !t.coords) {
        // Le vrai tracé, une fois lu (gardé pour la suite).
        var keep = this.tripGeo || (this.tripGeo = {});
        var draw = (g) => { var svg = row.querySelector(".t-mini"); if (svg && g) svg.outerHTML = gpsMiniTrace(g.coordinates); };
        if (keep[t.key]) draw(keep[t.key]);
        else this._hass.callApi("GET", "nives/trips/" + t.key).then((d) => { keep[t.key] = d && d.geometry; draw(keep[t.key]); }).catch(() => {});
      }
      row.addEventListener("click", () => this.tripShow(t));
      return row;
    },
    // Un trajet sur la carte : son tracé en rouge, la carte cadrée dessus.
    async tripShow(t) {
      var coords = t.coords;
      if (!coords && t.key) {
        try { var g = (this.tripGeo && this.tripGeo[t.key]) || ((await this._hass.callApi("GET", "nives/trips/" + t.key)) || {}).geometry; coords = g && g.coordinates; }
        catch (e) { this.toast("Ce trajet ne se lit pas pour l'instant", 4000); return; }
      }
      if (!coords || coords.length < 2 || !this.map) return;
      this.$("tpanel").hidden = true;
      this.tripLine("igor-trip", coords, 0.85);
      var b = coords.reduce((a, c) => [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[0]), Math.max(a[3], c[1])], [180, 90, -180, -90]);
      this.setFollow(false); this.grabbed = true;
      this.map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: 110, bottom: 140, left: 40, right: 80 }, duration: 800, maxZoom: 16 });
      this.toast(this.tripTitle(t) + " · " + gpsKm(t.distance_m || 0), 15000, { label: "Effacer", run: () => this.tripLine("igor-trip", [], 0) });
    },
    // Une ligne rouge sur la carte (le trajet montré, ou celui qu'on enregistre).
    tripLine(id, coords, opacity) {
      var map = this.map;
      if (!map || !this.gl()) return;
      var data = { type: "Feature", geometry: { type: "LineString", coordinates: coords.length > 1 ? coords : [] }, properties: {} };
      try {
        if (map.getSource(id)) map.getSource(id).setData(data);
        else {
          map.addSource(id, { type: "geojson", data: data });
          map.addLayer({ id: id + "-l", type: "line", source: id, layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": GPS_DA.rouge, "line-width": 6, "line-opacity": opacity || 1 } });
        }
      } catch (e) { /* le style se recharge : au prochain point */ }
    },
    // ----- Le mode trajet -----
    recStart() {
      var here = this.pos || (this.fix && this.fix.point);
      this.rec = { id: "web-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8), started: Date.now(), points: [], dist: 0 };
      if (here) this.rec.points.push([Date.now(), here[1], here[0], 0]);
      this.pitchHold = null; this.setFollow(true);
      if (this.closeSheets) this.closeSheets();
      this.recTimer = setInterval(() => { try { this.recTick(); } catch (e) { /* au prochain */ } }, 1000);
      this.recNet = () => this.recDraw();
      window.addEventListener("online", this.recNet); window.addEventListener("offline", this.recNet);
      this.recSheet(true);
      this.toast("Trajet en cours · la carte suit, le parcours se dessine", 3000);
    },
    recTick() {
      var r = this.rec, here = this.pos;
      if (!r || !here) return;
      var last = r.points[r.points.length - 1], now = Date.now(), v = Math.round((this.speedMps ? this.speedMps() : 0) * 10) / 10;
      var d = last ? gpsDist([last[2], last[1]], here) : 0;
      if (!last || d >= 5 || now - last[0] > 15000) {
        r.points.push([now, Math.round(here[1] * 1e6) / 1e6, Math.round(here[0] * 1e6) / 1e6, Math.max(0, Math.min(199, v))]);
        r.dist += last && d < 2000 ? d : 0;
        if (r.points.length > 29000) r.points.splice(1, 2);   // la borne d'igor-geo (30 000)
        this.tripLine("igor-rec", r.points.map((q) => [q[2], q[1]]), 1);
      }
      this.recDraw();
    },
    recSheet(open) {
      var s = this.$("trec");
      if (!s) {
        s = document.createElement("div"); s.id = "trec"; s.className = "trec";
        s.innerHTML = '<div class="tr-chips"><button type="button" class="pv-chip tr-on"><ha-icon icon="mdi:record-circle" style="color:' + GPS_DA.rouge + '"></ha-icon><span>Trajet en cours</span></button><span class="pv-chip k tr-off" hidden><ha-icon icon="mdi:cloud-off-outline"></ha-icon><span>hors ligne</span></span></div>' +
          '<div class="tr-sheet"><div class="tr-figs"><div><small>vitesse</small><b class="tr-v"></b></div><div><small>durée</small><b class="tr-t"></b></div><div><small>distance</small><b class="tr-d"></b></div></div>' +
          '<div class="tr-bt"></div></div>';
        s.addEventListener("pointerdown", (ev) => ev.stopPropagation());
        var bt = s.querySelector(".tr-bt");
        [["mdi:crosshairs-gps", "Recentrer", () => { this.pitchHold = null; this.setFollow(true); }], ["mdi:magnify", "Explorer", () => this.recSheet(false)], ["mdi:stop", "Terminer", () => this.recStop()]].forEach((x, i) => {
          var b = gpsBtn(x[0], x[1], i === 2 ? "tr-stop" : ""); b.addEventListener("click", x[2]); bt.appendChild(b);
        });
        s.querySelector(".tr-on").addEventListener("click", () => this.recSheet(true));
        this.$("card").appendChild(s);
      }
      s.hidden = false;
      this.$("card").classList.toggle("recording", !!open);
      this.$("card").classList.toggle("rec-small", !open);
      if (!open) this.toast("Le trajet continue · touchez « Trajet en cours » pour le retrouver", 3500);
      this.recDraw();
    },
    recDraw() {
      var s = this.$("trec"), r = this.rec;
      if (!s || !r) return;
      var v = Math.round((this.speedMps ? this.speedMps() : 0) * 3.6), t = (Date.now() - r.started) / 1000;
      s.querySelector(".tr-v").innerHTML = v + '<span class="u">km/h</span>';
      s.querySelector(".tr-t").innerHTML = (t < 3600 ? Math.floor(t / 60) + '<span class="u">min</span>' : Math.floor(t / 3600) + '<span class="u">h</span> ' + String(Math.floor(t % 3600 / 60)).padStart(2, "0"));
      s.querySelector(".tr-d").innerHTML = (r.dist / 1000).toFixed(1).replace(".", ",") + '<span class="u">km</span>';
      var off = navigator.onLine === false, chip = s.querySelector(".tr-off");
      chip.hidden = !off && !this.recFailed;
      chip.style.setProperty("--k", GPS_DA.ambre);
      chip.lastChild.textContent = off ? "hors ligne" + (this.offlineReady ? " · carte hors ligne" : "") : "en attente du réseau";
    },
    async recStop() {
      var r = this.rec;
      if (!r) return;
      clearInterval(this.recTimer); this.rec = null;
      window.removeEventListener("online", this.recNet); window.removeEventListener("offline", this.recNet);
      var s = this.$("trec"); if (s) s.hidden = true;
      this.$("card").classList.remove("recording", "rec-small");
      if (r.points.length < 2 || Date.now() - r.started < 20000) { this.tripLine("igor-rec", [], 1); this.toast("Trajet trop court : rien d'enregistré", 3000); return; }
      var trip = { id: r.id, started_at: r.started, ended_at: Date.now(), points: r.points };
      // Envoyé entier d'abord ; seulement s'il ne part pas, il attend ici, allégé.
      var sent = false, refused = false, noRight = false;
      try { var res = await this._hass.callApi("POST", "nives/trips", trip); sent = !!(res && res.ok); }
      catch (e) { refused = gpsTripRefused(e); noRight = gpsTripStatus(e) === 403; }
      var kept = true;
      if (!sent && !refused) { var list = this.tripWaiting(); list.push(trip); kept = this.tripWaitSet(list); }
      if (sent) this.tripFlush().catch(() => false);
      this.recFailed = !sent && !refused && kept;
      var said = (trip.ended_at - trip.started_at) / 1000;
      this.toast(sent ? "Trajet enregistré · " + gpsKm(r.dist) + " · " + gpsMinTxt(said)
        : noRight ? "Trajet non gardé : votre rôle sur le site ne peut pas enregistrer de trajets"
        : refused ? "Trajet refusé par Igor : rien d'enregistré"
        : !kept ? "Trajet perdu : pas de réseau et plus de place dans ce navigateur pour le garder"
        : "Trajet gardé sur cet écran · il partira au retour du réseau", 6000);
    }
  });
  GPS_C59_CSS.push([
    // « Mes trajets » : une page, la barre du bas restant dessous.
    "#card.dock .tpanel { bottom: calc(76px + var(--sb)); padding: calc(18px + var(--st)) 22px 18px; } #card .tpanel[hidden] { display: none; }",
    "#card .t-h { display: flex; align-items: flex-start; justify-content: space-between; } #card .t-h b { display: block; font-size: 26px; font-weight: 400; } #card .t-h small { display: block; color: " + GPS_DA.pale + "; font-size: 14px; margin-top: 2px; }",
    "#card .panel .t-rec { justify-content: center; min-height: 48px; }",
    "#card .t-row { justify-content: flex-start; } #card .t-mini { flex: none; border-radius: 10px; background: #181715; } #card .t-row .pv-chip { flex: none; font-size: 12px; padding: 4px 9px; }",
    "#card.dock.c59 #trips.on, #card.dock.c59.recording #trips { color: " + GPS_DA.texte + "; }",
    // Le mode trajet : les chips en haut, la feuille des chiffres en bas.
    "#card .trec[hidden] { display: none; } #card .tr-chips { position: absolute; z-index: 4; top: calc(14px + var(--st, 0px)); left: var(--gx, 12px); right: var(--gx, 12px); display: flex; justify-content: space-between; pointer-events: none; }",
    "#card .tr-chips > * { pointer-events: auto; } #card .tr-on { border: 1px solid " + GPS_DA.trait + "; background: " + GPS_DA.carte + "F2; color: " + GPS_DA.texte + "; font: inherit; font-size: 13px; cursor: pointer; --mdc-icon-size: 16px; }",
    "#card .tr-off { --mdc-icon-size: 15px; } #card .tr-off[hidden] { display: none; }",
    "#card .tr-sheet { position: absolute; z-index: 4; left: 0; right: 0; bottom: 0; background: " + GPS_DA.carte + "; border-top: 1px solid " + GPS_DA.trait + "; border-radius: 24px 24px 0 0; padding: 16px 18px calc(18px + var(--sb, 0px)); box-shadow: 0 -8px 24px rgba(0,0,0,.4); color: " + GPS_DA.texte + "; }",
    "#card.rec-small .tr-sheet { display: none; } #card.recording .btns, #card.recording .dbar, #card.recording .eta { display: none !important; }",
    "#card.recording .dside { bottom: calc(190px + var(--sb, 0px)); } #card.recording .toast { bottom: calc(190px + var(--sb, 0px)) !important; } #card.recording .hud.sp { display: none; }",
    "#card.rec-small .tr-chips { top: calc(76px + var(--st, 0px)); }",
    "#card .tr-figs { display: grid; grid-template-columns: 1.15fr 1fr 1fr; } #card .tr-figs small { font-size: 12px; color: " + GPS_DA.sourd + "; } #card .tr-figs b { display: block; font-size: 40px; font-weight: 300; line-height: 1; }",
    "#card .tr-figs div:first-child b { font-size: 52px; } #card .tr-figs .u { font-size: 15px; color: " + GPS_DA.pale + "; margin-left: 3px; }",
    "#card .tr-bt { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; margin-top: 14px; }",
    "#card .tr-bt button { height: 62px; border-radius: 14px; background: " + GPS_DA.carte2 + "; border: 1px solid " + GPS_DA.trait + "; color: " + GPS_DA.texte + "; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; font: inherit; font-size: 13px; cursor: pointer; --mdc-icon-size: 20px; }",
    "#card .tr-bt button ha-icon { color: " + GPS_DA.pale + "; } #card .tr-bt .tr-stop, #card .tr-bt .tr-stop ha-icon { color: " + GPS_DA.rouge + "; }"
  ].join("\n"));
