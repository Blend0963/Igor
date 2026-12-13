  // ----- les écrans du mur (croquis 126, équipe B1) -----
  // Hors d'une réponse d'Igor, le mur montre trois écrans côte à côte : Maison (à gauche), l'accueil (au milieu),
  // l'Explorer (à droite), et les Récents qui montent par-dessous. « Le doigt pousse » : glisser vers la gauche
  // amène l'Explorer, vers la droite la Maison, vers le haut les Récents ; sur l'Explorer, seulement depuis le bord
  // gauche (la carte garde ses gestes). Une rangée « ‹ Maison · ●●● · Récents · Explorer › » est toujours là et se
  // touche. « Accueil » (la barre du bas) ramène toujours l'accueil ; sans toucher pendant 2 min, il revient seul.
  // La nuit (toile-nuit.js) se pose par-dessus. Remplace la veille (toile-veille.js) : même façon de s'en servir.
  // B2 accroche ses écrans par window.IgorToileEcrans.enregistrer("travail" | "mini-lecteur", fabrique).
  var TOILE_ECRANS_RETOUR_MS = 120000;
  var TOILE_ECRANS_FABRIQUES = {};
  window.IgorToileEcrans = window.IgorToileEcrans || {
    // "travail" : fabrique(toile) → la carte du mode Travail (ses méthodes `ouvrir` et `quitter` servent la bascule).
    // "mini-lecteur" : fabrique(toile, montrer) → le mini-lecteur ; `montrer(false)` cache sa case quand rien ne joue.
    enregistrer: function (nom, fabrique) {
      if ((nom !== "travail" && nom !== "mini-lecteur") || typeof fabrique !== "function") return false;
      TOILE_ECRANS_FABRIQUES[nom] = fabrique;
      return true;
    },
    fabrique: function (nom) { return TOILE_ECRANS_FABRIQUES[nom] || null; }
  };
  var TOILE_ECRANS_CSS = [
    ".ecrans { position: absolute; left: 0; right: 0; top: 0; bottom: var(--barre-h); overflow: hidden; }",
    ".ecrans .piste { position: absolute; left: 0; top: 0; bottom: 96px; width: 3240px; display: flex; transition: transform 0.28s ease-out; touch-action: pan-y; }",
    ".ecrans .pan { flex: 0 0 1080px; height: 100%; box-sizing: border-box; padding: 40px 40px 16px; overflow-y: auto; position: relative; }",
    ".ecrans .pan.explorer { padding: 0; overflow: hidden; }",
    ".ecrans .rangee { position: absolute; left: 24px; right: 24px; bottom: 8px; height: 80px; display: flex; align-items: center; justify-content: space-between; gap: 12px; z-index: 20; }",
    ".ecrans .rangee button { height: 72px; min-width: 64px; padding: 0 26px; font-size: 26px; border-radius: 36px; background: var(--t-card); color: var(--t-dim); }",
    ".ecrans .rangee .points { display: flex; gap: 14px; } .ecrans .rangee .points i { width: 14px; height: 14px; border-radius: 50%; background: var(--t-line); } .ecrans .rangee .points i.on { background: var(--t-fg); }",
    ".ecrans h2 { margin: 0 0 18px; font-family: var(--t-font); font-weight: 500; font-size: 34px; color: var(--t-fg); }",
    ".ecrans .carte { background: var(--t-card); border: 1px solid var(--t-line); border-radius: 24px; padding: 22px 26px; margin-bottom: 20px; }",
    ".ecrans .carte .t { color: var(--t-dim); font-size: 22px; letter-spacing: 0.04em; text-transform: uppercase; margin-bottom: 12px; }",
    ".ecrans .vide { color: var(--t-mute); font-size: 24px; }",
    ".ecrans button.g { height: 72px; min-width: 64px; padding: 0 24px; font-size: 26px; border-radius: 18px; background: var(--t-card2); color: var(--t-fg); }",
    ".ecrans button.g.rouge { background: var(--t-red); color: #fff; } .ecrans button.g.on { " + TOILE_CHOISI + " }",
    ".ecrans .p-etat { color: var(--t-dim); font-size: 22px; margin-left: 10px; } .ecrans .p-etat.err { color: var(--t-red); }",
    ".ecrans .p-confirmer { display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap; } .ecrans .p-confirmer button { height: 72px; min-width: 120px; font-size: 24px; border-radius: 18px; background: var(--t-card2); } .ecrans .p-confirmer button.oui { background: var(--t-red); color: #fff; }",
    ".ecrans .tiroir { position: absolute; left: 0; right: 0; bottom: 0; top: 120px; z-index: 30; background: var(--t-bg); border-top: 1px solid var(--t-line); border-radius: 32px 32px 0 0; padding: 28px 40px; overflow-y: auto; transform: translateY(100%); transition: transform 0.28s ease-out; }",
    ".ecrans .tiroir.ouvert { transform: none; }",
    ".confirmer-voile { position: absolute; left: 0; right: 0; top: 0; bottom: var(--barre-h); z-index: 300; background: rgba(0,0,0,0.6); display: grid; place-items: center; }",
    ".confirmer { background: var(--t-card); border: 1px solid var(--t-line); border-radius: 28px; padding: 32px; width: 760px; display: flex; flex-direction: column; gap: 26px; font-size: 32px; }",
    ".confirmer .bt { display: flex; gap: 16px; justify-content: flex-end; } .confirmer button { height: 88px; min-width: 200px; font-size: 28px; border-radius: 20px; background: var(--t-card2); color: var(--t-fg); } .confirmer button.rouge { background: var(--t-red); color: #fff; }",
    "@media (prefers-reduced-motion: reduce) { .ecrans .piste, .ecrans .tiroir { transition: none; } }"
  ].join("\n");
  // La confirmation d'une action lourde passée par /service (site-hass.js, 409 {confirmer}) : un toucher de plus.
  // Le voile s'arrête au-dessus de la barre du bas : « Accueil » reste au doigt, et vaut « Annuler ».
  var TOILE_CONFIRMATIONS = [];
  function toileConfirmerAnnuler() { TOILE_CONFIRMATIONS.splice(0).forEach(function (annuler) { annuler(); }); }
  function toileConfirmer(parent, question) {
    return new Promise(function (fin) {
      var voile = el("div", "confirmer-voile", parent), boite = el("div", "confirmer", voile);
      var annuler = function () { voile.remove(); fin(false); };
      var clore = function () { var i = TOILE_CONFIRMATIONS.indexOf(annuler); if (i >= 0) TOILE_CONFIRMATIONS.splice(i, 1); };
      TOILE_CONFIRMATIONS.push(annuler);
      el("div", "q", boite, String(question || "Confirmer ?").slice(0, 160));
      var bt = el("div", "bt", boite);
      var non = el("button", "g", bt, "Annuler"); non.type = "button";
      var oui = el("button", "g rouge", bt, "Confirmer"); oui.type = "button";
      non.addEventListener("click", function () { clore(); voile.remove(); fin(false); });
      oui.addEventListener("click", function () { clore(); voile.remove(); fin(true); });
    });
  }
  function toileEcrans(parent, toile) {
    window.IgorConfirmer = function (q) { return toileConfirmer(parent, q); };
    var boite = el("div", "ecrans", parent);
    boite.hidden = true;
    var piste = el("div", "piste", boite);
    var pans = [el("div", "pan maison", piste), el("div", "pan accueil", piste), el("div", "pan explorer", piste)];
    var noms = ["maison", "accueil", "explorer"];
    var ici = 1, dernier = Date.now(), lecture = null, retour = null, hassCourant = null;
    var accueil = toileAccueil(pans[1], toile, { recents: function () { ouvrirRecents(); }, aller: function (n) { aller(noms.indexOf(n)); }, relire: function () { lireAccueil(); } });
    var maison = toileMaison(pans[0], toile);
    var explorer = toileExplorer(pans[2], toile);
    // La rangée d'indication : toujours visible, chaque mot se touche.
    var rangee = el("div", "rangee", boite);
    var bm = el("button", "vers-maison", rangee, "‹ Maison"); bm.type = "button";
    var points = el("div", "points", rangee);
    [0, 1, 2].forEach(function () { el("i", "", points); });
    var br = el("button", "vers-recents", rangee, "Récents"); br.type = "button";
    var be = el("button", "vers-explorer", rangee, "Explorer ›"); be.type = "button";
    bm.addEventListener("click", function () { aller(ici === 0 ? 1 : 0); });
    be.addEventListener("click", function () { aller(ici === 2 ? 1 : 2); });
    br.addEventListener("click", function () { if (recents.ouvert()) fermerRecents(); else ouvrirRecents(); });
    var tiroir = el("div", "tiroir", boite);
    var recents = toileRecents(tiroir, toile, { fermer: function () { fermerRecents(); } });
    var nuit = toileNuit(boite, toile, { reveil: function () { dernier = Date.now(); } });
    function aller(i) {
      if (i < 0 || i > 2) return;
      ici = i;
      boite.dataset.ecran = noms[i];
      piste.style.transform = "translateX(" + (-1080 * i) + "px)";
      [].forEach.call(points.children, function (p, k) { p.classList.toggle("on", k === i); });
      bm.textContent = i === 0 ? "Accueil ›" : "‹ Maison";
      be.textContent = i === 2 ? "‹ Accueil" : "Explorer ›";
      if (i === 0) maison.montrer(); else maison.cacher();
      if (i === 2) explorer.montrer(hassCourant); else explorer.cacher();
      if (toile.fermerTout) toile.fermerTout();
    }
    function ouvrirRecents() { tiroir.classList.add("ouvert"); boite.dataset.tiroir = "recents"; recents.lire(); }
    function fermerRecents() { tiroir.classList.remove("ouvert"); delete boite.dataset.tiroir; }
    // Les gestes : « le doigt pousse ».
    var depart = null;
    piste.addEventListener("pointerdown", function (e) {
      var bord = ici === 2 && e.clientX > 80;
      depart = bord ? null : { x: e.clientX, y: e.clientY };
    });
    piste.addEventListener("pointerup", function (e) {
      if (!depart) return;
      var dx = e.clientX - depart.x, dy = e.clientY - depart.y;
      depart = null;
      if (Math.abs(dx) > 120 && Math.abs(dx) > Math.abs(dy) * 1.5) aller(ici + (dx < 0 ? 1 : -1));
      else if (ici === 1 && dy < -150 && Math.abs(dy) > Math.abs(dx) * 1.5) ouvrirRecents();
    });
    piste.addEventListener("pointercancel", function () { depart = null; });
    // Tout toucher compte : 2 min sans toucher, retour à l'accueil.
    boite.addEventListener("pointerdown", function () { dernier = Date.now(); }, true);
    function lireAccueil() {
      toile.demander_(toile.api + "/toile/accueil").then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (a) {
        if (!a || boite.hidden) return;
        accueil.panne(false);
        accueil.donnees(a);
        nuit.donner(a.nuit || null);
        explorer.envoyerPermis(!!a.envoyer);
      }).catch(function (s) {
        // Verrouillé (403) ou session finie (401) : la sonde s'en charge. Sinon, une panne se dit (« Réessayer »).
        if (s !== 401 && s !== 403 && !boite.hidden) accueil.panne(true, lireAccueil);
      });
    }
    var api = {
      reglage: function () { /* la veille d'avant ; plus rien à régler */ },
      montrer: function () {
        if (!boite.hidden) return;
        boite.hidden = false;
        aller(1); fermerRecents();
        dernier = Date.now();
        accueil.montrer();
        lireAccueil();
        clearInterval(lecture); clearInterval(retour);
        lecture = setInterval(lireAccueil, 30000);
        retour = setInterval(function () {
          if (boite.hidden) return;
          accueil.tic();
          if ((ici !== 1 || recents.ouvert()) && Date.now() - dernier >= TOILE_ECRANS_RETOUR_MS) { aller(1); fermerRecents(); }
        }, 1000);
      },
      cacher: function () {
        boite.hidden = true;
        clearInterval(lecture); clearInterval(retour);
        maison.cacher(); explorer.cacher(); nuit.cacher(); accueil.cacher();
      },
      // « Accueil » : l'accueil, Récents fermés, la nuit réveillée.
      accueil: function () { dernier = Date.now(); aller(1); fermerRecents(); nuit.reveiller(); accueil.fermerPanneaux(); },
      hass: function (h) { hassCourant = h; explorer.hass(h); accueil.hass(h); },
      oublier: function () { hassCourant = null; accueil.oublier(); maison.oublier(); recents.oublier(); nuit.donner(null); },
      ecran: function () { return boite.hidden ? null : recents.ouvert() ? "recents" : noms[ici]; },
      aller: function (n) { var i = noms.indexOf(n); if (i >= 0) aller(i); if (n === "recents") ouvrirRecents(); },
      // Le mode Travail du site (toile-b2.js le dit) : la bascule de l'accueil le montre.
      travail: function (oui) { accueil.travailActif(!!oui); }
    };
    return api;
  }
