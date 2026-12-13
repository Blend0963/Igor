  // ----- l'Explorer du mur : un appui long n'importe où sur la carte (comme l'application) -----
  // Le doigt reste 600 ms sans bouger sur le fond de la carte : la petite fiche du point touché (son adresse par
  // le géocodage inverse d'igor-geo quand il en a un, `car_limit` : la rue et la ville de TomTom ; sinon les
  // coordonnées arrondies), avec « Itinéraire jusqu'ici » (le trajet en quatre modes) et l'envoi au téléphone.
  // Le glisser, le pincer (un second doigt) et le toucher d'un repère restent ceux de la carte : un doigt qui bouge
  // de plus de 12 px, un second doigt ou le doigt levé avant 600 ms annulent l'appui ; un appui sur un repère, un
  // bouton ou un panneau (tout ce qui n'est pas le fond de la carte) n'en est pas un. Le clic qui suit un appui
  // long est avalé : il ne touche aucun repère.
  var EX_APPUI_MS = 600, EX_APPUI_PX = 12;
  function exAppuiLong(cadre, quand) {
    var t = null, x0 = 0, y0 = 0, doigts = {}, avale = 0;
    function annuler() { if (t) { clearTimeout(t); t = null; } }
    function fond(e) { var c = e.composedPath ? e.composedPath()[0] : e.target; return !!c && c.tagName === "CANVAS"; }
    cadre.addEventListener("pointerdown", function (e) {
      if (e.isPrimary) doigts = {};
      doigts[e.pointerId] = true;
      if (Object.keys(doigts).length > 1 || e.button > 0 || !fond(e)) { annuler(); return; }
      x0 = e.clientX; y0 = e.clientY;
      annuler();
      t = setTimeout(function () { t = null; avale = Date.now(); quand(x0, y0); }, EX_APPUI_MS);
    }, true);
    cadre.addEventListener("pointermove", function (e) { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > EX_APPUI_PX) annuler(); }, true);
    function lever(e) { delete doigts[e.pointerId]; annuler(); }
    cadre.addEventListener("pointerup", lever, true);
    cadre.addEventListener("pointercancel", lever, true);
    cadre.addEventListener("click", function (e) { if (avale && Date.now() - avale < 1500) { avale = 0; e.stopPropagation(); e.preventDefault(); } }, true);
    // L'appui long du doigt ouvre aussi le menu du navigateur du kiosque : jamais sur la carte.
    cadre.addEventListener("contextmenu", function (e) { if (fond(e)) e.preventDefault(); }, true);
    return { vientDAppuyer: function () { return !!avale && Date.now() - avale < 1500; } };
  }
  // « 45,76312 N, 4,84521 E » : cinq décimales (un mètre), à la française.
  function exCoordonnees(p) {
    function n(v, pos, neg) { return Math.abs(v).toFixed(5).replace(".", ",") + " " + (v >= 0 ? pos : neg); }
    return n(p.lat, "N", "S") + ", " + n(p.lon, "E", "O");
  }
  // L'adresse du point : la rue et la ville que rend `car_limit` (TomTom, clé `traffic_key` d'igor-geo), la
  // position arrondie au dix-millième (une dizaine de mètres, comme le cache d'igor-geo). Rien : null.
  function exAdresse(geo, p) {
    var r4 = function (x) { return Math.round(x * 10000) / 10000; };
    return geo.appeler("car_limit", { latitude: r4(p.lat), longitude: r4(p.lon) }).then(function (r) {
      if (!r || r.ok !== true) return null;
      var a = [exTexte(r.street, 60), exTexte(r.town, 40)].filter(Boolean).join(", ");
      return a ? a.slice(0, 60) : null;
    }, function () { return null; });
  }
  function exFichePoint(f, p, ctx) {
    if (!p.complet) { exVignette(f, p, ctx, true); return; }
    if (f.parentNode) f.parentNode.classList.remove("vig");
    var coord = exCoordonnees(p);
    var sous = exTete(f, "lieu", p.adresse || "Ce point", p.adresse ? coord : "Recherche de l'adresse…", function () { ctx.fermer(); }, ctx);
    var titre = f.querySelector(".tete .n");
    var m = ctx.maison();
    if (m) { var puces = el("div", "puces", f); el("span", "", puces, "Maison · " + exCap(m, p) + " · " + exMetres(exDistance(m, p))); }
    var actions = el("div", "actions", f);
    exBouton(actions, "Itinéraire jusqu'ici", "prem", function () { ctx.itineraire(p); });
    var second = el("div", "actions second", f);
    var etat = el("div", "etat", f);
    exEnvoyer(second, ctx, p, null, etat);
    ctx.carte.epingler(p);
    if (p.adresse !== undefined) { if (!p.adresse) sous.textContent = coord; return; }
    exAdresse(ctx.geo, p).then(function (a) {
      p.adresse = a || "";
      if (a) p.name = a;
      if (!f.isConnected) return;
      if (a) { titre.textContent = a; sous.textContent = coord; } else sous.textContent = coord;
    });
  }
