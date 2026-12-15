  // ----- le noir de la maison éteinte -----
  // Plus d'écran Nuit ni d'horaire. Seule la règle « maison éteinte » (jobs/maison-eteinte.ts : lumières, vidéoprojecteur
  // éteints, volets fermés, 2 min) met l'écran au noir. Un toucher rallume le mur normal ; il ne se rééteint qu'après
  // 2 min sans aucun toucher, si la maison est toujours éteinte.
  var TOILE_NOIR_MS = 120000;
  // 0.90.2 : au-dessus de tout (le dock à 150, les pièces, les bulles d'alerte, le clavier) ; avant, 40 : le dock restait par-dessus.
  var TOILE_NOIR_CSS = ".noir-maison { position: absolute; inset: 0; z-index: 900; background: #000; }";
  function toileNoir(parent, toile, nav) {
    // Monté à la racine de la toile (pas dans la boîte des écrans, qui s'arrête au-dessus du dock) : il couvre tout.
    var n = el("div", "noir-maison", parent);
    n.hidden = true;
    var eteinte = false, manuel = false, eveille = 0, minuterie = null, avaleJusqua = 0;
    function decider() {
      n.hidden = !(manuel || (eteinte && Date.now() >= eveille));
      meteoSceneRaison("veille", !n.hidden); // le ciel dessiné de la météo s'arrête quand le mur est au noir
      if (!n.hidden) { var r = toile.r || (parent.getRootNode && parent.getRootNode()); if (r && r.appendChild && n.parentNode !== r) r.appendChild(n); }
    }
    function toucher() { eveille = Date.now() + TOILE_NOIR_MS; decider(); }
    // Tout toucher, noir ou non, repousse l'extinction ; celui qui tombe sur le noir le lève sans rien actionner dessous.
    function surToucher(e) {
      var etaitNoir = !n.hidden;
      manuel = false;
      toucher();
      if (etaitNoir) { avaleJusqua = Date.now() + 700; e.stopPropagation(); e.preventDefault(); if (nav && nav.reveil) nav.reveil(); }
    }
    // Le voile se lève dès le toucher : le « click » qui suit tomberait sur le bouton dessous, on l'avale.
    function avaler(e) { if (Date.now() < avaleJusqua) { e.stopPropagation(); e.preventDefault(); } }
    document.addEventListener("pointerdown", surToucher, true);
    ["pointerup", "click", "mouseup", "touchend"].forEach(function (t) { document.addEventListener(t, avaler, true); });
    minuterie = setInterval(decider, 1000);
    return {
      donner: function (noir) { eteinte = noir === true; decider(); },
      // Le bouton ⏻ : le même voile noir tout de suite, sans attendre la règle ; un toucher le lève.
      eteindre: function () { manuel = true; decider(); },
      reveiller: function () { manuel = false; toucher(); },
      cacher: function () { manuel = false; n.hidden = true; },
      arreter: function () { clearInterval(minuterie); document.removeEventListener("pointerdown", surToucher, true); ["pointerup", "click", "mouseup", "touchend"].forEach(function (t) { document.removeEventListener(t, avaler, true); }); }
    };
  }
