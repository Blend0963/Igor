  // ----- les écrans du mur (croquis 126, équipe B1) -----
  // Hors d'une réponse d'Igor, le mur montre trois écrans (croquis 193 : l'un s'efface, l'autre entre, la maquette passe de
  // l'un à l'autre) : Maison (à gauche), l'accueil (au milieu),
  // l'Explorer (à droite), et les Récents qui montent par-dessous. « Le doigt pousse » : glisser vers la gauche
  // amène l'Explorer, vers la droite la Maison (0.96.1 : plus de glisser vers le haut, qui ouvrait les Récents en faisant défiler
  // l'accueil ; ils s'ouvrent par leur raccourci) ; sur l'Explorer, seulement depuis le bord
  // gauche (la carte garde ses gestes). La rangée « ‹ Maison · Récents · Explorer › » a disparu (tâche 12) : « Maison » est dans la barre
  // du bas, l'Explorer est un raccourci de l'accueil. « Accueil » (la barre du bas) ramène toujours l'accueil ; sans toucher pendant 2 min, il revient seul.
  // Le noir de la maison éteinte (toile-noir.js) se pose par-dessus. Remplace la veille (toile-veille.js) : même façon de s'en servir.
  // B2 accroche ses écrans par window.IgorToileEcrans.enregistrer("travail" | "mini-lecteur", fabrique).
  var TOILE_ECRANS_RETOUR_MS = 300000;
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
    // 0.93.1 : les écrans descendent jusqu'au bas, sous la barre qui flotte ; le contenu s'efface en fondu juste
    // au-dessus d'elle au lieu d'être coupé net par une bande vide (le bas de page garde la hauteur de la barre).
    ".ecrans { position: absolute; left: 0; right: 0; top: 0; bottom: 0; overflow: hidden; }",
    ".ecrans .piste { position: absolute; inset: 0; touch-action: pan-y; }",
    ".ecrans .pan { position: absolute; inset: 0; box-sizing: border-box; padding: 40px 40px calc(var(--barre-h) + 16px); overflow-y: auto; touch-action: pan-y; z-index: 0; opacity: 0; transform: translateY(18px); transition: opacity .45s, transform .45s " + TOILE_PLAN_COURBE + "; }",
    // Ni `visibility` ni `pointer-events` ici : les blocs animés par `entrer` gardaient la valeur héritée d'avant (Chromium). La page
    // où l'on est couvre les autres, invisibles : elles ne reçoivent aucun toucher.
    // La page où l'on est : là d'un coup (son contenu entre en fondu, `entrer`), pendant que l'autre s'efface dessous.
    ".ecrans .pan.on { z-index: 1; opacity: 1; transform: none; transition: none; }",
    ".ecrans .pan:not(.explorer) { " + toileFondu("104px", "var(--barre-h) - 8px") + " }",
    ".ecrans .pan.explorer { padding: 0; overflow: hidden; }",
    // 0.90.1 : sur Explorer, la carte descend jusqu'au bas de l'écran ; la barre flotte par-dessus (plus de bande grise).
    ".ecrans[data-ecran=explorer] { bottom: 0; } .ecrans[data-ecran=explorer] .pan.explorer .bas-ex { bottom: calc(var(--barre-h) + 12px); } .ecrans[data-ecran=explorer] .pan.explorer .filtre-lieux { bottom: calc(var(--barre-h) + 360px); }",
    ".ecrans h2 { margin: 0 0 18px; font-family: var(--t-font); font-weight: 500; font-size: 34px; color: var(--t-fg); }",
    ".ecrans .carte { background: var(--t-card); border: 1px solid var(--t-line); border-radius: 28px; padding: 24px 28px; margin-bottom: 20px; }",
    // Les en-têtes de sections en petites capitales espacées (croquis 134).
    ".ecrans .carte .t { color: var(--t-dim); font-size: 22px; letter-spacing: 0.16em; text-transform: uppercase; margin-bottom: 14px; }",
    ".ecrans .vide { color: var(--t-mute); font-size: 24px; }",
    ".ecrans button.g { height: 72px; min-width: 64px; padding: 0 24px; font-size: 26px; border-radius: 18px; background: var(--t-card2); color: var(--t-fg); }",
    ".ecrans button.g.rouge { background: var(--t-red); color: #fff; } .ecrans button.g.on { " + TOILE_CHOISI + " }",
    ".ecrans .p-etat { color: var(--t-dim); font-size: 22px; margin-left: 10px; } .ecrans .p-etat.err { color: var(--t-red); }",
    ".ecrans .p-confirmer { display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap; } .ecrans .p-confirmer button { height: 72px; min-width: 120px; font-size: 24px; border-radius: 18px; background: var(--t-card2); } .ecrans .p-confirmer button.oui { background: var(--t-red); color: #fff; }",
    ".ecrans .tiroir { position: absolute; left: 0; right: 0; bottom: 0; top: 120px; z-index: 30; background: var(--t-bg); border-top: 1px solid var(--t-line); border-radius: 32px 32px 0 0; padding: 28px 40px calc(var(--barre-h) + 28px); overflow-y: auto; transform: translateY(100%); transition: transform " + MOUVEMENT.feuille + "ms " + MOUVEMENT.courbe + "; }",
    ".ecrans .tiroir.ouvert { transform: none; }",
    // Le dialogue commun de confirmation (matière 175) : un voile, une fenêtre en verre flottant, « Confirmer » en rouge plein.
    ".confirmer-voile { position: absolute; left: 0; right: 0; top: 0; bottom: var(--barre-h); z-index: 300; background: var(--t-voile); display: grid; place-items: center; }",
    ".confirmer { border-radius: var(--t-r-carte); padding: 40px; width: 760px; display: flex; flex-direction: column; gap: 34px; font-size: 32px; " + MATIERE.flottant + " }",
    ".confirmer .bt { display: flex; gap: 22px; justify-content: flex-end; } .confirmer button { height: 88px; min-width: 200px; padding: 0 36px; font-size: 28px; font-weight: 500; border-radius: 44px; " + MATIERE.pilule + " } .confirmer button.rouge { " + MATIERE.danger + " }",
    "@media (prefers-reduced-motion: reduce) { .ecrans .pan, .ecrans .tiroir { transition: none; } }"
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
    var pans = [el("div", "pan maison", piste), el("div", "pan accueil", piste), el("div", "pan explorer", piste), el("div", "pan placer", piste), el("div", "pan son", piste), el("div", "pan reveil", piste)];
    // « Placer », Son et Réveil ne sont pas dans la file des glisser : ils s'ouvrent d'un toucher, « Accueil » en ramène.
    var noms = ["maison", "accueil", "explorer", "placer", "son", "reveil"], son = null;
    // La maison au centre (toile-plan.js) : une seule maquette, qui passe d'une page à l'autre.
    var plan = toilePlan(toile, boite);
    var ici = 1, dernier = Date.now(), lecture = null, retour = null, hassCourant = null;
    var accueil = toileAccueil(pans[1], toile, { recents: function () { ouvrirRecents(); }, aller: function (n) { aller(noms.indexOf(n)); }, relire: function () { lireAccueil(); }, plan: plan });
    var maison = toileMaison(pans[0], toile, plan, function () { aller(3); });
    var placer = toilePlacer(pans[3], toile, plan, function () { aller(0); });
    var reveil = toileReveilPage(pans[5], toile, plan, function () { lireAccueil(); });
    var explorer = toileExplorer(pans[2], toile);
    var tiroir = el("div", "tiroir", boite);
    var recents = toileRecents(tiroir, toile, { fermer: function () { fermerRecents(); } });
    // La sonnette passe devant tout, même la conversation : relue toutes les 5 s quand l'accueil est caché.
    var sonnette = toileMomentsSonnette(parent, {
      repondre: function (id, choix) { return toileMomentsRepondre(toile, id, choix); },
      ouvrir: function (c) { if (c && (c.ecran === "explorer" || c.ecran === "passages")) { toile.accueil(); api.aller("explorer"); } else if (c && c.ecran === "fiche" && typeof c.ref === "string") toileMomentsFiche(toile, c.ref); },
      confirmer: function (q) { return window.IgorConfirmer(q); },
      agir: function (jeton, ligne, etat, confirme) { return piecesAgir(toile.contexte(), jeton, ligne, etat, confirme); }
    });
    var veilleSonnette = null, vite = false, lectureVite = null;
    // Le réveil (16 déc. 2026) : plus d'écran en grand, la carte de l'Accueil dit la sonnerie ; la lecture s'accélère
    // quand il approche (3 s).
    function lireSonnette() {
      if (!boite.hidden) { sonnette.cacher(); return; }
      toile.demander_(toile.api + "/toile/accueil").then(function (x) { return x.ok ? x.json() : null; }).then(function (a) { if (boite.hidden) { sonnette.montrer(a && a.moments); vite = toileReveilProche(a && a.reveil); } }).catch(function () {});
    }
    var nuit = toileNoir(boite, toile, { reveil: function () { dernier = Date.now(); }, plan: plan, quitter: function () { if (!boite.hidden) placerPlan(); } });
    // La maquette va dans la page où l'on est ; l'Explorer n'en a pas, « Placer » en prend la main.
    function placerPlan() {
      if (ici === 0) plan.poser(maison.trou, "maison"); else if (ici === 1) plan.poser(accueil.trou, "accueil"); else if (ici === 3) plan.poser(placer.trou, "placer"); else if (ici === 4) plan.poser(son.trou, "son"); else if (ici === 5) plan.poser(reveil.trou, "reveil"); else plan.cacher();
    }
    // Le contenu d'une page entre en montant un peu, la maquette non : elle glisse, elle, jusqu'à sa place.
    function entrer(n) {
      Array.from(n.children).forEach(function (x) {
        if (x.classList.contains("trou")) return;
        if (x.querySelector(".trou")) { entrer(x); return; }
        if (x.offsetHeight) x.animate([{ opacity: 0, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }], { duration: 450, easing: TOILE_PLAN_COURBE });
      });
    }
    function aller(i) {
      if (i < 0 || i > 5 || (i === 3 && !plan.modifiable()) || (i === 4 && !(son && son.permis()))) return;
      var avant = ici, neuf = !pans[i].classList.contains("on");
      if (avant === 3 && i !== 3) placer.quitter();
      ici = i;
      boite.dataset.ecran = noms[i]; toile.dataset.ecran = i === 3 ? "maison" : noms[i];
      if (toile.lueurs) toile.lueurs.revoir();
      pans.forEach(function (x, k) { x.classList.toggle("on", k === i); });
      if (neuf) pans[i].scrollTop = 0;
      if (i === 3 && avant !== 3) placer.ouvrir();
      placerPlan();
      if (neuf && !boite.hidden && !mouvementReduit()) entrer(pans[i]);
      if (i === 0) maison.montrer(); else maison.cacher();
      if (son) { if (i === 4) son.montrer(); else son.cacher(); }
      if (i === 5) reveil.montrer(); else reveil.cacher();
      if (i === 2) explorer.montrer(hassCourant); else explorer.cacher();
      if (toile.fermerTout) toile.fermerTout();
    }
    function ouvrirRecents() { tiroir.classList.add("ouvert"); boite.dataset.tiroir = "recents"; recents.lire(); }
    function fermerRecents() { tiroir.classList.remove("ouvert"); delete boite.dataset.tiroir; }
    // Les gestes : « le doigt pousse ». 0.94.2 : au doigt, Chromium annule le pointeur (pointercancel) dès qu'il
    // décide de défiler, et le glisser se perdait ; le doigt passe donc par les événements tactiles, qui vont
    // jusqu'au bout même pendant un défilement, et le pointeur ne sert plus qu'à la souris.
    var depart = null;
    function commencer(x, y) { depart = ici >= 3 || (ici === 2 && x > 80) ? null : { x: x, y: y }; }
    function finir(x, y) {
      if (!depart) return;
      var dx = x - depart.x, dy = y - depart.y;
      depart = null;
      if (Math.abs(dx) > 120 && Math.abs(dx) > Math.abs(dy) * 1.5) { var i = ici + (dx < 0 ? 1 : -1); if (i < 3) { glisse = Date.now(); aller(i); } }
    }
    // La maquette tourne sous le doigt, une pastille se touche : ce n'est jamais un changement de page.
    function surPlan(e) { var c = e.target && e.target.closest ? e.target.closest(".plan") : null; if (c) depart = null; return !!c; }
    piste.addEventListener("pointerdown", function (e) { if (surPlan(e)) return; if (e.pointerType !== "touch") commencer(e.clientX, e.clientY); });
    piste.addEventListener("pointerup", function (e) { if (e.pointerType !== "touch") finir(e.clientX, e.clientY); });
    piste.addEventListener("pointercancel", function (e) { if (e.pointerType !== "touch") depart = null; });
    piste.addEventListener("touchstart", function (e) {
      if (surPlan(e)) return;
      if (e.touches.length !== 1) { depart = null; return; }
      commencer(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    piste.addEventListener("touchend", function (e) {
      if (e.touches.length || !e.changedTouches.length) { depart = null; return; }
      finir(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
    }, { passive: true });
    piste.addEventListener("touchcancel", function () { depart = null; }, { passive: true });
    // Un glisser commencé et fini sur la même ligne touchable (une ligne de passage prend toute la largeur) ne la
    // « touche » pas en plus : le clic qui suit un geste reconnu est avalé.
    var glisse = 0;
    piste.addEventListener("click", function (e) { if (Date.now() - glisse < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
    // Tout toucher compte : 5 min sans toucher, retour à l'accueil.
    boite.addEventListener("pointerdown", function () { dernier = Date.now(); }, true);
    function lireAccueil() {
      toile.demander_(toile.api + "/toile/accueil").then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (a) {
        if (!a || boite.hidden) return;
        accueil.panne(false);
        accueil.donnees(a); reveil.donner(a.reveil);
        vite = toileReveilProche(a.reveil);
        nuit.donner(a.noir === true);
        explorer.envoyerPermis(!!a.envoyer);
      }).catch(function (s) {
        // Verrouillé (403) ou session finie (401) : la sonde s'en charge. Sinon, une panne se dit (« Réessayer »).
        if (s !== 401 && s !== 403 && !boite.hidden) accueil.panne(true, lireAccueil);
      });
    }
    veilleSonnette = setInterval(lireSonnette, 5000);
    setTimeout(lireSonnette, 300);
    var api = {
      reglage: function () { /* la veille d'avant ; plus rien à régler */ },
      montrer: function () {
        if (!boite.hidden) return;
        boite.hidden = false; sonnette.cacher();
        aller(1); fermerRecents();
        dernier = Date.now();
        accueil.montrer();
        lireAccueil();
        clearInterval(lecture); clearInterval(retour);
        lecture = setInterval(lireAccueil, 10000);
        clearInterval(lectureVite); lectureVite = setInterval(function () { if (vite && !boite.hidden) lireAccueil(); }, 3000);
        retour = setInterval(function () {
          if (boite.hidden) return;
          accueil.tic();
          if ((ici !== 1 || recents.ouvert()) && Date.now() - dernier >= TOILE_ECRANS_RETOUR_MS) { aller(1); fermerRecents(); }
        }, 1000);
      },
      cacher: function () {
        boite.hidden = true;
        clearInterval(lecture); clearInterval(retour); clearInterval(lectureVite);
        placer.quitter(); if (ici === 3) ici = 0;
        maison.cacher(); explorer.cacher(); reveil.cacher(); if (son) son.cacher(); nuit.cacher(); accueil.cacher(); plan.cacher();
      },
      // « Accueil » : l'accueil, Récents fermés, la nuit réveillée.
      noir: function () { nuit.eteindre(); },
      accueil: function () { dernier = Date.now(); aller(1); fermerRecents(); nuit.reveiller(); accueil.fermerPanneaux(); },
      hass: function (h) { hassCourant = h; plan.hass(h); explorer.hass(h); accueil.hass(h); },
      oublier: function () { sonnette.cacher(); hassCourant = null; accueil.oublier(); reveil.oublier(); maison.oublier(); plan.oublier(); recents.oublier(); nuit.donner(null); },
      ecran: function () { return boite.hidden ? null : recents.ouvert() ? "recents" : noms[ici]; },
      aller: function (n) { var i = noms.indexOf(n); if (i >= 0) aller(i); if (n === "recents") ouvrirRecents(); },
      // La page Son (toile-son.js) : son pan, puis elle-même.
      pan: function (n) { return pans[noms.indexOf(n)]; }, brancherSon: function (s) { son = s; },
      // La maquette, pour la réponse d'Igor (toile-reponse-plan.js).
      plan: plan,
      // Le mode Travail du site (toile-b2.js le dit) : la bascule de l'accueil le montre.
      travail: function (oui) { accueil.travailActif(!!oui); },
      travailOuvrir: function () { accueil.travailOuvrir(); },
      travailQuitter: function () { accueil.travailQuitter(); }
    };
    window.IgorToileEcrans.courant = api;
    return api;
  }
