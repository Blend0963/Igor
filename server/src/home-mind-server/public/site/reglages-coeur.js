/*
 * « Réglages d'Igor », le cœur (public/site/reglages.html) : les réglages du magasin du cœur
 * (site/reglages-coeur-routes.ts). Les valeurs ordinaires se lisent et se changent ; les clés
 * s'écrivent seulement (« réglée » / « vide »), jamais relues. Rien de ce fichier ne garde une clé.
 */
(function () {
  "use strict";
  var API = "/site/api/reglages/coeur", $ = function (id) { return document.getElementById(id); };
  var FAMILLES = ["Igor", "Modèles", "Voix", "Maison", "La maison qui écoute", "Résumé du matin", "Coûts", "Igor Code", "Reconnaissance musicale", "Agenda", "Mode dégradé des appareils", "Son de la maison", "Mises à jour des conteneurs", "Musique et navigateur du mur", "Sources", "Journal"];
  var etat = null;
  function el(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function btn(text, cls, parent) { var b = el("button", cls, parent, text); b.type = "button"; return b; }
  function say(text) { $("coeur-msg").textContent = text || ""; }
  function why(r) {
    return r.json().catch(function () { return {}; }).then(function (b) {
      var e = new Error(r.status === 403 ? "Ces réglages sont réservés au propriétaire d'Igor." : r.status === 413 ? "Texte trop long." : r.status === 503 ? "Les réglages du cœur sont indisponibles." : "La demande a échoué.");
      e.status = r.status; e.body = b; throw e;
    });
  }
  function ask(method, path, body) {
    var o = { method: method, credentials: "same-origin", headers: {} };
    if (method !== "GET") o.headers["X-Igor-Site"] = "1";
    if (body !== undefined) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(API + path, o).then(function (r) { return r.ok ? r.json() : why(r); });
  }
  function quand(ms) {
    var d = new Date(ms);
    return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  }

  // Un champ : sa valeur lue dans le formulaire (null = revenir au défaut).
  function champ(def, parent) {
    var court = ["nombre", "heure", "choix", "interrupteur"].indexOf(def.type) >= 0;
    var f = el("div", "f" + (court ? " court" : ""), parent);
    var id = "r-" + def.cle;
    var label = el("label", "", f, def.titre); label.htmlFor = id;
    if (def.redemarrage) el("span", "tag small", label, "au redémarrage");
    if (def.aide) el("div", "m", f, def.aide);
    var v = Object.prototype.hasOwnProperty.call(etat.valeurs, def.cle) ? etat.valeurs[def.cle] : undefined;
    var dflt = Array.isArray(def.defaut) ? def.defaut.join("\n") : def.defaut === "" || def.defaut == null ? "" : String(def.defaut);
    var input, read;
    if (def.type === "long" || def.type === "liste") {
      input = el("textarea", "", f);
      input.value = v === undefined ? "" : Array.isArray(v) ? v.join("\n") : String(v);
      input.placeholder = def.type === "liste" ? "Une ligne par élément" : def.cle === "tarifs" ? "Vide : les tarifs livrés avec Igor" : "Vide : le texte d'origine";
      if (def.type === "long") input.maxLength = 8000;
      read = def.type === "liste"
        ? function () { var a = input.value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean); return a.length ? a : null; }
        : function () { return input.value.trim() ? input.value : null; };
      if (def.type === "long" && def.cle !== "tarifs") {
        var orig = btn("Texte d'origine", "", el("div", "foot", f));
        orig.addEventListener("click", function () { input.value = ""; });
      }
    } else if (def.type === "choix" || def.type === "interrupteur") {
      input = el("select", "", f);
      var opts = def.type === "choix" ? def.choix.map(function (c) { return [c, c]; }) : [["oui", "Oui"], ["non", "Non"]];
      var dfltText = def.type === "interrupteur" ? (def.defaut ? "Oui" : "Non") : dflt;
      el("option", "", input, "Par défaut" + (dfltText ? " (" + dfltText + ")" : "")).value = "";
      opts.forEach(function (o) { el("option", "", input, o[1]).value = o[0]; });
      input.value = v === undefined ? "" : def.type === "interrupteur" ? (v ? "oui" : "non") : String(v);
      read = function () { return input.value === "" ? null : def.type === "interrupteur" ? input.value === "oui" : input.value; };
    } else {
      input = el("input", "", f);
      input.type = def.type === "nombre" ? "number" : "text";
      if (def.type === "nombre") input.step = "any";
      input.spellcheck = false; input.setAttribute("autocapitalize", "off");
      input.value = v === undefined ? "" : String(v);
      input.placeholder = def.type === "heure" ? "HH:MM" + (dflt ? " (" + dflt + ")" : "") : dflt ? "Par défaut : " + dflt : "";
      read = function () {
        var t = input.value.trim();
        if (!t) return null;
        if (def.type === "nombre") { var n = Number(t.replace(",", ".")); return isFinite(n) ? n : t; }
        return t;
      };
    }
    input.id = id;
    var err = el("div", "err", f);
    return { def: def, read: read, err: err, avant: v === undefined ? null : v };
  }

  function famille(nom, defs, parent) {
    el("h2", "", parent, nom);
    var c = el("div", "c", parent);
    var champs = defs.map(function (d) { return champ(d, c); });
    var foot = el("div", "foot", c), done = el("span", "ok", foot), save = btn("Enregistrer", "go", foot);
    save.addEventListener("click", function () {
      var changes = {}, n = 0;
      champs.forEach(function (x) {
        x.err.textContent = "";
        var now = x.read();
        if (JSON.stringify(now) !== JSON.stringify(x.avant)) { changes[x.def.cle] = now; n++; }
      });
      if (!n) { done.textContent = "Rien n'a changé."; return; }
      save.disabled = true; done.textContent = "";
      ask("PUT", "", changes).then(function () { say(""); return load(); })
        .catch(function (e) {
          var erreurs = e.body && e.body.erreurs;
          if (e.status === 400 && erreurs) {
            champs.forEach(function (x) { if (erreurs[x.def.cle]) x.err.textContent = "Refusé : " + erreurs[x.def.cle] + "."; });
            done.textContent = "Rien n'a été enregistré.";
          } else say(e.message);
        })
        .then(function () { save.disabled = false; });
    });
    return done;
  }

  function secretRow(s, parent) {
    var set = etat.secrets[s.cle] === "reglee";
    var c = el("div", "c", parent), top = el("div", "row", c), left = el("div", "grow", top);
    el("div", "n", left, s.titre);
    if (s.aide) el("div", "m", left, s.aide);
    el("span", "tag" + (set ? " ok" : ""), top, set ? "réglée" : "pas réglée");
    var replace = btn("Remplacer", "", top), clear = btn("Effacer", "no", top);
    clear.disabled = !set;
    var edit = el("div", "edit", c), line = el("div", "row", edit), err = el("div", "err", edit);
    edit.hidden = true;
    var input = el("input", "", line);
    input.type = "password"; input.autocomplete = "new-password"; input.maxLength = 4096; input.spellcheck = false;
    input.setAttribute("autocapitalize", "off"); input.setAttribute("aria-label", "Nouvelle valeur : " + s.titre);
    input.placeholder = "Nouvelle valeur";
    var save = btn("Enregistrer", "go", line), cancel = btn("Annuler", "", line);
    function close() { input.value = ""; err.textContent = ""; edit.hidden = true; }
    replace.addEventListener("click", function () { edit.hidden = false; input.focus(); });
    cancel.addEventListener("click", close);
    function go() {
      var v = input.value;
      if (!v.trim()) { err.textContent = "Saisissez la nouvelle valeur (pour retirer la clé : « Effacer »)."; return; }
      save.disabled = true;
      ask("PUT", "/secrets/" + encodeURIComponent(s.cle), { valeur: v }).then(function () { close(); return load(); })
        .catch(function (e) { err.textContent = e.body && e.body.erreur ? "Refusé : " + e.body.erreur + "." : e.message; })
        .then(function () { save.disabled = false; });
      // La valeur ne reste pas dans la page plus que nécessaire.
      input.value = ""; v = "";
    }
    save.addEventListener("click", go);
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); if (e.key === "Escape") close(); });
    clear.addEventListener("click", function () {
      var suite = s.aChaud ? "Le site cesse tout de suite de la donner, sans redémarrage ; une copie déjà reçue par un appareil reste utilisable tant que la clé n'est pas révoquée chez son fournisseur." : "Ce qui s'en sert s'arrêtera au prochain redémarrage.";
      if (!window.confirm("Effacer la clé « " + s.titre + " » ? " + suite)) return;
      clear.disabled = true;
      ask("DELETE", "/secrets/" + encodeURIComponent(s.cle)).then(function () { return load(); })
        .catch(function (e) { err.textContent = e.body && e.body.erreur ? "Refusé : " + e.body.erreur + "." : e.message; edit.hidden = false; clear.disabled = false; });
    });
  }

  function banner() {
    var b = $("coeur-banner"); b.textContent = "";
    if (!etat.redemarrageAttendu) return;
    var c = el("div", "c banner", b), row = el("div", "row", c), left = el("div", "grow", row);
    el("div", "n", left, "Redémarrage attendu");
    el("div", "m", left, "Certains changements ne prendront effet qu'au redémarrage d'Igor (une demi-minute sans réponse).");
    var go = btn("Redémarrer Igor", "go", row);
    go.addEventListener("click", function () {
      if (!window.confirm("Redémarrer Igor maintenant ?")) return;
      go.disabled = true;
      ask("POST", "/redemarrer").then(function () {
        left.lastChild.textContent = "Igor redémarre… la page se recharge seule.";
        setTimeout(function () { load(); }, 15000);
      }).catch(function (e) { say(e.message); go.disabled = false; });
    });
  }

  function history() {
    var h = $("coeur-hist"); h.textContent = "";
    if (!etat.historique.length) { el("div", "m", h, "Aucun changement noté."); return; }
    var titres = {};
    etat.schema.forEach(function (d) { titres[d.cle] = d.titre; });
    etat.historique.forEach(function (e, i) {
      var row = el("div", "hist", h);
      el("span", "when", row, quand(e.a));
      var mid = el("div", "grow", row);
      el("div", "", mid, e.cles.map(function (k) { return titres[k] || k; }).join(", ") || "—");
      el("div", "m", mid, "par " + e.par);
      var back = btn("Revenir à avant", "", row);
      back.addEventListener("click", function () {
        if (!window.confirm("Remettre les réglages comme avant ce changement (et les suivants) ? Les clés ne changent pas.")) return;
        back.disabled = true;
        ask("POST", "/revenir", { index: i }).then(function () { return load(); })
          .catch(function (err) { say(err.body && err.body.erreurs ? "Refusé : " + Object.keys(err.body.erreurs).map(function (k) { return err.body.erreurs[k]; }).join(" ; ") + "." : err.message); back.disabled = false; });
      });
    });
  }

  // Le lien avec Home Assistant (contrat K1) : un code d'appairage à usage unique, 10 minutes,
  // à saisir dans l'intégration Igor de Home Assistant. Le jeton de Home Assistant n'est jamais montré ici.
  function liaison() {
    var box = $("coeur-ha"); box.textContent = "";
    var row = el("div", "row", box), left = el("div", "grow", row), code = el("div", "", box), err = el("div", "err", box);
    var titre = el("div", "n", left, "…"), info = el("div", "m", left, "");
    var donner = btn("Obtenir un code d'appairage", "go", row), delier = btn("Délier", "no", row);
    delier.hidden = true;
    function lire() {
      return fetch("/site/api/reglages/ha", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : why(r); }).then(function (s) {
        titre.textContent = s.lie ? "Home Assistant est lié" : "Home Assistant n'est pas lié";
        info.textContent = s.lie ? "Lié le " + quand(s.lieA) + (s.vuA ? " · dernière demande " + quand(s.vuA) : "") + ". Un nouveau code remplace ce lien." :
          "Obtenez un code, puis dans Home Assistant : Paramètres → Appareils et services → Igor → Reconfigurer, et saisissez-le.";
        delier.hidden = !s.lie;
      }).catch(function (e) { titre.textContent = "Home Assistant"; info.textContent = e.status === 403 ? "Réservé au propriétaire d'Igor." : e.message; donner.disabled = e.status === 403; });
    }
    function poste(method, path) {
      return fetch("/site/api/reglages/ha" + path, { method: method, credentials: "same-origin", headers: { "X-Igor-Site": "1" } }).then(function (r) { return r.ok ? r.json() : why(r); });
    }
    donner.addEventListener("click", function () {
      donner.disabled = true; err.textContent = "";
      poste("POST", "/code").then(function (c) {
        code.textContent = "";
        el("div", "n", code, "Code : " + c.code);
        el("div", "m", code, "À saisir dans Home Assistant avant " + quand(c.expire) + ". Il ne sert qu'une fois.");
        return lire();
      }).catch(function (e) { err.textContent = e.message; }).then(function () { donner.disabled = false; });
    });
    delier.addEventListener("click", function () {
      if (!window.confirm("Délier Home Assistant ? Assist et la voix ne passeront plus par Igor jusqu'au prochain appairage.")) return;
      delier.disabled = true;
      poste("DELETE", "").then(function () { code.textContent = ""; return lire(); }).catch(function (e) { err.textContent = e.message; }).then(function () { delier.disabled = false; });
    });
    lire();
  }

  function draw() {
    $("coeur").hidden = false;
    banner();
    liaison();
    var list = $("coeur-list"); list.textContent = "";
    var noms = FAMILLES.concat(etat.schema.map(function (d) { return d.famille; }).filter(function (f, i, a) { return FAMILLES.indexOf(f) < 0 && a.indexOf(f) === i; }));
    noms.forEach(function (nom) {
      var defs = etat.schema.filter(function (d) { return d.famille === nom; });
      if (defs.length) famille(nom, defs, list);
    });
    var sec = $("coeur-secrets"); sec.textContent = "";
    (etat.secretsSchema || []).forEach(function (s) { secretRow(s, sec); });
    history();
  }

  function load() {
    return ask("GET", "").then(function (b) { etat = b; draw(); })
      .catch(function (e) {
        // Sans le droit, la section du cœur reste cachée : les clés des services restent là.
        if (e.status === 403) { $("coeur").hidden = true; return; }
        $("coeur").hidden = false; say(e.message);
      });
  }
  load();
})();
