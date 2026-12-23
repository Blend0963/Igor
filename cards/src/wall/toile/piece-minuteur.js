  // ----- la pièce « minuteur » de la toile -----
  // Le décompte, son nom, et « Fini » à la fin avec un son court joué par la page. Le minuteur vit dans le
  // magasin des minuteurs du mur (toile-minuteurs.js, un seul magasin) : il apparaît aussi à l'accueil et dans
  // le panneau « Minuteur », survit à un rechargement de la page et ne sonne qu'une fois. La croix de la pièce
  // l'arrête ; « Accueil » le laisse tourner (il reste à l'accueil), et n'oublie que s'il est fini.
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
      this.cle = "piece:" + (p && typeof p.id === "string" ? p.id + ":" : "") + this.nom + ":" + this.secondes;
      var garde = toileMinuteurParCle(this.cle);
      // Un minuteur fini depuis plus de 2 minutes est déjà sorti du magasin : on recommence.
      if (garde) { this.id = garde.id; this.local = null; }
      else this.depart();
    }
    depart() {
      if (this.id) toileMinuteursRetirer(this.id);
      var m = toileMinuteursAjouterMs(this.secondes * 1000, this.nom || toileDuree(this.secondes), this.cle);
      // Magasin plein (8 minuteurs) : la pièce garde son décompte pour elle seule.
      this.id = m ? m.id : null;
      this.local = m ? null : { id: "", fin: Date.now() + this.secondes * 1000, duree: this.secondes * 1000, sonne: false, pause: null };
    }
    minuteur() { return this.local || (this.id ? toileMinuteur(this.id) : null); }
    changer(f) { if (this.local) f(this.local); else if (this.id) toileMinuteurChanger(this.id, f); }
    fermer(pourquoi) {
      if (!this.id) return;
      var m = toileMinuteur(this.id);
      // « Accueil » (vider) : un minuteur qui tourne reste à l'accueil ; la croix l'arrête.
      if (pourquoi === "accueil" && m && (m.pause != null || m.fin > Date.now())) return;
      toileMinuteursRetirer(this.id);
    }
    reste() { var m = this.minuteur(); return m ? toileMinuteurReste(m) / 1000 : 0; }
    enPause() { var m = this.minuteur(); return !!(m && m.pause != null); }
    enCours() { var m = this.minuteur(); return !!m && (m.pause != null || m.fin > Date.now() - 120000); }
    connectedCallback() {
      toilePlatHorsMur(this);
      if (!this.cle) this.setPiece({});
      if (!this.r) {
        el("style", "", this.shadowRoot, TOILE_VARS + "\n" + TOILE_PLAT_CSS + "\n" + [
          ":host { display: flex; flex-direction: column; gap: 18px; padding: 6px 4px 4px; }",
          ".nom { color: var(--t-dim); font-size: 28px; }",
          ".reste { font-family: var(--t-num); font-weight: 300; font-size: 150px; line-height: 1; font-variant-numeric: tabular-nums; }",
          ".fini .reste { color: var(--t-amber); animation: clign 1.2s ease-in-out 3; }",
          "@keyframes clign { 50% { opacity: 0.35; } }",
          ".jauge { height: 10px; border-radius: 5px; " + MATIERE.creuxFin + " overflow: hidden; }",
          ".jauge i { display: block; height: 100%; background: var(--t-amber); transform-origin: left; transition: transform 0.5s linear; }",
          ".bt { display: flex; gap: 18px; flex-wrap: wrap; }",
          ".bt button { font-size: 26px; font-weight: 500; padding: 0 28px; border-radius: 32px; " + MATIERE.pilule + " }",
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
          this.changer(function (m) {
            if (m.pause != null) { m.fin = Date.now() + m.pause; m.pause = null; }
            else if (m.fin > Date.now()) m.pause = m.fin - Date.now();
          });
          this.dessiner();
        });
        var plus = el("button", "", bt, "+1 min"); plus.type = "button";
        plus.addEventListener("click", () => {
          if (!this.minuteur()) this.depart();
          this.changer(function (m) {
            if (m.pause != null) m.pause += 60000;
            else { m.fin = Math.max(m.fin, Date.now()) + 60000; m.sonne = false; }
            m.duree += 60000;
          });
          this.dessiner();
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
      var m = this.minuteur();
      // Le magasin fait sonner une seule fois, que ce soit ici, à l'accueil ou dans le panneau.
      if (m && !this.local && !m.sonne && m.pause == null && m.fin <= Date.now()) { toileMinuteursTic(); m = this.minuteur(); }
      var s = this.reste(), fini = s <= 0, total = m ? m.duree / 1000 : this.secondes;
      this.n.textContent = this.nom ? "Minuteur · " + this.nom : "Minuteur";
      this.n.hidden = this.dansCadre();
      this.v.textContent = fini ? "Fini" : toileDuree(s);
      this.r.classList.toggle("fini", fini);
      this.j.style.transform = "scaleX(" + Math.max(0, Math.min(1, s / Math.max(1, total))).toFixed(4) + ")";
      this.bp.textContent = this.enPause() ? "Reprendre" : "Pause";
      this.bp.disabled = fini;
      if (fini && this.local && !this.local.sonne) { this.local.sonne = true; toileSon(); }
    }
    // Dans un cadre de la toile, le nom est déjà dans sa tête.
    dansCadre() { return !!(this.parentNode && this.parentNode.classList && this.parentNode.classList.contains("contenu")); }
    resume() { var s = this.reste(); return "minuteur" + (this.nom ? " « " + this.nom + " »" : "") + " : " + (s <= 0 ? "fini" : "reste " + toileDuree(s)); }
  }
  if (!customElements.get("igor-piece-minuteur")) customElements.define("igor-piece-minuteur", IgorPieceMinuteur);
