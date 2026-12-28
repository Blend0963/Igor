// La fenêtre « Maison » (croquis 226, variante A), tout ce qui entoure le plan : la colonne des pages, les onglets
// (Maison, Lumières, Volets, Chauffage, Sécurité), les pièces en haut, les commandes de la pièce choisie à droite,
// les ambiances en bas. Ce fichier ne parle pas au pont : il passe par `A.basculer`, `A.regler`, `A.agir` (app.js),
// qui gardent chaque commande. Choisir un onglet ou une pièce ne commande jamais rien.
window.IgorCommandes = function (A) {
  "use strict";
  var D = A.D, el = D.el, vider = D.vider, icone = D.icone, E = A.E, $ = A.$;
  var ONGLETS = [["maison", "Maison"], ["lumieres", "Lumières"], ["volets", "Volets"], ["chauffage", "Chauffage"], ["securite", "Sécurité"]];
  var TYPE = { lumieres: "lampe", volets: "volet", chauffage: "thermo" };
  var VIDES = { maison: "Aucun appareil", lumieres: "Aucune lumière", volets: "Aucun volet", chauffage: "Aucun chauffage" };
  // Les pages d'Igor sont une AUTRE fenêtre, cloisonnée à part : la colonne en demande l'ouverture au service, par son nom.
  var PAGES = [["maison", "Maison", "maison"], ["mobile", "Téléphone", "telephone"], ["bulle", "Conversations", "fils"], ["agenda", "Agenda", "agenda"], ["notes", "Notes", "notes"], ["cloche", "Rappels", "rappels"], ["courbe", "Bourse", "bourse"], ["journal", "Actualités", "actualites"], ["souvenir", "Mémoire", "memoire"], ["euro", "Coûts", "couts"], ["reglages", "Réglages", "reglages"]];

  // ----- les filtres -----
  // Un appareil est-il montré par l'onglet choisi ? (« Sécurité » : l'alarme et les serrures, aucun appareil du plan.)
  function garde(t) { return E.onglet === "maison" ? true : TYPE[E.onglet] === t.type; }
  // Et sur le plan : par l'onglet, et par la pièce choisie.
  function montre(id) {
    var t = A.tuileDe(id);
    if (!t || !garde(t)) return false;
    return E.piece === null || !E.vue || E.vue.pieces[E.piece].tuiles.some(function (x) { return x.id === id; });
  }
  function joignable(t) { return t.commandable && t.texte !== "indisponible"; }
  function bouton(texte, picto, classe, faire) {
    var b = el("button", "b" + (classe ? " " + classe : "")); b.type = "button";
    if (picto) b.appendChild(icone(picto));
    if (texte) b.appendChild(el("span", "", texte));
    b.addEventListener("click", faire);
    return b;
  }

  function rendreMenu() {
    var m = $("menu");
    if (m.firstChild) return;
    m.appendChild(el("div", "marque", null, el("i", "oeil"), el("span", "", "Igor")));
    PAGES.forEach(function (p, i) {
      var l = el(i ? "button" : "div", "pg" + (i ? "" : " on") + (p[1] === "Réglages" ? " bas" : ""), null, icone(p[0]), el("span", "", p[1]));
      if (i) { l.type = "button"; l.addEventListener("click", function () { A.ouvrirPage(p[2]); }); } else l.setAttribute("aria-current", "page");
      m.appendChild(l);
    });
  }
  function rendreOnglets() {
    var s = vider($("onglets"));
    s.hidden = A.placer.actif() || !E.vue;
    ONGLETS.forEach(function (o) {
      var b = el("button", E.onglet === o[0] ? "on" : "", o[1]); b.type = "button"; b.setAttribute("aria-pressed", String(E.onglet === o[0]));
      b.addEventListener("click", function () { E.onglet = o[0]; E.choisi = null; A.fermerFiche(); A.rendre(); });
      s.appendChild(b);
    });
  }
  function rendrePieces() {
    var c = vider($("pieces"));
    if (!E.vue) return;
    function une(i, nom, valeur) {
      var b = el("button", "pi" + (E.piece === i ? " on" : ""), null, el("b", "", nom), el("span", "", valeur)); b.type = "button"; b.setAttribute("aria-pressed", String(E.piece === i));
      b.addEventListener("click", function () { A.choisir(i); });
      c.appendChild(b);
    }
    var n = E.vue.pieces.length;
    une(null, "Toutes", n + (n > 1 ? " pièces" : " pièce"));
    E.vue.pieces.forEach(function (p, i) { une(i, p.nom, E.fraiche ? D.degres(p.temperature) : "–"); });
  }

  // ----- la carte de droite -----
  function reglable(t) { return joignable(t) && (t.sait.length > 0 || t.type === "volet"); }
  function ouvreFiche(n, t) { n.addEventListener("contextmenu", function (ev) { ev.preventDefault(); A.ouvrirFiche(t.id); }); }
  // Une tuile : l'interrupteur bascule ; le nom montre les réglages dessous, ou bascule quand il n'y en a pas.
  function tuile(t) {
    var libre = A.peutAgir() && joignable(t), on = t.actif && E.fraiche;
    var i = el("button", "inter" + (on ? " on" : ""), null, el("i")); i.type = "button"; i.disabled = !libre;
    i.setAttribute("role", "switch"); i.setAttribute("aria-checked", String(on)); i.setAttribute("aria-label", t.nom);
    i.addEventListener("click", function () { E.choisi = reglable(t) ? t.id : E.choisi; A.basculer(t.id); });
    var nom = el("button", "nom", null, el("b", "", t.nom), el("span", "", E.fraiche ? D.etat(t) : "–")); nom.type = "button"; nom.disabled = !libre;
    nom.addEventListener("click", function () { if (reglable(t)) { E.choisi = t.id; rendreCote(); } else A.basculer(t.id); });
    var n = el("div", "tu" + (on ? " on" : "") + (t.texte === "indisponible" ? " mort" : ""), null, el("div", "tp", null, icone(t.type), t.commandable || t.texte === "indisponible" ? i : null), nom);
    ouvreFiche(n, t);
    return n;
  }
  function tuiles(liste) { var g = el("div", "tus"); liste.forEach(function (t) { g.appendChild(tuile(t)); }); return g; }
  function etatFixe(nom, picto, etat, faire, ton) {
    var corps = el(faire ? "button" : "div", "nom", null, el("b", "", nom), el("span", ton || "", etat));
    if (faire) { corps.type = "button"; corps.disabled = !A.peutAgir(); corps.addEventListener("click", faire); }
    return el("div", "tu", null, el("div", "tp", null, icone(picto)), corps);
  }
  // Ce qui demande l'attention garde sa couleur : l'alarme qui sonne, une porte ouverte.
  function tonAlarme() { return E.fraiche && E.vue.securite.alarme && E.vue.securite.alarme.etat === "declenchee" ? "danger" : ""; }
  function tonSerrure(s) { return E.fraiche && s.etat === "ouverte" ? "ouverte" : ""; }
  function serrure(s) { return !E.fraiche ? "–" : s.etat === "verrouillee" ? "Verrouillée" : s.etat === "ouverte" ? "Ouverte" : "Inconnue"; }

  // Les réglages d'un appareil : le niveau (lampe, volet), puis le blanc. Les couleurs sont dans sa fiche.
  function regles(t) {
    var r = el("div", "regle");
    function une(nom, paire) { r.appendChild(el("div", "rgl", null, el("b", "", nom), paire[1])); r.appendChild(paire[0]); }
    if (t.sait.indexOf("niveau") >= 0 || t.type === "volet") une(t.nom, A.glissiere(typeof t.valeur === "number" ? t.valeur : 0, 0, 100, "niveau", A.pourcent, function (v) { A.regler(t.id, "niveau", v); }));
    if (t.sait.indexOf("blanc") >= 0 && t.blanc) une("Blanc", A.glissiere(t.blanc.k === null ? (t.blanc.min + t.blanc.max) / 2 : t.blanc.k, t.blanc.min, t.blanc.max, "chaud", A.kelvins, function (v) { A.regler(t.id, "blanc", v); }));
    return r.firstChild ? r : null;
  }
  function entete(c, titre, bout) { c.appendChild(el("div", "ct", null, el("b", "", titre), bout)); }
  function rendreCote() {
    var c = $("cote");
    if (E.glisse) return;
    var haut = c.querySelector(".defile"), garder = haut && c.dataset.vue === E.onglet + E.piece ? haut.scrollTop : 0;
    vider(c);
    c.hidden = !E.vue || A.placer.actif();
    if (c.hidden) return;
    c.dataset.vue = E.onglet + E.piece;
    var corps = el("div", "defile"), piece = E.piece === null ? null : E.vue.pieces[E.piece], sans = !E.plan || !A.moteur;
    if (E.onglet === "securite") {
      var a = A.alarme.etat(), fixes = [];
      if (a) fixes.push(etatFixe("Alarme", "bouclier", a, A.alarme.basculer, tonAlarme()));
      E.vue.securite.serrures.forEach(function (s) { fixes.push(etatFixe(s.nom, "cadenas", serrure(s), null, tonSerrure(s))); });
      entete(c, "Sécurité"); c.appendChild(corps);
      if (!fixes.length) corps.appendChild(el("p", "rien", "Aucun appareil"));
      else { var g = el("div", "tus"); fixes.forEach(function (n) { g.appendChild(n); }); corps.appendChild(g); }
      return;
    }
    var liste = (piece ? piece.tuiles : A.toutes()).filter(garde), eteindre = null;
    if (piece) {
      if (A.peutAgir() && (E.onglet === "maison" || E.onglet === "lumieres") && piece.tuiles.some(function (t) { return t.type === "lampe" && t.actif && joignable(t); })) {
        eteindre = el("button", "lien", "Éteindre"); eteindre.type = "button"; eteindre.addEventListener("click", A.eteindrePiece);
      }
      entete(c, piece.nom, eteindre);
    } else entete(c, E.onglet === "maison" ? "Toutes les pièces" : ONGLETS.filter(function (o) { return o[0] === E.onglet; })[0][1], sans ? el("span", "", E.plan ? "Plan non affiché" : "Aucun plan") : E.fraiche && E.vue.dehors !== null ? el("span", "", "Dehors " + D.degres(E.vue.dehors)) : null);
    if (sans && !piece) c.querySelector(".ct span").id = "sansplan";
    c.appendChild(corps);
    if (!liste.length) { corps.appendChild(el("p", "rien", VIDES[E.onglet])); return; }
    if (piece) corps.appendChild(tuiles(liste));
    else {
      E.vue.pieces.map(function (p) { return [p.nom, p.tuiles]; }).concat([["Ailleurs", E.vue.ailleurs]]).forEach(function (p) {
        var l = p[1].filter(garde);
        if (l.length) { corps.appendChild(el("div", "sous", p[0])); corps.appendChild(tuiles(l)); }
      });
    }
    // Les réglages : ceux de l'appareil choisi ; sinon, dans une pièce, ceux du premier appareil allumé qui en a.
    var regl = A.peutAgir() ? liste.filter(reglable) : [];
    var t = regl.filter(function (x) { return x.id === E.choisi; })[0] || (piece ? regl.filter(function (x) { return x.actif; })[0] || regl[0] : null), r = t && regles(t);
    if (r) (piece ? corps : c).appendChild(r);
    corps.scrollTop = garder;
  }

  // ----- la rangée du bas -----
  function pictoAmbiance(nom) {
    var n = D.sansAccent(nom);
    return /soir|jour|matin|reveil/.test(n) ? "soleil" : /lect|travail|bureau/.test(n) ? "notes" : /cine|film|tele/.test(n) ? "ecran" : /nuit|dodo|coucher/.test(n) ? "lune" : "ambiance";
  }
  function geste(nom, picto, etat, faire, classe, ton) {
    var g = el(faire ? "button" : "div", "ge" + (classe ? " " + classe : ""), null, icone(picto), el("b", "", nom), etat ? el("span", ton || "", etat) : null);
    if (faire) { g.type = "button"; g.addEventListener("click", faire); }
    $("gestes").appendChild(g);
  }
  function rendreGestes() {
    var bas = vider($("gestes")), libre = A.peutAgir();
    bas.hidden = !E.vue || A.placer.actif();
    if (bas.hidden) return;
    bas.className = libre ? "" : "peu";
    if (libre) {
      geste("Tout éteindre", "lune", "", A.toutEteindre);
      var piece = E.piece === null ? null : E.vue.pieces[E.piece].nom;
      E.vue.ambiances.filter(function (a) { return piece === null || a.piece === null || a.piece === piece; }).forEach(function (a) { geste(a.nom, pictoAmbiance(a.nom), "", function () { A.ambiance(a.id); }); });
      var volets = (piece === null ? A.toutes() : E.vue.pieces[E.piece].tuiles).filter(function (t) { return t.type === "volet" && joignable(t); });
      if (volets.length) {
        var fermer = volets.some(function (t) { return t.actif; });
        geste((fermer ? "Fermer" : "Ouvrir") + (volets.length > 1 || A.toutes().length > 1 ? " les volets" : " le volet"), "volet", "", function () { A.volets(!fermer); });
      }
    }
    var a = A.alarme.etat();
    if (a) geste("Alarme", "bouclier", a, libre ? A.alarme.basculer : null, "alarme", tonAlarme());
    E.vue.securite.serrures.forEach(function (s) { geste(s.nom, "cadenas", serrure(s), null, "", tonSerrure(s)); });
  }

  function rendre() {
    var sans = !!E.vue && !A.placer.actif() && (!E.plan || !A.moteur);
    $("zone").className = (sans ? "sansplan" : "") + (A.placer.actif() ? " placer" : "");
    rendreMenu(); rendreOnglets(); rendrePieces(); rendreCote(); rendreGestes();
  }
  return { rendre: rendre, montre: montre, bouton: bouton, joignable: joignable };
};
