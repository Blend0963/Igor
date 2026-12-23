  // ----- Le réveil sur le mur (0.90.3) : l'intégration « Alarm Clocks » de Home Assistant, déjà réglée -----
  // GET /toile/accueil donne `reveil` (rien : aucune carte) : { nom, actif, heure, prochain?, sonne, etat?, jours[],
  // jeton: { actif, heure, repeter, arreter } }. Aucune commande dans la page : des jetons ⚡ (POST /pieces/agir), dont
  // celui de l'heure reçoit « HH:MM » en valeur. Tout texte passe par el() (textContent).
  //   - la carte de l'Accueil : la prochaine sonnerie (ou « Éteint »), l'interrupteur, un toucher ouvre la page ;
  //   - la page Réveil (croquis 193) : l'heure à la glissière (5 h à 10 h, enregistrée au lâcher), le jour qui monte dans la
  //     maquette, les jours, ce que le réveil fait autour de l'heure (`matin`, seulement ce que Home Assistant donne), l'heure
  //     à la minute pour le reste de la journée (enregistrée seule après un court repos), les autres réveils (`autres`) ;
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
    // 15 déc. 2026 : la carte est un encart comme les autres de l'Accueil ; un toucher ouvre la page Réveil (croquis 193).
    ".accueil .carte.reveil { display: block; } .accueil .carte.reveil[hidden] { display: none; } .accueil .carte.reveil .tete { cursor: pointer; } .accueil .carte.reveil .tete { margin: -29px -33px; padding: 29px 33px; } .accueil .carte.reveil.sonne .tete { margin-bottom: 0; padding-bottom: 0; }",
    ".accueil .carte.reveil .jrs { display: flex; gap: 8px; margin-top: 9px; } .accueil .carte.reveil .jrs i { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; font: 500 17px var(--t-font); color: var(--t-mute); border: 1px solid var(--t-line); } .accueil .carte.reveil .jrs i.on { " + MATIERE.principal + " }",
    ".accueil .carte.reveil.eteint .h, .accueil .carte.reveil.eteint .anneau svg.i-t { color: var(--t-mute); } .accueil .carte.reveil.eteint .d b { color: var(--t-dim); } .accueil .carte.reveil .d .rate { color: var(--t-amber); }",
    // Il sonne : la carte est en verre ambre, « Arrêter » est sa seule action pleine.
    ".accueil .carte.reveil.sonne { background: radial-gradient(120% 140% at 0% 0%, rgba(var(--t-c-ambre), .26), rgba(var(--t-c-ambre), .03) 60%), #1a1b1c; border-color: rgba(var(--t-c-ambre), .6); } .accueil .carte.reveil.sonne .d b { color: var(--t-amber); }",
    ".accueil .carte.reveil .sonne-r { display: flex; gap: 14px; margin-top: 20px; } .accueil .carte.reveil .sonne-r[hidden] { display: none; } .accueil .carte.reveil .sonne-r button { flex: 1; } .accueil .carte.reveil .sonne-r button:disabled { opacity: 0.5; }",
    // La page (croquis 193) : l'heure en grand, la maquette où le jour monte, la glissière, les jours ronds.
    ".pan.reveil .trou { top: 340px; height: 770px; } .ob-heure { position: absolute; left: 50%; top: 150px; transform: translateX(-50%); z-index: 2; height: 190px; padding: 0 30px; background: transparent; border: 0; box-shadow: none; color: #ece7de; font-size: 190px; line-height: 190px; " + MATIERE.num + " letter-spacing: -.045em; } .pan.reveil.eteint .ob-heure { color: var(--t-mute); }",
    ".pan.reveil .bornes { display: flex; justify-content: space-between; font-size: 25px; } .pan.reveil .cur { margin: 22px 0 28px; } .pan.reveil .hors .cur i { visibility: hidden; }",
    ".pan.reveil .jours { display: flex; justify-content: space-between; } .pan.reveil .jours button { width: 92px; height: 92px; min-width: 0; padding: 0; border: 0; border-radius: 50%; font: 400 29px var(--t-font); color: #a29c92; background: #1b1b1b; box-shadow: inset 0 3px 8px rgba(0,0,0,.6); } .pan.reveil .jours button.on { color: #1a1408; background: linear-gradient(180deg,#f0bd63,#cf9434); box-shadow: 0 8px 18px rgba(0,0,0,.4); } .pan.reveil .jours button:disabled { opacity: 1; }",
    ".pan.reveil .exact { display: flex; align-items: center; justify-content: center; gap: 18px; } .pan.reveil .exact .colonne { display: flex; flex-direction: column; align-items: center; gap: 10px; } .pan.reveil .exact .cercle { width: 80px; height: 80px; padding: 0; border-radius: 50%; display: grid; place-items: center; font-size: 34px; " + MATIERE.rond + " } .pan.reveil .exact b { font: 300 104px/1 var(--t-num); letter-spacing: -.03em; min-width: 150px; text-align: center; } .pan.reveil .exact > i { font: 300 90px/1 var(--t-num); color: var(--t-mute); padding-bottom: 6px; }",
    ".pan.reveil .en-sonne { display: flex; gap: 14px; } .pan.reveil .en-sonne[hidden] { display: none; } .pan.reveil .en-sonne button { flex: 1; height: 104px; border-radius: 52px; font: 500 30px var(--t-font); " + MATIERE.pilule + " } .pan.reveil .en-sonne button.arret { " + MATIERE.principal + " }"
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
  // « Arrêter » envoie son jeton, puis celui de la pause des lecteurs s'il y en a un.
  function toileReveilSonnerie(toile, r, cle, relire) {
    var jt = r && r.jeton, j = jt && jt[cle];
    if (!j) return false;
    var pause = cle === "arreter" && jt.pause ? jt.pause : null;
    toileReveilAgir(toile, j, pause ? null : relire).then(function () { if (pause) toileReveilAgir(toile, pause, relire); });
    return true;
  }
  // « depuis 40 s », quand la maison dit depuis quand il sonne.
  function toileReveilDepuis(r) {
    var t = r.depuis ? Date.parse(r.depuis) : NaN; if (isNaN(t)) return "";
    var x = Math.max(0, Math.round((Date.now() - t) / 1000));
    return "depuis " + (x < 60 ? x + " s" : toileDureeDite(Math.floor(x / 60)));
  }
  function toileReveilBouton(parent, cls, texte, f, label) {
    var b = el("button", cls, parent, texte); b.type = "button";
    if (label) b.setAttribute("aria-label", label);
    b.addEventListener("click", f);
    return b;
  }
  // La carte de l'Accueil ; `ouvrirPage` : la page Réveil.
  function toileReveilCarte(vue, toile, relire, ouvrirPage) {
    var carte = el("div", "carte objet reveil", vue); carte.hidden = true;
    var tete = el("div", "tete", carte);
    // La carte entière est le bouton : l'en-tête en couvre toute la surface et c'est elle qui s'enfonce.
    tete.dataset.appui = "plaque";
    tete.setAttribute("role", "button"); tete.tabIndex = 0; tete.setAttribute("aria-label", "Régler le réveil");
    var anneau = el("div", "anneau", tete), arc = toileAnneau(anneau); toileTrait("reveil", anneau);
    var h = el("span", "h", tete), d = el("span", "d", tete);
    var inter = el("button", "m-inter", tete); inter.type = "button"; inter.setAttribute("role", "switch"); inter.setAttribute("aria-label", "Réveil allumé");
    var rate = "", rateMin = null, courant = null, tu = false, tic = null;
    inter.addEventListener("click", function (ev) {
      ev.stopPropagation();
      var j = courant && courant.jeton && courant.jeton.actif;
      if (!j) return;
      inter.disabled = true;
      toileReveilAgir(toile, j, relire).then(function (ok) { inter.disabled = false; if (!ok) echec("Le réveil n'a pas répondu"); });
    });
    // Un échec se dit dans la carte, assez longtemps pour être lu.
    function echec(texte) { rate = texte; clearTimeout(rateMin); rateMin = setTimeout(function () { rate = ""; dessiner(); }, 6000); dessiner(); }
    var sr = el("div", "sonne-r", carte); sr.hidden = true;
    tete.addEventListener("click", function () { if (courant) ouvrirPage(); });
    tete.addEventListener("keydown", function (ev) { if (ev.target === inter) return; if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); if (courant) ouvrirPage(); } });
    function sonnerie(cle) { if (toileReveilSonnerie(toile, courant, cle, relire)) { tu = true; dessiner(); } }
    function dessiner() {
      var r = courant;
      if (!r) { carte.hidden = true; sr.hidden = true; clearInterval(tic); return; }
      carte.hidden = false;
      var sonne = r.sonne === true && r.etat === "sonne";
      if (!sonne) tu = false;
      carte.classList.toggle("sonne", sonne);
      carte.classList.toggle("eteint", !r.actif);
      h.textContent = r.heure;
      d.replaceChildren();
      var nom = r.nom || "Réveil", quand = r.actif && r.prochain ? toileReveilQuand(r.prochain) : null;
      el("b", "", d, sonne ? "Réveil en cours" : !r.actif ? nom + " éteint" : r.etat === "repetition" ? nom + " · en répétition" : quand ? nom + " · " + quand.jour : nom);
      var ligne2 = el("span", rate ? "rate" : "", d, rate || (sonne ? toileReveilDepuis(r) || nom : !r.actif ? "toucher pour régler" : quand ? "dans " + quand.dans : "allumé"));
      clearInterval(tic); tic = null;
      if (sonne && r.depuis && !rate) tic = setInterval(function () { ligne2.textContent = toileReveilDepuis(r); }, 1000);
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
        var rep = toileReveilBouton(sr, "bt", "Répéter", function () { sonnerie("repeter"); });
        var arr = toileReveilBouton(sr, "bt p arret", "Arrêter", function () { sonnerie("arreter"); });
        rep.disabled = tu || !jt0.repeter; arr.disabled = tu || !jt0.arreter;
      }
    }
    return { donner: function (r) { courant = r || null; dessiner(); }, oublier: function () { courant = null; dessiner(); } };
  }

  // ----- la page Réveil (croquis 193) : la maquette à l'aube, l'heure, la glissière -----
  var TOILE_REVEIL_DE = 300, TOILE_REVEIL_A = 600; // la glissière du croquis : de 5 h à 10 h
  function toileReveilPage(pan, toile, plan, relire) {
    var page = toileObjet(pan, "Réveil", 1130), trou = el("div", "trou", page.haut);
    var courant = null, minutes = 420, ouverte = false, aEnvoyer = false, repos = null, envoi = 0, enVol = 0, rate = "", rateMin = null, tu = false;
    var dans = el("span", "", page.etat), inter = el("button", "m-inter", page.etat); inter.type = "button"; inter.setAttribute("role", "switch"); inter.setAttribute("aria-label", "Réveil allumé");
    var heure = toileReveilBouton(page.haut, "ob-heure num", "", function () { toileObjetVoir(exact); }, "");
    var vide = el("div", "ob-vide", page.bas, "Aucun réveil dans Home Assistant.");
    var sonne = el("div", "en-sonne", page.bas), rep = toileReveilBouton(sonne, "", "Répéter", function () { sonnerie("repeter"); }), arr = toileReveilBouton(sonne, "arret", "Arrêter", function () { sonnerie("arreter"); });
    var regle = toileObjetCarte(page.bas, "", "regle-r"), bornes = el("div", "bornes", regle);
    el("span", "dim", bornes, "05:00"); el("span", "", bornes, "Glissez pour choisir l'heure"); el("span", "dim", bornes, "10:00");
    var cur = toileCurseur(regle, "Heure du réveil", OBJET_AMBRE, {
      sur: function (v) { clearTimeout(repos); choisir(depuis(v)); },
      fin: function (v) { choisir(depuis(v)); enregistrer(); },
      rendu: function () { aEnvoyer = false; revenir(); }
    });
    var js = el("div", "jours", regle);
    var matin = toileObjetCarte(page.bas, "Le matin, dans cet ordre", "matin");
    var autres = toileObjetCarte(page.suite, "Les autres réveils", "autres"), exact = toileObjetCarte(page.suite, "À la minute, pour toute heure du jour"), regE = el("div", "exact", exact), chiffres = [];
    [["Heures", 60], ["Minutes", 5]].forEach(function (x, i) {
      if (i) el("i", "", regE, ":");
      var c = el("div", "colonne", regE);
      var pas = function (sens) {
        // Les minutes tournent dans leur heure, les heures dans la journée.
        var h = Math.floor(minutes / 60), m = minutes % 60;
        choisir(i ? h * 60 + (m + sens * 5 + 60) % 60 : ((h + sens + 24) % 24) * 60 + m);
        clearTimeout(repos); repos = setTimeout(enregistrer, TOILE_REVEIL_REPOS_MS);
      };
      toileTrait("plus", toileReveilBouton(c, "cercle", "", function () { pas(1); }, x[0] + " en plus"));
      chiffres[i] = el("b", "", c);
      toileTrait("moins", toileReveilBouton(c, "cercle", "", function () { pas(-1); }, x[0] + " en moins"));
    });
    function depuis(v) { return Math.round((TOILE_REVEIL_DE + v * (TOILE_REVEIL_A - TOILE_REVEIL_DE)) / 5) * 5; }
    function dite(m) { return pad(Math.floor(m / 60)) + ":" + pad(m % 60); }
    function lue(h) { var x = String(h || "").split(":").map(Number); return (x[0] || 0) * 60 + (x[1] || 0); }
    function choisir(m) { minutes = m; aEnvoyer = true; rate = ""; montrerHeure(); }
    function revenir() { if (courant) minutes = lue(courant.heure); montrerHeure(); }
    function montrerHeure() {
      var v = Math.max(0, Math.min(1, (minutes - TOILE_REVEIL_DE) / (TOILE_REVEIL_A - TOILE_REVEIL_DE)));
      heure.textContent = dite(minutes); heure.setAttribute("aria-label", "Réveil à " + dite(minutes) + ", régler à la minute");
      chiffres[0].textContent = pad(Math.floor(minutes / 60)); chiffres[1].textContent = pad(minutes % 60);
      regle.classList.toggle("hors", minutes < TOILE_REVEIL_DE || minutes > TOILE_REVEIL_A);
      cur.poser(v); cur.el.setAttribute("aria-valuetext", dite(minutes));
      if (ouverte) plan.jourReveil(v);
    }
    function echec(t) { rate = t; clearTimeout(rateMin); rateMin = setTimeout(function () { rate = ""; dessiner(); }, 6000); dessiner(); }
    function enregistrer() {
      clearTimeout(repos);
      if (!aEnvoyer || !courant) return;
      var h = dite(minutes), j = courant.jeton && courant.jeton.heure, n = ++envoi;
      aEnvoyer = false;
      if (h === courant.heure) { dessiner(); return; }
      function rater(pourquoi) {
        if (n !== envoi || !courant) return;
        // L'heure affichée redevient celle du réveil : le mur ne montre jamais une heure qui n'est pas réglée.
        if (!aEnvoyer) revenir();
        echec("Heure non enregistrée, le réveil reste à " + courant.heure + (pourquoi ? " · " + pourquoi : ""));
      }
      if (!j) { rater(""); return; }
      enVol++;
      piecesDemander(toile.contexte().agir, { jeton: j, valeur: h }).then(function (res) {
        enVol--;
        if (!(res.status === 200 && res.corps && res.corps.ok)) { rater(piecesErreur(res)); return; }
        // L'heure est prise ; la prochaine sonnerie, elle, attend que la maison la dise.
        if (courant && n === envoi) { courant = Object.assign({}, courant, { heure: h, prochain: undefined }); dessiner(); }
        if (relire) relire();
      }).catch(function () { enVol = 0; rater(""); });
    }
    function sonnerie(cle) { if (toileReveilSonnerie(toile, courant, cle, relire)) { tu = true; dessiner(); } }
    function agir(jeton) { if (jeton) toileReveilAgir(toile, jeton, relire).then(function (ok) { if (!ok) echec("Le réveil n'a pas répondu"); }); }
    inter.addEventListener("click", function () { agir(courant && courant.jeton && courant.jeton.actif); });
    var cles = "";
    function dessiner() {
      var r = courant, la = !!r, lignes = r && r.matin ? r.matin : {};
      vide.hidden = la; regle.hidden = exact.hidden = inter.hidden = heure.hidden = !la;
      pan.classList.toggle("eteint", la && !r.actif);
      matin.hidden = !Object.keys(lignes).length; autres.hidden = !(la && r.autres && r.autres.length);
      var enSonne = la && r.sonne === true && r.etat === "sonne";
      if (!enSonne) tu = false;
      sonne.hidden = !enSonne;
      if (!la) { dans.textContent = ""; return; }
      var jt = r.jeton || {}, quand = r.actif && r.prochain ? toileReveilQuand(r.prochain) : null;
      rep.disabled = tu || !jt.repeter; arr.disabled = tu || !jt.arreter;
      dans.textContent = rate || (enSonne ? "Il sonne " + toileReveilDepuis(r) : r.etat === "repetition" ? "En répétition" : !r.actif ? "Éteint" : quand ? "dans " + quand.dans : "Allumé");
      dans.classList.toggle("err", !!rate);
      inter.classList.toggle("m-on", !!r.actif); inter.setAttribute("aria-checked", r.actif ? "true" : "false"); inter.disabled = !jt.actif;
      if (!aEnvoyer && !enVol && !cur.tient()) minutes = lue(r.heure);
      montrerHeure();
      // Les jours : construits une fois, puis tenus à jour (un doigt posé garde son bouton).
      var jours = r.jours || [], c = jours.map(function (j) { return j.nom; }).join();
      js.hidden = !jours.length;
      if (c !== cles) {
        cles = c; js.replaceChildren();
        jours.forEach(function (x, i) { toileReveilBouton(js, "", String(x.nom || "").charAt(0).toUpperCase(), function () { agir(courant && courant.jours && courant.jours[i] && courant.jours[i].jeton); }, x.nom); });
      }
      jours.forEach(function (j, i) { var b = js.children[i]; b.className = j.on ? "on" : ""; b.disabled = !j.jeton; b.setAttribute("aria-pressed", j.on ? "true" : "false"); });
      // Le matin : seulement ce que ce réveil fait vraiment, à ses heures.
      while (matin.children[1]) matin.children[1].remove();
      var m = lue(r.heure), av = lignes.avance;
      if (av) toileObjetLigne(matin, { icone: "sablier", c: OBJET_BLEU, titre: "Avant la sonnerie", sous: "le réveil prévient la maison, " + toileDureeDite(Math.round(av)) + " avant", valeur: dite((m - Math.round(av) + 1440) % 1440) });
      if (lignes.sonnerie || lignes.monte) toileObjetLigne(matin, { icone: "note", c: OBJET_VIOLET, titre: "La sonnerie", sous: [lignes.sonnerie ? piecesTexte(lignes.sonnerie, 60) : "", lignes.monte ? "le son monte en " + toileMinuteurSur(lignes.monte * 60000) : ""].filter(Boolean).join(" · "), valeur: r.heure });
      while (autres.children[1]) autres.children[1].remove();
      (r.autres || []).forEach(function (a) {
        var l = toileObjetLigne(autres, { icone: "reveil", c: a.actif ? OBJET_AMBRE : OBJET_GRIS, titre: piecesTexte(a.nom, 40), sous: a.actif ? "allumé" : "éteint", valeur: piecesTexte(a.heure, 5) });
        var i = toileReveilBouton(l.el, "m-inter" + (a.actif ? " m-on" : ""), "", function () { agir(a.jeton); }, a.nom + " allumé");
        i.setAttribute("role", "switch"); i.setAttribute("aria-checked", a.actif ? "true" : "false"); i.disabled = !a.jeton;
      });
    }
    dessiner();
    return {
      trou: trou,
      donner: function (r) { courant = r || null; dessiner(); },
      montrer: function () { ouverte = true; dessiner(); },
      // Quittée avant la fin du repos : l'heure part tout de suite, rien ne se perd.
      cacher: function () { if (aEnvoyer) enregistrer(); ouverte = false; },
      oublier: function () { clearTimeout(repos); aEnvoyer = false; courant = null; dessiner(); }
    };
  }
