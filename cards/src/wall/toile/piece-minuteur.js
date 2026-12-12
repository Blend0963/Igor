  // ----- la pièce « minuteur » de la toile -----
  // Le décompte, son nom, et « Fini » à la fin avec un son court joué par la page.
  // L'heure de fin est gardée dans sessionStorage : un rechargement de la page
  // (relance du kiosque) retrouve le même décompte. La croix ou « Accueil »
  // l'oublient (fermer()).
  function toileDuree(s) {
    s = Math.max(0, Math.ceil(s));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return h ? h + ":" + pad(m) + ":" + pad(x) : m + ":" + pad(x);
  }
  // Trois bips courts (Web Audio) ; window.__igorSon les compte pour les essais.
  function toileSon() {
    window.__igorSon = (window.__igorSon || 0) + 1;
    try {
      var A = window.AudioContext || window.webkitAudioContext;
      if (!A) return;
      var ctx = new A(), t = ctx.currentTime;
      [0, 0.25, 0.5].forEach(function (d) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.4, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.18);
        o.start(t + d); o.stop(t + d + 0.2);
      });
      setTimeout(function () { try { ctx.close(); } catch (e) { /* déjà fermé */ } }, 1200);
    } catch (e) { /* pas de son : « Fini » reste écrit */ }
  }
  class IgorPieceMinuteur extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.secondes = 60; this.nom = ""; }
    setPiece(p) {
      this.secondes = Math.max(1, Math.min(86400, Math.round(Number(p && p.secondes) || 60)));
      this.nom = String((p && p.nom) || "").slice(0, 60);
      this.cle = "igor-toile-minuteur:" + this.nom + ":" + this.secondes;
      var garde = null;
      try { garde = JSON.parse(sessionStorage.getItem(this.cle) || "null"); } catch (e) { garde = null; }
      // Un minuteur fini depuis plus de 10 minutes ne se « retrouve » pas : on recommence.
      if (garde && typeof garde.fin === "number" && (garde.pause != null || garde.fin > Date.now() - 600000)) { this.fin = garde.fin; this.pause = garde.pause; this.sonne = garde.fin <= Date.now(); }
      else this.depart();
    }
    depart() { this.fin = Date.now() + this.secondes * 1000; this.pause = null; this.sonne = false; this.garder(); }
    garder() { try { sessionStorage.setItem(this.cle, JSON.stringify({ fin: this.fin, pause: this.pause })); } catch (e) { /* navigation privée */ } }
    fermer() { try { sessionStorage.removeItem(this.cle); } catch (e) { /* rien */ } }
    reste() { return this.pause != null ? this.pause : Math.max(0, (this.fin - Date.now()) / 1000); }
    enCours() { return this.reste() > 0 || Date.now() - this.fin < 120000; }
    connectedCallback() {
      if (!this.cle) this.setPiece({});
      if (!this.r) {
        el("style", "", this.shadowRoot, TOILE_VARS + "\n" + [
          ":host { display: flex; flex-direction: column; gap: 18px; padding: 6px 4px 4px; }",
          ".nom { color: var(--t-dim); font-size: 28px; }",
          ".reste { font-family: var(--t-num); font-weight: 300; font-size: 150px; line-height: 1; font-variant-numeric: tabular-nums; }",
          ".fini .reste { color: var(--t-amber); animation: clign 1.2s ease-in-out 3; }",
          "@keyframes clign { 50% { opacity: 0.35; } }",
          ".jauge { height: 10px; border-radius: 5px; background: var(--t-card2); overflow: hidden; }",
          ".jauge i { display: block; height: 100%; background: var(--t-amber); transform-origin: left; transition: transform 0.5s linear; }",
          ".bt { display: flex; gap: 14px; flex-wrap: wrap; }",
          ".bt button { font-size: 26px; padding: 0 28px; }",
          "@media (prefers-reduced-motion: reduce) { .fini .reste { animation: none; } .jauge i { transition: none; } }"
        ].join("\n"));
        this.r = el("div", "", this.shadowRoot);
        this.r.style.cssText = "display:flex;flex-direction:column;gap:18px";
        this.n = el("div", "nom", this.r);
        this.v = el("div", "reste", this.r);
        this.j = el("i", "", el("div", "jauge", this.r));
        var bt = el("div", "bt", this.r);
        this.bp = el("button", "", bt, "Pause"); this.bp.type = "button";
        this.bp.addEventListener("click", () => {
          if (this.pause != null) { this.fin = Date.now() + this.pause * 1000; this.pause = null; }
          else if (this.reste() > 0) this.pause = this.reste();
          this.garder(); this.dessiner();
        });
        var plus = el("button", "", bt, "+1 min"); plus.type = "button";
        plus.addEventListener("click", () => {
          if (this.pause != null) this.pause += 60;
          else { this.fin = Math.max(this.fin, Date.now()) + 60000; this.sonne = false; }
          this.garder(); this.dessiner();
        });
        var re = el("button", "", bt, "Recommencer"); re.type = "button";
        re.addEventListener("click", () => { this.depart(); this.dessiner(); });
      }
      clearInterval(this.tic);
      this.tic = setInterval(() => this.dessiner(), 500);
      this.dessiner();
    }
    disconnectedCallback() { clearInterval(this.tic); this.tic = null; }
    dessiner() {
      var s = this.reste(), fini = s <= 0;
      this.n.textContent = this.nom ? "Minuteur · " + this.nom : "Minuteur";
      this.n.hidden = this.dansCadre();
      this.v.textContent = fini ? "Fini" : toileDuree(s);
      this.r.classList.toggle("fini", fini);
      this.j.style.transform = "scaleX(" + Math.max(0, Math.min(1, s / this.secondes)).toFixed(4) + ")";
      this.bp.textContent = this.pause != null ? "Reprendre" : "Pause";
      this.bp.disabled = fini;
      if (fini && !this.sonne) { this.sonne = true; toileSon(); }
    }
    // Dans un cadre de la toile, le nom est déjà dans sa tête.
    dansCadre() { return !!(this.parentNode && this.parentNode.classList && this.parentNode.classList.contains("contenu")); }
    resume() { var s = this.reste(); return "minuteur" + (this.nom ? " « " + this.nom + " »" : "") + " : " + (s <= 0 ? "fini" : "reste " + toileDuree(s)); }
  }
  if (!customElements.get("igor-piece-minuteur")) customElements.define("igor-piece-minuteur", IgorPieceMinuteur);
