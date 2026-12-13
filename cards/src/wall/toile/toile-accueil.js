  // ----- l'accueil du mur (croquis 126, accueil B « équilibré ») -----
  // En haut la bascule Maison / Travail (Travail seulement si un écran Travail est accroché, équipe B2), l'heure.
  // Puis : la météo heure par heure de la maison, les prochains passages de l'arrêt le plus proche, l'agenda du
  // jour, les pièces épinglées (Récents). En bas : le mini-lecteur (emplacement de B2), « Tout éteindre »,
  // « Minuteur », « Rappel ». Aucune commande dans la page : des jetons ⚡, revérifiés par le serveur.
  var TOILE_ACCUEIL_CSS = [
    ".accueil .bascule { display: flex; gap: 12px; margin-bottom: 18px; } .accueil .bascule button { height: 72px; min-width: 160px; font-size: 26px; border-radius: 36px; background: var(--t-card); color: var(--t-dim); } .accueil .bascule button.on { background: var(--t-fg); color: #161513; }",
    ".accueil .heure { font-family: var(--t-num); font-weight: 300; font-size: 150px; line-height: 1; color: var(--t-fg); }",
    ".accueil .date { color: var(--t-dim); font-size: 30px; margin: 6px 0 26px; }",
    ".accueil .ciel { display: flex; align-items: baseline; gap: 18px; } .accueil .ciel b { font-family: var(--t-num); font-weight: 300; font-size: 64px; } .accueil .ciel span { font-size: 28px; color: var(--t-dim); }",
    ".accueil .heures { display: flex; gap: 10px; margin-top: 14px; overflow-x: auto; } .accueil .heures div { flex: 0 0 96px; text-align: center; background: var(--t-card2); border-radius: 14px; padding: 10px 0; font-size: 22px; color: var(--t-dim); } .accueil .heures b { display: block; font-family: var(--t-num); font-weight: 400; font-size: 30px; color: var(--t-fg); } .accueil .heures i { display: block; font-style: normal; color: var(--t-blue); font-size: 20px; }",
    ".accueil .ligne { display: flex; align-items: center; gap: 18px; font-size: 28px; padding: 8px 0; } .accueil .ligne .h { font-family: var(--t-num); color: var(--t-amber); min-width: 120px; } .accueil .ligne .l { min-width: 90px; text-align: center; background: var(--t-card2); border-radius: 12px; padding: 4px 10px; } .accueil .ligne .r { color: var(--t-red); font-size: 22px; }",
    ".accueil .epingle { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 6px 0; font-size: 26px; }",
    ".accueil .bas { position: sticky; bottom: 0; display: grid; grid-template-columns: 2fr 1fr 1fr 1fr; gap: 14px; padding-top: 14px; background: linear-gradient(transparent, var(--t-bg) 30%); }",
    ".accueil .bas > * { min-height: 96px; } .accueil .bas button { height: 96px; font-size: 26px; border-radius: 22px; background: var(--t-card); color: var(--t-fg); }",
    ".accueil .bas .lecteur { border-radius: 22px; background: var(--t-card); color: var(--t-mute); display: flex; align-items: center; justify-content: center; font-size: 22px; }",
    ".accueil .bas .eteindre { color: var(--t-amber); }",
    ".accueil .panneau-min { position: absolute; left: 40px; right: 40px; bottom: 140px; z-index: 25; background: var(--t-card); border: 1px solid var(--t-line); border-radius: 28px; padding: 24px; display: flex; flex-direction: column; gap: 16px; }",
    ".accueil .panneau-min .t { font-size: 30px; } .accueil .panneau-min .durees { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; } .accueil .panneau-min button { height: 84px; font-size: 28px; border-radius: 18px; background: var(--t-card2); }",
    ".accueil .panneau-min .m { display: flex; align-items: center; gap: 16px; font-size: 28px; } .accueil .panneau-min .m .n { flex: 1; } .accueil .panneau-min .m b { font-family: var(--t-num); font-size: 40px; font-weight: 400; } .accueil .panneau-min .m.fini b { color: var(--t-amber); } .accueil .panneau-min .m button { min-width: 160px; }",
    ".accueil .minuteurs-cours { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; } .accueil .minuteurs-cours span { background: var(--t-card2); border-radius: 18px; padding: 8px 16px; font-size: 26px; font-family: var(--t-num); color: var(--t-amber); }"
  ].join("\n");
  var TOILE_JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  var TOILE_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  // Rouvre un Récent (accueil, Récents) : la toile le montre, sans rappeler Mistral.
  function toileRouvrir(toile, id, etat) {
    return toile.poster(toile.api + "/toile/recents/rouvrir", { id: id }).then(function (x) { return x.ok ? x.json() : null; }).catch(function () { return null; }).then(function (j) {
      if (!j || !j.plan) { if (etat) { etat.textContent = "Plus disponible."; etat.className = "p-etat err"; } return false; }
      toile.ecarte = null;
      toile.afficherPlan(j.plan, null);
      toile.garde = Date.now() + 60000;
      toile.montrerMode("toile");
      return true;
    });
  }
  // Un bouton ⚡ des écrans : le même chemin que ceux des pièces (confirmation des actions lourdes comprise).
  function toileBoutonJeton(parent, libelle, jeton, toile, cls) {
    var ligne = el("span", "", parent);
    var b = el("button", "g" + (cls ? " " + cls : ""), ligne, libelle); b.type = "button";
    var etat = el("span", "p-etat", ligne);
    if (!jeton) { b.disabled = true; return b; }
    b.addEventListener("click", function () { b.disabled = true; piecesAgir(toile.contexte(), jeton, ligne, etat, false).then(function () { b.disabled = false; }); });
    return b;
  }
  function toileAccueil(pan, toile, nav) {
    var vue = el("div", "vue-accueil", pan);
    var travailVue = null, meteoA = 0, passagesA = 0, dernier = null;
    var bascule = el("div", "bascule", vue);
    var bMaison = el("button", "on", bascule, "Maison"); bMaison.type = "button";
    var bTravail = el("button", "", bascule, "Travail"); bTravail.type = "button";
    var heure = el("div", "heure", vue), date = el("div", "date", vue);
    var cours = el("div", "minuteurs-cours", vue);
    var cMeteo = el("div", "carte meteo", vue); el("div", "t", cMeteo, "Météo à la maison"); var meteo = el("div", "", cMeteo);
    var cPass = el("div", "carte passages", vue); var tPass = el("div", "t", cPass, "Prochains passages"); var pass = el("div", "", cPass);
    var cAg = el("div", "carte agenda", vue); el("div", "t", cAg, "Aujourd'hui"); var agenda = el("div", "", cAg);
    var cEp = el("div", "carte epingles", vue); el("div", "t", cEp, "Épinglé"); var epingles = el("div", "", cEp);
    var bas = el("div", "bas", pan);
    // Le mini-lecteur : un emplacement que l'équipe B2 remplit (IgorToileEcrans.enregistrer("mini-lecteur", …)).
    var lecteur = el("div", "lecteur", bas, "");
    var eteindre = el("span", "", bas);
    var bMin = el("button", "minuteur", bas, "Minuteur"); bMin.type = "button";
    var bRap = el("button", "rappel", bas, "Rappel"); bRap.type = "button";
    var panneau = toileMinuteursPanneau(pan, function () { panneau.el.hidden = true; });
    bMin.addEventListener("click", function () { panneau.el.hidden = !panneau.el.hidden; panneau.dessiner(); });
    bRap.addEventListener("click", function () {
      toile.ouvrirDemande(null);
      toile.sur.textContent = "Un rappel";
      toile.champ.value = "Rappelle-moi ";
      toile.champ.dispatchEvent(new Event("input", { bubbles: true }));
    });
    function travail(oui) {
      var f = window.IgorToileEcrans.fabrique("travail");
      if (oui && f && !travailVue) { try { travailVue = f(toile); } catch (e) { igorFault(null, e); travailVue = null; } if (travailVue) pan.insertBefore(travailVue, bas); }
      bMaison.classList.toggle("on", !oui); bTravail.classList.toggle("on", !!oui);
      vue.querySelectorAll(".carte, .heure, .date, .minuteurs-cours").forEach(function (n) { n.hidden = !!oui && !!travailVue; });
      if (travailVue) travailVue.hidden = !oui;
    }
    bMaison.addEventListener("click", function () { travail(false); });
    bTravail.addEventListener("click", function () { travail(true); });
    function horloge() {
      var d = new Date();
      heure.textContent = hhmm(d);
      date.textContent = TOILE_JOURS[d.getDay()] + " " + d.getDate() + " " + TOILE_MOIS[d.getMonth()];
      cours.replaceChildren();
      var t = Date.now();
      toileMinuteursTic().forEach(function (m) { el("span", "", cours, m.pause != null ? "⏸ " + toileReste(m.pause) : m.fin > t ? "⏱ " + toileReste(m.fin - t) : "⏱ terminé"); });
      if (!panneau.el.hidden) panneau.dessiner();
    }
    function lireMeteo() {
      meteoA = Date.now();
      toile.demander_(toile.api + "/toile/meteo?lieu=maison").then(function (x) { return x.ok ? x.json() : null; }).then(function (m) {
        meteo.replaceChildren();
        var mt = m && m.meteo;
        if (!mt || !mt.maintenant) { el("div", "vide", meteo, "La météo ne répond pas."); return; }
        var c = el("div", "ciel", meteo);
        el("b", "", c, piecesDeg(mt.maintenant.temp));
        el("span", "", c, piecesCiel(mt.maintenant.code));
        var hs = el("div", "heures", meteo);
        (Array.isArray(mt.heures) ? mt.heures : []).slice(0, 12).forEach(function (h) {
          var d = el("div", "", hs);
          var t = new Date(h.t);
          d.appendChild(document.createTextNode(isFinite(t.getTime()) ? pad(t.getHours()) + " h" : ""));
          el("b", "", d, piecesDeg(h.temp));
          if (typeof h.pluieProba === "number" && h.pluieProba >= 30) el("i", "", d, Math.round(h.pluieProba) + " %");
        });
      }).catch(function () {});
    }
    var epingleVu = "";
    // L'arrêt épinglé a changé (l'Explorer) : les passages sont relus tout de suite.
    function epingleChange() { var k = JSON.stringify(exArretEpingle()); if (k !== epingleVu) { epingleVu = k; passagesA = 0; } }
    function chargerPassages() {
      passagesA = Date.now();
      // Un arrêt épinglé depuis l'Explorer (explorer-fiches.js) : ses passages, par la porte d'igor-geo du mur.
      var epingle = exArretEpingle();
      if (epingle) {
        tPass.textContent = "Prochains passages · " + epingle.name;
        exGeo(toile).passages(epingle).then(function (r) {
          pass.replaceChildren();
          var groupes = r && r.ok !== false ? exGrouper(r.departures) : [];
          if (!r || r.enabled === false || r.ok === false) { el("div", "vide", pass, "Les passages ne répondent pas."); return; }
          if (!groupes.length) { el("div", "vide", pass, "Aucun départ dans les 2 h."); return; }
          groupes.slice(0, 4).forEach(function (g) {
            var l = el("div", "ligne", pass);
            el("span", "h", l, g.mins[0] <= 0 ? "à quai" : g.mins[0] + " min");
            el("span", "l", l, g.ligne || g.mode || "—");
            el("span", "", l, g.direction || "");
            if (g.retard) el("span", "r", l, "+" + g.retard + " min");
          });
        });
        return;
      }
      toile.demander_(toile.api + "/toile/passages").then(function (x) { return x.ok ? x.json() : null; }).then(function (p) {
        pass.replaceChildren();
        if (!p || p.etat !== "ok" || !p.arret) { tPass.textContent = "Prochains passages"; el("div", "vide", pass, p && p.etat === "aucun" ? "Aucun arrêt près de la maison." : "Les passages ne répondent pas."); return; }
        tPass.textContent = "Prochains passages · " + p.arret.nom;
        if (!p.departs.length) el("div", "vide", pass, "Aucun départ dans les 2 h.");
        p.departs.slice(0, 4).forEach(function (d) {
          var l = el("div", "ligne", pass);
          el("span", "h", l, d.min <= 0 ? "à quai" : d.min + " min");
          el("span", "l", l, d.ligne || d.mode || "—");
          el("span", "", l, d.direction || "");
          if (d.retard) el("span", "r", l, "+" + d.retard + " min");
        });
      }).catch(function () {});
    }
    function dessiner(a) {
      agenda.replaceChildren();
      if (!a.agenda || !a.agenda.length) el("div", "vide", agenda, "Rien à l'agenda aujourd'hui.");
      (a.agenda || []).forEach(function (o) {
        var l = el("div", "ligne", agenda);
        el("span", "h", l, o.journee ? "journée" : hhmm(new Date(o.debut)));
        el("span", "", l, String(o.titre || "").slice(0, 60));
      });
      epingles.replaceChildren();
      cEp.hidden = !(a.epingles && a.epingles.length);
      (a.epingles || []).forEach(function (r) {
        var l = el("div", "epingle", epingles);
        el("span", "", l, r.question || r.phrase || "Composition");
        var b = el("button", "g", l, "Rouvrir"); b.type = "button";
        var etat = el("span", "p-etat", l);
        b.addEventListener("click", function () { toileRouvrir(toile, r.id, etat); });
      });
      eteindre.replaceChildren();
      var n = a.allumes && a.allumes.n || 0;
      var b = toileBoutonJeton(eteindre, n ? "Tout éteindre (" + n + ")" : "Tout éteindre", a.allumes && a.allumes.jeton, toile, "eteindre");
      b.style.width = "100%"; b.style.height = "96px";
    }
    function lecteurB2() {
      var f = window.IgorToileEcrans.fabrique("mini-lecteur");
      if (!f || lecteur.dataset.rempli) return;
      try { var n = f(toile); if (n instanceof HTMLElement) { lecteur.replaceChildren(n); lecteur.dataset.rempli = "1"; } } catch (e) { igorFault(null, e); }
    }
    return {
      donnees: function (a) { dernier = a; dessiner(a); },
      montrer: function () {
        bTravail.hidden = !window.IgorToileEcrans.fabrique("travail");
        bascule.hidden = bTravail.hidden;
        travail(false); lecteurB2(); horloge();
        if (Date.now() - meteoA > 600000) lireMeteo();
        epingleChange();
        if (Date.now() - passagesA > 60000) chargerPassages();
      },
      tic: function () {
        horloge();
        if (Date.now() - meteoA > 600000) lireMeteo();
        epingleChange();
        if (Date.now() - passagesA > 60000) chargerPassages();
      },
      cacher: function () { panneau.el.hidden = true; },
      fermerPanneaux: function () { panneau.el.hidden = true; travail(false); horloge(); epingleChange(); if (!passagesA) chargerPassages(); },
      // Les mots de la maison, pour le clavier : les noms des appareils que la page lit.
      hass: function (h) {
        var noms = [];
        Object.keys((h && h.states) || {}).slice(0, 400).forEach(function (id) { var n = h.states[id].attributes && h.states[id].attributes.friendly_name; if (typeof n === "string") noms.push(n); });
        window.IgorMotsMaison = noms;
      },
      oublier: function () { dernier = null; meteo.replaceChildren(); pass.replaceChildren(); agenda.replaceChildren(); epingles.replaceChildren(); eteindre.replaceChildren(); meteoA = passagesA = 0; window.IgorMotsMaison = []; }
    };
  }
