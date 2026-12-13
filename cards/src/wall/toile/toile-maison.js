  // ----- l'écran Maison du mur (croquis 126) -----
  // Les pièces de Home Assistant (une rangée de puces, plus « Réseau et home lab »), puis un onglet par type :
  // Lumières, Volets, Télé et son, Sécurité, Autres. Les boutons sont des jetons ⚡ fabriqués pour la pièce
  // ouverte (GET /toile/maison/<pièce>, relus toutes les 20 s) ; clé présente, tout est commandable, et une action
  // lourde (alarme, serrure, portail, garage, machine) demande un toucher de confirmation (POST /pieces/agir).
  var TOILE_MAISON_CSS = [
    ".maison .puces, .maison .onglets { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 12px; margin-bottom: 8px; }",
    ".maison .puces button, .maison .onglets button { flex: none; height: 72px; min-width: 64px; padding: 0 26px; font-size: 26px; border-radius: 36px; background: var(--t-card); color: var(--t-dim); }",
    ".maison .puces button.on, .maison .onglets button.on { background: var(--t-fg); color: #161513; }",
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
    var vue = null, piece = null, onglet = "lumieres", detail = null, relecture = null, visible = false;
    function lireVue() {
      return toile.demander_(toile.api + "/toile/maison").then(function (x) { return x.ok ? x.json() : null; }).then(function (v) {
        if (!v || !visible) return;
        vue = v;
        if (!piece || (piece !== "reseau" && !v.pieces.some(function (p) { return p.id === piece; }))) piece = v.pieces.length ? v.pieces[0].id : v.reseau ? "reseau" : null;
        dessinerPuces();
        lirePiece();
      }).catch(function () {});
    }
    function lirePiece() {
      if (!piece) { liste.replaceChildren(); el("div", "vide", liste, "Aucun appareil à montrer."); return; }
      toile.demander_(toile.api + "/toile/maison/" + encodeURIComponent(piece)).then(function (x) { return x.ok ? x.json() : null; }).then(function (d) {
        if (!d || !visible) return;
        detail = d;
        // Le premier onglet qui a des appareils, si celui choisi n'en a pas ici.
        if (piece !== "reseau" && !d.appareils.some(function (a) { return a.onglet === onglet; })) {
          var o = TOILE_ONGLETS.filter(function (x) { return d.appareils.some(function (a) { return a.onglet === x[0]; }); })[0];
          if (o) onglet = o[0];
        }
        dessinerDetail();
      }).catch(function () {});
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
      var apps = d.appareils.filter(function (a) { return reseau || a.onglet === onglet; });
      if (!apps.length) el("div", "vide", liste, "Rien ici.");
      apps.forEach(function (a) {
        var l = el("div", "app", liste);
        l.dataset.entite = a.entite;
        el("span", "nom", l, a.nom);
        var etat = TOILE_ETATS[a.etat] || a.etat;
        if (typeof a.niveau === "number" && a.etat !== "off") etat += " · " + a.niveau + " %";
        if (a.unite) etat = a.etat + " " + a.unite;
        el("span", "etat" + (a.etat === "on" || a.etat === "open" || a.etat === "playing" ? " on" : ""), l, etat);
        Object.keys(TOILE_BOUTONS_APP).forEach(function (k) { if (a.jetons && a.jetons[k]) toileBoutonJeton(l, TOILE_BOUTONS_APP[k], a.jetons[k], toile); });
      });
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
      oublier: function () { vue = null; detail = null; piece = null; puces.replaceChildren(); onglets.replaceChildren(); groupes.replaceChildren(); liste.replaceChildren(); }
    };
  }
