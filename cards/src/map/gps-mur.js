  // ----- la carte d'Igor sur le mur (croquis 127) -----
  // Avec `mur: true` (toile-explorer.js) : une carte de la maison, pas de la voiture. Pas de voix (le mur ne
  // parle pas en guidant), pas de guidage ni d'itinéraire en voiture (setDestination ne garde rien), et des
  // boutons d'au moins 88 px (la carte est touchée à bout de bras, debout). La carte n'ouvre RIEN d'elle-même :
  // ni bulle, ni fiche, ni panneau, ni lien (le kiosque n'a pas d'autre fenêtre) ; un toucher part en évènement
  // et c'est la page du mur qui ouvre SA fiche (wall/toile/toile-explorer.js).
  gpsWrap("say", function (orig, args) {
    if (this.config && this.config.mur) return;
    return orig.apply(this, args);
  });
  gpsWrap("setDestination", function (orig, args) {
    if (this.config && this.config.mur && args[0]) return;
    return orig.apply(this, args);
  });
  function gpsMur(c) { return !!(c && c.config && c.config.mur); }
  function gpsMurDire(c, nom, detail) { c.dispatchEvent(new CustomEvent(nom, { bubbles: true, composed: true, detail: detail || {} })); }
  // La position, sur le mur, c'est la maison (l'entité du tableau, zone.home), toujours : jamais la
  // géolocalisation du navigateur (le kiosque sort par un VPN : elle le place ailleurs) ni ses capteurs.
  ["startLocalGps", "locateNow", "aroundGeo", "sensorsStart"].forEach(function (nom) {
    if (typeof IgorGpsCard.prototype[nom] !== "function") return;
    gpsWrap(nom, function (orig, args) {
      if (gpsMur(this)) return;
      return orig.apply(this, args);
    });
  });
  // Le fond du mur : Mapbox Standard à ses couleurs, éclairé d'après le soleil à la maison (sun.sun, sinon
  // l'heure du mur), jamais le thème « Igor » toujours de nuit que le mur ne pouvait pas quitter (le panneau
  // « Calques » n'y est pas). Au doigt : Plan ou Satellite (Mapbox Standard Satellite), gardé sur le mur.
  var GPS_MUR_FOND = "igor.mur.fond", GPS_MBX_SAT = "mapbox://styles/mapbox/standard-satellite";
  function gpsMurSatellite() { try { return localStorage.getItem(GPS_MUR_FOND) === "satellite"; } catch (e) { return false; } }
  gpsWrap("themeGet", function (orig, args) { return gpsMur(this) ? "mapbox" : orig.apply(this, args); });
  // La lumière : Auto (le soleil à la maison), Jour (clair) ou Nuit (sombre), au doigt, gardée sur le mur.
  var GPS_MUR_LUMIERE = "igor.mur.lumiere", GPS_MUR_LUMIERES = [["auto", "Auto", "mdi:theme-light-dark"], ["day", "Jour", "mdi:white-balance-sunny"], ["night", "Nuit", "mdi:weather-night"]];
  function gpsMurLumiere() { var v = ""; try { v = localStorage.getItem(GPS_MUR_LUMIERE) || ""; } catch (e) { v = ""; } return v === "day" || v === "night" ? v : "auto"; }
  gpsWrap("lightGet", function (orig, args) { return gpsMur(this) ? gpsMurLumiere() : orig.apply(this, args); });
  gpsWrap("mapboxMap", function (orig, args) {
    if (!gpsMur(this)) return orig.apply(this, args);
    // Satellite choisi (sauf si Mapbox vient de le refuser : mbStdOnly ramène au Standard).
    if (this.mapboxCfg && gpsMurSatellite() && !this.mbStdOnly) this.mapboxCfg = Object.assign({}, this.mapboxCfg, { style: GPS_MBX_SAT });
    var map = orig.apply(this, args), vue = this.murVue;
    this.murVue = null;
    // Le fond changé au doigt : la carte repart là où on regardait.
    if (map && vue) { try { map.jumpTo(vue); this.follow = false; this.grabbed = true; } catch (e) { /* la vue par défaut */ } }
    // La carte prête (ou repartie) : la page du mur y remet ses numéros et son trajet.
    // La voiture garée est redemandée tout de suite (sa première demande est partie avant la carte).
    if (map) map.once("load", () => {
      if (this.map !== map) return;
      gpsMurDire(this, "igor-mur-carte");
      try { this.carCheck(true); } catch (e) { /* sans repère de voiture */ }
    });
    this.murFondDessiner();
    return map;
  });
  Object.assign(IgorGpsCard.prototype, {
    murFondDessiner() {
      var b = this.$ && this.$("murfond");
      if (!b) return;
      var sat = gpsMurSatellite();
      // Le bouton dit ce qu'il fera : passer au satellite, ou revenir au plan.
      b.setAttribute("data-l", sat ? "Plan" : "Satellite");
      b.title = sat ? "Revenir au plan" : "Voir en satellite";
      b.firstElementChild.setAttribute("icon", sat ? "mdi:map" : "mdi:satellite-variant");
      // Sans Mapbox (pas de jeton sur le service de la carte, ou refusé), il n'y a qu'un fond : celui de secours.
      b.hidden = !!this.mapboxOff;
    },
    murLumiereDessiner() {
      var b = this.$ && this.$("murlumiere");
      if (!b) return;
      var v = gpsMurLumiere(), x = GPS_MUR_LUMIERES.filter(function (l) { return l[0] === v; })[0];
      b.setAttribute("data-l", x[1]); b.title = "Lumière de la carte : " + x[1];
      b.firstElementChild.setAttribute("icon", x[2]);
    },
    murLumiereSuivante() {
      var v = gpsMurLumiere(), i = GPS_MUR_LUMIERES.map(function (l) { return l[0]; }).indexOf(v);
      try { localStorage.setItem(GPS_MUR_LUMIERE, GPS_MUR_LUMIERES[(i + 1) % GPS_MUR_LUMIERES.length][0]); } catch (e) { /* cette fois seulement */ }
      this.murLumiereDessiner();
      // Tout de suite, sans attendre le tour d'horloge (comme lightSet).
      this.mbThemeAt = 0; this.spareThemeAt = 0; this.mbPalKept = null;
      try { this.themeTick(); } catch (e) { /* pas encore de carte */ }
    },
    murFondBasculer() {
      try { localStorage.setItem(GPS_MUR_FOND, gpsMurSatellite() ? "plan" : "satellite"); } catch (e) { /* cette fois seulement */ }
      var m = this.map;
      try { if (m) this.murVue = { center: m.getCenter(), zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch() }; } catch (e) { this.murVue = null; }
      this.mbStdOnly = false;
      this.murFondDessiner();
      this.restartMap();
    }
  });
  // Un toucher sur la carte du mur : « igor-mur-toucher » { lat, lon, lieu } ; `lieu` est le lieu ou l'arrêt
  // trouvé sous le doigt (les calques de lieux de la carte, sinon un point d'intérêt nommé du fond), ou null.
  gpsWrap("mapPick", function (orig, args) {
    if (!gpsMur(this)) return orig.apply(this, args);
    var e = args[0], map = this.map;
    if (!map || !e || !e.point || !e.lngLat) return;
    this.pickAt = Date.now();
    var lieu = null;
    try {
      // Une station-service (l'épingle de ses prix, ou une station du flux du ministère sous le doigt) : la fiche du
      // mur reçoit ses prix déjà lus, des nombres seulement (toile-explorer.js les relit).
      var st = null, tap = [e.lngLat.lng, e.lngLat.lat];
      try {
        var pf = map.getLayer("pois") ? map.queryRenderedFeatures(e.point, { layers: ["pois", "pois-icons"].filter(function (id) { return map.getLayer(id); }) }) : [];
        for (var k = 0; k < pf.length; k++) if (pf[k].properties && pf[k].properties.kind === "fuel") { st = { p: pf[k].geometry.coordinates, label: pf[k].properties.label || pf[k].properties.brand || "" }; break; }
      } catch (err) { st = null; }
      var proche = null, pd = st ? 150 : 50, centre = st ? st.p : tap;
      (this.fluxFuel || []).forEach(function (s) { var d = gpsDist(s.p, centre); if (d < pd) { pd = d; proche = s; } });
      if (st || proche) {
        var ou = st ? st.p : proche.p, prix = {}, rup = {};
        if (proche) GPS_FUELS.forEach(function (f) {
          var v = (proche.prices || {})[f[0]], r = (proche.rupture || {})[f[0]];
          if (typeof v === "number" && isFinite(v)) prix[f[0]] = v;
          if (r) rup[f[0]] = r === "definitive" ? "definitive" : "temporaire";
        });
        var nomSt = String((st && st.label) || (proche && (proche.brand || proche.label)) || "Station-service").trim().slice(0, 60);
        lieu = { name: nomSt, sub: "fuel", cls: "amenity", id: "", libelle: "Station-service", lat: ou[1], lon: ou[0], carburant: proche ? { prices: prix, rupture: rup } : null };
      }
    } catch (err) { lieu = null; }
    if (!lieu) try {
      var o = this.placeAt(e.point), p = o && o.props;
      if (p) {
        var ll = Array.isArray(o.ll) && isFinite(o.ll[0]) && isFinite(o.ll[1]) ? o.ll : [e.lngLat.lng, e.lngLat.lat];
        var sub = String(p.subclass || ""), cls = String(p.class || "");
        var nom = String(p["name:fr"] || p.name || GPS_PLACE_FR[sub] || GPS_PLACE_FR[cls] || "").trim();
        if (nom) lieu = { name: nom.slice(0, 60), sub: sub.slice(0, 30), cls: cls.slice(0, 30), id: String(p.id || "").slice(0, 24), libelle: String(GPS_PLACE_FR[sub] || GPS_PLACE_FR[cls] || "").slice(0, 30), lat: ll[1], lon: ll[0] };
      }
      if (!lieu) (map.queryRenderedFeatures(e.point) || []).some(function (f) {
        var sl = (f.layer && (f.layer["source-layer"] || f.layer.id)) || "", q = f.properties || {};
        var n = /poi/i.test(sl) ? q.name_fr || q.name || q["name:latin"] : "";
        if (!n || !String(n).trim() || String(n) === "null") return false;
        lieu = { name: String(n).trim().slice(0, 60), sub: String(q.maki || q.subclass || "").slice(0, 30), cls: String(q.class || "").slice(0, 30), id: "", lat: e.lngLat.lat, lon: e.lngLat.lng };
        return true;
      });
    } catch (err) { lieu = null; }
    gpsMurDire(this, "igor-mur-toucher", { lat: e.lngLat.lat, lon: e.lngLat.lng, lieu: lieu });
  });
  // Ceinture : aucune fiche, aucun panneau de la carte ne s'ouvre sur le mur, d'où qu'on les appelle
  // (le repère de la maison, un résultat, un sentier…).
  // Le repère de la voiture touché : sa fiche du mur, comme un lieu.
  gpsWrap("carVignette", function (orig, args) {
    if (!gpsMur(this)) return orig.apply(this, args);
    if (this.carAt && this.carAt.ll) gpsMurDire(this, "igor-mur-toucher", { lat: this.carAt.ll[1], lon: this.carAt.ll[0], lieu: { name: "Votre voiture", sub: "", cls: "", id: "", libelle: this.carSince() || "Voiture", lat: this.carAt.ll[1], lon: this.carAt.ll[0] } });
  });
  ["placeVignette", "openPoiSheet", "trailVignette", "catOpen", "openPanel"].forEach(function (nom) {
    if (typeof IgorGpsCard.prototype[nom] !== "function") return;
    gpsWrap(nom, function (orig, args) {
      if (gpsMur(this)) return;
      return orig.apply(this, args);
    });
  });
  gpsWrap("setConfig", function (orig, args) {
    var out = orig.apply(this, args), mur = gpsMur(this);
    this.classList.toggle("mur", mur);
    if (mur) this.style.setProperty("--gps-btn", "88px");
    return out;
  });
  // La carte se construit à son premier « hass » (build) : c'est là que le mur pose sa garde et son bouton.
  gpsWrap("build", function (orig, args) {
    var out = orig.apply(this, args);
    if (!gpsMur(this) || !this.root) return out;
    // Aucun lien de la carte ne s'ouvre sur le mur (ils sortiraient du kiosque).
    this.root.addEventListener("click", function (ev) {
      var chemin = ev.composedPath ? ev.composedPath() : [];
      if (chemin.some(function (n) { return n && n.localName === "a"; })) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
    // À droite : Nord, 2D/3D, le fond (Plan ou Satellite), la lumière (Auto, Jour, Nuit) et UN bouton « Maison » (la page du mur recentre, elle
    // connaît la place de ses panneaux). « Ma position » et « Recentrer » n'ont pas d'objet sans GPS : masqués.
    var cote = this.$ && this.$("dside");
    var bouton = (id, icone, libelle, titre, agir) => {
      if (!cote || this.$(id)) return;
      var b = document.createElement("button");
      b.type = "button"; b.id = id; b.title = titre; b.setAttribute("data-l", libelle);
      b.innerHTML = '<ha-icon icon="' + icone + '"></ha-icon>';
      b.addEventListener("click", (ev) => { ev.stopPropagation(); agir(); });
      cote.appendChild(b);
    };
    bouton("murfond", "mdi:satellite-variant", "Satellite", "Voir en satellite", () => this.murFondBasculer());
    bouton("murlumiere", "mdi:theme-light-dark", "Auto", "Lumière de la carte", () => this.murLumiereSuivante());
        bouton("murmaison", "mdi:home", "Maison", "Revenir à la maison", () => gpsMurDire(this, "igor-mur-maison"));
    this.murFondDessiner();
    this.murLumiereDessiner();
    return out;
  });
  // Sur le mur, la page porte sa propre recherche et ses fiches (wall/toile/toile-explorer.js, variante B) :
  // ni « Où allez-vous ? » en haut, ni la barre du téléphone en bas, ni la vitesse et la limitation (pas de
  // voiture), ni bulle, ni fiche, ni panneau, ni attribution ; les boutons de la carte (Nord, 2D/3D, fond, lumière, Maison)
  // à droite, sous la case des passages, en 88 px, opaques, chacun avec son pictogramme et son libellé.
  // La matière du mur (croquis 175) : ces boutons ne vivent que sur le mur (:host(.mur)) ; ils prennent la pièce
  // commune du mur, le bouton rond en relief (toileMatiere, wall/toile/toile-matiere.js, dont les variables `--t-*`
  // descendent jusqu'ici). La carte du site et celle de l'autoradio n'en voient rien.
  var GPS_MUR_ROND = toileMatiere("t").rond.replace(/;/g, " !important;");
  GPS_C59_CSS.push([
    ":host(.mur) #dbar, :host(.mur) #card.dock .btns, :host(.mur) #card .hud { display: none !important; }",
    ":host(.mur) .pvig, :host(.mur) .mappick, :host(.mur) #panel, :host(.mur) .panel, :host(.mur) .lpanel, :host(.mur) .mapboxgl-popup, :host(.mur) .maplibregl-popup { display: none !important; }",
    ":host(.mur) .mapboxgl-ctrl-attrib, :host(.mur) .mapboxgl-ctrl-logo, :host(.mur) .maplibregl-ctrl-attrib, :host(.mur) .maplibregl-ctrl-logo { display: none !important; }",
    // Le bandeau de rue (la rue de la maison, toujours la même) passait sous la poignée et la feuille : pas sur le mur.
    ":host(.mur) #card .street { display: none !important; }",
    ":host(.mur) #card .toast { top: 240px !important; bottom: auto !important; left: 24px !important; right: 136px !important; width: auto !important; background: var(--t-card2, #343434) !important; border-color: var(--t-line, rgba(255,255,255,.075)) !important; color: var(--t-fg, #ece7de) !important; }",
    ":host(.mur) #card.dock .dside { top: 136px !important; bottom: auto !important; right: 24px !important; gap: 14px !important; }",
    ":host(.mur) #card.dock .dside button { width: 88px !important; height: 88px !important; border-radius: 50% !important; font-size: 18px; --mdc-icon-size: 32px; gap: 2px !important; " + GPS_MUR_ROND + " -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }",
    ":host(.mur) #card.dock .dside button[hidden], :host(.mur) #card.dock .dside #locate, :host(.mur) #card.dock .dside #recenter, :host(.mur) #card.dock .dside #sitefull { display: none !important; }",
    ":host(.mur) #card.dock .dside #orient::after, :host(.mur) #card.dock .dside #murmaison::after, :host(.mur) #card.dock .dside #murfond::after, :host(.mur) #card.dock .dside #murlumiere::after { content: attr(data-l); font-size: 16px !important; line-height: 1; color: var(--t-fg, " + GPS_DA.texte + ") !important; }",
    ":host(.mur) .homemk .hm-n, :host(.mur) .carmk span { font-size: 19px !important; } :host(.mur) .homemk .hm-t { font-size: 18px !important; padding: 4px 12px !important; }",
    ":host(.mur) .homemk .hm-ic, :host(.mur) .homemk.here .hm-ic { width: 64px !important; height: 64px !important; border-radius: 18px !important; --mdc-icon-size: 36px; } :host(.mur) .carmk i { width: 64px !important; height: 64px !important; }",
    ":host(.mur) #card.dock .dside #vue3d b { font-size: 30px !important; line-height: 1 !important; } :host(.mur) #card.dock .dside #vue3d small { font-size: 17px !important; line-height: 1 !important; color: " + GPS_DA.texte + " !important; }"
  ].join("\n"));
