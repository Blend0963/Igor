  // ----- l'Explorer du mur : les fiches (croquis 127, planches 2, 4 et 5) -----
  // La fiche d'un arrêt (les passages par ligne et par direction, les perturbations, les correspondances, l'avis
  // « en partant maintenant… », « Épingler sur l'accueil », « Itinéraire »), celle d'un lieu (ouvert ou fermé, les
  // horaires de la semaine, le temps depuis la maison à pied, en transports et à vélo, « Y aller en transports »,
  // « Envoyer au téléphone », « Garder ») et l'itinéraire en transports depuis la maison, SANS guidage (la frise
  // des étapes, leur liste, les autres trajets, « Envoyer au téléphone », « Effacer le trajet »). Tout texte
  // d'igor-geo par textContent. La croix d'une fiche REVIENT d'un niveau (ctx.fermer, la pile de toile-explorer.js) ;
  // toucher son en-tête la replie pour voir la carte (ctx.replier). Le trajet tracé reste jusqu'à « Effacer le trajet ».
  // Ce qui reste sur le mur, et rien qu'à lui (localStorage du kiosque) : l'arrêt épinglé, les lieux gardés.
  var EX_EPINGLE = "igor.mur.arret", EX_GARDES = "igor.mur.lieux", EX_GARDES_MAX = 20;
  var EX_JOURS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
  var EXPLORER_FICHES_CSS = [
    ".explorer .feuille { background: #1b1a18; border: 1px solid var(--t-line); border-radius: 26px; padding: 22px 26px 24px; max-height: 1080px; overflow-y: auto; }",
    ".explorer .feuille .fiche { display: flex; flex-direction: column; gap: 16px; }",
    ".explorer .feuille .tete { display: flex; align-items: flex-start; gap: 18px; }",
    ".explorer .feuille .tete .ic { flex: none; width: 72px; height: 72px; border-radius: 20px; display: grid; place-items: center; background: var(--t-blue); color: #131211; font-size: 30px; font-weight: 600; font-family: var(--t-num); }",
    ".explorer .feuille .tete .ic.lieu { background: var(--t-amber); }",
    ".explorer .feuille .tete .tx { flex: 1; min-width: 0; } .explorer .feuille .tete .n { font-size: 40px; line-height: 1.1; } .explorer .feuille .tete .s { color: var(--t-dim); font-size: 24px; margin-top: 4px; }",
    ".explorer .feuille .tete .x { flex: none; width: 88px; height: 88px; border-radius: 50%; font-size: 44px; line-height: 1; background: var(--t-card2); color: var(--t-fg); }",
    ".explorer .feuille .sec { color: var(--t-dim); font-size: 21px; letter-spacing: 0.06em; text-transform: uppercase; display: flex; justify-content: space-between; }",
    ".explorer .feuille .alerte { border: 1px solid var(--t-amber); background: rgba(226,169,74,0.12); color: var(--t-fg); border-radius: 16px; padding: 12px 16px; font-size: 23px; }",
    ".explorer .pastille { display: inline-grid; place-items: center; min-width: 52px; height: 44px; padding: 0 10px; border-radius: 22px; font-style: normal; font-weight: 600; font-size: 22px; font-family: var(--t-num); white-space: nowrap; }",
    ".explorer .departs { display: flex; flex-direction: column; } .explorer .departs .ent, .explorer .departs .d { display: grid; grid-template-columns: 110px 1fr 150px 90px; align-items: center; gap: 12px; min-height: 64px; border-bottom: 1px solid var(--t-line); }",
    ".explorer .departs .ent { min-height: 30px; color: var(--t-mute); font-size: 19px; border: 0; } .explorer .departs .ent span:nth-child(3), .explorer .departs .ent span:nth-child(4) { text-align: right; }",
    ".explorer .departs .dir { font-size: 27px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .explorer .departs .dir small { color: var(--t-amber); font-size: 20px; margin-left: 8px; }",
    ".explorer .departs .pro { text-align: right; font-family: var(--t-num); font-size: 40px; color: var(--t-amber); } .explorer .departs .pro small { font-size: 20px; color: var(--t-dim); margin-left: 4px; }",
    ".explorer .departs .sui { text-align: right; font-family: var(--t-num); font-size: 28px; color: var(--t-dim); }",
    ".explorer .corresp { display: flex; gap: 12px; flex-wrap: wrap; } .explorer .corresp button { height: 72px; padding: 0 20px; font-size: 23px; border-radius: 36px; background: var(--t-card2); color: var(--t-fg); }",
    ".explorer .conseil { display: flex; gap: 14px; align-items: center; font-size: 25px; background: var(--t-card2); border-radius: 18px; padding: 14px 18px; }",
    ".explorer .actions { display: flex; gap: 14px; } .explorer .actions button { flex: 1; height: 96px; font-size: 27px; border-radius: 22px; background: var(--t-card2); color: var(--t-fg); }",
    ".explorer .actions button.prem { background: var(--t-blue); color: #131211; font-weight: 600; } .explorer .actions button.on { background: var(--t-green); color: #131211; } .explorer .actions button.eff { flex: 0 1 auto; padding: 0 28px; color: var(--t-amber); }",
    ".explorer .actions.second button { height: 84px; font-size: 24px; }",
    ".explorer .puces { display: flex; gap: 10px; flex-wrap: wrap; } .explorer .puces span { border: 1px solid var(--t-line); border-radius: 22px; padding: 8px 16px; font-size: 22px; color: var(--t-dim); } .explorer .puces span.ouvert { color: var(--t-green); border-color: var(--t-green); } .explorer .puces span.ferme { color: var(--t-mute); }",
    ".explorer .semaine { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; } .explorer .semaine div { background: var(--t-card2); border-radius: 14px; padding: 10px 4px; text-align: center; font-size: 19px; color: var(--t-dim); min-height: 76px; } .explorer .semaine div b { display: block; font-weight: 500; font-size: 20px; color: var(--t-fg); margin-top: 4px; font-family: var(--t-num); }",
    ".explorer .semaine div.auj { outline: 3px solid var(--t-blue); color: var(--t-fg); }",
    ".explorer .depuis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; } .explorer .depuis div { background: var(--t-card2); border-radius: 18px; padding: 14px 18px; font-size: 21px; color: var(--t-dim); } .explorer .depuis div b { display: block; font-family: var(--t-num); font-weight: 400; font-size: 46px; color: var(--t-fg); } .explorer .depuis div b small { font-size: 22px; color: var(--t-dim); margin-left: 4px; }",
    ".explorer .heures { display: flex; align-items: baseline; justify-content: space-between; font-family: var(--t-num); font-size: 48px; } .explorer .heures small { font-size: 24px; color: var(--t-dim); font-family: var(--t-font); }",
    ".explorer .frise { display: flex; gap: 6px; height: 48px; align-items: stretch; } .explorer .frise i { display: grid; place-items: center; border-radius: 12px; font-style: normal; font-size: 20px; font-weight: 600; min-width: 34px; overflow: hidden; white-space: nowrap; }",
    ".explorer .frise i.marche { background: repeating-linear-gradient(90deg, var(--t-dim) 0 8px, transparent 8px 16px); background-size: 16px 6px; background-repeat: repeat-x; background-position: center; color: var(--t-fg); }",
    ".explorer .etapes { display: flex; flex-direction: column; } .explorer .etapes .e { display: grid; grid-template-columns: 34px 1fr auto; gap: 14px; padding: 8px 0; align-items: start; }",
    ".explorer .etapes .e .pt { width: 26px; height: 26px; border-radius: 50%; border: 5px solid var(--t-fg); margin-top: 6px; } .explorer .etapes .e .n { font-size: 27px; } .explorer .etapes .e .s { color: var(--t-dim); font-size: 21px; } .explorer .etapes .e .h { font-family: var(--t-num); font-size: 26px; }",
    ".explorer .autres { display: flex; gap: 12px; flex-wrap: wrap; } .explorer .autres button { height: 72px; padding: 0 20px; font-size: 23px; border-radius: 36px; background: var(--t-card2); color: var(--t-fg); display: inline-flex; gap: 8px; align-items: center; } .explorer .autres button.on { outline: 3px solid var(--t-blue); }",
    ".explorer .sansguide { color: var(--t-mute); font-size: 21px; }",
    ".explorer .feuille .etat { color: var(--t-dim); font-size: 22px; min-height: 26px; }"
  ].join("\n");
  // « 9 », « 18:30 » : une heure de la semaine des horaires (minutes depuis minuit, peut passer minuit).
  function exHeureCourte(min) { min = ((min % 1440) + 1440) % 1440; var h = Math.floor(min / 60), m = min % 60; return m ? h + ":" + pad(m) : String(h); }
  function exLire(cle, defaut) { try { var v = JSON.parse(localStorage.getItem(cle) || "null"); return v == null ? defaut : v; } catch (e) { return defaut; } }
  function exEcrire(cle, v) { try { if (v == null) localStorage.removeItem(cle); else localStorage.setItem(cle, JSON.stringify(v)); } catch (e) { /* navigation privée */ } }
  // L'arrêt épinglé sur l'accueil (lu par toile-accueil.js) : un nom et une position publics, rien de la maison.
  function exArretEpingle() {
    var a = exLire(EX_EPINGLE, null);
    return a && typeof a.nom === "string" && isFinite(a.lat) && isFinite(a.lon) ? { name: a.nom.slice(0, 60), lat: Number(a.lat), lon: Number(a.lon) } : null;
  }
  function exLieuxGardes() {
    var l = exLire(EX_GARDES, []);
    return (Array.isArray(l) ? l : []).filter(function (p) { return p && typeof p.name === "string" && isFinite(p.lat) && isFinite(p.lon); }).slice(0, EX_GARDES_MAX);
  }
  function exGarde(p) { return exLieuxGardes().some(function (q) { return Math.abs(q.lat - p.lat) < 1e-4 && Math.abs(q.lon - p.lon) < 1e-4; }); }
  function exGarder(p, oui) {
    var l = exLieuxGardes().filter(function (q) { return !(Math.abs(q.lat - p.lat) < 1e-4 && Math.abs(q.lon - p.lon) < 1e-4); });
    if (oui) l.unshift({ name: String(p.name).slice(0, 60), lat: p.lat, lon: p.lon, sub: String(p.sub || p.kind || "").slice(0, 30) });
    exEcrire(EX_GARDES, l.slice(0, EX_GARDES_MAX));
  }
  // L'en-tête d'une fiche : touché (hors de sa croix), il replie la fiche pour voir la carte. La croix revient
  // d'un niveau : « ‹ » quand une feuille attend dessous, « × » quand elle ferme tout.
  function exTete(f, ic, nom, sous, fermer, ctx) {
    var t = el("div", "tete", f);
    el("div", "ic" + (ic === "lieu" ? " lieu" : ""), t, ic === "lieu" ? "●" : ic === "trajet" ? "→" : "M");
    var tx = el("div", "tx", t);
    el("div", "n", tx, nom);
    var s = el("div", "s", tx, sous || "");
    var dessous = !!(ctx && ctx.profondeur && ctx.profondeur() > 1);
    var x = el("button", "x", t, dessous ? "‹" : "×"); x.type = "button"; x.setAttribute("aria-label", dessous ? "Revenir à la feuille précédente" : "Fermer");
    x.addEventListener("click", function (e) { e.stopPropagation(); fermer(); });
    t.addEventListener("click", function () { if (ctx && ctx.replier) ctx.replier(); });
    return s;
  }
  function exBouton(parent, texte, cls, f) {
    var b = el("button", cls || "", parent, texte); b.type = "button";
    b.addEventListener("click", function () { f(b); });
    return b;
  }
  function exEnvoyer(parent, ctx, p, nom, etat) {
    if (!ctx.envoiPermis()) return null;
    return exBouton(parent, "Envoyer au téléphone", "", function (b) {
      b.disabled = true;
      ctx.envoyer({ lat: p.lat, lon: p.lon, nom: String(nom || p.name).slice(0, 60) }).then(function (t) { etat.textContent = t; b.disabled = false; });
    });
  }

  // ---- la fiche d'un arrêt ----
  function exFicheArret(f, p, ctx) {
    var m = ctx.maison(), d = m ? exDistance(m, p) : null, marche = d != null ? exMinutes(d, EX_PAS_MARCHE) : null;
    var actif = true;
    exTete(f, "arret", p.name, ["Arrêt", d != null ? marche + " min à pied de la maison" : ""].filter(Boolean).join(" · "), function () { actif = false; ctx.fermer(); }, ctx);
    var sec = el("div", "sec", f); el("span", "", sec, "Prochains passages"); var maj = el("span", "", sec, "");
    var alertes = el("div", "", f);
    var liste = el("div", "departs", f);
    el("div", "vide", liste, "Recherche des passages…");
    var cTitre = el("div", "sec", f, "Correspondances ici"); cTitre.hidden = true;
    var corresp = el("div", "corresp", f);
    var conseil = el("div", "conseil", f); conseil.hidden = true;
    toileOeil(conseil); var conseilTx = el("span", "", conseil);
    var actions = el("div", "actions", f);
    var epingle = exBouton(actions, "", "prem", function () {
      var a = exArretEpingle(), deja = a && exNom(a.name) === exNom(p.name);
      exEcrire(EX_EPINGLE, deja ? null : { nom: p.name, lat: p.lat, lon: p.lon });
      dessinerEpingle();
      if (ctx.epingleChange) ctx.epingleChange();
    });
    function dessinerEpingle() {
      var a = exArretEpingle(), oui = !!(a && exNom(a.name) === exNom(p.name));
      epingle.textContent = oui ? "Épinglé sur l'accueil ✓" : "Épingler sur l'accueil";
      epingle.classList.toggle("on", oui);
    }
    dessinerEpingle();
    exBouton(actions, "Itinéraire", "", function () { actif = false; ctx.itineraire(p); });
    function lire() {
      if (!actif || !f.isConnected) return;
      // L'Explorer quitté (Accueil) : la fiche attend, sans rien demander ; elle reprend au retour.
      if (ctx.visible && !ctx.visible()) { setTimeout(lire, 5000); return; }
      ctx.geo.passages(p).then(function (r) {
        if (!actif || !f.isConnected) return;
        liste.replaceChildren(); alertes.replaceChildren();
        if (!r || r.enabled === false) { el("div", "vide", liste, r && r.enabled === false ? "Pas de passages en temps réel pour cet arrêt." : "Les passages ne répondent pas."); return; }
        maj.textContent = (r.ok === false ? "indisponibles · " : "temps réel · ") + "mis à jour à " + hhmm(new Date());
        (Array.isArray(r.disruptions) ? r.disruptions : []).slice(0, 3).forEach(function (t) { el("div", "alerte", alertes, "⚠ " + exTexte(t, 240)); });
        var groupes = exGrouper(r.departures);
        if (!groupes.length) { el("div", "vide", liste, r.ok === false ? "Départs indisponibles pour l'instant." : "Pas de départ dans les deux heures."); conseil.hidden = true; return; }
        var ent = el("div", "ent", liste); ["ligne", "direction", "prochain", "suivant"].forEach(function (t) { el("span", "", ent, t); });
        groupes.slice(0, 10).forEach(function (g) {
          var l = el("div", "d", liste);
          var c = el("span", "", l); exPastille(c, g.mode, g.ligne, g.couleur, g.texte);
          var dir = el("span", "dir", l, g.direction || g.mode);
          if (g.retard) el("small", "", dir, "+" + g.retard + " min");
          var pro = el("span", "pro", l);
          if (g.mins[0] <= 0) pro.textContent = "à quai"; else { pro.textContent = String(g.mins[0]); el("small", "", pro, "min"); }
          el("span", "sui", l, g.mins[1] != null ? String(g.mins[1]) : "—");
        });
        var c = exConseil(groupes, marche);
        conseil.hidden = !c; conseilTx.textContent = c;
      });
      setTimeout(lire, 30000);
    }
    lire();
    // Les correspondances : les autres arrêts à moins de 300 m (un toucher, leur fiche).
    ctx.geo.autour({ lat: p.lat, lon: p.lon }, 300, ARRETS_MUR, 12).then(function (l) {
      var autres = l.filter(function (q) { return q.d > 15 && exNom(q.name) !== exNom(p.name); });
      var vus = {};
      autres = autres.filter(function (q) { var k = exNom(q.name); if (vus[k]) return false; vus[k] = 1; return true; }).slice(0, 4);
      cTitre.hidden = !autres.length;
      autres.forEach(function (q) { exBouton(corresp, q.name + " · " + exMetres(q.d), "", function () { actif = false; ctx.arret(q); }); });
    });
    ctx.carte.aller(p, 16);
  }

  // ---- la fiche d'un lieu ----
  function exFicheLieu(f, p, ctx) {
    var m = ctx.maison(), d = m ? exDistance(m, p) : null;
    var sous = exTete(f, "lieu", p.name, [p.sub || p.kind || "", p.address || ""].filter(Boolean).join(" · "), function () { ctx.fermer(); }, ctx);
    var puces = el("div", "puces", f);
    var pOuvert = el("span", "", puces); pOuvert.hidden = true;
    if (m) el("span", "", puces, "Maison · " + exCap(m, p) + " · " + exMetres(d));
    var hTitre = el("div", "sec", f, "Horaires"); hTitre.hidden = true;
    var semaine = el("div", "semaine", f); semaine.hidden = true;
    el("div", "sec", f, "Depuis la maison");
    var depuis = el("div", "depuis", f);
    function tuile(titre, val, sousTx) { var t = el("div", "", depuis, titre); var b = el("b", "", t, val); if (sousTx) el("small", "", b, sousTx); var s = el("div", "", t, ""); return { b: b, s: s }; }
    var aPied = tuile("À pied", m ? "≈ " + exMinutes(d, EX_PAS_MARCHE) : "—", "min");
    aPied.s.textContent = m ? exMetres(d) : "";
    var tc = tuile("En transports", "…", "");
    var velo = tuile("À vélo", m ? "≈ " + exMinutes(d, EX_PAS_VELO) : "—", "min");
    velo.s.textContent = m ? exMetres(d) : "";
    var actions = el("div", "actions", f);
    exBouton(actions, "Y aller en transports", "prem", function () { ctx.itineraire(p); });
    var second = el("div", "actions second", f);
    var etat = el("div", "etat", f);
    exEnvoyer(second, ctx, p, p.name, etat);
    var garder = exBouton(second, "", "", function () { exGarder(p, !exGarde(p)); dessinerGarde(); });
    function dessinerGarde() { var oui = exGarde(p); garder.textContent = oui ? "Gardé ✓" : "Garder"; garder.classList.toggle("on", oui); }
    dessinerGarde();
    // Les horaires d'OpenStreetMap : l'état et la semaine, aujourd'hui mis en avant.
    ctx.geo.fiche(p).then(function (t) {
      if (!f.isConnected || !t) return;
      if (t.rue && !p.address) sous.textContent = [p.sub || p.kind || t.sub || "", t.rue].filter(Boolean).join(" · ");
      var st = t.oh ? gpsOpenState(t.oh) : null, sem = t.oh ? gpsOhParse(t.oh) : null;
      if (st) { pOuvert.hidden = false; pOuvert.textContent = st.text; pOuvert.className = st.open ? "ouvert" : "ferme"; }
      if (sem) {
        hTitre.hidden = false; semaine.hidden = false;
        var auj = (new Date().getDay() + 6) % 7;
        sem.forEach(function (plages, i) {
          var j = el("div", i === auj ? "auj" : "", semaine, EX_JOURS[i]);
          el("b", "", j, plages.length ? plages.map(function (s) { return exHeureCourte(s[0]) + "-" + exHeureCourte(s[1]); }).slice(0, 2).join(" ") : "fermé");
        });
      }
    });
    if (m) ctx.geo.transports(m, p).then(function (r) {
      if (!f.isConnected) return;
      if (!r.ok) { tc.b.textContent = "—"; tc.s.textContent = "indisponible"; return; }
      var o = r.routes[0], min = Math.round((o.trip_s || o.duration || 0) / 60);
      tc.b.textContent = String(min); el("small", "", tc.b, "min");
      tc.s.textContent = (o.lines || []).map(function (l) { return l.line || l.kind; }).filter(Boolean).slice(0, 3).join(" + ") || "à pied";
    });
    else { tc.b.textContent = "—"; }
    ctx.carte.aller(p);
  }

  // ---- l'itinéraire en transports depuis la maison (sans guidage) ----
  function exItineraire(f, p, ctx) {
    var m = ctx.maison();
    exTete(f, "trajet", "Maison → " + p.name, "En transports, en partant maintenant", function () { ctx.fermer(); }, ctx);
    var corps = el("div", "", f);
    corps.style.cssText = "display:flex;flex-direction:column;gap:16px";
    el("div", "vide", corps, "Calcul du trajet…");
    var bas = el("div", "actions", f), etat = el("div", "etat", f);
    exEnvoyer(bas, ctx, p, p.name, etat);
    // Le trajet reste sur la carte (et sa pastille) tant qu'on ne touche pas ce bouton, même fiche fermée.
    var effacer = exBouton(bas, "Effacer le trajet", "eff", function () { ctx.effacerTrajet(); ctx.fermer(); });
    effacer.hidden = !ctx.trajetDe(p);
    el("div", "sansguide", f, "Pas de guidage sur le mur : le téléphone vous guide. Le trajet reste sur la carte jusqu'à « Effacer le trajet ».");
    if (!m) { corps.replaceChildren(); el("div", "vide", corps, "La position de la maison n'est pas connue."); return; }
    ctx.geo.transports(m, p).then(function (r) {
      if (!f.isConnected) return;
      corps.replaceChildren();
      if (!r.ok) { el("div", "vide", corps, r.error || "Pas de transports en commun pour ce trajet."); return; }
      // Le trajet déjà choisi pour ce lieu (fiche rouverte) reste le même.
      var garde = ctx.trajetDe(p), choisi = garde && garde.choisi < r.routes.length ? garde.choisi : 0;
      function dessiner() {
        corps.replaceChildren();
        var o = r.routes[choisi], min = Math.round((o.trip_s || o.duration || 0) / 60);
        var h = el("div", "heures", corps); el("span", "", h, (o.dep || "") + " → " + (o.arr || "")); el("span", "", h, min + " min");
        var tr = (o.transfers || 0);
        el("div", "vide", corps, [typeof o.walk_min === "number" ? o.walk_min + " min de marche" : "", tr ? tr + " correspondance" + (tr > 1 ? "s" : "") : "sans correspondance"].filter(Boolean).join(" · "));
        // La frise : chaque étape à proportion de sa durée, la marche en pointillés.
        var legs = Array.isArray(o.legs) ? o.legs : [], total = legs.reduce(function (a, l) { return a + Math.max(60, l.duration || 0); }, 0) || 1;
        var frise = el("div", "frise", corps);
        legs.forEach(function (l) {
          var i = el("i", l.mode === "pedestrian" ? "marche" : "", frise, l.mode === "pedestrian" ? Math.max(1, Math.round((l.duration || 0) / 60)) + "′" : (l.line || l.kind || ""));
          i.style.flex = String(Math.max(60, l.duration || 0) / total);
          if (l.mode !== "pedestrian") { i.style.background = /^#[0-9a-f]{6}$/i.test(l.color || "") ? l.color : "#6e8494"; i.style.color = /^#[0-9a-f]{6}$/i.test(l.text_color || "") ? l.text_color : "#fff"; }
        });
        // La liste des étapes : d'où, quelle ligne, quelle direction, quel quai, combien d'arrêts.
        var et = el("div", "etapes", corps);
        legs.forEach(function (l) {
          var e = el("div", "e", et), pt = el("span", "pt", e);
          if (l.mode !== "pedestrian" && /^#[0-9a-f]{6}$/i.test(l.color || "")) pt.style.borderColor = l.color;
          var tx = el("div", "", e);
          var de = l.departure && l.departure.name || l.from || (l === legs[0] ? "Maison" : "");
          el("div", "n", tx, exTexte(de, 60) || (l.mode === "pedestrian" ? "À pied" : "Départ"));
          var det = l.mode === "pedestrian"
            ? "À pied · " + Math.max(1, Math.round((l.duration || 0) / 60)) + " min" + (l.distance ? " · " + exMetres(l.distance) : "")
            : [((l.kind || "") + " " + (l.line || "")).trim(), l.headsign ? "direction " + exTexte(l.headsign, 40) : "", l.departure && l.departure.platform ? "quai " + exTexte(String(l.departure.platform), 10) : "", typeof l.stops === "number" ? (l.stops + 1) + " arrêts" : ""].filter(Boolean).join(" · ");
          el("div", "s", tx, det);
          el("span", "h", e, exTexte(l.dep || (l.departure && l.departure.hhmm) || "", 5));
        });
        var fin = el("div", "e", et); el("span", "pt", fin); var ftx = el("div", "", fin); el("div", "n", ftx, p.name); el("span", "h", fin, exTexte(o.arr || "", 5));
        // Les autres trajets possibles.
        if (r.routes.length > 1) {
          el("div", "sec", corps, "Autres trajets");
          var au = el("div", "autres", corps);
          r.routes.forEach(function (x, i) {
            var b = exBouton(au, Math.round((x.trip_s || x.duration || 0) / 60) + " min · " + ((x.lines || []).map(function (l) { return l.line || l.kind; }).filter(Boolean).slice(0, 3).join(" + ") || "à pied"), i === choisi ? "on" : "", function () { choisi = i; dessiner(); });
            b.setAttribute("aria-pressed", i === choisi ? "true" : "false");
          });
        }
        ctx.tracerTrajet(p, o, choisi, min);
        effacer.hidden = false;
      }
      dessiner();
    });
  }
