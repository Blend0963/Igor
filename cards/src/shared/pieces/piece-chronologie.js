  // ----- la pièce « chronologie » (native) -----
  // donnees = {evenements: [{a: ms, titre, detail?}]} (30 au plus) : une frise verticale, par jour, dans l'ordre du temps.
  // L'heure et le jour sont ceux de l'écran (le fuseau de la maison).
  var CHRONO_CSS = [
    ".jour { margin: calc(10px * var(--p-z)) 0 calc(4px * var(--p-z)); color: var(--p-dim); font-size: calc(13px * var(--p-z)); text-transform: capitalize; letter-spacing: 0.02em; }",
    ".jour:first-child { margin-top: 0; }",
    ".ev { position: relative; display: flex; gap: calc(14px * var(--p-z)); align-items: flex-start; min-height: calc(36px * var(--p-z)); padding: calc(4px * var(--p-z)) 0 calc(4px * var(--p-z)) calc(18px * var(--p-z)); }",
    ".ev::before { content: ''; position: absolute; left: calc(4px * var(--p-z)); top: 0; bottom: 0; width: 2px; background: var(--p-line); }",
    ".ev::after { content: ''; position: absolute; left: 0; top: calc(11px * var(--p-z)); width: calc(10px * var(--p-z)); height: calc(10px * var(--p-z)); border-radius: 50%; background: var(--p-red); }",
    ".ev .h { flex: none; min-width: calc(56px * var(--p-z)); font-family: var(--p-num); font-variant-numeric: tabular-nums; color: var(--p-amber); }",
    ".ev .q { min-width: 0; }",
    ".ev .d { display: block; color: var(--p-dim); font-size: calc(13px * var(--p-z)); }",
    ".vide { color: var(--p-dim); }"
  ].join("\n");
  function chronoJour(a, maintenant) {
    var d = new Date(a), m = new Date(maintenant);
    var j = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    var ecart = Math.round((j(d) - j(m)) / 86400000);
    if (ecart === 0) return "aujourd'hui";
    if (ecart === 1) return "demain";
    if (ecart === -1) return "hier";
    return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  }
  class IgorPieceChronologie extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.donnees = {}; }
    setPiece(p) {
      this.donnees = p && p.donnees && typeof p.donnees === "object" ? p.donnees : {};
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + CHRONO_CSS);
      this.c = el("div", "", this.shadowRoot);
      this.dessiner();
    }
    evenements() {
      return (Array.isArray(this.donnees.evenements) ? this.donnees.evenements : []).slice(0, 30)
        .filter(function (e) { return e && typeof e === "object" && typeof e.a === "number" && isFinite(e.a) && e.titre; })
        .sort(function (x, y) { return x.a - y.a; });
    }
    dessiner() {
      var c = this.c, l = this.evenements(), jour = "", now = Date.now();
      c.replaceChildren();
      if (!l.length) { el("div", "vide", c, "Rien à montrer pour le moment."); return; }
      l.forEach(function (e) {
        var j = chronoJour(e.a, now);
        if (j !== jour) { jour = j; el("div", "jour", c, j); }
        var r = el("div", "ev", c);
        el("span", "h", r, new Date(e.a).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }));
        var q = el("span", "q", r, piecesTexte(e.titre, 60));
        if (e.detail) el("span", "d", q, piecesTexte(e.detail, 120));
      });
    }
    resume() {
      var l = this.evenements(), x = l[0];
      return "chronologie : " + l.length + " événement" + (l.length > 1 ? "s" : "") + (x ? ", le premier « " + piecesTexte(x.titre, 60) + " »" : "");
    }
  }
  if (!customElements.get("igor-piece-chronologie")) customElements.define("igor-piece-chronologie", IgorPieceChronologie);
  piecesEnregistrer("chronologie", function (p) { return piecesElement("igor-piece-chronologie", p); });
