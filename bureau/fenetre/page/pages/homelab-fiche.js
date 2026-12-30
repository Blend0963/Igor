// La page « Homelab » : la colonne de droite. Sans choix, « À voir » (ou le DNS) ; sinon la fiche de ce qui est choisi, et ce qu'on peut y faire.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat, info = H.info;
  var TONS = { bon: "vert", alerte: "ambre", arret: "" };

  // Une fiche : le titre, une ligne dessous, le corps qui défile, les boutons en bas.
  function fiche(titre, sous, corps, gestes, crayon) {
    var croix = I.bouton("", "petit", function () { H.choisir(null); }, "fermer"); croix.title = "Fermer"; croix.setAttribute("aria-label", "Fermer");
    var c = I.carte(titre, [el("div", "act", null, [crayon, etat.choix ? croix : null])], "fiche");
    if (sous) c.appendChild(el("div", "sous haut", sous));
    c.appendChild(el("div", "defile", null, corps));
    gestes = (gestes || []).filter(Boolean);
    if (gestes.length) c.appendChild(el("div", "gestes", null, gestes));
    return c;
  }
  H.fiche = fiche;
  function sous(texte) { return el("div", "sous", texte); }
  function ligneElement(e) {
    var neuf = H.nouveau(e.id);
    return H.cle(I.ligne({ nom: e.nom, droite: el("span", "d" + (neuf ? " ambre" : e.etat === "on" ? " vert" : e.etat === "alerte" ? " rge" : ""), neuf ? "Nouveau" : H.ETATS[e.etat]), action: function () { H.choisir(e.id); } }), "f" + e.id);
  }
  function ligneConteneur(c) { var t = H.etatCt(c); return H.cle(I.ligne({ nom: c.nom, droite: el("span", "d " + t[1], t[0]), action: function () { H.choisir(c.id); } }), "f" + c.id); }

  // ----- À voir -----
  function gestesDe(a) {
    var ids = a.ids && a.ids.length ? a.ids : a.id ? [a.id] : [], e = H.element(a.id || ids[0]), cle = "v" + (a.genre || "") + ids.join(), l = [];
    // Ce qui vient d'arriver, de tout genre : machine, conteneur, serveur, appareil.
    var neufs = ids.filter(H.nouveau);
    if (neufs.length) {
      l.push(H.bouton("Enregistrer", "", cle, function () { H.enregistrer(neufs, cle); }));
      var c = ids.length === 1 && e && e.type === "appareil" && H.coupure(e.zone), z = c && H.zone(c.zone);
      if (c) l.push(H.boutonCoupure(c, z ? z.nom : ""));
      if (ids.length === 1 && e && e.dormantes) l.push(H.boutonActiver(e));
      if (ids.length === 1 && e) l.push(H.cle(I.bouton("Modifier", "clair", function () { H.modifier(e.id); }), "e" + cle));
      else l.push(H.cle(I.bouton("Voir", "clair", function () { H.montrer("machines"); }), "w" + cle));
      return l;
    }
    if (a.genre === "maj" && ids.some(H.conteneur)) l.push(H.bouton("Mettre à jour", "", cle, function () { H.maj(ids.filter(H.conteneur), cle); }));
    if (a.genre === "maj" && ids.length > 1) l.push(H.cle(I.bouton("Voir", "clair", function () { etat.conteneurs = "maj"; H.montrer("conteneurs"); }), "w" + cle));
    else if (e || H.conteneur(a.id)) l.push(H.cle(I.bouton("Voir", "clair", function () { H.choisir(a.id || ids[0]); }), "w" + cle));
    else if (a.genre === "routeur") l.push(H.cle(I.bouton("Voir", "clair", function () { H.choisir("opn"); }), "w" + cle));
    return l;
  }
  function aVoir() {
    var h = etat.h, b = el("div", "defile");
    var c = I.carte("À voir", null, "fiche avoir");
    h.aVoir.forEach(function (a) {
      var g = gestesDe(a);
      b.appendChild(el("div", "voir", null, [el("div", "vt", null, [el("b", null, a.titre), a.valeur ? el("span", "ambre", a.valeur) : null]), a.detail ? el("p", null, a.detail) : null, g.length ? el("div", "gestes", null, g) : null]));
    });
    if (!h.aVoir.length) b.appendChild(I.rien("Aucune alerte"));
    var gros = etat.onglet === "reseau" && h.schema && h.schema.echanges || [];
    if (gros.length) {
      b.appendChild(el("div", "sous titre", "Plus gros échanges"));
      gros.slice(0, 6).forEach(function (x) { b.appendChild(I.ligne({ nom: x.de + " vers " + x.vers, sous: x.sous || null, droite: H.mbits(x.debit) })); });
    }
    c.appendChild(b);
    return c;
  }

  // ----- les blocs du réseau -----
  // Ce que le module des blocs dit d'un bloc (null sans schéma), et ce que cette page y ajoute : ce qui se choisit, ce qui se commande.
  function dit(id, sauf) { var f = window.IgorBlocs.fiche(H.donnees(), id); return f && { titre: f.titre, sous: f.sous, lignes: f.lignes.filter(function (x) { return !sauf || sauf.indexOf(x.nom) < 0; }).map(function (x) { return info(x.nom, x.valeur, TONS[x.ton] || ""); }) }; }
  function ficheSortie(cle) {
    var f = dit("s:" + cle), t = cle === "tunnel" ? etat.h.tunnel : null, corps = f ? f.lignes : [];
    if (!f && !t) return null;
    if (t && t.quand) corps.push(info("Dernière relance", I.ilYA(t.quand)));
    var b = t && H.bouton(t.encours ? "Relance en cours" : "Relancer le tunnel", "", t.ref, function () { H.envoyer("homelab_agir", { ref: t.ref }, t.ref, "Relance du tunnel demandée"); });
    if (b && t.encours) b.disabled = true;
    return fiche(f ? f.titre : "Tunnel", f ? f.sous : null, corps, [b]);
  }
  function ficheRouteur() {
    var h = etat.h, r = h.schema && h.schema.routeur || {}, f = dit("opn", ["Processeur", "Mémoire", "Refus au journal"]), ok = h.sources.reseau === "ok", l = [], refus = r.refus !== undefined ? r.refus : h.bloques;
    if (r.cpu !== undefined) l.push(H.barre("Processeur", r.cpu, 100, H.pct(r.cpu)));
    if (r.memoire !== undefined) l.push(H.barre("Mémoire", r.memoire, 100, H.pct(r.memoire)));
    l.push(info("État", ok ? "Connecté" : h.sources.reseau === "absente" ? "Absent" : "Hors ligne", ok ? "vert" : "rge"));
    if (f) l = l.concat(f.lignes);
    if (typeof refus === "number") l.push(H.cle(info("Connexions refusées", I.nombre(refus, 0), refus ? "ambre" : "", function () { etat.regle = "refuses"; H.montrer("regles"); }), "refus"));
    var services = h.parefeu.filter(function (x) { return x.groupe === "Services"; });
    if (services.length) { l.push(sous("Services")); services.forEach(function (x) { l.push(H.bascule(x.nom, x)); }); }
    if (etat.r && etat.r.bavards.length) {
      l.push(sous("Plus gros échanges"));
      etat.r.bavards.slice(0, 8).forEach(function (x) { var n = H.barre(x.nom, x.octets, etat.r.bavards[0].octets, H.octets(x.octets)); n.title = x.nom + (x.vers.length ? " vers " + x.vers.join(", ") : ""); l.push(n); });
    }
    return fiche(f ? f.titre : "OPNsense", "Routeur et pare-feu", l, [ok ? H.boutonTerminal("opnsense") : null]);
  }
  function appareils(id) { return window.IgorBlocs.appareils(H.donnees(), id).map(function (e) { return H.element(e.id); }); }
  function ficheWifi() {
    var f = dit("wifi");
    return f && fiche(f.titre, f.sous, appareils("wifi").map(function (e) { return H.cle(I.ligne({ nom: e.nom, sous: e.wifi.nom || null, droite: e.wifi.signal === null ? "" : e.wifi.signal + " dBm", action: function () { H.choisir(e.id); } }), "f" + e.id); }));
  }
  function ficheZone(id) {
    var z = H.zone(id), f = dit("z:" + id), c = H.coupure(id), corps = f ? f.lignes : [];
    if (!z) return null;
    var l = appareils("z:" + id), n = f ? f.sous : l.length ? H.pluriel(l.length, "appareil") : "Aucun appareil";
    if (z.passerelle) corps.push(info("Passerelle", z.passerelle));
    if (c && c.action.actif === true) corps.unshift(info("Internet", "Coupé", "rge"));
    if (l.length) corps.push(sous("Appareils"));
    l.forEach(function (e) { corps.push(ligneElement(e)); });
    return fiche(z.nom, [z.numero ? "VLAN " + z.numero : z.distant ? "Accès distant" : "", n].filter(Boolean).join(", "), corps, [c ? H.boutonCoupure(c) : null]);
  }

  // ----- une machine, un appareil, un conteneur -----
  H.modifier = function (id) { etat.choix = id; etat.edite = true; I.vider(H.dom.droite); H.dessiner(); };
  function crayonDe() {
    var b = I.bouton("", "petit", function () { H.modifier(etat.choix); }, "crayon"); b.title = "Modifier"; b.setAttribute("aria-label", "Modifier");
    return b;
  }
  function ficheElement(e) {
    var c = H.conteneur(e.id), z = H.zone(e.zone), hote = H.element(e.hote), l = [], gestes = [], neuf = H.nouveau(e.id);
    function ajoute(nom, v, classe) { if (v) l.push(info(nom, v, classe)); }
    var cpu = c && c.cpu !== null ? c.cpu : e.cpu;
    if (cpu !== null) l.push(H.barre("Processeur", cpu, 100, H.pct(cpu)));
    if (e.memoire !== null) l.push(H.barre("Mémoire", e.memoire, 100, H.pct(e.memoire)));
    if (c && c.memoireMo !== null) ajoute("Mémoire utilisée", H.octets(c.memoireMo * 1e6));
    if (c) ajoute("État", c.etat === "alerte" ? H.etatCt(c)[0] : H.ETATS_CT[c.etat], c.etat === "on" ? "vert" : c.etat === "alerte" ? "rge" : "");
    else ajoute("État", H.ETATS[e.etat], e.etat === "on" ? "vert" : e.etat === "alerte" ? "rge" : "");
    if (hote) l.push(H.cle(I.ligne({ nom: hote.type === "hote" ? "Serveur" : "Machine", droite: hote.nom, classe: "nu", action: function () { H.choisir(hote.id); } }), "h" + hote.id));
    if (c) {
      if (c.redemarrages !== null) ajoute("Redémarrages", String(c.redemarrages), c.redemarrages ? "ambre" : "");
      if (c.image) l.push(I.ligne({ nom: "Image", sous: c.image, droite: c.majDispo ? el("span", "d ambre", "Nouvelle version") : null, classe: "nu" }));
      else if (c.majDispo) ajoute("Image", "Nouvelle version", "ambre");
    }
    ajoute("Adresse", e.adresse); if (z) l.push(H.cle(info("Réseau", H.nomZone(z), "", function () { H.choisir("z:" + z.id); }), "z" + z.id));
    ajoute("Wi-Fi", e.wifi ? e.wifi.nom + (e.wifi.signal === null ? "" : ", " + e.wifi.signal + " dBm") : "");
    ajoute("Tunnel", e.vpn ? (e.vpn.enligne ? "Connecté" : "Déconnecté") : ""); ajoute("Fabricant", e.fabricant); ajoute("Adresse MAC", e.mac);
    e.infos.forEach(function (i) { ajoute(i.nom, H.valeur(i.valeur)); });
    var actions = c ? c.actions : e.actions;
    actions.filter(function (a) { return a.genre === "bascule"; }).forEach(function (a) { l.push(H.bascule(a.nom, a)); });
    // La pile entière : ses commandes sont celles que Home Assistant propose pour elle.
    var p = H.pile(c);
    if (p) {
      l.push(sous("Pile " + p.nom));
      p.actions.forEach(function (a) { l.push(a.genre === "bascule" ? H.bascule(a.nom, a) : el("div", "gestes", null, [H.boutonAction(a)])); });
    }
    if (c && c.pile) {
      var pile = H.conteneurs().filter(function (x) { return x.pile === c.pile && x.id !== c.id && x.hote === c.hote; });
      if (pile.length) { l.push(sous("Même pile")); pile.forEach(function (x) { l.push(ligneConteneur(x)); }); }
    }
    if (!c) {
      var dedans = e.type === "hote" ? H.machines(e.id) : [], docker = H.conteneurs().filter(function (x) { return x.hote === e.id; });
      if (dedans.length) { l.push(sous("Machines")); dedans.forEach(function (x) { l.push(ligneElement(x)); }); }
      if (docker.length) { l.push(sous("Conteneurs")); docker.forEach(function (x) { l.push(ligneConteneur(x)); }); }
    }
    var t = H.aTerminal(e), coupure = neuf && H.coupure(e.zone);
    if (t) gestes.push(H.boutonTerminal(t));
    if (neuf) gestes.push(H.bouton("Enregistrer", "", "n" + e.id, function () { H.enregistrer([e.id], "n" + e.id); }));
    if (e.dormantes) gestes.push(H.boutonActiver(e));
    if (coupure) gestes.push(H.boutonCoupure(coupure, z ? z.nom : ""));
    if (c && c.majDispo) gestes.push(H.bouton("Mettre à jour", "", "m" + c.id, function () { H.maj([c.id], "m" + c.id); }));
    actions.filter(function (a) { return a.genre === "bouton"; }).forEach(function (a) { gestes.push(H.boutonAction(a)); });
    return fiche(e.nom, neuf ? "Nouveau" : null, l, gestes, H.element(e.id) ? crayonDe() : null);
  }
  // Un conteneur que la liste des machines ne connaît pas : ce que le cœur en dit, sans correction possible.
  function sansElement(c) { return { id: c.id, nom: c.nom, type: "ct", lxc: false, etat: "inconnu", zone: null, hote: c.hote, cpu: null, memoire: null, adresse: "", mac: "", fabricant: "", wifi: null, vpn: null, infos: [], actions: [], dormantes: 0 }; }

  function formulaire(e) {
    var c = I.carte("Modifier", null, "fiche form"), nom = I.champ("text"), z = H.zone(e.zone);
    nom.maxLength = 40; nom.value = e.nom;
    var type = I.liste(H.TYPE, e.type), vlan = I.liste([["", "Automatique"]].concat(etat.h.zones.map(function (x) { return [x.id, H.nomZone(x)]; })), z ? z.id : "");
    function finir() { etat.edite = false; I.vider(H.dom.droite); H.dessiner(); }
    function corriger(args) { args.id = e.id; return I.demander("homelab_corriger", args).then(function (r) { if (!r.ok) return I.erreur(r); etat.edite = false; I.vider(H.dom.droite); I.dire(args.retire ? "Machine retirée" : "Machine enregistrée", "bon"); return H.charger(); }); }
    var enregistrer = I.unique(function () {
      var a = {};
      if (nom.value.trim() !== e.nom) a.nom = nom.value.trim();
      if (type.value !== e.type) a.type = type.value;
      if (vlan.value !== (z ? z.id : "")) a.zone = vlan.value || null;
      // Ranger une machine neuve, c'est aussi l'enregistrer.
      var neuf = H.nouveau(e.id), change = Object.keys(a).length > 0;
      if (!change) { finir(); return neuf ? H.enregistrer([e.id], "n" + e.id) : null; }
      return corriger(a).then(function () { if (neuf && !etat.edite) return H.enregistrer([e.id], "n" + e.id); });
    });
    c.appendChild(I.etiquette("Nom", [nom])); c.appendChild(I.etiquette("Type", [type])); c.appendChild(I.etiquette("Réseau", [vlan]));
    nom.addEventListener("keydown", function (ev) { if (ev.key === "Enter") enregistrer(); });
    c.appendChild(el("div", "pied", null, [I.deuxTemps(I.bouton("Retirer", "danger"), "Confirmer", function () { corriger({ retire: true }); }), el("div", "act", null, [I.bouton("Annuler", "", finir), I.bouton("Enregistrer", "or", enregistrer)])]));
    return c;
  }

  function choisie() {
    var x = etat.choix, e = H.element(x), c = H.conteneur(x);
    if (!x) return null;
    if (x === "opn") return ficheRouteur();
    if (x === "wifi") return ficheWifi();
    if (x.slice(0, 2) === "s:") return ficheSortie(x.slice(2));
    if (x.slice(0, 2) === "z:") return ficheZone(x.slice(2));
    if (x.slice(0, 2) === "r:") return H.vues.regles.fiche(x.slice(2));
    if (e && etat.edite) return formulaire(e);
    return e ? ficheElement(e) : c ? ficheElement(sansElement(c)) : null;
  }
  H.dessinerFiche = function () {
    var d = H.dom.droite;
    if (etat.edite && d.firstChild) return;          // une saisie en cours n'est jamais effacée par une relecture
    var ancien = d.querySelector(".defile"), y = ancien && H.dom.fiche === etat.choix ? ancien.scrollTop : 0, f = choisie();
    if (!f) { etat.choix = null; var v = H.vues[etat.onglet]; f = v.accueil ? v.accueil() : aVoir(); }
    I.vider(d).appendChild(f); H.dom.fiche = etat.choix;
    var b = d.querySelector(".defile"); if (b) b.scrollTop = y;
  };
})();
