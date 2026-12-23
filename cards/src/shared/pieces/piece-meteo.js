  // ----- la pièce « météo » (native) -----
  // La météo du lieu fixé par le serveur (la maison, ou une zone) : donnees = {etat, lieu, meteo?, quand, lieux}.
  // « indisponible » : « La météo ne répond pas » et « Réessayer » (GET ctx.meteo(lieu), sur le mur
  // …/toile/meteo?lieu=, sur le site …/pieces/meteo?lieu=). Un bouton « local » {lieu} relit un autre lieu.
  var PIECES_WMO = [
    [0, "ciel clair"], [1, "plutôt clair"], [2, "partiellement nuageux"], [3, "couvert"], [48, "brouillard"],
    [57, "bruine"], [67, "pluie"], [77, "neige"], [82, "averses"], [86, "averses de neige"], [99, "orage"]
  ];
  function piecesCiel(code) {
    if (typeof code !== "number") return "";
    for (var i = 0; i < PIECES_WMO.length; i++) if (code <= PIECES_WMO[i][0]) return PIECES_WMO[i][1];
    return "";
  }
  function piecesDeg(v) { return typeof v === "number" && isFinite(v) ? Math.round(v) + "°" : "—"; }
  class IgorPieceMeteo extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.donnees = {}; this.ctx = {}; }
    setPiece(p, ctx) {
      this.piece = p || {};
      this.ctx = ctx || {};
      this.donnees = (this.piece.donnees && typeof this.piece.donnees === "object") ? this.piece.donnees : {};
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + METEO_SCENE_CSS + "\n" + [
        ".cadre { position: relative; overflow: hidden; border-radius: calc(14px * var(--p-z)); padding: calc(14px * var(--p-z)); } .cadre > .ms { position: absolute; left: 0; top: 0; right: 0; bottom: 0; } .cadre > :not(.ms) { position: relative; }",
        ".haut { display: flex; align-items: baseline; gap: calc(14px * var(--p-z)); flex-wrap: wrap; }",
        ".temp { font-family: var(--p-num); font-weight: 300; font-size: calc(46px * var(--p-z)); line-height: 1; }",
        ".ciel { font-size: calc(18px * var(--p-z)); }",
        ".lieu { color: var(--p-dim); font-size: calc(13px * var(--p-z)); margin-bottom: calc(6px * var(--p-z)); }",
        ".details { color: var(--p-dim); font-size: calc(13px * var(--p-z)); margin-top: calc(6px * var(--p-z)); }",
        ".heures, .jours { display: flex; gap: calc(6px * var(--p-z)); margin-top: calc(12px * var(--p-z)); overflow-x: auto; }",
        ".h, .j { flex: 1 0 auto; min-width: calc(48px * var(--p-z)); max-width: calc(110px * var(--p-z)); " + PIECES_MATIERE.creux + " border-radius: calc(10px * var(--p-z)); padding: calc(6px * var(--p-z)); text-align: center; font-size: calc(13px * var(--p-z)); }",
        ".h b, .j b { display: block; font-family: var(--p-num); font-weight: 400; font-size: calc(16px * var(--p-z)); }",
        ".pluie { color: var(--p-blue); }",
        ".panne { display: flex; flex-direction: column; gap: calc(10px * var(--p-z)); align-items: flex-start; }",
        ".panne .t { font-size: calc(18px * var(--p-z)); }"
      ].join("\n"));
      this.c = el("div", "", this.shadowRoot);
      this.dessiner();
    }
    // Relire la météo d'un lieu (« Réessayer », un bouton « local »).
    relire(lieu) {
      var ctx = this.ctx || {};
      if (!ctx.meteo) return;
      var url = ctx.meteo(String(lieu || "maison"));
      this.c.replaceChildren(el("div", "dim", null, "Je regarde le ciel…"));
      piecesDemander(url).then((r) => {
        if (r.status === 200 && r.corps && (r.corps.etat === "ok" || r.corps.etat === "indisponible")) this.donnees = r.corps;
        else this.donnees = Object.assign({}, this.donnees, { etat: "indisponible" });
        this.dessiner();
      });
    }
    local(cible) { if (cible && typeof cible.lieu === "string") this.relire(cible.lieu); }
    dessiner() {
      var d = this.donnees || {}, c = this.c;
      c.replaceChildren();
      var lieu = d.lieu && typeof d.lieu === "object" ? piecesTexte(d.lieu.nom, 60) : "";
      var m = d.meteo && typeof d.meteo === "object" ? d.meteo : null;
      if (d.etat !== "ok" || !m || !m.maintenant) {
        var p = el("div", "panne", c);
        el("div", "t", p, "La météo ne répond pas");
        if (lieu) el("div", "lieu", p, lieu);
        var b = el("button", "", p, "Réessayer"); b.type = "button";
        if (!this.ctx || !this.ctx.meteo) b.disabled = true;
        b.addEventListener("click", () => this.relire(d.lieu && d.lieu.id));
        return;
      }
      var n = m.maintenant;
      // 0.94.0 : le ciel dessiné derrière la température, arrêté quand la page est cachée ou le mur en veille (meteo-scene.js).
      var cadre = el("div", "cadre", c);
      meteoSceneMonter(cadre, meteoSceneType(n.code, n.jour), true);
      if (lieu) el("div", "lieu", cadre, lieu);
      var haut = el("div", "haut", cadre);
      el("span", "temp", haut, piecesDeg(n.temp));
      el("span", "ciel", haut, piecesCiel(n.code));
      var det = [];
      if (typeof n.ressentie === "number") det.push("ressenti " + piecesDeg(n.ressentie));
      if (typeof n.ventKmh === "number") det.push("vent " + Math.round(n.ventKmh) + " km/h");
      if (typeof n.humidite === "number") det.push("humidité " + Math.round(n.humidite) + " %");
      if (det.length) el("div", "details", cadre, det.join(" · "));
      var heures = (Array.isArray(m.heures) ? m.heures : []).slice(0, 8);
      if (heures.length) {
        var hs = el("div", "heures", c);
        heures.forEach(function (h) {
          var x = el("div", "h", hs);
          el("span", "", x, typeof h.t === "number" ? new Date(h.t).getHours() + " h" : "");
          el("b", "", x, piecesDeg(h.temp));
          if (typeof h.pluieProba === "number" && h.pluieProba >= 20) el("span", "pluie", x, Math.round(h.pluieProba) + " %");
        });
      }
      var jours = (Array.isArray(m.jours) ? m.jours : []).slice(0, 4);
      if (jours.length) {
        var js = el("div", "jours", c);
        jours.forEach(function (j) {
          var x = el("div", "j", js);
          var dt = typeof j.date === "string" ? new Date(j.date + "T12:00:00") : null;
          el("span", "", x, dt && !isNaN(dt) ? dt.toLocaleDateString("fr-FR", { weekday: "short" }) : "");
          el("b", "", x, piecesDeg(j.max));
          el("span", "dim", x, piecesDeg(j.min));
          if (typeof j.pluieProba === "number" && j.pluieProba >= 20) el("span", "pluie", x, " " + Math.round(j.pluieProba) + " %");
        });
      }
    }
    resume() {
      var d = this.donnees || {}, m = d.meteo;
      var lieu = d.lieu && d.lieu.nom ? " · " + piecesTexte(d.lieu.nom, 40) : "";
      if (d.etat !== "ok" || !m || !m.maintenant) return "météo" + lieu + " : indisponible";
      return "météo" + lieu + " : " + piecesDeg(m.maintenant.temp) + " " + piecesCiel(m.maintenant.code);
    }
  }
  if (!customElements.get("igor-piece-meteo")) customElements.define("igor-piece-meteo", IgorPieceMeteo);
