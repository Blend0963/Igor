// Homelab, l'habillage du terminal (croquis 237) : les onglets, les gestes, le volet, le plein écran, la colonne de la machine.
// Le terminal lui-même est un composant natif posé AU-DESSUS de la page : ici, seulement le trou où il se place. Aucun octet
// du terminal ne passe par la page. Une commande s'écrit à l'invite et ne part pas : la personne appuie sur Entrée.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, P = H.poste, K = H.pt, el = K.el, b = K.b, rd = K.rd;
  var V = {};                    // les morceaux montés : { hote, mode ("volet" ou "onglet"), term, ong, bande, milieu, ges, trou, dos }
  var S = { choisir: "", avis: null, ecrites: {}, recentes: {}, ordre: [], precedent: "", vu: "", attendue: null, demande: null, empreinte: null, tues: {}, conteneur: null };
  var T = H.term = { voletOuvert: false, plein: false, igor: false };

  // ----- ce qui est en vue -----
  function actif() { return P.etat ? P.onglet(P.etat.actif) : null; }
  function deux() { return P.etat && P.etat.deux ? P.onglet(P.etat.deux) : null; }
  function nom() { return P.etat ? P.etat.actif : ""; }
  T.actif = actif; T.S = S;
  T.enVue = function () { return !!V.hote && document.contains(V.hote); };
  // Où tombe ce qu'on écrit : la machine en vue, et celle d'à côté quand on écrit dans les deux. Une question ne vaut que pour sa cible.
  function cible() { return P.etat ? [P.etat.actif, P.etat.ensemble && P.etat.deux ? P.etat.deux : ""].join("\n") : ""; }
  T.dire = function (texte, commande) {
    S.avis = { texte: texte, commande: commande || "" };
    clearTimeout(T.dire.t); T.dire.t = setTimeout(function () { S.avis = null; dessiner(); }, commande ? 20000 : 8000);
    if (T.enVue() && V.trou) dessiner(); else I.dire(texte);
  };
  function erreur(r, commande) { if (r.erreur !== "annule") T.dire(P.phrase(r.erreur), commande); }
  function geste(commande, champs, ensuite) { return P.appel(commande, champs).then(function (r) { if (!r.ok) erreur(r); else if (ensuite) ensuite(r); return r; }); }

  // ----- la place du vrai terminal -----
  var manuel = false, prevu = 0, couvertAvant = false;
  function enMouvement(n) {
    for (; n && n !== document.documentElement; n = n.parentElement) {
      var l = n.getAnimations ? n.getAnimations() : [];
      for (var i = 0; i < l.length; i++) if (l[i].playState === "running" && l[i].timeline === document.timeline && l[i].effect && l[i].effect.getComputedTiming().endTime !== Infinity) return l[i];
    }
    return null;
  }
  // Un dialogue, une recherche ou un menu passe devant : on regarde ce qui est vraiment au-dessus du trou.
  function couvert(t, r) {
    return [[.5, .5], [.02, .03], [.98, .03], [.02, .97], [.98, .97]].some(function (p) { var d = document.elementFromPoint(r.left + r.width * p[0], r.top + r.height * p[1]); return !d || (d !== t && !t.contains(d)); });
  }
  function placer() {
    prevu = 0;
    var t = V.trou, r, a;
    if (!t || !document.contains(t)) { couvertAvant = false; return cacher(); }
    if ((a = enMouvement(t))) { a.finished.then(planifier, planifier); return cacher(); }      // on place à la fin du mouvement
    r = t.getBoundingClientRect();
    if (r.width < 60 || r.height < 24) return cacher();
    if (manuel || couvert(t, r)) { couvertAvant = true; return cacher(); }
    var x = Math.round(r.left), y = Math.round(r.top);
    if (!document.body.classList.contains("terminal-la")) document.body.classList.add("terminal-la");
    P.placer({ x: x, y: y, l: Math.round(r.right) - x, h: Math.round(r.bottom) - y });
    if (couvertAvant || S.aPrendre) { couvertAvant = false; S.aPrendre = false; P.prendre(); }      // le clavier revient au terminal
  }
  // `classList` réécrit l'attribut même sans rien changer, et l'observateur d'en dessous le verrait : on ne touche qu'à ce qui change.
  function cacher() { if (document.body.classList.contains("terminal-la")) document.body.classList.remove("terminal-la"); P.placer(null); }
  function planifier() { if (!prevu) prevu = requestAnimationFrame(placer); }
  T.placer = planifier;
  T.recouvert = function (oui) { manuel = oui === true; if (manuel) { couvertAvant = !!V.trou; cacher(); } else planifier(); };
  function clavier() { S.aPrendre = true; planifier(); }
  T.clavier = clavier;
  new MutationObserver(function () { if (V.trou) planifier(); }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "style"] });
  window.addEventListener("resize", function () { caler(); planifier(); });
  document.addEventListener("scroll", function () { if (V.trou) planifier(); }, true);
  ["animationend", "transitionend"].forEach(function (n) { document.addEventListener(n, function () { if (V.trou) planifier(); }); });
  var taille = window.ResizeObserver ? new ResizeObserver(planifier) : null;

  // ----- aller à une machine -----
  // Montrer le terminal là où l'on est : l'onglet Terminal, ou le volet au bas de la page (la Configuration n'en a pas).
  function montrer() {
    if (H.etat.onglet === "config") return H.ouvrir("terminal");
    if (H.etat.onglet === "terminal") return dessiner();
    if (!T.voletOuvert) { T.voletOuvert = true; T.volet(S.conteneur); }
    dessiner();
  }
  T.montrer = montrer;
  function ouvrir(n, commande) {
    S.choisir = ""; S.attendue = commande ? { nom: n, commande: commande, depuis: Date.now() } : null;
    montrer();
    return P.appel("ouvrir", { nom: n }).then(function (r) {
      if (r.ok) { clavier(); suite(); } else { S.attendue = null; if (r.erreur === "machine_inconnue") H.config.ajouter({ nom: n }, commande); else erreur(r, commande); }
      return r;
    });
  }
  T.ouvrir = ouvrir;
  // Le bouton « Terminal » d'une fiche. Il agit toujours : le terminal, sinon le formulaire prérempli, sinon la raison.
  T.ouvrirPour = function (element, commande) {
    S.question = null;
    if (!P.etat) { S.apresEtat = [element, commande]; montrer(); return; }
    var e = P.element(element), m = P.machineDe(element);
    if (m) ouvrir(m.nom, commande); else H.config.ajouter(e || (typeof element === "string" ? { nom: element } : element) || {}, commande);
  };
  T.sait = function (element) { return P.machineDe(element) !== null; };
  // Une commande demandée avec la machine s'écrit dès que son invite est là.
  function suite() {
    var a = S.attendue, o = a && P.onglet(a.nom);
    if (!a || !o || o.lien !== "ouverte" || nom() !== a.nom) return;
    if (o.etat === "inconnu" && Date.now() - a.depuis < 4000) { setTimeout(suite, 1000); return; }
    S.attendue = null; ecrire(a.commande);
  }
  function fermer(n) {
    P.appel("fermer", { nom: n }).then(function (r) {
      if (r.ok) return clavier();
      if (r.erreur !== "a_confirmer") return erreur(r);
      K.dialogue("Fermer " + titre(n) + " ?", [el("p", null, "Une commande est en cours. La fermeture de l'onglet l'interrompt.")], [b("Annuler", H.fermerDialogue), b("Fermer", function () { H.fermerDialogue(); geste("fermer", { nom: n, confirme: true }, clavier); }, "danger")]);
    });
  }
  function titre(n) { var o = P.onglet(n) || P.machine(n); return o ? o.titre : n; }
  function reconnecter() { geste("reconnecter", { nom: nom() }, clavier); }
  function diviser(avec) {
    if (deux()) return geste("diviser", { nom: null }, clavier);
    var autres = P.etat.onglets.filter(function (o) { return o.nom !== nom(); }), p = avec || (autres.filter(function (o) { return o.nom === S.precedent && o.lien === "ouverte"; })[0] || autres.filter(function (o) { return o.lien === "ouverte" && o.nom !== "local"; })[0] || autres[0] || {}).nom;
    if (!p || (!avec && p === "local" && P.etat.machines.length > (nom() === "local" ? 0 : 1))) { S.choisir = "deux"; return dessiner(); }
    S.choisir = ""; geste("diviser", { nom: p }, clavier);
  }
  function voisin(sens) {
    if (!P.etat) return;
    var l = P.etat.onglets, i = l.map(function (o) { return o.nom; }).indexOf(nom());
    if (l.length > 1) ouvrir(l[(i + sens + l.length) % l.length].nom);
  }

  // ----- écrire à l'invite : jamais envoyé d'ici -----
  // La question d'une commande risquée garde SA machine : la réponse n'écrit jamais ailleurs, et une question remplacée, refusée
  // ou dont l'onglet a changé ne s'écrit plus, même si l'instantané demandé pour elle finit après.
  function ecrire(texte, etape) { return poser({ nom: nom(), texte: texte, etape: etape === true }, false); }
  T.ecrire = ecrire; T.poser = poser;
  function poser(d, sur) {
    var o = P.onglet(d.nom), rang = o && o.derniere ? o.derniere.rang : 0;
    if (!o) return Promise.resolve(T.dire(P.phrase(P.etat ? "onglet_ferme" : "poste_absent"), d.texte));
    return P.appel(d.chemin ? "supprimer" : "ecrire", Object.assign({ nom: d.nom, confirme: sur === true }, d.chemin ? { chemin: d.chemin } : { texte: d.texte })).then(function (r) {
      if (r.ok) { if (d.etape) S.ecrites[d.nom + "\n" + d.texte] = rang; if (d.nom === nom()) clavier(); dessiner(); }
      else if (d.nom !== nom()) T.dire("Commande non écrite : autre onglet en vue");
      else if (r.erreur === "a_confirmer") demander(Object.assign({}, d, { texte: r.texte || d.texte }));
      else erreur(r, d.texte);
    });
  }
  // Deux machines peuvent porter le même nom : la question dit sur quel serveur est celle de l'instantané.
  function surServeur(n) { var e = P.elementDe(P.machine(n)), h = e && e.hote ? H.liste(H.etat.h && H.etat.h.elements).filter(function (x) { return x.id === e.hote; })[0] : null; return h ? "(serveur " + h.nom + ") " : ""; }
  function demander(d) {
    var boite = null, q = S.demande = { cible: cible(), d: d }, noms = d.chemin ? [d.nom] : q.cible.split("\n").filter(Boolean), seul = noms.length === 1 && d.nom !== "local";
    var valide = function () { return S.demande === q && q.cible === cible() && !!boite && document.contains(boite); };
    var partir = function () { if (!valide()) { S.demande = null; H.fermerDialogue(); return T.dire("Commande non écrite : autre onglet en vue"); } S.demande = null; H.fermerDialogue(); poser(d, true); };
    var instantane = b("Créer un instantané et écrire", function () {
      instantane.disabled = ecrit.disabled = true; instantane.textContent = "Instantané en cours";
      var m = P.machine(d.nom), e = P.elementDe(m);
      I.demander("homelab_aide", Object.assign({ quoi: "instantane", machine: e ? P.nomDe(e.nom) : d.nom }, e ? { id: e.id } : {})).then(function (r) {
        if (r.ok) { if (valide()) partir(); else T.dire("Instantané créé, commande non écrite"); return; }
        if (!valide()) return T.dire(P.phrase(r.erreur));
        instantane.disabled = ecrit.disabled = false; instantane.textContent = "Créer un instantané et écrire"; note.textContent = P.phrase(r.erreur); note.hidden = false;
      });
    }, "cl2"), ecrit = b("Écrire", partir, seul ? "" : "cl2"), note = el("p", "rge"), annuler = b("Annuler", function () { S.demande = null; H.fermerDialogue(); });
    note.hidden = true; annuler.dataset.premier = "1";
    boite = K.dialogue("Écrire sur " + noms.map(titre).join(" et ") + " ?", [el("p", null, null, [el("code", null, d.texte)]), el("p", null, "La commande ne part qu'avec la touche Entrée." + (seul ? " Un instantané " + surServeur(d.nom) + "permet de revenir en arrière." : "")), note], [annuler, ecrit, seul ? instantane : null], true);
  }
  // Une étape d'Igor est finie quand la dernière commande finie est la sienne, après qu'on l'a écrite. Comment elle a fini :
  // « faite » (code 0 seulement), « echec », « interrompue » (Ctrl+C) ou « inconnue » ; "" tant qu'elle ne l'est pas.
  T.finie = function (commande) { var r = S.ecrites[nom() + "\n" + commande]; return typeof r === "string" ? r : ""; };
  function suivreEtapes() {
    P.etat.onglets.forEach(function (o) {
      var d = o.derniere;
      if (!d) return;
      var cle = o.nom + "\n" + d.commande, l = S.recentes[o.nom] = S.recentes[o.nom] || { rang: null, l: [] };
      if (typeof S.ecrites[cle] === "number" && d.rang > S.ecrites[cle]) S.ecrites[cle] = d.code === 0 ? "faite" : d.code === 130 ? "interrompue" : typeof d.code === "number" ? "echec" : "inconnue";
      if (l.rang !== d.rang) { l.rang = d.rang; if (d.commande && d.commande.length <= 500) l.l = [d.commande].concat(l.l.filter(function (c) { return c !== d.commande; })).slice(0, 5); }
    });
  }

  // ----- l'empreinte d'une machine jamais vue -----
  function lireEmpreinte(n) {
    if (S.empreinte && S.empreinte.nom === n) return;
    var e = S.empreinte = { nom: n, attend: true };
    P.appel("cle", { nom: n }).then(function (r) { if (S.empreinte !== e) return; e.attend = false; if (r.ok) { e.empreinte = r.empreinte; e.genre = r.genre; } else e.erreur = P.phrase(r.erreur); dessiner(); });
  }
  function installer(n) { return geste("cle_installer", { nom: n }, function () { S.choisir = ""; montrer(); T.dire("Commande écrite dans Local, à valider avec la touche Entrée"); clavier(); }); }
  T.installer = installer;
  // Une ligne à écrire dans « Local » (créer une clé, l'ajouter à l'agent).
  T.dansLocal = function (commande) { return ouvrir("local", commande); };

  // ----- ce qui empêche d'aller plus loin : une phrase, et son bouton -----
  function souci(o) {
    var n = o.nom, t = o.titre, m = P.machine(n), e = P.elementDe(m), eteinte = e && e.etat === "off" ? t + " est arrêtée d'après Igor. " : "";
    var refaire = b(n === "local" ? "Rouvrir" : "Reconnecter", reconnecter, "pt cl2"), verifier = b("Vérifier la connexion", function () { H.config.montrer(n, true); }, "pt"), cle = b("Installer la clé", function () { installer(n); }, "pt cl2");
    if (o.lien === "connexion") return o.motDePasse
      ? { ton: "amb", dit: "Mot de passe demandé", plus: "À saisir dans le terminal : il ne passe ni par la page, ni par Igor. Avec la clé installée, il n'est plus demandé.", b: [cle] }
      : { dit: "Connexion en cours", plus: m ? m.utilisateur + ", " + m.adresse : "", b: [b("Annuler", function () { fermer(n); }, "pt")] };
    if (o.lien === "ouverte") return o.cleAbsente && !S.tues[n] ? { dit: "Clé absente", plus: "La machine a demandé un mot de passe.", b: [cle, rd("croix", "Fermer", function () { S.tues[n] = true; dessiner(); clavier(); })] } : null;
    if (o.lien === "perdue") return { ton: "rge", dit: "Connexion perdue", plus: eteinte || "Le réseau ou la machine s'est arrêté.", b: [refaire] };
    if (o.lien === "terminee") return { dit: "Session terminée", plus: "", b: [refaire, n === "local" ? null : b("Fermer l'onglet", function () { fermer(n); }, "pt")] };
    if (o.lien === "cle_changee") return { ton: "rge", dit: "Danger : empreinte modifiée, connexion refusée", plus: "Machine réinstallée, ou connexion interceptée. À vérifier sur la machine elle-même, avant de retirer son ancienne empreinte de ~/.ssh/known_hosts.", b: [b("Reconnecter", reconnecter, "pt"), verifier] };
    if (o.lien === "cle_inconnue") {
      lireEmpreinte(n);
      var x = S.empreinte;
      return { ton: "amb", dit: "Première connexion", code: x.empreinte, plus: x.attend ? "Lecture de l'empreinte" : x.erreur || "À comparer avec l'empreinte affichée sur la machine elle-même.",
        b: [x.empreinte ? b("Accepter l'empreinte", function () { var v = x.empreinte; S.empreinte = null; geste("cle_accepter", { nom: n, empreinte: v }, clavier); }, "pt cl2") : null, x.erreur ? b("Réessayer", function () { S.empreinte = null; dessiner(); }, "pt cl2") : null, b("Fermer l'onglet", function () { fermer(n); }, "pt")] };
    }
    if (o.cleAbsente) return { ton: "rge", dit: "Clé refusée par la machine", plus: "", b: [cle, b("Reconnecter", reconnecter, "pt"), verifier] };
    return { ton: "rge", dit: "Connexion impossible", plus: eteinte + "Adresse, port ou pare-feu à vérifier.", b: [refaire, verifier] };
  }
  // Sans igor-poste, aucun terminal : la page dit pourquoi, et quoi faire.
  T.absence = function () {
    var q = { desactive: ["Terminal non activé", "À ajouter à la configuration NixOS, puis à appliquer :", "igor.poste.enable = true;"],
      arrete: ["Service du terminal arrêté", "Il redémarre de lui-même. Si l'arrêt dure, à lancer dans un terminal du bureau :", "systemctl --user restart igor-poste"],
      refuse: ["Fenêtre refusée par le service du terminal", "Leurs versions diffèrent. Appliquer la configuration NixOS, puis ouvrir une nouvelle session. À vérifier aussi :", "igor.poste.enable = true;"],
      ancien: ["Fenêtre Homelab à mettre à jour", "Cette version de la fenêtre n'a pas de terminal. À appliquer :", "sudo nixos-rebuild switch"] }[P.absent];
    if (!q) return el("div", "seul", null, [el("b", null, "Connexion au service du terminal")]);
    var verifier = b("Vérifier de nouveau", function () {
      var avant = P.absent; P.verifier(); verifier.disabled = true;
      setTimeout(function () { verifier.disabled = false; if (P.absent === avant) mot.textContent = "Vérifié à l'instant : aucun changement"; }, 2500);
    }, "cl2"), mot = el("small", "dx");
    return el("div", "seul", null, [el("b", null, q[0]), el("p", null, q[1]), el("code", "lisible", q[2]), verifier, mot]);
  };

  // ----- dessiner -----
  function barre(h) {
    var a = actif(), l = P.etat ? P.etat.onglets : [];
    K.poser(h, [l.map(function (o) { return [o.nom, o.titre, o.lien, o.etat === "occupe"]; }), nom(), S.choisir, P.etat && P.etat.deux, P.etat && P.etat.ensemble, T.igor, V.mode, T.plein, P.absent, !!P.etat], function () {
      var rangee = K.bords(el("div", "ongs"), true); rangee.setAttribute("role", "tablist");
      l.forEach(function (o) {
        var ici = a && o.nom === a.nom && !S.choisir, ton = o.lien === "ouverte" ? (o.etat === "occupe" ? "occ" : "") : o.lien === "connexion" || o.lien === "cle_inconnue" ? "occ" : o.lien === "terminee" ? "gris" : "ko";
        var u = K.clic(el("button", ici ? "on" : "", null, [o.nom === "local" ? null : el("i", ton), document.createTextNode(o.titre)]), function () { ouvrir(o.nom); });
        u.setAttribute("role", "tab"); u.setAttribute("aria-selected", ici ? "true" : "false"); K.cle(u, "o:" + o.nom);
        u.addEventListener("auxclick", function (ev) { if (ev.button === 1 && o.nom !== "local") fermer(o.nom); });
        rangee.appendChild(u);
        if (ici && o.nom !== "local") { var x = K.clic(el("button", "clo", null, [K.ic("croix")]), function () { fermer(o.nom); }); x.title = "Fermer l'onglet"; x.setAttribute("aria-label", "Fermer l'onglet " + o.titre); rangee.appendChild(K.cle(x, "x")); }
      });
      h.appendChild(rangee);
      if (P.etat) { var plus = K.clic(el("button", "rnd" + (S.choisir ? " on" : ""), null, [K.ic("plus")]), function () { S.choisir = S.choisir ? "" : "onglet"; dessiner(); if (!S.choisir) clavier(); }); plus.title = "Nouvel onglet"; plus.setAttribute("aria-label", "Nouvel onglet"); h.appendChild(K.cle(plus, "plus")); }
      h.appendChild(el("span", "esp"));
      if (P.etat) {
        h.appendChild(K.cle(K.clic(el("button", "bi" + (T.igor ? " on" : ""), null, [K.oeil(), document.createTextNode("Igor")]), function () { T.igor = !T.igor; dessiner(); if (T.igor) H.aide.prendre(); else clavier(); }), "igor"));
        if (P.etat.deux) { var e = K.clic(el("button", P.etat.ensemble ? "on" : "", "Écrire dans les deux"), function () { geste("ensemble", { actif: !P.etat.ensemble }, clavier); }); e.setAttribute("aria-pressed", P.etat.ensemble ? "true" : "false"); h.appendChild(K.cle(e, "ensemble")); }
        h.appendChild(rd("diviser", P.etat.deux ? "Un seul terminal" : "Diviser", function () { diviser(); }, !!P.etat.deux));
      }
      if (V.mode === "volet") { h.appendChild(rd("grand", "Agrandir", agrandir)); h.appendChild(rd("croix", "Fermer", T.fermer)); }
      else h.appendChild(rd(T.plein ? "petit" : "grand", T.plein ? "Réduire" : "Plein écran", T.basculerPlein));
      var on = rangee.querySelector(".on"); if (on) requestAnimationFrame(function () { rangee.scrollLeft = on.offsetLeft - 60; });
    });
  }
  function bande(h) {
    var o = P.etat && !S.choisir ? actif() : null, s = o ? souci(o) : null, code = s && s.code;
    h.hidden = !s;
    K.poser(h, s ? [o.nom, s.dit, s.plus, code, s.b.map(function (x) { return x && x.textContent; })] : null, function () {
      if (!s) return;
      h.className = "bande" + (s.ton ? " " + s.ton : "");
      h.appendChild(el("div", null, null, [el("b", null, s.dit), s.plus ? el("small", null, s.plus) : null, code ? el("code", "lisible", code) : null]));
      h.appendChild(K.gst(s.b));
    });
  }
  // Le choix d'une machine, en cartes ; celles qu'Igor connaît sans terminal y sont aussi, sombres.
  function choix(h) {
    var ouverts = P.etat.onglets.map(function (o) { return o.nom; }), l = P.etat.machines.map(function (m) {
      var o = P.onglet(m.nom), e = P.elementDe(m), x = H.config.essaiDe(m.nom), sans = (o && o.cleAbsente) || (x && /^cle_(refusee|absente)$/.test(x.code || ""));
      return { nom: m.nom, titre: m.titre || m.nom, dit: o && o.lien === "ouverte" ? "Connecté" : e && e.etat === "off" ? "Arrêtée" : sans ? "Clé absente" : (e && e.systeme) || (m.genre === "freebsd" ? "FreeBSD" : "Linux"), sombre: !(o && o.lien === "ouverte") && ((e && e.etat === "off") || sans) };
    }), autres = P.aAjouter();
    K.poser(h, [S.choisir, l, autres.map(function (e) { return e.nom; }), ouverts], function () {
      var g = K.bords(el("div", "chx")); g.dataset.defile = "chx";
      l.forEach(function (m) {
        if (S.choisir === "deux" && m.nom === nom()) return;
        g.appendChild(K.cle(K.clic(el("button", m.sombre ? "off" : "", null, [el("b", null, m.titre), el("small", null, m.dit)]), function () { if (S.choisir === "deux") diviser(m.nom); else ouvrir(m.nom); }), "m:" + m.nom));
      });
      if (S.choisir === "deux" && nom() !== "local") g.appendChild(K.clic(el("button", "", null, [el("b", null, "Local"), el("small", null, "Connecté")]), function () { diviser("local"); }));
      if (S.choisir !== "deux") {
        autres.forEach(function (e) { g.appendChild(K.cle(K.clic(el("button", "off", null, [el("b", null, e.nom), el("small", null, e.etat === "off" ? "Arrêtée, à ajouter" : "À ajouter")]), function () { H.config.ajouter(e); }), "a:" + e.id)); });
        g.appendChild(K.cle(K.clic(el("button", "neuf", null, [K.ic("plus"), el("b", null, "Ajouter une machine")]), function () { H.config.ajouter({}); }), "neuf"));
      }
      h.appendChild(g); if (S.neufChoix !== S.choisir) { S.neufChoix = S.choisir; var p = g.querySelector("button"); if (p) p.focus({ preventScroll: true }); }
    });
  }
  function milieu(h) {
    var a = actif(), d = deux(), sorte = !P.etat ? "vide" : S.choisir ? "choix" : "terminal";
    if (sorte !== "choix") S.neufChoix = "";
    if (sorte === "choix") { V.trou = null; choix(h); return; }
    // L'ordre des deux terminaux est celui du moment où on les a mis côte à côte ; passer de l'un à l'autre ne les échange pas.
    if (d) { if (S.ordre.indexOf(a.nom) < 0 || S.ordre.indexOf(d.nom) < 0) S.ordre = [a.nom, d.nom]; } else S.ordre = [];
    if (!K.poser(h, sorte === "vide" ? ["vide", P.absent] : ["terminal", d ? S.ordre.map(titre) : 0, d ? nom() : 0], function () {
      if (taille && V.trou) taille.unobserve(V.trou);
      V.trou = null;
      if (sorte === "vide") return void h.appendChild(T.absence());
      if (d) h.appendChild(el("div", "en2", null, S.ordre.map(function (n) { return el("span", n === nom() ? "on" : "", titre(n)); })));
      V.trou = el("div", "trou"); V.trou.tabIndex = 0; V.trou.setAttribute("role", "group"); V.trou.setAttribute("aria-label", "Terminal");
      V.trou.addEventListener("focus", function () { P.prendre(); });
      V.trou.addEventListener("mousedown", clavier);
      h.appendChild(el("div", "ecs" + (d ? " deux" : ""), null, [V.trou]));
      if (taille) taille.observe(V.trou);
    })) return;
    planifier();
  }
  function copier(texte) {
    var c = el("textarea", "copie"); c.value = texte; document.body.appendChild(c); c.select();
    var fait = false; try { fait = document.execCommand("copy"); } catch (x) { fait = false; }
    c.remove(); T.dire(fait ? "Commande copiée" : "Copie refusée par la fenêtre", fait ? "" : texte);
  }
  function bas(h) {
    var a = actif(), t = H.fichiers.transfert, voir = V.trou && P.etat && !S.choisir, g = voir ? H.fichiers.gestes(a) : [], x = S.avis, rate = a && a.derniere && a.derniere.code > 0 && a.derniere.code !== 130 && a.etat === "invite" && S.tues["e" + a.nom] !== a.derniere.rang;
    h.hidden = !voir && !x;
    K.poser(h, [x, V.mode === "volet" && t ? [t.nom, t.part] : 0, g, rate, nom()], function () {
      if (x) {
        h.appendChild(el("span", "dit", x.texte)); if (x.commande) { h.appendChild(el("code", "lisible", x.commande)); h.appendChild(K.clic(el("button", "", "Copier la commande"), function () { copier(x.commande); })); return; }
      }
      if (V.mode === "volet" && t) return void H.fichiers.avancement(h);
      if (rate) h.appendChild(K.cle(K.clic(el("button", "ig2", null, [K.oeil(), document.createTextNode("Demander à Igor")]), function () { S.tues["e" + a.nom] = a.derniere.rang; T.igor = true; dessiner(); H.aide.joindre(); H.aide.prendre(); }), "ig2"));
      g.forEach(function (x2) { var u = K.clic(el("button", "", x2.nom), function () { ecrire(x2.commande); }); u.title = x2.commande; h.appendChild(K.cle(u, "g:" + x2.commande)); });
    });
    if (h.bords) h.bords();
  }

  function dessiner() {
    if (!T.enVue()) return;
    barre(V.ong); bande(V.bande); milieu(V.milieu); bas(V.ges);
    if (V.dos) { V.dos.hidden = !P.etat || !!S.choisir; if (!V.dos.hidden) H.fichiers.dessiner(V.dos); }
    if (V.mais) maison(V.mais);
    if (V.mode === "onglet") { if (V.droite && document.contains(V.droite)) fiche(V.droite); } else igorACote();
    planifier();
  }
  T.dessiner = dessiner;

  // Le cadre du terminal, le même dans le volet et dans l'onglet.
  function monter(hote, mode) {
    demonter();
    V = { hote: hote, mode: mode };
    V.term = el("section", "term", null, [V.ong = el("div", "ong"), V.bande = el("div", "bande"), V.milieu = el("div", "milieu"), V.ges = K.bords(el("div", "ges"), true)]);
    V.term.setAttribute("aria-label", "Terminal");
    hote.appendChild(V.term);
    if (mode === "onglet") hote.appendChild(V.dos = el("section", "carte dos hT"));
    V.term.classList.add("hT");
  }
  function demonter() {
    if (taille && V.trou) taille.unobserve(V.trou);
    if (V.mais) V.mais.remove();
    V = {}; S.neufChoix = ""; cacher();
  }

  // ----- le volet, au bas des autres pages -----
  T.volet = function (conteneur) {
    S.conteneur = conteneur || H.dom.corps || null;
    var vieux = document.querySelector(".volet");
    if (!T.voletOuvert || !S.conteneur || H.etat.onglet === "terminal" || H.etat.onglet === "config") { if (vieux) vieux.remove(); if (V.mode === "volet") demonter(); return; }
    if (vieux && S.conteneur.contains(vieux) && V.mode === "volet") return dessiner();
    var fixe = !!vieux || S.dejaMonte; if (vieux) vieux.remove();
    var v = el("div", "volet hT" + (fixe ? " fixe" : "")); S.dejaMonte = true;
    S.conteneur.classList.add("porte-volet"); S.conteneur.appendChild(v); monter(v, "volet"); caler(); dessiner();
  };
  // Le volet s'arrête où s'arrête la colonne de gauche, quelle que soit la largeur de la fiche.
  function caler() {
    var c = S.conteneur, g = H.dom.gauche, d = H.dom.droite;
    if (V.mode !== "volet" || !c || !g || !document.contains(g)) return;
    var rc = c.getBoundingClientRect(), rg = g.getBoundingClientRect(); V.hote.style.left = rg.left - rc.left + "px"; V.hote.style.right = Math.max(0, rc.right - rg.right) + "px";
    g.classList.add("avecvolet");
    if (V.igor && d) { var rd2 = d.getBoundingClientRect(); V.igor.style.left = rd2.left - rc.left + "px"; }
  }
  T.fermer = function () {
    T.voletOuvert = false; S.dejaMonte = false; S.choisir = "";
    if (H.dom.gauche) H.dom.gauche.classList.remove("avecvolet"); if (H.dom.droite) H.dom.droite.inert = false;
    var v = document.querySelector(".volet"), i = document.querySelector(".a-cote"); demonter(); if (v) v.remove(); if (i) i.remove();
  };
  // Igor à côté du volet : par-dessus la fiche, qui reste telle quelle dessous.
  function igorACote() {
    var c = S.conteneur, d = H.dom.droite, montre = T.igor && P.etat && c && d;
    if (d) d.inert = !!montre;
    if (!montre) { if (V.igor) { V.igor.remove(); V.igor = null; } return; }
    if (!V.igor || !document.contains(V.igor)) { V.igor = el("aside", "carte a-cote hT"); c.appendChild(V.igor); caler(); }
    H.aide.dessiner(V.igor);
  }
  function agrandir() { var ouvert = T.igor; T.fermer(); T.igor = ouvert; H.ouvrir("terminal"); clavier(); }

  // ----- le plein écran -----
  T.basculerPlein = function () {
    if (H.etat.onglet !== "terminal") { agrandir(); }
    T.plein = !T.plein;
    pleinEcran(); dessiner(); clavier();
  };
  function pleinEcran() {
    document.body.classList.toggle("plein", T.plein);
    if (!T.plein) { if (V.mais) { V.mais.remove(); V.mais = null; } return; }
    if (V.mode === "onglet" && !V.mais) { V.mais = el("aside", "mais hT"); V.hote.parentElement.insertBefore(V.mais, V.hote); }
  }
  // À gauche du plein écran : la ligne Internet et les machines, d'un coup d'œil.
  function maison(h) {
    var x = H.etat.h, l = P.etat && x ? (x.elements || []).filter(function (e) { return "hote" === e.type || "vm" === e.type || ("ct" === e.type && e.lxc); }) : [], voies = x ? x.passerelles || Object.values((x.schema || {}).internet || {}) : [];
    var debit = voies.reduce(function (t, v) { return t + (v.genre !== "tunnel" && v.nom !== "Tunnel" && v.debit ? v.debit.recu || 0 : 0); }, 0), tunnel = x ? H.sorties().filter(function (v) { return v.genre === "tunnel"; })[0] : null, dit = tunnel ? H.etatSortie(tunnel) : null, points = H.etat.trafic && H.etat.trafic.points ? H.etat.trafic.points.slice(-40).map(function (p) { return p.recu; }) : [];
    K.poser(h, [Math.round(debit), dit, points, l.map(function (e) { return [e.id, e.nom, e.cpu, e.etat]; })], function () {
      if (voies.length) h.appendChild(el("div", "carte", null, [el("div", "tt", null, [el("h3", null, "Internet"), el("small", "chif", I.nombre(debit, debit < 10 ? 1 : 0) + " Mbit/s")]), trait(points), tunnel ? K.l(H.nomSortie(tunnel), "", dit[0], dit[1]) : null]));
      var d = K.defile("mais", l.map(function (e) {
        var i = el("i"); i.style.width = Math.max(0, Math.min(100, e.cpu || 0)) + "%";
        return K.cle(K.clic(el("button", "l", null, [el("div", null, null, [el("b", null, e.nom), el("div", "mb", null, [i])]), el("span", "v", e.etat === "off" ? "Arrêtée" : typeof e.cpu === "number" ? Math.round(e.cpu) + " %" : "")]), function () { T.ouvrirPour(e); }), "e:" + e.id);
      }));
      h.appendChild(el("div", "carte suite", null, [el("div", "tt", null, [el("h3", null, "Machines")]), d]));
    });
  }
  function trait(v) {
    if (v.length < 2) return null;
    var NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"), m = Math.max.apply(null, v) || 1;
    s.setAttribute("class", "puls"); s.setAttribute("viewBox", "0 0 160 26"); s.setAttribute("preserveAspectRatio", "none"); s.setAttribute("aria-hidden", "true");
    p.setAttribute("d", v.map(function (y, i) { return (i ? "L" : "M") + (160 * i / (v.length - 1)).toFixed(1) + " " + (24 - 20 * y / m).toFixed(1); }).join("")); s.appendChild(p);
    return s;
  }

  // ----- la colonne de la machine -----
  function fiche(d) {
    V.droite = d;
    d = K.feuille(d, T.igor && P.etat ? "igor" : "terminal");
    if (T.igor && P.etat) return H.aide.dessiner(d);
    var o = actif(), m = o && P.machine(o.nom), recentes = o ? (S.recentes[o.nom] || { l: [] }).l : [], cles = H.config.cles();
    K.poser(d, o ? ["machine", o.nom, o.titre, o.systeme, o.releve, o.conteneurs, o.ports, o.depuis && K.duree(o.depuis), m && m.web, recentes, o.nom === "local" && cles] : ["vide", P.absent], function () {
      if (!o) { d.appendChild(el("div", "tt", null, [el("h3", null, "Terminal")])); d.appendChild(el("p", "sous", P.absent ? "Aucune machine accessible" : "Connexion au service du terminal")); return; }
      var r = o.releve, l = [], ports = (o.ports || []).slice(), duree = K.duree(o.depuis), sous = [o.systeme || (m ? m.utilisateur + ", " + m.adresse : ""), duree ? "en marche depuis " + duree : ""].filter(Boolean).join(", ");
      d.appendChild(el("div", "tt", null, [el("h3", null, o.titre)])); if (sous) { var x = el("p", "sous", sous); x.title = sous; d.appendChild(x); }
      if (r) l.push(el("div", "jgs", null, [["Processeur", r.cpu], ["Mémoire", r.memoire], ["Disque", r.disque]].map(function (j) { return typeof j[1] === "number" ? K.jg(j[0], j[1]) : null; })));
      if (o.nom === "local" && cles) l.push(K.l("Clés SSH", "conservées ici", String(cles.length)));
      if (o.conteneurs && o.conteneurs.length) l.push(K.st("Conteneurs"));
      (o.conteneurs || []).forEach(function (c) {
        l.push(el("div", "l" + (c.marche ? "" : " arret"), null, [el("div", null, null, [el("b", null, c.nom)]), K.cle(rd("texte", "Voir le journal de " + c.nom, function () { ecrire("docker logs " + c.nom + " --tail 50"); }), "j:" + c.nom),
          K.cle(c.marche ? rd("relance", "Redémarrer " + c.nom, function () { ecrire("docker restart " + c.nom); }) : rd("lire", "Démarrer " + c.nom, function () { ecrire("docker start " + c.nom); }), "k:" + c.nom)]));
      });
      if (m && m.web && !ports.some(function (p) { return p.port === m.web.port; })) ports.unshift({ nom: "Page web", port: m.web.port, web: true });
      if (ports.length) l.push(K.st("Ports"));
      ports.forEach(function (p) { l.push(K.l(p.nom, String(p.port), K.cle(b("Ouvrir", function () { geste("web", p.web ? { nom: o.nom } : { nom: o.nom, port: p.port }); }, "pt"), "p:" + p.port))); });
      if (recentes.length) l.push(K.st("Commandes récentes"));
      recentes.forEach(function (c) { var x = K.l(c, "", null, "", function () { ecrire(c); }); x.querySelector("b").classList.add("mono"); x.title = c; l.push(K.cle(x, "c:" + c)); });
      d.appendChild(K.defile("fiche", l));
    });
  }

  // ----- l'état d'igor-poste -----
  P.suivre("etat", function () {
    if (P.etat) {
      if (S.vu !== nom()) {      // un autre onglet : ce qui se préparait pour le précédent ne peut pas tomber sur celui-ci
        if (S.vu) S.precedent = S.vu;
        S.vu = nom(); S.empreinte = S.empreinte && S.empreinte.nom === nom() ? S.empreinte : null;
      }
      if (S.demande && S.demande.cible !== cible()) { S.demande = null; H.fermerDialogue(); }
      var o = actif(); if (o && o.lien !== "cle_inconnue") S.empreinte = null;
      suivreEtapes();
      if (S.apresEtat) { var a = S.apresEtat; S.apresEtat = null; T.ouvrirPour(a[0], a[1]); }
      suite();
      if (S.question && (P.machineDe(S.question.element) || {}).nom === nom()) { var texte = S.question.texte; S.question = null; T.igor = true; H.aide.demander(texte, nom()); }
    } else { S.demande = null; S.avis = null; }
    H.fichiers.suivre(); dessiner();
    if (H.etat.onglet === "config") H.vues.config.dessiner();
  });
  P.suivre("session", function (fermee) { if (fermee) { S.recentes = {}; S.avis = null; S.demande = null; cacher(); } });

  // ----- le clavier : dans la page, et ce que le terminal nous laisse -----
  function recherche() { if (H.recherche) H.recherche(); else if (H.chercher) H.chercher(); }
  P.suivre("raccourci", function (n) {
    if (n === "rechercher") recherche();
    else if (n === "plein") T.basculerPlein();
    else if (n === "fermer_plein") { if (T.plein) T.basculerPlein(); }
    else if (n === "onglet_suivant") voisin(1);
    else if (n === "onglet_precedent") voisin(-1);
  });
  document.addEventListener("keydown", function (ev) {
    var ctrl = ev.ctrlKey && !ev.altKey && !ev.metaKey, k = ev.key, fait = true;
    if (manuel || document.querySelector("[aria-modal='true']")) return;
    if (k === "F11") T.basculerPlein();
    else if (!T.enVue()) return;
    else if (ctrl && k === "Tab") voisin(ev.shiftKey ? -1 : 1);
    else if (ctrl && (k === "+" || k === "=")) P.taille(1);
    else if (ctrl && k === "-") P.taille(-1);
    else if (ctrl && (k === "0" || k === "à")) P.taille(0);
    else if (k === "Escape") {
      if (S.choisir) { S.choisir = ""; dessiner(); clavier(); }
      else if (T.igor && H.aide.reculer()) dessiner();
      else if (T.plein) T.basculerPlein();
      else if (T.voletOuvert && V.mode === "volet") T.fermer();
      else fait = false;
    } else fait = false;
    if (fait) { ev.preventDefault(); ev.stopImmediatePropagation(); }
  }, true);

  // ----- pour le cadre de la page -----
  T.aider = function (sujet) {
    var s = typeof sujet === "string" ? { question: sujet } : sujet || {};
    var question = s.question || s.titre || s.texte || "", m = s.element ? P.machineDe(s.element) : null;
    if (s.element) T.ouvrirPour(s.element); else montrer();
    // Une machine pas encore dans la liste : le formulaire d'abord ; la question part une fois SON onglet ouvert, jamais sur un autre.
    if (s.element && P.etat && !m) { S.question = { element: s.element, texte: question }; return; }
    T.igor = true; dessiner();
    H.aide.demander(question, m ? m.nom : null);
  };
  // Ce que la recherche peut ouvrir ici : { nom, sous, action }.
  T.rechercher = function (q) {
    var l = [], n = H.net || function (t) { return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); };
    if (P.etat) {
      P.etat.machines.forEach(function (m) { l.push({ nom: m.titre || m.nom, sous: "Terminal", action: function () { ouvrir(m.nom); } }); if (m.web) l.push({ nom: m.titre || m.nom, sous: "Page web, port " + m.web.port, action: function () { geste("web", { nom: m.nom }); } }); });
      l.push({ nom: "Local", sous: "Terminal", action: function () { ouvrir("local"); } });
      P.aAjouter().forEach(function (e) { l.push({ nom: e.nom, sous: "Terminal à ajouter", action: function () { H.config.ajouter(e); } }); });
      P.etat.onglets.forEach(function (o) { (o.ports || []).forEach(function (p) { l.push({ nom: p.nom, sous: "Port " + p.port + ", " + o.titre, action: function () { geste("web", { nom: o.nom, port: p.port }); } }); }); });
    }
    H.aide.procedures().forEach(function (p) { l.push({ nom: p.nom, sous: "Procédure", action: function () { montrer(); T.igor = true; H.aide.ouvrirProcedure(p.id); dessiner(); } }); });
    l.push({ nom: "Configuration des machines", sous: "Page", action: function () { H.ouvrir("config"); } });
    return q ? l.filter(function (x) { return n(x.nom + " " + x.sous).indexOf(n(q)) >= 0; }) : l;
  };

  H.vues.terminal = {
    construire: function (gauche) { T.voletOuvert = false; monter(gauche, "onglet"); if (T.plein) pleinEcran(); if (P.etat) clavier(); H.fichiers.suivre(true); dessiner(); if (H.dom.droite) fiche(H.dom.droite); },
    dessiner: dessiner,
    quitter: function () { T.plein = false; document.body.classList.remove("plein"); S.choisir = ""; demonter(); },
    fiche: fiche,
  };
})();
