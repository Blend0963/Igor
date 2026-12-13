  // ----- la pièce « recette » (composée) -----
  // ref = {titre?, etapes: [texte ≤ 300]} : les étapes numérotées, en texte ; elles défilent au doigt.
  class IgorPieceRecette extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.etapes = []; }
    setPiece(p) {
      var r = p && p.ref && typeof p.ref === "object" ? p.ref : (p || {});
      this.titre = piecesTexte(r.titre, 60);
      this.etapes = (Array.isArray(r.etapes) ? r.etapes : []).slice(0, 30).map(function (e) { return piecesTexte(e, 300); }).filter(Boolean);
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + [
        ":host { min-height: 0; overflow: auto; touch-action: pan-y; }",
        "ol { margin: 0; padding-left: calc(22px * var(--p-z)); }",
        "li { margin-bottom: calc(8px * var(--p-z)); overflow-wrap: anywhere; }",
        "li::marker { color: var(--p-turq); font-family: var(--p-num); }"
      ].join("\n"));
      this.c = el("ol", "defile", this.shadowRoot);
      this.dessiner();
    }
    dessiner() { var c = this.c; c.replaceChildren(); this.etapes.forEach(function (e) { el("li", "", c, e); }); }
    resume() { return "recette" + (this.titre ? " « " + this.titre + " »" : "") + " : " + this.etapes.length + " étapes"; }
  }
  if (!customElements.get("igor-piece-recette")) customElements.define("igor-piece-recette", IgorPieceRecette);
