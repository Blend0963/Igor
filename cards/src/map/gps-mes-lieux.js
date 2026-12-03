  // ----- « Garder » et « Mes lieux » -----
  // Sur le site d'Igor : le magasin d'igor-geo (GET/POST/DELETE …/saved), le même
  // pour la personne sur le site et sur son téléphone. Dans Home Assistant : ce
  // navigateur (localStorage), recopié dans les données de l'utilisateur (comme
  // les calques) ; Maison est zone.home, Travail le favori de ce nom s'il y en a un.
  var GPS_SAVED_LOCAL = "igor-gps-saved";
  Object.assign(IgorGpsCard.prototype, {
    savedLocal() {
      var b = { places: [], home: null, work: null, of: "appareil" };
      try { var v = JSON.parse(localStorage.getItem(GPS_SAVED_LOCAL) || "{}"); if (v && Array.isArray(v.places)) b = Object.assign(b, v); } catch (e) { /* vide */ }
      var st = this._hass && this._hass.states["zone.home"];
      if (!b.home && st && st.attributes && st.attributes.latitude != null) b.home = { id: "home", name: "Maison", lat: Number(st.attributes.latitude), lon: Number(st.attributes.longitude) };
      var w = (this.config.favorites || []).find((f) => /^(travail|bureau)$/i.test(String(f.name || "")));
      var ws = w && (w.zone || w.entity) && this._hass && this._hass.states[w.zone || w.entity];
      if (!b.work && ws && ws.attributes.latitude != null) b.work = { id: "work", name: w.name, lat: Number(ws.attributes.latitude), lon: Number(ws.attributes.longitude) };
      else if (!b.work && w && Array.isArray(w.location)) b.work = { id: "work", name: w.name, lat: Number(w.location[0]), lon: Number(w.location[1]) };
      return b;
    },
    savedLocalWrite(b) {
      var keep = { places: (b.places || []).slice(0, 200), home: b.home && b.home.mine ? b.home : null, work: b.work && b.work.mine ? b.work : null };
      try { localStorage.setItem(GPS_SAVED_LOCAL, JSON.stringify(keep)); } catch (e) { /* cette fois seulement */ }
      if (this._hass && this._hass.callWS && !this.onSite()) this._hass.callWS({ type: "frontend/set_user_data", key: GPS_SAVED_LOCAL, value: keep }).catch(() => {});
    },
    // Le carnet (gardé 30 s ; `force` : relu).
    async savedLoad(force) {
      if (this.savedBook && !force && Date.now() - (this.savedAt || 0) < 30000) return this.savedBook;
      var b = null;
      if (this.onSite()) {
        try { var r = await this._hass.callApi("GET", "nives/saved"); if (r && r.ok) b = { places: r.places || [], home: r.home, work: r.work, of: r.of, site: true }; } catch (e) { b = null; }
      } else if (!this.savedPulled && this._hass && this._hass.callWS) {
        // Une première fois : ce que l'utilisateur avait gardé sur un autre écran de Home Assistant.
        this.savedPulled = true;
        try { var u = await this._hass.callWS({ type: "frontend/get_user_data", key: GPS_SAVED_LOCAL }); if (u && u.value && Array.isArray(u.value.places)) localStorage.setItem(GPS_SAVED_LOCAL, JSON.stringify(u.value)); } catch (e) { /* ce navigateur seul */ }
      }
      this.savedBook = b || this.savedLocal();
      this.savedAt = Date.now();
      return this.savedBook;
    },
    // Garder un lieu ({name, lat, lon, address, kind}) ; `slot` : "home" ou "work".
    async savedKeep(p, slot) {
      var place = { name: String(p.name || "Lieu").trim().slice(0, 80) || "Lieu", lat: Math.round(p.lat * 1e6) / 1e6, lon: Math.round(p.lon * 1e6) / 1e6 };
      if (p.address) place.address = String(p.address).slice(0, 160);
      if (p.kind) place.kind = String(p.kind).slice(0, 40);
      if (this.onSite()) {
        var r = await this._hass.callApi("POST", "nives/saved", Object.assign({}, place, slot ? { slot: slot } : {}));
        if (!r || !r.ok) throw new Error((r && r.error) || "refusé");
        this.savedBook = { places: r.places || [], home: r.home, work: r.work, of: r.of, site: true }; this.savedAt = Date.now();
        return r.place;
      }
      var b = this.savedLocal();
      if (slot) { b[slot] = Object.assign({ id: slot, mine: 1 }, place); }
      else {
        var same = (b.places || []).find((x) => x.name.toLowerCase() === place.name.toLowerCase() && gpsDist([x.lon, x.lat], [place.lon, place.lat]) < 30);
        if (!same && b.places.length >= 200) throw new Error("200 lieux gardés au plus : retirez-en un d'abord");
        place = Object.assign({ id: same ? same.id : Math.random().toString(16).slice(2, 14) }, place, { at: Date.now() });
        b.places = [place].concat(b.places.filter((x) => !same || x.id !== same.id));
      }
      this.savedLocalWrite(b);
      this.savedBook = this.savedLocal(); this.savedAt = Date.now();
      return place;
    },
    async savedDrop(id) {
      if (this.onSite()) {
        var r = await this._hass.callApi("DELETE", "nives/saved/" + encodeURIComponent(id));
        if (r && r.ok) { this.savedBook = { places: r.places || [], home: r.home, work: r.work, of: r.of, site: true }; this.savedAt = Date.now(); }
        return;
      }
      var b = this.savedLocal();
      if (id === "home" || id === "work") b[id] = null; else b.places = b.places.filter((x) => x.id !== id);
      this.savedLocalWrite(b);
      this.savedBook = this.savedLocal(); this.savedAt = Date.now();
    },
    // Le lieu gardé à cet endroit (30 m, même nom), ou null.
    savedFind(lat, lon, name) {
      var b = this.savedBook, n = String(name || "").toLowerCase();
      return b && (b.places || []).find((x) => gpsDist([x.lon, x.lat], [lon, lat]) < 30 && (!n || x.name.toLowerCase() === n)) || null;
    },
    // Partager un lieu : la feuille de partage du téléphone, sinon le lien copié.
    sharePlace(name, lat, lon, kind) {
      var url = "https://www.openstreetmap.org/?mlat=" + lat.toFixed(6) + "&mlon=" + lon.toFixed(6) + "#map=18/" + lat.toFixed(6) + "/" + lon.toFixed(6);
      var text = name + (kind ? " · " + kind : "") + " — " + lat.toFixed(5) + ", " + lon.toFixed(5);
      if (navigator.share) { navigator.share({ title: name, text: text, url: url }).catch(() => {}); return; }
      var done = () => this.toast("Lien copié · " + name, 3000), fail = () => this.toast("Partager · " + text + " · " + url, 9000);
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text + "\n" + url).then(done, fail); else fail(); } catch (e) { fail(); }
    },
    // Aller à un lieu de mon carnet.
    goSaved(p) { this.chooseNext = true; this.setDestination({ lat: p.lat, lon: p.lon, name: p.name }, true); },
    // Les trois tuiles « Mes lieux » : Maison, Travail, Favoris (le nombre). `done` ferme la feuille.
    mineTiles(box, book, done) {
      var here = this.pos || (this.fix && this.fix.point);
      var eta = (p) => { if (!here || !p) return ""; var km = gpsDist(here, [p.lon, p.lat]) / 1000; return km < 0.15 ? "ici" : Math.max(1, Math.round(km / (this.byCar() ? 30 : 4.5) * 60 * 1.3)) + " min"; };
      box.innerHTML = "";
      [["home", "mdi:home", "Maison"], ["work", "mdi:briefcase", "Travail"], ["fav", "mdi:heart-outline", "Favoris"]].forEach((x) => {
        var p = x[0] === "fav" ? null : book[x[0]], b = document.createElement("button");
        b.type = "button"; b.dataset.k = x[0];
        var sub = x[0] === "fav" ? String((book.places || []).length) : p ? eta(p) || p.name : "à choisir";
        b.innerHTML = '<ha-icon icon="' + x[1] + '"></ha-icon><span>' + x[2] + "<small></small></span>";
        b.querySelector("small").textContent = sub;
        if (x[0] !== "fav" && !p) b.classList.add("unset");
        b.addEventListener("click", (ev) => {
          ev.stopPropagation();
          if (x[0] === "fav") { this.favList(); return; }
          if (p) { if (done) done(); this.goSaved(p); return; }
          // Pas encore choisi : ma position devient ce lieu (on la change en la gardant ailleurs).
          if (!here) { this.toast("Position inconnue · touchez la carte sur ce lieu, puis « Garder »", 5000); return; }
          this.savedKeep({ name: x[2], lat: here[1], lon: here[0] }, x[0]).then(() => { this.toast(x[2] + " · votre position est gardée", 3000); this.mineTiles(box, this.savedBook, done); })
            .catch((e) => this.toast("Garder · " + (e && e.message || "impossible"), 5000));
        });
        box.appendChild(b);
      });
    },
    // Une ligne du carnet : y aller d'un toucher ; × la retire.
    savedRow(p, done, changed) {
      var here = this.pos || (this.fix && this.fix.point), row = document.createElement("div");
      row.className = "c-row";
      row.innerHTML = '<ha-icon icon="mdi:bookmark" style="color:' + GPS_DA.ambre + '"></ha-icon><span><b></b><div></div></span><span class="v"></span><button type="button" class="x" title="Retirer"><ha-icon icon="mdi:close"></ha-icon></button>';
      row.querySelector("b").textContent = p.name;
      row.querySelector("span div").textContent = p.address || p.kind || "";
      row.querySelector(".v").textContent = here ? gpsMetres(gpsDist(here, [p.lon, p.lat])) : "";
      row.addEventListener("click", () => { if (done) done(); this.goSaved(p); });
      row.querySelector(".x").addEventListener("click", (ev) => { ev.stopPropagation(); this.savedDrop(p.id).then(() => { this.toast("Retiré · " + p.name, 2500); if (changed) changed(); }); });
      return row;
    }
  });
