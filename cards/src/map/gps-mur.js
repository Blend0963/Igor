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
