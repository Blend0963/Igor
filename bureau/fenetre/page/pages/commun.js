// Le socle commun des pages d'Igor en fenêtre : le pont, la colonne des pages, les raccourcis, les états communs.
// RÈGLE : tout ce qui vient du service est posé en TEXTE (textContent, createTextNode). Jamais innerHTML, jamais eval,
// jamais un lien cliquable, jamais une image ni un style venus des données. La page ne fait aucune requête réseau.
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var ICONES = {
    maison: "M4 11l8-7 8 7M6 10v9h12v-9M10 19v-5h4v5", telephone: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2",
    fils: "M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z", parler: "M12 4a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-5 0v-5A2.5 2.5 0 0 1 12 4zM6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3",
    memoire: "M12 4a8 8 0 1 0 8 8M12 8v4l3 2M17 3v4h4", agenda: "M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 4v4M16 4v4",
    notes: "M7 4h8l4 4v11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM9 11h6M9 15h6", rappels: "M12 4a5 5 0 0 1 5 5v4l2 3H5l2-3V9a5 5 0 0 1 5-5zM10 19a2 2 0 0 0 4 0",
    bourse: "M4 18l5-6 4 3 7-9M15 6h5v5", actualites: "M5 5h11v14H6a1 1 0 0 1-1-1V5zM16 9h3v9a1 1 0 0 1-1 1h-2M8 9h5M8 13h5", couts: "M16 7a6 6 0 1 0 0 10M5 10.5h8M5 13.5h8",
    reglages: "M5 7h9M18 7h1M5 12h2M11 12h8M5 17h7M16 17h3M16 5v4M9 10v4M14 15v4", plus: "M12 5v14M5 12h14", chercher: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM16 16l4 4",
    epingle: "M9 4h6l-1 6 3 3H7l3-3-1-6zM12 13v7", corbeille: "M5 7h14M9 7V5h6v2M7 7l1 12h8l1-12", crayon: "M5 19l1-4L16 5l3 3L9 18l-4 1z", gauche: "M14 6l-6 6 6 6", droite: "M10 6l6 6-6 6",
    code: "M9 8l-4 4 4 4M15 8l4 4-4 4", stop: "M7 7h10v10H7z", envoyer: "M5 12h13M13 6l6 6-6 6", ok: "M5 12l5 5 9-10", serveur: "M5 5h14v6H5zM5 13h14v6H5zM8 8h1M8 16h1",
  };
  var ERREURS = {
    hors_ligne: "Igor est injoignable.", igor_indisponible: "Igor ne répond pas pour le moment.", service_absent: "Le service d'Igor de ce portable ne répond pas.",
    pas_le_droit: "Réservé au PC administrateur.", refuse: "Ce PC n'est plus reconnu par Igor.", introuvable: "Introuvable : cela a peut-être été supprimé ailleurs.",
    requete_invalide: "Igor a refusé cette demande.", trop_de_demandes: "Trop de demandes : réessayez dans une minute.", conflit: "Déjà là, ou modifié ailleurs entre-temps.",
    trop_long: "Trop long pour être envoyé d'ici.", annule: "Annulé.", sans_confirmation: "La fenêtre de confirmation n'est pas installée sur ce portable : faites-le depuis le téléphone ou le site.", occupe: "Une autre demande est en cours.", expire: "La demande a expiré : recommencez.", aucun_telephone: "Aucun téléphone n'est relié à Igor.",
    verrouille: "", erreur: "Une erreur est survenue.",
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
    var b = el("button", "bt" + (classe ? " " + classe : ""), null, [icone ? ic(icone) : null, texte ? el("span", null, texte) : null]);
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
      b.appendChild(el("i", null, "Nouvel essai toutes les 30 secondes. Ce que vous écriviez reste là ; rien ne partira tout seul."));
      b.appendChild(bouton("Réessayer", "", function () { relire(); }));
      relance = setTimeout(relire, 30000);
    }
  }
  function etatCommun(code) {
    if (code === "verrouille") return vide();
    if (code === "pas_le_droit" || code === "refuse") {
      var p = vider(document.getElementById("page"));
      p.appendChild(el("div", "seul", null, [el("b", null, ERREURS[code]), el("i", null, code === "refuse" ? "Appairez-le de nouveau depuis le site d'Igor." : "Cette page s'ouvre depuis un PC administrateur, comme sur le téléphone.")]));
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
  var JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."], MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  function deux(n) { return (n < 10 ? "0" : "") + n; }
  function heure(ms) { var d = new Date(ms); return isNaN(d) ? "" : deux(d.getHours()) + ":" + deux(d.getMinutes()); }
  function jour(ms, annee) { var d = new Date(ms); return isNaN(d) ? "" : JOURS[d.getDay()] + " " + d.getDate() + " " + MOIS[d.getMonth()] + (annee || d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""); }
  function quand(ms) {
    if (typeof ms !== "number") return "";
    var d = new Date(ms), a = new Date();
    if (d.toDateString() === a.toDateString()) return heure(ms);
    return jour(ms) + " · " + heure(ms);
  }
  function ilYA(ms) {
    if (typeof ms !== "number") return "";
    var s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 90) return "à l'instant";
    if (s < 3600) return "il y a " + Math.round(s / 60) + " min";
    if (s < 86400) return "il y a " + Math.round(s / 3600) + " h";
    return "il y a " + Math.round(s / 86400) + " j";
  }
  function nombre(v, decimales) { return typeof v === "number" && isFinite(v) ? v.toLocaleString("fr-FR", { minimumFractionDigits: decimales || 0, maximumFractionDigits: decimales === undefined ? 2 : decimales }) : "–"; }

  // ----- la colonne -----
  function pages() { return (Array.isArray(window.IgorTable) ? window.IgorTable : []).filter(function (p) { return p && typeof p.nom === "string" && typeof p.libelle === "string"; }); }
  function ouvrables() { return pages().filter(function (p) { return typeof p.document === "string" && /^[a-z]{3,12}\.html$/.test(p.document); }); }
  function aller(p) { if (p && p.document && p.nom !== document.body.dataset.page) location.href = p.document; }
  function colonne() {
    var nav = vider(document.getElementById("colonne")), ici = document.body.dataset.page, rang = 0;
    var recherche = champ("text", "cherche", "Chercher une page");
    recherche.id = "cherche-page";
    nav.appendChild(el("label", "ch", null, [ic("chercher"), recherche, el("kbd", null, "Ctrl K")]));
    var liste = el("div", "pages");
    nav.appendChild(liste);
    function dessiner() {
      var q = recherche.value.trim().toLowerCase(), groupe = null, premiere = null;
      vider(liste); rang = 0;
      pages().forEach(function (p) {
        var ouvrable = !!p.document;
        if (ouvrable) rang++;
        if (q && p.libelle.toLowerCase().indexOf(q) < 0) return;
        if (p.groupe !== groupe) { groupe = p.groupe; liste.appendChild(el("div", "et", groupe)); }
        var ligne;
        if (ouvrable) {
          ligne = el("button", "pg" + (p.nom === ici ? " on" : ""), null, [ic(p.nom), el("b", null, p.libelle), rang <= 9 ? el("kbd", null, String(rang)) : null]);
          ligne.type = "button"; ligne.title = p.libelle;
          ligne.addEventListener("click", function () { aller(p); });
          if (!premiere) premiere = p;
        } else {
          // Un renvoi : cette page vit ailleurs (la fenêtre Maison, le volet). La colonne dit son raccourci, rien ne se lance d'ici.
          ligne = el("div", "pg renvoi", null, [ic(p.nom), el("b", null, p.libelle), el("kbd", null, p.renvoi)]);
          ligne.title = p.libelle + " : " + p.renvoi;
        }
        liste.appendChild(ligne);
      });
      if (!liste.firstChild) liste.appendChild(el("div", "rien", "Aucune page de ce nom."));
      return premiere;
    }
    recherche.addEventListener("input", dessiner);
    recherche.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { var p = dessiner(); if (p && recherche.value.trim()) aller(p); }
      if (ev.key === "Escape") { recherche.value = ""; dessiner(); recherche.blur(); document.body.classList.remove("colonne-ouverte"); }
    });
    recherche.addEventListener("blur", function () { document.body.classList.remove("colonne-ouverte"); });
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

  window.Igor = {
    el: el, ic: ic, bouton: bouton, vider: vider, champ: champ, option: option, demander: demander, dire: dire, erreur: erreur, ERREURS: ERREURS,
    heure: heure, jour: jour, quand: quand, ilYA: ilYA, nombre: nombre, deux: deux, MOIS: MOIS, JOURS: JOURS,
    // Une page se déclare : { charger, nouveau?, chercher?, fermer?, montrer? }.
    page: function (p) { laPage = p; if (montreAttendu && p.montrer) { p.montrer(montreAttendu[0], montreAttendu[1]); montreAttendu = null; } },
    // « Supprimer » en deux temps, dans la page (pour ce qui se rattrape) : le premier appui arme, le second agit.
    deuxTemps: function (b, texte, action) {
      var arme = false, t = null, avant = b.lastChild.textContent;
      b.addEventListener("click", function () {
        if (!arme) { arme = true; b.classList.add("arme"); b.lastChild.textContent = texte; t = setTimeout(function () { arme = false; b.classList.remove("arme"); b.lastChild.textContent = avant; }, 4000); return; }
        clearTimeout(t); arme = false; b.classList.remove("arme"); b.lastChild.textContent = avant; action();
      });
      return b;
    },
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", demarrer); else setTimeout(demarrer, 0);
})();
