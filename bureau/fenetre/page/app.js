// La fenêtre « Maison » d'Igor sur le PC (croquis 217) : la maquette du mur, une pastille par appareil, les pièces,
// la fiche, les ambiances, l'alarme, « Placer ». Page EMBARQUÉE : elle ne connaît que le pont de l'hôte
// (`pont.demander`, les neuf commandes de la maison) ; rien ne vient du réseau. Tout texte reçu est posé par
// `textContent` (donnees.js). Sans vue fraîche, AUCUN geste ne part : `peutAgir()` garde chaque commande.
(function () {
  "use strict";
  var D = window.IgorDonnees, el = D.el, vider = D.vider, icone = D.icone;
  var $ = function (id) { return document.getElementById(id); };
  var PAYSAGE = { a: -1.9, i: .9 }, DEBOUT = { a: -.62, i: .86 };
  var RELIRE_MS = 5000, REESSAYER_MS = 30000, APPUI_LONG_MS = 500;
  var LIBELLES = { lampe: "Lampe", volet: "Volet", prise: "Prise", son: "Enceinte", thermo: "Chauffage", ventilateur: "Ventilateur", humidificateur: "Humidificateur", aspirateur: "Aspirateur", voix: "Voix d'Igor" };
  var ERREURS = {
    hors_ligne: "La maison ne répond pas.", pas_le_droit: "Ce PC n'a pas le droit de faire cela.", trop_de_demandes: "Trop de demandes : un instant.",
    igor_indisponible: "La maison n'a pas pu le faire.", requete_invalide: "Cet appareil ne sait pas faire cela.", verrouille: "L'écran est verrouillé.",
    service_absent: "Igor ne répond pas sur ce PC.", occupe: "Un instant : une autre demande est en cours.", refuse: "Ce PC n'est plus reconnu par Igor.", erreur: "Cela n'a pas marché."
  };
  // L'état de la page. Rien n'est gardé ailleurs : ni stockage, ni fichier.
  var E = { vue: null, a: null, fraiche: false, horsTunnel: false, plan: null, planTexte: "", rev: null, modifiable: false, piece: null, fiche: null, aide: false, exception: null, glisse: false, occupe: 0 };
  var pont = null, moteur = null, pastilles = {}, minuterie = 0, planLu = false, debout = null, pieceVoulue = 0;
  var A = { E: E, D: D, $: $ };   // ce que placer.js et alarme.js reçoivent

  // ----- le pont -----
  function brancher() {
    if (!window.qt || !window.qt.webChannelTransport || typeof window.QWebChannel !== "function") { exception("service_absent"); return; }
    new window.QWebChannel(window.qt.webChannelTransport, function (canal) {
      var p = canal.objects.pont, n = 0, attente = {};
      p.repondu.connect(function (k, texte) {
        var f = attente[k]; delete attente[k];
        if (!f) return;
        var r = null;
        try { r = JSON.parse(texte); } catch (e) { r = null; }
        f(r && typeof r === "object" && !Array.isArray(r) ? r : { ok: false, erreur: "erreur" });
      });
      pont = { demander: function (o) { return new Promise(function (ok) { var k = ++n; attente[k] = ok; p.demander(k, JSON.stringify(o)); }); } };
      p.session.connect(function (verrouillee) { if (verrouillee) toutVider(); else lire(true); });
      p.montrer.connect(function (rang) { if (typeof rang === "number") { pieceVoulue = rang; appliquerPieceVoulue(); } });
      lire(true).then(function () { p.pret(); });
    });
  }
  function demander(o) { return pont ? pont.demander(o) : Promise.resolve({ ok: false, erreur: "service_absent" }); }
  function peutAgir() { return !!pont && E.fraiche && !!E.vue && !E.exception; }
  A.demander = demander; A.peutAgir = peutAgir;

  // ----- lire : le plan (une fois, puis sur demande), la vue (toutes les 5 s fenêtre visible) -----
  function lire(avecPlan) {
    clearTimeout(minuterie);
    var plan = avecPlan || !planLu ? demander({ commande: "maison_plan" }) : Promise.resolve(null);
    return Promise.all([plan, demander({ commande: "maison_vue" })]).then(function (r) {
      var p = r[0], v = r[1];
      if (!v.ok) { exception(v.erreur === "verrouille" ? "verrouille" : v.erreur === "pas_le_droit" || v.erreur === "refuse" ? "pas_le_droit" : v.erreur === "service_absent" ? "service_absent" : "injoignable"); return; }
      var vue = D.vue(v.vue);
      E.fraiche = v.fraiche === true && !!vue; E.horsTunnel = v.hors_tunnel === true;
      E.a = typeof v.a === "number" ? v.a : null;
      if (vue) E.vue = vue;
      if (p && p.ok) {
        planLu = true;
        var texte = JSON.stringify(D.plan(p.plan));
        E.rev = typeof p.rev === "string" ? p.rev : null; E.modifiable = p.modifiable === true && p.fraiche === true;
        if (texte !== E.planTexte && !A.placer.actif()) { E.planTexte = texte; E.plan = JSON.parse(texte); monter(); }
      }
      E.exception = E.fraiche ? null : (E.vue ? "loin" : "injoignable");
      if (E.piece !== null && (!E.vue || E.piece >= E.vue.pieces.length)) E.piece = null;
      appliquerPieceVoulue();
      rendre();
    }).then(function () {
      // Fenêtre cachée : rien n'est relu ; elle relit dès qu'elle redevient visible (plus bas).
      minuterie = setTimeout(function () { if (document.visibilityState !== "hidden") lire(false); }, E.fraiche ? RELIRE_MS : REESSAYER_MS);
    });
  }
  A.lire = lire;
  function exception(quoi) {
    E.exception = quoi; E.fraiche = false;
    if (quoi === "verrouille" || quoi === "pas_le_droit") { toutVider(); E.exception = quoi; }
    rendre();
    clearTimeout(minuterie);
    if (quoi !== "pas_le_droit") minuterie = setTimeout(function () { lire(true); }, quoi === "verrouille" ? RELIRE_MS : REESSAYER_MS);
  }
  // Écran verrouillé, PC sans le droit : plus rien de la maison dans la page.
  function toutVider() {
    clearTimeout(minuterie);
    E.vue = null; E.plan = null; E.planTexte = ""; E.rev = null; E.a = null; E.piece = null; E.fiche = null; E.fraiche = false; planLu = false;
    if (moteur) { moteur.detruire(); moteur = null; }
    pastilles = {};
    ["pieces", "pastilles", "haut-gauche", "haut-droite", "gestes", "fiche", "question", "alarme", "cote", "sansplan", "bandeau", "bac", "mot"].forEach(function (id) { vider($(id)); });
    $("titre-texte").textContent = "Maison";
    E.exception = "verrouille";
    rendre();
  }

  // ----- la maquette -----
  function toutes() { var l = []; if (E.vue) { E.vue.pieces.forEach(function (p) { l = l.concat(p.tuiles); }); l = l.concat(E.vue.ailleurs); } return l; }
  function tuileDe(id) { var l = toutes(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  A.toutes = toutes; A.tuileDe = tuileDe;
  function monter() {
    if (moteur) { moteur.detruire(); moteur = null; }
    vider($("pastilles")); pastilles = {};
    A.moteur = null;
    if (!E.plan) return;
    var boite = $("maq");
    debout = boite.clientHeight > boite.clientWidth;
    try {
      moteur = window.IgorMaquette.maquette(boite, { plan: E.plan, repos: debout ? DEBOUT : PAYSAGE, jour: .9, volet: 1, apres: poser, prise: function (ev) { return A.placer.prise(ev); }, panne: function (oui) { $("scene").classList.toggle("panne", !!oui); } });
    } catch (e) { moteur = null; }
    if (!moteur) return;
    moteur.etat.retour = false;         // sur le PC, l'angle choisi reste
    moteur.el.addEventListener("pointerdown", function (ev) { clicToile = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp }; });
    moteur.el.addEventListener("pointerup", auClicToile);
    moteur.el.addEventListener("dblclick", function () { if (!A.placer.actif()) choisir(null); });
    A.moteur = moteur;
    viserPiece();
  }
  var clicToile = null;
  function auClicToile(ev) {
    var c = clicToile; clicToile = null;
    if (!c || ev.button !== 0 || A.placer.actif() || Math.hypot(ev.clientX - c.x, ev.clientY - c.y) > 6 || ev.timeStamp - c.t > 400) return;
    fermerFiche();
    var s = moteur.sol(ev.clientX, ev.clientY, 0), i = s ? pieceAuPoint(s[0], s[1]) : null;
    if (i !== null && i !== E.piece) choisir(i);
  }
  function boiteDe(i) {
    if (i === null || !E.plan || !E.vue || !E.vue.pieces[i]) return null;
    var nom = D.sansAccent(E.vue.pieces[i].nom);
    for (var k = 0; k < E.plan.pieces.length; k++) if (D.sansAccent(E.plan.pieces[k].nom) === nom) return E.plan.pieces[k].boite;
    return null;
  }
  function pieceAuPoint(x, y) {
    if (!E.plan || !E.vue) return null;
    for (var k = 0; k < E.plan.pieces.length; k++) {
      var b = E.plan.pieces[k].boite;
      if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) { var nom = D.sansAccent(E.plan.pieces[k].nom); for (var i = 0; i < E.vue.pieces.length; i++) if (D.sansAccent(E.vue.pieces[i].nom) === nom) return i; return null; }
    }
    return null;
  }
  // Une pièce choisie : le moteur vise le centre de sa boîte et s'approche, le reste s'estompe. Sans boîte : rien ne bouge.
  function viserPiece() {
    if (!moteur) return;
    var b = boiteDe(E.piece), g = moteur.angle(), c = E.plan.cadre;
    if (b) { moteur.viser((b[0] + b[2]) / 2, (b[1] + b[3]) / 2); moteur.foyer(b); moteur.aller(g[0], g[1], Math.max(1.1, Math.min(2.4, .66 * Math.min((c[2] - c[0]) / (b[2] - b[0]), (c[3] - c[1]) / (b[3] - b[1]))))); }
    else { moteur.viser(); moteur.foyer(); moteur.aller(g[0], g[1], 1); }
  }
  function choisir(i) {
    if (A.placer.actif()) return;
    E.piece = i === null || !E.vue || !E.vue.pieces[i] ? null : i;
    fermerFiche(); viserPiece(); rendre();
  }
  A.choisir = choisir;
  function appliquerPieceVoulue() {
    if (!pieceVoulue && pieceVoulue !== 0) return;
    if (pieceVoulue === 0) return;
    if (E.vue && E.vue.pieces[pieceVoulue - 1]) { var i = pieceVoulue - 1; pieceVoulue = 0; E.piece = i; viserPiece(); rendre(); }
  }
  // Ce que le moteur dessine d'après la vue : les lampes posées, le jour, le volet.
  function nourrir() {
    if (!moteur || !E.vue) return;
    var places = A.placer.places() || E.plan.emplacements, lampes = [], volet = 1, vu = false;
    toutes().forEach(function (t) {
      var p = places[t.id];
      if (!p) return;
      if (t.type === "lampe") lampes.push({ id: t.id, x: p.x, y: p.y, z: p.z, on: t.actif, force: typeof t.valeur === "number" ? Math.max(.06, t.valeur / 100) : .8, couleur: t.couleur || [255, 196, 130] });
      if (t.type === "volet" && !vu) { vu = true; volet = typeof t.valeur === "number" ? t.valeur / 100 : (t.actif ? 1 : 0); }
    });
    var cle = JSON.stringify([lampes, volet, E.vue.jour]);
    if (cle === nourrir.vu) return;
    nourrir.vu = cle;
    moteur.lampes(lampes); moteur.etat.volet = volet; moteur.etat.jour = E.vue.jour ? .9 : .06; moteur.redessine();
  }
  A.nourrir = function () { nourrir.vu = ""; nourrir(); };

  // ----- les pastilles : une par appareil posé, à sa place sur le plan, suivie à chaque image -----
  function poser(ecran) {
    var boite = $("maq"), l = boite.clientWidth, h = boite.clientHeight, places = A.placer.places() || (E.plan ? E.plan.emplacements : {});
    Object.keys(pastilles).forEach(function (id) {
      var p = places[id], n = pastilles[id];
      if (!p) { n.hidden = true; return; }
      var q = ecran(p.x, p.y, p.z);
      n.hidden = false; n.style.left = (q[0] * l).toFixed(1) + "px"; n.style.top = (q[1] * h).toFixed(1) + "px";
    });
    if (E.fiche && pastilles[E.fiche.id] && !E.fiche.fixe) placerFiche();
  }
  function rendrePastilles() {
    var calque = $("pastilles"), places = A.placer.places() || (E.plan ? E.plan.emplacements : {}), connus = {}, dans = E.piece !== null && E.vue ? E.vue.pieces[E.piece].tuiles.map(function (t) { return t.id; }) : null;
    if (!moteur || !E.vue) { vider(calque); pastilles = {}; return; }
    var liste = toutes().map(function (t) { return { t: t, type: t.type }; });
    A.placer.enPlus().forEach(function (a) { if (!tuileDe(a.id)) liste.push({ t: { id: a.id, nom: a.nom, type: a.type, actif: false, commandable: false, texte: "" }, type: a.type }); });
    liste.forEach(function (x) {
      var t = x.t;
      if (!places[t.id]) return;
      connus[t.id] = true;
      var n = pastilles[t.id];
      if (!n) { n = pastilles[t.id] = el("button", "pa"); n.type = "button"; n.appendChild(icone(t.type)); n.appendChild(el("u")); gestesPastille(n, t.id); calque.appendChild(n); }
      var ko = t.texte === "indisponible";
      n.className = "pa" + (t.actif && E.fraiche ? " on" : "") + (ko ? " ko" : "") + (dans && dans.indexOf(t.id) < 0 ? " loin" : "") + (E.fiche && E.fiche.id === t.id ? " sel" : "") + (A.placer.actif() ? " place" : "");
      n.title = ""; n.setAttribute("aria-label", t.nom + (t.texte ? ", " + t.texte : ""));
      n.lastChild.textContent = A.placer.actif() || ko ? t.nom + (ko ? " · indisponible" + (t.depuis ? " depuis " + D.heure(t.depuis) : "") : "") : "";
      n.lastChild.hidden = !n.lastChild.textContent;
    });
    Object.keys(pastilles).forEach(function (id) { if (!connus[id]) { pastilles[id].remove(); delete pastilles[id]; } });
    if (moteur) moteur.redessine();
  }
  A.rendrePastilles = rendrePastilles;
  // Clic : basculer. Clic droit ou appui long (0,5 s) : la fiche, sans rien commander. En mode « Placer » : glisser.
  function gestesPastille(n, id) {
    var appui = null;
    n.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
    n.addEventListener("pointerdown", function (ev) {
      if (A.placer.actif()) { A.placer.saisir(ev, id, n); return; }
      if (ev.button === 2) { ev.preventDefault(); ouvrirFiche(id); return; }
      if (ev.button !== 0) return;
      appui = { x: ev.clientX, y: ev.clientY, long: false, m: setTimeout(function () { if (appui) { appui.long = true; ouvrirFiche(id); } }, APPUI_LONG_MS) };
    });
    n.addEventListener("pointerup", function (ev) {
      var a = appui; appui = null;
      if (!a) return;
      clearTimeout(a.m);
      if (a.long || ev.button !== 0 || Math.hypot(ev.clientX - a.x, ev.clientY - a.y) > 8) return;
      basculer(id);
    });
    n.addEventListener("pointerleave", function () { if (appui) { clearTimeout(appui.m); appui = null; } });
    // Entrée ou Espace ne basculent jamais une pastille : seul un geste du pointeur commande.
    n.addEventListener("keydown", function (ev) { if (ev.key === "Enter" || ev.key === " ") ev.preventDefault(); });
    n.addEventListener("click", function (ev) { ev.preventDefault(); });
  }

  // ----- agir : toujours par ici ; une action à confirmer pose sa question, puis repart avec le jeton -----
  function dire(texte, rouge) {
    var m = $("mot");
    m.textContent = texte; m.className = rouge ? "al" : ""; m.hidden = !texte;
    clearTimeout(dire.m); if (texte) dire.m = setTimeout(function () { m.hidden = true; }, 6000);
  }
  A.dire = dire;
  function agir(demande) {
    if (!peutAgir()) return Promise.resolve({ ok: false, erreur: "hors_ligne" });
    E.occupe++;
    return demander(demande).then(function (r) {
      E.occupe--;
      if (r.ok) { dire(""); return r; }
      if (r.erreur === "a_confirmer" && typeof r.question === "string" && typeof r.confirme === "string") return questionner(r.question).then(function (oui) {
        if (!oui) return { ok: false, erreur: "annule" };
        var suite = {}; Object.keys(demande).forEach(function (k) { suite[k] = demande[k]; }); suite.confirme = r.confirme;
        return agir(suite);        // un jeton refusé rend une nouvelle question : elle est reposée, jamais devinée
      });
      if (r.erreur === "verrouille") { exception("verrouille"); return r; }
      dire(ERREURS[r.erreur] || ERREURS.erreur, true);
      if (r.erreur === "hors_ligne" || r.erreur === "service_absent") lire(false);
      return r;
    });
  }
  A.agir = agir;
  function questionner(texte) {
    return new Promise(function (ok) {
      var q = vider($("question")), oui = el("button", "pil or", "Confirmer"), non = el("button", "pil", "Annuler");
      function fin(v) { q.hidden = true; vider(q); ok(v); }
      oui.type = non.type = "button";
      oui.addEventListener("click", function () { fin(true); }); non.addEventListener("click", function () { fin(false); });
      q.appendChild(icone("alerte")); q.appendChild(el("p", "", texte)); q.appendChild(el("div", "r", null, non, oui));
      q.hidden = false; questionner.fermer = function () { fin(false); };
      non.focus();
    });
  }
  function remplacer(t) {
    t = D.tuile(t);
    if (!t || !E.vue) return;
    E.vue.pieces.forEach(function (p) { p.tuiles = p.tuiles.map(function (x) { return x.id === t.id ? t : x; }); });
    E.vue.ailleurs = E.vue.ailleurs.map(function (x) { return x.id === t.id ? t : x; });
  }
  function apresAction(r) { if (r && r.ok) { if (r.tuile) remplacer(r.tuile); rendre(); clearTimeout(minuterie); minuterie = setTimeout(function () { lire(false); }, 900); } return r; }
  function basculer(id) {
    var t = tuileDe(id);
    if (!t || !t.commandable || t.texte === "indisponible") return Promise.resolve(null);
    return agir({ commande: "maison_action", id: id, action: "basculer" }).then(apresAction);
  }
  function regler(id, quoi, valeur) { return agir({ commande: "maison_action", id: id, action: "regler", quoi: quoi, valeur: valeur }).then(apresAction); }
  // Ctrl+E et le bouton : sans confirmation. Une pièce affichée : ses lampes allumées, relues à l'instant, une à une ;
  // toute la maison : la route « éteindre » du site (c'est lui qui choisit les lampes).
  function eteindre() {
    if (!peutAgir()) return;
    if (E.piece === null) { agir({ commande: "maison_eteindre" }).then(function (r) { if (r.ok) dire(r.eteintes ? r.eteintes + (r.eteintes > 1 ? " lampes éteintes" : " lampe éteinte") : "Tout était déjà éteint"); apresAction(r); }); return; }
    var nom = E.vue.pieces[E.piece].nom;
    lire(false).then(function () {
      if (!peutAgir()) return;
      var p = E.vue.pieces.filter(function (x) { return x.nom === nom; })[0];
      var l = p ? p.tuiles.filter(function (t) { return t.type === "lampe" && t.actif && t.commandable; }) : [];
      (function suivant() { var t = l.shift(); if (!t) { rendre(); return; } agir({ commande: "maison_action", id: t.id, action: "basculer" }).then(function (r) { if (r.ok) { apresAction(r); suivant(); } }); })();
    });
  }
  function ambiance(id) { agir({ commande: "maison_ambiance", id: id }).then(function (r) { if (r.ok) dire("Ambiance lancée"); apresAction(r); }); }

  // ----- une glissière : elle n'envoie qu'au relâcher -----
  function glissiere(valeur, mini, maxi, classe, texte, auLacher) {
    var g = el("div", "cur " + classe), v = Math.max(mini, Math.min(maxi, valeur)), sortie = el("em", "", texte(v));
    function montre() { g.style.setProperty("--p", ((v - mini) / (maxi - mini) * 100).toFixed(1) + "%"); sortie.textContent = texte(v); }
    function de(ev) { var r = g.getBoundingClientRect(); v = Math.round(mini + Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * (maxi - mini)); montre(); }
    g.addEventListener("pointerdown", function (ev) { if (ev.button !== 0 || !peutAgir()) return; g.setPointerCapture(ev.pointerId); E.glisse = true; de(ev); });
    g.addEventListener("pointermove", function (ev) { if (E.glisse && g.hasPointerCapture(ev.pointerId)) de(ev); });
    g.addEventListener("pointerup", function (ev) { if (!g.hasPointerCapture(ev.pointerId)) return; g.releasePointerCapture(ev.pointerId); E.glisse = false; auLacher(v); });
    g.addEventListener("pointercancel", function () { E.glisse = false; });
    montre();
    return [g, sortie];
  }
  function reglage(libelle, picto, paire) { var r = el("div", "rgl"); if (picto) r.appendChild(icone(picto)); else r.appendChild(el("span", "", libelle)); r.appendChild(paire[0]); r.appendChild(paire[1]); return r; }
  function pourcent(v) { return Math.round(v) + " %"; }
  function kelvins(v) { return String(Math.round(v / 50) * 50).replace(/(\d)(\d{3})$/, "$1 $2") + " K"; }

  // ----- la fiche d'un appareil (planche 3) -----
  function ouvrirFiche(id, fixe) { if (!tuileDe(id) || A.placer.actif()) return; E.fiche = { id: id, fixe: !!fixe }; rendreFiche(); rendrePastilles(); }
  function fermerFiche() { if (!E.fiche) return; E.fiche = null; $("fiche").hidden = true; vider($("fiche")); rendrePastilles(); }
  function placerFiche() {
    var f = $("fiche"), n = pastilles[E.fiche.id], s = $("scene"), l = s.clientWidth, h = s.clientHeight;
    var x = n && !n.hidden ? parseFloat(n.style.left) : l / 2, y = n && !n.hidden ? parseFloat(n.style.top) : h / 2, fl = f.offsetWidth, fh = f.offsetHeight;
    var gauche = x + 44 + fl > l - 12 ? x - 44 - fl : x + 44;
    f.style.left = Math.max(12, Math.min(l - fl - 12, gauche)) + "px"; f.style.top = Math.max(12, Math.min(h - fh - 12, y - fh / 3)) + "px";
  }
  function rendreFiche() {
    var f = $("fiche");
    if (!E.fiche) { f.hidden = true; return; }
    var t = tuileDe(E.fiche.id);
    if (!t) { fermerFiche(); return; }
    if (E.glisse) return;
    vider(f);
    var libre = peutAgir() && t.commandable && t.texte !== "indisponible";
    var etat = t.texte + (t.depuis ? " depuis " + D.heure(t.depuis) : "");
    var itr = el("button", "itr" + (t.actif ? " on" : "")); itr.type = "button"; itr.disabled = !libre; itr.setAttribute("aria-label", t.actif ? "Éteindre" : "Allumer");
    itr.addEventListener("click", function () { basculer(t.id); });
    f.appendChild(el("div", "r tete", null, el("span", "ro" + (t.actif ? " on" : ""), null, icone(t.type)), el("h3", "", t.nom, el("i", "", etat)), itr));
    if (libre && (t.sait.indexOf("niveau") >= 0 || t.type === "volet")) {
      f.appendChild(el("div", "et", t.type === "volet" ? "Ouverture" : "Luminosité"));
      f.appendChild(reglage("", t.type === "volet" ? "volet" : "soleil", glissiere(typeof t.valeur === "number" ? t.valeur : 0, 0, 100, "am", pourcent, function (v) { regler(t.id, "niveau", v); })));
    }
    if (libre && t.sait.indexOf("blanc") >= 0 && t.blanc) {
      f.appendChild(el("div", "et", "Blanc"));
      f.appendChild(reglage("", "thermo", glissiere(t.blanc.k === null ? (t.blanc.min + t.blanc.max) / 2 : t.blanc.k, t.blanc.min, t.blanc.max, "blanc", kelvins, function (v) { regler(t.id, "blanc", v); })));
    }
    if (libre && t.sait.indexOf("couleur") >= 0) {
      f.appendChild(el("div", "et", "Couleur"));
      var tts = el("div", "tts");
      D.PALETTE.forEach(function (c, rang) {
        var b = el("button", "tt" + (t.couleur && t.couleur.join() === c.join() ? " on" : "")); b.type = "button"; b.style.background = "rgb(" + c.join(",") + ")"; b.setAttribute("aria-label", "Couleur " + (rang + 1));
        b.addEventListener("click", function () { regler(t.id, "couleur", rang); });
        tts.appendChild(b);
      });
      f.appendChild(tts);
    }
    var rang = -1; E.vue.pieces.forEach(function (p, i) { if (p.tuiles.some(function (x) { return x.id === t.id; })) rang = i; });
    if (rang >= 0) {
      var autres = E.vue.pieces[rang].tuiles.filter(function (x) { return x.id !== t.id; }).slice(0, 4);
      if (autres.length) f.appendChild(el("div", "et", "Dans la pièce · " + E.vue.pieces[rang].nom));
      autres.forEach(function (x) { f.appendChild(el("div", "li" + (x.actif ? " am" : ""), null, icone(x.type), el("b", "", x.nom), el("span", "d", x.texte))); });
    }
    var pied = el("div", "r pied", null, el("kbd", "", "Échap"), el("span", "dim", "fermer"));
    if (rang >= 0 && rang !== E.piece) { var voir = el("button", "lien", "Voir la pièce ›"); voir.type = "button"; voir.addEventListener("click", function () { choisir(rang); }); pied.appendChild(voir); }
    f.appendChild(pied);
    f.hidden = false; placerFiche();
  }

  // ----- la colonne des pièces (planche 1), repliée en touches sous 900 px (planche 5) -----
  function ligneEtat(p) {
    var on = p.tuiles.filter(function (t) { return t.actif; });
    if (!p.tuiles.length) return ["aucun appareil", false];
    if (!on.length) return ["éteinte", false];
    return [on.slice(0, 2).map(function (t) { return LIBELLES[t.type] + (t.texte ? " " + t.texte : ""); }).join(" · ") + (on.length > 2 ? " · +" + (on.length - 2) : ""), true];
  }
  function rendreColonne() {
    var c = vider($("pieces"));
    if (!E.vue) return;
    var lampes = toutes().filter(function (t) { return t.type === "lampe"; }), temp = E.vue.pieces.map(function (p) { return p.temperature; }).filter(function (v) { return v !== null; });
    var resume = E.fraiche ? lampes.filter(function (t) { return t.actif; }).length + " lampe" + (lampes.length > 1 ? "s" : "") + " sur " + lampes.length + (temp.length ? " · " + D.degres(temp.reduce(function (a, b) { return a + b; }, 0) / temp.length) + " en moyenne" : "") : "dernière vue à " + D.heure(E.a);
    c.appendChild(el("div", "mt", null, el("b", "", "Maison"), el("i", "", resume)));
    var tout = el("button", "pc tout" + (E.piece === null ? " on" : ""), null, el("kbd", "", "Échap"), el("span", "", null, el("b", "", "Toute la maison"), el("i", "", E.vue.pieces.length + " pièce" + (E.vue.pieces.length > 1 ? "s" : "") + " · " + toutes().length + " appareil" + (toutes().length > 1 ? "s" : ""))));
    tout.type = "button"; tout.addEventListener("click", function () { choisir(null); });
    c.appendChild(tout);
    var liste = el("div", "liste");
    E.vue.pieces.forEach(function (p, i) {
      var e = ligneEtat(p), b = el("button", "pc" + (E.piece === i ? " on" : "") + (e[1] && E.fraiche ? " am" : "") + (E.fraiche ? "" : " ko"), null,
        el("kbd", "", i < 9 ? String(i + 1) : "·"), el("span", "", null, el("b", "", p.nom), el("i", e[1] && E.fraiche ? "am" : "", E.fraiche ? e[0] : "état inconnu")), el("em", "", E.fraiche ? D.degres(p.temperature) : "–"));
      b.type = "button"; b.addEventListener("click", function () { choisir(i); });
      liste.appendChild(b);
    });
    c.appendChild(liste);
    // La sécurité, en lecture ; l'alarme seule ouvre son panneau (alarme.js). La serrure n'a aucun geste.
    var bas = el("div", "mpb");
    E.vue.securite.serrures.forEach(function (s) { bas.appendChild(el("div", "li", null, el("span", "pt " + (!E.fraiche ? "" : s.etat === "verrouillee" ? "ve" : s.etat === "ouverte" ? "am" : "")), el("b", "", s.nom), el("span", "d", !E.fraiche ? "–" : s.etat === "verrouillee" ? "verrouillée" : s.etat === "ouverte" ? "ouverte" : "inconnue"))); });
    var al = A.alarme.ligne(); if (al) bas.appendChild(al);
    bas.appendChild(el("div", "li", null, el("span", "pt"), el("b", "", "Dehors"), el("span", "d", E.fraiche ? D.degres(E.vue.dehors) : "–")));
    c.appendChild(bas);
  }

  // ----- le panneau de droite : la pièce choisie (planche 2), ou l'aide (planche 6) -----
  function tuileBouton(t) {
    var libre = peutAgir() && t.commandable && t.texte !== "indisponible";
    var b = el("button", "tu" + (t.actif && E.fraiche ? " on" : "") + (t.texte === "indisponible" ? " ko" : ""), null, icone(t.type), el("b", "", t.nom), el("i", "", E.fraiche ? t.texte : "–"));
    b.type = "button"; b.disabled = !libre && t.texte === "indisponible";
    b.addEventListener("click", function () { if (libre) basculer(t.id); });
    b.addEventListener("contextmenu", function (ev) { ev.preventDefault(); ouvrirFiche(t.id, !pastilles[t.id]); });
    return b;
  }
  function rendreCote() {
    var c = $("cote");
    if (E.glisse) return;
    vider(c);
    if (E.aide) { c.hidden = false; c.className = "aide"; rendreAide(c); return; }
    c.className = "";
    if (E.piece === null || !E.vue) { c.hidden = true; return; }
    var p = E.vue.pieces[E.piece];
    c.hidden = false;
    c.appendChild(el("div", "mt", null, el("b", "", p.nom), el("i", "", (p.temperature !== null ? D.degres(p.temperature) + " · " : "") + p.tuiles.length + " appareil" + (p.tuiles.length > 1 ? "s" : ""))));
    var g = el("div", "tuiles"); p.tuiles.forEach(function (t) { g.appendChild(tuileBouton(t)); }); c.appendChild(g);
    if (!peutAgir()) return;
    var lampes = p.tuiles.filter(function (t) { return t.type === "lampe" && t.commandable && t.sait.indexOf("niveau") >= 0 && t.texte !== "indisponible"; }).slice(0, 4);
    if (lampes.length) { c.appendChild(el("div", "et", "Lumière")); var ca = el("div", "ca"); lampes.forEach(function (t) { ca.appendChild(reglage(t.nom, "", glissiere(typeof t.valeur === "number" ? t.valeur : 0, 0, 100, "am", pourcent, function (v) { regler(t.id, "niveau", v); }))); }); c.appendChild(ca); }
    var volets = p.tuiles.filter(function (t) { return t.type === "volet" && t.commandable && t.texte !== "indisponible"; }).slice(0, 2);
    if (volets.length) { c.appendChild(el("div", "et", "Volet")); var cv = el("div", "ca"); volets.forEach(function (t) { cv.appendChild(reglage(t.nom, "", glissiere(typeof t.valeur === "number" ? t.valeur : 0, 0, 100, "", pourcent, function (v) { regler(t.id, "niveau", v); }))); }); c.appendChild(cv); }
  }
  function rendreAide(c) {
    c.appendChild(el("div", "mt", null, el("b", "", "Souris et clavier"), el("i", "", "? rouvre cette aide")));
    function bloc(titre, lignes) { c.appendChild(el("div", "et", titre)); var ca = el("div", "ca"); lignes.forEach(function (l) { var d = el("span", "d"); (Array.isArray(l[1]) ? l[1] : []).forEach(function (k) { d.appendChild(k === "à" ? el("span", "", " à ") : el("kbd", "", k)); }); if (!Array.isArray(l[1])) d.textContent = l[1]; ca.appendChild(el("div", "rc", null, el("span", "", l[0]), d)); }); c.appendChild(ca); }
    bloc("Souris", [["Glisser", "tourner la maquette"], ["Molette", "zoomer"], ["Clic sur une pastille", "allumer, éteindre"], ["Clic droit, clic long", "la fiche"], ["Clic sur une pièce", "s'en approcher"], ["Double clic dans le vide", "toute la maison"]]);
    bloc("Clavier", [["Ouvrir Maison", ["Super", "M"]], ["Une pièce", ["1", "à", "9"]], ["Toute la maison", ["Échap"]], ["Tourner", ["←", "→"]], ["Zoomer", ["+", "−"]], ["Éteindre la pièce affichée", ["Ctrl", "E"]]]);
    c.appendChild(el("div", "et", "Placer les lampes et les meubles"));
    c.appendChild(el("div", "ca note", null, el("div", "r", null, icone("cadenas"), el("b", "", "Réservé à l'administrateur")), el("p", "", "Les places sont celles du mur et du téléphone : posées une fois, vues partout. Sur un poste sans ce droit, le bouton n'existe pas.")));
  }

  // ----- le haut et le bas de la scène -----
  function pilule(texte, picto, classe, faire) { var b = el("button", "pil" + (classe ? " " + classe : "")); b.type = "button"; if (picto) b.appendChild(icone(picto)); b.appendChild(el("span", "", texte)); b.addEventListener("click", faire); return b; }
  function rendreScene() {
    var hg = vider($("haut-gauche")), hd = vider($("haut-droite")), bas = vider($("gestes")), libre = peutAgir(), placer = A.placer.actif();
    $("scene").className = (E.exception === "loin" || E.exception === "injoignable" ? "loin" : "") + (E.vue && !E.vue.jour ? " nuit" : "") + (placer ? " placer" : "") + (!E.plan || !moteur ? " sansmaquette" : "");
    $("titre-texte").textContent = "Maison";
    $("titre-gestes").textContent = placer ? "" : "glisser : tourner · molette : zoomer · clic : allumer, éteindre · clic droit : la fiche";
    if (!E.vue || placer) return;
    if (E.piece === null) { hg.appendChild(el("span", "pg", null, el("b", "", "Toute la maison"))); hg.appendChild(el("span", "pg", E.vue.pieces.length + " pièce" + (E.vue.pieces.length > 1 ? "s" : ""))); }
    else { hg.appendChild(el("span", "pg", null, el("b", "", E.vue.pieces[E.piece].nom))); var retour = el("button", "pg", null, el("kbd", "", "Échap"), el("span", "", "toute la maison")); retour.type = "button"; retour.addEventListener("click", function () { choisir(null); }); hg.appendChild(retour); }
    var ko = toutes().filter(function (t) { return t.texte === "indisponible"; }).length;
    if (ko && E.fraiche) hg.appendChild(el("span", "pg al", ko + (ko > 1 ? " appareils ne répondent pas" : " appareil ne répond pas")));
    var volet = toutes().filter(function (t) { return t.type === "volet"; })[0];
    if (E.fraiche) hd.appendChild(el("span", "pg", (E.vue.jour ? "Jour" : "Nuit") + (volet ? " · volet " + (volet.actif ? "ouvert" : "fermé") : ""), icone(E.vue.jour ? "soleil" : "lune")));
    // L'aide « ? » : en haut à droite (croquis 217 : la rangée du bas ne porte que des gestes, sur une seule ligne).
    var aide = el("button", "pg aide" + (E.aide ? " on" : ""), "?"); aide.type = "button"; aide.setAttribute("aria-label", "Aide : souris et clavier");
    aide.addEventListener("click", function () { E.aide = !E.aide; rendre(); }); hd.appendChild(aide);
    if (!libre) return;
    bas.appendChild(pilule(E.piece === null ? "Tout éteindre" : "Éteindre la pièce", "lune", "", eteindre));
    var nomPiece = E.piece === null ? null : E.vue.pieces[E.piece].nom;
    var amb = E.vue.ambiances.filter(function (a) { return nomPiece === null || a.piece === null || a.piece === nomPiece; }).slice(0, 5);
    // Les titres « Ambiances » et « Volet » : en vue d'ensemble seulement (planche 1) ; en vue pièce, la place manque (planche 2).
    if (amb.length && E.piece === null) bas.appendChild(el("span", "et", "Ambiances"));
    amb.forEach(function (a) { bas.appendChild(pilule(a.nom, "ambiance", "", function () { ambiance(a.id); })); });
    var volets = (E.piece === null ? toutes() : E.vue.pieces[E.piece].tuiles).filter(function (t) { return t.type === "volet" && t.commandable && t.texte !== "indisponible"; });
    if (volets.length) { if (E.piece === null) bas.appendChild(el("span", "et", "Volet")); var pv = pilule(volets[0].actif ? "Fermer" : "Ouvrir", "volet", "", function () { basculer(volets[0].id); }); pv.setAttribute("aria-label", (volets[0].actif ? "Fermer" : "Ouvrir") + " le volet"); bas.appendChild(pv); }
    if (E.modifiable && E.plan && moteur) bas.appendChild(pilule("Placer", "placer", "", function () { A.placer.entrer(); }));
  }
  // Sans plan (ou sans dessin 3D) : la fenêtre marche sans maquette, les pièces en tuiles (planche 7).
  function rendreSansPlan() {
    var s = vider($("sansplan")), sans = !!E.vue && (!E.plan || !moteur);
    s.hidden = !sans;
    if (!sans) return;
    s.appendChild(el("h2", "", E.plan ? "La maquette ne se dessine pas ici" : "Aucun plan n'a été déposé"));
    s.appendChild(el("p", "", E.plan ? "Le dessin en trois dimensions n'est pas disponible sur cet écran. Les pièces et les appareils restent là." : "La maquette a besoin du plan de la maison, le même que celui du mur. En attendant, les pièces restent là."));
    if (!E.plan) {
      var texte = el("p", "comment", "Le plan est un fichier que le propriétaire dépose une fois sur la machine d'Igor, dans son dossier de données. Le mur, le téléphone et ce PC le lisent ensuite tous les trois. Sa forme est décrite dans la documentation d'Igor (« le plan de la maison »)."); texte.hidden = true;
      s.appendChild(pilule("Comment le déposer", "", "", function () { texte.hidden = !texte.hidden; })); s.appendChild(texte);
    }
    var g = el("div", "tuiles");
    (E.piece === null ? toutes() : E.vue.pieces[E.piece].tuiles).slice(0, 40).forEach(function (t) { g.appendChild(tuileBouton(t)); });
    s.appendChild(g);
  }
  // Les états d'exception (planche 7) : injoignable (dernière vue estompée, « Réessayer » seulement), verrouillé, sans le droit.
  function rendreException() {
    var x = vider($("exception")), q = E.exception;
    x.hidden = !q;
    document.body.classList.toggle("estompe", q === "loin" || q === "injoignable");
    if (!q) return;
    var textes = {
      loin: ["La maison est injoignable", (E.horsTunnel ? "Le tunnel n'est pas monté. " : "") + "Voici la dernière vue, à " + D.heure(E.a) + ". Rien ne peut être commandé d'ici pour l'instant."],
      injoignable: ["La maison est injoignable", (E.horsTunnel ? "Le tunnel n'est pas monté. " : "") + "Aucune vue n'a encore été lue depuis ce démarrage : il n'y a rien à montrer pour l'instant."],
      verrouille: ["L'écran est verrouillé", "La maison ne se montre pas sur un écran verrouillé."],
      pas_le_droit: ["Ce PC n'a pas le droit de voir la maison", "Le propriétaire d'Igor règle ce droit sur le site, page « Appareils »."],
      service_absent: ["Igor ne répond pas sur ce PC", "Le service d'Igor n'est pas joignable. S'il vient de redémarrer, fermez cette fenêtre et rouvrez-la (Super + M)."]
    }[q] || ["La maison est injoignable", ""];
    x.className = q === "loin" || q === "injoignable" || q === "service_absent" ? "al" : "";
    x.appendChild(icone(q === "verrouille" || q === "pas_le_droit" ? "cadenas" : "alerte")); x.appendChild(el("h2", "", textes[0])); x.appendChild(el("p", "", textes[1]));
    if (q === "loin" || q === "injoignable" || q === "service_absent") { var b = pilule("Réessayer", "", "or", function () { b.disabled = true; lire(true); }); x.appendChild(el("div", "r", null, b)); }
  }
  function rendre() {
    if (E.fiche && !tuileDe(E.fiche.id)) E.fiche = null;
    rendreColonne(); rendreScene(); rendreCote(); rendreSansPlan(); rendrePastilles(); rendreFiche(); rendreException();
    A.alarme.rendre(); A.placer.rendre();
    nourrir();
  }
  A.rendre = rendre;

  // ----- le clavier (planche 6) -----
  document.addEventListener("keydown", function (ev) {
    var champ = ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA");
    if (ev.key === "Escape") {
      ev.preventDefault();
      if (!$("question").hidden && questionner.fermer) questionner.fermer();
      else if (A.alarme.ouvert()) A.alarme.fermer();
      else if (E.fiche) fermerFiche();
      else if (E.aide) { E.aide = false; rendre(); }
      else if (!A.placer.actif()) choisir(null);
      return;
    }
    if (champ || ev.altKey || ev.metaKey) return;
    if (ev.ctrlKey) { if ((ev.key === "e" || ev.key === "E") && !A.placer.actif()) { ev.preventDefault(); eteindre(); } return; }
    if (/^[1-9]$/.test(ev.key) && !A.placer.actif()) { ev.preventDefault(); if (E.vue && E.vue.pieces[+ev.key - 1]) choisir(+ev.key - 1); return; }
    if (ev.key === "?") { E.aide = !E.aide; rendre(); return; }
    if (!moteur) return;
    var g = moteur.angle();
    if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") { ev.preventDefault(); moteur.aller(g[0] + (ev.key === "ArrowLeft" ? .35 : -.35), g[1], g[2]); }
    else if (ev.key === "ArrowUp" || ev.key === "ArrowDown") { ev.preventDefault(); moteur.aller(g[0], Math.max(.24, Math.min(1.5, g[1] + (ev.key === "ArrowUp" ? .15 : -.15))), g[2]); }
    else if (ev.key === "+" || ev.key === "=") moteur.aller(g[0], g[1], Math.min(2.4, g[2] * 1.2));
    else if (ev.key === "-" || ev.key === "−") moteur.aller(g[0], g[1], Math.max(.8, g[2] / 1.2));
  });
  document.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
  document.addEventListener("pointerdown", function (ev) { if (E.fiche && !$("fiche").contains(ev.target) && !(ev.target.closest && ev.target.closest(".pa, .tu"))) fermerFiche(); }, true);
  // Demi-écran : si la fenêtre devient plus haute que large, la maquette prend l'angle du mur (planche 5).
  window.addEventListener("resize", function () {
    var boite = $("maq"), d = boite.clientHeight > boite.clientWidth;
    if (!moteur || d === debout) return;
    debout = d; var r = d ? DEBOUT : PAYSAGE; moteur.repos(r); moteur.aller(r.a, r.i, moteur.angle()[2]);
  });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && pont && E.exception !== "pas_le_droit") lire(false); });

  A.placer = window.IgorPlacer(A); A.alarme = window.IgorAlarme(A);
  A.monter = monter; A.fermerFiche = fermerFiche; A.pilule = pilule;
  rendre();
  brancher();
})();
