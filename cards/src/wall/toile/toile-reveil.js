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
    ".accueil .carte.reveil .tete { display: flex; align-items: center; gap: 22px; cursor: pointer; min-height: 64px; }",
    ".accueil .carte.reveil .h { font-size: 56px; color: var(--t-fg); " + MATIERE.num + " } .accueil .carte.reveil.eteint .h { color: var(--t-dim); }",
    ".accueil .carte.reveil .d { flex: 1; font-size: 24px; color: var(--t-dim); min-width: 0; } .accueil .carte.reveil .d b { display: block; color: var(--t-fg); font-weight: 500; font-size: 26px; }",
    ".accueil .carte.reveil .plie { font-size: 30px; color: var(--t-dim); flex: none; } .accueil .carte.reveil.ouvert .plie { transform: rotate(180deg); }",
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
    var sr = el("div", "sonne-r", carte); sr.hidden = true;
    var fen = el("div", "panneau-reveil", carte); fen.hidden = true;
    var courant = null, edition = null, ouvert = false, tu = false;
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
      el("b", "", d, sonne ? "Réveil en cours" : (r.nom || "Réveil"));
      d.appendChild(document.createTextNode(sonne ? (r.nom || "Réveil") : r.etat === "repetition" ? "En répétition" : r.actif ? (r.prochain ? "Prochaine sonnerie : " + toileReveilProchain(r.prochain) : "Allumé") : "Éteint"));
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
