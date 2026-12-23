  // ----- le clavier flottant d'Igor (<igor-clavier>, croquis 129 variante A) -----
  // Remplace l'ancien clavier collé : le même élément et la même façon de s'en servir (ouvrirClavier(champ),
  // évènements « clavier-change » et « valider »), pour la toile et pour la recherche de l'Explorer.
  // - collé en bas (au-dessus de la barre) au départ ; la poignée le déplace (il flotte), le coin change sa
  //   taille (S, M, L), gardées sur le mur ; un double toucher sur la poignée le recolle en bas ;
  // - trois mots proposés (mots de la maison d'abord, clavier-mots.js) ; champ vide : les phrases fréquentes
  //   (une phrase fréquente part tout de suite) et les dernières demandes (elles remplissent le champ) ;
  // - appui long sur une lettre : ses accents ; « 123 » : les chiffres et les signes ;
  // - un toucher ailleurs ferme seulement (rien n'est envoyé). Toutes les touches font au moins 64 px.
  var CLAVIER_LETTRES = [
    ["a", "z", "e", "r", "t", "y", "u", "i", "o", "p"],
    ["q", "s", "d", "f", "g", "h", "j", "k", "l", "m"],
    ["⇧", "w", "x", "c", "v", "b", "n", "'", "⌫"],
    ["123", "-", " ", "?", "Valider", "Fermer"]
  ];
  var CLAVIER_CHIFFRES = [
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
    ["@", "#", "€", "%", "&", "*", "(", ")", ":", "/"],
    ["+", "=", "!", ";", ",", ".", "\"", "°", "⌫"],
    ["ABC", "-", " ", "?", "Valider", "Fermer"]
  ];
  var CLAVIER_ACCENTS = { a: "àâä", e: "éèêë", i: "îï", o: "ôö", u: "ùûü", c: "ç", y: "ÿ", "'": "’«»" };
  // S : dix touches de 64 px, neuf écarts de 10 px, les marges (2 × 12) et le bord (2 × 1) font 756 px.
  var CLAVIER_TAILLES = { S: 760, M: 900, L: 1080 };
  var CLAVIER_REGLAGE = "igor.mur.clavier";
  class IgorClavier extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.maj = false; this.page = "abc";
      try { this.reglage = JSON.parse(localStorage.getItem(CLAVIER_REGLAGE) || "{}") || {}; } catch (e) { this.reglage = {}; }
      if (!CLAVIER_TAILLES[this.reglage.taille]) this.reglage.taille = "L";
      el("style", "", this.shadowRoot, TOILE_VARS + "\n" + [
        // La matière (croquis 175) : le clavier est un verre flottant dense (il passe par-dessus l'écran), ses touches
        // des boutons en relief, la rangée des mots au liseré ; majuscule tenue : « choisi » ; « Envoyer » : le rouge d'Igor.
        ":host { display: block; " + MATIERE.flottantDense + " border-width: 1px 0 0; box-shadow: none; padding: 10px 12px 16px; touch-action: none; box-sizing: border-box; }",
        ":host([flottant]) { " + MATIERE.flottantDense + " border-radius: var(--t-r-bloc); }",
        ".tete { display: flex; gap: 10px; align-items: stretch; margin-bottom: 10px; }",
        ".poignee { flex: 0 0 96px; min-height: 64px; border-radius: 12px; " + MATIERE.creux + " display: grid; place-items: center; color: var(--t-mute); font-size: 26px; touch-action: none; }",
        ".tete .coin { flex: 0 0 96px; min-height: 64px; border-radius: 12px; " + MATIERE.puce + " font-size: 24px; font-family: var(--t-font); }",
        ".mots { flex: 1; display: flex; gap: 10px; min-width: 0; overflow: hidden; }",
        ".mots button { flex: 1 1 0; min-width: 64px; height: 64px; font-size: 26px; " + MATIERE.puce + " color: var(--t-fg); border-radius: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 12px; }",
        ".mots button.freq { color: var(--t-amber); } .mots button.dern { color: var(--t-dim); }",
        ".r { display: flex; gap: 10px; margin-top: 10px; }",
        "button { flex: 1 1 0; min-width: 64px; height: var(--k-h, 76px); font-size: 32px; font-family: var(--t-font); border-radius: 14px; " + MATIERE.bouton + " padding: 0; }",
        "button.f { flex: 1.5 1 0; font-size: 28px; color: var(--t-dim); }",
        "button.f.on { " + MATIERE.choisi + " }",
        "button.esp { flex: 4 1 0; }",
        "button.val { flex: 2 1 0; " + MATIERE.igor + " font-size: 28px; }",
        "button.fer { flex: 2 1 0; font-size: 28px; color: var(--t-dim); }",
        ".accents { position: absolute; z-index: 5; display: flex; gap: 8px; padding: 10px; " + MATIERE.flottantDense + " border-radius: 20px; }",
        ".accents button { flex: none; width: 84px; height: 84px; }"
      ].join("\n"));
      var tete = el("div", "tete", this.shadowRoot);
      this.poignee = el("div", "poignee", tete, "⠿");
      this.poignee.setAttribute("aria-label", "Déplacer le clavier");
      this.mots = el("div", "mots", tete);
      this.coin = el("button", "coin", tete, this.reglage.taille);
      this.coin.type = "button";
      this.coin.setAttribute("aria-label", "Taille du clavier");
      this.coin.addEventListener("pointerdown", (e) => e.preventDefault());
      this.coin.addEventListener("click", () => this.changerTaille());
      this.corps = el("div", "corps", this.shadowRoot);
      this.dessinerTouches();
      this.brancherPoignee();
      this.dehors = (e) => {
        var chemin = e.composedPath ? e.composedPath() : [];
        // Le champ, et le panneau qui le porte (data-clavier-zone : ses boutons Envoyer, Fermer), ne ferment pas.
        var zone = this.champ && this.champ.closest ? this.champ.closest("[data-clavier-zone]") : null;
        if (chemin.indexOf(this) >= 0 || chemin.indexOf(this.champ) >= 0 || (zone && chemin.indexOf(zone) >= 0)) return;
        this.fermer();
      };
      this.suivre = () => this.proposer();
    }
    get flottant() { return this.hasAttribute("flottant"); }
    connectedCallback() { if (!this.vu) { this.vu = true; if (!this.champ) this.hidden = true; this.appliquerPlace(); } }
    garder() { try { localStorage.setItem(CLAVIER_REGLAGE, JSON.stringify(this.reglage)); } catch (e) { /* rien */ } }
    // ----- les touches -----
    dessinerTouches() {
      this.corps.replaceChildren();
      this.touches = [];
      (this.page === "123" ? CLAVIER_CHIFFRES : CLAVIER_LETTRES).forEach((rang) => {
        var r = el("div", "r", this.corps);
        rang.forEach((k) => {
          var cls = k === "⇧" || k === "⌫" || k === "123" || k === "ABC" ? "f" : k === " " ? "esp" : k === "Valider" ? "val" : k === "Fermer" ? "fer" : "";
          var b = el("button", cls, r, k === " " ? "espace" : k);
          b.type = "button"; b.dataset.k = k;
          if (k === "⌫") b.setAttribute("aria-label", "effacer");
          if (k === "⇧") b.setAttribute("aria-label", "majuscule");
          // Le champ garde le focus et le curseur : la touche ne le prend pas.
          b.addEventListener("pointerdown", (e) => { e.preventDefault(); this.viser(b, k, e); this.appuiLong(b, k); });
          b.addEventListener("pointerup", () => clearTimeout(this.minuteLong));
          b.addEventListener("pointerleave", () => clearTimeout(this.minuteLong));
          b.addEventListener("click", () => { if (this.longFait) { this.longFait = false; return; } var v = this.vise && this.vise.b === b && Date.now() - this.vise.t < 1500 ? this.vise.k : k; this.vise = null; this.taper(v); });
          this.touches.push(b);
        });
      });
      this.majuscules();
    }
    // Le doigt tombe près d'une frontière entre deux lettres : la plus probable après le début du mot (le doigt dedans
    // reste prioritaire, un voisin à moins de 10 px peut l'emporter s'il est bien plus vraisemblable).
    viser(b, k, e) {
      this.vise = null;
      if (this.page !== "abc" || !/^[a-z]$/.test(k) || !this.champ || typeof e.clientX !== "number") return;
      var cand = [];
      this.touches.forEach((t) => {
        var kk = t.dataset.k;
        if (!/^[a-z]$/.test(kk)) return;
        var r = t.getBoundingClientRect(), dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right), dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom), d = Math.hypot(dx, dy);
        if (d <= 10) cand.push({ k: kk, d: d, b: t });
      });
      if (cand.length < 2) return;
      var c = this.champ, avant = String(c.value || "").slice(0, c.selectionStart == null ? undefined : c.selectionStart);
      var debut = (avant.match(/[^\s'’,.;:!?()]+$/) || [""])[0];
      var choix = clavierChoisir(cand, debut);
      var cible = cand.filter((x) => x.k === choix)[0];
      if (cible && cible.k !== k) this.vise = { b: b, k: cible.k, t: Date.now() };
    }
    appuiLong(b, k) {
      clearTimeout(this.minuteLong);
      this.longFait = false;
      if (!CLAVIER_ACCENTS[k]) return;
      this.minuteLong = setTimeout(() => {
        this.longFait = true;
        this.fermerAccents();
        var boite = el("div", "accents", this.shadowRoot), rb = b.getBoundingClientRect(), rh = this.getBoundingClientRect();
        boite.style.left = Math.max(0, rb.left - rh.left - 20) + "px";
        boite.style.top = Math.max(0, rb.top - rh.top - 100) + "px";
        CLAVIER_ACCENTS[k].split("").forEach((a) => {
          var x = el("button", "", boite, this.maj ? a.toUpperCase() : a);
          x.type = "button"; x.dataset.k = a;
          x.addEventListener("pointerdown", (e) => e.preventDefault());
          x.addEventListener("click", () => { this.fermerAccents(); this.taper(a); });
        });
        this.accents = boite;
      }, 450);
    }
    fermerAccents() { if (this.accents) { this.accents.remove(); this.accents = null; } }
    majuscules() {
      (this.touches || []).forEach((b) => {
        var k = b.dataset.k;
        if (k.length === 1 && /[a-z]/.test(k)) b.textContent = this.maj ? k.toUpperCase() : k;
        if (k === "⇧") b.classList.toggle("on", this.maj);
      });
    }
    // ----- les mots proposés, ou les phrases quand le champ est vide -----
    proposer() {
      if (!this.mots) return;
      this.mots.replaceChildren();
      var c = this.champ;
      if (!c) return;
      var avant = String(c.value || "").slice(0, c.selectionStart == null ? undefined : c.selectionStart);
      var debut = (avant.match(/[^\s'’,.;:!?()]+$/) || [""])[0];
      var bouton = (texte, cls, quoi) => {
        var b = el("button", cls, this.mots, texte);
        b.type = "button";
        b.addEventListener("pointerdown", (e) => e.preventDefault());
        b.addEventListener("click", quoi);
      };
      if (!String(c.value || "").trim()) {
        var s = clavierSuggestions();
        s.frequentes.slice(0, 2).forEach((t) => bouton(t, "freq", () => this.envoyerPhrase(t)));
        s.dernieres.slice(0, 2).forEach((t) => bouton(t, "dern", () => this.remplir(t)));
        return;
      }
      var vues = clavierPropositions(debut);
      var plus = clavierSuggestionsListe(debut, vues);
      // La correction (un mot inconnu) passe en premier ; trois suggestions au plus.
      var toutes = (plus.length && clavierCorriger(debut) === plus[0] ? plus.slice(0, 1).concat(vues) : vues.concat(plus)).slice(0, 3);
      toutes.forEach((m) => bouton(m, "", () => this.completer(debut, m)));
    }
    completer(debut, mot) {
      var c = this.champ, fin = c.selectionStart == null ? c.value.length : c.selectionStart;
      c.setRangeText(mot + " ", fin - debut.length, fin, "end");
      c.dispatchEvent(new Event("input", { bubbles: true }));
      this.proposer();
    }
    remplir(texte) {
      var c = this.champ;
      c.value = texte;
      try { c.setSelectionRange(texte.length, texte.length); } catch (e) { /* rien */ }
      c.dispatchEvent(new Event("input", { bubbles: true }));
      this.proposer();
    }
    // Une phrase fréquente part tout de suite.
    envoyerPhrase(texte) {
      this.remplir(texte);
      var c = this.champ;
      this.fermer();
      c.dispatchEvent(new CustomEvent("valider", { bubbles: true }));
    }
    // ----- la place : collé ou flottant, la taille -----
    appliquerPlace() {
      var g = this.reglage, largeur = CLAVIER_TAILLES[g.taille] || 1080;
      this.style.setProperty("--k-h", g.taille === "S" ? "64px" : g.taille === "M" ? "70px" : "76px");
      if (this.coin) this.coin.textContent = g.taille;
      if (g.flottant) {
        this.setAttribute("flottant", "");
        var x = Math.max(0, Math.min(1080 - largeur, Number(g.x) || 0)), y = Math.max(80, Math.min(1400, Number(g.y) || 900));
        Object.assign(this.style, { left: x + "px", top: y + "px", right: "auto", bottom: "auto", width: largeur + "px" });
      } else {
        this.removeAttribute("flottant");
        Object.assign(this.style, { left: "", top: "", right: "", bottom: "", width: g.taille === "L" ? "" : largeur + "px" });
        if (g.taille !== "L") this.style.left = Math.round((1080 - largeur) / 2) + "px";
      }
    }
    changerTaille() {
      var ordre = ["S", "M", "L"], i = ordre.indexOf(this.reglage.taille);
      this.reglage.taille = ordre[(i + 1) % 3];
      this.garder();
      this.appliquerPlace();
      this.changement();
    }
    recoller() {
      this.reglage.flottant = false;
      this.garder();
      this.appliquerPlace();
      this.changement();
    }
    brancherPoignee() {
      var depart = null, dernierToucher = 0;
      this.poignee.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        var t = Date.now();
        if (t - dernierToucher < 350) { dernierToucher = 0; depart = null; this.recoller(); return; }
        dernierToucher = t;
        var r = this.getBoundingClientRect(), hote = this.offsetParent ? this.offsetParent.getBoundingClientRect() : { left: 0, top: 0 };
        depart = { x: e.clientX, y: e.clientY, gauche: r.left - hote.left, haut: r.top - hote.top, bouge: false };
        try { this.poignee.setPointerCapture(e.pointerId); } catch (x) { /* rien */ }
      });
      this.poignee.addEventListener("pointermove", (e) => {
        if (!depart) return;
        var dx = e.clientX - depart.x, dy = e.clientY - depart.y;
        if (!depart.bouge && Math.hypot(dx, dy) < 12) return;
        depart.bouge = true;
        this.reglage.flottant = true;
        this.reglage.x = Math.round(depart.gauche + dx);
        this.reglage.y = Math.round(depart.haut + dy);
        this.appliquerPlace();
      });
      var fin = () => { if (depart && depart.bouge) { this.garder(); this.changement(); } depart = null; };
      this.poignee.addEventListener("pointerup", fin);
      this.poignee.addEventListener("pointercancel", fin);
    }
    changement() { this.dispatchEvent(new CustomEvent("clavier-change", { bubbles: true, composed: true, detail: { ouvert: !this.hidden } })); }
    // ----- ouvrir, fermer, taper -----
    ouvrir(champ) {
      if (this.champ !== champ) {
        this.fermer(true);
        if (this.champ) this.champ.removeEventListener("input", this.suivre);
        this.champ = champ;
        champ.addEventListener("input", this.suivre);
      }
      this.proposer();
      if (!this.hidden) return;
      this.hidden = false;
      this.appliquerPlace();
      var racine = champ.getRootNode ? champ.getRootNode() : document;
      this.racine = racine;
      racine.addEventListener("pointerdown", this.dehors, true);
      this.changement();
    }
    fermer(silence) {
      if (this.racine) this.racine.removeEventListener("pointerdown", this.dehors, true);
      this.racine = null;
      this.fermerAccents();
      if (this.hidden) return;
      this.hidden = true;
      this.maj = false; this.majuscules();
      if (this.page !== "abc") { this.page = "abc"; this.dessinerTouches(); }
      if (!silence) this.dispatchEvent(new CustomEvent("clavier-change", { bubbles: true, composed: true, detail: { ouvert: false } }));
    }
    taper(k) {
      var c = this.champ;
      if (k === "Fermer") { this.fermer(); return; }
      if (k === "123" || k === "ABC") { this.page = k === "123" ? "123" : "abc"; this.dessinerTouches(); return; }
      if (!c) return;
      if (k === "Valider") { this.fermer(); c.dispatchEvent(new CustomEvent("valider", { bubbles: true })); return; }
      if (k === "⇧") { this.maj = !this.maj; this.majuscules(); return; }
      var debut = c.selectionStart == null ? c.value.length : c.selectionStart, fin = c.selectionEnd == null ? debut : c.selectionEnd;
      // Un retour arrière juste après une correction la défait : le mot tapé revient, la séparation reste.
      var a = this.annule; this.annule = null;
      if (k === "⌫" && a && debut === fin && debut === a.fin && c.value.slice(a.debut, a.fin) === a.corrige + a.sep) {
        c.setRangeText(a.original + a.sep, a.debut, a.fin, "end");
        c.dispatchEvent(new Event("input", { bubbles: true }));
        return;
      }
      if (/^[ .,;:!?)]$/.test(k) && debut === fin && this.page === "abc") {
        var avant = String(c.value || "").slice(0, debut), mot = (avant.match(/[A-Za-zÀ-ÿ]+$/) || [""])[0];
        var cor = mot ? clavierCorriger(mot) : null;
        if (cor && cor !== mot && avant.slice(-mot.length - 1, -mot.length) !== "'" ) {
          c.setRangeText(cor + k, debut - mot.length, debut, "end");
          this.annule = { original: mot, corrige: cor, sep: k, debut: debut - mot.length, fin: debut - mot.length + cor.length + 1 };
          c.dispatchEvent(new Event("input", { bubbles: true }));
          return;
        }
      }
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
