  // ----- igor-control-card: one thing and its buttons (a cover, a vacuum…) -----
  //   type: custom:igor-control-card
  //   entity: cover.volet
  //   name: Volet
  //   icon: mdi:window-shutter
  //   buttons:
  //     - { icon: mdi:arrow-up, service: cover.open_cover }
  //     - { icon: mdi:stop, service: cover.stop_cover }
  //     - { icon: mdi:arrow-down, service: cover.close_cover }
  // Each button acts on the card's entity unless it names its own target.
  class IgorControlCard extends IgorCard {
    setConfig(config) {
      if (!config || !config.entity) throw new Error("igor-control-card: entity est requis");
      this.config = config;
    }
    getCardSize() { return 1; }
    build() {
      this.style(CARD_CSS + [
        "", "ha-card { justify-content: center; }",
        ".ctl { display: grid; grid-template-columns: 24px minmax(0, 1fr) auto; gap: 12px; align-items: center; --mdc-icon-size: 20px; }",
        ".ctl > ha-icon { color: var(--acc); cursor: pointer; }",
        ".n { font-size: calc(14px * var(--igor-zoom, 1)); } .s { color: var(--dim); font-size: calc(11.5px * var(--igor-zoom, 1)); }",
        ".bs { display: flex; gap: 8px; }",
        ".bs button { width: 48px; height: 42px; border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); background: none; color: var(--fg); display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 20px; }",
        ".bs button.done { border-color: var(--acc); }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      var c = el("div", "ctl", card);
      var ic = icon(c, this.config.icon || "mdi:gesture-tap");
      ic.addEventListener("click", () => moreInfo(this, this.config.entity));
      var mid = el("span", "", c);
      el("div", "n", mid, this.config.name || this.config.entity);
      this.sub = el("div", "s", mid);
      var bs = el("span", "bs", c);
      (this.config.buttons || []).forEach((b) => {
        var btn = el("button", "", bs);
        btn.type = "button";
        icon(btn, b.icon || "mdi:gesture-tap");
        btn.addEventListener("click", () => {
          if (!this._hass) return;
          service(this._hass, b.service, b.data, b.target || { entity_id: this.config.entity }).then(() => {
            btn.classList.add("done");
            setTimeout(() => btn.classList.remove("done"), 700);
          });
        });
      });
    }
    update(hass, prev) {
      if (changed(prev, hass, [this.config.entity])) this.sub.textContent = stateText(hass, this.config.entity);
    }
  }

