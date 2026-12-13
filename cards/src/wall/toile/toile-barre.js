  // ----- la barre du bas de la toile -----
  // Toujours là hors du verrou et de l'alarme : « Accueil » (ramène la veille, d'un seul toucher, quoi qu'il y ait
  // d'ouvert), « Maison » (l'écran de la Maison), « Demander à Igor » (le champ et le clavier), « Son » (toile-son.js),
  // « Tout » (la grille des onglets, toile-onglets.js), le bouton d'extinction de l'écran (toile-veille.js), et le
  // compteur du jour (« Aujourd'hui N · ≈ X c »).
  // Tout tient sur la largeur du mur (1080 px), « Son » et « Éteindre » compris : les boutons de gauche sont des
  // pavés icône sur libellé, « Demander à Igor » prend la place qui reste (sur deux lignes s'il le faut), le
  // compteur rétrécit. Les sélecteurs « .barre > .gauche > … » l'emportent sur ceux de toile-son.js et toile-veille.js.
  var TOILE_BARRE_CSS = [
    ".barre { position: absolute; left: 24px; right: 24px; bottom: 24px; height: calc(var(--barre-h) - 48px); z-index: 150; display: flex; align-items: center; gap: 14px;",
    "  padding: 0 14px; background: var(--t-card); border: 1px solid var(--t-line); border-radius: 28px; box-sizing: border-box; }",
    ".barre > .gauche { flex: none; display: flex; align-items: center; gap: 8px; }",
    ".barre > .gauche > button { display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; width: 96px; height: 96px; padding: 0; font-size: 19px; line-height: 1.1; background: var(--t-card2); border-radius: 24px; color: var(--t-fg); }",
    ".barre > .gauche > button[hidden] { display: none; }",
    ".barre > .gauche > button svg { width: 34px; height: 34px; fill: currentColor; }",
    ".barre > .gauche > .tout.on { background: var(--t-fg); color: #161513; }",
    ".barre > .demande { flex: 1 1 auto; min-width: 0; display: inline-flex; align-items: center; justify-content: center; gap: 12px; height: 96px; padding: 0 18px; border-radius: 48px; background: var(--t-red); color: #fff; font-size: 25px; font-weight: 500; line-height: 1.15; text-align: left; }",
    ".barre > .demande .oeil { width: 34px; height: 34px; border-color: #fff; flex: none; } .barre > .demande .oeil i { background: #fff; }",
    ".barre > .compteur { flex: 0 1 auto; min-width: 0; max-width: 170px; text-align: right; color: var(--t-dim); font-size: 19px; line-height: 1.3; overflow: hidden; }",
    ".barre > .compteur b { color: var(--t-fg); font-weight: 500; font-family: var(--t-num); }"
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
    // « Maison » : l'écran de la Maison (l'action `maison` que la toile passe : elle ouvre l'écran, sans passer par la fenêtre globale).
    var mai = el("button", "maison", gauche);
    mai.type = "button";
    mai.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 0h7v7h-7z'/></svg>";
    el("span", "", mai, "Maison");
    mai.addEventListener("click", function () { actions.maison(); });
    // « Tout » : la grille des onglets (toile-onglets.js).
    var tout = el("button", "tout", gauche);
    tout.type = "button";
    tout.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='" + ONGLETS_ICONES.tout + "'/></svg>";
    el("span", "", tout, "Tout");
    tout.setAttribute("aria-label", "Tous les onglets");
    tout.addEventListener("click", function () { if (actions.tout) actions.tout(); });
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
      tout: tout,
      compteur: function (c) {
        if (!c || typeof c.aujourdhui !== "number") { l1.textContent = ""; l2.textContent = ""; return; }
        l1.textContent = "Aujourd'hui ";
        el("b", "", l1, String(c.aujourdhui));
        var cts = Number(c.estimation_centimes) || 0;
        l2.textContent = "≈ " + toileNombre(Math.round(cts * 10) / 10) + " c" + (c.plafond ? " · plafond " + c.plafond : "");
      }
    };
  }
