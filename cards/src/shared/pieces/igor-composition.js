  // ===== <igor-composition> : une réponse d'Igor composée, dessinée hors de la toile (un fil du site…) =====
  // setComposition(composition, ctx) : la composition v1 (phrase, pièces, suite, question), chaque pièce dans
  // son cadre (étiquette native, composée ou question ; titre), ses boutons, puis les boutons de suite.
  // La phrase n'est pas redite (le texte de la réponse est déjà affiché par la page). ctx : pieces-boutons.js.
  var PIECES_COMPOSITION_CSS = [
    ":host { display: block; margin: calc(8px * var(--igor-zoom, 1)) 0; }",
    ".cadre { background: var(--t-card, #1b1a18); border: 1px solid var(--t-line, #2c2a27); border-radius: calc(14px * var(--igor-zoom, 1)); padding: calc(10px * var(--igor-zoom, 1)) calc(14px * var(--igor-zoom, 1)) calc(12px * var(--igor-zoom, 1)); margin-bottom: calc(10px * var(--igor-zoom, 1)); color: var(--t-fg, #ece7de); font-family: Barlow, Rubik, system-ui, sans-serif; }",
    ".tete { display: flex; align-items: center; gap: calc(8px * var(--igor-zoom, 1)); margin-bottom: calc(8px * var(--igor-zoom, 1)); }",
    ".badge { font-size: calc(11px * var(--igor-zoom, 1)); border: 1px solid currentColor; border-radius: 20px; padding: 1px calc(8px * var(--igor-zoom, 1)); color: #7fc79a; }",
    ".badge.composee { color: #4fc8bd; } .badge.question { color: #e2a94a; }",
    ".titre { font-size: calc(14px * var(--igor-zoom, 1)); color: var(--t-dim, #9a948a); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".cadre .p-boutons { margin-top: calc(10px * var(--igor-zoom, 1)); }",
    "igor-piece-carte { display: block; }"
  ].join("\n");
  var PIECES_LIBELLES = { native: "native", composee: "composée", question: "question" };
  class IgorComposition extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.noeuds = []; }
    setComposition(c, ctx) {
      this.composition = c && typeof c === "object" ? c : {};
      this.ctx = ctx || {};
      this.dessiner();
    }
    set hass(h) { this._hass = h; this.noeuds.forEach(function (n) { if (n.localName === "igor-piece-carte") { try { n.hass = h; } catch (e) { igorFault(n, e); } } }); }
    get hass() { return this._hass; }
    dessiner() {
      var r = this.shadowRoot, c = this.composition, ctx = this.ctx || {}, self = this;
      r.replaceChildren();
      this.noeuds = [];
      el("style", "", r, PIECES_COMPOSITION_CSS + "\n" + PIECES_BOUTONS_CSS);
      (Array.isArray(c.pieces) ? c.pieces : []).slice(0, 6).forEach(function (p) {
        if (!p || typeof p !== "object") return;
        var cadre = el("section", "cadre", r);
        cadre.dataset.type = piecesTexte(p.type, 30);
        var tete = el("div", "tete", cadre), sorte = piecesSorte(p);
        el("span", "badge " + sorte, tete, PIECES_LIBELLES[sorte]);
        el("span", "titre", tete, toileTitre(p));
        var node = fabriquerPiece(p, self._hass || null, ctx);
        cadre.appendChild(node);
        self.noeuds.push(node);
        piecesDessinerBoutons(cadre, p.boutons, piecesCtxDe(ctx, node), p);
      });
      piecesDessinerBoutons(r, c.suite, ctx, null);
    }
  }
  // Le contexte des boutons d'une pièce : « local » et les états d'après une action vont à la pièce elle-même.
  function piecesCtxDe(ctx, node) {
    return Object.assign({}, ctx, {
      local: function (cible) { if (typeof node.local === "function") node.local(cible); else if (ctx.local) ctx.local(cible); },
      etats: function (l) { if (typeof node.etats === "function") node.etats(l); if (ctx.etats) ctx.etats(l); }
    });
  }
  if (!customElements.get("igor-composition")) customElements.define("igor-composition", IgorComposition);
