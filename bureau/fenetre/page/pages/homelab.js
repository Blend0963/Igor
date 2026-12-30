// La page « Homelab » : le réseau, les machines, les conteneurs, le DNS et les règles de la maison. Une commande est une référence
// opaque ; tout ce qui coupe quelque chose est confirmé par le service, dans sa propre fenêtre : la page n'a ni la question, ni le
// jeton. Ici : la tête de page, les onglets et les lectures ; chaque onglet a son module (homelab-*.js).
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat, dom = H.dom, minuterie = null, attente = null, brut = {};
  var ONGLETS = [["reseau", "Réseau"], ["machines", "Machines"], ["conteneurs", "Conteneurs"], ["dns", "DNS"], ["regles", "Règles"]];
  var RELIT_MS = 20000, TRAFIC_MS = 300000;
  // Ce que chaque onglet lit. « facultatif » : un cœur d'Igor plus ancien ne le connaît pas, la page s'en passe.
  var LECTURES = { reseau: ["h", "trafic", "r"], machines: ["h"], conteneurs: ["h"], dns: ["h", "d"], regles: ["h", "matrice", "r"] };
  var COMMANDES = { h: "homelab", trafic: "homelab_trafic", r: "homelab_reseau", d: "homelab_dns", matrice: "homelab_regles" }, FACULTATIF = { trafic: true, matrice: true };

  function construire() {
    if (dom.pret && H.vues[etat.onglet].quitter) H.vues[etat.onglet].quitter();
    var page = I.vider(document.getElementById("page")), loupe = I.bouton("", "", function () { H.chercher(); }, "chercher");
    loupe.title = "Rechercher"; loupe.setAttribute("aria-label", "Rechercher");
    dom.terminal = I.bouton("Terminal", "clair", function () { var n = H.terminalIci(); if (n) H.terminal(n); });
    dom.onglets = I.segments(ONGLETS, etat.onglet, function (o) { etat.choix = null; ouvrir(o); });
    I.tete("Homelab", [loupe, dom.terminal, dom.onglets]);
    page.appendChild(dom.corps = el("div", "g-homelab", null, [dom.gauche = el("div", "gauche"), dom.droite = el("div", "droite")]));
    dom.pret = true; dom.onglet = etat.onglet;
    H.vues[etat.onglet].construire(dom.gauche);
  }
  function ouvrir(o) {
    var v = H.vues[dom.onglet];
    if (dom.pret && v && v.quitter) v.quitter();
    if (etat.onglet !== o) etat.q = "";
    etat.onglet = o; etat.edite = false; dom.champ = null;
    construire(); H.dessiner(); H.charger();
  }
  H.ouvrir = ouvrir;
  H.dessiner = function () {
    if (!dom.pret || !document.contains(dom.corps) || (!etat.h && etat.onglet !== "dns")) return;
    var a = document.activeElement, cle = a && a.dataset ? a.dataset.cle : null, dedans = cle && dom.corps.contains(a);
    dom.terminal.hidden = !H.terminalIci();
    H.vues[etat.onglet].dessiner();
    if (etat.h) H.dessinerFiche(); else I.vider(dom.droite).appendChild(H.vues.dns.accueil());
    if (dedans && !document.contains(a)) { var n = H.trouver(Array.prototype.slice.call(dom.corps.querySelectorAll("[data-cle]")), function (x) { return x.dataset.cle === cle; }); if (n) n.focus({ preventScroll: true }); }
  };
  // Le portable connaît la page, le cœur d'Igor pas encore : aucune donnée tant qu'il n'est pas à jour.
  function ancien() {
    var c = I.carte("Le cœur d'Igor est à mettre à jour");
    c.appendChild(el("div", "sous", "Cette page demande la version 0.126.0 ou une version plus récente."));
    if (H.vues[etat.onglet].quitter) H.vues[etat.onglet].quitter();
    etat.h = etat.r = etat.d = null; brut = {}; dom.terminal.hidden = true;
    I.vider(dom.corps).appendChild(c); dom.pret = false;
  }
  H.charger = function () {
    if (!dom.pret || !document.contains(dom.corps)) construire();
    var n = attente = {}, maintenant = Date.now();
    var demandes = LECTURES[etat.onglet].filter(function (cle) { return !FACULTATIF[cle] || !etat[cle] || maintenant - (dom["a_" + cle] || 0) > TRAFIC_MS; }).map(function (cle) {
      return I.demander(COMMANDES[cle], cle === "d" ? { q: etat.qd || undefined, bloquees: etat.bloquees || undefined } : {}).then(function (r) {
        if (attente !== n) return;
        if (FACULTATIF[cle]) {
          if (r.ok || r.erreur === "coeur_ancien") { etat[cle] = r.ok ? r : { etat: "absent" }; dom["a_" + cle] = maintenant; H.dessiner(); }
          return;
        }
        if (r.ok) { var t = JSON.stringify(r); if (etat[cle] && brut[cle] === t) return; brut[cle] = t; etat[cle] = r; H.dessiner(); }      // la même réponse ne redessine pas la page
        else if (r.erreur === "coeur_ancien") ancien();
        else if (!etat[cle] && r.erreur !== "verrouille") I.erreur(r);
      });
    });
    clearTimeout(minuterie);
    return Promise.all(demandes).then(function () { if (attente === n) minuterie = setTimeout(function suite() { if (document.hidden) minuterie = setTimeout(suite, RELIT_MS); else H.charger(); }, RELIT_MS); });
  };
  I.page({
    charger: H.charger, chercher: H.chercher,
    fermer: function () { if (H.fermerRecherche()) return; if (etat.edite) { etat.edite = false; I.vider(dom.droite); H.dessiner(); } else if (etat.choix) H.choisir(null); },
  });
})();
