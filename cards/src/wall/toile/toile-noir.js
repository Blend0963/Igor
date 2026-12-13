  // ----- le noir de la maison éteinte -----
  // Plus d'écran Nuit ni d'horaire. Seule la règle « maison éteinte » (jobs/maison-eteinte.ts : lumières, vidéoprojecteur
  // éteints, volets fermés, 2 min) met l'écran au noir. Un toucher rallume le mur normal ; il ne se rééteint qu'après
  // 2 min sans aucun toucher, si la maison est toujours éteinte.
  var TOILE_NOIR_MS = 120000;
  var TOILE_NOIR_CSS = ".noir-maison { position: absolute; inset: 0; z-index: 40; background: #000; }";
  function toileNoir(parent, toile, nav) {
    var n = el("div", "noir-maison", parent);
    n.hidden = true;
    var eteinte = false, manuel = false, eveille = 0, minuterie = null;
    function decider() { n.hidden = !(manuel || (eteinte && Date.now() >= eveille)); }
    function toucher() { eveille = Date.now() + TOILE_NOIR_MS; decider(); }
    // Tout toucher, noir ou non, repousse l'extinction ; celui qui tombe sur le noir le lève sans rien actionner dessous.
    function surToucher(e) {
      var etaitNoir = !n.hidden;
      manuel = false;
      toucher();
      if (etaitNoir) { e.stopPropagation(); e.preventDefault(); if (nav && nav.reveil) nav.reveil(); }
    }
    document.addEventListener("pointerdown", surToucher, true);
    minuterie = setInterval(decider, 1000);
    return {
      donner: function (noir) { eteinte = noir === true; decider(); },
      // Le bouton ⏻ : le même voile noir tout de suite, sans attendre la règle ; un toucher le lève.
      eteindre: function () { manuel = true; decider(); },
      reveiller: function () { manuel = false; toucher(); },
      cacher: function () { manuel = false; n.hidden = true; },
      arreter: function () { clearInterval(minuterie); document.removeEventListener("pointerdown", surToucher, true); }
    };
  }
