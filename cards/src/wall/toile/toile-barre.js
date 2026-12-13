  // ----- la barre du bas de la toile -----
  // Toujours là hors du verrou et de l'alarme : « Accueil » (ramène la veille, d'un seul toucher, quoi qu'il y ait
  // d'ouvert), « Maison » (l'écran de la Maison), « Demander à Igor » (le champ et le clavier), « Son » (toile-son.js),
  // le bouton d'extinction de l'écran (toile-veille.js), et le compteur du jour (« Aujourd'hui N · ≈ X c »).
  var TOILE_BARRE_CSS = [
    ".barre { position: absolute; left: 24px; right: 24px; bottom: 24px; height: calc(var(--barre-h) - 48px); z-index: 150; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 16px;",
    "  padding: 0 16px; background: var(--t-card); border: 1px solid var(--t-line); border-radius: 28px; }",
    ".barre .accueil { justify-self: start; display: inline-flex; align-items: center; gap: 10px; height: 80px; padding: 0 24px 0 18px; font-size: 27px; background: var(--t-card2); border-radius: 44px; }",
    ".barre .maison { display: inline-flex; align-items: center; gap: 10px; height: 80px; padding: 0 24px 0 18px; font-size: 27px; background: var(--t-card2); border-radius: 40px; }",
    ".barre .accueil svg, .barre .maison svg { width: 32px; height: 32px; fill: currentColor; }",
    ".barre .demande { display: inline-flex; align-items: center; gap: 14px; height: 88px; padding: 0 28px; border-radius: 44px; background: var(--t-red); color: #fff; font-size: 27px; font-weight: 500; }",
    ".barre .demande .oeil { width: 34px; height: 34px; border-color: #fff; } .barre .demande .oeil i { background: #fff; }",
    ".barre .compteur { justify-self: end; text-align: right; color: var(--t-dim); font-size: 20px; line-height: 1.3; }",
    ".barre .compteur b { color: var(--t-fg); font-weight: 500; font-family: var(--t-num); }"
  ].join("\n");
  function toileBarre(parent, actions) {
    var b = el("div", "barre", parent);
    // À gauche : « Accueil », puis le bouton du son (toile-son.js) quand le site le propose.
    var gauche = el("div", "gauche", b);
    var acc = el("button", "accueil", gauche);
    acc.type = "button";
    acc.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M12 3 2 11.5h3V21h5.5v-6h3v6H19v-9.5h3z'/></svg>";
    el("span", "", acc, "Accueil");
    acc.addEventListener("click", function () { actions.accueil(); });
    // « Maison » : l'écran de la Maison (l'action `maison` de la toile, à défaut l'accueil puis l'écran par IgorToileEcrans).
    var mai = el("button", "maison", gauche);
    mai.type = "button";
    mai.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z'/></svg>";
    el("span", "", mai, "Maison");
    mai.addEventListener("click", function () {
      if (actions.maison) { actions.maison(); return; }
      actions.accueil();
      var e = window.IgorToileEcrans && window.IgorToileEcrans.courant;
      if (e && e.aller) e.aller("maison");
    });
    var dem = el("button", "demande", b);
    dem.type = "button";
    toileOeil(dem, false);
    el("span", "", dem, "Demander à Igor");
    dem.addEventListener("click", function () { actions.demander(); });
    var cpt = el("div", "compteur", b);
    var l1 = el("div", "", cpt), l2 = el("div", "", cpt);
    return {
      el: b,
      gauche: gauche,
      compteur: function (c) {
        if (!c || typeof c.aujourdhui !== "number") { l1.textContent = ""; l2.textContent = ""; return; }
        l1.textContent = "Aujourd'hui ";
        el("b", "", l1, String(c.aujourdhui));
        var cts = Number(c.estimation_centimes) || 0;
        l2.textContent = "≈ " + toileNombre(Math.round(cts * 10) / 10) + " c" + (c.plafond ? " · plafond " + c.plafond : "");
      }
    };
  }
