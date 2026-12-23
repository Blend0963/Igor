  // ----- Le réveil sur le mur (0.90.3) : l'intégration « Alarm Clocks » de Home Assistant, déjà réglée -----
  // GET /toile/accueil donne `reveil` (rien : aucune carte) : { nom, actif, heure, prochain?, sonne, etat?, jours[],
  // jeton: { actif, heure, repeter, arreter } }. Aucune commande dans la page : des jetons ⚡ (POST /pieces/agir), dont
  // celui de l'heure reçoit « HH:MM » en valeur. Tout texte passe par el() (textContent).
  //   - la carte de l'Accueil : la prochaine sonnerie (ou « Éteint »), un toucher ouvre la fenêtre de réglage ;
  //   - la fenêtre : l'heure (heures ±1, minutes ±5), les jours, l'activation ;
  //   - la sonnerie (16 déc. 2026) : jamais d'écran en grand ; la carte de l'Accueil dit « Réveil en cours » et porte
//     « Répéter » et « Arrêter », sans confirmation ; « Arrêter » met aussi en pause les lecteurs qui jouent (jeton `pause`).
  var TOILE_REVEIL_CSS = [
    // 15 déc. 2026 : la carte est un encart comme les autres de l'Accueil ; le réglage se déplie DANS la carte (plus de
    // panneau flottant géant), reste affiché tant qu'on veut et se replie d'un toucher sur l'en-tête.
    ".accueil .carte.reveil { display: block; } .accueil .carte.reveil[hidden] { display: none; }",
    // La tête du croquis 175 : l'anneau qui se remplit jusqu'à la sonnerie (sur 24 h), l'heure, « Réveil · demain », le
    // temps qui reste, les jours en pastilles, l'interrupteur. Un toucher ailleurs que sur l'interrupteur déplie le réglage.
    ".accueil .carte.reveil .tete { display: flex; align-items: center; gap: 26px; cursor: pointer; min-height: 104px; }",
    ".accueil .carte.reveil .anneau { width: 104px; height: 104px; flex: none; position: relative; display: grid; place-items: center; } .accueil .carte.reveil .anneau svg.a { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); fill: none; stroke-width: 5; stroke-linecap: round; }",
    ".accueil .carte.reveil .anneau .fond { stroke: rgba(255,255,255,.08); } .accueil .carte.reveil .anneau .arc { stroke: var(--t-amber); stroke-dasharray: 295.3; stroke-dashoffset: 295.3; } .accueil .carte.reveil .anneau svg.i-t { font-size: 40px; color: var(--t-amber); }",
    ".accueil .carte.reveil .h { font-size: 76px; line-height: 1; color: var(--t-fg); " + MATIERE.num + " letter-spacing: -.03em; font-feature-settings: normal; font-variant-numeric: normal; }",
    ".accueil .carte.reveil .d { flex: 1; min-width: 0; font-size: 26px; line-height: 32px; color: var(--t-dim); } .accueil .carte.reveil .d > span { font-size: 22px; } .accueil .carte.reveil .d b { display: block; color: var(--t-fg); font-weight: 500; font-size: 26px; }",
    ".accueil .carte.reveil .jrs { display: flex; gap: 8px; margin-top: 9px; } .accueil .carte.reveil .jrs i { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; font: 500 17px var(--t-font); color: var(--t-mute); border: 1px solid var(--t-line); } .accueil .carte.reveil .jrs i.on { " + MATIERE.principal + " }",
    ".accueil .carte.reveil.eteint .h, .accueil .carte.reveil.eteint .anneau svg.i-t { color: var(--t-mute); } .accueil .carte.reveil.eteint .d b { color: var(--t-dim); }",
    ".accueil .panneau-reveil { margin-top: 18px; padding-top: 18px; " + MATIERE.filet + " display: flex; flex-direction: column; gap: 18px; } .accueil .panneau-reveil[hidden] { display: none; }",
    // La matière (croquis 175, mur B) : + et − sont des ronds en relief, les jours des pastilles (ambre plein quand le
    // jour sonne), « Allumé » une pilule teintée d'ambre ; le réveil qui sonne est en verre ambre, « Arrêter » sa seule
    // action pleine.
    ".accueil .panneau-reveil button { min-height: 64px; font-size: 24px; border-radius: 32px; " + MATIERE.pilule + " }",
    ".accueil .panneau-reveil .reglage { display: flex; align-items: center; justify-content: center; gap: 18px; } .accueil .panneau-reveil .reglage button { width: 64px; padding: 0; border-radius: 50%; } .accueil .panneau-reveil .reglage b { font-size: 52px; min-width: 90px; text-align: center; " + MATIERE.num + " } .accueil .panneau-reveil .reglage i { font-size: 48px; font-style: normal; color: var(--t-dim); " + MATIERE.num + " }",
    ".accueil .panneau-reveil .colonne { display: flex; flex-direction: column; align-items: center; gap: 10px; }",
    ".accueil .panneau-reveil .jours { display: flex; gap: 12px; } .accueil .panneau-reveil .jours button { flex: 1; min-width: 0; padding: 0; border-radius: 20px; " + MATIERE.puce + " } .accueil .panneau-reveil .jours button.on { " + MATIERE.principal + " }",
    ".accueil .panneau-reveil .bas-r { display: flex; gap: 18px; } .accueil .panneau-reveil .bas-r button { flex: 1; } .accueil .panneau-reveil button.actif.on { " + MATIERE.actif + " }",
    ".accueil .carte.reveil.sonne { " + MATIERE.verre + " border-radius: var(--t-r-carte); } .accueil .carte.reveil.sonne .d b { color: var(--t-amber); }",
    ".accueil .carte.reveil .sonne-r { display: flex; gap: 18px; margin-top: 18px; } .accueil .carte.reveil .sonne-r[hidden] { display: none; }",
    ".accueil .carte.reveil .sonne-r button { flex: 1; min-height: 64px; font-size: 24px; border-radius: 32px; " + MATIERE.pilule + " } .accueil .carte.reveil .sonne-r button.arret { " + MATIERE.principal + " } .accueil .carte.reveil .sonne-r button:disabled { opacity: 0.5; }"
  ].join("\n");
  var TOILE_REVEIL_JOURS = { 0: "dimanche", 1: "lundi", 2: "mardi", 3: "mercredi", 4: "jeudi", 5: "vendredi", 6: "samedi" };
  // La prochaine sonnerie dite simplement : { jour: « demain », dans: « 11 h 28 », ms }.
  function toileReveilQuand(iso, maintenant) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    var n = new Date(maintenant || Date.now()), j0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
    var j1 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), ecart = Math.round((j1 - j0) / 86400000), ms = d.getTime() - n.getTime();
    if (ms < 0) return null;
    return { jour: ecart === 0 ? "aujourd'hui" : ecart === 1 ? "demain" : TOILE_REVEIL_JOURS[d.getDay()], dans: ecart > 1 ? Math.round(ms / 86400000) + " jours" : toileDureeDite(Math.max(1, Math.ceil(ms / 60000))), ms: ms };
  }
  // L'anneau du croquis (104 px) : une piste et un arc ; rend la fonction qui le remplit (0 à 1).
  function toileAnneau(parent) {
    var NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), arc = null;
    s.setAttribute("class", "a"); s.setAttribute("viewBox", "0 0 104 104"); s.setAttribute("aria-hidden", "true");
    ["fond", "arc"].forEach(function (c) { arc = document.createElementNS(NS, "circle"); arc.setAttribute("class", c); arc.setAttribute("cx", "52"); arc.setAttribute("cy", "52"); arc.setAttribute("r", "47"); s.appendChild(arc); });
    parent.appendChild(s);
    return function (p) { arc.style.strokeDashoffset = String(295.3 * (1 - p)); arc.style.visibility = p > 0 ? "" : "hidden"; };
  }
  // Le moment où la lecture de l'accueil s'accélère : la sonnerie en cours, ou une dans les 10 minutes.
  function toileReveilProche(r, maintenant) {
    if (!r) return false;
    if (r.sonne) return true;
    var t = r.prochain ? Date.parse(r.prochain) : NaN, n = maintenant || Date.now();
    return !isNaN(t) && t - n < 600000 && t - n > -600000;
  }
  function toileReveilAgir(toile, jeton, relire) {
    var etat = el("span", "p-etat", null);
    return piecesAgir(toile.contexte(), jeton, el("div", "", null), etat, false).then(function (ok) { if (relire) relire(); return ok; });
  }
  // La carte et la fenêtre de réglage (dans l'Accueil).
  function toileReveilCarte(vue, pan, toile, relire) {
    var carte = el("div", "carte reveil", vue); carte.hidden = true;
    var tete = el("div", "tete", carte);
    tete.setAttribute("role", "button"); tete.tabIndex = 0; tete.setAttribute("aria-label", "Régler le réveil");
    var anneau = el("div", "anneau", tete), arc = toileAnneau(anneau); toileTrait("reveil", anneau);
    var h = el("span", "h", tete), d = el("span", "d", tete);
    var inter = el("button", "m-inter", tete); inter.type = "button"; inter.setAttribute("role", "switch"); inter.setAttribute("aria-label", "Réveil allumé");
    var rate = "", rateMin = null;
    inter.addEventListener("click", function (ev) {
      ev.stopPropagation();
      var j = courant && courant.jeton && courant.jeton.actif;
      if (!j) return;
      inter.disabled = true;
      toileReveilAgir(toile, j, relire).then(function (ok) {
        inter.disabled = false;
        if (ok) return;
        // Un échec se dit dans la carte, 5 s.
        rate = "Le réveil n'a pas répondu"; clearTimeout(rateMin); rateMin = setTimeout(function () { rate = ""; dessiner(); }, 5000);
        dessiner();
      });
    });
    var sr = el("div", "sonne-r", carte); sr.hidden = true;
    var fen = el("div", "panneau-reveil", carte); fen.hidden = true;
    var courant = null, edition = null, ouvert = false, tu = false;
    function ouvrir() { if (!courant) return; edition = courant.heure.split(":").map(Number); ouvert = true; fen.hidden = false; carte.classList.add("ouvert"); dessiner(); }
    function fermer() { ouvert = false; fen.hidden = true; carte.classList.remove("ouvert"); }
    function basculer() { if (ouvert) fermer(); else ouvrir(); }
    tete.addEventListener("click", basculer);
    tete.addEventListener("keydown", function (ev) { if (ev.target === inter) return; if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); basculer(); } });
    function bouton(parent, cls, texte, f, label) {
      var b = el("button", cls, parent, texte); b.type = "button";
      if (label) b.setAttribute("aria-label", label);
      b.addEventListener("click", f);
      return b;
    }
    // La sonnerie : « Arrêter » envoie le jeton « arrêter », puis celui de la pause des lecteurs s'il y en a un.
    function sonnerie(cle) {
      var jt = courant && courant.jeton, j = jt && jt[cle];
      if (!j) return;
      tu = true; dessiner();
      var pause = cle === "arreter" && jt.pause ? jt.pause : null;
      toileReveilAgir(toile, j, pause ? null : relire).then(function () { if (pause) toileReveilAgir(toile, pause, relire); });
    }
    function dessiner() {
      var r = courant;
      if (!r) { carte.hidden = true; sr.hidden = true; fermer(); return; }
      carte.hidden = false;
      var sonne = r.sonne === true && r.etat === "sonne";
      if (!sonne) tu = false;
      carte.classList.toggle("sonne", sonne);
      carte.classList.toggle("eteint", !r.actif);
      h.textContent = r.heure;
      d.replaceChildren();
      var nom = r.nom || "Réveil", quand = r.actif && r.prochain ? toileReveilQuand(r.prochain) : null;
      el("b", "", d, sonne ? "Réveil en cours" : !r.actif ? nom + " éteint" : r.etat === "repetition" ? nom + " · en répétition" : quand ? nom + " · " + quand.jour : nom);
      el("span", "", d, (rate || (sonne ? nom : !r.actif ? "toucher pour régler" : quand ? "dans " + quand.dans : "Allumé")));
      if (r.actif && !sonne && r.jours && r.jours.length) {
        var js0 = el("div", "jrs", d);
        r.jours.forEach(function (j) { el("i", j.on ? "on" : "", js0, String(j.nom || "").charAt(0).toUpperCase()); });
        js0.setAttribute("role", "img"); js0.setAttribute("aria-label", r.jours.filter(function (j) { return j.on; }).map(function (j) { return j.nom; }).join(", "));
      }
      arc(sonne ? 1 : quand ? Math.min(1, quand.ms / 86400000) : 0);
      inter.hidden = sonne; inter.classList.toggle("m-on", !!r.actif); inter.setAttribute("aria-checked", r.actif ? "true" : "false");
      if (!(r.jeton && r.jeton.actif)) inter.disabled = true; else if (!rate) inter.disabled = false;
      sr.hidden = !sonne;
      if (sonne) {
        sr.replaceChildren();
        var jt0 = r.jeton || {};
        var rep = bouton(sr, "", "Répéter", function () { sonnerie("repeter"); });
        var arr = bouton(sr, "arret", "Arrêter", function () { sonnerie("arreter"); });
        rep.disabled = tu || !jt0.repeter; arr.disabled = tu || !jt0.arreter;
      }
      if (!ouvert || !edition) return;
      fen.replaceChildren();
      el("div", "t", fen, (r.nom || "Réveil") + " : régler");
      var reg = el("div", "reglage", fen);
      function pad(n) { return ("0" + n).slice(-2); }
      function col(libelle, pas, i, mod) {
        var c = el("div", "colonne", reg);
        bouton(c, "", "+", function () { edition[i] = (edition[i] + pas + mod) % mod; dessiner(); }, libelle + " en plus");
        el("b", "", c, pad(edition[i]));
        bouton(c, "", "−", function () { edition[i] = (edition[i] - pas + mod) % mod; dessiner(); }, libelle + " en moins");
      }
      col("Heures", 1, 0, 24); el("i", "", reg, ":"); col("Minutes", 5, 1, 60);
      if (r.jours && r.jours.length) {
        var js = el("div", "jours", fen);
        r.jours.forEach(function (j) {
          var b = bouton(js, j.on ? "on" : "", j.nom, function () { if (j.jeton) toileReveilAgir(toile, j.jeton, relire); });
          b.disabled = !j.jeton; b.setAttribute("aria-pressed", j.on ? "true" : "false");
        });
      }
      var bas = el("div", "bas-r", fen), jt = r.jeton || {};
      var a = bouton(bas, "actif" + (r.actif ? " on" : ""), r.actif ? "Allumé" : "Éteint", function () { if (jt.actif) toileReveilAgir(toile, jt.actif, relire); });
      a.disabled = !jt.actif;
      var ok = bouton(bas, "", "Enregistrer l'heure", function () {
        if (!jt.heure) return;
        var etat = el("span", "p-etat", null);
        ok.disabled = true;
        piecesDemander(toile.contexte().agir, { jeton: jt.heure, valeur: pad(edition[0]) + ":" + pad(edition[1]) }).then(function (res) { ok.disabled = false; if (res.status === 200 && res.corps && res.corps.ok) { if (relire) relire(); } else { etat.textContent = piecesErreur(res); ok.textContent = etat.textContent; } });
      });
      ok.disabled = !jt.heure;
      bouton(bas, "", "Fermer", fermer);
    }
    return { donner: function (r) { courant = r || null; dessiner(); }, oublier: function () { courant = null; dessiner(); } };
  }
