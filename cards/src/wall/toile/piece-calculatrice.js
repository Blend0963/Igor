  // ----- la pièce « calculatrice » de la toile -----
  // Un analyseur à elle, sans eval : nombres (espaces des milliers, virgule ou point
  // décimal), + − × ÷ (et leurs variantes - x * /), parenthèses et %. Le % suit la
  // calculatrice de poche (croquis 89, planche 6) : « a − b % » retire b % de a,
  // « a × b % » multiplie par b/100, « b % » seul vaut b/100.
  function toileAnalyser(texte) {
    var s = String(texte == null ? "" : texte), toks = [], i = 0;
    var OPS = { "+": "+", "-": "-", "−": "-", "–": "-", "×": "*", "x": "*", "X": "*", "*": "*", "·": "*", "÷": "/", "/": "/", ":": "/", "%": "%", "(": "(", ")": ")" };
    while (i < s.length) {
      var c = s[i];
      if (/[\s   ]/.test(c)) { i++; continue; }
      if (/[0-9.,]/.test(c)) {
        var n = "";
        // Les espaces entre chiffres sont des séparateurs de milliers (« 1 450 »).
        while (i < s.length && /[0-9.,\s   ]/.test(s[i])) {
          if (/[\s   ]/.test(s[i])) { var j = i; while (j < s.length && /[\s   ]/.test(s[j])) j++; if (!/[0-9]/.test(s[j] || "") || !/^\d{3}(\D|$)/.test(s.slice(j, j + 4))) break; i = j; continue; }
          n += s[i] === "," ? "." : s[i]; i++;
        }
        if (!/^(\d+\.?\d*|\.\d+)$/.test(n)) return null;
        toks.push({ n: parseFloat(n) });
        continue;
      }
      if (OPS[c]) { toks.push({ o: OPS[c] }); i++; continue; }
      return null;
    }
    return toks;
  }
  function toileEvaluer(texte) {
    var toks = toileAnalyser(texte), at = 0;
    if (!toks || !toks.length) return NaN;
    function peek() { return toks[at]; }
    function isOp(o) { var t = toks[at]; return t && t.o === o; }
    function primaire() {
      var t = toks[at];
      if (!t) throw 0;
      if (t.n !== undefined) { at++; return t.n; }
      if (t.o === "(") { at++; var v = somme(); if (!isOp(")")) throw 0; at++; return v; }
      if (t.o === "-") { at++; return -suffixe().v; }
      if (t.o === "+") { at++; return suffixe().v; }
      throw 0;
    }
    // Un facteur suivi de % : sa valeur brute est gardée pour « a ± b % ».
    function suffixe() {
      var v = primaire(), pct = false, brut = v;
      while (isOp("%")) { at++; pct = true; v = v / 100; }
      return { v: v, pct: pct, brut: brut };
    }
    function produit() {
      var f = suffixe(), v = f.v, seul = f;
      while (isOp("*") || isOp("/")) {
        var o = toks[at++].o, g = suffixe(); seul = null;
        if (o === "*") v = v * g.v;
        else { if (g.v === 0) throw 0; v = v / g.v; }
      }
      return { v: v, pct: !!(seul && seul.pct), brut: seul ? seul.brut : v };
    }
    function somme() {
      var a = produit().v;
      while (isOp("+") || isOp("-")) {
        var o = toks[at++].o, b = produit(), d = b.pct ? a * b.brut / 100 : b.v;
        a = o === "+" ? a + d : a - d;
      }
      return a;
    }
    try {
      var r = somme();
      if (at !== toks.length) return NaN;
      return isFinite(r) ? r : NaN;
    } catch (e) { return NaN; }
  }
  function toileCalculer(texte) {
    var v = toileEvaluer(texte);
    return isNaN(v) ? "impossible" : toileNombre(v);
  }
  // L'écriture à l'écran : les opérateurs de la calculatrice, quelle que soit la saisie.
  function toileEcriture(texte) {
    return String(texte || "").replace(/\*|(?<=[\d)\s])x(?=[\s\d(])|X/g, "×").replace(/\//g, "÷").replace(/-/g, "−").replace(/\./g, ",").slice(0, 120);
  }

  class IgorPieceCalculatrice extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this.expr = ""; }
    setPiece(p) { this.expr = toileEcriture(p && p.expression); if (this.aff) this.dessiner(); }
    connectedCallback() {
      toilePlatHorsMur(this);
      if (this.aff) return;
      el("style", "", this.shadowRoot, TOILE_VARS + "\n" + TOILE_PLAT_CSS + "\n" + [
        ":host { display: flex; flex-direction: column; height: 100%; min-height: 0; }",
        ".aff { text-align: right; padding: 4px 6px 14px; flex: none; }",
        ".expr { color: var(--t-dim); font-family: var(--t-num); font-weight: 300; font-size: 30px; min-height: 40px; white-space: nowrap; overflow: hidden; display: flex; justify-content: flex-end; }",
        ".resultat { font-family: var(--t-num); font-weight: 300; font-size: 96px; line-height: 1.05; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; }",
        ".resultat.non { color: var(--t-dim); font-size: 56px; }",
        // La matière (croquis 175) : l'affichage en creux, les touches en relief, « = » en ambre plein (le rouge est à Igor).
        ".aff { border-radius: var(--t-r-bloc); padding: 14px 22px 16px; margin-bottom: 20px; " + MATIERE.creux + " }",
        ".touches { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(4, 1fr); grid-auto-rows: minmax(64px, 1fr); gap: 16px; }",
        ".touches button { font-family: var(--t-num); font-weight: 300; font-size: 40px; border-radius: var(--t-r-bloc); " + MATIERE.bouton + " }",
        ".touches button.op { color: var(--t-amber); }",
        ".touches button.egal { font-weight: 400; " + MATIERE.principal + " }"
      ].join("\n"));
      this.aff = el("div", "aff", this.shadowRoot);
      this.ex = el("div", "expr", this.aff);
      this.res = el("div", "resultat", this.aff);
      var t = el("div", "touches", this.shadowRoot);
      ["C", "( )", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "0", ",", "⌫", "="].forEach((k) => {
        var b = el("button", /[÷×−+%]|C|\( \)|⌫/.test(k) ? "op" : k === "=" ? "egal" : "", t, k);
        b.type = "button"; b.dataset.k = k;
        b.setAttribute("aria-label", { "⌫": "effacer", "C": "tout effacer", "( )": "parenthèse" }[k] || k);
        b.addEventListener("click", () => this.taper(k));
      });
      this.dessiner();
    }
    taper(k) {
      var e = this.expr;
      if (k === "C") e = "";
      else if (k === "⌫") e = e.replace(/\s+$/, "").slice(0, -1).replace(/\s+$/, "");
      else if (k === "=") { var r = toileCalculer(e); if (r !== "impossible") { this.precedent = e; e = r.replace(/\s/g, ""); } }
      else if (k === "( )") {
        var ouvertes = (e.match(/\(/g) || []).length - (e.match(/\)/g) || []).length;
        e += ouvertes > 0 && /[\d)%]$/.test(e) ? ")" : "(";
      } else if (/[÷×−+]/.test(k)) e = e.replace(/\s*[÷×−+]\s*$/, "") + " " + k + " ";
      else if (k === "%") e += " %";
      else e += k;
      this.expr = e.slice(0, 120);
      this.dessiner();
    }
    dessiner() {
      var e = this.expr.trim(), r = e ? toileCalculer(e) : "0", fini = e && /[\d)%]$/.test(e);
      this.ex.textContent = this.precedent && e === r.replace(/\s/g, "") ? this.precedent : e;
      this.res.textContent = !e ? "0" : r === "impossible" && !fini ? "…" : r;
      this.res.classList.toggle("non", r === "impossible" && !!e);
    }
    resume() { var e = this.expr.trim(); return "calculatrice" + (e ? " : " + e + " = " + toileCalculer(e) : ""); }
  }
  if (!customElements.get("igor-piece-calculatrice")) customElements.define("igor-piece-calculatrice", IgorPieceCalculatrice);
