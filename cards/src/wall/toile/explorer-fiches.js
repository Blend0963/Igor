  // ----- l'Explorer du mur : les fiches (croquis 127, planches 2, 4 et 5) -----
  // La fiche d'un arrêt (les passages par ligne et par direction — une ligne touchée est mise en avant avec ses
  // prochains départs —, les perturbations, entières au toucher, les correspondances, l'avis « en partant
  // maintenant… », « Épingler sur l'accueil », « Itinéraire »), celle d'un lieu (ouvert ou fermé, les horaires de
  // la semaine, l'avis d'Igor, les prix d'une station-service, le temps depuis la maison à pied, en transports et à
  // vélo, « Itinéraire », « Envoyer au téléphone », « Garder ») et l'itinéraire depuis la maison en quatre modes
  // (voiture avec le trafic, transports, à pied, vélo : un toucher sur un mode montre son tracé), SANS guidage (pour
  // les transports, la frise des étapes, leur liste, les autres trajets), « Envoyer au téléphone » (l'ordre
  // « destination », avec le mode choisi), « Effacer le trajet ». Tout texte
  // d'igor-geo par textContent. La croix d'une fiche REVIENT d'un niveau (ctx.fermer, la pile de toile-explorer.js) ;
  // toucher son en-tête la replie pour voir la carte (ctx.replier). Le trajet tracé reste jusqu'à « Effacer le trajet ».
  // Ce qui reste sur le mur, et rien qu'à lui (localStorage du kiosque) : l'arrêt épinglé, les lieux gardés.
  var EX_EPINGLE = "igor.mur.arret", EX_GARDES = "igor.mur.lieux", EX_GARDES_MAX = 20;
  var EX_JOURS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
  var EXPLORER_FICHES_CSS = [
    ".explorer .feuille { " + MATIERE.flottantDense + " border-radius: var(--t-r-bloc); padding: 22px 26px 24px; max-height: 900px; overflow-y: auto; }",
    // Les boutons d'un itinéraire restent sous le doigt quand la fiche, longue, défile.
    ".explorer .feuille .actions.colle { position: sticky; bottom: -24px; background: var(--t-card); background: linear-gradient(to bottom, transparent, color-mix(in srgb, var(--t-card), var(--t-card2)) 28px); padding: 28px 0 24px; margin-top: -16px; margin-bottom: -24px; z-index: 1; pointer-events: none; } .explorer .feuille .actions.colle > * { pointer-events: auto; }",
    ".explorer .feuille .fiche { display: flex; flex-direction: column; gap: 16px; }",
    ".explorer .feuille .tete { display: flex; align-items: flex-start; gap: 18px; }",
    ".explorer .feuille .tete .ic { flex: none; width: 72px; height: 72px; border-radius: 20px; display: grid; place-items: center; background: var(--t-blue); color: var(--t-choisi-fg); font-size: 38px; }",
    ".explorer .feuille .tete .ic.lieu { background: var(--t-amber); }",
    ".explorer .feuille .tete .tx { flex: 1; min-width: 0; } .explorer .feuille .tete .n { font-size: 40px; line-height: 1.1; } .explorer .feuille .tete .s { color: var(--t-dim); font-size: 24px; margin-top: 4px; }",
    ".explorer .feuille .tete .x { flex: none; width: 88px; height: 88px; border-radius: 50%; display: grid; place-items: center; padding: 0; font-size: 34px; " + MATIERE.rond + " }",
    ".explorer .feuille .sec { font-size: 19px; " + MATIERE.etiquette + " display: flex; justify-content: space-between; gap: 12px; }",
    ".explorer .feuille .alertes { display: flex; flex-direction: column; gap: 8px; }",
    ".explorer .feuille .alerte { " + MATIERE.actif + " color: var(--t-fg); border-radius: 16px; padding: 12px 16px; font-size: 23px; }",
    ".explorer .pastille { display: inline-grid; place-items: center; min-width: 52px; height: 44px; padding: 0 10px; border-radius: 22px; font-style: normal; font-weight: 600; font-size: 22px; font-family: var(--t-num); white-space: nowrap; }",
    ".explorer .departs { display: flex; flex-direction: column; } .explorer .departs .ent, .explorer .departs .d { display: grid; grid-template-columns: 110px 1fr 150px 90px; align-items: center; gap: 12px; min-height: 64px; border-bottom: 1px solid var(--t-line); }",
    ".explorer .departs .ent { min-height: 30px; color: var(--t-mute); font-size: 19px; border: 0; } .explorer .departs .ent span:nth-child(3), .explorer .departs .ent span:nth-child(4) { text-align: right; }",
    ".explorer .departs .dir { font-size: 27px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .explorer .departs .dir small { color: var(--t-amber); font-size: 20px; margin-left: 8px; }",
    ".explorer .departs .pro { text-align: right; font-family: var(--t-num); font-size: 40px; color: var(--t-amber); } .explorer .departs .pro small { font-size: 20px; color: var(--t-dim); margin-left: 4px; }",
    ".explorer .departs .sui { text-align: right; font-family: var(--t-num); font-size: 28px; color: var(--t-dim); }",
    ".explorer .corresp { display: flex; gap: 12px; flex-wrap: wrap; } .explorer .corresp button { height: 72px; padding: 0 20px; font-size: 23px; border-radius: 36px; " + MATIERE.pilule + " }",
    ".explorer .conseil { display: flex; gap: 14px; align-items: center; font-size: 25px; " + MATIERE.creux + " border-radius: 18px; padding: 14px 18px; }",
    ".explorer .actions { display: flex; gap: 14px; } .explorer .actions button { flex: 1; height: 96px; font-size: 27px; font-weight: 500; border-radius: var(--t-r-bloc); " + MATIERE.bouton + " }",
    ".explorer .actions button.prem { " + MATIERE.principal + " font-weight: 600; } .explorer .actions button.on { --c: var(--t-c-vert); " + MATIERE.actif + " } .explorer .actions button.eff { flex: 0 1 auto; padding: 0 28px; color: var(--t-amber); }",
    ".explorer .actions.second button { height: 84px; font-size: 24px; }",
    ".explorer .puces { display: flex; gap: 10px; flex-wrap: wrap; } .explorer .puces span { " + MATIERE.puce + " border-radius: 22px; padding: 8px 16px; font-size: 22px; } .explorer .puces span.ouvert { --c: var(--t-c-vert); " + MATIERE.actif + " } .explorer .puces span.ferme { color: var(--t-mute); }",
    ".explorer .semaine { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; } .explorer .semaine div { " + MATIERE.creux + " border-radius: 14px; padding: 10px 4px; text-align: center; font-size: 19px; color: var(--t-dim); min-height: 76px; } .explorer .semaine div b { display: block; font-weight: 500; font-size: 20px; color: var(--t-fg); margin-top: 4px; font-family: var(--t-num); }",
    ".explorer .semaine div.auj { " + MATIERE.actif + " color: var(--t-fg); }",
    ".explorer .depuis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; } .explorer .depuis > div { " + MATIERE.creux + " } .explorer .depuis div { border-radius: 18px; padding: 14px 18px; font-size: 21px; color: var(--t-dim); } .explorer .depuis div b { display: block; font-family: var(--t-num); font-weight: 400; font-size: 46px; color: var(--t-fg); } .explorer .depuis div b small { font-size: 22px; color: var(--t-dim); margin-left: 4px; }",
    ".explorer .heures { display: flex; align-items: baseline; justify-content: space-between; font-family: var(--t-num); font-size: 48px; } .explorer .heures small { font-size: 24px; color: var(--t-dim); font-family: var(--t-font); }",
    ".explorer .resume { font-size: 26px; line-height: 1.3; color: var(--t-fg); }",
    ".explorer .frise { display: flex; gap: 6px; height: 64px; align-items: stretch; } .explorer .frise i { display: flex; align-items: center; justify-content: center; gap: 6px; border-radius: 14px; font-style: normal; font-size: 24px; font-weight: 600; min-width: 44px; padding: 0 8px; overflow: hidden; white-space: nowrap; box-sizing: border-box; }",
    ".explorer .frise i.marche { min-width: 124px; background: var(--t-creux); border: 2px dashed var(--t-dim); color: var(--t-fg); font-weight: 500; font-size: 22px; --mdc-icon-size: 30px; } .explorer .frise i.marche ha-icon { flex: none; }",
    ".explorer .etapes { display: flex; flex-direction: column; } .explorer .etapes .e { display: grid; grid-template-columns: 34px 1fr auto; gap: 14px; padding: 8px 0; align-items: start; }",
    ".explorer .etapes .e .pt { width: 26px; height: 26px; border-radius: 50%; border: 5px solid var(--t-fg); margin-top: 6px; } .explorer .etapes .e .n { font-size: 27px; } .explorer .etapes .e .s { color: var(--t-dim); font-size: 21px; } .explorer .etapes .e .h { font-family: var(--t-num); font-size: 26px; }",
    ".explorer .etapes .e.depliable { min-height: 56px; cursor: pointer; } .explorer .etapes .e .corr { color: var(--t-amber); font-size: 20px; margin-bottom: 2px; } .explorer .etapes .e .plus { color: var(--t-blue); font-size: 20px; margin-top: 4px; }",
    ".explorer .etapes .e .arrets { margin-top: 6px; border-left: 3px solid var(--t-dim); padding-left: 14px; } .explorer .etapes .e .arrets .a { display: flex; justify-content: space-between; gap: 12px; font-size: 22px; padding: 6px 0; } .explorer .etapes .e .arrets .a span + span { font-family: var(--t-num); color: var(--t-dim); }",
    ".explorer .autres { display: flex; gap: 12px; flex-wrap: wrap; } .explorer .autres button { height: 72px; padding: 0 20px; font-size: 23px; border-radius: 36px; " + MATIERE.puce + " color: var(--t-fg); display: inline-flex; gap: 8px; align-items: center; } .explorer .autres button.on { " + MATIERE.choisi + " }",
    ".explorer .sansguide { color: var(--t-mute); font-size: 21px; }",
    ".explorer .feuille .etat { color: var(--t-dim); font-size: 22px; min-height: 26px; }",
    ".explorer .feuille.vig { max-height: 420px; padding: 16px 22px 18px; } .explorer .feuille.vig .fiche { gap: 10px; } .explorer .feuille.vig .tete .n { font-size: 32px; } .explorer .feuille.vig .tete .s { font-size: 21px; } .explorer .feuille.vig .tete .x { width: 64px; height: 64px; font-size: 28px; }",
    ".explorer .feuille.vig .actions { flex-wrap: wrap; gap: 10px; } .explorer .feuille.vig .actions button { height: 64px; min-width: 56px; font-size: 22px; padding: 0 18px; flex: 1 1 auto; }",
    ".explorer .feuille .tete .ic.pic { " + MATIERE.creux + " } .explorer .feuille.vig .tete .ic { width: 56px; height: 56px; border-radius: 16px; } .explorer .feuille.vig .avis { font-size: 22px; } .explorer .feuille.vig .prix { max-height: 120px; overflow: hidden; }"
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
  // Le pictogramme d'un lieu : celui de son épingle sur la carte (famille et pictogramme de GPS_PLACE_OF), sinon rien.
  function exPictoLieu(parent, p) {
    var c = p && typeof GPS_PLACE_OF === "object" ? GPS_PLACE_OF[p.sub] || GPS_PLACE_OF[p.kind] || GPS_PLACE_OF[p.cls] : null;
    if (!c || !GPS_PLACE_FAM[c[0]]) return null;
    var d = el("div", "ic pic", parent); d.style.background = GPS_PLACE_FAM[c[0]].color;
    d.innerHTML = gpsPlaceSvg(c[1], 40, "#fff"); // dessin fixe de la liste fermée, jamais un texte reçu
    d.setAttribute("aria-hidden", "true");
    return d;
  }
  function exTete(f, ic, nom, sous, fermer, ctx, croix, pt) {
    var t = el("div", "tete", f);
    if (ic === "lieu") exPictoLieu(t, pt); else { var pi = el("div", "ic", t); toileTrait(ic === "trajet" ? "fleche" : "bus", pi); }
    var tx = el("div", "tx", t);
    el("div", "n", tx, nom);
    var s = el("div", "s", tx, sous || "");
    var dessous = !croix && !!(ctx && ctx.profondeur && ctx.profondeur() > 1);
    var x = el("button", "x", t); x.type = "button"; toileTrait(dessous ? "chevron" : "croix", x); if (dessous) x.firstChild.style.transform = "scaleX(-1)"; x.setAttribute("aria-label", croix || (dessous ? "Revenir à la feuille précédente" : "Fermer"));
    x.addEventListener("click", function (e) { e.stopPropagation(); fermer(); });
    t.addEventListener("click", function () { if (ctx && ctx.replier) ctx.replier(); });
    return s;
  }
  function exBouton(parent, texte, cls, f) {
    var b = el("button", cls || "", parent, texte); b.type = "button";
    b.addEventListener("click", function () { f(b); });
    return b;
  }
  // `mode` : une fonction qui rend le mode de l'ordre « destination » (car, transit, pedestrian, bicycle).
  function exEnvoyer(parent, ctx, p, nom, etat, mode) {
    if (!ctx.envoiPermis()) return null;
    return exBouton(parent, "Envoyer au téléphone", "", function (b) {
      b.disabled = true;
      var corps = { lat: p.lat, lon: p.lon, nom: String(nom || p.name).slice(0, 60) };
      var m = typeof mode === "function" ? mode() : null;
      if (m) corps.mode = m;
      ctx.envoyer(corps).then(function (t) { etat.textContent = t; b.disabled = false; });
    });
  }

  // ---- la fiche d'un arrêt ----
  function exFicheArret(f, p, ctx) {
    var m = ctx.maison(), d = m ? exDistance(m, p) : null, marche = d != null ? exMinutes(d, EX_PAS_MARCHE) : null;
    var actif = true;
    exTete(f, "arret", p.name, ["Arrêt", d != null ? marche + " min à pied de la maison" : ""].filter(Boolean).join(" · "), function () { actif = false; ctx.fermer(); }, ctx);
    var sec = el("div", "sec", f); el("span", "", sec, "Prochains passages"); var maj = el("span", "", sec, "");
    var alertes = el("div", "alertes", f);
    // Une ligne touchée (ici, ou depuis l'accueil) : mise en avant, avec ses prochains départs.
    var focus = el("div", "focus", f); focus.hidden = true;
    var choix = p.ligne ? { ligne: exTexte(String(p.ligne), 12), direction: exTexte(String(p.direction || ""), 60) } : null, dernier = null;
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
        dernier = r;
        dessinerPassages(r);
      });
      setTimeout(lire, 30000);
    }
    // Une perturbation : le début, et tout le texte au toucher (et retour au début d'un autre toucher).
    function alerte(t) {
      var tout = exDecoder(t, 2000), court = tout.length > 160 ? tout.slice(0, 150).replace(/\s+\S*$/, "") + "…" : tout;
      var b = el("button", "alerte", alertes); b.type = "button";
      var tx = el("span", "", b, "⚠ " + court), aide = court !== tout ? el("small", "", b, "Toucher pour lire tout") : null;
      b.setAttribute("aria-expanded", "false");
      b.addEventListener("click", function () {
        if (!aide) return;
        var ouvert = b.getAttribute("aria-expanded") !== "true";
        tx.textContent = "⚠ " + (ouvert ? tout : court);
        aide.textContent = ouvert ? "Toucher pour replier" : "Toucher pour lire tout";
        b.setAttribute("aria-expanded", ouvert ? "true" : "false");
      });
    }
    function memeLigne(g) { return !!choix && exNom(g.ligne) === exNom(choix.ligne) && (!choix.direction || exNom(g.direction) === exNom(choix.direction)); }
    function dessinerFocus(r) {
      focus.replaceChildren();
      var gs = choix ? exGrouper(r && r.departures).filter(memeLigne) : [];
      focus.hidden = !choix;
      if (!choix) return;
      var g = gs[0];
      var l = el("div", "l", focus); exPastille(l, g ? g.mode : "", choix.ligne, g && g.couleur, g && g.texte);
      el("span", "", l, choix.direction ? "→ " + choix.direction : "Toutes les directions");
      // Tous ses départs connus (le service en donne une quarantaine), pas seulement les deux du tableau.
      var mins = (Array.isArray(r && r.departures) ? r.departures : []).filter(function (d) {
        return d && typeof d.min === "number" && exNom(exTexte(d.line, 12)) === exNom(choix.ligne) && (!choix.direction || exNom(exTexte(d.direction, 60)) === exNom(choix.direction));
      }).map(function (d) { return Math.max(0, Math.round(d.min)); }).sort(function (a, b) { return a - b; }).slice(0, 6);
      var h = el("div", "h", focus);
      if (!mins.length) el("div", "vide", h, "Pas de départ de cette ligne dans les deux heures.");
      mins.forEach(function (n) { var s = el("span", "", h, n <= 0 ? "à quai" : String(n)); if (n > 0) el("small", "", s, "min"); });
      exBouton(focus, "Toutes les lignes", "", function () { choix = null; dessinerPassages(dernier); });
    }
    function dessinerPassages(r) {
      liste.replaceChildren(); alertes.replaceChildren();
      if (!r || r.enabled === false) { focus.hidden = true; el("div", "vide", liste, r && r.enabled === false ? "Pas de passages en temps réel pour cet arrêt." : "Les passages ne répondent pas."); return; }
      maj.textContent = (r.ok === false ? "indisponibles · " : "temps réel · ") + "mis à jour à " + hhmm(new Date());
      (Array.isArray(r.disruptions) ? r.disruptions : []).slice(0, 3).forEach(alerte);
      dessinerFocus(r);
      var groupes = exGrouper(r.departures);
      if (!groupes.length) { el("div", "vide", liste, r.ok === false ? "Départs indisponibles pour l'instant." : "Pas de départ dans les deux heures."); conseil.hidden = true; return; }
      var ent = el("div", "ent", liste); ["ligne", "direction", "prochain", "suivant"].forEach(function (t) { el("span", "", ent, t); });
      groupes.slice(0, 10).forEach(function (g) {
        var l = el("div", "d" + (memeLigne(g) ? " on" : ""), liste);
        // Toucher une ligne la met en avant (ses prochains départs) ; la toucher encore revient à toutes.
        l.setAttribute("role", "button"); l.tabIndex = 0;
        l.setAttribute("aria-label", "Ligne " + (g.ligne || g.mode) + (g.direction ? " vers " + g.direction : "") + " : ses prochains départs");
        l.addEventListener("click", function () { choix = memeLigne(g) ? null : { ligne: g.ligne || g.mode, direction: g.direction }; dessinerPassages(dernier); });
        var c = el("span", "", l); exPastille(c, g.mode, g.ligne, g.couleur, g.texte);
        var dir = el("span", "dir", l, g.direction || g.mode);
        if (g.retard) el("small", "", dir, "+" + g.retard + " min");
        var pro = el("span", "pro", l);
        if (g.mins[0] <= 0) pro.textContent = "à quai"; else { pro.textContent = String(g.mins[0]); el("small", "", pro, "min"); }
        el("span", "sui", l, g.mins[1] != null ? String(g.mins[1]) : "—");
      });
      var c = exConseil(groupes, marche);
      conseil.hidden = !c; conseilTx.textContent = c;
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
    if (!p.complet) { exVignette(f, p, ctx, false); return; }
    if (f.parentNode) f.parentNode.classList.remove("vig");
    var m = ctx.maison(), d = m ? exDistance(m, p) : null;
    var genre = p.libelle || (exEstStation(p) ? "Station-service" : "") || p.sub || p.kind || "";
    var sous = exTete(f, "lieu", p.name, [genre, p.address || ""].filter(Boolean).join(" · "), function () { ctx.fermer(); }, ctx, null, p);
    var puces = el("div", "puces", f);
    var pOuvert = el("span", "", puces); pOuvert.hidden = true;
    if (m) el("span", "", puces, "Maison · " + exCap(m, p) + " · " + exMetres(d));
    var hTitre = el("div", "sec", f, "Horaires"); hTitre.hidden = true;
    var semaine = el("div", "semaine", f); semaine.hidden = true;
    // L'avis d'Igor : rien tant qu'il n'a rien à dire.
    var avis = el("div", "avis", f); avis.hidden = true;
    toileOeil(avis); var avisTx = el("span", "", avis);
    // Une station-service : ses prix (le flux du ministère, comme la carte de l'application).
    if (exEstStation(p)) {
      el("div", "sec", f, "Prix des carburants");
      var prix = el("div", "prix", f); el("div", "np", prix, "Lecture des prix…");
      exPrixStation(ctx.geo, p).then(function (x) {
        if (!f.isConnected) return;
        if (!x) { prix.replaceChildren(); el("div", "np", prix, "Les prix ne répondent pas."); return; }
        exDessinerPrix(prix, x);
      }, function () { if (f.isConnected) { prix.replaceChildren(); el("div", "np", prix, "Les prix ne répondent pas."); } });
    }
    el("div", "sec", f, "Depuis la maison");
    var depuis = el("div", "depuis", f);
    function tuile(titre, val, sousTx) { var t = el("div", "", depuis, titre); var b = el("b", "", t, val); if (sousTx) el("small", "", b, sousTx); var s = el("div", "", t, ""); return { b: b, s: s }; }
    var aPied = tuile("À pied", m ? "≈ " + exMinutes(d, EX_PAS_MARCHE) : "—", "min");
    aPied.s.textContent = m ? exMetres(d) : "";
    var tc = tuile("En transports", "…", "");
    var velo = tuile("À vélo", m ? "≈ " + exMinutes(d, EX_PAS_VELO) : "—", "min");
    velo.s.textContent = m ? exMetres(d) : "";
    // « Itinéraire » reste sous le doigt quand la fiche, longue (horaires, avis, prix), défile.
    var actions = el("div", "actions colle", f); actions.style.marginBottom = "0";
    exBouton(actions, "Itinéraire", "prem", function () { ctx.itineraire(p); });
    var second = el("div", "actions second", f);
    var etat = el("div", "etat", f);
    exEnvoyer(second, ctx, p, p.name, etat);
    var garder = exBouton(second, "", "", function () { exGarder(p, !exGarde(p)); dessinerGarde(); });
    function dessinerGarde() { var oui = exGarde(p); garder.textContent = oui ? "Gardé ✓" : "Garder"; garder.classList.toggle("on", oui); }
    dessinerGarde();
    // Les horaires d'OpenStreetMap : l'état et la semaine, aujourd'hui mis en avant.
    ctx.geo.fiche(p).then(function (t) {
      if (f.isConnected && ctx.avis) ctx.avis(p, t || {}).then(function (mot) { if (f.isConnected && mot) { avisTx.textContent = mot; avis.hidden = false; } });
      if (!f.isConnected || !t) return;
      if (t.rue && !p.address) sous.textContent = [genre || t.sub || "", t.rue].filter(Boolean).join(" · ");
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
  // Les étapes d'un trajet, les marches qui se suivent réunies en une seule (« Maison → place → gare » : une
  // marche de 4 min, pas deux lignes de 3 et 1 min) : durée, distance et tracé additionnés.
  function exEtapes(legs) {
    var out = [];
    (Array.isArray(legs) ? legs : []).forEach(function (l) {
      if (!l) return;
      var marche = l.mode === "pedestrian", avant = out[out.length - 1];
      if (marche && avant && avant.marche) {
        avant.duree += l.duration || 0; avant.distance += l.distance || 0;
        return;
      }
      out.push({ marche: marche, leg: l, duree: l.duration || 0, distance: l.distance || 0 });
    });
    out.forEach(function (e) { e.min = Math.max(1, Math.round(e.duree / 60)); });
    return out;
  }
  // L'attente entre deux « hh:mm » (minutes), ou null quand l'un manque ou que l'écart n'a pas de sens.
  function exAttente(arr, dep) {
    var a = /^(\d{1,2}):(\d{2})$/.exec(String(arr || "")), d = /^(\d{1,2}):(\d{2})$/.exec(String(dep || ""));
    if (!a || !d) return null;
    var m = (d[1] * 60 + +d[2]) - (a[1] * 60 + +a[2]);
    if (m < 0) m += 1440;
    return m <= 180 ? m : null;
  }
  function exLigne(l) { return ((l.kind || "") + " " + (l.line || "")).trim() || "transport"; }
  // « 4 min à pied · TER J · métro 12 · métro 4 · 4 min à pied » : le trajet en une ligne, marches comprises.
  function exResume(etapes) { return etapes.map(function (e) { return e.marche ? e.min + " min à pied" : exLigne(e.leg); }).join(" · "); }
  // Le détail d'un trajet en transports (une option de HERE) : heures, résumé, frise, étapes, autres trajets.
  function exDetailTransports(corps, p, routes, choisi, choisir) {
    var o = routes[choisi], min = Math.round((o.trip_s || o.duration || 0) / 60);
    var h = el("div", "heures", corps); el("span", "", h, (o.dep || "") + " → " + (o.arr || "")); el("span", "", h, min + " min");
    var etapes = exEtapes(o.legs), tr = (o.transfers || 0);
    // La marche en tout : la somme de ce que la fiche montre (à défaut d'étapes, le chiffre du service).
    var marches = etapes.filter(function (e) { return e.marche; }), marche = marches.length ? marches.reduce(function (a, e) { return a + e.min; }, 0) : (typeof o.walk_min === "number" ? o.walk_min : null);
    if (etapes.length) el("div", "resume", corps, exResume(etapes));
    el("div", "vide", corps, [marche != null ? marche + " min de marche en tout" : "", tr ? tr + " correspondance" + (tr > 1 ? "s" : "") : "sans correspondance"].filter(Boolean).join(" · "));
    // La frise : chaque étape à proportion de sa durée ; la marche est un vrai segment, lisible aux deux bouts
    // (le piéton et ses minutes), jamais plus étroit que son texte.
    var total = etapes.reduce(function (a, e) { return a + Math.max(60, e.duree); }, 0) || 1;
    var frise = el("div", "frise", corps);
    etapes.forEach(function (e) {
      var l = e.leg, i = el("i", e.marche ? "marche" : "", frise);
      i.style.flex = String(Math.max(60, e.duree) / total) + " 0 auto";
      if (e.marche) {
        var ic = document.createElement("ha-icon"); ic.setAttribute("icon", "mdi:walk"); i.appendChild(ic);
        el("span", "", i, e.min + " min");
        i.setAttribute("aria-label", e.min + " minutes à pied");
      } else {
        i.textContent = l.line || l.kind || "";
        i.style.background = /^#[0-9a-f]{6}$/i.test(l.color || "") ? l.color : "#6e8494"; i.style.color = /^#[0-9a-f]{6}$/i.test(l.text_color || "") ? l.text_color : "#fff";
      }
    });
    // La liste des étapes : d'où, quelle ligne, quelle direction, quel quai, combien d'arrêts ; une marche dit
    // jusqu'où elle mène (l'arrêt de l'étape suivante, ou l'arrivée).
    var et = el("div", "etapes", corps);
    etapes.forEach(function (e, n) {
      var l = e.leg, row = el("div", "e" + (e.marche ? " marche" : ""), et), pt = el("span", "pt", row);
      if (!e.marche && /^#[0-9a-f]{6}$/i.test(l.color || "")) pt.style.borderColor = l.color;
      var tx = el("div", "", row);
      var de = l.departure && l.departure.name || l.from || (n === 0 ? "Maison" : "");
      // Une correspondance : on descend d'une ligne pour en prendre une autre (sans marche entre les deux).
      var avant = etapes[n - 1];
      if (!e.marche && avant && !avant.marche) {
        var att = exAttente(avant.leg.arr || (avant.leg.arrival && avant.leg.arrival.hhmm), l.dep || (l.departure && l.departure.hhmm));
        el("div", "corr", tx, "Correspondance" + (att != null ? " · " + att + " min d'attente" : ""));
      }
      el("div", "n", tx, exTexte(de, 60) || (e.marche ? "À pied" : "Départ"));
      var suite = etapes[n + 1], vers = suite ? exTexte((suite.leg.departure && suite.leg.departure.name) || suite.leg.from || "", 40) : "";
      var arrets = Array.isArray(l.intermediate) ? l.intermediate.filter(function (x) { return x && exTexte(x.name, 60); }) : [];
      var jusqua = exTexte((l.arrival && l.arrival.name) || l.to || "", 60);
      var det = e.marche
        ? "À pied · " + e.min + " min" + (e.distance ? " · " + exMetres(e.distance) : "") + (suite ? (vers ? " jusqu'à " + vers : "") : " jusqu'à l'arrivée")
        : [exLigne(l), l.headsign ? "direction " + exTexte(l.headsign, 40) : "", de && jusqua ? "de " + exTexte(de, 40) + " à " + exTexte(jusqua, 40) : "", l.departure && l.departure.platform ? "quai " + exTexte(String(l.departure.platform), 10) : "", typeof l.stops === "number" ? (l.stops + 1) + " arrêts" : ""].filter(Boolean).join(" · ");
      el("div", "s", tx, det);
      el("span", "h", row, exTexte(l.dep || (l.departure && l.departure.hhmm) || "", 5));
      // Toutes les stations du tronçon, au toucher (seulement celles que le service donne, jamais inventées).
      if (!e.marche && arrets.length) {
        var liste = el("div", "arrets", tx);
        liste.hidden = true;
        arrets.slice(0, 80).forEach(function (a) { var r = el("div", "a", liste); el("span", "", r, exTexte(a.name, 60)); el("span", "", r, exTexte(a.hhmm || "", 5)); });
        var pli = el("div", "plus", tx, "Voir les " + arrets.length + " stations");
        row.classList.add("depliable");
        row.setAttribute("role", "button"); row.setAttribute("tabindex", "0"); row.setAttribute("aria-expanded", "false");
        var basculer = function () { var ouvert = liste.hidden; liste.hidden = !ouvert; row.classList.toggle("ouvert", ouvert); row.setAttribute("aria-expanded", ouvert ? "true" : "false"); pli.textContent = ouvert ? "Masquer les stations" : "Voir les " + arrets.length + " stations"; };
        row.addEventListener("click", basculer);
        row.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); basculer(); } });
      }
    });
    var fin = el("div", "e", et); el("span", "pt", fin); var ftx = el("div", "", fin); el("div", "n", ftx, p.name); el("span", "h", fin, exTexte(o.arr || "", 5));
    // Les autres trajets possibles.
    if (routes.length > 1) {
      el("div", "sec", corps, "Autres trajets");
      var au = el("div", "autres", corps);
      routes.forEach(function (x, i) {
        var b = exBouton(au, Math.round((x.trip_s || x.duration || 0) / 60) + " min · " + ((x.lines || []).map(function (l) { return l.line || l.kind; }).filter(Boolean).slice(0, 3).join(" + ") || "à pied"), i === choisi ? "on" : "", function () { choisir(i); });
        b.setAttribute("aria-pressed", i === choisi ? "true" : "false");
      });
    }
  }
  // Le détail d'un trajet en voiture, à pied ou à vélo : la durée, la distance, le trafic.
  function exDetailSimple(corps, m) {
    var def = EX_MODES.filter(function (x) { return x[0] === m.mode; })[0];
    var h = el("div", "heures", corps); el("span", "", h, def[1]); el("span", "", h, exDuree(m.minutes));
    var dit = [typeof m.distance_m === "number" && m.distance_m > 0 ? exMetres(m.distance_m) : "",
      m.mode === "voiture" ? (typeof m.retard_min === "number" && m.retard_min > 0 ? "dont " + exDuree(m.retard_min) + " de ralentissements" : "trafic fluide") : ""].filter(Boolean).join(" · ");
    if (dit) el("div", "resume", corps, dit);
  }
  function exItineraire(f, p, ctx) {
    var m = ctx.maison();
    // La croix (et « Voir sur la carte ») : la fiche s'en va, le trajet reste dessiné et la carte le montre en entier.
    exTete(f, "trajet", "Maison → " + p.name, "En partant maintenant · sans guidage", function () { ctx.voirTrajet(); }, ctx, "Fermer la fiche et voir le trajet sur la carte");
    var rangee = el("div", "modes", f);
    var corps = el("div", "", f);
    corps.style.cssText = "display:flex;flex-direction:column;gap:16px";
    el("div", "vide", corps, "Calcul du trajet…");
    el("div", "sansguide", f, "Pas de guidage sur le mur : le téléphone vous guide. Le trajet reste sur la carte jusqu'à « Effacer le trajet ».");
    var etat = el("div", "etat", f), bas = el("div", "actions colle", f);
    var modes = [], mode = null, option = 0;
    exEnvoyer(bas, ctx, p, p.name, etat, function () { return exModeDestination(mode || "transports"); });
    var voir = exBouton(bas, "Voir sur la carte", "prem", function () { ctx.voirTrajet(); });
    // Le trajet reste sur la carte (et sa pastille) tant qu'on ne touche pas ce bouton, même fiche fermée.
    var effacer = exBouton(bas, "Effacer le trajet", "eff", function () { ctx.effacerTrajet(); ctx.fermer(); });
    effacer.hidden = voir.hidden = !ctx.trajetDe(p);
    if (!m) { corps.replaceChildren(); el("div", "vide", corps, "La position de la maison n'est pas connue."); return; }
    function dessiner() {
      // Un seul mode calculé : pas de rangée à choisir (son détail dit tout).
      rangee.hidden = modes.length < 2;
      if (modes.length < 2) rangee.replaceChildren();
      else exRangeeModes(rangee, modes, mode, function (nom) { if (nom !== mode) { mode = nom; option = 0; dessiner(); } });
      corps.replaceChildren();
      var x = modes.filter(function (y) { return y.mode === mode; })[0];
      if (!x) return;
      var route, min;
      if (x.mode === "transports") {
        option = option < x.options.length ? option : 0;
        var o = x.options[option];
        exDetailTransports(corps, p, x.options, option, function (i) { option = i; dessiner(); });
        route = exTraceMode(x, o); min = Math.round((o.trip_s || o.duration || 0) / 60);
      } else {
        exDetailSimple(corps, x);
        route = exTraceMode(x); min = Math.round(x.minutes);
      }
      effacer.hidden = voir.hidden = false;
      // Tracé une fois la fiche à sa hauteur : la carte cadre le trajet entier dans ce qui reste visible.
      ctx.tracerTrajet(p, route, { mode: x.mode, option: option }, min);
    }
    function montrer(liste) {
      if (!f.isConnected) return;
      modes = liste;
      if (!modes.length) { corps.replaceChildren(); el("div", "vide", corps, "Aucun trajet n'a pu être calculé pour l'instant."); return; }
      // Le trajet déjà choisi pour ce lieu (fiche rouverte) reste le même ; sinon les transports, sinon le premier.
      var garde = ctx.trajetDe(p), g = garde && garde.choisi && typeof garde.choisi === "object" ? garde.choisi : null;
      var noms = modes.map(function (y) { return y.mode; });
      mode = g && noms.indexOf(g.mode) >= 0 ? g.mode : noms.indexOf("transports") >= 0 ? "transports" : noms[0];
      option = g && g.mode === mode && typeof g.option === "number" ? g.option : 0;
      dessiner();
    }
    // Une seule demande au site (les quatre modes) ; un site d'avant la route : les transports seuls, par igor-geo.
    (ctx.trajet ? ctx.trajet(p) : Promise.resolve({ status: 404, modes: [] })).then(function (r) {
      if (!f.isConnected) return;
      if (r.modes.length) { montrer(r.modes); return; }
      if (r.status === 429) { corps.replaceChildren(); el("div", "vide", corps, "Trop de trajets demandés pour aujourd'hui : réessayez plus tard."); return; }
      ctx.geo.transports(m, p).then(function (t) {
        if (!f.isConnected) return;
        if (!t.ok) { corps.replaceChildren(); el("div", "vide", corps, t.error || "Pas de transports en commun pour ce trajet."); return; }
        var o0 = t.routes[0];
        montrer([{ mode: "transports", minutes: Math.round((o0.trip_s || o0.duration || 0) / 60), options: t.routes }]);
      });
    });
  }
