// La page « Homelab » : les machines, le réseau et le DNS de la maison. Une commande est une référence opaque ; tout ce
// qui coupe quelque chose est confirmé par le service, dans sa propre fenêtre : la page n'a ni la question, ni le jeton.
(function () {
  "use strict";
  var I = window.Igor, el = I.el, dom = {}, minuterie = null, attente = null;
  var etat = { onglet: "machines", h: null, r: null, d: null, choisie: null, q: "", vue: "echanges", qr: "", qd: "", bloquees: false, edite: false, occupe: {} };
  var TYPES = [["hote", "Serveurs"], ["vm", "Machines virtuelles"], ["ct", "Conteneurs"], ["reseau", "Équipements réseau"], ["appareil", "Appareils"]];
  var TYPE = [["hote", "Serveur"], ["vm", "Machine virtuelle"], ["ct", "Conteneur"], ["reseau", "Équipement réseau"], ["appareil", "Appareil"]];
  var ETATS = { on: "En marche", off: "Arrêtée", alerte: "À surveiller", absent: "Absente", inconnu: "État inconnu" };
  var CHERCHE_MS = 350, RELIT_MS = 20000;

  function trouver(l, f) { for (var i = 0; i < l.length; i++) if (f(l[i])) return l[i]; return null; }
  function element(id) { return etat.h && id ? trouver(etat.h.elements, function (e) { return e.id === id; }) : null; }
  function zone(id) { return etat.h && id ? trouver(etat.h.zones, function (z) { return z.id === id; }) : null; }
  function nomZone(z) { return z.nom + (z.numero ? " (" + z.numero + ")" : ""); }
  function pct(v) { return v === null ? "–" : I.nombre(v, 0) + " %"; }
  function contient(q, textes) { return !q || textes.join(" ").toLowerCase().indexOf(q.toLowerCase()) >= 0; }
  function octets(n) {
    var u = ["o", "Ko", "Mo", "Go", "To"], i = 0;
    while (n >= 1000 && i < 4) { n /= 1000; i++; }
    return I.nombre(n, i && n < 10 ? 1 : 0) + " " + u[i];
  }
  function valeur(t) { return /^\d{4}-\d\d-\d\dT/.test(t) ? I.quand(Date.parse(t)) : t; }
  function barre(nom, v, maxi, dit) {
    var j = el("div", null, null, [el("i")]);
    j.firstChild.style.width = Math.max(0, Math.min(100, maxi ? 100 * v / maxi : 0)) + "%";
    var b = el("div", "barre", null, [el("span", null, nom), j, el("b", null, dit)]);
    b.title = nom;
    return b;
  }
  // Une liste redessinée garde sa place.
  function remplir(boite, faire) { var y = boite.scrollTop; I.vider(boite); faire(boite); boite.scrollTop = y; }

  // ----- les commandes -----
  function envoyer(commande, args, cle, dit) {
    if (etat.occupe[cle]) return;
    etat.occupe[cle] = true; dessiner();
    return I.demander(commande, args).then(function (r) {
      delete etat.occupe[cle];
      if (r.ok) { if (dit) I.dire(dit, "bon"); setTimeout(charger, 1500); } else I.erreur(r);
      dessiner();
      return r;
    });
  }
  function agir(a, sens) { return envoyer("homelab_agir", { ref: a.ref, sens: sens }, a.ref, a.nom + " : commande envoyée"); }
  function bascule(nom, sous, a) {
    var i = I.interrupteur(a.actif === true, nom, function (v) { agir({ ref: a.ref, nom: nom }, v ? "on" : "off"); });
    if (etat.occupe[a.ref]) i.disabled = true;
    return I.ligne({ nom: nom, sous: sous, droite: i });
  }

  // ----- Machines -----
  function construireMachines(corps) {
    var g = I.carte("Machines", [dom.nombre = el("span", null, "")]), c = I.recherche(function (q) { etat.q = q; dessiner(); });
    c.champ.value = etat.q; dom.champ = c.champ;
    g.appendChild(c); g.appendChild(dom.liste = el("div", "defile"));
    corps.appendChild(g); corps.appendChild(dom.droite = el("div", "cote"));
  }
  function choisir(id) { etat.choisie = id; etat.edite = false; dessiner(); }
  function dessinerMachines() {
    var h = etat.h, vues = h.elements.filter(function (e) { var z = zone(e.zone); return contient(etat.q, [e.nom, e.adresse, z ? z.nom : ""]); });
    if (!element(etat.choisie)) {
      var d = trouver(h.aVoir, function (a) { return element(a.id); }) || trouver(h.elements, function (e) { return e.type === "hote"; }) || h.elements[0];
      etat.choisie = d ? d.id : null;
    }
    dom.nombre.textContent = String(h.elements.length);
    remplir(dom.liste, function (b) {
      TYPES.forEach(function (t) {
        var l = vues.filter(function (e) { return e.type === t[0]; });
        if (!l.length) return;
        b.appendChild(el("div", "sous", t[1]));
        l.forEach(function (e) {
          var z = zone(e.zone), rouge = e.etat === "alerte";
          var n = I.ligne({ nom: e.nom, sous: ETATS[e.etat] + (z ? " · " + z.nom : ""), droite: el("span", "d" + (rouge ? " rge" : ""), e.cpu === null ? "" : pct(e.cpu)), classe: "sel" + (e.etat === "off" || e.etat === "absent" ? " eteinte" : ""), choisie: e.id === etat.choisie, action: function () { choisir(e.id); } });
          n.insertBefore(el("i", "point" + (e.etat === "on" ? " la" : rouge ? " ko" : "")), n.firstChild);
          b.appendChild(n);
        });
      });
      if (!vues.length) b.appendChild(I.rien(etat.q ? "Aucun résultat" : "Aucune machine"));
    });
    if (etat.edite && dom.droite.firstChild) return;          // une saisie en cours n'est jamais effacée par une relecture
    var ancien = dom.droite.querySelector(".fiche .defile"), y = ancien && dom.fiche === etat.choisie ? ancien.scrollTop : 0;
    I.vider(dom.droite); dom.fiche = etat.choisie;
    if (h.aVoir.length) {
      var v = I.carte("À voir", null, "avoir");
      h.aVoir.slice(0, 4).forEach(function (a) { v.appendChild(I.ligne({ nom: a.titre, sous: a.detail || null, droite: el("span", "d rge", a.valeur), action: element(a.id) ? function () { choisir(a.id); } : null })); });
      dom.droite.appendChild(v);
    }
    var e = element(etat.choisie);
    if (e) { var f = etat.edite ? formulaire(e) : fiche(e); dom.droite.appendChild(f); var b = f.querySelector(".defile"); if (b) b.scrollTop = y; }
  }
  function fiche(e) {
    var crayon = I.bouton("", "", function () { etat.edite = true; I.vider(dom.droite); dessiner(); }, "crayon"); crayon.title = "Modifier"; crayon.setAttribute("aria-label", "Modifier");
    var c = I.carte(e.nom, [crayon], "fiche"), b = el("div", "defile"), z = zone(e.zone), hote = element(e.hote);
    function info(nom, v, classe) { if (v) b.appendChild(I.ligne({ nom: nom, droite: el("span", "d lisible" + (classe ? " " + classe : ""), v), classe: "nu" })); }
    c.firstChild.classList.add("act-haut");
    if (e.cpu !== null) b.appendChild(barre("Processeur", e.cpu, 100, pct(e.cpu)));
    if (e.memoire !== null) b.appendChild(barre("Mémoire", e.memoire, 100, pct(e.memoire)));
    info("État", ETATS[e.etat], e.etat === "on" ? "vert" : e.etat === "alerte" ? "rge" : "");
    if (hote) b.appendChild(I.ligne({ nom: "Serveur", droite: hote.nom, classe: "nu", action: function () { choisir(hote.id); } }));
    info("Adresse", e.adresse); info("VLAN", z ? nomZone(z) : "");
    info("Wi-Fi", e.wifi ? e.wifi.nom + (e.wifi.signal === null ? "" : " · " + e.wifi.signal + " dBm") : "");
    info("Tunnel", e.vpn ? (e.vpn.enligne ? "Connecté" : "Déconnecté") : ""); info("Fabricant", e.fabricant); info("Adresse MAC", e.mac);
    e.infos.forEach(function (i) { info(i.nom, valeur(i.valeur)); });
    e.actions.filter(function (a) { return a.genre === "bascule"; }).forEach(function (a) { b.appendChild(bascule(a.nom, null, a)); });
    c.appendChild(b);
    var boutons = e.actions.filter(function (a) { return a.genre === "bouton"; }).map(function (a) {
      var n = I.bouton(a.nom, !a.coupe && e.etat === "off" ? "or" : "", function () { agir(a); }); n.disabled = !!etat.occupe[a.ref]; return n;
    });
    if (e.dormantes) { var n = I.bouton(e.dormantes > 1 ? "Activer " + e.dormantes + " commandes" : "Activer une commande", "", function () { envoyer("homelab_activer", { id: e.id }, e.id, "Commandes activées dans Home Assistant"); }); n.disabled = !!etat.occupe[e.id]; boutons.push(n); }
    if (boutons.length) c.appendChild(el("div", "gestes", null, boutons));
    return c;
  }
  function formulaire(e) {
    var c = I.carte("Modifier", null, "fiche form"), nom = I.champ("text"), z = zone(e.zone);
    nom.maxLength = 40; nom.value = e.nom;
    var type = I.liste(TYPE, e.type), vlan = I.liste([["", "Automatique"]].concat(etat.h.zones.map(function (x) { return [x.id, nomZone(x)]; })), z ? z.id : "");
    function finir() { etat.edite = false; I.vider(dom.droite); dessiner(); }
    function corriger(args) { args.id = e.id; return I.demander("homelab_corriger", args).then(function (r) { if (!r.ok) return I.erreur(r); etat.edite = false; I.vider(dom.droite); I.dire(args.retire ? "Machine retirée" : "Machine enregistrée", "bon"); return charger(); }); }
    var enregistrer = I.unique(function () {
      var a = {};
      if (nom.value.trim() !== e.nom) a.nom = nom.value.trim();
      if (type.value !== e.type) a.type = type.value;
      if (vlan.value !== (z ? z.id : "")) a.zone = vlan.value || null;
      if (!Object.keys(a).length) return finir();
      return corriger(a);
    });
    c.appendChild(I.etiquette("Nom", [nom])); c.appendChild(I.etiquette("Type", [type])); c.appendChild(I.etiquette("VLAN", [vlan]));
    nom.addEventListener("keydown", function (ev) { if (ev.key === "Enter") enregistrer(); });
    c.appendChild(el("div", "pied", null, [I.deuxTemps(I.bouton("Retirer", "danger"), "Confirmer", function () { corriger({ retire: true }); }), el("div", "act", null, [I.bouton("Annuler", "", finir), I.bouton("Enregistrer", "or", enregistrer)])]));
    return c;
  }

  // ----- Réseau -----
  function construireReseau(corps) {
    var c = I.recherche(function (q) { etat.qr = q; dessiner(); }); c.champ.value = etat.qr; dom.champ = c.champ;
    corps.appendChild(dom.gauche = el("div", "cote"));
    var d = I.carte(I.segments([["echanges", "Échanges"], ["refuses", "Refusés"], ["regles", "Règles"]], etat.vue, function (v) { etat.vue = v; dom.liste.scrollTop = 0; dessiner(); }), [c], "avec-outils");
    d.appendChild(dom.liste = el("div", "defile")); corps.appendChild(d);
  }
  function dessinerReseau() {
    var h = etat.h, r = etat.r, t = h.tunnel, y = dom.gauche.querySelector(".defile");
    y = y ? y.scrollTop : 0;
    I.vider(dom.gauche);
    var c = I.carte("Internet");
    c.appendChild(I.ligne({ nom: "OPNsense", droite: el("span", "d" + (h.sources.reseau === "ok" ? " vert" : " rge"), h.sources.reseau === "ok" ? "Connecté" : h.sources.reseau === "absente" ? "Absent" : "Hors ligne") }));
    if (h.bloques !== null) c.appendChild(I.ligne({ nom: "Connexions refusées", droite: I.nombre(h.bloques, 0) }));
    if (t) {
      c.appendChild(I.ligne({ nom: "Tunnel", sous: t.quand ? "Dernière relance " + I.ilYA(t.quand) : null, droite: t.encours ? "Relance en cours" : null }));
      var b = I.bouton("Relancer le tunnel", "large", function () { envoyer("homelab_agir", { ref: t.ref }, t.ref, "Relance du tunnel demandée"); }, "relancer"); b.disabled = t.encours || !!etat.occupe[t.ref]; c.appendChild(b);
    }
    dom.gauche.appendChild(c);
    var s = I.carte(null, null, "reste"), l = el("div", "defile");
    l.appendChild(el("div", "sous", "VLAN"));
    h.zones.forEach(function (z) { var n = h.elements.filter(function (e) { return e.zone === z.id; }).length; l.appendChild(I.ligne({ nom: nomZone(z), sous: z.passerelle || null, droite: n + (n > 1 ? " machines" : " machine") })); });
    if (!h.zones.length) l.appendChild(I.rien("Aucun VLAN"));
    if (r && r.bavards.length) {
      l.appendChild(el("div", "sous", "Plus gros échanges"));
      r.bavards.slice(0, 12).forEach(function (x) { var n = barre(x.nom, x.octets, r.bavards[0].octets, octets(x.octets)); n.title = x.nom + (x.vers.length ? " · vers " + x.vers.join(", ") : ""); l.appendChild(n); });
    }
    s.appendChild(l); dom.gauche.appendChild(s); l.scrollTop = y;
    remplir(dom.liste, function (b) {
      if (!r) { b.appendChild(I.rien("Chargement")); return; }
      function ajoute(liste, textes, ligne, vide) { var n = liste.filter(function (x) { return contient(etat.qr, textes(x)); }); n.forEach(function (x) { b.appendChild(ligne(x)); }); if (!n.length && vide) b.appendChild(I.rien(etat.qr ? "Aucun résultat" : r.etat === "ok" ? vide : "OPNsense hors ligne")); return n.length; }
      if (etat.vue === "echanges") return void ajoute(r.echanges, function (x) { return [x.de, x.vers].concat(x.ports); }, function (x) { return I.ligne({ nom: x.de + " → " + x.vers, sous: x.ports.join(", ") || null, droite: octets(x.octets) }); }, "Aucun échange");
      if (etat.vue === "refuses") return void ajoute(r.refuses, function (x) { return [x.de, x.vers].concat(x.ports, x.regles); }, function (x) { return I.ligne({ nom: x.de + " → " + x.vers, sous: x.ports.concat(x.regles).join(" · ") || null, droite: el("span", "d rge", x.fois + " fois") }); }, "Aucune connexion refusée");
      ["Règles", "Redirections", "Services", "Autres réglages"].forEach(function (g) {
        var l = h.parefeu.filter(function (x) { return x.groupe === g && contient(etat.qr, [x.nom]); });
        if (!l.length) return;
        b.appendChild(el("div", "sous", g));
        l.forEach(function (x) { b.appendChild(bascule(x.nom, null, x)); });
      });
      if (r.regles.length) b.appendChild(el("div", "sous", "Règles d'automatisation"));
      ajoute(r.regles, function (x) { return [x.nom, x.de, x.vers, x.interface, x.port]; }, function (x) {
        var bloque = /block|reject/.test(x.action);
        return I.ligne({ nom: x.nom, sous: [x.interface, x.de + " → " + x.vers, [x.protocole, x.port].filter(Boolean).join(" ")].filter(Boolean).join(" · "), droite: el("span", "d" + (!x.active ? "" : bloque ? " rge" : " vert"), !x.active ? "Désactivée" : bloque ? "Bloque" : "Autorise") });
      }, h.parefeu.length ? "" : "Aucune règle");
    });
  }

  // ----- DNS -----
  function construireDns(corps) {
    var t = null, c = I.recherche(function (q) { etat.qd = q; clearTimeout(t); t = setTimeout(charger, CHERCHE_MS); }); c.champ.value = etat.qd; c.champ.maxLength = 100; dom.champ = c.champ;
    corps.appendChild(dom.gauche = el("div", "cote"));
    var d = I.carte(I.segments([[false, "Toutes"], [true, "Bloquées"]], etat.bloquees, function (v) { etat.bloquees = v; dom.liste.scrollTop = 0; charger(); }), [c], "avec-outils");
    d.appendChild(dom.liste = el("div", "defile")); corps.appendChild(d);
  }
  function dessinerDns() {
    var d = etat.d, s = d && d.resume, y = dom.gauche.querySelector(".defile");
    y = y ? y.scrollTop : 0;
    I.vider(dom.gauche);
    var c = I.carte("Requêtes bloquées");
    c.appendChild(el("div", "gros2", s && s.total ? pct(100 * s.bloquees / s.total) : "–"));
    if (s && s.total) c.appendChild(el("div", "dim", s.bloquees + " sur " + s.total + (s.depuis ? ", depuis " + I.heure(s.depuis) : "")));
    dom.gauche.appendChild(c);
    var b = I.carte(null, null, "reste"), l = el("div", "defile");
    function classement(titre, liste, cle) {
      if (!liste.length) return;
      l.appendChild(el("div", "sous", titre));
      liste.slice(0, 10).forEach(function (x) { var n = barre(x.nom, x[cle], liste[0][cle], String(x[cle])); n.title = x.nom + " · " + x.total + (x.total > 1 ? " requêtes, " : " requête, ") + x.bloquees + (x.bloquees > 1 ? " bloquées" : " bloquée"); l.appendChild(n); });
    }
    if (s) { classement("Appareils", s.clients, "total"); classement("Domaines bloqués", s.domaines, "total"); }
    if (!l.firstChild) l.appendChild(I.rien(d ? "Aucune requête" : "Chargement"));
    b.appendChild(l); dom.gauche.appendChild(b); l.scrollTop = y;
    remplir(dom.liste, function (z) {
      if (!d) { z.appendChild(I.rien("Chargement")); return; }
      d.requetes.forEach(function (x) {
        var n = I.ligne({ nom: x.domaine, sous: [x.a ? I.heure(x.a) : "", x.client, x.type, x.etat === "bloquee" ? x.regle : x.reponse].filter(Boolean).join(" · "), droite: x.etat === "bloquee" ? el("span", "d rge", "Bloquée") : x.etat === "reecrite" ? "Réécrite" : x.cache ? "En cache" : I.nombre(x.ms, 0) + " ms" });
        n.title = x.domaine; z.appendChild(n);
      });
      if (!d.requetes.length) z.appendChild(I.rien(d.etat === "injoignable" ? "Serveur DNS hors ligne" : etat.qd ? "Aucun résultat" : "Aucune requête"));
    });
  }

  // ----- la page -----
  var CONSTRUIRE = { machines: construireMachines, reseau: construireReseau, dns: construireDns }, DESSINER = { machines: dessinerMachines, reseau: dessinerReseau, dns: dessinerDns };
  function construire() {
    var page = I.vider(document.getElementById("page"));
    dom = {};
    I.tete("Homelab", [I.segments([["machines", "Machines"], ["reseau", "Réseau"], ["dns", "DNS"]], etat.onglet, function (o) { etat.onglet = o; etat.edite = false; construireOnglet(); dessiner(); charger(); })]);
    page.appendChild(dom.corps = el("div", "grille g-liste g-homelab"));
    dom.pret = true;
    construireOnglet();
  }
  function construireOnglet() { CONSTRUIRE[etat.onglet](I.vider(dom.corps)); }
  function dessiner() { if (dom.pret && document.contains(dom.corps) && (etat.h || etat.onglet === "dns")) DESSINER[etat.onglet](); }
  // Le portable connaît la page, le cœur d'Igor pas encore : rien à montrer tant qu'il n'est pas à jour.
  function ancien() {
    var c = I.carte("Le cœur d'Igor est à mettre à jour");
    c.appendChild(el("div", "sous", "Cette page demande la version 0.126.0 ou une version plus récente."));
    etat.h = etat.r = etat.d = null;
    I.vider(dom.corps).appendChild(c); dom.pret = false;
  }
  function charger() {
    if (!dom.pret || !document.contains(dom.corps)) construire();
    var o = etat.onglet, n = attente = {}, demandes = [];
    function lue(cle) { return function (r) { if (attente !== n) return; if (r.ok) { etat[cle] = r; dessiner(); } else if (r.erreur === "coeur_ancien") ancien(); else if (!etat[cle] && r.erreur !== "verrouille") I.erreur(r); }; }
    if (o !== "dns") demandes.push(I.demander("homelab", {}).then(lue("h")));
    if (o === "reseau") demandes.push(I.demander("homelab_reseau", {}).then(lue("r")));
    if (o === "dns") demandes.push(I.demander("homelab_dns", { q: etat.qd || undefined, bloquees: etat.bloquees || undefined }).then(lue("d")));
    clearTimeout(minuterie);
    return Promise.all(demandes).then(function () { if (attente === n) minuterie = setTimeout(function suite() { if (document.hidden) minuterie = setTimeout(suite, RELIT_MS); else charger(); }, RELIT_MS); });
  }
  I.page({ charger: charger, chercher: function () { if (dom.champ) dom.champ.focus(); }, fermer: function () { if (etat.edite) { etat.edite = false; I.vider(dom.droite); dessiner(); } } });
})();
