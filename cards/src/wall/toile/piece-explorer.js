  // ----- la pièce « explorer » du mur (native) -----
  // Avec `donnees.itineraire` (pieces/itineraire.ts) : la carte du trajet en haut (le tracé dessiné sur le fond de
  // secours d'Igor, sans tuile ni jeton : la marche en pointillés, chaque ligne de sa couleur, le départ et l'arrivée),
  // la phrase de repli quand le mode demandé n'était pas possible, les étapes en bas, « Ouvrir l'Explorer » et
  // « Envoyer au téléphone ».
  // donnees = {centre: {lat, lon} (au centième), zoom, maison} (pieces/resolveurs-base.ts) : sur la toile, un
  // aperçu sans carte ni jeton, et « Ouvrir la carte » vers l'écran Explorer du mur (ctx.ouvrir) ; le bouton
  // « Plein écran » de la pièce y mène aussi. Remplace le repli « Cette pièce n'existe pas encore ici ».
  class IgorPieceExplorer extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.donnees = {}; this.ctx = {}; }
    setPiece(p, ctx) {
      this.donnees = p && p.donnees && typeof p.donnees === "object" ? p.donnees : {};
      this.ctx = ctx || {};
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + [
        ".apercu { height: calc(150px * var(--p-z)); border-radius: calc(12px * var(--p-z)); " + PIECES_MATIERE.creux + " display: grid; place-items: center; }",
        ".apercu svg { width: calc(34px * var(--p-z)); height: calc(34px * var(--p-z)); fill: var(--p-dim, #9a948a); opacity: .8; }",
        ".t { color: var(--p-dim); font-size: calc(14px * var(--p-z)); margin: calc(8px * var(--p-z)) 0; }",
        "button { min-height: 64px; padding: 0 calc(16px * var(--p-z)); font-size: calc(16px * var(--p-z)); border-radius: calc(10px * var(--p-z)); background: var(--p-bg2); color: var(--p-fg); border: 0; }",
        // Sur le mur seulement (la matière du croquis 175) : le bouton en relief, la mention de repli en creux.
        ":host-context(igor-toile) button { " + PIECES_MATIERE.bouton + " } :host-context(igor-toile) .repli { " + PIECES_MATIERE.creux + " color: var(--p-amber); }",
        ":host { display: flex; flex-direction: column; min-height: 0; height: 100%; } .c { display: flex; flex-direction: column; min-height: 0; flex: 1; gap: calc(8px * var(--p-z)); }",
        ".entete { flex: none; font-size: calc(15px * var(--p-z)); }",
        ".repli { flex: none; font-size: calc(14px * var(--p-z)); color: var(--p-amber, #e2a94a); background: var(--p-bg2); border-radius: calc(10px * var(--p-z)); padding: calc(6px * var(--p-z)) calc(10px * var(--p-z)); }",
        ".carte-it { flex: none; display: block; width: 100%; height: auto; aspect-ratio: 400 / 260; max-height: 52%; }",
        ".etapes { flex: 1; min-height: 0; overflow-y: auto; touch-action: pan-y; }",
        ".etape { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: calc(10px * var(--p-z)); padding: calc(4px * var(--p-z)) 0; font-size: calc(14px * var(--p-z)); border-bottom: 1px solid var(--p-line, #2c2a27); }",
        ".etape .ligne { min-width: calc(54px * var(--p-z)); text-align: center; border-radius: calc(7px * var(--p-z)); padding: 0 calc(6px * var(--p-z)); background: var(--couleur, var(--p-bg2)); color: #fff; }",
        ".etape.marche .ligne { background: transparent; color: var(--p-dim); border: 1px dashed var(--p-dim); }",
        ".etape .min { color: var(--p-dim); font-family: var(--p-num); }",
        ".bt { flex: none; display: flex; gap: calc(8px * var(--p-z)); flex-wrap: wrap; align-items: center; } .etat { color: var(--p-dim); font-size: calc(13px * var(--p-z)); }"
      ].join("\n"));
      this.c = el("div", "c", this.shadowRoot);
      this.dessiner();
    }
    dessiner() {
      var c = this.c, ctx = this.ctx;
      c.replaceChildren();
      var it = this.donnees.itineraire;
      if (it && typeof it === "object" && Array.isArray(it.etapes)) { this.dessinerItineraire(c, it, ctx); return; }
      // Pas de fond de carte ici : la pièce ne monte jamais Mapbox (l'Explorer du mur le fait). Une vignette aux couleurs
      // d'Igor, un petit repère de maison, et le bouton qui ouvre vraiment l'Explorer.
      var a = el("div", "apercu", c);
      a.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M12 3 2 11.5h3V21h5.5v-6h3v6H19v-9.5h3z'/></svg>";
      el("div", "t", c, this.donnees.maison ? "Autour de la maison" : "Carte");
      var b = el("button", "", c, "Ouvrir l'Explorer"); b.type = "button";
      if (!ctx.ouvrir) b.disabled = true;
      b.addEventListener("click", function () { if (ctx.ouvrir) ctx.ouvrir({ ecran: "explorer" }); });
      var ce = this.donnees.centre;
      if (ctx.envoyerLieu && ce && typeof ce.lat === "number" && typeof ce.lon === "number") {
        var tel = el("button", "telephone", c, "Envoyer au téléphone"); tel.type = "button";
        var et = el("span", "etat", c);
        tel.addEventListener("click", function () {
          et.textContent = "";
          ctx.envoyerLieu({ lat: ce.lat, lon: ce.lon, nom: "Maison" }).then(function (ok) { if (!ok) et.textContent = "Aucun téléphone joignable."; }, function () { et.textContent = "L'envoi n'est pas passé."; });
        });
      }
    }
    // L'itinéraire : la carte, la mention de repli, les étapes, les deux boutons.
    dessinerItineraire(c, it, ctx) {
      var MODES = { transports: "en transports", voiture: "en voiture", pied: "à pied" };
      var tete = el("div", "entete", c);
      var minutes = typeof it.minutes === "number" && isFinite(it.minutes) ? Math.round(it.minutes) : null;
      tete.textContent = "De " + piecesTexte(it.de, 60) + " à " + piecesTexte(it.a, 60) + (minutes !== null ? " · " + minutes + " min" : "") + (MODES[it.mode] ? " · " + MODES[it.mode] : "");
      if (it.repli) {
        var rp = el("div", "repli", c);
        el("b", "", rp, it.mode === "voiture" ? "En voiture · " : "À pied · ");
        rp.appendChild(document.createTextNode(piecesTexte(it.repli, 240)));
      }
      var segs = (Array.isArray(it.tracé) ? it.tracé : []).slice(0, 40).map(function (g) {
        var co = Array.isArray(g && g.coords) ? g.coords.filter(function (q) { return Array.isArray(q) && typeof q[0] === "number" && typeof q[1] === "number" && isFinite(q[0]) && isFinite(q[1]) && Math.abs(q[0]) <= 180 && Math.abs(q[1]) <= 90; }).slice(0, 400) : [];
        return { co: co, pied: !!(g && g.pied), couleur: g && /^#[0-9a-f]{6}$/i.test(String(g.couleur || "")) ? g.couleur : "#e2a94a" };
      }).filter(function (g) { return g.co.length >= 2; });
      if (segs.length) this.dessinerCarte(c, segs);
      var liste = el("div", "etapes", c);
      (it.etapes || []).slice(0, 20).forEach(function (e) {
        if (!e || typeof e !== "object") return;
        var pied = e.mode === "pied" || e.mode === "pedestrian" || e.mode === "marche";
        var r = el("div", "etape" + (pied ? " marche" : ""), liste);
        if (!pied && /^#[0-9a-f]{6}$/i.test(String(e.couleur || ""))) r.style.setProperty("--couleur", e.couleur);
        el("span", "ligne", r, pied ? "Marche" : piecesTexte(e.ligne || e.mode || "—", 14));
        el("span", "trajet", r, piecesTexte(e.de, 50) + (e.a && e.a !== e.de ? " → " + piecesTexte(e.a, 50) : ""));
        if (typeof e.minutes === "number" && isFinite(e.minutes)) el("span", "min", r, Math.max(1, Math.round(e.minutes)) + " min");
      });
      var bt = el("div", "bt", c);
      var etat = el("span", "etat", null);
      var ou = el("button", "ouvrir", bt, "Ouvrir l'Explorer"); ou.type = "button";
      if (!ctx.ouvrir) ou.disabled = true;
      ou.addEventListener("click", function () { if (ctx.ouvrir) ctx.ouvrir({ ecran: "explorer", itineraire: it }); });
      var fin = segs.length ? segs[segs.length - 1].co[segs[segs.length - 1].co.length - 1] : null;
      if (ctx.envoyerLieu && fin) {
        var tel = el("button", "telephone", bt, "Envoyer au téléphone"); tel.type = "button";
        tel.addEventListener("click", function () {
          var corps = { lat: fin[1], lon: fin[0] }; if (it.a) corps.nom = piecesTexte(it.a, 80);
          etat.textContent = "";
          ctx.envoyerLieu(corps).then(function (ok) { etat.textContent = ok ? "" : "Aucun téléphone joignable."; }, function () { etat.textContent = "L'envoi n'est pas passé."; });
        });
      }
      bt.appendChild(etat);
    }
    // Le tracé sur le fond de secours : un plan simple (grille discrète), projeté à plat autour du milieu du trajet.
    dessinerCarte(c, segs) {
      var NS = "http://www.w3.org/2000/svg", W = 400, H = 260, M = 26;
      var tous = [];
      segs.forEach(function (g) { tous = tous.concat(g.co); });
      var lat0 = tous.reduce(function (a, q) { return a + q[1]; }, 0) / tous.length, k = Math.cos(lat0 * Math.PI / 180);
      var pts = function (q) { return [q[0] * k, -q[1]]; };
      var xs = tous.map(function (q) { return pts(q)[0]; }), ys = tous.map(function (q) { return pts(q)[1]; });
      var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
      var dx = x1 - x0, dy = y1 - y0, sc = Math.min(dx > 0 ? (W - 2 * M) / dx : Infinity, dy > 0 ? (H - 2 * M) / dy : Infinity);
      if (!isFinite(sc)) sc = 1;
      var ox = (W - dx * sc) / 2 - x0 * sc, oy = (H - dy * sc) / 2 - y0 * sc;
      var xy = function (q) { var p = pts(q); return [Math.round((p[0] * sc + ox) * 10) / 10, Math.round((p[1] * sc + oy) * 10) / 10]; };
      var n = function (tag, attrs, parent) { var e = document.createElementNS(NS, tag); Object.keys(attrs).forEach(function (a) { e.setAttribute(a, attrs[a]); }); parent.appendChild(e); return e; };
      var svg = n("svg", { "class": "carte-it", viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Carte du trajet" }, c);
      n("rect", { width: W, height: H, rx: 14, style: "fill: var(--t-creux, #1b1a18)" }, svg);
      for (var gx = 40; gx < W; gx += 40) n("line", { x1: gx, y1: 0, x2: gx, y2: H, style: "stroke: var(--t-line, #26241f)", "stroke-width": 1 }, svg);
      for (var gy = 40; gy < H; gy += 40) n("line", { x1: 0, y1: gy, x2: W, y2: gy, style: "stroke: var(--t-line, #26241f)", "stroke-width": 1 }, svg);
      segs.forEach(function (g) {
        var d = g.co.map(function (q, i) { var p = xy(q); return (i ? "L" : "M") + p[0] + " " + p[1]; }).join(" ");
        if (g.pied) n("path", { "class": "trace marche", d: d, fill: "none", stroke: "#ece7de", "stroke-width": 4, "stroke-dasharray": "2 9", "stroke-linecap": "round", "stroke-linejoin": "round" }, svg);
        else n("path", { "class": "trace", d: d, fill: "none", stroke: g.couleur, "stroke-width": 7, "stroke-linecap": "round", "stroke-linejoin": "round" }, svg);
      });
      var a = xy(segs[0].co[0]), b = xy(segs[segs.length - 1].co[segs[segs.length - 1].co.length - 1]);
      n("circle", { "class": "depart", cx: a[0], cy: a[1], r: 9, fill: "#7fc79a", style: "stroke: var(--t-creux, #131211)", "stroke-width": 3 }, svg);
      n("circle", { "class": "arrivee", cx: b[0], cy: b[1], r: 9, fill: "#e5534b", style: "stroke: var(--t-creux, #131211)", "stroke-width": 3 }, svg);
    }
    resume() {
      var it = this.donnees.itineraire;
      if (it && typeof it === "object") return "trajet de " + piecesTexte(it.de, 60) + " à " + piecesTexte(it.a, 60) + (typeof it.minutes === "number" ? ", " + Math.round(it.minutes) + " min" : "");
      return "carte" + (this.donnees.maison ? " autour de la maison" : "");
    }
  }
  if (!customElements.get("igor-piece-explorer")) customElements.define("igor-piece-explorer", IgorPieceExplorer);
  piecesEnregistrer("explorer", function (p, hass, ctx) { return piecesElement("igor-piece-explorer", p, ctx); });
