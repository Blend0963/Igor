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
  // Un toucher sur la carte du mur : « igor-mur-toucher » { lat, lon, lieu } ; `lieu` est le lieu ou l'arrêt
  // trouvé sous le doigt (les calques de lieux de la carte, sinon un point d'intérêt nommé du fond), ou null.
  gpsWrap("mapPick", function (orig, args) {
    if (!gpsMur(this)) return orig.apply(this, args);
    var e = args[0], map = this.map;
    if (!map || !e || !e.point || !e.lngLat) return;
    this.pickAt = Date.now();
    var lieu = null;
    try {
      var o = this.placeAt(e.point), p = o && o.props;
      if (p) {
        var ll = Array.isArray(o.ll) && isFinite(o.ll[0]) && isFinite(o.ll[1]) ? o.ll : [e.lngLat.lng, e.lngLat.lat];
        var sub = String(p.subclass || ""), cls = String(p.class || "");
        var nom = String(p["name:fr"] || p.name || GPS_PLACE_FR[sub] || GPS_PLACE_FR[cls] || "").trim();
        if (nom) lieu = { name: nom.slice(0, 60), sub: sub.slice(0, 30), cls: cls.slice(0, 30), id: String(p.id || "").slice(0, 24), lat: ll[1], lon: ll[0] };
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
    // À droite : Nord, 2D/3D et UN bouton « Maison » (la page du mur recentre, elle connaît la place de ses
    // panneaux). « Ma position » et « Recentrer » n'ont pas d'objet sans GPS : masqués par la feuille de style.
    var cote = this.$ && this.$("dside");
    if (cote && !this.$("murmaison")) {
      var b = document.createElement("button");
      b.type = "button"; b.id = "murmaison"; b.title = "Revenir à la maison"; b.setAttribute("data-l", "Maison");
      b.innerHTML = '<ha-icon icon="mdi:home"></ha-icon>';
      b.addEventListener("click", (ev) => { ev.stopPropagation(); gpsMurDire(this, "igor-mur-maison"); });
      cote.appendChild(b);
    }
    return out;
  });
  // Sur le mur, la page porte sa propre recherche et ses fiches (wall/toile/toile-explorer.js, variante B) :
  // ni « Où allez-vous ? » en haut, ni la barre du téléphone en bas, ni la vitesse et la limitation (pas de
  // voiture), ni bulle, ni fiche, ni panneau, ni attribution ; les boutons de la carte (Nord, 2D/3D, Maison)
  // à droite, sous la case des passages, en 88 px, opaques, chacun avec son pictogramme et son libellé.
  GPS_C59_CSS.push([
    ":host(.mur) #dbar, :host(.mur) #card.dock .btns, :host(.mur) #card .hud { display: none !important; }",
    ":host(.mur) .pvig, :host(.mur) .mappick, :host(.mur) #panel, :host(.mur) .panel, :host(.mur) .lpanel, :host(.mur) .mapboxgl-popup, :host(.mur) .maplibregl-popup { display: none !important; }",
    ":host(.mur) .mapboxgl-ctrl-attrib, :host(.mur) .mapboxgl-ctrl-logo, :host(.mur) .maplibregl-ctrl-attrib, :host(.mur) .maplibregl-ctrl-logo { display: none !important; }",
    ":host(.mur) #card .toast { top: 160px !important; bottom: auto !important; left: 24px !important; right: 136px !important; width: auto !important; }",
    ":host(.mur) #card.dock .dside { top: 170px !important; bottom: auto !important; right: 24px !important; gap: 14px !important; }",
    ":host(.mur) #card.dock .dside button { width: 88px !important; height: 88px !important; border-radius: 22px !important; font-size: 18px; --mdc-icon-size: 36px; gap: 4px !important; background: " + GPS_DA.carte + " !important; border: 1px solid " + GPS_DA.trait + " !important; color: " + GPS_DA.texte + " !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }",
    ":host(.mur) #card.dock .dside button[hidden], :host(.mur) #card.dock .dside #locate, :host(.mur) #card.dock .dside #recenter, :host(.mur) #card.dock .dside #sitefull { display: none !important; }",
    ":host(.mur) #card.dock .dside #orient::after, :host(.mur) #card.dock .dside #murmaison::after { content: attr(data-l); font-size: 17px !important; line-height: 1; color: " + GPS_DA.texte + " !important; }",
    ":host(.mur) #card.dock .dside #vue3d b { font-size: 30px !important; line-height: 1 !important; } :host(.mur) #card.dock .dside #vue3d small { font-size: 17px !important; line-height: 1 !important; color: " + GPS_DA.texte + " !important; }"
  ].join("\n"));
