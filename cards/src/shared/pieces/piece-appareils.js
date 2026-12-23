  // ----- les pièces « appareils » et « commandes » (natives) -----
  // appareils : donnees = {appareils: [{entite, nom, etat, domaine, jeton?}]} (ceux que l'écran lit, 12 au plus).
  //   Un appareil qui a un jeton se touche : POST ctx.agir {jeton} (basculer, répétable) ; l'état revient.
  // commandes : donnees = {lignes: [{entite, nom, service, avant?, apres?, ok}]} : ce qu'Igor vient de faire ;
  //   son bouton « Annuler » (30 s) est un bouton ⚡ de la pièce, dessiné par le cadre.
  var PIECES_ETATS = { on: "allumé", off: "éteint", open: "ouvert", closed: "fermé", locked: "verrouillé", unlocked: "déverrouillé",
    playing: "en lecture", paused: "en pause", idle: "en attente", unavailable: "indisponible", unknown: "inconnu", heat: "chauffe", cool: "refroidit", home: "présent", not_home: "absent" };
  function piecesEtat(e) { e = piecesTexte(e, 40); return PIECES_ETATS[e] || e; }
  var PIECES_LISTE_CSS = [
    ".l { display: flex; align-items: center; gap: calc(10px * var(--p-z)); min-height: calc(44px * var(--p-z)); padding: calc(4px * var(--p-z)) 0; border-bottom: 1px solid var(--p-line); }",
    ".l:last-child { border-bottom: 0; }",
    ".l .nom { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".l .et { color: var(--p-dim); font-size: calc(13px * var(--p-z)); }",
    ".l .on { color: var(--p-green); }",
    ".l .ko { color: var(--p-amber); }",
    ".l button { min-width: calc(88px * var(--p-z)); }",
    ".l button.allume { --c: var(--p-c-vert); " + PIECES_MATIERE.actif + " }",
    ".msg { color: var(--p-dim); font-size: calc(12px * var(--p-z)); min-height: 1em; }",
    ".msg.err { color: var(--p-amber); }"
  ].join("\n");
  class IgorPieceAppareils extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.ctx = {}; this.liste = []; }
    setPiece(p, ctx) {
      this.piece = p || {};
      this.ctx = ctx || {};
      var d = this.piece.donnees && typeof this.piece.donnees === "object" ? this.piece.donnees : {};
      this.liste = (Array.isArray(d.appareils) ? d.appareils : []).slice(0, 12).filter(function (a) { return a && typeof a === "object"; }).map(function (a) {
        return { entite: piecesTexte(a.entite, 120), nom: piecesTexte(a.nom || a.entite, 60), etat: piecesTexte(a.etat, 40), jeton: typeof a.jeton === "string" ? a.jeton : "" };
      });
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + PIECES_LISTE_CSS);
      this.c = el("div", "", this.shadowRoot);
      this.msg = el("div", "msg", this.shadowRoot);
      this.dessiner();
    }
    // Les états relus après une action (la réponse de /pieces/agir, ou un autre bouton).
    etats(liste) {
      var change = false;
      (Array.isArray(liste) ? liste : []).forEach((e) => {
        this.liste.forEach(function (a) { if (e && a.entite === e.entite) { a.etat = piecesTexte(e.etat, 40); change = true; } });
      });
      if (change && this.c) this.dessiner();
    }
    toucher(a, b) {
      var ctx = Object.assign({}, this.ctx, { etats: (l) => { this.etats(l); if (this.ctx.etats) this.ctx.etats(l); } });
      b.disabled = true;
      piecesAgir(ctx, a.jeton, this.msg, this.msg, false).then(function () { b.disabled = false; });
    }
    dessiner() {
      var c = this.c, self = this;
      c.replaceChildren();
      if (!this.liste.length) { el("div", "et", c, "Aucun appareil à montrer."); return; }
      this.liste.forEach(function (a) {
        var l = el("div", "l", c);
        el("span", "nom", l, a.nom);
        if (a.jeton) {
          var b = el("button", a.etat === "on" ? "allume" : "", l, piecesEtat(a.etat)); b.type = "button";
          b.setAttribute("aria-label", a.nom + " : " + piecesEtat(a.etat));
          if (!self.ctx.agir) b.disabled = true;
          b.addEventListener("click", function () { self.toucher(a, b); });
        } else el("span", "et" + (a.etat === "on" ? " on" : ""), l, piecesEtat(a.etat));
      });
    }
    resume() { return "appareils : " + this.liste.slice(0, 6).map(function (a) { return a.nom + " " + piecesEtat(a.etat); }).join(", "); }
  }
  if (!customElements.get("igor-piece-appareils")) customElements.define("igor-piece-appareils", IgorPieceAppareils);

  class IgorPieceCommandes extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.lignes = []; }
    setPiece(p) {
      this.piece = p || {};
      var d = this.piece.donnees && typeof this.piece.donnees === "object" ? this.piece.donnees : {};
      this.lignes = (Array.isArray(d.lignes) ? d.lignes : []).slice(0, 12).filter(function (l) { return l && typeof l === "object"; }).map(function (l) {
        return { nom: piecesTexte(l.nom || l.entite, 60), service: piecesTexte(l.service, 60), avant: l.avant == null ? "" : piecesTexte(l.avant, 40), apres: l.apres == null ? "" : piecesTexte(l.apres, 40), ok: !!l.ok };
      });
      if (this.c) this.dessiner();
    }
    connectedCallback() {
      if (this.c) return;
      el("style", "", this.shadowRoot, PIECES_VARS + "\n" + PIECES_LISTE_CSS);
      this.c = el("div", "", this.shadowRoot);
      this.dessiner();
    }
    // « Annuler » (un bouton ⚡ du cadre) a remis les états d'avant.
    etats(liste) {
      if (!Array.isArray(liste) || !liste.length) return;
      this.annulee = true;
      if (this.c) this.dessiner();
    }
    dessiner() {
      var c = this.c;
      c.replaceChildren();
      this.lignes.forEach((l) => {
        var r = el("div", "l", c);
        el("span", l.ok ? "on" : "ko", r, l.ok ? "✓" : "✗");
        el("span", "nom", r, l.nom);
        var et = l.ok ? (l.avant && l.apres ? piecesEtat(l.avant) + " → " + piecesEtat(l.apres) : piecesEtat(l.apres) || l.service) : "échec";
        el("span", "et", r, this.annulee ? "annulé" : et);
      });
    }
    resume() { return "commandes : " + this.lignes.map(function (l) { return l.nom + (l.ok ? " " + piecesEtat(l.apres) : " échec"); }).join(", "); }
  }
  if (!customElements.get("igor-piece-commandes")) customElements.define("igor-piece-commandes", IgorPieceCommandes);
