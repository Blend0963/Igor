/*
 * « Réglages d'Igor », les Modèles d'IA (public/site/reglages.html ; routes site/modeles-ia-routes.ts) :
 * en haut, Tout local / Sur mesure / Tout en ligne ; dessous, un rôle par ligne (Local / En ligne) ; puis
 * les briques de vm-ia lues sur igor-pilote, avec leur état et un interrupteur. Servi aussi au mur (onglet
 * Réglages). Aucune clé ni adresse dans ce fichier.
 */
(function () {
  "use strict";
  var API = "/site/api/modeles-ia", $ = function (id) { return document.getElementById(id); };
  var MODES = [["local", "Tout local"], ["sur_mesure", "Sur mesure"], ["en_ligne", "Tout en ligne"]];
  var ROLES = [
    ["voix", "Voix", "Tout ce qui est dit à voix haute : oreille, mur, téléphone, autoradio."],
    ["fils", "Fils écrits", "Les conversations écrites."],
    ["code", "Code", "Igor Code : en ligne seulement pour l'instant."],
    ["recherche", "Recherche", "Local : SearXNG d'abord ; en ligne : la recherche de Mistral."]
  ];
  var etat = null, occupe = false;
  function el(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function say(text) { $("modeles-msg").textContent = text || ""; }
  function why(r) {
    throw new Error(r.status === 403 ? "Seul le propriétaire d'Igor peut changer ces réglages." : r.status === 502 ? "vm-ia ne répond pas." : r.status === 503 ? "Le pilote de vm-ia n'est pas réglé (Modèles › Pilote de la machine des modèles)." : r.status === 400 ? "Valeur refusée." : "La demande a échoué.");
  }
  function ask(method, path, body) {
    var o = { method: method, credentials: "same-origin", headers: {} };
    if (method !== "GET") o.headers["X-Igor-Site"] = "1";
    if (body !== undefined) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(API + path, o).catch(function () { throw new Error("Modèles d'IA indisponibles."); }).then(function (r) { return r.ok ? r.json() : why(r); });
  }
  function geste(method, path, body) {
    if (occupe) return;
    occupe = true; say("");
    ask(method, path, body).then(function (j) { etat = j; draw(); }).catch(function (e) { say(e.message); }).then(function () { occupe = false; });
  }
  // Un groupe de boutons dont un seul est choisi (aria-pressed).
  function seg(parent, choix, courant, actif, onPick) {
    var g = el("div", "seg", parent); g.setAttribute("role", "group");
    choix.forEach(function (c) {
      var b = el("button", "", g, c[1]); b.type = "button";
      b.setAttribute("aria-pressed", c[0] === courant ? "true" : "false");
      b.disabled = !actif || c[2] === false;
      b.addEventListener("click", function () { if (c[0] !== courant) onPick(c[0]); });
    });
    return g;
  }
  function etatBrique(b) {
    if (!b.installee) return "non installée";
    var bouts = [b.actif ? "en marche" : "arrêtée", b.repond ? "répond" : "ne répond pas"];
    if (typeof b.ms === "number") bouts.push(b.ms + " ms");
    if (typeof b.carte_mo === "number") bouts.push("carte : " + (b.carte_mo / 1024).toFixed(1).replace(".", ",") + " Go");
    return bouts.join(" · ");
  }
  function draw() {
    var box = $("modeles-form"); box.textContent = "";
    var c = el("div", "c", box);
    el("div", "m", c, "Où tournent les modèles d'Igor : sur les machines de la maison (local) ou en ligne (Mistral).");
    var haut = el("div", "f", c);
    seg(haut, MODES, etat.mode, true, function (m) { geste("PUT", "", { mode: m }); });
    var surMesure = etat.mode === "sur_mesure";
    ROLES.forEach(function (r) {
      var f = el("div", "f row", c);
      var t = el("div", "grow", f); el("div", "n", t, r[1]); el("div", "m", t, r[2]);
      var montre = surMesure ? etat.roles[r[0]] : (etat.effectifs || etat.roles)[r[0]];
      seg(f, [["local", "Local", r[0] !== "code"], ["en_ligne", "En ligne"]], montre, surMesure && r[0] !== "code", function (v) {
        var roles = {}; roles[r[0]] = v; geste("PUT", "", { roles: roles });
      });
    });
    if (!surMesure) el("div", "m", c, "Choisissez « Sur mesure » pour régler chaque rôle.");
    el("h3", "", box, "Les briques de vm-ia");
    var cb = el("div", "c", box);
    if (!etat.pilote) { el("div", "m", cb, "vm-ia ne répond pas."); return; }
    etat.briques.forEach(function (b) {
      var f = el("div", "f row", cb);
      var t = el("div", "grow", f); el("div", "n", t, b.libelle);
      var s = el("div", "m", t, etatBrique(b));
      if (b.installee && !b.repond && b.actif) s.classList.add("err");
      var btn = el("button", b.actif ? "no" : "go", f, b.actif ? "Désactiver" : "Activer"); btn.type = "button";
      btn.disabled = !b.installee;
      btn.addEventListener("click", function () { geste("POST", "/brique/" + encodeURIComponent(b.nom), { actif: !b.actif }); });
    });
  }
  ask("GET", "").then(function (j) { etat = j; $("modeles").hidden = false; draw(); }).catch(function () { /* page sans Modèles d'IA : la section reste cachée */ });
})();
