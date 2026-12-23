  // ----- Le réveil sur le mur (0.90.3) : l'intégration « Alarm Clocks » de Home Assistant, déjà réglée -----
  // GET /toile/accueil donne `reveil` (rien : aucune carte) : { nom, actif, heure, prochain?, sonne, etat?, jours[],
  // jeton: { actif, heure, repeter, arreter } }. Aucune commande dans la page : des jetons ⚡ (POST /pieces/agir), dont
  // celui de l'heure reçoit « HH:MM » en valeur. Tout texte passe par el() (textContent).
  //   - la carte de l'Accueil : la prochaine sonnerie (ou « Éteint »), l'interrupteur, un toucher déplie le réglage ;
  //   - le réglage : l'heure (heures ±1, minutes ±5, enregistrée seule après un court repos), les jours ;
  //   - la sonnerie (16 déc. 2026) : jamais d'écran en grand ; la carte de l'Accueil dit « Réveil en cours » et porte
//     « Répéter » et « Arrêter », sans confirmation ; « Arrêter » met aussi en pause les lecteurs qui jouent (jeton `pause`).
  // L'objet du croquis 175 (planche B) : l'anneau de 104 px, le grand chiffre, deux lignes. Le réveil, les minuteurs
  // (toile-minuteur-carte.js) et la musique en lecture le partagent.
  var TOILE_REVEIL_CSS = [
    ".accueil .objet .tete { display: flex; align-items: center; gap: 26px; min-height: 104px; }",
    ".accueil .objet .anneau { width: 104px; height: 104px; flex: none; position: relative; display: grid; place-items: center; } .accueil .objet .anneau svg.a { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); fill: none; stroke-width: 5; stroke-linecap: round; }",
    ".accueil .objet .anneau .fond { stroke: rgba(255,255,255,.08); } .accueil .objet .anneau .arc { stroke: rgb(var(--c, var(--t-c-ambre))); stroke-dasharray: 295.3; stroke-dashoffset: 295.3; } .accueil .objet .anneau svg.i-t { font-size: 40px; color: rgb(var(--c, var(--t-c-ambre))); }",
    ".accueil .objet .h { font-size: 76px; line-height: 1; color: var(--t-fg); " + MATIERE.num + " letter-spacing: -.03em; font-feature-settings: normal; font-variant-numeric: normal; }",
    ".accueil .objet .d { flex: 1; min-width: 0; font-size: 26px; line-height: 32px; color: var(--t-dim); } .accueil .objet .d > span { font-size: 22px; } .accueil .objet .d b { display: block; color: var(--t-fg); font-weight: 500; font-size: 26px; }",
    // Les deux formes de boutons du croquis : le rond (un geste) et la pilule (une action nommée).
    ".accueil .objet .cercle { flex: none; width: 72px; height: 72px; padding: 0; border-radius: 50%; display: grid; place-items: center; font-size: 30px; " + MATIERE.rond + " } .accueil .objet .cercle svg { width: 1em; height: 1em; }",
    ".accueil .objet .bt { flex: none; min-height: 72px; padding: 0 31px; border-radius: 36px; font: 500 25px var(--t-font); " + MATIERE.pilule + " } .accueil .objet .bt.p { " + MATIERE.principal + " }",
    // 15 déc. 2026 : la carte est un encart comme les autres de l'Accueil ; le réglage se déplie DANS la carte et se
    // replie d'un toucher sur l'en-tête.
    ".accueil .carte.reveil { display: block; } .accueil .carte.reveil[hidden] { display: none; } .accueil .carte.reveil .tete { cursor: pointer; } .accueil .carte.reveil:not(.ouvert) .tete { margin: -29px -33px; padding: 29px 33px; } .accueil .carte.reveil.sonne:not(.ouvert) .tete { margin-bottom: 0; padding-bottom: 0; } .accueil .carte.reveil.ouvert .h { display: none; }",
    ".accueil .carte.reveil .jrs { display: flex; gap: 8px; margin-top: 9px; } .accueil .carte.reveil .jrs i { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; font: 500 17px var(--t-font); color: var(--t-mute); border: 1px solid var(--t-line); } .accueil .carte.reveil .jrs i.on { " + MATIERE.principal + " }",
    ".accueil .carte.reveil.eteint .h, .accueil .carte.reveil.eteint .anneau svg.i-t { color: var(--t-mute); } .accueil .carte.reveil.eteint .d b { color: var(--t-dim); } .accueil .carte.reveil .d .rate { color: var(--t-amber); }",
    // Le réglage : de grands chiffres entre deux ronds + et −, puis les sept jours.
    ".accueil .panneau-reveil .reglage { display: flex; align-items: center; justify-content: center; gap: 18px; margin-top: 26px; padding-top: 27px; " + MATIERE.filet + " } .accueil .panneau-reveil[hidden] { display: none; }",
    ".accueil .panneau-reveil .colonne { display: flex; flex-direction: column; align-items: center; gap: 10px; }",
    ".accueil .panneau-reveil .reglage b { font: 300 104px/1 var(--t-num); letter-spacing: -.03em; min-width: 150px; text-align: center; } .accueil .panneau-reveil .reglage i { font: 300 90px/1 var(--t-num); color: var(--t-mute); padding-bottom: 6px; }",
    ".accueil .panneau-reveil .jours { display: flex; gap: 12px; margin-top: 26px; } .accueil .panneau-reveil .jours button { flex: 1; min-width: 0; height: 68px; padding: 0; border-radius: 22px; font: 500 23px var(--t-font); color: var(--t-mute); background: transparent; border: 1px solid var(--t-line); box-shadow: none; } .accueil .panneau-reveil .jours button.on { " + MATIERE.principal + " }",
    // Il sonne : la carte est en verre ambre, « Arrêter » est sa seule action pleine.
    ".accueil .carte.reveil.sonne { background: radial-gradient(120% 140% at 0% 0%, rgba(var(--t-c-ambre), .26), rgba(var(--t-c-ambre), .03) 60%), #1a1b1c; border-color: rgba(var(--t-c-ambre), .6); } .accueil .carte.reveil.sonne .d b { color: var(--t-amber); }",
    ".accueil .carte.reveil .sonne-r { display: flex; gap: 14px; margin-top: 20px; } .accueil .carte.reveil .sonne-r[hidden] { display: none; } .accueil .carte.reveil .sonne-r button { flex: 1; } .accueil .carte.reveil .sonne-r button:disabled { opacity: 0.5; }"
  ].join("\n");
  // Le réglage s'enregistre seul, un court repos après le dernier toucher (croquis 175 : pas de bouton « Enregistrer »).
  var TOILE_REVEIL_REPOS_MS = 1200;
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
    var carte = el("div", "carte objet reveil", vue); carte.hidden = true;
    var tete = el("div", "tete", carte);
    // Repliée, la carte entière est le bouton : l'en-tête en couvre toute la surface et c'est elle qui s'enfonce.
    tete.dataset.appui = "plaque";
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
        echec("Le réveil n'a pas répondu");
      });
    });
    // Un échec se dit dans la carte, assez longtemps pour être lu.
    function echec(texte) { rate = texte; clearTimeout(rateMin); rateMin = setTimeout(function () { rate = ""; dessiner(); }, 6000); dessiner(); }
    var sr = el("div", "sonne-r", carte); sr.hidden = true;
    var fen = el("div", "panneau-reveil", carte); fen.hidden = true;
    var courant = null, edition = null, ouvert = false, tu = false, aEnvoyer = false, repos = null, envoi = 0, enVol = 0;
    function deux(n) { return ("0" + n).slice(-2); }
    function regler(i, pas, mod) {
      edition[i] = (edition[i] + pas + mod) % mod;
      aEnvoyer = true; rate = ""; clearTimeout(repos); repos = setTimeout(enregistrer, TOILE_REVEIL_REPOS_MS);
      dessiner();
    }
    function enregistrer() {
      clearTimeout(repos);
      if (!aEnvoyer || !courant || !edition) return;
      var heure = deux(edition[0]) + ":" + deux(edition[1]), j = courant.jeton && courant.jeton.heure, n = ++envoi;
      aEnvoyer = false;
      if (heure === courant.heure) { dessiner(); return; }
      function rater(pourquoi) {
        if (n !== envoi || !courant) return;
        // L'heure affichée redevient celle du réveil : le mur ne montre jamais une heure qui n'est pas réglée.
        if (!aEnvoyer) edition = courant.heure.split(":").map(Number);
        echec("Heure non enregistrée, le réveil reste à " + courant.heure + (pourquoi ? " · " + pourquoi : ""));
      }
      if (!j) { rater(""); return; }
      enVol++;
      piecesDemander(toile.contexte().agir, { jeton: j, valeur: heure }).then(function (res) {
        enVol--;
        if (!(res.status === 200 && res.corps && res.corps.ok)) { rater(piecesErreur(res)); return; }
        if (courant && n === envoi) { courant = Object.assign({}, courant, { heure: heure }); dessiner(); }
        if (relire) relire();
      }).catch(function () { enVol = 0; rater(""); });
    }
    function ouvrir() { if (!courant) return; edition = courant.heure.split(":").map(Number); ouvert = true; fen.hidden = false; carte.classList.add("ouvert"); delete tete.dataset.appui; dessiner(); }
    function fermer() { if (aEnvoyer) enregistrer(); ouvert = false; fen.hidden = true; carte.classList.remove("ouvert"); tete.dataset.appui = "plaque"; }
    function basculer() { if (ouvert) { fermer(); dessiner(); } else ouvrir(); }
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
    // « depuis 40 s », quand la maison dit depuis quand il sonne.
    var tic = null;
    function depuis(r) {
      var t = r.depuis ? Date.parse(r.depuis) : NaN; if (isNaN(t)) return "";
      var x = Math.max(0, Math.round((Date.now() - t) / 1000));
      return "depuis " + (x < 60 ? x + " s" : toileDureeDite(Math.floor(x / 60)));
    }
    var reg = null, chiffres = [], js = null, clesJours = "";
    // Le réglage se construit une fois et se met à jour : un doigt posé sur + ne perd pas son bouton.
    function construire() {
      reg = el("div", "reglage", fen);
      [["Heures", 1, 24], ["Minutes", 5, 60]].forEach(function (x, i) {
        if (i) el("i", "", reg, ":");
        var c = el("div", "colonne", reg);
        toileTrait("plus", bouton(c, "cercle", "", function () { regler(i, x[1], x[2]); }, x[0] + " en plus"));
        chiffres[i] = el("b", "", c);
        toileTrait("moins", bouton(c, "cercle", "", function () { regler(i, -x[1], x[2]); }, x[0] + " en moins"));
      });
      js = el("div", "jours", fen);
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
      if (sonne) fermer();
      el("b", "", d, ouvert ? nom : sonne ? "Réveil en cours" : !r.actif ? nom + " éteint" : r.etat === "repetition" ? nom + " · en répétition" : quand ? nom + " · " + quand.jour : nom);
      if (ouvert) carte.classList.add("ouvert");
      var ligne2 = el("span", rate ? "rate" : "", d, rate || (sonne ? depuis(r) || nom : !r.actif ? (ouvert ? "éteint" : "toucher pour régler") : ouvert && aEnvoyer ? "s'enregistre…" : quand ? (ouvert ? "sonnera " + quand.jour + ", dans " : "dans ") + quand.dans : "allumé"));
      clearInterval(tic); tic = null;
      if (sonne && r.depuis && !rate) tic = setInterval(function () { ligne2.textContent = depuis(r); }, 1000);
      if (r.actif && !sonne && !ouvert && r.jours && r.jours.length) {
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
        var rep = bouton(sr, "bt", "Répéter", function () { sonnerie("repeter"); });
        var arr = bouton(sr, "bt p arret", "Arrêter", function () { sonnerie("arreter"); });
        rep.disabled = tu || !jt0.repeter; arr.disabled = tu || !jt0.arreter;
      }
      if (!ouvert || !edition) return;
      if (!reg) construire();
      if (!aEnvoyer && !enVol) edition = r.heure.split(":").map(Number);
      chiffres.forEach(function (c, i) { c.textContent = deux(edition[i]); });
      var jours = r.jours || [], cles = jours.map(function (j) { return j.nom; }).join();
      js.hidden = !jours.length;
      if (cles !== clesJours) {
        clesJours = cles; js.replaceChildren();
        jours.forEach(function (x, i) {
          bouton(js, "", String(x.nom || "").charAt(0).toUpperCase(), function () {
            var j = courant && courant.jours && courant.jours[i] && courant.jours[i].jeton;
            if (j) toileReveilAgir(toile, j, relire).then(function (ok) { if (!ok) echec("Le réveil n'a pas répondu"); });
          }, x.nom);
        });
      }
      jours.forEach(function (j, i) { var b = js.children[i]; b.className = j.on ? "on" : ""; b.disabled = !j.jeton; b.setAttribute("aria-pressed", j.on ? "true" : "false"); });
    }
    return { donner: function (r) { courant = r || null; dessiner(); }, oublier: function () { courant = null; dessiner(); } };
  }
