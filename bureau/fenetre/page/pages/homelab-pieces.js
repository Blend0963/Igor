// La page « Homelab » : son état, et les pièces que ses onglets partagent (lire le modèle, dire une valeur, envoyer une
// commande). Une valeur que personne ne donne est absente de l'écran : ni zéro, ni tiret.
(function () {
  "use strict";
  var I = window.Igor, el = I.el;
  var H = window.IgorHomelab = { vues: {}, dom: {}, etat: { onglet: "reseau", h: null, r: null, d: null, trafic: null, matrice: null, choix: null, bloc: "echanges", serveur: null, regle: "", q: "", qd: "", bloquees: false, conteneurs: "tous", domaines: {}, edite: false, occupe: {} } };
  var etat = H.etat, memo = { h: null, l: [] }, blocs = { h: null, d: null };
  H.TYPES = [["hote", "Serveurs"], ["vm", "Machines virtuelles"], ["ct", "Conteneurs LXC"], ["reseau", "Équipements réseau"], ["appareil", "Appareils"]];
  H.TYPE = [["hote", "Serveur"], ["vm", "Machine virtuelle"], ["ct", "Conteneur"], ["reseau", "Équipement réseau"], ["appareil", "Appareil"]];
  H.ETATS = { on: "En marche", off: "Arrêtée", alerte: "À surveiller", absent: "Absente", inconnu: "État inconnu" };
  H.ETATS_CT = { on: "En marche", off: "Arrêté", pause: "Suspendu", alerte: "À surveiller", inconnu: "État inconnu" };

  // ----- lire le modèle -----
  H.trouver = function (l, f) { for (var i = 0; i < l.length; i++) if (f(l[i])) return l[i]; return null; };
  function parId(l, id) { return id ? H.trouver(l, function (x) { return x.id === id; }) : null; }
  H.element = function (id) { return etat.h ? parId(etat.h.elements, id) : null; };
  H.zone = function (id) { return etat.h ? parId(etat.h.zones, id) : null; };
  H.docker = function (e) { return e.type === "ct" && !e.lxc; };
  // Un cœur d'Igor d'avant la 0.129.0 ne détaille pas les conteneurs : la page les lit alors parmi les machines.
  H.conteneurs = function () {
    var h = etat.h;
    if (!h) return [];
    if (memo.h === h) return memo.l;
    memo.h = h;
    memo.l = h.conteneurs ? h.conteneurs.map(function (c) {
      var e = H.element(c.id), vues = c.actions.map(function (a) { return a.ref; });
      return Object.assign({}, c, { actions: c.actions.concat(e ? e.actions.filter(function (a) { return vues.indexOf(a.ref) < 0; }) : []) });
    }) : h.elements.filter(H.docker).map(function (e) {
      return { id: e.id, nom: e.nom, hote: e.hote, pile: null, etat: e.etat === "absent" ? "off" : e.etat, cpu: e.cpu, memoireMo: null, redemarrages: null, image: null, majDispo: false, actions: e.actions };
    });
    return memo.l;
  };
  H.conteneur = function (id) { return parId(H.conteneurs(), id); };
  H.machines = function (hote) { return etat.h.elements.filter(function (e) { return e.hote === hote && !H.docker(e); }); };
  H.coupure = function (zone) { return zone && etat.h ? H.trouver(etat.h.coupures || [], function (c) { return c.zone === zone; }) : null; };
  H.pile = function (c) { return c && c.pile ? H.trouver(etat.h.piles || [], function (p) { return p.nom === c.pile && (p.hote === c.hote || !p.hote); }) : null; };
  H.nouveau = function (id) { return !!etat.h && (etat.h.nouveaux || []).indexOf(id) >= 0; };
  H.marche = function (e) { return e.etat === "on" || e.etat === "alerte"; };
  // Pourquoi un conteneur est à surveiller, quand Docker le dit.
  var RAISONS = { relances: "Redémarre sans cesse", memoire: "Mémoire épuisée", sante: "En mauvaise santé" };
  H.etatCt = function (c) { return c.etat === "alerte" ? [RAISONS[c.raison] || H.ETATS_CT.alerte, "rge"] : c.majDispo ? ["À mettre à jour", "ambre"] : [H.ETATS_CT[c.etat], c.etat === "on" ? "vert" : ""]; };

  // Le réseau tel que le module des blocs le lit (homelab-blocs.js) : une valeur inconnue y est absente, pas nulle.
  function plein(x) { var r = {}; Object.keys(x).forEach(function (k) { if (x[k] !== null && x[k] !== "") r[k] = x[k]; }); return r; }
  H.donnees = function () {
    if (blocs.h !== etat.h) blocs = { h: etat.h, d: { schema: etat.h.schema, zones: etat.h.zones.map(plein), elements: etat.h.elements.map(plein) } };
    return blocs.d;
  };
  // Les serveurs, celui qui porte le plus de machines d'abord ; celui qu'on regarde (vue « Serveur », onglet « Machines »).
  H.serveurs = function () { return etat.h.elements.filter(function (e) { return e.type === "hote"; }).map(function (e) { return [H.machines(e.id).length, e]; }).sort(function (a, b) { return b[0] - a[0]; }).map(function (x) { return x[1]; }); };
  H.serveur = function () { var l = H.serveurs(); return parId(l, etat.serveur) || l[0] || null; };
  H.choixServeurs = function () {
    var l = H.serveurs(), s = H.serveur(), choix = l.map(function (e) { return [e.id, e.nom]; });
    if (l.length < 2) return null;
    function prendre(id) { etat.serveur = id; H.dessiner(); }
    if (l.length <= 3) return I.segments(choix, s.id, prendre);
    var n = I.liste(choix, s.id); n.setAttribute("aria-label", "Serveur"); n.addEventListener("change", function () { prendre(n.value); });
    return n;
  };
  // Ce choix n'est refait que si les serveurs ou la réponse changent : le clavier y reste.
  H.poserServeurs = function (boite, visible) {
    var cle = !visible ? "" : H.serveurs().map(function (e) { return e.id + e.nom; }).join() + H.serveur().id;
    if (boite.dataset.serveurs === cle) return;
    boite.dataset.serveurs = cle; I.vider(boite);
    var n = visible ? H.choixServeurs() : null; boite.hidden = !n; if (n) boite.appendChild(n);
  };

  // ----- dire une valeur -----
  H.nomZone = function (z) { return z.nom + (z.numero ? " (" + z.numero + ")" : ""); };
  H.pct = function (v) { return typeof v === "number" ? I.nombre(v, 0) + " %" : ""; };
  H.mbits = function (v) { return window.IgorBlocs.dit(v); };
  H.total = function (d) { return d ? d.recu + d.envoye : null; };
  H.octets = function (n) {
    var u = ["o", "Ko", "Mo", "Go", "To"], i = 0;
    while (n >= 1000 && i < 4) { n /= 1000; i++; }
    return I.nombre(n, i && n < 10 ? 1 : 0) + " " + u[i];
  };
  H.pluriel = function (n, mot) { return n + " " + mot.split(" ").map(function (m) { return m + (n > 1 ? "s" : ""); }).join(" "); };
  H.valeur = function (t) { return /^\d{4}-\d\d-\d\dT/.test(t) ? I.quand(Date.parse(t)) : t; };
  H.net = function (t) { return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); };
  H.contient = function (q, textes) { return !q || H.net(textes.join(" ")).indexOf(H.net(q)) >= 0; };

  // ----- les pièces -----
  H.jauge = function (v, maxi) { var j = el("div", "jauge", null, [el("i")]); j.firstChild.style.width = Math.max(0, Math.min(100, maxi ? 100 * v / maxi : 0)) + "%"; return j; };
  H.barre = function (nom, v, maxi, dit) { var b = el("div", "barre", null, [el("span", null, nom), H.jauge(v, maxi), el("b", null, dit)]); b.title = nom; return b; };
  H.info = function (nom, v, classe, action) {
    if (typeof v === "string" && !action && nom.length + v.length > 30) return I.ligne({ nom: nom, sous: v, classe: "nu long lisible" });      // trop long pour tenir en face
    return I.ligne({ nom: nom, droite: el("span", "d" + (action ? "" : " lisible") + (classe ? " " + classe : ""), v), classe: "nu", action: action });
  };
  // Une liste redessinée garde sa place.
  H.remplir = function (boite, faire) { var y = boite.scrollTop; I.vider(boite); faire(boite); boite.scrollTop = y; };
  H.legende = function (liste) { return el("div", "lg", null, liste.map(function (x) { return el("span", null, null, [el("i", x[0]), document.createTextNode(x[1]), x[2] ? el("b", null, x[2]) : null]); })); };
  // Une ligne et un bouton gardent le clavier quand la page se redessine : ils se retrouvent par cette clé.
  H.cle = function (n, cle) { n.dataset.cle = cle; return n; };
  H.bouton = function (texte, classe, cle, action) { var b = H.cle(I.bouton(texte, classe, action), cle); b.disabled = !!etat.occupe[cle]; return b; };

  // ----- les commandes : une référence opaque ; ce qui coupe est confirmé par le service, dans sa propre fenêtre -----
  H.envoyer = function (commande, args, cle, dit) {
    if (etat.occupe[cle]) return Promise.resolve({ ok: false });
    etat.occupe[cle] = true; H.dessiner();
    return I.demander(commande, args).then(function (r) {
      delete etat.occupe[cle];
      if (r.ok) { if (dit) I.dire(typeof dit === "function" ? dit(r) : dit, "bon"); if (commande !== "terminal_ouvrir") setTimeout(H.charger, 1500); } else I.erreur(r);
      H.dessiner();
      return r;
    });
  };
  H.agir = function (a, sens) { return H.envoyer("homelab_agir", { ref: a.ref, sens: sens }, a.ref, a.nom + " : commande envoyée"); };
  H.bascule = function (nom, a) {
    var i = H.cle(I.interrupteur(a.actif === true, nom, function (v) { H.agir({ ref: a.ref, nom: nom }, v ? "on" : "off"); }), a.ref);
    i.disabled = !!etat.occupe[a.ref];
    return I.ligne({ nom: nom, droite: i });
  };
  H.boutonAction = function (a) { return H.bouton(a.nom, "", a.ref, function () { H.agir(a); }); };
  // « Couper Internet » : l'interrupteur du pare-feu prévu pour ce réseau. Allumé, Internet y est coupé.
  H.boutonCoupure = function (c, nom) {
    var coupe = c.action.actif === true;
    return H.bouton((coupe ? "Rétablir Internet" : "Couper Internet") + (nom ? " pour " + nom : ""), "", c.action.ref, function () { H.envoyer("homelab_agir", { ref: c.action.ref, sens: coupe ? "off" : "on" }, c.action.ref, coupe ? "Internet rétabli" : "Internet coupé"); });
  };
  H.boutonActiver = function (e) { return H.bouton(e.dormantes > 1 ? "Activer " + e.dormantes + " commandes" : "Activer une commande", "", "a" + e.id, function () { H.envoyer("homelab_activer", { id: e.id }, "a" + e.id, "Commandes activées dans Home Assistant"); }); };
  H.enregistrer = function (ids, cle) { return H.envoyer("homelab_enregistrer", { ids: ids }, cle, function () { var e = H.element(ids[0]); return ids.length > 1 ? "Ajouts enregistrés" : (e ? e.nom + " : enregistré" : "Enregistré"); }); };
  H.maj = function (ids, cle) {
    return H.envoyer("homelab_maj", { ids: ids.slice(0, 60) }, cle, function (r) {
      var faits = r.faites ? (r.faites > 1 ? r.faites + " mises à jour lancées" : "Mise à jour lancée") : "Aucune mise à jour lancée";
      return faits + (r.instantanes.length ? ". Instantané créé : " + r.instantanes.join(", ") : "") + (r.nonVerifies.length ? ". Instantané demandé, non vérifié : " + r.nonVerifies.join(", ") : "") + (r.refusees.length ? ". Mise à jour refusée : " + r.refusees.join(", ") : "");
    }).then(function (r) { if (r.erreur === "trop_de_demandes") I.dire("Mise à jour déjà en cours, ou trop de demandes à la suite", "ko"); return r; });
  };
  H.aJour = function () { return H.conteneurs().filter(function (c) { return c.majDispo; }); };

  // ----- le terminal : la page ne donne qu'un nom ; la surcouche, qui a sa propre liste de machines, l'ouvre -----
  H.nomTerminal = function (nom) { var n = H.net(nom).replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 40).replace(/-+$/, ""); return /^[a-z0-9][a-z0-9-]{0,39}$/.test(n) ? n : null; };
  // Toute machine, tout serveur, tout équipement réseau : la page ignore si un accès est configuré, la surcouche le demande au besoin.
  H.aTerminal = function (e) { return !!e && e.type !== "appareil" && !H.docker(e) ? H.nomTerminal(e.nom) : null; };
  H.terminal = function (nom) { return H.envoyer("terminal_ouvrir", { nom: nom }, "t:" + nom, null); };
  H.boutonTerminal = function (nom, classe) { var b = H.cle(I.bouton("Terminal", classe || "clair", function () { H.terminal(nom); }), "t:" + nom); b.disabled = !!etat.occupe["t:" + nom]; return b; };
  // Celui de la tête de page : la machine choisie, sinon celle qui porte le conteneur choisi, sinon le serveur.
  H.terminalIci = function () {
    if (!etat.h) return null;
    var e = H.element(etat.choix), c = H.conteneur(etat.choix), s = H.serveur();
    return (etat.choix === "opn" ? "opnsense" : null) || H.aTerminal(e) || (c && H.aTerminal(H.element(c.hote))) || H.aTerminal(s);
  };

  H.choisir = function (id) { etat.choix = id && etat.choix === id ? null : id; etat.edite = false; if (H.dom.droite) I.vider(H.dom.droite); H.dessiner(); };
  // Montrer un élément là où il se lit : son onglet, puis sa fiche.
  H.montrer = function (onglet, id) { etat.choix = id || null; etat.edite = false; H.ouvrir(onglet); };
})();
