/*
 * La page « Mémoire » du site (croquis 71, contrat K4) : ce qu'Igor sait du propriétaire, d'où
 * chaque fait vient, corriger, effacer (avec le message d'origine), rendre un oublié, tout effacer
 * en deux étapes. Routes : /site/api/memoire (site/memoire-routes.ts).
 */
(function () {
  "use strict";
  var C = window.Coeur, el = C.el, ico = C.ico, bouton = C.bouton;
  var CAT = [
    ["identity", "Identité", "account-outline"], ["preference", "Préférence", "heart-outline"], ["baseline", "Repère", "gauge"],
    ["device", "Appareil", "lightbulb-outline"], ["pattern", "Habitude", "repeat"], ["correction", "Correction", "undo-variant"],
  ];
  var CAT_DE = {}; CAT.forEach(function (c) { CAT_DE[c[0]] = c; });
  var PORTES = [
    ["site", "Fil du site", "forum-outline"], ["voix", "Voix de la maison", "microphone-outline"], ["telephone", "Téléphone", "cellphone"],
    ["autoradio", "Autoradio", "car"], ["pc", "PC", "laptop"], ["main", "Ajouté à la main", "pencil-outline"], ["assist", "Home Assistant", "home-outline"],
  ];
  var PORTE_DE = {}; PORTES.forEach(function (p) { PORTE_DE[p[0]] = p; });
  var PAR_CATEGORIE = 6;

  var c = C.cadre("memoire", "Mémoire");
  var etat = { donnees: null, filtre: "tous", q: "", ouvert: null, deplie: {} };

  /** La porte d'un fait, pour le tri : « à la main » passe avant la porte d'où il a été ajouté. */
  function porteDe(f) { return !f.origine ? null : f.origine.main ? "main" : f.origine.porte; }

  function charger() {
    return C.api("GET", "/memoire").then(function (d) { etat.donnees = d; dessiner(); }, function (e) { C.echec(c, e); });
  }

  function dessiner() {
    var d = etat.donnees, faits = d.faits;
    dessinerCote(d);
    C.vider(c.chips); C.vider(c.actions);
    c.titre.textContent = "Ce qu'Igor sait de vous";
    C.chip(c.chips, !faits.length ? "aucun fait" : C.nombre(faits.length) + (faits.length > 1 ? " faits" : " fait"), "", "forum-outline");
    C.chip(c.chips, d.apprentissage === "auto" ? "Apprend aussi de lui-même" : "Apprend seulement à votre demande", "", "information-outline")
      .title = "Se règle dans « Réglages d'Igor »";
    if (d.filsSeuls > 0) C.chip(c.chips, C.nombre(d.filsSeuls) + " dans des fils seuls", "", "lock-outline").title = "Les faits des fils à mémoire séparée restent dans leur fil.";

    C.vider(c.contenu);
    if (etat.filtre === "oublies") return dessinerOublies(d.oublies);
    if (!faits.length) return dessinerVide();
    var outil = el("div", "outil", c.contenu);
    var champ = el("label", "champ", outil);
    ico("magnify", 18, champ);
    var q = el("input", "", champ);
    q.type = "search"; q.placeholder = "Chercher dans ce qu'Igor sait de vous…"; q.value = etat.q; q.setAttribute("aria-label", "Chercher un fait");
    var compte = el("span", "compte num", champ);
    bouton("Ajouter un fait", "go", outil, "plus", ajouter);
    var ex = el("a", "", outil); ex.href = "/site/api/memoire/export"; ex.setAttribute("download", ""); ex.title = "Exporter (JSON)"; ex.setAttribute("aria-label", "Exporter");
    var exb = bouton("", "ib", ex, "download-outline"); exb.tabIndex = -1;
    var liste = el("div", "", c.contenu);
    q.addEventListener("input", function () { etat.q = q.value; dessinerListe(liste, compte); });
    dessinerListe(liste, compte);
    if (etat.q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  }

  function dessinerCote(d) {
    C.vider(c.tri); C.vider(c.pied);
    var faits = d.faits;
    var choisir = function (f) { return function () { etat.filtre = f; etat.deplie = {}; fermerPanneau(); dessiner(); }; };
    C.filtre(c.tri, "Tous les faits", "forum-outline", faits.length, etat.filtre === "tous", choisir("tous"));
    C.section(c.tri, "Par catégorie");
    CAT.forEach(function (k) {
      var n = faits.filter(function (f) { return f.categorie === k[0]; }).length;
      C.filtre(c.tri, k[1], k[2], n, etat.filtre === "cat:" + k[0], choisir("cat:" + k[0]));
    });
    if (faits.some(porteDe)) C.section(c.tri, "Par porte d'entrée");
    PORTES.forEach(function (p) {
      var n = faits.filter(function (f) { return porteDe(f) === p[0]; }).length;
      if (n) C.filtre(c.tri, p[1], p[2], n, etat.filtre === "porte:" + p[0], choisir("porte:" + p[0]));
    });
    if (d.oublies.length) {
      C.section(c.tri, "Oubliés");
      C.filtre(c.tri, "Oubliés · 30 jours", "restore", d.oublies.length, etat.filtre === "oublies", choisir("oublies"));
    }
    if (faits.length) bouton("Tout effacer…", "lien no", c.pied, "delete-sweep-outline", toutEffacer);
    el("div", "who", c.pied, "Vous · propriétaire");
  }

  function visibles() {
    var f = etat.filtre;
    return etat.donnees.faits.filter(function (x) {
      if (f.indexOf("cat:") === 0 && x.categorie !== f.slice(4)) return false;
      if (f.indexOf("porte:") === 0 && porteDe(x) !== f.slice(6)) return false;
      return !etat.q || C.plie(x.texte).indexOf(C.plie(etat.q.trim())) >= 0;
    });
  }

  function dessinerListe(liste, compte) {
    C.vider(liste);
    var v = visibles(), q = etat.q.trim();
    compte.textContent = q ? v.length + (v.length > 1 ? " faits" : " fait") : "";
    if (!v.length) { el("div", "vide", liste, q ? "Aucun fait ne contient « " + q + " »." : "Aucun fait ici."); return; }
    CAT.forEach(function (k) {
      var groupe = v.filter(function (f) { return f.categorie === k[0]; });
      if (!groupe.length) return;
      var s = C.section(liste, k[1] + " · " + groupe.length, k[2]);
      var tout = q || etat.deplie[k[0]] || groupe.length <= PAR_CATEGORIE + 1;
      if (!tout) {
        var plus = el("button", "more lien", s, "voir les " + groupe.length); plus.type = "button";
        plus.style.background = "none"; plus.style.minHeight = "0"; plus.style.padding = "0"; plus.style.fontSize = "12px"; plus.style.color = "var(--dim)";
        plus.addEventListener("click", function () { etat.deplie[k[0]] = true; dessinerListe(liste, compte); });
      }
      (tout ? groupe : groupe.slice(0, PAR_CATEGORIE)).forEach(function (f) { ligne(liste, f, q); });
    });
  }

  function origineCourte(parent, f) {
    var o = f.origine, p = PORTE_DE[porteDe(f)];
    if (o && o.corrige) el("span", "amb", parent, "corrigé par vous ·");
    if (p) { ico(p[2], 13, parent); el("span", "", parent, p[1]); } else el("span", "", parent, "origine inconnue");
    el("span", "", parent, "· " + C.jourCourt(f.cree));
    if (f.utilise) el("span", "", parent, "· utilisé " + C.nombre(f.utilise) + " fois");
  }

  function ligne(parent, f, q) {
    var l = el("div", "ligne" + (etat.ouvert === f.id ? " on" : ""), parent);
    l.tabIndex = 0; l.dataset.id = f.id;
    var m = el("div", "m", l);
    C.surligne(el("div", "t", m), f.texte, q);
    origineCourte(el("div", "s", m), f);
    var fx = el("div", "fx", l);
    bouton("", "ib", fx, "pencil-outline", function (e) { e.stopPropagation(); ouvrir(f, true); }).setAttribute("aria-label", "Corriger");
    bouton("", "ib", fx, "delete-outline", function (e) { e.stopPropagation(); effacer(f); }).setAttribute("aria-label", "Effacer");
    l.addEventListener("click", function () { ouvrir(f); });
    l.addEventListener("keydown", function (e) { if (e.key === "Enter") ouvrir(f); });
  }

  function fermerPanneau() { etat.ouvert = null; c.panneau.hidden = true; C.vider(c.panneau); }

  function ouvrir(f, corriger) {
    etat.ouvert = f.id;
    document.querySelectorAll(".ligne").forEach(function (n) { n.classList.toggle("on", n.dataset.id === f.id); });
    var p = C.vider(c.panneau); p.hidden = false;
    var ph = el("div", "ph", p), k = CAT_DE[f.categorie] || ["", f.categorie, "information-outline"];
    C.chip(ph, k[1], "", k[2]);
    bouton("", "ib", ph, "close", function () { fermerPanneau(); dessiner(); }).setAttribute("aria-label", "Fermer");
    if (corriger) return formulaire(p, f);
    el("h3", "", p, f.texte);
    el("div", "etiq", p, "D'où il vient");
    var kv = el("div", "kv", p), o = f.origine, porte = PORTE_DE[porteDe(f)];
    el("span", "", kv, "Porte");
    var pv = el("span", "", kv); if (porte) { ico(porte[2], 14, pv); pv.appendChild(document.createTextNode(" " + porte[1])); } else pv.textContent = "inconnue";
    if (o && o.filId) {
      el("span", "", kv, "Fil");
      var a = el("a", "", kv, "ouvrir le fil"); a.href = "/site/fils?fil=" + encodeURIComponent(o.filId);
    }
    el("span", "", kv, "Quand"); el("span", "", kv, C.dateLongue(f.cree));
    el("span", "", kv, "Comment");
    el("span", "", kv, !o ? "—" : o.main ? "Ajouté par vous" : o.demande ? "À votre demande" : "Deviné par Igor");
    if (o && o.phrase) el("div", "quote", p, "« " + o.phrase + " »");
    el("div", "etiq", p, "Depuis");
    var kv2 = el("div", "kv", p);
    el("span", "", kv2, "Utilisé"); el("span", "", kv2, f.utilise ? C.nombre(f.utilise) + " fois" + (f.vu > f.cree ? " · dernière fois " + C.quand(f.vu) : "") : "pas encore");
    if (o && o.corrige) { el("span", "", kv2, "Corrigé"); el("span", "amb", kv2, "par vous"); }
    var b = el("div", "btns", p);
    bouton("Corriger", "go", b, "pencil-outline", function () { ouvrir(f, true); });
    bouton("Effacer", "no", b, "delete-outline", function () { effacer(f); });
  }

  function choixCategorie(parent, valeur) {
    var s = el("select", "", parent);
    s.setAttribute("aria-label", "Catégorie");
    CAT.forEach(function (k) { var o = el("option", "", s, k[1]); o.value = k[0]; if (k[0] === valeur) o.selected = true; });
    return s;
  }

  function formulaire(p, f) {
    el("h3", "", p, "Corriger le fait");
    el("div", "etiq", p, "Le fait");
    var t = el("textarea", "", p); t.rows = 4; t.maxLength = 500; t.value = f.texte; t.setAttribute("aria-label", "Le fait");
    el("div", "etiq", p, "Catégorie");
    var s = choixCategorie(p, f.categorie);
    el("div", "note", p, "L'origine est gardée ; le fait sera marqué « corrigé par vous ».");
    var err = el("div", "erreur", p);
    var b = el("div", "btns", p); b.style.justifyContent = "flex-end";
    bouton("Annuler", "", b, null, function () { ouvrir(f); });
    var ok = bouton("Enregistrer", "go", b, null, function () {
      ok.disabled = true; err.textContent = "";
      C.api("PATCH", "/memoire/" + encodeURIComponent(f.id), { texte: t.value, categorie: s.value }).then(function (r) {
        C.toast("Fait corrigé.");
        return charger().then(function () {
          var n = etat.donnees.faits.filter(function (x) { return x.id === r.id; })[0];
          if (n) ouvrir(n); else fermerPanneau();
        });
      }, function (e) { ok.disabled = false; err.textContent = e.message; });
    });
    t.focus();
  }

  function effacer(f) {
    C.dialogue(function (d, fermer) {
      el("h3", "", d, "Effacer ce fait ?");
      el("div", "quote", d, f.texte);
      el("p", "", d, "Igor l'oublie. Vous pourrez encore le rendre pendant 30 jours (« Oubliés »).");
      var avecMessage = f.origine && !f.origine.main;
      var cb;
      if (avecMessage) {
        var lab = el("label", "coche", d); cb = el("input", "", lab); cb.type = "checkbox"; cb.checked = true;
        el("span", "", lab, "Effacer aussi le message d'origine (la phrase dite à Igor, dans son fil)");
      }
      var err = el("div", "erreur", d);
      var pied = el("div", "dfoot", d);
      bouton("Garder", "", pied, null, fermer);
      var go = bouton("Effacer", "red", pied, null, function () {
        go.disabled = true;
        var avec = cb && cb.checked ? "?message=1" : "";
        C.api("DELETE", "/memoire/" + encodeURIComponent(f.id) + avec).then(function (r) {
          fermer(); fermerPanneau();
          C.toast(r.messageEfface ? "Fait effacé, et son message d'origine." : "Fait effacé.");
          charger();
        }, function (e) { go.disabled = false; err.textContent = e.message; });
      });
    });
  }

  function ajouter() {
    C.dialogue(function (d, fermer) {
      el("h3", "", d, "Ajouter un fait");
      el("p", "", d, "Ce qu'Igor doit savoir de vous. Vous pouvez aussi le lui dire : « retiens que… ».");
      var t = el("textarea", "", d); t.rows = 3; t.maxLength = 500; t.placeholder = "Par exemple : je préfère 19 °C dans la chambre la nuit."; t.setAttribute("aria-label", "Le fait");
      el("label", "l", d, "Catégorie");
      var s = choixCategorie(d, "preference");
      var err = el("div", "erreur", d);
      var pied = el("div", "dfoot", d);
      bouton("Annuler", "", pied, null, fermer);
      var go = bouton("Ajouter", "go", pied, null, function () {
        go.disabled = true; err.textContent = "";
        C.api("POST", "/memoire", { texte: t.value, categorie: s.value }).then(function () {
          fermer(); C.toast("Fait ajouté."); charger();
        }, function (e) { go.disabled = false; err.textContent = e.status === 409 ? "Igor le sait déjà." : e.message; });
      });
    });
  }

  function dessinerOublies(oublies) {
    el("p", "dim", c.contenu, "Ce qu'Igor a oublié ces 30 derniers jours, effacé par vous ou par le nettoyage automatique. Rendre un fait le remet dans sa mémoire.");
    if (!oublies.length) { el("div", "vide", c.contenu, "Rien d'oublié ces 30 derniers jours."); return; }
    oublies.forEach(function (o) {
      var l = el("div", "ligne", c.contenu); l.style.cursor = "default";
      var m = el("div", "m", l);
      el("div", "t", m, o.texte);
      var s = el("div", "s", m);
      ico(o.raison === "nettoyage" ? "delete-sweep-outline" : "delete-outline", 13, s);
      el("span", "", s, (o.raison === "nettoyage" ? "oublié par le nettoyage" : "effacé par vous") + " · " + C.jourCourt(o.oublieA));
      var b = bouton("Rendre", "", l, "restore", function () {
        b.disabled = true;
        C.api("POST", "/memoire/oublies/" + encodeURIComponent(o.id) + "/rendre").then(function () { C.toast("Fait rendu à Igor."); charger(); },
          function (e) { b.disabled = false; C.toast(e.message); });
      });
    });
  }

  function dessinerVide() {
    var v = el("div", "vide", c.contenu);
    C.oeil(40, v);
    el("h3", "", v, "Igor ne sait encore rien de vous");
    el("div", "", v, etat.donnees.apprentissage === "auto"
      ? "Il retiendra ce qui compte au fil de vos conversations, ou ce que vous lui demandez de retenir."
      : "Il retient seulement ce que vous lui demandez : « retiens que… ».");
    var b = el("div", "", v); b.style.marginTop = "18px";
    bouton("Ajouter un fait", "go", b, "plus", ajouter);
  }

  /* ---- tout effacer : deux étapes, le mot EFFACER ---- */
  function toutEffacer() {
    C.dialogue(function (d, fermer) {
      el("h3", "", d, "Tout effacer ?");
      var n = etat.donnees.faits.length;
      el("p", "", d, "Igor oubliera les " + C.nombre(n) + " faits qu'il sait de vous. Ils ne pourront pas être rendus. Les messages des fils restent.");
      var err = el("div", "erreur", d);
      var pied = el("div", "dfoot", d); pied.style.justifyContent = "space-between";
      var ex = el("a", "", pied); ex.href = "/site/api/memoire/export"; ex.setAttribute("download", "");
      var exb = bouton("Exporter d'abord", "", ex, "download-outline"); exb.tabIndex = -1;
      var droite = el("span", "", pied); droite.style.display = "flex"; droite.style.gap = "8px";
      bouton("Annuler", "", droite, null, fermer);
      var go = bouton("Continuer", "go", droite, null, function () {
        go.disabled = true;
        C.api("POST", "/memoire/effacement").then(function (r) { fermer(); confirmer(r); }, function (e) { go.disabled = false; err.textContent = e.message; });
      });
    });
  }
  function confirmer(r) {
    C.dialogue(function (d, fermer) {
      el("h3", "", d, "Dernière étape");
      el("p", "", d, C.nombre(r.nombre) + " faits seront effacés. Pour confirmer, tapez EFFACER. Cette fenêtre se ferme dans une minute.");
      var i = el("input", "", d); i.autocomplete = "off"; i.spellcheck = false; i.setAttribute("aria-label", "Tapez EFFACER"); i.placeholder = "EFFACER";
      i.setAttribute("autocapitalize", "characters");
      var err = el("div", "erreur", d);
      var pied = el("div", "dfoot", d);
      bouton("Annuler", "", pied, null, fermer);
      var go = bouton("Tout effacer", "red", pied, "delete-sweep-outline", function () {
        go.disabled = true;
        C.api("POST", "/memoire/effacement/confirmer", { jeton: r.jeton, mot: i.value.trim() }).then(function (x) {
          clearTimeout(fin); fermer(); fermerPanneau(); C.toast(C.nombre(x.efface) + " faits effacés."); etat.filtre = "tous"; charger();
        }, function (e) { go.disabled = i.value.trim() !== "EFFACER"; err.textContent = e.message; });
      });
      go.disabled = true;
      i.addEventListener("input", function () { go.disabled = i.value.trim() !== "EFFACER"; });
      var fin = setTimeout(function () { fermer(); C.toast("Délai dépassé : rien n'a été effacé."); }, Math.max(1000, (r.expire || Date.now() + 60000) - Date.now()));
    });
  }

  charger();
})();
