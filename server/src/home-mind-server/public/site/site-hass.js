// The site's stand-in for Home Assistant's front end.
//
// Igor's cards (igor-wall.js) are the very file Home Assistant loads. They
// expect a few things of it: <ha-card>, <ha-icon>, a « hass » object, the
// dashboard's configuration and its address (/dashboard/view). This file
// gives them those, and nothing else. Every read and every command goes to
// the site's gateway (/site/api), which answers by the visitor's role.
(function () {
  "use strict";
  // The gateway's address: /site/api behind the portal; the wall's page sets its own
  // (window.IGOR_API_BASE = "/site/app/mur/api", its short session). Only a plain path is believed.
  var API = typeof window.IGOR_API_BASE === "string" && /^\/[a-z0-9/_-]*[a-z0-9_-]$/.test(window.IGOR_API_BASE) ? window.IGOR_API_BASE : "/site/api";
  // The map's own server (igor-geo), through the site: Igor Explorer's /api/nives/* and nives.* services.
  // The map's door: the wall has its own under its session (window.IGOR_GEO_BASE = "/site/app/mur/api/geo/"). Only a plain path.
  var GEO = typeof window.IGOR_GEO_BASE === "string" && /^\/[a-z0-9/_-]*\/$/.test(window.IGOR_GEO_BASE) ? window.IGOR_GEO_BASE : "/site/geo/";
  // The nives.* services that are not the map's (the wall, the network, the screen, the alarm):
  // they keep going through the site's gateway to Home Assistant, by the role's lists.
  var NIVES_OF_HA = ["listen", "screen", "disarm", "journal", "news", "notifications", "dns_log", "dns_map", "net_map", "wifi_clients", "wifi_scan", "unlock_screen"];
  function isMap(domain, service) { return domain === "nives" && NIVES_OF_HA.indexOf(String(service)) < 0; }
  var NOT_HERE = "Pas encore disponible sur le site.";
  // Le mur (clé en place) : ses lectures du Homelab (réseau, DNS, le monde) et ses registres passent par sa propre porte
  // (/homelab/…, site/mur/homelab.ts), jamais par /service, et le fond de carte du monde aussi. Sur le site, rien ne change.
  var WALL = API.indexOf("/site/app/mur/") === 0;
  var HOMELAB_READS = ["net_map", "dns_log", "dns_map"];
  if (WALL && typeof window.IGOR_WORLD_URL !== "string") window.IGOR_WORLD_URL = API + "/homelab/monde";

  function toast(msg) {
    var t = document.getElementById("site-toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.classList.remove("on"); }, 3200);
  }
  function getJson(path) {
    return fetch(API + path, { credentials: "same-origin" }).then(function (r) {
      // The session ended: back through the portal.
      if (r.status === 401) { window.location.reload(); throw new Error("401"); }
      if (!r.ok) { var e = new Error(String(r.status)); e.status = r.status; throw e; }
      return r.json();
    });
  }

  // ---- <ha-card> and <ha-icon>, as the cards use them ----
  customElements.define("ha-card", class extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" }).innerHTML =
        "<style>:host{display:block;position:relative;box-sizing:border-box;color:var(--primary-text-color);" +
        "background:var(--ha-card-background,var(--card-background-color,#12171c));" +
        "border:var(--ha-card-border-width,1px) solid var(--ha-card-border-color,var(--divider-color,#1f262e));" +
        "border-radius:var(--ha-card-border-radius,12px);box-shadow:var(--ha-card-box-shadow,none);transition:all .3s ease-out}" +
        ".h{font-size:var(--ha-card-header-font-size,24px);padding:12px 16px 16px;line-height:1.2}</style><div class='h' hidden></div><slot></slot>";
    }
    set header(v) { var h = this.shadowRoot.querySelector(".h"); h.textContent = v || ""; h.hidden = !v; }
  });
  // An icon's drawing: asked as « mdi.close » (the proxy in front of the wall refuses « : » and « %3A » in a
  // path; the server reads the dot as the colon). A failure is never kept: forgotten at once, and the icon
  // that stayed empty asks again later (30 s, 2 min, 10 min), so a passing error does not leave it blank.
  var icons = {}, ICON_RETRY = [30000, 120000, 600000];
  function iconPath(name) {
    if (!/^[a-z]+:[a-z0-9-]+$/.test(name)) return Promise.resolve("");
    if (!icons[name]) {
      icons[name] = getJson("/icon/" + name.replace(":", ".")).then(function (j) { return (j && j.path) || ""; }).catch(function () { return ""; })
        .then(function (d) { if (!d) delete icons[name]; return d; });
    }
    return icons[name];
  }
  customElements.define("ha-icon", class extends HTMLElement {
    static get observedAttributes() { return ["icon"]; }
    constructor() {
      super();
      this.attachShadow({ mode: "open" }).innerHTML =
        "<style>:host{display:inline-flex;align-items:center;justify-content:center;position:relative;vertical-align:middle;fill:currentColor;" +
        "width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px)}svg{width:100%;height:100%;display:block;pointer-events:none}</style>" +
        "<svg viewBox='0 0 24 24' focusable='false' aria-hidden='true'><path></path></svg>";
    }
    get icon() { return this._icon; }
    set icon(v) { this._icon = v; this._tries = 0; this.draw(); }
    attributeChangedCallback(_n, _o, v) { if (v !== this._icon) { this._icon = v; this._tries = 0; this.draw(); } }
    draw() {
      var self = this, name = this._icon, p = this.shadowRoot.querySelector("path");
      clearTimeout(this._retry);
      if (!name) { p.setAttribute("d", ""); return; }
      iconPath(String(name)).then(function (d) {
        if (self._icon !== name) return;
        p.setAttribute("d", d || "");
        var wait = ICON_RETRY[self._tries || 0];
        if (!d && wait) { self._tries = (self._tries || 0) + 1; self._retry = setTimeout(function () { if (self.isConnected) self.draw(); }, wait); }
      });
    }
  });

  // ---- Home Assistant's own cards the dashboards use around Igor's ----
  function createCard(cfg) {
    cfg = cfg || {};
    var type = String(cfg.type || "");
    // A row of buttons with none left for the site takes no room.
    if (type === "custom:igor-buttons-card" && Array.isArray(cfg.buttons) && !cfg.buttons.length) {
      var none = document.createElement("div");
      none.hidden = true;
      return none;
    }
    var tag = type.indexOf("custom:") === 0 ? type.slice(7) : "site-" + type;
    if (!customElements.get(tag)) tag = "site-missing";
    var node = document.createElement(tag);
    try { node.setConfig(cfg); } catch (e) { node = document.createElement("site-missing"); node.setConfig({ type: type, error: e && e.message }); }
    return node;
  }
  class Group extends HTMLElement {
    setConfig(cfg) {
      this.cfg = cfg;
      this.kids = (cfg.cards || []).map(createCard);
      this.style.cssText = this.layout(cfg);
      this.replaceChildren.apply(this, this.kids);
    }
    set hass(h) { this.kids.forEach(function (k) { k.hass = h; }); }
  }
  customElements.define("site-grid", class extends Group {
    layout(cfg) { return "display:grid;gap:8px;grid-template-columns:repeat(" + (Number(cfg.columns) || 3) + ",minmax(0,1fr))"; }
  });
  customElements.define("site-vertical-stack", class extends Group { layout() { return "display:flex;flex-direction:column;gap:8px"; } });
  customElements.define("site-horizontal-stack", class extends Group { layout() { return "display:flex;gap:8px"; } });
  customElements.define("site-conditional", class extends HTMLElement {
    setConfig(cfg) { this.cfg = cfg; this.kid = createCard(cfg.card); this.hidden = true; this.appendChild(this.kid); }
    set hass(h) {
      this.kid.hass = h;
      this.hidden = !(this.cfg.conditions || []).every(function (c) {
        var s = h.states[c.entity];
        var v = s ? s.state : "unavailable";
        if (c.state !== undefined) return [].concat(c.state).map(String).indexOf(v) >= 0;
        if (c.state_not !== undefined) return [].concat(c.state_not).map(String).indexOf(v) < 0;
        return false;
      });
    }
  });
  customElements.define("site-missing", class extends HTMLElement {
    setConfig(cfg) {
      this.innerHTML = "";
      var card = document.createElement("ha-card");
      card.style.cssText = "padding:10px 12px;font-size:12px;color:var(--secondary-text-color)";
      card.textContent = "Carte « " + (cfg.type || "?") + " » : pas encore sur le site.";
      this.appendChild(card);
    }
    set hass(_h) {}
  });
  window.loadCardHelpers = function () { return Promise.resolve({ createCardElement: createCard }); };

  // ---- the « hass » object ----
  var states = {}, regEntities = {}, regDevices = {}, regAt = 0, regPending = null, regKey = "", top = null, me = { user: "", name: "", role: "" };
  function unavailable(what) { var e = new Error(NOT_HERE + " (" + what + ")"); e.code = "not_on_site"; return Promise.reject(e); }
  function postJson(path, body) {
    return fetch(API + path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Igor-Site": "1" }, body: JSON.stringify(body) });
  }
  // An error as Home Assistant gives it: the message of the server's « error ».
  function haError(status, body) {
    var msg = body && typeof body === "object" && typeof body.error === "string" ? body.error : "Response error: " + status;
    var e = new Error(msg);
    e.error = msg; e.code = "home_assistant_error"; e.status_code = status; e.body = body;
    return e;
  }
  // A request to the map's server. Anything but a read carries the site's own header.
  // The proxy in front of the wall only lets [A-Za-z0-9_.~%=&+,:-] through after the « ? » (a tile's
  // « t=11/1051/730 », a « ; » between points, a name's « ' » were refused, 404): anything else is
  // written %XX, which the map's server reads as the same thing.
  function plainQuery(path) {
    var q = path.indexOf("?");
    if (q < 0) return path;
    return path.slice(0, q + 1) + path.slice(q + 1).replace(/[^A-Za-z0-9_.~%=&+,:-]/gu, function (c) {
      return encodeURIComponent(c).replace(/[!'()*]/g, function (x) { return "%" + x.charCodeAt(0).toString(16).toUpperCase(); });
    });
  }
  function geoFetch(method, path, body) {
    // Une demi-paire UTF-16 isolée fait lever encodeURIComponent : une promesse rejetée, pas une exception.
    try { path = plainQuery(String(path)); } catch (e) { return Promise.reject(e); }
    var init = { method: method, credentials: "same-origin", headers: {} };
    if (method !== "GET" && method !== "HEAD") {
      init.headers["X-Igor-Site"] = "1";
      if (body !== undefined) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
    }
    return fetch(GEO + path, init).then(function (r) {
      if (r.status === 401) { window.location.reload(); throw new Error("401"); }
      var json = (r.headers.get("content-type") || "").indexOf("json") >= 0;
      return (json ? r.json().catch(function () { return null; }) : r.text()).then(function (b) {
        if (!r.ok) throw haError(r.status, b);
        return b;
      });
    });
  }
  // nives.<service> (Igor Explorer's): answered by the map's server, as Home Assistant would.
  function callNives(service, data, target) {
    if (!/^[a-z0-9_]{1,64}$/.test(String(service))) return Promise.reject(haError(400, { error: "service inconnu" }));
    return geoFetch("POST", "call/" + service, Object.assign({}, target || {}, data || {})).then(function (b) { return { context: {}, response: b }; });
  }
  function callService(domain, service, data, target, _notify, wantResponse) {
    if (isMap(domain, service)) return callNives(service, data, target);
    if (WALL && wantResponse && domain === "nives" && HOMELAB_READS.indexOf(String(service)) >= 0) {
      return postJson("/homelab/lire", { service: "nives." + service, data: data || {} }).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (b) {
          if (!r.ok) throw haError(r.status, b);
          return { context: {}, response: b ? b.resultat : null };
        });
      });
    }
    data = Object.assign({}, data || {});
    var ids = (target && target.entity_id) || data.entity_id;
    delete data.entity_id;
    var body = { service: domain + "." + service, data: data };
    if (ids !== undefined && ids !== null) body.entity_id = ids;
    if (wantResponse) body.return_response = true;
    return postJson("/service", body).then(function (r) {
      // The wall asks before a heavy action (alarm, lock, gate…): 409 {confirmer}, then the same request with confirme.
      if (r.status === 409 && !body.confirme && typeof window.IgorConfirmer === "function") {
        return r.json().catch(function () { return {}; }).then(function (j) {
          return Promise.resolve(window.IgorConfirmer(typeof j.confirmer === "string" ? j.confirmer : "Confirmer ?")).then(function (oui) {
            if (!oui) throw new Error("cancelled");
            body.confirme = true;
            // The question's nonce (30 s, this very request): without it the server asks again.
            if (typeof j.nonce === "string") body.nonce = j.nonce;
            return postJson("/service", body);
          });
        });
      }
      return r;
    }).then(function (r) {
      // What only reads fails quietly: the card says so itself.
      if (r.status === 403) { if (!wantResponse) toast("Votre rôle ne permet pas cette commande."); throw new Error("not allowed"); }
      if (!r.ok) { if (!wantResponse) toast("La commande n'est pas passée."); throw new Error(String(r.status)); }
      if (!wantResponse) { refresh(); return { context: {} }; }
      return r.json().then(function (j) { return { context: {}, response: j.response }; });
    });
  }
  function callWS(msg) {
    msg = msg || {};
    if (msg.type === "call_service" && isMap(msg.domain, msg.service)) return callNives(msg.service, msg.service_data, msg.target);
    if (msg.type === "call_service") return callService(msg.domain, msg.service, msg.service_data, msg.target, false, !!msg.return_response);
    if (msg.type === "history/history_during_period" || msg.type === "recorder/statistics_during_period") {
      return postJson("/recorder", msg).then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
    }
    if (msg.type === "lovelace/dashboards/list") return getJson("/dashboards");
    if (msg.type === "frontend/get_user_data") {
      var v = null;
      try { v = JSON.parse(localStorage.getItem("igor-site:" + msg.key)); } catch (e) { v = null; }
      return Promise.resolve({ value: v });
    }
    if (msg.type === "frontend/set_user_data") {
      try { localStorage.setItem("igor-site:" + msg.key, JSON.stringify(msg.value)); } catch (e) { /* private mode */ }
      return Promise.resolve(null);
    }
    return unavailable(msg.type);
  }
  // Home Assistant's REST interface, as far as the cards use it here.
  function callApi(method, path) {
    var m = /^history\/period\/([^?]+)\?filter_entity_id=([^&]+)/.exec(String(path));
    if (method === "GET" && m) return getJson("/history?start=" + m[1] + "&ids=" + encodeURIComponent(m[2]));
    // The map's questions on data from the web: « la phrase d'Igor », one call to the model
    // without any tool, nothing kept (never a turn of Igor: /igor/ask is for the person's own words).
    if (method === "POST" && path === "nives/phrase") {
      var p = arguments[2] || {};
      return postJson("/igor/phrase", { question: p.question, contexte: p.contexte, format: p.format }).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (b) { if (!r.ok) throw haError(r.status, b); return b; });
      });
    }
    // Un lieu touché sur la carte : des faits, et le site répond s'il a quelque chose à dire (/igor/lieu).
    if (method === "POST" && path === "nives/lieu") {
      return postJson("/igor/lieu", arguments[2] || {}).then(function (r) {
        return r.json().catch(function () { return null; }).then(function (b) { if (!r.ok) throw haError(r.status, b); return b; });
      });
    }
    // The guidance's voice: Igor's own, made by Igor's server (/igor/tts), kept by the page
    // as a sound of its own. Refused or missing: the reason, and the card falls back on the browser's voice.
    if (method === "POST" && path === "tts_get_url") {
      var say = arguments[2] || {};
      return postJson("/igor/tts", { text: String(say.message || "") }).then(function (r) {
        if (!r.ok) throw haError(r.status, { error: r.status === 403 ? "votre rôle ne permet pas de parler avec Igor" : r.status === 400 ? "la voix d'Igor n'est pas réglée sur son serveur" : "le serveur d'Igor n'a pas donné le son (" + r.status + ")" });
        return r.blob();
      }).then(function (b) { return { url: URL.createObjectURL(b) }; });
    }
    // Le son de la maison (/son : l'API de la machine du son par le site, le droit `son` du rôle) : igor-sound-card.
    var son = /^igor\/son(\/(volume|muet|bluetooth))?$/.exec(String(path));
    if (son && ((method === "GET" && !son[1]) || (method === "POST" && son[1]))) {
      var go = method === "GET" ? fetch(API + "/son", { credentials: "same-origin" }) : postJson("/son" + son[1], arguments[2] || {});
      return go.then(function (r) {
        return r.json().catch(function () { return null; }).then(function (b) { if (!r.ok) throw haError(r.status, b); return b; });
      });
    }
    // Igor Explorer's addresses (nives/…): the map's server, except the voice (nives/stt), not there.
    if (/^nives\//.test(String(path)) && !/^nives\/stt(\?|$)/.test(String(path))) {
      var body = arguments[2];
      return geoFetch(String(method).toUpperCase(), String(path).slice(6), method === "GET" ? undefined : body);
    }
    return unavailable(String(path).split("?")[0]);
  }
  // The map's pictures (a memory's thumbnail): same origin, the portal's session.
  function fetchWithAuth(url, init) {
    var u = String(url), at = u.indexOf(window.location.origin + GEO) === 0 ? u.slice(window.location.origin.length) : u;
    if (at.indexOf(GEO) !== 0) return unavailable(u.split("?")[0]);
    init = Object.assign({}, init || {}, { credentials: "same-origin" });
    var m = String(init.method || "GET").toUpperCase();
    if (m !== "GET" && m !== "HEAD") init.headers = Object.assign({}, init.headers || {}, { "X-Igor-Site": "1" });
    return fetch(at, init);
  }
  // A subscription Home Assistant would feed: asked again from time to time.
  function subscribeMessage(callback, msg) {
    if (msg && msg.type === "weather/subscribe_forecast" && msg.entity_id) {
      var ask = function () {
        callService("weather", "get_forecasts", { type: msg.forecast_type }, { entity_id: msg.entity_id }, false, true).then(function (r) {
          var f = r.response && r.response[msg.entity_id];
          callback({ type: msg.forecast_type, forecast: (f && f.forecast) || [] });
        }).catch(function () {});
      };
      ask();
      var timer = setInterval(ask, 15 * 60 * 1000);
      return Promise.resolve(function () { clearInterval(timer); });
    }
    return Promise.resolve(function () {});
  }
  // Les registres que les cartes Proxmox et Docker lisent (hass.entities, hass.devices) : sur le mur seulement, une fois par
  // minute au plus. Les objets ne changent d'identité que si le contenu change (les cartes refont leur liste alors).
  function registers() {
    if (!WALL) return Promise.resolve();
    if (regPending) return regPending;
    if (Date.now() - regAt < 60000) return Promise.resolve();
    regAt = Date.now();
    regPending = getJson("/homelab/registre").then(function (j) {
      var e = j && j.entities && typeof j.entities === "object" ? j.entities : {}, d = j && j.devices && typeof j.devices === "object" ? j.devices : {};
      var key = JSON.stringify([e, d]);
      if (key !== regKey) { regKey = key; regEntities = e; regDevices = d; }
    }).catch(function () { regAt = Date.now() - 50000; }).then(function () { regPending = null; });
    return regPending;
  }
  function makeHass() {
    return {
      states: states, entities: regEntities, devices: regDevices, areas: {}, services: {},
      user: { id: me.user, name: me.name, is_admin: false, is_owner: false },
      themes: { darkMode: true, theme: "Igor Journal" }, selectedTheme: { dark: true },
      config: { unit_system: { temperature: "°C", length: "km" }, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone, language: "fr" },
      locale: { language: "fr", number_format: "language", time_format: "24" }, language: "fr",
      auth: { data: { access_token: "" } },
      callService: callService, callWS: callWS,
      callApi: callApi,
      fetchWithAuth: fetchWithAuth,
      // The cards know they are on Igor's site (igor-sound-card asks the site for the house's sound).
      igorSite: true,
      // Where Igor Explorer finds its server here (in Home Assistant: /api/nives/).
      nivesBase: GEO,
      connection: {
        subscribeMessage: subscribeMessage,
        subscribeEvents: function () { return Promise.resolve(function () {}); },
        sendMessagePromise: callWS,
      },
      formatEntityState: function (s) {
        if (!s) return "";
        var fr = { on: "allumé", off: "éteint", open: "ouvert", closed: "fermé", opening: "s'ouvre", closing: "se ferme", playing: "en lecture", paused: "en pause", idle: "en veille", standby: "en veille", docked: "sur sa base", cleaning: "aspire", returning: "rentre à sa base", home: "à la maison", not_home: "absent", unavailable: "indisponible", unknown: "inconnu" };
        return (fr[s.state] || s.state) + (s.attributes && s.attributes.unit_of_measurement ? " " + s.attributes.unit_of_measurement : "");
      },
      formatEntityAttributeValue: function (s, a) { return s && s.attributes ? String(s.attributes[a]) : ""; },
      localize: function () { return ""; },
    };
  }
  var watchers = [];
  var reading = false;
  function refresh() {
    if (reading || document.hidden) return;
    reading = true;
    getJson("/states").then(function (list) {
      var next = {};
      list.forEach(function (s) { next[s.entity_id] = s; });
      states = next;
      if (top) top.hass = makeHass();
      var h = makeHass();
      watchers.forEach(function (w) { try { w(h); } catch (e) { /* a watcher's fault is its own */ } });
    }).catch(function () {}).then(function () { reading = false; });
  }

  // ---- the page Home Assistant would have built around the dashboard ----
  var huiRoot, viewEl, shown = "";
  function shell() {
    var names = ["home-assistant", "home-assistant-main", "ha-panel-lovelace", "hui-root"], at = document.body;
    names.forEach(function (n) {
      if (!customElements.get(n)) customElements.define(n, class extends HTMLElement {});
      var node = document.createElement(n);
      node.style.display = "block";
      (at === document.body ? at : at.shadowRoot).appendChild(node);
      node.attachShadow({ mode: "open" });
      at = node;
    });
    huiRoot = at;
    huiRoot.shadowRoot.innerHTML = "<div id='view' style='min-height:100vh'></div>";
    viewEl = huiRoot.shadowRoot.getElementById("view");
    huiRoot.lovelace = { config: { views: [] }, mode: "yaml", editMode: false, urlPath: "" };
  }
  // What belongs to Home Assistant itself has no place on the site: the
  // buttons to its settings, automations, history, menu, editor. They are
  // left out here; the dashboards themselves are not touched. A tab left
  // with nothing but such buttons goes too.
  function ofTheSite(button) {
    if (!button || button.menu || button.edit) return false;
    // The audio windows of the wall's own machine (sound, equaliser, Bluetooth,
    // and the button that closes them): that machine no longer carries the sound.
    var act = button.service === "nives.screen" && button.data ? button.data.action : "";
    if (act === "app" || act === "close") return false;
    var to = button.navigate;
    return !(typeof to === "string" && to.charAt(0) === "/" && !/^\/igor-[a-z0-9-]+(\/|$)/.test(to));
  }
  function withoutHomeAssistant(cfg) {
    var CONTAINERS = ["custom:igor-wall", "grid", "vertical-stack", "horizontal-stack", "conditional"];
    function walk(node, leaves) {
      if (Array.isArray(node)) { node.forEach(function (n) { walk(n, leaves); }); return; }
      if (!node || typeof node !== "object") return;
      if (node.type === "custom:igor-buttons-card" && Array.isArray(node.buttons)) node.buttons = node.buttons.filter(ofTheSite);
      if (typeof node.type === "string" && CONTAINERS.indexOf(node.type) < 0) leaves.push(node);
      Object.keys(node).forEach(function (k) { if (k !== "bar") walk(node[k], leaves); });
    }
    (cfg.views || []).forEach(function (view) {
      var leaves = [];
      walk(view.cards, leaves);
      if (leaves.length && leaves.every(function (c) { return c.type === "custom:igor-buttons-card" && !(c.buttons || []).length; })) view.visible = false;
    });
    return cfg;
  }
  var dashboards = {};
  function dashboard(name) {
    if (!dashboards[name]) dashboards[name] = getJson("/dashboard/" + name).then(withoutHomeAssistant).catch(function () { delete dashboards[name]; return null; });
    return dashboards[name];
  }
  function message(text) {
    viewEl.innerHTML = "";
    var p = document.createElement("p");
    p.style.cssText = "padding:40px 20px;text-align:center;color:var(--secondary-text-color)";
    p.textContent = text;
    viewEl.appendChild(p);
    top = null;
  }
  function route() {
    var parts = window.location.pathname.split("/"), name = parts[1] || "", seg = decodeURIComponent(parts[2] || "");
    if (!/^igor-[a-z0-9-]+$/.test(name)) {
      // A page of Home Assistant itself (its settings, its history): not here.
      toast("Cette page est dans Home Assistant : à la maison ou par le VPN.");
      if (shown) window.history.back();
      return;
    }
    dashboard(name).then(function (cfg) {
      if (!cfg) { shown = ""; message("Ce tableau de bord n'existe pas, ou votre rôle ne le voit pas."); return; }
      var views = cfg.views, view = null;
      for (var i = 0; i < views.length; i++) if (String(views[i].path || "") === seg) view = views[i];
      if (!view) view = views[/^\d+$/.test(seg) ? Number(seg) : 0] || views[0];
      if (view.visible === false) view = views.filter(function (v) { return v.visible !== false && !v.subview; })[0] || view;
      var path = "/" + name + "/" + String(view.path || views.indexOf(view));
      if (window.location.pathname !== path) window.history.replaceState(null, "", path + window.location.search);
      if (shown === path) return;
      shown = path;
      huiRoot.lovelace = { config: cfg, mode: "yaml", editMode: false, urlPath: name };
      var theme = document.getElementById("site-theme"), href = API + "/theme.css?d=" + encodeURIComponent(name);
      if (theme && theme.getAttribute("href") !== href) theme.setAttribute("href", href);
      document.title = (view.title ? view.title + " · " : "") + "Igor";
      var cards = view.cards || [];
      top = cards.length === 1 ? createCard(cards[0]) : createCard({ type: "vertical-stack", cards: cards });
      top.hass = makeHass();
      viewEl.replaceChildren(top);
      window.scrollTo(0, 0);
    });
  }

  function start() {
    shell();
    window.addEventListener("location-changed", route);
    window.addEventListener("popstate", route);
    window.addEventListener("hass-notification", function (e) { if (e.detail && e.detail.message) toast(e.detail.message); });
    window.addEventListener("hass-more-info", function (e) { if (window.IgorMore && e.detail) window.IgorMore.open(e.detail.entityId); });
    window.addEventListener("hass-toggle-menu", function () { toast("Le menu de Home Assistant n'existe pas sur le site."); });
    document.addEventListener("visibilitychange", refresh);
    getJson("/me").then(function (j) { me = j; }).catch(function () {}).then(function () {
      return getJson("/states").then(function (list) { list.forEach(function (s) { states[s.entity_id] = s; }); }).catch(function () {});
    }).then(function () {
      route();
      if (window.IgorVoice) window.IgorVoice.start();
      setInterval(refresh, 2000);
    });
  }
  // For the page's other parts (talking to Igor): the same cards, the same « hass ».
  window.IgorSite = {
    start: start, createCard: createCard, hass: makeHass, toast: toast, api: API, registers: registers,
    me: function () { return me; },
    onHass: function (w) { watchers.push(w); return function () { watchers = watchers.filter(function (x) { return x !== w; }); }; },
  };
})();
