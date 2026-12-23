  // ----- le noir de la maison éteinte -----
  // Plus d'écran Nuit ni d'horaire. Seule la règle « maison éteinte » (jobs/maison-eteinte.ts : lumières, vidéoprojecteur
  // éteints, volets fermés, 2 min) met l'écran au noir. Un toucher rallume le mur normal ; il ne se rééteint qu'après
  // 2 min sans aucun toucher, si la maison est toujours éteinte.
  var TOILE_NOIR_MS = 120000;
  // 0.90.2 : au-dessus de tout (le dock à 150, les pièces, les bulles d'alerte, le clavier) ; avant, 40 : le dock restait par-dessus.
  var TOILE_NOIR_CSS = ".noir-maison { position: absolute; inset: 0; z-index: 900; background: #000; }\n" +
    // Croquis 193 : la maison éteinte garde l'heure, à peine éclairée, et la maquette en veilleuse. Le bouton ⏻, lui, met l'écran au noir.
    ".noir-maison .corps-n { display: none; } .noir-maison.veilleuse { background: #070707; animation: m-fondu .5s ease; } .noir-maison.veilleuse .corps-n { display: block; } .noir-maison .corps-n > .trou { position: absolute; left: 0; right: 0; top: 640px; height: 820px; } " +
    ".noir-maison .corps-n > .h { position: absolute; left: 0; right: 0; top: 300px; text-align: center; font: 300 230px var(--t-num); line-height: normal; font-variant-numeric: tabular-nums; letter-spacing: -.045em; color: #6b665e; } .noir-maison .corps-n > .d { position: absolute; left: 0; right: 0; top: 556px; text-align: center; font-size: 30px; color: #57534c; }";
  function toileNoir(parent, toile, nav) {
    // Monté à la racine de la toile (pas dans la boîte des écrans, qui s'arrête au-dessus du dock) : il couvre tout.
    var n = el("div", "noir-maison", parent);
    n.hidden = true;
    var corps = el("div", "corps-n", n), heure = el("div", "h", corps), date = el("div", "d", corps), trou = el("div", "trou", corps), plan = nav && nav.plan, pose = false;
    var eteinte = false, manuel = false, eveille = 0, minuterie = null, avaleJusqua = 0;
    function decider() {
      n.hidden = !(manuel || (eteinte && Date.now() >= eveille));
      meteoSceneRaison("veille", !n.hidden); // le ciel dessiné de la météo s'arrête quand le mur est au noir
      var veilleuse = !n.hidden && !manuel;
      n.classList.toggle("veilleuse", veilleuse);
      if (veilleuse) { var t = new Date(); heure.textContent = hhmm(t); date.textContent = TOILE_JOURS[t.getDay()] + " " + t.getDate() + " " + TOILE_MOIS[t.getMonth()]; }
      if (!n.hidden) { var r = toile.r || (parent.getRootNode && parent.getRootNode()); if (r && r.appendChild && n.parentNode !== r) r.appendChild(n); }
      // La maquette vient sur la page de la nuit, et retourne d'où elle venait. Au noir complet, elle ne dessine rien.
      if (plan && (pose !== (n.hidden ? false : veilleuse ? "nuit" : "noir"))) {
        pose = n.hidden ? false : veilleuse ? "nuit" : "noir";
        if (pose === "nuit" && plan.a()) plan.poser(trou, "nuit"); else if (pose) plan.cacher(); else if (nav.quitter) nav.quitter();
      }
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
      cacher: function () { manuel = false; n.hidden = true; n.classList.remove("veilleuse"); pose = false; },
      arreter: function () { clearInterval(minuterie); document.removeEventListener("pointerdown", surToucher, true); ["pointerup", "click", "mouseup", "touchend"].forEach(function (t) { document.removeEventListener(t, avaler, true); }); }
    };
  }
