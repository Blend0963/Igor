  // ----- la carte d'Igor sur le mur (croquis 127) -----
  // Avec `mur: true` (toile-explorer.js) : une carte de la maison, pas de la voiture. Pas de voix (le mur ne
  // parle pas en guidant), pas de guidage ni d'itinéraire en voiture (setDestination ne garde rien), et des
  // boutons d'au moins 88 px (la carte est touchée à bout de bras, debout).
  gpsWrap("say", function (orig, args) {
    if (this.config && this.config.mur) return;
    return orig.apply(this, args);
  });
  gpsWrap("setDestination", function (orig, args) {
    if (this.config && this.config.mur && args[0]) return;
    return orig.apply(this, args);
  });
  gpsWrap("setConfig", function (orig, args) {
    var out = orig.apply(this, args);
    this.classList.toggle("mur", !!(this.config && this.config.mur));
    if (this.config && this.config.mur) this.style.setProperty("--gps-btn", "88px");
    return out;
  });
  // Sur le mur, la page porte sa propre recherche et ses fiches (wall/toile/toile-explorer.js, variante B) :
  // ni « Où allez-vous ? » en haut, ni la barre du téléphone en bas, ni la vitesse et la limitation (pas de voiture) ; les boutons de la carte (Nord, 2D/3D,
  // recentrer) passent à droite, sous la case des passages, en 88 px.
  GPS_C59_CSS.push([
    ":host(.mur) #dbar, :host(.mur) #card.dock .btns, :host(.mur) #card .hud { display: none !important; }",
    ":host(.mur) #card .toast { top: 160px !important; bottom: auto !important; left: 24px !important; right: 136px !important; width: auto !important; }",
    ":host(.mur) #card.dock .dside { top: 170px !important; bottom: auto !important; right: 24px !important; gap: 14px !important; }",
    ":host(.mur) #card.dock .dside button { width: 88px !important; height: 88px !important; border-radius: 22px !important; font-size: 18px; --mdc-icon-size: 34px; }"
  ].join("\n"));
