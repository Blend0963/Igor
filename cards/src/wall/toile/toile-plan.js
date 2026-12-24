  // ===== la maison au centre du mur (croquis 193) =====
  // UNE maquette (toile-maquette.js) pour tout le mur : elle passe d'une page à l'autre (l'accueil, la Maison, « Placer »,
  // la nuit, la réponse d'Igor), glisse à sa place et prend l'angle de la page. Ses pastilles sont les vrais appareils :
  // toucher allume ou éteint, l'appui long ouvre la fiche d'une lampe (intensité, couleur) ou les réglages d'un appareil.
  // Tout vient du site : le plan et les places (GET /toile/plan), les appareils et leurs jetons ⚡ (GET /toile/plan/appareils,
  // relus toutes les 20 s et après un geste), les états (GET /states, toutes les 5 s). Un état n'est jamais supposé : il
  // change quand la maison a accepté l'ordre. Sans plan, chaque page le dit ou s'en passe.
  var TOILE_PLAN_VUES = { accueil: { a: -.62, i: .86 }, maison: { a: -.62, i: .98 }, son: { a: -.62, i: .9 }, reveil: { a: 2.5, i: .62 }, placer: { a: 0, i: 1.32 }, nuit: { a: -.62, i: 1.2 }, reponse: { a: .55, i: .7 } };
  // La voix d'Igor (site/mur/plan.ts) : une pastille du mur, montrée sur « Placer » et sur Son ; elle ne commande rien.
  var TOILE_PLAN_VOIX = "igor.voix";
  var TOILE_PLAN_TEINTES = [[255, 214, 170], [255, 176, 92], [240, 96, 60], [214, 92, 190], [98, 140, 250], [79, 200, 189], [120, 210, 120]];
  var TOILE_PLAN_COURBE = "cubic-bezier(.2,.8,.2,1)";
  var TOILE_PLAN_CSS = [
    ".trou { position: relative; } .plan { position: absolute; left: 0; right: 0; top: 0; height: 100%; }",
    ".plan[data-vue=nuit] { filter: brightness(.62); }",
    ".puce { position: absolute; left: 0; top: 0; width: 66px; height: 66px; min-width: 0; min-height: 0; margin: -33px 0 0 -33px; padding: 0; border-radius: 50%; display: grid; place-items: center; color: #d8d2c8; background: linear-gradient(180deg,rgba(70,70,70,.6),rgba(30,30,30,.72)); border: 1px solid rgba(255,255,255,.14); box-shadow: 0 10px 24px rgba(0,0,0,.5); transition: color .4s, box-shadow .4s, background .4s, opacity .3s; cursor: pointer; touch-action: none; }",
    "@supports (backdrop-filter: blur(1px)) { :host(:not([data-verre=plein])) .puce { backdrop-filter: blur(8px); } }",
    ".puce svg.i-t, .bac svg.i-t { width: 32px; height: 32px; } .puce[hidden] { display: none; } .puce > .oeil, .bac > span > .oeil { width: 44px; height: 44px; border: 3.5px solid currentColor; transform: scale(.72); } .puce > .oeil i, .bac > span > .oeil i { width: 16px; height: 16px; background: currentColor; }",
    ".puce.p { width: 54px; height: 54px; margin: -27px 0 0 -27px; } .puce::before { content: ''; position: absolute; inset: -14px; border-radius: 50%; }",
    ".puce.on { color: #1a1408; background: radial-gradient(circle at 40% 30%,#fff3d8,rgb(var(--c))); border-color: transparent; box-shadow: 0 0 34px 4px rgba(var(--c),.55); }",
    ".puce.choisie { outline: 4px solid #ece7de; outline-offset: 7px; } .plan[data-vue=placer] .puce { cursor: grab; }",
    // Une commande refusée, une question avant d'agir : dites au pied de la maquette, sinon rien.
    ".plan-mot { position: absolute; left: 50%; bottom: 8px; transform: translateX(-50%); z-index: 3; width: max-content; max-width: 900px; padding: 14px 28px; border-radius: 36px; font-size: 24px; " + MATIERE.flottant + " } .plan-mot:not(:has(.err)):not(:has(.p-confirmer)) { display: none; }",
    ".plan-vide { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center; font-size: 27px; line-height: 1.4; color: var(--t-dim); } .plan-vide b { font: 300 38px var(--t-font); color: var(--t-fg); }",
    // La fiche d'une lampe : elle monte du bas, au-dessus de la barre, et repart seule après 9 s.
    ".fiche-lampe { position: absolute; left: 24px; right: 24px; bottom: 166px; z-index: 40; border-radius: 44px; padding: 20px 40px 36px; background: linear-gradient(180deg,rgba(58,58,58,.8),rgba(32,32,32,.88)); border: 1px solid rgba(255,255,255,.1); box-shadow: 0 30px 60px rgba(0,0,0,.6); transform: translateY(120%); opacity: 0; visibility: hidden; transition: transform .45s " + TOILE_PLAN_COURBE + ", opacity .3s, visibility .45s; }",
    ".fiche-lampe.ouverte { transform: none; opacity: 1; visibility: visible; } @supports (backdrop-filter: blur(1px)) { :host(:not([data-verre=plein])) .fiche-lampe { backdrop-filter: blur(24px); } }",
    ".fiche-lampe .poignee { margin: 0 auto 22px; " + MATIERE.poignee + " } .fiche-lampe .l { display: flex; align-items: center; } .fiche-lampe .nom { flex: 1; font: 300 44px var(--t-font); } .fiche-lampe .val { font-size: 44px; " + MATIERE.num + " }",
    ".fiche-lampe .regle { height: 34px; border-radius: 17px; position: relative; margin: 26px 0 30px; touch-action: none; " + MATIERE.piste + " } .fiche-lampe .regle::before { content: ''; position: absolute; inset: -22px 0; }",
    ".fiche-lampe .regle i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 17px; background: linear-gradient(90deg,rgba(236,231,222,.2),rgba(236,231,222,.6)); } .fiche-lampe .regle b { position: absolute; top: -11px; width: 56px; height: 56px; margin-left: -28px; border-radius: 50%; background: linear-gradient(145deg,#f4efe6,#c9c3b8); box-shadow: 0 6px 16px rgba(0,0,0,.55); }",
    ".fiche-lampe .teintes { display: flex; justify-content: space-between; } .fiche-lampe .teintes[hidden] { display: none; } .fiche-lampe .teinte { width: 76px; height: 76px; min-width: 0; min-height: 0; padding: 0; border: 0; border-radius: 50%; box-shadow: inset 0 2px 5px rgba(255,255,255,.35),0 8px 18px rgba(0,0,0,.45); } .fiche-lampe .teinte.on { outline: 4px solid #ece7de; outline-offset: 6px; }",
    ".fiche-lampe .p-etat:empty { display: none; } .fiche-lampe .p-etat { display: block; margin: 18px 0 0; }",
    // Les boutons ronds des pages (croquis 193) : « Placer », « Annuler », « Terminé ».
    ".pil { display: flex; align-items: center; gap: 14px; height: 72px; min-width: 0; padding: 0 30px; border-radius: 36px; font: 500 25px var(--t-font); color: #ece7de; border: 0; cursor: pointer; " + MATIERE.pilule + " } .pil svg.i-t { width: 28px; height: 28px; } .pil.fort { background: linear-gradient(180deg,#f0bd63,#cf9434); color: #1a1408; } .pil[hidden] { display: none; }",
    ".tete-page { display: flex; align-items: center; justify-content: space-between; min-height: 80px; } .tete-page h2, .ecrans .tete-page h2 { font: 300 58px var(--t-font); margin: 0; color: var(--t-fg); } .tete-page .etat { display: flex; gap: 14px; align-items: center; } .tete-page .p-etat { font-size: 22px; max-width: 420px; }",
    // Les tuiles des appareils posés, sous la maquette de la Maison.
    ".g3 { display: grid; grid-template-columns: repeat(3,1fr); gap: 20px; } .g3 .tuile { height: 150px; padding: 22px 24px; position: relative; display: block; text-align: left; min-width: 0; " + MATIERE.tuile + " cursor: pointer; } .g3 .tuile.on { " + MATIERE.verre + " color: rgb(var(--c)); } .g3 .tuile svg.i-t { position: absolute; left: 24px; top: 22px; width: 32px; height: 32px; }",
    ".g3 .tb { position: absolute; left: 24px; right: 16px; bottom: 18px; } .g3 .tb b { display: block; font: 500 27px var(--t-font); color: #ece7de; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .g3 .tb i { font: 400 22px var(--t-font); }",
    "@media (prefers-reduced-motion: reduce) { .puce, .fiche-lampe { transition: none; } }"
  ].join("\n");
  // Ce que dit et montre un appareil : son pictogramme, sa couleur, allumé ou non, sa ligne d'état.
  function planTele(a) { return a.domaine === "media_player" && (a.classe === "tv" || /t[ée]l[ée](?!phone)|\btv\b|projecteur/i.test(a.nom || "")); }
  function planIcone(a) { return { light: "lampe", fan: "ventilo", cover: "volet", vacuum: "aspi", climate: "thermo", humidifier: "thermo", "switch": "prise" }[a.domaine] || (planTele(a) ? "film" : "enceinte"); }
  function planDessin(a, parent) { if (a.domaine === "igor") toileOeil(parent, false); else toileTrait(planIcone(a), parent); }
  function planTeinte(a) { return { igor: "229,50,59", fan: "79,200,189", climate: "79,200,189", humidifier: "79,200,189", cover: "143,180,201", vacuum: "143,180,201", "switch": "226,169,74" }[a.domaine] || (planTele(a) ? "108,182,230" : "183,156,240"); }
  function planOn(a) {
    if (a.domaine === "media_player") return a.etat === "playing";
    if (a.domaine === "cover") return a.etat === "open" || a.etat === "opening";
    if (a.domaine === "vacuum") return a.etat === "cleaning";
    if (a.domaine === "climate") return !!a.etat && !/^(off|unavailable|unknown)$/.test(a.etat);
    return a.etat === "on";
  }
  function planEtat(a) {
    if (a.etat === "unavailable" || a.etat === "unknown" || !a.etat) return "indisponible";
    if (a.domaine === "igor") return "sa voix";
    var on = planOn(a);
    if (a.domaine === "light") return !on ? "éteinte" : typeof a.niveau === "number" ? Math.round(a.niveau) + " %" : "allumée";
    if (a.domaine === "cover") return { opening: "s'ouvre", closing: "se ferme" }[a.etat] || (on ? (a.niveau > 0 && a.niveau < 100 ? "ouvert à " + Math.round(a.niveau) + " %" : "ouvert") : "fermé");
    if (a.domaine === "media_player") return on ? "en lecture" : "au repos";
    if (a.domaine === "vacuum") return TOILE_ETATS[a.etat] || a.etat;
    return on ? "en marche" : "arrêté";
  }
  function planRvb(h) { return /^#[0-9a-f]{6}$/i.test(h || "") ? [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }) : null; }
  // Le jeton d'un simple toucher : basculer, sinon ce que l'état appelle.
  function planJeton(a) {
    var j = a.jetons || {}, on = planOn(a);
    return j.basculer || (a.domaine === "cover" ? (on ? j.fermer : j.ouvrir) : a.domaine === "media_player" ? j.lecture : a.domaine === "vacuum" ? (on ? j.pause || j.stop : j.demarrer) : on ? j.eteindre : j.allumer) || null;
  }
  function toilePlan(toile, ecrans) {
    var plan = null, rev = "", modifiable = false, lu = false, enPanne = false, places = {}, appareils = {}, ordre = [], vue = "", montre = false, sombre = null;
    var q = null, dessine = "", moteurPanne = false, puces = {}, ecoute = [], relecture = null, placer = null, trouPose = null;
    var noeud = el("div", "plan", null), vide = el("div", "plan-vide", noeud), mot = el("div", "plan-mot", noeud), motEtat = el("span", "p-etat", mot), motFin = 0;
    vide.hidden = true;
    function change() { ecoute.forEach(function (f) { f(); }); }
    // ----- la lecture -----
    function lire() {
      return toile.demander_(toile.api + "/toile/plan").then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (j) {
        lu = true; enPanne = false;
        if (modifiable !== !!(j && j.modifiable)) { modifiable = !modifiable; change(); }
        // Pendant « Placer », rien ne bouge sous le doigt.
        if (placer) return;
        if (!j || !j.plan) { plan = null; rev = ""; places = {}; if (q) { q.detruire(); q = null; } relire(); change(); return; }
        if (j.rev === rev && q) return;
        var ouvert = !plan;
        rev = j.rev; plan = j.plan; places = plan.emplacements || {};
        dessinerMaquette();
        relire(); change();
        if (ouvert) lireAppareils();
      }).catch(function (s) { if (s === 401 || s === 403) return; enPanne = !plan; relire(); });
    }
    function lireAppareils() {
      if (!plan) return Promise.resolve();
      return toile.demander_(toile.api + "/toile/plan/appareils").then(function (x) { return x.ok ? x.json() : null; }).then(function (j) {
        if (!j || !Array.isArray(j.appareils)) return;
        var avant = appareils; appareils = {}; ordre = [];
        j.appareils.forEach(function (a) { appareils[a.entite] = a; ordre.push(a.entite); if (avant[a.entite]) { a.teinteVue = avant[a.entite].teinteVue; a.classe = avant[a.entite].classe; } retenir(a, planRvb(a.couleur)); });
        relire(); change();
      }).catch(function () {});
    }
    function retenir(a, c) { if (a.domaine === "light" && c && a.etat === "on") a.teinteVue = c.map(Math.round); }
    // Les états bruts, toutes les 5 s : la maquette suit une lampe allumée d'ailleurs sans attendre les 20 s.
    function hass(h) {
      var st = (h && h.states) || {}, bouge = false;
      var soleil = st["sun.sun"], nuit = soleil ? soleil.state === "below_horizon" : null;
      if (nuit !== null && nuit !== sombre) { sombre = nuit; bouge = true; }
      ordre.forEach(function (id) {
        var s = st[id], a = appareils[id];
        if (!s) return;
        var t = s.attributes || {}, avant = [a.etat, a.niveau, a.teinteVue, a.classe].join("|");
        a.etat = s.state; a.classe = t.device_class;
        if (a.domaine === "light") { if (typeof t.brightness === "number") a.niveau = Math.max(1, Math.round(t.brightness / 2.55)); retenir(a, toileLueursLampe(s)); }
        if (a.domaine === "cover" && typeof t.current_position === "number") a.niveau = t.current_position;
        if ([a.etat, a.niveau, a.teinteVue, a.classe].join("|") !== avant) bouge = true;
      });
      if (bouge) { relire(); change(); }
    }
    // ----- la maquette et ses pastilles -----
    function dessinerMaquette() {
      if (q) q.detruire();
      q = null; moteurPanne = false; dessine = "";
      if (!plan) return;
      q = maquette(noeud, {
        plan: plan, repos: TOILE_PLAN_VUES[vue] || TOILE_PLAN_VUES.accueil, jour: jour(), volet: volet(),
        prise: function (ev) { return !!(placer && placer.prise && placer.prise(ev)); },
        panne: function (oui) { moteurPanne = oui; relire(); },
        apres: function (ecran) {
          var W = noeud.offsetWidth, H = noeud.offsetHeight;
          Object.keys(puces).forEach(function (id) { var p = places[id]; if (!p) return; var e = ecran(p.x, p.y, p.z); puces[id].style.transform = "translate(" + e[0] * W + "px," + e[1] * H + "px)"; });
        }
      });
      if (q) q.montrer(montre); else moteurPanne = true;
    }
    function poses() { return ordre.filter(function (id) { return !!places[id]; }); }
    // Le jour entre par la fenêtre quand le volet est ouvert ; la nuit (le soleil de la maison) il n'entre rien.
    function jour() { if (vue === "reveil") return jourChoisi; var h = new Date().getHours(); return vue === "nuit" || sombre || (sombre === null && (h < 8 || h > 19)) ? .06 : .9; }
    // Le réveil (croquis 193) : volet ouvert, le jour monte avec l'heure choisie.
    var jourChoisi = .85;
    function volet() {
      if (vue === "reveil") return 1;
      var v = poses().concat(ordre).map(function (id) { return appareils[id]; }).filter(function (a) { return a.domaine === "cover"; })[0];
      if (!v) return 1;
      return planOn(v) ? (typeof v.niveau === "number" && v.niveau > 0 ? v.niveau / 100 : 1) : 0;
    }
    function lampesDe() {
      return poses().filter(function (id) { return appareils[id].domaine === "light"; }).map(function (id) {
        var a = appareils[id], p = places[id];
        return { id: id, x: p.x, y: p.y, z: p.z, on: planOn(a), force: typeof a.niveau === "number" ? Math.max(.06, a.niveau / 100) : .8, couleur: a.teinteVue || [255, 196, 130] };
      });
    }
    // Son ne montre que ce qui fait du bruit, le réveil aucune pastille, l'accueil et la nuit pas la télé.
    function cachee(id, a, fidele) {
      if (vue === "placer") return false;
      if (vue === "son") return a.domaine !== "media_player" && id !== TOILE_PLAN_VOIX;
      return vue === "reveil" || id === TOILE_PLAN_VOIX || (fidele && planTele(a));
    }
    function relire() {
      var l = poses(), fidele = vue === "accueil" || vue === "nuit";
      Object.keys(puces).forEach(function (id) { if (l.indexOf(id) < 0) { puces[id].remove(); delete puces[id]; } });
      l.forEach(function (id) {
        var a = appareils[id], d = puces[id] || puce(id), son = a.domaine === "media_player";
        d.classList.toggle("on", planOn(a) && !(son && fidele));
        d.classList.toggle("choisie", !!placer && placer.choisi() === id);
        d.style.setProperty("--c", a.domaine === "light" ? (a.teinteVue || [255, 196, 130]).join(",") : planTeinte(a));
        d.hidden = !q || moteurPanne || cachee(id, a, fidele) || (!!placer && placer.outil() !== "appareils");
        d.setAttribute("aria-label", a.nom + ", " + planEtat(a)); d.setAttribute("aria-pressed", planOn(a) ? "true" : "false");
      });
      // Rien n'a changé depuis le dernier dessin : aucune image (la relecture de toutes les 20 s ne coûte rien).
      var lampes = q ? lampesDe() : [], cle = JSON.stringify([lampes, l, volet(), jour(), vue]);
      if (q && (cle !== dessine || placer)) { dessine = cle; q.lampes(lampes); q.etat.volet = volet(); q.etat.jour = jour(); q.redessine(); }
      dire();
    }
    // Ce qui remplace la maquette quand elle ne peut pas être là : dit simplement, et la page marche.
    function dire() {
      var t = !lu && !enPanne ? null : enPanne ? ["Le plan de la maison ne répond pas", "La maquette revient dès que la maison répond."] : !plan ? ["Pas encore de plan", "Le plan de la maison n'a pas été déposé. Tout le reste du mur fonctionne."]
        : moteurPanne ? ["La maquette ne se dessine pas", "L'écran du mur a perdu son dessin en 3D. Les appareils restent dans la Maison."] : null;
      vide.hidden = !t;
      if (!t) { vide.dataset.t = ""; return; }
      if (vide.dataset.t === t[0]) return;
      vide.dataset.t = t[0]; vide.replaceChildren();
      el("b", "", vide, t[0]); el("span", "", vide, t[1]);
      if (moteurPanne && plan) { var b = el("button", "pil", vide, "Réessayer"); b.type = "button"; b.addEventListener("click", function () { dessinerMaquette(); relire(); }); }
    }
    function puce(id) {
      var a = appareils[id], d = el("button", "puce" + (a.domaine === "light" ? "" : " p"), noeud), long = 0, fait = false, tenu = false;
      d.type = "button"; d.dataset.entite = id; planDessin(a, d);
      puces[id] = d;
      d.addEventListener("pointerdown", function (e) {
        e.stopPropagation(); fait = false; tenu = true;
        if (placer) { placer.saisir(id, d, e); return; }
        clearTimeout(long); long = setTimeout(function () { fait = true; reglages(id); }, 420);
      });
      d.addEventListener("pointerup", function () { clearTimeout(long); });
      ["pointercancel", "pointerleave"].forEach(function (n) { d.addEventListener(n, function () { clearTimeout(long); }); });
      d.addEventListener("contextmenu", function (e) { e.preventDefault(); });
      d.addEventListener("click", function (e) { e.stopPropagation(); if (placer || (tenu && fait)) { fait = false; return; } tenu = false; basculer(id); });
      return d;
    }
    // ----- les gestes -----
    var enVol = {};
    function basculer(id) {
      var a = appareils[id], j = a && planJeton(a);
      if (!a || enVol[id] || a.domaine === "igor") return;
      if (!j) { reglages(id); return; }
      enVol[id] = true; clearTimeout(motFin);
      mot.querySelectorAll(".p-confirmer").forEach(function (n) { n.remove(); });
      var on = planOn(a);
      piecesAgir(toile.contexte(), j, mot, motEtat, false).then(function (ok) {
        delete enVol[id];
        if (ok && appareils[id]) {
          var b = appareils[id];
          b.etat = b.domaine === "cover" ? (on ? "closing" : "opening") : b.domaine === "media_player" ? (on ? "paused" : "playing") : b.domaine === "vacuum" ? (on ? "paused" : "cleaning") : b.domaine === "climate" ? (on ? "off" : b.etat) : on ? "off" : "on";
          relire(); change();
        }
        motFin = setTimeout(function () { motEtat.textContent = ""; motEtat.className = "p-etat"; }, 6000);
        setTimeout(lireAppareils, 900);
      }).catch(function () { delete enVol[id]; });
    }
    var feuille = null;
    function reglages(id) {
      var a = appareils[id];
      if (!a || a.domaine === "igor") return;
      if (a.domaine === "light") { ficheOuvrir(id); return; }
      toutesOptions(id);
    }
    function toutesOptions(id) {
      var a = appareils[id];
      if (!a) return;
      if (feuille) feuille.fermer();
      feuille = toileOptionsOuvrir(toile, toile.r || noeud.getRootNode(), id, function () { feuille = null; lireAppareils(); }, a.nom, a);
    }
    // ----- la fiche d'une lampe : l'intensité et la couleur -----
    var fiche = el("div", "fiche-lampe", ecrans), ouverte = null, ferme = 0, jetons = {}, envoi = 0, vol = false, suivant = null;
    el("div", "poignee", fiche);
    var fl = el("div", "l", fiche), fNom = el("span", "nom", fl), fVal = el("span", "val", fl), regle = el("div", "regle", fiche), rI = el("i", "", regle), rB = el("b", "", regle), teintes = el("div", "teintes", fiche), fEtat = el("span", "p-etat", fiche);
    regle.setAttribute("role", "slider"); regle.setAttribute("aria-label", "Intensité"); regle.setAttribute("aria-valuemin", "0"); regle.setAttribute("aria-valuemax", "100");
    fiche.setAttribute("role", "dialog"); fiche.setAttribute("aria-label", "Réglage de la lampe");
    TOILE_PLAN_TEINTES.forEach(function (c) {
      var t = el("button", "teinte", teintes); t.type = "button"; t.dataset.c = c.join(","); t.setAttribute("aria-label", "Couleur " + c.join(" "));
      t.style.background = "radial-gradient(circle at 38% 30%,rgba(255,255,255,.5),rgb(" + c + ") 55%)";
      t.addEventListener("click", function () { envoyer("couleur", c, function (a) { a.teinteVue = c; a.etat = "on"; }); });
    });
    function clore() { clearTimeout(ferme); fiche.classList.remove("ouverte"); ouverte = null; }
    function rester() { clearTimeout(ferme); ferme = setTimeout(clore, 9000); }
    function ficheOuvrir(id) {
      ouverte = id; jetons = {}; fEtat.textContent = ""; teintes.hidden = true; regle.style.visibility = "hidden";
      ficheMontrer(); fiche.classList.add("ouverte"); rester();
      lireJetons(id).then(function () { if (ouverte === id && !jetons.intensite && !jetons.couleur) { clore(); toutesOptions(id); } });
    }
    // Ce que la lampe sait faire (GET /toile/options) : une lampe sans variateur ni couleur garde sa feuille de réglages.
    function lireJetons(id) {
      return toile.demander_(toile.api + "/toile/options?e=" + encodeURIComponent(id)).then(function (x) { return x.ok ? x.json() : null; }).then(function (j) {
        if (ouverte !== id) return;
        ((j && j.options && j.options.groupes) || []).forEach(function (g) {
          if (g.genre === "curseur" && g.libelle === "Intensité") jetons.intensite = g.jeton;
          if (g.genre === "couleurs") jetons.couleur = g.jeton;
        });
        teintes.hidden = !jetons.couleur; regle.style.visibility = jetons.intensite ? "" : "hidden";
      }).catch(function () {});
    }
    function ficheMontrer(p) {
      var a = appareils[ouverte];
      if (!a) return;
      var v = p != null ? p : planOn(a) ? (typeof a.niveau === "number" ? a.niveau : 100) : 0, c = (a.teinteVue || []).join(",");
      fNom.textContent = a.nom; fVal.textContent = v > 0 ? Math.round(v) + " %" : "éteinte";
      rI.style.width = v + "%"; rB.style.left = v + "%"; regle.setAttribute("aria-valuenow", String(Math.round(v)));
      teintes.querySelectorAll(".teinte").forEach(function (t) { t.classList.toggle("on", planOn(a) && t.dataset.c === c); });
    }
    // Une valeur : POST /pieces/agir {jeton, valeur}. Une seule à la fois ; pendant le glisser, la dernière attend son tour.
    // Un jeton périmé : les jetons sont relus, puis la valeur repart une fois.
    function envoyer(quoi, valeur, apres, deja) {
      var id = ouverte;
      rester();
      if (!id || !jetons[quoi]) return;
      if (vol) { suivant = [quoi, valeur, apres]; return; }
      vol = true;
      piecesDemander(toile.contexte().agir, { jeton: jetons[quoi], valeur: valeur }).then(function (r) {
        vol = false;
        if (r.status === 200 && r.corps && r.corps.ok) {
          fEtat.textContent = "";
          if (appareils[id]) { apres(appareils[id]); relire(); change(); if (ouverte === id && !suivant && !tient) ficheMontrer(); }
        } else if (!deja && ouverte === id) { lireJetons(id).then(function () { if (ouverte === id) envoyer(quoi, valeur, apres, true); }); return; }
        else { fEtat.textContent = piecesErreur(r); fEtat.className = "p-etat err"; if (ouverte === id) ficheMontrer(); }
        if (suivant) { var s = suivant; suivant = null; envoyer(s[0], s[1], s[2]); } else setTimeout(lireAppareils, 900);
      }).catch(function () { vol = false; suivant = null; fEtat.textContent = "La maison ne répond pas."; fEtat.className = "p-etat err"; });
    }
    var tient = false;
    function glisse(e, fin) {
      var r = regle.getBoundingClientRect(), v = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), p = v > .02 ? Math.max(1, Math.round(v * 100)) : 0;
      rester(); ficheMontrer(p);
      if (p) { if (fin || Date.now() - envoi > 250) { envoi = Date.now(); envoyer("intensite", p, function (a) { a.niveau = p; a.etat = "on"; }); } }
      else if (fin && appareils[ouverte] && planOn(appareils[ouverte])) { suivant = null; basculer(ouverte); }
    }
    regle.addEventListener("pointerdown", function (e) { e.stopPropagation(); regle.setPointerCapture(e.pointerId); tient = true; glisse(e, false); });
    regle.addEventListener("pointermove", function (e) { if (regle.hasPointerCapture(e.pointerId)) glisse(e, false); });
    regle.addEventListener("pointerup", function (e) { tient = false; glisse(e, true); });
    regle.addEventListener("pointercancel", function () { tient = false; ficheMontrer(); });
    ecrans.addEventListener("pointerdown", function (e) { if (ouverte && !fiche.contains(e.target)) clore(); }, true);
    // ----- la place : la maquette passe dans le vide que la page lui garde, en glissant depuis la page d'avant -----
    function poser(trou, v) {
      var avant = noeud.isConnected && montre ? noeud.getBoundingClientRect() : null;
      trouPose = trou; vue = v; noeud.dataset.vue = v;
      if (noeud.parentNode !== trou) trou.appendChild(noeud);
      montrer(true);
      if (q) { var r = TOILE_PLAN_VUES[v]; q.repos(r); q.aller(r.a, r.i, 1); }
      relire();
      var apres = noeud.getBoundingClientRect();
      if (avant && avant.height && apres.height && !mouvementReduit() && (Math.abs(avant.top - apres.top) > 1 || Math.abs(avant.height - apres.height) > 1)) {
        var k = apres.height / (trou.offsetHeight || apres.height);
        noeud.animate([{ top: (avant.top - apres.top) / k + "px", height: avant.height / k + "px" }, { top: "0px", height: apres.height / k + "px" }], { duration: 600, easing: TOILE_PLAN_COURBE });
      }
    }
    function montrer(oui) {
      montre = oui;
      if (q) q.montrer(oui);
      clearInterval(relecture);
      if (!oui) { clore(); return; }
      lire(); lireAppareils();
      var n = 0;
      relecture = setInterval(function () { if (document.hidden) return; lireAppareils(); if (++n % 3 === 0) lire(); }, 20000);
    }
    // Les tuiles des appareils posés (la Maison) : les lampes d'abord.
    function tuiles(boite) {
      var l = poses().filter(function (id) { return id !== TOILE_PLAN_VOIX; }).sort(function (a, b) { return (appareils[a].domaine === "light" ? 0 : 1) - (appareils[b].domaine === "light" ? 0 : 1); }), garde = {};
      Array.from(boite.children).forEach(function (n) { garde[n.dataset.entite] = n; });
      l.forEach(function (id, i) {
        var a = appareils[id], t = garde[id];
        delete garde[id];
        if (!t) {
          t = el("button", "tuile", null); t.type = "button"; t.dataset.entite = id; toileTrait(planIcone(a), t);
          var tb = el("div", "tb", t); el("b", "", tb); el("i", "", tb);
          t.addEventListener("click", function () { basculer(id); });
          toileAppuiLong(t, function () { toutesOptions(id); });
        }
        if (boite.children[i] !== t) boite.insertBefore(t, boite.children[i] || null);
        t.classList.toggle("on", planOn(a));
        t.style.setProperty("--c", a.domaine === "light" ? (a.teinteVue || [226, 169, 74]).join(",") : planTeinte(a));
        t.querySelector("b").textContent = a.nom; t.querySelector("i").textContent = planEtat(a);
      });
      Object.keys(garde).forEach(function (id) { garde[id].remove(); });
    }
    return {
      el: noeud, poser: poser, hass: hass, tuiles: tuiles, lire: lire,
      quand: function (f) { ecoute.push(f); },
      cacher: function () { montrer(false); if (feuille) feuille.fermer(); },
      // Vrai quand la maison a un plan : les pages lui font sa place.
      a: function () { return !!plan; }, su: function () { return lu; }, modifiable: function () { return !!plan && modifiable && !!q; },
      moteur: function () { return q; }, plan: function () { return plan; }, places: function () { return places; }, appareils: function () { return appareils; }, ordre: function () { return ordre; },
      relire: relire,
      // L'heure qu'on choisit sur la page du réveil (0 à 1) : le jour monte dans la pièce.
      jourReveil: function (v) { jourChoisi = v == null ? .85 : .25 + v * 1.5; relire(); },
      // « Placer » (toile-placer.js) prend la main sur les pastilles, puis la rend.
      // La vue ne revient pas d'elle-même pendant qu'on place : elle bougerait sous le doigt.
      confier: function (p) { placer = p; if (q) q.etat.retour = !p; clore(); relire(); },
      garde: function (nouvelle) { rev = nouvelle; }, revision: function () { return rev; },
      relirePlan: function () { rev = ""; return lire(); },
      // Les états d'avant une demande, et ce qui a changé depuis (la réponse d'Igor).
      photo: function () { var p = {}; ordre.forEach(function (id) { p[id] = planEtat(appareils[id]); }); return p; },
      change: function (avant) {
        return ordre.filter(function (id) { return avant && avant[id] && avant[id] !== planEtat(appareils[id]); }).map(function (id) { var a = appareils[id]; return { id: id, nom: a.nom, icone: planIcone(a), avant: avant[id], apres: planEtat(a), couleur: planOn(a) ? (a.domaine === "light" ? (a.teinteVue || [226, 169, 74]).join(",") : planTeinte(a)) : "" }; });
      },
      oublier: function () { clore(); montrer(false); appareils = {}; ordre = []; places = {}; plan = null; rev = ""; lu = false; enPanne = false; modifiable = false; if (q) { q.detruire(); q = null; } relire(); change(); }
    };
  }
