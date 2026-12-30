// La page « Homelab » : la colonne de droite du croquis 237. Sans choix, « À voir » (ou AdGuard sur l'onglet DNS) ; sinon la fiche
// de ce qui est choisi, et ce qu'on peut y faire. Une ligne dont la valeur n'est pas connue n'existe pas.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat, NOM_DOCKER = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
  function l(nom, sous, valeur, ton, action) { return valeur === "" || valeur === null || valeur === undefined ? null : H.l(nom, sous, valeur, ton, action); }
  function va(id) { return function () { H.choisir(id); }; }
  function pose(titre, sous, lignes, gestes, outils) { return H.tete(titre, sous, outils).concat(H.corps(lignes.filter(Boolean), gestes)); }
  function minuscule(t) { return t ? t.charAt(0).toLowerCase() + t.slice(1) : ""; }

  // Les gestes d'une machine, dans l'ordre du croquis, et seulement ceux qui ont un sens dans son état.
  var RANGS = [/instantan|sauvegard/i, /reprendre/i, /red[ée]marrer|relancer/i, /suspendre|pause/i, /d[ée]marrer|allumer/i, /[ée]teindre|arr[êe]ter/i];
  function rangDe(a) { for (var i = 0; i < RANGS.length; i++) if (RANGS[i].test(a.nom)) return i; return RANGS.length; }
  function gestesDe(actions, etatDit) {
    var marche = etatDit === "on" || etatDit === "alerte", pause = etatDit === "pause", su = marche || pause || etatDit === "off";
    return H.liste(actions).filter(function (a) { return a.genre === "bouton"; }).map(function (a, i) { return { a: a, r: rangDe(a), i: i }; }).filter(function (x) {
      if (!su || x.r === RANGS.length) return true;
      return x.r === 4 ? !marche && !pause : x.r === 1 ? pause : x.r === 3 ? marche : marche || pause;
    }).sort(function (x, y) { return x.r - y.r || x.i - y.i; }).map(function (x) { return H.boutonAction(x.a, x.r === 4 ? "cl2" : ""); });
  }
  function bascules(actions) { return H.liste(actions).filter(function (a) { return a.genre === "bascule"; }).map(function (a) { return H.bascule(a.nom, a); }); }

  // ----- À voir -----
  function ligneElement(e) { var n = H.nouveau(e.id); return H.l(e.nom, "", n ? "Nouveau" : e.etat === "on" ? (e.type === "appareil" ? "Actif" : "En marche") : H.ETATS[e.etat] || "", n ? "amb" : e.etat === "on" ? "vert" : e.etat === "alerte" ? "rge" : "", va(e.id)); }
  function ligneConteneur(c) { var t = H.etatCt(c); return H.l(c.nom, "", t[0], t[1], va(c.id)); }
  function voir(id, cle) { return H.b("Voir", function () { H.choisir(id); }, "", "w" + cle); }
  function gestesAVoir(a) {
    var ids = H.liste(a.ids).length ? a.ids : a.id ? [a.id] : [], un = ids.length === 1 ? ids[0] : null, e = un && H.element(un), c = un && H.conteneur(un), cle = "v" + (a.genre || "") + ids.join(), neufs = ids.filter(H.nouveau);
    // Ce qui vient d'arriver, de tout genre : machine, conteneur, serveur, appareil.
    if (neufs.length) {
      var acces = e && H.trouver(e.actions, function (x) { return x.genre === "bascule" && /acc[èe]s|bloqu/i.test(x.nom); }), z = e && e.type === "appareil" && H.coupure(e.zone);
      return [H.b("Enregistrer", function () { H.enregistrer(neufs, cle); }, "", cle),
        acces ? H.b("Bloquer", function () { H.agir(acces, /bloqu/i.test(acces.nom) ? "on" : "off"); }, "", acces.ref) : z && !z.coupe ? H.boutonCoupure(z, z.nom) : null];
    }
    if (a.genre === "maj") { var cts = ids.filter(H.conteneur); return [cts.length ? H.b("Mettre à jour", function () { H.maj(cts, cle); }, "", cle) : null]; }
    if (a.genre === "routeur") return H.routeur() ? [voir("opn", "opn" + a.titre)] : [];
    if (!e && !c) return [];
    return [H.aider({ id: un, titre: a.titre, question: a.titre + (a.detail ? ". " + a.detail : ""), element: c ? H.element(c.hote) : e }), voir(un, cle)];
  }
  // Le titre mène à ce dont il parle.
  function mene(a) {
    var ids = H.liste(a.ids).length ? a.ids : a.id ? [a.id] : [];
    if (ids.length === 1) return H.element(ids[0]) || H.conteneur(ids[0]) ? va(ids[0]) : null;
    if (a.genre === "routeur" && H.routeur()) return va("opn");
    return ids.length ? function () { if (a.genre === "maj") etat.conteneurs = "maj"; H.montrer(H.conteneur(ids[0]) ? "conteneurs" : "machines"); } : null;
  }
  function aVoir() {
    var h = etat.h, l0 = H.liste(h.aVoir);
    return pose("À voir", l0.length ? "" : "Aucune alerte", l0.map(function (a) {
      var p = [a.detail, a.valeur].filter(Boolean).join(", "), ou = mene(a), t = el("b", null, a.titre);
      return H.cle(el("div", "voir", null, [ou ? H.cle(H.clic(el("button", "vt", null, [t]), ou), "vt") : t, p ? el("p", null, p) : null, H.gst(gestesAVoir(a))]), "v:" + (a.id || H.liste(a.ids).join() || "") + a.titre);
    }));
  }

  // ----- AdGuard -----
  function adguard() {
    var a = H.adguard(), g, l0 = [], gestes = [], pause;
    if (!a) return etat.onglet === "dns" ? pose("AdGuard", etat.d ? "Aucune donnée d'AdGuard" : "", []) : null;
    g = a.reglages; pause = g && g.pause;
    if (g && g.protection) l0.push(H.bascule("Protection", g.protection));
    if (g) l0 = l0.concat(bascules(g.reglages));
    l0.push(l("Temps de réponse", "", H.ms(a.delai)), l("Règles", "", a.regles === null ? "" : H.fr(a.regles, 0)));
    function suspendre(m, mot, classe) { return H.b(mot, function () { H.envoyer("homelab_pause", { minutes: m }, "pause" + m, m ? "Protection suspendue " + m + " min" : "Protection rétablie"); }, classe, "pause" + m); }
    if (a.jusqua) gestes = [suspendre(0, "Reprendre", "cl2")]; else if (pause && pause.possible) gestes = [suspendre(5, "Suspendre 5 min"), suspendre(30, "30 min")];
    if (gestes[1]) gestes[1].setAttribute("aria-label", "Suspendre 30 min");
    return pose("AdGuard", a.jusqua ? "Suspendu pendant " + Math.max(1, Math.ceil((a.jusqua - Date.now()) / 60000)) + " min" : H.requetes(a), l0, gestes);
  }

  // ----- le réseau -----
  function sortie(cle) {
    var s = H.trouver(H.sorties(), function (x) { return x.cle === cle; }), t = cle === "s:tunnel" ? etat.h.tunnel : null, e = s && H.etatSortie(s);
    if (!s && !t) return null;
    s = s || { cle: cle, genre: "tunnel", nom: "", debit: {}, delai: null, perte: null, gigue: null, etat: "inconnu" };
    var sous = s.genre === "tunnel" ? { on: "Connecté", off: "Arrêté", lent: "Connecté, lent" }[s.etat] : s.etat === "off" ? "Coupée" : s.secours ? "Prend le relais si la fibre tombe" : s.etat === "lent" ? "Ligne principale, lente" : s.genre === "fibre" ? "Ligne principale" : "";
    var relance = t && H.b(t.encours ? "Relance en cours" : "Relancer", function () { H.envoyer("homelab_agir", { ref: t.ref }, t.ref, "Relance du tunnel demandée"); }, "", t.ref);
    if (relance && t.encours) relance.disabled = true;
    return pose(H.nomSortie(s), sous, [l("Délai", "", H.ms(s.delai)), l("Gigue", "", H.ms(s.gigue)), l("Perte", "", s.perte === null ? "" : H.fr(s.perte, 1) + " %"), l("Reçu", "", H.mbits(s.debit.recu)), l("Envoyé", "", H.mbits(s.debit.envoye)), t ? l("Dernière relance", "", H.ilYA(t.quand)) : null], [relance]);
  }
  function routeur() {
    var r = H.routeur(), m = r && r.mois, d = r && r.debit;
    if (!r) return null;
    var e = H.routeurElement(), relances = r.services.filter(function (s) { return s.ref; }), depuis = m && H.num(m.depuis) !== null ? new Date(m.depuis) : null;
    var lignes = [d.total === null ? null : l("Débit", "reçu, envoyé", H.deb(d.recu) + " / " + H.deb(d.envoye)), l("Connexions ouvertes", "", r.connexions === null ? "" : H.fr(r.connexions, 0)), l("Avis du système", "", H.num(r.avis) === null ? "" : r.avis ? H.fr(r.avis, 0) : "Aucun", r.avis ? "amb" : ""),
      m && H.num(m.recu) !== null ? l("Ce mois-ci", depuis ? "depuis le " + depuis.getDate() + " " + I.MOIS[depuis.getMonth()].toLowerCase() : "reçu, envoyé", H.octets(m.recu) + " / " + H.octets(m.envoye)) : null];
    if (r.services.length) lignes = lignes.concat(H.st("Services"), r.services.map(function (s) { return H.l(s.nom, "", s.marche ? "En marche" : "Arrêté", s.marche ? "vert" : ""); }));
    return pose(r.nom, [r.version, H.num(r.depuis) === null ? "" : "démarré " + H.ilYA(r.depuis)].filter(Boolean).join(", "), lignes, [H.boutonTerminal(e), H.boutonWeb(e, "OPNsense"), relances.length ? H.b("Relancer un service", function () { relancer(relances); }, "", "relancer") : null]);
  }
  function relancer(l0) {
    H.dialogue(el("div", null, null, [el("h3", null, "Relancer un service"), el("div", "lst", null, l0.map(function (s) { return H.l(s.nom, "", "Relancer", "", function () { H.fermerDialogue(); H.agir({ ref: s.ref, nom: s.nom }); }); })), H.gst([H.b("Annuler", H.fermerDialogue)])]), { nom: "Relancer un service" });
  }
  function wifi() {
    var l0 = H.liste(etat.h.elements).filter(function (e) { return e.wifi; });
    return l0.length ? pose("Wi-Fi", H.pluriel(l0.length, "appareil"), l0.map(function (e) { return H.l(e.nom, e.wifi.nom || "", H.num(e.wifi.signal) === null ? "" : e.wifi.signal + " dBm", "", va(e.id)); })) : null;
  }
  function zone(id) {
    var z = H.zoneVue(id), l0 = z && H.liste(etat.h.elements).filter(function (e) { return e.zone === id && !H.docker(e); });
    if (!z) return null;
    // Ce qui marche d'abord, dans l'ordre d'Igor.
    var n = l0.length || z.appareils, vif = function (e) { return H.marche(e) || H.nouveau(e.id); };
    l0 = l0.filter(vif).concat(l0.filter(function (e) { return !vif(e); }));
    return pose(z.nom, [z.numero ? "VLAN " + z.numero : z.distant ? "WireGuard" : "", n ? H.pluriel(n, "appareil") : "0 appareil"].filter(Boolean).join(", "),
      [z.coupe ? H.l("Internet", "", "Coupé", "rge") : null, l("Reçu", "", H.mbits(z.recu)), l("Envoyé", "", H.mbits(z.envoye)), l0.length ? H.st("Appareils") : null].concat(l0.map(ligneElement), l("Passerelle", "", z.passerelle)), [z.coupure ? H.boutonCoupure(z) : null]);
  }

  // ----- une machine, un appareil -----
  var DITS = /^(processeur|m[ée]moire|d[ée]marr[ée]|[ée]tat|disque|adresse|adresse ip|syst[èe]me)( |$)/i;
  function infos(e) { return H.liste(e.infos).filter(function (i) { return i.valeur && !DITS.test(i.nom); }).map(function (i) { return l(i.nom, "", H.valeur(i.valeur)); }); }
  function identite(e) {
    var z = H.zone(e.zone), hote = H.element(e.hote);
    return [hote ? H.l(hote.type === "hote" ? "Serveur" : "Machine", "", hote.nom, "", va(hote.id)) : null, l("Système", "", e.systeme), l("Adresse", "", e.adresse), z ? H.l("Réseau", "", z.nom, "", va("z:" + z.id)) : null, e.wifi ? l("Wi-Fi", "", (e.wifi.nom || "Connecté") + (H.num(e.wifi.signal) === null ? "" : ", " + e.wifi.signal + " dBm")) : null, e.vpn ? H.l("Tunnel", "", e.vpn.enligne ? "Connecté" : "Déconnecté", e.vpn.enligne ? "vert" : "") : null, l("Fabricant", "", e.fabricant), l("Adresse MAC", "", e.mac)];
  }
  function crayon(e) { var b = H.clic(el("button", "x petit", null, [H.ic("crayon")]), function () { H.modifier(e.id); }); b.setAttribute("aria-label", "Modifier"); b.dataset.t = "Modifier"; return [H.cle(b, "crayon")]; }
  function mesures(e) { var t = H.num(e.memoireTotale); return H.marche(e) ? [l("Processeur", "", H.pct(e.cpu)), l("Mémoire", t ? "de " + H.memoire(t) : "", H.pct(e.memoire)), l("Allumée depuis", "", H.duree(e.depuis))] : [H.l(H.ETATS[e.etat] || "État non connu", H.num(e.depuis) !== null ? "depuis " + H.duree(e.depuis) : "", "")]; }
  function communs(e) { return [H.nouveau(e.id) ? H.b("Enregistrer", function () { H.enregistrer([e.id], "n" + e.id); }, "", "n" + e.id) : null].concat(gestesDe(e.actions, e.etat), e.dormantes ? H.boutonActiver(e) : null); }
  function serveur(e) {
    var s = H.trouver(H.serveurs(), function (x) { return x.id === e.id; }), m = H.machines(e.id), x = H.sauvegarde(s), d = H.ilYA(s.depuis), docker = H.conteneursDe(e.id);
    var lignes = infos(e).concat(m.length ? H.l("Machines", "en marche", m.filter(H.marche).length + " sur " + m.length) : null, x ? H.l("Dernière sauvegarde", "", x.ok === false ? "Échouée" : H.num(x.quand) === null ? "Réussie" : H.nuit(x.quand), x.ok === false ? "rge" : "") : null, l("Adresse", "", e.adresse));
    if (docker.length) lignes = lignes.concat(H.st("Conteneurs"), docker.map(ligneConteneur));
    if (m.length) lignes = lignes.concat(H.st("Machines"), m.map(ligneElement));
    return pose("Serveur " + e.nom, [e.systeme || (H.proxmox(s) ? "Proxmox VE" : ""), d ? "démarré " + d : ""].filter(Boolean).join(", "), lignes.concat(bascules(e.actions)), [H.boutonTerminal(e), H.proxmox(s) ? H.boutonWeb(e, "Proxmox", 8006) : null].concat(communs(e)), crayon(e));
  }
  function machine(e) {
    var docker = H.conteneursDe(e.id), lignes = [];
    if (docker.length) lignes = [H.st("Conteneurs")].concat(docker.map(ligneConteneur), H.st("Machine"));
    lignes = lignes.concat(mesures(e), infos(e), identite(e), bascules(e.actions));
    return pose(e.nom, H.nouveau(e.id) ? "Nouveau" : e.type === "appareil" || e.type === "reseau" ? H.TYPE.filter(function (t) { return t[0] === e.type; })[0][1] : H.sousMachine(e), lignes, (H.marche(e) ? [H.boutonTerminal(e)] : []).concat(communs(e)), crayon(e));
  }
  function appareil(e) {
    var n = H.nouveau(e.id), z = n && H.coupure(e.zone);
    return pose(e.nom, n ? "Nouveau" : e.type === "reseau" ? "Équipement réseau" : "Appareil", [H.l("État", "", e.etat === "on" ? "Actif" : H.ETATS[e.etat] || "Non connu", e.etat === "on" ? "vert" : e.etat === "alerte" ? "rge" : "")].concat(l("Processeur", "", H.pct(e.cpu)), l("Mémoire", "", H.pct(e.memoire)), infos(e), identite(e), bascules(e.actions)), [e.type === "reseau" ? H.boutonTerminal(e) : null].concat(communs(e), z && !z.coupe ? H.boutonCoupure(z, z.nom) : null), crayon(e));
  }

  // ----- un conteneur -----
  function conteneur(c) {
    var e = H.element(c.id), t = H.etatCt(c), on = H.marche(c) || c.etat === "pause", hote = H.element(c.hote), p = H.pileDe(c), a = c.actions.filter(function (x) { return x.genre === "bouton"; }), nom = NOM_DOCKER.test(c.nom);
    var pile = c.pile ? H.conteneurs().filter(function (x) { return x.pile === c.pile && x.id !== c.id && x.hote === c.hote; }) : [];
    var lignes = [on ? l("Processeur", "", H.pct(c.cpu)) : null, on ? l("Mémoire", "", H.memoireCt(c)) : null, l(on ? "Démarré" : "Arrêté", "", H.ilYA(c.depuis)), l("Redémarrages", "", H.num(c.redemarrages) === null ? "" : H.fr(c.redemarrages, 0), c.redemarrages ? "rge" : ""), c.majDispo ? H.l("Image", "nouvelle version", "Disponible", "amb") : null].concat(bascules(c.actions));
    if (pile.length || (p && H.liste(p.actions).length)) lignes = lignes.concat(H.st("Même pile"), pile.map(ligneConteneur), p ? bascules(p.actions) : []);
    if (p) { var gp = gestesDe(p.actions, "inconnu"); gp.forEach(function (b, i) { b.textContent += " la pile"; }); if (gp.length) lignes.push(H.gst(gp)); }
    if (c.image) lignes.push(H.long(c.image, "image", ""));
    if (e) lignes = lignes.concat(infos(e));
    function terminal(mot, commande) { return H.term && hote && on && nom && c.etat !== "pause" ? H.b(mot, function () { H.term.ouvrirPour(hote, commande); }, "cl2", "t:" + mot + c.id) : null; }
    return pose(c.nom, [hote ? hote.nom : "", minuscule(t[0])].filter(Boolean).join(", "), lignes, [terminal("Terminal", "docker exec -it " + c.nom + " sh"), terminal("Voir le journal", "docker logs " + c.nom + " --tail 50"),
      H.nouveau(c.id) ? H.b("Enregistrer", function () { H.enregistrer([c.id], "n" + c.id); }, "", "n" + c.id) : null, c.majDispo ? H.b("Mettre à jour", function () { H.maj([c.id], "m" + c.id); }, "", "m" + c.id) : null,
      c.etat === "alerte" ? H.aider({ id: c.id, titre: c.nom + " : " + minuscule(t[0]), question: c.nom + " : " + minuscule(t[0]), element: hote }, "") : null].concat(gestesDe(a, c.etat), e && e.dormantes ? H.boutonActiver(e) : null), e ? crayon(e) : null);
  }

  // ----- corriger ce qu'Igor croit d'une machine -----
  H.modifier = function (id) {
    var e = H.element(id);
    if (!e) return;
    var nom = I.champ("text"), z = H.zone(e.zone), type = I.liste(H.TYPE, e.type), reseau = I.liste([["", "Automatique"]].concat(H.liste(etat.h.zones).map(function (x) { return [x.id, x.nom + (x.numero ? ", VLAN " + x.numero : "")]; })), z ? z.id : "");
    nom.maxLength = 40; nom.value = e.nom;
    function corriger(args) { args.id = e.id; return I.demander("homelab_corriger", args).then(function (r) { if (!r.ok) { I.erreur(r); return r; } H.fermerDialogue(); if (args.retire) etat.choix = null; I.dire(args.retire ? "Machine retirée" : "Machine enregistrée", "bon"); H.dessiner(); H.charger(); return r; }); }
    var enregistrer = I.unique(function () {
      var a = {}, neuf = H.nouveau(e.id);
      if (nom.value.trim() && nom.value.trim() !== e.nom) a.nom = nom.value.trim();
      if (type.value !== e.type) a.type = type.value;
      if (reseau.value !== (z ? z.id : "")) a.zone = reseau.value || null;
      // Ranger une machine neuve, c'est aussi l'enregistrer.
      if (!Object.keys(a).length) { H.fermerDialogue(); return neuf ? H.enregistrer([e.id], "n" + e.id) : null; }
      return corriger(a).then(function (r) { if (neuf && r.ok) return H.enregistrer([e.id], "n" + e.id); });
    });
    nom.onkeydown = function (ev) { if (ev.key === "Enter") enregistrer(); };
    var ok = H.b("Enregistrer", null, "cl2"), bord = H.b(null, null, "bord"), retirer;
    bord.appendChild(el("span", null, "Retirer"));      // le mot que deuxTemps remplace
    retirer = I.deuxTemps(bord, "Confirmer", function () { corriger({ retire: true }); });
    ok.addEventListener("click", enregistrer);
    H.dialogue(el("div", null, null, [el("h3", null, "Modifier " + e.nom), el("div", "form", null, [I.etiquette("Nom", [nom]), I.etiquette("Type", [type]), I.etiquette("Réseau", [reseau])]), el("div", "gst", null, [retirer, H.b("Annuler", H.fermerDialogue), ok])]), { nom: "Modifier " + e.nom, focus: nom });
  };

  function choisie(x) {
    if (x === "opn") return routeur();
    if (x === "adguard") return adguard();
    if (x === "wifi") return wifi();
    if (x === "refus") return H.ficheRefus();
    if (x === "regles") return H.ficheRegles();
    if (x.slice(0, 2) === "s:") return sortie(x);
    if (x.slice(0, 2) === "z:") return zone(x.slice(2));
    if (x.slice(0, 2) === "r:") return H.vues.regles.fiche(x.slice(2));
    var c = H.conteneur(x), e = H.element(x);
    return c ? conteneur(c) : !e ? null : e.type === "hote" ? serveur(e) : e.type === "appareil" || e.type === "reseau" ? appareil(e) : machine(e);
  }
  H.fiche = function () {
    var f = etat.choix ? choisie(etat.choix) : null;
    if (!f) { etat.choix = null; f = etat.onglet === "dns" ? adguard() : aVoir(); }
    return f;
  };
})();
