  // ----- « Où est ma voiture ? » -----
  // The car's tracker (Igor's options) says where the car was left: a mark on
  // the phone's map (never on the head unit's, nor when this map is the
  // car's own), in « Autour » too; a touch, and the way there on foot.
  Object.assign(IgorGpsCard.prototype, {
    async carCheck(force) {
      if (this.config.controls === "rail" || this.config.display_only || this.config.parked_car === false || !this._hass || !this._hass.callApi) return;
      if (!force && this.carAskAt && Date.now() - this.carAskAt < 60000) return;
      this.carAskAt = Date.now();
      var r = null;
      try { r = await this._hass.callApi("GET", "nives/car/parked"); } catch (e) { r = null; }
      var map = this.map, G = this.gl();
      var mine = r && r.tracker && (r.tracker === this.config.entity || r.tracker === this.config.fallback_entity);
      var me = this.livePos || (this.homeHere && this.homeLL) || this.pos;
      // Sur le mur (`mur`), « moi » est la maison : la voiture garée devant se montre aussi, à côté de son repère.
      var pres = !!(r && r.ok && me && gpsDist(me, [r.lon, r.lat]) <= 60);
      var show = !!(r && r.ok && !r.moving && !mine && map && G && (!pres || this.config.mur));
      this.carAt = show ? { ll: [r.lon, r.lat], since: r.since } : null;
      if (!show) { if (this.carMk) { this.carMk.remove(); this.carMk = null; } return; }
      if (this.carMk && this.carMkMap !== map) { try { this.carMk.remove(); } catch (e) { /* gone */ } this.carMk = null; }
      if (!this.carMk) {
        this.carMkMap = map;
        var el = document.createElement("div"); el.className = "carmk";
        el.innerHTML = '<i>' + gpsPlaceSvg("car", 22) + '</i><span>Voiture</span>';
        el.addEventListener("click", (ev) => { ev.stopPropagation(); this.carVignette(); });
        this.carMk = new G.Marker({ element: el, anchor: "bottom", offset: [0, 18] }).setLngLat(this.carAt.ll).addTo(map);
      } else this.carMk.setLngLat(this.carAt.ll);
      if (this.config.mur) { try { this.carMk.setOffset(pres ? [64, 18] : [0, 18]); } catch (e) { /* un moteur sans setOffset */ } }
    },
    carSince() {
      var t = this.carAt && Date.parse(this.carAt.since);
      if (!t) return "";
      var d = new Date(t), today = new Date().toDateString() === d.toDateString();
      return "garée " + (today ? "depuis " : "le " + d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric" }) + " à ") + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ");
    },
    carVignette() {
      if (!this.carAt) return;
      this.placeVignette({ props: { name: "Votre voiture", subclass: "car", car: 1, kindLabel: this.carSince() }, ll: this.carAt.ll });
    }
  });
