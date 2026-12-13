  // ----- l'écran Maison du mur (croquis 126) -----
  // La Maison simplifiée : une tuile par pièce (son résumé : « 2 lumières allumées »), plus « Réseau et home lab » ; la tuile
  // touchée ouvre les commandes de la pièce en grand (« ‹ Maison » revient), avec un onglet par type :
  // Lumières, Volets, Télé et son, Sécurité, Autres. Les boutons sont des jetons ⚡ fabriqués pour la pièce
  // ouverte (GET /toile/maison/<pièce>, relus toutes les 20 s) ; clé présente, tout est commandable, et une action
  // lourde (alarme, serrure, portail, garage, machine) demande un toucher de confirmation (POST /pieces/agir).
  // « Réseau et home lab » (réparation du 13 décembre 2026, avant le croquis de la refonte) : une ligne de synthèse,
  // puis UNE tuile par machine ou conteneur (son état résumé) ; un toucher ouvre son détail. Une panne se dit.
  var TOILE_MAISON_CSS = [
    ".maison .onglets { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 12px; margin-bottom: 8px; }",
    ".maison .onglets button { flex: none; height: 72px; min-width: 64px; padding: 0 26px; font-size: 26px; border-radius: 36px; background: var(--t-card); color: var(--t-dim); }",
    ".maison .onglets button.on { " + TOILE_CHOISI + " }",
    ".maison .pieces { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }",
    ".maison .piece-tuile { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 8px; min-height: 140px; padding: 16px 24px; text-align: left; background: var(--t-card); border: 1px solid var(--t-line); border-radius: 22px; min-width: 0; }",
    ".maison .piece-tuile .n { font-size: 32px; font-weight: 600; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".maison .piece-tuile .r { font-size: 24px; color: var(--t-dim); max-width: 100%; }",
    ".maison .piece-tuile.actif .r { color: var(--t-amber); }",
    ".maison .retour { display: flex; align-items: center; gap: 18px; margin-bottom: 14px; }",
    ".maison .retour button { height: 72px; padding: 0 28px; font-size: 26px; border-radius: 36px; background: var(--t-card); color: var(--t-fg); }",
    ".maison .retour .quoi { font-size: 32px; font-weight: 600; }",
    ".maison .demandes { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 22px; }",
    ".maison .demandes button { height: 80px; padding: 0 30px; font-size: 26px; border-radius: 40px; background: var(--t-card); border: 1px solid var(--t-line); color: var(--t-fg); }",
    ".maison .demandes button::before { content: '✦ '; color: var(--t-green); }",
    ".maison .reste { color: var(--t-dim); font-size: 24px; margin-top: 14px; }",
    ".maison .ouvrir-homelab { height: 80px; padding: 0 32px; font-size: 26px; border-radius: 40px; background: var(--t-card); border: 1px solid var(--t-line); color: var(--t-fg); margin: 0 0 18px; }",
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
    ".maison .app .etat.on { color: var(--t-amber); }",
    ".maison .app .joue { flex-basis: 100%; color: var(--t-dim); font-size: 22px; margin-top: -8px; overflow-wrap: anywhere; }",
    ".maison .app button.options { padding: 0 24px; font-size: 24px; border-radius: 16px; background: var(--t-card); border: 1px solid var(--t-line); }"
  ].join("\n") + "\n" + TOILE_OPTIONS_CSS;
  var TOILE_ONGLETS = [["lumieres", "Lumières"], ["volets", "Volets"], ["tele", "Télé et son"], ["securite", "Sécurité"], ["autres", "Autres"]];
  // Les boutons d'une ligne : le serveur ne pose que ceux que l'appareil sait faire (supported_features).
  var TOILE_BOUTONS_APP = { basculer: "Basculer", allumer: "Allumer", eteindre: "Éteindre", n30: "30 %", n60: "60 %", n100: "100 %", ouvrir: "Ouvrir", fermer: "Fermer", stop: "Stop", lecture: "Lecture / pause", plus: "Plus fort", moins: "Moins fort", demarrer: "Lancer", pause: "Pause", verrouiller: "Verrouiller", deverrouiller: "Déverrouiller", armer: "Armer", armerMaison: "Armer (présence)", desarmer: "Désarmer", activer: "Activer", appuyer: "Appuyer" };
  var TOILE_BOUTON_OPTIONS = { source: "Source", reglages: "Réglages" };
  var TOILE_BOUTONS_GROUPE = { lumieresEteindre: "Tout éteindre", lumieresTrente: "Tout à 30 %", lumieresAllumer: "Tout allumer", voletsOuvrir: "Tout ouvrir", voletsFermer: "Tout fermer" };
  var TOILE_ETATS = { on: "allumé", off: "éteint", open: "ouvert", closed: "fermé", opening: "s'ouvre", closing: "se ferme", locked: "verrouillé", unlocked: "déverrouillé", playing: "en lecture", paused: "en pause", idle: "inactif", standby: "en veille", unavailable: "indisponible", unknown: "inconnu", disarmed: "désarmée", armed_away: "armée", armed_home: "armée (présence)", armed_night: "armée (nuit)", triggered: "déclenchée" };
  function toileMaison(pan, toile) {
    pan.classList.add("maison");
    el("h2", "", pan, "Maison");
    var retour = el("div", "retour", pan), pieces = el("div", "pieces", pan), onglets = el("div", "onglets", pan);
    var groupes = el("div", "groupes", pan), liste = el("div", "liste", pan);
    var vue = null, piece = null, onglet = "lumieres", detail = null, relecture = null, visible = false, machine = null;
    // Une panne (la maison ne répond pas) n'est pas « rien ici » : le bandeau commun, avec « Réessayer ».
    function enPanne(s) { if (s !== 401 && s !== 403 && visible) toilePanne(liste, lireVue); }
    function lireVue() {
      return toile.demander_(toile.api + "/toile/maison").then(function (x) { return x.ok ? x.json() : Promise.reject(x.status); }).then(function (v) {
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
    var feuille = null;
    function ouvrirOptions(entite) {
      if (feuille) feuille.fermer();
      feuille = toileOptionsOuvrir(toile, toile.r || pan.getRootNode(), entite, function () { feuille = null; if (visible) lirePiece(); });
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
    function tuilePiece(id, nom, resume) {
      var t = el("button", "piece-tuile" + (resume.actif ? " actif" : ""), pieces); t.type = "button";
      t.dataset.piece = id;
      el("span", "n", t, nom);
      el("span", "r", t, resume.texte);
      t.addEventListener("click", function () { piece = id; machine = null; dessinerPieces(); lirePiece(); });
    }
    function dessinerPieces() {
      pieces.replaceChildren(); retour.replaceChildren();
      var racine = !piece;
      pieces.hidden = !racine;
      if (racine) {
        onglets.replaceChildren(); groupes.replaceChildren(); liste.replaceChildren();
        onglets.hidden = true;
        (vue.pieces || []).forEach(function (p) { tuilePiece(p.id, p.nom, resumePiece(p)); });
        if (vue.reseau) tuilePiece("reseau", "Réseau et home lab", { texte: "Machines, schéma, consommation", actif: false });
        if (!pieces.children.length) el("div", "vide", pieces, "Aucun appareil à montrer.");
        return;
      }
      var b = el("button", "", retour, "‹ Maison"); b.type = "button"; b.className = "vers-liste";
      b.addEventListener("click", function () { piece = null; detail = null; machine = null; dessinerPieces(); });
      var cur = piece === "reseau" ? { nom: "Réseau et home lab" } : (vue.pieces || []).filter(function (p) { return p.id === piece; })[0];
      el("span", "quoi", retour, cur ? cur.nom : "");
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
      if (reseau) { dessinerMachines(d); return; }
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
      // Ce que la feuille d'options offre de plus (la source d'un projecteur, l'intensité, la vitesse…) : un bouton,
      // et l'appui long (600 ms) sur toute la ligne. Un appareil qui ne se commande pas n'a ni l'un ni l'autre.
      if (a.options && TOILE_BOUTON_OPTIONS[a.options]) {
        var bo = el("button", "options", l, TOILE_BOUTON_OPTIONS[a.options] + " ›"); bo.type = "button";
        bo.addEventListener("click", function () { ouvrirOptions(a.entite); });
      }
      if (a.options || (a.jetons && Object.keys(a.jetons).length)) toileAppuiLong(l, function () { ouvrirOptions(a.entite); });
      if (a.joue) el("span", "joue", l, a.joue);
      // L'appareil de Home Assistant qui porte cette entité, quand son nom dit autre chose.
      if (a.appareil && a.appareil !== nom && nom.indexOf(a.appareil) < 0) el("span", "de", l, a.appareil);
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
        lireVue();
        clearInterval(relecture);
        relecture = setInterval(lireVue, 20000);
      },
      cacher: function () { visible = false; clearInterval(relecture); if (feuille) feuille.fermer(); },
      oublier: function () { vue = null; detail = null; piece = null; machine = null; pieces.replaceChildren(); retour.replaceChildren(); onglets.replaceChildren(); groupes.replaceChildren(); liste.replaceChildren(); }
    };
  }
