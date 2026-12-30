// Homelab, les fichiers sous le terminal : ils suivent le dossier où l'on est. Lus par igor-poste sur la connexion déjà ouverte.
// Un clic sur un dossier y va (la ligne « cd », faite par igor-poste, part d'elle-même : la seule). Ouvrir et supprimer
// ÉCRIVENT la commande. Les noms de fichiers sont des données : du texte, jamais un chemin fabriqué ici pour une commande.
(function () {
  "use strict";
  var H = window.IgorHomelab, P = H.poste, K = H.pt, T = H.term, el = K.el, b = K.b, rd = K.rd;
  var F = H.fichiers = { transfert: null }, liste = null, faute = "", repere = null, ici = "", lecture = null, vise = null, apercu = null, tri = "Nom", transport = null, essais = 0;
  var TRIS = ["Nom", "Date", "Taille"];

  function joindre(d, n) { return d === "/" ? "/" + n : d + "/" + n; }
  function parent(c) { var i = c.lastIndexOf("/"); return i <= 0 ? "/" : c.slice(0, i); }
  // Un signe invisible qui retourne le texte ferait passer « gpj.exe » pour une image : il se voit.
  function lisible(n) { return String(n).replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, "\ufffd"); }
  function picto(e) {
    if (e.dossier) return "dossier";
    var x = /\.([a-z0-9]+)$/i.exec(e.nom || ""); x = x ? x[1].toLowerCase() : "";
    return /^(tar|gz|tgz|zip|xz|zst|bz2|7z|iso|img|qcow2|pbf|db)$/.test(x) ? "archive" : /^(sh|py|js|ts|yml|yaml|json|toml|nix|conf|ini|css|html|xml|php|rb|go|rs|c|h)$/.test(x) ? "code" : "texte";
  }
  // La liste arrive rangée par nom, dossiers d'abord ; les autres ordres gardent les dossiers en tête.
  function ranger(l) {
    var cle = tri === "Date" ? "date" : tri === "Taille" ? "taille" : "";
    if (!cle) return l;
    return l.map(function (e, i) { return [e, i]; }).sort(function (a, c) { return (c[0].dossier ? 1 : 0) - (a[0].dossier ? 1 : 0) || (c[0][cle] || 0) - (a[0][cle] || 0) || a[1] - c[1]; }).map(function (x) { return x[0]; });
  }

  // ----- lire -----
  // Appelé à chaque état : on ne relit que si l'onglet, son dossier ou sa dernière commande a changé.
  F.suivre = function (tout) {
    var o = T.actif(), r = o ? [o.nom, o.lien, o.dossier || "", o.derniere ? o.derniere.rang : 0].join("\n") : null, la = o ? o.nom + "\n" + (o.dossier || "") : "";
    if (!T.enVue()) { repere = null; return; }      // personne ne regarde : aucune machine n'est interrogée
    if (r === repere && !tout) return;
    repere = r; var bouge = la !== ici; ici = la;
    if (liste && (!o || liste.nom !== o.nom)) liste = null;
    if (vise && (!o || vise.machine !== o.nom || bouge)) vise = apercu = null;
    lire(bouge || !liste ? "" : liste.chemin);
  };
  function lire(chemin) {
    var o = T.actif();
    if (lecture) { lecture.annuler(); lecture = null; }
    if (!o || o.lien !== "ouverte") { liste = null; faute = ""; return; }
    var n = o.nom, p = lecture = P.appel("fichiers", chemin ? { nom: n, chemin: chemin } : { nom: n });
    p.then(function (r) {
      if (lecture !== p) return;
      lecture = null; faute = r.ok ? "" : P.phrase(r.erreur);
      if (r.ok) { liste = Object.assign({}, r, { nom: n }); essais = 0; }
      else { if (!chemin) liste = null; else T.dire(faute); if (essais++ < 3 && r.erreur === "pas_de_connexion") setTimeout(function () { F.suivre(true); }, 800); }
      T.dessiner();
    });
  }
  F.gestes = function (o) { return liste && o && liste.nom === o.nom && o.lien === "ouverte" ? liste.gestes || [] : []; };

  // ----- les gestes -----
  function aller(chemin) {
    var o = T.actif();
    if (!liste || !o || liste.nom !== o.nom) return;
    vise = apercu = null; lire(chemin); T.dessiner();
    if (o.etat === "invite") P.appel("cd", { nom: o.nom, chemin: chemin }).then(function (r) { if (r.ok) T.clavier(); else T.dire(P.phrase(r.erreur) + " : le terminal reste dans son dossier"); });
    else if (o.etat === "occupe") T.dire("Commande en cours : le terminal reste dans son dossier");
  }
  function choisir(e) {
    if (!liste) return;
    var c = joindre(liste.chemin, e.nom), n = liste.nom;
    if (!e.utilisable) return T.dire("Nom de fichier non lisible : à traiter dans le terminal");
    if (e.dossier) return aller(c);
    if (vise && vise.chemin === c) { vise = apercu = null; return T.dessiner(); }
    var v = vise = Object.assign({}, e, { chemin: c, machine: n }); apercu = null; T.dessiner();
    P.appel("apercu", { nom: n, chemin: c }).then(function (r) { if (vise !== v) return; apercu = r.ok ? r : { texte: null, faute: P.phrase(r.erreur) }; T.dessiner(); });
  }
  function geste(commande) { var v = vise; if (v) P.appel(commande, { nom: v.machine, chemin: v.chemin }).then(function (r) { if (r.ok) T.clavier(); else T.dire(P.phrase(r.erreur)); }); }
  function transferer(commande, n, chemin, titre) {
    if (F.transfert) return T.dire("Transfert déjà en cours");
    F.transfert = { sens: commande, nom: titre, part: -1 }; T.dessiner();
    transport = P.appel(commande, { nom: n, chemin: chemin }, function (o) {
      if (!F.transfert || !(o.total > 0)) return;
      var p = Math.round(100 * o.fait / o.total); if (p !== F.transfert.part) { F.transfert.part = p; F.transfert.dit = K.octets(o.fait) + " sur " + K.octets(o.total); T.dessiner(); }
    });
    transport.then(function (r) {
      transport = null; F.transfert = null;
      if (r.ok) { T.dire(commande === "recevoir" ? lisible(r.nom) + " : enregistré dans " + r.dossier : lisible(r.nom) + " : envoyé"); if (commande === "envoyer" && liste && liste.nom === n) lire(liste.chemin); }
      else T.dire(P.phrase(r.erreur));
      T.dessiner();
    });
  }
  F.avancement = function (h) {
    var t = F.transfert, i = el("i"); i.style.width = Math.max(0, t.part) + "%";
    h.appendChild(el("span", "dit", t.sens === "recevoir" ? "Téléchargement de " + lisible(t.nom) : t.part < 0 ? "Choix du fichier à envoyer" : "Envoi du fichier"));
    if (t.part >= 0) { h.appendChild(el("u", "avance", null, [i])); var c = el("span", "chif", t.part + " %"); c.title = t.dit || ""; h.appendChild(c); }
    h.appendChild(K.cle(K.clic(el("button", "b pt", "Annuler"), function () { if (transport) transport.annuler(); }), "annuler"));
  };

  // ----- dessiner -----
  F.dessiner = function (h) {
    var o = T.actif(); if (!o) return;
    var f = liste && liste.nom === o.nom ? liste : null, distant = o.nom !== "local";
    if (!h.tete) { h.appendChild(h.tete = el("div", "tt")); h.appendChild(h.corps = el("div", "fz")); }
    K.poser(h.tete, [o.titre, f && f.chemin, distant, F.transfert, tri, f && f.entrees.length > 14, o.lien === "ouverte" && o.dossier === null], function () {
      var c = K.bords(el("div", "chem"), true), r = el("div", "ra"), t = "";
      c.appendChild(K.cle(K.clic(el("button", f && f.chemin === "/" ? "courant" : "", o.titre), function () { if (f) aller("/"); }), "/"));
      (f ? f.chemin.split("/").filter(Boolean) : []).forEach(function (x, i, l) { t += "/" + x; var vers = t; c.appendChild(el("i", null, "›")); c.appendChild(K.cle(K.clic(el("button", i === l.length - 1 ? "courant" : "", lisible(x)), function () { if (vers !== f.chemin) aller(vers); }), vers)); });
      if (f && o.dossier === null) c.appendChild(el("small", "dx", "Dossier du terminal non suivi"));
      if (F.transfert) F.avancement(r);
      else if (f) { if (f.entrees.length > 14) r.appendChild(rd("trier", "Tri : " + tri.toLowerCase(), function () { tri = TRIS[(TRIS.indexOf(tri) + 1) % 3]; T.dessiner(); })); if (distant) r.appendChild(rd("haut", "Envoyer un fichier", function () { transferer("envoyer", f.nom, f.chemin, ""); })); }
      h.tete.appendChild(c); h.tete.appendChild(r); requestAnimationFrame(function () { c.scrollLeft = c.scrollWidth; });
    });
    K.poser(h.corps, [f ? [f.chemin, f.entrees, tri, f.tronque] : 0, faute, vise, apercu, o.lien], function () {
      if (!f) return void h.corps.appendChild(el("p", "dx seul-t", faute || (o.lien === "ouverte" ? "Lecture du dossier" : "Fichiers affichés une fois la machine connectée")));
      var g = K.bords(el("div", "fics")); g.dataset.defile = f.nom + ":" + f.chemin;
      function un(cle, icone, nom, sous, action, classe) { var x = K.clic(el("button", classe || "", null, [K.ic(icone), el("span", null, nom), sous ? el("small", null, sous) : null]), action); x.title = nom; g.appendChild(K.cle(x, cle)); }
      if (f.chemin !== "/") un("..", "dossier", "..", "", function () { aller(parent(f.chemin)); });
      ranger(f.entrees.filter(function (e) { return e.nom.charAt(0) !== "."; })).concat(f.entrees.filter(function (e) { return e.nom.charAt(0) === "."; })).forEach(function (e) { un("f:" + e.nom, picto(e), lisible(e.nom), K.octets(e.taille), function () { choisir(e); }, (vise && vise.nom === e.nom ? "vise" : "") + (e.nom.charAt(0) === "." || !e.utilisable ? " pale" : "")); });
      if (!f.entrees.length) g.appendChild(el("p", "dx", "Dossier vide"));
      if (f.tronque) g.appendChild(el("p", "dx", "Dossier affiché en partie"));
      h.corps.appendChild(g);
      if (!vise) return;
      var pre = K.bords(el("pre", "lisible", !apercu ? "" : apercu.texte ? apercu.texte + (apercu.tronque ? "\n[suite dans le fichier]" : "") : apercu.faute || (apercu.texte === "" ? "Fichier vide" : "Aucun aperçu"))); pre.dataset.defile = "a:" + vise.chemin;
      h.corps.appendChild(el("div", "ape", null, [pre, K.gst([b("Ouvrir", function () { geste("editer"); }), distant ? b("Télécharger", function () { transferer("recevoir", vise.machine, vise.chemin, vise.nom); }) : null, b("Supprimer", function () { T.poser({ nom: vise.machine, texte: "rm " + lisible(vise.nom), chemin: vise.chemin }, false); })])]));
    });
  };
  P.suivre("session", function (fermee) { if (fermee) { liste = vise = apercu = null; repere = null; } });
})();
