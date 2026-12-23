  // ----- la pièce « graphique-valeurs » (composée) -----
  // Un graphique fait des valeurs écrites par Igor : ref = {type: line | bar | area | stacked | pie, title?,
  // unit?, labels, series: [{name, data}]}. Dessiné en SVG par des nœuds (createElementNS), jamais en HTML.
  var PIECES_COULEURS = ["#62b6ea", "#7fc79a", "#e2a94a", "#4fc8bd", "#c98ad8", "#e5323b"];
  class IgorPieceGraphiqueValeurs extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); }
    setPiece(p) {
      this.piece = p || {};
      var r = this.piece.ref && typeof this.piece.ref === "object" ? this.piece.ref : this.piece;
      this.type = ["line", "bar", "area", "stacked", "pie"].indexOf(r.type) >= 0 ? r.type : "bar";
      this.titre = piecesTexte(r.title, 60);
      this.unite = piecesTexte(r.unit, 12);
      this.labels = (Array.isArray(r.labels) ? r.labels : []).slice(0, 60).map(function (l) { return piecesTexte(l, 30); });
      var n = this.labels.length;
      this.series = (Array.isArray(r.series) ? r.series : []).slice(0, this.type === "pie" ? 1 : 6).map(function (s) {
        var d = s && Array.isArray(s.data) ? s.data : [];
        return { nom: piecesTexte(s && s.name, 40), data: Array.from({ length: n }, function (_, i) { var v = d[i]; return typeof v === "number" && isFinite(v) ? v : null; }) };
      });
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + [
        "svg { width: 100%; height: auto; display: block; }",
        "svg line { stroke: var(--p-line); }",
        "text { fill: var(--p-dim); font-family: var(--p-num); font-size: 11px; }",
        ".leg { display: flex; flex-wrap: wrap; gap: calc(10px * var(--p-z)); color: var(--p-dim); font-size: calc(12px * var(--p-z)); margin-top: calc(6px * var(--p-z)); }",
        ".leg i { display: inline-block; width: calc(10px * var(--p-z)); height: calc(10px * var(--p-z)); border-radius: 2px; margin-right: 4px; }",
        ".vide { color: var(--p-dim); }"
      ].join("\n"));
      this.c = el("div", "", this.shadowRoot);
      this.dessiner();
    }
    dessiner() {
      var c = this.c, ns = "http://www.w3.org/2000/svg", self = this;
      c.replaceChildren();
      var W = 400, H = 200, L = 40, B = 22, T = 8;
      function n(tag, at, txt, parent) { var x = document.createElementNS(ns, tag); for (var k in at) x.setAttribute(k, at[k]); if (txt != null) x.textContent = txt; parent.appendChild(x); return x; }
      if (!this.labels.length || !this.series.length) { el("div", "vide", c, "Pas de valeurs à montrer."); return; }
      var svg = n("svg", { viewBox: "0 0 " + W + " " + H, role: "img" }, null, c);
      if (this.titre) n("title", {}, this.titre, svg);
      if (this.type === "pie") {
        var parts = [], total = 0;
        this.series[0].data.forEach(function (v, i) { if (v !== null && v > 0) { parts.push({ v: v, i: i }); total += v; } });
        var a = -Math.PI / 2, cx = W / 2, cy = H / 2, R = 80, r0 = 46;
        parts.forEach(function (p, k) {
          var b = a + (p.v / total) * Math.PI * 2, grand = b - a > Math.PI ? 1 : 0;
          if (parts.length === 1) b = a + Math.PI * 2 - 0.0001;
          var pt = function (ang, rr) { return (cx + rr * Math.cos(ang)).toFixed(1) + " " + (cy + rr * Math.sin(ang)).toFixed(1); };
          var path = n("path", { d: "M" + pt(a, R) + " A" + R + " " + R + " 0 " + grand + " 1 " + pt(b, R) + " L" + pt(b, r0) + " A" + r0 + " " + r0 + " 0 " + grand + " 0 " + pt(a, r0) + " Z", fill: PIECES_COULEURS[k % 6] }, null, svg);
          n("title", {}, self.labels[p.i] + " : " + piecesNombre(p.v, 2) + (self.unite ? " " + self.unite : ""), path);
          a = b;
        });
        var lg = el("div", "leg", c);
        parts.forEach(function (p, k) { var s = el("span", "", lg); el("i", "", s).style.background = PIECES_COULEURS[k % 6]; s.appendChild(document.createTextNode(self.labels[p.i])); });
        return;
      }
      var vals = [];
      if (this.type === "stacked") this.labels.forEach(function (_, i) { var t = 0; self.series.forEach(function (s) { if (s.data[i] > 0) t += s.data[i]; }); vals.push(t); });
      else this.series.forEach(function (s) { s.data.forEach(function (v) { if (v !== null) vals.push(v); }); });
      var min = Math.min(0, Math.min.apply(null, vals.length ? vals : [0])), max = Math.max.apply(null, vals.length ? vals : [1]);
      if (max === min) max = min + 1;
      var pas = (W - L - 6) / this.labels.length;
      var y = function (v) { return H - B - ((v - min) / (max - min)) * (H - B - T); };
      n("line", { x1: L, y1: y(0), x2: W - 4, y2: y(0), stroke: "#2c2a27" }, null, svg);
      n("text", { x: L - 4, y: T + 8, "text-anchor": "end" }, piecesNombre(max, 1), svg);
      n("text", { x: L - 4, y: H - B, "text-anchor": "end" }, piecesNombre(min, 1), svg);
      var tous = Math.max(1, Math.ceil(this.labels.length / 8));
      this.labels.forEach(function (l, i) { if (i % tous === 0) n("text", { x: L + pas * (i + 0.5), y: H - 6, "text-anchor": "middle" }, l.length > 10 ? l.slice(0, 9) + "…" : l, svg); });
      if (this.type === "bar" || this.type === "stacked") {
        var k = this.type === "stacked" ? 1 : this.series.length, larg = (pas * 0.8) / k;
        this.labels.forEach(function (l, i) {
          var base = 0;
          self.series.forEach(function (s, j) {
            var v = s.data[i]; if (v === null) return;
            var x = L + pas * i + pas * 0.1 + (self.type === "stacked" ? 0 : j * larg);
            var y0 = self.type === "stacked" ? y(base) : y(0), y1 = self.type === "stacked" ? y(base + Math.max(0, v)) : y(v);
            if (self.type === "stacked") base += Math.max(0, v);
            var rect = n("rect", { x: x.toFixed(1), y: Math.min(y0, y1).toFixed(1), width: Math.max(1, larg - 1).toFixed(1), height: Math.max(0.5, Math.abs(y1 - y0)).toFixed(1), fill: PIECES_COULEURS[j % 6], rx: 2 }, null, svg);
            n("title", {}, l + (s.nom ? " · " + s.nom : "") + " : " + piecesNombre(v, 2) + (self.unite ? " " + self.unite : ""), rect);
          });
        });
      } else {
        this.series.forEach(function (s, j) {
          var pts = []; s.data.forEach(function (v, i) { if (v !== null) pts.push([L + pas * (i + 0.5), y(v)]); });
          if (!pts.length) return;
          var d = pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join("");
          if (self.type === "area") n("path", { d: d + "L" + pts[pts.length - 1][0].toFixed(1) + " " + y(0).toFixed(1) + "L" + pts[0][0].toFixed(1) + " " + y(0).toFixed(1) + "Z", fill: PIECES_COULEURS[j % 6], "fill-opacity": 0.25 }, null, svg);
          n("path", { d: d, fill: "none", stroke: PIECES_COULEURS[j % 6], "stroke-width": 2 }, null, svg);
        });
      }
      if (this.series.length > 1 || this.unite) {
        var leg = el("div", "leg", c);
        this.series.forEach(function (s, j) { var sp = el("span", "", leg); el("i", "", sp).style.background = PIECES_COULEURS[j % 6]; sp.appendChild(document.createTextNode(s.nom)); });
        if (this.unite) el("span", "", leg, this.unite);
      }
    }
    resume() { return "graphique" + (this.titre ? " « " + this.titre + " »" : "") + " : " + this.series.map(function (s) { return s.nom; }).join(", ") + " sur " + this.labels.length + " valeurs"; }
  }
  if (!customElements.get("igor-piece-graphique-valeurs")) customElements.define("igor-piece-graphique-valeurs", IgorPieceGraphiqueValeurs);
