  // ----- la pièce « explorer » du mur (native) -----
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
        ".apercu { height: calc(150px * var(--p-z)); border-radius: calc(12px * var(--p-z)); background: radial-gradient(circle at 50% 50%, #2a2724 0 8%, transparent 9%), repeating-linear-gradient(35deg, #1f1d1b 0 18px, #23211f 18px 36px); display: grid; place-items: center; }",
        ".apercu i { width: calc(22px * var(--p-z)); height: calc(22px * var(--p-z)); border-radius: 50%; background: var(--p-red, #e5534b); box-shadow: 0 0 0 calc(8px * var(--p-z)) rgba(229,83,75,0.25); }",
        ".t { color: var(--p-dim); font-size: calc(14px * var(--p-z)); margin: calc(8px * var(--p-z)) 0; }",
        "button { min-height: 64px; padding: 0 calc(16px * var(--p-z)); font-size: calc(16px * var(--p-z)); border-radius: calc(10px * var(--p-z)); background: var(--p-bg2); color: var(--p-fg); border: 0; }"
      ].join("\n"));
      this.c = el("div", "", this.shadowRoot);
      this.dessiner();
    }
    dessiner() {
      var c = this.c, ctx = this.ctx;
      c.replaceChildren();
      var a = el("div", "apercu", c); el("i", "", a);
      el("div", "t", c, this.donnees.maison ? "Autour de la maison" : "Carte");
      var b = el("button", "", c, "Ouvrir la carte"); b.type = "button";
      if (!ctx.ouvrir) b.disabled = true;
      b.addEventListener("click", function () { if (ctx.ouvrir) ctx.ouvrir({ ecran: "explorer" }); });
    }
    resume() { return "carte" + (this.donnees.maison ? " autour de la maison" : ""); }
  }
  if (!customElements.get("igor-piece-explorer")) customElements.define("igor-piece-explorer", IgorPieceExplorer);
  piecesEnregistrer("explorer", function (p, hass, ctx) { return piecesElement("igor-piece-explorer", p, ctx); });
