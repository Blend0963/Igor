  // ----- igor-arrival-card: the next appointment, on time or late -----
  //   type: custom:igor-arrival-card
  //   entity: sensor.phone_at_arrival   # state « à l'heure » / « en retard » ; titre, heure, arrivee, anniversaire
  class IgorArrivalCard extends IgorCard {
    setConfig(config) { if (!config || !config.entity) throw new Error("igor-arrival-card: entity est requis"); this.config = config; }
    getCardSize() { return 2; }
    build() {
      this.style(CAR_HEAD + "\n" + [
        "ha-card { padding: 10px 14px; } .ti { font-size: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .st { font-size: 13px; margin-top: 2px; } .bd { font-size: 13px; color: " + CAR_WARN + "; margin-top: 2px; }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      el("div", "h", card, this.config.title || "à l'arrivée");
      this.ti = el("div", "ti", card); this.st = el("div", "st", card); this.bd = el("div", "bd", card);
    }
    update() {
      var st = this._hass && this._hass.states[this.config.entity];
      if (!st || !this.ti) return;
      var a = st.attributes || {};
      if (!a.titre) { this.ti.textContent = "Pas de rendez-vous"; this.ti.style.color = "var(--dim)"; this.st.textContent = ""; }
      else {
        this.ti.style.color = "";
        this.ti.textContent = a.titre + (a.heure ? " · " + a.heure : "");
        var late = /retard/i.test(st.state);
        this.st.textContent = [st.state, a.arrivee ? "arrivée " + a.arrivee : ""].filter((x) => x && x !== "unknown").join(" · ");
        this.st.style.color = late ? CAR_WARN : CAR_OK;
      }
      this.bd.textContent = a.anniversaire ? "🎂 " + a.anniversaire : "";
    }
  }

