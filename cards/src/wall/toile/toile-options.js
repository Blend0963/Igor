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
    ".opt-fond { position: absolute; left: 0; right: 0; top: 0; bottom: 0; z-index: 125; background: rgba(0,0,0,.6); display: flex; align-items: flex-end; justify-content: center; }",
    ".opt-feuille { width: 100%; max-height: calc(100% - 80px); overflow-y: auto; overscroll-behavior: contain; background: var(--t-card); border-top: 1px solid var(--t-line); border-radius: 32px 32px 0 0; padding: 28px 36px calc(var(--barre-h, 0px) + 24px); }",
    ".opt-tete { display: flex; align-items: flex-start; gap: 20px; margin-bottom: 8px; }",
    ".opt-tete .t { flex: 1; min-width: 0; } .opt-tete h3 { margin: 0; font-size: 40px; font-weight: 600; overflow-wrap: anywhere; }",
    ".opt-tete .e { color: var(--t-dim); font-size: 26px; margin-top: 6px; }",
    ".opt-tete .fermer { flex: none; min-height: 72px; padding: 0 30px; font-size: 26px; border-radius: 36px; }",
    ".opt-groupe { margin-top: 26px; }",
    ".opt-groupe > .l { display: flex; justify-content: space-between; gap: 16px; color: var(--t-dim); font-size: 24px; margin-bottom: 12px; }",
    ".opt-groupe > .l b { color: var(--t-fg); font-weight: 600; font-family: var(--t-num); }",
    ".opt-btns { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }",
    ".opt-btns > span { display: contents; }",
    ".opt-btns button { flex: 1 1 200px; min-height: 72px; padding: 0 24px; font-size: 26px; border-radius: 20px; background: var(--t-card2); border: 2px solid transparent; }",
    ".opt-btns button.choisi { " + TOILE_CHOISI + " }",
    ".opt-btns .p-etat, .opt-groupe .p-etat { flex-basis: 100%; color: var(--t-dim); font-size: 22px; min-height: 0; }",
    ".opt-btns .p-etat:empty { display: none; } .opt-groupe .p-etat.err { color: var(--t-amber); }",
    ".opt-btns .p-confirmer { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; font-size: 24px; }",
    ".opt-curseur { width: 100%; height: 72px; margin: 0; background: transparent; -webkit-appearance: none; appearance: none; touch-action: none; }",
    ".opt-curseur::-webkit-slider-runnable-track { height: 16px; border-radius: 8px; background: var(--t-line); }",
    ".opt-curseur::-webkit-slider-thumb { -webkit-appearance: none; width: 56px; height: 56px; margin-top: -20px; border-radius: 50%; background: var(--t-fg); border: 4px solid var(--t-card); }",
    ".opt-curseur::-moz-range-track { height: 16px; border-radius: 8px; background: var(--t-line); }",
    ".opt-curseur::-moz-range-thumb { width: 56px; height: 56px; border-radius: 50%; background: var(--t-fg); border: 4px solid var(--t-card); }",
    ".opt-couleurs { display: flex; flex-wrap: wrap; gap: 16px; }",
    ".opt-couleurs button { flex: none; width: 80px; height: 80px; min-width: 0; min-height: 0; border-radius: 50%; border: 3px solid rgba(255,255,255,.18); padding: 0; }",
    ".opt-faits { margin-top: 26px; color: var(--t-dim); font-size: 24px; line-height: 1.6; }",
    ".opt-faits b { color: var(--t-fg); font-weight: 400; }",
    ".opt-vide { color: var(--t-dim); font-size: 26px; margin-top: 22px; }"
  ].join("\n");
  var TOILE_OPTIONS_ETATS = { on: "allumé", off: "éteint", open: "ouvert", closed: "fermé", opening: "s'ouvre", closing: "se ferme", playing: "en lecture", paused: "en pause", idle: "inactif", standby: "en veille", cleaning: "nettoie", docked: "sur sa base", returning: "rentre", heat: "chauffe", cool: "refroidit", locked: "verrouillé", unlocked: "déverrouillé", disarmed: "désarmée", armed_away: "armée", armed_home: "armée (présence)", armed_night: "armée (nuit)", unavailable: "indisponible", unknown: "inconnu" };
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
  function toileOptionsOuvrir(toile, racine, entite, apres, nom) {
    var ctx = toile.contexte(), api = toile.api;
    var fond = el("div", "opt-fond", racine), feuille = el("div", "opt-feuille", fond);
    feuille.setAttribute("role", "dialog"); feuille.setAttribute("aria-modal", "true");
    var tete = el("div", "opt-tete", feuille), t = el("div", "t", tete);
    var titre = el("h3", "", t, "…"), etat = el("div", "e", t);
    var fermer = el("button", "fermer", tete, "Fermer"); fermer.type = "button";
    var corps = el("div", "", feuille);
    var tient = false, relecture = null, ouverte = true, derniere = null, inactif = null;
    function clore() {
      if (!ouverte) return;
      ouverte = false; clearInterval(relecture); clearTimeout(inactif); fond.remove();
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
      var l = el("div", "l", d); el("span", "", l, g.libelle);
      return { d: d, l: l };
    }
    function dessiner(o) {
      titre.textContent = nom || o.titre || entite;
      etat.textContent = TOILE_OPTIONS_ETATS[o.etat] || o.etat || "";
      corps.replaceChildren();
      (o.groupes || []).forEach(function (g) {
        var x = groupeDe(g);
        if (g.genre === "boutons") {
          var r = el("div", "opt-btns", x.d), e = el("span", "p-etat", null);
          (g.boutons || []).forEach(function (b) {
            var n = el("button", b.choisi ? "choisi" : "", r, b.libelle); n.type = "button";
            n.addEventListener("click", function () {
              n.disabled = true;
              piecesAgir(ctx, b.jeton, r, e, false).then(function (ok) { n.disabled = false; if (ok) setTimeout(lire, 700); });
            });
          });
          r.appendChild(e);
          // Un seul bouton qui porte le nom de son groupe (« Lancer ») : pas d'étiquette en double.
          if ((g.boutons || []).length === 1 && g.boutons[0].libelle === g.libelle) x.l.remove();
        } else if (g.genre === "curseur") {
          var div = g.diviseur || 1, montre = el("b", "", x.l, Math.round(g.valeur) + " " + g.unite);
          var c = el("input", "opt-curseur", x.d);
          c.type = "range"; c.min = g.min; c.max = g.max; c.step = g.pas || 1; c.value = g.valeur;
          c.setAttribute("aria-label", g.libelle);
          c.addEventListener("input", function () { tient = true; montre.textContent = c.value + " " + g.unite; });
          c.addEventListener("change", function () {
            var v = Number(c.value) / div;
            envoyer(g.libelle, g.jeton, div === 1 ? v : Math.round(v * 100) / 100, x.d).then(function () { setTimeout(function () { tient = false; }, 1500); });
          });
        } else if (g.genre === "couleurs") {
          var cs = el("div", "opt-couleurs", x.d);
          (g.couleurs || []).forEach(function (rgb) {
            var p = el("button", "", cs); p.type = "button";
            p.style.background = "rgb(" + rgb.map(Number).join(",") + ")";
            p.setAttribute("aria-label", "Couleur");
            p.addEventListener("click", function () { envoyer(g.libelle, g.jeton, rgb.slice(0, 3), x.d); });
          });
        } else if (g.genre === "choix") {
          var rc = el("div", "opt-btns", x.d);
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
