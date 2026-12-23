  // ===== « Mode maison » / « Mode invité », et la puce « seul » (croquis 170 G1, G2a, G4 ; croquis 167 M1) =====
  // En haut à droite, la puce « Vous êtes là » devient un vrai bouton (une pastille entourée) : « Mode maison ».
  // Un toucher demande confirmation, puis passe le mur en mode invité (POST /toile/invite {actif: true}) ; la pastille
  // lit alors « Mode invité » (ambre). En mode invité, un toucher explique que seul le téléphone du propriétaire peut le
  // désactiver (le mur ne le peut pas : le site répond 403). Le prénom vient de l'état du site (`proprietaire`), jamais
  // du code. L'état réel vient de /toile/etat (`invite`) : le mur ne suppose rien.
  // Le mur invité (G2a, une page) : l'heure, la météo, les lumières, les volets, la température, la musique et les
  // ambiances ; plus d'agenda, de messages, de notifications, de caméras, de réglages ni d'onglets. Masquer au mur ne
  // suffit pas : c'est le cœur qui refuse le reste (rôle invité) ; le mur ne montre que ce qui est permis.
  // La puce « seul » (M1) n'apparaît que si l'état donne `seul` (true ou false), et jamais en mode invité.
  var INVITE_DOMAINES = ["light", "cover", "media_player", "climate", "scene"];
  function presencePuce(etat) {
    var invite = !!(etat && etat.invite === true);
    return { texte: invite ? "Mode invité" : "Mode maison", invite: invite };
  }
  function presenceSeul(etat) {
    if (!etat || typeof etat.seul !== "boolean" || etat.invite === true) return null;
    return etat.seul ? { texte: "Seul · ordres sans le nom", seul: true } : { texte: "Pas seul · dites « Igor »", seul: false };
  }
  function inviteDesactiverTexte(prenom) {
    var p = typeof prenom === "string" ? prenom.trim().slice(0, 40) : "";
    return p ? "Seul le téléphone de " + p + " peut le désactiver." : "Seul le téléphone du propriétaire peut le désactiver.";
  }
  function inviteGarder(appareil) { return !!(appareil && INVITE_DOMAINES.indexOf(appareil.domaine) >= 0); }
  function invitePrenom(etat) {
    var p = etat && etat.proprietaire;
    if (p && typeof p === "object") p = p.prenom;
    return typeof p === "string" ? p : "";
  }
  var TOILE_INVITE_CSS = [
    // La pastille : un vrai bouton, en relief ; en mode invité, teintée d'ambre. La puce « seul » : sarcelle.
    // La matière (croquis 175, planche D) vient des pièces communes (toile-matiere.js).
    ".presence { display: flex; align-items: center; gap: 14px; margin-left: auto; }",
    ".presence .mode { display: inline-flex; align-items: center; gap: 12px; height: 56px; min-height: 56px; padding: 0 25px; border-radius: 28px; font-size: 22px; font-weight: 500; white-space: nowrap; " + MATIERE.pilule + " }",
    // Dessinée à 56 px comme au croquis 175, elle se touche sur 72.
    ".presence .mode { position: relative; } .presence .mode::after { content: ''; position: absolute; inset: -9px; }",
    ".presence .mode::before { content: ''; width: 10px; height: 10px; border-radius: 50%; background: var(--t-green); box-shadow: 0 0 0 5px rgba(var(--t-c-vert), .16); flex: none; }",
    ".presence .mode.invite { " + MATIERE.actif + " font-weight: 600; }",
    ".presence .mode.invite::before { background: var(--t-amber); box-shadow: 0 0 0 5px rgba(var(--t-c-ambre), .16); }",
    ".presence .seul { --c: var(--t-c-sarcelle); display: inline-flex; align-items: center; height: 52px; padding: 0 18px; border-radius: 26px; font: 600 19px var(--t-num); letter-spacing: 0.1em; text-transform: uppercase; white-space: nowrap; " + MATIERE.actif + " }",
    ".presence .seul.pas { " + MATIERE.puce + " }",
    ".presence .seul[hidden] { display: none; }",
    ".haut .statut[hidden] { display: none; } .haut .statut { margin-left: auto; } .haut .statut:not([hidden]) + .presence { margin-left: 0; }",
    // Les fenêtres du mode invité : la confirmation et l'explication (règle F : sortie en ressort, vitre derrière).
    // Elles flottent par-dessus l'écran : le verre flottant, dense.
    ".presence-boite { position: absolute; left: 60px; right: 60px; top: 520px; z-index: 180; border-radius: var(--t-r-carte); padding: 40px; display: flex; flex-direction: column; gap: 22px; " + MATIERE.flottant + " }",
    ".presence-boite h3 { margin: 0; font: 600 40px var(--t-font); display: flex; align-items: center; gap: 16px; } .presence-boite h3::before { content: ''; width: 18px; height: 18px; border-radius: 50%; background: var(--t-amber); flex: none; }",
    ".presence-boite p { margin: 0; font-size: 28px; line-height: 1.4; color: var(--t-dim); } .presence-boite p b { color: var(--t-fg); font-weight: 500; }",
    ".presence-boite .bt { display: flex; gap: 22px; justify-content: flex-end; margin-top: 12px; } .presence-boite .bt button { height: 96px; padding: 0 40px; border-radius: 48px; font-size: 30px; font-weight: 500; " + MATIERE.pilule + " }",
    ".presence-boite .bt .oui { " + MATIERE.principal + " font-weight: 600; }",
    ".presence-boite .err { color: var(--t-amber); font-size: 24px; } .presence-boite .err:empty { display: none; }",
    // En mode invité : le mur restreint à la place des écrans, une barre réduite (Accueil, Son, « Dites « Igor… » »).
    // La page défile sous la barre en s'effaçant (le fondu commun), sans arête.
    ".mur-invite { position: absolute; inset: 0; overflow-y: auto; padding: 40px 40px calc(var(--barre-h) + 24px); display: none; flex-direction: column; gap: 26px; " + toileFondu("104px", "var(--barre-h) - 8px") + " }",
    ":host([data-invite][data-mode=veille]) .mur-invite { display: flex; }",
    ":host([data-invite]) .ecrans { display: none !important; }",
    ":host([data-invite]) .barre > .gauche > button:not(.accueil):not(.son):not(.sourdine) { display: none !important; }",
    ".barre > .demande .invite-t { display: none; } :host([data-invite]) .barre > .demande:not(.sourd):not(.disc) > .lib { display: none; } :host([data-invite]) .barre > .demande:not(.sourd):not(.disc) .invite-t { display: inline; }",
    // Quand la page est plus haute que l'écran, elle défile : aucune carte ne s'écrase (la météo perdait ses heures).
    ".mur-invite > * { flex: none; }",
    ".mur-invite .entete { display: flex; align-items: center; gap: 16px; min-height: 64px; }",
    ".mur-invite .entete .oeil { width: 34px; height: 34px; } .mur-invite .entete .nom { font: 500 30px var(--t-num); letter-spacing: 0.28em; }",
    ".mur-invite .heure { font: 300 150px var(--t-num); line-height: 1; margin-top: 10px; } .mur-invite .date { color: var(--t-dim); font-size: 30px; margin-top: -6px; }",
    ".mur-invite .carte { padding: 26px 30px 30px; " + MATIERE.carte + " }",
    ".mur-invite .carte .t { font-size: 19px; margin-bottom: 20px; " + MATIERE.etiquette + " }",
    ".mur-invite .ciel { position: relative; overflow: hidden; min-height: 170px; display: flex; flex-wrap: wrap; align-items: center; gap: 14px 22px; padding: 22px 30px; }",
    ".mur-invite .ciel > :not(.baie) { position: relative; z-index: 1; text-shadow: 0 1px 10px rgba(0,0,0,0.5); }",
    ".mur-invite .ciel b { font: 300 84px var(--t-num); } .mur-invite .ciel .c { font-size: 28px; flex: 1; } .mur-invite .ciel .hs { display: flex; gap: 18px; flex-basis: 100%; justify-content: space-between; padding-top: 10px; " + MATIERE.filet + " } .mur-invite .ciel .hs div { text-align: center; font-size: 20px; } .mur-invite .ciel .hs svg { display: block; width: 30px; height: 30px; margin: 4px auto; } .mur-invite .ciel .hs b { font-size: 26px; display: block; }",
    ".mur-invite .grille { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }",
    ".mur-invite .grille button, .mur-invite .ligne button { height: 104px; border-radius: var(--t-r-bloc); font-size: 26px; font-weight: 500; padding: 0 12px; min-width: 0; " + MATIERE.bouton + " }",
    ".mur-invite .grille button.on { " + MATIERE.actif + " }",
    ".mur-invite .duo { display: grid; grid-template-columns: 1fr 1fr; gap: 26px; } .mur-invite .ligne { display: flex; gap: 18px; align-items: center; } .mur-invite .ligne button { flex: 1; }",
    ".mur-invite .temp { font: 300 64px var(--t-num); flex: 1; } .mur-invite .ligne .pm { flex: none; width: 84px; height: 84px; border-radius: 50%; font-size: 36px; }",
    ".mur-invite .vide { color: var(--t-mute); font-size: 24px; } .mur-invite [hidden] { display: none !important; }"
  ].join("\n");
  // `t` : la toile.
  function toilePresence(t) {
    var puces = [], etat = {}, boite = null, page = null, lecture = null, meteoA = 0;
    function fermerBoite() { if (!boite) return; var b = boite; boite = null; b.remove(); if (t.vitre) t.vitre.fermer(b); }
    function ouvrirBoite(ancre, remplir) {
      fermerBoite();
      if (t.fermerTout) t.fermerTout();
      boite = el("div", "presence-boite vitre-sort", t.r);
      boite.setAttribute("role", "dialog");
      remplir(boite);
      if (t.vitre) t.vitre.ouvrir(boite, { niveau: "fenetre", nets: [boite], fermer: fermerBoite });
    }
    function confirmer(ancre) {
      ouvrirBoite(ancre, function (b) {
        el("h3", "", b, "Passer en mode invité ?");
        el("p", "", b, "Le mur ne montrera plus que les lumières, les volets, la température, la musique et les ambiances. Igor ne répondra qu'à son nom et ne dira rien de personnel.");
        var p = el("p", "", b); el("b", "", p, inviteDesactiverTexte(invitePrenom(etat)).replace(/\.$/, "") + " : pas le mur.");
        var err = el("div", "err", b);
        var bt = el("div", "bt", b);
        var non = el("button", "", bt, "Annuler"); non.type = "button";
        var oui = el("button", "oui", bt, "Passer en mode invité"); oui.type = "button";
        non.addEventListener("click", fermerBoite);
        oui.addEventListener("click", function () {
          oui.disabled = true;
          t.poster(t.api + "/toile/invite", { actif: true }).then(function (x) { return !!(x && x.ok); }, function () { return false; }).then(function (ok) {
            oui.disabled = false;
            if (!ok) { err.textContent = "Le mode invité n'a pas pu être activé. Réessayez."; return; }
            fermerBoite();
            if (t.sonder) t.sonder();
          });
        });
      });
    }
    function expliquer(ancre) {
      ouvrirBoite(ancre, function (b) {
        el("h3", "", b, "Mode invité");
        el("p", "", b, "Le mur ne montre que les commandes de la maison, et Igor ne répond qu'à son nom.");
        var p = el("p", "", b); el("b", "", p, inviteDesactiverTexte(invitePrenom(etat)));
        var bt = el("div", "bt", b);
        var f = el("button", "oui", bt, "Compris"); f.type = "button";
        f.addEventListener("click", fermerBoite);
      });
    }
    function dessinerPuce(x) {
      var p = presencePuce(etat), s = presenceSeul(etat);
      x.mode.textContent = p.texte;
      x.mode.classList.toggle("invite", p.invite);
      x.mode.setAttribute("aria-label", p.invite ? "Mode invité : seul le téléphone du propriétaire peut le désactiver" : "Mode maison : passer en mode invité");
      x.seul.hidden = !s;
      if (s) { x.seul.textContent = s.texte; x.seul.classList.toggle("pas", !s.seul); }
    }
    // ----- le mur invité (G2a) -----
    function lireMeteo(zone) {
      meteoA = Date.now();
      t.demander_(t.api + "/toile/meteo?lieu=maison").then(function (x) { return x.ok ? x.json() : null; }).then(function (m) {
        var mt = m && m.meteo;
        zone.replaceChildren();
        if (!mt || !mt.maintenant) { zone.hidden = true; return; }
        zone.hidden = false;
        var code = mt.maintenant.code != null ? mt.maintenant.code : mt.maintenant.condition;
        meteoBaieMonter(zone, meteoDouxCiel(code, mt.maintenant.jour));
        el("b", "", zone, typeof mt.maintenant.temp === "number" ? Math.round(mt.maintenant.temp) + "°" : "–");
        el("span", "c", zone, typeof meteoMurCiel === "function" ? meteoMurCiel(mt.maintenant.code, mt.maintenant.jour) : "");
        var hs = el("div", "hs", zone);
        (Array.isArray(mt.heures) ? mt.heures : []).slice(0, 4).forEach(function (h) {
          var d = el("div", "", hs), dt = new Date(h.t);
          d.appendChild(document.createTextNode(isFinite(dt.getTime()) ? dt.getHours() + " h" : ""));
          meteoDouxSvg(meteoDouxCiel(h.code != null ? h.code : h.condition, h.jour), 30, d);
          el("b", "", d, typeof h.temp === "number" ? Math.round(h.temp) + "°" : "–");
        });
      }).catch(function () { zone.hidden = true; });
    }
    // Le bouton d'une lampe ou d'une enceinte change de matière quand la maison confirme (toile-mouvement.js).
    var etats = mouvementEtats();
    function agir(bouton, jeton) {
      if (!jeton) return;
      bouton.disabled = true;
      var etatN = el("span", "", null);
      piecesAgir(t.contexte(), jeton, bouton.parentNode, etatN, false).then(function () { bouton.disabled = false; setTimeout(lireMaison, 600); });
    }
    // Les jetons ne viennent qu'avec chaque pièce (GET /toile/maison/<pièce>) : la liste d'abord, puis chaque pièce.
    function lireMaison() {
      if (!page) return;
      var lire = function (u) { return t.demander_(t.api + u).then(function (x) { return x.ok ? x.json() : null; }, function () { return null; }); };
      Promise.all([lire("/toile/maison"), lire("/toile/accueil")]).then(function (l) {
        var ids = (l[0] && Array.isArray(l[0].pieces) ? l[0].pieces : []).filter(function (p) { return (p.appareils || []).some(inviteGarder); }).map(function (p) { return p.id; }).slice(0, 16);
        return Promise.all(ids.map(function (id) { return lire("/toile/maison/" + encodeURIComponent(id)); })).then(function (ps) { return { pieces: ps.filter(Boolean), accueil: l[1] }; });
      }).then(function (v) {
        if (!page) return;
        var apps = [];
        v.pieces.forEach(function (p) { (Array.isArray(p.appareils) ? p.appareils : []).forEach(function (a) { if (inviteGarder(a)) apps.push(a); }); });
        var par = function (d) { return apps.filter(function (a) { return a.domaine === d; }); };
        page.lum.replaceChildren();
        par("light").forEach(function (a) {
          var j = a.jetons || {}, b = el("button", a.etat === "on" ? "on" : "", page.lum, String(a.nom || "").slice(0, 30)); b.type = "button";
          b.disabled = !j.basculer;
          b.addEventListener("click", function () { agir(b, j.basculer); });
          etats.dessine(a.entite || a.nom, b, "on", a.etat === "on");
        });
        page.cLum.hidden = !par("light").length;
        page.vol.replaceChildren();
        var volets = par("cover"), ouvrir = volets.map(function (a) { return (a.jetons || {}).ouvrir; }).filter(Boolean), fermer = volets.map(function (a) { return (a.jetons || {}).fermer; }).filter(Boolean);
        [["Ouvrir", ouvrir], ["Fermer", fermer]].forEach(function (x) {
          var b = el("button", "", page.vol, x[0]); b.type = "button"; b.disabled = !x[1].length;
          b.addEventListener("click", function () { x[1].forEach(function (j) { agir(b, j); }); });
        });
        page.cVol.hidden = !volets.length;
        var clim = par("climate")[0];
        page.cTemp.hidden = !clim;
        page.temp.replaceChildren();
        if (clim) {
          var j = clim.jetons || {};
          el("span", "temp", page.temp, typeof clim.niveau === "number" ? clim.niveau + "°" : String(clim.etat || "–"));
          [["−", j.moins], ["+", j.plus]].forEach(function (x) { var b = el("button", "pm", page.temp, x[0]); b.type = "button"; b.disabled = !x[1]; b.addEventListener("click", function () { agir(b, x[1]); }); });
          page.tTemp.textContent = String(clim.nom || "Température").slice(0, 30);
        }
        page.mus.replaceChildren();
        par("media_player").forEach(function (a) {
          var j = a.jetons || {}, b = el("button", a.etat === "playing" ? "on" : "", page.mus, String(a.nom || "").slice(0, 30)); b.type = "button";
          b.disabled = !(j.lecture || j.basculer);
          b.addEventListener("click", function () { agir(b, j.lecture || j.basculer); });
          etats.dessine(a.entite || a.nom, b, "on", a.etat === "playing");
        });
        page.cMus.hidden = !par("media_player").length;
        page.amb.replaceChildren();
        par("scene").forEach(function (a) {
          var j = a.jetons || {}, b = el("button", "", page.amb, String(a.nom || "").slice(0, 30)); b.type = "button";
          var k = j.activer || j.demarrer || j.basculer; b.disabled = !k;
          b.addEventListener("click", function () { agir(b, k); });
        });
        var tout = v.accueil && v.accueil.allumes && v.accueil.allumes.jeton;
        if (tout) { var te = el("button", "", page.amb, "Tout éteindre"); te.type = "button"; te.addEventListener("click", function () { agir(te, tout); }); }
        page.cAmb.hidden = !par("scene").length && !tout;
        page.vide.hidden = apps.length > 0;
      }).catch(function () {});
    }
    function construirePage() {
      etats.oublier();
      page = el("div", "mur-invite", null);
      var avant = t.barre && t.barre.el;
      t.r.insertBefore(page, avant || null);
      var ent = el("div", "entete", page); toileOeil(ent, false); el("span", "nom", ent, "IGOR");
      api.puce(ent);
      page.heure = el("div", "heure", page); page.date = el("div", "date", page);
      page.ciel = el("div", "carte ciel", page); page.ciel.hidden = true;
      function carte(parent, titre, cls) { var c = el("div", "carte", parent); var tt = el("div", "t", c, titre); c.t = tt; c.corps = el("div", cls, c); return c; }
      page.cLum = carte(page, "Lumières", "grille"); page.lum = page.cLum.corps;
      var duo = el("div", "duo", page);
      page.cVol = carte(duo, "Volets", "ligne"); page.vol = page.cVol.corps;
      page.cTemp = carte(duo, "Température", "ligne"); page.temp = page.cTemp.corps; page.tTemp = page.cTemp.t;
      page.cMus = carte(page, "Musique", "grille"); page.mus = page.cMus.corps;
      page.cAmb = carte(page, "Ambiances", "grille"); page.amb = page.cAmb.corps;
      page.vide = el("div", "vide", page, "Les commandes de la maison arrivent…");
    }
    function heure() {
      if (!page) return;
      var d = new Date();
      page.heure.textContent = String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
      var J = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"], M = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
      page.date.textContent = J[d.getDay()] + " " + d.getDate() + " " + M[d.getMonth()];
    }
    function montrerPage() {
      if (!page) construirePage();
      heure(); lireMaison();
      if (Date.now() - meteoA > 600000) lireMeteo(page.ciel);
      if (!lecture) lecture = setInterval(function () { heure(); lireMaison(); if (Date.now() - meteoA > 600000) lireMeteo(page.ciel); }, 20000);
    }
    function cacherPage() { if (lecture) { clearInterval(lecture); lecture = null; } }
    var api = {
      // Une pastille (et la puce « seul ») dans `parent` (l'en-tête du haut, de l'accueil, du mur invité).
      puce: function (parent) {
        var c = el("div", "presence", parent);
        var x = { seul: el("span", "seul", c), mode: el("button", "mode", c) };
        x.mode.type = "button"; x.seul.hidden = true;
        x.mode.addEventListener("click", function (e) { e.stopPropagation(); if (presencePuce(etat).invite) expliquer(x.mode); else confirmer(x.mode); });
        puces.push(x);
        dessinerPuce(x);
        return c;
      },
      appliquer: function (e) {
        etat = e && typeof e === "object" ? e : {};
        var invite = presencePuce(etat).invite;
        if (invite) t.dataset.invite = ""; else delete t.dataset.invite;
        var it = t.barre && t.barre.demande && t.barre.demande.querySelector(".invite-t");
        if (it) it.textContent = invite ? "Dites « Igor… »" : "";
        puces.forEach(dessinerPuce);
        if (invite && t.mode === "veille") montrerPage(); else cacherPage();
        if (invite && boite && boite.querySelector(".oui") && /Passer/.test(boite.textContent)) fermerBoite();
      },
      // Le mode du mur a changé (montrerMode) : la page invitée suit la veille.
      rafraichir: function () { if (presencePuce(etat).invite && t.mode === "veille") montrerPage(); else cacherPage(); },
      oublier: function () { fermerBoite(); cacherPage(); }
    };
    return api;
  }
