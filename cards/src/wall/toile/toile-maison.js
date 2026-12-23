  // ----- l'écran Maison du mur (croquis 126) -----
  // La Maison (croquis 134, planche 3) : une pilule par pièce, plus « Réseau et home lab », la première choisie d'office ;
  // sous elles, le résumé de la pièce et ses appareils en tuiles, triés par type :
  // Lumières, Volets, Télé et son, Sécurité, Autres. Les boutons sont des jetons ⚡ fabriqués pour la pièce
  // ouverte (GET /toile/maison/<pièce>, relus toutes les 20 s) ; clé présente, tout est commandable, et une action
  // lourde (alarme, serrure, portail, garage, machine) demande un toucher de confirmation (POST /pieces/agir).
  // « Réseau et home lab » (réparation du 13 décembre 2026, avant le croquis de la refonte) : une ligne de synthèse,
  // puis UNE tuile par machine ou conteneur (son état résumé) ; un toucher ouvre son détail. Une panne se dit.
  var TOILE_MAISON_CSS = [
    // Croquis 134, planche 3 : les pièces en pilules en haut, le résumé de la pièce, ses types, puis ses appareils en
    // tuiles (pictogramme coloré selon l'état, nom, état) ; un toucher bascule, l'appui long ouvre la feuille
    // d'options ; un appareil sans « basculer » s'ouvre sur toute la largeur et montre ses boutons.
    // La matière (croquis 175, planche C) : tout vient des pièces communes (toile-matiere.js). Une tuile éteinte est
    // une plaque en relief ; allumée, un verre teinté par `--c`, la couleur de son appareil (ambre par défaut,
    // sarcelle pour un ventilateur, violet pour ce qui joue, vert pour une alarme armée, rouge pour une alerte, ou
    // la couleur vraie d'une lampe). Les pièces sont des puces, les types un segment en creux.
    ".maison .m-tete { display: flex; align-items: center; gap: 18px; margin: 0 0 22px; }",
    ".maison .m-tete svg { width: 40px; height: 40px; fill: var(--t-dim); flex: none; }",
    ".maison .m-tete h2 { flex: 1; margin: 0; font: 600 48px var(--t-num); }",
    ".maison .m-modif { flex: none; height: 72px; padding: 0 30px; font-size: 26px; font-weight: 500; border-radius: 36px; " + MATIERE.pilule + " } .maison .m-modif.on { " + MATIERE.choisi + " }",
    // Les boutons à jeton de la Maison (« Tout éteindre », les gestes d'une tuile ouverte) et leur confirmation.
    ".maison button.g, .maison .p-confirmer button { height: 72px; padding: 0 28px; font-size: 25px; font-weight: 500; border-radius: 36px; " + MATIERE.pilule + " }",
    ".maison button.g.rouge, .maison .p-confirmer button.oui { " + MATIERE.danger + " }",
    ".maison .p-confirmer { gap: 14px; }",
    // Le mode modification : sous chaque tuile, l'œil, le nom et la ligne d'état ; en bas de chaque section, « Ajouter ».
    ".maison .app.masquee { opacity: .45; } .maison .perso { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; padding: 4px 16px 18px; }",
    ".maison .perso button { height: 64px; padding: 0 20px; font-size: 22px; border-radius: 32px; " + MATIERE.bouton + " } .maison .perso button.on { " + MATIERE.choisi + " }",
    ".maison .perso input { flex: 1 1 100%; height: 64px; padding: 0 20px; font: inherit; font-size: 24px; border-radius: var(--t-r-bloc); outline: 0; min-width: 0; box-sizing: border-box; " + MATIERE.champ + " }",
    ".maison .ajouter > .t { font-size: 19px; " + MATIERE.intertitre + " } .maison .ajouter .liste-aj { display: flex; flex-wrap: wrap; gap: 12px; }",
    ".maison .ajouter button { height: 64px; padding: 0 26px; font-size: 23px; font-weight: 500; border-radius: 32px; " + MATIERE.puce + " color: var(--t-fg); } .maison .ajouter button::before { content: '+ '; color: var(--t-green); }",
    // Les pièces défilent bord à bord de l'écran : le conteneur déborde des marges de la page (40 px) et les rend en padding ;
    // au repos la première pastille est sur la marge, la dernière peut y revenir à droite. Des puces plates : aucune ombre à rogner.
    ".maison .pieces { display: flex; gap: 12px; overflow-x: auto; margin: 0 -40px; padding: 0 40px; scroll-padding: 0 40px; scrollbar-width: none; } .maison .pieces::after { content: ''; flex: 0 0 1px; }",
    ".maison .piece-tuile { flex: none; display: inline-flex; align-items: center; gap: 10px; height: 64px; padding: 0 26px; border-radius: 32px; font-size: 24px; font-weight: 500; " + MATIERE.puce + " }",
    ".maison .piece-tuile.on { " + MATIERE.choisi + " }",
    ".maison .piece-tuile.actif::before { content: ''; flex: none; width: 10px; height: 10px; border-radius: 50%; background: var(--t-amber); }",
    ".maison .resume { color: var(--t-dim); font-size: 25px; margin: 26px 4px 22px; } .maison .resume.actif { color: var(--t-amber); }",
    // Les types : un segment en creux, celui qui est choisi voilé de clair.
    ".maison .onglets { display: inline-flex; gap: 6px; max-width: 100%; overflow-x: auto; margin: 0 0 24px; padding: 6px; border-radius: 40px; scrollbar-width: none; " + MATIERE.segment + " }",
    ".maison .onglets button { flex: none; height: 64px; min-width: 64px; padding: 0 28px; font-size: 24px; font-weight: 500; border-radius: 32px; background: transparent; border: 0; box-shadow: none; color: var(--t-dim); }",
    ".maison .onglets button.on { " + MATIERE.segmentChoisi + " }",
    ".maison .onglets[hidden], .maison .pieces[hidden] { display: none; }",
    ".maison .liste.tuiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }",
    ".maison .liste.tuiles > .vide, .maison .liste.tuiles > .panne { grid-column: 1 / -1; }",
    ".maison .app { display: flex; flex-direction: column; min-width: 0; " + MATIERE.tuile + " }",
    ".maison .app.light { --c: var(--t-c-lumiere); } .maison .app.fan { --c: var(--t-c-ventilateur); } .maison .app.media_player { --c: var(--t-c-ecran); } .maison .app.media_player.lecture { --c: var(--t-c-media); }",
    ".maison .app.alarm_control_panel { --c: var(--t-c-securite); } .maison .app.alerte { --c: var(--t-c-rouge); }",
    ".maison .app.on, .maison .app.alerte { " + MATIERE.verre + " }",
    ".maison .app.ouverte { grid-column: 1 / -1; }",
    ".maison .app .tuile { display: flex; align-items: center; gap: 16px; min-height: 104px; padding: 14px 20px; background: transparent; box-shadow: none; text-align: left; color: var(--t-fg); border-radius: var(--t-r-tuile); width: 100%; min-width: 0; }",
    ".maison .app .tuile svg { width: 44px; height: 44px; fill: var(--t-mute); flex: none; }",
    ".maison .app.on .tuile svg, .maison .app.alerte .tuile svg { fill: rgb(var(--c, var(--t-c-ambre))); }",
    ".maison .app .tx { display: flex; flex-direction: column; min-width: 0; gap: 4px; }",
    ".maison .app .nom { font-size: 26px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".maison .app .etat { color: var(--t-dim); font-size: 21px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".maison .app .joue, .maison .app .de { color: var(--t-mute); font-size: 20px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".maison .app.on .etat, .maison .app.alerte .etat, .maison .app.on .joue { " + MATIERE.verreTexte + " }",
    ".maison .app .tuile .p-etat { margin: 0; font-size: 20px; }",
    ".maison .app .cmd { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; padding: 4px 20px 20px; }",
    ".maison .app button.options { height: 72px; padding: 0 28px; font-size: 25px; font-weight: 500; border-radius: 36px; " + MATIERE.pilule + " }",
    ".maison .astuce { color: var(--t-mute); font-size: 21px; margin: 24px 4px 0; }",
    ".maison .groupes { display: flex; gap: 16px; flex-wrap: wrap; margin: 0 0 26px; }",
    ".maison .groupes:empty { display: none; }",
    ".maison .demandes { display: flex; gap: 16px; flex-wrap: wrap; margin-top: 32px; }",
    ".maison .demandes button { height: 80px; padding: 0 30px; font-size: 26px; font-weight: 500; border-radius: 40px; " + MATIERE.pilule + " }",
    ".maison .demandes button::before { content: '✦ '; color: var(--t-green); }",
    ".maison .reste { color: var(--t-dim); font-size: 24px; margin-top: 24px; }",
    ".maison .ouvrir-homelab { height: 80px; padding: 0 32px; font-size: 26px; font-weight: 500; border-radius: 40px; margin: 26px 0 22px; " + MATIERE.pilule + " }",
    ".maison .synthese { font-size: 28px; color: var(--t-fg); margin: 4px 0 24px; }",
    ".maison .machines { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }",
    ".maison .machine { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 6px; min-height: 112px; padding: 14px 24px; text-align: left; min-width: 0; color: var(--t-fg); " + MATIERE.tuile + " }",
    ".maison .machine .n { font-size: 28px; font-weight: 500; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".maison .machine .r { font-size: 23px; color: var(--t-dim); display: flex; align-items: center; gap: 10px; max-width: 100%; }",
    ".maison .machine .r::before { content: ''; flex: none; width: 12px; height: 12px; border-radius: 50%; background: var(--t-mute); }",
    ".maison .machine.marche .r::before { background: var(--t-green); } .maison .machine.arret .r::before { background: var(--t-red); } .maison .machine.maj .r::before { background: var(--t-amber); }",
    ".maison .machine.arret .r { color: var(--t-fg); }",
    // La machine ouverte : enfoncée (un creux), son détail en carte dessous.
    ".maison .machine.ouverte { " + MATIERE.creux + " }",
    ".maison .detail { grid-column: 1 / -1; padding: 6px 26px 12px; " + MATIERE.carte + " }",
    ".maison .detail .app { flex-direction: row; flex-wrap: wrap; align-items: center; background: transparent; border: 0; border-bottom: 1px solid var(--t-line); border-radius: 0; box-shadow: none; }",
    ".maison .detail .app .tuile { padding-left: 0; padding-right: 0; border-radius: 0; }",
    ".maison .detail .app:last-child { border-bottom: 0; } .maison .detail .app .cmd { padding: 0 0 14px; }",
    ".maison .detail .vide { padding: 22px 0 16px; }",
  ].join("\n") + "\n" + TOILE_OPTIONS_CSS;
  var TOILE_ONGLETS = [["lumieres", "Lumières"], ["volets", "Volets"], ["tele", "Télé et son"], ["securite", "Sécurité"], ["autres", "Ambiances"]];
  // Les boutons d'une ligne : le serveur ne pose que ceux que l'appareil sait faire (supported_features).
  var TOILE_BOUTONS_APP = { basculer: "Basculer", allumer: "Allumer", eteindre: "Éteindre", n30: "30 %", n60: "60 %", n100: "100 %", ouvrir: "Ouvrir", fermer: "Fermer", stop: "Stop", lecture: "Lecture / pause", plus: "Plus fort", moins: "Moins fort", demarrer: "Lancer", pause: "Pause", verrouiller: "Verrouiller", deverrouiller: "Déverrouiller", armer: "Armer", armerMaison: "Armer (présence)", desarmer: "Désarmer", activer: "Activer", appuyer: "Appuyer" };
  // Les pictogrammes des tuiles, par domaine (croquis 134).
  var TOILE_PICTOS = {
    light: "M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2zM9 19h6v1.5a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 9 20.5z",
    fan: "M12 10.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM11 2C7.5 2 7 5.5 9.5 8.5L11 10zM13 22c3.5 0 4-3.5 1.5-6.5L13 14zM2 13c0 3.5 3.5 4 6.5 1.5L10 13zM22 11c0-3.5-3.5-4-6.5-1.5L14 11z",
    cover: "M3 3h18v2H3zm1 3h16v2H4zm0 3h16v2H4zm0 3h16v2H4zm7 3h2v6h-2z",
    media_player: "M2 5h20v12H2zm6 14h8v2H8z",
    lock: "M7 10V7a5 5 0 0 1 10 0v3h2v11H5V10zm2 0h6V7a3 3 0 0 0-6 0z",
    alarm_control_panel: "M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z",
    "switch": "M8 2h2v5h4V2h2v5h2v5a6 6 0 0 1-5 5.9V22h-2v-4.1A6 6 0 0 1 6 12V7h2z",
    vacuum: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
    climate: "M10 4a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z",
    scene: "M13 2 4 14h7l-1 8 9-12h-7z",
    capteur: "M4 18h3v-6H4zm6.5 0h3V6h-3zM17 18h3v-9h-3z"
  };
  TOILE_PICTOS.input_boolean = TOILE_PICTOS["switch"]; TOILE_PICTOS.script = TOILE_PICTOS.scene;
  var TOILE_BOUTON_OPTIONS = { source: "Source", reglages: "Réglages" };
  var TOILE_BOUTONS_GROUPE = { lumieresEteindre: "Tout éteindre", lumieresTrente: "Tout à 30 %", lumieresAllumer: "Tout allumer", voletsOuvrir: "Tout ouvrir", voletsFermer: "Tout fermer" };
  var TOILE_ETATS = { on: "allumé", off: "éteint", open: "ouvert", closed: "fermé", opening: "s'ouvre", closing: "se ferme", locked: "verrouillé", unlocked: "déverrouillé", playing: "en lecture", paused: "en pause", idle: "inactif", standby: "en veille", unavailable: "indisponible", unknown: "inconnu", disarmed: "désarmée", armed_away: "armée", armed_home: "armée (présence)", armed_night: "armée (nuit)", triggered: "déclenchée" };
  function toileMaison(pan, toile) {
    pan.classList.add("maison");
    var tete = el("div", "m-tete", pan);
    toilePicto("M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2zM9 19h6v1.5a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 9 20.5z", tete);
    el("h2", "", tete, "Maison");
    var bModif = el("button", "m-modif", tete, "Modifier"); bModif.type = "button";
    var pieces = el("div", "pieces", pan), resume = el("div", "resume", pan), onglets = el("div", "onglets", pan);
    var groupes = el("div", "groupes", pan), liste = el("div", "liste", pan), astuce = el("div", "astuce", pan);
    var vue = null, piece = null, onglet = "lumieres", detail = null, relecture = null, visible = false, machine = null, ouvert = null, modifier = false, perso = {}, dernierToucher = 0;
    // Une panne (la maison ne répond pas) n'est pas « rien ici » : le bandeau commun, avec « Réessayer ».
    function enPanne(s) { if (s !== 401 && s !== 403 && visible) toilePanne(liste, lireVue); }
    function lireVue() {
      return toile.demander_(toile.api + "/toile/maison" + (modifier ? "?modifier=1" : "")).then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (v) {
        if (!v || !visible) return;
        toilePanneOter(liste);
        vue = v;
        if (piece && piece !== "reseau" && !v.pieces.some(function (p) { return p.id === piece; })) piece = null;
        if (piece === "reseau" && !v.reseau) piece = null;
        dessinerPieces();
        if (piece) lirePiece();
      }).catch(enPanne);
    }
    function lirePiece() {
      if (!piece) return;
      toile.demander_(toile.api + "/toile/maison/" + encodeURIComponent(piece) + (modifier ? "?modifier=1" : "")).then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (d) {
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
    // Les choix de la personne (GET/PUT /toile/maison/perso) : une seule fois pour toute la maison.
    function lirePerso() {
      return toile.demander_(toile.api + "/toile/maison/perso").then(function (x) { return x.ok ? x.json() : null; }).then(function (j) { if (j && j.perso) perso = j.perso; }).catch(function () {});
    }
    function ecrirePerso(entite, choix) {
      var c = Object.assign({}, perso[entite] || {}, choix);
      if (c.nom === "" || c.nom == null) delete c.nom;
      perso[entite] = c;
      return toile.demander_(toile.api + "/toile/maison/perso", { method: "PUT", headers: { "Content-Type": "application/json", "X-Igor-Site": "1" }, body: JSON.stringify({ perso: perso }) }).then(function (x) {
        if (!x.ok) return lirePerso();
      }).catch(function () {}).then(function () { return lireVue(); });
    }
    bModif.addEventListener("click", function () {
      modifier = !modifier; ouvert = null;
      bModif.classList.toggle("on", modifier); bModif.textContent = modifier ? "Terminé" : "Modifier";
      lirePerso().then(lireVue);
    });
    var feuille = null;
    function ouvrirOptions(entite, nom) {
      if (feuille) feuille.fermer();
      feuille = toileOptionsOuvrir(toile, toile.r || pan.getRootNode(), entite, function () { feuille = null; if (visible) lirePiece(); }, nom);
    }
    function puce(parent, texte, on, quoi) {
      var b = el("button", on ? "on" : "", parent, texte); b.type = "button";
      b.addEventListener("click", quoi);
      return b;
    }
    // Le résumé d'une pièce, dit avec les états déjà lus (jamais vide).
    function resumePiece(p) {
      var a = p.appareils || [], n = function (f) { return a.filter(f).length; };
      var pl = function (k, un, plu) { return k + " " + (k > 1 ? plu : un); };
      var l = [];
      var lum = n(function (x) { return x.domaine === "light" && x.etat === "on"; });
      if (lum) l.push(pl(lum, "lumière allumée", "lumières allumées"));
      var vol = n(function (x) { return x.domaine === "cover" && x.etat !== "closed"; });
      if (vol) l.push(pl(vol, "volet ouvert", "volets ouverts"));
      var tel = n(function (x) { return x.domaine === "media_player" && x.etat === "playing"; });
      if (tel) l.push(tel > 1 ? tel + " lectures" : "en lecture");
      var ver = n(function (x) { return x.domaine === "lock" && x.etat === "unlocked"; });
      if (ver) l.push(pl(ver, "serrure ouverte", "serrures ouvertes"));
      var al = a.filter(function (x) { return x.domaine === "alarm_control_panel"; })[0];
      if (al) l.push(al.etat === "triggered" ? "alarme déclenchée" : al.etat === "disarmed" ? "alarme désarmée" : "alarme armée");
      if (l.length) return { texte: l.slice(0, 3).join(" · "), actif: true };
      return { texte: a.length ? "Tout est au repos" : "Rien à commander", actif: false };
    }
    // Une pilule par pièce (un point ambre si quelque chose y est allumé ou ouvert) ; la pièce choisie est marquée.
    function tuilePiece(id, nom, actif) {
      var t = el("button", "piece-tuile" + (actif ? " actif" : "") + (piece === id ? " on" : ""), pieces, nom); t.type = "button";
      t.dataset.piece = id;
      t.addEventListener("click", function () { if (piece === id) return; piece = id; machine = null; ouvert = null; dessinerPieces(); lirePiece(); });
    }
    function dessinerPieces() {
      pieces.replaceChildren();
      var ps = vue.pieces || [];
      // Jamais d'écran vide : la première pièce est choisie d'office.
      if (!piece) piece = ps.length ? ps[0].id : vue.reseau ? "reseau" : null;
      ps.forEach(function (p) { tuilePiece(p.id, p.nom, resumePiece(p).actif); });
      if (vue.reseau) tuilePiece("reseau", "Réseau et home lab", false);
      var cur = ps.filter(function (p) { return p.id === piece; })[0];
      var r = piece === "reseau" ? { texte: "Machines, schéma, consommation", actif: false } : cur ? resumePiece(cur) : { texte: "Aucun appareil à montrer.", actif: false };
      resume.textContent = r.texte; resume.className = "resume" + (r.actif ? " actif" : "");
      if (!piece) { onglets.replaceChildren(); groupes.replaceChildren(); liste.replaceChildren(); onglets.hidden = true; astuce.textContent = ""; }
    }
    // Le mouvement (toile-mouvement.js) : la pastille des types glisse ; une tuile devient du verre quand la maison
    // confirme son état (il est lu ici, jamais supposé au toucher).
    var glisser = mouvementSelecteur(), etats = mouvementEtats();
    function dessinerDetail() {
      onglets.replaceChildren(); groupes.replaceChildren(); liste.replaceChildren();
      var d = detail, reseau = piece === "reseau";
      onglets.hidden = reseau;
      liste.className = reseau ? "liste" : "liste tuiles";
      astuce.textContent = reseau ? "" : "Toucher une tuile : allumer ou éteindre, ou ses boutons · appui long : ses réglages.";
      if (!reseau) TOILE_ONGLETS.forEach(function (o) {
        if (!d.appareils.some(function (a) { return a.onglet === o[0]; })) return;
        puce(onglets, o[1], o[0] === onglet, function () { onglet = o[0]; dessinerDetail(); }).dataset.onglet = o[0];
      });
      glisser(onglets, onglets.querySelector(".on"), onglet);
      etats.page([piece, onglet, modifier].join("|"));
      Object.keys(TOILE_BOUTONS_GROUPE).forEach(function (k) {
        if (!d.groupes || !d.groupes[k]) return;
        if (reseau || (k.indexOf("lumieres") === 0 && onglet !== "lumieres") || (k.indexOf("volets") === 0 && onglet !== "volets")) return;
        toileBoutonJeton(groupes, TOILE_BOUTONS_GROUPE[k], d.groupes[k], toile);
      });
      if (reseau) { dessinerMachines(d); return; }
      var apps = d.appareils.filter(function (a) { return reseau || a.onglet === onglet; });
      var cachees = apps.filter(function (a) { return a.masque; });
      if (!modifier) apps = apps.filter(function (a) { return !a.masque; });
      else apps = apps.filter(function (a) { return !a.masque; });
      if (!apps.length) el("div", "vide", liste, modifier ? "Rien d'affiché ici." : "Rien ici.");
      apps.forEach(function (a) { ligneApp(liste, a, a.nom); });
      if (modifier && cachees.length) {
        var aj = el("div", "ajouter", pan), lj = null;
        el("div", "t", aj, "Ajouter");
        lj = el("div", "liste-aj", aj);
        cachees.forEach(function (a) {
          var b = el("button", "", lj, a.nom); b.type = "button"; b.dataset.ajouter = a.entite;
          b.addEventListener("click", function () { ecrirePerso(a.entite, { masque: false }); });
        });
        liste.appendChild(aj);
        aj.style.gridColumn = "1 / -1";
      }
    }
    function texteEtat(a) {
      // Jamais une date brute : le serveur la dit en clair (« il y a 2 h »).
      if (a.depuis) return "lancée " + a.depuis;
      if (/^\d{4}-\d\d-\d\d/.test(a.etat)) return "";
      var etat = TOILE_ETATS[a.etat] || a.etat;
      if (typeof a.niveau === "number" && a.etat !== "off") etat += " · " + a.niveau + " %";
      // Un capteur : sa valeur écrite par le site (« 35 Mo », « 0,4 % »), sinon l'état et l'unité.
      if (a.valeur) etat = a.valeur; else if (a.unite) etat = a.etat + " " + a.unite;
      return etat;
    }
    // Une tuile d'appareil : pictogramme, nom, état (et ce qui joue). Un toucher bascule (jeton « basculer »),
    // sinon ouvre la tuile en grand avec ses boutons ; l'appui long (600 ms) ouvre la feuille d'options.
    function ligneApp(parent, a, nom) {
      var on = a.etat === "on" || a.etat === "open" || a.etat === "opening" || a.etat === "playing" || a.etat === "unlocked" || a.etat === "cleaning" || /^armed/.test(a.etat);
      var ouverte = ouvert === a.entite;
      var l = el("div", "app " + (a.domaine || "") + (on ? " on" : "") + (a.etat === "triggered" ? " alerte" : "") + (a.etat === "playing" ? " lecture" : "") + (ouverte ? " ouverte" : ""), parent);
      l.dataset.entite = a.entite;
      if (modifier && parent === liste && a.entite) l.classList.add("modif");
      var t = el("button", "tuile", l); t.type = "button";
      if (!parent.classList.contains("detail")) t.dataset.appui = "plaque";
      toilePicto(TOILE_PICTOS[a.domaine] || TOILE_PICTOS.capteur, t);
      // La couleur réelle d'une lampe allumée (rgb, teinte ou blanc réglable, choisie par le serveur) : elle devient
      // la couleur `--c` de la tuile (son verre, son liseré, sa lueur, sa ligne d'état) et celle de l'icône.
      if (a.couleur && on && /^#[0-9a-f]{6}$/i.test(a.couleur)) {
        var cr = parseInt(a.couleur.slice(1, 3), 16), cg = parseInt(a.couleur.slice(3, 5), 16), cb = parseInt(a.couleur.slice(5, 7), 16);
        l.style.setProperty("--c", cr + "," + cg + "," + cb);
        var sv = t.querySelector("svg"); if (sv) sv.style.fill = a.couleur;
      }
      if (parent === liste) etats.dessine(a.entite, l, "on", on, l.style.getPropertyValue("--c"));
      var tx = el("span", "tx", t);
      el("span", "nom", tx, nom);
      if (a.ligne !== false) { var te = texteEtat(a); if (te) el("span", "etat", tx, te); }
      if (a.joue) el("span", "joue", tx, a.joue);
      // L'appareil de Home Assistant qui porte cette entité, quand son nom dit autre chose.
      if (a.appareil && a.appareil !== nom && nom.indexOf(a.appareil) < 0) el("span", "de", tx, a.appareil);
      var info = el("span", "p-etat", tx);
      var j = a.jetons || {}, autres = Object.keys(TOILE_BOUTONS_APP).filter(function (k) { return k !== "basculer" && j[k]; });
      var aOptions = !!(a.options && TOILE_BOUTON_OPTIONS[a.options]);
      // Une scène ou une ambiance (script, bouton) se lance d'un toucher : jeton « activer » ou « appuyer ».
      var lancer = j.basculer || ((a.domaine === "scene" || a.domaine === "script" || a.domaine === "input_button") ? (j.activer || j.appuyer) : null);
      t.addEventListener("click", function () {
        if (modifier && parent === liste) return;
        if (lancer) {
          // Un toucher lance UNE fois : les suivants pendant une seconde sont ignorés (anti-rebond).
          if (Date.now() - dernierToucher < 1000 && a.domaine === "scene") return;
          if (a.domaine === "scene") dernierToucher = Date.now();
          t.disabled = true;
          piecesAgir(toile.contexte(), lancer, l, info, false).then(function (ok) { t.disabled = false; if (ok && visible) setTimeout(lirePiece, 600); });
          return;
        }
        if (parent !== liste || (!autres.length && !aOptions)) return;
        ouvert = ouverte ? null : a.entite;
        dessinerDetail();
      });
      if (modifier && parent === liste && a.entite) {
        var pr = el("div", "perso", l);
        var oeil = el("button", "", pr, "Masquer"); oeil.type = "button"; oeil.dataset.action = "masquer";
        oeil.addEventListener("click", function () { ecrirePerso(a.entite, { masque: true }); });
        var lg = el("button", a.ligne !== false ? "on" : "", pr, "Ligne d'état"); lg.type = "button"; lg.dataset.action = "ligne";
        lg.addEventListener("click", function () { ecrirePerso(a.entite, { ligne: a.ligne === false }); });
        var ch = el("input", "", pr); ch.type = "text"; ch.maxLength = 40; ch.value = nom; ch.setAttribute("inputmode", "none"); ch.setAttribute("aria-label", "Nom"); ch.dataset.nom = a.entite;
        ch.setAttribute("data-clavier-zone", "");
        ch.addEventListener("pointerdown", function () { if (typeof ouvrirClavier === "function") ouvrirClavier(ch); });
        ch.addEventListener("valider", function () { var v = ch.value.trim(); if (v !== nom) ecrirePerso(a.entite, { nom: v }); });
        ch.addEventListener("change", function () { var v = ch.value.trim(); if (v !== nom) ecrirePerso(a.entite, { nom: v }); });
        return;
      }
      if (ouverte || parent !== liste) {
        var cmd = el("div", "cmd", l);
        autres.forEach(function (k) { toileBoutonJeton(cmd, TOILE_BOUTONS_APP[k], j[k], toile); });
        if (aOptions) {
          var bo = el("button", "options", cmd, TOILE_BOUTON_OPTIONS[a.options] + " ›"); bo.type = "button";
          bo.addEventListener("click", function () { ouvrirOptions(a.entite, nom); });
        }
        if (!cmd.children.length) cmd.remove();
      }
      if (a.options || Object.keys(j).length) toileAppuiLong(l, function () { ouvrirOptions(a.entite, nom); });
    }
    // Réseau et home lab : une phrase, huit tuiles au plus (la tuile touchée montre son détail dessous), puis trois
    // demandes prêtes envoyées à Igor comme « Demander à Igor ».
    var DEMANDES = [["Les machines", "Montre-moi les machines"], ["Le schéma réseau", "Fais-moi le schéma réseau"], ["Ce qui consomme", "Montre-moi ce qui consomme"]];
    function dessinerMachines(d) {
      var tout = Array.isArray(d.machines) ? d.machines : [], ms = tout.slice(0, 8);
      // L'écran Homelab complet (toile-homelab.js) : machines, schéma, DNS, le monde, les plus actifs.
      var ouv = el("button", "ouvrir-homelab", liste, "Ouvrir le Homelab ›"); ouv.type = "button";
      ouv.addEventListener("click", function () { if (window.IgorToileHomelab) window.IgorToileHomelab.ouvrir(); });
      el("div", "synthese", liste, d.synthese || (tout.length ? tout.length + " machine" + (tout.length > 1 ? "s" : "") + " au total." : "Rien à signaler sur le réseau."));
      if (ms.length) {
        var grille = el("div", "machines", liste);
        ms.forEach(function (m, i) {
          var ouverte = machine === m.id;
          var t = el("button", "machine " + (m.etat || "inconnu") + (m.maj ? " maj" : "") + (ouverte ? " ouverte" : ""), grille); t.type = "button";
          t.dataset.machine = m.id;
          t.setAttribute("aria-expanded", ouverte ? "true" : "false");
          el("span", "n", t, m.nom || "Machine");
          el("span", "r", t, m.resume || "Voir le détail");
          t.addEventListener("click", function () { machine = ouverte ? null : m.id; dessinerDetail(); });
          t.style.order = String(Math.floor(i / 2) * 3 + (i % 2) + 1);
          if (!ouverte) return;
          // Le détail prend toute la largeur, sous la rangée de sa tuile.
          var det = el("div", "detail", null);
          det.style.order = String(Math.floor(i / 2) * 3 + 3);
          (m.details || []).forEach(function (a) { ligneApp(det, a, a.libelle || a.nom); });
          if (!(m.details || []).length) el("div", "vide", det, "Rien de plus.");
          grille.appendChild(det);
        });
      }
      if (tout.length > ms.length) el("div", "reste", liste, "et " + (tout.length - ms.length) + " autres : demandez « Les machines ».");
      var dem = el("div", "demandes", liste);
      DEMANDES.forEach(function (x) {
        var b = el("button", "demande", dem, x[0]); b.type = "button";
        b.addEventListener("click", function () { toile.envoyerQuestion(x[1]); });
      });
    }
    return {
      montrer: function () {
        if (visible) return;
        visible = true;
        etats.oublier();
        lireVue();
        clearInterval(relecture);
        relecture = setInterval(lireVue, 20000);
      },
      cacher: function () { visible = false; clearInterval(relecture); if (feuille) feuille.fermer(); },
      oublier: function () { etats.oublier(); vue = null; detail = null; piece = null; machine = null; ouvert = null; pieces.replaceChildren(); resume.textContent = ""; astuce.textContent = ""; onglets.replaceChildren(); groupes.replaceChildren(); liste.replaceChildren(); }
    };
  }
