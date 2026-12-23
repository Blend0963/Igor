  // ----- la pièce « formulaire » (composée) -----
  // ref = {titre?, champs: [{nom, libelle, genre: choix | nombre | tuiles, options?, min?, max?, pas?, valeur?}] ≤ 4,
  // action?}. Le bouton envoie les valeurs comme le message suivant de la personne (ctx.envoyer), en
  // une phrase lisible : « Chauffage : Température 20,5 ; Pièce Salon ». Rien ne part sans ce bouton.
  class IgorPieceFormulaire extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.ctx = {}; this.valeurs = {}; }
    setPiece(p, ctx) {
      this.piece = p || {};
      this.ctx = ctx || {};
      var r = this.piece.ref && typeof this.piece.ref === "object" ? this.piece.ref : this.piece;
      this.titre = piecesTexte(r.titre, 60);
      this.action = piecesTexte(r.action, 30) || "Envoyer";
      this.valeurs = {};
      this.champs = (Array.isArray(r.champs) ? r.champs : []).slice(0, 4).filter(function (c) { return c && typeof c === "object"; }).map((c) => {
        var ch = { nom: piecesTexte(c.nom, 30), libelle: piecesTexte(c.libelle, 40), genre: c.genre,
          options: (Array.isArray(c.options) ? c.options : []).slice(0, 8).map(function (o) { return piecesTexte(o, 40); }),
          min: typeof c.min === "number" ? c.min : 0, max: typeof c.max === "number" ? c.max : 100, pas: typeof c.pas === "number" && c.pas > 0 ? c.pas : 1 };
        var v = c.valeur;
        if (ch.genre === "nombre") v = typeof v === "number" ? Math.min(ch.max, Math.max(ch.min, v)) : ch.min;
        else v = ch.options.indexOf(piecesTexte(v, 40)) >= 0 ? piecesTexte(v, 40) : (ch.options[0] || "");
        this.valeurs[ch.nom] = v;
        return ch;
      });
      this.envoye = false;
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + [
        ".champ { margin-bottom: calc(12px * var(--p-z)); }",
        ".lib { color: var(--p-dim); font-size: calc(13px * var(--p-z)); margin-bottom: calc(4px * var(--p-z)); }",
        ".opts { display: flex; flex-wrap: wrap; gap: calc(6px * var(--p-z)); }",
        ".opts button.choisi { --c: var(--p-c-sarcelle); " + PIECES_MATIERE.actif + " }",
        ".tuiles button { min-width: calc(72px * var(--p-z)); min-height: calc(56px * var(--p-z)); }",
        ".nombre { display: flex; align-items: center; gap: calc(10px * var(--p-z)); }",
        ".nombre .v { min-width: calc(64px * var(--p-z)); text-align: center; font-family: var(--p-num); font-size: calc(22px * var(--p-z)); }",
        "button.envoyer { font-weight: 500; " + PIECES_MATIERE.principal + " }",
        ".note { color: var(--p-dim); font-size: calc(13px * var(--p-z)); margin-left: calc(8px * var(--p-z)); }"
      ].join("\n"));
      this.c = el("div", "", this.shadowRoot);
      this.dessiner();
    }
    phrase() {
      var parts = this.champs.map((ch) => (ch.libelle || ch.nom) + " " + (ch.genre === "nombre" ? piecesNombre(this.valeurs[ch.nom], 2) : this.valeurs[ch.nom]));
      return ((this.titre ? this.titre + " : " : "") + parts.join(" ; ")).slice(0, 500);
    }
    dessiner() {
      var c = this.c, self = this;
      c.replaceChildren();
      this.champs.forEach(function (ch) {
        var w = el("div", "champ", c);
        el("div", "lib", w, ch.libelle || ch.nom);
        if (ch.genre === "nombre") {
          var n = el("div", "nombre", w);
          var moins = el("button", "", n, "−"); moins.type = "button";
          el("span", "v", n, piecesNombre(self.valeurs[ch.nom], 2));
          var plus = el("button", "", n, "+"); plus.type = "button";
          var pas = function (s) { var v = Math.round((self.valeurs[ch.nom] + s * ch.pas) * 1000) / 1000; self.valeurs[ch.nom] = Math.min(ch.max, Math.max(ch.min, v)); self.dessiner(); };
          moins.addEventListener("click", function () { pas(-1); });
          plus.addEventListener("click", function () { pas(1); });
          moins.disabled = plus.disabled = self.envoye;
        } else {
          var o = el("div", "opts" + (ch.genre === "tuiles" ? " tuiles" : ""), w);
          ch.options.forEach(function (op) {
            var b = el("button", self.valeurs[ch.nom] === op ? "choisi" : "", o, op); b.type = "button";
            b.disabled = self.envoye;
            b.addEventListener("click", function () { self.valeurs[ch.nom] = op; self.dessiner(); });
          });
        }
      });
      var e = el("button", "envoyer", c, this.action); e.type = "button";
      e.disabled = this.envoye || !this.ctx.envoyer || !this.champs.length;
      e.addEventListener("click", function () { if (self.envoye || !self.ctx.envoyer) return; self.envoye = true; self.ctx.envoyer(self.phrase()); self.dessiner(); });
      if (this.envoye) el("span", "note", c, "Envoyé.");
    }
    resume() { return "formulaire" + (this.titre ? " « " + this.titre + " »" : "") + " : " + this.phrase(); }
  }
  if (!customElements.get("igor-piece-formulaire")) customElements.define("igor-piece-formulaire", IgorPieceFormulaire);
