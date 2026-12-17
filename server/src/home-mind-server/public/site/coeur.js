/*
 * Ce que partagent les pages Mémoire, Rappels et Coûts du site d'Igor (croquis 71) : la colonne de
 * gauche, l'appel à /site/api, les dialogues, les dates et les montants. Aucun HTML n'est fabriqué à
 * partir d'une réponse : tout passe par textContent (un fait, un rappel viennent du modèle).
 */
(function () {
  "use strict";
  var SVG = "http://www.w3.org/2000/svg";
  var API = "/site/api";

  function el(tag, cls, parent, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function ico(name, size, parent) {
    var s = document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("width", size || 18);
    s.setAttribute("height", size || 18);
    s.setAttribute("class", "i");
    s.setAttribute("aria-hidden", "true");
    var p = document.createElementNS(SVG, "path");
    p.setAttribute("d", (window.IGOR_ICONES || {})[name] || "");
    s.appendChild(p);
    if (parent) parent.appendChild(s);
    return s;
  }
  function oeil(size, parent) {
    var s = document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 256 256");
    s.setAttribute("width", size);
    s.setAttribute("height", size);
    s.setAttribute("aria-hidden", "true");
    var c1 = document.createElementNS(SVG, "circle");
    c1.setAttribute("cx", "128"); c1.setAttribute("cy", "128"); c1.setAttribute("r", "105");
    c1.setAttribute("fill", "none"); c1.setAttribute("stroke", "#e0372f"); c1.setAttribute("stroke-width", "36");
    var c2 = document.createElementNS(SVG, "circle");
    c2.setAttribute("cx", "128"); c2.setAttribute("cy", "128"); c2.setAttribute("r", "46"); c2.setAttribute("fill", "#e0372f");
    s.appendChild(c1); s.appendChild(c2);
    if (parent) parent.appendChild(s);
    return s;
  }
  function bouton(texte, cls, parent, icone, action) {
    var b = el("button", cls || "", parent);
    b.type = "button";
    if (icone) ico(icone, 17, b);
    if (texte) el("span", "lbl", b, texte);
    if (action) b.addEventListener("click", action);
    return b;
  }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); return n; }

  /** Un appel à /site/api ; l'erreur dit en français ce qui s'est passé. */
  function api(method, chemin, corps) {
    var o = { method: method, credentials: "same-origin", headers: { "X-Igor-Site": "1" } };
    if (corps !== undefined) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(corps); }
    return fetch(API + chemin, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (r.ok) return b;
        var e = new Error(message(r.status, b && b.error));
        e.status = r.status;
        throw e;
      });
    }, function () { throw new Error("Igor ne répond pas. Vérifiez la connexion, puis réessayez."); });
  }
  function message(status, err) {
    if (status === 403 && (!err || err === "not allowed")) return "Cette page est réservée au propriétaire d'Igor.";
    if (status === 503 && /propriétaire/.test(err || "")) return "Le propriétaire d'Igor n'est pas encore réglé (Réglages d'Igor).";
    if (status === 413) return "C'est trop long.";
    if (typeof err === "string" && err && err !== "not allowed") return err.charAt(0).toUpperCase() + err.slice(1) + ".";
    return "La demande a échoué (" + status + ").";
  }

  /* ---- dates et montants ---- */
  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  var MOIS_C = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  var JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
  var JOURS_L = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  function heure(d) { return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
  function memeJour(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  function jourCourt(ms) {
    var d = new Date(ms), n = new Date();
    return d.getDate() + " " + MOIS_C[d.getMonth()] + (d.getFullYear() !== n.getFullYear() ? " " + d.getFullYear() : "");
  }
  /** « aujourd'hui, 19:00 », « demain, 10:00 », « mardi 8 déc., 19:00 ». */
  function quand(ms) {
    var d = new Date(ms), n = new Date(), dem = new Date(n.getTime() + 86400000), hier = new Date(n.getTime() - 86400000);
    var j = memeJour(d, n) ? "aujourd'hui" : memeJour(d, dem) ? "demain" : memeJour(d, hier) ? "hier" : JOURS_L[d.getDay()] + " " + jourCourt(ms);
    return j + ", " + heure(d);
  }
  function dateLongue(ms) {
    var d = new Date(ms);
    return JOURS_L[d.getDay()] + " " + d.getDate() + " " + MOIS[d.getMonth()] + " " + d.getFullYear() + ", " + heure(d).replace(":", " h ");
  }
  function nombre(n) { return Math.round(n).toLocaleString("fr-FR").replace(/\u202f/g, "\u00a0"); }
  /** Un montant en euros : deux décimales, trois sous un centime. */
  function euros(n) {
    if (n == null || !isFinite(n)) return "—";
    var a = Math.abs(n), dec = a > 0 && a < 0.01 ? 3 : 2;
    return n.toLocaleString("fr-FR", { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace(/\u202f/g, "\u00a0") + "\u00a0€";
  }
  function moisNom(m) { var p = m.split("-"); return MOIS[Number(p[1]) - 1] + " " + p[0]; }
  function majuscule(t) { return t.charAt(0).toUpperCase() + t.slice(1); }

  /** Pour chercher sans accents ni majuscules. */
  function plie(t) { return String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  /** Le texte avec les passages cherchés surlignés (des nœuds, pas du HTML). */
  function surligne(parent, texte, q) {
    if (!q) { parent.appendChild(document.createTextNode(texte)); return; }
    var p = plie(texte), cq = plie(q), i = 0, k;
    // plie() garde la longueur pour les lettres latines courantes : on découpe le texte d'origine aux mêmes places.
    if (p.length !== texte.length) { parent.appendChild(document.createTextNode(texte)); return; }
    while ((k = p.indexOf(cq, i)) >= 0 && cq) {
      if (k > i) parent.appendChild(document.createTextNode(texte.slice(i, k)));
      el("mark", "", parent, texte.slice(k, k + cq.length));
      i = k + cq.length;
    }
    if (i < texte.length) parent.appendChild(document.createTextNode(texte.slice(i)));
  }

  /* ---- la colonne de gauche et la page ---- */
  var PAGES = [["fils", "Fils", "/site/fils"], ["memoire", "Mémoire", "/site/memoire"], ["rappels", "Rappels", "/site/rappels"], ["agenda", "Agenda", "/site/agenda"], ["notes", "Notes", "/site/notes"], ["couts", "Coûts", "/site/couts"], ["journaux", "Journaux", "/site/journaux"]];
  /** `onglets` : les pages du bandeau ([nom, titre, adresse]) ; par défaut celles du cœur. */
  function cadre(page, titre, onglets) {
    var racine = el("div", "ecran", document.body);
    var side = el("aside", "side", racine);
    var sh = el("div", "sh", side);
    var r = el("a", "retour", sh); r.href = "/site/"; ico("arrow-left", 15, r); el("span", "", r, "Igor");
    var tt = el("h1", "tt", sh); oeil(22, tt); el("span", "", tt, titre);
    var tabs = el("nav", "ptabs", sh); tabs.setAttribute("aria-label", "Pages");
    (onglets || PAGES).forEach(function (p) {
      var a = el("a", p[0] === page ? "on" : "", tabs, p[1]); a.href = p[2];
      if (p[0] === page) a.setAttribute("aria-current", "page");
    });
    var tri = el("div", "tri", side);
    var sf = el("div", "sf", side);
    var main = el("main", "main", racine);
    var mh = el("div", "mh", main);
    var mt = el("div", "mt", mh);
    var h2 = el("h2", "", mt);
    var cl = el("div", "cl", mt);
    var ma = el("div", "ma", mh);
    var corps = el("div", "corps", main);
    var contenu = el("div", "contenu", corps);
    var panneau = el("aside", "panneau", corps); panneau.hidden = true;
    el("div", "", document.body).id = "toast";
    document.getElementById("toast").hidden = true;
    document.getElementById("toast").setAttribute("role", "status");
    return { side: sh, tri: tri, pied: sf, titre: h2, chips: cl, actions: ma, contenu: contenu, panneau: panneau };
  }
  /** Un filtre de la colonne de gauche. */
  function filtre(parent, texte, icone, n, on, action) {
    var b = bouton("", "filtre" + (on ? " on" : ""), parent, icone, action);
    el("span", "", b, texte);
    if (n != null) el("span", "n num", b, typeof n === "number" ? nombre(n) : n);
    if (on) b.setAttribute("aria-pressed", "true");
    return b;
  }
  function section(parent, texte, icone) { var s = el("div", "sec", parent); if (icone) ico(icone, 13, s); el("span", "", s, texte); return s; }
  function chip(parent, texte, cls, icone) { var c = el("span", "chip " + (cls || ""), parent); if (icone) ico(icone, 13, c); el("span", "lbl", c, texte); return c; }

  var minuteur;
  function toast(t) {
    var n = document.getElementById("toast");
    n.textContent = t; n.hidden = false;
    clearTimeout(minuteur);
    minuteur = setTimeout(function () { n.hidden = true; }, 4000);
  }

  /** Un dialogue : `remplir(boite, fermer)` le construit. Échap et le voile le ferment. */
  function dialogue(remplir) {
    var voile = el("div", "voile", document.body);
    var boite = el("div", "dialogue", voile);
    boite.setAttribute("role", "dialog"); boite.setAttribute("aria-modal", "true");
    var avant = document.activeElement;
    function fermer() {
      document.removeEventListener("keydown", touche);
      if (voile.parentNode) voile.parentNode.removeChild(voile);
      if (avant && avant.focus) avant.focus();
    }
    function touche(e) { if (e.key === "Escape") fermer(); }
    document.addEventListener("keydown", touche);
    voile.addEventListener("mousedown", function (e) { if (e.target === voile) fermer(); });
    remplir(boite, fermer);
    var f = boite.querySelector("textarea, input:not([type=checkbox]):not([type=radio]), button.go, button.red");
    if (f) f.focus();
    return fermer;
  }

  /** Un menu sous un bouton : [[texte, icone, action, cls?, aide?], …]. */
  var menuOuvert;
  function menu(ancre, items) {
    fermerMenu();
    var m = el("div", "menu", document.body); m.setAttribute("role", "menu");
    items.forEach(function (it) {
      if (!it) return;
      var b = bouton(it[0], it[3] || "", m, it[1], function () { fermerMenu(); it[2](); });
      b.setAttribute("role", "menuitem");
      if (it[4]) el("span", "aide", b, it[4]);
    });
    var r = ancre.getBoundingClientRect();
    var w = m.offsetWidth, h = m.offsetHeight;
    m.style.left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) + "px";
    m.style.top = (r.bottom + h + 8 > window.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + "px";
    menuOuvert = m;
    setTimeout(function () { document.addEventListener("mousedown", horsMenu); document.addEventListener("keydown", echapMenu); }, 0);
    var premier = m.querySelector("button"); if (premier) premier.focus();
  }
  function horsMenu(e) { if (menuOuvert && !menuOuvert.contains(e.target)) fermerMenu(); }
  function echapMenu(e) { if (e.key === "Escape") fermerMenu(); }
  function fermerMenu() {
    if (menuOuvert && menuOuvert.parentNode) menuOuvert.parentNode.removeChild(menuOuvert);
    menuOuvert = null;
    document.removeEventListener("mousedown", horsMenu);
    document.removeEventListener("keydown", echapMenu);
  }

  /** L'écran d'une page qui ne s'ouvre pas (droits, propriétaire non réglé, Igor injoignable). */
  function echec(c, e) {
    vider(c.contenu);
    var v = el("div", "vide", c.contenu);
    oeil(36, v);
    el("h3", "", v, "Cette page ne s'ouvre pas");
    el("div", "", v, e && e.message ? e.message : String(e));
  }

  window.Coeur = {
    el: el, ico: ico, oeil: oeil, bouton: bouton, vider: vider, api: api, cadre: cadre, filtre: filtre, section: section, chip: chip,
    toast: toast, dialogue: dialogue, menu: menu, echec: echec, heure: heure, jourCourt: jourCourt, quand: quand, dateLongue: dateLongue,
    nombre: nombre, euros: euros, moisNom: moisNom, majuscule: majuscule, plie: plie, surligne: surligne, MOIS: MOIS, MOIS_C: MOIS_C, JOURS: JOURS,
  };
})();
