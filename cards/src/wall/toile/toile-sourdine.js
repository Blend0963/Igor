  // ===== la sourdine au mur (croquis 167, S1 et S3) =====
  // Un bouton micro dans la barre : un toucher met Igor en sourdine tout de suite (« jusqu'à ce que je le réveille ») ;
  // rester appuyé 0,6 s ouvre la fenêtre des durées (S3 : jusqu'à ce que je le réveille, pendant 1 heure, jusqu'à demain
  // 7 h). En sourdine : le bouton devient ambre et barré, la pilule « Demander à Igor » devient « En sourdine · Réveiller
  // Igor », l'œil du haut se ferme et un bandeau discret (verre dépoli, il ne floute pas le mur) le dit en haut. Un
  // toucher sur le bouton, la pilule ou « Réveiller » réveille Igor. L'état vient du site (`/toile/etat.sourdine`) :
  // le mur ne suppose rien. POST /toile/sourdine {active, duree?}.
  var SOURDINE_APPUI_MS = 600;
  var SOURDINE_DUREES = [["toujours", "Jusqu'à ce que je le réveille", "au doigt seulement"], ["1h", "Pendant 1 heure", ""], ["demain7h", "Jusqu'à demain 7 h", ""]];
  var SOURDINE_CAUSES = ["bouton", "voix", "cle"];
  // `etat` : la réponse de /toile/etat ; rend { active, jusqua (ms ou null), cause } ou null (pas de sourdine).
  function sourdineLire(etat) {
    var s = etat && etat.sourdine;
    if (!s || typeof s !== "object" || s.active !== true) return null;
    var j = null;
    if (typeof s.jusqu_a === "number" && isFinite(s.jusqu_a)) j = s.jusqu_a;
    else if (typeof s.jusqu_a === "string") { var d = Date.parse(s.jusqu_a); if (isFinite(d)) j = d; }
    return { active: true, jusqua: j, cause: SOURDINE_CAUSES.indexOf(s.cause) >= 0 ? s.cause : "bouton" };
  }
  // La ligne du bandeau : jusqu'à quand, et pourquoi.
  function sourdineTexte(s, maintenant) {
    if (!s) return "";
    if (s.cause === "cle") return "la clé est retirée · elle le réveillera";
    if (s.cause === "voix" && !s.jusqua) return "à la voix · réveil au doigt seulement";
    if (!s.jusqua) return "jusqu'à ce que vous le réveilliez";
    var d = new Date(s.jusqua), m = new Date(typeof maintenant === "number" ? maintenant : Date.now());
    var demain = new Date(m.getFullYear(), m.getMonth(), m.getDate() + 1);
    var heure = d.getHours() + " h" + (d.getMinutes() ? " " + String(d.getMinutes()).padStart(2, "0") : "");
    if (d.getFullYear() === demain.getFullYear() && d.getMonth() === demain.getMonth() && d.getDate() === demain.getDate()) return "jusqu'à demain " + heure;
    return "jusqu'à " + heure;
  }
  var SOURDINE_MICRO = "M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z";
  var SOURDINE_BARRE = "M3.3 2.3 2 3.6l18.4 18.4 1.3-1.3z";
  var TOILE_SOURDINE_CSS = [
    ".barre > .gauche > .sourdine { order: 98; }",
    // Avec la cloche ET le téléphone, la barre compte huit ronds : ils passent à 76 px pour laisser la pilule entière.
    ".barre > .gauche:has(> .telephone:not([hidden])):has(> .cloche:not([hidden])) { gap: 6px; }",
    ".barre > .gauche:has(> .telephone:not([hidden])):has(> .cloche:not([hidden])) > button { width: 76px; min-width: 76px; height: 76px; border-radius: 38px; }",
    ".barre > .gauche > .sourdine .barre-mic { display: none; }",
    ".barre > .gauche > .sourdine.on { background: rgba(226,169,74,0.18); border-color: var(--t-amber); color: var(--t-amber); box-shadow: 0 0 0 5px rgba(226,169,74,0.25); }",
    ".barre > .gauche > .sourdine.on .barre-mic { display: inline; }",
    // La pilule en sourdine : « EN SOURDINE · Réveiller Igor », ambre.
    ".barre > .demande .sourd-t { display: none; flex-direction: column; line-height: 1.1; }",
    ".barre > .demande.sourd { background: rgba(226,169,74,0.16); border: 3px solid var(--t-amber); color: var(--t-fg); }",
    ".barre > .demande.sourd > .lib, .barre > .demande.sourd.disc .disc-t, .barre > .demande.sourd .stop, .barre > .demande.sourd .reste { display: none !important; }",
    ".barre > .demande.sourd .sourd-t { display: flex; } .barre > .demande.sourd .sourd-t small { font-size: 16px; color: var(--t-amber); letter-spacing: 0.08em; margin-bottom: 3px; }",
    ".barre > .demande.sourd .oeil, :host([data-sourdine]) .haut .oeil, :host([data-sourdine]) .accueil .entete .oeil, :host([data-sourdine]) .mur-invite .entete .oeil { border-color: var(--t-amber); }",
    ".barre > .demande.sourd .oeil i, :host([data-sourdine]) .haut .oeil i, :host([data-sourdine]) .accueil .entete .oeil i, :host([data-sourdine]) .mur-invite .entete .oeil i { background: var(--t-amber); width: 60%; height: 4px; border-radius: 2px; }",
    // Le bandeau discret, en haut, sur toutes les pages.
    ".bandeau-sourdine { position: absolute; left: 24px; right: 24px; top: 24px; z-index: 170; min-height: 120px; border-radius: 30px; display: flex; align-items: center; gap: 22px; padding: 0 18px 0 30px; animation: sourd-descend 0.36s " + (typeof vitreRessort === "function" ? vitreRessort(360, 0.78, 18) : "ease-out") + " both; }",
    ".bandeau-sourdine .oeil { width: 40px; height: 40px; border-color: var(--t-amber); } .bandeau-sourdine .oeil i { background: var(--t-amber); width: 60%; height: 4px; border-radius: 2px; }",
    ".bandeau-sourdine .tx { flex: 1; min-width: 0; font-size: 30px; font-weight: 500; } .bandeau-sourdine .tx small { display: block; font-size: 24px; font-weight: 400; color: var(--t-dim); margin-top: 4px; }",
    ".bandeau-sourdine button { flex: none; height: 84px; padding: 0 30px; border-radius: 42px; font-size: 26px; font-weight: 600; " + MATIERE.principal + " }",
    ":host([data-mode=verrou]) .bandeau-sourdine, :host([data-mode=alarme]) .bandeau-sourdine { display: none; }",
    "@keyframes sourd-descend { from { opacity: 0; transform: translateY(-30px); } }",
    // La fenêtre des durées (S3).
    ".sourdine-choix { position: absolute; left: 60px; right: 60px; top: 560px; z-index: 180; " + MATIERE.panneau + " padding: 36px; display: flex; flex-direction: column; gap: 22px; }",
    ".sourdine-choix h3 { margin: 0 0 6px; font: 600 40px var(--t-font); }",
    ".sourdine-choix .opt { display: flex; align-items: center; gap: 22px; min-height: 104px; padding: 0 28px; border-radius: var(--t-r-bloc); " + MATIERE.bouton + " font-size: 32px; text-align: left; }",
    ".sourdine-choix .opt span { flex: 1; } .sourdine-choix .opt small { color: var(--t-dim); font-size: 24px; }",
    ".sourdine-choix .opt::before { content: ''; flex: none; width: 36px; height: 36px; border-radius: 50%; border: 4px solid var(--t-dim); box-sizing: border-box; }",
    // La durée choisie : l'état « choisi » de la matière (pleine et claire), sa pastille et son détail en sombre.
    ".sourdine-choix .opt.on { " + MATIERE.choisi + " } .sourdine-choix .opt.on small { color: var(--t-choisi-fg); opacity: .7; }",
    ".sourdine-choix .opt.on::before { border-color: var(--t-choisi-fg); background: radial-gradient(var(--t-choisi-fg) 45%, transparent 50%); }",
    ".sourdine-choix .bt { display: flex; gap: 18px; margin-top: 10px; } .sourdine-choix .bt button { height: 96px; padding: 0 44px; border-radius: 48px; font-size: 32px; font-weight: 500; " + MATIERE.pilule + " }",
    ".sourdine-choix .bt .oui { font-weight: 600; " + MATIERE.principal + " }",
    ".sourdine-choix .err { color: var(--t-amber); font-size: 24px; min-height: 0; } .sourdine-choix .err:empty { display: none; }",
    "@media (prefers-reduced-motion: reduce) { .bandeau-sourdine { animation: fondu 150ms both; } }"
  ].join("\n");
  // `t` : la toile ; `gauche` : la rangée de gauche de la barre ; `dem` : la pilule « Demander à Igor ».
  function toileSourdine(t, gauche, dem, barre) {
    var bouton = el("button", "sourdine", gauche); bouton.type = "button";
    bouton.innerHTML = "<svg viewBox='0 0 24 24' aria-hidden='true'><path d='" + SOURDINE_MICRO + "'/><path class='barre-mic' d='" + SOURDINE_BARRE + "'/></svg>";
    el("span", "", bouton, "Sourdine");
    // Le texte n'est écrit qu'en sourdine : la pilule garde sinon son seul « Demander à Igor ».
    var texte = el("span", "sourd-t", dem);
    function texteSourdine(oui) { texte.replaceChildren(); if (oui) { el("small", "", texte, "EN SOURDINE"); texte.appendChild(document.createTextNode("Réveiller Igor")); } }
    var bandeau = null, choix = null, etat = null, envoi = false, minuteur = null, appuiLong = false;
    function libelles() {
      bouton.setAttribute("aria-label", etat ? "Réveiller Igor" : "Mettre Igor en sourdine (rester appuyé : pour combien de temps)");
      bouton.title = etat ? "Réveiller Igor" : "Sourdine";
    }
    function envoyer(corps) {
      if (envoi) return Promise.resolve(false);
      envoi = true;
      return t.poster(t.api + "/toile/sourdine", corps).then(function (x) { return !!(x && x.ok); }, function () { return false; }).then(function (ok) {
        envoi = false;
        // L'état réel arrive par /toile/etat ; on relit tout de suite pour ne pas attendre 2 s.
        if (ok && t.sonder) t.sonder();
        return ok;
      });
    }
    function reveiller() { return envoyer({ active: false }); }
    function fermerChoix() { if (!choix) return; var c = choix; choix = null; c.remove(); if (t.vitre) t.vitre.fermer(c); }
    function ouvrirChoix() {
      fermerChoix();
      if (t.fermerTout) t.fermerTout();
      var pris = "toujours";
      choix = el("div", "sourdine-choix vitre-sort", t.r);
      choix.setAttribute("role", "dialog");
      el("h3", "", choix, "Mettre Igor en sourdine");
      var opts = SOURDINE_DUREES.map(function (d) {
        var b = el("button", "opt" + (d[0] === pris ? " on" : ""), choix); b.type = "button"; b.dataset.duree = d[0];
        el("span", "", b, d[1]); if (d[2]) el("small", "", b, d[2]);
        b.addEventListener("click", function () { pris = d[0]; opts.forEach(function (o) { o.classList.toggle("on", o === b); }); });
        return b;
      });
      var err = el("div", "err", choix);
      var bt = el("div", "bt", choix);
      var oui = el("button", "oui", bt, "Sourdine"); oui.type = "button";
      var non = el("button", "", bt, "Annuler"); non.type = "button";
      oui.addEventListener("click", function () { envoyer({ active: true, duree: pris }).then(function (ok) { if (ok) fermerChoix(); else err.textContent = "La sourdine n'est pas passée. Réessayez."; }); });
      non.addEventListener("click", fermerChoix);
      if (t.vitre) t.vitre.ouvrir(choix, { niveau: "fenetre", nets: [choix], ancre: bouton, fermer: fermerChoix });
    }
    // L'appui long ouvre les durées ; un toucher bascule.
    bouton.addEventListener("pointerdown", function () {
      appuiLong = false;
      if (etat) return;
      minuteur = setTimeout(function () { minuteur = null; appuiLong = true; ouvrirChoix(); }, SOURDINE_APPUI_MS);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (n) { bouton.addEventListener(n, function () { if (minuteur) { clearTimeout(minuteur); minuteur = null; } }); });
    bouton.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    bouton.addEventListener("click", function () {
      if (appuiLong) { appuiLong = false; return; }
      if (etat) reveiller(); else envoyer({ active: true, duree: "toujours" });
    });
    // En sourdine, la pilule réveille Igor au lieu d'ouvrir le champ (capturé sur la barre, avant son action).
    barre.addEventListener("click", function (e) {
      if (!etat || !e.target || !e.target.closest || e.target.closest(".demande") !== dem) return;
      e.stopImmediatePropagation();
      reveiller();
    }, true);
    function dessinerBandeau() {
      if (!etat) { if (bandeau) { bandeau.remove(); bandeau = null; } return; }
      if (!bandeau) {
        bandeau = el("div", "bandeau-verre bandeau-sourdine", t.r);
        bandeau.setAttribute("role", "status");
        var o = toileOeil(bandeau, true); o.classList.add("ferme");
        var tx = el("div", "tx", bandeau); bandeau.titre = el("span", "", tx, "Igor est en sourdine"); bandeau.sous = el("small", "", tx);
        var b = el("button", "", bandeau, "Réveiller"); b.type = "button";
        b.addEventListener("click", reveiller);
      }
      bandeau.sous.textContent = "N'écoute pas, ne parle pas · " + sourdineTexte(etat, Date.now());
    }
    libelles();
    return {
      appliquer: function (e) {
        etat = sourdineLire(e);
        bouton.classList.toggle("on", !!etat);
        if (dem.classList.contains("sourd") !== !!etat) texteSourdine(!!etat);
        dem.classList.toggle("sourd", !!etat);
        if (etat) t.dataset.sourdine = etat.cause; else delete t.dataset.sourdine;
        if (etat) fermerChoix();
        libelles();
        dessinerBandeau();
      },
      active: function () { return !!etat; },
      bouton: bouton,
      oublier: function () { fermerChoix(); etat = null; bouton.classList.remove("on"); texteSourdine(false); dem.classList.remove("sourd"); delete t.dataset.sourdine; dessinerBandeau(); }
    };
  }
