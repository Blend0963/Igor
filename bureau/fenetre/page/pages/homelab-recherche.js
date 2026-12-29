// Homelab, la recherche : machines, conteneurs, réseaux, domaines, et les commandes que Home Assistant propose.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat, boite = null, avant = null, PAR_GROUPE = 20;

  function commandes() {
    var h = etat.h, l = [];
    function ajoute(nom, faire, sous) { l.push({ nom: nom, sous: sous || null, faire: faire }); }
    function actions(liste, nom) { liste.forEach(function (a) { if (a.genre === "bouton") ajoute(a.nom + " " + nom, function () { H.agir(a); }); else ajoute((a.actif ? "Désactiver " : "Activer ") + nom, function () { H.agir(a, a.actif ? "off" : "on"); }, a.nom); }); }
    (h.nouveaux || []).forEach(function (id) { var e = H.element(id); if (e) ajoute("Enregistrer " + e.nom, function () { H.enregistrer([id], "n" + id); }); });
    h.elements.forEach(function (e) { if (e.dormantes) ajoute("Activer les commandes de " + e.nom, function () { H.envoyer("homelab_activer", { id: e.id }, "a" + e.id, "Commandes activées dans Home Assistant"); }); var t = H.aTerminal(e); if (t) ajoute("Ouvrir le terminal de " + e.nom, function () { H.terminal(t); }); if (!H.conteneur(e.id)) actions(e.actions, e.nom); });
    if (h.sources.reseau === "ok") ajoute("Ouvrir le terminal d'OPNsense", function () { H.terminal("opnsense"); });
    H.conteneurs().forEach(function (c) { actions(c.actions, c.nom); if (c.majDispo) ajoute("Mettre à jour " + c.nom, function () { H.maj([c.id], "m" + c.id); }); });
    if (H.aJour().length > 1) ajoute("Tout mettre à jour", function () { H.maj(H.aJour().map(function (c) { return c.id; }), "maj"); }, H.pluriel(H.aJour().length, "conteneur"));
    (h.piles || []).forEach(function (p) { actions(p.actions, "pile " + p.nom); });
    if (h.tunnel && !h.tunnel.encours) ajoute("Relancer le tunnel", function () { H.envoyer("homelab_agir", { ref: h.tunnel.ref }, h.tunnel.ref, "Relance du tunnel demandée"); });
    (h.docker || []).forEach(function (d) { if (d.nettoyer) actions([d.nettoyer], (H.element(d.hote) || { nom: "" }).nom); });
    (h.coupures || []).forEach(function (c) { var z = H.zone(c.zone), k = c.action.actif === true; if (z) ajoute((k ? "Rétablir" : "Couper") + " Internet pour " + z.nom, function () { H.agir(c.action, k ? "off" : "on"); }); });
    var p = h.dnsReglages && h.dnsReglages.pause;
    if (p && p.possible) [5, 30].forEach(function (m) { ajoute("Suspendre la protection DNS " + m + " min", function () { H.envoyer("homelab_pause", { minutes: m }, "pause" + m, "Protection suspendue " + m + " min"); }); });
    h.parefeu.forEach(function (x) { ajoute((x.actif ? "Désactiver " : "Activer ") + x.nom, function () { H.agir(x, x.actif ? "off" : "on"); }, x.groupe); });
    return l;
  }
  function domaines() {
    var vus = {}, l = [];
    if (etat.d) (etat.d.resume ? etat.d.resume.domaines : []).map(function (x) { return x.nom; }).concat(etat.d.requetes.map(function (x) { return x.domaine; })).forEach(function (d) {
      if (vus[d]) return;
      vus[d] = true; l.push({ nom: d, faire: function () { etat.qd = d; H.montrer("dns"); } });
    });
    return l;
  }
  function groupes(q) {
    var h = etat.h;
    function garde(l) { return l.filter(function (x) { return H.contient(q, [x.nom, x.sous || "", x.plus || ""]); }); }
    var machines = h.elements.filter(function (e) { return !H.docker(e); }).map(function (e) { var z = H.zone(e.zone); return { nom: e.nom, sous: H.ETATS[e.etat] + (z ? ", " + z.nom : ""), plus: [e.adresse, e.mac, e.fabricant].join(" "), faire: function () { H.montrer("machines", e.id); } }; });
    var l = [["Machines", garde(machines)]];
    if (!q) return l;
    return l.concat([["Conteneurs", garde(H.conteneurs().map(function (c) { return { nom: c.nom, sous: H.etatCt(c)[0], plus: c.pile, faire: function () { H.montrer("conteneurs", c.id); } }; }))],
      ["Réseaux", garde(h.zones.map(function (z) { return { nom: z.nom, sous: z.numero ? "VLAN " + z.numero : null, faire: function () { H.montrer("reseau", "z:" + z.id); } }; }).concat(h.sources.reseau === "ok" ? [{ nom: "OPNsense", sous: "Routeur et pare-feu", faire: function () { H.montrer("reseau", "opn"); } }] : []))],
      ["Commandes", q.length > 1 ? garde(commandes()) : []], ["Domaines", q.length > 1 ? garde(domaines()) : []]]);
  }

  // La page derrière ne prend plus ni clic, ni clavier. (La recherche est dans la page : elle se vide avec elle.)
  function derriere(oui) { document.querySelectorAll("#colonne, #page > .tete, #page > .g-homelab").forEach(function (n) { n.inert = oui; }); }
  H.fermerRecherche = function () {
    if (!boite) return false;
    var la = document.contains(boite);
    boite.remove(); boite = null;
    derriere(false);
    if (avant && document.contains(avant)) avant.focus();
    return la;
  };
  H.chercher = function () {
    if (boite && !document.contains(boite)) boite = null;
    if (boite || !etat.h) return;
    var resultats = el("div", "defile"), c = I.recherche(dessiner);
    avant = document.activeElement;
    boite = el("div", "voile", null, [el("section", "carte rech", null, [c, resultats])]);
    boite.firstChild.setAttribute("role", "dialog"); boite.firstChild.setAttribute("aria-label", "Rechercher"); boite.firstChild.setAttribute("aria-modal", "true");
    boite.addEventListener("click", function (ev) { if (ev.target === boite) H.fermerRecherche(); });
    boite.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); H.fermerRecherche(); return; }
      var l = Array.prototype.slice.call(boite.querySelectorAll("input, .defile button")), i = l.indexOf(document.activeElement);
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); l[Math.max(0, Math.min(l.length - 1, i + (ev.key === "ArrowDown" ? 1 : -1)))].focus(); }
      if (ev.key === "Enter" && ev.target === c.champ && c.champ.value.trim() && l[1]) { ev.preventDefault(); l[1].focus(); }      // la première réponse, choisie ; une commande ne part qu'au second appui
    });
    function dessiner(q) {
      q = q || ""; I.vider(resultats); resultats.scrollTop = 0;
      groupes(q).forEach(function (g) {
        if (!g[1].length) return;
        resultats.appendChild(el("div", "sous", g[0]));
        g[1].slice(0, q ? PAR_GROUPE : 6).forEach(function (x) { resultats.appendChild(I.ligne({ nom: x.nom, sous: x.sous, classe: "sel", action: function () { H.fermerRecherche(); x.faire(); } })); });
      });
      if (!resultats.firstChild) resultats.appendChild(I.rien("Aucun résultat"));
    }
    derriere(true);
    document.getElementById("page").appendChild(boite); dessiner(""); c.champ.focus();
    if (!etat.d) I.demander("homelab_dns", {}).then(function (r) { if (r.ok && !etat.d) { etat.d = r; if (boite) dessiner(c.champ.value.trim()); } });
  };
})();
