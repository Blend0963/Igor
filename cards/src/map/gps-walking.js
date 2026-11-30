  // ----- Walking: a trail's profile, the IGN's map, the night coming -----
  Object.assign(IgorGpsCard.prototype, {
    // The sun's setting today (sun.sun), as a time; null when unknown.
    sunsetAt() {
      var s = this._hass && this._hass.states["sun.sun"], a = s && s.attributes, t = a && Date.parse(a.next_setting);
      if (!t) return null;
      // Past today's setting, next_setting is tomorrow's: none left today.
      return s.state === "below_horizon" ? null : t;
    },
    // A trail's profile: its altitudes along the way (the IGN's, through
    // Igor's server; else Mapbox's relief), drawn; up and down, the time it
    // takes (4 km an hour, 300 m of climb an hour more), and whether the day
    // lasts long enough.
    async trailProfile(lines, extra, place, title) {
      var esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
      var line = (lines || []).slice().sort((a, b) => b.length - a.length)[0] || [];
      var all = (lines || []).length > 1 && line.length < 60 ? [].concat.apply([], lines) : line;
      if (all.length < 2) { extra.hidden = false; extra.innerHTML = '<div class="pv-wait">Pas de tracé à mesurer.</div>'; return; }
      var cum = [0];
      for (var i = 1; i < all.length; i++) cum.push(cum[i - 1] + gpsDist(all[i - 1], all[i]));
      var L = cum[cum.length - 1], n = Math.max(2, Math.min(100, Math.round(L / 40))), pts = [], at = [];
      for (var k = 0, j = 0; k < n; k++) {
        var want = L * k / (n - 1);
        while (j < cum.length - 2 && cum[j + 1] < want) j++;
        var f = cum[j + 1] > cum[j] ? (want - cum[j]) / (cum[j + 1] - cum[j]) : 0;
        pts.push([all[j][0] + (all[j + 1][0] - all[j][0]) * f, all[j][1] + (all[j + 1][1] - all[j][1]) * f]); at.push(want);
      }
      extra.hidden = false; extra.innerHTML = '<div class="pv-wait">Profil du sentier…</div>'; place();
      var zs = null, up = 0, down = 0, src = "IGN";
      try {
        var r = await this._hass.callApi("POST", "nives/elevation", { points: pts });
        if (r && r.ok) { zs = r.z; up = r.up; down = r.down; }
      } catch (e) { zs = null; }
      if (!zs && this.map && this.map.queryTerrainElevation && this.map.getTerrain && this.map.getTerrain()) {
        zs = pts.map((p) => { try { return this.map.queryTerrainElevation(p, { exaggerated: false }); } catch (e) { return null; } });
        src = "Mapbox";
        var last = null; zs.forEach((z) => { if (z == null) return; if (last != null) { if (z - last > 3) { up += z - last; last = z; } else if (last - z > 3) { down += last - z; last = z; } } else last = z; });
        up = Math.round(up); down = Math.round(down);
      }
      if (!zs || zs.every((z) => z == null)) { extra.innerHTML = '<div class="pv-wait">Altitudes indisponibles (activez « Relief » dans Calques pour celles de Mapbox).</div>'; place(); return; }
      var ok = zs.map((z, q) => [at[q], z]).filter((x) => x[1] != null), lo = Math.min.apply(null, ok.map((x) => x[1])), hi = Math.max.apply(null, ok.map((x) => x[1]));
      var W = 300, H = 74, span = Math.max(30, hi - lo);
      var d = ok.map((x, q) => (q ? "L" : "M") + (x[0] / L * W).toFixed(1) + "," + (H - 4 - (x[1] - lo) / span * (H - 12)).toFixed(1)).join("");
      var km = L / 1000, hours = km / 4 + up / 300, hh = Math.floor(hours), mm = Math.round((hours - hh) * 60);
      var dur = (hh ? hh + " h " : "") + (mm < 10 && hh ? "0" : "") + mm + (hh ? "" : " min");
      var sun = this.sunsetAt(), night = "";
      if (sun) {
        var lastStart = sun - hours * 3600000, hm = (t) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ");
        night = lastStart < Date.now() ? '<div class="pf-night">La nuit tombe à ' + hm(sun) + ' : pas le temps de le faire en entier avant.</div>'
          : '<div class="pf-day">Partir avant ' + hm(lastStart) + ' pour finir de jour (coucher ' + hm(sun) + ').</div>';
      }
      extra.innerHTML = '<b class="pv-src">Profil · ' + esc(title || "") + '</b>' +
        '<svg class="pf" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><path d="' + d + 'L' + W + ',' + H + 'L0,' + H + 'Z" fill="rgba(79,154,58,.25)"/><path d="' + d + '" fill="none" stroke="#4f9a3a" stroke-width="2"/></svg>' +
        '<div class="pf-k"><span><b>' + (km < 10 ? km.toFixed(1).replace(".", ",") : Math.round(km)) + ' km</b>distance</span><span><b>↗ ' + up + ' m</b>montée</span><span><b>↘ ' + down + ' m</b>descente</span><span><b>' + dur + '</b>environ</span></div>' +
        '<div class="pf-a">' + Math.round(lo) + ' m → ' + Math.round(hi) + ' m · altitudes ' + src + '</div>' + night;
      place();
    }
  });
