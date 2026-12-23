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
    ".ecrans .pan.maison { padding: 60px 48px calc(var(--barre-h) + 16px); }",
    // Le premier écran (croquis 193) : la maquette et une tuile par appareil posé ; la Maison pièce par pièce vient dessous.
    ".maison .premier { box-sizing: border-box; min-height: calc(1920px - var(--barre-h) + 12px); margin: -60px 0 0; padding: 52px 0 48px; } .maison .premier[hidden] { display: none; } .maison .premier .trou { height: 930px; margin: 48px -48px 20px; }",
    ".maison .m-tete { display: flex; align-items: center; gap: 18px; margin: 0 0 34px; }",
    ".maison .m-tete h2 { flex: 1; margin: 0; font: 300 68px/72px var(--t-font); letter-spacing: -.015em; }",
    ".maison .m-modif { flex: none; height: 72px; padding: 0 31px; font-size: 25px; font-weight: 500; border-radius: 36px; " + MATIERE.pilule + " } .maison .m-modif.on { " + MATIERE.choisi + " }",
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
    // Les pièces défilent bord à bord de l'écran : le conteneur déborde des marges de la page (48 px) et les rend en padding ;
    // au repos la première pastille est sur la marge, la dernière peut y revenir à droite. Des puces plates : aucune ombre à rogner.
    ".maison .pieces { display: flex; gap: 12px; overflow-x: auto; margin: 0 -48px; padding: 0 48px; scroll-padding: 0 48px; scrollbar-width: none; } .maison .pieces::after { content: ''; flex: 0 0 1px; }",
    ".maison .piece-tuile { flex: none; display: inline-flex; align-items: center; gap: 10px; position: relative; height: 58px; min-height: 58px; padding: 0 27px; border-radius: 29px; font-size: 23px; font-weight: 500; " + MATIERE.puce + " }",
    // Dessinée à 58 px comme au croquis, la puce se touche sur 76.
    ".maison .piece-tuile::after { content: ''; position: absolute; inset: -9px -6px; } .maison .pieces { padding-top: 8px; padding-bottom: 8px; margin-top: -8px; margin-bottom: -8px; }",
    ".maison .piece-tuile.on { " + MATIERE.choisi + " }",
    ".maison .piece-tuile.actif::before { content: ''; flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--t-amber); }",
    ".maison .resume { color: var(--t-dim); font-size: 25px; line-height: 30px; margin: 30px 0 22px; } .maison .resume.actif { color: var(--t-amber); }",
    // Les types : un segment en creux, celui qui est choisi voilé de clair.
    ".maison .onglets { display: inline-flex; gap: 6px; max-width: 100%; overflow-x: auto; margin: 0 0 24px; padding: 7px; border-radius: 40px; scrollbar-width: none; " + MATIERE.segment + " }",
    ".maison .onglets button { flex: none; height: 64px; min-width: 64px; padding: 0 30px; font-size: 24px; font-weight: 500; border-radius: 32px; background: transparent; border: 0; box-shadow: none; color: var(--t-dim); }",
    ".maison .onglets button.on { " + MATIERE.segmentChoisi + " }",
    ".maison .onglets[hidden], .maison .pieces[hidden] { display: none; }",
    TOILE_TUILE_CSS,
    ".maison .astuce { color: var(--t-mute); font-size: 22px; margin: 22px 0 0; }",
    ".maison .groupes { display: flex; gap: 16px; flex-wrap: wrap; margin: 26px 0 0; }",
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
    ".maison .detail .app { min-height: 0; overflow: visible; flex-direction: row; flex-wrap: wrap; align-items: center; background: transparent; border: 0; border-bottom: 1px solid var(--t-line); border-radius: 0; box-shadow: none; }",
    ".maison .detail .app .tuile { flex-direction: row; align-items: center; justify-content: flex-start; gap: 18px; min-height: 104px; padding: 14px 0; border-radius: 0; }",
    ".maison .detail .app:last-child { border-bottom: 0; } .maison .detail .app .cmd { padding: 0 0 14px; }",
    ".maison .detail .vide { padding: 22px 0 16px; }",
  ].join("\n") + "\n" + TOILE_OPTIONS_CSS;
  var TOILE_ONGLETS = [["lumieres", "Lumières"], ["volets", "Volets"], ["tele", "Télé et son"], ["securite", "Sécurité"], ["autres", "Ambiances"]];
  // Les boutons d'une ligne : le serveur ne pose que ceux que l'appareil sait faire (supported_features).
  var TOILE_BOUTONS_APP = { basculer: "Basculer", allumer: "Allumer", eteindre: "Éteindre", n30: "30 %", n60: "60 %", n100: "100 %", ouvrir: "Ouvrir", fermer: "Fermer", stop: "Stop", lecture: "Lecture / pause", plus: "Plus fort", moins: "Moins fort", demarrer: "Lancer", pause: "Pause", verrouiller: "Verrouiller", deverrouiller: "Déverrouiller", armer: "Armer", armerMaison: "Armer (présence)", desarmer: "Désarmer", activer: "Activer", appuyer: "Appuyer" };
  var TOILE_BOUTON_OPTIONS = { source: "Source", reglages: "Réglages" };
  var TOILE_BOUTONS_GROUPE = { lumieresEteindre: "Tout éteindre", lumieresTrente: "Tout à 30 %", lumieresAllumer: "Tout allumer", voletsOuvrir: "Ouvrir les volets", voletsFermer: "Fermer les volets" };
  var TOILE_ETATS = { docked: "à la base", cleaning: "nettoie", returning: "rentre", error: "en erreur", on: "allumé", off: "éteint", open: "ouvert", closed: "fermé", opening: "s'ouvre", closing: "se ferme", locked: "verrouillé", unlocked: "déverrouillé", playing: "en lecture", paused: "en pause", idle: "inactif", standby: "en veille", unavailable: "indisponible", unknown: "inconnu", disarmed: "désarmée", armed_away: "armée", armed_home: "armée (présence)", armed_night: "armée (nuit)", triggered: "déclenchée" };
  function toileMaison(pan, toile, plan, placer) {
    pan.classList.add("maison");
    var premier = el("div", "premier", pan), tp = el("div", "tete-page", premier); premier.hidden = true;
    el("h2", "", tp, "Maison");
    var bPlacer = el("button", "pil placer-b", el("span", "etat", tp)); bPlacer.type = "button"; toileTrait("reglages", bPlacer); bPlacer.appendChild(document.createTextNode("Placer"));
    bPlacer.addEventListener("click", function () { placer(); });
    var trou = el("div", "trou", premier), g3 = el("div", "g3", premier);
    var tete = el("div", "m-tete", pan);
    var titreM = el("h2", "", tete, "Maison");
    plan.quand(function () { premier.hidden = !plan.a(); titreM.textContent = plan.a() ? "Par pièce" : "Maison"; bPlacer.hidden = !plan.modifiable(); plan.tuiles(g3); });
    var bModif = el("button", "m-modif", tete, "Modifier"); bModif.type = "button";
    var pieces = el("div", "pieces", pan), resume = el("div", "resume", pan), onglets = el("div", "onglets", pan);
    var liste = el("div", "liste", pan), astuce = el("div", "astuce", pan), groupes = el("div", "groupes", pan);
    var vue = null, piece = null, onglet = "lumieres", detail = null, relecture = null, visible = false, machine = null, ouvert = null, modifier = false, perso = {}, dernierToucher = 0, avance = null;
    // Le croquis 175 : une pièce a deux volets, « Lumières » (avec le ventilateur, le volet, l'aspirateur) et « Télé et
    // son » ; la sécurité et les ambiances gardent le leur. Une pièce sans lumière garde ses types.
    function ongletsDuCroquis(d) {
      if (!d.appareils.some(function (a) { return a.domaine === "light"; })) return;
      var rang = { light: 0, fan: 1, cover: 2, vacuum: 3, climate: 4 };
      d.appareils.forEach(function (a) { if (a.onglet === "volets" || (a.onglet === "autres" && /^(fan|vacuum|climate|humidifier|switch|input_boolean)$/.test(a.domaine))) a.onglet = "lumieres"; });
      var r = function (a) { return a.domaine in rang ? rang[a.domaine] : a.domaine === "scene" ? 9 : 5; };
      d.appareils = d.appareils.map(function (a, i) { return [a, i]; }).sort(function (x, y) { return r(x[0]) - r(y[0]) || x[1] - y[1]; }).map(function (x) { return x[0]; });
    }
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
        if (piece !== "reseau") ongletsDuCroquis(d);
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
      var app = detail && (detail.appareils || []).filter(function (a) { return a.entite === entite; })[0];
      app = Object.assign({ piece: piece === "reseau" || !detail ? "" : detail.nom }, app || {});
      if (feuille) feuille.fermer();
      feuille = toileOptionsOuvrir(toile, toile.r || pan.getRootNode(), entite, function () { feuille = null; if (visible) lirePiece(); }, nom, app);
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
      var tel = n(function (x) { return x.domaine === "media_player" && x.etat === "playing"; });
      if (tel) l.push(tel > 1 ? tel + " lectures" : "en lecture");
      if (typeof p.temperature === "number") l.push(String(p.temperature).replace(".", ",") + "°");
      var vol = n(function (x) { return x.domaine === "cover" && x.etat !== "closed"; });
      if (vol) l.push(pl(vol, "volet ouvert", "volets ouverts"));
      var ver = n(function (x) { return x.domaine === "lock" && x.etat === "unlocked"; });
      if (ver) l.push(pl(ver, "serrure ouverte", "serrures ouvertes"));
      var al = a.filter(function (x) { return x.domaine === "alarm_control_panel"; })[0];
      if (al) l.push(al.etat === "triggered" ? "alarme déclenchée" : al.etat === "disarmed" ? "alarme désarmée" : "alarme armée");
      if (l.length) return { texte: l.slice(0, 5).join(" · "), actif: !!(l.length > 1 || typeof p.temperature !== "number") };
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
      astuce.textContent = reseau || onglet === "tele" ? "" : "Toucher : allumer ou éteindre · appui long : les réglages.";
      if (!reseau) TOILE_ONGLETS.forEach(function (o) {
        if (!d.appareils.some(function (a) { return a.onglet === o[0]; })) return;
        puce(onglets, o[1], o[0] === onglet, function () { onglet = o[0]; dessinerDetail(); }).dataset.onglet = o[0];
      });
      glisser(onglets, onglets.querySelector(".on"), onglet);
      etats.page([piece, onglet, modifier].join("|"));
      Object.keys(TOILE_BOUTONS_GROUPE).forEach(function (k) {
        if (!d.groupes || !d.groupes[k]) return;
        if (reseau || (k.indexOf("lumieres") === 0 && onglet !== "lumieres") || (k.indexOf("volets") === 0 && !d.appareils.some(function (a) { return a.domaine === "cover" && a.onglet === onglet && !a.masque; }))) return;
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
    // Une tuile d'appareil : pictogramme, nom, état (et ce qui joue). Un toucher bascule (jeton « basculer »),
    // sinon ouvre la tuile en grand avec ses boutons ; l'appui long (600 ms) ouvre la feuille d'options.
    function ligneApp(parent, a, nom) {
      var on = a.etat === "on" || a.etat === "open" || a.etat === "opening" || a.etat === "playing" || a.etat === "unlocked" || a.etat === "cleaning" || /^armed/.test(a.etat);
      var grande = parent === liste && toileTuileLarge(a), ouverte = !grande && ouvert === a.entite;
      var l = el("div", "app " + (a.domaine || "") + (on ? " on" : "") + (a.etat === "triggered" ? " alerte" : "") + (a.etat === "playing" ? " lecture" : "") + (grande ? " large" : "") + (ouverte ? " ouverte" : ""), parent);
      l.dataset.entite = a.entite;
      if (modifier && parent === liste && a.entite) l.classList.add("modif");
      var t = el("button", "tuile", l); t.type = "button";
      if (!parent.classList.contains("detail")) t.dataset.appui = "plaque";
      // La couleur réelle d'une lampe allumée (rgb, teinte ou blanc réglable, choisie par le serveur) : elle devient
      // la couleur `--c` de la tuile (son verre, son liseré, sa lueur, sa ligne d'état) et celle de l'icône.
      if (a.couleur && on && /^#[0-9a-f]{6}$/i.test(a.couleur)) {
        var cr = parseInt(a.couleur.slice(1, 3), 16), cg = parseInt(a.couleur.slice(3, 5), 16), cb = parseInt(a.couleur.slice(5, 7), 16);
        l.style.setProperty("--c", cr + "," + cg + "," + cb);
      }
      if (parent === liste) etats.dessine(a.entite, l, "on", on, l.style.getPropertyValue("--c"));
      var info = toileTuileRemplir(l, t, a, nom, on);
      // L'appareil de Home Assistant qui porte cette entité, quand son nom dit autre chose.
      if (a.appareil && a.appareil !== nom && nom.indexOf(a.appareil) < 0) t.title = a.appareil;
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
        if (grande) { ouvrirOptions(a.entite, nom); return; }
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
      if (ouverte || grande || parent !== liste) {
        var cmd = el("div", "cmd", l);
        var options = function () {
          var bo = el("button", "options", cmd, TOILE_BOUTON_OPTIONS[a.options] + " ›"); bo.type = "button";
          bo.addEventListener("click", function () { ouvrirOptions(a.entite, nom); });
        };
        if (aOptions && grande) options();
        autres.forEach(function (k) { toileBoutonJeton(cmd, TOILE_BOUTONS_APP[k], j[k], toile); });
        if (aOptions && !grande) options();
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
      trou: trou,
      montrer: function () {
        if (visible) return;
        visible = true;
        etats.oublier();
        lireVue();
        clearInterval(relecture);
        relecture = setInterval(lireVue, 20000);
        clearInterval(avance);
        avance = setInterval(function () { toileTuileAvancer(liste); }, 1000);
      },
      cacher: function () { visible = false; clearInterval(relecture); clearInterval(avance); if (feuille) feuille.fermer(); },
      oublier: function () { etats.oublier(); vue = null; detail = null; piece = null; machine = null; ouvert = null; pieces.replaceChildren(); resume.textContent = ""; astuce.textContent = ""; onglets.replaceChildren(); groupes.replaceChildren(); liste.replaceChildren(); }
    };
  }
