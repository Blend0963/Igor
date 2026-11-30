  // ----- igor-schedule-card: the servicing ahead, on the kilometres to come -----
  //   type: custom:igor-schedule-card
  //   odometer: sensor.car_odometer
  //   horizon: 15000                            # km shown ahead
  //   km_per_day: 40                            # to place the dated ones (else from km_month)
  //   km_month: sensor.car_km_this_month
  //   items:
  //     - { name: Vidange, entity: sensor.car_oil, set: input_number.car_oil_km }    # km left; set at 0 = « à renseigner »
  //     - { name: CT, entity: sensor.car_inspection, unit: j }                       # days left
  class IgorScheduleCard extends IgorCard {
    setConfig(config) {
      if (!config || !Array.isArray(config.items) || !config.items.length) throw new Error("igor-schedule-card: items est requis");
      this.config = config;
    }
    getCardSize() { return 5; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        ".top { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex: none; }",
        ".odo { font-size: 30px; line-height: 1; font-variant-numeric: tabular-nums; } .odo small { font-size: 12px; color: var(--dim); }",
        ".nx { text-align: right; } .nx span { display: block; font-size: 11px; color: var(--dim); } .nx b { font-weight: 400; font-size: 17px; }",
        // The road ahead as one thick bar (numbered pins on it), and under it
        // one tidy cell per item, by due date: no label written over another.
        "ha-card { display: flex; flex-direction: column; }",
        ".ax { flex: 1 1 0; min-height: 140px; display: flex; flex-direction: column; justify-content: center; gap: 10px; margin-top: 6px; }",
        ".trk { position: relative; height: 54px; margin: 0 18px; flex: none; }",
        ".ln { position: absolute; left: 0; right: 0; top: 22px; height: 10px; border-radius: 5px; background: linear-gradient(90deg, rgba(92,194,143,.35), var(--track) 35%); }",
        ".tk { position: absolute; top: 38px; font-size: 11px; color: var(--dim); transform: translateX(-50%); white-space: nowrap; } .tk.l { transform: none; } .tk.r { transform: translateX(-100%); }",
        ".pin { position: absolute; top: 27px; width: 0; } .pin i { position: absolute; left: -13px; top: -13px; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-size: 13px; font-weight: 700; color: #0b0d10; box-shadow: 0 0 0 3px var(--card, #121418); }",
        ".pin.lift i { top: -33px; } .pin.lift::after { content: ''; position: absolute; left: -1px; top: -8px; height: 8px; border-left: 2px solid var(--line); }",
        ".its { display: grid; grid-template-columns: repeat(var(--n, 5), minmax(0, 1fr)); gap: 8px; flex: none; }",
        ".it { border: 1px solid var(--line); border-top-width: 3px; padding: 7px 9px; min-width: 0; display: flex; flex-direction: column; gap: 3px; }",
        ".it i { font-style: normal; font-size: 11px; font-weight: 700; letter-spacing: .08em; }",
        ".it b { font-weight: 400; font-size: 13px; line-height: 1.2; overflow-wrap: normal; word-break: normal; hyphens: none; } .it span { font-size: 12px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      el("div", "h", card, this.config.title || "échéancier");
      var top = el("div", "top", card);
      this.odo = el("div", "odo", top);
      this.next = el("div", "nx", top);
      this.ax = el("div", "ax", card);
    }
    update(hass) {
      var c = this.config;
      var ids = [c.odometer, c.km_month].concat(c.items.map((i) => i.entity), c.items.map((i) => i.set));
      var key = ids.map((id) => id && hass.states[id] ? hass.states[id].state : "").join("|");
      if (key === this.key) return;
      this.key = key;
      var odo = numOf(hass, c.odometer), H = Number(c.horizon) || 15000;
      var kpd = Number(c.km_per_day) || 0;
      if (!kpd) { var m = numOf(hass, c.km_month), day = new Date().getDate(); kpd = m && day ? Math.max(5, m / day) : 40; }
      this.odo.innerHTML = "";
      this.odo.appendChild(document.createTextNode(odo == null ? "—" : fr(odo, 0) + " "));
      el("small", "", this.odo, "km");
      var evs = c.items.map((it) => {
        var left = numOf(hass, it.entity), unset = it.set && (numOf(hass, it.set) || 0) <= 0;
        var days = it.unit === "j", km = left == null || unset ? null : days ? left * kpd : left;
        var lvl = unset || left == null ? "none" : left < 0 ? "bad" : left < (days ? 30 : (it.warn != null ? Number(it.warn) : 1000)) ? "warn" : "ok";
        var label = unset || left == null ? "à renseigner" : left < 0 ? "dépassé de " + fr(-left, 0) + (days ? " j" : " km") : days ? "dans " + fr(left, 0) + " j" : (odo != null ? fr(odo + left, 0) + " km" : fr(left, 0) + " km");
        return { it: it, km: km, lvl: lvl, label: label, left: left, days: days };
      });
      var col = { ok: CAR_OK, warn: CAR_WARN, bad: CAR_BAD, none: "#8a9099" };
      var soon = evs.filter((e) => e.lvl !== "none" && e.km != null).sort((a, b) => a.km - b.km)[0];
      this.next.innerHTML = "";
      el("span", "", this.next, "prochaine échéance");
      var nb = el("b", "", this.next, soon ? soon.it.name + " · " + (soon.days ? fr(soon.left, 0) + " j" : fr(soon.left, 0) + " km") : "—");
      if (soon) nb.style.color = col[soon.lvl];
      this.ax.innerHTML = "";
      var trk = el("div", "trk", this.ax); el("div", "ln", trk);
      // The scale follows what is ahead: the farthest known item (with room),
      // never less than `horizon` — nothing piled up at the right edge.
      var far = evs.reduce((m, e) => e.km != null && e.km > m ? e.km : m, 0);
      H = Math.max(H, far * 1.08);
      // Placed along the next H km (a square-root scale: what comes soon gets
      // more room); numbered by due order; two pins too close: the later one
      // stands up on a stalk. Below, the same order, one cell each.
      var order = evs.slice().sort((a, b) => (a.km == null ? Infinity : a.km) - (b.km == null ? Infinity : b.km));
      var X = (km) => km == null ? 100 : Math.max(0, Math.min(100, Math.sqrt(Math.max(0, km) / H) * 100));
      // Only « aujourd'hui »: the scale is not even (what comes soon gets more
      // room), so a figure in the middle would mislead; the cells give the km.
      el("div", "tk l", trk, "aujourd'hui").style.left = "0%";
      // All the pins on the bar: two too close are spread apart a little
      // (never on top of each other), kept in order and inside the bar.
      var xs = order.map((e) => X(e.km)), gap = Math.min(6, 100 / Math.max(1, order.length));
      for (var k = 1; k < xs.length; k++) if (xs[k] - xs[k - 1] < gap) xs[k] = xs[k - 1] + gap;
      for (var k2 = xs.length - 1; k2 >= 0; k2--) { var cap = k2 === xs.length - 1 ? 100 : xs[k2 + 1] - gap; if (xs[k2] > cap) xs[k2] = cap; }
      var its = el("div", "its", this.ax);
      its.style.setProperty("--n", String(Math.max(1, order.length)));
      order.forEach((e, n) => {
        var x = Math.max(0, xs[n]);
        var p = el("div", "pin", trk); p.style.left = x + "%";
        var pi = el("i", "", p, String(n + 1)); pi.style.background = col[e.lvl];
        var it = el("div", "it", its); it.style.borderTopColor = col[e.lvl];
        var ii = el("i", "", it, String(n + 1)); ii.style.color = col[e.lvl];
        var b = el("b", "", it, e.it.name); if (e.lvl !== "ok") b.style.color = col[e.lvl];
        el("span", "", it, e.label + (e.km != null && e.km > H ? " ›" : ""));
      });
    }
  }

