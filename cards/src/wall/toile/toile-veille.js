  // ----- « Éteindre l'écran » : un rond de la barre du mur -----
  // Demande au site d'éteindre CE mur (`POST /toile/ecran/veille`) ; le service d'écran du mur coupe l'écran,
  // et le premier toucher le rallume (si la maison est éteinte, il se rééteint après 30 s sans toucher).
  // Un refus du site se dit sur le bouton, en ambre, 4 s. Aucune donnée de la maison ici.
  var TOILE_VEILLE_CSS = [
    ".barre .veille { display: inline-grid; place-items: center; width: 88px; height: 88px; padding: 0; background: var(--t-card2); border-radius: 44px; color: var(--t-fg); }",
    ".barre .veille svg { width: 36px; height: 36px; fill: currentColor; }",
    ".barre .veille.rate { color: var(--t-amber); box-shadow: inset 0 0 0 2px var(--t-amber); }"
  ].join("\n");
  function toileBoutonVeille(parent, actions) {
    var b = el("button", "veille", parent);
    b.type = "button";
    var NOM = "Éteindre l'écran";
    b.setAttribute("aria-label", NOM);
    b.title = NOM;
    b.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M11 2h2v10h-2zm-4.2 3.2 1.4 1.4A6 6 0 1 0 15.8 6.6l1.4-1.4A8 8 0 1 1 6.8 5.2z'/></svg>";
    var minuterie = null;
    function dire(rate) {
      clearTimeout(minuterie);
      b.classList.toggle("rate", rate);
      var t = rate ? "L'écran ne s'éteint pas d'ici" : NOM;
      b.setAttribute("aria-label", t); b.title = t;
      if (rate) minuterie = setTimeout(function () { dire(false); }, 4000);
    }
    b.addEventListener("click", function () {
      Promise.resolve(actions.poster(actions.api() + "/toile/ecran/veille", {}))
        .then(function (x) { dire(!(x && x.ok)); })
        .catch(function () { dire(true); });
    });
    return b;
  }
