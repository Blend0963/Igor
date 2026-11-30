  // ----- small helpers -----
  function el(tag, cls, parent, text) {
    var d = document.createElement(tag);
    if (cls) d.className = cls;
    if (text != null) d.textContent = text;
    if (parent) parent.appendChild(d);
    return d;
  }
  function num(state) {
    if (!state) return null;
    var v = parseFloat(state.state);
    return isNaN(v) ? null : v;
  }
  function fr(v, digits) {
    if (v == null) return "—";
    var d = digits == null ? (Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 0 : 1) : digits;
    return v.toFixed(d).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function hhmm(d) { return pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function since(iso) {
    var t = Date.parse(iso);
    if (isNaN(t)) return "";
    var s = (Date.now() - t) / 1000;
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min";
    if (s < 86400) return Math.round(s / 3600) + " h";
    return Math.round(s / 86400) + " j";
  }
  function moreInfo(node, entityId) {
    node.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: entityId }, bubbles: true, composed: true }));
  }
  // Re-render only when one of `ids` changed (state objects are replaced on change).
  function changed(prev, hass, ids) {
    if (!prev) return true;
    for (var i = 0; i < ids.length; i++) if (prev.states[ids[i]] !== hass.states[ids[i]]) return true;
    return false;
  }
  function areaPath(values, max, h) {
    if (!values.length) return "";
    var d = "";
    values.forEach(function (v, i) {
      var x = values.length === 1 ? 100 : (i / (values.length - 1)) * 100;
      var y = h - 2 - (Math.max(0, v) / (max || 1)) * (h - 6);
      d += (i ? " L" : "M") + x.toFixed(2) + " " + y.toFixed(2);
    });
    return d;
  }
  // With two Igor entries (an old one left behind), the one that moved last.
  function igorSensor(hass) {
    var best = null, bestAt = -1;
    for (var id in hass.states) {
      var st = hass.states[id];
      if (id.indexOf("sensor.") !== 0 || !st.attributes || !st.attributes.igor_voice) continue;
      var at = Math.max(Date.parse(st.attributes.started) || 0, Date.parse(st.last_changed) || 0, Date.parse(st.last_updated) || 0);
      if (at > bestAt) { best = st; bestAt = at; }
    }
    return best;
  }

  function igorFault(card, e) {
    var n = (card && card.localName) || "igor";
    try { console.error(n + " :", e); } catch (x) { /* no console */ }
    window.__igorFaults = (window.__igorFaults || []).concat([{ card: n, at: new Date().toISOString(), msg: String(e && e.message || e), stack: String(e && e.stack || "").split("\n").slice(0, 4).join(" | ") }]).slice(-20);
  }
  class IgorCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._hass = null;
    }
    getCardSize() { return 4; }
    getGridOptions() { return { columns: 12, rows: 4 }; }
    // A fault in one update never replaces the card by Home Assistant's
    // « Erreur de configuration »: it stays as it was, the fault in the
    // browser's console (with the card's name), and the next change redraws it.
    set hass(hass) {
      var prev = this._hass;
      this._hass = hass;
      try {
        if (!this._built) { this._built = true; this.build(); }
        this.update(hass, prev);
      } catch (e) { igorFault(this, e); }
    }
    get hass() { return this._hass; }
    // Back on the page (another tab, then this one again): a card that emptied
    // itself when it left is drawn again at once, not at the next change in
    // the house (an empty « Commandes » page until a light moved).
    connectedCallback() {
      if (!this._built && this._hass) { try { this._built = true; this.build(); this.update(this._hass, null); } catch (e) { igorFault(this, e); } }
    }
    build() {}
    update() {}
    style(extra) { el("style", "", this.shadowRoot, scaled(BASE + "\n" + (extra || ""))); }
  }

