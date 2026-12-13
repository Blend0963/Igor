  // ----- la pièce « question » (sorte question, étiquette ambre) -----
  // ref = {question, choix: [{texte, detail?}] 2..6, multiple?}. Toucher un choix envoie son texte comme le
  // message suivant (ctx.envoyer) : le serveur reconnaît la réponse à sa question (1 min). Plusieurs choix :
  // on coche, puis « Répondre » envoie « a, b ». Après vit_jusqua, ou une fois répondue, la question se fige.
  class IgorPieceQuestion extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.ctx = {}; this.choisis = []; this.fige = false; }
    setPiece(p, ctx) {
      this.piece = p || {};
      this.ctx = ctx || {};
      var r = this.piece.ref && typeof this.piece.ref === "object" ? this.piece.ref : this.piece;
      this.question = piecesTexte(r.question, 200);
      this.choix = (Array.isArray(r.choix) ? r.choix : []).slice(0, 6).map(function (c) {
        return c && typeof c === "object" ? { texte: piecesTexte(c.texte, 80), detail: piecesTexte(c.detail, 120) } : { texte: piecesTexte(c, 80), detail: "" };
      }).filter(function (c) { return c.texte; });
      this.multiple = !!r.multiple;
      this.jusqua = typeof this.piece.vit_jusqua === "number" ? this.piece.vit_jusqua : 0;
      this.choisis = []; this.fige = false;
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + [
        ".q { font-size: calc(17px * var(--p-z)); margin-bottom: calc(10px * var(--p-z)); }",
        ".choix { display: flex; flex-direction: column; gap: calc(8px * var(--p-z)); }",
        ".choix button { text-align: left; min-height: calc(44px * var(--p-z)); border: 1px solid var(--p-line); padding: calc(6px * var(--p-z)) calc(14px * var(--p-z)); }",
        ".choix button.coche { border-color: var(--p-amber); color: var(--p-amber); }",
        ".choix button small { display: block; color: var(--p-dim); font-size: calc(12px * var(--p-z)); }",
        ".bas { margin-top: calc(10px * var(--p-z)); display: flex; gap: calc(10px * var(--p-z)); align-items: center; }",
        ".repondre { background: var(--p-amber); color: #1b1a18; }",
        ".note { color: var(--p-dim); font-size: calc(13px * var(--p-z)); }"
      ].join("\n"));
      this.c = el("div", "", this.shadowRoot);
      this.dessiner();
    }
    perimee() { return !!(this.jusqua && Date.now() > this.jusqua); }
    repondre(texte) {
      if (this.fige || !texte) return;
      if (this.perimee()) { this.fige = true; this.dessiner(); return; }
      this.fige = true; this.reponse = texte;
      this.dessiner();
      if (this.ctx.envoyer) this.ctx.envoyer(texte);
    }
    dessiner() {
      var c = this.c, self = this;
      c.replaceChildren();
      if (this.question) el("div", "q", c, this.question);
      var box = el("div", "choix", c);
      var ferme = this.fige || this.perimee() || !this.ctx.envoyer;
      this.choix.forEach(function (ch) {
        var b = el("button", self.choisis.indexOf(ch.texte) >= 0 || self.reponse === ch.texte ? "coche" : "", box);
        b.type = "button";
        b.appendChild(document.createTextNode(ch.texte));
        if (ch.detail) el("small", "", b, ch.detail);
        b.disabled = ferme;
        b.addEventListener("click", function () {
          if (!self.multiple) { self.repondre(ch.texte); return; }
          var i = self.choisis.indexOf(ch.texte);
          if (i >= 0) self.choisis.splice(i, 1); else self.choisis.push(ch.texte);
          self.dessiner();
        });
      });
      var bas = el("div", "bas", c);
      if (this.multiple && !this.fige) {
        var r = el("button", "repondre", bas, "Répondre"); r.type = "button";
        r.disabled = ferme || !this.choisis.length;
        r.addEventListener("click", function () { self.repondre(self.choisis.join(", ")); });
      }
      if (this.fige && this.reponse) el("span", "note", bas, "Réponse envoyée.");
      else if (this.perimee()) el("span", "note", bas, "La question a expiré.");
    }
    resume() { return "question : " + this.question + " (" + this.choix.map(function (c) { return c.texte; }).join(", ") + ")"; }
  }
  if (!customElements.get("igor-piece-question")) customElements.define("igor-piece-question", IgorPieceQuestion);
