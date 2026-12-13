/*
 * « Réglages d'Igor », le mur (public/site/reglages.html) : les sujets sur lesquels le mur peut proposer, et le
 * compteur du jour (site/reglages-mur-routes.ts), affiché en une phrase (demandes, plafond, coût estimé). Aucune clé, aucune valeur sensible dans ce fichier.
 */
(function () {
  "use strict";
  var API = "/site/api/reglages/mur", $ = function (id) { return document.getElementById(id); };
  var SUJETS = [
    ["depart", "Départs et transports", "Un départ à prendre, un trajet à lancer."],
    ["securite", "Sécurité", "Une alerte, une porte ou une fenêtre restée ouverte."],
    ["chauffage", "Chauffage et énergie", "Une température ou une consommation qui sort de l'ordinaire."],
    ["homelab", "Home lab", "Une machine qui ne répond plus ou qui demande une mise à jour."],
    ["muette", "Entités muettes", "Un appareil devenu indisponible depuis plus d'une demi-heure."]
  ];
  var etat = null;
  function el(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function say(text) { $("mur-msg").textContent = text || ""; }
  function why(r) {
    throw new Error(r.status === 403 ? "Ces réglages sont réservés au propriétaire d'Igor." : r.status === 503 ? "Le mur n'est pas branché : ses réglages sont indisponibles." : "Réglages du mur indisponibles");
  }
  function ask(method, body) {
    var o = { method: method, credentials: "same-origin", headers: {} };
    if (method !== "GET") o.headers["X-Igor-Site"] = "1";
    if (body !== undefined) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(API, o).catch(function () { throw new Error("Réglages du mur indisponibles"); }).then(function (r) { return r.ok ? r.json() : why(r); });
  }
  function courants() { return etat.sujets_coupes.slice(); }
  function draw() {
    var box = $("mur-form"); box.textContent = "";
    var c = el("div", "c", box);
    var boxes = {};
    // Les chiffres du jour (lecture seule) : ce que le mur a demandé à l'IA aujourd'hui, et ce que cela coûte à peu près.
    var j = etat.du_jour;
    if (j && typeof j.aujourdhui === "number" && typeof j.plafond === "number" && typeof j.estimation_centimes === "number") {
      var cts = String(j.estimation_centimes).replace(".", ",");
      el("div", "m compteur-jour", c, "Demandes à l'IA aujourd'hui : " + j.aujourdhui + " sur " + j.plafond + " autorisées, coût estimé ≈ " + cts + " centime" + (j.estimation_centimes >= 2 ? "s" : "") + ".");
    }
    el("div", "m", c, "Le mur ne propose jamais rien la nuit (de 22 h à 6 h), ni avec du son. Décochez un sujet pour qu'il se taise.");
    SUJETS.forEach(function (s) {
      var f = el("div", "f", c), l = el("label", "", f);
      var cb = el("input", "", l); cb.type = "checkbox"; cb.id = "mur-" + s[0];
      cb.checked = etat.sujets_coupes.indexOf(s[0]) < 0;
      cb.style.cssText = "width:22px;min-width:22px;min-height:22px;vertical-align:-4px;margin-right:10px";
      l.appendChild(document.createTextNode(s[1]));
      l.htmlFor = cb.id;
      el("div", "m", f, s[2]);
      var fin = etat.silences && etat.silences[s[0]];
      if (typeof fin === "number") {
        var ligne = el("div", "row", f);
        el("span", "tag wait", ligne, "En silence jusqu'au " + new Date(fin).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) + " " + new Date(fin).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }));
        var re = el("button", "", ligne, "Réactiver"); re.type = "button";
        re.addEventListener("click", function () {
          re.disabled = true; say("");
          ask("PUT", { sujets_coupes: courants(), compteur: etat.compteur, reactiver: [s[0]] })
            .then(function (r) { etat = r; draw(); })
            .catch(function (e) { say(e.message); re.disabled = false; });
        });
      }
      boxes[s[0]] = cb;
    });
    // 0.90.0 (croquis 134) : le compteur du jour a quitté la barre du mur ; la case qui le montrait n'a plus d'effet
    // et n'est plus proposée (la valeur enregistrée est gardée telle quelle).
    var foot = el("div", "foot", c);
    var ok = el("span", "ok", foot);
    var save = el("button", "go", foot, "Enregistrer"); save.type = "button";
    save.addEventListener("click", function () {
      save.disabled = true; ok.textContent = ""; say("");
      ask("PUT", {
        sujets_coupes: SUJETS.map(function (s) { return s[0]; }).filter(function (k) { return !boxes[k].checked; }),
        compteur: etat.compteur
      }).then(function (r) { etat = r; draw(); $("mur-form").querySelector(".ok").textContent = "Enregistré."; })
        .catch(function (e) { say(e.message); save.disabled = false; });
    });
  }
  ask("GET").then(function (r) { etat = r; $("mur").hidden = false; draw(); })
    .catch(function (e) { $("mur").hidden = false; say(e && e.message ? e.message : "Réglages du mur indisponibles"); });
})();
