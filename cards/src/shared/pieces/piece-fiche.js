  // ----- la pièce « fiche » (native) -----
  // ref = {jeton} (le jeton de fiche, 10 min, lié à ce mur) ; donnees = {titre, etat?, lignes: [{libelle, valeur}] (12 au
  // plus), boutons: [{libelle, jeton, lourd?}] (3 au plus)}, lues par GET /toile/fiche?ref=<jeton>. Les boutons sont des
  // jetons opaques de 2 min : ils passent par POST ctx.agir comme ceux des autres pièces (une action lourde demande un
  // second toucher). Un jeton de plus de 2 min : la fiche est relue AVANT d'agir, puis l'action part avec le jeton frais
  // (le même libellé) ; si le bouton a disparu, la fiche est redessinée sans rien faire.
  var FICHE_VIE_MS = 120000;
  var FICHE_CSS = [
    ".tete { display: flex; align-items: center; gap: calc(12px * var(--p-z)); flex-wrap: wrap; margin-bottom: calc(6px * var(--p-z)); }",
    ".titre { font-size: calc(20px * var(--p-z)); font-weight: 600; min-width: 0; overflow-wrap: anywhere; }",
    ".etat { padding: calc(2px * var(--p-z)) calc(12px * var(--p-z)); border-radius: calc(14px * var(--p-z)); background: var(--p-bg2); border: 1px solid var(--p-line); font-size: calc(14px * var(--p-z)); }",
    ".ligne { display: flex; justify-content: space-between; gap: calc(14px * var(--p-z)); padding: calc(5px * var(--p-z)) 0; border-bottom: 1px solid var(--p-line); font-size: calc(15px * var(--p-z)); }",
    ".ligne:last-of-type { border-bottom: 0; }",
    ".ligne .l { color: var(--p-dim); min-width: 0; } .ligne .v { text-align: right; min-width: 0; overflow-wrap: anywhere; font-family: var(--p-num); }",
    ".p-boutons { margin-top: calc(10px * var(--p-z)); }",
    ".p-confirmer { display: inline-flex; align-items: center; gap: calc(10px * var(--p-z)); flex-wrap: wrap; }",
    ".p-confirmer button { min-height: calc(32px * var(--p-z)); }",
    ".vide { color: var(--p-dim); }"
  ].join("\n");
  class IgorPieceFiche extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.piece = {}; this.ctx = {}; this.lu = Date.now(); }
    setPiece(p, ctx) {
      this.piece = p && typeof p === "object" ? p : {};
      this.ctx = ctx || this.ctx || {};
      this.lu = Date.now();
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + PIECES_BOUTONS_CSS.replace(/var\(--igor-zoom, 1\)/g, "var(--p-z)") + "\n" + FICHE_CSS);
      this.c = el("div", "", this.shadowRoot);
      this.dessiner();
    }
    get donnees() { return this.piece.donnees && typeof this.piece.donnees === "object" ? this.piece.donnees : {}; }
    lignes() {
      return (Array.isArray(this.donnees.lignes) ? this.donnees.lignes : []).slice(0, 12).filter(function (x) { return x && typeof x === "object" && x.libelle; });
    }
    boutons() {
      return (Array.isArray(this.donnees.boutons) ? this.donnees.boutons : []).slice(0, 3)
        .filter(function (b) { return b && typeof b === "object" && b.libelle && typeof b.jeton === "string" && b.jeton; });
    }
    dessiner() {
      var c = this.c, d = this.donnees, self = this;
      c.replaceChildren();
      var tete = el("div", "tete", c);
      el("span", "titre", tete, piecesTexte(d.titre || this.piece.titre || "Fiche", 60));
      if (d.etat) el("span", "etat", tete, piecesTexte(d.etat, 60));
      this.lignes().forEach(function (x) {
        var r = el("div", "ligne", c);
        el("span", "l", r, piecesTexte(x.libelle, 40));
        el("span", "v", r, piecesTexte(x.valeur, 80));
      });
      var bs = this.boutons();
      if (!bs.length) return;
      var ligne = el("div", "p-boutons", c), etat = el("span", "p-etat", null);
      bs.forEach(function (b) {
        var n = el("button", "action" + (b.lourd ? " lourd" : ""), ligne, piecesTexte(b.libelle, 40));
        n.type = "button";
        n.addEventListener("click", function () { self.agir(b, ligne, etat, n); });
      });
      ligne.appendChild(etat);
    }
    // L'adresse de la fiche : donnée par le contexte, sinon déduite de celle des actions (même porte, /pieces/agir).
    adresse() {
      var ref = this.piece.ref && typeof this.piece.ref.jeton === "string" ? this.piece.ref.jeton : "";
      if (!ref) return "";
      if (typeof this.ctx.fiche === "function") return this.ctx.fiche(ref);
      if (typeof this.ctx.agir === "string" && /\/pieces\/agir$/.test(this.ctx.agir)) return this.ctx.agir.replace(/\/pieces\/agir$/, "/toile/fiche?ref=") + encodeURIComponent(ref);
      return "";
    }
    perimee() {
      var j = this.piece.vit_jusqua;
      return Date.now() - this.lu > FICHE_VIE_MS || (typeof j === "number" && Date.now() > j);
    }
    // Relit la fiche (les jetons de ses boutons sont neufs) : rend une promesse de vrai si c'est fait.
    relire() {
      var url = this.adresse();
      if (!url) return Promise.resolve(false);
      return piecesDemander(url).then((r) => {
        if (r.status === 200 && r.corps && r.corps.piece && r.corps.piece.type === "fiche") { this.setPiece(r.corps.piece, this.ctx); return true; }
        return false;
      });
    }
    agir(b, ligne, etat, n) {
      var self = this, libelle = b.libelle;
      n.disabled = true;
      var pret = this.perimee() ? this.relire().then(function (ok) {
        if (!ok) { etat.textContent = "Cette fiche n'est plus valable."; etat.className = "p-etat err"; return null; }
        // La fiche a été redessinée : le bouton du même nom porte maintenant un jeton frais.
        var neuf = self.boutons().filter(function (x) { return x.libelle === libelle; })[0];
        if (!neuf) { var e2 = self.c.querySelector(".p-etat"); if (e2) { e2.textContent = "La fiche a changé : touchez de nouveau."; e2.className = "p-etat err"; } return null; }
        return { jeton: neuf.jeton, ligne: self.c.querySelector(".p-boutons"), etat: self.c.querySelector(".p-etat") };
      }) : Promise.resolve({ jeton: b.jeton, ligne: ligne, etat: etat });
      pret.then(function (x) {
        if (!x) { n.disabled = false; return; }
        var ctx = Object.assign({}, self.ctx);
        return piecesAgir(ctx, x.jeton, x.ligne, x.etat, false).then(function (ok) {
          n.disabled = false;
          // Une action faite : l'état de la fiche a changé, on la relit (le message reste dit sous les boutons).
          if (ok) { var m = x.etat.textContent; self.relire().then(function (re) { if (re) { var e3 = self.c.querySelector(".p-etat"); if (e3) e3.textContent = m; } }); }
        });
      });
    }
    resume() {
      var d = this.donnees;
      return "fiche « " + piecesTexte(d.titre || this.piece.titre || "", 60) + " »" + (d.etat ? " : " + piecesTexte(d.etat, 60) : "") + ", " + this.lignes().length + " ligne" + (this.lignes().length > 1 ? "s" : "");
    }
  }
  if (!customElements.get("igor-piece-fiche")) customElements.define("igor-piece-fiche", IgorPieceFiche);
  piecesEnregistrer("fiche", function (p, hass, ctx) { return piecesElement("igor-piece-fiche", p, ctx); });
