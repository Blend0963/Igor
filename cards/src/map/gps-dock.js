  // ----- Le téléphone comme le croquis 59 (controls: dock) -----
  // La barre du bas : Stations, Lieux, Calques, Trajets, Voix. « Itinéraire »
  // se trouve dans Chercher (et pendant le trajet, dans la feuille du guidage),
  // « Autour de moi » dans Lieux. À droite : Nord, « 3D vue » (2D ou 3D), ma
  // position. Les parties du croquis vivent dans leurs modules (gps-chercher,
  // gps-fiche, gps-guidage-vue, gps-trajets) ; celui-ci les pose après la
  // construction de la carte, sans toucher aux grands fichiers : une méthode
  // existante est enveloppée (gpsWrap), elle fait toujours ce qu'elle faisait.
  //
  // Les feuilles de style des modules : réunies ici, posées après celle du thème.
  var GPS_C59_CSS = [];
  // Enveloppe une méthode de la carte : fn(this, l'originale, ses arguments).
  function gpsWrap(name, fn) {
    var orig = IgorGpsCard.prototype[name];
    IgorGpsCard.prototype[name] = function () { return fn.call(this, orig, arguments); };
  }
  function gpsEsc(x) { return String(x == null ? "" : x).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch])); }
  // Un bouton de feuille : icône et libellé.
  function gpsBtn(icon, label, cls) {
    var b = document.createElement("button");
    b.type = "button"; if (cls) b.className = cls;
    b.innerHTML = '<ha-icon icon="' + icon + '"></ha-icon><span></span>';
    b.lastChild.textContent = label;
    return b;
  }
  var GPS_VUE_KEY = "igor-vue-2d";

  gpsWrap("build", function (orig, args) {
    var out = orig.apply(this, args);
    try {
      var st = document.createElement("style");
      st.id = "c59css"; st.textContent = GPS_C59_CSS.join("\n");
      this.root.appendChild(st);
      this.c59Build();
    } catch (e) { console.warn("igor-gps-card: croquis 59", e); }
    return out;
  });
  // Calques : après le fond et l'éclairage, les points d'intérêt de la conduite
  // (radars, stations… : l'ancienne liste « Couches », ou les réglages de la carte).
  gpsWrap("fondRows", function (orig, args) {
    var out = orig.apply(this, args), box = args[0];
    if (this.dockOn() && box) {
      var h = document.createElement("div"); h.className = "lp-sec"; h.textContent = "Sur la route";
      var b = gpsBtn(this.config.settings ? "mdi:map-legend" : "mdi:cctv", this.config.settings ? "Réglages de la carte" : "Radars, stations et autres repères", "c-wide");
      b.addEventListener("click", (ev) => { ev.stopPropagation(); var d = this.$("ptypes"); if (d) d.remove(); this.openLayers(); });
      box.appendChild(h); box.appendChild(b);
    }
    return out;
  });
  // La 2D gardée (le verrou) : l'inclinaison de base vaut 0 (la loi du zoom suit).
  // `pitchBase3d` : celle du réglage, verrou ou non (pour savoir quand le lâcher).
  IgorGpsCard.prototype.pitchBase3d = IgorGpsCard.prototype.pitchBase;
  gpsWrap("pitchBase", function (orig, args) { return this.flat2d ? 0 : orig.apply(this, args); });

  Object.assign(IgorGpsCard.prototype, {
    dockOn() { return this.config.controls === "dock" && !this.config.display_only; },
    c59Build() {
      var $ = this.$, card = $("card");
      card.classList.add("c59");
      this.flat2d = false;
      if (this.config.controls === "rail" && !this.config.display_only) { this.gvRailBuild(); return; }
      if (!this.dockOn()) return;
      // La 2D gardée (le verrou) : là où le bouton « 3D vue » permet d'en sortir.
      try { this.flat2d = localStorage.getItem(GPS_VUE_KEY) === "1"; } catch (e) { this.flat2d = false; }
      // Lieux et Calques : leurs nouvelles feuilles (le bouton est remplacé par
      // sa copie, sans l'ancien geste ; son identifiant reste).
      var swap = (id, fn) => { var old = $(id), b = old.cloneNode(true); old.replaceWith(b); b.addEventListener("click", fn); return b; };
      swap("places", () => this.lieuxSheet());
      var lay = swap("layers", () => { this.closeSheets("ptypes"); this.placesSheet(); });
      lay.setAttribute("data-l", "Calques"); lay.title = "Calques et fond de carte";
      var li = lay.querySelector("ha-icon"); if (li) li.setAttribute("icon", "mdi:layers-outline");
      // Trajets : le nouveau bouton, entre Calques et Voix.
      var tr = document.createElement("button");
      tr.id = "trips"; tr.dataset.l = "Trajets"; tr.title = "Mes trajets";
      tr.innerHTML = '<ha-icon icon="mdi:map-marker-path"></ha-icon>';
      tr.addEventListener("click", () => this.tripsPanel());
      $("voice").parentNode.insertBefore(tr, $("voice"));
      $("fuel").hidden = false;
      // À droite : Nord, 3D vue, ma position (Recentrer reste, quand la carte a bougé).
      var v = document.createElement("button");
      v.type = "button"; v.id = "vue3d"; v.title = "Vue 2D ou 3D";
      v.innerHTML = "<b></b><small>vue</small>";
      v.addEventListener("click", () => this.vueToggle());
      $("dside").insertBefore(v, $("recenter"));
      this.vueDraw();
      // Les panneaux et les feuilles : un seul ouvert à la fois.
      $("dbar").addEventListener("click", () => this.closeSheets("panel"), true);
      // L'entrée de la barre soulignée : celle dont la feuille est ouverte.
      this.root.addEventListener("click", () => setTimeout(() => this.tabSync(), 0), true);
    },
    tabSync() {
      var $ = this.$, open = (id) => { var e = $(id); return !!e && !e.hidden; };
      [["fuel", open("fpanel")], ["places", open("plieux")], ["layers", open("ptypes")], ["trips", open("tpanel") || !!this.rec]].forEach((x) => { var b = $(x[0]); if (b) b.classList.toggle("cur", x[1]); });
    },
    // 2D ⇄ 3D. La règle (origine : l'inclinaison suit le zoom, à plat de loin,
    // en 3D de près) : en dézoomant, la 2D ; en zoomant, la 3D. Remise à plat
    // par l'utilisateur (ce bouton, ou deux doigts), la carte reste en 2D — le
    // verrou `flat2d` — jusqu'à ce qu'il dézoome jusqu'à la carte à plat, puis
    // rezoome. Le bouton a toujours le dernier mot : il montre la vue du moment
    // et la change tout de suite, verrou ou loi du zoom.
    // La vue voulue en ce moment : le verrou, sinon l'inclinaison tenue, sinon la loi du zoom.
    vueIs3d() {
      var map = this.map;
      if (this.flat2d) return false;
      if (this.pitchHold != null) return this.pitchHold > 1;
      if (map && map.getZoom) return this.pitchLaw(map.getZoom(), this.pitchBase3d()) > 1;
      return true;
    },
    vueLock(on) {
      on = !!on;
      if (on === !!this.flat2d) return;
      this.flat2d = on;
      try { localStorage.setItem(GPS_VUE_KEY, on ? "1" : "0"); } catch (e) { /* cette fois seulement */ }
      this.viewKey = null;
      this.vueDraw();
    },
    // Le zoom de l'utilisateur est descendu jusqu'à la carte à plat : le verrou est lâché.
    vueZoomed() {
      var map = this.map;
      if (!this.flat2d || !map || !this.pitchOn()) return;
      if (this.pitchLaw(map.getZoom(), this.pitchBase3d()) < 0.5) this.vueLock(false);
    },
    // L'inclinaison donnée à deux doigts : à plat, le verrou ; inclinée, elle est tenue (comme à l'origine).
    vueTilted() {
      var map = this.map;
      if (!map) return;
      // Sans le bouton « 3D vue » (autoradio, second écran) : comme à l'origine, l'inclinaison est tenue.
      if (!this.dockOn()) { this.pitchHold = map.getPitch(); return; }
      if (map.getPitch() < 2) { this.pitchHold = null; this.vueLock(true); }
      else { this.vueLock(false); this.pitchHold = map.getPitch(); }
      this.vueDraw();
    },
    vueToggle() {
      var map = this.map, to3d = !this.vueIs3d();
      this.pitchHold = null;
      this.vueLock(!to3d);
      if (map) {
        var want = to3d ? this.pitchLaw(map.getZoom(), this.pitchBase3d()) : 0;
        // Demandée de loin, là où la loi du zoom met à plat : la 3D est tenue
        // (jusqu'au prochain zoom de l'utilisateur à cette hauteur, ou « Recentrer »).
        if (to3d && want < 1) { want = this.pitchBase3d() || 45; this.pitchHold = want; }
        this.viewKey = null;
        if (!this.follow || this.grabbed) map.easeTo({ pitch: want, duration: 400 }, { igorLaw: true });
      }
      this.vueDraw(to3d);
      this.toast(to3d ? "Carte en relief (3D)" : "Carte à plat (2D) · jusqu'à ce que vous dézoomiez puis rezoomiez, ou ce bouton", 3500);
    },
    vueDraw(is3d) {
      var v = this.$("vue3d");
      if (!v) return;
      if (is3d == null) is3d = this.vueIs3d();
      v.firstChild.textContent = is3d ? "3D" : "2D";
      v.classList.toggle("on", !!is3d);
      v.title = is3d ? "Vue 3D · toucher : à plat (2D)" : this.flat2d ? "Vue 2D gardée · toucher : 3D" : "Vue 2D · toucher : 3D";
    },
    // Ferme les feuilles et les panneaux du téléphone, sauf `keep`.
    closeSheets(keep) {
      ["panel", "rpanel", "fpanel", "hpanel", "tpanel"].forEach((id) => { if (id !== keep && this.$(id)) this.$(id).hidden = true; });
      ["ptypes", "plieux"].forEach((id) => { if (id !== keep && this.$(id)) this.$(id).remove(); });
      if (keep !== "lpanel" && this.$("lpanel")) this.$("lpanel").hidden = true;
    },
    // « Lieux » : mes lieux (Maison, Travail, ceux gardés), Autour de moi, et
    // les familles de lieux montrées sur la carte.
    lieuxSheet() {
      var old = this.$("plieux");
      if (old) { old.remove(); return; }
      this.closeSheets("plieux");
      var d = document.createElement("div");
      d.id = "plieux"; d.className = "ptypes plieux";
      d.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      d.addEventListener("click", (ev) => ev.stopPropagation());
      var draw = (book) => {
        d.innerHTML = '<div class="pt-h"><b>Lieux</b><button type="button" class="pt-x" title="Fermer"><ha-icon icon="mdi:close"></ha-icon></button></div>' +
          '<div class="c-sec">Mes lieux</div><div class="c-mine"></div><div class="c-list pl-saved"></div>' +
          '<div class="c-sec">Autour de vous</div><div class="pl-around"></div>' +
          '<div class="pt-h" style="margin-top:14px"><b>Lieux sur la carte</b><button type="button" class="pt-all"></button></div><div class="pt-g"></div>';
        d.querySelector(".pt-x").addEventListener("click", () => d.remove());
        this.mineTiles(d.querySelector(".c-mine"), book, () => d.remove());
        var list = d.querySelector(".pl-saved");
        (book.places || []).forEach((p) => list.appendChild(this.savedRow(p, () => d.remove(), () => this.savedLoad(true).then(draw))));
        if (!(book.places || []).length) list.innerHTML = '<div class="c-note">Aucun lieu gardé : touchez « Garder » dans la fiche d\'un lieu.</div>';
        var ar = gpsBtn("mdi:binoculars", "Autour de moi", "c-wide");
        ar.lastChild.innerHTML = "Autour de moi<small>la vue à hauteur de piéton, les lieux dans la direction du téléphone</small>";
        ar.addEventListener("click", () => { d.remove(); this.aroundOn(); });
        d.querySelector(".pl-around").appendChild(ar);
        var off = this.famOffSet(), all = Object.keys(GPS_PLACE_FAM), none = all.every((f) => off[f]), g = d.querySelector(".pt-g");
        var save = () => {
          try { localStorage.setItem("igor-place-fam-off", JSON.stringify(off)); } catch (e) { /* cette fois seulement */ }
          this.poiOff = all.every((f) => off[f]);
          try { this.placesApply(); } catch (e) { /* pas encore de carte */ }
          draw(book);
        };
        d.querySelector(".pt-all").textContent = none ? "Tout afficher" : "Tout masquer";
        d.querySelector(".pt-all").addEventListener("click", () => { all.forEach((f) => { if (none) delete off[f]; else off[f] = 1; }); save(); });
        all.forEach((f) => {
          var F = GPS_PLACE_FAM[f], b = document.createElement("button");
          b.type = "button"; b.className = off[f] ? "" : "on"; b.style.setProperty("--fc", F.color);
          b.innerHTML = "<i></i><span></span>"; b.lastChild.textContent = F.name;
          b.addEventListener("click", () => { if (off[f]) delete off[f]; else off[f] = 1; save(); });
          g.appendChild(b);
        });
      };
      draw(this.savedBook || { places: [] });
      this.$("card").appendChild(d);
      this.savedLoad().then((b) => { if (d.isConnected) draw(b); });
    }
  });

  GPS_C59_CSS.push([
    // La barre du bas : cinq entrées ; Itinéraire et Autour sont rangés ailleurs.
    "#card.dock.c59 #overview, #card.dock.c59 #around { display: none !important; }",
    "#card.dock.c59 .btns #fuel { order: 1; display: flex !important; } #card.dock.c59 #places { order: 2; } #card.dock.c59 #layers { order: 3; } #card.dock.c59 #trips { order: 4; } #card.dock.c59 #voice { order: 5; }",
    "#card.dock.c59 #trips::after { content: attr(data-l); }",
    // Soulignée : l'entrée ouverte (« on » de Lieux ne dit plus que des lieux sont montrés).
    "#card.dock.c59 .btns button.on { color: " + GPS_DA.sourd + "; } #card.dock.c59 .btns button.on::before { display: none; }",
    "#card.dock.c59 .btns button.cur { color: " + GPS_DA.texte + "; } #card.dock.c59 .btns button.cur::before { content: ''; display: block; position: absolute; left: 50%; bottom: 4px; width: 22px; height: 2px; margin-left: -11px; border-radius: 2px; background: " + GPS_DA.rouge + "; }",
    // « 3D vue » : le chiffre en grand, « vue » dessous ; en 3D, le bord rouge du croquis.
    "#card.dock .dside #vue3d { display: flex; flex-direction: column; gap: 0; color: " + GPS_DA.pale + "; } #card.dock .dside #vue3d b { font-size: 16px; font-weight: 500; line-height: 1.1; color: " + GPS_DA.texte + "; }",
    "#card.dock .dside #vue3d small { font-size: 10px; color: " + GPS_DA.pale + "; } #card.dock .dside #vue3d.on { border-color: " + GPS_DA.rouge + "88; }",
    // Les feuilles du téléphone (Lieux, Chercher) : sections, tuiles, lignes.
    "#card .c-sec { font-size: 12px; color: " + GPS_DA.sourd + "; font-weight: 500; letter-spacing: .06em !important; text-transform: uppercase; margin: 12px 2px 8px; }",
    "#card .c-mine { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }",
    "#card .c-mine button { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; min-height: 0; height: auto; padding: 10px 12px; border-radius: 14px; background: " + GPS_DA.carte + "; border: 1px solid " + GPS_DA.trait + "; color: " + GPS_DA.texte + "; font: inherit; font-size: 15px; text-align: left; cursor: pointer; --mdc-icon-size: 20px; }",
    "#card .c-mine button ha-icon { color: " + GPS_DA.pale + "; } #card .c-mine button small { display: block; color: " + GPS_DA.sourd + "; font-size: 12px; margin-top: 2px; } #card .c-mine button.unset { color: " + GPS_DA.pale + "; }",
    "#card .c-list { background: " + GPS_DA.carte + "; border-radius: 16px; padding: 0 14px; display: block; } #card .c-list:empty { display: none; }",
    "#card .c-row { display: flex; align-items: center; gap: 10px; padding: 11px 0; border-bottom: 1px solid " + GPS_DA.trait + "; font-size: 15.5px; cursor: pointer; --mdc-icon-size: 20px; } #card .c-row:last-child { border-bottom: 0; }",
    "#card .c-row > span { flex: 1; min-width: 0; } #card .c-row > span div { font-size: 12.5px; color: " + GPS_DA.pale + "; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    "#card .c-row .v { flex: none; color: " + GPS_DA.pale + "; font-size: 14px; } #card .c-row .x { flex: none; width: 34px; height: 34px; min-height: 0; padding: 0; border-radius: 10px; display: grid; place-items: center; background: " + GPS_DA.carte2 + "; border: 1px solid " + GPS_DA.trait + "; color: " + GPS_DA.pale + "; --mdc-icon-size: 18px; }",
    "#card .c-note { color: " + GPS_DA.sourd + "; font-size: 13.5px; padding: 10px 0; }",
    "#card .c-wide { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 14px; background: " + GPS_DA.carte2 + "; border: 1px solid " + GPS_DA.trait + "; color: " + GPS_DA.texte + "; font: inherit; font-size: 15.5px; text-align: left; cursor: pointer; --mdc-icon-size: 22px; }",
    "#card .c-wide ha-icon { color: " + GPS_DA.violet + "; } #card .c-wide small { display: block; color: " + GPS_DA.sourd + "; font-size: 12.5px; margin-top: 2px; }",
    // La feuille Lieux : comme Calques, du bas, défilante.
    "#card .plieux { overflow-y: auto; }",
    // Calques (le téléphone) : les familles de lieux sont dans Lieux.
    "#card.dock.c59 #ptypes .pt-g, #card.dock.c59 #ptypes .pt-h:has(.pt-all) { display: none; }"
  ].join("\n"));
