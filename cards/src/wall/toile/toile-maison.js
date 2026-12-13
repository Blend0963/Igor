  // ----- l'écran Maison du mur (croquis 126) -----
  // Les pièces de Home Assistant (une rangée de puces, plus « Réseau et home lab »), puis un onglet par type :
  // Lumières, Volets, Télé et son, Sécurité, Autres. Les boutons sont des jetons ⚡ fabriqués pour la pièce
  // ouverte (GET /toile/maison/<pièce>, relus toutes les 20 s) ; clé présente, tout est commandable, et une action
  // lourde (alarme, serrure, portail, garage, machine) demande un toucher de confirmation (POST /pieces/agir).
  // « Réseau et home lab » (réparation du 13 décembre 2026, avant le croquis de la refonte) : une ligne de synthèse,
  // puis UNE tuile par machine ou conteneur (son état résumé) ; un toucher ouvre son détail. Une panne se dit.
  var TOILE_MAISON_CSS = [
    ".maison .puces, .maison .onglets { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 12px; margin-bottom: 8px; }",
    ".maison .puces button, .maison .onglets button { flex: none; height: 72px; min-width: 64px; padding: 0 26px; font-size: 26px; border-radius: 36px; background: var(--t-card); color: var(--t-dim); }",
    ".maison .puces button.on, .maison .onglets button.on { " + TOILE_CHOISI + " }",
    ".maison .synthese { font-size: 28px; color: var(--t-fg); margin: 4px 0 18px; }",
    ".maison .machines { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }",
    ".maison .machine { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 6px; min-height: 112px; padding: 14px 22px; text-align: left; background: var(--t-card); border: 1px solid var(--t-line); border-radius: 22px; min-width: 0; }",
    ".maison .machine .n { font-size: 28px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".maison .machine .r { font-size: 23px; color: var(--t-dim); display: flex; align-items: center; gap: 10px; max-width: 100%; }",
    ".maison .machine .r::before { content: ''; flex: none; width: 12px; height: 12px; border-radius: 50%; background: var(--t-mute); }",
    ".maison .machine.marche .r::before { background: var(--t-green); } .maison .machine.arret .r::before { background: var(--t-red); } .maison .machine.maj .r::before { background: var(--t-amber); }",
    ".maison .machine.arret .r { color: var(--t-fg); }",
    ".maison .machine.ouverte { " + TOILE_CHOISI + " }",
    ".maison .detail { grid-column: 1 / -1; background: var(--t-card); border: 1px solid var(--t-line); border-radius: 22px; padding: 4px 22px 10px; }",
    ".maison .detail .app:last-child { border-bottom: 0; }",
    ".maison .app .de { flex-basis: 100%; color: var(--t-mute); font-size: 22px; margin-top: -8px; }",
    ".maison .groupes { display: flex; gap: 12px; flex-wrap: wrap; margin: 8px 0 18px; }",
    ".maison .app { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 14px 0; border-bottom: 1px solid var(--t-line); }",
    ".maison .app .nom { flex: 1 1 300px; font-size: 28px; } .maison .app .etat { color: var(--t-dim); font-size: 24px; min-width: 120px; }",
    ".maison .app .etat.on { color: var(--t-amber); }"
  ].join("\n");
  var TOILE_ONGLETS = [["lumieres", "Lumières"], ["volets", "Volets"], ["tele", "Télé et son"], ["securite", "Sécurité"], ["autres", "Autres"]];
  var TOILE_BOUTONS_APP = { basculer: "Basculer", n30: "30 %", n60: "60 %", n100: "100 %", ouvrir: "Ouvrir", fermer: "Fermer", stop: "Stop", lecture: "Lecture", plus: "Plus fort", moins: "Moins fort", verrouiller: "Verrouiller", deverrouiller: "Déverrouiller", armer: "Armer", desarmer: "Désarmer", activer: "Activer", appuyer: "Appuyer" };
  var TOILE_BOUTONS_GROUPE = { lumieresEteindre: "Tout éteindre", lumieresTrente: "Tout à 30 %", lumieresAllumer: "Tout allumer", voletsOuvrir: "Tout ouvrir", voletsFermer: "Tout fermer" };
  var TOILE_ETATS = { on: "allumé", off: "éteint", open: "ouvert", closed: "fermé", opening: "s'ouvre", closing: "se ferme", locked: "verrouillé", unlocked: "déverrouillé", playing: "en lecture", paused: "en pause", idle: "inactif", standby: "en veille", unavailable: "indisponible", unknown: "inconnu", disarmed: "désarmée", armed_away: "armée", armed_home: "armée (présence)", armed_night: "armée (nuit)", triggered: "déclenchée" };
  function toileMaison(pan, toile) {
    pan.classList.add("maison");
    el("h2", "", pan, "Maison");
    var puces = el("div", "puces", pan), onglets = el("div", "onglets", pan);
    var groupes = el("div", "groupes", pan), liste = el("div", "liste", pan);
    var vue = null, piece = null, onglet = "lumieres", detail = null, relecture = null, visible = false, machine = null;
    // Une panne (la maison ne répond pas) n'est pas « rien ici » : le bandeau commun, avec « Réessayer ».
    function enPanne(s) { if (s !== 401 && s !== 403 && visible) toilePanne(liste, lireVue); }
    function lireVue() {
      return toile.demander_(toile.api + "/toile/maison").then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (v) {
        if (!v || !visible) return;
        toilePanneOter(liste);
        vue = v;
        if (!piece || (piece !== "reseau" && !v.pieces.some(function (p) { return p.id === piece; }))) piece = v.pieces.length ? v.pieces[0].id : v.reseau ? "reseau" : null;
        dessinerPuces();
        lirePiece();
      }).catch(enPanne);
    }
    function lirePiece() {
      if (!piece) { liste.replaceChildren(); el("div", "vide", liste, "Aucun appareil à montrer."); return; }
      toile.demander_(toile.api + "/toile/maison/" + encodeURIComponent(piece)).then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (d) {
        if (!d || !visible) return;
        detail = d;
        // Le premier onglet qui a des appareils, si celui choisi n'en a pas ici.
        if (piece !== "reseau" && !d.appareils.some(function (a) { return a.onglet === onglet; })) {
          var o = TOILE_ONGLETS.filter(function (x) { return d.appareils.some(function (a) { return a.onglet === x[0]; }); })[0];
          if (o) onglet = o[0];
        }
        dessinerDetail();
      }).catch(enPanne);
    }
    function puce(parent, texte, on, quoi) {
      var b = el("button", on ? "on" : "", parent, texte); b.type = "button";
      b.addEventListener("click", quoi);
      return b;
    }
    function dessinerPuces() {
      puces.replaceChildren();
      (vue.pieces || []).forEach(function (p) { puce(puces, p.nom, p.id === piece, function () { piece = p.id; dessinerPuces(); lirePiece(); }).dataset.piece = p.id; });
      if (vue.reseau) puce(puces, "Réseau et home lab", piece === "reseau", function () { piece = "reseau"; dessinerPuces(); lirePiece(); }).dataset.piece = "reseau";
    }
    function dessinerDetail() {
      onglets.replaceChildren(); groupes.replaceChildren(); liste.replaceChildren();
      var d = detail, reseau = piece === "reseau";
      onglets.hidden = reseau;
      if (!reseau) TOILE_ONGLETS.forEach(function (o) {
        if (!d.appareils.some(function (a) { return a.onglet === o[0]; })) return;
        puce(onglets, o[1], o[0] === onglet, function () { onglet = o[0]; dessinerDetail(); }).dataset.onglet = o[0];
      });
      Object.keys(TOILE_BOUTONS_GROUPE).forEach(function (k) {
        if (!d.groupes || !d.groupes[k]) return;
        if (reseau || (k.indexOf("lumieres") === 0 && onglet !== "lumieres") || (k.indexOf("volets") === 0 && onglet !== "volets")) return;
        toileBoutonJeton(groupes, TOILE_BOUTONS_GROUPE[k], d.groupes[k], toile);
      });
      if (reseau && Array.isArray(d.machines)) { dessinerMachines(d); return; }
      var apps = d.appareils.filter(function (a) { return reseau || a.onglet === onglet; });
      if (!apps.length) el("div", "vide", liste, "Rien ici.");
      apps.forEach(function (a) { ligneApp(liste, a, a.nom); });
    }
    function ligneApp(parent, a, nom) {
      var l = el("div", "app", parent);
      l.dataset.entite = a.entite;
      el("span", "nom", l, nom);
      var etat = TOILE_ETATS[a.etat] || a.etat;
      if (typeof a.niveau === "number" && a.etat !== "off") etat += " · " + a.niveau + " %";
      // Un capteur : sa valeur écrite par le site (« 35 Mo », « 0,4 % »), sinon l'état et l'unité.
      if (a.valeur) etat = a.valeur; else if (a.unite) etat = a.etat + " " + a.unite;
      el("span", "etat" + (a.etat === "on" || a.etat === "open" || a.etat === "playing" ? " on" : ""), l, etat);
      Object.keys(TOILE_BOUTONS_APP).forEach(function (k) { if (a.jetons && a.jetons[k]) toileBoutonJeton(l, TOILE_BOUTONS_APP[k], a.jetons[k], toile); });
      // L'appareil de Home Assistant qui porte cette entité, quand son nom dit autre chose.
      if (a.appareil && a.appareil !== nom && nom.indexOf(a.appareil) < 0) el("span", "de", l, a.appareil);
    }
    // Réseau et home lab : la synthèse, puis une tuile par machine ; la tuile touchée montre son détail dessous.
    function dessinerMachines(d) {
      if (d.synthese) el("div", "synthese", liste, d.synthese);
      if (!d.machines.length) { el("div", "vide", liste, "Rien ici."); return; }
      var grille = el("div", "machines", liste);
      d.machines.forEach(function (m, i) {
        var ouverte = machine === m.id;
        var t = el("button", "machine " + (m.etat || "inconnu") + (m.maj ? " maj" : "") + (ouverte ? " ouverte" : ""), grille); t.type = "button";
        t.dataset.machine = m.id;
        t.setAttribute("aria-expanded", ouverte ? "true" : "false");
        el("span", "n", t, m.nom);
        el("span", "r", t, m.resume || "Voir le détail");
        t.addEventListener("click", function () { machine = ouverte ? null : m.id; dessinerDetail(); });
        if (!ouverte) return;
        // Le détail prend toute la largeur, sous la rangée de sa tuile.
        var det = el("div", "detail", null);
        det.style.order = String(Math.floor(i / 2) * 2 + 2);
        (m.details || []).forEach(function (a) { ligneApp(det, a, a.libelle || a.nom); });
        if (!(m.details || []).length) el("div", "vide", det, "Rien de plus.");
        grille.appendChild(det);
      });
      // L'ordre des tuiles suit leur rang ; le détail s'intercale après la rangée de la tuile ouverte.
      [].forEach.call(grille.querySelectorAll(".machine"), function (t, i) { t.style.order = String(i + 1); });
    }
    return {
      montrer: function () {
        if (visible) return;
        visible = true;
        lireVue();
        clearInterval(relecture);
        relecture = setInterval(lireVue, 20000);
      },
      cacher: function () { visible = false; clearInterval(relecture); },
      oublier: function () { vue = null; detail = null; piece = null; machine = null; puces.replaceChildren(); onglets.replaceChildren(); groupes.replaceChildren(); liste.replaceChildren(); }
    };
  }
