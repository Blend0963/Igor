  // ----- Le réveil sur le mur (0.90.3) : l'intégration « Alarm Clocks » de Home Assistant, déjà réglée -----
  // GET /toile/accueil donne `reveil` (rien : aucune carte) : { nom, actif, heure, prochain?, sonne, etat?, jours[],
  // jeton: { actif, heure, repeter, arreter } }. Aucune commande dans la page : des jetons ⚡ (POST /pieces/agir), dont
  // celui de l'heure reçoit « HH:MM » en valeur. Tout texte passe par el() (textContent).
  //   - la carte de l'Accueil : la prochaine sonnerie (ou « Éteint »), un toucher ouvre la fenêtre de réglage ;
  //   - la fenêtre : l'heure (heures ±1, minutes ±5), les jours, l'activation ;
  //   - la sonnerie : en grand devant tout, « Répéter » et « Arrêter », sans confirmation.
  var TOILE_REVEIL_CSS = [
    // 15 déc. 2026 : la carte est un encart comme les autres de l'Accueil ; le réglage se déplie DANS la carte (plus de
    // panneau flottant géant), reste affiché tant qu'on veut et se replie d'un toucher sur l'en-tête.
    ".accueil .carte.reveil { display: block; } .accueil .carte.reveil[hidden] { display: none; }",
    ".accueil .carte.reveil .tete { display: flex; align-items: center; gap: 22px; cursor: pointer; min-height: 64px; }",
    ".accueil .carte.reveil .h { font: 300 56px var(--t-num); color: var(--t-fg); } .accueil .carte.reveil.eteint .h { color: var(--t-dim); }",
    ".accueil .carte.reveil .d { flex: 1; font-size: 24px; color: var(--t-dim); min-width: 0; } .accueil .carte.reveil .d b { display: block; color: var(--t-fg); font-weight: 500; font-size: 26px; }",
    ".accueil .carte.reveil .plie { font-size: 30px; color: var(--t-dim); flex: none; } .accueil .carte.reveil.ouvert .plie { transform: rotate(180deg); }",
    ".accueil .panneau-reveil { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--t-line); display: flex; flex-direction: column; gap: 14px; } .accueil .panneau-reveil[hidden] { display: none; }",
    ".accueil .panneau-reveil button { min-height: 64px; font-size: 24px; border-radius: 20px; background: var(--t-card2); color: var(--t-fg); border: 1px solid var(--t-line); }",
    ".accueil .panneau-reveil .reglage { display: flex; align-items: center; justify-content: center; gap: 12px; } .accueil .panneau-reveil .reglage button { width: 64px; padding: 0; } .accueil .panneau-reveil .reglage b { font: 300 52px var(--t-num); min-width: 90px; text-align: center; } .accueil .panneau-reveil .reglage i { font: 300 48px var(--t-num); font-style: normal; }",
    ".accueil .panneau-reveil .colonne { display: flex; flex-direction: column; gap: 6px; }",
    ".accueil .panneau-reveil .jours { display: flex; gap: 8px; } .accueil .panneau-reveil .jours button { flex: 1; min-width: 0; padding: 0; } .accueil .panneau-reveil .jours button.on { border: 2px solid var(--t-amber); color: var(--t-amber); }",
    ".accueil .panneau-reveil .bas-r { display: flex; gap: 10px; } .accueil .panneau-reveil .bas-r button { flex: 1; } .accueil .panneau-reveil button.actif.on { border: 2px solid var(--t-amber); color: var(--t-amber); }",
    ".reveil-sonne { position: absolute; inset: 0; z-index: 2000; background: rgba(8, 8, 8, 0.97); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 36px; color: var(--t-fg); } .reveil-sonne[hidden] { display: none; }",
    ".reveil-sonne .h { font: 300 260px var(--t-num); line-height: 1; } .reveil-sonne .n { font-size: 38px; color: var(--t-amber); letter-spacing: 0.08em; }",
    ".reveil-sonne .rangee { display: flex; gap: 24px; width: 880px; max-width: 90%; } .reveil-sonne button { flex: 1; min-height: 190px; font-size: 52px; border-radius: 40px; border: 2px solid var(--t-line); background: var(--t-card2); color: var(--t-fg); } .reveil-sonne button.arret { border-color: var(--t-amber); color: var(--t-amber); } .reveil-sonne button:disabled { opacity: 0.5; }"
  ].join("\n");
  var TOILE_REVEIL_JOURS = { 0: "dimanche", 1: "lundi", 2: "mardi", 3: "mercredi", 4: "jeudi", 5: "vendredi", 6: "samedi" };
  // « demain à 07:30 », « aujourd'hui à 07:30 », « lundi à 07:30 » : la prochaine sonnerie dite simplement.
  function toileReveilProchain(iso, maintenant) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    var n = new Date(maintenant || Date.now()), j0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
    var j1 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), ecart = Math.round((j1 - j0) / 86400000);
    var h = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
    return (ecart === 0 ? "aujourd'hui" : ecart === 1 ? "demain" : TOILE_REVEIL_JOURS[d.getDay()]) + " à " + h;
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
    var h = el("span", "h", tete), d = el("span", "d", tete); el("span", "plie", tete, "⌄");
    var fen = el("div", "panneau-reveil", carte); fen.hidden = true;
    var courant = null, edition = null, ouvert = false;
    function ouvrir() { if (!courant) return; edition = courant.heure.split(":").map(Number); ouvert = true; fen.hidden = false; carte.classList.add("ouvert"); dessiner(); }
    function fermer() { ouvert = false; fen.hidden = true; carte.classList.remove("ouvert"); }
    function basculer() { if (ouvert) fermer(); else ouvrir(); }
    tete.addEventListener("click", basculer);
    tete.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); basculer(); } });
    function bouton(parent, cls, texte, f, label) {
      var b = el("button", cls, parent, texte); b.type = "button";
      if (label) b.setAttribute("aria-label", label);
      b.addEventListener("click", f);
      return b;
    }
    function dessiner() {
      var r = courant;
      if (!r) { carte.hidden = true; fermer(); return; }
      carte.hidden = false;
      carte.classList.toggle("eteint", !r.actif);
      h.textContent = r.heure;
      d.replaceChildren();
      el("b", "", d, r.nom || "Réveil");
      d.appendChild(document.createTextNode(r.etat === "repetition" ? "En répétition" : r.actif ? (r.prochain ? "Prochaine sonnerie : " + toileReveilProchain(r.prochain) : "Allumé") : "Éteint"));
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
  // La sonnerie, en grand devant tout (aussi quand l'Accueil est caché).
  function toileReveilSonne(parent, toile, relire) {
    var f = el("div", "reveil-sonne", parent); f.hidden = true;
    f.setAttribute("role", "alertdialog"); f.setAttribute("aria-label", "Réveil");
    var h = el("div", "h", f), n = el("div", "n", f), rg = el("div", "rangee", f);
    var rep = el("button", "", rg, "Répéter"), arr = el("button", "arret", rg, "Arrêter");
    rep.type = arr.type = "button";
    var courant = null, tu = false;
    function agir(cle) { var j = courant && courant.jeton && courant.jeton[cle]; if (!j) return; tu = true; f.hidden = true; toileReveilAgir(toile, j, relire); }
    rep.addEventListener("click", function () { agir("repeter"); });
    arr.addEventListener("click", function () { agir("arreter"); });
    return {
      donner: function (r) {
        courant = r || null;
        // Seulement pendant la sonnerie : en répétition (snoozed) l'écran se retire, la carte de l'Accueil le dit.
        if (!r || !r.sonne || r.etat !== "sonne") { tu = false; f.hidden = true; return; }
        h.textContent = r.heure; n.textContent = (r.nom || "Réveil") + (" : il sonne");
        rep.disabled = !(r.jeton && r.jeton.repeter); arr.disabled = !(r.jeton && r.jeton.arreter);
        if (!tu) f.hidden = false;
      }
    };
  }
