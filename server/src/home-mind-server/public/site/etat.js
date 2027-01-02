/* La page « État » de l'administration (croquis 249). Données : GET /site/api/etat (site/admin-routes.ts). */
(function () {
  "use strict";
  var A = window.Admin, el = A.el, corps = document.getElementById("corps"), sous = document.getElementById("sous");
  var ICONES = [[/auto|voiture/i, "voiture"], [/tab/i, "tablette"], [/mur/i, "mur"], [/pc|bureau|portable|ordinateur/i, "ordinateur"]];
  function icone(d) { var x = ICONES.filter(function (i) { return i[0].test(d.role); })[0]; return x ? x[1] : "appareils"; }
  function vu(ms) { return ms == null ? "jamais connecté" : Date.now() - ms < 60000 ? "à l'instant" : "il y a " + A.duree(Date.now() - ms); }
  function deux(n) { return String(n).padStart(2, "0"); }
  function heure(ms) { var d = new Date(ms); return deux(d.getHours()) + ":" + deux(d.getMinutes()); }
  function depuis(ms) {
    var d = new Date(ms), n = new Date(), hier = new Date(n.getTime() - 86400000);
    if (d.toDateString() === n.toDateString()) return "depuis " + heure(ms);
    return d.toDateString() === hier.toDateString() ? "depuis hier" : "depuis " + A.duree(Date.now() - ms);
  }
  function tete(parent, nom, detail, point) {
    var c = el("div", "adm-et", parent); el("i", point || "", c); el("b", "", c, nom); el("small", "", c, detail);
  }
  function dessiner(e) {
    corps.textContent = "";
    var n = e.points.length;
    sous.textContent = n ? n + (n > 1 ? " points à voir" : " point à voir") : "Aucun point à voir";
    var g = el("div", "adm-g4", corps);
    tete(g, "Igor", e.version + " · depuis " + A.duree(e.en_service_ms));
    tete(g, "Home Assistant", e.ha, e.ha === "connecté" ? "" : "att");
    tete(g, "Modèle local", e.modele, e.modele === "prêt" ? "" : e.modele === "sans réponse" ? "att" : "non");
    tete(g, "Cartes", e.cartes ? e.cartes.join(", ") || "aucune clé" : "indisponibles", e.cartes && e.cartes.length ? "" : "att");
    var du = el("div", "adm-du", corps), gauche = el("div", "", du), droite = el("div", "", du);
    var c = A.carte(gauche, "Appareils", e.appareils.length);
    e.appareils.forEach(function (d) { A.ligne(c, icone(d), d.nom, d.etat === "pending" ? "en attente de confirmation" : vu(d.vu), d.etat === "pending" ? "Confirmer" : "Gérer", "/site/appareils"); });
    if (!e.appareils.length) el("div", "adm-vide", c, "Aucun appareil");
    var plus = el("a", "adm-b fort adm-pleine", c, "+ Ajouter un appareil"); plus.href = "/site/appareils#ajouter";
    if (n) {
      c = A.carte(droite, "À voir");
      e.points.forEach(function (p) { A.ligne(c, /^Clé /.test(p.titre) ? "cles" : "attention", p.titre, p.detail + (p.depuis ? " " + depuis(p.depuis) : ""), p.action, p.lien); });
    }
    c = A.carte(droite, "Mises à jour");
    var i = e.maj.igor, m = e.maj.maison;
    A.ligne(c, "maj", "Igor", !i ? "à faire sur la machine" : i.a_jour ? "à jour" : i.disponible ? i.disponible + " disponible" : "état inconnu", i && i.a_jour ? "Vérifier" : "Voir", "/site/maj");
    A.ligne(c, "maison", "Home Assistant", m == null ? "état inconnu" : m ? m + (m > 1 ? " disponibles" : " disponible") : "à jour", m ? "Voir" : "Vérifier", "/site/maj");
    c = A.carte(droite, "Journaux");
    var j = el("div", "adm-jo", c);
    e.journaux.forEach(function (l) { el("time", "", j, heure(l.a)); el("span", l.niveau === "info" ? "" : l.niveau, j, l.texte); });
  }
  function charger() { return A.api("GET", "/etat").then(dessiner, function (e) { sous.textContent = e.message; }); }
  charger();
  // Les clés sont essayées en arrière-plan : une seconde lecture, peu après, montre leur résultat.
  setTimeout(charger, 12000);
  setInterval(function () { if (!document.hidden) charger(); }, 60000);
})();
