  // ----- igor-clock-card: the time, large -----
  //   type: custom:igor-clock-card
  class IgorClockCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 2; }
    disconnectedCallback() {
      if (super.disconnectedCallback) super.disconnectedCallback();
      clearInterval(this.tick); clearInterval(this.pollEvery); this.tick = this.pollEvery = null;
      if (this._built) { this._built = false; this.shadowRoot.innerHTML = ""; }
    }
    build() {
      this.style(".t { font-size: " + (Number(this.config.size) || 64) + "px; font-weight: 500; line-height: 1; letter-spacing: calc(-0.02em * var(--igor-track, 1)); font-variant-numeric: tabular-nums; }\n.d { color: var(--dim); font-size: calc(14px * var(--igor-zoom, 1)); margin-top: 6px; }\nha-card { justify-content: center; padding: 14px 16px; }");
      var card = el("ha-card", "", this.shadowRoot);
      this.t = el("div", "t", card);
      this.d = el("div", "d", card);
      this.tick = setInterval(() => this.clock(), 10000);
      this.clock();
    }
    clock() {
      var d = new Date();
      this.t.textContent = hhmm(d);
      this.d.textContent = d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    }
  }

