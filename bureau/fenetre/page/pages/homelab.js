// La page « Homelab » du croquis 237 : la tête, les onglets, les lectures, le dialogue et l'info-bulle ; chaque vue a son module.
// Une commande est une référence opaque ; tout ce qui coupe quelque chose est confirmé par le service, dans sa propre fenêtre :
// la page n'a ni la question, ni ce qui l'autorise.
(function () {
  "use strict";
  var I = window.Igor, H = window.IgorHomelab, el = I.el, etat = H.etat, dom = H.dom, minuterie = null, attente = null, brut = {}, lu = {}, muet = null;
  var ONGLETS = [["reseau", "Réseau"], ["machines", "Machines"], ["conteneurs", "Conteneurs"], ["terminal", "Terminal"], ["dns", "DNS"], ["regles", "Règles"]];
  var RELIT_MS = 20000, LENT_MS = 300000, MUET_MS = 12000;
  // Ce que chaque onglet lit. Les lectures lentes ont leur propre rythme, et un cœur d'Igor plus ancien peut ne pas les connaître.
  var LECTURES = { reseau: ["h", "trafic", "courbes", "r", "d"], machines: ["h", "courbes"], conteneurs: ["h"], terminal: ["h", "trafic"], config: ["h"], dns: ["h", "d"], regles: ["h", "matrice", "r"] };
  var COMMANDES = { h: "homelab", trafic: "homelab_trafic", courbes: "homelab_courbes", r: "homelab_reseau", d: "homelab_dns", matrice: "homelab_regles" }, LENTES = { trafic: LENT_MS, matrice: LENT_MS, courbes: 60000 };

  // La vue en vue : les nôtres rendent leurs nœuds ; le terminal et la configuration dessinent eux-mêmes, et se passent du modèle.
  function vue() { return H.vues[etat.onglet]; }
  function autonome() { return !!vue().construire; }

  // ----- la page -----
  function construire() {
    var page = I.vider(document.getElementById("page"));
    if (dom.vue && dom.vue.quitter) dom.vue.quitter();
    if (dom.boite) { dom.boite = null; derriere(false); }
    page.appendChild(dom.tete = el("div", "tete", null, [el("h1", null, "Homelab"), dom.ronds = el("div", "ronds"), dom.seg = el("div", "seg")]));
    page.appendChild(dom.corps = el("div", "corps"));
    dom.pret = true; garnir();
  }
  // Un onglet neuf : sa colonne et sa fiche entrent, comme au croquis.
  function garnir() {
    I.vider(dom.corps);
    dom.corps.appendChild(dom.gauche = el("div", "gauche")); dom.corps.appendChild(dom.droite = el("div", "droite"));
    dom.vue = vue(); dom.dit = null;
    dessinerTete();
    if (autonome()) dom.vue.construire(dom.gauche);
  }
  function enPlace() { return !!dom.pret && document.contains(dom.corps); }
  H.ouvrir = function (o, garde) {
    if (!H.vues[o]) return;
    if (H.term && H.term.voletOuvert && H.term.fermer) H.term.fermer();
    if (!garde) etat.choix = null;
    if (dom.vue && dom.vue.quitter) dom.vue.quitter();
    dom.vue = null; etat.onglet = o; etat.instant = null; bulle();
    if (enPlace()) garnir(); else construire();
    H.dessiner(); H.charger();
  };

  function dessinerTete() {
    H.poser(dom.ronds, [H.rd("loupe", "Rechercher", function () { H.recherche(); }), H.vues.config ? H.rd("engrenage", "Configuration", function () { H.ouvrir("config"); }, etat.onglet === "config") : null]);
    H.poser(dom.seg, Array.prototype.slice.call(H.segments(ONGLETS.filter(function (o) { return H.vues[o[0]]; }), etat.onglet, function (o) { H.ouvrir(o); }).childNodes));
  }
  // Pas encore de modèle : ce qu'on attend, ou ce qui manque.
  function sansModele() {
    var titre = etat.attente === "ancien" ? "Le cœur d'Igor est à mettre à jour" : etat.attente ? "Aucune réponse d'Igor" : null, dit = etat.attente === "ancien" ? "Cette page demande la version 0.126.0 ou une version plus récente." : etat.attente || "Chargement";
    return [H.cle(H.carte("attente", [titre ? el("h3", null, titre) : null, el("div", null, dit), etat.attente ? H.b("Réessayer", function () { etat.attente = ""; H.dessiner(); H.charger(); }, "cl2", "reessayer") : null]), "attente")];
  }
  H.dessiner = function () {
    if (!enPlace()) return;
    var v = vue(), seul = autonome(), sienne = seul && !!v.fiche && !etat.choix;
    dessinerTete();
    if (seul) v.dessiner(); else H.poser(dom.gauche, etat.h ? v.dessiner() : sansModele());
    // La colonne de droite : la fiche de la page, ou celle du terminal et de la configuration.
    if (dom.dit !== sienne) { dom.dit = sienne; I.vider(dom.droite); }
    if (sienne) v.fiche(dom.droite);
    else {
      if (!dom.droite.firstChild) { dom.droite.appendChild(dom.fiche = el("aside", "carte")); dom.fiche.id = "fiche"; }
      dom.fiche.hidden = !etat.h;
      if (etat.h) H.poser(dom.fiche, H.fiche());
    }
    if (H.term && H.term.voletOuvert && !seul && H.term.volet) H.term.volet(dom.corps);
    H.apres();
  };
  // Ce qui se mesure une fois la page posée : les liaisons du flux, les bords des listes.
  H.apres = function () { if (!enPlace()) return; if (dom.vue && dom.vue.apres && etat.h) dom.vue.apres(); H.bords(); };

  // ----- les lectures -----
  // Une lecture qui échoue laisse la précédente ; sans précédente, elle est dite « nonlu », qui n'est pas « absent ».
  function lire(cle) {
    var args = cle === "d" && etat.onglet === "dns" && etat.qd ? { q: etat.qd } : {};
    return I.demander(COMMANDES[cle], args).then(function (r) {
      if (cle === "h") { clearTimeout(muet); muet = null; }
      lu[cle] = Date.now();
      if (r.ok) {
        if (cle === "d" && (args.q || "") !== (etat.onglet === "dns" && etat.qd || "")) return;      // une recherche a changé entre-temps
        var t = JSON.stringify(r);
        if (cle === "h") etat.attente = "";
        if (etat[cle] && brut[cle] === t) { if (cle === "h") H.releverDelais(); return; }      // la même réponse ne touche pas la page
        brut[cle] = t; etat[cle] = r;
        if (cle === "h") H.releverDelais();
        H.dessiner();
      } else if (cle === "h") {
        if (r.erreur === "coeur_ancien") { etat.h = null; brut = {}; etat.attente = "ancien"; H.dessiner(); }
        else if (!etat.h && r.erreur !== "verrouille") { etat.attente = I.ERREURS[r.erreur] || "Service hors ligne"; H.dessiner(); }
      } else if (!etat[cle]) { etat[cle] = { etat: "nonlu" }; delete brut[cle]; H.dessiner(); }
    });
  }
  function suivante() { clearTimeout(minuterie); minuterie = setTimeout(function suite() { if (document.hidden) minuterie = setTimeout(suite, RELIT_MS); else H.charger(); }, RELIT_MS); }
  H.charger = function () {
    if (!enPlace()) { construire(); H.dessiner(); }
    var n = attente = {}, a = Date.now();
    // Un service muet ne laisse ni une page vide sans un mot, ni une page qui ne se relit plus.
    if (!etat.h && !muet && !etat.attente) muet = setTimeout(function () { muet = null; if (!etat.h) { etat.attente = "Le service met du temps à répondre."; H.dessiner(); } }, MUET_MS);
    var demandes = LECTURES[etat.onglet].filter(function (cle) {
      if (cle === "d" && etat.onglet !== "dns") return !!etat.h && !etat.h.adguard && a - (lu.d || 0) > LENT_MS;      // un cœur plus ancien : le résumé vient du journal
      return !LENTES[cle] || !etat[cle] || etat[cle].etat === "nonlu" || a - (lu[cle] || 0) > LENTES[cle];
    }).map(lire);
    suivante();
    return Promise.all(demandes).then(function () { if (attente === n) suivante(); });
  };

  // ----- le dialogue : un seul, au milieu de la page, qui se vide avec elle -----
  function derriere(oui) { document.querySelectorAll("#colonne, #page > .tete, #page > .corps").forEach(function (n) { n.inert = oui; }); if (H.term && H.term.recouvert) H.term.recouvert(oui); }
  H.dialogue = function (contenu, options) {
    if (!enPlace()) return;
    var o = options || {}, deja = dom.boite && document.contains(dom.boite) ? dom.boite : null, q = el("div", null, null, [contenu]), dehors = false;
    q.id = "q"; q.options = o; q.avant = deja ? deja.avant : document.activeElement;
    contenu.setAttribute("role", "dialog"); contenu.setAttribute("aria-modal", "true"); if (o.nom) contenu.setAttribute("aria-label", o.nom);
    q.onpointerdown = function (ev) { dehors = ev.target === q; };
    q.onclick = function (ev) { if (ev.target === q && dehors) H.fermerDialogue(); };
    q.onkeydown = function (ev) {      // le clavier reste dans le dialogue
      if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); H.fermerDialogue(); return; }
      if (ev.key !== "Tab") return;
      var l = Array.prototype.filter.call(q.querySelectorAll("button, input, select, textarea, [tabindex='0']"), function (n) { return !n.disabled && n.offsetParent; }), i = l.indexOf(document.activeElement);
      if (l.length && (ev.shiftKey ? i <= 0 : i === l.length - 1)) { ev.preventDefault(); l[ev.shiftKey ? l.length - 1 : 0].focus(); }
    };
    if (deja) { deja.remove(); q.style.animation = "none"; }
    dom.boite = q; bulle(); document.getElementById("page").appendChild(q);
    if (!deja) derriere(true);
    var premier = o.focus || contenu.querySelector("input, button"); if (premier) premier.focus();
    H.bords();
  };
  H.fermerDialogue = function () {
    var q = dom.boite;
    if (!q) return false;
    var la = document.contains(q);
    dom.boite = null; q.remove(); derriere(false);
    if (q.options.ferme) q.options.ferme();
    if (la && q.avant && document.contains(q.avant)) q.avant.focus({ preventScroll: true });
    return la;
  };

  // ----- l'info-bulle : ce qu'une barre, une courbe ou un bouton rond veut dire -----
  function bulle(contenu, x, y) {
    var u = dom.bulle;
    if (!contenu) { if (u) u.style.opacity = "0"; return; }
    if (!u) { u = dom.bulle = el("div"); u.id = "bulle"; u.setAttribute("aria-hidden", "true"); }
    if (!document.contains(u)) document.body.appendChild(u);
    I.vider(u); [].concat(contenu).forEach(function (c) { u.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    u.style.opacity = "1";
    u.style.left = Math.max(8, Math.min(window.innerWidth - u.offsetWidth - 8, x + 14)) + "px"; u.style.top = Math.max(8, y - u.offsetHeight - 12) + "px";
  }
  H.bulle = bulle;
  function croiser(b) {      // dans la matrice, le nom de la ligne et celui de la colonne s'éclairent
    document.querySelectorAll(".mat th").forEach(function (t) { t.classList.toggle("hv", !!b && ((!!t.dataset.de && t.dataset.de === b.dataset.de) || (!!t.dataset.vers && t.dataset.vers === b.dataset.vers))); });
  }
  document.addEventListener("pointermove", function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;
    var d = t.closest("[data-t]");
    if (etat.onglet === "regles") croiser(t.closest(".mat td button"));
    if (t.closest("#frise")) H.vues.reseau.survol(ev); else if (d) bulle(d.dataset.t, ev.clientX, ev.clientY); else bulle();
  });
  document.addEventListener("focusin", function (ev) {
    var t = ev.target;
    if (!t.matches || !t.matches(":focus-visible")) return;
    if (etat.onglet === "regles") croiser(t.closest(".mat td button"));
    if (t.dataset.t) { var r = t.getBoundingClientRect(); bulle(t.dataset.t, r.left, r.top); }
  });
  document.addEventListener("focusout", function () { bulle(); });
  document.addEventListener("click", function () { bulle(); }, true);
  document.documentElement.addEventListener("pointerleave", function () { bulle(); });

  // ----- le clavier -----
  document.addEventListener("keydown", function (ev) {
    if (ev.ctrlKey && !ev.altKey && !ev.metaKey && /^[kf]$/i.test(ev.key)) { ev.preventDefault(); ev.stopImmediatePropagation(); H.recherche(); }
  }, true);
  var prevu = 0;
  window.addEventListener("resize", function () { if (!prevu) prevu = requestAnimationFrame(function () { prevu = 0; H.apres(); }); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { H.apres(); });

  I.page({
    occupee: function () { return !!(H.fichiers && H.fichiers.transfert) || !!(H.aide && H.aide.occupee && H.aide.occupee()); },
    charger: H.charger, chercher: function () { H.recherche(); },
    fermer: function () { if (!H.fermerDialogue() && etat.choix) H.fermerFiche(); },
    montrer: function (page, ou) { if (page === "homelab" && H.vues[ou]) H.ouvrir(ou); },
  });
})();
