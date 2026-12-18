  // ----- igor-assist-card: Igor himself -----
  //   type: custom:igor-assist-card
  //   satellite: assist_satellite.living_room   # tap: talk to Igor
  //   assist: input_boolean.assist              # hold, or the pill: Igor on or off
  //   start_message: Je vous écoute...
  // « Parler »: the ear in the room (igor-ear) says « Je vous écoute » and
  // takes the next sentence with its own microphone, the one that hears the
  // room; without it (no igor-ear seen this last 3 minutes, an older Igor),
  // the satellite listens itself.
  // A long press on the tablet's microphone opens the discussion mode: the ear
  // takes every sentence, without Igor's name, until « merci ».
  function talkToIgor(hass, satellite, message, discussion) {
    var ear = hass.states["sensor.igor_ear"];
    var fresh = ear && ear.state === "on" && Date.now() - Date.parse(ear.last_updated) < 180000 &&
      (!ear.attributes.satellite || !satellite || ear.attributes.satellite === satellite);
    if (fresh && hass.services && hass.services.nives && hass.services.nives.listen) {
      var data = Object.assign({ message: message || (discussion ? "Je vous écoute, on discute" : "Je vous écoute") }, satellite ? { satellite: satellite } : {});
      if (discussion) data.discussion = true;
      return hass.callService("nives", "listen", data);
    }
    return hass.callService("assist_satellite", "start_conversation", { preannounce: false, start_message: message || "Je vous écoute..." }, { entity_id: satellite });
  }
  class IgorAssistCard extends IgorCard {
    setConfig(config) { this.config = config || {}; }
    getCardSize() { return 1; }
    build() {
      this.style(CARD_CSS + "\nha-card { border-color: #24394a; cursor: pointer; }\n.lens { width: 28px; height: 28px; display: block; }\n.lens svg { width: 100%; height: 100%; display: block; overflow: visible; }\n.lens .ring { transform-origin: 128px 128px; transition: stroke 0.3s; }\n.lens.off { filter: grayscale(1) brightness(0.55); }\n.lens.lis .ring { stroke: #59d0e0; animation: igor-eye 1.2s ease-in-out infinite; }\n.lens.lis .pupil { fill: #59d0e0; }\n.lens.think .ring { stroke: #e0a33a; animation: igor-eye 0.7s ease-in-out infinite; }\n.lens.think .pupil { fill: #e0a33a; }\n.lens.say .pupil { fill: #e9e4da; }\n@keyframes igor-eye { 50% { transform: scale(1.18); } }\n@media (prefers-reduced-motion: reduce) { .lens .ring { animation: none !important; } }\n.pn { font-size: calc(14px * var(--igor-zoom, 1)); }\nha-card.bigc { padding: 14px 16px; }\n.bigc .tile { grid-template-columns: 46px minmax(0, 1fr) auto auto; gap: 14px; }\n.bigc .lens { width: 46px; height: 46px; }\n.bigc .pn { font-size: calc(18px * var(--igor-zoom, 1)); }\n.mic { width: 50px; height: 50px; border-radius: 50%; border: 1px solid #24394a; background: none; color: var(--acc); display: grid; place-items: center; cursor: pointer; --mdc-icon-size: 26px; }");
      var card = el("ha-card", "", this.shadowRoot);
      var t = el("div", "tile", card);
      // Igor's eye: red at rest, cyan while it listens, amber while it thinks.
      this.lens = el("span", "lens", t);
      this.lens.innerHTML = '<svg viewBox="0 0 256 256" aria-hidden="true"><circle class="ring" cx="128" cy="128" r="105" fill="none" stroke="#e0372f" stroke-width="36"/><circle class="pupil" cx="128" cy="128" r="46" fill="#e0372f"/></svg>';
      var mid = el("span", "", t);
      el("div", "pn", mid, this.config.name || "Igor");
      this.sub = el("div", "sn", mid);
      this.pill = el("button", "pill", t, "assist");
      this.pill.type = "button";
      this.pill.addEventListener("click", (ev) => { ev.stopPropagation(); this.toggle(); });
      longPress(card, () => this.talk(), () => this.toggle());
      if (this.config.size === "big") {
        // The tablet: a large eye and a microphone button to talk.
        card.classList.add("bigc");
        var mic = el("button", "mic", t);
        mic.type = "button";
        icon(mic, "mdi:microphone");
        mic.title = "Appui long : mode discussion";
        mic.addEventListener("pointerdown", (ev) => ev.stopPropagation());
        mic.addEventListener("click", (ev) => ev.stopPropagation());
        longPress(mic, () => this.talk(), () => this.talk(true));
      }
    }
    talk(discussion) {
      var c = this.config;
      if (!c.satellite || !this._hass) return;
      // A second press while Igor listens, thinks or answers cancels it.
      var sat = this._hass.states[c.satellite], igor = igorSensor(this._hass);
      var busy = (sat && ["listening", "processing", "responding"].indexOf(sat.state) >= 0) ||
        (igor && ["heard", "thinking", "answering"].indexOf(igor.state) >= 0);
      if (busy && !discussion) { cancelSatellite(this._hass, c.satellite, c.cancel_switch); return; }
      talkToIgor(this._hass, c.satellite, discussion ? null : c.start_message, discussion === true);
    }
    toggle() { if (this.config.assist && this._hass) this._hass.callService("homeassistant", "toggle", {}, { entity_id: this.config.assist }); }
    update(hass) {
      var c = this.config, igor = igorSensor(hass), sat = c.satellite && hass.states[c.satellite] ? hass.states[c.satellite].state : "";
      var on = !c.assist || !hass.states[c.assist] || hass.states[c.assist].state !== "off";
      var s = igor ? igor.state : "idle", text;
      if (!on) text = "désactivé";
      else if (s === "heard") text = igor.attributes.status === "listening" ? "je vous écoute…" : "entendu";
      else if (s === "thinking" || sat === "processing") text = "réflexion…";
      else if (s === "answering" || sat === "responding") text = "réponse…";
      else if (sat === "listening") text = "je vous écoute…";
      else if (s === "error") text = "erreur";
      else text = c.idle_text || "prêt · oreille ouverte";
      if (this.sub.textContent !== text) this.sub.textContent = text;
      this.lens.classList.toggle("off", !on);
      this.lens.classList.toggle("lis", on && (sat === "listening" || (s === "heard" && igor.attributes.status === "listening")));
      this.lens.classList.toggle("think", on && (s === "thinking" || sat === "processing"));
      this.lens.classList.toggle("say", on && (s === "answering" || sat === "responding"));
      this.pill.classList.toggle("on", on);
    }
  }

