  // ----- la pièce « passages » (native) -----
  // donnees = {arret: {nom, sorte}, departs: [{mode, ligne, direction, min, retard?}]} : les prochains départs de
  // l'arrêt le plus proche de la maison (site/mur/passages.ts). Jamais de position : le nom de l'arrêt seulement.
  class IgorPiecePassages extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.donnees = {}; }
    setPiece(p) {
      this.donnees = p && p.donnees && typeof p.donnees === "object" ? p.donnees : {};
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + [
        ".arret { color: var(--p-dim); font-size: calc(14px * var(--p-z)); margin-bottom: calc(8px * var(--p-z)); }",
        ".d { display: flex; align-items: center; gap: calc(12px * var(--p-z)); padding: calc(5px * var(--p-z)) 0; font-size: calc(17px * var(--p-z)); }",
        ".d .m { font-family: var(--p-num); min-width: calc(64px * var(--p-z)); color: var(--p-amber, #e2a94a); }",
        ".d .l { min-width: calc(44px * var(--p-z)); text-align: center; background: var(--p-bg2); border-radius: calc(8px * var(--p-z)); padding: 0 calc(6px * var(--p-z)); }",
        ".d .r { color: var(--p-red, #e5534b); font-size: calc(13px * var(--p-z)); }",
        ".vide { color: var(--p-dim); }"
      ].join("\n"));
      this.c = el("div", "", this.shadowRoot);
      this.dessiner();
    }
    dessiner() {
      var c = this.c, d = this.donnees, a = d.arret && typeof d.arret === "object" ? d.arret : null;
      c.replaceChildren();
      if (a) el("div", "arret", c, piecesTexte(a.nom, 60));
      var l = Array.isArray(d.departs) ? d.departs.slice(0, 6) : [];
      if (!l.length) { el("div", "vide", c, "Aucun départ dans les 2 h."); return; }
      l.forEach(function (x) {
        if (!x || typeof x.min !== "number") return;
        var r = el("div", "d", c);
        el("span", "m", r, x.min <= 0 ? "à quai" : Math.round(x.min) + " min");
        el("span", "l", r, piecesTexte(x.ligne || x.mode || "—", 12));
        el("span", "", r, piecesTexte(x.direction, 60));
        if (typeof x.retard === "number" && x.retard > 0) el("span", "r", r, "+" + Math.round(x.retard) + " min");
      });
    }
    resume() {
      var d = this.donnees, a = d.arret || {}, x = (d.departs || [])[0];
      return "passages à « " + piecesTexte(a.nom, 60) + " »" + (x ? " : " + piecesTexte(x.ligne || x.mode, 12) + " dans " + x.min + " min" : "");
    }
  }
  if (!customElements.get("igor-piece-passages")) customElements.define("igor-piece-passages", IgorPiecePassages);
  piecesEnregistrer("passages", function (p) { return piecesElement("igor-piece-passages", p); });
