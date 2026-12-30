// La fenêtre « Maison » d'Igor sur le PC (croquis 226) : le pont, la lecture, la maquette du mur, une pastille par
// appareil, la fiche, les gestes gardés. Autour du plan : commandes.js, alarme.js, placer.js ; les onglets sans plan : securite.js, son.js, images.js. Page EMBARQUÉE : elle ne connaît que le pont de l'hôte
// (`pont.demander`, les commandes de la maison) ; rien ne vient du réseau. Tout texte reçu est posé par
// `textContent` (donnees.js). Sans vue fraîche, AUCUN geste ne part : `peutAgir()` garde chaque commande.
(function () {
  "use strict";
  var D = window.IgorDonnees, el = D.el, vider = D.vider, icone = D.icone;
  var $ = function (id) { return document.getElementById(id); };
  var PAYSAGE = { a: -1.9, i: .9 }, DEBOUT = { a: -.62, i: .86 };
  var RELIRE_MS = 5000, REESSAYER_MS = 30000, APPUI_LONG_MS = 500;
  var ERREURS = {
    hors_ligne: "Maison hors ligne", pas_le_droit: "Action non autorisée", trop_de_demandes: "Igor est occupé",
    igor_indisponible: "Échec de l'action", requete_invalide: "Action impossible sur cet appareil", verrouille: "Écran verrouillé",
    service_absent: "Service d'Igor arrêté", occupe: "Igor est occupé", refuse: "Ordinateur non appairé", sans_confirmation: "Fenêtre de confirmation absente", erreur: "Échec de l'action", photo_impossible: "Photo non enregistrée", alarme_armee: "Alarme armée : ambiance impossible", trop_long: "Toujours en connexion", masquee: "Caméra masquée", aucune_camera: "Aucune caméra", non_regle: "Music Assistant absent"
  };
  // L'état de la page. Rien n'est gardé ailleurs : ni stockage, ni fichier.
  var E = { vue: null, a: null, fraiche: false, horsTunnel: false, plan: null, planTexte: "", rev: null, modifiable: false, piece: null, onglet: "maison", choisi: null, fiche: null, exception: null, glisse: false, occupe: 0 };
  var C = null, pont = null, moteur = null, pastilles = {}, minuterie = 0, planLu = false, debout = null, pieceVoulue = 0;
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
  // « occupe » : le pont n'a RIEN envoyé (trop de demandes en même temps). On repasse un peu après, sauf avec un code
  // d'alarme, qui ne reste jamais en attente dans la page.
  function demander(o, essai) {
    if (!pont) return Promise.resolve({ ok: false, erreur: "service_absent" });
    return pont.demander(o).then(function (r) {
      if (r.erreur !== "occupe" || o.code || (essai || 0) >= 12) return r;
      return new Promise(function (ok) { setTimeout(ok, 250); }).then(function () { return demander(o, (essai || 0) + 1); });
    });
  }
  function peutAgir() { return !!pont && E.fraiche && !!E.vue && !E.exception; }
  A.demander = function (o) { return demander(o); }; A.peutAgir = peutAgir;
  // Une page d'Igor (la colonne) : une autre fenêtre, que le service fait ouvrir.
  A.ouvrirPage = function (nom) { demander(A.placer.actif() ? { commande: "ouvrir_page", vers: nom, garder: true } : { commande: "ouvrir_page", vers: nom }).then(function (r) { if (!r.ok) dire("Page indisponible", true); }); };

  // ----- lire : le plan (une fois, puis sur demande), la vue (toutes les 5 s fenêtre visible) -----
  function lire(avecPlan) {
    clearTimeout(minuterie);
    var plan = avecPlan || !planLu ? demander({ commande: "maison_plan" }) : Promise.resolve(null);
    return Promise.all([plan, demander({ commande: "maison_vue" })]).then(function (r) {
      var p = r[0], v = r[1];
      if (v.erreur === "occupe" && E.vue) return;      // rien n'est parti : la vue d'avant reste, on relit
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
      if (E.piece !== null && (!E.vue || C.seule() || E.piece >= E.vue.pieces.length)) E.piece = null;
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
    E.vue = null; E.plan = null; E.planTexte = ""; E.rev = null; E.a = null; E.piece = null; E.onglet = "maison"; E.choisi = null; E.fiche = null; E.fraiche = false; planLu = false;
    if (moteur) { moteur.detruire(); moteur = null; }
    A.moteur = null; pastilles = {};
    A.securite.vider(); A.son.vider(); A.images.vider();
    ["fiche", "question", "alarme", "mot"].forEach(function (id) { $(id).hidden = true; });
    ["pieces", "onglets", "pastilles", "salon", "gestes", "fiche", "question", "alarme", "cote", "bandeau", "bac", "mot"].forEach(function (id) { vider($(id)); });
    $("titre-texte").textContent = "Maison";
    E.exception = "verrouille";
    rendre();
  }

  // ----- la maquette -----
  function toutes() { var l = []; if (E.vue) { E.vue.pieces.forEach(function (p) { l = l.concat(p.tuiles); }); l = l.concat(E.vue.ailleurs); } return l; }
  function tuileDe(id) { var l = toutes(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  A.toutes = toutes; A.tuileDe = tuileDe;
  // Un geste parti, pas encore confirmé : la tuile montre tout de suite où elle va ; la réponse (ou le refus) tranche.
  var route = {};
  A.enRoute = function (id) { return Object.prototype.hasOwnProperty.call(route, id) ? route[id] : null; };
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
  }
  var clicToile = null;
  function auClicToile(ev) {
    var c = clicToile; clicToile = null;
    if (!c || ev.button !== 0 || A.placer.actif() || Math.hypot(ev.clientX - c.x, ev.clientY - c.y) > 6 || ev.timeStamp - c.t > 400) return;
    fermerFiche();
    var s = moteur.sol(ev.clientX, ev.clientY, 0), i = s ? pieceAuPoint(s[0], s[1]) : null;
    if (i !== null && i !== E.piece) choisir(i);
  }
  function pieceAuPoint(x, y) {
    if (!E.plan || !E.vue) return null;
    for (var k = 0; k < E.plan.pieces.length; k++) {
      var b = E.plan.pieces[k].boite;
      if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) { var nom = D.sansAccent(E.plan.pieces[k].nom); for (var i = 0; i < E.vue.pieces.length; i++) if (D.sansAccent(E.vue.pieces[i].nom) === nom) return i; return null; }
    }
    return null;
  }
  // Une pièce choisie : le plan reste entier ; ses pastilles restent seules, ses commandes passent à droite.
  function choisir(i) {
    if (A.placer.actif()) return;
    E.piece = i === null || !E.vue || !E.vue.pieces[i] || C.seule() ? null : i;
    E.choisi = null;
    fermerFiche(); rendre();
  }
  A.choisir = choisir;
  function appliquerPieceVoulue() {
    if (!pieceVoulue && pieceVoulue !== 0) return;
    if (pieceVoulue === 0) return;
    if (E.vue && E.vue.pieces[pieceVoulue - 1]) { var i = pieceVoulue - 1; pieceVoulue = 0; E.piece = C.seule() ? null : i; rendre(); }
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
    if (E.fiche && pastilles[E.fiche.id]) placerFiche();
  }
  function rendrePastilles() {
    var calque = $("pastilles"), places = A.placer.places() || (E.plan ? E.plan.emplacements : {}), connus = {};
    if (!moteur || !E.vue) { vider(calque); pastilles = {}; return; }
    var liste = toutes().map(function (t) { return { t: t, type: t.type }; });
    A.placer.enPlus().forEach(function (a) { if (!tuileDe(a.id)) liste.push({ t: { id: a.id, nom: a.nom, type: a.type, actif: false, commandable: false, texte: "" }, type: a.type }); });
    liste.forEach(function (x) {
      var t = x.t;
      if (!places[t.id]) return;
      connus[t.id] = true;
      var n = pastilles[t.id], part = A.enRoute(t.id);
      if (!n) { n = pastilles[t.id] = el("button", "pa"); n.type = "button"; n.appendChild(icone(t.type)); n.appendChild(el("u")); gestesPastille(n, t.id); calque.appendChild(n); }
      var ko = t.texte === "indisponible";
      n.className = "pa" + ((part ? part.vers : t.actif) && E.fraiche ? " on" : "") + (part ? " part" : "") + (ko ? " ko" : "") + (!A.placer.actif() && !C.montre(t.id) ? " loin" : "") + (E.fiche && E.fiche.id === t.id ? " sel" : "") + (A.placer.actif() ? " place" : "");
      n.title = ""; n.setAttribute("aria-label", t.nom + (t.texte ? ", " + D.etat(t) : ""));
      n.lastChild.textContent = A.placer.actif() || ko ? t.nom + (ko ? " · Hors ligne" : "") : "";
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
      if (r.erreur === "a_confirmer" && typeof r.question === "string" && typeof r.confirme === "string") { if (demande.id && A.enRoute(demande.id)) { delete route[demande.id]; rendre(); } return questionner(r.question).then(function (oui) {
        if (!oui) return { ok: false, erreur: "annule" };
        var suite = {}; Object.keys(demande).forEach(function (k) { suite[k] = demande[k]; }); suite.confirme = r.confirme;
        return agir(suite);        // un jeton refusé rend une nouvelle question : elle est reposée, jamais devinée
      }); }
      if (r.erreur === "verrouille") { exception("verrouille"); return r; }
      if (r.erreur === "annule") { dire(""); return r; }      // refusée dans la fenêtre du service
      dire(ERREURS[r.erreur] || ERREURS.erreur, true);
      if (r.erreur === "hors_ligne" || r.erreur === "service_absent") lire(false);
      return r;
    });
  }
  A.agir = agir;
  function questionner(texte) {
    return new Promise(function (ok) {
      var q = vider($("question")), oui = el("button", "b or", "Confirmer"), non = el("button", "b", "Annuler");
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
    if (!peutAgir() || A.enRoute(id)) return Promise.resolve(null);
    route[id] = { vers: !t.actif };
    rendre();
    function arrivee(r) { delete route[id]; if (!r || !r.ok) rendre(); return r; }
    return agir({ commande: "maison_action", id: id, action: "basculer" }).then(arrivee, function (e) { arrivee(null); throw e; }).then(apresAction);
  }
  function regler(id, quoi, valeur) { return agir({ commande: "maison_action", id: id, action: "regler", quoi: quoi, valeur: valeur }).then(apresAction); }
  // « Tout éteindre » : la route « éteindre » du site, sans confirmation (c'est lui qui choisit les lampes).
  function toutEteindre() {
    if (!peutAgir()) return;
    agir({ commande: "maison_eteindre" }).then(function (r) { if (r.ok) dire(r.eteintes ? r.eteintes + (r.eteintes > 1 ? " lampes éteintes" : " lampe éteinte") : "Aucune lampe allumée"); apresAction(r); });
  }
  // Les demandes d'une liste, une à une ; la première refusée arrête la suite.
  function uneAUne(liste, faire) { return (function suivant() { var t = liste.shift(); if (!t) { rendre(); return Promise.resolve(); } return faire(t).then(function (r) { return r && r.ok ? suivant() : undefined; }); })(); }
  // Une série à la fois : un double clic rebasculerait ce que le premier vient d'éteindre.
  var enSerie = false;
  function serie(choisir, faire) {
    if (!peutAgir() || enSerie) return;
    enSerie = true;
    function fini() { enSerie = false; }
    lire(false).then(function () { return peutAgir() ? uneAUne(choisir(), faire) : undefined; }).then(fini, fini);
  }
  function tuilesDe(nom) { if (nom === null) return toutes(); var p = E.vue.pieces.filter(function (x) { return x.nom === nom; })[0]; return p ? p.tuiles : []; }
  function nomPiece() { return E.vue && E.piece !== null ? E.vue.pieces[E.piece].nom : null; }
  // Une pièce : ses lampes allumées, relues à l'instant.
  function eteindrePiece() {
    if (!peutAgir() || E.piece === null) return;
    var nom = nomPiece();
    serie(function () { return tuilesDe(nom).filter(function (t) { return t.type === "lampe" && t.actif && C.joignable(t); }); }, function (t) { return basculer(t.id); });
  }
  // Les volets de la pièce choisie, ou de toute la maison, relus à l'instant : à 0 ou à 100 s'ils ont une position, sinon ils basculent.
  function volets(ouvrir) {
    var nom = nomPiece();
    serie(function () { return tuilesDe(nom).filter(function (t) { return t.type === "volet" && C.joignable(t) && (ouvrir ? !t.actif : t.actif); }); }, function (t) { return typeof t.valeur === "number" ? regler(t.id, "niveau", ouvrir ? 100 : 0) : basculer(t.id); });
  }
  function ambiance(id) { agir({ commande: "maison_ambiance", id: id }).then(function (r) { if (r.ok) dire("Ambiance activée"); apresAction(r); }); }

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
  function pourcent(v) { return Math.round(v) + " %"; }
  function kelvins(v) { return String(Math.round(v / 50) * 50).replace(/(\d)(\d{3})$/, "$1 $2") + " K"; }

  // ----- la fiche d'un appareil -----
  function ouvrirFiche(id) { if (!tuileDe(id) || A.placer.actif()) return; E.fiche = { id: id }; rendreFiche(); rendrePastilles(); }
  function fermerFiche() { if (!E.fiche) return; E.fiche = null; $("fiche").hidden = true; vider($("fiche")); rendrePastilles(); }
  function placerFiche() {
    var f = $("fiche"), n = pastilles[E.fiche.id], s = $("scene"), z = $("zone"), pose = n && !n.hidden && !n.classList.contains("loin") && !s.hidden;
    var x = s.offsetLeft + (pose ? parseFloat(n.style.left) : s.clientWidth / 2), y = s.offsetTop + (pose ? parseFloat(n.style.top) : s.clientHeight / 2), fl = f.offsetWidth, fh = f.offsetHeight, l = z.clientWidth, h = z.clientHeight;
    var gauche = x + 44 + fl > l ? x - 44 - fl : x + 44;
    f.style.left = Math.max(0, Math.min(l - fl, gauche)) + "px"; f.style.top = Math.max(0, Math.min(h - fh, y - fh / 3)) + "px";
  }
  function rendreFiche() {
    var f = $("fiche");
    if (!E.fiche) { f.hidden = true; return; }
    var t = tuileDe(E.fiche.id);
    if (!t) { fermerFiche(); return; }
    if (E.glisse) return;
    window.IgorFondre.enfants(f, function (neuve) { remplirFiche(neuve, t); });
    f.hidden = false; placerFiche();
  }
  function remplirFiche(f, t) {
    var part = A.enRoute(t.id), libre = peutAgir() && C.joignable(t), on = (part ? part.vers : t.actif) && E.fraiche;
    var itr = el("button", "inter" + (on ? " on" : ""), null, el("i")); itr.type = "button"; itr.disabled = !libre; itr.setAttribute("role", "switch"); itr.setAttribute("aria-checked", String(on)); itr.setAttribute("aria-label", t.nom);
    itr.onclick = function () { basculer(t.id); };
    f.appendChild(el("div", "tete", null, el("h3", "", t.nom, el("i", "", !E.fraiche ? "–" : part ? D.enCours(t, part.vers) : D.etat(t))), itr));
    function regle(nom, paire) { f.appendChild(el("div", "rgl", null, el("b", "", nom), paire[1])); paire[0].dataset.entier = ""; f.appendChild(paire[0]); }
    if (libre && (t.sait.indexOf("niveau") >= 0 || t.type === "volet")) regle(t.type === "volet" ? "Ouverture" : "Intensité", glissiere(typeof t.valeur === "number" ? t.valeur : 0, 0, 100, "niveau", pourcent, function (v) { regler(t.id, "niveau", v); }));
    if (libre && t.sait.indexOf("blanc") >= 0 && t.blanc) regle("Blanc", glissiere(t.blanc.k === null ? (t.blanc.min + t.blanc.max) / 2 : t.blanc.k, t.blanc.min, t.blanc.max, "chaud", kelvins, function (v) { regler(t.id, "blanc", v); }));
    if (libre && t.sait.indexOf("couleur") >= 0) {
      f.appendChild(el("div", "rgl", null, el("b", "", "Couleur")));
      var tts = el("div", "tts");
      D.PALETTE.forEach(function (c, rang) {
        var b = el("button", "tt" + (t.couleur && t.couleur.join() === c.join() ? " on" : "")); b.type = "button"; b.style.background = "rgb(" + c.join(",") + ")"; b.setAttribute("aria-label", "Couleur " + (rang + 1));
        b.onclick = function () { regler(t.id, "couleur", rang); };
        tts.appendChild(b);
      });
      f.appendChild(tts);
    }
  }

  // Les états d'exception : injoignable (dernière vue estompée, « Réessayer » seulement), verrouillé, sans le droit.
  function rendreException() {
    var x = vider($("exception")), q = E.exception;
    x.hidden = !q;
    document.body.classList.toggle("estompe", q === "loin" || q === "injoignable");
    if (!q) return;
    var tunnel = E.horsTunnel ? "Tunnel déconnecté" : "", vue = E.a === null ? "" : "Dernière vue à " + D.heure(E.a);
    var textes = {
      loin: ["Maison hors ligne", [tunnel, vue].filter(Boolean).join(" · ")], injoignable: ["Maison hors ligne", tunnel], verrouille: ["Écran verrouillé", ""],
      pas_le_droit: ["Accès à la maison non autorisé", ""], service_absent: ["Service d'Igor arrêté", ""]
    }[q] || ["Maison hors ligne", ""];
    x.className = "flotte" + (q === "loin" || q === "injoignable" || q === "service_absent" ? " al" : "");
    x.appendChild(icone(q === "verrouille" || q === "pas_le_droit" ? "cadenas" : "alerte")); x.appendChild(el("h2", "", textes[0])); if (textes[1]) x.appendChild(el("p", "", textes[1]));
    if (q === "loin" || q === "injoignable" || q === "service_absent") { var b = C.bouton("Réessayer", "", "or", function () { b.disabled = true; lire(true); }); x.appendChild(el("div", "r", null, b)); }
  }
  function rendreScene() {
    var placer = A.placer.actif(), p = $("placer");
    $("titre-texte").textContent = placer ? "Placer" : "Maison";
    $("scene").className = (E.exception === "loin" || E.exception === "injoignable" ? "loin" : "") + (placer ? " placer" : "");
    p.hidden = placer || !peutAgir() || !E.modifiable || !E.plan || !moteur;
  }
  function rendre() {
    if (E.fiche && !tuileDe(E.fiche.id)) E.fiche = null;
    rendreScene(); C.rendre(); rendrePastilles(); rendreFiche(); rendreException();
    A.securite.rendre(); A.son.rendre(); A.alarme.rendre(); A.placer.rendre();
    nourrir();
  }
  A.rendre = rendre;

  // ----- le clavier -----
  document.addEventListener("keydown", function (ev) {
    var champ = ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA");
    if (ev.key === "Escape") {
      ev.preventDefault();
      if (!$("question").hidden && questionner.fermer) questionner.fermer();
      else if (A.alarme.ouvert()) A.alarme.fermer();
      else if (E.fiche) fermerFiche();
      else if (!A.placer.actif()) choisir(null);
      return;
    }
    if (champ || ev.altKey || ev.metaKey || C.salon()) return;
    if (ev.ctrlKey) { if ((ev.key === "e" || ev.key === "E") && !A.placer.actif()) { ev.preventDefault(); if (E.piece === null) toutEteindre(); else eteindrePiece(); } return; }
    if (/^[1-9]$/.test(ev.key) && !A.placer.actif()) { ev.preventDefault(); if (E.vue && E.vue.pieces[+ev.key - 1]) choisir(+ev.key - 1); return; }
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
  // L'élan du pavé tactile (elan.py) est pour les listes : il ne fait pas zoomer la maquette.
  document.addEventListener("wheel", function (e) { if (e.metaKey && e.target.tagName === "CANVAS") { e.stopPropagation(); e.preventDefault(); } }, { capture: true, passive: false });
  document.addEventListener("visibilitychange", function () { A.securite.rendre(); A.son.rendre(); if (document.visibilityState === "visible" && pont && E.exception !== "pas_le_droit") lire(false); });

  A.monter = monter; A.fermerFiche = fermerFiche; A.ouvrirFiche = ouvrirFiche; A.glissiere = glissiere; A.pourcent = pourcent; A.kelvins = kelvins;
  A.basculer = basculer; A.regler = regler; A.ambiance = ambiance; A.toutEteindre = toutEteindre; A.eteindrePiece = eteindrePiece; A.volets = volets;
  C = window.IgorCommandes(A); A.bouton = C.bouton; A.serrure = C.serrure;
  A.placer = window.IgorPlacer(A); A.images = window.IgorImages(A); A.alarme = window.IgorAlarme(A); A.securite = window.IgorSecurite(A); A.son = window.IgorSon(A);
  $("placer").appendChild(icone("placer")); $("placer").appendChild(el("span", "", "Placer")); $("placer").addEventListener("click", function () { A.placer.entrer(); });
  rendre();
  brancher();
})();
