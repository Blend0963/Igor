  // ----- la veille de la toile : la carte de veille du mur, telle quelle -----
  // Sa configuration est celle du tableau de bord du mur (la première
  // igor-standby-card trouvée), sinon une veille nue (l'heure et « Tout va bien »).
  // Hors de la veille (toile, verrou, alarme), la carte est retirée de la page :
  // verrouillé, aucune donnée de la maison ne reste affichée.
  var TOILE_VEILLE_CSS = [
    ".veille { position: absolute; left: 0; right: 0; top: 0; bottom: var(--barre-h); overflow: hidden; --igor-standby-height: calc(1920px - var(--barre-h)); --igor-font: var(--t-font);",
    "  --primary-text-color: var(--t-fg); --secondary-text-color: var(--t-dim); --disabled-text-color: var(--t-mute); --divider-color: var(--t-line); --card-background-color: var(--t-card); }",
    ".veille igor-standby-card { height: 100%; }"
  ].join("\n");
  function toileConfigVeille(tableau) {
    var trouve = null;
    (function walk(n) {
      if (trouve || !n || typeof n !== "object") return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (n.type === "custom:igor-standby-card") { trouve = n; return; }
      Object.keys(n).forEach(function (k) { walk(n[k]); });
    })(tableau);
    return trouve;
  }
  function toileVeille(parent) {
    var boite = el("div", "veille", parent), carte = null, config = {}, dernier = null;
    boite.hidden = true;
    return {
      reglage: function (c) { config = c && typeof c === "object" ? c : {}; if (carte) { carte.remove(); carte = null; if (!boite.hidden) this.montrer(); } },
      montrer: function () {
        boite.hidden = false;
        if (!carte) {
          carte = document.createElement("igor-standby-card");
          try { carte.setConfig(Object.assign({}, config)); } catch (e) { igorFault(carte, e); }
          boite.appendChild(carte);
          // Sans états encore, la carte attend les premiers (sinon chaque chiffre « changerait » à leur arrivée).
          if (dernier) carte.hass = dernier;
        }
      },
      cacher: function () { boite.hidden = true; if (carte) { carte.remove(); carte = null; } },
      hass: function (h) { dernier = h; if (carte) carte.hass = h; },
      oublier: function () { dernier = null; }
    };
  }
