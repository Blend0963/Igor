  // ----- la pièce « tableau » de la toile -----
  // Un tableau composé par Igor : au plus 8 colonnes et 50 lignes, chaque cellule
  // écrite en textContent. Toucher un en-tête trie (croissant, puis décroissant) ;
  // le corps défile au doigt ; un appui long sur une ligne envoie
  // « piece-appui-long » (la toile ouvre son menu « Demander à Igor sur cette ligne »).
  // Un nombre lu dans une cellule (« 39,99 € », « ≈ 4,00 € », 2021), ou null.
  function toileValeur(v) {
    if (typeof v === "number") return isFinite(v) ? v : null;
    var s = String(v == null ? "" : v).replace(/[≈~\s  €$%°]/g, "").replace("−", "-");
    if (!/^[-+]?\d[\d.,]*$/.test(s)) return null;
    if (/,\d+$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
    var n = parseFloat(s);
    return isNaN(n) ? null : n;
  }
  class IgorPieceTableau extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.colonnes = []; this.lignes = []; this.tri = null; }
    setPiece(p) {
      p = p || {};
      this.titre = String(p.titre || "").slice(0, 120);
      this.colonnes = (Array.isArray(p.colonnes) ? p.colonnes : []).slice(0, 8).map(function (c) { return String(c == null ? "" : c).slice(0, 60); });
      var n = this.colonnes.length || 1;
      this.lignes = (Array.isArray(p.lignes) ? p.lignes : []).slice(0, 50).map(function (l) {
        return (Array.isArray(l) ? l : [l]).slice(0, n).map(function (c) { return typeof c === "number" ? c : String(c == null ? "" : c).slice(0, 200); });
      });
      this.tri = null; this.touchee = null;
      if (this.tb) this.dessiner();
    }
    connectedCallback() {
      toilePlatHorsMur(this);
      if (this.tb) return;
      el("style", "", this.shadowRoot, TOILE_VARS + "\n" + TOILE_PLAT_CSS + "\n" + [
        ":host { display: flex; flex-direction: column; min-height: 0; height: 100%; }",
        ".defile { flex: 1; min-height: 0; overflow: auto; touch-action: pan-x pan-y; overscroll-behavior: contain; }",
        "table { width: 100%; border-collapse: collapse; font-size: 28px; }",
        "th { position: sticky; top: 0; background: var(--t-card2); color: var(--t-dim); font-weight: 400; font-size: 24px; text-align: left; height: 64px; padding: 0 12px; border-bottom: 1px solid var(--t-line); white-space: nowrap; cursor: pointer; }",
        "th .s { color: var(--t-blue); margin-left: 6px; }",
        "td { height: 64px; padding: 6px 12px; border-bottom: 1px solid var(--t-line); overflow-wrap: anywhere; }",
        ".n { text-align: right; font-family: var(--t-num); font-weight: 300; font-variant-numeric: tabular-nums; white-space: nowrap; }",
        "tr.touchee td { background: var(--t-choisi-voile); }",
        "td.max { color: var(--t-fg); font-weight: 700; } tr.total td { border-top: 2px solid var(--t-line); color: var(--t-dim); font-weight: 600; }",
        ".vide { color: var(--t-dim); padding: 20px 12px; font-size: 26px; }"
      ].join("\n"));
      this.d = el("div", "defile", this.shadowRoot);
      var t = el("table", "", this.d);
      this.th = el("tr", "", el("thead", "", t));
      this.tb = el("tbody", "", t);
      this.appui();
      this.dessiner();
    }
    // Une colonne de nombres s'aligne à droite.
    numerique(i) { var v = this.lignes.map(function (l) { return l[i]; }).filter(function (x) { return x !== "" && x != null; }); return v.length > 0 && v.every(function (x) { return toileValeur(x) !== null; }); }
    trier(i) {
      this.tri = this.tri && this.tri.i === i ? { i: i, sens: -this.tri.sens } : { i: i, sens: 1 };
      this.dessiner();
    }
    rangees() {
      var out = this.lignes.slice();
      if (!this.tri) return out;
      var i = this.tri.i, s = this.tri.sens;
      return out.sort(function (a, b) {
        var x = toileValeur(a[i]), y = toileValeur(b[i]);
        if (x !== null && y !== null) return (x - y) * s;
        if (x !== null) return -1;
        if (y !== null) return 1;
        return String(a[i] == null ? "" : a[i]).localeCompare(String(b[i] == null ? "" : b[i]), "fr") * s;
      });
    }
    dessiner() {
      this.th.replaceChildren(); this.tb.replaceChildren();
      var num = this.colonnes.map((_, i) => this.numerique(i));
      this.colonnes.forEach((c, i) => {
        var h = el("th", num[i] ? "n" : "", this.th, c);
        h.setAttribute("role", "button");
        if (this.tri && this.tri.i === i) el("span", "s", h, this.tri.sens > 0 ? "▲" : "▼");
        h.addEventListener("click", () => this.trier(i));
      });
      this.vues = this.rangees();
      // 0.90.2 : une colonne de nombres positifs (pas une année) : une barre proportionnelle derrière chaque valeur, la plus grande en évidence.
      var max = [], somme = [];
      this.colonnes.forEach((c, i) => {
        var vs = num[i] ? this.vues.map(function (l) { return toileValeur(l[i]); }) : [];
        var ok = vs.length > 1 && vs.every(function (x) { return x !== null && x >= 0 && !(x >= 1900 && x <= 2100 && x % 1 === 0); });
        max[i] = ok ? Math.max.apply(null, vs) : 0;
        somme[i] = ok ? vs.reduce(function (a, b) { return a + b; }, 0) : null;
      });
      this.vues.forEach((l) => {
        var tr = el("tr", l === this.touchee ? "touchee" : "", this.tb);
        tr._ligne = l;
        for (var i = 0; i < Math.max(1, this.colonnes.length); i++) {
          var v = l[i];
          var td = el("td", num[i] ? "n" : "", tr, typeof v === "number" ? (Math.abs(v) >= 1900 && Math.abs(v) <= 2100 && v % 1 === 0 ? String(v) : toileNombre(v)) : v == null ? "" : v);
          if (max[i] > 0) {
            var x = toileValeur(v), pc = Math.max(2, Math.round(100 * x / max[i]));
            td.style.backgroundImage = "linear-gradient(to right, " + (x === max[i] ? "rgba(232,52,62,0.55)" : "rgba(120,170,230,0.22)") + " " + pc + "%, transparent " + pc + "%)";
            if (x === max[i]) td.classList.add("max");
          }
        }
      });
      // Une ligne « Total » (kWh, Wh) ou « Moyenne » (W, kW) seulement quand l'unité de l'en-tête le dit clairement.
      this.colonnes.forEach((c, i) => {
        if (somme[i] === null || !this.vues.length || this.tri) return;
        var tot = /\b(kwh|wh)\b/i.test(c), moy = /\((k?w)\)|\bk?w\b/i.test(c) && !tot;
        if (!tot && !moy) return;
        var tr = el("tr", "total", this.tb);
        for (var k = 0; k < Math.max(1, this.colonnes.length); k++) el("td", num[k] ? "n" : "", tr, k === i ? toileNombre(tot ? somme[i] : somme[i] / this.vues.length) : (k === 0 ? (tot ? "Total" : "Moyenne") : ""));
      });
      if (!this.vues.length) el("div", "vide", this.d, "Aucune ligne.");
    }
    // L'appui long (0,6 s sans bouger) sur une ligne.
    appui() {
      var t = null, x0 = 0, y0 = 0, tr = null, fait = false;
      var annule = function () { clearTimeout(t); t = null; };
      this.tb.addEventListener("pointerdown", (e) => {
        tr = e.target.closest && e.target.closest("tr");
        if (!tr) return;
        x0 = e.clientX; y0 = e.clientY; fait = false;
        annule();
        t = setTimeout(() => {
          fait = true;
          this.touchee = tr._ligne;
          this.tb.querySelectorAll("tr.touchee").forEach(function (r) { r.classList.remove("touchee"); });
          tr.classList.add("touchee");
          var texte = tr._ligne.map(function (c) { return String(c); });
          this.dispatchEvent(new CustomEvent("piece-appui-long", { bubbles: true, composed: true, detail: { ligne: texte, colonnes: this.colonnes.slice(), x: x0, y: y0 } }));
        }, 600);
      });
      this.tb.addEventListener("pointermove", function (e) { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 12) annule(); });
      ["pointerup", "pointercancel", "pointerleave"].forEach((n) => this.tb.addEventListener(n, annule));
      this.tb.addEventListener("click", function (e) { if (fait) { e.stopPropagation(); fait = false; } }, true);
    }
    // La ligne touchée : sa première cellule, pour le résumé de l'écran.
    ligneTouchee() { return this.touchee ? String(this.touchee[0]) : null; }
    resume() {
      var s = "tableau « " + this.titre + " », " + this.lignes.length + " ligne" + (this.lignes.length > 1 ? "s" : "");
      if (this.colonnes.length) s += ", colonnes : " + this.colonnes.join(", ");
      if (this.tri) s += ", trié par " + this.colonnes[this.tri.i] + (this.tri.sens > 0 ? " (croissant)" : " (décroissant)");
      return s;
    }
  }
  if (!customElements.get("igor-piece-tableau")) customElements.define("igor-piece-tableau", IgorPieceTableau);
