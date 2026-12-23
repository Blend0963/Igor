  // ----- la pièce « mosaïque » (native) -----
  // donnees = {tuiles: [{id, nom, etat, mesure?: {libelle, valeur 0..1}, jeton?}]} (40 au plus) : une tuile par
  // machine. La couleur dit l'état (allumé : l'accent d'Igor ; éteint : gris ; muet : ambre) ; la mesure est une
  // barre fine. Une tuile qui porte un jeton se touche : ctx.ouvrirFiche(jeton) ouvre sa fiche (jamais une commande).
  var MOSAIQUE_CSS = [
    ".grille { display: grid; grid-template-columns: repeat(auto-fill, minmax(calc(150px * var(--p-z)), 1fr)); gap: calc(8px * var(--p-z)); width: 100%; }",
    ".tuile { display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: calc(4px * var(--p-z)); min-width: 0; min-height: calc(40px * var(--p-z)); padding: calc(8px * var(--p-z)) calc(12px * var(--p-z));",
    "  text-align: left; " + PIECES_BOUTON + " border: 1px solid var(--p-line); border-radius: calc(12px * var(--p-z)); font: inherit; color: var(--p-fg); }",
    "div.tuile { cursor: default; }",
    ".tuile .t { display: flex; align-items: center; gap: calc(8px * var(--p-z)); min-width: 0; max-width: 100%; font-size: calc(14px * var(--p-z)); }",
    ".tuile .nom { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".tuile .pastille { flex: none; width: calc(10px * var(--p-z)); height: calc(10px * var(--p-z)); border-radius: 50%; background: var(--p-line); }",
    ".tuile[data-etat=allume] .pastille { background: var(--p-red); }",
    ".tuile[data-etat=eteint] .pastille { background: var(--p-mute); } .tuile[data-etat=eteint] .nom { color: var(--p-dim); }",
    ".tuile[data-etat=muet] .pastille { background: var(--p-amber); } .tuile[data-etat=muet] { border-color: var(--p-amber); }",
    ".mesure { display: block; width: 100%; font-size: calc(11px * var(--p-z)); color: var(--p-dim); }",
    ".mesure b { display: block; font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".mesure span { display: block; height: calc(4px * var(--p-z)); margin-top: calc(2px * var(--p-z)); " + PIECES_MATIERE.creuxFin + " border-radius: 2px; overflow: hidden; }",
    ".mesure i { display: block; height: 100%; background: var(--p-fg); border-radius: 2px; }",
    ".tuile[data-etat=allume] .mesure i { background: var(--p-red); }",
    ".vide { color: var(--p-dim); }"
  ].join("\n");
  class IgorPieceMosaique extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.donnees = {}; this.ctx = {}; }
    setPiece(p, ctx) {
      this.donnees = p && p.donnees && typeof p.donnees === "object" ? p.donnees : {};
      this.ctx = ctx || {};
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + MOSAIQUE_CSS);
      this.c = el("div", "", this.shadowRoot);
      this.dessiner();
    }
    tuiles() { return (Array.isArray(this.donnees.tuiles) ? this.donnees.tuiles : []).slice(0, 40).filter(function (t) { return t && typeof t === "object"; }); }
    dessiner() {
      var c = this.c, l = this.tuiles(), ctx = this.ctx;
      c.replaceChildren();
      if (!l.length) { el("div", "vide", c, "Rien à montrer pour le moment."); return; }
      var grille = el("div", "grille", c);
      l.forEach(function (t) {
        var jeton = typeof t.jeton === "string" && t.jeton ? t.jeton : "";
        var n = el(jeton ? "button" : "div", "tuile", grille);
        n.dataset.etat = ["allume", "eteint", "muet"].indexOf(t.etat) >= 0 ? t.etat : "inconnu";
        var tete = el("span", "t", n);
        el("i", "pastille", tete);
        el("span", "nom", tete, piecesTexte(t.nom, 60));
        var m = t.mesure && typeof t.mesure === "object" && typeof t.mesure.valeur === "number" && isFinite(t.mesure.valeur) ? t.mesure : null;
        if (m) {
          var mes = el("span", "mesure", n);
          if (m.libelle) el("b", "", mes, piecesTexte(m.libelle, 40));
          var barre = el("span", "", mes), r = el("i", "", barre);
          r.style.width = Math.round(Math.max(0, Math.min(1, m.valeur)) * 100) + "%";
        }
        if (jeton) {
          n.type = "button";
          if (typeof ctx.ouvrirFiche !== "function") n.disabled = true;
          n.addEventListener("click", function () { if (typeof ctx.ouvrirFiche === "function") ctx.ouvrirFiche(jeton); });
        }
      });
    }
    resume() {
      var l = this.tuiles(), eteintes = l.filter(function (t) { return t.etat === "eteint"; }).length;
      return "home lab : " + l.length + " machine" + (l.length > 1 ? "s" : "") + (eteintes ? ", dont " + eteintes + " éteinte" + (eteintes > 1 ? "s" : "") : "");
    }
  }
  if (!customElements.get("igor-piece-mosaique")) customElements.define("igor-piece-mosaique", IgorPieceMosaique);
  piecesEnregistrer("mosaique", function (p, hass, ctx) { return piecesElement("igor-piece-mosaique", p, ctx); });
