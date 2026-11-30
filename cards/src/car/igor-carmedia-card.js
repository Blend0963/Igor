  // ----- igor-carmedia-card: the music of a car's head unit -----
  //   type: custom:igor-carmedia-card
  //   session: sensor.mycar_media_session      # the companion app's media session sensor
  //   fallback: sensor.car_music               # a sensor whose state is the title (attribute artiste)
  //   notify: notify.mobile_app_mycar          # sends command_media to the head unit
  //   package: deezer.android.app              # the player app
  //   title: musique · deezer
  //   active: binary_sensor.car_online         # the car on (one entity or a list, any of them on): off for 3 minutes,
  //                                            # no music; on, no title older than the 20 minutes before it started
  // Previous, play or pause, next as three large buttons; a tap on the title
  // opens the app.
  class IgorCarMediaCard extends IgorCard {
    setConfig(config) {
      if (!config || !config.session) throw new Error("igor-carmedia-card: session est requis");
      this.config = config;
    }
    getCardSize() { return 3; }
    build() {
      this.style([
        ".h { color: var(--dim); font-size: 10.5px; letter-spacing: 0.16em; text-transform: uppercase; display: flex; align-items: center; gap: 7px; flex: none; }",
        ".h::before { content: ''; width: 6px; height: 6px; background: var(--igor-signal, #e5323b); }",
        ".ti { font-size: 15px; margin-top: 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; flex: none; }",
        ".ar { color: var(--dim); font-size: 11.5px; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: none; }",
        ".ctl { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: auto; padding-top: 10px; flex: none; }",
        ".ctl button { height: 54px; background: none; border: 1px solid var(--line); border-radius: var(--igor-radius, 3px); color: var(--fg); cursor: pointer; --mdc-icon-size: 28px; display: grid; place-items: center; }",
        ".ctl button.p { border-color: #b48ce0; color: #b48ce0; }",
        ".ctl button:active { transform: scale(0.97); }"
      ].join("\n"));
      var card = el("ha-card", "", this.shadowRoot);
      el("div", "h", card, this.config.title || "musique");
      this.ti = el("div", "ti", card, "");
      this.ar = el("div", "ar", card, "");
      var pkg = this.config.package || "deezer.android.app";
      this.ti.addEventListener("click", () => haAction(this, { action: "url", url_path: "app://" + pkg }));
      var ctl = el("div", "ctl", card);
      this.playBtn = null;
      [["previous", "mdi:skip-previous"], ["play_pause", "mdi:play"], ["next", "mdi:skip-next"]].forEach((x) => {
        var b = el("button", x[0] === "play_pause" ? "p" : "", ctl);
        b.type = "button";
        var ic = icon(b, x[1]);
        if (x[0] === "play_pause") this.playIcon = ic;
        b.addEventListener("click", () => {
          if (!this._hass || !this.config.notify) return;
          service(this._hass, this.config.notify, { message: "command_media", data: { media_command: x[0], media_package_name: pkg } }).catch(() => {});
        });
      });
    }
    update(hass) {
      var s = hass.states[this.config.session], title = "", artist = "", pk = this.config.package || "deezer.android.app", sa = (s && s.attributes) || {};
      // The session sensor holds media_title_<app>, media_artist_<app>,
      // playback_state_<app> for each app with a session: the player's own
      // first (another app's old session — the radio, YouTube — kept a stale
      // title), any other only when the player has none.
      var own = (pre) => { var k = Object.keys(sa).find((x) => x.indexOf(pre) === 0 && x.slice(pre.length).replace(/^_/, "") === pk); return k && sa[k] ? String(sa[k]) : ""; };
      title = own("media_title"); artist = own("media_artist");
      var ownState = own("playback_state");
      if (!title) Object.keys(sa).forEach((k) => {
        var v = sa[k];
        if (!v) return;
        if (!title && k.indexOf("media_title") === 0) title = String(v);
        if (!artist && k.indexOf("media_artist") === 0) artist = String(v);
      });
      // The title read in the player's notification (`fallback`) changes with
      // each track; the session sensor, on a head unit, keeps an old title
      // while it is updated for a play, a pause or the position. So it is not
      // « which sensor was updated last » but « which TITLE changed last »: the
      // notification's from its state's last change (its state is the title),
      // the session's as seen here (it counts only once seen changing).
      var f = this.config.fallback && hass.states[this.config.fallback];
      var fOk = f && ["unknown", "unavailable", "Inconnu", ""].indexOf(f.state) < 0;
      var fAt = fOk ? Date.parse(f.last_changed || f.last_updated) || 0 : 0;
      if (title !== this.sessTitle) {
        // First seen: as old as can be when the notification has a title, so the notification wins.
        this.sessAt = this.sessTitle === undefined && fOk ? 0 : Date.now();
        if (this.sessTitle !== undefined) this.sessChangedAt = Date.now();
        this.sessTitle = title;
      }
      if (fOk && (!title || fAt >= (this.sessAt || 0))) { title = f.state; artist = (f.attributes && f.attributes.artiste) || ""; }
      var playing = ownState ? /^playing$/i.test(ownState) : s && s.state === "Playing";
      // The car on or off (`active`: the OBD link, the head unit; any of them
      // on is on). Off for more than 3 minutes (not a lost Bluetooth link):
      // no music. On: a title is shown unless it is older than the 20 minutes
      // before the car started (the head unit's sensors keep the last title
      // of the previous drive) — a short stop keeps what was playing.
      var acts = [].concat(this.config.active || []).map(function (id) { return hass.states[id]; }).filter(Boolean);
      var since = 0;
      if (acts.length) {
        var onNow = acts.filter(function (a) { return a.state === "on"; }), nowMs = Date.now();
        if (!onNow.length) {
          var offAt = Math.max.apply(null, acts.map(function (a) { return Date.parse(a.last_changed) || 0; }));
          if (nowMs - offAt > 180000) {
            this.ti.textContent = "Pas de musique";
            this.ar.textContent = "voiture à l'arrêt";
            if (this.playIcon) this.playIcon.setAttribute("icon", "mdi:play");
            return;
          }
        } else {
          // Started: the earliest of those on. A music change: the notification's
          // title, the session's title seen changing, or the session updated (play, pause).
          since = Math.min.apply(null, onNow.map(function (a) { return Date.parse(a.last_changed) || nowMs; }));
        }
      }
      // A title is believed only when it is known to have CHANGED lately:
      // the notification's (its state is the title, its last change is the
      // track's), or the session's seen changing on this screen. A session
      // only updated for a play, a pause or the position keeps the title of
      // days ago (a head unit does) — then the state shows, not that name.
      var tAt = fOk && title === f.state ? fAt : this.sessChangedAt || 0;
      var ref = acts.length && since ? since - 1200000 : Date.now() - 6 * 3600000;
      if (title && tAt < ref) { title = ""; artist = ""; }
      this.ti.textContent = title || (playing ? "Musique en lecture" : "Musique en pause");
      this.ar.textContent = title ? (artist ? artist + " · " : "") + (playing ? "en lecture" : "en pause") : "titre inconnu";
      if (this.playIcon) this.playIcon.setAttribute("icon", playing ? "mdi:pause" : "mdi:play");
    }
  }

