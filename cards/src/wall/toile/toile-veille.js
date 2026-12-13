  // ----- « Éteindre l'écran » : un rond de la barre du mur -----
  // Demande au site d'éteindre CE mur (`POST /toile/ecran/veille`) ; le service d'écran du mur coupe l'écran,
  // et le premier toucher le rallume (si la maison est éteinte, il se rééteint après 30 s sans toucher).
  // Un refus du site se dit sur le bouton, en ambre, 4 s. Aucune donnée de la maison ici.
  // 0.90.0 : le site attend l'accusé de réception de l'agent du mur (5 s) ; sans lui (504, ou rien en 8 s) le bouton
  // dit « L'écran n'a pas répondu », en toutes lettres au-dessus de la barre (un « title » ne se lit pas au doigt).
  var TOILE_VEILLE_CSS = [
    ".barre .veille { display: inline-grid; place-items: center; width: 80px; height: 80px; padding: 0; background: var(--t-card2); border-radius: 40px; color: var(--t-fg); }",
    ".barre .veille svg { width: 36px; height: 36px; fill: currentColor; }",
    ".barre .veille.rate { color: var(--t-amber); box-shadow: inset 0 0 0 2px var(--t-amber); }",
    ".barre .veille-dit { position: absolute; left: 16px; bottom: calc(100% + 14px); max-width: 70%; padding: 14px 26px; font-size: 26px; line-height: 1.25; color: var(--t-amber); background: var(--t-card); border: 2px solid var(--t-amber); border-radius: 28px; }"
  ].join("\n");
  function toileBoutonVeille(parent, actions) {
    var b = el("button", "veille", parent);
    b.type = "button";
    var NOM = "Éteindre l'écran";
    b.setAttribute("aria-label", NOM);
    b.title = NOM;
    b.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='M11 2h2v10h-2zm-4.2 3.2 1.4 1.4A6 6 0 1 0 15.8 6.6l1.4-1.4A8 8 0 1 1 6.8 5.2z'/></svg>";
    var minuterie = null;
    var dit = el("span", "veille-dit", parent);
    dit.hidden = true; dit.setAttribute("role", "status");
    function dire(rate, texte) {
      clearTimeout(minuterie);
      b.classList.toggle("rate", rate);
      var t = rate ? texte : NOM;
      b.setAttribute("aria-label", t); b.title = t;
      dit.hidden = !rate; dit.textContent = rate ? texte : "";
      if (rate) minuterie = setTimeout(function () { dire(false); }, 4000);
    }
    var envoi = 0;
    b.addEventListener("click", function () {
      var n = ++envoi, fini = false;
      function fin(rate, texte) { if (fini || n !== envoi) return; fini = true; dire(rate, texte); }
      // Le site répond après l'accusé de l'agent (5 s au plus) : sans réponse en 8 s, l'écran n'a pas répondu.
      var garde = setTimeout(function () { fin(true, "L'écran n'a pas répondu"); }, 8000);
      Promise.resolve(actions.poster(actions.api() + "/toile/ecran/veille", {}))
        .then(function (x) {
          clearTimeout(garde);
          if (x && x.ok) fin(false);
          else if (x && x.status === 504) fin(true, "L'écran n'a pas répondu");
          else fin(true, "L'écran ne s'éteint pas d'ici");
        })
        .catch(function () { clearTimeout(garde); fin(true, "L'écran ne s'éteint pas d'ici"); });
    });
    return b;
  }
