  // ----- le repli : une pièce que cet écran ne sait pas (encore) dessiner -----
  // « Cette pièce n'existe pas encore ici », avec son titre s'il y en a un : rien de la pièce n'est interprété.
  class IgorPieceAbsente extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); }
    setPiece(p) {
      this.type = piecesTexte(p && p.type, 30);
      this.titre = piecesTexte(p && p.titre, 60);
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n.t { color: var(--p-dim); }");
      this.c = el("div", "t", this.shadowRoot);
      this.dessiner();
    }
    dessiner() { this.c.textContent = "Cette pièce n'existe pas encore ici" + (this.titre ? " (« " + this.titre + " »)." : "."); }
    resume() { return (this.type || "pièce") + " (pas dessinée ici)"; }
  }
  if (!customElements.get("igor-piece-absente")) customElements.define("igor-piece-absente", IgorPieceAbsente);
