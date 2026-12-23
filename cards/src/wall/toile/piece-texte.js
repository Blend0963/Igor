  // ----- la pièce « texte » de la toile -----
  // Un texte d'Igor (au plus 1 500 caractères), rendu en Markdown (tableaux, gras, listes, titres : mdrRendre,
  // shared/markdown-dom.js) en nœuds DOM : un balisage HTML venu du modèle s'affiche comme du texte, il n'est jamais interprété.
  class IgorPieceTexte extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.titre = ""; this.corps = ""; }
    setPiece(p) {
      this.titre = String((p && p.titre) || "").slice(0, 120);
      this.corps = String((p && p.corps) || "").slice(0, 1500);
      if (this.c) mdrRendre(this.c, this.corps);
    }
    connectedCallback() {
      toilePlatHorsMur(this);
      if (this.c) return;
      el("style", "", this.shadowRoot, TOILE_VARS + "\n" + TOILE_PLAT_CSS + "\n" + [
        ":host { display: flex; flex-direction: column; min-height: 0; height: 100%; }",
        ".defile { flex: 1; min-height: 0; overflow: auto; touch-action: pan-y; overscroll-behavior: contain; font-size: 30px; line-height: 1.45; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }",
        MDR_CSS(".defile")
      ].join("\n"));
      this.c = mdrRendre(el("div", "defile", this.shadowRoot), this.corps);
    }
    resume() { return "texte" + (this.titre ? " « " + this.titre + " »" : "") + " : " + this.corps.replace(/\s+/g, " ").slice(0, 160); }
  }
  if (!customElements.get("igor-piece-texte")) customElements.define("igor-piece-texte", IgorPieceTexte);
