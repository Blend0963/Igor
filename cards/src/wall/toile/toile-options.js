  // ----- la feuille d'options d'un appareil du mur (appui long dans la Maison, conception du mur complet L1) -----
  // Reprise de la feuille du site (public/site/site-more.js) et de celle du téléphone : intensité, blanc, couleurs,
  // effets ; vitesse et préréglages d'un ventilateur ; position d'un volet ; lecture, volume et source ; aspirateur ;
  // consigne d'un thermostat. Le serveur décide de tout (GET /toile/options?e=…, selon ce que sait l'appareil et ce
  // que permet le rôle, clé présente) : la feuille ne dessine que ce qu'il rend. Un bouton porte un jeton ; un curseur,
  // une couleur ou un préréglage un jeton « avec valeur » : la page n'envoie que la valeur, que le serveur borne.
  // Adaptée au mur : cibles d'au moins 64 px, curseurs larges, rangées qui passent à la ligne, rien sous le doigt qui
  // bouge pendant un glissé. Tout texte passe par el() (textContent).
  var TOILE_OPTIONS_CSS = [
    // Au-dessus des écrans, jusqu'au bas de l'écran ; la barre du mur (qui reste touchable) passe par-dessus, sous le cadre « Demander à Igor ».
    // La matière (croquis 175, planche C) : le voile, la feuille du bas et sa poignée, les étiquettes, les boutons en
    // relief, les choix en puces, les curseurs en creux (remplis de la couleur de l'appareil, `--c`, posée sur la
    // feuille selon son domaine) : toutes des pièces communes (toile-matiere.js), pour tous les types d'appareils.
    ".opt-fond { position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: 125; display: flex; align-items: flex-end; justify-content: center; overflow: hidden; }",
    // Le voile est une couche à part : s'il portait la feuille, son fondu priverait la feuille du flou de ce qui est derrière.
    ".opt-fond::before { content: ''; position: absolute; inset: 0; background: var(--t-voile); pointer-events: none; " + mouvementEntree("m-fondu") + " }",
    ".opt-feuille { position: relative; width: 100%; max-height: calc(100% - 80px); overflow-y: auto; overscroll-behavior: contain; padding: 14px 40px calc(var(--barre-h, 0px) + 6px); " + MATIERE.feuille + " " + mouvementEntree("m-monte") + " }",
    ".opt-feuille::before { content: ''; display: block; margin: 0 auto 26px; " + MATIERE.poignee + " }",
    // La tête du croquis : le rond de l'appareil dans sa couleur, le titre fin, « Salon · allumé », Fermer.
    ".opt-tete { display: flex; align-items: center; gap: 22px; }",
    ".opt-tete .rond { flex: none; width: 96px; height: 96px; border-radius: 50%; display: grid; place-items: center; font-size: 44px; color: rgb(var(--c, var(--t-c-ambre))); background: rgba(var(--c, var(--t-c-ambre)), .16); border: 1px solid rgba(var(--c, var(--t-c-ambre)), .4); }",
    ".opt-tete .t { flex: 1; min-width: 0; } .opt-tete h3 { margin: 0; font: 300 52px/1 var(--t-font); letter-spacing: -.015em; overflow-wrap: anywhere; }",
    ".opt-tete .e { color: var(--t-dim); font-size: 25px; line-height: 30px; margin-top: 6px; }",
    ".opt-tete .fermer { flex: none; height: 72px; padding: 0 31px; font-size: 25px; font-weight: 500; border-radius: 36px; " + MATIERE.pilule + " }",
    ".opt-groupe { margin-top: 30px; }",
    ".opt-groupe > .l { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; }",
    ".opt-groupe > .l span { font-size: 19px; line-height: 23px; " + MATIERE.etiquette + " }",
    ".opt-groupe > .l b { color: var(--t-fg); font: 400 24px/29px var(--t-num); }",
    // L'allumage : un seul grand bouton, tout en bas, qui propose l'autre état.
    ".opt-groupe.allumage { margin-top: 36px; } .opt-groupe.allumage .opt-btns { gap: 14px; } .opt-groupe.allumage .opt-btns > button { min-height: 72px; border-radius: 36px; font-size: 25px; " + MATIERE.principal + " }",
    ".opt-btns { display: flex; flex-wrap: wrap; gap: 18px; align-items: center; }",
    ".opt-btns > span { display: contents; }",
    ".opt-btns button { flex: 1 1 200px; min-height: 76px; padding: 0 24px; font-size: 26px; font-weight: 500; border-radius: var(--t-r-bloc); " + MATIERE.bouton + " }",
    ".opt-btns button.choisi { " + MATIERE.choisi + " }",
    // Un choix parmi des valeurs (préréglage, mode) : des puces, celle qui est choisie pleine et claire.
    ".opt-btns.choix { gap: 12px; } .opt-btns.choix button::after { content: ''; position: absolute; inset: -6px -5px; } .opt-btns.choix button { position: relative; flex: 0 1 auto; min-height: 58px; padding: 0 27px; font-size: 23px; border-radius: 29px; " + MATIERE.puce + " }",
    ".opt-btns.choix button.choisi { " + MATIERE.choisi + " }",
    ".opt-btns .p-etat, .opt-groupe .p-etat { flex-basis: 100%; color: var(--t-dim); font-size: 22px; min-height: 0; }",
    ".opt-btns .p-etat:empty { display: none; } .opt-groupe .p-etat.err { color: var(--t-amber); }",
    ".opt-btns .p-confirmer { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 18px; align-items: center; font-size: 24px; }",
    ".opt-btns .p-confirmer button { flex: 0 1 auto; min-width: 200px; } .opt-btns .p-confirmer button.oui { " + MATIERE.danger + " }",
    // Le curseur : une piste en creux (pièce commune `.m-piste`), remplie jusqu'à `--p` ; le vrai curseur (un
    // <input type=range>) est posé dessus, sa piste transparente, son repère un trait clair.
    ".opt-piste { --c: var(--t-c-ambre); height: 84px; border-radius: 42px; }",
    ".opt-piste.blanc { background: linear-gradient(90deg, #ffb35c, #fff1d6 50%, #cfe3ff); } .opt-piste.blanc > .m-plein { display: none; }",
    ".opt-curseur { position: absolute; left: 14px; top: 0; width: calc(100% - 28px); height: 100%; margin: 0; background: transparent; -webkit-appearance: none; appearance: none; touch-action: none; }",
    ".opt-curseur::-webkit-slider-runnable-track { height: 100%; background: transparent; }",
    ".opt-curseur::-webkit-slider-thumb { -webkit-appearance: none; width: 5px; height: 56px; margin-top: 14px; border-radius: 3px; background: #fff3d8; border: 0; transform: translateX(-10px); }",
    ".opt-curseur::-moz-range-track { height: 100%; background: transparent; }",
    ".opt-curseur::-moz-range-thumb { width: 6px; height: 56px; border-radius: 3px; background: var(--t-fg); border: 0; }",
    ".opt-piste.blanc .opt-curseur::-webkit-slider-thumb { transform: none; background: var(--t-choisi-fg); box-shadow: 0 0 0 3px rgba(255,255,255,.7); } .opt-piste.blanc .opt-curseur::-moz-range-thumb { background: var(--t-choisi-fg); }",
    ".opt-couleurs { display: flex; flex-wrap: wrap; gap: 14px; }",
    ".opt-couleurs button { flex: none; width: 72px; height: 72px; min-width: 0; min-height: 0; border-radius: 50%; border: 2px solid rgba(255,255,255,.14); padding: 0; } .opt-couleurs button.choisi { box-shadow: 0 0 0 3px var(--t-creux), 0 0 0 6px var(--t-fg); }",
    ".opt-faits { margin-top: 34px; padding-top: 22px; color: var(--t-dim); font-size: 24px; line-height: 1.6; " + MATIERE.filet + " }",
    ".opt-faits b { color: var(--t-fg); font-weight: 400; }",
    ".opt-vide { color: var(--t-dim); font-size: 26px; margin-top: 26px; }"
  ].join("\n");
  // La couleur d'une feuille (ses curseurs) : celle de son appareil, par domaine ; ambre sinon.
  var TOILE_OPTIONS_COULEURS = { light: "lumiere", fan: "ventilateur", media_player: "media", lock: "securite", alarm_control_panel: "securite" };
  var TOILE_OPTIONS_ETATS = { on: "allumé", off: "éteint", open: "ouvert", closed: "fermé", opening: "s'ouvre", closing: "se ferme", playing: "en lecture", paused: "en pause", idle: "inactif", standby: "en veille", cleaning: "nettoie", docked: "à la base", returning: "rentre", heat: "chauffe", cool: "refroidit", locked: "verrouillé", unlocked: "déverrouillé", disarmed: "désarmée", armed_away: "armée", armed_home: "armée (présence)", armed_night: "armée (nuit)", unavailable: "indisponible", unknown: "inconnu" };
  var TOILE_OPTIONS_RELIRE_MS = 15000;

  // L'appui long (600 ms, comme les tuiles du site) : `quoi` est appelé, et le clic qui suit le lâcher est avalé.
  function toileAppuiLong(node, quoi) {
    var minuterie = null, tenu = false, x0 = 0, y0 = 0;
    function stop() { clearTimeout(minuterie); minuterie = null; }
    node.addEventListener("pointerdown", function (e) {
      tenu = false; x0 = e.clientX; y0 = e.clientY; stop();
      minuterie = setTimeout(function () { minuterie = null; tenu = true; quoi(); }, 600);
    });
    node.addEventListener("pointermove", function (e) { if (minuterie && Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > 16) stop(); });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { node.addEventListener(n, stop); });
    // Le lâcher après un appui long ne doit pas toucher le bouton sous le doigt.
    node.addEventListener("click", function (e) { if (tenu) { tenu = false; e.stopPropagation(); e.preventDefault(); } }, true);
    node.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  }

  // Ouvre la feuille de `entite` dans `racine` (la racine d'ombre de la toile) ; `apres` : relire l'écran d'où elle vient.
  // `nom` : le nom montré sur la tuile (avec le choix de la personne), qui sert de titre.
  // `app` : ce que la tuile savait (la pièce, la couleur vraie, la classe), pour la tête de la feuille.
  function toileOptionsOuvrir(toile, racine, entite, apres, nom, app) {
    var ctx = toile.contexte(), api = toile.api;
    var fond = el("div", "opt-fond", racine), feuille = el("div", "opt-feuille", fond);
    feuille.setAttribute("role", "dialog"); feuille.setAttribute("aria-modal", "true");
    var teinte = TOILE_OPTIONS_COULEURS[String(entite).split(".")[0]];
    if (teinte) feuille.style.setProperty("--c", "var(--t-c-" + teinte + ")");
    app = app || {};
    if (/^#[0-9a-f]{6}$/i.test(app.couleur || "")) feuille.style.setProperty("--c", [1, 3, 5].map(function (i) { return parseInt(app.couleur.slice(i, i + 2), 16); }).join(","));
    var tete = el("div", "opt-tete", feuille);
    toileTrait(toileTuileTrait({ domaine: String(entite).split(".")[0], classe: app.classe, nom: nom }), el("span", "rond", tete));
    var t = el("div", "t", tete);
    var titre = el("h3", "", t, "…"), etat = el("div", "e", t);
    var fermer = el("button", "fermer", tete, "Fermer"); fermer.type = "button";
    var corps = el("div", "", feuille);
    var tient = false, relecture = null, ouverte = true, derniere = null, inactif = null;
    // Elle monte du bas pendant que l'écran derrière recule ; fermée, elle redescend, déjà hors du doigt.
    var descendre = mouvementFeuille(racine, fond, feuille);
    function clore() {
      if (!ouverte) return;
      ouverte = false; clearInterval(relecture); clearTimeout(inactif); descendre();
      if (apres) apres();
    }
    // 21 décembre : sans geste dans la feuille pendant 20 s, elle se ferme et le mur revient à ses boutons.
    function veille() {
      clearTimeout(inactif);
      inactif = setTimeout(function () { if (tient) veille(); else clore(); }, toile.optionsInactifMs || 20000);
    }
    ["pointerdown", "input", "change", "keydown", "wheel"].forEach(function (n) { feuille.addEventListener(n, veille, true); });
    veille();
    fermer.addEventListener("click", clore);
    fond.addEventListener("click", function (e) { if (e.target === fond) clore(); });
    function lire() {
      if (!ouverte || tient) return Promise.resolve(null);
      return toile.demander_(api + "/toile/options?e=" + encodeURIComponent(entite)).then(function (x) {
        return x.json().catch(function () { return null; }).then(function (b) { return { status: x.status, b: b }; });
      }, function () { return { status: 0, b: null }; }).then(function (r) {
        if (!ouverte || tient) return null;
        if (r.status !== 200 || !r.b || !r.b.options) {
          corps.replaceChildren();
          el("div", "opt-vide", corps, r.status === 403 ? "Pas sans la clé." : r.status === 404 || r.status === 400 ? "Cet appareil ne s'ouvre pas ici." : r.status === 429 ? "Trop de demandes : réessayez dans un instant." : "La maison ne répond pas.");
          return null;
        }
        derniere = r.b.options;
        dessiner(derniere);
        return derniere;
      });
    }
    // Une valeur (curseur, couleur, préréglage) : POST /pieces/agir {jeton, valeur}. Un jeton périmé : la feuille est relue
    // et la valeur renvoyée une fois avec le jeton neuf du même réglage.
    function envoyer(libelle, jeton, valeur, ligne, deja) {
      var e = ligne.querySelector(".p-etat") || el("span", "p-etat", ligne);
      e.className = "p-etat"; e.textContent = "…";
      return piecesDemander(ctx.agir, { jeton: jeton, valeur: valeur }).then(function (r) {
        if (r.status === 200 && r.corps && r.corps.ok) { e.textContent = ""; setTimeout(lire, 700); return; }
        if (r.status === 404 && !deja) {
          tient = false;
          return lire().then(function (o) {
            var g = o && (o.groupes || []).filter(function (x) { return x.libelle === libelle; })[0];
            var neuf = derniere && g && g.jeton;
            var l2 = neuf && corps.querySelector("[data-groupe='" + CSS.escape(libelle) + "']");
            if (neuf && l2) return envoyer(libelle, neuf, valeur, l2, true);
          });
        }
        e.textContent = piecesErreur(r); e.className = "p-etat err";
      });
    }
    function groupeDe(g) {
      var d = el("div", "opt-groupe", corps);
      d.dataset.groupe = g.libelle;
      var l = el("div", "l", d); el("span", "", l, { "Chaleur du blanc": "Blanc", Effet: "Effets" }[g.libelle] || g.libelle);
      return { d: d, l: l };
    }
    // « Allumer / Éteindre », « Marche / Arrêt » : les deux faces d'un même geste.
    function optAllumage(g) { return g.genre === "boutons" && g.boutons && g.boutons.length === 2 && /^(Allumer\/Éteindre|Marche\/Arrêt|Activer\/Désactiver)$/.test(g.boutons[0].libelle + "/" + g.boutons[1].libelle); }
    function boutonJeton(r, e, b) {
      var n = el("button", b.choisi ? "choisi" : "", r, /^(none|off)$/i.test(b.libelle) ? "Aucun" : b.libelle); n.type = "button";
      n.addEventListener("click", function () {
        n.disabled = true;
        piecesAgir(ctx, b.jeton, r, e, false).then(function (ok) { n.disabled = false; if (ok) setTimeout(lire, 700); });
      });
      return n;
    }
    // « 62 % », « 2 900 K ».
    function mesure(v, unite) { return String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, "\u00a0") + " " + unite; }
    function dessiner(o) {
      titre.textContent = nom || o.titre || entite;
      etat.textContent = [app.piece, toileTuileAccord(nom, TOILE_OPTIONS_ETATS[o.etat] || o.etat || "")].filter(Boolean).join(" · ");
      corps.replaceChildren();
      // L'allumage descend en bas de la feuille (croquis 175) ; les autres réglages gardent l'ordre du site.
      var gs = o.groupes || [];
      gs.filter(function (g) { return !optAllumage(g); }).concat(gs.filter(optAllumage)).forEach(function (g) {
        var x = groupeDe(g);
        if (optAllumage(g)) {
          x.d.classList.add("allumage"); x.l.remove();
          var ra = el("div", "opt-btns", x.d), ea = el("span", "p-etat", null), autres = g.boutons.filter(function (b) { return !b.choisi; });
          autres.forEach(function (b) { boutonJeton(ra, ea, b); });
          ra.appendChild(ea);
          return;
        }
        if (g.genre === "boutons") {
          // Les effets, les sources, les modes : un choix parmi d'autres, en puces.
          var r = el("div", "opt-btns" + (/^(Effet|Source|Mode|Nettoyage|Puissance)$/.test(g.libelle) ? " choix" : ""), x.d), e = el("span", "p-etat", null);
          (g.boutons || []).forEach(function (b) {
            boutonJeton(r, e, b);
          });
          r.appendChild(e);
          // Un seul bouton qui porte le nom de son groupe (« Lancer ») : pas d'étiquette en double.
          if ((g.boutons || []).length === 1 && g.boutons[0].libelle === g.libelle) x.l.remove();
        } else if (g.genre === "curseur") {
          var div = g.diviseur || 1, montre = el("b", "", x.l, mesure(g.valeur, g.unite));
          // La piste en creux, son remplissage (`--p`), et le vrai curseur par-dessus. La chaleur du blanc (en kelvins)
          // montre son dégradé du chaud au froid à la place du remplissage.
          var piste = el("div", "opt-piste m-piste" + (g.unite === "K" ? " blanc" : ""), x.d);
          el("span", "m-plein m-couleur", piste);
          var c = el("input", "opt-curseur", piste);
          c.type = "range"; c.min = g.min; c.max = g.max; c.step = g.pas || 1; c.value = g.valeur;
          c.setAttribute("aria-label", g.libelle);
          var remplir = function () { var a = Number(c.min), b = Number(c.max); piste.style.setProperty("--p", (b > a ? Math.max(0, Math.min(100, (Number(c.value) - a) / (b - a) * 100)) : 0).toFixed(1) + "%"); };
          remplir();
          c.addEventListener("input", function () { tient = true; montre.textContent = mesure(Number(c.value), g.unite); remplir(); });
          c.addEventListener("change", function () {
            var v = Number(c.value) / div;
            envoyer(g.libelle, g.jeton, div === 1 ? v : Math.round(v * 100) / 100, x.d).then(function () { setTimeout(function () { tient = false; }, 1500); });
          });
        } else if (g.genre === "couleurs") {
          var cs = el("div", "opt-couleurs", x.d);
          // Celle de la lampe (la plus proche, si elle l'est vraiment) porte l'anneau.
          var vraie = /^#[0-9a-f]{6}$/i.test(g.courante || "") ? [1, 3, 5].map(function (i) { return parseInt(g.courante.slice(i, i + 2), 16); }) : null;
          var ecart = function (c) { return vraie ? Math.hypot(c[0] - vraie[0], c[1] - vraie[1], c[2] - vraie[2]) : 999; };
          var pres = Math.min.apply(null, (g.couleurs || []).map(ecart).concat(60));
          (g.couleurs || []).forEach(function (rgb) {
            var p = el("button", pres < 60 && ecart(rgb) === pres ? "choisi" : "", cs); p.type = "button";
            p.style.background = "rgb(" + rgb.map(Number).join(",") + ")";
            p.setAttribute("aria-label", "Couleur");
            p.addEventListener("click", function () { envoyer(g.libelle, g.jeton, rgb.slice(0, 3), x.d); });
          });
        } else if (g.genre === "choix") {
          var rc = el("div", "opt-btns choix", x.d);
          (g.choix || []).forEach(function (ch) {
            var n = el("button", ch.choisi ? "choisi" : "", rc, ch.libelle); n.type = "button";
            n.addEventListener("click", function () { envoyer(g.libelle, g.jeton, ch.valeur, x.d); });
          });
        }
      });
      if (!(o.groupes || []).length) el("div", "opt-vide", corps, "Rien à régler sur cet appareil : il se montre seulement.");
      if ((o.faits || []).length) {
        var f = el("div", "opt-faits", corps);
        o.faits.forEach(function (x) { f.appendChild(document.createTextNode(x.libelle + " : ")); el("b", "", f, x.valeur); el("br", "", f); });
      }
    }
    lire();
    relecture = setInterval(lire, TOILE_OPTIONS_RELIRE_MS);
    return { fermer: clore, element: fond };
  }
