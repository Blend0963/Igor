// Le socle commun des pages d'Igor en fenêtre : le pont, la colonne des pages, les raccourcis, les états communs.
// RÈGLE : tout ce qui vient du service est posé en TEXTE (textContent, createTextNode). Jamais innerHTML, jamais eval,
// jamais un lien cliquable, jamais une image ni un style venus des données. La page ne fait aucune requête réseau.
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var ICONES = {      // les tracés du croquis 226
    maison: "M4 11l8-6.5 8 6.5v8.5h-5.5v-5.5h-5v5.5H4z",
    telephone: "M9 2.5h6a2.5 2.5 0 0 1 2.5 2.5v14a2.5 2.5 0 0 1 -2.5 2.5h-6a2.5 2.5 0 0 1 -2.5 -2.5v-14a2.5 2.5 0 0 1 2.5 -2.5zM11 18.5h2",
    fils: "M4 5.5h16v10.5h-9.5l-4 3.5v-3.5h-2.5z",
    agenda: "M7 5.5h10a3 3 0 0 1 3 3v8.5a3 3 0 0 1 -3 3h-10a3 3 0 0 1 -3 -3v-8.5a3 3 0 0 1 3 -3zM4 10h16M8.5 3.5v4M15.5 3.5v4",
    notes: "M6 3.5h8.5l4 4v13h-12.5zM14 3.5v4.5h4.5M9 12h6.5M9 16h4.5",
    rappels: "M6 16.5c1-1.3 1.3-2.8 1.3-5.3a4.7 4.7 0 0 1 9.4 0c0 2.5.3 4 1.3 5.3zM10.3 19.5a2 2 0 0 0 3.4 0",
    bourse: "M4 4v16h16M7.5 15l4-5 3 3 5-6.5",
    actualites: "M6.5 4.5h11a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1 -2.5 2.5h-11a2.5 2.5 0 0 1 -2.5 -2.5v-10a2.5 2.5 0 0 1 2.5 -2.5zM8 9h8M8 12.5h8M8 16h5",
    memoire: "M4 12a8 8 0 1 0 16 0a8 8 0 1 0 -16 0zM12 8v4.5l3 1.5",
    couts: "M17.5 6.5a7 7 0 1 0 0 11M4 10.5h9M4 13.5h9",
    reglages: "M4 8h9M17 8h3M4 16h3M11 16h9M13 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0zM7 16a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z",
    homelab: "M5.5 4h13a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1 -1.5 1.5h-13a1.5 1.5 0 0 1 -1.5 -1.5v-4a1.5 1.5 0 0 1 1.5 -1.5zM5.5 13h13a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1 -1.5 1.5h-13a1.5 1.5 0 0 1 -1.5 -1.5v-4a1.5 1.5 0 0 1 1.5 -1.5zM7.5 7.5h.01M7.5 16.5h.01M11 7.5h5.5M11 16.5h5.5",
    musique: "M4 18a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0zM15 16a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0zM9 18V6l11-2v12",
    lire: "M8 5l11 7-11 7z", pause: "M8.500 5v14M15.500 5v14", precedent: "M7 5v14M18 6l-8 6 8 6z", suivant: "M17 5v14M6 6l8 6-8 6z",
    aleatoire: "M3 7h3.500c5 0 6 10 11 10H21M3 17h3.500c1.800 0 3-1.300 4-3M13.500 10c1-1.800 2.200-3 4-3H21M18 4l3 3-3 3M18 14l3 3-3 3",
    repeter: "M4 11V9a3 3 0 0 1 3-3h13M17 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H4M7 21l-3-3 3-3",
    coeur: "M12 20S4 15 4 9.500A4.300 4.300 0 0 1 12 7.300A4.300 4.300 0 0 1 20 9.500C20 15 12 20 12 20z",
    mix: "M7 8.500c-2 0-3.500 1.600-3.500 3.500s1.500 3.500 3.500 3.500c3.500 0 6.500-7 10-7 2 0 3.500 1.600 3.500 3.500s-1.500 3.500-3.500 3.500c-3.500 0-6.500-7-10-7z",
    trois: "M4.600 12a1.200 1.200 0 1 0 2.400 0a1.200 1.200 0 1 0-2.400 0zM10.800 12a1.200 1.200 0 1 0 2.400 0a1.200 1.200 0 1 0-2.400 0zM17 12a1.200 1.200 0 1 0 2.400 0a1.200 1.200 0 1 0-2.400 0z",
    chanteur: "M8 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0zM4.500 20.500c.5-4 3.500-6 7.500-6s7 2 7.500 6",
    disque: "M3.500 12a8.500 8.500 0 1 0 17 0a8.500 8.500 0 1 0-17 0zM10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0z", grille: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    radio: "M4 9h16v11H4zM7 9l10-5M8 14.500a2 2 0 1 0 4 0a2 2 0 1 0-4 0zM16 13v3", mobile: "M7 3h10v18H7zM11 18h2", voiture: "M4 16v-4l2-5h12l2 5v4zM4 12h16M6 16v2.500M18 16v2.500",
    pc: "M4 5h16v11H4zM2 19.500h20", enceinte: "M6 3h12v18H6zM9 14.500a3 3 0 1 0 6 0a3 3 0 1 0-6 0zM11.500 7h1", paroles: "M4 6h16M4 11h10M4 16h13M4 21h7",
    suite: "M4 6h16M4 11h16M4 16h9M17 14v6M14 17h6", lune: "M20 14.500A8 8 0 1 1 9.500 4a6.500 6.500 0 0 0 10.500 10.500z", poignee: "M5 9h14M5 15h14",
    plus: "M12 5.5v13M5.5 12h13",
    explorer: "M12 21c4.5-4.6 6.8-8 6.8-11a6.8 6.8 0 0 0-13.6 0c0 3 2.300 6.400 6.800 11zM9.600 10a2.400 2.400 0 1 0 4.800 0a2.400 2.400 0 1 0-4.800 0z",
    trombone: "M19 11.500l-7.300 7.300a4.500 4.500 0 0 1-6.400-6.400l8-8a3 3 0 0 1 4.300 4.300l-7.900 7.900a1.500 1.500 0 0 1-2.200-2.200l6.900-6.900",
    micro: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3",
    son: "M4.500 9.800v4.400h3l4.500 3.600V6.200L7.500 9.800zM15.500 9.200a4 4 0 0 1 0 5.600M18 6.800a7.300 7.300 0 0 1 0 10.400",
    page: "M6.500 3.500h8l4 4v13h-12zM14 3.500v4.500h4.500",
    photo: "M4 6.500a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2zM4.500 17l5-5 4 4 2.500-2.500 4 4M14 9a1.300 1.300 0 1 0 2.600 0a1.300 1.300 0 1 0-2.600 0z",
    chercher: "M4.5 10.8a6.3 6.3 0 1 0 12.6 0a6.3 6.3 0 1 0 -12.6 0zM15.5 15.5l5 5",
    epingle: "M9 4h6l-1 6 3 3H7l3-3zM12 13v7",
    corbeille: "M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13",
    crayon: "M5 19l1-4L16 5l3 3L9 18z",
    gauche: "M14.5 6l-6 6 6 6",
    droite: "M9.5 6l6 6-6 6",
    envoyer: "M12 19.5V5M6 11l6-6 6 6",
    ok: "M5 12.5l4.5 4.5L19 7.5",
    relancer: "M19 12a7 7 0 1 1-2.3-5.2M17.5 3.5v3.7h-3.7",
    fermer: "M6 6l12 12M18 6L6 18",
    stop: "M7 7h10v10H7z",
  };
  var ERREURS = {
    hors_ligne: "Igor est hors ligne", igor_indisponible: "Igor est hors ligne", service_absent: "Service d'Igor arrêté",
    pas_le_droit: "Action non autorisée", refuse: "Ordinateur non appairé", introuvable: "Élément introuvable", coeur_ancien: "Le cœur d'Igor est à mettre à jour",
    requete_invalide: "Demande non comprise", trop_de_demandes: "Igor est occupé", conflit: "Déjà présent ou modifié ailleurs",
    trop_long: "Texte trop long", annule: "Annulé", sans_confirmation: "Fenêtre de confirmation absente", occupe: "Igor est occupé", expire: "Demande expirée", aucun_telephone: "Aucun téléphone appairé",
    trop_lourd: "8 Mo au plus par message", trop_de_pieces: "4 fichiers au plus par message", fichier_illisible: "Fichier illisible", piece_oubliee: "Fichier expiré, à joindre de nouveau",
    en_visio: "Micro indisponible pendant un appel", aucun_micro: "Aucun micro détecté", voix_trop_lourde: "Enregistrement trop long pour le site d'Igor", voix_refusee: "Enregistrement refusé par le site d'Igor",
    son_illisible: "Son du micro illisible", aucun_enregistrement: "Aucun son enregistré", aucune_sortie_son: "Aucune sortie audio",
    verrouille: "", erreur: "Échec de l'action",
  };
  var INJOIGNABLE = { hors_ligne: 1, igor_indisponible: 1, service_absent: 1 };
  var pont = null, suivant = 0, attente = {}, flux = {}, laPage = null, relance = null, verrouillee = false, montreAttendu = null;

  function el(balise, classe, texte, enfants) {
    var e = document.createElement(balise);
    if (classe) e.className = classe;
    if (texte !== undefined && texte !== null) e.textContent = String(texte);
    (enfants || []).forEach(function (x) { if (x) e.appendChild(x); });
    return e;
  }
  function ic(nom) {
    var s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true");
    p.setAttribute("d", ICONES[nom] || ICONES.plus); s.appendChild(p);
    return s;
  }
  function bouton(texte, classe, action, icone) {
    var b = el("button", "b" + (classe ? " " + classe : ""), null, [icone ? ic(icone) : null, texte ? el("span", null, texte) : null]);
    b.type = "button";
    if (!texte && icone) b.classList.add("rond");
    if (action) b.addEventListener("click", function (ev) { action(ev, b); });
    return b;
  }
  function vider(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }
  function champ(sorte, classe, indication) {
    var c = el(sorte === "textarea" || sorte === "select" ? sorte : "input", classe || "");
    if (c.tagName === "INPUT") c.type = sorte || "text";
    if (indication) c.placeholder = indication;
    c.spellcheck = false; c.autocomplete = "off";
    return c;
  }
  function option(valeur, texte) { var o = el("option", null, texte); o.value = valeur; return o; }

  // ----- le pont -----
  function demander(commande, args, auFlux) {
    return new Promise(function (resoudre) {
      if (!pont || verrouillee) return resoudre({ ok: false, erreur: verrouillee ? "verrouille" : "service_absent" });
      var n = ++suivant, d = { commande: commande };
      Object.keys(args || {}).forEach(function (k) { if (args[k] !== undefined) d[k] = args[k]; });
      attente[n] = resoudre;
      if (auFlux) flux[n] = auFlux;
      pont.demander(n, JSON.stringify(d));
    }).then(function (r) {
      if (r && r.ok === false) etatCommun(r.erreur);
      else if (r && r.ok === true) bandeau(null);
      return r;
    });
  }
  function recu(n, texte) {
    var f = attente[n], r;
    delete attente[n]; delete flux[n];
    try { r = JSON.parse(texte); } catch (e) { r = null; }
    if (f) f(r && typeof r === "object" && !Array.isArray(r) ? r : { ok: false, erreur: "service_absent" });
  }
  function recuFlux(n, texte) {
    var f = flux[n], r;
    try { r = JSON.parse(texte); } catch (e) { return; }
    if (f && r && typeof r === "object") f(r);
  }

  // ----- les états communs -----
  function bandeau(texte, reessayer) {
    var b = document.getElementById("bandeau");
    if (!b) return;
    if (relance) { clearTimeout(relance); relance = null; }
    vider(b); b.hidden = !texte;
    if (!texte) return;
    b.appendChild(el("span", null, texte));
    if (reessayer) {
      b.appendChild(bouton("Réessayer", "", function () { relire(); }));
      relance = setTimeout(relire, 30000);      // une relecture seulement : rien de ce qui était écrit ne part tout seul
    }
  }
  function etatCommun(code) {
    if (code === "verrouille") return vide();
    if (code === "pas_le_droit" || code === "refuse") {
      var p = vider(document.getElementById("page"));
      p.appendChild(el("div", "seul", null, [el("b", null, code === "refuse" ? ERREURS.refuse : "Accès non autorisé"), bouton("Réessayer", "", function () { location.reload(); })]));
      laPage = null;
      bandeau(null);
      return;
    }
    if (INJOIGNABLE[code]) bandeau(ERREURS[code], true);
  }
  function dire(texte, sorte) {
    var m = document.getElementById("mot");
    if (!m) return;
    m.textContent = texte || ""; m.className = sorte || ""; m.hidden = !texte;
    clearTimeout(dire.t);
    if (texte) dire.t = setTimeout(function () { m.hidden = true; }, 6000);
  }
  function erreur(r) { dire(ERREURS[r && r.erreur] !== undefined ? ERREURS[r.erreur] : ERREURS.erreur, "ko"); }
  function vide() { vider(document.getElementById("page")); bandeau(null); dire(""); }
  function relire() { if (laPage && laPage.charger && !verrouillee) laPage.charger(); }

  // ----- les dates, à l'heure du portable -----
  var JOURS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"], MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
  function deux(n) { return (n < 10 ? "0" : "") + n; }
  function heure(ms) { var d = new Date(ms); return isNaN(d) ? "" : d.getHours() + ":" + deux(d.getMinutes()); }
  function jour(ms) { var d = new Date(ms); return isNaN(d) ? "" : JOURS[d.getDay()] + " " + d.getDate() + " " + MOIS[d.getMonth()].toLowerCase() + (d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""); }
  // « Aujourd'hui, 21:00 », « Mardi, 21:00 » dans la semaine qui vient, sinon « Mardi 12 janvier 2027, 8:00 ».
  function quand(ms) {
    if (typeof ms !== "number") return "";
    var d = new Date(ms), n = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date().setHours(0, 0, 0, 0)) / 86400000);
    return (n === 0 ? "Aujourd'hui" : n === 1 ? "Demain" : n === -1 ? "Hier" : n > 1 && n < 7 ? JOURS[d.getDay()] : jour(ms)) + ", " + heure(ms);
  }
  function age(ms) {
    if (typeof ms !== "number") return "";
    var s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 90) return "à l'instant";
    if (s < 3600) return Math.round(s / 60) + " min";
    if (s < 86400) return Math.round(s / 3600) + " h";
    return Math.round(s / 86400) + " j";
  }
  function ilYA(ms) { var t = age(ms); return !t || t === "à l'instant" ? t : "il y a " + t; }
  function nombre(v, decimales) { return typeof v === "number" && isFinite(v) ? v.toLocaleString("fr-FR", { minimumFractionDigits: decimales || 0, maximumFractionDigits: decimales === undefined ? 2 : decimales }) : "–"; }

  // ----- les pièces de l'interface, les mêmes d'une page à l'autre -----
  function tete(titre, outils) {
    var h = el("h1", null, titre);
    document.getElementById("page").appendChild(el("header", "tete", null, [h, outils && outils.length ? el("div", "act", null, outils) : null]));
    return h;
  }
  function carte(titre, droite, classe) {
    var c = el("section", "carte" + (classe ? " " + classe : ""));
    if (titre !== null && titre !== undefined) c.appendChild(entete(titre, droite));
    return c;
  }
  function entete(titre, droite) { return el("div", "ct", null, [typeof titre === "string" ? el("b", null, titre) : titre].concat(droite || [])); }
  // Une ligne : { nom, sous, droite, action, choisie, classe } ; `droite` est un texte ou un élément.
  function ligne(o) {
    var g = el("div", "g", null, [el("b", null, o.nom), o.sous ? (typeof o.sous === "string" ? el("span", null, o.sous) : o.sous) : null]);
    var d = o.droite === undefined || o.droite === null ? null : typeof o.droite === "object" ? o.droite : el("span", "d", o.droite);
    var l = el(o.action ? "button" : "div", "li" + (o.classe ? " " + o.classe : "") + (o.choisie ? " on" : ""), null, [g, d]);
    if (o.action) { l.type = "button"; l.addEventListener("click", o.action); }
    return l;
  }
  // Un choix parmi quelques mots. `plusieurs` : chaque mot se choisit à part (valeur : une liste).
  function segments(choix, valeur, action, plusieurs) {
    var s = el("div", "seg"), boutons = [];
    s.setAttribute("role", "group");
    function pose() { boutons.forEach(function (b, i) { var oui = plusieurs ? s.valeur.indexOf(choix[i][0]) >= 0 : s.valeur === choix[i][0]; b.classList.toggle("on", oui); b.setAttribute("aria-pressed", oui ? "true" : "false"); }); }
    choix.forEach(function (c) {
      var b = el("button", null, c[1]);
      b.type = "button";
      b.addEventListener("click", function () {
        if (plusieurs) { var i = s.valeur.indexOf(c[0]); if (i >= 0) s.valeur.splice(i, 1); else s.valeur.push(c[0]); } else s.valeur = c[0];
        pose(); if (action) action(s.valeur);
      });
      boutons.push(b); s.appendChild(b);
    });
    s.valeur = plusieurs ? valeur.slice() : valeur; pose();
    s.bloquer = function () { boutons.forEach(function (b) { b.disabled = true; }); };
    return s;
  }
  function interrupteur(actif, nom, action) {
    var b = el("button", "inter" + (actif ? " on" : ""), null, [el("i")]);
    b.type = "button"; b.setAttribute("role", "switch"); b.setAttribute("aria-checked", actif ? "true" : "false"); b.setAttribute("aria-label", nom);
    b.addEventListener("click", function () { var v = b.getAttribute("aria-checked") !== "true"; b.setAttribute("aria-checked", v ? "true" : "false"); b.classList.toggle("on", v); action(v); });
    return b;
  }
  function recherche(action) {
    var c = champ("text", "", "Rechercher"), boite = el("label", "cherche", null, [ic("chercher"), c]);
    c.setAttribute("aria-label", "Rechercher");
    c.addEventListener("input", function () { action(c.value.trim()); });
    boite.champ = c;
    return boite;
  }
  function liste(choix, valeur) {
    var s = champ("select");
    choix.forEach(function (c) { s.appendChild(option(c[0], c[1])); });
    s.value = valeur;
    return s;
  }
  // Une date (« 29/12/2026 ») et une heure (« 21:00 ») s'écrivent en texte : les champs du moteur suivraient la langue de la
  // cloison (C), donc le format américain. `lu()` rend « 2026-12-29 » ou « 21:00 », « » si ce n'est pas valable.
  function champLu(nom, valeur, lire, montrer) {
    var c = champ("text", "", ""); c.maxLength = 10; c.inputMode = "numeric"; c.setAttribute("aria-label", nom); c.value = montrer(valeur);
    c.lu = function () { return lire(c.value.trim()); };
    c.addEventListener("change", function () { var v = c.lu(); c.classList.toggle("faux", !v); if (v) c.value = montrer(v); });
    return c;
  }
  function champDate(iso) {
    return champLu("Date", iso, function (t) {
      var m = /^(\d{1,2})[\/. -](\d{1,2})[\/. -](\d{4}|\d{2})$/.exec(t); if (!m) return "";
      var an = m[3].length === 2 ? 2000 + +m[3] : +m[3], d = new Date(an, +m[2] - 1, +m[1]);
      return an >= 1970 && d.getMonth() === +m[2] - 1 && d.getDate() === +m[1] ? an + "-" + deux(+m[2]) + "-" + deux(+m[1]) : "";
    }, function (v) { return v.split("-").reverse().join("/"); });
  }
  function champHeure(hm) {
    return champLu("Heure", hm, function (t) {
      var m = /^(\d{1,2})(?:\s*[:hH]\s*(\d{1,2})?)?$/.exec(t) || /^(\d{2})(\d{2})$/.exec(t);
      return m && +m[1] < 24 && +(m[2] || 0) < 60 ? deux(+m[1]) + ":" + deux(+(m[2] || 0)) : "";
    }, function (v) { return v; });
  }
  function etiquette(texte, champs) { return el("label", null, null, [el("span", null, texte)].concat(champs.map(function (c) { return c.tagName === "SELECT" ? el("span", "choix", null, [c, ic("droite")]) : c; }))); }
  // Un envoi à la fois : un double clic sur « Enregistrer » ne crée pas deux fois la même chose.
  function unique(faire) {
    var parti = false;
    function fini() { parti = false; }
    return function () {
      if (parti) return;
      var p = faire.apply(null, arguments);
      if (p && typeof p.then === "function") { parti = true; p.then(fini, fini); }
    };
  }
  function rien(texte) { return el("div", "rien", texte); }
  // Un problème, et le bouton pour recommencer.
  function echec(boite, r, action) { vider(boite).appendChild(el("div", "seul", null, [el("b", null, ERREURS[r && r.erreur] || ERREURS.erreur), bouton("Réessayer", "", action)])); }

  // ----- la colonne -----
  // Les pages de la table, dans l'ordre de leur rang (0 : hors de la colonne).
  function pages() { return (Array.isArray(window.IgorTable) ? window.IgorTable : []).filter(function (p) { return p && typeof p.nom === "string" && typeof p.titre === "string" && p.rang > 0; }).sort(function (a, b) { return a.rang - b.rang; }); }
  // Une page sans document ici s'ouvre dans une autre fenêtre (Homelab a la sienne) : la demande passe par le service.
  function ailleurs(p) { return p.nom === "maison" || p.nom === "explorer" || !(typeof p.document === "string" && /^[a-z]{3,12}\.html$/.test(p.document)); }
  function ouvrables() { return pages().filter(function (p) { return p.nom !== "maison" && p.nom !== "explorer"; }); }
  // La fenêtre laisse sa place à celle qu'on demande (passage.py), sauf si la page dit qu'une saisie ou un travail s'y perdrait.
  function saisie() { return !!(laPage && laPage.occupee && laPage.occupee()); }
  function aller(p) {
    if (p && ailleurs(p)) return demander("ouvrir_page", saisie() ? { vers: p.nom, garder: true } : { vers: p.nom }).then(function (r) { if (!r.ok) erreur(r); });
    if (p && p.nom !== document.body.dataset.page) location.href = p.document;
  }
  function colonne() {
    var nav = vider(document.getElementById("colonne")), ici = document.body.dataset.page, boite = recherche(dessiner), saisie = boite.champ, trouvees = el("div", "pages");
    saisie.id = "cherche-page";
    nav.appendChild(el("div", "marque", null, [el("span", "oeil"), el("span", null, "Igor")]));
    nav.appendChild(boite); nav.appendChild(trouvees);
    function dessiner() {
      var q = saisie.value.trim().toLowerCase(), premiere = null;
      vider(trouvees);
      pages().forEach(function (p) {
        if (q && (p.titre + " " + p.libelle).toLowerCase().indexOf(q) < 0) return;
        // Maison, Explorer et Homelab ont leur fenêtre : la colonne en demande l'ouverture au service.
        var l = el("button", "pg" + (p.nom === ici ? " on" : "") + (p.nom === "reglages" ? " bas" : ""), null, [ic(p.nom), el("span", null, p.titre)]);
        l.title = p.titre;
        l.type = "button"; if (p.nom === ici) l.setAttribute("aria-current", "page");
        l.addEventListener("mousedown", function (ev) { ev.preventDefault(); });      // la recherche garde la main jusqu'au clic
        l.addEventListener("click", function () { aller(p); });
        if (!premiere) premiere = p;
        trouvees.appendChild(l);
      });
      if (!trouvees.firstChild) trouvees.appendChild(rien("Aucun résultat"));
      return premiere;
    }
    function refermer() { saisie.value = ""; dessiner(); document.body.classList.remove("colonne-ouverte"); }
    saisie.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { var q = saisie.value.trim(), p = dessiner(); if (p && q) aller(p); }
      if (ev.key === "Escape") { ev.stopPropagation(); saisie.blur(); }
    });
    saisie.addEventListener("blur", refermer);
    dessiner();
  }

  // ----- les raccourcis -----
  function touches(ev) {
    var k = ev.key, ctrl = ev.ctrlKey && !ev.altKey && !ev.metaKey;
    if (ctrl && (k === "k" || k === "K")) { ev.preventDefault(); document.body.classList.add("colonne-ouverte"); var c = document.getElementById("cherche-page"); c.focus(); c.select(); return; }
    if (ctrl && /^[1-9]$/.test(k)) { ev.preventDefault(); aller(ouvrables()[+k - 1]); return; }
    if (ev.altKey && !ev.ctrlKey && (k === "ArrowLeft" || k === "ArrowRight")) {
      ev.preventDefault();
      var o = ouvrables(), i = o.findIndex(function (p) { return p.nom === document.body.dataset.page; });
      if (i >= 0) aller(o[(i + (k === "ArrowRight" ? 1 : o.length - 1)) % o.length]);
      return;
    }
    if (k === "F5") { ev.preventDefault(); relire(); return; }
    if (!laPage) return;
    if (ctrl && (k === "n" || k === "N") && laPage.nouveau) { ev.preventDefault(); laPage.nouveau(); }
    else if (ctrl && (k === "f" || k === "F") && laPage.chercher) { ev.preventDefault(); laPage.chercher(); }
    else if (k === "Escape" && laPage.fermer && ev.target.id !== "cherche-page") laPage.fermer();
  }

  function demarrer() {
    colonne();
    document.addEventListener("keydown", touches);
    // Rien ne se dépose ni ne se glisse dans la fenêtre ; aucun lien ne s'y ouvre (il n'y en a pas : ceinture et bretelles).
    ["dragover", "drop"].forEach(function (n) { document.addEventListener(n, function (ev) { ev.preventDefault(); }); });
    document.addEventListener("click", function (ev) { if (ev.target && ev.target.closest && ev.target.closest("a")) ev.preventDefault(); }, true);
    if (typeof QWebChannel !== "function" || typeof qt === "undefined") { bandeau(ERREURS.service_absent, false); return; }
    new QWebChannel(qt.webChannelTransport, function (canal) {
      pont = canal.objects.pont;
      pont.repondu.connect(recu);
      if (pont.flux) pont.flux.connect(recuFlux);
      pont.session.connect(function (v) { verrouillee = v === true; if (verrouillee) vide(); });
      pont.montrer.connect(function (page, fil) { if (laPage && laPage.montrer) laPage.montrer(page, fil); else montreAttendu = [page, fil]; });
      if (laPage && laPage.charger) laPage.charger();
      pont.pret();
    });
  }

  // La page « Téléphone » : où l'hôte pose la carte (une position et un cadre, ou rien).
  function placer(texte) { if (pont && pont.placer) pont.placer(texte); }

  window.Igor = {
    placer: placer,
    el: el, ic: ic, bouton: bouton, vider: vider, champ: champ, option: option, demander: demander, dire: dire, erreur: erreur, ERREURS: ERREURS,
    tete: tete, carte: carte, entete: entete, ligne: ligne, segments: segments, interrupteur: interrupteur, recherche: recherche, liste: liste, champDate: champDate, champHeure: champHeure, etiquette: etiquette, rien: rien, echec: echec, unique: unique,
    heure: heure, jour: jour, quand: quand, age: age, ilYA: ilYA, nombre: nombre, deux: deux, MOIS: MOIS, JOURS: JOURS,
    // Une page se déclare : { charger, nouveau?, chercher?, fermer?, montrer?, occupee? }.
    page: function (p) { laPage = p; if (montreAttendu && p.montrer) { p.montrer(montreAttendu[0], montreAttendu[1]); montreAttendu = null; } },
    // « Supprimer » en deux temps, dans la page (pour ce qui se rattrape) : le premier appui arme, le second agit.
    deuxTemps: function (b, texte, action) {
      var arme = false, t = null, rond = b.classList.contains("rond"), mot = b.querySelector("span"), avant = mot ? mot.textContent : "";
      if (!mot) mot = b.appendChild(el("span"));
      mot.hidden = rond;
      function poser(oui) { arme = oui; b.classList.toggle("arme", oui); mot.textContent = oui ? texte : avant; if (rond) { b.classList.toggle("rond", !oui); mot.hidden = !oui; } }
      b.addEventListener("click", function () {
        clearTimeout(t);
        if (!arme) { poser(true); t = setTimeout(function () { poser(false); }, 4000); return; }
        poser(false); action();
      });
      return b;
    },
  };
  // Les fondus de ce qui défile, mesurés : en haut dès qu'on a défilé, en bas tant qu'il reste une suite. Le défilement lié d'une
  // animation CSS (la fenêtre Maison) restait parfois sur un état périmé quand une vue en remplaçait une autre.
  var ZONES = ".defile, .msgs, div.note-corps, .g-titres, #menu, #colonne", FONDU = 34, prevu = false;
  function border(d) {
    var reste = d.scrollHeight - d.clientHeight - d.scrollTop, y = d.scrollTop, bas = parseFloat(getComputedStyle(d).getPropertyValue("--fondu-bas")) || FONDU;
    [["--bord-haut", Math.min(FONDU, y)], ["--bord-bas", reste < 1 ? 0 : Math.min(bas, reste)]].forEach(function (x) { var v = Math.max(0, Math.round(x[1])) + "px"; if (d.style.getPropertyValue(x[0]) !== v) d.style.setProperty(x[0], v); });
  }
  function toutBorder() { prevu = false; document.querySelectorAll(ZONES).forEach(border); }
  function prevoir() { if (!prevu) { prevu = true; requestAnimationFrame(toutBorder); } }
  document.documentElement.classList.add("bords-mesures");
  document.addEventListener("scroll", function (ev) { if (ev.target.matches && ev.target.matches(ZONES)) border(ev.target); }, { capture: true, passive: true });
  window.addEventListener("resize", prevoir);
  new MutationObserver(prevoir).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden"] });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer); else setTimeout(demarrer, 0);
})();
