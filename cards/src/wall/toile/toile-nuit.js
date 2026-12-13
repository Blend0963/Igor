  // ----- la nuit du mur (croquis 126) -----
  // De 22 h à 6 h, ou quand la maison est éteinte (la règle de jobs/maison-eteinte.ts, lue par le serveur) :
  // des tons très sombres, l'heure, le réveil, ce qui est resté allumé avec son bouton (jeton ⚡). Quand la règle
  // éteint l'écran (même délai), la nuit passe au noir. Un toucher réveille : le noir montre la nuit, la nuit
  // laisse voir les écrans, pendant 30 s. « Accueil » réveille aussi.
  var TOILE_NUIT_CSS = [
    ".nuit { position: absolute; inset: 0; z-index: 40; background: #050505; color: #6d6862; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 30px; padding: 40px; box-sizing: border-box; }",
    ".nuit .h { font-family: var(--t-num); font-weight: 200; font-size: 220px; line-height: 1; color: #8a847b; }",
    ".nuit .reveil { font-size: 34px; } .nuit .reveil b { color: #a89a7a; font-weight: 400; }",
    ".nuit .restes { width: 100%; max-width: 860px; display: flex; flex-direction: column; gap: 12px; }",
    ".nuit .restes .t { font-size: 26px; color: #5a5650; } .nuit .restes .l { display: flex; align-items: center; justify-content: space-between; gap: 16px; font-size: 30px; }",
    ".nuit button.g { background: #151413; color: #a39d94; }",
    ".nuit .indice { font-size: 22px; color: #3c3936; }",
    ".nuit.noir { background: #000; } .nuit.noir > * { visibility: hidden; }"
  ].join("\n");
  function toileNuit(parent, toile, nav) {
    var n = el("div", "nuit", parent);
    n.hidden = true;
    var h = el("div", "h", n), reveil = el("div", "reveil", n), restes = el("div", "restes", n);
    el("div", "indice", n, "Touchez l'écran pour le réveiller");
    var bloc = null, eveille = 0, minuterie = null, cle = "";
    function decider() {
      var maintenant = Date.now();
      var actif = !!(bloc && bloc.active) && maintenant >= eveille;
      n.hidden = !actif;
      n.classList.toggle("noir", !!(actif && bloc.eteindre && n.dataset.vu !== "1"));
      if (actif) h.textContent = hhmm(new Date());
    }
    function dessiner() {
      reveil.replaceChildren();
      if (bloc && typeof bloc.reveil === "number") { reveil.appendChild(document.createTextNode("Réveil ")); el("b", "", reveil, hhmm(new Date(bloc.reveil))); }
      restes.replaceChildren();
      var l = (bloc && bloc.restes) || [];
      if (l.length) {
        el("div", "t", restes, l.length === 1 ? "Resté allumé ou ouvert" : "Restés allumés ou ouverts");
        l.forEach(function (r) {
          var ligne = el("div", "l", restes);
          el("span", "", ligne, r.nom);
          toileBoutonJeton(ligne, r.entite.indexOf("cover.") === 0 ? "Fermer" : "Éteindre", r.jeton, toile);
        });
      }
    }
    n.addEventListener("pointerdown", function (e) {
      if (e.target.closest && e.target.closest("button")) return;
      if (n.classList.contains("noir")) { n.dataset.vu = "1"; setTimeout(function () { delete n.dataset.vu; decider(); }, 30000); decider(); return; }
      eveille = Date.now() + 30000;
      if (nav && nav.reveil) nav.reveil();
      decider();
    });
    minuterie = setInterval(function () { if (!n.hidden || (bloc && bloc.active)) decider(); }, 1000);
    return {
      donner: function (b) {
        bloc = b && typeof b === "object" ? b : null;
        var k = JSON.stringify(bloc || {});
        if (k !== cle) { cle = k; dessiner(); }
        decider();
      },
      reveiller: function () { eveille = Date.now() + 30000; decider(); },
      cacher: function () { n.hidden = true; },
      arreter: function () { clearInterval(minuterie); }
    };
  }
