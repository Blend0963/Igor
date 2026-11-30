  // ----- « Partir à l'heure » and the car parks at the arrival -----
  // Igor's server reads the calendars (sensor.igor_prochain_depart): the next
  // appointment with a place shows under the search bar from 90 minutes
  // before leaving, counting down, « Y aller » one touch away. Near the
  // arrival by car (1.2 km), the car parks there are offered.
  Object.assign(IgorGpsCard.prototype, {
    leaveCheck() {
      var st = this._hass && this._hass.states["sensor.igor_prochain_depart"], a = st && st.attributes;
      var at = st && Date.parse(st.state);
      var show = !!(a && at && isFinite(a.latitude) && !this.dest && this.config.controls !== "rail" && !this.config.display_only);
      var mins = show ? Math.round((at - Date.now()) / 60000) : null;
      if (show && (mins > 90 || mins < -20 || this.leaveShut === st.state)) show = false;
      var el = this.$("leave");
      if (!show) { if (el) el.hidden = true; clearInterval(this.leaveT); this.leaveT = null; return; }
      if (!el) {
        el = document.createElement("div"); el.id = "leave"; el.className = "leavechip";
        el.innerHTML = '<ha-icon icon="mdi:calendar-clock"></ha-icon><div class="lv-t"><b></b><small></small></div><button type="button" class="lv-go">Y aller</button><button type="button" class="lv-x" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button>';
        el.querySelector(".lv-go").addEventListener("click", (ev) => {
          ev.stopPropagation();
          var s2 = this._hass.states["sensor.igor_prochain_depart"], b = s2 && s2.attributes;
          if (!b) return;
          this.travelMode = b.mode === "pedestrian" ? "pedestrian" : this.travelMode || "car";
          this.chooseNext = true;
          this.setDestination({ lat: Number(b.latitude), lon: Number(b.longitude), name: String(b.summary || b.location || "Rendez-vous").slice(0, 40) }, true);
          el.hidden = true;
        });
        el.querySelector(".lv-x").addEventListener("click", (ev) => { ev.stopPropagation(); this.leaveShut = (this._hass.states["sensor.igor_prochain_depart"] || {}).state; el.hidden = true; });
        el.addEventListener("click", (ev) => ev.stopPropagation());
        this.$("card").appendChild(el);
      }
      var hm = (t) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ");
      el.querySelector("b").textContent = (a.summary || "Rendez-vous") + " à " + hm(Date.parse(a.start));
      el.querySelector("small").textContent = (mins <= 0 ? "Partez maintenant" : "Partir dans " + mins + " min, à " + hm(at)) + " · " + a.travel_min + " min " + (a.mode === "pedestrian" ? "à pied" : "de route");
      el.classList.toggle("urgent", mins <= 5);
      el.hidden = false;
      if (!this.leaveT) this.leaveT = setInterval(() => this.leaveCheck(), 30000);
    },
    // The car parks around the arrival: HERE's (with its key), else Igor's
    // library; a touch, and the way goes there instead.
    async arrivalParkings(d) {
      var list = [];
      try {
        var res = await this._hass.callWS({ type: "call_service", domain: "nives", service: "here_parking", return_response: true, service_data: { latitude: d.lat, longitude: d.lon, limit: 5 } });
        var r = res && res.response;
        if (r && r.ok) list = (r.parkings || []).map((x) => ({ name: x.name || "Parking", lat: x.lat, lon: x.lon }));
      } catch (e) { /* the library then */ }
      if (!list.length) {
        try {
          var subs = Object.keys(GPS_PLACE_OF).filter((k) => /parking/.test(k));
          list = ((await this.igorNear([[d.lon, d.lat]], 700, subs, 8)) || []).map((x) => ({ name: x.name || "Parking", lat: x.lat, lon: x.lon }));
        } catch (e) { list = []; }
      }
      if (this.dest !== d || !list.length) return;
      list.forEach((x) => { x.d = gpsDist([d.lon, d.lat], [x.lon, x.lat]); });
      list = list.filter((x) => x.d < 900).sort((a, b) => a.d - b.d).slice(0, 3);
      if (!list.length) return;
      var el = this.$("parkbar");
      if (!el) { el = document.createElement("div"); el.id = "parkbar"; el.className = "parkbar"; this.$("card").appendChild(el); el.addEventListener("click", (ev) => ev.stopPropagation()); }
      var esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
      el.innerHTML = '<div class="pk-h"><ha-icon icon="mdi:parking"></ha-icon><b>Se garer près de l\'arrivée</b><button type="button" class="pk-x" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
        list.map((x, i) => '<button type="button" class="pk-r" data-i="' + i + '"><i>P</i><span>' + esc(x.name) + '</span><small>' + gpsMetres(x.d) + ' de l\'arrivée · ' + Math.max(1, Math.round(x.d / 75)) + ' min à pied</small></button>').join("");
      el.querySelector(".pk-x").addEventListener("click", () => { el.hidden = true; });
      el.querySelectorAll(".pk-r").forEach((b) => b.addEventListener("click", () => {
        var x = list[Number(b.dataset.i)], dd = this.dest;
        el.hidden = true;
        this.setDestination(Object.assign({}, dd, { lat: x.lat, lon: x.lon, name: x.name, via: [], parking: 1 }), true);
        this.toast("Direction le parking · " + (dd && dd.name ? dd.name : "l'arrivée") + " à " + gpsMetres(x.d) + " à pied", 5000);
      }));
      el.hidden = false;
      clearTimeout(this.parkT); this.parkT = setTimeout(() => { el.hidden = true; }, 90000);
    }
  });
