  // ----- la pièce « passages » (native) -----
  // donnees = {arret: {nom, sorte}, departs: [{mode, ligne, direction, min, retard?}]} : les prochains départs de
  // l'arrêt le plus proche de la maison (site/mur/passages.ts). Jamais de position : le nom de l'arrêt seulement.
  class IgorPiecePassages extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.donnees = {}; }
    setPiece(p, ctx) {
      this.donnees = p && p.donnees && typeof p.donnees === "object" ? p.donnees : {};
      this.ctx = ctx || this.ctx || {};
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
        ".vide { color: var(--p-dim); }",
        ".regle { display: flex; align-items: center; flex-wrap: wrap; gap: calc(8px * var(--p-z)); margin-bottom: calc(8px * var(--p-z)); font-size: calc(14px * var(--p-z)); color: var(--p-amber, #e2a94a); }",
        ".regle button { min-height: 64px; padding: 0 calc(14px * var(--p-z)); font-size: calc(14px * var(--p-z)); border: 1px solid var(--p-amber, #e2a94a); color: var(--p-amber, #e2a94a); background: transparent; box-shadow: none; }",
        ".etat { color: var(--p-dim); font-size: calc(13px * var(--p-z)); }"
      ].join("\n"));
      this.c = el("div", "", this.shadowRoot);
      this.dessiner();
    }
    dessiner() {
      var c = this.c, d = this.donnees, a = d.arret && typeof d.arret === "object" ? d.arret : null;
      c.replaceChildren();
      if (a) el("div", "arret", c, piecesTexte(a.nom, 60));
      // « Réglé sur la ligne J, vers Pontoise · Annuler » : ce que ce mur a demandé, et le retour d'un toucher.
      var rg = d.reglage && typeof d.reglage === "object" ? d.reglage : null;
      var ligne = rg && rg.ligne ? piecesTexte(rg.ligne, 12) : "", sens = rg && rg.sens ? piecesTexte(rg.sens, 40) : "";
      if (rg && (ligne || sens)) {
        var rl = el("div", "regle", c);
        el("span", "", rl, "Réglé sur " + (ligne ? "la ligne " + ligne : "") + (ligne && sens ? ", " : "") + (sens ? "vers " + sens : ""));
        if (rg.annulable) {
          var ann = el("button", "annuler", rl, "Annuler"); ann.type = "button";
          var self = this;
          ann.addEventListener("click", function () { self.annuler(ann, rl); });
        }
      }
      var l = Array.isArray(d.departs) ? d.departs.slice(0, 6) : [];
      if (!l.length) { el("div", "vide", c, "Aucun départ" + (ligne ? " de la ligne " + ligne : "") + (sens ? " vers " + sens : "") + " dans les 2 h."); return; }
      l.forEach(function (x) {
        if (!x || typeof x.min !== "number") return;
        var r = el("div", "d", c);
        el("span", "m", r, x.min <= 0 ? "à quai" : Math.round(x.min) + " min");
        el("span", "l", r, piecesTexte(x.ligne || x.mode || "—", 12));
        el("span", "", r, piecesTexte(x.direction, 60));
        if (typeof x.retard === "number" && x.retard > 0) el("span", "r", r, "+" + Math.round(x.retard) + " min");
      });
    }
    // « Annuler » : le site remet le réglage d'avant ; la pièce relit alors les départs de ce mur.
    annuler(bouton, ligne) {
      var ctx = this.ctx || {}, self = this;
      if (!ctx.annulerPassages) return;
      bouton.disabled = true;
      var etat = el("span", "etat", ligne, "");
      ctx.annulerPassages().then(function (ok) {
        if (!ok) { bouton.disabled = false; etat.textContent = "Rien à annuler."; return; }
        etat.textContent = "Réglage annulé.";
        if (!ctx.passages) return;
        ctx.passages().then(function (j) { if (j && typeof j === "object") { self.donnees = j; self.dessiner(); } }, function () { /* on garde la mention */ });
      }, function () { bouton.disabled = false; etat.textContent = "L'annulation n'est pas passée."; });
    }
    resume() {
      var d = this.donnees, a = d.arret || {}, x = (d.departs || [])[0];
      return "passages à « " + piecesTexte(a.nom, 60) + " »" + (x ? " : " + piecesTexte(x.ligne || x.mode, 12) + " dans " + x.min + " min" : "");
    }
  }
  if (!customElements.get("igor-piece-passages")) customElements.define("igor-piece-passages", IgorPiecePassages);
  piecesEnregistrer("passages", function (p, hass, ctx) { return piecesElement("igor-piece-passages", p, ctx); });
