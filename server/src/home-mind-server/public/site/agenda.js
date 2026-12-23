/*
 * La page « Agenda » du site (croquis 91, planche 3) : quatre vues (Jour, Semaine, Mois, Liste ; la
 * dernière choisie est retenue dans ce navigateur), les calendriers de la personne (montrés ou non),
 * « Alertes par Igor » (par personne), ajouter, ouvrir, modifier, supprimer un événement.
 * Les heures sont celles de la maison (le fuseau que rend le serveur), pas celles du navigateur.
 * Routes : /site/api/agenda (site/agenda-routes.ts). Aucun HTML fabriqué à partir d'une réponse.
 */
(function () {
  "use strict";
  var C = window.Coeur, el = C.el, ico = C.ico, bouton = C.bouton;
  var JOURS_L = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
  var JOURS_C = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
  var H_PX = 44; // une heure
  var ALERTES = [["", "Aucune"], ["0", "À l'heure"], ["10", "10 min avant"], ["30", "30 min avant"], ["60", "1 h avant"], ["1440", "La veille"]];
  var REPETITIONS = [["", "Une fois"], ["jour", "Chaque jour"], ["semaine", "Chaque semaine"], ["mois", "Chaque mois"], ["annee", "Chaque année"]];
  var PORTEES = [["celle_ci", "Celle-ci"], ["suivantes", "Celle-ci et les suivantes"], ["serie", "Toute la série"]];

  var VUES = [["jour", "Jour"], ["semaine", "Semaine"], ["mois", "Mois"], ["liste", "Liste"]];
  var CLE_VUE = "igor.agenda.vue";
  function vueRetenue() {
    var v = null;
    try { v = window.localStorage.getItem(CLE_VUE); } catch (e) { v = null; }
    if (VUES.some(function (x) { return x[0] === v; })) return v;
    // Sur un écran étroit, la liste d'abord : la semaine en colonnes y serait illisible.
    return window.innerWidth < 760 ? "liste" : "semaine";
  }
  function retenir(v) { try { window.localStorage.setItem(CLE_VUE, v); } catch (e) { /* navigation privée : tant pis */ } }

  var c = C.cadre("agenda", "Agenda");
  var etat = { fuseau: "UTC", calendriers: [], synchro: null, alertes: true, occ: [], vue: vueRetenue(), ancre: null };

  /* ---- les dates, dans le fuseau de la maison ---- */
  var fmt;
  function fmtDe(tz) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  }
  /** { jour: "YYYY-MM-DD", h, mi } d'un instant, à la maison. */
  function local(ms) {
    var p = {};
    fmt.formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    return { jour: p.year + "-" + p.month + "-" + p.day, h: Number(p.hour) % 24, mi: Number(p.minute) };
  }
  function aDeux(n) { return String(n).padStart(2, "0"); }
  function hhmm(l) { return aDeux(l.h) + ":" + aDeux(l.mi); }
  function versDate(j) { var p = j.split("-").map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])); }
  function jourDe(d) { return d.getUTCFullYear() + "-" + aDeux(d.getUTCMonth() + 1) + "-" + aDeux(d.getUTCDate()); }
  function plus(j, n) { var d = versDate(j); d.setUTCDate(d.getUTCDate() + n); return jourDe(d); }
  /** 0 = lundi. */
  function rang(j) { return (versDate(j).getUTCDay() + 6) % 7; }
  function lundi(j) { return plus(j, -rang(j)); }
  function aujourdhui() { return local(Date.now()).jour; }
  function joli(j, annee) {
    var d = versDate(j);
    return JOURS_L[rang(j)] + " " + d.getUTCDate() + " " + C.MOIS[d.getUTCMonth()] + (annee ? " " + d.getUTCFullYear() : "");
  }

  function cal(id) { for (var i = 0; i < etat.calendriers.length; i++) if (etat.calendriers[i].id === id) return etat.calendriers[i]; return null; }
  function couleur(o) { var k = cal(o.calendrier); return k ? k.couleur : "#9a948a"; }

  /** Le premier jour que montre une vue autour du jour `j`. */
  function ancreDe(vue, j) {
    if (vue === "semaine") return lundi(j);
    if (vue === "mois") return j.slice(0, 8) + "01";
    return j;
  }
  /** Le mois d'à côté (n = ±1), au premier du mois. */
  function moisPlus(j, n) { var d = versDate(j); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); return jourDe(d); }
  function avancer(n) {
    if (etat.vue === "mois") etat.ancre = moisPlus(etat.ancre, n);
    else etat.ancre = plus(etat.ancre, n * (etat.vue === "jour" ? 1 : etat.vue === "semaine" ? 7 : 28));
    charger();
  }
  function changerVue(v, jour) {
    etat.vue = v; retenir(v);
    etat.ancre = ancreDe(v, jour || aujourdhui());
    charger();
  }

  /* ---- charger ---- */
  function periode() {
    if (etat.vue === "jour") return [etat.ancre, etat.ancre];
    if (etat.vue === "semaine") return [etat.ancre, plus(etat.ancre, 6)];
    // Le mois : six semaines entières, du lundi d'avant le 1er (42 jours, sous la borne de 100 du site).
    if (etat.vue === "mois") { var d0 = lundi(etat.ancre); return [d0, plus(d0, 41)]; }
    return [etat.ancre, plus(etat.ancre, 27)];
  }
  function charger() {
    return C.api("GET", "/agenda/calendriers").then(function (d) {
      etat.calendriers = d.calendriers || [];
      etat.synchro = d.synchro || null;
      etat.alertes = d.alertes !== false;
      if (d.fuseau && d.fuseau !== etat.fuseau) { etat.fuseau = d.fuseau; fmt = fmtDe(d.fuseau); }
      if (!etat.ancre) etat.ancre = ancreDe(etat.vue, aujourdhui());
      var p = periode();
      return C.api("GET", "/agenda/evenements?de=" + p[0] + "&a=" + p[1]);
    }).then(function (d) { etat.occ = d.occurrences || []; dessiner(); }, function (e) { C.echec(c, e); });
  }

  /* ---- la page ---- */
  function dessiner() {
    C.vider(c.tri); C.vider(c.pied); C.vider(c.chips); C.vider(c.actions);
    if (!c.side.querySelector(".new")) bouton("Nouvel événement", "go new", c.side, "plus", function () { editer(null, null); });
    C.section(c.tri, "Calendriers", "calendar-month-outline");
    etat.calendriers.forEach(function (k) {
      var l = el("div", "cal", c.tri); l.tabIndex = 0; l.setAttribute("role", "switch"); l.setAttribute("aria-checked", k.montre ? "true" : "false");
      var pt = el("span", "pt" + (k.montre ? " on" : ""), l); pt.style.color = k.couleur;
      el("span", "n", l, k.nom);
      el("span", "s", l, (k.sorte === "nextcloud" ? "Nextcloud" : "Igor") + (k.defaut ? " · par défaut" : "") + (k.ecriture ? "" : " · lecture"));
      var basculer = function () { C.api("PATCH", "/agenda/calendriers/" + encodeURIComponent(k.id), { montre: !k.montre }).then(charger, function (e) { C.toast(e.message); }); };
      l.addEventListener("click", basculer);
      l.addEventListener("keydown", function (e) { if (e.key === " " || e.key === "Enter") { e.preventDefault(); basculer(); } });
      l.addEventListener("contextmenu", function (e) { e.preventDefault(); menuCalendrier(l, k); });
      var plusB = bouton("", "ib", l, "dots-horizontal", function (e) { e.stopPropagation(); menuCalendrier(plusB, k); });
      plusB.setAttribute("aria-label", "Régler " + k.nom); plusB.style.width = plusB.style.height = plusB.style.minHeight = "28px";
    });
    var nouveau = bouton("Nouveau calendrier", "", c.tri, "plus", nouveauCalendrier); nouveau.style.marginTop = "8px"; nouveau.style.minHeight = "34px";
    C.section(c.tri, "Alertes", "bell-outline");
    var al = el("div", "cal", c.tri); al.tabIndex = 0; al.setAttribute("role", "switch"); al.setAttribute("aria-checked", etat.alertes ? "true" : "false");
    var pa = el("span", "pt" + (etat.alertes ? " on" : ""), al); pa.style.color = "var(--fg)";
    el("span", "n", al, "Alertes par Igor");
    el("span", "s", al, etat.alertes ? "téléphone, autoradio" : "éteintes");
    al.title = "Igor prévient à l'heure de l'alerte d'un événement. Éteignez-les si votre téléphone vous prévient déjà (DAVx5).";
    var basculerAlertes = function () {
      C.api("PATCH", "/agenda/preferences", { alertes: !etat.alertes }).then(function (r) {
        etat.alertes = r.alertes !== false; C.toast(etat.alertes ? "Igor vous préviendra à l'heure des alertes." : "Igor ne préviendra plus des alertes."); dessiner();
      }, function (e) { C.toast(e.message); });
    };
    al.addEventListener("click", basculerAlertes);
    al.addEventListener("keydown", function (e) { if (e.key === " " || e.key === "Enter") { e.preventDefault(); basculerAlertes(); } });
    var a = el("div", "", c.pied); ico("clock-outline", 13, a); a.appendChild(document.createTextNode(" heures de la maison : " + etat.fuseau));
    var b = el("div", "", c.pied);
    if (!etat.synchro) { ico("information-outline", 13, b); b.appendChild(document.createTextNode(" Nextcloud : Réglages d'Igor › Agenda")); }
    else {
      var sy = etat.synchro;
      ico(sy.etat === "erreur" ? "alert-outline" : "restore", 13, b);
      var txt = sy.etat === "ok" ? " Nextcloud : à jour" + (sy.a ? ", " + C.heure(new Date(sy.a)) : "")
        : sy.etat === "erreur" ? " Nextcloud : " + (sy.erreur || "erreur") : " Nextcloud : pas encore synchronisé";
      var t = el("span", sy.etat === "erreur" ? "rouge" : "", b, txt);
      t.style.color = sy.etat === "erreur" ? "var(--red)" : "";
      var go = el("a", "", b, " · synchroniser"); go.href = "#"; go.style.textDecoration = "underline";
      go.addEventListener("click", function (e) {
        e.preventDefault();
        C.api("POST", "/agenda/synchro").then(function (r) { C.toast(r.synchro && r.synchro.etat === "erreur" ? "Nextcloud : " + r.synchro.erreur : "Synchronisé."); charger(); }, function (er) { C.toast(er.message); });
      });
    }

    var p = periode();
    if (etat.vue === "jour") c.titre.textContent = C.majuscule(joli(etat.ancre, true));
    else if (etat.vue === "mois") { var dm = versDate(etat.ancre); c.titre.textContent = C.majuscule(C.MOIS[dm.getUTCMonth()]) + " " + dm.getUTCFullYear(); }
    else if (etat.vue === "semaine") {
      var d0 = versDate(p[0]), d1 = versDate(p[1]);
      c.titre.textContent = d0.getUTCMonth() === d1.getUTCMonth()
        ? "Du " + d0.getUTCDate() + " au " + d1.getUTCDate() + " " + C.MOIS[d1.getUTCMonth()] + " " + d1.getUTCFullYear()
        : "Du " + d0.getUTCDate() + " " + C.MOIS_C[d0.getUTCMonth()] + " au " + d1.getUTCDate() + " " + C.MOIS_C[d1.getUTCMonth()] + " " + d1.getUTCFullYear();
    } else c.titre.textContent = "Les quatre semaines à venir";
    var nb = etat.vue === "mois" ? etat.occ.filter(function (o) { return local(o.debut).jour.slice(0, 7) === etat.ancre.slice(0, 7); }).length : etat.occ.length;
    C.chip(c.chips, nb + (nb > 1 ? " événements" : " événement"));
    var attente = etat.occ.filter(function (o) { return o.enAttente; }).length;
    if (attente) C.chip(c.chips, attente + " en attente d'envoi", "amb", "clock-outline");

    var g = bouton("", "ib", c.actions, "chevron-left", function () { avancer(-1); }); g.setAttribute("aria-label", "Avant");
    bouton("Aujourd'hui", "", c.actions, null, function () { etat.ancre = ancreDe(etat.vue, aujourdhui()); charger(); });
    var dr = bouton("", "ib", c.actions, "chevron-right", function () { avancer(1); }); dr.setAttribute("aria-label", "Après");
    var seg = el("div", "seg", c.actions); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Vue");
    VUES.forEach(function (v) {
      var b = bouton(v[1], v[0] === etat.vue ? "on" : "", seg, null, function () {
        if (etat.vue === v[0]) return;
        // On garde le jour regardé : la semaine ou le mois qui le contient.
        var vu = periode(), auj = aujourdhui();
        var regarde = etat.vue === "mois" ? (etat.ancre.slice(0, 7) === auj.slice(0, 7) ? auj : etat.ancre) : auj >= vu[0] && auj <= vu[1] ? auj : vu[0];
        changerVue(v[0], regarde);
      });
      b.setAttribute("aria-pressed", v[0] === etat.vue ? "true" : "false");
    });

    C.vider(c.contenu);
    if (etat.vue === "jour") grille([etat.ancre]);
    else if (etat.vue === "semaine") grille([0, 1, 2, 3, 4, 5, 6].map(function (i) { return plus(etat.ancre, i); }));
    else if (etat.vue === "mois") mois();
    else liste();
  }

  /** Les heures en colonnes, pour un jour (vue Jour) ou sept (vue Semaine). */
  function grille(jours) {
    var auj = aujourdhui();
    var g = el("div", "sem" + (jours.length === 1 ? " un" : ""), c.contenu);
    var colonnes = "52px repeat(" + jours.length + ", minmax(0, 1fr))";
    g.style.gridTemplateColumns = colonnes;
    el("div", "tete", g);
    jours.forEach(function (j) {
      var t = el("div", "tete" + (j === auj ? " auj" : ""), g, jours.length === 1 ? JOURS_L[rang(j)] : JOURS_C[rang(j)]);
      el("b", "", t, String(versDate(j).getUTCDate()));
    });
    // Les journées entières (et ce qui dure plusieurs jours) en haut.
    var jl = el("div", "jl", g);
    jl.style.gridTemplateColumns = colonnes;
    el("div", "", jl);
    var hautes = jours.map(function () { return el("div", "c", jl); });
    var heures = el("div", "heures", g);
    for (var h = 0; h < 24; h++) el("div", "h", heures, h ? aDeux(h) + ":00" : "");
    var cols = jours.map(function (j) { return el("div", "col" + (j === auj ? " auj" : ""), g); });
    cols.forEach(function (col, i) {
      col.style.height = 24 * H_PX + "px";
      col.addEventListener("dblclick", function (e) {
        if (e.target !== col) return;
        var y = e.offsetY, hh = Math.max(0, Math.min(23, Math.floor(y / H_PX)));
        editer(null, { jour: jours[i], h: hh });
      });
    });
    etat.occ.forEach(function (o) {
      var d = local(o.debut), f = local(o.fin - 1);
      if (o.journee || d.jour !== f.jour) {
        jours.forEach(function (j, i) {
          if (j < d.jour || j > f.jour) return;
          var b = evBouton(o, hautes[i], "ev jr"); el("span", "", b, o.titre);
        });
        return;
      }
      var i = jours.indexOf(d.jour);
      if (i < 0) return;
      var fin = local(o.fin);
      var haut = (d.h * 60 + d.mi) / 60 * H_PX;
      var bas = (fin.jour === d.jour ? fin.h * 60 + fin.mi : 24 * 60) / 60 * H_PX;
      var b = evBouton(o, cols[i], "ev");
      b.style.top = haut + "px"; b.style.height = Math.max(20, bas - haut - 2) + "px";
      el("small", "", b, hhmm(d) + (o.lieu ? " · " + o.lieu : ""));
      el("span", "", b, o.titre);
    });
    var k = jours.indexOf(auj);
    if (k >= 0) {
      var m = local(Date.now()), ligne = el("div", "maint", cols[k]);
      ligne.style.top = (m.h * 60 + m.mi) / 60 * H_PX + "px";
      c.contenu.scrollTop = Math.max(0, (m.h - 2) * H_PX);
    } else c.contenu.scrollTop = 7 * H_PX;
    if (jours.length === 1 && !etat.occ.length) {
      var v = el("p", "mute", c.contenu, "Rien de prévu ce jour-là. Double-cliquez sur une heure pour ajouter un événement.");
      v.style.textAlign = "center";
    }
  }

  /** Le mois : six semaines, des pastilles par jour ; toucher un jour ouvre la vue Jour. */
  function mois() {
    var auj = aujourdhui(), p = periode(), leMois = etat.ancre.slice(0, 7);
    var g = el("div", "mois", c.contenu);
    JOURS_C.forEach(function (n) { el("div", "mtete", g, n); });
    var parJour = {};
    etat.occ.forEach(function (o) {
      var d = local(o.debut).jour, f = local(o.journee ? o.fin - 1 : Math.max(o.debut, o.fin - 1)).jour;
      for (var j = d < p[0] ? p[0] : d, n = 0; j <= f && j <= p[1] && n < 42; j = plus(j, 1), n++) (parJour[j] = parJour[j] || []).push(o);
    });
    for (var i = 0; i < 42; i++) {
      (function (j) {
        var cell = el("div", "mjour" + (j.slice(0, 7) === leMois ? "" : " autre") + (j === auj ? " auj" : ""), g);
        cell.tabIndex = 0; cell.setAttribute("role", "button");
        var liste = parJour[j] || [];
        cell.setAttribute("aria-label", joli(j, true) + (liste.length ? ", " + liste.length + (liste.length > 1 ? " événements" : " événement") : ""));
        el("span", "num", cell, String(versDate(j).getUTCDate()));
        liste.slice(0, 3).forEach(function (o) {
          var b = el("button", "pastille" + (o.enAttente ? " att" : ""), cell); b.type = "button";
          var pt = el("span", "pt", b); pt.style.background = couleur(o);
          el("span", "t", b, (o.journee || local(o.debut).jour !== j ? "" : hhmm(local(o.debut)) + " ") + o.titre);
          b.title = o.titre;
          b.addEventListener("click", function (e) { e.stopPropagation(); ouvrir(o); });
        });
        if (liste.length > 3) el("span", "plus", cell, "+" + (liste.length - 3));
        var aller = function () { changerVue("jour", j); };
        cell.addEventListener("click", aller);
        cell.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); aller(); } });
      })(plus(p[0], i));
    }
  }

  function evBouton(o, parent, cls) {
    var b = el("button", cls + (o.enAttente ? " att" : ""), parent);
    b.type = "button";
    b.style.borderLeftColor = couleur(o);
    b.title = o.titre;
    b.addEventListener("click", function () { ouvrir(o); });
    return b;
  }

  function liste() {
    var auj = aujourdhui();
    var l = el("div", "liste", c.contenu);
    if (!etat.occ.length) {
      var v = el("div", "vide", l); C.oeil(40, v);
      el("h3", "", v, "Rien de prévu");
      el("div", "", v, "Ajoutez un événement ici, ou dites à Igor : « ajoute dentiste jeudi à 15 h ».");
      return;
    }
    var dernier = "";
    etat.occ.forEach(function (o) {
      var d = local(o.debut);
      if (d.jour < etat.ancre) d = { jour: etat.ancre };
      if (d.jour !== dernier) { dernier = d.jour; el("div", "jour" + (d.jour === auj ? " auj" : ""), l, C.majuscule((d.jour === auj ? "aujourd'hui · " : "") + joli(d.jour))); }
      var li = el("div", "ligne", l); li.tabIndex = 0;
      var pt = el("span", "ico", li); pt.style.background = couleur(o);
      el("span", "h", li, o.journee ? "journée" : hhmm(local(o.debut)) + " – " + hhmm(local(o.fin)));
      var m = el("div", "m", li);
      el("div", "t", m, o.titre);
      var s = el("div", "s", m);
      var k = cal(o.calendrier); if (k) el("span", "", s, k.nom);
      if (o.lieu) el("span", "", s, "· " + o.lieu);
      if (o.recurrent) { el("span", "", s, "· "); ico("repeat", 12, s); }
      if (o.enAttente) el("span", "amb", s, "· en attente d'envoi");
      li.addEventListener("click", function () { ouvrir(o); });
      li.addEventListener("keydown", function (e) { if (e.key === "Enter") ouvrir(o); });
    });
  }

  /* ---- un événement ouvert ---- */
  function ouvrir(o) {
    C.dialogue(function (d, fermer) {
      d.classList.add("detail");
      el("h3", "", d, o.titre);
      var kv = el("div", "kv", d);
      var dl = local(o.debut), fl = local(o.journee ? o.fin - 1 : o.fin);
      el("span", "", kv, "Quand");
      el("span", "", kv, o.journee ? (dl.jour === fl.jour ? joli(dl.jour, true) : "du " + joli(dl.jour) + " au " + joli(fl.jour, true))
        : joli(dl.jour, true) + ", " + hhmm(dl) + " – " + (fl.jour === dl.jour ? "" : joli(fl.jour) + " ") + hhmm(fl));
      var k = cal(o.calendrier);
      el("span", "", kv, "Calendrier"); el("span", "", kv, (k ? k.nom : "?") + (o.lectureSeule ? " (lecture seule)" : ""));
      if (o.lieu) { el("span", "", kv, "Lieu"); el("span", "", kv, o.lieu); }
      if (o.alerteMin != null) { el("span", "", kv, "Alerte"); el("span", "", kv, (ALERTES.filter(function (a) { return a[0] === String(o.alerteMin); })[0] || [0, o.alerteMin + " min avant"])[1]); }
      if (o.recurrent) { el("span", "", kv, "Répétition"); el("span", "", kv, "fait partie d'une série"); }
      if (o.enAttente) { el("span", "", kv, "Envoi"); el("span", "amb", kv, "en attente de Nextcloud"); }
      if (o.notes) { var n = el("p", "", d, o.notes); n.style.whiteSpace = "pre-wrap"; }
      var pied = el("div", "dfoot", d);
      if (!o.lectureSeule) {
        var sup = bouton("Supprimer", "no", pied, "delete-outline", function () { fermer(); supprimer(o); }); sup.style.marginRight = "auto";
        bouton("Fermer", "", pied, null, fermer);
        bouton("Modifier", "go", pied, "pencil-outline", function () { fermer(); editer(o, null); });
      } else bouton("Fermer", "go", pied, null, fermer);
    });
  }

  function choixPortee(parent, v) {
    el("label", "l", parent, "Pour quelles dates ?");
    var seg = el("div", "seg", parent);
    PORTEES.forEach(function (p) {
      var b = bouton(p[1], p[0] === v.portee ? "on" : "", seg, null, function () {
        v.portee = p[0]; seg.querySelectorAll("button").forEach(function (x) { x.classList.remove("on"); }); b.classList.add("on");
      });
    });
  }

  function supprimer(o) {
    C.dialogue(function (d, fermer) {
      var t = el("div", "rouge", d); ico("delete-outline", 26, t);
      el("h3", "", d, "Supprimer « " + o.titre + " » ?");
      var v = { portee: "celle_ci" };
      if (o.recurrent) choixPortee(d, v); else el("p", "", d, "L'événement disparaît de l'agenda" + (cal(o.calendrier) && cal(o.calendrier).sorte === "nextcloud" ? ", et de Nextcloud à la prochaine synchronisation." : "."));
      var err = el("div", "erreur", d);
      var pied = el("div", "dfoot", d);
      bouton("Garder", "", pied, null, fermer);
      var go = bouton("Supprimer", "red", pied, null, function () {
        go.disabled = true;
        C.api("DELETE", "/agenda/evenements/" + encodeURIComponent(o.id) + (o.recurrent ? "?portee=" + v.portee : "")).then(function () { fermer(); C.toast("Supprimé."); charger(); },
          function (e) { go.disabled = false; err.textContent = e.message; });
      });
    });
  }

  /** Créer (o = null ; `depart` : { jour, h } facultatif) ou modifier un événement. */
  function editer(o, depart) {
    C.dialogue(function (d, fermer) {
      el("h3", "", d, o ? "Modifier l'événement" : "Nouvel événement");
      if (!o) el("p", "", d, "Ou dites-le à Igor : « ajoute dentiste jeudi à 15 h ».");
      var dl = o ? local(o.debut) : null, fl = o ? local(o.journee ? o.fin - 1 : o.fin) : null;
      var j0 = depart ? depart.jour : aujourdhui();
      var h0 = depart ? depart.h : Math.min(23, local(Date.now()).h + 1);
      var v = { journee: o ? o.journee : false, repetition: "", portee: "celle_ci" };

      el("label", "l", d, "Titre");
      var titre = el("input", "", d); titre.maxLength = 200; titre.value = o ? o.titre : ""; titre.placeholder = "Dentiste"; titre.setAttribute("aria-label", "Titre");
      var lj = el("label", "coche", d), cj = el("input", "", lj); cj.type = "checkbox"; cj.checked = v.journee; el("span", "", lj, "Toute la journée");
      el("label", "l", d, "Début");
      var r1 = el("div", "rangee", d);
      var date = el("input", "", r1); date.type = "date"; date.value = dl ? dl.jour : j0; date.setAttribute("aria-label", "Jour du début");
      var hd = el("input", "", r1); hd.type = "time"; hd.value = dl ? hhmm(dl) : aDeux(h0) + ":00"; hd.setAttribute("aria-label", "Heure du début");
      el("label", "l", d, "Fin");
      var r2 = el("div", "rangee", d);
      var dateF = el("input", "", r2); dateF.type = "date"; dateF.value = fl ? fl.jour : j0; dateF.setAttribute("aria-label", "Jour de la fin");
      var hf = el("input", "", r2); hf.type = "time"; hf.value = fl ? hhmm(fl) : aDeux(Math.min(23, h0 + 1)) + ":00"; hf.setAttribute("aria-label", "Heure de la fin");
      var majJ = function () { hd.hidden = hf.hidden = cj.checked; };
      cj.addEventListener("change", majJ); majJ();
      date.addEventListener("change", function () { if (dateF.value < date.value) dateF.value = date.value; });

      el("label", "l", d, "Lieu");
      var lieu = el("input", "", d); lieu.maxLength = 200; lieu.value = o && o.lieu ? o.lieu : ""; lieu.setAttribute("aria-label", "Lieu");
      el("label", "l", d, "Notes");
      var notes = el("textarea", "", d); notes.rows = 2; notes.maxLength = 2000; notes.value = o && o.notes ? o.notes : ""; notes.setAttribute("aria-label", "Notes");

      var calSel, repSel;
      if (!o) {
        var r3 = el("div", "rangee", d);
        var bc = el("div", "", r3); el("label", "l", bc, "Calendrier"); bc.style.display = "flex"; bc.style.flexDirection = "column";
        calSel = el("select", "", bc); calSel.setAttribute("aria-label", "Calendrier");
        etat.calendriers.filter(function (k) { return k.ecriture; }).forEach(function (k) {
          var op = el("option", "", calSel, k.nom); op.value = k.id; if (k.defaut) op.selected = true;
        });
        var br = el("div", "", r3); el("label", "l", br, "Répétition"); br.style.display = "flex"; br.style.flexDirection = "column";
        repSel = el("select", "", br); repSel.setAttribute("aria-label", "Répétition");
        REPETITIONS.forEach(function (x) { var op = el("option", "", repSel, x[1]); op.value = x[0]; });
      }
      el("label", "l", d, "Alerte");
      var alSel = el("select", "", d); alSel.setAttribute("aria-label", "Alerte");
      ALERTES.forEach(function (x) { var op = el("option", "", alSel, x[1]); op.value = x[0]; if (o && o.alerteMin != null ? String(o.alerteMin) === x[0] : x[0] === "") op.selected = true; });
      if (o && o.alerteMin != null && !ALERTES.some(function (x) { return x[0] === String(o.alerteMin); })) { var op = el("option", "", alSel, o.alerteMin + " min avant"); op.value = String(o.alerteMin); op.selected = true; }
      if (o && o.recurrent) choixPortee(d, v);

      var err = el("div", "erreur", d);
      var pied = el("div", "dfoot", d);
      bouton("Annuler", "", pied, null, fermer);
      var go = bouton(o ? "Enregistrer" : "Ajouter", "go", pied, null, function () {
        err.textContent = "";
        var t = titre.value.trim();
        if (!t) { err.textContent = "Écrivez un titre."; return; }
        if (!date.value || !dateF.value) { err.textContent = "Choisissez les jours."; return; }
        var journee = cj.checked;
        if (!journee && (!hd.value || !hf.value)) { err.textContent = "Choisissez les heures."; return; }
        var debut = journee ? date.value : date.value + "T" + hd.value;
        var fin = journee ? dateF.value : dateF.value + "T" + hf.value;
        if (fin < debut || (!journee && fin === debut)) { err.textContent = "La fin doit venir après le début."; return; }
        var corps = { titre: t, debut: debut, fin: fin, lieu: lieu.value.trim(), notes: notes.value.trim() };
        var al = alSel.value;
        if (o) {
          // Une journée entière ne change pas de nature ici : on garde le jour ou l'heure qu'elle avait.
          if (o.journee !== journee) { err.textContent = journee ? "Pour en faire une journée entière, supprimez-le et ajoutez-le de nouveau." : "Pour lui donner une heure, supprimez-le et ajoutez-le de nouveau."; return; }
          corps.alerteMin = al === "" ? null : Number(al);
          if (o.recurrent) corps.portee = v.portee;
        } else {
          corps.journee = journee;
          if (!corps.lieu) delete corps.lieu;
          if (!corps.notes) delete corps.notes;
          if (al !== "") corps.alerteMin = Number(al);
          if (calSel.value) corps.calendrier = calSel.value;
          if (repSel.value) corps.repetition = { frequence: repSel.value };
        }
        go.disabled = true;
        var appel = o ? C.api("PATCH", "/agenda/evenements/" + encodeURIComponent(o.id), corps) : C.api("POST", "/agenda/evenements", corps);
        appel.then(function () { fermer(); C.toast(o ? "Enregistré." : "Ajouté."); charger(); }, function (e) { go.disabled = false; err.textContent = e.message; });
      });
    });
  }

  /* ---- les calendriers ---- */
  function menuCalendrier(ancre, k) {
    C.menu(ancre, [
      ["Renommer, couleur", "pencil-outline", function () { reglerCalendrier(k); }],
      k.defaut ? null : ["Par défaut pour les ajouts", "check", function () { C.api("PATCH", "/agenda/calendriers/" + encodeURIComponent(k.id), { defaut: true }).then(charger, function (e) { C.toast(e.message); }); }],
      k.sorte === "local" && !k.defaut ? ["Retirer ce calendrier", "delete-outline", function () { retirerCalendrier(k); }, "no", "ses événements avec lui"] : null,
    ]);
  }
  function champsCalendrier(d, k) {
    el("label", "l", d, "Nom");
    var nom = el("input", "", d); nom.maxLength = 60; nom.value = k ? k.nom : ""; nom.setAttribute("aria-label", "Nom");
    el("label", "l", d, "Couleur");
    var coul = el("input", "", d); coul.type = "color"; coul.value = k ? k.couleur : "#8B7CF6"; coul.setAttribute("aria-label", "Couleur");
    return { nom: nom, coul: coul };
  }
  function nouveauCalendrier() {
    C.dialogue(function (d, fermer) {
      el("h3", "", d, "Nouveau calendrier");
      el("p", "", d, "Un calendrier d'Igor, gardé chez Igor. Ceux de Nextcloud viennent tout seuls une fois Nextcloud réglé.");
      var f = champsCalendrier(d, null);
      var err = el("div", "erreur", d), pied = el("div", "dfoot", d);
      bouton("Annuler", "", pied, null, fermer);
      bouton("Créer", "go", pied, null, function () {
        if (!f.nom.value.trim()) { err.textContent = "Donnez-lui un nom."; return; }
        C.api("POST", "/agenda/calendriers", { nom: f.nom.value.trim(), couleur: f.coul.value.toUpperCase() }).then(function () { fermer(); charger(); }, function (e) { err.textContent = e.message; });
      });
    });
  }
  function reglerCalendrier(k) {
    C.dialogue(function (d, fermer) {
      el("h3", "", d, k.nom);
      var f = champsCalendrier(d, k);
      var ec;
      if (k.sorte === "nextcloud") {
        var lc = el("label", "coche", d); ec = el("input", "", lc); ec.type = "checkbox"; ec.checked = k.ecriture;
        el("span", "", lc, "Igor peut y écrire (ajouter, déplacer, supprimer)");
      }
      var err = el("div", "erreur", d), pied = el("div", "dfoot", d);
      bouton("Annuler", "", pied, null, fermer);
      bouton("Enregistrer", "go", pied, null, function () {
        var corps = { nom: f.nom.value.trim(), couleur: f.coul.value.toUpperCase() };
        if (!corps.nom) { err.textContent = "Donnez-lui un nom."; return; }
        if (ec) corps.ecriture = ec.checked;
        C.api("PATCH", "/agenda/calendriers/" + encodeURIComponent(k.id), corps).then(function () { fermer(); charger(); }, function (e) { err.textContent = e.message; });
      });
    });
  }
  function retirerCalendrier(k) {
    C.dialogue(function (d, fermer) {
      el("h3", "", d, "Retirer « " + k.nom + " » ?");
      el("p", "", d, "Le calendrier et tous ses événements disparaissent.");
      var err = el("div", "erreur", d), pied = el("div", "dfoot", d);
      bouton("Garder", "", pied, null, fermer);
      bouton("Retirer", "red", pied, null, function () {
        C.api("DELETE", "/agenda/calendriers/" + encodeURIComponent(k.id)).then(function () { fermer(); charger(); }, function (e) { err.textContent = e.message; });
      });
    });
  }

  fmt = fmtDe("UTC");
  // « /site/agenda#nouveau » ouvre l'ajout (« Ajouter » du mur).
  charger().then(function () { if (location.hash === "#nouveau") { history.replaceState(null, "", location.pathname); editer(null); } });
})();
