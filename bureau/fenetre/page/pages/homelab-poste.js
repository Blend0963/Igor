// Homelab, le client d'igor-poste (les terminaux et les fichiers des machines), par le pont de la fenêtre Homelab ; et les
// petites pièces que partagent le terminal, les fichiers, Igor à côté et la page Configuration.
// Ce qu'igor-poste dit (noms de fichiers, sorties, états) est une DONNÉE : posée en texte, et jamais envoyée au service d'Igor
// d'ici. Seul homelab-aide.js lui parle, avec ce que la personne a joint.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, NS = "http://www.w3.org/2000/svg";
  var pont = null, suivant = 0, attente = {}, flux = {}, suivis = { etat: [], raccourci: [], session: [] }, place = null, connue = false;

  // ----- le pont -----
  var P = H.poste = { etat: null, absent: null };
  function prevenir(sorte, valeur) { suivis[sorte].slice().forEach(function (f) { f(valeur); }); }
  P.suivre = function (sorte, f) { suivis[sorte].push(f); };
  function finir(n, r) { var f = attente[n]; delete attente[n]; delete flux[n]; if (f) f(r); }
  function lu(texte) { var r = null; try { r = JSON.parse(texte); } catch (x) { r = null; } return r && typeof r === "object" && !Array.isArray(r) ? r : null; }
  // Une demande. La promesse porte `annuler()` : elle raccroche (un transfert, un essai) et répond « annule » tout de suite.
  P.appel = function (commande, champs, surLigne) {
    var n = ++suivant, d = Object.assign({ commande: commande }, champs || {});
    var p = new Promise(function (fini) {
      if (!pont || P.absent) return fini({ ok: false, erreur: "poste_absent" });
      attente[n] = fini;
      if (surLigne) flux[n] = surLigne;
      pont.poste(n, JSON.stringify(d));
    });
    p.annuler = function () { if (!attente[n]) return; if (pont && pont.posteArreter) pont.posteArreter(n); finir(n, { ok: false, erreur: "annule" }); };
    return p;
  };
  function recuEtat(texte) {
    var o = lu(texte);
    if (!o) return;
    connue = true;
    if (o.etat && typeof o.etat === "object") { P.etat = o.etat; P.absent = null; }
    else if (o.absent) {
      P.etat = null; P.absent = ["arrete", "desactive", "refuse"].indexOf(o.absent) >= 0 ? o.absent : "arrete";
      Object.keys(attente).forEach(function (n) { finir(n, { ok: false, erreur: "poste_absent" }); });
    } else return;
    prevenir("etat");
  }
  P.brancher = function (p) {
    if (!p || pont === p) return;
    if (typeof p.poste !== "function" || !p.posteRepondu) { P.absent = "ancien"; prevenir("etat"); return; }
    pont = p; P.absent = null;
    p.posteRepondu.connect(function (n, t) { finir(n, lu(t) || { ok: false, erreur: "poste_absent" }); });
    if (p.posteFlux) p.posteFlux.connect(function (n, t) { var o = lu(t); if (o && flux[n]) flux[n](o); });
    p.posteEtat.connect(recuEtat);
    if (p.terminalRaccourci) p.terminalRaccourci.connect(function (nom) { prevenir("raccourci", nom); });
    if (p.session) p.session.connect(function (v) { prevenir("session", v === true); });
    setTimeout(function () { if (!connue) { P.absent = "arrete"; prevenir("etat"); } }, 6000);
  };
  // Le socle (commun.js) ouvre le canal une fois la page prête, donc après ce fichier : on y prend le pont au passage.
  (function () {
    if (window.IgorPosteFaux) return P.brancher(window.IgorPosteFaux);
    var Canal = window.QWebChannel;
    if (typeof Canal !== "function") { P.absent = "ancien"; return; }
    window.QWebChannel = function (transport, pret) { return new Canal(transport, function (canal) { P.brancher(canal.objects.pont); pret(canal); }); };
  })();
  // Redemander l'état : l'hôte le redonne, et retente lui-même toutes les 2 s.
  P.verifier = function () { if (pont && pont.pret) pont.pret(); };

  // Le vrai terminal, AU-DESSUS de la page : son cadre, ou null pour le cacher. Rien n'est envoyé deux fois.
  P.placer = function (cadre) {
    var t = JSON.stringify(cadre);
    if (t === place) return false;
    place = t;
    if (pont && pont.placerTerminal) pont.placerTerminal(t);
    return true;
  };
  P.prendre = function () { if (pont && pont.terminalFocus && place && place !== "null") pont.terminalFocus(); };
  P.taille = function (sens) { if (pont && pont.terminalTaille) pont.terminalTaille(JSON.stringify({ sens: sens })); };

  var PHRASES = {
    machine_inconnue: "Machine absente de la liste", pas_de_connexion: "Machine non connectée", occupe: "Commande en cours dans le terminal",
    invite_inconnue: "Invite non reconnue : commande à écrire soi-même", ligne_occupee: "Ligne déjà commencée dans le terminal",
    commande_refusee: "Commande refusée : elle contient un caractère invisible", nom_refuse: "Nom de fichier impossible à écrire", aucune_sortie: "Aucune sortie à joindre",
    onglet_ferme: "Onglet fermé", illisible: "Contenu non lisible", introuvable: "Introuvable", acces_refuse: "Accès refusé", refuse: "Refusé par la machine", coupe: "Connexion coupée",
    sans_fichiers: "Fichiers non accessibles sur cette connexion", pas_un_fichier: "Contenu non lisible", existe: "Un fichier porte déjà ce nom", trop_lourd: "Fichier trop lourd", disque_plein: "Disque plein", annule: "Annulé",
    machine_muette: "Aucune réponse de la machine", expire: "Empreinte expirée, à vérifier de nouveau", cle_changee: "Empreinte de la machine modifiée", connus_illisible: "Fichier known_hosts non modifiable",
    saisie_refusee: "Adresse ou compte non valide", nom_pris: "Nom déjà utilisé", machine_fixe: "Machine de la configuration NixOS", liste_illisible: "Liste des machines illisible",
    trop_de_machines: "60 machines au plus", ecriture_impossible: "Enregistrement impossible", terminal_absent: "Terminal arrêté", poste_absent: "Service du terminal arrêté",
    trop_long: "Réponse trop longue de la machine", dossier_inaccessible: "Dossier de téléchargement non accessible", geste: "Action à refaire d'un clic",
    confidentiel: "Fichier confidentiel : aperçu masqué", choix_impossible: "Choix du fichier impossible : aucune fenêtre ne s'est ouverte", nom_ambigu: "Plusieurs machines portent ce nom",
    sans_web: "Aucune page web enregistrée", navigateur_absent: "Navigateur introuvable",
    sans_instantane: "Aucun instantané possible pour cette VM", hors_ligne: "Igor est hors ligne", igor_indisponible: "Igor est hors ligne", pas_le_droit: "Action non autorisée",
  };
  P.phrase = function (code) { return PHRASES[code] || (I.ERREURS && I.ERREURS[code]) || "Échec de l'action"; };

  // Le nom d'une machine, tel qu'igor-poste l'écrit (igor_poste/machines.py, NOM).
  P.nomDe = function (t) { return String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 40).replace(/-+$/, ""); };
  P.machine = function (nom) { return P.etat ? P.etat.machines.filter(function (m) { return m.nom === nom; })[0] || null : null; };
  P.onglet = function (nom) { return P.etat ? P.etat.onglets.filter(function (o) { return o.nom === nom; })[0] || null : null; };

  // ----- le lien entre une machine d'igor-poste et ce qu'Igor connaît d'elle -----
  function elements() { return H.etat.h && Array.isArray(H.etat.h.elements) ? H.etat.h.elements : []; }
  function routeur() {
    var h = H.etat.h, r = h && (h.routeur || (h.schema && h.schema.routeur)), z = h && (h.zones || []).filter(function (x) { return x.passerelle; })[0];
    if (!r && !(h && h.sources && h.sources.reseau === "ok")) return null;
    return { id: "opn", nom: (r && r.nom) || "OPNsense", type: "routeur", etat: "on", adresse: (r && r.adresse) || (z && z.passerelle) || "", systeme: "FreeBSD" };
  }
  function docker(e) { return !!e.hote && (e.pile !== undefined || ("ct" === e.type && !e.lxc)); }
  // Un élément de la page (l'objet, ou son identifiant) ; un conteneur mène à la machine qui le porte.
  P.element = function (e) {
    if (typeof e === "string") {
      if (e === "opn") return routeur();
      e = (H.elementDe && H.elementDe(e)) || elements().filter(function (x) { return x.id === e || x.nom === e; })[0] || null;
    }
    if (!e) return null;
    if (e.id === "opn") return Object.assign({}, routeur() || {}, e, { type: "routeur", nom: e.nom || "OPNsense", adresse: e.adresse || (routeur() || {}).adresse || "" });
    return docker(e) ? P.element(e.hote) : e;
  };
  P.machineDe = function (e) {
    e = P.element(e);
    if (!e || !P.etat) return null;
    var n = P.nomDe(e.nom), l = P.etat.machines;
    return l.filter(function (m) { return m.igor && m.igor === e.id; })[0] || l.filter(function (m) { return m.nom === n || (e.adresse && m.adresse === e.adresse); })[0] || null;
  };
  P.elementDe = function (m) {
    if (!m) return null;
    var l = elements().filter(function (e) { return e.type !== "appareil" && !docker(e); }).concat(routeur() || []);
    return l.filter(function (e) { return m.igor && e.id === m.igor; })[0] || l.filter(function (e) { return P.nomDe(e.nom) === m.nom || (e.adresse && e.adresse === m.adresse); })[0] || null;
  };
  // Ce qu'Igor connaît, qui peut porter un terminal, et qui n'est pas encore dans la liste.
  P.aAjouter = function () {
    if (!P.etat) return [];
    var r = routeur();
    return elements().filter(function (e) { return ["hote", "vm", "ct", "reseau"].indexOf(e.type) >= 0 && !docker(e); }).concat(r ? [r] : []).filter(function (e) { return P.nomDe(e.nom) && !P.machineDe(e); });
  };

  // ----- les pièces, celles du croquis 237 -----
  var TRACES = {
    dossier: "M3.500 6h6l2 2.500h9V19h-17z", code: "M8.500 8l-4 4 4 4M15.500 8l4 4-4 4M13 6l-2 12", texte: "M6 3.500h8l4 4v13H6zM9 12h6M9 16h6", archive: "M5 8h14v12H5zM4 4h16v4H4zM10 12h4",
    haut: "M12 19V6M6.500 11.500L12 6l5.500 5.500", diviser: "M4 5h16v14H4zM12 5v14", grand: "M9 4H4v5M15 20h5v-5M4 4l6 6M20 20l-6-6", petit: "M10 5v5H5M14 19v-5h5M10 10L4 4M14 14l6 6",
    croix: "M6 6l12 12M18 6L6 18", relance: "M18.500 9A7 7 0 1 0 19 13M19 5v4.500h-4.500", plus: "M12 5v14M5 12h14", lire: "M8 5.500v13l10.500-6.500z", ok: "M5 12.500l4.500 4.500L19 7.500", trier: "M7 5v14M3.500 15.500L7 19l3.500-3.500M13 7h8M13 12h6M13 17h4",
  };
  var K = H.pt = {};
  K.el = function (balise, classe, texte, enfants) {
    var e = document.createElement(balise);
    if (classe) e.className = classe;
    if (texte !== null && texte !== undefined) e.textContent = String(texte);
    (enfants || []).forEach(function (x) { if (x) e.appendChild(x); });
    if (balise === "button") e.setAttribute("type", "button");
    return e;
  };
  var el = K.el;
  K.ic = function (nom) {
    var s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", TRACES[nom]); s.appendChild(p);
    return s;
  };
  function clic(b, action) { if (action) b.addEventListener("click", function (ev) { action(ev, b); }); return b; }
  K.clic = clic;
  K.cle = function (e, cle) { e.dataset.cle = cle; return e; };
  // Un bouton : son texte, ou une icône ronde avec son nom.
  K.b = function (texte, action, classe) { return K.cle(clic(el("button", "b" + (classe ? " " + classe : ""), texte), action), "b:" + texte); };
  K.rd = function (icone, nom, action, actif) { var b = clic(el("button", "ro" + (actif ? " on" : ""), null, [K.ic(icone)]), action); b.title = nom; b.setAttribute("aria-label", nom); return K.cle(b, "r:" + nom); };
  K.oeil = function () { return el("span", "oeil"); };
  K.l = function (nom, sous, droite, ton, action) {
    var d = droite === null || droite === undefined || droite === "" ? null : typeof droite === "object" ? droite : el("span", "v" + (ton ? " " + ton : ""), droite);
    return clic(el(action ? "button" : "div", "l", null, [el("div", null, null, [el("b", null, nom), sous ? el("small", null, sous) : null]), d]), action);
  };
  K.st = function (texte) { return el("p", "st", texte); };
  K.jg = function (nom, v) { var i = el("i"); i.style.width = Math.max(0, Math.min(100, v)) + "%"; return el("div", "jg" + (v >= 90 ? " plein" : ""), null, [el("span", null, nom), el("u", null, null, [i]), el("em", null, Math.round(v) + " %")]); };
  K.gst = function (boutons) { return el("div", "gst", null, boutons); };
  K.vider = function (e) { while (e.firstChild) e.removeChild(e.firstChild); return e; };

  // Ce qui défile s'efface seulement du côté où il y a une suite.
  K.bords = function (e, large) {
    function f() {
      var a = large ? e.scrollLeft : e.scrollTop, reste = large ? e.scrollWidth - e.clientWidth : e.scrollHeight - e.clientHeight;
      e.classList.toggle("haut", a > 3); e.classList.toggle("bas", a < reste - 3);
    }
    e.addEventListener("scroll", f, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(f).observe(e);
    requestAnimationFrame(f); e.bords = f;
    return e;
  };
  // Ne refait un morceau que si ce qu'il montre a changé ; il garde alors sa place et le clavier.
  K.poser = function (hote, cle, faire) {
    cle = JSON.stringify(cle);
    if (hote.dit === cle) return false;
    var a = document.activeElement, ici = a && hote.contains(a) ? a.dataset.cle : null, y = {};
    hote.querySelectorAll("[data-defile]").forEach(function (d) { y[d.dataset.defile] = d.scrollTop; });
    hote.dit = cle; K.vider(hote); faire(hote);
    hote.querySelectorAll("[data-defile]").forEach(function (d) { if (y[d.dataset.defile]) d.scrollTop = y[d.dataset.defile]; if (d.bords) d.bords(); });
    if (ici) { var n = Array.prototype.filter.call(hote.querySelectorAll("[data-cle]"), function (x) { return x.dataset.cle === ici; })[0]; if (n) n.focus({ preventScroll: true }); }
    return true;
  };
  // La colonne de droite, qu'elle soit déjà une carte ou un simple emplacement : la même feuille tant que la vue ne change pas.
  K.feuille = function (d, vue) {
    var c = d.firstChild;
    if (c && c.dite === vue) return c;
    K.vider(d); c = el("div", (d.classList.contains("carte") ? "" : "carte ") + "fiche-t hT"); c.dite = vue; d.appendChild(c);
    return c;
  };
  K.defile = function (cle, enfants) { var d = el("div", "def", null, enfants); d.dataset.defile = cle; return K.bords(d); };

  K.octets = function (n) {
    if (typeof n !== "number" || !isFinite(n) || n < 0) return "";
    var u = ["o", "Ko", "Mo", "Go", "To"], i = 0;
    while (n >= 1000 && i < 4) { n /= 1000; i++; }
    return (i && n < 9.95 ? n.toFixed(1).replace(".", ",").replace(",0", "") : String(Math.round(n))) + " " + u[i];
  };
  K.duree = function (s) {
    if (typeof s !== "number" || !(s > 0)) return "";
    var n = s < 3600 ? [Math.max(1, Math.round(s / 60)), "min"] : s < 172800 ? [Math.round(s / 3600), "h"] : [Math.round(s / 86400), "jours"];
    return n[0] + " " + n[1];
  };
  K.pluriel = function (n, mot) { return n + " " + mot + (n > 1 ? "s" : ""); };

  // Une question posée au milieu de la fenêtre. Le terminal se cache derrière, et reprend le clavier ensuite.
  K.dialogue = function (titre, corps, boutons, large) {
    var c = el("div", "hT dlg" + (large ? " large" : ""), null, [titre ? el("h3", null, titre) : null].concat(corps, boutons ? [K.gst(boutons)] : []));
    H.dialogue(c, { nom: titre });
    var b = c.querySelector("[data-premier]") || c.querySelector("button"); if (b) b.focus();
    return c;
  };
})();
