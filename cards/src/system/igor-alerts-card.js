  // ----- igor-alerts-card: what is wrong, first -----
  //   type: custom:igor-alerts-card
  //   gateway: sensor.opnsense_…_gateway_wan_dhcp_status   # the internet
  //   memory_warn: 90       # % of a machine's memory
  //   temp_warn: 55         # °C of a disk
  // Found by itself: Proxmox machines stopped or short of memory, disks too
  // hot, containers stopped (a « relancer » button) and images to update.
  class IgorAlertsCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    build() {
      this.style([
        ".sum { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; text-align: center; padding: 4px 0 8px; border-bottom: 1px solid var(--line); flex: none; }",
        ".sum b { display: block; font-size: calc(19px * var(--igor-zoom, 1)); font-weight: 500; }",
        ".sum span { color: var(--dim); font-size: calc(10.5px * var(--igor-zoom, 1)); }",
        ".al { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; gap: 10px; align-items: start; padding: 8px 0; border-bottom: 1px dashed var(--line); --mdc-icon-size: 18px; }",
        ".al:last-child { border-bottom: 0; }",
        ".al .t div { color: var(--dim); font-size: calc(11px * var(--igor-zoom, 1)); }",
        ".al.warn ha-icon { color: var(--wait); } .al.bad ha-icon { color: var(--bad); }",
        ".chip { font-size: calc(10.5px * var(--igor-zoom, 1)); border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); padding: 2px 9px; color: var(--dim); background: none; font-family: inherit; cursor: pointer; white-space: nowrap; }",
        ".ok { color: var(--okc); padding: 10px 0; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      el("span", "t", top, this.config.title || "ce qui ne va pas");
      this.count = el("span", "sub", top);
      this.sum = el("div", "sum", card);
      this.list = el("div", "", card);
    }
    update(hass, prev) {
      var now = Date.now();
      if (prev && now - (this.drawn || 0) < 10000) return;
      this.drawn = now;
      var c = this.config, alerts = [], memWarn = Number(c.memory_warn) || 90, tempWarn = Number(c.temp_warn) || 55;
      var S = function (id) { return id ? hass.states[id] : null; };
      var P = proxmoxParts(hass, c.proxmox || "proxmoxve");
      var machines = (P.node ? [P.node] : []).concat(P.guests), up = 0;
      machines.forEach(function (m) {
        var st = S(m.status), running = !st || ["on", "running", "online"].indexOf(st.state) >= 0;
        if (running) up++;
        else alerts.push(["bad", "mdi:server-off", m.label + " arrêtée", "", m.status, "voir"]);
        var mp = num(S(m.memp));
        if (running && mp != null && mp >= memWarn) alerts.push(["warn", "mdi:memory", m.label + " · mémoire " + Math.round(mp) + " %", m === P.node ? "l'hôte manque de mémoire" : "", m.memp, "voir"]);
      });
      P.disks.forEach(function (d) {
        var t = num(S(d.temp));
        if (t != null && t >= tempWarn) alerts.push(["warn", "mdi:thermometer-alert", d.label + " · " + Math.round(t) + "°", "disque chaud", d.temp, "voir"]);
      });
      var cts = dockerContainers(hass, c.docker || "portainer").filter(function (x) { var st = S(x.state); return st && ["unavailable", "unknown"].indexOf(String(st.state).toLowerCase()) < 0; });
      var running = 0, updates = [];
      cts.forEach(function (x) {
        var st = String(S(x.state).state).toLowerCase();
        if (st === "running") running++;
        else alerts.push(["bad", "mdi:package-variant-closed-remove", x.name + " · " + (st === "exited" ? "arrêté" : st), "", x.restart ? { press: x.restart } : x.state, x.restart ? "relancer" : "voir"]);
        if (S(x.update) && S(x.update).state === "on") updates.push(x);
      });
      if (updates.length) alerts.push(["warn", "mdi:update", updates.length + (updates.length > 1 ? " images à mettre à jour" : " image à mettre à jour"), updates.map(function (x) { return x.name; }).join(", "), updates[0].update, "voir"]);
      var gw = c.gateway ? S(c.gateway) : null, net = gw ? String(gw.state).toLowerCase() : "";
      if (gw && net !== "online") alerts.push(["bad", "mdi:web-off", "internet · " + (GW_WORDS[net] || net), "passerelle principale", c.gateway, "voir"]);
      this.count.textContent = alerts.length ? String(alerts.length) : "";
      this.sum.innerHTML = "";
      [[up + "/" + machines.length, "machines", up < machines.length], [running + "/" + cts.length, "conteneurs", running < cts.length], [gw ? (net === "online" ? "ok" : "coupé") : "—", "internet", gw && net !== "online"]].forEach((x) => {
        var s = el("span", "", this.sum);
        el("b", x[2] ? "warn" : "okc", s, x[0]);
        s.appendChild(document.createTextNode(x[1]));
      });
      this.list.innerHTML = "";
      if (!alerts.length) { el("div", "ok", this.list, "Tout va bien."); return; }
      alerts.forEach((a) => {
        var row = el("div", "al " + a[0], this.list);
        icon(row, a[1]);
        var t = el("span", "t", row, a[2]);
        if (a[3]) el("div", "", t, a[3]);
        var b = el("button", "chip", row, a[5]);
        b.type = "button";
        b.addEventListener("click", () => {
          if (a[4] && a[4].press) { press(this._hass, a[4].press); b.textContent = "envoyé"; }
          else if (a[4]) moreInfo(this, a[4]);
        });
      });
    }
  }

