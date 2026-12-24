/*
 * La page « Rappels » du site (croquis 71, contrat K5) : les rappels et les tâches de la personne et
 * les rappels communs, par moment ; créer, modifier, suspendre, faire sonner pour essayer, supprimer ;
 * où chacun sonne ; la note attachée (`note`, ouverte par la notification). Routes : /site/api/rappels
 * (site/rappels-routes.ts), /site/api/notes pour choisir la note (notes/routes.ts).
 */
(function () {
  "use strict";
  var C = window.Coeur, el = C.el, ico = C.ico, bouton = C.bouton;
  var OU = [["telephone", "Téléphone", "cellphone", "L'application Igor : notification et sonnerie."],
    ["autoradio", "Autoradio", "car", "Si la voiture roule ; sinon, le téléphone."],
    ["maison", "Maison", "home-outline", "Igor le dit dans la maison et Home Assistant l'affiche (propriétaire seulement)."]];
  var OU_DE = {}; OU.forEach(function (o) { OU_DE[o[0]] = o; });
  var LETTRES = ["L", "M", "M", "J", "V", "S", "D"];
  var NOMS_JOURS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
  var JOUR = 86400000;

  var c = C.cadre("rappels", "Rappels");
  var etat = { rappels: [], filtre: "tous", ouvert: null, notes: [] };

  function charger() {
    // Les notes (pour leur titre et pour en choisir une) : sans le droit aux notes, simplement aucune.
    var notes = C.api("GET", "/notes").then(function (d) { etat.notes = d.notes || []; }, function () { etat.notes = []; });
    return C.api("GET", "/rappels").then(function (d) { etat.rappels = d.rappels || []; return notes; }).then(dessiner, function (e) { C.echec(c, e); });
  }
  function noteDe(id) { for (var i = 0; i < etat.notes.length; i++) if (etat.notes[i].id === id) return etat.notes[i]; return null; }
  function titreNote(n) { return n.titre || (n.sorte === "liste" ? "Liste sans titre" : "Note sans titre"); }

  function moment(r) {
    if (r.etat === "passe") return "passes";
    if (r.condition) return "etat";
    if (r.repete) return "recurrents";
    return "avenir";
  }
  var MOMENTS = [["avenir", "À venir", "calendar-month-outline"], ["recurrents", "Récurrents", "repeat"], ["etat", "Quand un état change", "eye-outline"], ["passes", "Passés · 30 jours", "clock-outline"]];

  function dessiner() {
    var rs = etat.rappels;
    C.vider(c.tri); C.vider(c.pied); C.vider(c.chips); C.vider(c.actions);
    var nouveau = c.side.querySelector(".new");
    if (!nouveau) bouton("Nouveau rappel", "go new", c.side, "plus", function () { editer(null); });
    var choisir = function (f) { return function () { etat.filtre = f; dessiner(); }; };
    C.filtre(c.tri, "Tous", "bell-outline", rs.filter(function (r) { return r.etat !== "passe"; }).length, etat.filtre === "tous", choisir("tous"));
    C.section(c.tri, "Par moment");
    MOMENTS.forEach(function (m) {
      C.filtre(c.tri, m[1], m[2], rs.filter(function (r) { return moment(r) === m[0]; }).length, etat.filtre === "m:" + m[0], choisir("m:" + m[0]));
    });
    C.section(c.tri, "Par endroit");
    OU.forEach(function (o) {
      C.filtre(c.tri, o[1], o[2], rs.filter(function (r) { return r.etat !== "passe" && r.ou.indexOf(o[0]) >= 0; }).length, etat.filtre === "ou:" + o[0], choisir("ou:" + o[0]));
    });
    var a = el("div", "", c.pied); ico("bell-outline", 13, a); a.appendChild(document.createTextNode(" un rappel : gratuit"));
    var b = el("div", "", c.pied); ico("eye-outline", 13, b); b.appendChild(document.createTextNode(" une tâche : une requête à chaque fois"));

    c.titre.textContent = "Rappels et tâches";
    var actifs = rs.filter(function (r) { return r.etat === "actif"; }).length, susp = rs.filter(function (r) { return r.etat === "suspendu"; }).length;
    C.chip(c.chips, actifs + (actifs > 1 ? " actifs" : " actif"));
    if (susp) C.chip(c.chips, susp + (susp > 1 ? " suspendus" : " suspendu"), "amb", "pause");

    C.vider(c.contenu);
    var vus = rs.filter(function (r) {
      var f = etat.filtre;
      if (f === "tous") return true;
      if (f.indexOf("m:") === 0) return moment(r) === f.slice(2);
      return r.etat !== "passe" && r.ou.indexOf(f.slice(3)) >= 0;
    });
    if (!rs.length) return vide();
    if (!vus.length) { el("div", "vide", c.contenu, "Rien ici."); return; }
    MOMENTS.forEach(function (m) {
      var g = vus.filter(function (r) { return moment(r) === m[0]; });
      if (!g.length) return;
      C.section(c.contenu, m[1]);
      g.sort(function (x, y) { return m[0] === "passes" ? y.quand - x.quand : x.quand - y.quand; }).forEach(ligne);
    });
    el("div", "note", c.contenu, "Chaque rappel est aussi écrit dans le fil « Rappels et tâches ». Ou dites-le simplement à Igor : « rappelle-moi de sortir les poubelles mardi à 19 h ».");
  }

  function vide() {
    var v = el("div", "vide", c.contenu);
    C.oeil(40, v);
    el("h3", "", v, "Aucun rappel");
    el("div", "", v, "Créez-en un ici, ou dites à Igor : « rappelle-moi d'appeler le plombier demain à 10 h ».");
    var b = el("div", "", v); b.style.marginTop = "18px";
    bouton("Nouveau rappel", "go", b, "plus", function () { editer(null); });
  }

  /** « chaque jour, 07:15 », « chaque mercredi et samedi, 09:00 », « mardi 8 déc., 19:00 ». */
  function description(r) {
    var d = new Date(r.quand);
    if (r.condition) {
      var k = r.condition;
      var op = { equals: "devient", not_equals: "n'est plus", below: "passe sous", above: "passe au-dessus de" }[k.op] || k.op;
      return "quand " + k.entite + " " + op + " " + k.valeur + (k.pendantMin ? " pendant " + k.pendantMin + " min" : "") + (r.quand ? " · jusqu'à " + C.quand(r.quand) : "");
    }
    if (r.etat === "passe") return C.quand(r.passeA || r.quand);
    if (!r.repete) return C.quand(r.quand);
    var h = C.heure(d);
    if (r.repete.tous === "jour") return "chaque jour, " + h;
    if (r.repete.tous === "mois") return "chaque mois, le " + d.getDate() + ", " + h;
    var j = (r.repete.jours || []).slice().sort();
    var noms = j.map(function (n) { return ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"][n - 1]; });
    if (j.join() === "1,2,3,4,5") return "en semaine, " + h;
    return "chaque " + (noms.length > 1 ? noms.slice(0, -1).join(", ") + " et " + noms[noms.length - 1] : noms[0]) + ", " + h;
  }

  function ligne(r) {
    var l = el("div", "ligne" + (etat.ouvert === r.id ? " on" : ""), c.contenu);
    l.tabIndex = 0;
    var i = el("div", "ico" + (r.etat === "suspendu" ? " amb" : ""), l);
    ico(r.etat === "suspendu" ? "pause" : r.sorte === "tache" ? "eye-outline" : "bell-outline", 18, i);
    var m = el("div", "m", l);
    el("div", "t", m, r.texte);
    var s = el("div", "s", m);
    el("span", "", s, description(r));
    if (r.sorte === "tache") el("span", "", s, "· une requête");
    if (r.resume) { el("span", "", s, "·"); ico("lock-outline", 12, s); el("span", "", s, "réglé dans Réglages d'Igor"); }
    if (r.repete && r.etat === "actif" && !r.resume) el("span", "", s, "· prochaine : " + C.quand(r.quand));
    if (r.etat === "suspendu") el("span", "amb", s, r.suspenduJusqua ? "· suspendu jusqu'au " + C.jourCourt(r.suspenduJusqua) : "· suspendu, sans date");
    if (r.etat === "passe") {
      if (r.derniereErreur) el("span", "rouge", s, "· échec : " + r.derniereErreur);
      else { el("span", "ok", s, "· remis"); }
    } else if (r.derniereErreur) el("span", "rouge", s, "· dernière erreur : " + r.derniereErreur);
    if (r.commun) el("span", "", s, r.aMoi ? "· commun" : "· commun, du propriétaire");
    if (r.note) {
      var nn = noteDe(r.note);
      el("span", "", s, "·"); ico("note-text-outline", 12, s);
      var lien = el("a", "", s, nn ? titreNote(nn) : "une note"); lien.href = "/site/notes#" + encodeURIComponent(r.note);
      lien.style.textDecoration = "underline";
      lien.addEventListener("click", function (e) { e.stopPropagation(); });
    }
    var ou = el("div", "ou", l);
    r.ou.forEach(function (k) { var o = OU_DE[k]; if (o) C.chip(ou, o[1], "", o[2]); });
    var mb = bouton("", "ib", l, "dots-horizontal", function (e) { e.stopPropagation(); menuDe(mb, r); });
    mb.setAttribute("aria-label", "Que faire de ce rappel");
    l.addEventListener("click", function () { if (r.etat !== "passe") editer(r); });
    l.addEventListener("keydown", function (e) { if (e.key === "Enter" && r.etat !== "passe") editer(r); });
  }

  function menuDe(ancre, r) {
    var passe = r.etat === "passe";
    C.menu(ancre, [
      !passe ? ["Modifier", "pencil-outline", function () { editer(r); }] : null,
      ["Faire sonner maintenant", "play-outline", function () { essayer(r); }, "", "essai"],
      !passe && r.etat === "suspendu" ? ["Reprendre", "play-outline", function () { reprendre(r); }] : null,
      !passe && r.etat === "actif" ? ["Suspendre…", "pause", function () { suspendre(r); }, "", "1 semaine · jusqu'au… · sans date"] : null,
      !r.resume ? ["Supprimer…", "delete-outline", function () { supprimer(r); }, "no"] : null,
    ]);
  }

  function essayer(r) {
    C.api("POST", "/rappels/" + encodeURIComponent(r.id) + "/essai").then(function (x) {
      var parts = [];
      if (x.telephone) parts.push(x.telephone > 1 ? x.telephone + " téléphones" : "le téléphone");
      if (x.autoradio) parts.push("l'autoradio");
      if (x.maison) parts.push("la maison");
      C.toast(parts.length ? "Essai envoyé : " + parts.join(", ") + "." : "Essai envoyé, mais aucun endroit ne l'a reçu.");
    }, function (e) { C.toast(e.message); });
  }

  function patch(r, corps, msg) {
    return C.api("PATCH", "/rappels/" + encodeURIComponent(r.id), corps).then(function () { if (msg) C.toast(msg); return charger(); });
  }
  function reprendre(r) { patch(r, { etat: "actif", suspenduJusqua: null }, "Rappel repris.").catch(function (e) { C.toast(e.message); }); }

  function suspendre(r) {
    C.dialogue(function (d, fermer) {
      el("h3", "", d, "Suspendre « " + r.texte + " » ?");
      el("p", "", d, "Il ne sonnera plus jusqu'à la date choisie, puis reprendra tout seul. Sans date, il attend que vous le repreniez.");
      var choix = "semaine";
      var seg = el("div", "seg", d), date = el("input", "", d);
      date.type = "date"; date.hidden = true; date.setAttribute("aria-label", "Jusqu'au");
      var auj = new Date(Date.now() + JOUR);
      date.min = auj.toISOString().slice(0, 10);
      [["semaine", "1 semaine"], ["date", "Jusqu'au…"], ["sans", "Sans date"]].forEach(function (k) {
        var b = bouton(k[1], k[0] === choix ? "on" : "", seg, null, function () {
          choix = k[0]; seg.querySelectorAll("button").forEach(function (x) { x.classList.remove("on"); }); b.classList.add("on");
          date.hidden = choix !== "date";
        });
      });
      var err = el("div", "erreur", d);
      var pied = el("div", "dfoot", d);
      bouton("Annuler", "", pied, null, fermer);
      bouton("Suspendre", "go", pied, "pause", function () {
        var jusqua = null;
        if (choix === "semaine") jusqua = Date.now() + 7 * JOUR;
        if (choix === "date") {
          if (!date.value) { err.textContent = "Choisissez une date."; return; }
          jusqua = new Date(date.value + "T00:00:00").getTime();
        }
        patch(r, { etat: "suspendu", suspenduJusqua: jusqua }, "Rappel suspendu.").then(fermer, function (e) { err.textContent = e.message; });
      });
    });
  }

  function supprimer(r) {
    C.dialogue(function (d, fermer) {
      var t = el("div", "rouge", d); ico("delete-outline", 26, t);
      el("h3", "", d, "Supprimer « " + r.texte + " » ?");
      el("p", "", d, r.etat === "passe" ? "Il disparaît de la liste des passés." : "Il ne sonnera plus. Pour une pause, « Suspendre » le garde.");
      var err = el("div", "erreur", d);
      var pied = el("div", "dfoot", d);
      if (r.etat === "actif") { var sp = bouton("Suspendre plutôt", "", pied, "pause", function () { fermer(); suspendre(r); }); sp.style.marginRight = "auto"; }
      bouton("Garder", "", pied, null, fermer);
      var go = bouton("Supprimer", "red", pied, null, function () {
        go.disabled = true;
        C.api("DELETE", "/rappels/" + encodeURIComponent(r.id)).then(function () { fermer(); C.toast("Rappel supprimé."); charger(); },
          function (e) { go.disabled = false; err.textContent = e.message; });
      });
    });
  }

  function aDeux(n) { return String(n).padStart(2, "0"); }
  function dateLocale(d) { return d.getFullYear() + "-" + aDeux(d.getMonth() + 1) + "-" + aDeux(d.getDate()); }

  /** Créer (r = null) ou modifier un rappel. Le résumé du matin : seulement « où il sonne ». */
  function editer(r, depart) {
    C.dialogue(function (d, fermer) {
      var resume = r && r.resume, condition = r && r.condition;
      el("h3", "", d, !r ? "Nouveau rappel" : resume ? "Résumé du matin" : r.sorte === "tache" ? "Modifier la tâche" : "Modifier le rappel");
      if (!r) el("p", "", d, "Ou dites-le simplement à Igor : « rappelle-moi de sortir les poubelles mardi à 19 h ».");
      if (resume) el("p", "", d, "Son heure et son contenu se règlent dans « Réglages d'Igor ». Ici, vous choisissez seulement où il sonne.");
      if (condition) el("p", "", d, "« " + description(r) + " » : pour changer la condition, redites-le à Igor.");
      var v = {
        sorte: r ? r.sorte : "rappel", texte: r ? r.texte : depart || "",
        facon: !r ? "une" : r.repete ? (r.repete.tous === "jour" ? "jour" : r.repete.tous === "mois" ? "mois" : "jours") : "une",
        jours: r && r.repete && r.repete.jours ? r.repete.jours.slice() : [new Date().getDay() || 7],
        ou: r ? r.ou.slice() : ["telephone"], commun: r ? r.commun : false,
      };
      var depart = r && r.quand ? new Date(r.quand) : new Date(Math.ceil((Date.now() + 1800000) / 3600000) * 3600000);
      var texte, date, hre, jours;
      if (!resume) {
        if (!r) {
          el("label", "l", d, "Ce que c'est");
          var seg = el("div", "seg", d);
          [["rappel", "Un rappel : un texte, gratuit", "bell-outline"], ["tache", "Une tâche : Igor agit, une requête", "eye-outline"]].forEach(function (k) {
            var b = bouton(k[1], k[0] === v.sorte ? "on" : "", seg, k[2], function () {
              v.sorte = k[0]; seg.querySelectorAll("button").forEach(function (x) { x.classList.remove("on"); }); b.classList.add("on");
              texte.placeholder = v.sorte === "tache" ? "Vérifie les fenêtres et dis-moi lesquelles sont ouvertes" : "Sortir les poubelles jaunes";
            });
          });
        }
        el("label", "l", d, r && r.sorte === "tache" ? "Ce qu'Igor fait" : "Le texte");
        texte = el("textarea", "", d); texte.rows = 2; texte.maxLength = 2000; texte.value = v.texte; texte.setAttribute("aria-label", "Le texte");
        texte.placeholder = "Sortir les poubelles jaunes";
        if (!condition) {
          el("label", "l", d, "Quand");
          var segQ = el("div", "seg", d);
          var lignes = el("div", "rangee", d);
          date = el("input", "", lignes); date.type = "date"; date.value = dateLocale(depart); date.setAttribute("aria-label", "Le jour");
          hre = el("input", "", lignes); hre.type = "time"; hre.value = C.heure(depart); hre.setAttribute("aria-label", "L'heure");
          jours = el("div", "jours", d);
          LETTRES.forEach(function (lt, i) {
            var n = i + 1;
            var b = bouton(lt, v.jours.indexOf(n) >= 0 ? "on" : "", jours, null, function () {
              var k = v.jours.indexOf(n);
              if (k >= 0) { if (v.jours.length > 1) v.jours.splice(k, 1); } else v.jours.push(n);
              b.classList.toggle("on", v.jours.indexOf(n) >= 0);
            });
            b.setAttribute("aria-label", NOMS_JOURS[i]);
          });
          var maj = function () {
            date.hidden = v.facon === "jour" || v.facon === "jours";
            jours.hidden = v.facon !== "jours";
          };
          [["une", "Une fois"], ["jour", "Chaque jour"], ["jours", "Certains jours"], ["mois", "Chaque mois"]].forEach(function (k) {
            var b = bouton(k[1], k[0] === v.facon ? "on" : "", segQ, null, function () {
              v.facon = k[0]; segQ.querySelectorAll("button").forEach(function (x) { x.classList.remove("on"); }); b.classList.add("on"); maj();
            });
          });
          maj();
        }
      }
      el("label", "l", d, "Où il sonne");
      var cartes = el("div", "cartes", d);
      OU.forEach(function (o) {
        var lab = el("label", "", cartes), haut = el("span", "", lab);
        haut.style.display = "flex"; haut.style.gap = "8px"; haut.style.alignItems = "center";
        var cb = el("input", "", haut); cb.type = "checkbox"; cb.checked = v.ou.indexOf(o[0]) >= 0;
        ico(o[2], 16, haut); el("span", "", haut, o[1]);
        el("span", "s", lab, o[3]);
        cb.addEventListener("change", function () {
          v.ou = OU.map(function (x) { return x[0]; }).filter(function (k) { return k === o[0] ? cb.checked : v.ou.indexOf(k) >= 0; });
        });
      });
      var noteSel;
      if (!resume && v.sorte !== "tache" && etat.notes.length) {
        el("label", "l", d, "Une note à ouvrir");
        noteSel = el("select", "", d); noteSel.setAttribute("aria-label", "Une note à ouvrir");
        var aucune = el("option", "", noteSel, "Aucune"); aucune.value = "";
        etat.notes.forEach(function (n) {
          var op = el("option", "", noteSel, titreNote(n) + (n.sorte === "liste" ? " (liste)" : "") + (n.commune ? " · commune" : "")); op.value = n.id;
          if (r && r.note === n.id) op.selected = true;
        });
        el("p", "", d, "Toucher la notification ouvrira la note ; pour une liste, elle dit le nombre d'articles, jamais lesquels.");
      }
      if (!resume) {
        var lc = el("label", "coche", d), cc = el("input", "", lc); cc.type = "checkbox"; cc.checked = v.commun;
        el("span", "", lc, "Rappel commun : pour toute la maison (propriétaire seulement)");
        cc.addEventListener("change", function () { v.commun = cc.checked; });
      }
      var err = el("div", "erreur", d);
      var pied = el("div", "dfoot", d);
      bouton("Annuler", "", pied, null, fermer);
      var go = bouton(r ? "Enregistrer" : "Créer le rappel", "go", pied, null, function () {
        err.textContent = "";
        if (!v.ou.length) { err.textContent = "Choisissez au moins un endroit."; return; }
        var corps = { ou: v.ou };
        if (!resume) {
          corps.texte = texte.value.trim();
          if (!corps.texte) { err.textContent = "Écrivez le texte du rappel."; return; }
          corps.commun = v.commun;
          if (!condition) {
            if (!hre.value) { err.textContent = "Choisissez l'heure."; return; }
            var jour = v.facon === "jour" || v.facon === "jours" ? dateLocale(new Date()) : date.value;
            if (!jour) { err.textContent = "Choisissez le jour."; return; }
            var quand = new Date(jour + "T" + hre.value + ":00").getTime();
            if (v.facon === "jour" || v.facon === "jours") { while (quand <= Date.now()) quand += JOUR; }
            corps.quand = quand;
            corps.repete = v.facon === "une" ? (r ? null : undefined) : v.facon === "jour" ? { tous: "jour" } : v.facon === "mois" ? { tous: "mois" } : { tous: "semaine", jours: v.jours.slice().sort() };
            if (corps.repete === undefined) delete corps.repete;
          }
          if (!r) corps.sorte = v.sorte;
          if (noteSel && v.sorte !== "tache") {
            if (noteSel.value) corps.note = noteSel.value;
            else if (r && r.note) corps.note = null;
          }
        }
        go.disabled = true;
        var appel = r ? C.api("PATCH", "/rappels/" + encodeURIComponent(r.id), corps) : C.api("POST", "/rappels", corps);
        appel.then(function () { fermer(); C.toast(r ? "Enregistré." : "Rappel créé."); charger(); }, function (e) { go.disabled = false; err.textContent = e.message; });
      });
    });
  }

  // « /site/rappels#nouveau » ouvre l'ajout, « #nouveau=<texte> » avec son texte déjà écrit (le mur : « Me le rappeler »).
  charger().then(function () {
    var m = /^#nouveau(?:=(.*))?$/.exec(location.hash || ""), t = "";
    if (!m) return;
    try { t = decodeURIComponent(m[1] || "").slice(0, 200); } catch (e) { /* adresse abîmée : un rappel vide */ }
    history.replaceState(null, "", location.pathname);
    editer(null, t);
  });
})();
