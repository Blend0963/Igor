  // ----- Home Assistant's notifications: those waiting and those sent -----
  // The ones waiting (persistent_notification, the bell of the sidebar),
  // live; `cb(list)` with the newest first. Returns a function that stops.
  function watchPersistent(hass, cb) {
    var current = {}, stop = null, done = false;
    var emit = function () {
      cb(Object.keys(current).map(function (k) { return current[k]; })
        .sort(function (a, b) { return Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0); }));
    };
    try {
      hass.connection.subscribeMessage(function (m) {
        if (!m) return;
        if (m.type === "current") current = {};
        var n = m.notifications || {};
        Object.keys(n).forEach(function (k) {
          if (m.type === "removed") delete current[k]; else current[k] = n[k];
        });
        emit();
      }, { type: "persistent_notification/subscribe" }).then(function (u) { if (done) u(); else stop = u; }).catch(function () { cb([]); });
    } catch (e) { cb([]); }
    return function () { done = true; if (stop) { try { stop(); } catch (e) { /* gone */ } stop = null; } };
  }
  // The newest sent notification this screen has shown (kept by the browser).
  function seenSent() {
    try { return window.localStorage.getItem("igor-notifications-seen") || ""; } catch (e) { return ""; }
  }
  function markSent(at) {
    if (!at || at <= seenSent()) return;
    try { window.localStorage.setItem("igor-notifications-seen", at); } catch (e) { /* no storage */ }
    window.dispatchEvent(new Event("igor-notifications-seen"));
  }
  function newestSent(hass) {
    return hass.callWS({ type: "call_service", domain: "nives", service: "notifications", service_data: { limit: 1 }, return_response: true })
      .then(function (r) { var e = r && r.response && r.response.entries; return e && e[0] ? e[0].at : ""; })
      .catch(function () { return ""; });
  }
  function whenText(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toDateString() === new Date().toDateString() ? hhmm(d) : pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + " " + hhmm(d);
  }
  // Home Assistant's notifications are Markdown (titles, bold, links, pictures,
  // often a picture written into the text): shown as such, built as nodes,
  // never as HTML. A picture is kept only from a web address or as image data.
  var MD_IMG = /^(data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+\/=]+|https?:\/\/\S+)$/;
  function mdInline(parent, text) {
    String(text || "").split(/(\*\*[^*]+\*\*|\[[^\]]*\]\([^)\s]+\)|https?:\/\/[^\s<>")]+)/).forEach(function (part) {
      if (!part) return;
      var b = part.match(/^\*\*([^*]+)\*\*$/), l = part.match(/^\[([^\]]*)\]\(([^)\s]+)\)$/);
      if (b) el("strong", "", parent, b[1]);
      else if (l || /^https?:\/\//.test(part)) {
        var href = l ? l[2] : part, label = l ? (l[1] || l[2]) : part;
        if (/^https?:\/\//.test(href)) {
          var a = el("a", "", parent, label.length > 48 ? label.slice(0, 45) + "…" : label);
          a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer";
        } else if (/^\//.test(href)) {
          var n = el("a", "", parent, label);
          n.href = href;
          n.addEventListener("click", function (ev) { ev.preventDefault(); navigate(href); });
        } else parent.appendChild(document.createTextNode(label));
      } else parent.appendChild(document.createTextNode(part));
    });
  }
  function markdown(parent, text) {
    // A picture's data wrapped over several lines is one address again.
    var src = String(text || "").replace(/!\[([^\]]*)\]\(\s*([^)]*?)\s*\)/g, function (m, alt, url) {
      return "\n![" + alt + "](" + url.replace(/\s+/g, "") + ")\n";
    });
    var para = null;
    src.split(/\r?\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) { para = null; return; }
      var img = t.match(/^!\[([^\]]*)\]\(([^)]+)\)$/), h = t.match(/^#{1,6}\s+(.*)$/), li = t.match(/^[-*]\s+(.*)$/);
      if (img) {
        para = null;
        if (MD_IMG.test(img[2])) { var im = el("img", "pic", parent); im.src = img[2]; im.alt = img[1] || ""; im.loading = "lazy"; }
        return;
      }
      if (h) { para = null; mdInline(el("div", "mh", parent), h[1]); return; }
      if (li) { para = null; var d = el("div", "li", parent); mdInline(d, li[1]); return; }
      if (para) para.appendChild(document.createElement("br"));
      else para = el("div", "p", parent);
      mdInline(para, t);
    });
  }
  function channelName(e) {
    if (e.channel === "telegram" || e.service.indexOf("telegram_bot.") === 0) return "telegram";
    if (/mobile_app_/.test(e.target || "")) return "téléphone";
    if (e.service === "notify.persistent_notification") return "ha";
    return String(e.target || e.service).replace(/^notify\./, "");
  }

  //   type: custom:igor-notifications-card
  //   title: notifications
  //   limit: 30             # sent notifications read (the newest)
  //   waiting: true         # Home Assistant's notifications to deal with, on top
  //   sent: true            # what Home Assistant sent (notify, Telegram), administrators only
  class IgorNotificationsCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 6; }
    build() {
      this.style([
        ".list { flex: 1; min-height: 0; overflow-y: auto; }",
        ".sec { color: var(--faint); font-size: calc(10px * var(--igor-zoom, 1)); letter-spacing: calc(0.14em * var(--igor-track, 1)); text-transform: var(--igor-upper, uppercase); padding: 8px 0 3px; display: flex; justify-content: space-between; }",
        ".n { display: grid; grid-template-columns: 6ch minmax(0, 1fr) auto; gap: 2px 10px; padding: 7px 0; border-bottom: 1px solid var(--line); align-items: start; }",
        ".n .h { color: var(--faint); font-variant-numeric: tabular-nums; }",
        ".n .b { min-width: 0; display: grid; gap: 2px; }",
        ".n b { color: var(--fg); font-weight: 500; overflow-wrap: anywhere; }",
        ".n .m { color: var(--dim); overflow-wrap: anywhere; max-height: 15em; overflow: hidden; display: grid; gap: 4px; }",
        ".n .m .mh { color: var(--fg); font-weight: 500; } .n .m strong { color: var(--fg); font-weight: 500; } .n .m .li::before { content: '· '; color: var(--faint); }",
        ".n .m .pic { max-width: min(100%, 320px); max-height: 7em; border-radius: var(--igor-radius, 3px); border: 1px solid var(--line); background: var(--bg); object-fit: contain; }",
        ".n.open .m .pic { max-height: 260px; }",
        ".n.open .m { max-height: none; }",
        ".n .m a, .n .map { color: var(--acc); text-decoration: none; }",
        ".n .map { font-size: calc(11px * var(--igor-zoom, 1)); cursor: pointer; display: inline-flex; align-items: center; gap: 4px; --mdc-icon-size: 14px; }",
        ".n.wait { border-left: 2px solid var(--igor-signal, #e5323b); padding-left: 8px; }",
        ".chip { font-size: calc(10px * var(--igor-zoom, 1)); border-radius: var(--igor-radius, 3px); padding: 1px 8px; border: 1px solid var(--line); color: var(--dim); white-space: nowrap; }",
        ".x { background: none; border: 1px solid var(--line); color: var(--dim); border-radius: var(--igor-radius, 3px); width: 30px; height: 30px; padding: 0; display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 16px; }",
        ".x:hover { color: var(--fg); border-color: var(--acc); }",
        ".empty { color: var(--dim); padding: 8px 0; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var top = el("div", "top", card);
      el("span", "t sub", top, (this.config.title || "notifications").toUpperCase()).style.letterSpacing = "0.12em";
      this.countEl = el("span", "sub", top, "");
      this.list = el("div", "list", card);
      this.waiting = [];
      this.sent = null;
      this.error = "";
    }
    connectedCallback() {
      if (this._built && this._hass) this.start(this._hass);
    }
    disconnectedCallback() {
      clearInterval(this.timer); this.timer = null;
      if (this.unwatch) { this.unwatch(); this.unwatch = null; }
    }
    update(hass) {
      if (!this.timer && this.isConnected) this.start(hass);
    }
    start(hass) {
      if (this.config.waiting !== false && !this.unwatch) {
        this.unwatch = watchPersistent(hass, (list) => { this.waiting = list; this.render(); });
      }
      if (this.config.sent !== false) {
        this.load();
        clearInterval(this.timer);
        this.timer = setInterval(() => this.load(), 30000);
      } else if (!this.timer) this.timer = -1;
    }
    load() {
      var hass = this._hass;
      if (!hass || this.loading) return;
      if (!(hass.user && hass.user.is_admin)) { this.error = "envoyées : réservé aux administrateurs"; this.render(); return; }
      this.loading = true;
      var limit = Math.max(1, Math.min(200, Number(this.config.limit) || 30));
      hass.callWS({ type: "call_service", domain: "nives", service: "notifications", service_data: { limit: limit }, return_response: true })
        .then((r) => { this.sent = (r && r.response && r.response.entries) || []; this.error = ""; })
        .catch(() => { this.error = "historique indisponible (intégration Igor à jour ?)"; })
        .then(() => { this.loading = false; this.render(); });
    }
    row(cls, when, title, message, right) {
      var n = el("div", "n " + cls, this.list);
      el("span", "h", n, when);
      var b = el("div", "b", n);
      if (title) el("b", "", b, title);
      if (message) markdown(el("div", "m", b), message);
      n.addEventListener("click", (ev) => { if (ev.target.tagName !== "A" && ev.target.tagName !== "BUTTON") n.classList.toggle("open"); });
      if (right) n.appendChild(right);
      return b;
    }
    render() {
      this.list.innerHTML = "";
      var w = this.waiting || [];
      this.countEl.textContent = w.length ? w.length + " à traiter" : "";
      if (this.config.waiting !== false && w.length) {
        el("div", "sec", this.list, "à traiter");
        w.forEach((p) => {
          var x = el("button", "x", null);
          icon(x, "mdi:close");
          x.type = "button"; x.title = "Effacer"; x.setAttribute("aria-label", "Effacer");
          x.addEventListener("click", () => {
            this._hass.callService("persistent_notification", "dismiss", { notification_id: p.notification_id });
          });
          this.row("wait", whenText(p.created_at), p.title || "", p.message || "", x);
        });
      }
      if (this.config.sent === false) {
        if (!w.length) el("div", "empty", this.list, "Rien à traiter.");
        return;
      }
      el("div", "sec", this.list, "envoyées");
      if (this.error) { el("div", "empty", this.list, this.error); return; }
      if (this.sent == null) { el("div", "empty", this.list, "…"); return; }
      if (!this.sent.length) { el("div", "empty", this.list, "Aucune notification envoyée pour l'instant."); return; }
      if (this.isConnected && this.sent[0].at) markSent(this.sent[0].at);
      this.sent.forEach((e) => {
        var b = this.row("", whenText(e.at), e.title, e.message, el("span", "chip", null, channelName(e)));
        if (e.latitude != null && e.longitude != null && isFinite(Number(e.latitude)) && isFinite(Number(e.longitude))) {
          var a = el("a", "map", b);
          icon(a, "mdi:map-marker-outline");
          a.appendChild(document.createTextNode("voir sur la carte"));
          // Pas de Google Maps : OpenStreetMap, avec un repère.
          a.href = "https://www.openstreetmap.org/?mlat=" + Number(e.latitude) + "&mlon=" + Number(e.longitude) + "#map=17/" + Number(e.latitude) + "/" + Number(e.longitude);
          a.target = "_blank"; a.rel = "noopener noreferrer";
        }
      });
    }
  }

