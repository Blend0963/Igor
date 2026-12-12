  // ----- le clavier d'Igor dans la page (<igor-clavier>) -----
  // La session du kiosque n'a pas de clavier à l'écran : la page porte le sien.
  // AZERTY, accents français, chiffres, majuscule, effacer, Valider, Fermer ;
  // des touches d'au moins 64 px. Il s'ouvre au toucher d'un champ (ouvrirClavier),
  // se ferme par « Fermer » ou par un toucher hors du champ (et de son panneau) et du clavier, et c'est
  // à la page de le poser au-dessus de sa barre du bas (il ne la couvre jamais).
  // « Valider » envoie l'évènement « valider » au champ.
  var CLAVIER_RANGS = [
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
    ["a", "z", "e", "r", "t", "y", "u", "i", "o", "p"],
    ["q", "s", "d", "f", "g", "h", "j", "k", "l", "m"],
    ["⇧", "w", "x", "c", "v", "b", "n", "'", "⌫"],
    ["é", "è", "ê", "à", "ç", "ù", "?", ",", "."],
    ["Fermer", " ", "Valider"]
  ];
  class IgorClavier extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.maj = false;
      el("style", "", this.shadowRoot, TOILE_VARS + "\n" + [
        ":host { display: block; background: #0e0d0c; border-top: 1px solid var(--t-line); padding: 14px 12px 16px; touch-action: none; }",
        ".r { display: flex; gap: 10px; margin-top: 10px; } .r:first-child { margin-top: 0; }",
        "button { flex: 1 1 0; min-width: 64px; height: 76px; font-size: 32px; font-family: var(--t-font); border-radius: 12px; background: var(--t-card2); padding: 0; }",
        "button.f { flex: 1.5 1 0; font-size: 28px; color: var(--t-dim); }",
        "button.f.on { background: var(--t-fg); color: #161513; }",
        "button.esp { flex: 4 1 0; }",
        "button.val { flex: 2 1 0; background: var(--t-red); color: #fff; font-size: 28px; }",
        "button.fer { flex: 2 1 0; font-size: 28px; color: var(--t-dim); }",
        ".r.ch button { color: var(--t-dim); }"
      ].join("\n"));
      this.touches = [];
      CLAVIER_RANGS.forEach((rang, i) => {
        var r = el("div", "r" + (i === 0 ? " ch" : ""), this.shadowRoot);
        rang.forEach((k) => {
          var cls = k === "⇧" || k === "⌫" ? "f" : k === " " ? "esp" : k === "Valider" ? "val" : k === "Fermer" ? "fer" : "";
          var b = el("button", cls, r, k === " " ? "espace" : k);
          b.type = "button"; b.dataset.k = k;
          if (k === "⌫") b.setAttribute("aria-label", "effacer");
          if (k === "⇧") b.setAttribute("aria-label", "majuscule");
          // Le champ garde le focus et le curseur : la touche ne le prend pas.
          b.addEventListener("pointerdown", function (e) { e.preventDefault(); });
          b.addEventListener("click", () => this.taper(k));
          this.touches.push(b);
        });
      });
      this.dehors = (e) => {
        var chemin = e.composedPath ? e.composedPath() : [];
        // Le champ, et le panneau qui le porte (data-clavier-zone : ses boutons Envoyer, Fermer), ne ferment pas.
        var zone = this.champ && this.champ.closest ? this.champ.closest("[data-clavier-zone]") : null;
        if (chemin.indexOf(this) >= 0 || chemin.indexOf(this.champ) >= 0 || (zone && chemin.indexOf(zone) >= 0)) return;
        this.fermer();
      };
    }
    // Fermé à sa première pose (un élément ne peut pas se donner d'attribut dans son constructeur).
    connectedCallback() { if (!this.vu) { this.vu = true; if (!this.champ) this.hidden = true; } }
    ouvrir(champ) {
      if (this.champ !== champ) { this.fermer(true); this.champ = champ; }
      if (!this.hidden) return;
      this.hidden = false;
      var racine = champ.getRootNode ? champ.getRootNode() : document;
      this.racine = racine;
      racine.addEventListener("pointerdown", this.dehors, true);
      this.dispatchEvent(new CustomEvent("clavier-change", { bubbles: true, composed: true, detail: { ouvert: true } }));
    }
    fermer(silence) {
      if (this.racine) this.racine.removeEventListener("pointerdown", this.dehors, true);
      this.racine = null;
      if (this.hidden) return;
      this.hidden = true;
      this.maj = false; this.majuscules();
      if (!silence) this.dispatchEvent(new CustomEvent("clavier-change", { bubbles: true, composed: true, detail: { ouvert: false } }));
    }
    majuscules() {
      this.touches.forEach((b) => {
        var k = b.dataset.k;
        if (k.length === 1 && /[a-zéèêàçù]/.test(k)) b.textContent = this.maj ? k.toUpperCase() : k;
        if (k === "⇧") b.classList.toggle("on", this.maj);
      });
    }
    taper(k) {
      var c = this.champ;
      if (k === "Fermer") { this.fermer(); return; }
      if (!c) return;
      if (k === "Valider") { this.fermer(); c.dispatchEvent(new CustomEvent("valider", { bubbles: true })); return; }
      if (k === "⇧") { this.maj = !this.maj; this.majuscules(); return; }
      var debut = c.selectionStart == null ? c.value.length : c.selectionStart, fin = c.selectionEnd == null ? debut : c.selectionEnd;
      if (k === "⌫") {
        if (debut === fin && debut > 0) debut--;
        c.setRangeText("", debut, fin, "end");
      } else {
        var t = this.maj ? k.toUpperCase() : k;
        if (c.maxLength > 0 && c.value.length >= c.maxLength) return;
        c.setRangeText(t, debut, fin, "end");
        if (this.maj) { this.maj = false; this.majuscules(); }
      }
      c.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }
  if (!customElements.get("igor-clavier")) customElements.define("igor-clavier", IgorClavier);
  // Ouvre le clavier pour ce champ : celui de la page (ou de l'ombre) du champ, créé au besoin.
  function ouvrirClavier(champ) {
    if (!champ) return null;
    var racine = champ.getRootNode ? champ.getRootNode() : document;
    var k = racine.querySelector ? racine.querySelector("igor-clavier") : null;
    if (!k) {
      k = document.createElement("igor-clavier");
      if (racine === document) { k.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:50"; document.body.appendChild(k); }
      else racine.appendChild(k);
    }
    k.ouvrir(champ);
    return k;
  }
